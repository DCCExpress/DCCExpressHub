using System.Diagnostics;

namespace DCCExpressHub.Net.Web;

public sealed record SurveyReference(ushort First, ushort Second, double DistanceMm);
public sealed record SurveyReading(SurveyReference Reference, int SpeedStep, double? Seconds, double? MmPerSecond);

// Passive observer only. Route authority, stopping and cancellation stay with MovementRuntime.
public sealed class TrackSurvey(SurveyReference reference, int speedStep)
{
    readonly object _gate = new();
    long? _first, _second;
    bool _invalid, _moving;

    public static Dictionary<int, int> Sensors(MovementPlanModel plan)
    {
        if (plan.Blocks.Length < 2) return [];
        return plan.Resources.SelectMany(r => r.Detectors.Append(r.SensorAddress ?? 0)
                .Select(address => (address, r.NodeIndex)))
            .Where(s => s.address is > 0 and <= 65535 && s.address != plan.Blocks[0].SensorAddress &&
                        s.address != plan.Blocks[^1].SensorAddress)
            .GroupBy(s => s.address)
            .Where(g => g.Select(x => x.NodeIndex).Distinct().Count() == 1)
            .ToDictionary(g => g.Key, g => g.First().NodeIndex ?? -1);
    }

    public static bool Fits(SurveyReference pair, MovementPlanModel plan)
    {
        if (pair.First == 0 || pair.Second == 0 || pair.First == pair.Second ||
            !double.IsFinite(pair.DistanceMm) || pair.DistanceMm <= 0 || plan.Blocks.Length < 2)
            return false;
        var sensors = Sensors(plan);
        // A segment can contain several detectors without a known internal order.
        // In that case the actual ON edges establish the order.
        return sensors.TryGetValue(pair.First, out var a) && sensors.TryGetValue(pair.Second, out var b) && a <= b;
    }

    public void Throttle(int speed)
    {
        lock (_gate)
        {
            _moving = speed == speedStep && speed > 0;
            if (!_moving && _first != null && _second == null) _invalid = true;
        }
    }

    public void OnEntry(ushort address, long ticks)
    {
        if (address != reference.First && address != reference.Second) return;
        lock (_gate)
        {
            if (!_moving || _second != null) _invalid = true;
            else if (address == reference.First && _first == null) _first = ticks;
            else if (address == reference.Second && _first < ticks) _second = ticks;
            else _invalid = true;
        }
    }

    public SurveyReading Result()
    {
        lock (_gate)
        {
            double? seconds = !_invalid && _first is long start && _second is long end
                ? Stopwatch.GetElapsedTime(start, end).TotalSeconds : null;
            var speed = PrecisionBrakingProfile.TrialSpeed(reference.DistanceMm, seconds);
            return new(reference, speedStep, seconds, speed > 0 ? speed : null);
        }
    }
}
