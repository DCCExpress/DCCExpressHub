using System.Diagnostics;
using System.Text.Json;

namespace DCCExpressHub.Net.Web;

// A distance is between two ON edges on this exact path. It is not necessarily
// the usable length of either block. Never infer a length from a delayed OFF.
public sealed record SurveySpan(int First, int Second, double? Mm = null, double? PreviousMm = null);
public sealed record SurveyPath(int From, int To, string Name, string[] Nodes, string Variant,
    bool Forward, SurveySpan[] Spans);
public sealed record SurveyMap(string Token, string Layout, int Address, string LocoId, int SpeedStep,
    double ForwardSpeed, double ReverseSpeed, SurveyPath[] Paths, int Excluded,
    int Done = 0, bool Turning = false, bool Finished = false);

internal sealed class SurveyClock(int[] markers, int step)
{
    readonly object _gate = new();
    readonly List<long> _times = [];
    bool _moving, _invalid;

    public void Throttle(int speed)
    {
        lock (_gate)
        {
            _moving = speed == step;
            if (!_moving && _times.Count > 0 && _times.Count < markers.Length) _invalid = true;
        }
    }

    public void Entry(ushort address, long ticks)
    {
        if (!markers.Contains(address)) return;
        lock (_gate)
        {
            if (!_moving || _times.Count >= markers.Length || markers[_times.Count] != address ||
                (_times.Count > 0 && ticks <= _times[^1])) _invalid = true;
            else _times.Add(ticks);
        }
    }

    public SurveySpan[] Finish(SurveySpan[] spans, double speed)
    {
        lock (_gate)
        {
            if (_invalid || _times.Count != markers.Length || spans.Length != markers.Length - 1)
                throw new InvalidOperationException("map_edges");
            return spans.Select((s,i) => s with {
                Mm = Stopwatch.GetElapsedTime(_times[i], _times[i+1]).TotalSeconds * speed
            }).ToArray();
        }
    }
}

internal static class SurveyMapStore
{
    static readonly object Gate = new();
    static string FileName(AppPaths paths) => Path.Combine(paths.ConfigRootPath, "survey-map.json");

    static List<SurveyMap> All(AppPaths paths)
    {
        var file = FileName(paths);
        return File.Exists(file)
            ? JsonSerializer.Deserialize<List<SurveyMap>>(File.ReadAllText(file), JsonSerializerOptions.Web) ?? []
            : [];
    }

    public static SurveyMap[] ListSaved(AppPaths paths)
    {
        lock (Gate)
            return All(paths).Where(m => m.Finished && m.Done > 0 && m.Done == m.Paths.Length)
                .Reverse().ToArray();
    }

    public static SurveyMap? Read(AppPaths paths, string layout, string id, int step)
    {
        lock (Gate)
            return All(paths).Find(m => m.Layout == layout && m.LocoId == id && m.SpeedStep == step);
    }

    public static void Save(AppPaths paths, SurveyMap report)
    {
        if (!report.Finished || report.Done != report.Paths.Length || report.Done == 0)
            throw new InvalidOperationException("map_incomplete");
        lock (Gate)
        {
            var reports = All(paths);
            var previous = reports.Find(m => m.Layout == report.Layout && m.LocoId == report.LocoId &&
                m.SpeedStep == report.SpeedStep);
            // Keep measurements on branches skipped this time (e.g. occupied).
            if (previous != null)
            {
                reports.Remove(previous);
                var old = previous.Paths.Where(p => !report.Paths.Any(r => SameRoute(p, r)));
                var merged = report.Paths.Concat(old).ToArray();
                report = report with { Paths = merged, Done = merged.Length };
            }
            var file = FileName(paths);
            reports.Add(report);
            var temp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.WriteAllText(temp, JsonSerializer.Serialize(reports, JsonSerializerOptions.Web));
                File.Move(temp, file, overwrite: true);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
    }

    public static bool SameRoute(SurveyPath a, SurveyPath b) =>
        a.From == b.From && a.To == b.To && a.Variant == b.Variant && a.Nodes.SequenceEqual(b.Nodes);
}
