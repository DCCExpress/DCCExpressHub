using System.Diagnostics;
using System.Net;
using Microsoft.Extensions.Logging;

namespace DCCExpressHub.Net.Web;

// Host power is separate from the loopback-only Windows desktop endpoints.
public sealed class PiShutdownApi(
    bool enabled,
    Func<CancellationToken, Task<HubApiResponse>> powerOffAndSave,
    Func<Task<bool>> save,
    Func<Task<bool>> powerOffHost,
    ILogger<PiShutdownApi> logger)
{
    private int _pending;

    public static PiShutdownApi Create(DesktopControlApi desktop, ILogger<PiShutdownApi> log) =>
        new(IsEnabled(), desktop.PowerOffAsync, desktop.SaveBeforeShutdownAsync, PowerOffHostAsync, log);

    private static bool IsEnabled()
    {
        if (!OperatingSystem.IsLinux() || OperatingSystem.IsAndroid() ||
            Environment.GetEnvironmentVariable("DCCEXPRESS_PI_SHUTDOWN") != "1") return false;
        try
        {
            return File.ReadAllText("/proc/device-tree/model").StartsWith("Raspberry Pi", StringComparison.Ordinal);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    // Only the socket peer counts. Never trust a client-supplied forwarding header.
    public bool IsAvailable(string? peer)
    {
        if (!enabled || !IPAddress.TryParse(peer, out var address)) return false;
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (IPAddress.IsLoopback(address) || address.IsIPv6LinkLocal || address.IsIPv6UniqueLocal) return true;
        return address.GetAddressBytes() is [10, _, _, _] or [172, >= 16 and <= 31, _, _]
            or [192, 168, _, _] or [169, 254, _, _];
    }

    public async Task<HubApiResponse> ShutdownAsync(string? peer, string? trackPower, CancellationToken ct,
        string? fetchSite = null)
    {
        // The required custom power header also prevents plain cross-site form submissions.
        if (!IsAvailable(peer) || fetchSite is not (null or "" or "same-origin")) return Error(403, "denied");
        if (trackPower is not ("off" or "keep")) return Error(400, "invalid");
        if (Interlocked.CompareExchange(ref _pending, 1, 0) != 0) return Error(409, "pending");

        var accepted = false;
        try
        {
            if (trackPower == "off")
            {
                var result = await powerOffAndSave(ct);
                if (result.StatusCode != 200) return Error(503, "powerOrSave");
            }
            else if (!await save())
            {
                return Error(503, "save");
            }

            // Once requested, systemd handles normal service termination and unmounting.
            accepted = await powerOffHost();
            return accepted ? new HubApiResponse(202, new { ok = true }) : Error(503, "host");
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Raspberry Pi shutdown failed");
            return Error(503, "failed");
        }
        finally
        {
            if (!accepted) Volatile.Write(ref _pending, 0);
        }
    }

    private static HubApiResponse Error(int status, string error) =>
        HubApiResponse.Error(status, new { ok = false, error });

    private static async Task<bool> PowerOffHostAsync()
    {
        // Fixed executable and arguments only. Never invoke a shell or prompt for a password.
        using var process = Process.Start(new ProcessStartInfo("/usr/bin/sudo")
        {
            ArgumentList = { "-n", "/usr/bin/systemctl", "--no-block", "poweroff" },
            UseShellExecute = false
        });
        if (process is null) return false;
        await process.WaitForExitAsync();
        return process.ExitCode == 0;
    }
}
