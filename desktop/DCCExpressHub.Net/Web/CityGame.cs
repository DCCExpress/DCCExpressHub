using System.Text.Json;

namespace DCCExpressHub.Net.Web;

public sealed record CitySite(int Id, string Name, string Product, int Size, bool External,
    ushort[] FreightTracks)
{
    public int Capacity => 6 + Size * 2;
    public bool Terminal => Product == "terminal";
}

public sealed record CityCommand(string Action, long Revision = -1, int Site = 0, int Target = 0,
    int Loco = 0, string Cargo = "", int Quantity = 0, int Wagon = 0,
    int Player = 0, string Name = "", string Color = "");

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
    public sealed record Freight(int Loco, int Source, int Target, string Cargo, int Quantity, int Rate, int LoadedAt,
        int[]? Wagons = null);

    // Old saves only recorded quantities. Preserve their original display order.
    public void RestoreWagons()
    {
        var next = new Dictionary<int, int>();
        for (int i = 0; i < Loads.Count; i++)
        {
            var lot = Loads[i];
            if (lot.Wagons != null) continue;
            var first = next.GetValueOrDefault(lot.Loco, 1);
            Loads[i] = lot with { Wagons = Enumerable.Range(first, lot.Quantity).ToArray() };
            next[lot.Loco] = first + lot.Quantity;
        }
    }
    public sealed record Entry(int Time, string Kind, string City, string Cargo, int Quantity, int Value,
        int Loco = 0, int Player = 0);
    public sealed record Driver(int Id, string Name, string Color);
    public sealed record Score(int Player, int Loco, long Revenue, int Delivered);
    public List<Driver> Players { get; set; } = [];
    public Dictionary<int,int> Assignments { get; set; } = [];
    // Keep totals independently of the rolling event log and current assignments.
    public List<Score> Scores { get; set; } = [];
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

    // Apply may change several collections at once (delivery, reset). Keep the
    // published game untouched until its replacement has been saved.
    internal CityGame CopyForCommand()
    {
        var copy = (CityGame)MemberwiseClone();
        copy.Cities = Cities.Select(t => new Town
        {
            Site = t.Site,
            Stock = new(t.Stock),
            Deadlines = new(t.Deadlines),
            Satisfaction = t.Satisfaction
        }).ToList();
        // Commands replace records and wagon arrays, never edit them in place.
        copy.Loads = [.. Loads];
        copy.Log = [.. Log];
        copy.Players = [.. Players];
        copy.Scores = [.. Scores];
        copy.Capacities = new(Capacities);
        copy.Assignments = new(Assignments);
        return copy;
    }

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
            Scores.Clear();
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

    void Record(string kind, Town town, string cargo, int quantity, int rate, int loco = 0)
    {
        int value = quantity * rate;
        int player = 0;
        if (kind == "delivery")
        {
            Delivered += quantity;
            Revenue += value;
            player = Assignments.GetValueOrDefault(loco);
            int index = Scores.FindIndex(s => s.Player == player && s.Loco == loco);
            if (index < 0) Scores.Add(new(player, loco, value, quantity));
            else
            {
                var previous = Scores[index];
                Scores[index] = previous with { Revenue = previous.Revenue + value, Delivered = previous.Delivered + quantity };
            }
        }
        else
        {
            if (kind == "import") Imported += quantity;
            else Exported += quantity;
            Lost += value;
        }
        Log.Insert(0, new(Seconds, kind, town.Site.Name, cargo, quantity, value, loco, player));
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

    string? SavePlayer(CityCommand cmd)
    {
        var name = cmd.Name?.Trim() ?? "";
        if (name.Length is < 1 or > 32 || name.Any(char.IsControl)) return "playerNameError";
        if (Players.Any(p => p.Id != cmd.Player && string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase)))
            return "duplicatePlayer";
        if (cmd.Color is not { Length: 7 } || cmd.Color[0] != '#' || !cmd.Color.Skip(1).All(Uri.IsHexDigit))
            return "invalid";
        if (cmd.Player == 0)
        {
            var id = Players.Select(p => p.Id).DefaultIfEmpty().Max() + 1;
            Players.Add(new(id, name, cmd.Color));
            return null;
        }
        int index = Players.FindIndex(p => p.Id == cmd.Player);
        if (index < 0) return "invalid";
        Players[index] = new(cmd.Player, name, cmd.Color);
        return null;
    }

    public string? Apply(CityCommand cmd, RuntimeBlock[] blocks, Func<int, bool> stopped)
    {
        if (cmd.Revision != Revision) return "stale";
        switch (cmd.Action)
        {
            case "savePlayer": return SavePlayer(cmd);
            case "assignPlayer":
                if (cmd.Loco is < 1 or > 10239 || cmd.Player != 0 && !Players.Any(p => p.Id == cmd.Player))
                    return "invalid";
                if (Assignments.ContainsKey(cmd.Loco) && Loads.Any(l => l.Loco == cmd.Loco)) return "loadedDriver";
                if (cmd.Player == 0) Assignments.Remove(cmd.Loco);
                else Assignments[cmd.Loco] = cmd.Player;
                return null;
            case "removePlayer":
                if (Assignments.ContainsValue(cmd.Player) || Scores.Any(s => s.Player == cmd.Player)) return "playerInUse";
                return Players.RemoveAll(p => p.Id == cmd.Player) == 1 ? null : "invalid";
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
        if (cmd.Wagon != 0 && (cmd.Wagon < 1 || cmd.Quantity != 1 || cmd.Action is not ("load" or "unload" or "returnCargo")))
            return "invalid";
        var occupied = Loads.Where(l => l.Loco == cmd.Loco).SelectMany(l => l.Wagons!).ToHashSet();
        if (cmd.Action == "capacity")
        {
            if (occupied.Any(n => n > cmd.Quantity)) return "capacityError";
            Capacities[cmd.Loco] = cmd.Quantity;
            return null;
        }
        if (Status != "running") return "startFirst";
        var town = Cities.Find(t => t.Site.Id == cmd.Site);
        if (town == null || (cmd.Action != "unloadAll" && !Goods.Contains(cmd.Cargo))) return "invalid";
        var site = town.Site;
        var loading = cmd.Action == "load";
        if (!blocks.Any(b => b.LocoAddress == cmd.Loco && site.FreightTracks.Contains(b.Id))) return "wrongBlock";
        if (!stopped(cmd.Loco)) return "stopTrain";
        var cargo = cmd.Cargo;
        var qty = cmd.Quantity;
        if (cmd.Action == "returnCargo")
        {
            if (cmd.Wagon < 1 || qty != 1) return "invalid";
            var shipment = Loads.Find(l => l.Loco == cmd.Loco && l.Source == site.Id &&
                l.Target == cmd.Target && l.Cargo == cargo && l.Wagons!.Contains(cmd.Wagon));
            if (shipment == null) return "stale";
            if (!site.Terminal)
            {
                if (site.Product != cargo || !town.Stock.TryGetValue(cargo, out var stock)) return "stale";
                if (stock >= site.Capacity) return "sourceFull";
                town.Stock[cargo] = stock + 1;
            }
            RemoveFreight(shipment, 1, cmd.Wagon);
            return null;
        }
        if (loading)
        {
            var dest = Cities.Find(t => t.Site.Id == cmd.Target);
            if (dest == null || dest == town || dest.Site.FreightTracks.Length == 0 ||
                site.Terminal && dest.Site.Terminal || !site.Terminal && site.Product != cargo ||
                !dest.Site.Terminal && (!dest.Stock.ContainsKey(cargo) || dest.Site.Product == cargo))
                return "invalid";
            var wagons = Enumerable.Range(1, Capacities.GetValueOrDefault(cmd.Loco, 4))
                .Where(n => (cmd.Wagon == 0 || cmd.Wagon == n) && !occupied.Contains(n)).Take(qty).ToArray();
            if (wagons.Length != qty) return "capacityError";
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
            if (existing < 0) Loads.Add(new(cmd.Loco, cmd.Site, cmd.Target, cargo, qty, rate, Seconds, wagons));
            else Loads[existing] = Loads[existing] with { Quantity = Loads[existing].Quantity + qty,
                Wagons = [.. Loads[existing].Wagons!, .. wagons] };
            return null;
        }
        if (cmd.Action == "unloadAll")
        {
            var deliveries = Loads.Where(l => l.Loco == cmd.Loco && l.Target == site.Id).ToArray();
            if (deliveries.Sum(l => l.Quantity) != qty) return "stale";
            // Validate every cargo before changing any stock or paying a delivery.
            foreach (var group in deliveries.GroupBy(l => l.Cargo))
                if (!site.Terminal && (group.Key == site.Product ||
                    !town.Stock.TryGetValue(group.Key, out var stock) ||
                    stock + group.Sum(l => l.Quantity) > site.Capacity)) return "stale";
            foreach (var delivery in deliveries) Deliver(town, delivery, delivery.Quantity);
            return null;
        }
        if (cmd.Action != "unload") return "invalid";
        var lot = Loads.Find(l => l.Loco == cmd.Loco && l.Target == site.Id && l.Cargo == cargo &&
            l.Source == cmd.Target && l.Quantity >= qty && (cmd.Wagon == 0 || l.Wagons!.Contains(cmd.Wagon)));
        if (lot == null || !site.Terminal && (!town.Stock.ContainsKey(cargo) ||
            site.Product == cargo || town.Stock[cargo] + qty > site.Capacity)) return "stale";
        Deliver(town, lot, qty, cmd.Wagon);
        return null;
    }

    void RemoveFreight(Freight lot, int qty, int wagon)
    {
        Loads.Remove(lot);
        if (qty < lot.Quantity) Loads.Add(lot with { Quantity = lot.Quantity - qty,
            Wagons = wagon == 0 ? lot.Wagons!.Skip(qty).ToArray() : lot.Wagons!.Where(n => n != wagon).ToArray() });
    }

    void Deliver(Town town, Freight lot, int qty, int wagon = 0)
    {
        var site = town.Site;
        var cargo = lot.Cargo;
        RemoveFreight(lot, qty, wagon);
        if (!site.Terminal)
        {
            town.Stock[cargo] += qty;
            if (town.Stock[cargo] >= site.Capacity * .3) town.Deadlines.Remove(cargo);
        }
        Record("delivery", town, cargo, qty, lot.Rate, lot.Loco);
    }
}
