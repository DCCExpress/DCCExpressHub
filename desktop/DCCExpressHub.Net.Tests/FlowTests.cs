using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using DCCExpressHub.Net.CommandCenter;
using DCCExpressHub.Net.Web;
using Microsoft.Extensions.Logging.Abstractions;

internal static class FlowTests
{
    static void Check(bool ok, string message)
    {
        if (!ok) throw new Exception("Flow: " + message);
    }

    static JsonElement Graph(object[] data, params string[] links)
    {
        var nodes = data.Select((item, index) =>
        {
            var fields = JsonSerializer.SerializeToNode(item)!.AsObject();
            fields["pageId"] = "page";
            return new { id = index.ToString(), data = fields };
        });
        var edges = links.Select(link =>
        {
            var parts = link.Split(':');
            return new { source = parts[0], target = parts[^1], sourceHandle = parts.Length == 3 ? parts[1] : "" };
        });
        return JsonSerializer.SerializeToElement(new { pages = new[]{new { id="page", enabled=true }}, nodes, edges });
    }

    public static async Task Run()
    {
        using var temp = new TempLayout();
        var env = new AppPaths(temp.Root);
        var state = new HubState { TrackPower = true };
        state.Locos[7] = new(7, 20, true, 0);
        var layout = new LayoutRuntime(env, state);
        var cc = DispatchProxy.Create<ICommandCenter, FlowStation>();
        var station = (FlowStation)cc;
        var switches = new SwitchManManager();
        var dispatcher = new DispatcherRuntime(layout, cc, switches, NullLogger<DispatcherRuntime>.Instance);
        var events = new TrainEventRuntime(env, NullLogger<TrainEventRuntime>.Instance);
        var gate = new AutomationExclusiveGate();
        var movement = new MovementRuntime(layout, dispatcher, switches, new(env), events, cc, state,
            env, new(), gate, NullLogger<MovementRuntime>.Instance);
        var scripts = new ScriptRuntime(layout, switches, dispatcher, new(env), movement, cc, state, env,
            new(), gate, NullLogger<ScriptRuntime>.Instance);
        using var flow = new FlowRuntime(env, layout, state, cc, scripts, events, gate, NullLogger<FlowRuntime>.Instance);
        var log = new ConcurrentQueue<string>();
        scripts.LogChanged += e => log.Enqueue(e.Message);
        scripts.AudioRequested += request =>
        {
            log.Enqueue(request.FileName);
            scripts.CompleteAudio(request.RequestId, true);
        };
        async Task RunGraph(JsonElement graph, Action? start = null, bool expectError = false)
        {
            log.Clear();
            var completion = new TaskCompletionSource<ScriptRuntimeState>(TaskCreationOptions.RunContinuationsAsynchronously);
            void OnState(ScriptRuntimeState s)
            {
                if (s.Status is "idle" or "error") completion.TrySetResult(s);
            }
            scripts.Changed += OnState;
            try
            {
                if (start == null)
                {
                    var result = flow.RunPage("page", "0", null, draft: graph);
                    Check(result.Ok, result.Error ?? "start failed");
                }
                else
                {
                    File.WriteAllText(Path.Combine(env.ConfigRootPath,"automations.json"),
                        JsonSerializer.Serialize(new {visualFlow=graph}));
                    start();
                }
                var end = await completion.Task.WaitAsync(TimeSpan.FromSeconds(6));
                Check((end.Status == "error") == expectError, end.Error ?? "unexpected status " + end.Status);
            }
            finally
            {
                scripts.Changed -= OnState;
                if (start != null) File.WriteAllText(Path.Combine(env.ConfigRootPath,"automations.json"), "{}");
            }
        }
        var trigger = new {kind="trigger",triggerPayloadValue="{\"locoAddress\":7}"};
        var yes = new {kind="log",message="YES"};
        var no = new {kind="log",message="NO"};
        var power = new {source="power",address=0, @operator="eq", value="true"};
        var powerInput = new {kind="powerInput",accessoryActive=true};
        bool Seen(string s) => log.Any(line => line.Contains(s));
        await RunGraph(Graph([trigger, new {kind="getLoco"}, new {kind="getState",rules=new[]{power}},
            new {kind="condition",rules=new object[]{new {source="payload",field="loco.speed",@operator="gt",value="15"},
                new {source="payload",field="state",@operator="eq",value="true"}}}, yes,no],
            "0:1","1:2","2:3","3:true:4","3:false:5"));
        Check(Seen("YES") && !Seen("NO"),"condition, state and loco");
        await RunGraph(Graph([trigger, new {kind="parallel"},new {kind="delay",delayMs=15},yes,no],
            "0:1","1:a:2","2:3","1:b:4"));
        Check(Seen("YES") && Seen("NO"),"parallel completion");
        await RunGraph(Graph([trigger, new {kind="waitForCondition",rules=new[]{power},timeoutMs=500,stableMs=20},yes,no],
            "0:1","1:success:2","1:timeout:3"));
        Check(Seen("YES") && !Seen("NO"),"stable condition");
        // Filters run on arrival of the payload, never on a change of state.
        var on = new {kind="sensorState",sensorAddress=12,sensorState=true};
        var off = new {kind="sensorState",sensorAddress=12,sensorState=false};
        var filter = Graph([trigger,off,yes],"0:1","1:2");
        await RunGraph(filter);
        Check(!Seen("YES"),"unknown sensor treated as OFF");
        layout.SetSensor(12,true);
        await RunGraph(filter);
        Check(!Seen("YES"),"sensor mismatch passed");
        await RunGraph(Graph([trigger,on,new {kind="function",functionCode="return payload.locoAddress === 7 ? payload : null;"},yes],
            "0:1","1:2","2:3"));
        Check(Seen("YES"),"sensor match lost the original payload");
        layout.SetSensor(12,false);
        // The Hub keeps ON during its contact delay. Read at the node, not
        // when the input fired, and do not bypass the Hub's OFF filtering.
        await RunGraph(Graph([trigger,new {kind="delay",delayMs=layout.SensorOffDelayMs+200},off,yes],
            "0:1","1:2","2:3"));
        Check(Seen("YES"),"known OFF did not pass");
        await RunGraph(Graph([trigger,new {kind="parallel"},on,off,yes,no],
            "0:1","1:a:2","1:b:3","2:4","3:5"));
        Check(Seen("NO") && !Seen("YES"),"filter stopped another parallel branch");
        layout.SetSensor(13,true);
        await RunGraph(Graph([trigger,new {kind="waitForSensor",sensorAddress=13,sensorState=true,stableMs=10,timeoutMs=500},yes,no],
            "0:1","1:2","1:timeout:3"));
        Check(Seen("YES") && !Seen("NO"),"current sensor state with legacy success wire");
        await RunGraph(Graph([trigger,new {kind="waitForSensor",sensorAddress=13,sensorState=true,waitMode="next",timeoutMs=35},yes,no],
            "0:1","1:success:2","1:timeout:3"));
        Check(!Seen("YES") && Seen("NO"),"sensor timeout");
        await RunGraph(Graph([trigger,new {kind="audioPlaylist",playlist=new[]{new {name="a.wav",gapMs=5},new {name="b.wav",gapMs=0}}},yes],
            "0:1","1:2"));
        Check(Seen("YES") && Seen("a.wav") && Seen("b.wav"),"audio sequence");
        await RunGraph(Graph([powerInput,yes],"0:1"),()=>scripts.NotifyTrackPowerChanged(true));
        Check(Seen("YES"),"track power input");
        await RunGraph(Graph([new {kind="vpinInput",accessoryAddress=10,accessoryActive=true},yes],"0:1"),()=>layout.SetVPin(10,true));
        Check(Seen("YES"),"VPIN input");
        await RunGraph(Graph([trigger,new {kind="setVpin",accessoryAddress=10,outputMode="pulse",pulseMs=15},yes],"0:1","1:2"));
        Check(station.Commands.SequenceEqual(new[]{"10:True","10:False"}),"pulse");
        await RunGraph(Graph([trigger,new {kind="setVpin",accessoryAddress=10,outputMode="toggle"}],"0:1"));
        Check(station.Commands.Last()=="10:True","toggle");

        // A turnout sets two relay outputs. The exit sensor clears both.
        // Replaying the turnout state must never energize them again.
        var loop = Graph([
            new {kind="turnoutInput",turnoutElementId=1,turnoutAddresses=new[]{7},turnoutTriggerState="closed"},
            new {kind="setVpin",accessoryAddress=10,accessoryActive=true},
            new {kind="setVpin",accessoryAddress=11,accessoryActive=true},
            new {kind="sensorInput",sensorAddress=812,sensorState=true},
            new {kind="setVpin",accessoryAddress=10,accessoryActive=false},
            new {kind="setVpin",accessoryAddress=11,accessoryActive=false}
        ],"0:1","1:2","3:4","4:5");
        station.Commands.Clear();
        await RunGraph(loop, () => layout.SetDccExTurnoutState(7, false, fromFeedback:true));
        await RunGraph(loop, () => layout.SetSensor(812, true));
        Check(station.Commands.SequenceEqual(["10:True","11:True","10:False","11:False"]), "relay sequence");

        void NoTrigger(JsonElement graph, Action publish, string reason)
        {
            var file = Path.Combine(env.ConfigRootPath, "automations.json");
            File.WriteAllText(file, JsonSerializer.Serialize(new {visualFlow=graph}));
            // EVENT is logged synchronously before the asynchronous script starts.
            int triggers = 0;
            void Watch(FlowRuntimeLog entry)
            {
                if (entry.Values.FirstOrDefault() is string line && line.StartsWith("EVENT ")) triggers++;
            }
            flow.LogChanged += Watch;
            try { publish(); }
            finally { flow.LogChanged -= Watch; File.WriteAllText(file, "{}"); }
            Check(triggers == 0, reason);
        }
        NoTrigger(loop, () => layout.SetDccExTurnoutState(7, false, fromFeedback:true),
            "repeated DCC-EX feedback reactivated the relay after sensor OFF");
        NoTrigger(loop, () => layout.SetAccessory(7, true), "unrelated accessory triggered native turnout");
        NoTrigger(loop, () => layout.SetSensor(813, true), "unrelated sensor triggered relay");
        NoTrigger(loop, () => layout.SetDccExTurnoutState(7, true), "wrong turnout position");
        await RunGraph(loop, () => layout.SetDccExTurnoutState(7, false));
        Check(station.Commands.Count == 6, "next real turnout transition must still run once");
        var anyTurnout = Graph([new {kind="turnoutInput",turnoutAddress=7},yes],"0:1");
        NoTrigger(anyTurnout, () => layout.InvalidateDccExTurnoutStates(), "invalidation started a Flow");
        object Position(int id, bool closed) => new {kind="turnoutState",turnoutElementId=id,
            turnoutCommands=new[] { new {address=7,closed} }};
        var thrown = Graph([trigger,Position(1,false),yes],"0:1","1:2");
        await RunGraph(thrown);
        Check(!Seen("YES"),"unknown turnout treated as thrown");
        NoTrigger(anyTurnout, () => layout.SetDccExTurnoutState(7, false, fromFeedback:true, isSnapshot:true),
            "startup <jT> response started a Flow");
        Check(layout.TryGetTurnoutClosed(7, out var closed) && closed, "refresh lost the canvas state");
        await RunGraph(Graph([trigger,Position(1,true),yes],"0:1","1:2"));
        Check(Seen("YES"),"inverted turnout logical closed filter");
        await RunGraph(thrown);
        Check(!Seen("YES"),"turnout mismatch passed");
        await RunGraph(anyTurnout, () => layout.SetDccExTurnoutState(7, true, fromFeedback:true));
        Check(Seen("YES"), "legacy address-only input missed a live transition");
        await RunGraph(Graph([trigger,Position(1,false),Position(2,true),yes],"0:1","1:2","2:3"));
        Check(Seen("YES") && station.Commands.Count == 6,"turnout filters mixed address spaces or sent a command");
        NoTrigger(anyTurnout, () => layout.SetAccessory(7, true), "unchanged accessory retriggered a Flow");
        NoTrigger(Graph([new {kind="turnoutInput",turnoutAddresses=new[]{3001},turnoutAddress=7},yes],"0:1"),
            () => layout.SetDccExTurnoutState(7, false), "stale address overrode selected channels");
        NoTrigger(Graph([new {kind="vpinInput",accessoryAddress=10,accessoryActive=false},yes],"0:1"),
            () => layout.SetVPin(10, false, restored:true), "restoring a VPin started a Flow");

        var cooldown=Graph([trigger,new {kind="cooldown",delayMs=60000},yes],"0:1","1:2");
        await RunGraph(cooldown);
        Check(Seen("YES"),"cooldown first edge");
        await RunGraph(cooldown);
        Check(!Seen("YES"),"cooldown repeated edge "+string.Join(" | ",log));
        foreach (var graph in new[]{Graph([trigger,new {kind="waitForBlock"}, yes],"0:1","1:2"),
                     Graph([trigger,yes,no],"0:1","0:2"),Graph([trigger,yes],"0:1","1:1")})
            Check(!flow.RunPage("page","0",null,draft:graph).Ok,"unsafe graph accepted");
        var anyEnter = new { kind="trainEventInput", trainEventTypes=new[]{"enter"} };
        var blockEnter = new { anyEnter.kind, anyEnter.trainEventTypes, trainBlockFilters=new[]{2} };
        var allBlocks = new { anyEnter.kind, anyEnter.trainEventTypes, trainResourceTypes=new[]{"block"} };
        void Enter(string kind, int? id) => events.PublishMovement(
            new("m","test","running",null,null,7,"forward",0,false,1,null,null,null,null,null),
            new() { Kind=kind, BlockId=id }, "enter");
        foreach (var scoped in new object[] { blockEnter, allBlocks })
        {
            await RunGraph(Graph([anyEnter,no,new {anyEnter.kind},no,scoped,yes],
                "0:1","2:3","4:5"), () => Enter("block",2));
            Check(Seen("YES") && !Seen("NO"),"block enter requires explicit block and event filters");
        }
        await RunGraph(Graph([blockEnter,no,anyEnter,yes],"0:1","2:3"), () => Enter("segment",null));
        Check(Seen("YES") && !Seen("NO"), "legacy segment enter");
        var before = new {kind="trainEventInput",trainEventTypes=new[]{"beforeStart"}};
        Task Start(JsonElement graph)
        {
            File.WriteAllText(Path.Combine(env.ConfigRootPath,"automations.json"),
                JsonSerializer.Serialize(new {visualFlow=graph}));
            return events.PublishMovementBlockingAsync(
                new("m","test","running",null,null,7,"forward",0,false,1,null,null,null,null,null),
                new() {Kind="block",BlockId=1}, "beforeStart",CancellationToken.None);
        }
        var blocking = Start(Graph([before,new {kind="delay",delayMs=10000}],"0:1"));
        Check(flow.AbortPage("page")==1,"abort blocking branch");
        try { await blocking.WaitAsync(TimeSpan.FromSeconds(2)); throw new Exception("Aborted flow allowed departure."); }
        catch (InvalidOperationException) {}
        await Start(Graph([before, new {kind="audioPlaylist",playlist=new[]{new {name="gong.wav",gapMs=10}}},yes],"0:1","1:2"));
        Check(Seen("gong.wav") && Seen("YES"),"blocking playlist");
        await RunGraph(Graph([trigger,new {kind="switch",switchField="locoAddress",switchRules=new[]{new {id="seven",value="7"}}},yes,no],
            "0:1","1:seven:2","1:otherwise:3"));
        Check(Seen("YES") && !Seen("NO"),"switch field");
        File.WriteAllText(Path.Combine(env.ConfigRootPath,"layout.json"),
            """{"layers":[{"elements":[{"type":"tracksignal","signalOutput":{"protocol":"vpin","address":10,"outputCount":1,"states":[{"label":"Stop","dccOutputs":["R"]}]}}]}]}""");
        await RunGraph(Graph([trigger,new {kind="setSignal",accessoryAddress=10,signalState="Stop"}],"0:1"));
        Check(station.Commands.Last()=="10:False","signal mapping");
        File.WriteAllText(Path.Combine(env.ConfigRootPath,"layout.json"),
            """
            {"layers":[{"elements":[
              {"id":51,"type":"tracksignal","signalOutput":{"protocol":"dccext","address":27,
                "states":[{"label":"Stop","aspect":0},{"label":"Clear 40","aspect":23}]}},
              {"id":52,"type":"tracksignal2","signalOutput":{"protocol":"dcc","address":27,"outputCount":2,
                "states":[{"label":"Stop","dccOutputs":["G","R"]},{"label":"Clear","dccOutputs":["R","G"]}]}},
              {"id":53,"type":"tracksignal","signalOutput":{"protocol":"vpin","address":28000,"outputCount":1,
                "states":[{"label":"Stop","dccOutputs":["R"]},{"label":"Clear","dccOutputs":["G"]}]}},
              {"id":54,"type":"tracksignal","signalOutput":{"protocol":"dccext","address":29,
                "states":[{"label":"One","aspect":1},{"label":"Two","aspect":1}]}},
              {"id":55,"type":"tracksignal","address":30}
            ]}]}
            """);
        Check(layout.Rebuild(), "signal filter layout");
        var commandsBeforeSignals = station.Commands.Count;
        async Task SignalCheck(int id, int address, string label, bool expected)
        {
            var filter = new {kind="signalStateFilter",signalElementId=id,accessoryAddress=address,signalState=label};
            await RunGraph(Graph([trigger,filter,new {kind="function",functionCode="return payload.locoAddress === 7 ? payload : null;"},yes],
                "0:1","1:2","2:3"));
            Check(Seen("YES") == expected, $"signal {id} #{address} {label} expected {expected}");
        }
        await SignalCheck(51,27,"Stop",false);
        layout.SetSignal(27,0);
        await SignalCheck(51,27,"Stop",true);
        await SignalCheck(51,27,"Clear 40",false);
        layout.SetSignal(27,23);
        await SignalCheck(51,27,"Clear 40",true);
        await SignalCheck(51,27,"",false);
        await SignalCheck(99,27,"Clear 40",false);
        await SignalCheck(51,28,"Clear 40",false);
        layout.SetAccessory(27,true);
        await SignalCheck(52,27,"Stop",false);
        layout.SetAccessory(28,false);
        await SignalCheck(52,27,"Stop",true);
        layout.SetAccessory(28,true);
        await SignalCheck(52,27,"Stop",false);
        layout.SetVPin(28000,true,restored:true);
        await SignalCheck(53,28000,"Clear",false);
        layout.SetVPin(28000,true);
        await SignalCheck(53,28000,"Clear",true);
        layout.SetSignal(29,1);
        await SignalCheck(54,29,"One",false);
        layout.SetSignal(30,16);
        await SignalCheck(55,30,"Green",true);
        Check(station.Commands.Count == commandsBeforeSignals, "signal filter sent a command");
        Check((await switches.AcquireAsync(new ushort[]{10},"train","test",0,default)).Ok,"switch reservation");
        var count=station.Commands.Count;
        await RunGraph(Graph([trigger,new {kind="setVpin",accessoryAddress=10,accessoryActive=true}],"0:1"),expectError:true);
        Check(station.Commands.Count==count,"a reserved turnout received a command");
        switches.ForceReleaseAll();
        await RunGraph(Graph([trigger,new {kind="locoFunction",locoSource="fixed",locoAddress=7,functionNumber=2,functionMode="on"}],"0:1"));
        Check(station.Commands.Last()=="F7:2:True" && state.Locos[7].Speed==20,"loco function changed speed");
        var commandsBeforeLocoChecks = station.Commands.Count;
        File.WriteAllText(Path.Combine(env.ConfigRootPath,"locos.json"),
            """[{"address":7,"functions":[{"bindingId":12,"number":2},{"bindingId":33,"number":0},{"bindingId":33,"number":1}]},{"address":8,"functions":[{"bindingId":12,"number":28}]}]""");
        state.Locos[8] = new(8, 0, false, 1u << 28);
        async Task LocoCheck(string condition, bool expected, int address = 7, int fn = 0,
            int binding = 0, string source = "fixed")
        {
            var node = new {kind="locoState", locoSource=source, locoAddress=address, locoCondition=condition,
                functionNumber=fn, functionBindingId=binding, blockElementId=42};
            await RunGraph(Graph([trigger,node,new {kind="function",functionCode="return payload.locoAddress === 7 ? payload : null;"},yes],
                "0:1","1:2","2:3"));
            Check(Seen("YES") == expected, $"loco {source} #{address} {condition} F{fn} binding {binding} expected {expected}");
        }
        await LocoCheck("moving",true,8,source:"event");
        await LocoCheck("stopped",false);
        await LocoCheck("forward",true);
        await LocoCheck("reverse",false);
        await LocoCheck("moving",false,8);
        await LocoCheck("stopped",true,8);
        await LocoCheck("reverse",true,8);
        await LocoCheck("functionOn",true,fn:2);
        await LocoCheck("functionOff",false,fn:2);
        await LocoCheck("functionOff",true,fn:0);
        await LocoCheck("functionOn",true,8,28);
        await LocoCheck("functionOff",false,fn:32);
        await LocoCheck("functionOn",true,binding:12);
        await LocoCheck("functionOn",true,8,binding:12);
        await LocoCheck("functionOff",false,binding:33);
        await LocoCheck("functionOff",false,binding:99);
        await LocoCheck("functionOff",false,99);
        await LocoCheck("stopped",false,99);
        await LocoCheck("reverse",false,99);
        station.Protocol = "loconet";
        await LocoCheck("functionOff",true,fn:8);
        state.Locos[7] = state.Locos[7] with { KnownFunctionsMask = 0x1ff };
        await LocoCheck("functionOff",false,fn:9);
        state.Locos[7] = state.Locos[7] with { KnownFunctionsMask = 0x1fff };
        await LocoCheck("functionOff",true,fn:9);
        await LocoCheck("functionOn",true,8,binding:12);
        await LocoCheck("functionOff",false,fn:29);
        station.Protocol = "z21";
        Check(station.Commands.Count == commandsBeforeLocoChecks, "loco filter sent a hardware command");
        var debounce=Graph([powerInput,new {kind="debounce",delayMs=120},yes],"0:1","1:2");
        File.WriteAllText(Path.Combine(env.ConfigRootPath,"automations.json"),JsonSerializer.Serialize(new {visualFlow=debounce}));
        log.Clear();
        scripts.NotifyTrackPowerChanged(true);
        scripts.NotifyTrackPowerChanged(true);
        var until=Environment.TickCount64+4000;
        while (flow.Snapshot().Pages.Any(p=>p.ActiveExecutions>0) && Environment.TickCount64<until)
            await Task.Delay(20);
        Check(log.Count(line=>line.Contains("YES"))==1,"debounce");
        File.WriteAllText(Path.Combine(env.ConfigRootPath,"layout.json"),
            """{"layers":[{"elements":[{"id":21,"type":"trackturnoutdouble","outputMode":"accessory","turnout1Address":31,"turnout2Address":32,"turnout1ClosedValue":true,"turnout2ClosedValue":false}]}]}""");
        Check(layout.Rebuild(), "dual turnout layout");
        var dual = Graph([trigger,new {kind="turnoutState",turnoutElementId=21,turnoutCommands=new[]{
            new {address=31,closed=true},new {address=32,closed=false}}},yes],"0:1","1:2");
        layout.SetAccessory(31,true);
        await RunGraph(dual);
        Check(!Seen("YES"),"unknown second motor was accepted");
        layout.SetAccessory(32,true);
        await RunGraph(dual);
        Check(Seen("YES"),"inverted second motor was ignored");
        layout.SetAccessory(31,false);
        await RunGraph(dual);
        Check(!Seen("YES"),"wrong first motor was accepted");
        File.WriteAllText(Path.Combine(env.ConfigRootPath,"layout.json"),
            """{"layers":[{"elements":[{"id":42,"type":"trackblock","name":"B1","sensorAddress":12},{"id":43,"type":"trackblock","name":"B2","sensorAddress":14}]}]}""");
        Check(layout.Rebuild(), "block filter layout");
        var commandsBeforeBlockChecks = station.Commands.Count;
        async Task BlockCheck(string condition, bool expected, int loco = 0, int blockId = 42)
        {
            var node = new {kind="blockState",blockElementId=blockId,blockCondition=condition,locoAddress=loco};
            await RunGraph(Graph([trigger,node,new {kind="function",functionCode="return payload.locoAddress === 7 ? payload : null;"},yes],
                "0:1","1:2","2:3"));
            Check(Seen("YES") == expected, $"block {blockId} {condition} #{loco} expected {expected}");
        }
        await LocoCheck("moving",false,source:"block");
        await LocoCheck("moving",false,source:"target");
        await BlockCheck("free", false, blockId:99);
        await BlockCheck("free", false, blockId:43);
        await BlockCheck("occupied", false, blockId:43);
        layout.SetSensor(12, false);
        await BlockCheck("free", true);
        await BlockCheck("loco", false);
        Check(layout.TryReserveTargetBlock(42, RuntimeBlock.TargetLocoPrefix + "7"), "target reservation");
        await LocoCheck("moving",true,source:"target");
        await LocoCheck("moving",false,source:"block");
        await BlockCheck("free", false);
        await BlockCheck("occupied", false);
        await BlockCheck("loco", false, 7);
        layout.SetSensor(12, true);
        await BlockCheck("occupied", true);
        await BlockCheck("loco", false, 7);
        layout.SetBlock(42, "", 7);
        await LocoCheck("moving",true,source:"block");
        await LocoCheck("moving",false,source:"target");
        await BlockCheck("loco", true, 7);
        await BlockCheck("loco", false, 8);
        Check(layout.SaveDetectionMode("reed"), "reed mode");
        layout.SetBlock(43, "", 7);
        await BlockCheck("occupied", true, blockId:43);
        await BlockCheck("loco", true, 7, 43);
        await BlockCheck("free", true);
        await BlockCheck("loco", false, 7);
        Check(station.Commands.Count == commandsBeforeBlockChecks, "block state filter sent a hardware command");
        Console.WriteLine("Visual Flow backend and simulated I/O: PASS");
    }
}

public class FlowStation : DispatchProxy
{
    public string Protocol = "z21";
    public readonly ConcurrentQueue<string> Commands = new();
    protected override object? Invoke(MethodInfo? method, object?[]? args)
    {
        if (method?.Name.StartsWith("add_") == true || method?.Name.StartsWith("remove_") == true) return null;
        if (method?.Name == "get_Type") return Protocol;
        if (method?.Name == "SetLocoFunctionAsync")
        {
            Commands.Enqueue($"F{args![0]}:{args[1]}:{args[2]}");
            return Task.FromResult(true);
        }
        if (method?.Name == "SetVPinAsync")
        {
            Commands.Enqueue($"{args![0]}:{args[1]}");
            return Task.FromResult(true);
        }
        throw new NotSupportedException(method?.Name);
    }
}
