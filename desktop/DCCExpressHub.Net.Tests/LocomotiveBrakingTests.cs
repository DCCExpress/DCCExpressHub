using DCCExpressHub.Net.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using static DCCExpressHub.Net.Web.PrecisionBrakingProfile;

static class LocomotiveBrakingTests
{
    static void Check(bool valid, string message)
    {
        if (!valid) throw new Exception(message);
    }

    public static void Run()
    {
        using var temp = new TempLayout();
        var paths = new AppPaths(temp.Root);
        var locoFile = Path.Combine(paths.ConfigRootPath, "locos.json");
        var layoutFile = Path.Combine(paths.ConfigRootPath, "layout.json");
        var loco = JsonNode.Parse("""
            {"id":"test","name":"Test","address":7,"cruisingSpeed":55,
             "locomotiveLengthMm":115,"wagonsLengthMm":220,"length":335,
             "trainConsistMode":"push","entireTrainDetectable":false,"trainClearanceMarginMm":30,
             "precisionBraking":{"validated":false}}
            """)!.AsObject();
        var saved = loco["precisionBraking"]!.AsObject();
        // Previous build: an edit deactivated two approved pairs without deleting them.
        var start = DateTimeOffset.UnixEpoch;
        Trial Sample(string direction, int i, double hold) =>
            new Trial(55, direction, 60, 380, 140 + 60 * hold, start.AddSeconds(i), hold)
            { IsBaseline = hold == 0 };
        var original = new[] { Sample("forward", 1, 0), Sample("reverse", 2, 0),
            Sample("forward", 3, 4), Sample("reverse", 4, 4) };
        saved["trials"] = JsonSerializer.SerializeToNode(original, JsonSerializerOptions.Web);
        var token = PrecisionBrakingStorage.SoloConfirmationToken(loco);
        Check(token != null, "Old paired trials should allow explicit solo confirmation");
        var changed = loco.DeepClone().AsObject();
        changed["address"] = 8;
        Check(!PrecisionBrakingStorage.ConfirmSolo(changed, token!), "Stale engine confirmation");
        changed = loco.DeepClone().AsObject();
        changed["precisionBraking"]!["trials"]![3]!["actualDistanceMm"] = 370;
        Check(!PrecisionBrakingStorage.ConfirmSolo(changed, token!), "Changed samples cannot reuse confirmation");
        changed["precisionBraking"]!["trials"]!.AsArray().RemoveAt(0);
        Check(PrecisionBrakingStorage.SoloConfirmationToken(changed) == null, "Incomplete history");
        changed = loco.DeepClone().AsObject();
        changed["precisionBraking"]!.AsObject().Remove("validated");
        Check(PrecisionBrakingStorage.SoloConfirmationToken(changed) == null, "Uncertified historical data");

        var src = new MovementPlanResourceModel { BlockId = 1, SensorAddress = 11 };
        var dest = new MovementPlanResourceModel { BlockId = 2, SensorAddress = 12 };
        var route = new MovementPlanModel { Direction = "forward", Blocks = [src, dest],
            Legs = [new() { Index = 0, From = src, To = dest, ArrivalReferenceDirection = "reverse" }] };
        PrecisionStopPlanner Planner(string anchor = "auto", int offset = 0)
        {
            File.WriteAllText(locoFile, "[" + loco.ToJsonString() + "]");
            File.WriteAllText(layoutFile, JsonSerializer.Serialize(new { layers = new[] { new { elements = new object[]
            {
                new { id = 1, type = "trackblock", length = 600, sensorAddress = 11 },
                new { id = 2, type = "trackblock", length = 460, sensorAddress = 12,
                    precisionStops = new { reverse = new { anchor, offsetMm = offset } } }
            } } } }));
            return new PrecisionStopPlanner(paths);
        }
        void Expect(bool forward, double front, double measured, string anchor = "auto", int offset = 0)
        {
            var (error, holds) = Planner(anchor, offset).Plan(route, 7, forward, 55);
            var plan = holds?[0];
            Check(error == null && plan != null && plan.TargetMm == front && plan.BaseStopMm == measured &&
                Math.Abs(plan.HoldSeconds - (front - measured) / 60) < 1e-8, $"Wrong {anchor} prediction: {plan} {error}");
        }
        void Edit(string key, JsonNode value)
        {
            var next = loco.DeepClone().AsObject();
            next[key] = value;
            next["precisionBraking"] = new JsonObject { ["validated"] = true, ["trials"] = new JsonArray(),
                ["sensorDistanceMm"] = 900 };
            PrecisionBrakingStorage.Merge(loco, next);
            loco = next;
        }
        Check(Planner().Plan(route, 7, false, 55).Error?.Contains("unapproved") == true, "No automatic recovery");
        Check(PrecisionBrakingStorage.ConfirmSolo(loco, token!) &&
            !PrecisionBrakingStorage.ConfirmSolo(loco, token!), "Operator confirmation must be single-use");
        Expect(true, 445, 360);
        Expect(false, 445, 140);
        Expect(true, 397.5, 360, "center");
        Expect(false, 405, 140, "front", 55);
        Expect(false, 355, 140, "rear", 20);
        Check(Planner("rear", 20).Plan(route, 7, true, 55).Error?.Contains("too_fast") == true,
            "Leading wagons cannot fit inside a shorter stopping distance");

        Edit("trainConsistMode", "pull");
        Expect(true, 445, 140);
        Expect(false, 445, 360);
        Edit("entireTrainDetectable", true);
        Expect(false, 445, 140);
        Edit("wagonsLengthMm", 320);
        Check(Planner().Plan(route, 7, true, 55).Error?.Contains("too_short") == true, "Full train still has to fit");
        Edit("wagonsLengthMm", 0);
        Expect(false, 445, 140);
        foreach (var key in new[] { "invert", "address", "locomotiveLengthMm", "trainDetectionOffsetMm" })
        {
            var edited = loco.DeepClone().AsObject();
            edited[key] = key == "invert" ? JsonValue.Create(true) : JsonValue.Create(9);
            PrecisionBrakingStorage.Merge(loco, edited);
            var profile = edited["precisionBraking"]!;
            Check(profile["validated"]?.GetValue<bool>() != true && profile["trials"]!.AsArray().Count == 4 &&
                PrecisionBrakingStorage.SoloConfirmationToken(edited) == null, "Known engine mismatch " + key);
        }

        // Old train-front measurements already include the wagon offset.
        loco["wagonsLengthMm"] = 100;
        loco["trainConsistMode"] = "push";
        loco["entireTrainDetectable"] = false;
        loco["precisionBraking"]!["trials"] = JsonSerializer.SerializeToNode(original, JsonSerializerOptions.Web);
        Expect(true, 445, 140);
        Edit("wagonsLengthMm", 150);
        Expect(true, 445, 190);
        Edit("wagonsLengthMm", 120);
        Expect(true, 445, 160);
        Expect(false, 445, 140);
        Check(loco["precisionBraking"]!["sensorDistanceMm"]!.GetValue<int>() == 900, "Lost route setting");
        Console.WriteLine("Solo braking, consist edits, direction, detection and historical confirmation: PASS");
    }
}
