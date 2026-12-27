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

    public static async Task Run()
    {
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
