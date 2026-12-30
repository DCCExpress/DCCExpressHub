using System.Text.Json;
using System.Text.Json.Nodes;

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
}
