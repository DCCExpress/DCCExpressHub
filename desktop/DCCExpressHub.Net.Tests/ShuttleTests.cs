using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using DCCExpressHub.Net.CommandCenter;
using DCCExpressHub.Net.Web;
using Microsoft.Extensions.Logging.Abstractions;

internal static class ShuttleTests
{
    static void Check(bool ok, string detail)
    {
        if (!ok) throw new Exception("Shuttle: " + detail);
    }

    public static async Task Run()
    {
        await Scenario("once");
        foreach (var mode in new[] { "closureNext", "closurePass", "closureRestart", "closureLast",
                     "closureStop", "closureAbort", "closureFinish", "closureDeferred" })
            await Scenario(mode);
        await Scenario("repeat");
        await Scenario("cycle");
        await Scenario("loop");
        await Scenario("current");
        await Scenario("pass");
        await Scenario("events");
        await Scenario("eventStop");
        await Scenario("eventPass");
        await Scenario("finish");
        await Scenario("stop");
        await Scenario("throttle");
        await Scenario("driver");
        await Scenario("restartStop");
        await Scenario("emergency");
        await Scenario("dwellAbort");
        await Scenario("driverAbort");
        await Scenario("legAbort");
        await Scenario("abortAll");
        await Scenario("movingAbortAll");
        await Scenario("stopAll");
        Console.WriteLine("Shuttle return, repeat, reference flips, current block and safe stops: PASS");
    }

    static async Task Scenario(string mode)
    {
        using var temp = new TempLayout();
        var env = new AppPaths(temp.Root);
        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) {
            DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
        };
        void Save(string file, object data) => File.WriteAllText(
            Path.Combine(env.ConfigRootPath, file + ".json"), JsonSerializer.Serialize(data, json));
        var names = new[] { "A", "B", "C" };
        var elements = names.SelectMany((name, i) => new object[] {
            new { id = i + 1, name, type = "trackblock", sensorAddress = 11 + i, length = 600 },
            new { id = i + 11, type = "tracksensor", address = 11 + i }
        });
        // The reference flips between B and C, so C→B also departs forward.
        object Route(int from, int to, string direction, string variant, bool wrong = false)
        {
            var nodes = new[] { names[from - 1], names[to - 1] };
            return new {
                fromBlockId = from, toBlockId = to, locoDirection = direction, variantId = variant, nodes,
                arrivalDirection = from == 3 || to == 3 ? "reverse" : direction,
                blockPath = new[] { from, to }.Select((id, nodeIndex) => new { id, nodeIndex, name = names[id - 1] }),
                edgePath = new[] { new {
                    from = nodes[0], to = nodes[1], locoDirection = direction,
                    referenceDirections = from == 3 || to == 3 ? new { departure = direction, arrival = "reverse" } : null,
                    turnoutPath = wrong ? new[] { new { elementId = 99 } } : []
                } }
            };
        }
        var ab = Route(1,2,"forward","ab");
        var bc = Route(2,3,"forward","bc");
        var cb = Route(3,2,"forward","cb");
        var ba = Route(2,1,"reverse","ba");
        var other = Route(2,1,"reverse","other",true);
        void Graph(params object[] routeTable) => Save("layout", new {
            layers = new[] { new { elements } }, routeTopology = new {
                graph = new { ready = true, nodes = names.Select(name => new { name }) }, routeTable }
        });
        object Through(int from, int to, string variant) => new {
            fromBlockId = from, toBlockId = to, locoDirection = "forward", arrivalDirection = "reverse",
            variantId = variant, nodes = new[] { names[from - 1], "B", names[to - 1] },
            blockPath = new[] { from, 2, to }.Select((id, nodeIndex) => new { id, nodeIndex, name = names[id - 1] }),
            edgePath = new[] { Route(from,2,"forward",""), Route(2,to,to == 1 ? "reverse" : "forward","") }
                .Select(r => JsonSerializer.SerializeToElement(r, json).GetProperty("edgePath")[0])
        };
        var closure = mode.StartsWith("closure", StringComparison.Ordinal);
        var closureLap = mode is "closureRestart" or "closureLast";
        var pass = mode is "pass" or "eventPass" or "closurePass";
        Graph(ab,bc,cb,other,ba,Through(1,3,"ac"),Through(3,1,"ca"));
        Save("locos", new[] { new { address = 7, cruisingSpeed = 24, maxSpeed = 30 } });
        var hold = mode is "finish" or "stop" or "emergency" or "dwellAbort" or "abortAll";
        var movingStop = mode is "throttle" or "driver" or "driverAbort" or "legAbort" or "movingAbortAll" or "stopAll";
        var abort = mode is "emergency" or "dwellAbort" or "driverAbort" or "legAbort" or "abortAll" or "movingAbortAll";
        var repeat = closureLap || mode is "repeat" or "cycle" or "loop" or "restartStop" || hold || movingStop;
        var reed = mode == "repeat";
        var loop = mode == "loop";
        Save("automations", new { movement = new { sequences = new[] { new {
            id = "s", name = "Test", directionMode = "departure", shuttle = !loop, repeat,
            waitBeforeStart = mode != "restartStop",
            steps = new[] {
                new { blockId = 1, direction = "forward", waitMode = "fixed", waitSeconds = mode == "restartStop" ? 10 : reed || mode == "closureDeferred" ? 1 : 0 },
                new { blockId = 2, direction = "forward", waitMode = pass ? "pass" : "fixed", waitSeconds = 0 },
                new { blockId = 3, direction = "forward", waitMode = "fixed", waitSeconds = hold ? 10 : mode == "cycle" ? 1 : 0 }
            }.Concat(loop ? [
                new { blockId = 2, direction = "reverse", waitMode = "fixed", waitSeconds = 0 },
                new { blockId = 1, direction = "reverse", waitMode = "fixed", waitSeconds = 0 }
            ] : []),
            segments = pass ? new object[] {
                new { endStepIndex = 2, routeRef = new { fromBlockId = 1, toBlockId = 3,
                    viaBlockIds = new[] { 2 }, direction = "forward", variantId = "ac" } }
            } : new object[] {
                new { endStepIndex = 1, routeRef = new { fromBlockId = 1, toBlockId = 2, direction = "forward", variantId = "ab" } },
                new { endStepIndex = 2, routeRef = new { fromBlockId = 2, toBlockId = 3, direction = "forward", variantId = "bc" } }
            }.Concat(loop ? [
                new { endStepIndex = 3, routeRef = new { fromBlockId = 3, toBlockId = 2, direction = "forward", variantId = "cb" } },
                new { endStepIndex = 4, routeRef = new { fromBlockId = 2, toBlockId = 1, direction = "reverse", variantId = "ba" } }
            ] : [])
        } } } });
        var withEvents = mode is "eventPass" or "events" or "eventStop" or "current" or "repeat";
        if (withEvents)
        {
            Save("locos", new[] { new { address = 7, name = "BR110", cruisingSpeed = 24, maxSpeed = 30,
                functions = Enumerable.Range(1, 7).Select(n => new { number = n == 7 ? 13 : n, bindingId = 100 + n }) } });
            var file = Path.Combine(env.ConfigRootPath, "automations.json");
            var document = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(file))!;
            object Action(string trigger, string scope, int bindingId, int delayMs = 0) =>
                new { @event = trigger, scope, kind = "on", bindingId, delayMs };
            document["movement"]!["sequences"]![0]!["eventActions"] = JsonSerializer.SerializeToNode(pass ? new[] {
                Action("departed", "out:0:1", 101),
                Action("passing", "out:1:2", 102),
                Action("departed", "out:2:3", 103),
                Action("passing", "back:1:2", 104)
            } : new[] {
                Action("started", "all", 101),
                Action("beforeDeparture", "out:0:1", 102, mode == "eventStop" ? 10000 : 250),
                Action("departing", "out:0:1", 103),
                Action("arrived", "out:1:2", 104),
                Action("arrived", "back:1:2", 105),
                Action("departing", "back:1:2", 106),
                Action("finished", "all", 107),
                Action("started", "all", 999),
            }, json);
            File.WriteAllText(file, document.ToJsonString());
        }
        var state = new HubState { TrackPower = true };
        var layout = new LayoutRuntime(env, state);
        Check(layout.SaveDetectionMode(reed ? "reed" : "occupancy"), "mode");
        var cc = DispatchProxy.Create<ICommandCenter,TestStation>();
        var switches = new SwitchManManager();
        var dispatcher = new DispatcherRuntime(layout, cc, switches, NullLogger<DispatcherRuntime>.Instance);
        var events = new TrainEventRuntime(env, NullLogger<TrainEventRuntime>.Instance);
        var movement = new MovementRuntime(layout, dispatcher, switches, new(env), events, cc, state,
            env, new(), new(), NullLogger<MovementRuntime>.Instance);
        var runtime = new SequentialMovementRuntime(movement, layout, state, env, NullLogger<SequentialMovementRuntime>.Instance);
        var driver = new TrainDriverRuntime(movement, runtime);
        var station = (TestStation)cc;
        var skipped = 0;
        movement.MovementEventWarning += warning => {
            if (warning.Code == "movement_binding_skipped") {
                Check(warning is { Address: 7, LocoName: "BR110", MovementName: "Test" }, "sequence warning identity");
                Interlocked.Increment(ref skipped);
            }
        };
        var pending = new TaskCompletionSource<bool>();
        if (mode == "legAbort") station.EmergencyResponse = pending.Task;
        var current = mode is "current" or "pass";
        layout.SetBlock((ushort)(current ? 2 : 1), "", 7);
        if (!reed)
        {
            layout.SetSensor(11, !current);
            layout.SetSensor(12, current);
            layout.SetSensor(13, false);
        }
        var departures = new ConcurrentQueue<(int Block, bool Forward)>();
        var history = new ConcurrentQueue<SequentialMovementRuntime.State>();
        runtime.Changed += history.Enqueue;
        movement.MotionStarted += (_, _) => {
            int source = layout.BlocksForPersistence().Single(b => b.LocoAddress == 7).Id;
            var forward = state.Locos[7].Forward;
            departures.Enqueue((source, forward));
            if (closure && mode != "closureDeferred" && departures.Count == (closureLap ? 4 : 1))
                Check(dispatcher.SetBlockClosure(3, true) == null, mode + " close C");
            if (movingStop || mode == "eventPass") return;
            int target = source + (forward ? 1 : -1);
            layout.SetSensor((ushort)(10 + target), true);
            if (!reed) layout.SetSensor((ushort)(10 + source), false);
        };
        if (loop)
        {
            // Even a reference without a physical variant must resolve before departure.
            var original = File.ReadAllText(Path.Combine(env.ConfigRootPath, "automations.json"));
            var old = System.Text.Json.Nodes.JsonNode.Parse(original)!;
            old["movement"]!["sequences"]![0]!["segments"]![3]!["routeRef"]!.AsObject().Remove("variantId");
            Save("automations", old);
            Graph(ab, bc, cb);
            var rejected = runtime.Start("s");
            Check(!rejected.Ok && rejected.Error?.Contains("segment 4") == true, "stale last leg " + rejected.Error);
            Graph(ab, bc, cb, ba, other);
            Check(!runtime.Start("s").Ok, "ambiguous legacy leg accepted");
            Check(!movement.IsLocoManaged(7) && departures.IsEmpty, "preflight reserved or moved a train");
            File.WriteAllText(Path.Combine(env.ConfigRootPath, "automations.json"), original);
        }
        if (mode == "once")
        {
            // C is not on the first leg. Reject before leaving A even with
            // precision braking off, and never count a signal as a detector.
            var file = Path.Combine(env.ConfigRootPath, "layout.json");
            var testLayout = JsonNode.Parse(File.ReadAllText(file))!;
            var items = testLayout["layers"]![0]!["elements"]!.AsArray();
            items.Single(item => item!["id"]!.GetValue<int>() == 13)!["type"] = "tracksignal";
            File.WriteAllText(file, testLayout.ToJsonString());
            var blocked = runtime.Start("s");
            Check(!blocked.Ok && blocked.Error?.Contains("movement_block_sensor_missing #3") == true &&
                departures.IsEmpty && !movement.IsLocoManaged(7), "missing later sensor " + blocked.Error);
            items.Single(item => item!["id"]!.GetValue<int>() == 13)!["type"] = "tracksensor";
            var point = new JsonObject { ["id"] = 59, ["type"] = "trackturnoutleft",
                ["address"] = 20, ["turnoutAddress"] = 0 };
            items.Add(point);
            foreach (var route in testLayout["routeTopology"]!["routeTable"]!.AsArray())
                if (route!["variantId"]!.GetValue<string>() is "bc" or "cb")
                    route["edgePath"]![0]!["turnoutPath"] = JsonNode.Parse(
                        """[{"elementId":59,"turnoutStates":[{"address":20,"closed":true}]}]""");
            File.WriteAllText(file, testLayout.ToJsonString());
            blocked = runtime.Start("s");
            Check(!blocked.Ok && blocked.Error?.Contains("movement_route_turnout_state_missing #59") == true &&
                departures.IsEmpty && !movement.IsLocoManaged(7), "stale motor command " + blocked.Error);
            Graph(ab,bc,cb,other);
            Check(runtime.Start("s").Error == "sequence_shuttle_unavailable", "wrong track accepted");
            Graph(ab,bc,cb,ba,Route(2,1,"reverse","second"));
            Check(runtime.Start("s").Error == "sequence_shuttle_unavailable", "ambiguous return accepted");
            Check(!movement.IsLocoManaged(7) && departures.IsEmpty, "preflight moved or reserved a train");
            Graph(ab,bc,cb,other,ba);
            Check(movement.SaveAutomationSettings("occupancy", true), "enable precision");
            var sample = new PrecisionBrakingProfile.Trial(20,"forward",500,380,380,DateTimeOffset.UtcNow,0);
            Save("locos", new[] { new { address = 7, name = "Test", cruisingSpeed = 20,
                locomotiveLengthMm = 200, wagonsLengthMm = 160, trainClearanceMarginMm = 40,
                precisionBraking = new { validated = true, trials = new[] { sample } } } });
            var rejected = runtime.Start("s");
            Check(!rejected.Ok && rejected.Error?.Contains("reverse DCC 20") == true &&
                departures.IsEmpty && !movement.IsLocoManaged(7), "return precision check " + rejected.Error);
            Check(movement.SaveAutomationSettings("occupancy", false), "disable precision");
        }
        if (current) Check(runtime.Start("s","current",7).Error == "sequence_select_block_occurrence", "ambiguous B");
        if (mode == "pass")
        {
            Graph(ab,bc,cb,other,Through(1,3,"ac"),Through(3,1,"ca"));
            Check(runtime.Start("s","current",7,3).Error == "sequence_partial_route_unavailable",
                "partial route substituted a different track");
            Graph(ab,bc,cb,other,ba,Through(1,3,"ac"),Through(3,1,"ca"));
        }
        if (mode == "closureNext")
        {
            Check(dispatcher.SetBlockClosure(3, true) == null, "preflight close C");
            Check(runtime.Start("s") is { Ok: false, Error: "block_closed:C" } && !movement.IsLocoManaged(7),
                "new sequence accepted a closed block");
            Check(dispatcher.SetBlockClosure(3, false) == null, "preflight reopen C");
        }
        var start = current ? runtime.Start("s","current",7,3) : runtime.Start("s");
        Check(start.Ok && start.State?.StepCount == 5, mode + " start " + start.Error);
        if (closure)
        {
            if (mode == "closureDeferred") Check(dispatcher.SetBlockClosure(3, true) == null, "close during dwell");
            var until = Environment.TickCount64 + 10000;
            while (runtime.Snapshot().Single().Info != "block_closed:C" && movement.IsLocoManaged(7) &&
                   Environment.TickCount64 < until) await Task.Delay(10);
            var waiting = runtime.Snapshot().Single();
            var count = closureLap ? 4 : mode == "closureDeferred" ? 0 : 1;
            Check(waiting is { Status: "waiting", Info: "block_closed:C" } && movement.IsLocoManaged(7) &&
                (!state.Locos.TryGetValue(7, out var waitingLoco) || waitingLoco.Speed == 0) && departures.Count == count && dispatcher.Snapshot().Length == 0,
                mode + " wait " + waiting + " departures " + departures.Count);
            if (mode == "closureStop") Check(driver.StopLocomotive(7), mode);
            if (mode == "closureAbort") Check(runtime.Stop("s", true), mode);
            if (mode == "closureFinish") Check(runtime.Finish("s"), mode);
            if (mode == "closureLast") Check(runtime.FinishAfterCycle("s"), mode);
            var cancel = mode is "closureStop" or "closureAbort" or "closureFinish" or "closureLast";
            if (!cancel) Check(dispatcher.SetBlockClosure(3, false) == null, "reopen C");
            until = Environment.TickCount64 + 10000;
            while (movement.IsLocoManaged(7) && Environment.TickCount64 < until)
            {
                if (mode == "closureRestart" && departures.Count >= 5) runtime.FinishAfterCycle("s");
                // MotionStarted only fires once per child route, not on the second leg after a pass.
                if (mode == "closurePass" && departures.Count is 1 or 3 && state.Locos[7].Speed > 0 &&
                    movement.Snapshot().Any(x => x is { Status: "running", CurrentBlockId: 2, TargetBlockId: 1 or 3 }))
                {
                    var forward = state.Locos[7].Forward;
                    departures.Enqueue((2, forward));
                    layout.SetSensor((ushort)(forward ? 13 : 11), true);
                    layout.SetSensor(12, false);
                }
                await Task.Delay(10);
            }
            if (cancel) Check(dispatcher.SetBlockClosure(3, false) == null, "reopen after stop");
            var end = runtime.Snapshot().Single();
            Check(!movement.IsLocoManaged(7) && end.Status == (mode switch {
                "closureStop" => "stopped", "closureAbort" => "aborted", _ => "completed" }) &&
                state.Locos[7].Speed == 0 && station.EmergencyCalls == (mode == "closureAbort" ? 1 : 0) &&
                departures.Count == (cancel ? count : closureLap ? 8 : 4),
                mode + " final " + end + " departures " + departures.Count);
            return;
        }
        if (mode == "eventPass")
        {
            // Give each rolling event time to run before reaching the next detector.
            int[] targets = [2,3,2,1];
            var visited = 0;
            var until = Environment.TickCount64 + 10000;
            while (movement.IsLocoManaged(7) && Environment.TickCount64 < until)
            {
                var child = movement.Snapshot().SingleOrDefault(x => x.Status == "running");
                if (visited < targets.Length && child?.TargetBlockId == targets[visited] &&
                    child.CurrentBlockId is int source && station.Functions.Count > visited && state.Locos[7].Speed > 0)
                {
                    layout.SetSensor((ushort)(10 + targets[visited++]), true);
                    layout.SetSensor((ushort)(10 + source), false);
                }
                await Task.Delay(10);
            }
            Check(runtime.Snapshot().Single().Status == "completed" && visited == targets.Length &&
                station.Functions.SequenceEqual(Enumerable.Range(1,4).Select(n => (7,n,true))),
                "rolling actions " + string.Join(", ", station.Functions) + " " + runtime.Snapshot().Single());
            return;
        }
        if (mode == "eventStop")
        {
            var until = Environment.TickCount64 + 4000;
            while (!history.Any(s => s.EventProgress?.Trigger == "beforeDeparture") && Environment.TickCount64 < until)
                await Task.Delay(20);
            Check(station.Functions.Count == 2 && departures.IsEmpty, "motor delay did not hold departure");
            Check(runtime.Stop("s", false), "stop during event");
            while (movement.IsLocoManaged(7) && Environment.TickCount64 < until) await Task.Delay(20);
            Check(runtime.Snapshot().Single().Status == "stopped" && departures.IsEmpty &&
                station.Functions.Count == 2, "stopped sequence ran departure or finish actions");
            return;
        }
        if (!repeat) Check(!runtime.FinishAfterCycle("s"), "accepted single run");
        if (loop) Check(runtime.FinishAllAfterCycle() == 1, "global flag on running loop");
        if (!repeat && !loop) Check(runtime.FinishAllAfterCycle() == 0, "global flag on single run");
        var requestedAt = 0L;
        var deadline = Environment.TickCount64 + 15000;
        var action = false;
        while (movement.IsLocoManaged(7) && Environment.TickCount64 < deadline)
        {
            var snapshot = runtime.Snapshot().Single();
            if (!action && ((movingStop && !departures.IsEmpty) ||
                (mode == "restartStop" && snapshot.Status == "waiting" && departures.Count == 4)))
            {
                action = true;
                Check(!driver.StopLocomotive(8), "other locomotive stopped this sequence");
                Check(state.Locos[7].Speed == (movingStop ? 24 : 0), "unexpected automatic speed");
                Check(mode switch {
                    "driver" => driver.Stop(driver.Snapshot().Single().TaskId),
                    "driverAbort" => driver.Abort(driver.Snapshot().Single().TaskId),
                    "legAbort" => runtime.StopMovement(driver.Snapshot().Single().MovementId, true),
                    "movingAbortAll" => runtime.StopAllMovements(true) > 0,
                    "stopAll" => runtime.StopAllMovements(false) > 0,
                    _ => driver.StopLocomotive(7)
                }, "stop by throttle failed");
                if (mode == "legAbort")
                {
                    movement.EmergencyStop();
                    Check(station.EmergencyCalls == 1, "concurrent emergency requests toggled the station");
                    pending.SetResult(true);
                }
            }
            if (!action && snapshot.Status == "waiting" &&
                (((hold || mode == "cycle") && snapshot.StepIndex == 3) || (reed && departures.Count == 8)))
            {
                action = true;
                requestedAt = Environment.TickCount64;
                Check(runtime.FinishAfterCycle("s"), mode + " cycle request");
                if (!reed)
                {
                    Check(runtime.FinishAfterCycle("s") && runtime.Snapshot().Single() is
                        { Status: "waiting", FinishAfterCycle: true, Repeat: true }, mode + " pending");
                }
                if (hold)
                {
                    if (mode == "emergency") state.EmergencyStop = true;
                    Check(mode switch {
                        "stop" => driver.StopLocomotive(7),
                        "emergency" or "dwellAbort" => runtime.Stop("s", true),
                        "abortAll" => runtime.StopAllMovements(true) > 0,
                        _ => runtime.Finish("s")
                    }, mode);
                }
            }
            await Task.Delay(10);
        }
        var final = runtime.Snapshot().Single();
        Check(state.EmergencyStop == abort && station.EmergencyCalls == (abort && mode != "emergency" ? 1 : 0),
            mode + " incorrect emergency state or count " + station.EmergencyCalls);
        if (movingStop || mode == "restartStop")
        {
            Check(action && final.Status == (abort ? "aborted" : "stopped") && final.Repeat && !movement.IsLocoManaged(7) &&
                state.Locos[7].Speed == 0 && departures.Count == (movingStop ? 1 : 4) &&
                driver.Snapshot().All(d => d.Status is "stopped" or "completed" or "aborted" && !driver.Resume(d.TaskId)),
                mode + " throttle left the parent sequence active " + final);
            return;
        }
        Check(!final.FinishAfterCycle && !runtime.FinishAfterCycle("s"), mode + " stale flag");
        if (mode == "cycle")
            Check(action && Environment.TickCount64 - requestedAt >= 900 &&
                history.Any(s => s.FinishAfterCycle && s.Status == "running" && s.StepIndex == 3),
                "shuttle skipped dwell or lost flag on return");
        if (repeat && !hold) Check(final.StepIndex == 5 && final.Repeat, mode + " completion");
        Check(!movement.IsLocoManaged(7) && final.Status == (mode switch {
            "stop" => "stopped", "emergency" or "dwellAbort" or "abortAll" => "aborted", _ => "completed"
        }), mode + " " + final);
        if (withEvents)
        {
            int[] expected = current ? [1,6,7] : reed ? [1,2,3,4,5,6,2,3,4,5,6,7] : [1,2,3,4,5,6,7];
            Check(station.Functions.SequenceEqual(expected.Select(fn => (7, fn == 7 ? 13 : fn, true))) && skipped == 1,
                mode + " actions " + string.Join(", ", station.Functions) + " skipped " + skipped);
            if (!current) Check(station.FunctionTimes.ElementAt(2) - station.FunctionTimes.ElementAt(1) >= 220,
                "departure action skipped delay");
        }
        (int,bool)[] trip = [(1,true),(2,true),(3,false),(2,false)];
        Check(departures.SequenceEqual(current ? trip[3..] : hold ? trip[..2] :
            reed ? trip.Concat(trip) : trip), mode + " " + string.Join(", ", departures));
        Check(layout.BlocksForPersistence().Single(b => b.LocoAddress == 7).Id == (hold ? 3 : 1) &&
            state.Locos[7].Speed == 0 && state.IsLocoOrientationReversed(7) == hold, mode + " final position");
        if (reed) Check(history.Where(s => s.Status == "waiting" && !s.FinishAfterCycle).Select(s => s.StepIndex)
            .SequenceEqual([1,1,1]), "home dwell counted twice");
    }
}
