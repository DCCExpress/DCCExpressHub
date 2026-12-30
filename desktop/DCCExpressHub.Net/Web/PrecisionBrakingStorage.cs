using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using static DCCExpressHub.Net.Web.PrecisionBrakingProfile;

namespace DCCExpressHub.Net.Web;

// Only data already held by the backend can carry braking authority.
public static class PrecisionBrakingStorage
{
    internal static string EngineIdentity(JsonObject loco) => JsonSerializer.Serialize(new[]
    {
        loco["id"]?.ToString(), loco["address"]?.ToString(), (loco["locomotiveLengthMm"] ?? loco["length"])?.ToString(),
        loco["invert"]?.GetValueKind() == JsonValueKind.True ? "true" : "false", loco["trainDetectionOffsetMm"]?.ToString() ?? "0"
    });

    public static void Merge(JsonObject previous, JsonObject loco)
    {
        if (previous["precisionBraking"]?.DeepClone() is not JsonObject stored) return;
        var sameEngine = EngineIdentity(previous) == EngineIdentity(loco);
        var consistChanged = previous["wagonsLengthMm"]?.ToString() != loco["wagonsLengthMm"]?.ToString() ||
            previous["trainConsistMode"]?.ToString() != loco["trainConsistMode"]?.ToString() ||
            previous["entireTrainDetectable"]?.ToString() != loco["entireTrainDetectable"]?.ToString();

        // Before the first consist edit, remember what older measurements
        // included. Never apply the length of the original wagons twice.
        if (consistChanged && sameEngine && stored["validated"]?.GetValueKind() == JsonValueKind.True &&
            stored["trials"] is JsonArray trials)
        {
            foreach (var trial in trials.OfType<JsonObject>())
            {
                if (trial["measuredLeadingWagonsMm"] != null) continue;
                var direction = trial["direction"]?.ToString();
                if (direction is not ("forward" or "reverse")) continue;
                var leading = PrecisionStopPlanner.LeadingWagons(previous, direction);
                if (leading < 0)
                {
                    stored["validated"] = false;
                    break;
                }
                trial["measuredLeadingWagonsMm"] = leading;
            }
        }
        // A known identity mismatch cannot be confirmed as a wagon-only edit.
        if (!sameEngine) stored.Remove("validated");
        if (loco["precisionBraking"] is not JsonObject updated)
        {
            loco["precisionBraking"] = stored;
            return;
        }

        // Preserve the route selected in the editor even when it was opened
        // before the latest operator approval.
        updated.Remove("validated");
        updated.Remove("trials");
        foreach (var entry in stored)
            if (!updated.ContainsKey(entry.Key))
                updated[entry.Key] = entry.Value?.DeepClone();
    }

    // One-time recovery for paired measurements deactivated by older builds.
    // The operator must explicitly attest that the measurements were solo.
    // Bind that confirmation to the exact on-disk samples and engine settings.
    public static string? SoloConfirmationToken(JsonObject loco)
    {
        var step = PrecisionStopPlanner.Cruise(loco);
        if (step == 0 || loco["precisionBraking"] is not JsonObject saved ||
            saved["validated"]?.GetValueKind() != JsonValueKind.False ||
            saved["trials"] is not JsonArray { Count: >= 4 } trials) return null;

        var session = new PrecisionBrakingTraining();
        try
        {
            foreach (var item in trials)
            {
                var sample = item?.Deserialize<Trial>(JsonSerializerOptions.Web);
                if (sample?.IsBaseline == null || sample.MeasuredLeadingWagonsMm != null ||
                    sample.DccStep != step || sample.MeasuredAt == default ||
                    sample.ActualDistanceMm > 20000 || sample.TargetDistanceMm is < 10 or > 10000)
                    return null;
                var plan = session.Plan(step, sample.Direction, sample.ApproachMillimetersPerSecond,
                    sample.TargetDistanceMm, null, 0);
                if (sample.CommandedRampSeconds is not double delay ||
                    Math.Abs(plan.Seconds - delay) > 1e-6 ||
                    sample.IsBaseline != (plan.Reason == "baseline") ||
                    session.Record(sample with { VerifiedCoastMmS = null }, plan.Reason, true, false) != null ||
                    session.Samples[^1].VerifiedCoastMmS != sample.VerifiedCoastMmS)
                    return null;
            }
        }
        catch (JsonException) { return null; }
        if (!session.CanApprove) return null;
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            EngineIdentity(loco) + trials.ToJsonString())));
    }

    public static bool ConfirmSolo(JsonObject loco, string token)
    {
        if (string.IsNullOrEmpty(token) || SoloConfirmationToken(loco) != token) return false;
        var profile = loco["precisionBraking"]!.AsObject();
        foreach (var sample in profile["trials"]!.AsArray())
            sample!["measuredLeadingWagonsMm"] = 0;
        profile["validated"] = true;
        profile["updatedAt"] = DateTimeOffset.UtcNow.ToString("O");
        return true;
    }
}
