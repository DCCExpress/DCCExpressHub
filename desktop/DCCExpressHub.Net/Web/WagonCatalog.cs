using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace DCCExpressHub.Net.Web;

// Each physical wagon has its own identity, even when several share a catalogue number.
public sealed record Wagon(string Id, string Name, string Article, string Kind,
    int? LengthMm, string Image, string Notes, string Code = "");

public sealed record WagonCatalog(string Revision, Wagon[] Items)
{
    public static async Task<WagonCatalog> ReadAsync(string path, CancellationToken ct)
    {
        if (!File.Exists(path)) return new("", []);
        var catalog = JsonSerializer.Deserialize<WagonCatalog>(
            await File.ReadAllTextAsync(path, ct), JsonSerializerOptions.Web);
        if (catalog?.Items == null || catalog.Items.Any(w => w == null)) throw new JsonException();
        // Pre-code workspaces get stable defaults in file order. Persist only on explicit save.
        var used = new HashSet<string>(catalog.Items.Select(w => w.Code), StringComparer.OrdinalIgnoreCase);
        var next = new Dictionary<string, int>();
        for (var i = 0; i < catalog.Items.Length; i++)
        {
            var wagon = catalog.Items[i];
            if (!string.IsNullOrWhiteSpace(wagon.Code)) continue;
            var prefix = wagon.Kind == "freight" ? "TH" : "SZ";
            var n = next.GetValueOrDefault(prefix);
            string code;
            do { code = $"{prefix}{++n:D2}"; } while (!used.Add(code));
            next[prefix] = n;
            catalog.Items[i] = wagon with { Code = code };
        }
        return catalog.Valid() ? catalog : throw new JsonException();
    }

    public bool Valid()
    {
        var ids = new HashSet<string>();
        var codes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        return Revision != null && Items != null && Items.All(w =>
            w != null && w.Id != null && Regex.IsMatch(w.Id, @"\A[A-Za-z0-9_-]{1,80}\z") &&
            w.Code is { Length: > 0 and <= 24 } && w.Code == w.Code.Trim() &&
            !w.Code.Any(char.IsControl) && codes.Add(w.Code) &&
            ids.Add(w.Id) && !string.IsNullOrWhiteSpace(w.Name) && w.Name.Length <= 160 &&
            w.Article is { Length: <= 120 } && w.Kind is "passenger" or "freight" &&
            w.LengthMm is null or (>= 1 and <= 10000) && w.Notes is { Length: <= 16000 } &&
            (w.Image == "" || w.Image is { Length: <= 240 } &&
                Regex.IsMatch(w.Image, @"\A/?images/[\w.-]+\.(?:png|jpe?g|webp)\z", RegexOptions.IgnoreCase)));
    }

    // Only the loco document owns coupling. Never silently change braking geometry
    // when an editor still has an old copy of the stock list.
    public bool Matches(JsonArray locos)
    {
        var lengths = Items.ToDictionary(w => w.Id, w => w.LengthMm);
        var assigned = new HashSet<string>();
        foreach (var loco in locos.OfType<JsonObject>())
        {
            if (loco["wagonIds"] == null) continue;
            if (loco["wagonIds"] is not JsonArray ids) return false;
            if (ids.Count == 0) continue;
            var sum = 0;
            foreach (var node in ids)
            {
                if (node is not JsonValue id || !id.TryGetValue<string>(out var key) ||
                    !assigned.Add(key) || !lengths.TryGetValue(key, out var length)) return false;
                if (length is null) return false;
                sum += length.Value;
                if (sum > 100000) return false;
            }
            if (loco["locomotiveLengthMm"] is not JsonValue engine ||
                !engine.TryGetValue<double>(out var mm) || !(mm > 0 && mm + sum <= 100000) ||
                loco["wagonsLengthMm"] is not JsonValue wagons || !wagons.TryGetValue<int>(out var n) || n != sum ||
                loco["length"] is not JsonValue total || !total.TryGetValue<double>(out var full) ||
                Math.Abs(full - (mm + sum)) > 0.0001) return false;
        }
        return true;
    }
}

public sealed partial class LocomotiveConfigApi
{
    string WagonPath => ConfigFile("wagons.json");

    public async Task<HubApiResponse> GetWagonsAsync(CancellationToken ct)
    {
        var catalog = await WagonCatalog.ReadAsync(WagonPath, ct);
        return HubApiResponse.Text(JsonSerializer.Serialize(catalog, JsonSerializerOptions.Web), "application/json");
    }

    public HubApiResponse GetWagonCounters() => HubApiResponse.Ok(new { items = _counters.WagonSnapshot() });

    public async Task<HubApiResponse> SaveWagonsAsync(Stream input, CancellationToken ct)
    {
        WagonCatalog? next;
        try { next = await JsonSerializer.DeserializeAsync<WagonCatalog>(input, JsonSerializerOptions.Web, ct); }
        catch (JsonException) { next = null; }
        if (next == null || !next.Valid()) return HubApiResponse.Error(400, new { error = "invalid" });

        return await _locoStorage.ExecuteAsync(async () =>
        {
            var current = await WagonCatalog.ReadAsync(WagonPath, ct);
            if (current.Revision != next.Revision)
                return HubApiResponse.Error(409, new { error = "stale" });

            var path = ConfigFile("locos.json");
            var locos = File.Exists(path) ? JsonNode.Parse(await File.ReadAllTextAsync(path, ct))!.AsArray() : [];
            var coupled = locos.OfType<JsonObject>().SelectMany(l => l["wagonIds"] as JsonArray ?? [])
                .Select(id => id!.GetValue<string>()).ToHashSet();
            var lengths = next.Items.ToDictionary(w => w.Id, w => w.LengthMm);
            if (current.Items.Any(w => coupled.Contains(w.Id) && (!lengths.TryGetValue(w.Id, out var length) || length != w.LengthMm)))
                return HubApiResponse.Error(409, new { error = "coupled" });

            var saved = next with { Revision = Guid.NewGuid().ToString("N") };
            Directory.CreateDirectory(_paths.ConfigRootPath);
            await File.WriteAllTextAsync(WagonPath + ".tmp", JsonSerializer.Serialize(saved, JsonSerializerOptions.Web), ct);
            File.Move(WagonPath + ".tmp", WagonPath, true);
            return HubApiResponse.Ok(new { revision = saved.Revision });
        }, ct);
    }
}
