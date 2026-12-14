using System.Text.Json;

namespace DCCExpressHub.Net.Web;

public sealed record CitySite(int Id, string Name, string Product, int Size, bool External,
    ushort[] FreightTracks)
{
    public int Capacity => 6 + Size * 2;
    public bool Terminal => Product == "terminal";
}

public sealed record CityCommand(string Action, long Revision = -1, int Site = 0, int Target = 0,
    int Loco = 0, string Cargo = "", int Quantity = 0);

public sealed class CityGame
{
    public static readonly string[] Goods = ["Food", "Goods", "Fuel"];
    public sealed class Town
    {
        public required CitySite Site { get; set; }
        public Dictionary<string, int> Stock { get; set; } = new();
        public Dictionary<string, int> Deadlines { get; set; } = new();
        public int Satisfaction { get; set; } = 75;
    }
    public sealed record Freight(int Loco, int Source, int Target, string Cargo, int Quantity, int Rate, int LoadedAt);
    public sealed record Entry(int Time, string Kind, string City, string Cargo, int Quantity, int Value);
    public int Version { get; set; } = 1;
    public long Revision { get; set; }
    public string Status { get; set; } = "stopped";
    public int Speed { get; set; } = 5;
    public int Seconds { get; set; }
    public List<Town> Cities { get; set; } = [];
    public List<Freight> Loads { get; set; } = [];
    public Dictionary<int, int> Capacities { get; set; } = [];
    public List<Entry> Log { get; set; } = [];
    public long Revenue { get; set; }
    public long Lost { get; set; }
    public int Delivered { get; set; }
    public int Imported { get; set; }
    public int Exported { get; set; }

    public static CitySite[] ReadSites(JsonElement root)
    {
        var elements = root.GetProperty("layers").EnumerateArray()
            .SelectMany(l => l.GetProperty("elements").EnumerateArray()).ToArray();
        static string Str(JsonElement e, string key) =>
            e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";
        var blocks = elements.Where(e => Str(e, "type") == "trackblock")
            .ToLookup(e => Str(e, "name"));
        IEnumerable<string>? Names(JsonElement e, string key) =>
            e.TryGetProperty(key, out var a) && a.ValueKind == JsonValueKind.Array
                ? a.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.String).Select(v => v.GetString()!)
                : null;
        ushort[] Resolve(JsonElement e)
        {
            // An explicitly empty list clears all legacy assignments.
            var names = Names(e, "freightTracks") ??
                (Names(e, "loadingBlocks") ?? [Str(e, "loadingBlock")])
                .Concat(Names(e, "unloadingBlocks") ?? [Str(e, "unloadingBlock")]);
            return names.Where(n => !string.IsNullOrWhiteSpace(n) && blocks[n].Count() == 1)
                .Select(n => blocks[n].Single().GetProperty("id").GetUInt16()).Distinct().ToArray();
        }
        var sites = new List<CitySite>();
        foreach (var e in elements.Where(e => Str(e, "type") == "industry"))
        {
            var product = Str(e, "preset") switch {
                "agricultureCity" => "Food", "industrialCity" => "Goods",
                "energyCity" => "Fuel", "externalTerminal" => "terminal", _ => ""
            };
            if (product == "" || e.TryGetProperty("simulationEnabled", out var enabled) &&
                enabled.ValueKind == JsonValueKind.False) continue;
            var size = Str(e, "citySize") switch { "small" => 1, "large" => 3, _ => 2 };
            sites.Add(new(e.GetProperty("id").GetInt32(), Str(e, "name"), product, size,
                !e.TryGetProperty("externalTrade", out var trade) || trade.ValueKind != JsonValueKind.False,
                Resolve(e)));
        }
        return sites.OrderBy(s => s.Id).ToArray();
    }

    public void Configure(CitySite[] sites, bool reset = false)
    {
        if (reset)
        {
            Seconds = Delivered = Imported = Exported = 0;
            Revenue = Lost = 0;
            Loads.Clear();
            Cities.Clear();
            Log.Clear();
        }
        Status = reset ? "stopped" : "paused";
        Cities = sites.Select(site =>
        {
            var town = Cities.Find(t => t.Site.Id == site.Id && t.Site.Product == site.Product)
                ?? new Town { Site = site };
            town.Site = site;
            foreach (var cargo in Goods)
            {
                var active = !site.Terminal && (cargo == site.Product ||
                    sites.Any(s => s.FreightTracks.Length > 0 && (s.Product == cargo || s.Terminal)));
                if (!active)
                {
                    town.Stock.Remove(cargo);
                    town.Deadlines.Remove(cargo);
                    continue;
                }
                var initial = site.Capacity * (cargo == site.Product ? 7 : 4) / 10;
                town.Stock[cargo] = Math.Min(site.Capacity, town.Stock.GetValueOrDefault(cargo, initial));
            }
            return town;
        }).ToList();
    }

    static int Rate(string cargo) => cargo switch { "Food" => 500, "Goods" => 600, _ => 700 };
    public int Incoming(int id, string cargo) =>
        Loads.Where(l => l.Target == id && l.Cargo == cargo).Sum(l => l.Quantity);

    void Record(string kind, Town town, string cargo, int quantity, int rate)
    {
        int value = quantity * rate;
        if (kind == "delivery") { Delivered += quantity; Revenue += value; }
        else
        {
            if (kind == "import") Imported += quantity;
            else Exported += quantity;
            Lost += value;
        }
        Log.Insert(0, new(Seconds, kind, town.Site.Name, cargo, quantity, value));
        if (Log.Count > 80) Log.RemoveAt(Log.Count - 1);
    }

    // One simulated second. The host supplies elapsed time, independent of browser count.
    public void Advance(int seconds)
    {
        if (Status != "running") return;
        for (int step = 0; step < seconds; step++)
        {
            Seconds++;
            foreach (var town in Cities)
            {
                var site = town.Site;
                if (site.Terminal) continue;
                var cap = site.Capacity;
                foreach (var cargo in town.Stock.Keys)
                {
                    bool export = site.Product == cargo;
                    var stock = town.Stock[cargo];
                    int interval = (export ? 360 : 660) / site.Size;
                    if (Seconds % interval == 0)
                    {
                        if (export) stock = Math.Min(cap, stock + 1);
                        else
                        {
                            town.Satisfaction = Math.Clamp(town.Satisfaction + (stock > 0 ? 2 : -7), 0, 100);
                            stock = Math.Max(0, stock - 1);
                        }
                    }
                    bool urgent = export ? stock >= cap * .8 : stock < cap * .3;
                    if (!urgent || !site.External) town.Deadlines.Remove(cargo);
                    else
                    {
                        town.Deadlines.TryAdd(cargo, Seconds + 180);
                        var deadline = town.Deadlines[cargo];
                        if (Seconds >= deadline)
                        {
                            // A recent dispatch gets six game minutes of credit. Late loads
                            // still own their warehouse space but cannot starve the city.
                            var incoming = export ? 0 : Incoming(site.Id, cargo);
                            var timely = incoming == 0 ? 0 : Loads.Where(l => l.Target == site.Id &&
                                l.Cargo == cargo && Seconds - l.LoadedAt <= 360).Sum(l => l.Quantity);
                            var quantity = export ? stock - cap / 2 :
                                Math.Min(cap - stock - incoming, cap / 2 - stock - timely);
                            if (quantity > 0)
                            {
                                stock += export ? -quantity : quantity;
                                Record(export ? "export" : "import", town, cargo, quantity, Rate(cargo));
                            }
                            town.Deadlines.Remove(cargo);
                        }
                    }
                    town.Stock[cargo] = stock;
                }
            }
        }
    }

    public string? Apply(CityCommand cmd, RuntimeBlock[] blocks, Func<int, bool> stopped)
    {
        if (cmd.Revision != Revision) return "stale";
        switch (cmd.Action)
        {
            case "start":
                if (Cities.Count < 2) return "needSites";
                if (Cities.All(c => c.Site.Product == Cities[0].Site.Product)) return "needProfiles";
                if (Cities.Where(c => c.Site.FreightTracks.Length > 0)
                    .Select(c => c.Site.Product).Distinct().Count() < 2)
                    return "needRoute";
                Status = "running"; return null;
            case "pause": Status = "paused"; return null;
            case "stop": Status = "stopped"; return null;
            case "reset": Configure(Cities.Select(t => t.Site).ToArray(), true); return null;
            case "speed" when cmd.Quantity is 1 or 5 or 15 or 60: Speed = cmd.Quantity; return null;
        }
        if (cmd.Loco is < 1 or > 10239 || cmd.Quantity is < 1 or > 40) return "invalid";
        var used = Loads.Where(l => l.Loco == cmd.Loco).Sum(l => l.Quantity);
        if (cmd.Action == "capacity")
        {
            if (cmd.Quantity < used) return "capacityError";
            Capacities[cmd.Loco] = cmd.Quantity;
            return null;
        }
        if (Status != "running") return "startFirst";
        var town = Cities.Find(t => t.Site.Id == cmd.Site);
        if (town == null || !Goods.Contains(cmd.Cargo)) return "invalid";
        var site = town.Site;
        var loading = cmd.Action == "load";
        if (!blocks.Any(b => b.LocoAddress == cmd.Loco && site.FreightTracks.Contains(b.Id))) return "wrongBlock";
        if (!stopped(cmd.Loco)) return "stopTrain";
        var cargo = cmd.Cargo;
        var qty = cmd.Quantity;
        if (loading)
        {
            var dest = Cities.Find(t => t.Site.Id == cmd.Target);
            if (dest == null || dest == town || dest.Site.FreightTracks.Length == 0 ||
                site.Terminal && dest.Site.Terminal || !site.Terminal && site.Product != cargo ||
                !dest.Site.Terminal && (!dest.Stock.ContainsKey(cargo) || dest.Site.Product == cargo))
                return "invalid";
            if (used + qty > Capacities.GetValueOrDefault(cmd.Loco, 4)) return "capacityError";
            if (!site.Terminal && town.Stock[cargo] < qty || !dest.Site.Terminal &&
                dest.Stock[cargo] + Incoming(cmd.Target, cargo) + qty > dest.Site.Capacity) return "stale";
            if (!site.Terminal)
            {
                town.Stock[cargo] -= qty;
                if (town.Stock[cargo] < site.Capacity * .8) town.Deadlines.Remove(cargo);
            }
            int rate = Rate(cargo) * (site.Terminal || dest.Site.Terminal ? 7 : 10) / 10;
            var existing = Loads.FindIndex(l => l.Loco == cmd.Loco && l.Source == cmd.Site &&
                l.Target == cmd.Target && l.Cargo == cargo && l.LoadedAt == Seconds);
            if (existing < 0) Loads.Add(new(cmd.Loco, cmd.Site, cmd.Target, cargo, qty, rate, Seconds));
            else Loads[existing] = Loads[existing] with { Quantity = Loads[existing].Quantity + qty };
            return null;
        }
        if (cmd.Action != "unload") return "invalid";
        var lot = Loads.Find(l => l.Loco == cmd.Loco && l.Target == site.Id && l.Cargo == cargo &&
            l.Source == cmd.Target && l.Quantity >= qty);
        if (lot == null || !site.Terminal && (!town.Stock.ContainsKey(cargo) ||
            site.Product == cargo || town.Stock[cargo] + qty > site.Capacity)) return "stale";
        Loads.Remove(lot);
        if (qty < lot.Quantity) Loads.Add(lot with { Quantity = lot.Quantity - qty });
        if (!site.Terminal)
        {
            town.Stock[cargo] += qty;
            if (town.Stock[cargo] >= site.Capacity * .3) town.Deadlines.Remove(cargo);
        }
        Record("delivery", town, cargo, qty, lot.Rate);
        return null;
    }
}
