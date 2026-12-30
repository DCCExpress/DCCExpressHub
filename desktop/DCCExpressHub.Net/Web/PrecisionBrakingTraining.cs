using static DCCExpressHub.Net.Web.PrecisionBrakingProfile;

namespace DCCExpressHub.Net.Web;

/// <summary>One supervised session, one locomotive and cruise step. The runtime
/// owns the lock. Only accepted measurements may enter the approved profile.</summary>
public sealed class PrecisionBrakingTraining
{
    readonly List<Trial> _samples = new();
    public IReadOnlyList<Trial> Samples => _samples;
    public string? PendingBaseline { get; private set; }
    public bool Skipped { get; private set; }

    public Trial? Reference(string? direction) =>
        _samples.FirstOrDefault(t => t.Direction == direction && t.IsBaseline == true);

    public bool RequestBaseline(string direction)
    {
        if (PendingBaseline != null || Reference(direction) == null) return false;
        PendingBaseline = direction;
        return true;
    }

    public HoldPlan Plan(int step, string direction, double speed, double target,
        double? length, double clearance)
    {
        Skipped = false;
        // A requested replacement is only committed when the new position
        // is accepted. Even the remeasurement needs valid sensor timing.
        return PlanHold(PendingBaseline == direction ? [] : _samples,
            step, direction, speed, target, length, clearance, supervised: true);
    }

    public bool Skip(string? reason)
    {
        if (reason != "speed_changed") return false;
        Skipped = true;
        return true;
    }

    static bool Complete(IEnumerable<Trial> samples) =>
        samples.Any(t => t.Direction == "forward" && t.IsBaseline == false) &&
        samples.Any(t => t.Direction == "reverse" && t.IsBaseline == false) &&
        !NeedsVerification(samples);

    public bool CanApprove => !Skipped && PendingBaseline == null && Complete(_samples);

    // Check both the combined record/approve action and a later approval
    // against the same rules. Failed submissions leave both directions intact.
    public string? Record(Trial sample, string? reason, bool confirmPosition, bool approve)
    {
        if (reason == "speed_changed") return "braking_skip_required";
        if (reason is not ("baseline" or "predicted" or "verifying") ||
            !ValidTrial(sample) || sample.ActualDistanceMm <= 0 ||
            _samples.Any(t => t.DccStep != sample.DccStep))
            return "braking_measurement_inconsistent";

        var baseline = reason == "baseline";
        var reference = Reference(sample.Direction);
        var replacing = PendingBaseline == sample.Direction;
        if (baseline != (reference == null || replacing) ||
            (baseline && sample.CommandedRampSeconds != 0) ||
            (!baseline && reference!.TargetDistanceMm != sample.TargetDistanceMm))
            return "braking_measurement_inconsistent";

        var row = AssessMeasurement(_samples, sample with { IsBaseline = baseline, MeasuredLeadingWagonsMm = 0 });
        if (row == null) return "braking_measurement_inconsistent";
        if (ImmediateFront(sample) == null && !confirmPosition) return "braking_confirm_position";
        if (approve)
        {
            var next = _samples.Append(row);
            if (NeedsVerification(next)) return "braking_verification_pending";
            if (baseline || PendingBaseline != null || !Complete(next))
                return "braking_both_directions_required";
        }

        if (replacing)
        {
            _samples.RemoveAll(t => t.Direction == sample.Direction);
            PendingBaseline = null;
        }
        _samples.Add(row);
        Skipped = false;
        return null;
    }
}
