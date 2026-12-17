using DCCExpressHub.Net.Web;
using static DCCExpressHub.Net.Web.PrecisionBrakingProfile;

static class PrecisionBrakingTests
{
    public static void Run()
    {
        var samples = new List<Trial>();
        void Check(double seconds, string reason, string direction = "forward",
            double speed = 200, double target = 900, int step = 20)
        {
            var actual = PlanHold(samples, step, direction, speed, target);
            if (actual.Reason != reason || Math.Abs(seconds - actual.Seconds) > 1e-8 ||
                !double.IsFinite(actual.Seconds))
                throw new Exception($"Expected {reason} {seconds}, got {actual}");
        }
        var first = new Trial(20, "forward", 200, 900, 150, DateTimeOffset.UnixEpoch, 0);
        Check(0, "baseline");
        samples.Add(first with { CommandedRampSeconds = null });
        samples.Add(first with { CommandedRampSeconds = double.NaN });
        samples.Add(first with { ActualDistanceMm = double.NaN });
        Check(0, "baseline");
        samples.Clear();
        samples.Add(first);
        Check(3.75, "predicted");
        Check(0, "baseline", step: 21);
        Check(0, "baseline", "reverse");
        Check(0, "missing_input", speed: 0);
        Check(0, "missing_input", target: double.NaN);
        Check(0, "too_fast", target: 120);
        Check(0, "predicted", target: 150);
        Check(6.25, "predicted", target: 1400);
        if (PlanHold(samples, 20, "forward", 200, 1400, 1440, 40).Seconds != 6.25 ||
            PlanHold(samples, 20, "forward", 200, 1400, 1439, 40).Reason != "invalid_geometry")
            throw new Exception("Hold must preserve the block-end clearance");
        Check(0, "speed_changed", speed: 211);
        Check(750.0 / 205, "predicted", speed: 205);
        var reverse = new Trial(20, "reverse", 180, 640, 100, first.MeasuredAt.AddSeconds(1), 0);
        samples.Add(reverse);
        Check(3, "predicted", "reverse", 180, 640);
        Check(3.75, "predicted");
        samples.Add(first with { ActualDistanceMm = 897, CommandedRampSeconds = 3.75,
            MeasuredAt = first.MeasuredAt.AddSeconds(2) });
        Check(3.765, "predicted");
        var point = Learn(samples).Single(p => p.Direction == "forward");
        if (point.BaselineStoppingDistanceMm != 150 || point.LastErrorMm != -3 || point.LastTargetMm != 900 ||
            point.NextHold?.Seconds != 3.765 || point.Samples != 2)
            throw new Exception("Verification changed the immediate-stop baseline or preview");
        samples.Add(first with { ActualDistanceMm = 910, CommandedRampSeconds = 3.765,
            MeasuredAt = first.MeasuredAt.AddSeconds(3) });
        Check(3.715, "predicted");
        samples.Add(first with { ActualDistanceMm = 100, CommandedRampSeconds = 3.75,
            MeasuredAt = first.MeasuredAt.AddSeconds(4) });
        Check(0, "inconsistent");

        samples.Clear();
        var slow = new Trial(20, "reverse", 46.9, 390, 105, DateTimeOffset.UnixEpoch, 0);
        samples.Add(slow);
        Check(285 / 46.9, "predicted", "reverse", 46.9, 390);
        // A previous 5s hold left the train 70 mm short.
        samples.Add(slow with { ActualDistanceMm = 320, CommandedRampSeconds = 5,
            MeasuredAt = slow.MeasuredAt.AddSeconds(1) });
        var corrected = 5 + 70 / 46.9;
        Check(corrected, "predicted", "reverse", 46.9, 390);
        samples.Add(slow with { ActualDistanceMm = 390, CommandedRampSeconds = corrected,
            MeasuredAt = slow.MeasuredAt.AddSeconds(2) });
        Check(corrected, "predicted", "reverse", 46.9, 390);
        var verified = Learn(samples).Single();
        if (verified.NextHold is null || Math.Abs(verified.NextHold.Seconds - corrected) > 1e-8 ||
            verified.BaselineStoppingDistanceMm != 105 ||
            verified.LastErrorMm != 0 || verified.EstimatedStoppingDistanceMm >= 100)
            throw new Exception("Long holds must survive verification without contaminating the baseline");
        samples.Add(slow with { ActualDistanceMm = 390, ApproachMillimetersPerSecond = 47,
            CommandedRampSeconds = corrected, MeasuredAt = slow.MeasuredAt.AddSeconds(3) });
        var afterDelay = Learn(samples).Single();
        if (afterDelay.BaselineStoppingDistanceMm != 105 ||
            afterDelay.EstimatedDecelerationMmS2 is not double estimate ||
            Math.Abs(estimate + 46.9 * 46.9 / 210) > 1e-8)
            throw new Exception("Delayed measurements must preserve the baseline speed and distance");
        if (Learn([first with { ActualDistanceMm = 0 }]).Single().EstimatedDecelerationMmS2 != null ||
            Learn([first with { CommandedRampSeconds = 1 }]).Single().EstimatedDecelerationMmS2 != null)
            throw new Exception("A positive immediate stop is required for deceleration");
        samples.Clear();
        samples.Add(first with { ApproachMillimetersPerSecond = double.Epsilon });
        Check(0, "invalid_duration", speed: double.Epsilon);

        CalibrationResultRow[] rows = [new(20, "outbound", 5000, 200),
            new(20, "return", 5500, 180), new(30, "outbound", 4000, 250)];
        if (ReadSpeeds("reverse", rows, 20) != new CalibratedSpeeds(180, 200) ||
            ReadSpeeds("forward", rows, 20) != new CalibratedSpeeds(200, 180) ||
            ReadSpeeds("forward", rows, 30) != null || ReadSpeeds(null, rows, 20) != null ||
            ReadSpeeds("forward", [..rows, rows[0]], 20) != null)
            throw new Exception("Speed calibration must resolve both directions at this step");
        Console.WriteLine("Precision braking prediction and verification: PASS");
    }
}
