using DCCExpressHub.Net.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

static class WagonTests
{
    static void Check(bool success, string message)
    {
        if (!success) throw new Exception(message);
    }

    public static async Task Run()
    {
        using var temp = new TempLayout();
        var paths = new AppPaths(temp.Root);
        var path = Path.Combine(paths.ConfigRootPath, "locos.json");
        var loco = """{"id":"br","address":3,"length":539,"locomotiveLengthMm":115,"wagonsLengthMm":424,"wagonIds":["a","b"]}""";
        var train = JsonNode.Parse("[" + loco + "]")!.AsArray();
        var a = new Wagon("a", "MÁV Bc", "Tillig 16418", "passenger", 204, "/images/mav-bc-16418.png", "Ágy", "SZ01");
        var b = new Wagon("b", "AByee", "Tillig 12605", "passenger", 220, "", "", "SZ02");
        var catalog = new WagonCatalog("", [a, b]);
        var file = Path.Combine(paths.ConfigRootPath, "wagons.json");
        var old = JsonSerializer.SerializeToNode(catalog, JsonSerializerOptions.Web)!;
        old["items"]![0]!.AsObject().Remove("code");
        old["items"]![1]!["code"] = "sz01";
        File.WriteAllText(file, old.ToJsonString());
        var upgraded = await WagonCatalog.ReadAsync(file, default);
        Check(upgraded.Items[0] == (a with { Code = "SZ02" }) && upgraded.Items[1].Code == "sz01" &&
            File.ReadAllText(file) == old.ToJsonString(), "Legacy wagon codes must be unique without mutating files on read");
        Check(!new WagonCatalog("", [a, b with { Code = "sz01" }]).Valid() &&
            !new WagonCatalog("", [a with { Code = " " }]).Valid(), "Reject duplicate and empty codes");
        Check(new WagonCatalog("", [a, a with { Id = "b", Code = "SZ02" }]).Matches(train) == false,
            "Same name and article do not override the length check");
        Check(new WagonCatalog("", [a with { Code = "ABC" }, b]).Matches(train), "Renaming a code must keep the coupling");
        Check(catalog.Valid() && catalog.Matches(train), "Matching consist");
        var unmeasured = new WagonCatalog("", [a with { LengthMm = null }, b]);
        Check(unmeasured.Valid() && !unmeasured.Matches(train), "Unmeasured stock may be saved but cannot be coupled");
        Check(!new WagonCatalog("", [a, a]).Valid() && !new WagonCatalog("", [a with { LengthMm = 0 }]).Valid(), "Reject invalid wagons");
        Check(!catalog.Matches(JsonNode.Parse("[" + loco + "," + loco + "]")!.AsArray()), "No double assignment");
        Check(!catalog.Matches(JsonNode.Parse("[" + loco.Replace("539","540") + "]")!.AsArray()), "Stale geometry");
        Check(catalog.Matches(JsonNode.Parse("""[{"address":7,"wagonsLengthMm":120}]""")!.AsArray()), "Manual length still works");
        LocoCounterRuntime.WagonReading reading;
        using (var counters = new LocoCounterRuntime(paths))
        {
            var api = new LocomotiveConfigApi(paths, counters, null!, new LocoStorageCoordinator(), null!);
            Task<HubApiResponse> Save(WagonCatalog input) => api.SaveWagonsAsync(
                new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(input, JsonSerializerOptions.Web)), default);
            Check((await Save(catalog with { Items = [a, b with { Code = "sz01" }] })).StatusCode == 400,
                "API must reject duplicate codes");
            Check((await Save(catalog)).StatusCode == 200 && (await Save(catalog)).StatusCode == 409, "Concurrent editing");
            var stored = await WagonCatalog.ReadAsync(Path.Combine(paths.ConfigRootPath,"wagons.json"), default);
            Check(stored.Items.SequenceEqual(catalog.Items), "Round-trip wagon data");
            File.WriteAllText(path, train.ToJsonString());
            Check((await Save(stored with { Items = [a] })).StatusCode == 409 &&
                (await Save(stored with { Items = [a with { LengthMm = null }, b] })).StatusCode == 409 &&
                (await Save(stored with { Items = [a with {LengthMm = 205}, b] })).StatusCode == 409, "Detach before resize/delete");
            counters.ReloadConfiguration();
            counters.UpdateLoco(new(3,50,true,0));
            Check(counters.WagonSnapshot().Length == 0, "No track power");
            counters.SetTrackPower(true);
            await Task.Delay(45);
            counters.UpdateLoco(new(3,0,true,0));
            reading = counters.WagonSnapshot().Single(x => x.Id == "a");
            Check(reading.TotalHours > 0 && Math.Abs(reading.TotalHours * 60 - reading.TotalKm) < 1e-8 &&
                counters.WagonSnapshot().Single(x => x.Id == "b").TotalKm == reading.TotalKm, "Count both in motion");
            counters.SetSoloTrial(3);
            counters.UpdateLoco(new(3,50,true,0));
            await Task.Delay(45);
            counters.UpdateLoco(new(3,0,true,0));
            counters.SetSoloTrial(null);
            Check(counters.WagonSnapshot().Single(x => x.Id == "a") == reading, "Solo braking leaves wagons at rest");
            File.WriteAllText(path, """[{"address":3,"wagonIds":["b"]}]""");
            counters.ReloadConfiguration();
            counters.UpdateLoco(new(3,25,false,0));
            await Task.Delay(45);
            counters.SetTrackPower(false);
            Check(counters.WagonSnapshot().Single(x => x.Id == "a") == reading &&
                counters.WagonSnapshot().Single(x => x.Id == "b").TotalKm > reading.TotalKm, "Detached wagon must not accrue");
            Check(await counters.SaveAsync(), "Save totals");
        }
        using var again = new LocoCounterRuntime(paths);
        Check(again.WagonSnapshot().Single(x => x.Id == "a") == reading, "Restore after restart");
    }
}
