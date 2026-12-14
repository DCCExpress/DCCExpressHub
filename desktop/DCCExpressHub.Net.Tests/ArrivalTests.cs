using System.Reflection;
using System.Text.Json;
using DCCExpressHub.Net.CommandCenter;
using DCCExpressHub.Net.Web;
using Microsoft.Extensions.Logging.Abstractions;

internal static class ArrivalTests
{
    static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
    }

    public static async Task Run()
    {
        await Parallel.ForEachAsync(Enumerable.Range(0, 64),
            new ParallelOptions { MaxDegreeOfParallelism = 4 },
            async (n, _) => await Scenario((n & 1) != 0, (n & 2) != 0, (n & 4) != 0,
                (n & 8) != 0, (n & 16) != 0, (n & 32) == 0 ? "" : "arrived"));
        foreach (var stop in new[] { "afterLeave", "reedPulse", "waitLeave" })
            await Scenario(false, true, true, stop == "reedPulse", false, stop);
        await Scenario(true, false, true, false, true, "doubleFlip");
        await Scenario(true, true, true, true, true, "doubleFlip");
        await Scenario(true, true, true, false, false, "before");
        Console.WriteLine("Movement arrival, orientation, STOP and persistence: 70 scenarios PASS");
        for (int n = 0; n < 16; n++)
            await Scenario((n & 1) != 0, (n & 2) != 0, (n & 4) != 0, (n & 8) != 0, false, "manual");
        Console.WriteLine("Manual tracking, reed and occupancy, reference flips: 16 scenarios PASS");
    }

    static async Task Scenario(bool reversed, bool forward, bool flip, bool reed, bool via, string stop)
    {
        using var temp = new TempLayout();
        var env = new AppPaths(temp.Root);
        var direction = forward ? "forward" : "reverse";
        var arrival = flip ? (forward ? "reverse" : "forward") : direction;
        var doubleFlip = stop == "doubleFlip";
        var complete = stop == "" || doubleFlip;
        var count = via ? 3 : 2;
        var nodes = new[] { "A", "B", "C" }.Take(count).ToArray();
        var blocks = nodes.Select((name, i) => new { id = i + 1, name, nodeIndex = i }).ToArray();
        var elements = blocks.SelectMany(b => new object[] {
            new { b.id, type = "trackblock", text = b.name, sensorAddress = b.id + 10 },
            new { id = b.id + 10, type = "tracksensor", address = b.id + 10 }
        });
        var edges = new List<object>();
        if (flip)
            edges.Add(new { from = "A", to = "B", locoDirection = direction,
                referenceDirections = new { departure = direction, arrival } });
        else
            edges.Add(new { from = "A", to = "B", locoDirection = direction });
        if (doubleFlip)
            edges.Add(new { from = "B", to = "C", locoDirection = arrival,
                referenceDirections = new { departure = arrival, arrival = direction } });
        else if (via) edges.Add(new { from = "B", to = "C", locoDirection = arrival });
        var route = new { fromBlockId = 1, toBlockId = count, locoDirection = direction,
            arrivalDirection = doubleFlip ? direction : arrival, nodes, blockPath = blocks, edgePath = edges };
        File.WriteAllText(Path.Combine(env.ConfigRootPath, "layout.json"), JsonSerializer.Serialize(new {
            layers = new[] { new { elements } },
            routeTopology = new { graph = new { ready = true, nodes = nodes.Select(name => new { name }) },
                routeTable = new[] { route } }
        }));

        var state = new HubState { TrackPower = true };
        var layout = new LayoutRuntime(env, state);
        Check(layout.SaveDetectionMode(reed ? "reed" : "occupancy"), "detection mode");
        var cc = DispatchProxy.Create<ICommandCenter, TestStation>();
        var switches = new SwitchManManager();
        var dispatcher = new DispatcherRuntime(layout, cc, switches, NullLogger<DispatcherRuntime>.Instance);
        var events = new TrainEventRuntime(env, NullLogger<TrainEventRuntime>.Instance);
        var movement = new MovementRuntime(layout, dispatcher, switches, new(env), events, cc, state,
            env, new(), new(), NullLogger<MovementRuntime>.Instance);
        var tracking = new TrainTrackingRuntime(env, layout, state, cc, movement, NullLogger<TrainTrackingRuntime>.Instance);
        layout.SetBlock(1, "", 7);
        state.SetLocoOrientationReversed(7, reversed);
        if (!reed)
        {
            layout.SetSensor(11, true);
            layout.SetSensor(12, false);
            if (via) layout.SetSensor(13, false);
        }

        string description = $"rev={reversed} fwd={forward} flip={flip} reed={reed} via={via} stop={stop}";
        if (stop == "manual")
        {
            state.Locos[7] = new(7, 25, forward ^ reversed, 0);
            var initial = tracking.Snapshot();
            Check(initial.Ready && initial.Locos.Single(l => l.LocoAddress == 7).CurrentBlockId == 1,
                "tracking start " + description + string.Join(", ", initial.ReadinessIssues));
            if (!reed) layout.SetSensor(11, false);
            layout.SetSensor(12, true);
            void Verify()
            {
                var snapshot = tracking.Snapshot();
                Check(snapshot.Locos.Single(l => l.LocoAddress == 7).CurrentBlockId == 2 &&
                    layout.BlocksForPersistence().Single(b => b.LocoAddress == 7).Id == 2 &&
                    state.IsLocoOrientationReversed(7) == (reversed ^ flip),
                    description + JsonSerializer.Serialize(snapshot));
            }
            Verify();
            layout.SetSensor(12, true);
            Verify();
            return;
        }
        // A stale marker cannot promote or overwrite the active reservation.
        var marker = RuntimeBlock.TargetLocoPrefix + "7:active";
        Check(layout.TryReserveTargetBlock(2, marker, 1, !reversed), "reserve");
        Check(!layout.CommitMovementArrival(2, 7, marker + "-old") &&
              !layout.CommitMovementArrival(2, 8, marker) &&
              layout.RemoveBlock(2, marker) && !layout.CommitMovementArrival(2, 7, marker),
              "incorrect owner or stale reservation accepted");
        var changes = 0;
        var inconsistent = false;
        int Position() => layout.BlocksForPersistence().SingleOrDefault(b => b.LocoAddress == 7)?.Id ?? 0;
        bool ExpectedOrientation(int id) => reversed ^ (id > 1 && flip && !(doubleFlip && id == 3));
        void Observe()
        {
            var id = Position();
            if (id == 0 || state.IsLocoOrientationReversed(7) != ExpectedOrientation(id))
                inconsistent = true;
        }
        state.LocoOrientationChanged += _ => { changes++; Observe(); };
        layout.Changed += (type, _) => { if (type == "blockStateChanged") Observe(); };
        var stopped = false;
        void Stop() => stopped = movement.Stop("test");
        events.Changed += e =>
        {
            if (e.Event == stop && stop is "arrived" or "afterLeave") Stop();
        };
        movement.MotionStarted += (_, _) =>
        {
            if (stop == "before") { Stop(); return; }
            layout.SetSensor(12, true);
            if (stop == "reedPulse") Stop();
            if (!reed && stop != "waitLeave") layout.SetSensor(11, false);
        };
        bool sent = false;
        movement.Changed += s =>
        {
            if (!stopped && stop == "waitLeave" && s.Info == "Waiting to leave A") Stop();
            if (via && !sent && s.CurrentBlockId == 2 && s.TargetBlockId == 3 && s.Moving &&
                s.Info?.Contains("Waiting for arrival") == true)
            {
                sent = true;
                layout.SetSensor(13, true);
                if (!reed) layout.SetSensor(12, false);
            }
        };
        var result = movement.StartTransient(new() { Id = "test", Name = "test",
            RouteRef = new() { FromBlockId = 1, ToBlockId = count, Direction = direction } });
        Check(result.Ok, description + " " + result.Error);
        var timeout = Environment.TickCount64 + 6000;
        while (movement.IsLocoManaged(7) && Environment.TickCount64 < timeout)
            await Task.Delay(10);
        var final = movement.GetState("test");
        if (movement.IsLocoManaged(7)) { Stop(); throw new Exception(description + " timeout " + final); }
        var expected = complete ? count : stop == "before" ? 1 : 2;
        var expectedChanges = doubleFlip ? 2 : flip && expected > 1 ? 1 : 0;
        Check(final.Error == null && (complete || stopped) && final.CurrentBlockId == expected &&
            Position() == expected && !inconsistent && changes == expectedChanges,
            description + $" pos={Position()} inconsistent={inconsistent} changes={changes} " + final);
        Check(state.ToDecoderForward(7, expectedChanges == 1 ? !forward : forward) == (forward ^ reversed), description);
        if (stop == "waitLeave")
        {
            Check(dispatcher.Snapshot().Length == 1, "long train lost route protection");
            Check(!layout.TryReserveTargetBlock(1, RuntimeBlock.TargetLocoPrefix + "8:other"),
                "occupied tail was reservable");
            layout.SetSensor(11, false);
            var deadline = Environment.TickCount64 + 2500;
            while (dispatcher.Snapshot().Length != 0 && Environment.TickCount64 < deadline)
                await Task.Delay(10);
            Check(dispatcher.Snapshot().Length == 0, "route was not released after confirmed OFF");
        }
        var store = new RuntimeStateStore(layout, env, NullLogger<RuntimeStateStore>.Instance, state);
        Check(await store.SaveAsync(), "save");
        layout.ClearBlocks();
        Check(!state.IsLocoOrientationReversed(7), "reset retained orientation");
        Check(await store.LoadAsync() && Position() == expected &&
            state.IsLocoOrientationReversed(7) == ExpectedOrientation(expected), description + " restore");
    }
}

public class TestStation : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) => method?.Name switch
    {
        "SetLocoAsync" => Task.FromResult(true),
        "add_LocoFeedbackChanged" => null,
        _ => throw new NotSupportedException(method?.Name)
    };
}
