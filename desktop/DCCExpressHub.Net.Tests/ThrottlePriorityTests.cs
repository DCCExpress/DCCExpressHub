using DCCExpressHub.Net.CommandCenter;
using Microsoft.Extensions.Logging.Abstractions;
using System.Reflection;
using System.Text;

internal static class ThrottlePriorityTests
{
    sealed class Wire : IDccExTransport
    {
        public readonly List<string> Frames = [];
        public bool IsConnected => true;
        public string Endpoint => "memory";
        public Task ConnectAsync(CancellationToken ct) => Task.CompletedTask;
        public Task DisconnectAsync() => Task.CompletedTask;
        public Task<int> ReadAsync(Memory<byte> buffer, CancellationToken ct) => throw new NotSupportedException();
        public Task WriteAsync(ReadOnlyMemory<byte> data, CancellationToken ct)
        {
            Frames.Add(Encoding.ASCII.GetString(data.Span));
            return Task.CompletedTask;
        }
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    public static async Task Run()
    {
        await using var wire = new Wire();
        using var center = new DccExCommandCenter(wire, NullLogger<DccExCommandCenter>.Instance);
        center.SetCommandIntervalMs(0);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        // Drive only the writer, with no station connection or handshake.
        var writer = typeof(DccExCommandCenter).GetMethod("RunTxQueueAsync", BindingFlags.Instance | BindingFlags.NonPublic)!;
        var pending = center.SetLocoAsync(7, 24, true);
        if (!await center.EmergencyStopAsync() || await pending || !await center.EmergencyStopAsync())
            throw new Exception("Emergency transaction failed");
        var first = center.SendRawAsync("<T 12 1>");
        var old = center.SetLocoAsync(7, 15, true);
        var legacy = center.SendRawAsync("<t 1 7 22 0>");
        var other = center.SetLocoAsync(8, 24, true);
        var stop = center.SetLocoAsync(7, 0, true);
        var secondStop = center.SetLocoAsync(9, 0, false);
        var restart = center.SetLocoAsync(7, 12, true);
        var worker = (Task)writer.Invoke(center,[timeout.Token])!;
        try
        {
            var results = await Task.WhenAll(first,old,legacy,other,stop,secondStop,restart).WaitAsync(timeout.Token);
            if (!results.SequenceEqual([true,false,false,true,true,true,true]) ||
                !wire.Frames.SequenceEqual(["<!P>","<!>","<!R>","<t 7 0 1>","<t 9 0 0>","<T 12 1>","<t 8 24 1>","<t 7 12 1>"]))
                throw new Exception("Unexpected DCC-EX order: " + string.Join(" ",wire.Frames));
        }
        finally { timeout.Cancel(); await worker; }

        // A stop submitted after the worker wakes but before the transport
        // becomes available must still take the next free slot.
        using var blocked = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var gate = (SemaphoreSlim)typeof(DccExCommandCenter)
            .GetField("_tx", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(center)!;
        await gate.WaitAsync(blocked.Token);
        var accessory = center.SendRawAsync("<T 5 1>");
        worker = (Task)writer.Invoke(center,[blocked.Token])!;
        var lateStop = center.SetLocoAsync(8,0,true);
        gate.Release();
        try
        {
            await Task.WhenAll(lateStop,accessory).WaitAsync(blocked.Token);
            if (!wire.Frames.TakeLast(2).SequenceEqual(["<t 8 0 1>","<T 5 1>"]))
                throw new Exception("Stop did not take next available write");
        }
        finally { blocked.Cancel(); await worker; }

        using var second = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var queue = Enumerable.Range(1,128).Select(n => center.SendRawAsync($"<T {n} 0>")).ToArray();
        var priority = center.SetLocoAsync(7,0,false);
        var start = wire.Frames.Count;
        worker = (Task)writer.Invoke(center,[second.Token])!;
        try
        {
            if (!await priority.WaitAsync(second.Token) || wire.Frames[start] != "<t 7 0 0>" ||
                !(await Task.WhenAll(queue).WaitAsync(second.Token)).All(ok=>ok))
                throw new Exception("Stop blocked by saturated queue or turnout lost");
        }
        finally { second.Cancel(); await worker; }
        Console.WriteLine("DCC-EX stop priority, stale throttles, saturation and emergency sequence: PASS");
    }
}
