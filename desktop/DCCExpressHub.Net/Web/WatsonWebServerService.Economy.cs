using System.Text.Json;

namespace DCCExpressHub.Net.Web;

public sealed partial class WatsonWebServerService
{
    readonly SemaphoreSlim economyStateLock = new(1, 1);

    async Task<HubApiResponse> GetEconomyStateAsync(CancellationToken token)
    {
        await this.economyStateLock.WaitAsync(token);
        try
        {
            var path = Path.Combine(this._paths.StateRootPath, "economy.json");
            return HubApiResponse.Text(File.Exists(path)
                ? await File.ReadAllTextAsync(path, token)
                : "null", "application/json");
        }
        catch (IOException)
        {
            return HubApiResponse.Error(500, new { ok = false, message = "Economy state read failed" });
        }
        finally { this.economyStateLock.Release(); }
    }

    async Task<HubApiResponse> SaveEconomyStateAsync(Stream input, CancellationToken token)
    {
        await this.economyStateLock.WaitAsync(token);
        var path = Path.Combine(this._paths.StateRootPath, "economy.json");
        var temp = path + ".tmp";
        try
        {
            using var document = await JsonDocument.ParseAsync(input, cancellationToken: token);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                !root.TryGetProperty("version", out var version) ||
                version.ValueKind != JsonValueKind.Number || !version.TryGetInt32(out var v) || v != 1 ||
                !root.TryGetProperty("industries", out var industries) || industries.ValueKind != JsonValueKind.Array ||
                !root.TryGetProperty("inventory", out var inventory) || inventory.ValueKind != JsonValueKind.Array ||
                !root.TryGetProperty("orders", out var orders) || orders.ValueKind != JsonValueKind.Array)
                return HubApiResponse.Error(400, new { ok = false, message = "Invalid economy state" });

            Directory.CreateDirectory(this._paths.StateRootPath);
            await File.WriteAllTextAsync(temp, root.GetRawText(), token);
            File.Move(temp, path, true);
            return HubApiResponse.Ok(new { ok = true });
        }
        catch (JsonException)
        {
            return HubApiResponse.Error(400, new { ok = false, message = "Invalid economy JSON" });
        }
        catch (IOException)
        {
            return HubApiResponse.Error(500, new { ok = false, message = "Economy state write failed" });
        }
        finally
        {
            try { if (File.Exists(temp)) File.Delete(temp); } catch (IOException) { }
            this.economyStateLock.Release();
        }
    }
}
