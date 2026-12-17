using System.Text;
using System.Text.Json;
using DCCExpressHub.Net.Web;

static class DecoderTests
{
    public static async Task Run()
    {
        foreach (var n in new[] { -1, 0, 120, 255 })
            if (!WsHub.TryParsePomRead($"<r 12 4 {n} >", 12, 4, out var value) || value != n)
                throw new Exception("POM result lost");
        foreach (var frame in new[] { "<r 12 5 1>", "<r 13 4 1>", "<r 4 1>", "<r LOCOID 12>", "<v 12 4 1>", "<r 12 4 ?>", "<r 12 4 1 2>" })
            if (WsHub.TryParsePomRead(frame, 12, 4, out _)) throw new Exception(frame);

        using var temp = new TempLayout();
        var paths = new AppPaths(temp.Root);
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
        Console.WriteLine("Decoder POM and history: PASS");
    }
}
