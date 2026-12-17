namespace DCCExpressHub.Net.Web;

/// <summary>
/// Pure, locomotive-specific brake learning mathematics. This class never issues
/// a locomotive command and does not modify Movement, Dispatcher or SwitchMan.
/// A trial is accepted only after a human has measured its actual stop offset.
/// </summary>
public static class PrecisionBrakingProfile
{
    public sealed record SpeedPoint(int DccStep, double MillimetersPerSecond);

    public sealed record CalibratedSpeeds(double Forward, double Reverse)
    {
        public double For(string direction) => direction switch
        {
            "forward" => Forward,
            "reverse" => Reverse,
            _ => 0
        };
    }

    // Outbound refers to the original speed calibration route, which can
    // have the opposite orientation to the current braking test route.
    public static CalibratedSpeeds? ReadSpeeds(string? outboundDirection,
        IEnumerable<CalibrationResultRow> rows, int step)
    {
        if (outboundDirection is not ("forward" or "reverse") || step is < 1 or > 126)
            return null;
        var matches = rows.Where(r => r is not null && r.SpeedStep == step &&
            r.ElapsedMs > 0 && double.IsFinite(r.MillimetersPerSecond) &&
            r.MillimetersPerSecond > 0).ToArray();
        var outbound = matches.Where(r => r.Direction == "outbound").ToArray();
        var inbound = matches.Where(r => r.Direction == "return").ToArray();
        if (outbound.Length != 1 || inbound.Length != 1) return null;
        var a = outbound[0].MillimetersPerSecond;
        var b = inbound[0].MillimetersPerSecond;
        return outboundDirection == "forward" ? new(a, b) : new(b, a);
    }

    public sealed record Trial(
        int DccStep,
        string Direction,
        double ApproachMillimetersPerSecond,
        double TargetDistanceMm,
        double ActualDistanceMm,
        DateTimeOffset MeasuredAt,
        double? CommandedRampSeconds = null);

    public sealed record LearnedPoint(
        int DccStep,
        string Direction,
        double MillimetersPerSecond,
        double EstimatedStoppingDistanceMm,
        int Samples,
        double? BaselineStoppingDistanceMm = null,
        double? LastErrorMm = null,
        HoldPlan? NextHold = null,
        double? EstimatedDecelerationMmS2 = null,
        double? LastTargetMm = null);

    public sealed record HoldPlan(double Seconds, string Reason);

    // Task.Delay accepts at most UInt32.MaxValue - 1 ms. Reject corrupt
    // durations rather than silently truncating a valid physical prediction.
    static bool ValidDuration(double? seconds) =>
        seconds is >= 0 && seconds.Value * 1000 <= uint.MaxValue - 1;

    internal static double? ImmediateFront(Trial t)
    {
        if (!ValidDuration(t.CommandedRampSeconds)) return null;
        var front = t.ActualDistanceMm -
            t.ApproachMillimetersPerSecond * t.CommandedRampSeconds!.Value;
        return double.IsFinite(front) && front >= 0 ? front : null;
    }

    // Every experiment must record the speed-hold time that caused its stop.
    // Legacy measurements without this field cannot be used for control.
    public static HoldPlan PlanHold(IEnumerable<Trial> trials,
        int dccStep, string direction, double speedMmS, double targetMm,
        double? blockLengthMm = null, double frontClearanceMm = 0)
    {
        if (speedMmS <= 0 || !double.IsFinite(speedMmS) ||
            targetMm is <= 0 or > 10000 || !double.IsFinite(targetMm))
            return new(0, "missing_input");
        if (blockLengthMm is double length &&
            (!double.IsFinite(length) || !double.IsFinite(frontClearanceMm) ||
             frontClearanceMm < 0 || targetMm > length - frontClearanceMm))
            return new(0, "invalid_geometry");
        var last = trials.Where(t => t.DccStep == dccStep &&
            t.Direction == direction && ValidDuration(t.CommandedRampSeconds) &&
            ValidTrial(t)).MaxBy(t => t.MeasuredAt);
        if (last is null) return new(0, "baseline");

        // A different approach velocity changes the braking distance itself.
        // Avoid extrapolating a single stop across a large speed change.
        var previousSpeed = last.ApproachMillimetersPerSecond;
        if (Math.Abs(speedMmS - previousSpeed) > previousSpeed * 0.05)
            return new(0, "speed_changed");
        // Both positions refer to the same leading end. Subtracting the
        // detector offset from only one of them would double-count it.
        if (ImmediateFront(last) is not double baseMm)
            return new(0, "inconsistent");
        // The target already reserves the front clearance. Only coast over
        // the distance left after reserving the measured immediate stop.
        var required = (targetMm - baseMm) / speedMmS;
        if (required < 0) return new(0, "too_fast");
        if (!ValidDuration(required)) return new(0, "invalid_duration");
        return new(required, "predicted");
    }

    public static bool ValidSpeedPoint(SpeedPoint point) =>
        point.DccStep is >= 1 and <= 126 &&
        double.IsFinite(point.MillimetersPerSecond) &&
        point.MillimetersPerSecond > 0;

    public static double? SpeedAtStep(
        IEnumerable<SpeedPoint> speedCalibration,
        int dccStep)
    {
        if (dccStep is < 1 or > 126)
            return null;

        var points = speedCalibration
            .Where(ValidSpeedPoint)
            .GroupBy(point => point.DccStep)
            .Select(group => new SpeedPoint(
                group.Key,
                group.Average(point => point.MillimetersPerSecond)))
            .OrderBy(point => point.DccStep)
            .ToArray();

        if (points.Length == 0)
            return null;

        if (dccStep <= points[0].DccStep)
            return points[0].MillimetersPerSecond;

        if (dccStep >= points[^1].DccStep)
            return points[^1].MillimetersPerSecond;

        for (var i = 1; i < points.Length; i++)
        {
            if (dccStep > points[i].DccStep)
                continue;

            var before = points[i - 1];
            var after = points[i];
            var fraction = (double)(dccStep - before.DccStep) /
                           (after.DccStep - before.DccStep);
            return before.MillimetersPerSecond +
                   fraction * (after.MillimetersPerSecond -
                               before.MillimetersPerSecond);
        }

        return null;
    }

    public static bool ValidTrial(Trial trial) =>
        trial.DccStep is >= 1 and <= 126 &&
        trial.Direction is "forward" or "reverse" &&
        double.IsFinite(trial.ApproachMillimetersPerSecond) &&
        trial.ApproachMillimetersPerSecond > 0 &&
        double.IsFinite(trial.TargetDistanceMm) &&
        trial.TargetDistanceMm > 0 &&
        double.IsFinite(trial.ActualDistanceMm) &&
        trial.ActualDistanceMm >= 0;

    /// <summary>
    /// Keep the latest immediate front position separate from delayed stops.
    /// </summary>
    public static IReadOnlyList<LearnedPoint> Learn(IEnumerable<Trial> trials)
    {
        return trials.Where(ValidTrial)
            .GroupBy(t => (t.DccStep, t.Direction))
            .Select(group =>
            {
                var ordered = group.OrderBy(t => t.MeasuredAt).ToArray();
                var last = ordered[^1];
                var baseline = ordered.LastOrDefault(t => t.CommandedRampSeconds == 0);
                // Display only. The leading end may already be inside the block
                // at sensor ON, so its final position only approximates travel.
                double? deceleration = null;
                if (baseline is { ActualDistanceMm: > 0 })
                {
                    var v = baseline.ApproachMillimetersPerSecond;
                    var estimate = -v * v / (2 * baseline.ActualDistanceMm);
                    if (double.IsFinite(estimate)) deceleration = estimate;
                }
                var preview = ValidDuration(last.CommandedRampSeconds)
                    ? PlanHold([last], last.DccStep, last.Direction,
                        last.ApproachMillimetersPerSecond, last.TargetDistanceMm)
                    : null;
                return new LearnedPoint(last.DccStep, last.Direction,
                    last.ApproachMillimetersPerSecond,
                    ImmediateFront(last) ?? baseline?.ActualDistanceMm ?? last.ActualDistanceMm,
                    ordered.Length, baseline?.ActualDistanceMm,
                    last.ActualDistanceMm - last.TargetDistanceMm,
                    preview, deceleration, last.TargetDistanceMm);
            })
            .OrderBy(point => point.Direction, StringComparer.Ordinal)
            .ThenBy(point => point.MillimetersPerSecond)
            .ToArray();
    }

    /// <summary>
    /// Estimates the distance needed to stop from the measured physical speed.
    /// Does not extrapolate to unmeasured higher speeds (fail closed).
    /// </summary>
    public static double? EstimatedStopDistance(
        IEnumerable<LearnedPoint> learned,
        string direction,
        double speedMmPerSecond)
    {
        if (direction is not ("forward" or "reverse") ||
            !double.IsFinite(speedMmPerSecond) ||
            speedMmPerSecond <= 0)
            return null;

        var points = learned
            .Where(p => p.Direction == direction &&
                        double.IsFinite(p.MillimetersPerSecond) &&
                        p.MillimetersPerSecond > 0 &&
                        double.IsFinite(p.EstimatedStoppingDistanceMm) &&
                        p.EstimatedStoppingDistanceMm >= 0 &&
                        p.Samples > 0)
            .OrderBy(p => p.MillimetersPerSecond)
            .ToArray();

        if (points.Length == 0 ||
            speedMmPerSecond > points[^1].MillimetersPerSecond)
            return null;

        if (speedMmPerSecond <= points[0].MillimetersPerSecond)
            return points[0].EstimatedStoppingDistanceMm;

        for (var i = 1; i < points.Length; i++)
        {
            if (speedMmPerSecond > points[i].MillimetersPerSecond)
                continue;
            var low = points[i - 1];
            var high = points[i];
            var span = high.MillimetersPerSecond - low.MillimetersPerSecond;
            if (span <= 0)
                return Math.Max(low.EstimatedStoppingDistanceMm,
                                high.EstimatedStoppingDistanceMm);

            var fraction =
                (speedMmPerSecond - low.MillimetersPerSecond) / span;
            return Math.Max(0,
                low.EstimatedStoppingDistanceMm +
                fraction * (high.EstimatedStoppingDistanceMm -
                            low.EstimatedStoppingDistanceMm));
        }

        return null;
    }

    /// <summary>
    /// Positive value means the model predicts stopping beyond the target.
    /// Caller must not infer route authority or clearance from this result.
    /// </summary>
    public static double? PredictedStopErrorMm(
        IEnumerable<LearnedPoint> learned,
        string direction,
        double speedMmPerSecond,
        double targetDistanceMm)
    {
        if (!double.IsFinite(targetDistanceMm) || targetDistanceMm <= 0)
            return null;
        var predicted = EstimatedStopDistance(
            learned, direction, speedMmPerSecond);
        return predicted.HasValue
            ? predicted.Value - targetDistanceMm
            : null;
    }
}
