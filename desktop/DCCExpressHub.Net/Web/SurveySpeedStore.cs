using System.Text.Json;

namespace DCCExpressHub.Net.Web;

// Stored separately from the editable locomotive list, so an open editor cannot
// overwrite a finished run. Identity follows the locomotive across address changes.
public sealed record SurveySpeedProfile(string LocoId, int SpeedStep, bool Forward,
    double Mean, SurveySample[] Samples, double DistanceMm, DateTimeOffset MeasuredAt);

internal static class SurveySpeedStore
{
    static readonly object Gate = new();
    static string FileName(AppPaths paths) => Path.Combine(paths.ConfigRootPath, "survey-speeds.json");

    static List<SurveySpeedProfile> Read(AppPaths paths)
    {
        var path = FileName(paths);
        if (!File.Exists(path)) return [];
        return JsonSerializer.Deserialize<List<SurveySpeedProfile>>(File.ReadAllText(path), JsonSerializerOptions.Web)
            ?? throw new InvalidDataException("Invalid survey profiles");
    }

    public static SurveySpeedProfile[] ForLocomotive(AppPaths paths, string id)
    {
        lock (Gate)
            return Read(paths).Where(s => s.LocoId == id)
                .OrderBy(s => s.SpeedStep).ThenByDescending(s => s.Forward).ToArray();
    }

    public static void Save(AppPaths paths, string id, int address, SurveyReading reading, CancellationToken token)
    {
        if (!reading.Complete) throw new InvalidOperationException("Incomplete survey");
        lock (Gate)
        {
            token.ThrowIfCancellationRequested();
            PrecisionStopPlanner.Cruise(paths, address, out var current);
            if (string.IsNullOrWhiteSpace(id) || current != id)
                throw new InvalidOperationException("Survey locomotive changed");

            var all = Read(paths);
            var now = DateTimeOffset.UtcNow;
            void Update(bool forward, double? mean, SurveySample[] samples)
            {
                if (mean == null) return;
                all.RemoveAll(s => s.LocoId == id && s.SpeedStep == reading.SpeedStep && s.Forward == forward);
                all.Add(new(id, reading.SpeedStep, forward, mean.Value, samples, reading.Reference.DistanceMm, now));
            }
            Update(reading.OutboundForward, reading.OutboundMean, reading.OutboundSamples);
            Update(!reading.OutboundForward, reading.InboundMean, reading.InboundSamples);
            var path = FileName(paths);
            var tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.WriteAllText(tmp, JsonSerializer.Serialize(all, JsonSerializerOptions.Web));
                token.ThrowIfCancellationRequested();
                File.Move(tmp, path, overwrite: true);
            }
            finally { if (File.Exists(tmp)) File.Delete(tmp); }
        }
    }
}
