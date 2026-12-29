using System.Diagnostics;
using DCCExpressHub.Net.CommandCenter;
using DCCExpressHub.Net.Web;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System.Runtime.CompilerServices;
using System.Text.Json;

internal static class LocoNetPomTests
{
    // Exercise the real slot parser and programming gate without a command station.
    sealed class Wire : ILocoNetTransport
    {
        public string Kind => "tcp";
        public string Endpoint => "memory";
        public bool Connected => Ready.Task.IsCompleted;
        public event Action<bool>? ConnectionChanged;
        public event Action<string>? Information { add { } remove { } }
        public readonly TaskCompletionSource Ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public readonly List<(byte[] Frame, long Time)> Sent = [];
        public readonly Queue<byte[]> Replies = new();
        public readonly Queue<Action> Scenarios = new();
        Action<byte[]>? receive;
        public Task<bool>? NextSend;
        public void Reconnect()
        {
            ConnectionChanged?.Invoke(false);
            ConnectionChanged?.Invoke(true);
        }

        public Task RunSessionAsync(Action<byte[]> received, CancellationToken ct)
        {
            receive = received;
            ConnectionChanged?.Invoke(true);
            Ready.SetResult();
            return Task.Delay(Timeout.Infinite, ct);
        }

        public Task<bool> SendFrameAsync(ReadOnlyMemory<byte> frame, CancellationToken ct)
        {
            Sent.Add((frame.ToArray(), Stopwatch.GetTimestamp()));
            if (NextSend is { } send)
            {
                NextSend = null;
                return send;
            }
            if (Scenarios.TryDequeue(out var respond)) respond();
            else Receive(Replies.Dequeue());
            return Task.FromResult(true);
        }

        public void Receive(params byte[] reply)
        {
            byte check = 0xff;
            foreach (var b in reply) check ^= b;
            receive!([.. reply, check]);
        }
    }

    sealed class TestClient : IHubWebSocketClient
    {
        public bool IsConnected => true;
        public bool Heartbeat;
        public bool Rejected;
        public async IAsyncEnumerable<string> ReadTextMessagesAsync([EnumeratorCancellation] CancellationToken ct)
        {
            yield return """{"type":"programmingCommand","data":{"requestId":"first","action":"pomWriteCv","address":3,"cv":4,"value":6}}""";
            yield return """{"type":"heartbeat","data":{}}""";
            yield return """{"type":"programmingCommand","data":{"requestId":"second","action":"pomWriteCv","address":3,"cv":4,"value":7}}""";
            yield return """{"type":"emergencyStop","data":{}}""";
            await Task.CompletedTask;
        }
        public Task SendTextAsync(ReadOnlyMemory<byte> data, CancellationToken ct)
        {
            using var doc = JsonDocument.Parse(data);
            var msg = doc.RootElement;
            if (msg.GetProperty("type").GetString() == "heartbeatAck") Heartbeat = true;
            if (msg.GetProperty("type").GetString() == "programmingResponse" &&
                msg.GetProperty("data").TryGetProperty("pomError", out var error) && error.GetString() == "pending")
                Rejected = true;
            return Task.CompletedTask;
        }
        public Task CloseAsync(CancellationToken ct) => Task.CompletedTask;
    }

    static async Task CheckControlDuringProgramming(Wire wire, LocoNetCommandCenter center, string root)
    {
        // Resolve the actual WebSocket handler without starting any network services.
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings { DisableDefaults = true });
        builder.Services.AddSingleton(new AppPaths(root)).AddSingleton<ICommandCenter>(center)
            .AddSingleton<RailComSenseSettings>().AddSingleton<HubState>().AddSingleton<LayoutRuntime>()
            .AddSingleton<RuntimeStateStore>().AddSingleton<LocoCounterRuntime>().AddSingleton<CommandCenterConfigStore>()
            .AddSingleton<FastClockRuntime>().AddSingleton<SwitchManManager>().AddSingleton<DispatcherRuntime>()
            .AddSingleton<MovementPlanBuilder>().AddSingleton<TrainEventRuntime>().AddSingleton<MovementRuntime>()
            .AddSingleton<SequentialMovementRuntime>().AddSingleton<TrainDriverRuntime>().AddSingleton<TrainTrackingRuntime>()
            .AddSingleton<ScriptRuntime>().AddSingleton<FlowRuntime>().AddSingleton<TimetableRuntime>()
            .AddSingleton<ScriptInfoStore>().AddSingleton<AutomationStorageCoordinator>()
            .AddSingleton<AutomationExclusiveGate>().AddSingleton<WsHub>();
        using var host = builder.Build();
        var hub = host.Services.GetRequiredService<WsHub>();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
        var client = new TestClient();
        wire.Replies.Enqueue([0xE7,14,1,0x30,3,0,0,0,0,0,0,0,0]);
        if (!await center.RequestLocoAsync(3, timeout.Token)) throw new Exception("No test slot");
        bool occupied = false;
        int start = wire.Sent.Count;
        center.SensorFeedbackChanged += (id,on) => occupied |= id == 1 && on;
        wire.Scenarios.Enqueue(() => wire.Receive(0xB2,0,0x50)); // sensor only, no CV reply
        wire.Scenarios.Enqueue(() => { }); // E-STOP
        wire.Scenarios.Enqueue(() => { }); // restore direction before clearing the slot speed
        wire.Scenarios.Enqueue(() => { }); // zero speed
        await hub.Accept(client, timeout.Token);
        host.Services.GetRequiredService<IHostApplicationLifetime>().StopApplication();
        if (!client.Heartbeat || !client.Rejected || !occupied || wire.Sent.Count != start + 4 ||
            wire.Sent[start].Frame is not [0xEF,14,124,0x67,..] || wire.Sent[start+1].Frame is not [0xA0,1,1,_] ||
            wire.Sent[start+2].Frame is not [0xA1,1,_,_] || wire.Sent[start+3].Frame is not [0xA0,1,0,_])
            throw new Exception("PoM blocked control, lost feedback or queued a second write");
        Console.WriteLine("WebSocket heartbeat, sensor feedback and E-STOP during unanswered PoM write: PASS");
    }

    static async Task CheckServiceReads(Wire wire, LocoNetCommandCenter center, CancellationToken ct)
    {
        static byte[] Slot(byte status, byte value = 0, byte pcmd = 0x2B) =>
            [0xE7, 14, 124, pcmd, status, 0, 0, 0, (byte)((value & 128) >> 6), 16, (byte)(value & 127), 0, 0];
        var sent = wire.Sent;
        var start = sent.Count;
        wire.Replies.Enqueue(Slot(4, 99));
        wire.Replies.Enqueue(Slot(0, 193));
        var read = center.ReadServiceCvAsync(17, ct);
        if ((await center.ReadServiceCvAsync(18, ct)).Ok)
            throw new Exception("Overlapping service read during ACK recovery");
        if (await read is not { Ok: true, Value: 193 } || sent.Count != start + 2 ||
            !sent[^1].Frame.SequenceEqual(sent[^2].Frame) || sent[^1].Frame[9] != 16 ||
            Stopwatch.GetElapsedTime(sent[^2].Time, sent[^1].Time).TotalMilliseconds < 1150)
            throw new Exception("CV17 must retry the same service read after a missing ACK");

        wire.Replies.Enqueue(Slot(1));
        wire.Replies.Enqueue(Slot(4, 55));
        var missed = await center.ReadServiceCvAsync(17, ct);
        if (missed.Ok || missed.Value != -1 || sent.Count != start + 4 ||
            missed.ServiceRead is not { Reason: "missingAck", Attempts: 2, TotalMs: >= 1150 } ||
            !missed.Raw.StartsWith("E70E7C2B04"))
            throw new Exception("PROG retry budget or final ACK diagnostics lost");

        wire.Replies.Enqueue(Slot(12));
        wire.Replies.Enqueue(Slot(4, 0, 0x6B));
        wire.Replies.Enqueue(Slot(0, 0));
        if ((await center.ReadServiceCvAsync(17, ct)).Ok ||
            (await center.WriteServiceCvAsync(17, 193, ct)).Ok ||
            await center.ReadServiceCvAsync(17, ct) is not { Ok: true, Value: 0 } ||
            sent.Count != start + 7)
            throw new Exception("Retried an aborted read or write, or lost a zero value");

        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(ct);
        wire.Replies.Enqueue(Slot(4));
        var interrupted = center.ReadServiceCvAsync(17, cancel.Token);
        cancel.Cancel();
        try { await interrupted; throw new Exception("PROG retry ignored cancellation"); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
        if (sent.Count != start + 8) throw new Exception("PROG retry sent after cancellation");
        Console.WriteLine("LocoNet PROG CV17 ACK retry, diagnostics, write protection and cancellation: PASS");
    }

    public static async Task Functions()
    {
        static void Check(bool ok, string detail)
        {
            if (!ok) throw new Exception("LocoNet functions: " + detail);
        }
        using var temp = new TempLayout();
        var config = new ConfigurationBuilder().Build();
        var wire = new Wire();
        using var center = new LocoNetCommandCenter(wire, NullLogger<LocoNetCommandCenter>.Instance,
            config, new RailComSenseSettings(config, new AppPaths(temp.Root)));
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var ct = timeout.Token;
        var states = new Dictionary<int, LocoFeedback>();
        center.LocoFeedbackChanged += l => states[l.Address] = l;
        await center.StartAsync(ct);
        try
        {
            await wire.Ready.Task.WaitAsync(ct);
            async Task Slot(int address, byte slot)
            {
                wire.Replies.Enqueue([0xE7,14,slot,0x30,(byte)(address & 127),0,0,0,0,(byte)(address >> 7),0,0,0]);
                Check(await center.RequestLocoAsync(address, ct), "slot acquisition");
            }
            async Task Set(int address, int fn, bool on, params byte[] expected)
            {
                wire.Scenarios.Enqueue(() => {});
                Check(await center.SetLocoFunctionAsync(address, fn, on, ct), $"F{fn} send");
                var frame = wire.Sent[^1].Frame;
                Check(frame.Aggregate(0, (a,b) => a ^ b) == 255, "checksum");
                if (expected.Length > 0) Check(frame[..^1].SequenceEqual(expected), Convert.ToHexString(frame));
                Check(((states[address].FunctionsMask >> fn) & 1) == (on ? 1u : 0u), $"F{fn} feedback");
            }
            await Slot(3,1);
            Check(states[3].SpeedSteps == 28, "initial slot speed steps");
            Check(states[3].KnownFunctionsMask == 511, "slot invented high functions");
            Check(!await center.SetLocoFunctionAsync(3,29,true,ct) && wire.Sent.Count == 1, "invalid function");
            await Set(3,9,true,0xED,11,127,0x23,2,3,0x21,0,0,0);
            await Set(3,12,true,0xED,11,127,0x23,2,3,0x29,0,0,0);
            await Set(3,20,true,0xED,11,127,0x33,6,3,0x5E,0,0,0);
            await Set(3,13,true,0xED,11,127,0x33,6,3,0x5E,1,0,0);
            await Set(3,28,true,0xED,11,127,0x33,6,3,0x5F,0,0,0);
            await Set(3,21,true,0xED,11,127,0x33,6,3,0x5F,1,0,0);
            for (int fn = 0; fn <= 28; fn++) await Set(3,fn,true);
            Check(states[3].FunctionsMask == 0x1fffffff && states[3].KnownFunctionsMask == 0x1fffffff, "all on");
            wire.Scenarios.Enqueue(() => {});
            wire.Scenarios.Enqueue(() => {});
            Check(await center.SetLocoAsync(3,24,false,ct), "speed");
            Check(states[3] is { Speed:24, Forward:false, FunctionsMask:0x1fffffff }, "speed lost functions");
            int?[] modes = [28, null, 14, 128, 28, null, null, 128];
            for (int mode = 0; mode < modes.Length; mode++)
            {
                wire.Receive(0xB5, 1, (byte)(0x30 | mode));
                Check(states[3].SpeedSteps == modes[mode] && states[3].Speed == 24, $"STAT1 mode {mode}");
            }
            wire.Receive(0xE7,14,1,0x30,3,25,0x3f,0,0,0,15,0,0);
            Check(states[3].SpeedSteps == 28, "slot refresh speed steps");
            Check(states[3].FunctionsMask == 0x1fffffff, "slot refresh lost high functions");
            for (int fn = 28; fn >= 0; fn--)
            {
                await Set(3,fn,false);
                Check(states[3].FunctionsMask == (1u << fn) - 1, $"off F{fn} changed siblings");
            }

            // Long address 1234 = C4 D2. An early external F28 report precedes the slot.
            wire.Receive(0xED,11,127,0x43,15,0x44,0x52,0x5F,0,0);
            await Slot(1234,2);
            Check(states[1234].FunctionsMask == (1u << 28), "long RX");
            await Set(1234,21,true,0xED,11,127,0x43,15,0x44,0x52,0x5F,1,0);
            await Set(1234,10,true,0xED,11,127,0x33,7,0x44,0x52,0x22,0,0);
            wire.Receive(0xED,11,127,0x23,2,3,0x28,0,0,0);
            wire.Receive(0xED,11,127,0x33,6,3,0x5E,2,0,0);
            Check(states[3].FunctionsMask == ((1u<<12)|(1u<<14)|(1u<<20)), "short RX");
            wire.Receive(0xA3,1,1);
            wire.Receive(0xD4,0x20,1,8,1);
            wire.Receive(0xD4,0x20,1,9,1);
            wire.Receive(0xD4,0x20,1,5,0x40);
            uint mask = (1u<<9)|(1u<<13)|(1u<<21)|(1u<<28);
            Check(states[3].FunctionsMask == mask, "slot high RX");
            wire.Receive(0xED,11,127,0x33,3,3,0x5F,0,0,0); // accessory, not short address 3
            wire.Receive(0xED,11,127,0x53,2,3,0x5E,0,0,0);
            wire.Receive(0xD4,0x21,1,8,0);
            wire.NextSend = Task.FromResult(false);
            Check(!await center.SetLocoFunctionAsync(3,9,false,ct) && states[3].FunctionsMask == mask, "failed write or unrelated RX");
            var pending = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            wire.NextSend = pending.Task;
            var first = center.SetLocoFunctionAsync(3,10,true,ct);
            wire.Scenarios.Enqueue(() => {});
            var second = center.SetLocoFunctionAsync(3,11,true,ct);
            Check(!second.IsCompleted, "overlapping group writes");
            pending.SetResult(true);
            Check(await first && await second && wire.Sent[^1].Frame[6] == 0x27, "serialized writes");
            wire.Reconnect();
            await Slot(3,1);
            Check(states[3] is {FunctionsMask:0,KnownFunctionsMask:511}, "stale high functions after reconnect");
            Console.WriteLine("LocoNet F0-F28 groups, feedback, long addresses, speed and reconnect: PASS");
        }
        finally { await center.StopAsync(CancellationToken.None); }
    }

    public static async Task Run()
    {
        await Functions();
        using var temp = new TempLayout();
        var config = new ConfigurationBuilder().Build();
        var wire = new Wire();
        using var center = new LocoNetCommandCenter(wire, NullLogger<LocoNetCommandCenter>.Instance,
            config, new RailComSenseSettings(config, new AppPaths(temp.Root)));
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(55));
        var ct = timeout.Token;
        await center.StartAsync(ct);
        try
        {
            await wire.Ready.Task.WaitAsync(ct);
            byte[] busy = [0xB4, 0x7F, 0x00];
            wire.Replies.Enqueue([0xE7, 14, 124, 0x2F, 0, 0, 3, 0, 0, 0, 3, 0, 0]);
            wire.Replies.Enqueue(busy);
            wire.Replies.Enqueue([0xE7, 14, 124, 0x2F, 0, 0, 3, 0, 2, 2, 72, 0, 0]);
            var first = await center.ReadPomCvAsync(3, 1, ct);
            var next = await center.ReadPomCvAsync(3, 3, ct);
            var sent = wire.Sent;
            if (!first.Ok || first.Value != 3 || !next.Ok || next.Value != 200 ||
                sent.Count != 3 || sent[1].Frame[9] != 2 || !sent[1].Frame.SequenceEqual(sent[2].Frame) ||
                Stopwatch.GetElapsedTime(sent[0].Time, sent[1].Time).TotalMilliseconds < 90 ||
                Stopwatch.GetElapsedTime(sent[1].Time, sent[2].Time).TotalMilliseconds < 470)
                throw new Exception("PoM series must pace requests and retry the same CV after busy");

            for (var i = 0; i < 3; i++) wire.Replies.Enqueue(busy);
            var rejected = await center.ReadPomCvAsync(3, 4, ct);
            if (rejected.Ok || rejected.Value != -1 || sent.Count != 6 || !rejected.Raw.StartsWith("B47F00"))
                throw new Exception("PoM busy retries must stop and preserve the station response");

            wire.Replies.Enqueue(busy);
            if ((await center.WritePomCvAsync(3, 4, 7, ct)).Ok || sent.Count != 7)
                throw new Exception("Never retry a PoM write");
            wire.Replies.Enqueue(busy);
            if ((await center.ReadServiceCvAsync(4, ct)).Ok || sent.Count != 8)
                throw new Exception("PoM busy retries must not affect service mode");
            wire.Replies.Enqueue([0xE7, 14, 124, 0x2F, 4, 0, 3, 0, 0, 2, 7, 0, 0]);
            if ((await center.ReadPomCvAsync(3, 3, ct)).Ok || sent.Count != 9)
                throw new Exception("A decoder read error is not a busy ACK");

            wire.Replies.Enqueue(busy);
            using var cancel = CancellationTokenSource.CreateLinkedTokenSource(ct);
            center.RawInfo += line => { if (line.StartsWith("LocoNet CV5 read ")) cancel.Cancel(); };
            try
            {
                await center.ReadPomCvAsync(3, 5, cancel.Token);
                throw new Exception("Cancelled busy retry was not interrupted");
            }
            catch (OperationCanceledException) when (cancel.IsCancellationRequested && !ct.IsCancellationRequested) { }
            if (sent.Count != 10) throw new Exception("Unexpected retry after cancellation");
            if (rejected.PomRead is not { Reason: "busy", Attempts: 3 })
                throw new Exception("Missing busy diagnostic");

            // JMRI SlotManager.readCVOpsMode/progTaskStart: CV1 at short address 3.
            byte[] expected = [0xEF,14,124,0x2F,0,0,3,0,0,0,0,127,127];
            if (!sent[0].Frame.AsSpan(0,13).SequenceEqual(expected) ||
                sent[0].Frame.Aggregate(0, (a,b) => a ^ b) != 255)
                throw new Exception("Unexpected PoM wire request");
            foreach (byte ack in new byte[] { 1, 0x40 })
            {
                wire.Scenarios.Enqueue(() =>
                {
                    wire.Receive(0xB4, 0x6F, ack);
                    wire.Receive(busy); // Unaddressed ACK after acceptance must not abort this CV.
                    wire.Receive(0xE7,14,124,0x2F,0,0,4,0,0,3,77,0,0); // other loco
                    wire.Receive(0xE7,14,124,0x2F,0,0,3,0,0,0,88,0,0); // previous CV
                    wire.Receive(0xE7,14,124,0x67,0,0,3,0,0,3,99,0,0); // write
                    wire.Receive(0xE7,14,124,0x2F,0,0,3,0,0,3,0,0,0);
                });
                if (await center.ReadPomCvAsync(3, 4, ct) is not { Ok: true, Value: 0 })
                    throw new Exception("An ACK or unrelated E7 displaced the correct CV4 response");
            }
            wire.Scenarios.Enqueue(() => { });
            wire.Scenarios.Enqueue(() => wire.Receive(0xE7,14,124,0x2F,0,0,3,0,0,0,3,0,0));
            if (await center.ReadPomCvAsync(3, 1, ct) is not { Ok: true, Value: 3 } ||
                sent.Count != 14 || !sent[^1].Frame.SequenceEqual(sent[^2].Frame))
                throw new Exception("A lost PoM reply must retry the same read once");
            wire.Scenarios.Enqueue(() =>
            {
                wire.Receive(0xB4,0x7F,1);
                wire.Receive(0xE7,14,124,0x2F,0,0,3,0,0,0,3,0,0);
            });
            wire.Scenarios.Enqueue(() => { });
            var missing = await center.ReadPomCvAsync(3, 4, ct);
            if (missing.Ok || missing.Value != -1 || sent.Count != 16 ||
                missing.PomRead is not { Reason: "timeout", Attempts: 2, LastAck: not null, UnmatchedSlot: not null })
                throw new Exception("Missing slot diagnostics or unbounded retry");
            Console.WriteLine("LocoNet PoM series, bounded busy retry, cancellation and write protection: PASS");
            await CheckServiceReads(wire, center, ct);
            await CheckControlDuringProgramming(wire, center, temp.Root);
        }
        finally { await center.StopAsync(CancellationToken.None); }
    }
}
