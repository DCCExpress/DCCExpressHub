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
        var yard = Game();
        var one = load with {Quantity=1,Wagon=4};
        Check(yard.Apply(one,At(1),_=>true)==null && yard.Apply(one,At(1),_=>true)=="capacityError" &&
            yard.Apply(one with {Wagon=2},At(1),_=>true)==null,"pick free numbered wagons only");
        Check(yard.Apply(new("capacity",0,Loco:7,Quantity:3),[],_=>true)=="capacityError","preserve occupied tail");
        Check(yard.Apply(unload with {Quantity=1,Wagon=1},At(2),_=>true)=="stale" &&
            yard.Apply(unload with {Quantity=1,Wagon=2},At(2),_=>true)==null &&
            yard.Loads.Single().Wagons!.Single()==4 && yard.Revenue==500,"unload only selected wagon");
        Check(yard.Apply(load with {Quantity=2},At(1),_=>true)==null &&
            yard.Loads.Single().Wagons!.SequenceEqual(new[]{4,1,2}),"bulk fill skips occupied wagons");
        var undo = Game();
        var back = load with {Action="returnCargo",Quantity=1,Wagon=2};
        Check(undo.Apply(load,At(1),_=>true)==null &&
            undo.Apply(back,At(2),_=>true)=="wrongBlock" &&
            undo.Apply(back,At(1),_=>false)=="stopTrain" &&
            undo.Apply(back with {Target=13},At(1),_=>true)=="stale","return guards");
        Check(undo.Apply(back,At(1),_=>true)==null &&
            undo.Loads.Single().Wagons!.SequenceEqual(new[]{1,3}) && undo.Incoming(12,"Food")==2 &&
            undo.Apply(back,At(1),_=>true)=="stale" && undo.Cities[0].Stock["Food"]==5 &&
            undo.Delivered==0 && undo.Revenue==0 && undo.Log.Count==0,"undo one wagon without payment");
        undo.Cities[0].Stock["Food"]=10;
        Check(undo.Apply(back with {Wagon=3},At(1),_=>true)=="sourceFull" &&
            undo.Incoming(12,"Food")==2,"no cargo loss when warehouse full");
        Check(undo.Apply(one with {Site=13},At(3),_=>true)==null &&
            undo.Apply(back with {Site=13,Wagon=4},At(3),_=>true)==null &&
            undo.Incoming(12,"Food")==2 && undo.Revenue==0,"terminal return");
        var mixed = Game();
        Check(mixed.Apply(load with {Quantity=1},At(1),_=>true)==null &&
            mixed.Apply(load with {Site=13,Cargo="Fuel",Quantity=2},At(3),_=>true)==null &&
            mixed.Apply(load with {Target=13,Quantity=1},At(1),_=>true)==null,"mixed train");
        var all = new CityCommand("unloadAll",0,12,Loco:7,Quantity:3);
        Check(mixed.Apply(all,At(1),_=>true)=="wrongBlock" &&
            mixed.Apply(all,At(2),_=>false)=="stopTrain","bulk transfer guards");
        mixed.Cities[1].Stock["Fuel"]=10;
        Check(mixed.Apply(all,At(2),_=>true)=="stale" && mixed.Revenue==0 &&
            mixed.Loads.Count==3 && mixed.Cities[1].Stock["Food"]==4,"atomic rejection");
        mixed.Cities[1].Stock["Fuel"]=4;
        Check(mixed.Apply(all,At(2),_=>true)==null && mixed.Revenue==1480 &&
            mixed.Loads.Single().Target==13 && mixed.Delivered==3 &&
            mixed.Apply(all,At(2),_=>true)=="stale","only local deliveries paid once");
        var race = Game();
        string? Admin(CityCommand cmd) => race.Apply(cmd, [], _=>true);
        Check(Admin(new("savePlayer",0,Name:" Ervin ",Color:"#0369a1"))==null &&
            Admin(new("savePlayer",0,Name:"ervin",Color:"#dc2626"))=="duplicatePlayer" &&
            Admin(new("savePlayer",0,Name:"Péter",Color:"#dc2626"))==null &&
            Admin(new("assignPlayer",0,Loco:7,Player:99))=="invalid","validate players");
        Check(Admin(new("assignPlayer",0,Loco:7,Player:1))==null &&
            Admin(new("assignPlayer",0,Loco:8,Player:1))==null &&
            race.Apply(load,At(1),_=>true)==null && race.Scores.Count==0 &&
            Admin(new("assignPlayer",0,Loco:7,Player:2))=="loadedDriver","prevent loaded handover");
        Check(race.Apply(unload,At(2),_=>true)==null &&
            race.Apply(back with {Wagon=3},At(1),_=>true)==null &&
            race.Scores.Single()==new CityGame.Score(1,7,1000,2),"partial payment and free return");
        Check(Admin(new("assignPlayer",0,Loco:7,Player:2))==null &&
            race.Apply(load with {Site=13,Quantity=1},At(3),_=>true)==null &&
            race.Apply(all with {Quantity=1},At(2),_=>true)==null &&
            race.Scores[1]==new CityGame.Score(2,7,350,1) && race.Log[0].Player==2 &&
            race.Log[0].Loco==7 && race.Revenue==1350,"new driver keeps separate score");
        race.Advance(86400);
        Check(race.Lost>0 && race.Log.Count==80 && race.Scores.Sum(s=>s.Revenue)==1350,
            "shared losses and log rollover do not change scores");
        Check(Admin(new("reset",0))==null && race.Scores.Count==0 && race.Players.Count==2 &&
            race.Assignments[7]==2,"reset keeps roster only");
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
        saved["loads"]![0]!.AsObject().Remove("wagons");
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
            migrated.GetProperty("loads")[0].GetProperty("wagons")[2].GetInt32()==3 &&
            migrated.GetProperty("cities")[0].GetProperty("site").GetProperty("freightTracks")[0].GetInt32()==1,
            "old game keeps cargo and restores freight tracks from layout");
        var shared=Runtime();
        long Revision() => Snapshot(shared).GetProperty("revision").GetInt64();
        Check(shared.Request(new("savePlayer",Revision(),Name:"Ervin",Color:"#1d70ac")).StatusCode==200,
            "create shared player");
        var assign=new CityCommand("assignPlayer",Revision(),Loco:7,Player:1);
        Check(shared.Request(assign).StatusCode==200 && shared.Request(assign).StatusCode==409,"conflicting assignment");
        layout.SetBlock(1,"",0);
        layout.SetBlock(2,"",7);
        Check(shared.Request(new("start",Revision())).StatusCode==200 &&
            shared.Request(all with {Revision=Revision()}).StatusCode==200,"shared payout");
        var standings=Snapshot(Runtime());
        Check(standings.GetProperty("scores")[0].GetProperty("revenue").GetInt64()==1500 &&
            standings.GetProperty("assignments").GetProperty("7").GetInt32()==1 &&
            standings.GetProperty("players")[0].GetProperty("name").GetString()=="Ervin","restore standings");
        // Two trains at different platforms share the last wagon of food.
        using var station = new TempLayout();
        var stationPaths = new AppPaths(station.Root);
        File.WriteAllText(Path.Combine(stationPaths.ConfigRootPath,"layout.json"),
            layoutJson.Replace("[\"A\",\"A\"]","[\"A\",\"C\"]"));
        var state = new HubState();
        var stationLayout = new LayoutRuntime(stationPaths,state);
        stationLayout.SetBlock(1,"",7);
        stationLayout.SetBlock(3,"",8);
        var yardServer = new CityEconomyRuntime(stationPaths,stationLayout,state,null!,NullLogger<CityEconomyRuntime>.Instance);
        long YardRevision() => Snapshot(yardServer).GetProperty("revision").GetInt64();
        Check(yardServer.Request(new("start",YardRevision())).StatusCode==200,"station start");
        foreach (var address in new[]{7,8})
            Check(yardServer.Request(load with {Revision=YardRevision(),Loco=address,Target=13}).StatusCode==200,
                "each train takes three wagons from the same stock");
        var last = load with {Revision=YardRevision(), Quantity=1, Wagon=4};
        var attempts=Task.WhenAll(new[]{7,8}.Select(a=>Task.Run(()=>yardServer.Request(last with {Loco=a})))).Result;
        var winner=(JsonElement)attempts.Single(r=>r.StatusCode==200).Body;
        var loser=JsonSerializer.SerializeToElement(attempts.Single(r=>r.StatusCode==409).Body);
        Check(loser.GetProperty("error").GetString()=="stale" &&
            loser.GetProperty("snapshot").GetProperty("game").GetRawText()==winner.GetProperty("game").GetRawText() &&
            winner.GetProperty("game").GetProperty("cities")[0].GetProperty("stock").GetProperty("Food").GetInt32()==0,
            "only one train gets the last wagon and both see empty stock");
        var other = attempts[0].StatusCode==409 ? 7 : 8;
        Check(yardServer.Request(last with {Revision=YardRevision(), Loco=other}).StatusCode==409,
            "a fresh request cannot take the missing wagon either");
        CheckFailedWrites(layoutJson, load, unload);
        Console.WriteLine("City economy: trade, capacity, competition, synchronization and restore PASS");
    }

    static void CheckFailedWrites(string layoutJson, CityCommand load, CityCommand unload)
    {
        using var temp = new TempLayout();
        var paths = new AppPaths(temp.Root);
        File.WriteAllText(Path.Combine(paths.ConfigRootPath, "layout.json"), layoutJson);
        var hub = new HubState();
        var layout = new LayoutRuntime(paths, hub);
        CityEconomyRuntime Open() => new(paths, layout, hub, null!, NullLogger<CityEconomyRuntime>.Instance);
        var server = Open();
        var path = Path.Combine(paths.StateRootPath, "city-economy.json");
        JsonElement Read() => (JsonElement)server.Request().Body;
        long Revision() => Read().GetProperty("game").GetProperty("revision").GetInt64();
        void Accept(CityCommand cmd) =>
            Check(server.Request(cmd with { Revision = Revision() }).StatusCode == 200, cmd.Action);
        string State(JsonElement snapshot)
        {
            var game = System.Text.Json.Nodes.JsonNode.Parse(snapshot.GetProperty("game").GetRawText())!.AsObject();
            game.Remove("status"); // The clock pauses on a storage failure.
            game.Remove("revision"); // Reloading advances the revision.
            return game.ToJsonString();
        }
        void RejectAndRecover(CityCommand cmd)
        {
            var before = State(Read());
            var revision = Revision();
            var saved = File.ReadAllText(path);
            Directory.CreateDirectory(path + ".tmp"); // deterministic write failure on Windows and Linux
            Check(server.Request(cmd with { Revision = revision }).StatusCode == 500, "reject " + cmd.Action);
            Check(File.ReadAllText(path) == saved && Revision() == revision, "unchanged save and revision");
            var failed = Read();
            Check(failed.GetProperty("error").GetString() == "storage" &&
                failed.GetProperty("game").GetProperty("status").GetString() == "paused" &&
                State(failed) == before, "GET keeps error and original game after " + cmd.Action);
            Directory.Delete(path + ".tmp");
            Accept(new("pause"));
            Check(Read().GetProperty("error").ValueKind == JsonValueKind.Null, "successful write clears error");
            server = Open();
            Check(State(Read()) == before, "rejected command never persisted: " + cmd.Action);
            Accept(new("start"));
        }

        layout.SetBlock(1, "", 7);
        Accept(new("start"));
        RejectAndRecover(load);
        Accept(load);
        layout.SetBlock(1, "", 0);
        layout.SetBlock(2, "", 7);
        RejectAndRecover(unload);
        Accept(unload);
        RejectAndRecover(new("reset"));
        Check(Read().GetProperty("game").GetProperty("revenue").GetInt64() == 1000, "paid exactly once");
    }
}
