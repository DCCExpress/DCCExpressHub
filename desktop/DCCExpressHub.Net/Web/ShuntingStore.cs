using System.Text.Json;

namespace DCCExpressHub.Net.Web;

public sealed class ShuntingStore
{
    readonly object gate = new();
    public sealed record State(string Revision, bool Swapped, JsonElement Puzzle);

    static bool Valid(JsonElement p)
    {
        static bool Number(JsonElement n) => n.ValueKind == JsonValueKind.Number &&
            n.TryGetInt32(out var value) && value >= 0;
        static bool List(JsonElement a, int max) => a.ValueKind == JsonValueKind.Array &&
            a.GetArrayLength() <= max && a.EnumerateArray().All(Number);
        return p.ValueKind == JsonValueKind.Object &&
            p.TryGetProperty("loco", out var loco) && Number(loco) &&
            p.TryGetProperty("tracks", out var tracks) && List(tracks,4) && tracks.GetArrayLength()==4 &&
            p.TryGetProperty("rows", out var rows) && rows.ValueKind == JsonValueKind.Array &&
            rows.GetArrayLength()==3 && rows.EnumerateArray().All(row => List(row,5)) &&
            p.TryGetProperty("train", out var train) && List(train,3) &&
            p.TryGetProperty("target", out var target) && List(target,5) &&
            p.TryGetProperty("moves", out var moves) && Number(moves);
    }

    public HubApiResponse Request(AppPaths paths, State? update = null)
    {
        lock (gate)
        {
            var file = Path.Combine(paths.StateRootPath, "shunting.json");
            try
            {
                State? current = null;
                if (File.Exists(file))
                {
                    current = JsonSerializer.Deserialize<State>(File.ReadAllText(file), JsonSerializerOptions.Web);
                    if (current is null || string.IsNullOrEmpty(current.Revision) || !Valid(current.Puzzle))
                        return HubApiResponse.Error(500, new { error = "invalid_save" });
                }
                if (update is null) return HubApiResponse.Ok(new { state = current });
                if (!Valid(update.Puzzle) || update.Puzzle.GetRawText().Length > 16384)
                    return HubApiResponse.Error(400, new { error = "invalid_puzzle" });
                if (update.Revision != (current?.Revision ?? ""))
                    return HubApiResponse.Error(409, new { error = "stale" });

                var next = update with { Revision = Guid.NewGuid().ToString("N") };
                Directory.CreateDirectory(paths.StateRootPath);
                File.WriteAllText(file + ".tmp", JsonSerializer.Serialize(next, JsonSerializerOptions.Web));
                File.Move(file + ".tmp", file, true);
                return HubApiResponse.Ok(new { state = next });
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
            {
                return HubApiResponse.Error(500, new { error = "shunting_storage" });
            }
        }
    }
}
