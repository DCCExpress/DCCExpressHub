using System.Text;
using System.Text.Json;
using DCCExpressHub.Net.Web;

static class DecoderTests
{
    public static async Task Run()
    {
        foreach (var cv in new[] { 7, 8, 65, 248, 249, 250, 251, 252, 253 })
            if (!WsHub.IsProtectedDecoderCv(cv, 145, 2)) throw new Exception($"MS480 CV{cv} unprotected");
        if (!WsHub.IsProtectedDecoderCv(8, -1, -1) || WsHub.IsProtectedDecoderCv(65, 151, 2) ||
            WsHub.IsProtectedDecoderCv(250, -1, -1) || WsHub.IsProtectedDecoderCv(249, 145, 197) ||
            WsHub.IsProtectedDecoderCv(29, 145, 2))
            throw new Exception("Decoder write guard scope failed");
        foreach (var n in new[] { -1, 0, 120, 255 })
            if (!WsHub.TryParsePomRead($"<r 12 4 {n} >", 12, 4, out var value) || value != n)
                throw new Exception("POM result lost");
        foreach (var frame in new[] { "<r 12 5 1>", "<r 13 4 1>", "<r 4 1>", "<r LOCOID 12>", "<v 12 4 1>", "<r 12 4 ?>", "<r 12 4 1 2>" })
            if (WsHub.TryParsePomRead(frame, 12, 4, out _)) throw new Exception(frame);

        using var temp = new TempLayout();
        var paths = new AppPaths(temp.Root);
        Directory.CreateDirectory(paths.ConfigRootPath);
        var api = new LocomotiveConfigApi(paths, null!, null!, null!, null!);
        async Task SaveBindings(string secondName, int status)
        {
            using var stream = new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(new[] {
                new { id = 1, name = "Kürt" }, new { id = 2, name = secondName }
            }));
            if ((await api.SaveFunctionBindingsAsync(stream, default)).StatusCode != status)
                throw new Exception($"Binding validation failed for {secondName}");
        }
        await SaveBindings("Kürt rövid", 200);
        var savedBindings = (await api.GetFunctionBindingsAsync()).Body;
        foreach (var duplicate in new[] { "Kürt", " KÜRT ", "ku\u0308rt" })
            await SaveBindings(duplicate, 400);
        if (!Equals((await api.GetFunctionBindingsAsync()).Body, savedBindings))
            throw new Exception("Rejected bindings overwrote the saved list");
        var history = new DecoderReadHistory(paths);
        const string input = """{"locoId":"one","address":12,"mode":"pom","requested":[4,5,6],"cvValues":{"4":0,"5":255}}""";
        async Task Save(string data, int status)
        {
            using var body = new MemoryStream(Encoding.UTF8.GetBytes(data));
            if ((await history.SaveAsync(body)).StatusCode != status) throw new Exception(data);
        }
        await Save(input, 200);
        await Save(input.Replace("12", "17"), 200);
        await Save(input.Replace("255", "256"), 400);
        await Save(input.Replace("[4,5,6]", "[4,6]"), 400);
        await Save(input.Replace("[4,5,6]", "[4,5,1025]"), 400);
        var loaded = await new DecoderReadHistory(paths).ListAsync("one");
        using var items = JsonDocument.Parse((string)loaded.Body);
        if (items.RootElement.GetArrayLength() != 2 ||
            items.RootElement[0].GetProperty("reading").GetProperty("cvValues").GetProperty("4").GetInt32() != 0 ||
            (string)(await history.ListAsync("two")).Body != "[]")
            throw new Exception("CV history isolation or round trip failed");
        var first = items.RootElement[0].GetProperty("id").GetString()!;
        var second = items.RootElement[1].GetProperty("id").GetString()!;
        async Task<string?> Baseline(string locoId)
        {
            using var list = JsonDocument.Parse((string)(await new DecoderReadHistory(paths).ListAsync(locoId)).Body);
            return list.RootElement.EnumerateArray().Where(x => x.GetProperty("isBaseline").GetBoolean())
                .Select(x => x.GetProperty("id").GetString()).SingleOrDefault();
        }
        await Save(input.Replace("one", "two"), 200);
        if (await Baseline("one") != null ||
            (await history.SetBaselineAsync("one", "../" + first, false)).StatusCode != 400 ||
            (await history.SetBaselineAsync("two", second, false)).StatusCode != 404 ||
            (await history.SetBaselineAsync("one", second, false)).StatusCode != 200 ||
            await Baseline("one") != second || await Baseline("two") != null)
            throw new Exception("CV baseline must belong to exactly one locomotive, regardless of DCC address");
        if ((await history.SetBaselineAsync("one", first, false)).StatusCode != 200 ||
            (await history.SetBaselineAsync("one", second, true)).StatusCode != 409 ||
            await Baseline("one") != first ||
            (await history.SetBaselineAsync("one", first, true)).StatusCode != 200 ||
            await Baseline("one") != null ||
            (await history.SetBaselineAsync("one", second, false)).StatusCode != 200)
            throw new Exception("CV baseline switch or clear failed");
        if ((await history.DeleteAsync("one", "../" + first)).StatusCode != 400 ||
            (await history.DeleteAsync("", first)).StatusCode != 400 ||
            (await history.DeleteAsync("two", first)).StatusCode != 404 ||
            (await history.DeleteAsync("one", first)).StatusCode != 200 ||
            (await history.DeleteAsync("one", first)).StatusCode != 404)
            throw new Exception("CV history delete validation failed");
        using var remaining = JsonDocument.Parse((string)(await new DecoderReadHistory(paths).ListAsync("one")).Body);
        if (remaining.RootElement.GetArrayLength() != 1 || remaining.RootElement[0].GetProperty("id").GetString() != second ||
            await Baseline("one") != second ||
            (await history.DeleteAsync("one", second)).StatusCode != 200 ||
            (await history.SetBaselineAsync("one", second, false)).StatusCode != 404 ||
            (string)(await history.ListAsync("one")).Body != "[]")
            throw new Exception("CV history delete affected other readings or did not persist");
        Console.WriteLine("Decoder POM and history: PASS (including locomotive baselines)");
    }
}
