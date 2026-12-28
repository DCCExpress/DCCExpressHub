using DCCExpressHub.Net.Web;
using Microsoft.Extensions.Logging.Abstractions;

internal static class PiShutdownTests
{
    public static async Task Run()
    {
        const string peer = "192.168.1.31";
        var calls = new List<string>();
        var powerOk = false;
        var saved = false;
        var hostOk = false;
        PiShutdownApi Create(bool enabled) => new(
            enabled,
            _ =>
            {
                calls.Add("off+save");
                return Task.FromResult(new HubApiResponse(powerOk ? 200 : 503, new { }));
            },
            () => { calls.Add("save"); return Task.FromResult(saved); },
            () => { calls.Add("system"); return Task.FromResult(hostOk); },
            NullLogger<PiShutdownApi>.Instance);

        var api = Create(false);
        async Task Expect(string? address, string? action, int status, params string[] expected)
        {
            calls.Clear();
            var result = await api.ShutdownAsync(address, action, CancellationToken.None);
            if (result.StatusCode != status || !calls.SequenceEqual(expected))
                throw new Exception($"Pi shutdown: {action}, {result.StatusCode}, {string.Join(",", calls)}");
        }

        await Expect(peer, "off", 403);
        api = Create(true);
        foreach (var ip in new[] { "127.0.0.1", "::1", "fd00::1", "::ffff:192.168.1.2", "172.16.0.1", "172.31.0.1", "10.0.0.2" })
            if (!api.IsAvailable(ip)) throw new Exception($"Missing Pi button for {ip}");
        foreach (var ip in new[] { null, "invalid", "172.32.0.1", "172.15.0.1", "203.0.113.1", "::ffff:203.0.113.1" })
            await Expect(ip, "keep", 403);
        if ((await api.ShutdownAsync(peer, "off", CancellationToken.None, "cross-site")).StatusCode != 403 || calls.Count > 0)
            throw new Exception("Cross-site Pi request accepted");
        await Expect(peer, null, 400);
        await Expect(peer, "restart", 400);
        await Expect(peer, "off", 503, "off+save");
        await Expect(peer, "keep", 503, "save");
        saved = true;
        await Expect(peer, "keep", 503, "save", "system");
        hostOk = true;
        powerOk = true;
        await Expect(peer, "off", 202, "off+save", "system");
        await Expect(peer, "keep", 409);

        var gate = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var keepApi = new PiShutdownApi(true,
            _ => throw new Exception("Keep must never change track power"),
            () => gate.Task, () => Task.FromResult(true), NullLogger<PiShutdownApi>.Instance);
        var first = keepApi.ShutdownAsync(peer, "keep", CancellationToken.None);
        var second = await keepApi.ShutdownAsync(peer, "off", CancellationToken.None);
        gate.SetResult(true);
        if (second.StatusCode != 409 || (await first).StatusCode != 202)
            throw new Exception("Pi shutdown must ignore overlapping requests");
        Console.WriteLine("Raspberry Pi shutdown (simulated): PASS");
    }
}
