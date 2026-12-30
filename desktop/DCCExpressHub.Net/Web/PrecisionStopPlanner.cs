using System.Text.Json;
using System.Text.Json.Nodes;
using static DCCExpressHub.Net.Web.PrecisionBrakingProfile;

namespace DCCExpressHub.Net.Web;

// StopPlan uses the leading end of the entire train. The delay is measured
// from detector ON, which may be later when undetectable wagons lead.
public sealed class PrecisionStopPlanner
{
    public sealed record StopPlan(string Loco, string Block, string Direction, int Step,
        double BlockMm, double TargetMm, double SpeedMmS, double BaseStopMm, double HoldSeconds,
        double TrialApproachMmS, double? MeasurementMm = null);

    public record Row(int Address, string Loco, string Block, string Direction, int Step,
        double TrainMm, double BlockMm, double MarginMm, double? HoldSeconds, string? Error)
    {
        [System.Text.Json.Serialization.JsonIgnore]
        public StopPlan? Plan { get; init; }
    }
    readonly JsonObject[] _locos;
    readonly JsonObject[] _blocks;
    readonly JsonArray? _routeTable;
    static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public PrecisionStopPlanner(AppPaths paths)
    {
        _locos = (JsonNode.Parse(File.ReadAllText(Path.Combine(paths.ConfigRootPath, "locos.json")))
            as JsonArray ?? throw new InvalidDataException()).OfType<JsonObject>().ToArray();
        var layers = JsonNode.Parse(File.ReadAllText(Path.Combine(paths.ConfigRootPath, "layout.json")))?["layers"]
            as JsonArray ?? throw new InvalidDataException();
        _routeTable = (layers.Parent?["routeTopology"] as JsonObject)?["routeTable"] as JsonArray;
        _blocks = layers.OfType<JsonObject>().SelectMany(l => (l["elements"] as JsonArray ?? new JsonArray())
            .OfType<JsonObject>()).Where(b => b["type"]?.ToString() == "trackblock").ToArray();
    }

    static int Id(JsonObject o, string key) => int.TryParse(o[key]?.ToString(), out var n) ? n : 0;
    static double Mm(JsonObject o, string key, double fallback = -1) =>
        o[key] is null ? fallback : double.TryParse(o[key]?.ToString(),
            System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture,
            out var n) && double.IsFinite(n) && n >= 0 && n <= 100000 ? n : -1;

    // Pull/push describes decoder forward, independently of the block's orientation.
    internal static double LeadingWagons(JsonObject loco, string direction)
    {
        var wagons = Mm(loco, "wagonsLengthMm", 0);
        if (wagons <= 0) return wagons;
        var mode = loco["trainConsistMode"]?.ToString() ?? "pull";
        var detection = loco["entireTrainDetectable"]?.GetValueKind();
        if (mode is not ("push" or "pull") ||
            detection is not (null or JsonValueKind.False or JsonValueKind.True)) return -1;
        if (detection == JsonValueKind.True) return 0;
        var leading = (direction == "forward") == (mode == "push");
        return leading ? wagons : 0;
    }

    internal static int Cruise(JsonObject loco)
    {
        var max = loco["maxSpeed"] == null ? 126 : Math.Min(126,Id(loco,"maxSpeed"));
        var step = loco["cruisingSpeed"] == null ? Math.Min(20,max) : Id(loco,"cruisingSpeed");
        return max is >= 1 and <= 126 && step >= 1 && step <= max ? step : 0;
    }

    internal static int Cruise(AppPaths paths, int address) => Cruise(paths, address, out _);

    internal static int Cruise(AppPaths paths, int address, out string? locoId)
    {
        locoId = null;
        var file = Path.Combine(paths.ConfigRootPath,"locos.json");
        if (!File.Exists(file)) return 0;
        var list = JsonNode.Parse(File.ReadAllText(file))!.AsArray();
        var loco = list.OfType<JsonObject>().SingleOrDefault(l => Id(l,"address") == address);
        locoId = loco?["id"]?.ToString();
        return loco == null ? 0 : Cruise(loco);
    }

    internal static Trial[] Approved(JsonObject loco)
    {
        if (loco["precisionBraking"] is not JsonObject saved ||
            saved["validated"] is not JsonValue flag || !flag.TryGetValue<bool>(out var ok) || !ok ||
            saved["trials"] is not JsonArray trials) return [];
        return trials.Deserialize<Trial[]>(Web)?.Where(t => t != null && ValidTrial(t)).ToArray() ?? [];
    }

    public int StepFor(int address) => _locos.SingleOrDefault(l => Id(l,"address") == address) is { } loco ? Cruise(loco) : 0;

    static Row Evaluate(JsonObject loco, JsonObject block, Trial[] trials, string direction, int step,
        bool stop, int? sensor, string blockDirection)
    {
        var engine = Mm(loco,"locomotiveLengthMm", Mm(loco, "length"));
        var wagons = Mm(loco,"wagonsLengthMm",0);
        var length = Mm(block,"length");
        var margin = Mm(loco,"trainClearanceMarginMm",30);
        var train = engine + wagons;
        Row Result(string? error, double? seconds = null) => new(Id(loco,"address"),
            loco["name"]?.ToString() ?? "", block["name"]?.ToString() ?? block["text"]?.ToString() ?? $"#{Id(block,"id")}", direction, step,
            train, length, margin, seconds, error);
        if (Id(loco,"address") is < 1 or > 9999) return Result("invalid_address");
        if (engine <= 1 || wagons < 0 || margin < 0 || margin > 2000) return Result("train_size");
        if (length <= 1) return Result("block_size");
        if (Id(block,"sensorAddress") is < 1 or > 65535 ||
            sensor.HasValue && sensor.Value != Id(block,"sensorAddress")) return Result("sensor");
        if (train + margin > length) return Result("too_short");
        if (!stop) return Result(null);
        if (step == 0 || step != Cruise(loco)) return Result("direction_speed");
        if (trials.Length == 0) return Result("unapproved");
        var last = trials.Where(t => t.Direction == direction && t.DccStep == step)
            .MaxBy(t => t.MeasuredAt);
        if (last == null) return Result("direction_speed");
        // The layout reference selects the stopping point. Decoder direction
        // selects the measured braking profile independently of train orientation.
        var stops = block["precisionStops"];
        if (stops != null && stops is not JsonObject) return Result("invalid_geometry");
        var rule = stops?[blockDirection];
        if (rule != null && rule is not JsonObject) return Result("invalid_geometry");
        var offset = rule is JsonObject spec ? Mm(spec,"offsetMm") : -1;
        var target = (rule == null ? "auto" : rule["anchor"]?.ToString()) switch
        {
            "auto" => length - margin / 2,
            "center" => (length + train) / 2,
            "front" when offset >= 0 => length - offset,
            "rear" when offset >= 0 => train + offset,
            _ => double.NaN
        };
        if (!double.IsFinite(target) || target - train < margin / 2 || length - target < margin / 2)
            return Result("stop_position");
        // Convert only the hold calculation to the trial's reference frame.
        // The fit, stop rule, clearance and error checks stay train-relative.
        var leading = LeadingWagons(loco, direction);
        if (leading < 0) return Result("invalid_geometry");
        var delta = leading - (last.MeasuredLeadingWagonsMm ?? leading);
        if (ImmediateFront(last) is not double measured || measured + delta < 0)
            return Result("inconsistent");
        var hold = PlanHold(trials, step, direction, last.ApproachMillimetersPerSecond,
            target - delta, length - delta, margin / 2);
        if (hold.Reason != "predicted") return Result(hold.Reason);
        if (Math.Abs(last.ActualDistanceMm - last.TargetDistanceMm) > Math.Min(target - train, length - target))
            return Result("stop_error");
        var row = Result(null, hold.Seconds);
        return row with { Plan = new StopPlan(row.Loco, row.Block, direction, step,
            length, target, last.CoastMmS, measured + delta, hold.Seconds, last.ApproachMillimetersPerSecond) };
    }

    // The saved distance is for one specific OFF → ON path. A precision
    // movement stops at each leg, so never apportion a multi-leg trial.
    // Diagnostic metadata must not change route eligibility or the hold.
    double? MeasurementDistance(JsonObject loco, MovementPlanModel plan, MovementPlanLegModel leg)
    {
        if (_routeTable == null || loco["precisionBraking"] is not JsonObject saved ||
            saved["routeRef"] is not JsonObject route ||
            loco["entireTrainDetectable"]?.GetValueKind() == JsonValueKind.True && Mm(loco, "wagonsLengthMm", 0) > 0 ||
            leg.From.NodeIndex is not int first || leg.To.NodeIndex is not int last ||
            first < 0 || last <= first || last >= plan.RouteNodes.Length) return null;
        var distance = Mm(saved, "sensorDistanceMm");
        var from = Id(route, "fromBlockId");
        var to = Id(route, "toBlockId");
        var reverse = leg.From.BlockId == to && leg.To.BlockId == from;
        if (distance <= 0 || !reverse && (leg.From.BlockId != from || leg.To.BlockId != to)) return null;
        try
        {
            var reference = route.Deserialize<MovementRouteRefModel>(Web);
            if (reference == null || reference.ViaBlockIds is not { Length: 0 }) return null;
            var candidates = _routeTable.OfType<JsonObject>().Where(r =>
                Id(r, "fromBlockId") == from && Id(r, "toBlockId") == to);
            var selected = MovementPlanBuilder.SelectRoute(new() { RouteRef = reference },
                JsonSerializer.SerializeToElement(candidates));
            if (!selected.TryGetProperty("blockPath", out var path) || path.GetArrayLength() != 2 ||
                !selected.TryGetProperty("nodes", out var nodes) || nodes.GetArrayLength() != last - first + 1)
                return null;
            for (var i = 0; i < nodes.GetArrayLength(); i++)
                if (nodes[i].GetString() != plan.RouteNodes[reverse ? last - i : first + i]) return null;
            return distance;
        }
        catch (Exception ex) when (ex is InvalidOperationException or JsonException or FormatException or KeyNotFoundException)
        {
            // Stale or incomplete trial route. The validated braking data still applies.
            return null;
        }
    }

    public (string? Error, Dictionary<int,StopPlan>? Holds) Plan(MovementPlanModel plan, int address, bool forward, int step)
    {
        var loco = _locos.SingleOrDefault(l => Id(l,"address") == address);
        if (loco == null) return ($"Precision braking #{address}: locomotive missing",null);
        var trials = Approved(loco);
        var direction = forward ? "forward" : "reverse";
        var holds = new Dictionary<int,StopPlan>();
        if (plan.Blocks.Length == 0 || plan.Legs.Length == 0)
            return ("precision_destination_missing",null);
        for (var index = -1; index < plan.Legs.Length; index++)
        {
            var leg = index < 0 ? null : plan.Legs[index];
            var b = leg?.To ?? plan.Blocks[0];
            var block = _blocks.SingleOrDefault(x => Id(x,"id") == b.BlockId);
            if (block == null) return ($"Precision braking: {b.Name} missing",null);
            var reference = leg?.ArrivalReferenceDirection ?? plan.Direction;
            if (reference is not ("forward" or "reverse")) return ("precision_direction_missing",null);
            var row = Evaluate(loco,block,trials,direction,step,leg != null,b.SensorAddress ?? 0,reference);
            if (row.Error != null)
            {
                var name = string.IsNullOrWhiteSpace(row.Block) ? b.Name : row.Block;
                var role = leg == null ? "source" : index == plan.Legs.Length - 1 ? "destination" : "via";
                var position = row.Error is "block_size" or "too_short" ? $" [{role}]" : "";
                return ($"Precision braking: {row.Loco} #{address} / {name} / {direction} DCC {step}{position}: {row.Error} ({row.TrainMm} + {row.MarginMm} / {row.BlockMm} mm)",null);
            }
            if (leg != null && row.Plan != null)
                holds[leg.Index] = row.Plan with { MeasurementMm = MeasurementDistance(loco, plan, leg) };
        }
        return holds.Count == plan.Legs.Length
            ? (null,holds) : ("precision_destination_missing",null);
    }

    public IEnumerable<Row> Check(IReadOnlySet<int> addresses)
    {
        var placed = _locos.Where(l => addresses.Contains(Id(l,"address")) &&
            l["active"]?.GetValueKind() != JsonValueKind.False).ToArray();
        var duplicates = placed.GroupBy(l => Id(l, "address")).Where(g => g.Count() > 1)
            .Select(g => g.Key).ToHashSet();
        foreach (var loco in placed)
        {
            var trials = Approved(loco);
            var step = Cruise(loco);
            foreach (var direction in new[]{"forward","reverse"})
            foreach (var block in _blocks)
            {
                var result = Evaluate(loco,block,trials,direction,step,true,null,direction);
                yield return duplicates.Contains(result.Address) ? result with { Error = "invalid_address" } : result;
            }
        }
    }
}
