using System.Text.Json;
using DCCExpressHub.Net.Web;
using Microsoft.Extensions.Logging.Abstractions;

internal static class CityTests
{
    static void Check(bool ok, string detail)
    {
        if (!ok) throw new Exception("City economy: " + detail);
    }

    public static void Run()
    {
        using var temp = new TempLayout();
        var paths = new AppPaths(temp.Root);
        const string layoutJson = """
        {"layers":[{"elements":[
          {"id":1,"type":"trackblock","name":"A"},
          {"id":2,"type":"trackblock","name":"B"},
          {"id":3,"type":"trackblock","name":"C"},
          {"id":11,"type":"industry","name":"Pápa","preset":"agricultureCity","unloadingBlocks":["A","A"]},
          {"id":12,"type":"industry","name":"Győr","preset":"industrialCity","loadingBlock":"B"},
          {"id":13,"type":"industry","name":"Port","preset":"externalTerminal","freightTracks":["C"]},
          {"id":14,"type":"industry","name":"Farm","preset":"farm"}
        ]}]}
        """;
        File.WriteAllText(Path.Combine(paths.ConfigRootPath,"layout.json"), layoutJson);
        using var doc = JsonDocument.Parse(layoutJson);
        var sites = CityGame.ReadSites(doc.RootElement);
        Check(sites.Length == 3 && sites[0].FreightTracks.Single() == 1, "saved sites and legacy filtering");
        string? Start(params CitySite[] stops)
        {
            var trial = new CityGame();
            trial.Configure(stops);
            return trial.Apply(new("start",0), [], _ => true);
        }
        Check(Start(sites[0], sites[2]) == null, "terminal with city");
        Check(Start(sites[0]) == "needSites", "missing second site");
        Check(Start(sites[0], sites[1] with { Product = sites[0].Product }) == "needProfiles", "same product");
        Check(Start(sites[0], sites[1] with { FreightTracks = [] }) == "needRoute", "disconnected");
        using var split = JsonDocument.Parse(layoutJson.Replace("\"unloadingBlocks\":[\"A\",\"A\"]",
            "\"loadingBlocks\":[\"A\"],\"unloadingBlocks\":[\"B\",\"A\"]"));
        Check(CityGame.ReadSites(split.RootElement)[0].FreightTracks.SequenceEqual(new ushort[]{1,2}), "merge old tracks");
        CityGame Game()
        {
            var g = new CityGame();
            g.Configure(sites);
            Check(g.Apply(new("start",0), [], _ => true) == null, "start");
            return g;
        }
        var game = Game();
        RuntimeBlock[] At(ushort id) => [new() { Id = id, LocoAddress = 7 }];
        var load = new CityCommand("load", 0, 11, 12, 7, "Food", 3);
        Check(game.Apply(load, At(2), _=>true) == "wrongBlock", "wrong platform");
        Check(game.Apply(load, At(1), _=>false) == "stopTrain", "moving train");
        Check(game.Apply(load, At(1), _=>true) == null, "load");
        Check(game.Apply(load, At(1), _=>true) == "capacityError", "train capacity");
        Check(game.Cities[0].Stock["Food"] == 4 && game.Incoming(12,"Food")==3, "reserved goods");
        var unload = new CityCommand("unload",0,12,11,7,"Food",2);
        Check(game.Apply(unload, At(2), _=>true) == null && game.Revenue == 1000 &&
            game.Incoming(12,"Food")==1, "partial delivery");
        Check(game.Apply(unload, At(2), _=>true) != null && game.Revenue==1000, "duplicate payout");
        Check(game.Apply(unload with { Quantity=1 }, At(2), _=>true)==null && game.Delivered==3, "final delivery");

        Check(game.Apply(new("load",0,12,11,7,"Goods",2), At(2), _=>true)==null &&
            game.Apply(new("unload",0,11,12,7,"Goods",2), At(1), _=>true)==null, "return on same tracks");
        var market = Game();
        market.Cities[1].Stock["Food"]=1;
        Check(market.Apply(load, At(1), _=>true)==null, "load before import");
        market.Advance(180);
        Check(market.Imported == 0, "premature outside purchase");
        market.Advance(1);
        Check(market.Imported == 1 && market.Lost==500 && market.Revenue==0, "only missing goods imported");
        market.Advance(179);
        Check(market.Exported == 4 && market.Lost == 2900, "external sale and rate");
        market.Advance(86400);
        Check(market.Cities.All(c => c.Stock.Values.All(v => v>=0 && v<=c.Site.Capacity)), "bounded stocks");
        Check(market.Apply(unload,At(2),_=>true)==null,"incoming space retained");
        var port = Game();
        Check(port.Apply(load with {Site=13},At(3),_=>true)==null &&
            port.Apply(unload with {Target=13},At(2),_=>true)==null && port.Revenue==700,"terminal rate");
        var pair = Game();
        pair.Configure(sites.Take(2).Select(s => s with { External=false }).ToArray());
        Check(!pair.Cities[0].Stock.ContainsKey("Fuel"), "no unavailable imports");
        pair.Status="running";
        pair.Advance(86400);
        Check(pair.Lost==0 && pair.Cities[0].Stock["Food"]>0, "no collapse or forced trade");

        var hub = new HubState();
        var layout = new LayoutRuntime(paths,hub);
        layout.SetBlock(1,"",7);
        CityEconomyRuntime Runtime() => new(paths,layout,hub,null!,NullLogger<CityEconomyRuntime>.Instance);
        var runtime = Runtime();
        JsonElement Snapshot(CityEconomyRuntime rt) => ((JsonElement)rt.Request().Body).GetProperty("game");
        var rev = Snapshot(runtime).GetProperty("revision").GetInt64();
        Check(runtime.Request(new("start",rev)).StatusCode==200,"server start");
        var request = load with { Revision=rev+1 };
        var results = Task.WhenAll(Enumerable.Range(0,2).Select(_ => Task.Run(()=>runtime.Request(request).StatusCode))).Result;
        Check(results.Order().SequenceEqual(new[]{200,409}),"two operators, one load");
        var restored=Snapshot(Runtime());
        Check(restored.GetProperty("loads").GetArrayLength()==1 &&
            restored.GetProperty("status").GetString()=="paused","reload paused with cargo");
        // Older saved games hold separate lists of block IDs. The layout is authoritative.
        var savePath = Path.Combine(paths.StateRootPath, "city-economy.json");
        var saved = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(savePath))!;
        foreach (var city in saved["cities"]!.AsArray())
        {
            var site = city!["site"]!.AsObject();
            site["loading"] = site["freightTracks"]!.DeepClone();
            site["unloading"] = new System.Text.Json.Nodes.JsonArray();
            site.Remove("freightTracks");
        }
        File.WriteAllText(savePath, saved.ToJsonString());
        var migrated = Snapshot(Runtime());
        Check(migrated.GetProperty("loads").GetArrayLength()==1 &&
            migrated.GetProperty("cities")[0].GetProperty("site").GetProperty("freightTracks")[0].GetInt32()==1,
            "old game keeps cargo and restores freight tracks from layout");
        Console.WriteLine("City economy: trade, capacity, competition, synchronization and restore PASS");
    }
}
