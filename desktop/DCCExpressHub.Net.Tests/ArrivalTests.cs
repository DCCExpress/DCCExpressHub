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

    static void CheckTurnoutPreview(bool reed)
    {
        using var temp = new TempLayout();
        var env = new AppPaths(temp.Root);
        Directory.CreateDirectory(env.ConfigRootPath);
        var nodes = new[] { "D1", "A1" };
        var blocks = nodes.Select((name, i) => new { id = i + 1, name, nodeIndex = i }).ToArray();
        var elements = blocks.SelectMany(b => new object[] {
            new { b.id, b.name, type = "trackblock", text = b.name, sensorAddress = b.id + 10 },
            new { id = b.id + 10, type = "tracksensor", address = b.id + 10 },
            new { id = b.id + 20, type = "trackturnoutright", turnoutAddress = b.id + 1,
                outputMode = "accessory", turnoutClosedValue = true }
        }).ToList();
        var turnoutStates = new[] { new { address = 2, closed = false }, new { address = 3, closed = false } };
        var route = new { fromBlockId = 1, toBlockId = 2, locoDirection = "forward", nodes, blockPath = blocks,
            edgePath = new[] { new { from = "D1", to = "A1", locoDirection = "forward", turnoutStates } }, turnoutStates };
        void WriteLayout() => File.WriteAllText(Path.Combine(env.ConfigRootPath, "layout.json"), JsonSerializer.Serialize(new {
            layers = new[] { new { elements } },
            routeTopology = new { graph = new { ready = true, nodes = nodes.Select(name => new { name }) },
                routeTable = new[] { route } }
        }));
        WriteLayout();
        var state = new HubState();
        var layout = new LayoutRuntime(env, state);
        Check(layout.SaveDetectionMode(reed ? "reed" : "occupancy"), "preview detection mode");
        layout.RestoreTurnoutDisplayStates(new Dictionary<ushort, bool> { [2] = true, [3] = true },
            new Dictionary<ushort, byte>());
        var cc = DispatchProxy.Create<ICommandCenter, TestStation>();
        var sw = new SwitchManManager();
        var dispatcher = new DispatcherRuntime(layout, cc, sw, NullLogger<DispatcherRuntime>.Instance);
        var events = new TrainEventRuntime(env, NullLogger<TrainEventRuntime>.Instance);
        var movement = new MovementRuntime(layout, dispatcher, sw, new(env), events, cc, state,
            env, new(), new(), NullLogger<MovementRuntime>.Instance);
        var tracking = new TrainTrackingRuntime(env, layout, state, cc, movement, NullLogger<TrainTrackingRuntime>.Instance);
        layout.SetBlock(1, "", 5);
        layout.SetSensor(12, false);
        Check(dispatcher.SetBlockClosure(2, true) == null, "close A1");
        tracking.SetEnabled(true);
        if (reed) state.Locos[5] = new(5, 25, true, 0);
        int? Prediction()
        {
            var loco = tracking.Snapshot().Locos.Single(l => l.LocoAddress == 5);
            Check(loco.CurrentBlockId == 1, "preview must leave #5 in D1");
            return loco.PredictedNextBlockId;
        }
        Check(Prediction() == null, "default turnout values cannot predict A1");
        layout.Rebuild();
        Check(layout.RuntimeSnapshot().Count(item => item.Type == "turnoutDisplayRestored") == 2 &&
            layout.AccessorySaveSnapshot().Basic[2] && layout.AccessorySaveSnapshot().Basic[3] &&
            Prediction() == null, "layout save keeps restored drawings without confirming them");
        layout.SetTurnout(2, false);
        Check(Prediction() == null, "both turnouts must be live");
        layout.SetTurnout(3, false);
        Check(Prediction() == 2 && !layout.BlocksForPersistence().Single(b => b.Id == 2).TargetOnly,
            "manual preview must still warn of closed A1 without reserving it");
        layout.SetTurnout(2, true);
        Check(Prediction() == null, "changed turnout removes preview");
        layout.SetTurnout(2, false);
        layout.Rebuild();
        Check(Prediction() == 2 && layout.RuntimeSnapshot().All(item => item.Type != "turnoutDisplayRestored"),
            "save keeps live positions over drawings");
        layout.InvalidateTurnoutFeedback();
        Check(Prediction() == null, "disconnected turnout cache cannot predict");
        layout.RestoreTurnoutDisplayStates(new Dictionary<ushort, bool> { [3] = true }, new Dictionary<ushort, byte>());
        elements.RemoveAt(elements.Count - 1);
        WriteLayout();
        layout.Rebuild();
        Check(layout.RuntimeSnapshot().All(item => item.Type != "turnoutDisplayRestored"), "discard removed drawings");
    }

    public static async Task Run()
    {
        CheckTurnoutPreview(false);
        CheckTurnoutPreview(true);
        var route = new MovementPlanModel
        {
            Blocks = [new() { Name = "A3" }, new() { Name = "B2" }, new() { Name = "C4" }]
        };
        Check(route.DescribeRoute() == "A3 → B2 → C4", "TaskMan route arrows");

        using (var temp = new TempLayout())
        {
            var env = new AppPaths(temp.Root);
            Directory.CreateDirectory(env.ConfigRootPath);
            File.WriteAllText(Path.Combine(env.ConfigRootPath,"locos.json"),
                JsonSerializer.Serialize(new[]{ new { address=7, maxSpeed=30 } }));
            var center = new ConfiguredCommandCenter(DispatchProxy.Create<ICommandCenter,TestStation>(),
                env, NullLogger<ConfiguredCommandCenter>.Instance);
            Check(center.ReloadLocomotiveConfiguration(), "load loco speed limits");
            Check(center.LimitSpeed(7,66)==30 && center.LimitSpeed(7,0)==0, "manual speed limit");
            Check(!await center.SetLocoAsync(7,31,true) && await center.SetLocoAsync(7,30,true)
                && await center.SetLocoAsync(7,0,true), "command center limit or stop");
            Check(!center.AllowsThrottle("<t 7 31 1>") && !center.AllowsThrottle("<t 1 7 31 1>") &&
                !center.AllowsThrottle("<t 7 12 1>", _=>true) && center.AllowsThrottle("<t 7 0 1>", _=>true),
                "raw throttle limit or stop");
        }
        await Parallel.ForEachAsync(Enumerable.Range(0, 64),
            new ParallelOptions { MaxDegreeOfParallelism = 4 },
            async (n, _) => await Scenario((n & 1) != 0, (n & 2) != 0, (n & 4) != 0,
                (n & 8) != 0, (n & 16) != 0, (n & 32) == 0 ? "" : "arrived"));
        foreach (var stop in new[] { "afterLeave", "reedPulse", "waitLeave" })
            await Scenario(false, true, true, stop == "reedPulse", false, stop);
        await Scenario(true, false, true, false, true, "doubleFlip");
        await Scenario(true, true, true, true, true, "doubleFlip");
        await Scenario(true, true, true, false, false, "before");
        await Scenario(false, true, false, false, false, "resume");
        await Scenario(false, true, false, false, false, "throttle");
        await Scenario(true, true, false, false, false, "precisionThrottle");
        await Scenario(false, true, false, false, false, "abort");
        await Scenario(true, true, false, false, false, "precisionAbort");
        foreach (var action in new[] { "prepareStop", "prepareAbort", "prepareStopAll", "prepareAbortAll" })
            await Scenario(false, true, false, false, false, action);
        Console.WriteLine("Stop and Abort cancel automatic and semi-automatic runs, including precision braking: PASS");
        Console.WriteLine("Movement arrival, orientation, STOP, Resume and persistence: 71 scenarios PASS");
        await Scenario(false, true, false, false, false, "entry");
        Console.WriteLine("Block enter before multi-sensor arrived: PASS");
        foreach (var reverse in new[] { false, true })
            await Scenario(reverse, true, false, false, false, "precision");
        await Scenario(false, true, false, false, true, "precision");
        await Scenario(false, true, false, false, false, "lostSensor");
        Console.WriteLine("Precision braking movement: direction, geometry, approval, S88 timing PASS");
        for (int n = 0; n < 16; n++)
            await Scenario((n & 1) != 0, (n & 2) != 0, (n & 4) != 0, (n & 8) != 0, false, "manual");
        Console.WriteLine("Manual tracking, reed and occupancy, reference flips: 16 scenarios PASS");
    }

    public static async Task SurveyRuns()
    {
        foreach (var reed in new[] { false, true })
            await Scenario(false, true, false, reed, false, "survey");
        await Scenario(false, true, false, false, false, "map");
        await Scenario(false, true, false, false, false, "mapStop");
        await Scenario(false, true, false, false, false, "mapMissing");
        await Scenario(false, true, false, false, false, "surveySeries");
        await Scenario(false, true, false, false, false, "surveyRetry");
        await Scenario(false, true, false, false, false, "surveyStop");
        await Scenario(false, true, false, false, false, "surveyMissing");
        Console.WriteLine("Survey between non-block sensors, occupancy and reed: PASS");
    }

    static async Task Scenario(bool reversed, bool forward, bool flip, bool reed, bool via, string stop)
    {
        using var temp = new TempLayout();
        var env = new AppPaths(temp.Root);
        var direction = forward ? "forward" : "reverse";
        var arrival = flip ? (forward ? "reverse" : "forward") : direction;
        var mapping = stop is "map" or "mapStop" or "mapMissing";
        var series = mapping || stop is "surveySeries" or "surveyRetry" or "surveyStop" or "surveyMissing";
        var doubleFlip = stop == "doubleFlip";
        var precision = stop is "precision" or "lostSensor" or "precisionThrottle" or "precisionAbort";
        var complete = stop is "" or "resume" or "entry" or "survey" || doubleFlip || precision;
        var count = via ? 3 : 2;
        var nodes = new[] { "A", "B", "C" }.Take(count).ToArray();
        var blocks = nodes.Select((name, i) => new { id = i + 1, name, nodeIndex = i }).ToArray();
        // A stale event rule must not replace the real occupancy edge in precision mode.
        var stale = new[] { new { sensor = 999, state = true } };
        var legacy = new { arrival = stale, arrived = stale, leave = stale };
        var overlap = new { arrived = new[] { new { sensor = 11, state = false }, new { sensor = 12, state = true } } };
        var elements = blocks.SelectMany(b => new object[] {
            new { b.id, b.name, type = "trackblock", text = b.name, sensorAddress = b.id + 10, length = b.id == 1 ? 400 : 600,
                eventConfig = precision ? (object)new { forward = legacy, reverse = legacy } :
                    stop == "entry" && b.id == 2 ? new { forward = overlap } : null },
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
        if (series)
        {
            nodes = ["A", "X", "Y", "B"];
            blocks[1] = new { id = 2, name = "B", nodeIndex = 3 };
            edges = nodes.Zip(nodes.Skip(1), (from, to) => (object)new { from, to, locoDirection = direction }).ToList();
        }
        var route = new { fromBlockId = 1, toBlockId = count, locoDirection = direction,
            arrivalDirection = doubleFlip ? direction : arrival, nodes, blockPath = blocks, edgePath = edges };
        var returnTrial = reversed && !via && stop == "precision";
        var reverse = new { fromBlockId = 2, toBlockId = 1, locoDirection = "reverse",
            nodes = nodes.Reverse(), blockPath = blocks.Reverse().Select(b => new { b.id, b.name, nodeIndex = nodes.Length - 1 - b.nodeIndex }),
            edgePath = nodes.Reverse().Zip(nodes.Reverse().Skip(1), (from, to) => new { from, to, locoDirection = "reverse" }) };
        File.WriteAllText(Path.Combine(env.ConfigRootPath, "layout.json"), JsonSerializer.Serialize(new {
            layers = new[] { new { elements } },
            routeTopology = new { graph = new { ready = true, nodes = nodes.Select(name => new { name,
                detectors = series && name is "X" or "Y" ? new[] { new { address = 31 } } : stop == "survey" && name == "A" ? new[] { new { address = 31 }, new { address = 32 } } : null }) },
                routeTable = returnTrial || series ? new object[] { route, reverse } : new object[] { route } }
        }));

        var state = new HubState { TrackPower = true };
        var layout = new LayoutRuntime(env, state);
        Check(layout.SaveDetectionMode(reed ? "reed" : "occupancy"), "detection mode");
        var cc = DispatchProxy.Create<ICommandCenter, TestStation>();
        var switches = new SwitchManManager();
        var dispatcher = new DispatcherRuntime(layout, cc, switches, NullLogger<DispatcherRuntime>.Instance);
        var events = new TrainEventRuntime(env, NullLogger<TrainEventRuntime>.Instance);
        var observed = new System.Collections.Concurrent.ConcurrentQueue<TrainEventPayload>();
        events.Changed += e => {
            if (e.ResourceType == "block" && e.Event is "enter" or "arrived") observed.Enqueue(e);
        };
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
            if (series) layout.SetSensor(31, false);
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
            Check(observed.IsEmpty, "manual tracking emitted train events");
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
        long entered = 0, zero = 0;
        File.WriteAllText(Path.Combine(env.ConfigRootPath,"locos.json"),
            JsonSerializer.Serialize(new[]{ new { id="survey-test", address=7, cruisingSpeed=24, maxSpeed=30 } }));
        var commanded = 0;
        movement.LocoChanged += loco => { if (loco.Speed > 0) commanded = loco.Speed; };
        if (precision)
        {
            Check(!layout.PrecisionEnabled && !layout.SaveDetectionMode("reed", true), "reed must reject precision");
            Check(movement.SaveAutomationSettings("occupancy", true) && new LayoutRuntime(env).PrecisionEnabled, "settings persistence");
            void Save(int length, bool validated, int cruisingSpeed = 20)
            {
                var sample = new PrecisionBrakingProfile.Trial(20, reversed ? "reverse" : "forward",
                    500,380,380,DateTimeOffset.UtcNow,0);
                File.WriteAllText(Path.Combine(env.ConfigRootPath,"locos.json"),
                    JsonSerializer.Serialize(new[]{ new { address=7, name="Test", cruisingSpeed, locomotiveLengthMm=length,
                        wagonsLengthMm=160, trainClearanceMarginMm=40,
                        precisionBraking = new { validated, trials=new[]{sample}, sensorDistanceMm=50,
                            routeRef = new { fromBlockId = returnTrial ? 2 : 1, toBlockId = returnTrial ? 1 : count,
                                direction = returnTrial ? "reverse" : direction } } } },
                        new JsonSerializerOptions(JsonSerializerDefaults.Web)));
            }
            bool Reject(int speed) => !movement.StartTransient(new() { Id="bad", Name="bad", Speed=speed,
                RouteRef=new(){FromBlockId=1,ToBlockId=count,Direction=direction} },false).Ok;
            Save(200,false);
            Check(Reject(20),"unapproved profile accepted");
            Save(201,true);
            var shortSource = movement.StartTransient(new() { Id="bad", Name="bad", Speed=20,
                RouteRef=new(){FromBlockId=1,ToBlockId=count,Direction=direction} },false);
            Check(!shortSource.Ok && shortSource.Error?.Contains(" / A / ") == true &&
                shortSource.Error.Contains("[source]: too_short"), "wrong source: " + shortSource.Error);
            Save(200,true);
            Save(200,true,21);
            Check(Reject(20),"mismatched cruising speed accepted");
            Check(new PrecisionStopPlanner(env).Check(new HashSet<int> { 7 }).All(row => row.Step == 21 && row.Error == "direction_speed"),"wrong CHECK step");
            Save(200,true);
            var rows = new PrecisionStopPlanner(env).Check(new HashSet<int> { 7 }).ToArray();
            Check(!new PrecisionStopPlanner(env).Check(new HashSet<int> { 8 }).Any(), "unplaced locomotive checked");
            Check(rows.Length == count*2 && rows.Count(x=>x.Error=="direction_speed")==count &&
                rows.Any(x=>x.Block=="B" && x.HoldSeconds==0.4) &&
                rows.Any(x=>x.Block=="A" && x.HoldSeconds==0), "CHECK vs 400/600 geometry");
            var layoutFile = Path.Combine(env.ConfigRootPath,"layout.json");
            var original = File.ReadAllText(layoutFile);
            var custom = System.Text.Json.Nodes.JsonNode.Parse(original)!;
            var dest = custom["layers"]![0]!["elements"]!.AsArray().First(x=>x?["sensorAddress"]?.ToString()=="12")!;
            var srcBlock = new MovementPlanResourceModel { BlockId=1, SensorAddress=11 };
            var dstBlock = new MovementPlanResourceModel { BlockId=2, SensorAddress=12 };
            var testPlan = new MovementPlanModel { Direction="forward", Blocks=[srcBlock,dstBlock],
                Legs=[new(){Index=0,From=srcBlock,To=dstBlock}] };
            foreach (var (reference,anchor,offsetMm,expectedHold) in new[]{
                ("forward","front",60,0.32), ("reverse","rear",40,0.04),
                ("forward","center",0,0.2), ("reverse","rear",5,-1.0) })
            {
                testPlan.Legs[0].ArrivalReferenceDirection = reference;
                dest["precisionStops"] = new System.Text.Json.Nodes.JsonObject {
                    [reference] = JsonSerializer.SerializeToNode(new { anchor,offsetMm }) };
                File.WriteAllText(layoutFile,custom.ToJsonString());
                var prediction = new PrecisionStopPlanner(env).Plan(testPlan,7,!reversed,20);
                Check(expectedHold < 0 ? prediction.Error?.Contains("stop_position")==true :
                    prediction.Holds?[0].HoldSeconds==expectedHold, $"stop {reference} {anchor}: {prediction.Error} {prediction.Holds?[0].HoldSeconds}");
            }
            File.WriteAllText(layoutFile,original);
            movement.LocoChanged += loco => { if (entered>0 && loco.Speed==0 && zero==0) zero=Environment.TickCount64; };
        }
        var stopped = false;
        int passes = 0;
        var pageId = mapping ? "quick-route-loco-7-map" : series || stop == "survey" ? "quick-route-loco-7-survey" : "test";
        void Stop() => stopped = movement.Stop(pageId);
        events.Changed += e =>
        {
            if (e.Event == stop && stop is "arrived" or "afterLeave") Stop();
        };
        var sequences = new SequentialMovementRuntime(movement, layout, state, env, NullLogger<SequentialMovementRuntime>.Instance);
        var driver = new TrainDriverRuntime(movement, sequences);
        var abort = stop is "abort" or "precisionAbort";
        var throttle = abort || stop is "throttle" or "precisionThrottle" || stop.StartsWith("prepare", StringComparison.Ordinal);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        movement.MotionStarted += (_, _) =>
        {
            if (throttle) { started.TrySetResult(); return; }
            if (series)
            {
                var outwards = ++passes % 2 == 1;
                Check(state.Locos[7].Forward == outwards, "survey direction");
                layout.SetSensor((ushort)(outwards ? 11 : 12), false);
                if (stop is not ("surveyMissing" or "mapMissing")) layout.SetSensor(31, true);
                Thread.Sleep(stop == "surveyRetry" ? passes == 6 ? 1050 : 700 : 150);
                layout.SetSensor(31, false);
                layout.SetSensor((ushort)(outwards ? 12 : 11), true);
                return;
            }
            if (stop == "survey")
            {
                layout.SetSensor(31, true);
                Thread.Sleep(100);
                layout.SetSensor(32, true);
            }
            if (stop == "resume")
            {
                var task = driver.Snapshot().Single().TaskId;
                Check(driver.Pause(task), "explicit driver hold");
                layout.SetSensor(12, true);
                Check(!driver.Resume(task) && driver.Snapshot().Single() is
                    { Status: "paused", Error: "resume_sensor:12" } &&
                    movement.GetState("test").DesiredSpeed == 0 &&
                    dispatcher.Snapshot().Length == 1, "blocked resume lost hold or authority");
                layout.SetSensor(12, false);
                Check(SpinWait.SpinUntil(() => layout.TryGetSensorState(12, out var on) && !on, 2000),
                    "sensor OFF did not settle");
                Check(movement.GetState("test").DesiredSpeed == 0 && driver.Resume(task) &&
                    movement.GetState("test").DesiredSpeed == 24 &&
                    driver.Snapshot().Single() is { Status: "running", Error: null }, "explicit retry");
            }
            if (precision)
            {
                if (entered != 0) return;
                if (stop == "precision")
                {
                    // Raw OFF starts the clock. A short contact loss and repeated
                    // snapshots must not move either endpoint of the measurement.
                    layout.SetSensor(11, false);
                    layout.SetSensor(11, true);
                    layout.SetSensor(11, false);
                    Thread.Sleep(100);
                    layout.SetSensor(11, false);
                }
                entered = Environment.TickCount64;
                layout.SetSensor(12,true);
                layout.SetSensor(11,false);
                if (stop == "lostSensor") layout.SetSensor(12,false);
                return;
            }
            if (stop == "before") { Stop(); return; }
            layout.SetSensor(12, true);
            if (stop == "reedPulse") Stop();
            if (!reed && stop is not ("waitLeave" or "entry")) layout.SetSensor(11, false);
        };
        bool sent = false;
        movement.Changed += s =>
        {
            if (stop == "mapStop" && !stopped && s.Map?.Turning == true && s.Status == "running") { stopped = true; movement.Stop(pageId); }
            if (!stopped && stop == "surveyStop" && s.Survey?.Turning == true && s.Status == "running")
            {
                stopped = true;
                movement.Stop(pageId);
            }
            if (!stopped && stop == "waitLeave" && s.Info == "Waiting to leave A") Stop();
            if (via && !sent && s.CurrentBlockId == 2 && s.TargetBlockId == 3 && s.Moving &&
                s.Info?.Contains("Waiting for arrival") == true)
            {
                sent = true;
                layout.SetSensor(13, true);
                if (!reed) layout.SetSensor(12, false);
            }
        };
        if (precision)
        {
            var page = new MovementPageModel { Id="preflight", Name="preflight",
                RouteRef=new(){FromBlockId=1,ToBlockId=count,Direction=direction} };
            Check(movement.CheckPrecisionRoute([page],7)==null,"valid sequence rejected");
            var bad = new MovementPageModel { Id="bad", Name="bad", RouteRef=page.RouteRef, Speed=21 };
            Check(movement.CheckPrecisionRoute([page,bad],7)==null,"legacy route speed used in CHECK");
        }
        var run = new MovementPageModel { Id = pageId, Name = "test", Speed = 43,
            RouteRef = new() { FromBlockId = 1, ToBlockId = count, Direction = direction } };
        (bool Ok, string? Error) result;
        if (stop.StartsWith("prepare", StringComparison.Ordinal))
        {
            run.ExpectedLocoAddress = 7;
            var emergency = stop.Contains("Abort", StringComparison.Ordinal);
            var accepted = false;
            driver.Changed += task =>
            {
                if (task.Status != "created") return;
                accepted = stop.EndsWith("All", StringComparison.Ordinal)
                    ? driver.StopAllMovements(emergency) == 1
                    : emergency ? driver.Abort(task.TaskId) : driver.StopLocomotive(7);
            };
            var request = driver.Start("preparing", run);
            Check(accepted && !request.Ok && !driver.IsLocoManaged(7) &&
                driver.Snapshot().Single().Status == (emergency ? "aborted" : "stopped") &&
                !driver.Resume("preparing") && !started.Task.IsCompleted && dispatcher.Snapshot().Length == 0 &&
                state.EmergencyStop == emergency && ((TestStation)cc).EmergencyCalls == (emergency ? 1 : 0),
                stop + " failed during driver preparation");
            return;
        }
        if (stop is "throttle" or "abort")
        {
            run.ExpectedLocoAddress = 7;
            var start = driver.Start("semi-auto", run);
            result = (start.Ok, start.Error);
        }
        else if (mapping)
        {
            tracking.SetEnabled(true);
            File.WriteAllText(Path.Combine(env.ConfigRootPath,"survey-speeds.json"),
                JsonSerializer.Serialize(new[]{true,false}.Select(dir => new SurveySpeedProfile(
                    "survey-test",24,dir,dir ? 50 : 60,[new SurveySample(50,null,"single")],50,DateTimeOffset.UtcNow))));

            var preview = movement.PreviewMap(7,1,tracking);
            Check(preview.Paths.Length == 2 && preview.Paths[0].Spans[0].First == 31 &&
                preview.Paths[0].Spans[0].Second == 12 && !preview.Paths[1].Forward, "bad map preview");
            Check(!movement.StartMap(7,1,tracking,"stale").Ok, "stale preview accepted");
            result = movement.StartMap(7,1,tracking,preview.Token);
        }
        else if (series)
        {
            run.ExpectedLocoAddress = 7;
            tracking.SetEnabled(true);
            Check(tracking.IsCertainAt(7, 1), "survey start tracking");
            result = movement.StartTransient(run, calibrationBypass: false,
                survey: new SurveyReference(31, 12, 50, 3, stop == "surveyRetry").WithTracking(tracking, 7));
        }
        else if (stop == "survey")
        {
            run.ExpectedLocoAddress = 7;
            result = movement.StartTransient(run, calibrationBypass: false, survey: new(31, 32, 50));
        }
        else result = movement.StartTransient(run);
        if (throttle && result.Ok)
        {
            await started.Task.WaitAsync(TimeSpan.FromSeconds(3));
            var task = driver.Snapshot().Single().TaskId;
            var cruise = precision ? 20 : 24;
            Check(!driver.StopLocomotive(8) && state.Locos[7].Speed == cruise, "wrong throttle owner");
            Check(abort ? (precision ? sequences.StopMovement("test", true) : driver.Abort(task)) :
                precision ? driver.StopLocomotive(7) : driver.Stop(task), "throttle stop rejected");
            Check(!driver.Resume(task), "stopped task accepted resume");
        }
        if (stop == "entry")
        {
            Check(SpinWait.SpinUntil(() => !observed.IsEmpty, 3000), "missing block enter");
            layout.SetSensor(12, true);
            await Task.Delay(250);
            Check(observed.Count == 1 && observed.Single() is
                { Event: "enter", ResourceId: 2, SensorAddress: 12, LocoAddress: 7 } &&
                Position() == 1 && dispatcher.Snapshot().Length == 1,
                "repeated enter or premature handoff during overlap");
            layout.SetSensor(11, false);
        }
        Check(result.Ok, description + " " + result.Error);
        var timeout = Environment.TickCount64 + (series ? 48000 : 6000);
        while (movement.IsLocoManaged(7) && Environment.TickCount64 < timeout)
            await Task.Delay(10);
        var final = movement.GetState(pageId);
        if (stop == "survey") Check(final.Survey is { SpeedStep: 24, MmPerSecond: > 0 } &&
            state.Locos[7].Speed == 0, "survey completion " + final);
        if (movement.IsLocoManaged(7)) { Stop(); throw new Exception(description + " timeout " + final); }
        if (mapping)
        {
            if (stop == "mapMissing")
            {
                Check(passes == 1 && final.Error == "survey_missed:X" && final.Map is { Finished:false, Done:0 } &&
                    state.Locos[7].Speed == 0, "missing feedback failed " + final);
                return;
            }
            if (stop == "mapStop")
            {
                Check(passes == 1 && stopped && final.Map?.Finished == false && state.Locos[7].Speed == 0,
                    "map stop failed " + final);
                return;
            }
            Check(passes == 2 && final.Map is { Finished:true, Done:2 } && state.Locos[7].Speed == 0 &&
                final.CurrentBlockId == 1 && !File.Exists(Path.Combine(env.ConfigRootPath,"survey-map.json")), "map failed " + final);
            try { movement.SaveMap(7, "stale"); throw new Exception("stale map saved"); }
            catch (InvalidOperationException ex) when (ex.Message == "map_incomplete") { }
            Check(movement.SavedMaps().Length == 0, "unsaved tour in archive");
            movement.SaveMap(7, final.Map!.Token);
            var reloaded = new MovementRuntime(layout, dispatcher, switches, new(env), events, cc, state,
                env, new(), new(), NullLogger<MovementRuntime>.Instance).SavedMaps().Single();
            Check(reloaded.Token == final.Map.Token && reloaded.Paths.Length == 2 &&
                reloaded.Paths.All(p => p.Spans.Single().Mm > 0), "saved survey unavailable after restart");
            Check(SpinWait.SpinUntil(() => layout.TryGetSensorState(31, out var on) && !on &&
                layout.TryGetSensorState(12, out var fromOn) && !fromOn, 2000), "map feedback never cleared");
            var again = movement.PreviewMap(7,1,tracking);
            Check(again.Paths.All(p=>p.Spans[0].PreviousMm > 0) && movement.SurveyProfiles(7).Length == 2,
                "saved map or calibration missing");
            return;
        }
        if (series)
        {
            var saved = movement.SurveyProfiles(7);
            if (stop == "surveyRetry")
            {
                Check(state.Locos[7].Speed == 0 && passes == 8 && final.CurrentBlockId == 1 &&
                    final.Survey is { SaveStatus: "saved", Complete: true } &&
                    saved.Length == 2 && saved[0] is { Forward: true, SpeedStep: 24, Samples.Length: 3 } &&
                    saved[1] is { Forward: false, SpeedStep: 24, Samples.Length: 4 } &&
                    saved[1].Samples[2].Grade == "outlier", $"retry {passes} {final}");
                File.WriteAllText(Path.Combine(env.ConfigRootPath, "locos.json"),
                    """[{"id":"other","address":7},{"id":"survey-test","address":9}]""");
                Check(movement.SurveyProfiles(7).Length == 0 && movement.SurveyProfiles(9).Length == 2,
                    "survey followed the address instead of the locomotive");
                return;
            }
            if (stop != "surveySeries") Check(saved.Length == 0, "partial survey saved");
            Check(state.Locos[7].Speed == 0 && (stop == "surveyStop" ? passes == 1 && stopped :
                stop == "surveyMissing" ? passes == 1 && final.Error == "survey_missed:X" && final.Survey is { MmPerSecond: null, Outbound.Length: 0 } :
                passes == 6 && final.CurrentBlockId == 1 && final.Survey is { Outbound.Length: 3, Inbound.Length: 3,
                    OutboundMean: > 0, InboundMean: > 0 }), $"series passes={passes} {final}");
            return;
        }
        var history = movement.BrakeHistory();
        if (throttle)
        {
            var task = driver.Snapshot().Single();
            Check(task.Status == (abort ? "aborted" : "stopped") && final.Info == "Movement " + task.Status && !driver.Resume(task.TaskId)
                && state.Locos[7].Speed == 0 && state.EmergencyStop == abort && dispatcher.Snapshot().Length == 0
                && ((TestStation)cc).EmergencyCalls == (abort ? 1 : 0)
                && Position() == 1 && observed.IsEmpty && history.Length == 0, "throttle stop " + final);
            return;
        }
        if (complete && stop != "lostSensor")
            Check(observed.Select(e => $"{e.Event}:{e.ResourceId}").SequenceEqual(
                Enumerable.Range(2, count-1).SelectMany(id => new[] { $"enter:{id}", $"arrived:{id}" })),
                "block event order " + description + " " + string.Join(",", observed.Select(e=>e.Event)));
        if (stop == "before") Check(observed.IsEmpty, "cancelled leg emitted enter");
        if (!precision) Check(history.Length == 0, "unexpected precision trace");
        if (precision && stop != "lostSensor")
        {
            var trace = history.Last();
            Check(trace.Plan.TrialApproachMmS == 500 && (via
                ? history.All(h => h.Plan.MeasurementMm == null && h.MeasuredMmS == null)
                : trace.Plan.MeasurementMm == 50 && trace.MeasuredMmS is > 0 and < 600),
                $"OFF → ON measurement did not match the trial route: {trace}");
            Check(history.Length == count - 1 && trace.Outcome == "sent" && trace.Address == 7 &&
                trace.Sensor == 12 && trace.Plan.Block == "B" && trace.Plan.TargetMm == 580 &&
                trace.Plan.Step == 20 && trace.Plan.SpeedMmS == 500 && trace.Plan.BaseStopMm == 380 &&
                trace.Plan.HoldSeconds == 0.4 && trace.RequestedMs >= 400 && trace.CompletedMs >= trace.RequestedMs,
                $"brake history mismatch: {trace}");
        }
        if (stop == "lostSensor")
        {
            Check(final.Error != null && zero >= entered && state.Locos[7].Speed == 0,
                "lost occupancy did not interrupt precision braking: " + final);
            return;
        }
        if (precision) Check(entered > 0 && zero - entered >= 380 && zero - entered < 1200,
            $"precision stop at {zero-entered} ms: {final.Error}");
        if (complete) Check(commanded == (precision ? 20 : 24), $"wrong cruising speed {commanded}");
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
    public readonly System.Collections.Concurrent.ConcurrentQueue<(int Address,int Fn,bool On)> Functions = new();
    public readonly System.Collections.Concurrent.ConcurrentQueue<long> FunctionTimes = new();
    Task<bool> Function(object?[] args)
    {
        FunctionTimes.Enqueue(Environment.TickCount64);
        Functions.Enqueue(((int)args[0]!, (int)args[1]!, (bool)args[2]!));
        return Task.FromResult(true);
    }
    public int EmergencyCalls;
    public Task<bool>? EmergencyResponse;
    Task<bool> Emergency()
    {
        Interlocked.Increment(ref EmergencyCalls);
        return EmergencyResponse ?? Task.FromResult(true);
    }

    protected override object? Invoke(MethodInfo? method, object?[]? args) => method?.Name switch
    {
        "get_EmergencyPauseStateKnown" => false,
        "EmergencyStopAsync" => Emergency(),
        "get_Type" => "loconet",
        "SetTurnoutAsync" => Task.FromResult(true),
        "SetLocoFunctionAsync" => Function(args!),
        "SetLocoAsync" => Task.FromResult(true),
        string name when name.StartsWith("add_", StringComparison.Ordinal) => null,
        _ => throw new NotSupportedException(method?.Name)
    };
}
