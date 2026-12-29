using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using DCCExpressHub.Net.CommandCenter;
using DCCExpressHub.Net.Web;
using Microsoft.Extensions.Logging.Abstractions;
using static DCCExpressHub.Net.Web.SequentialMovementRuntime;

internal static class StationShuttleTests
{
    static void Check(bool success, string reason)
    {
        if (!success) throw new Exception("Station shuttle: " + reason);
    }

    sealed class PlatformDraw : Random
    {
        public readonly ConcurrentQueue<int> Counts = new();
        public override int Next(int maxValue)
        {
            Counts.Enqueue(maxValue);
            return maxValue - 1;
        }
    }

    public static async Task Run()
    {
        foreach (var mode in new[] { "guardThrough", "guardVia", "fifo", "viaQueue", "independent", "cancelFirst" })
            await Scenario(mode);
        Console.WriteLine("Station departures: oldest ready first, repeat, VIA, separate routes and cancellation PASS");
        foreach (var mode in new[] { "sectionWait", "sectionFinish", "sectionStop", "viaRandom", "viaAuto", "viaBusy", "viaClosed", "viaDivert", "randomPlatforms", "autoPlatforms", "randomBlocked", "dwell", "dwellPass", "dwellStop", "dwellFinish", "dwellInvalid", "via", "reverseVia", "legacy", "once", "repeat", "last", "finish", "stop", "abort", "lost", "home", "movingLast", "movingStop" })
            await Scenario(mode);
        Console.WriteLine("Station shuttles: alternative platforms, occupancy, repeat, flags, stop, abort and tracking PASS");
    }

    static async Task Scenario(string mode)
    {
        using var temp = new TempLayout();
        var env = new AppPaths(temp.Root);
        var guard = mode is "guardThrough" or "guardVia";
        var legacy = mode == "legacy";
        var dwell = mode.StartsWith("dwell", StringComparison.Ordinal);
        var platforms = mode is "randomPlatforms" or "autoPlatforms";
        var sections = mode.StartsWith("section", StringComparison.Ordinal);
        var viaTracks = sections || mode is "viaRandom" or "viaAuto" or "viaBusy" or "viaClosed" or "viaDivert";
        var repeat = !viaTracks && !dwell && !legacy && !platforms && mode is not ("once" or "randomBlocked");
        string[] names = viaTracks ? ["A1", "C1", "B1", "C2", "D1", "D2", "F1", "X1"] : ["A1", "A2", "B1", "B2"];
        if (guard || mode == "viaQueue") names[3] = "C1";
        var elements = names.SelectMany((name, i) => new object[] {
            new { id = i + 1, name, type = "trackblock", stationId = dwell && i == 1 ? "C" : name[..1], sensorAddress = 11 + i, length = 600 },
            new { id = 11 + i, type = "tracksensor", address = 11 + i }
        });
        if (mode == "guardVia")
            elements = elements.Append(new { id = 31, type = "trackturnoutleft", turnoutAddress = 41,
                outputMode = "accessory", turnoutClosedValue = true });
        MovementPageModel Page(int from, int to) => new() {
            ExpectedLocoAddress = 7, RouteRef = new() {
                FromBlockId = from, ToBlockId = to, Direction = from <= 2 ? "forward" : "reverse",
                VariantId = $"{from}-{to}"
            }
        };
        var plan = new StationShuttle("route", "Express", "A", "B", 1,
            [Page(1,3), Page(1,4), Page(2,3), Page(2,4)],
            [Page(3,1), Page(3,2), Page(4,1), Page(4,2)], repeat,
            new() { WaitMode = "fixed", WaitSeconds = mode == "home" ? 30 : 0 },
            new() { WaitMode = "random", MinSeconds = 1, MaxSeconds = 1 }, "seven");
        // Launch from either end. A→B requires block 2, B→A requires block 4. Both departure paths are held by occupied blocks.
        var split = dwell || mode is "via" or "reverseVia";
        var reversed = legacy || mode == "reverseVia";
        if (split)
        {
            var outward = Page(1,3);
            var inward = Page(3,1);
            outward.RouteRef!.ViaBlockIds = [2];
            inward.RouteRef!.ViaBlockIds = [4];
            plan = plan with { Outbound = [outward], Inbound = [inward] };
        }
        if (platforms)
        {
            // B1 has two paths and B2 only one. A longer path is listed first.
            var longer = Page(1,3);
            longer.RouteRef!.VariantId = "1-2-3";
            longer.RouteRef.ViaBlockIds = [2];
            plan = plan with { Outbound = [longer, ..plan.Outbound] };
        }
        if (viaTracks)
        {
            // Fixed F1, then stations C and D. C1 cannot reach D2, and
            // C2→D2 has two paths. The longer path comes first in the file.
            int[][] paths = [[7,4,8,6], [7,2,5], [7,4,5], [7,4,6]];
            MovementPageModel Via(int[] ids, bool back)
            {
                var page = back ? Page(3,1) : Page(1,3);
                page.RouteRef!.ViaBlockIds = back ? ids.Reverse().ToArray() : ids;
                page.RouteRef.VariantId += "-" + string.Join("-", page.RouteRef.ViaBlockIds);
                return page;
            }
            plan = plan with {
                Outbound = paths.Select(ids => Via(ids, false)).ToArray(),
                Inbound = paths.Select(ids => Via(ids, true)).ToArray(),
                AwayWait = new() { WaitMode = "fixed" }
            };
        }
        if (guard || mode == "viaQueue") plan.Outbound[0].RouteRef!.ViaBlockIds = [4];
        var table = plan.Outbound.Concat(plan.Inbound).Select(p => {
            var r = p.RouteRef!;
            int[] ids = [r.FromBlockId, ..r.ViaBlockIds, r.ToBlockId];
            var nodes = ids.Select(id => names[id - 1]).ToArray();
            return new {
                fromBlockId = r.FromBlockId, toBlockId = r.ToBlockId, variantId = r.VariantId,
                locoDirection = r.Direction, arrivalDirection = r.Direction, nodes,
                blockPath = ids.Select((id, nodeIndex) => new { id, nodeIndex, name = names[id - 1] }),
                edgePath = nodes.Skip(1).Select((to,i) => new { from = nodes[i], to, locoDirection = r.Direction,
                    turnoutStates = mode == "guardVia" && ids[i] == 4 ? new[] { new { address = 41, closed = true } } : [] })
            };
        });
        object ActionRow(string trigger, string kind, string scope = "all", int pulseMs = 10, int delayMs = 0, int bindingId = 32) =>
            new { @event = trigger, kind, scope, bindingId, pulseMs, delayMs };
        object AudioRow(string trigger, bool wait, string file = "platform.wav") => new {
            @event = trigger, kind = "playAudio", scope = "all", audioName = "/sd/audio/" + file,
            audioWaitForEnd = wait, delayMs = 0
        };
        object[] eventActions = mode switch {
            "repeat" => [ActionRow("started","on"), ActionRow("departing","pulse"), ActionRow("finished","off"),
                ActionRow("started","pulse",bindingId:34), ActionRow("started","on",bindingId:35),
                ActionRow("started","pulse",bindingId:33), ActionRow("started","pulse",bindingId:33)],
            "last" => [AudioRow("started", true), ActionRow("started", "on"),
                AudioRow("beforeDeparture", false), ActionRow("finished", "off")],
            "once" => [AudioRow("started", true, "missing.wav"), ActionRow("started","on"), ActionRow("beforeDeparture","off","station:A"),
                ActionRow("departing","pulse","station:A"), ActionRow("departed","on","station:A"),
                ActionRow("arrived","off","station:B"), AudioRow("beforeDeparture", true), AudioRow("finished", false), AudioRow("finished", false, "removed.wav"), ActionRow("finished","on")],
            "dwell" => [ActionRow("arrived","off","stops"),
                ActionRow("beforeDeparture","on","stops", delayMs: 300),
                new { @event = "beforeDeparture", scope = "stops", kind = "delay", delayMs = 350 },
                ActionRow("departing","pulse","stops", pulseMs: 100, delayMs: 200)],
            "dwellPass" => [ActionRow("passing","pulse","station:C"), ActionRow("arrived","off","station:C")],
            "abort" => [ActionRow("started","pulse","all",30000)],
            _ => []
        };
        File.WriteAllText(Path.Combine(env.ConfigRootPath, "layout.json"), JsonSerializer.Serialize(new {
            layers = new[] { new { elements } }, stationRoutes = new[] { new {
                id = "route", fromStationId = reversed ? "B" : "A", toStationId = reversed ? "A" : "B",
                via = split ? new[] { new { type = "block", targetId = reversed ? "4" : "2" } } : [],
                returnVia = split ? new[] { new { type = "block", targetId = reversed ? "2" : "4" } } : [],
                eventActions, repeat, locoId = "seven"
            } },
            routeTopology = new { graph = new { ready = true, nodes = names.Select(name => new { name }) }, routeTable = table }
        }));
        if (viaTracks)
        {
            var file = Path.Combine(env.ConfigRootPath, "layout.json");
            var root = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(file))!;
            var route = root["stationRoutes"]![0]!.AsObject();
            route["platformSelection"] = mode == "viaAuto" ? "auto" : "random";
            route["via"] = JsonSerializer.SerializeToNode(new object[] {
                new { type = "block", targetId = "7", wait = new { waitMode = "fixed", waitSeconds = mode is "viaDivert" or "sectionWait" ? 1 : 0 } },
                new { type = "station", targetId = "C", wait = new { waitMode = "fixed", waitSeconds = 0 } },
                new { type = "station", targetId = "D" }
            });
            route.Remove("returnVia"); // mirrored
            File.WriteAllText(file, root.ToJsonString());
        }
        if (platforms || mode == "randomBlocked")
        {
            var file = Path.Combine(env.ConfigRootPath, "layout.json");
            var root = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(file))!;
            root["stationRoutes"]![0]!["platformSelection"] = mode == "autoPlatforms" ? "auto" : "random";
            File.WriteAllText(file, root.ToJsonString());
        }
        if (dwell)
        {
            var file = Path.Combine(env.ConfigRootPath, "layout.json");
            var root = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(file))!;
            var route = root["stationRoutes"]![0]!;
            var via = route["via"]![0]!;
            via["type"] = "station";
            via["targetId"] = "C";
            if (mode != "dwellPass") via["wait"] = JsonSerializer.SerializeToNode(new { waitMode = "fixed", waitSeconds = mode == "dwell" ? 1 : 30 });
            route["returnVia"]![0]!["wait"] = JsonSerializer.SerializeToNode(new {
                waitMode = "random", minSeconds = 1, maxSeconds = mode == "dwellInvalid" ? 0 : 1
            });
            File.WriteAllText(file, root.ToJsonString());
        }
        if (legacy)
        {
            // An older one-way template allowed starts only at B. The tracked
            // locomotive at A must now make a complete A→B→A trip.
            var file = Path.Combine(env.ConfigRootPath, "layout.json");
            var root = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(file))!;
            var route = root["stationRoutes"]![0]!;
            route["allowReverse"] = false;
            route["shuttle"] = false;
            File.WriteAllText(file, root.ToJsonString());
        }
        File.WriteAllText(Path.Combine(env.ConfigRootPath, "locos.json"), """[{"id":"seven","address":7,"cruisingSpeed":24,"maxSpeed":30,"functions":[{"bindingId":32,"number":6,"name":"Engine"}]}]""");
        var state = new HubState { TrackPower = true };
        var layout = new LayoutRuntime(env, state);
        Check(layout.SaveDetectionMode("occupancy"), "occupancy");
        var cc = DispatchProxy.Create<ICommandCenter,TestStation>();
        var switches = new SwitchManManager();
        var dispatcher = new DispatcherRuntime(layout, cc, switches, NullLogger<DispatcherRuntime>.Instance);
        var events = new TrainEventRuntime(env, NullLogger<TrainEventRuntime>.Instance);
        var movement = new MovementRuntime(layout, dispatcher, switches, new(env), events, cc, state,
            env, new(), new(), NullLogger<MovementRuntime>.Instance);
        // The layout already exposes ON to the movement loop while a preceding
        // subscriber is still processing the detector notification.
        var delayedVia = false;
        if (mode == "viaBusy")
            layout.Changed += (type, data) => {
                if (type != "sensorChanged" || delayedVia) return;
                var sensor = JsonSerializer.SerializeToElement(data);
                if (sensor.GetProperty("address").GetInt32() != 17 || !sensor.GetProperty("on").GetBoolean()) return;
                delayedVia = true;
                Check(SpinWait.SpinUntil(() => movement.Snapshot().Any(s => s.CurrentBlockId == 7 && !s.Moving),
                    3000), "F1 stop during delayed ON notification");
            };
        var tracking = new TrainTrackingRuntime(env, layout, state, cc, movement, NullLogger<TrainTrackingRuntime>.Instance);
        tracking.SetEnabled(true);
        var draw = new PlatformDraw();
        var runtime = new SequentialMovementRuntime(movement, layout, state, env,
            NullLogger<SequentialMovementRuntime>.Instance, draw);
        var audio = new ConcurrentQueue<MovementAudioRequest>();
        if (mode != "last") movement.AudioRequested += audio.Enqueue;
        var eventWarnings = new ConcurrentQueue<(int, string, string)>();
        var skippedSteps = new ConcurrentQueue<SkippedBindingStep>();
        movement.MovementEventWarning += warning => {
            if (warning.Steps != null)
                Check(warning is { Address: 7, LocoName: "M62", MovementName: "Express" }, "station warning identity");
            eventWarnings.Enqueue((warning.Address, warning.Code, warning.Detail));
            foreach (var step in warning.Steps ?? []) skippedSteps.Enqueue(step);
        };
        if (mode == "last")
        {
            Directory.CreateDirectory(Path.Combine(env.ContentRootPath, "sd", "audio"));
            File.WriteAllBytes(Path.Combine(env.ContentRootPath, "sd", "audio", "platform.wav"), []);
        }
        var progress = new ConcurrentQueue<MovementEventProgress>();
        runtime.Changed += snapshot => {
            if (snapshot.EventProgress is { } item) progress.Enqueue(item);
        };
        var driver = new TrainDriverRuntime(movement, runtime);
        layout.SetBlock(1, "", 7);
        if (guard || mode is "fifo" or "viaQueue" or "independent" or "cancelFirst")
        {
            // #18 queues first for B1. #7 is listed first in the layout and
            // requests service just after B1 opens, between #18's retries.
            var file = Path.Combine(env.ConfigRootPath, "layout.json");
            var root = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(file))!;
            var routes = root["stationRoutes"]!.AsArray();
            var second = routes[0]!.DeepClone();
            second["id"] = "older";
            second["locoId"] = "eighteen";
            routes.Add(second);
            if (guard)
            {
                Directory.CreateDirectory(Path.Combine(env.ContentRootPath, "sd", "audio"));
                File.WriteAllBytes(Path.Combine(env.ContentRootPath, "sd", "audio", "depart.wav"), []);
                routes[0]!["eventActions"] = JsonSerializer.SerializeToNode(new[] {
                    new { @event = "beforeDeparture", kind = "playAudio", audioName = "/sd/audio/depart.wav",
                        audioWaitForEnd = true, scope = mode == "guardVia" ? "block:4" : "station:A" }
                });
            }
            if (mode is "viaQueue" or "guardVia")
                routes[0]!["via"] = JsonSerializer.SerializeToNode(new[] {
                    new { type = "block", targetId = "4", wait = new { waitMode = "fixed", waitSeconds = 0 } }
                });
            File.WriteAllText(file, root.ToJsonString());
            File.WriteAllText(Path.Combine(env.ConfigRootPath, "locos.json"),
                """[{"id":"seven","address":7,"cruisingSpeed":24},{"id":"eighteen","address":18,"cruisingSpeed":24}]""");
            layout.SetBlock(2, "", 18);
            layout.SetBlock(3, "", 9);
            for (ushort sensor = 11; sensor <= 14; sensor++) layout.SetSensor(sensor, sensor <= 12);
            var first = plan with { RouteId = "older", StartBlockId = 2, LocoId = "eighteen",
                Outbound = [Page(2,3)], Inbound = [Page(3,2)], AwayWait = new() { WaitMode = "fixed" } };
            foreach (var page in first.Outbound.Concat(first.Inbound)) page.ExpectedLocoAddress = 18;
            var next = plan with { Outbound = mode == "independent" ? [Page(1,3), Page(1,4)] : [plan.Outbound[0]],
                Inbound = mode == "independent" ? [Page(3,1), Page(4,1)] : [Page(3,1)],
                AwayWait = new() { WaitMode = "fixed" } };
            var departures = new ConcurrentQueue<int>();
            var targets = new ConcurrentQueue<int>();
            movement.MotionStarted += (id, _) => {
                var child = movement.GetState(id);
                var source = child.CurrentBlockId!.Value;
                var to = child.TargetBlockId!.Value;
                var via = mode == "viaQueue" && to == 4;
                if (to >= 3 && !via)
                {
                    targets.Enqueue(to);
                    departures.Enqueue(child.LocoAddress!.Value);
                }
                if (!via && (mode != "fifo" || departures.Count >= 4)) return;
                layout.SetSensor((ushort)(10 + to), true);
                layout.SetSensor((ushort)(10 + source), false);
            };
            if (guard)
            {
                layout.SetBlock(3, "", 0);
                var phases = new ConcurrentQueue<string>();
                movement.Changed += value => { if (value.Info != null) phases.Enqueue(value.Info); };
                var leader = runtime.StartStationShuttle("a", next, tracking.IsCertainAt);
                Check(leader.Ok, mode + " " + leader.Error);
                if (mode == "guardVia")
                {
                    for (int i = 0; i < 300 && departures.IsEmpty; i++) await Task.Delay(10);
                    Check(departures.TryDequeue(out var loco) && loco == 7 && targets.TryDequeue(out var via) && via == 4,
                        "first VIA leg missing");
                    layout.SetSensor(14, true);
                    layout.SetSensor(11, false);
                }
                for (int i = 0; i < 400 && audio.IsEmpty; i++) await Task.Delay(10);
                Check(audio.Count == 1 && departures.IsEmpty, mode + " announcement before speed");
                var rival = runtime.StartStationShuttle("z", first, tracking.IsCertainAt);
                Check(rival.Ok, mode + " competing shuttle " + rival.Error);
                var direct = await dispatcher.AcquireLegAsync(new DispatcherLegRequest("test-rival", "rival", 18, 2, 3, [], [], []));
                Check(!direct.Ok, "competing dispatcher acquired announced route");
                if (mode == "guardThrough") layout.SetBlock(3, "", 9);
                else
                {
                    Check(phases.Contains("Setting station turnouts") && layout.TryGetTurnoutClosed(41, out var closed) && closed,
                        "VIA announcement before turnout setup");
                    layout.SetTurnout(41, false);
                }
                await Task.Delay(250);
                Check(departures.IsEmpty && state.Locos[7].Speed == 0 && movement.CompleteAudio(audio.Single().RequestId, true), "announcement lost");
                if (mode == "guardThrough")
                {
                    await Task.Delay(350);
                    Check(departures.IsEmpty, "manual occupancy during announcement ignored");
                    layout.SetBlock(3, "", 0);
                }
                else
                {
                    await Task.Delay(350);
                    Check(state.Locos[7].Speed == 0 && phases.Contains("Waiting for station turnout alignment"),
                        "ignored turnout position change");
                    layout.SetTurnout(41, true);
                }
                // MotionStarted is emitted only once per child, even after a VIA dwell.
                for (int i = 0; i < 300 && state.Locos[7].Speed == 0; i++) await Task.Delay(10);
                Check(state.Locos[7].Speed > 0 && !departures.Contains(18) && audio.Count == 1,
                    mode + " wrong departure or repeated audio " + string.Join(" / ", runtime.Snapshot().Select(s => s.Error ?? s.Info)));
                Check(runtime.Stop("a", false), "stop leader");
                for (int i = 0; i < 400 && !departures.Contains(18); i++) await Task.Delay(10);
                Check(departures.LastOrDefault() == 18, mode + " claim not released");
                runtime.Stop("z", false);
                for (int i = 0; i < 300 && movement.IsLocoManaged(18); i++) await Task.Delay(10);
                var after = await dispatcher.AcquireLegAsync(new DispatcherLegRequest("test-after", "after", 18, 2, 3, [], [], []));
                Check(after.Ok, "claim leaked " + after.Error);
                dispatcher.ReleaseLeg("test-after");
                return;
            }
            var queued = runtime.StartStationShuttle("z", first, tracking.IsCertainAt);
            Check(queued.Ok, mode + " first " + queued.Error);
            await Task.Delay(150);
            Check(departures.IsEmpty, "departed to an occupied track");
            if (mode == "cancelFirst") Check(runtime.Stop("z", false), "cancel oldest");
            if (mode is "fifo" or "cancelFirst") layout.SetBlock(3, "", 0);
            var later = runtime.StartStationShuttle("a", next, tracking.IsCertainAt);
            Check(later.Ok, mode + " second " + later.Error);
            if (mode == "viaQueue")
            {
                // #7 can reach C1 while B1 is busy. Its faster VIA polling
                // must not take B1 from #18 once both are able to leave.
                bool AtVia() => runtime.Snapshot().Any(x => x.CurrentBlockId == 4 && x.Status == "waiting");
                for (var i = 0; i < 300 && !AtVia(); i++) await Task.Delay(10);
                Check(AtVia() && departures.IsEmpty, "missing wait at C1");
                layout.SetBlock(3, "", 0);
            }
            int[] expectedOrder = mode == "fifo" ? [18, 7, 18, 7] : mode == "viaQueue" ? [18] : [7];
            var timeout = Environment.TickCount64 + 12000;
            while (departures.Count < expectedOrder.Length && Environment.TickCount64 < timeout)
                await Task.Delay(20);
            if (mode == "independent")
            {
                Check(runtime.FinishAllAfterCycle() == 2, "global flag must include both waiting and moving trains");
                Check(runtime.Snapshot().Count(s => s.FinishAfterCycle) == 2, "both clients see last cycle");
            }
            runtime.Stop("a", false);
            runtime.Stop("z", false);
            for (var i = 0; i < 300 && (movement.IsLocoManaged(7) || movement.IsLocoManaged(18)); i++)
                await Task.Delay(10);
            Check(departures.SequenceEqual(expectedOrder), mode + " order " + string.Join(",", departures) +
                " " + string.Join(" / ", runtime.Snapshot().Select(s => s.Error ?? s.Info)));
            Check(targets.All(id => id == (mode == "independent" ? 4 : 3)), mode + " wrong platform");
            Check(!movement.IsLocoManaged(7) && !movement.IsLocoManaged(18), mode + " still managed");
            return;
        }
        if (viaTracks)
        {
            layout.SetSensor(11, true);
            if (mode == "viaBusy") layout.SetBlock(4, "", 8);
            if (mode == "viaClosed")
                Check(dispatcher.SetBlockClosure(4, true) == "sensor", "closed track with unknown feedback");
            for (ushort sensor = 12; sensor <= 18; sensor++)
                layout.SetSensor(sensor, mode == "viaBusy" && sensor == 14);
            if (mode == "viaClosed")
            {
                Check(dispatcher.SetBlockClosure(1, true) == "busy", "occupied source closed");
                Check(layout.TryReserveTargetBlock(4, RuntimeBlock.TargetLocoPrefix + "7:reservation"), "test reservation");
                Check(dispatcher.SetBlockClosure(4, true) == "busy", "reserved block closed");
                layout.RemoveBlock(4);
                Check(dispatcher.SetBlockClosure(4, true, "repair") == null, "close C2");
                Check(dispatcher.SetBlockClosure(7, true) == null, "close required F1");
                Check(dispatcher.SetBlockClosure(2, true) == null, "close remaining C1 beyond stop");
                Check(!layout.TryReserveTargetBlock(4, RuntimeBlock.TargetLocoPrefix + "7:test"), "reserved closed block");
                Check(layout.TryGetSensorState(14, out var occupied) && !occupied, "changed real occupancy");
                var reload = new LayoutRuntime(env, new HubState());
                var saved = JsonSerializer.SerializeToElement(reload.BlockSnapshot());
                Check(saved.GetProperty("4").GetProperty("closureReason").GetString() == "repair" &&
                    saved.GetProperty("7").GetProperty("closureReason").GetString() == "", "lost closures on restart");
                var denied = await dispatcher.AcquireLegAsync(new DispatcherLegRequest("closed", "test", 7, 1, 7, [], [], []));
                Check(denied.Error == "block_closed:F1", "dispatcher admitted closed target " + denied.Error);
            }
            void Occupy(ushort id)
            {
                layout.SetBlock(id, "", (ushort)(10 + id));
                layout.SetSensor((ushort)(10 + id), true);
            }
            async Task Release(ushort id)
            {
                layout.SetSensor((ushort)(10 + id), false);
                for (var i = 0; i < 200 && layout.TryGetSensorState((ushort)(10 + id), out var on) && on; i++)
                    await Task.Delay(10);
                layout.SetBlock(id, "", 0);
            }
            if (sections)
            {
                // Both C tracks and B1 stay busy when the fixed stop F1 opens.
                Occupy(2);
                Occupy(4);
                Occupy(3);
                if (mode == "sectionWait") Occupy(7);
            }
            var waitsAt = new List<int>();
            var homeBlocked = false;
            var sawTimer = false;
            var blockedBeforeStart = false;
            var waitedForClearance = false;
            var returnStarts = 0;
            if (mode == "viaRandom")
            {
                // Outbound: another occupancy appears after the lease is granted
                // but before the first throttle command on D2 -> B1.
                movement.Changed += child => {
                    if (child is { CurrentBlockId: 6, TargetBlockId: 3 } && !blockedBeforeStart)
                    {
                        blockedBeforeStart = true;
                        layout.SetSensor(13, true);
                    }
                };
                movement.LocoChanged += loco => {
                    if (loco.Speed <= 0) return;
                    var child = movement.Snapshot().SingleOrDefault(x => x.Status == "running");
                    // Even a brief throttle pulse between simulator polls is unsafe.
                    if (child is { CurrentBlockId: 6, TargetBlockId: 3 })
                        Check(Volatile.Read(ref waitedForClearance), "throttle sent before B1 clearance");
                    if (child is not { CurrentBlockId: 6, TargetBlockId: 4 }) return;
                    // Return: let the simulator reach C2 and clear D2 before
                    // the movement loop resumes after sending cruise speed.
                    Interlocked.Increment(ref returnStarts);
                    Check(SpinWait.SpinUntil(() => layout.TryGetSensorState(14, out var arrived) && arrived &&
                        layout.TryGetSensorState(16, out var left) && !left, 3000), "missing fast C2 arrival");
                };
            }
            var result = runtime.StartStationShuttle(mode, plan, tracking.IsCertainAt);
            Check(result.Ok, mode + " " + result.Error);
            var visits = new List<int>();
            if (mode == "viaClosed")
            {
                await Task.Delay(250);
                Check(runtime.Snapshot().Single() is { Status: "waiting", Info: "block_closed:F1" } &&
                    dispatcher.Snapshot().Length == 0, "missing closure wait");
                Check(dispatcher.SetBlockClosure(7, false) == null, "reopen F1");
            }
            if (mode == "sectionWait")
            {
                await Task.Delay(250);
                var queued = runtime.Snapshot().Single();
                Check(queued is { Status: "waiting", CurrentBlockId: 1 } && queued.Info?.Contains("clear route") == true &&
                    !movement.Snapshot().Any(x => x.Status == "running"), "departure before first stop is free");
                await Release(7);
            }
            var diverted = false;
            var until = Environment.TickCount64 + 12000;
            while (movement.IsLocoManaged(7) && Environment.TickCount64 < until)
            {
                var child = movement.Snapshot().SingleOrDefault(x => x.Status == "running");
                if (mode == "viaRandom" && !waitedForClearance &&
                    child is { CurrentBlockId: 6, TargetBlockId: 3, Info: "Waiting for safety sensor #13 before departure" })
                {
                    Check(state.Locos[7].Speed == 0, "speed while B1 occupied");
                    Volatile.Write(ref waitedForClearance, true);
                    layout.SetSensor(13, false);
                }
                if (mode == "viaClosed" && waitsAt.Count == 0 &&
                    runtime.Snapshot().Single() is { Status: "waiting", CurrentBlockId: 7, Info: "block_closed:C1" or "block_closed:C2" })
                {
                    Check(state.Locos[7].Speed == 0 && dispatcher.Snapshot().Length == 0, "leased beyond closed VIA");
                    waitsAt.Add(7);
                    Check(dispatcher.SetBlockClosure(2, false) == null, "reopen C1");
                }
                if (sections && child != null)
                {
                    var parent = runtime.Snapshot().Single();
                    if (parent.Status == "waiting" && parent.Info?.Contains("waiting 1 s") == true)
                        sawTimer = true;
                    if (mode == "sectionWait" && !homeBlocked && visits.Contains(3) && parent.StepIndex == 2)
                    {
                        Occupy(1);
                        homeBlocked = true;
                    }
                    // The parent can still show the departure wait at A1 just
                    // after the child starts. Only count actual VIA stops.
                    if (parent is { Status: "waiting", CurrentBlockId: int at } &&
                        child.CurrentBlockId == at && child.Info == parent.Info &&
                        parent.Info?.Contains("clear route") == true && waitsAt.LastOrDefault() != at)
                    {
                        Check(state.Locos[7].Speed == 0 && child.TargetBlockId == null &&
                            dispatcher.Snapshot().All(lease => lease.LocoAddress != 7), "leased beyond VIA");
                        Check(driver.IsLocoManaged(7), "lost station ownership during wait");
                        waitsAt.Add(at);
                        if (mode == "sectionFinish") Check(runtime.Finish(mode), "finish while blocked");
                        else if (mode == "sectionStop") Check(driver.StopLocomotive(7), "stop while blocked");
                        else if (waitsAt.Count == 1)
                        {
                            Check(sawTimer && visits.SequenceEqual([7]),
                                $"skipped dwell at F1 (timer {sawTimer}, visits {string.Join(",", visits)})");
                            await Release(2);
                        }
                        else if (waitsAt.Count == 2)
                        {
                            // D1 is free, but it is pass-through and B1 is occupied.
                            Check(visits.SequenceEqual([7,2]), "left C1 for D1 before B1 became free");
                            await Release(3);
                        }
                        else await Release(1);
                    }
                }
                if (mode == "viaDivert" && !diverted && runtime.Snapshot().Single() is { CurrentBlockId: 7, Status: "waiting" })
                {
                    layout.SetBlock(4, "", 8);
                    layout.SetSensor(14, true); // C2 blocked after departure, B1 still free
                    diverted = true;
                }
                if (child?.TargetBlockId is int target && child.CurrentBlockId is int from &&
                    state.Locos.TryGetValue(7, out var moving) && moving.Speed > 0 && visits.LastOrDefault() != target)
                {
                    if (mode == "viaRandom" && from == 6 && target == 3)
                        Check(waitedForClearance && layout.TryGetSensorState(13, out var busy) && !busy,
                            "started through occupied B1");
                    visits.Add(target);
                    layout.SetSensor((ushort)(10 + target), true);
                    layout.SetSensor((ushort)(10 + from), false);
                }
                await Task.Delay(10);
            }
            var end = runtime.Snapshot().Single();
            if (mode == "viaClosed") Check(waitsAt.SequenceEqual([7]), "did not wait at F1 for reopening");
            if (mode == "viaBusy") Check(delayedVia, "missing delayed F1 notification");
            Check(!movement.IsLocoManaged(7) && end.Status == (mode == "sectionStop" ? "stopped" : "completed"),
                mode + " " + end + " " + string.Join(",", visits) + " waits " + string.Join(",", waitsAt) +
                " child " + movement.Snapshot().FirstOrDefault(x => x.Status == "running"));
            if (mode == "viaRandom")
                Check(blockedBeforeStart && waitedForClearance && returnStarts == 1,
                    $"D2 clearance and single departure to C2 (starts: {returnStarts})");
            if (sections)
            {
                Check(waitsAt.SequenceEqual(mode == "sectionWait" ? [7,2,7] : [7]), "wrong blocked stops " + string.Join(",", waitsAt));
                if (mode != "sectionWait")
                {
                    Check(visits.SequenceEqual([7]) && state.Locos[7].Speed == 0, "departed during stop or finish");
                    return;
                }
            }
            Check(mode != "viaDivert" || diverted, "missing stop at F1");
            int[] expectedVisits = mode == "viaRandom" ? [7,4,6,3,6,4,7,1] : [7,2,5,3,5,2,7,1];
            int[] expectedDraws = mode == "viaRandom" ? [2,2,2,2] : [];
            Check(visits.SequenceEqual(expectedVisits), mode + " visits " + string.Join(",", visits));
            Check(draw.Counts.SequenceEqual(expectedDraws), mode + " draws " + string.Join(",", draw.Counts));
            return;
        }
        if (!dwell && !platforms)
        {
            layout.SetBlock(3, "", 8);
            layout.SetBlock(4, "", 9);
        }
        layout.SetSensor(11, true);
        layout.SetSensor(12, false);
        layout.SetSensor(13, !dwell && !platforms);
        layout.SetSensor(14, !dwell && !platforms);
        if (dwell)
        {
            var result = runtime.StartStationShuttle("dwell", plan, tracking.IsCertainAt);
            if (mode == "dwellInvalid")
            {
                Check(!result.Ok && result.Error == "station_shuttle_invalid", "invalid return wait accepted");
                return;
            }
            Check(result.Ok, mode + " " + result.Error);
            var visits = new List<int>();
            var waits = new List<int>();
            var until = Environment.TickCount64 + 12000;
            var leftAt = 0L;
            while (movement.IsLocoManaged(7) && Environment.TickCount64 < until)
            {
                var parent = runtime.Snapshot().Single();
                var child = movement.Snapshot().SingleOrDefault(x => x.Status == "running");
                if (parent.Status == "waiting" && parent.CurrentBlockId is 2 or 4 &&
                    !waits.Contains(parent.CurrentBlockId.Value))
                {
                    Check(state.Locos[7].Speed == 0 && child?.TargetBlockId == null, "VIA departure prepared too soon");
                    Check(parent.Info!.Contains("waiting") && driver.IsLocoManaged(7), "missing dwell ownership");
                    waits.Add(parent.CurrentBlockId.Value);
                    if (mode == "dwellStop") Check(driver.StopLocomotive(7), "Stop at VIA");
                    if (mode == "dwellFinish") Check(runtime.Finish("dwell"), "Finish at VIA");
                }
                if (child?.TargetBlockId is int target && child.CurrentBlockId is int from &&
                    state.Locos.TryGetValue(7, out var moving) && moving.Speed > 0 && visits.LastOrDefault() != target)
                {
                    if (mode == "dwell" && from is 2 or 4)
                    {
                        var times = ((TestStation)cc).FunctionTimes.TakeLast(4).ToArray();
                        Check(times.Length == 4 && times[1] - times[0] >= 980, "engine started before dwell ended");
                        Check(times[2] - times[1] >= 630, "horn before engine run-up ended");
                        Check(times[3] - times[2] >= 80, "horn pulse cut short");
                        Check(Environment.TickCount64 - times[3] >= 180, "departure before post-pulse delay ended");
                    }
                    if (from == 4 || from == 2 && mode != "dwellPass") Check(Environment.TickCount64 - leftAt >= 1000, "VIA wait cut short");
                    visits.Add(target);
                    leftAt = Environment.TickCount64;
                    layout.SetSensor((ushort)(10 + target), true);
                    layout.SetSensor((ushort)(10 + from), false);
                }
                await Task.Delay(10);
            }
            var end = runtime.Snapshot().Single();
            Check(!movement.IsLocoManaged(7) && end.Status == (mode == "dwellStop" ? "stopped" : "completed"),
                mode + " " + end + " " + movement.Snapshot().LastOrDefault()?.Info);
            Check(end.EventProgress == null, "stale event on completed card");
            if (mode == "dwell")
            {
                Check(progress.Any(p => p is { Trigger: "beforeDeparture", Kind: "on", Function: 6, Name: "Engine", Seconds: 1 }),
                    "missing engine countdown");
                Check(progress.Any(p => p is { Trigger: "beforeDeparture", Kind: "delay", Function: -1, Seconds: 1 }),
                    "standalone delay countdown");
                Check(progress.Any(p => p is { Trigger: "departing", Kind: "pulse" }), "missing horn status");
            }
            if (mode == "dwell") Check(((TestStation)cc).Functions.Select(f => f.On).SequenceEqual([false,true,true,false,false,true,true,false]), "VIA actions");
            if (mode == "dwellPass")
            {
                Check(waits.SequenceEqual([4]) && visits.SequenceEqual([2,3,4,1]), "pass through C and stop on return");
                Check(((TestStation)cc).Functions.Select(f => f.On).SequenceEqual([true,false]), "passing pulse");
                return;
            }
            Check(waits.SequenceEqual(mode == "dwell" ? [2,4] : [2]) &&
                visits.SequenceEqual(mode == "dwell" ? [2,3,4,1] : [2]), mode + " unexpected stops or departure");
            return;
        }
        var trips = new ConcurrentQueue<(int Source, int Target)>();
        movement.MotionStarted += (_, _) => {
            var source = layout.BlocksForPersistence().Single(b => b.LocoAddress == 7).Id;
            var target = movement.Snapshot().Single(s => s.Status == "running").TargetBlockId!.Value;
            trips.Enqueue((source, target));
            if (mode == "movingStop") return;
            if (mode == "movingLast" && source == 1)
            {
                Check(runtime.FinishAllAfterCycle() == 1, "global flag in motion");
                Check(runtime.FinishAllAfterCycle() == 0, "global flag must be idempotent");
            }
            layout.SetSensor((ushort)(10 + target), true);
            layout.SetSensor((ushort)(10 + source), false);
        };
        if (platforms)
        {
            var result = runtime.StartStationShuttle("platforms", plan, tracking.IsCertainAt);
            Check(result.Ok, mode + " " + result.Error);
            for (var i = 0; i < 800 && movement.IsLocoManaged(7); i++) await Task.Delay(10);
            Check(!movement.IsLocoManaged(7) && runtime.Snapshot().Single().Status == "completed", mode + " incomplete");
            if (mode == "randomPlatforms")
            {
                Check(draw.Counts.SequenceEqual([2,2]), "draw once per departure, one chance per distinct platform");
                Check(trips.SequenceEqual([(1,4),(4,2)]), "random did not select both alternate tracks");
            }
            else
                Check(draw.Counts.IsEmpty && trips.SequenceEqual([(1,3),(3,1)]), "Auto must keep the lowest cost route");
            return;
        }
        if (split)
        {
            var wrongWay = Page(3,1);
            wrongWay.RouteRef!.ViaBlockIds = [2];
            var mismatch = runtime.StartStationShuttle("wrongVia", plan with { Inbound = [wrongWay] }, tracking.IsCertainAt);
            Check(!mismatch.Ok && mismatch.Error == "station_shuttle_changed", "wrong VIA accepted");
            var queued = runtime.StartStationShuttle("queued", plan, tracking.IsCertainAt);
            Check(queued.Ok && runtime.Stop("queued", false), "valid split VIA failed " + queued.Error);
            for (int i = 0; i < 100 && movement.IsLocoManaged(7); i++) await Task.Delay(10);
            Check(!movement.IsLocoManaged(7) && trips.IsEmpty, "unexpected departure");
            return;
        }
        Check(runtime.StartStationShuttle("no-return", plan with { Inbound = [] }, tracking.IsCertainAt).Error ==
            "station_shuttle_no_return", "one-way plan accepted");
        var failed = runtime.StartStationShuttle("bad", plan with { Inbound = [Page(3,1)] }, tracking.IsCertainAt);
        Check(!failed.Ok && failed.Error == "station_shuttle_no_return", "missing return accepted");
        void CheckQuickRouteBlocked(int from, int to, string reason = "locomotive_already_managed")
        {
            var quick = Page(from, to);
            quick.Id = "quick-route-loco-7";
            quick.Name = "Quick route";
            Check(driver.StartAuto("quick", [quick]).Error == reason, mode + " allowed Quick Route via Train Driver");
            Check(movement.StartTransient(quick, calibrationBypass: false).Error == reason, mode + " allowed direct Quick Route");
            Check(!driver.IsLocoManaged(6), "unrelated locomotive locked");
        }
        state.Locos[7] = new(7, 24, true, 0);
        CheckQuickRouteBlocked(1, 4, "locomotive_moving");
        Check(!runtime.StartStationShuttle("moving", plan, tracking.IsCertainAt).Ok, "moving train accepted");
        state.Locos[7] = new(7, 0, true, 0);
        Check(!runtime.StartStationShuttle("changed", plan with { RouteId = "missing" }, tracking.IsCertainAt).Ok,
            "missing station route accepted");
        Check(runtime.StartStationShuttle("wrong", plan with { LocoId = "another" }, tracking.IsCertainAt).Error ==
            "station_assignment_changed", "wrong assignment accepted");
        if (mode == "once")
        {
            var directory = Directory.CreateDirectory(Path.Combine(env.ContentRootPath, "sd", "audio"));
            File.WriteAllBytes(Path.Combine(directory.FullName, "platform.wav"), []);
            File.WriteAllBytes(Path.Combine(directory.FullName, "removed.wav"), []);
        }
        if (mode == "repeat")
        {
            File.WriteAllText(Path.Combine(env.ConfigRootPath, "locos.json"), """
                [{"id":"seven","name":"M62","address":7,"cruisingSpeed":24,"maxSpeed":30,"functions":[
                 {"bindingId":33,"number":28},{"bindingId":34,"number":1},{"bindingId":34,"number":2},{"bindingId":35,"number":29}]}]
                """);
        }
        var start = runtime.StartStationShuttle("run", plan, tracking.IsCertainAt);
        Check(start.Ok && start.State?.StationRouteId == "route" && movement.IsLocoManaged(7), mode + " " + start.Error);
        Check(!runtime.StartStationShuttle("second", plan, tracking.IsCertainAt).Ok, "double booking");
        await Task.Delay(150);
        Check(trips.IsEmpty && (mode == "abort" || runtime.Snapshot().Single().Status == "waiting"), "left for full station");
        CheckQuickRouteBlocked(1, 4);
        if (mode == "stop") Check(driver.StopLocomotive(7), "stop");
        else if (mode == "abort") Check(driver.StopAllMovements(true) > 0, "abort");
        else if (mode == "lost") tracking.SetEnabled(false);
        else
        {
            layout.SetSensor(14, false);
            layout.SetBlock(4, "", 0);
        }
        var deadline = Environment.TickCount64 + 12000;
        var handled = 0;
        var acknowledged = 0;
        while (movement.IsLocoManaged(7) && Environment.TickCount64 < deadline)
        {
            var status = runtime.Snapshot().Single();
            if (mode == "once" && status.EventProgress is { Kind: "playAudio", Name: "platform.wav" }
                && audio.Count > acknowledged && acknowledged < 2)
            {
                var request = audio.ElementAt(acknowledged);
                Check(trips.Count == acknowledged && request.WaitForEnd && request.FileName == "/sd/audio/platform.wav",
                    "departure did not wait for audio");
                Check(movement.CompleteAudio(request.RequestId, true), "missing audio request");
                if (acknowledged == 0) File.Delete(Path.Combine(env.ContentRootPath, "sd", "audio", "removed.wav"));
                acknowledged++;
            }
            if (mode == "movingStop" && !trips.IsEmpty && handled == 0)
            {
                handled = 1;
                CheckQuickRouteBlocked(1, 4);
                Check(driver.StopLocomotive(7), "stop while running");
            }
            if (status.Status == "waiting" && status.StepIndex == 2 && handled < trips.Count)
            {
                handled = trips.Count;
                if (handled == 1)
                {
                    CheckQuickRouteBlocked(4, 2);
                    layout.SetBlock(1, "", 9);
                    layout.SetSensor(11, true); // A1 blocked. Return to A2.
                    layout.SetSensor(13, false); // B1 available on the second lap.
                    layout.SetBlock(3, "", 0);
                }
                if (mode == "finish") Check(runtime.Finish("run"), "safe finish");
                if (mode == "last" || mode == "repeat" && handled == 3)
                    Check(runtime.FinishAfterCycle("run"), "finish after return");
                if (!repeat) Check(!runtime.FinishAfterCycle("run"), "last cycle on single trip");
            }
            if (mode == "home" && status.Status == "waiting" && status.StepIndex == 1 && trips.Count == 2)
                Check(runtime.FinishAfterCycle("run"), "last at home");
            await Task.Delay(10);
        }
        var final = runtime.Snapshot().Single();
        Check(!movement.IsLocoManaged(7) && final.Status == (mode switch {
            "stop" or "movingStop" => "stopped", "abort" => "aborted", "lost" => "error", _ => "completed"
        }), mode + " " + final);
        (int,int)[] expected = mode switch {
            "stop" or "abort" or "lost" => [],
            "finish" or "movingStop" => [(1,4)],
            "repeat" => [(1,4),(4,2),(2,3),(3,2)],
            _ => [(1,4),(4,2)]
        };
        if (mode == "randomBlocked") Check(draw.Counts.IsEmpty, "occupied tracks included in platform draw");
        Check(trips.SequenceEqual(expected), mode + " " + string.Join(", ", trips));
        if (mode == "once") Check(eventWarnings.SequenceEqual([
            (7, "movement_audio_file_missing", "missing.wav"),
            (7, "movement_audio_file_missing", "removed.wav")]), "missing audio warnings");
        if (mode == "once") Check(acknowledged == 2 && audio.Count == 3 && !audio.Last().WaitForEnd, "audio order");
        var calls = ((TestStation)cc).Functions.ToArray();
        if (mode == "repeat")
        {
            Check(calls.Select(f => f.On).SequenceEqual([true,false,true,false]), "two valid horn pulses");
            Check(eventWarnings.SequenceEqual([(7, "movement_binding_skipped", "#32"),
                (7, "movement_binding_ambiguous", "#34"), (7, "movement_binding_unsupported", "#35")]),
                "one warning per binding issue");
            Check(skippedSteps.SequenceEqual([new(32, "started", 1), new(32, "departing", 1),
                new(32, "finished", 1), new(34, "started", 2), new(35, "started", 3)]),
                "warnings identify the binding and the step in its own event tab");
        }
        Check(calls.All(f => f.Address == 7 && f.Fn == (mode == "repeat" ? 28 : 6)), "wrong binding");
        if (mode == "last")
        {
            Check(audio.IsEmpty && eventWarnings.Count == 3 && eventWarnings.All(w => w == (7, "movement_audio_no_player", "platform.wav")),
                "expected warnings for both blocking and background audio without a player");
            Check(calls.Select(f => f.On).SequenceEqual([true, false]), "missing player interrupted subsequent actions");
        }
        if (mode == "once") Check(calls.Select(f => f.On).SequenceEqual([true,false,true,false,true,false,true]), "event order " + string.Join(",", calls));
        if (mode == "abort") Check(calls.Select(f => f.On).SequenceEqual([true,false]), mode + " pulse cleanup");
        Check(state.Locos[7].Speed == 0, mode + " did not stop");
        Check(!driver.IsLocoManaged(7), mode + " left Quick Route locked");
        Check(driver.Snapshot().Length <= 2 && ((TestStation)cc).EmergencyCalls == (mode == "abort" ? 1 : 0),
            "driver leak or emergency count");
        if (mode == "stop")
        {
            layout.SetSensor(14, false);
            // Wait for filtered occupancy to clear before removing the parked train.
            for (var i = 0; i < 200 && layout.TryGetSensorState(14, out var on) && on; i++)
                await Task.Delay(10);
            layout.SetBlock(4, "", 0);
            var quick = Page(1, 4);
            quick.Id = "quick-route-loco-7";
            quick.Name = "Quick route";
            var accepted = driver.StartAuto("after-stop", [quick]);
            Check(accepted.Ok, "Quick Route after Stop: " + accepted.Error);
            for (var i = 0; i < 300 && driver.IsLocoManaged(7); i++) await Task.Delay(10);
            Check(!driver.IsLocoManaged(7) && trips.SequenceEqual([(1,4)]), "Quick Route did not complete");
        }
    }
}
