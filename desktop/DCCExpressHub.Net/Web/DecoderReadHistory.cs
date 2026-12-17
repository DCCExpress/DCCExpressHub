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

    string Folder(string id) => Path.Combine(paths.ConfigRootPath, "profiles", "history",
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(id))));

    static bool ValidId(string? id) => !string.IsNullOrWhiteSpace(id) && id.Length <= 256;

    public async Task<HubApiResponse> ListAsync(string? locoId, CancellationToken ct = default)
    {
        if (!ValidId(locoId)) return HubApiResponse.Error(400, new { error = "Invalid locomotive ID" });
        var folder = Folder(locoId!);
        var items = new List<Snapshot>();
        if (Directory.Exists(folder))
        {
            foreach (var file in Directory.EnumerateFiles(folder, "*.json"))
            {
                try
                {
                    var item = JsonSerializer.Deserialize<Snapshot>(await File.ReadAllTextAsync(file, ct), Json);
                    if (item?.Reading?.LocoId == locoId && Valid(item!.Reading)) items.Add(item);
                }
                catch (JsonException) { /* A damaged file must not hide the rest of the history. */ }
            }
        }
        return HubApiResponse.Text(JsonSerializer.Serialize(items.OrderByDescending(x => x.CreatedAt), Json), "application/json");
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
