using System.Text.Json;

namespace DCCExpressHub.Net.Web;

// One clock per Hub. Commands are serialized with ticks and guarded by a revision.
public sealed class CityEconomyRuntime(AppPaths paths, LayoutRuntime layout, HubState state,
    WsHub ws, ILogger<CityEconomyRuntime> log) : BackgroundService
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    readonly object gate = new();
    readonly string savePath = Path.Combine(paths.StateRootPath, "city-economy.json");
    readonly string layoutPath = Path.Combine(paths.ConfigRootPath, "layout.json");
    CityGame game = new();
    DateTime? lastLayout;
    long sequence;
    readonly string instance = Guid.NewGuid().ToString("N");
    bool loaded;
    bool dirty;
    string? error;

    void Refresh()
    {
        if (!loaded)
        {
            if (File.Exists(savePath))
            {
                var saved = JsonSerializer.Deserialize<CityGame>(File.ReadAllText(savePath), Json);
                if (saved?.Version != 1) throw new InvalidDataException("Unknown city game format");
                game = saved;
                game.RestoreWagons();
                if (game.Status == "running") game.Status = "paused";
                game.Revision++;
            }
            loaded = true;
        }
        var stamp = File.GetLastWriteTimeUtc(layoutPath);
        if (stamp == lastLayout) return;
        CitySite[] sites = [];
        if (File.Exists(layoutPath))
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(layoutPath));
            sites = CityGame.ReadSites(doc.RootElement);
        }
        if (JsonSerializer.Serialize(sites) != JsonSerializer.Serialize(game.Cities.Select(c => c.Site)))
        {
            game.Configure(sites);
            game.Revision++;
            dirty = true;
        }
        lastLayout = stamp;
    }

    void Save()
    {
        Directory.CreateDirectory(paths.StateRootPath);
        File.WriteAllText(savePath + ".tmp", JsonSerializer.Serialize(game, Json));
        File.Move(savePath + ".tmp", savePath, true);
        dirty = false;
    }

    JsonElement Snapshot() => JsonSerializer.SerializeToElement(new { instance, sequence = ++sequence, game, error }, Json);

    void Failed(Exception ex)
    {
        if (error == null) log.LogError(ex, "City economy paused");
        error = "storage";
        game.Status = "paused";
    }

    public HubApiResponse Request(CityCommand? cmd = null)
    {
        lock (gate)
        {
            try
            {
                Refresh();
                if (cmd != null)
                {
                    string? reason;
                    lock (state.PositionGate)
                    {
                        reason = game.Apply(cmd, layout.BlocksForPersistence(), a =>
                            state.Locos.TryGetValue(a, out var loco) ? loco.Speed == 0 : !state.TrackPower);
                    }
                    if (reason != null) return HubApiResponse.Error(409, new { error = reason, snapshot = Snapshot() });
                    game.Revision++;
                    dirty = true;
                    Save();
                }
                error = null;
                var snapshot = Snapshot();
                // Publish the exact committed response immediately, without waiting for a clock tick.
                if (cmd != null) ws?.QueueCityEconomy(snapshot);
                return HubApiResponse.Ok(snapshot);
            }
            catch (Exception ex)
            {
                Failed(ex);
                return HubApiResponse.Error(500, new { error });
            }
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        long published = -1;
        int ticks = 0;
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                JsonElement snapshot;
                lock (gate)
                {
                    try
                    {
                        Refresh();
                        if (game.Status == "running")
                        {
                            game.Advance(game.Speed);
                            dirty = true;
                        }
                        if (dirty && ++ticks >= 5) { Save(); ticks = 0; }
                        if (published == game.Revision && game.Status != "running" && error == null) continue;
                        published = game.Revision;
                        error = null;
                    }
                    catch (Exception ex) { Failed(ex); }
                    snapshot = Snapshot();
                }
                try { await ws.Broadcast("cityEconomy", snapshot); }
                catch (Exception ex) { log.LogWarning(ex, "City economy broadcast failed"); }
            }
        }
        finally
        {
            lock (gate)
                if (dirty) Save();
        }
    }
}
