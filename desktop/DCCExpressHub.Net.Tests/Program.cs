using DCCExpressHub.Net.CommandCenter;
using Hub = DCCExpressHub.Net.Web;

if (Yd7010Reading.Parse(Convert.FromHexString("140084000900000009001B00B446044200080000"))
        != new Yd7010Reading(16900, 18100, 9, 27) ||
    Yd7010Reading.Parse(new byte[20]) != null || Yd7010Reading.Parse([4,0,133,0]) != null ||
    StationProfile.Resolve("yd7010", "loconet") != "yd7010" ||
    StationProfile.Resolve("yd7010", "z21") != "z21" || StationProfile.Protocol("yamorc7010") != "yamorc7010")
    throw new Exception("Station profile or YD7010 telemetry regression");
TrackSurveyTests.Run();
await ArrivalTests.SurveyRuns();
if (args is ["--survey"]) return;

static void Expect(string frame, ushort expectedId, bool expectedThrown)
{
    if (!DccExTurnoutFeedbackParser.TryParse(frame, out var id, out var thrown) ||
        id != expectedId || thrown != expectedThrown)
        throw new Exception($"Expected turnout {expectedId} {(expectedThrown ? "T" : "C")} for: {frame}");
}

static void Ignore(string frame)
{
    if (DccExTurnoutFeedbackParser.TryParse(frame, out _, out _))
        throw new Exception($"Must not interpret as turnout state: {frame}");
}

Expect("<H 1 1>", 1, true);
Expect("<H 1 0>", 1, false);
Expect("<H 32767 1>", 32767, true);
Expect("<jT 1 T \"Siding\">", 1, true);
Expect("<jT 1 C \"Siding\">", 1, false);
Expect("<jT 32767 C \"\">", 32767, false);
Ignore("<jT>");                      // empty ID list
Ignore("<jT 1 2 3>");               // ID list is NOT position feedback
Ignore("<jT 1 X>");                 // unknown/missing turnout
Ignore("<H 1 2>");                  // invalid state
Ignore("<H 0 1>");                  // invalid configured ID
Ignore("<H 32768 0>");              // out of range
Ignore("<a 1 1>");                  // DCC accessory command
Ignore("<l 1 2 3 4>");              // locomotive feedback
Console.WriteLine("DCC-EX native turnout parser regression: PASS");
SpeedStepTests.Run();
await PiShutdownTests.Run();
await StationShuttleTests.Run();
await DecoderTests.Run();
await LocoNetPomTests.Run();
await FlowTests.Run();
PrecisionBrakingTests.Run();
await WagonTests.Run();
await ThrottlePriorityTests.Run();

using (var yard = new TempLayout())
using (var restored = new TempLayout())
{
    var paths = new Hub.AppPaths(yard.Root);
    var store = new Hub.ShuntingStore();
    var puzzle = System.Text.Json.JsonSerializer.Deserialize<System.Text.Json.JsonElement>(
        """{"loco":12,"tracks":[1,2,3,4],"rows":[[1],[2],[3]],"train":[],"target":[3,2,1],"moves":7,"pulls":2}""");
    var initial = new Hub.ShuntingStore.State("", true, puzzle);
    var result = store.Request(paths, initial);
    Check(result.StatusCode == 200, "Save puzzle");
    Check(store.Request(paths, initial).StatusCode == 409, "Reject stale puzzle");
    Check(store.Request(paths, initial with { Puzzle = default }).StatusCode == 400, "Reject empty puzzle");
    Hub.WorkspaceBackupService.Stage(restored.Root, Hub.WorkspaceBackupService.Export(yard.Root));
    Check(Hub.WorkspaceBackupService.ApplyPendingOnStartup(restored.Root), "Restore puzzle workspace");
    var reloaded = new Hub.ShuntingStore().Request(new Hub.AppPaths(restored.Root));
    Check(System.Text.Json.JsonSerializer.Serialize(result.Body) ==
          System.Text.Json.JsonSerializer.Serialize(reloaded.Body), "Preserve complete puzzle across restore");
    Console.WriteLine("Shunting workspace and restore: PASS");
}

using (var workspace = new TempLayout())
{
    var paths = new Hub.AppPaths(workspace.Root);
    var bundled = Path.Combine(Directory.CreateDirectory(Path.Combine(paths.WebRootPath, "images")).FullName, "szergej.png");
    var uploaded = Path.Combine(Directory.CreateDirectory(Path.Combine(paths.DataRootPath, "images")).FullName, "szergej.png");
    File.WriteAllText(bundled, "retro");
    using var server = new Hub.WatsonWebServerService(null!, paths, null!, null!);
    var resolve = typeof(Hub.WatsonWebServerService).GetMethod("ResolvePublicFile",
        System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!;
    string? Image(string path) => (string?)resolve.Invoke(server, [path]);
    Check(Image("/images/szergej.png") == bundled, "Use the bundled fallback for an empty workspace");
    File.WriteAllText(uploaded, "orange");
    Check(Image("/images/szergej.png") == uploaded, "Workspace image overrides the bundled namesake");
    Check(Image("/images/%2e%2e/config/layout.json") == null, "Reject image traversal");
    Console.WriteLine("Locomotive image precedence: PASS");
}

using (var signals = new TempLayout())
{
    var config = Path.Combine(signals.Root, "data", "config");
    File.WriteAllText(Path.Combine(config, "layout.json"),
        """{"layers":[{"elements":[{"id":1,"type":"tracksignal","address":9}]}]}""");
    File.WriteAllText(Path.Combine(config, "signal-logic.ndjson"), """
        {"kind":"meta","enabled":true}
        {"kind":"signal","address":9,"mode":"extended","default":0,"rules":[{"value":1,"conditions":[["sensor",101,0]]}]}
        """);
    var paths = new DCCExpressHub.Net.Web.AppPaths(signals.Root);
    var layout = new DCCExpressHub.Net.Web.LayoutRuntime(paths);
    var station = System.Reflection.DispatchProxy.Create<ICommandCenter, SignalStation>();
    var sent = ((SignalStation)station).Values;
    var engine = new DCCExpressHub.Net.Web.SignalAutomationEngine(station, layout, paths);
    await engine.EvaluateAsync();
    await engine.ResyncAsync(() => false);
    Check(sent.SequenceEqual(new[] { 0 }), "No duplicate or stale power-cycle signal");
    await engine.ResyncAsync(() => true);
    await engine.EvaluateAsync();
    Check(sent.SequenceEqual(new[] { 0, 0 }), "Power ON restores unchanged signal exactly once");
}



// Cancellation and repeated emergency unlock must never grant stale authority.
var switchMan = new DCCExpressHub.Net.Web.SwitchManManager();
using (var cancelled = new CancellationTokenSource())
{
    cancelled.Cancel();
    try
    {
        await switchMan.AcquireAsync(new ushort[] { 20 }, "cancelled", "test", 0, cancelled.Token);
        throw new Exception("Cancelled acquisition unexpectedly succeeded");
    }
    catch (OperationCanceledException) { }
    Check(switchMan.Snapshot().Length == 0, "Cancelled request leaves no locks");
}
Check((await switchMan.AcquireAsync(new ushort[] { 20 }, "old-owner", "test", 0, default)).Ok,
    "Initial owner acquired lock");
switchMan.ForceReleaseAll();
switchMan.ForceReleaseAll();
Check(!(await switchMan.AcquireAsync(new ushort[] { 20 }, "old-owner", "test", 0, default)).Ok,
    "Repeated force-release preserves revoked owners");
Check((await switchMan.AcquireAsync(new ushort[] { 20 }, "new-owner", "test", 0, default)).Ok,
    "New execution may acquire released locks");
Console.WriteLine("SwitchMan cancellation and revocation regression: PASS");

// Real backend layout/runtime integration (not a mock). A native <T id>
// must NEVER read/write the Basic accessory map with the same numeric ID.
using var temp = new TempLayout();
var runtime = new DCCExpressHub.Net.Web.LayoutRuntime(new DCCExpressHub.Net.Web.AppPaths(temp.Root));
Check(runtime.DccExTurnoutIds().SequenceEqual(new ushort[] { 7, 3001 }),
    "Native turnout IDs are discovered from saved topology");
Check(!runtime.TryGetTurnoutClosed(7, out _), "Native state starts UNKNOWN");
bool Confirmed(int address, string mode) => runtime.RuntimeSnapshot()
    .Where(row => row.Type == "turnoutChanged")
    .Select(row => System.Text.Json.JsonSerializer.SerializeToElement(row.Data))
    .Single(row => row.GetProperty("address").GetInt32() == address &&
        row.GetProperty("outputMode").GetString() == mode)
    .GetProperty("confirmed").GetBoolean();
Check(!Confirmed(7, "dccex-turnout") && !Confirmed(7, "accessory") &&
    !Confirmed(9, "extended") && !Confirmed(10, "vpin"), "No initial drawing authorizes lock-only");
runtime.RestoreTurnoutDisplayStates(new Dictionary<ushort, bool> { [7] = true },
    new Dictionary<ushort, byte> { [9] = 1 });
runtime.SetVPin(10, true, restored: true);
Check(!Confirmed(7, "accessory") && !Confirmed(9, "extended") && !Confirmed(10, "vpin"),
    "Restored drawings and saved VPIN are unconfirmed");
Check(runtime.SetAccessory(7, false) && Confirmed(7, "accessory") && !Confirmed(7, "dccex-turnout"),
    "Feedback matching a default confirms just that protocol");
Check(runtime.SetAccessory(7, true), "Basic DCC feedback on shared numeric address");
Check(!runtime.TryGetTurnoutClosed(7, out _),
    "Basic feedback must not make native turnout known");
Check(runtime.SetDccExTurnoutState(7, true), "Native turnout feedback accepted");
Check(runtime.TryGetTurnoutClosed(7, out var nativeClosed) && !nativeClosed,
    "T=thrown uses native state, not Basic accessory state");
Check(runtime.SetDccExTurnoutState(3001, false), "High native turnout ID accepted");
Check(runtime.TryGetTurnoutClosed(3001, out var highClosed) && highClosed,
    "High native turnout state resolves correctly");
Check(runtime.SetSignal(9, 2), "Extended accessory remains operational");
Check(runtime.SetVPin(10, true), "Legacy Vpin remains operational");
Check(Confirmed(7, "dccex-turnout") && Confirmed(10, "vpin") && !Confirmed(9, "extended"),
    "An unmapped extended aspect cannot confirm a position");
Check(runtime.SetSignal(9, 0) && Confirmed(9, "extended") && runtime.SetSignal(9, 2),
    "A valid extended aspect confirms the motor");
Check(runtime.TryGetBasicAccessoryState(7, out var basicActive) && basicActive,
    "Native turnout command does not override same-numbered Basic output");
var rows = runtime.RuntimeSnapshot()
    .Where(row => row.Type == "turnoutChanged")
    .Select(row => System.Text.Json.JsonDocument.Parse(
        System.Text.Json.JsonSerializer.Serialize(row.Data)).RootElement.Clone())
    .Where(row => row.GetProperty("address").GetInt32() == 7)
    .ToArray();
var nativeRow = rows.Single(row => row.GetProperty("outputMode").GetString() == "dccex-turnout");
var basicRow = rows.Single(row => row.GetProperty("outputMode").GetString() == "accessory");
Check(nativeRow.GetProperty("logicalClosed").GetBoolean() == false, "Native canvas state derived independently");
Check(basicRow.GetProperty("logicalClosed").GetBoolean() == true, "Basic canvas state derived independently");
Check(runtime.Rebuild(), "Layout can rebuild without losing known native state");
Check(runtime.TryGetTurnoutClosed(7, out nativeClosed) && !nativeClosed,
    "Native state survives an edit of unchanged bindings");
runtime.InvalidateDccExTurnoutStates();
Check(!runtime.TryGetTurnoutClosed(7, out _), "Reconnect invalidates stale native state");
Check(runtime.TryGetBasicAccessoryState(7, out basicActive) && basicActive,
    "Reconnect does not clear legacy Basic accessory state");
Check(runtime.TryGetExtendedAccessoryState(9, out var aspect) && aspect == 2,
    "Reconnect does not clear Extended accessory state");
Check(runtime.TryGetVPinState(10, out var vpinActive) && vpinActive,
    "Reconnect does not clear Vpin output state");
var invalidated = new List<System.Text.Json.JsonElement>();
runtime.Changed += (type, data) =>
{
    if (type == "turnoutChanged") invalidated.Add(System.Text.Json.JsonSerializer.SerializeToElement(data));
};
runtime.InvalidateTurnoutFeedback();
Check(!Confirmed(7, "accessory") && !Confirmed(10, "vpin") &&
    invalidated.Count >= 3 && invalidated.All(row => !row.GetProperty("confirmed").GetBoolean()),
    "Disconnect clears confirmations in both events and snapshots");
Console.WriteLine("DCC-EX native turnout runtime isolation: PASS");

// Reproduce the reported Console path: <T 20 0> -> <H 20 0> while
// the current editor has not saved any turnout in layout.json.
var unsavedRoot = Path.Combine(Path.GetTempPath(), "dcc-ex-unsaved-" + Guid.NewGuid().ToString("N"));
try
{
    Directory.CreateDirectory(unsavedRoot);
    var live = new DCCExpressHub.Net.Web.LayoutRuntime(new DCCExpressHub.Net.Web.AppPaths(unsavedRoot));
    var events = new List<System.Text.Json.JsonElement>();
    live.Changed += (type, data) =>
    {
        if (type == "turnoutChanged")
            events.Add(System.Text.Json.JsonSerializer.SerializeToElement(data));
    };
    Check(DccExTurnoutFeedbackParser.TryParse("<H 20 0>", out var id, out var state),
        "Real <H 20 0> feedback parses");
    Check(live.SetDccExTurnoutState(id, state, fromFeedback: true),
        "Native <H> accepted without a saved turnout binding");
    Check(events.Count == 1, "One canvas turnoutChanged event published from <H>");
    Check(events[0].GetProperty("address").GetInt32() == 20 &&
        !events[0].GetProperty("closed").GetBoolean() &&
        events[0].GetProperty("outputMode").GetString() == "dccex-turnout",
        "Canvas event uses physical H state and native output mode");
    Check(live.DccExTurnoutIds().Length == 0,
        "Unsaved turnout is not falsely registered as configured layout");
    Check(live.RuntimeSnapshot().Any(item =>
        item.Type == "turnoutChanged" &&
        System.Text.Json.JsonSerializer.SerializeToElement(item.Data)
            .GetProperty("address").GetInt32() == 20),
        "Late-opening canvas receives native feedback via runtime snapshot");
    Check(live.SetDccExTurnoutState(20, false, fromFeedback: true) && events.Count == 2,
        "Repeated same-state H feedback still refreshes an open canvas");
    Check(live.Rebuild(), "Unsaved native state survives layout rebuild without config");
    Check(live.RuntimeSnapshot().Any(item =>
        item.Type == "turnoutChanged" &&
        System.Text.Json.JsonSerializer.SerializeToElement(item.Data)
            .GetProperty("address").GetInt32() == 20),
        "Rebuild does not discard native H feedback");

    var cfg = Path.Combine(unsavedRoot, "data", "config");
    Directory.CreateDirectory(cfg);
    File.WriteAllText(Path.Combine(cfg, "layout.json"), """
        {"layers":[{"elements":[
          {"id":1,"type":"trackturnoutleft","turnoutAddress":20,
           "outputMode":"dccex-turnout","turnoutClosedValue":false}
        ]}]}
        """);
    Check(live.Rebuild(), "Saving previously unsaved native turnout rebuilds layout");
    Check(live.TryGetTurnoutClosed(20, out var logical) && logical,
        "Saved turnout immediately adopts previously reported <H 20 0> state");
    Check(live.SetDccExTurnoutState(20, true, fromFeedback: true),
        "Changing H state updates saved runtime turnout");
    Check(live.TryGetTurnoutClosed(20, out logical) && !logical,
        "Native H 20 1 switches corresponding logical turnout state");
    live.InvalidateDccExTurnoutStates();
    Check(!live.TryGetTurnoutClosed(20, out _),
        "Native H state invalidates on disconnect");
    Console.WriteLine("DCC-EX unsaved H feedback and canvas propagation: PASS");
}
finally
{
    try { Directory.Delete(unsavedRoot, recursive: true); } catch { /* best effort */ }
}

CityTests.Run();
await ShuttleTests.Run();
await ArrivalTests.Run();

static void Check(bool actual, string message)
{
    if (!actual) throw new Exception(message);
}

public class SignalStation : System.Reflection.DispatchProxy
{
    public List<int> Values { get; } = [];
    protected override object? Invoke(System.Reflection.MethodInfo? method, object?[]? args)
    {
        if (method?.Name != "SetSignalAspectAsync") throw new NotSupportedException(method?.Name);
        Values.Add(Convert.ToInt32(args![1]));
        return Task.FromResult(true);
    }
}

sealed class TempLayout : IDisposable
{
    public string Root { get; } = Path.Combine(Path.GetTempPath(), "dcc-ex-turnout-" + Guid.NewGuid().ToString("N"));
    public TempLayout()
    {
        var config = Path.Combine(Root, "data", "config");
        Directory.CreateDirectory(config);
        File.WriteAllText(Path.Combine(config, "layout.json"), """
        {
          "layers": [{
            "elements": [
              {"id":1,"type":"trackturnoutleft","turnoutAddress":7,"outputMode":"dccex-turnout","turnoutClosedValue":false},
              {"id":2,"type":"trackturnoutleft","turnoutAddress":7,"outputMode":"accessory","turnoutClosedValue":true},
              {"id":3,"type":"trackturnoutleft","turnoutAddress":3001,"outputMode":"dccex-turnout","turnoutClosedValue":false},
              {"id":4,"type":"trackturnoutleft","turnoutAddress":9,"outputMode":"extended","turnoutClosedValue":false},
              {"id":5,"type":"trackturnoutleft","turnoutAddress":10,"outputMode":"vpin","turnoutClosedValue":false}
            ]
          }]
        }
        """);
    }
    public void Dispose()
    {
        try { Directory.Delete(Root, recursive: true); } catch { /* best effort */ }
    }
}
