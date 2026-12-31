using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;

namespace DCCExpressHub.Net.CommandCenter;

public static class StationProfile
{
    // Persist the model separately so existing adapters and old configurations keep working.
    public static string Protocol(string profile) => profile switch
    {
        "yd7010" => "loconet",
        "yd7010-serial" => "loconet-serial",
        "z21-white" => "z21",
        _ => profile
    };

    public static string Resolve(string? profile, string protocol) =>
        !string.IsNullOrEmpty(profile) && Protocol(profile) == protocol ? profile : protocol;
}

public sealed record Yd7010Reading(int TrackMv, int SupplyMv, int CurrentMa, int TemperatureC)
{
    public static Yd7010Reading? Parse(ReadOnlySpan<byte> data)
    {
        // Z21 LAN_SYSTEMSTATE_DATACHANGED. Never forward its power/stop flags.
        if (data.Length < 20 || BinaryPrimitives.ReadUInt32LittleEndian(data) != 0x00840014) return null;
        return new(BinaryPrimitives.ReadUInt16LittleEndian(data[14..]),
            BinaryPrimitives.ReadUInt16LittleEndian(data[12..]),
            BinaryPrimitives.ReadInt16LittleEndian(data[4..]),
            BinaryPrimitives.ReadInt16LittleEndian(data[10..]));
    }
}

// One separate read-only socket. No subscriptions, no command-station adapter,
// no interaction with the LocoNet queue or its connection lifetime.
internal sealed class Yd7010Monitor(string host)
{
    static readonly byte[] Request = [4, 0, 0x85, 0];
    sealed record Sample(Yd7010Reading Reading, long Tick, int Generation);
    volatile Sample? _sample;

    public Yd7010Reading? Latest(int generation) =>
        _sample is { } sample && generation == sample.Generation && Environment.TickCount64 - sample.Tick < 4000
            ? sample.Reading : null;

    public async Task Run(Func<int?> currentSession, CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            try
            {
                if (currentSession() is int session)
                {
                    using var socket = new UdpClient();
                    var ip = (await Dns.GetHostAddressesAsync(host, AddressFamily.InterNetwork, token)).First();
                    socket.Connect(ip, 21105);
                    using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
                    do
                    {
                        if (currentSession() != session) break;
                        await socket.SendAsync(Request, token);
                        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
                        timeout.CancelAfter(900);
                        try
                        {
                            while (true)
                            {
                                var response = await socket.ReceiveAsync(timeout.Token);
                                if (Yd7010Reading.Parse(response.Buffer) is not { } reading) continue;
                                _sample = new(reading, Environment.TickCount64, session);
                                break;
                            }
                        }
                        catch (OperationCanceledException) when (!token.IsCancellationRequested) { }
                    } while (await timer.WaitForNextTickAsync(token));
                }
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { break; }
            catch (Exception ex) when (ex is SocketException or ArgumentException or InvalidOperationException or IOException)
            {
                _sample = null;
            }
            await Task.Delay(1000, token);
        }
    }
}
