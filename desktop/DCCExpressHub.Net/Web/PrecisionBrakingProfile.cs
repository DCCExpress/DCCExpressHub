using System.Text.Json.Serialization;

namespace DCCExpressHub.Net.Web;

/// <summary>
/// Pure, locomotive-specific brake learning mathematics. This class never issues
/// a locomotive command and does not modify Movement, Dispatcher or SwitchMan.
/// A trial is accepted only after a human has measured its actual stop offset.
/// </summary>
public static class PrecisionBrakingProfile
{
    public sealed record SpeedPoint(int DccStep, double MillimetersPerSecond);

    // Each leg needs its own departure OFF and destination ON. Zero requests
    // an immediate stop and prevents recording a sample without valid timing.
    public static double TrialSpeed(double distanceMm, double? elapsedSeconds)
    {
        if (elapsedSeconds is not (> 0.05 and < 600)) return 0;
        var speed = distanceMm / elapsedSeconds.Value;
        return double.IsFinite(speed) && speed > 0 ? speed : 0;
    }

    public sealed record Trial(
        int DccStep,
        string Direction,
        double ApproachMillimetersPerSecond,
        double TargetDistanceMm,
        double ActualDistanceMm,
        DateTimeOffset MeasuredAt,
        double? CommandedRampSeconds = null)
    {
        // Distance already included in the measured front position due to
        // undetected wagons ahead of the locomotive. New solo trials use 0.
        // Null preserves legacy measurements with their original consist.
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public double? MeasuredLeadingWagonsMm { get; init; }

        // Older profiles only recorded the delay. A refinement can legitimately
        // use zero seconds when the reference stop already reaches the target.
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public bool? IsBaseline { get; init; }
        [JsonIgnore] public bool ReferenceStop => CommandedRampSeconds == 0 && IsBaseline != false;

        // The approach is measured between sensors. A local coasting speed
        // needs two agreeing delayed stops and a measured zero-delay stop.
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public double? VerifiedCoastMmS { get; init; }

        [JsonIgnore] public bool VerificationPending { get; init; }
        [JsonIgnore] public double CoastMmS => VerifiedCoastMmS ?? ApproachMillimetersPerSecond;
    }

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
        double? LastTargetMm = null,
        double? VerifiedCoastMmS = null);

    public sealed record HoldPlan(double Seconds, string Reason);

    // Task.Delay accepts at most UInt32.MaxValue - 1 ms. Reject corrupt
    // durations rather than silently truncating a valid physical prediction.
    static bool ValidDuration(double? seconds) =>
        seconds is >= 0 && seconds.Value * 1000 <= uint.MaxValue - 1;

    internal static double? ImmediateFront(Trial t)
    {
        if (!ValidDuration(t.CommandedRampSeconds)) return null;
        var front = t.ActualDistanceMm - t.CoastMmS * t.CommandedRampSeconds!.Value;
        // Avoid rejecting an exact zero because of division/multiplication round-off.
        return double.IsFinite(front) && front >= -1e-8 ? Math.Max(0, front) : null;
    }

    static bool SimilarSpeed(double value, double reference) =>
        Math.Abs(value - reference) <= reference * 0.05;

    // Called only for a new, supervised measurement. Old profiles never
    // acquire a new braking model just because the software was updated.
    public static Trial? AssessMeasurement(IReadOnlyList<Trial> session, Trial sample)
    {
        if (!ValidTrial(sample) || !ValidDuration(sample.CommandedRampSeconds)) return null;
        if (sample.CommandedRampSeconds == 0) return sample;
        var same = session.Where(t => t.Direction == sample.Direction &&
            t.DccStep == sample.DccStep && t.TargetDistanceMm == sample.TargetDistanceMm).ToArray();
        var prior = same.LastOrDefault();
        // Crossing the model's zero boundary by a few mm must not bypass
        // the independent check on the next pass.
        var checking = prior is { VerificationPending: true } or { VerifiedCoastMmS: not null };
        if (!checking && ImmediateFront(sample) is not null) return sample;
        var baseline = same.LastOrDefault(t => t.ReferenceStop);
        if (baseline == null || baseline.ActualDistanceMm <= 0 ||
            !SimilarSpeed(sample.ApproachMillimetersPerSecond, baseline.ApproachMillimetersPerSecond) ||
            sample.CommandedRampSeconds is not > 0) return null;

        var progress = sample.ActualDistanceMm - baseline.ActualDistanceMm;
        var error = sample.TargetDistanceMm - sample.ActualDistanceMm;
        // Never extrapolate further than the progress actually demonstrated.
        if (progress <= 0 || progress < Math.Abs(error)) return null;
        var observed = progress / sample.CommandedRampSeconds.Value;
        if (!double.IsFinite(observed) || observed <= 0 ||
            observed >= sample.ApproachMillimetersPerSecond) return null;

        if (checking)
        {
            if (prior?.CommandedRampSeconds is not > 0) return null;
            var previous = (prior.ActualDistanceMm - baseline.ActualDistanceMm) /
                prior.CommandedRampSeconds.Value;
            if (!SimilarSpeed(observed, previous)) return null;
            if (Math.Abs(error) <= 10)
                return sample with { VerifiedCoastMmS = observed };
        }
        else
        {
            // Only a small model discrepancy (the existing "good" band)
            // can start a correction. Reject stale speeds and gross misentries.
            var expected = sample.ApproachMillimetersPerSecond * sample.CommandedRampSeconds.Value;
            if (expected - sample.ActualDistanceMm > 20) return null;
        }
        return sample with { VerificationPending = true };
    }

    public static bool NeedsVerification(IEnumerable<Trial> session) =>
        session.GroupBy(t => (t.DccStep, t.Direction)).Any(group => group.Last().VerificationPending);

    // Every experiment must record the speed-hold time that caused its stop.
    // Legacy measurements without this field cannot be used for control.
    public static HoldPlan PlanHold(IEnumerable<Trial> trials,
        int dccStep, string direction, double speedMmS, double targetMm,
        double? blockLengthMm = null, double frontClearanceMm = 0, bool supervised = false)
    {
        if (speedMmS <= 0 || !double.IsFinite(speedMmS) ||
            targetMm is <= 0 or > 10000 || !double.IsFinite(targetMm))
            return new(0, "missing_input");
        if (blockLengthMm is double length &&
            (!double.IsFinite(length) || !double.IsFinite(frontClearanceMm) ||
             frontClearanceMm < 0 || targetMm > length - frontClearanceMm))
            return new(0, "invalid_geometry");
        var same = trials.Where(t => t.DccStep == dccStep &&
            t.Direction == direction && ValidDuration(t.CommandedRampSeconds) &&
            ValidTrial(t));
        var last = same.MaxBy(t => t.MeasuredAt);
        if (last is null) return new(0, "baseline");

        // Compare supervised runs with a fixed reference, never a moving
        // threshold that can drift or oscillate between two good approaches.
        // Preserve the stricter consecutive check for local coast verification.
        var reference = supervised
            ? same.FirstOrDefault(t => t.IsBaseline == true && t.ReferenceStop && t.TargetDistanceMm == targetMm)
            : null;
        var previousSpeed = last.ApproachMillimetersPerSecond;
        var changed = !SimilarSpeed(speedMmS, previousSpeed);
        if (!SimilarSpeed(speedMmS, reference?.ApproachMillimetersPerSecond ?? previousSpeed) ||
            (changed && (last.VerificationPending || last.VerifiedCoastMmS != null)))
            return new(0, "speed_changed");
        if (last.VerificationPending)
        {
            if (!supervised || targetMm != last.TargetDistanceMm) return new(0, "inconsistent");
            // Correct the stop the operator actually observed. Do not invent
            // a negative stopping distance or silently repeat the baseline.
            var held = last.CommandedRampSeconds!.Value;
            var change = (targetMm - last.ActualDistanceMm) / Math.Max(previousSpeed, speedMmS);
            var next = held + Math.Min(change, held * 0.25);
            return ValidDuration(next) ? new(next, "verifying") : new(0, "invalid_duration");
        }
        // Both positions refer to the same leading end. Subtracting the
        // detector offset from only one of them would double-count it.
        if (ImmediateFront(last) is not double baseMm)
            return new(0, "inconsistent");
        // The target already reserves the front clearance. Only coast over
        // the distance left after reserving the measured immediate stop.
        var coast = last.VerifiedCoastMmS ?? speedMmS;
        // If two measurements fall on opposite sides of the reference band,
        // never lengthen the delay beyond the baseline prediction on that pass.
        if (changed && reference != null)
        {
            baseMm = Math.Max(baseMm, reference.ActualDistanceMm);
            coast = Math.Max(speedMmS, previousSpeed);
        }
        var required = (targetMm - baseMm) / coast;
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
        (trial.MeasuredLeadingWagonsMm is null or (>= 0 and <= 100000)) &&
        double.IsFinite(trial.ApproachMillimetersPerSecond) &&
        trial.ApproachMillimetersPerSecond > 0 &&
        (trial.VerifiedCoastMmS is not double verified ||
            (verified > 0 && verified < trial.ApproachMillimetersPerSecond &&
                trial.CommandedRampSeconds > 0)) &&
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
                var baseline = ordered.LastOrDefault(t => t.ReferenceStop);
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
                    ? PlanHold(ordered, last.DccStep, last.Direction,
                        last.ApproachMillimetersPerSecond, last.TargetDistanceMm, supervised: true)
                    : null;
                return new LearnedPoint(last.DccStep, last.Direction,
                    last.ApproachMillimetersPerSecond,
                    ImmediateFront(last) ?? baseline?.ActualDistanceMm ?? last.ActualDistanceMm,
                    ordered.Length, baseline?.ActualDistanceMm,
                    last.ActualDistanceMm - last.TargetDistanceMm,
                    preview, deceleration, last.TargetDistanceMm, last.VerifiedCoastMmS);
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
