using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace DCCExpressHub.Net.Web;

// Immutable snapshots belong to the locomotive, even if its DCC address changes.
public sealed class DecoderReadHistory(AppPaths paths)
{
    public sealed record Reading(string LocoId, int Address, string Mode,
        int[] Requested, Dictionary<int, byte> CvValues);
    public sealed record Snapshot(string Id, DateTimeOffset CreatedAt, Reading Reading);
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    // Keep the pointer outside the immutable snapshots. Only short marker
    // operations and deletes need serialization, never a full history scan.
    static readonly object BaselineLock = new();
    const string Marker = "baseline.id";

    static string? BaselineId(string folder)
    {
        var path = Path.Combine(folder, Marker);
        return File.Exists(path) ? File.ReadAllText(path).Trim() : null;
    }

    string Folder(string id) => Path.Combine(paths.ConfigRootPath, "profiles", "history",
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(id))));

    static bool ValidId(string? id) => !string.IsNullOrWhiteSpace(id) && id.Length <= 256;

    static async Task<Snapshot?> ReadAsync(string file, string locoId, CancellationToken ct)
    {
        try
        {
            await using var stream = new FileStream(file, FileMode.Open, FileAccess.Read,
                FileShare.Read | FileShare.Delete, 4096, useAsync: true);
            var item = await JsonSerializer.DeserializeAsync<Snapshot>(stream, Json, ct);
            if (item?.Reading?.LocoId == locoId && Valid(item!.Reading) &&
                item.Id == Path.GetFileNameWithoutExtension(file) && Guid.TryParseExact(item.Id, "N", out _))
                return item;
        }
        catch (JsonException) { /* A damaged file must not hide the rest of the history. */ }
        catch (FileNotFoundException) { /* Deleted since enumeration. */ }
        catch (DirectoryNotFoundException) { /* No history for this locomotive. */ }
        return null;
    }

    public async Task<HubApiResponse> ListAsync(string? locoId, CancellationToken ct = default)
    {
        if (!ValidId(locoId)) return HubApiResponse.Error(400, new { error = "Invalid locomotive ID" });
        var folder = Folder(locoId!);
        var items = new List<Snapshot>();
        if (Directory.Exists(folder))
        {
            foreach (var file in Directory.EnumerateFiles(folder, "*.json"))
            {
                if (await ReadAsync(file, locoId!, ct) is { } item) items.Add(item);
            }
        }
        string? baseline;
        lock (BaselineLock) baseline = BaselineId(folder);
        var list = items.OrderByDescending(x => x.CreatedAt).Select(x => new
        {
            x.Id, x.CreatedAt, x.Reading, isBaseline = x.Id == baseline
        });
        return HubApiResponse.Text(JsonSerializer.Serialize(list, Json), "application/json");
    }

    public async Task<HubApiResponse> SetBaselineAsync(string? locoId, string? id, bool clear, CancellationToken ct = default)
    {
        if (!ValidId(locoId) || !Guid.TryParseExact(id, "N", out var key))
            return HubApiResponse.Error(400, new { error = "Invalid reading ID" });
        var folder = Folder(locoId!);
        var file = Path.Combine(folder, key.ToString("N") + ".json");
        var item = await ReadAsync(file, locoId!, ct);
        if (item is null) return HubApiResponse.Error(404, new { error = "Reading not found" });
        lock (BaselineLock)
        {
            if (!File.Exists(file)) return HubApiResponse.Error(404, new { error = "Reading not found" });
            var marker = Path.Combine(folder, Marker);
            if (clear)
            {
                if (BaselineId(folder) != item.Id)
                    return HubApiResponse.Error(409, new { error = "Baseline changed" });
                File.Delete(marker);
            }
            else
            {
                var tmp = marker + ".tmp";
                try
                {
                    File.WriteAllText(tmp, item.Id);
                    File.Move(tmp, marker, overwrite: true);
                }
                finally { File.Delete(tmp); }
            }
        }
        return HubApiResponse.Ok(new { ok = true });
    }

    public async Task<HubApiResponse> DeleteAsync(string? locoId, string? id, CancellationToken ct = default)
    {
        if (!ValidId(locoId) || !Guid.TryParseExact(id, "N", out var key))
            return HubApiResponse.Error(400, new { error = "Invalid reading ID" });

        var file = Path.Combine(Folder(locoId!), key.ToString("N") + ".json");
        if (await ReadAsync(file, locoId!, ct) is null)
            return HubApiResponse.Error(404, new { error = "Reading not found" });
        lock (BaselineLock)
        {
            File.Delete(file);
            if (BaselineId(Folder(locoId!)) == key.ToString("N"))
                File.Delete(Path.Combine(Folder(locoId!), Marker));
        }
        return HubApiResponse.Ok(new { ok = true });
    }

    static bool Valid(Reading? data)
    {
        if (data is null || !ValidId(data.LocoId) || data.Address is < 1 or > 10239 ||
            data.Mode is not ("pom" or "prog") || data.Requested is not { Length: >= 1 and <= 1024 } ||
            data.CvValues is not { Count: >= 1 and <= 1024 }) return false;
        var requested = data.Requested.ToHashSet();
        return requested.Count == data.Requested.Length && requested.All(cv => cv is >= 1 and <= 1024)
            && data.CvValues.Keys.All(requested.Contains);
    }

    public async Task<HubApiResponse> SaveAsync(Stream input, CancellationToken ct = default)
    {
        Reading? data;
        try { data = await JsonSerializer.DeserializeAsync<Reading>(input, Json, ct); }
        catch (JsonException) { data = null; }
        if (!Valid(data)) return HubApiResponse.Error(400, new { error = "Invalid CV reading" });

        var item = new Snapshot(Guid.NewGuid().ToString("N"), DateTimeOffset.UtcNow, data!);
        var folder = Folder(data!.LocoId);
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, item.Id);
        var json = JsonSerializer.Serialize(item, Json);
        try
        {
            await File.WriteAllTextAsync(file + ".tmp", json, ct);
            File.Move(file + ".tmp", file + ".json");
        }
        finally { File.Delete(file + ".tmp"); }
        return HubApiResponse.Text(json, "application/json");
    }
}
