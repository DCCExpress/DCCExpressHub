using DCCExpressHub.Net.Web;
using static DCCExpressHub.Net.Web.PrecisionBrakingProfile;

static class PrecisionBrakingTests
{
    public static void Run()
    {
        TestDelayedStopCorrection();
        TestLockedReferences();
        LocomotiveBrakingTests.Run();
        if (TrialSpeed(720, 18) != 40 || TrialSpeed(720, 20) != 36 ||
            TrialSpeed(720, null) != 0 || TrialSpeed(720, 0.05) != 0 ||
            TrialSpeed(720, 600) != 0 || TrialSpeed(0, 18) != 0 ||
            TrialSpeed(double.NaN, 18) != 0 ||
            PlanHold([], 60, "reverse", TrialSpeed(720, null), 380) != new HoldPlan(0, "missing_input"))
            throw new Exception("Each trial leg needs a fresh, valid sensor measurement");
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

        Console.WriteLine("Precision braking prediction and verification: PASS");
    }

    static void TestLockedReferences()
    {
        var training = new PrecisionBrakingTraining();
        var index = 0;
        Trial Measure(string direction, double speed, double target, double actual, double seconds) =>
            new(55, direction, speed, target, actual, DateTimeOffset.UnixEpoch.AddSeconds(++index), seconds);
        HoldPlan Reverse(double speed = 61) => training.Plan(55, "reverse", speed, 380, 400, 20);
        HoldPlan Forward() => training.Plan(55, "forward", 65, 410, 430, 20);
        void Accept(Trial sample, HoldPlan plan, bool approve = false)
        {
            if (sample.CommandedRampSeconds != plan.Seconds ||
                training.Record(sample, plan.Reason, false, approve) is string)
                throw new Exception($"Unexpected rejection: {sample}, {plan}");
        }
        var reverseBase = Measure("reverse", 61, 380, 135, 0);
        var forwardBase = Measure("forward", 65, 410, 125, 0);
        Accept(reverseBase, Reverse());
        Accept(forwardBase, Forward());
        var first = Reverse();
        var good = Measure("reverse", 61, 380, 360, first.Seconds);
        if (first.Reason != "predicted" || Math.Abs(first.Seconds - 245d / 61) > 1e-8 ||
            training.Record(good, first.Reason, false, true) != "braking_both_directions_required" ||
            training.CanApprove || training.Samples.Count != 2)
            throw new Exception("Both directions require independent refinements before approval");
        Accept(good, first);
        var second = Forward();
        Accept(Measure("forward", 65, 410, 390, second.Seconds), second, true);
        if (!training.CanApprove) throw new Exception("Two pairs should be approvable");

        // A protective immediate stop on the third reverse pass must never
        // overwrite the directional baseline or the -20 mm correction.
        var saved = training.Samples.ToArray();
        var guard = Reverse(65.761);
        if (guard != new HoldPlan(0, "speed_changed") ||
            training.Record(Measure("reverse", 65.761, 380, 135, 0), guard.Reason, false, false) != "braking_skip_required" ||
            !training.Skip(guard.Reason) || training.CanApprove || !training.Skipped ||
            !training.Samples.SequenceEqual(saved) ||
            Learn(training.Samples).Single(p => p.Direction == "reverse").LastErrorMm != -20)
            throw new Exception("Outlier stops must be excluded from learning and approval");
        var forward = Forward();
        Accept(Measure("forward", 65, 410, 410, forward.Seconds), forward);
        var resumed = Reverse();
        if (resumed.Reason != "predicted" || Math.Abs(resumed.Seconds - 265d / 61) > 1e-8 ||
            training.Reference("reverse")?.ActualDistanceMm != 135)
            throw new Exception("A skipped stop lost the last good correction");
        Accept(Measure("reverse", 61, 380, 380, resumed.Seconds), resumed);

        var keepForward = training.Samples.Where(t => t.Direction == "forward").ToArray();
        if (!training.RequestBaseline("reverse") || training.RequestBaseline("forward") ||
            training.CanApprove || Forward().Reason != "predicted" || Reverse(0).Reason != "missing_input" ||
            training.Skip("missing_input") || Reverse(68) != new HoldPlan(0, "baseline") ||
            training.Record(Measure("reverse", 68, 380, 0, 0), "baseline", false, false) == null ||
            training.Reference("reverse")?.ActualDistanceMm != 135 || training.PendingBaseline != "reverse")
            throw new Exception("A request or invalid measurement discarded an existing reference");
        Accept(Measure("reverse", 68, 380, 140, 0), Reverse(68));
        if (training.PendingBaseline != null || training.CanApprove ||
            training.Reference("reverse")?.ActualDistanceMm != 140 ||
            !training.Samples.Where(t => t.Direction == "forward").SequenceEqual(keepForward) ||
            training.Samples.Count(t => t.Direction == "reverse") != 1)
            throw new Exception("Remeasure only the requested direction after a valid stop");

        var slower = Reverse(65);
        Accept(Measure("reverse", 65, 380, 370, slower.Seconds), slower);
        var faster = Reverse(71);
        if (faster.Reason != "predicted" || faster.Seconds > 240d / 71 ||
            Reverse(72).Reason != "speed_changed" || !training.CanApprove)
            throw new Exception("Use the fixed reference and cap the adjustment across the speed band");

        var zero = new PrecisionBrakingTraining();
        zero.Record(forwardBase with { ActualDistanceMm = 410 }, "baseline", false, false);
        var plan = zero.Plan(55, "forward", 65, 410, 430, 20);
        if (plan != new HoldPlan(0, "predicted") ||
            zero.Record(Measure("forward", 65, 410, 405, 0), plan.Reason, false, false) != null)
            throw new Exception("Zero-delay refinement should remain a refinement");
        var options = System.Text.Json.JsonSerializerOptions.Web;
        var json = System.Text.Json.JsonSerializer.Serialize(zero.Samples, options);
        var read = System.Text.Json.JsonSerializer.Deserialize<Trial[]>(json, options)!;
        if (read[1].IsBaseline != false || Learn(read).Single().BaselineStoppingDistanceMm != 410 ||
            !forwardBase.ReferenceStop || !json.Contains("\"isBaseline\":true"))
            throw new Exception("Explicit and legacy reference markers must round-trip");
    }

    static void TestDelayedStopCorrection()
    {
        const double speed = 39.81;
        var samples = new List<Trial>();
        Trial Stop(double front, double hold) => new(60, "reverse", speed, 380, front,
            DateTimeOffset.UnixEpoch.AddMinutes(samples.Count), hold);
        HoldPlan Next(bool supervised = true, double approach = speed) =>
            PlanHold(samples, 60, "reverse", approach, 380, 400, 20, supervised);

        var baseline = Stop(70, 0) with { ApproachMillimetersPerSecond = 38.02 };
        samples.Add(baseline);
        var initial = Next().Seconds;
        if (Math.Abs(initial - 7.787) > .001) throw new Exception("Unexpected initial delay");
        var observation = Stop(306, initial);
        if (AssessMeasurement([], observation) != null ||
            AssessMeasurement([baseline with { Direction = "forward" }], observation) != null ||
            AssessMeasurement([baseline with { DccStep = 50 }], observation) != null ||
            AssessMeasurement([baseline with { TargetDistanceMm = 390 }], observation) != null ||
            AssessMeasurement([baseline with { ApproachMillimetersPerSecond = 32 }], observation) != null ||
            AssessMeasurement(samples, Stop(74, initial)) != null ||
            AssessMeasurement(samples, Stop(230, initial)) != null)
            throw new Exception("Incompatible measurements must not allow a longer brake delay");
        var checkedStop = AssessMeasurement(samples, observation)
            ?? throw new Exception("Lost the measured progress after the delayed stop");
        samples.Add(checkedStop);
        samples.Add(Stop(370, 3.768) with { Direction = "forward" });
        var hold = Next();
        if (!NeedsVerification(samples) || Next(false).Reason != "inconsistent" ||
            Next(approach: 43).Reason != "speed_changed" ||
            PlanHold(samples, 60, "reverse", speed, 380, 399, 20, true).Reason != "invalid_geometry" ||
            hold.Reason != "verifying" || Math.Abs(hold.Seconds - (initial + 74 / speed)) > 1e-8 ||
            Learn(samples).Single(x => x.Direction == "reverse").NextHold != hold)
            throw new Exception("Correction must be supervised, visible in the preview and direction-specific");
        if (AssessMeasurement(samples, Stop(292, hold.Seconds)) != null ||
            AssessMeasurement(samples, Stop(391, hold.Seconds)) != null)
            throw new Exception("Do not trust inconsistent successive measurements");

        // Simulate a constant local coasting rate different from the approach.
        var local = (306 - 70) / initial;
        for (var i = 0; i < 3 && NeedsVerification(samples); i++)
        {
            hold = Next();
            if (hold.Seconds <= initial || hold.Reason != "verifying")
                throw new Exception("Correction reverted to the immediate-stop baseline");
            samples.Add(AssessMeasurement(samples, Stop(70 + hold.Seconds * local, hold.Seconds))
                ?? throw new Exception("Consistent verification rejected"));
        }
        if (NeedsVerification(samples) || samples[^1].VerifiedCoastMmS is not double verified ||
            Math.Abs(local - verified) > 1e-8 || Math.Abs(samples[^1].ActualDistanceMm - 380) > 10 ||
            Math.Abs(Next(false).Seconds * verified + 70 - 380) > 1e-8)
            throw new Exception("Verified stop did not converge");
        var json = System.Text.Json.JsonSerializer.Serialize(samples);
        var saved = System.Text.Json.JsonSerializer.Deserialize<Trial[]>(json)!;
        if (saved.Any(t => t.VerificationPending) || saved[^1].CoastMmS != verified ||
            PlanHold(saved, 60, "reverse", speed, 380) != Next(false) ||
            PlanHold([baseline, observation], 60, "reverse", speed, 380).Reason != "inconsistent")
            throw new Exception("Saved verification or legacy profile behavior changed");
    }
}
