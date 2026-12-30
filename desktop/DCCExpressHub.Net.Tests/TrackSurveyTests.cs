using DCCExpressHub.Net.Web;
using System.Diagnostics;

static class TrackSurveyTests
{
    public static void Run()
    {
        var source = new MovementPlanResourceModel { SensorAddress = 1, NodeIndex = 0 };
        var target = new MovementPlanResourceModel { SensorAddress = 4, NodeIndex = 3 };
        var plan = new MovementPlanModel {
            Blocks = [source, target],
            Resources = [source, new() { Detectors = [12, 9], NodeIndex = 1 },
                new() { Detectors = [7, 9], NodeIndex = 2 }, target]
        };
        var pair = new SurveyReference(12, 7, 500);
        if (!TrackSurvey.Fits(pair, plan) || TrackSurvey.Fits(new(7, 12, 500), plan) ||
            TrackSurvey.Fits(new(1, 7, 500), plan) || !TrackSurvey.Fits(new(12, 4, 500), plan) ||
            TrackSurvey.Fits(new(9, 7, 500), plan) || TrackSurvey.Fits(new(12, 12, 500), plan) ||
            TrackSurvey.Fits(new(12, 7, 0), plan) || TrackSurvey.Fits(new(12, 99, 500), plan))
            throw new Exception("Invalid reference path");
        var section = new MovementPlanModel {
            Blocks = [source, target],
            Resources = [source, new() { Detectors = [5], NodeIndex = 1 },
                new() { Detectors = [5], NodeIndex = 2 }, target]
        };
        var boundaries = TrackSurvey.ReverseMarkers(section, false);
        if (!TrackSurvey.Fits(new(5, 4, 500, 3), section) || boundaries[4] != 5 || boundaries[5] != 1 ||
            TrackSurvey.ReverseMarkers(section, true)[5] != 5 || TrackSurvey.Fits(new(5, 4, 500, 4), section))
            throw new Exception("Repeated section boundaries");
        var grades = SurveySample.Evaluate([97, 100, 105, 94.99, 103.01, 105.01]);
        if (!grades.Select(s => s.Grade).SequenceEqual(["good", "good", "fair", "outlier", "fair", "outlier"]))
            throw new Exception("Survey thresholds");
        var series = new TrackSurvey(pair with { RoundTrips = 3, AutoRetry = true }, 55);
        SurveyReading Measure(double mmS)
        {
            if (series.Result().MmPerSecond != null) series.Next(pair);
            series.Throttle(55);
            series.OnEntry(12, 100);
            series.OnEntry(7, 100 + (long)(500 * Stopwatch.Frequency / mmS));
            return series.CompletePass();
        }
        foreach (var sample in new[] { 52.04, 53.04, 50.93, 53.03, 52.19 }) Measure(sample);
        var bad = Measure(49.14);
        if (!bad.RetryPending || bad.Complete || bad.NeedsOutbound || !bad.NeedsInbound ||
            bad.InboundSamples[2].Grade != "outlier" || Math.Abs(bad.InboundMean!.Value - 53.035) > .001)
            throw new Exception("Szergej outlier");
        var transit = Measure(42);
        var replaced = Measure(53.05);
        if (transit.Outbound.Length != 3 || !transit.RetryPending || replaced.RetryPending || !replaced.Complete ||
            Math.Abs(replaced.InboundMean!.Value - 53.04) > .001 || Math.Abs(replaced.OutboundMean!.Value - 51.72) > .001)
            throw new Exception("Survey replacement and average");
        series = new TrackSurvey(pair with { RoundTrips = 3, AutoRetry = true }, 55);
        foreach (var sample in new[] { 50, 50, 50, 50, 40, 50, 38, 50, 40 }) Measure(sample);
        var exhausted = Measure(50);
        if (exhausted.RetryPending || exhausted.Complete || !exhausted.NeedsOutbound)
            throw new Exception("Retry limit");

        var survey = new TrackSurvey(pair, 48);
        survey.Throttle(48);
        survey.OnEntry(12, 100);
        survey.OnEntry(22, 200);
        survey.OnEntry(7, 100 + 5 * Stopwatch.Frequency);
        survey.Throttle(0);
        if (survey.Result() is not { Seconds: 5, MmPerSecond: 100 })
            throw new Exception("Reference speed");
        foreach (var mode in new[] { "stop", "reverse", "repeat", "missing", "speed" })
        {
            survey = new TrackSurvey(pair, 48);
            survey.Throttle(48);
            if (mode == "reverse") survey.OnEntry(7, 50);
            survey.OnEntry(12, 100);
            if (mode == "repeat") survey.OnEntry(12, 200);
            if (mode == "stop") survey.Throttle(0);
            if (mode == "speed") survey.Throttle(30);
            survey.Throttle(48);
            if (mode != "missing") survey.OnEntry(7, 100 + 5 * Stopwatch.Frequency);
            if (survey.Result().MmPerSecond != null) throw new Exception("Invalid measurement: " + mode);
        }
    }
}
