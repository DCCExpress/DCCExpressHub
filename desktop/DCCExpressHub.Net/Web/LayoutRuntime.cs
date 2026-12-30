using System.Text.Json;

namespace DCCExpressHub.Net.Web;

public enum RuntimeAccessoryKind { Turnout, Signal, Accessory, VPin }

// Scripts and Flow filters interpret the same saved signal images.
internal sealed record SignalStateDef(string Label, int Aspect, bool[] BasicOutputs)
{
    internal static SignalStateDef[] Read(JsonElement output, int outputCount)
    {
        var states = new List<SignalStateDef>();
        if (output.ValueKind == JsonValueKind.Object &&
            output.TryGetProperty("states", out var rows) && rows.ValueKind == JsonValueKind.Array)
        {
            foreach (var row in rows.EnumerateArray())
            {
                if (row.ValueKind != JsonValueKind.Object ||
                    !row.TryGetProperty("label", out var name) || name.ValueKind != JsonValueKind.String ||
                    name.GetString()?.Trim() is not { Length: > 0 } label) continue;

                var aspect = row.TryGetProperty("aspect", out var raw) && raw.ValueKind == JsonValueKind.Number &&
                    raw.TryGetInt32(out var number) ? Math.Clamp(number, 0, 255) : 0;
                var outputs = new bool[outputCount];
                if (row.TryGetProperty("dccOutputs", out var bits) && bits.ValueKind == JsonValueKind.Array)
                {
                    var i = 0;
                    foreach (var item in bits.EnumerateArray())
                    {
                        if (i == outputs.Length) break;
                        outputs[i++] = item.ValueKind == JsonValueKind.String && item.GetString() == "G";
                    }
                }
                states.Add(new(label, aspect, outputs));
            }
        }
        return states.Count > 0 ? states.ToArray() :
            [new("Red", 0, [true]), new("Green", 16, [false])];
    }

    internal int Value(bool extended)
    {
        if (extended) return Aspect;
        var bits = 0;
        for (var i = 0; i < BasicOutputs.Length; i++)
            if (BasicOutputs[i]) bits |= 1 << i;
        return bits;
    }
}

// IMPORTANT: RuntimeAccessory is topology/binding metadata only.
// Authoritative physical state lives in address-keyed maps in LayoutRuntime.
public sealed class RuntimeAccessory
{
    public ushort Id { get; set; }
    public RuntimeAccessoryKind Kind { get; set; }
    public ushort Address { get; set; }
    public byte Channel { get; set; }

    // Turnout binding metadata.
    public bool ClosedValue { get; set; }
    public bool TurnoutExtended { get; set; }
    public bool TurnoutVPin { get; set; }
    public bool TurnoutDccExId { get; set; }
    public int TurnoutClosedAspect { get; set; } = 0;
    public int TurnoutOpenedAspect { get; set; } = 1;

    // Signal binding metadata.
    public bool SignalExtended { get; set; } = true;
    public bool SignalVPin { get; set; }
    public byte SignalOutputCount { get; set; } = 1;
    internal SignalStateDef[] SignalStates { get; init; } = [];
}

// Layout reference only. Sensor state is authoritative in _sensorStates and
// is learned from DCC-EX Q/q feedback, independently from layout membership.
public sealed class RuntimeSensor
{
    public ushort Id { get; set; }
    public ushort Address { get; set; }
}

internal sealed record ArrivalReservation(string Marker, ushort Source, bool Reversed);

public sealed class RuntimeBlock
{
    public const string TargetLocoPrefix = "__dcc_target_loco__:";

    public ushort Id { get; set; }
    public string Name { get; set; } = "";
    public ushort SensorAddress { get; set; }
    // RailCom uses SensorAddress; no separate address or runtime occupancy authority.
    public bool RailCom { get; set; }
    public string LocoId { get; set; } = "";
    public ushort LocoAddress { get; set; }

    internal ArrivalReservation? Arrival { get; set; }
    internal ushort TrailingLoco { get; set; }

    public bool TargetOnly =>
        LocoAddress == 0 &&
        LocoId.StartsWith(TargetLocoPrefix, StringComparison.Ordinal);

    public ushort TargetLocoAddress
    {
        get
        {
            if (!TargetOnly)
                return 0;

            var raw =
                LocoId.AsSpan(
                    TargetLocoPrefix.Length);

            var separator =
                raw.IndexOf(':');

            if (separator >= 0)
                raw =
                    raw[..separator];

            return ushort.TryParse(
                    raw,
                    out var address) &&
                address is >= 1 and <= 10239
                    ? address
                    : (ushort)0;
        }
    }

    public bool Occupied =>
        LocoAddress > 0 ||
        (LocoId.Length > 0 && !TargetOnly);

    public bool HasRuntimeState => Occupied || TargetOnly;
}

public sealed record RuntimeSnapshotItem(string Type, object Data);

public sealed partial class LayoutRuntime
{
    internal HubState State { get; }
    object _gate => State.PositionGate;
    readonly AppPaths _env;

    // Semantic/layout bindings. These never own authoritative physical state.
    List<RuntimeAccessory> _accessories = [];
    List<RuntimeSensor> _sensors = [];
    List<RuntimeBlock> _blocks = [];

    // Authoritative physical runtime state.
    // Sensors are NOT reconciled to the layout. They come from <Q> / Q/q.
    readonly Dictionary<ushort, bool> _sensorStates = new();
    // Monotonic ON-edge generations. Point detection must not miss short pulses
    // or treat an ON input left over from a previous route as a new arrival.
    readonly Dictionary<ushort, long> _sensorOnGenerations = new();
    long _sensorOnSequence;
    // Diagnostic only. Match the trial's raw OFF → ON timing, before the
    // occupancy release delay. A new ON cancels a transient source dropout.
    internal sealed class BrakeEdge(ushort source)
    {
        internal readonly TaskCompletionSource<long> Arrival = new(TaskCreationOptions.RunContinuationsAsynchronously);
        internal ushort Source => source;
        internal long? Departure;

        internal double? Speed(double? distanceMm, long arrival)
        {
            if (distanceMm is not > 0 || Departure is not long start || arrival <= start) return null;
            var elapsed = System.Diagnostics.Stopwatch.GetElapsedTime(start, arrival).TotalSeconds;
            var speed = PrecisionBrakingProfile.TrialSpeed(distanceMm.Value, elapsed);
            return speed > 0 ? speed : null;
        }
    }

    readonly Dictionary<ushort, BrakeEdge> _brakeEdges = new();

    void ObserveBrakeSource(ushort address, long? timestamp)
    {
        foreach (var edge in _brakeEdges.Values)
            if (edge.Source == address && !edge.Arrival.Task.IsCompleted)
                edge.Departure = timestamp;
    }

    internal bool ArmBrake(ushort address, BrakeEdge edge)
    {
        lock (_gate)
            return _sensorStates.TryGetValue(address, out var occupied) && !occupied &&
                _brakeEdges.TryAdd(address, edge);
    }

    internal void DisarmBrake(ushort address, BrakeEdge edge)
    {
        lock (_gate)
            if (_brakeEdges.GetValueOrDefault(address) == edge) _brakeEdges.Remove(address);
    }

    public long SensorOnGeneration(ushort address)
    {
        lock (_gate)
            return _sensorOnGenerations.TryGetValue(address, out var value)
                ? value : 0;
    }
    // OFF must remain stable for 250 ms; ON is processed immediately.
    int _sensorOffDelayMs = 250;
    int _turnoutCommandIntervalMs = 150;
    int _turnoutSettlingTimeMs = 100;
    readonly string _sensorSettingsPath;
    public int SensorOffDelayMs { get { lock (_gate) return _sensorOffDelayMs; } }
    public int TurnoutCommandIntervalMs { get { lock (_gate) return _turnoutCommandIntervalMs; } }
    public int TurnoutSettlingTimeMs { get { lock (_gate) return _turnoutSettlingTimeMs; } }

    public bool SaveTimingSettings(int sensorOffMs, int turnoutIntervalMs, int turnoutSettlingMs)
    {
        if (sensorOffMs is < 100 or > 1000 ||
            turnoutIntervalMs is < 0 or > 5000 ||
            turnoutSettlingMs is < 0 or > 30000)
            return false;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_sensorSettingsPath)!);
            var json = JsonSerializer.Serialize(new {
                sensorOffDelayMs = sensorOffMs,
                turnoutCommandIntervalMs = turnoutIntervalMs,
                turnoutSettlingTimeMs = turnoutSettlingMs
            });
            var tmp = _sensorSettingsPath + ".tmp";
            File.WriteAllText(tmp, json);
            File.Move(tmp, _sensorSettingsPath, true);
            lock (_gate)
            {
                _sensorOffDelayMs = sensorOffMs;
                _turnoutCommandIntervalMs = turnoutIntervalMs;
                _turnoutSettlingTimeMs = turnoutSettlingMs;
            }
            return true;
        }
        catch { return false; }
    }

    public bool SaveSensorOffDelayMs(int milliseconds) =>
        SaveTimingSettings(milliseconds, TurnoutCommandIntervalMs, TurnoutSettlingTimeMs);
    readonly Dictionary<ushort, CancellationTokenSource> _pendingSensorOff = new();

    // Basic/extended endpoints ARE reconciled to the current layout topology.
    Dictionary<ushort, bool> _basicAccessoryStates = new();
    Dictionary<ushort, byte> _extendedAccessoryStates = new();

    // Kept for existing VPIN turnout/output support. VPIN is HAL state rather
    // than DCC accessory state, so it is intentionally outside Basic/Extended.
    Dictionary<ushort, bool> _vpinStates = new();

    // DCC-EX native <T id> is a separate namespace from DCC accessories.
    // Only received <H id state> / <jT id C|T> or successful local commands
    // populate this cache. Unknown state is represented by a missing key.
    readonly Dictionary<ushort, bool> _dccExTurnoutStates = new();

    // The other output maps contain topology defaults even before the first
    // command or feedback. Only live values qualify for SwitchMan lock-only.
    readonly HashSet<(ushort Address, string Mode)> _liveOutputs = new();

    // Startup-only canvas hints from the previous session. These are NEVER
    // returned by TryGetTurnoutClosed or the authoritative physical snapshot.
    readonly Dictionary<(ushort Address, string Mode), bool>
        _restoredTurnoutDisplayStates = new();

    public event Action<string, object>? Changed;
    // Safety runs after normal consumers, including TrainTracking, process the sensor change.
    public event Action? SensorTransitionProcessed;
    // Raised for a new reed ON edge on an unreserved block or on an
    // ambiguous block-sensor address. Non-block point sensors are excluded.
    public event Action<ushort>? UnexpectedReedSensorOn;

    public int AccessoryCount
    {
        get
        {
            lock (_gate)
                return _basicAccessoryStates.Count + _extendedAccessoryStates.Count;
        }
    }

    public int SensorCount
    {
        get
        {
            lock (_gate)
                return _sensorStates.Count;
        }
    }

    public int BlockCount
    {
        get
        {
            lock (_gate)
                return _blocks.Count;
        }
    }

    // Alpha10: point detectors are pulses; their OFF state is not block vacancy.
    // The backend owns this mode so Dispatcher and Movement use one authority.
    public bool ReedDetectionMode
    {
        get
        {
            try
            {
                var path = Path.Combine(_env.ConfigRootPath, "automation-detection.json");
                if (!File.Exists(path)) return false;
                using var json = JsonDocument.Parse(File.ReadAllText(path));
                return json.RootElement.TryGetProperty("detectionMode", out var mode) &&
                       mode.ValueKind == JsonValueKind.String &&
                       mode.GetString() == "reed";
            }
            catch (Exception) { return false; }
        }
    }

    public bool PrecisionEnabled
    {
        get
        {
            var path = Path.Combine(_env.ConfigRootPath, "automation-detection.json");
            if (!File.Exists(path)) return false;
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            return doc.RootElement.TryGetProperty("usePrecisionBraking", out var flag) && flag.GetBoolean();
        }
    }

    public bool SaveDetectionMode(string mode, bool usePrecisionBraking = false)
    {
        if (mode is not ("occupancy" or "reed") || (usePrecisionBraking && mode != "occupancy")) return false;
        try
        {
            var path = Path.Combine(_env.ConfigRootPath, "automation-detection.json");
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var temp = path + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(new { detectionMode = mode, usePrecisionBraking }));
            File.Move(temp, path, true);
            return true;
        }
        catch { return false; }
    }

    public LayoutRuntime(AppPaths env, HubState? state = null)
    {
        State = state ?? new HubState();
        _env = env;
        LoadClosures();
        _sensorSettingsPath = Path.Combine(env.ContentRootPath, "data", "state", "sensor-settings.json");
        try
        {
            if (File.Exists(_sensorSettingsPath))
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(_sensorSettingsPath));
                if (doc.RootElement.TryGetProperty("sensorOffDelayMs", out var delay) &&
                    delay.TryGetInt32(out var ms) && ms is >= 100 and <= 1000)
                    _sensorOffDelayMs = ms;
                if (doc.RootElement.TryGetProperty("turnoutCommandIntervalMs", out var interval) &&
                    interval.TryGetInt32(out var intervalMs) && intervalMs is >= 0 and <= 5000)
                    _turnoutCommandIntervalMs = intervalMs;
                if (doc.RootElement.TryGetProperty("turnoutSettlingTimeMs", out var settling) &&
                    settling.TryGetInt32(out var settlingMs) && settlingMs is >= 0 and <= 30000)
                    _turnoutSettlingTimeMs = settlingMs;
            }
        }
        catch { /* Invalid settings must not prevent startup. */ }
        Rebuild();
    }

    internal static bool TurnoutType(string t) =>
        t is "trackturnout" or
            "trackturnoutdoublesingle" or "trackturnoutleft" or
            "trackturnoutright" or
            "trackturnoutdouble" or
            "trackturnouttwoway" or
            "trackturnouttreeway";

    internal static bool HasDetectorInput(string type) =>
        type is "trackstraight" or "trackbridge" or "trackdirection" or "trackend" or
            "trackcorner" or "trackcurve" or "trackcrossing" or
            "tracklevelcrossing" or "tracksensor" || TurnoutType(type);

    static bool SignalType(string t) =>
        t is "tracksignal" or
            "tracksignal2" or
            "tracklevelcrossing";

    static int I(JsonElement e, string n, int d = 0) =>
        e.TryGetProperty(n, out var x) && x.TryGetInt32(out var v) ? v : d;

    static bool B(JsonElement e, string n, bool d = false) =>
        e.TryGetProperty(n, out var x)
            ? x.ValueKind == JsonValueKind.True
                ? true
                : x.ValueKind == JsonValueKind.False
                    ? false
                    : d
            : d;

    static string S(JsonElement e, string n, string d = "") =>
        e.TryGetProperty(n, out var x) && x.ValueKind == JsonValueKind.String
            ? x.GetString() ?? d
            : d;

    static Dictionary<(int layer, int element), ushort> MigrateIds(JsonElement root, out int migrated)
    {
        migrated = 0;
        var reserved = new HashSet<ushort>();
        var seen = new HashSet<ushort>();
        var map = new Dictionary<(int, int), ushort>();

        if (!root.TryGetProperty("layers", out var layers) || layers.ValueKind != JsonValueKind.Array)
            return map;

        foreach (var layer in layers.EnumerateArray())
        {
            if (!layer.TryGetProperty("elements", out var es) || es.ValueKind != JsonValueKind.Array)
                continue;

            foreach (var e in es.EnumerateArray())
                if (ReadPersistedNumericId(e, out var id))
                    reserved.Add(id);
        }

        var used = new HashSet<ushort>(reserved);
        ushort next = 1;
        int li = 0;

        foreach (var layer in layers.EnumerateArray())
        {
            int ei = 0;

            if (layer.TryGetProperty("elements", out var es) && es.ValueKind == JsonValueKind.Array)
            {
                foreach (var e in es.EnumerateArray())
                {
                    bool numeric = ReadPersistedNumericId(e, out var persisted);
                    ushort runtime;

                    if (numeric && seen.Add(persisted))
                    {
                        runtime = persisted;
                    }
                    else
                    {
                        runtime = NextFree(used, next);
                        if (runtime == 0)
                        {
                            ei++;
                            continue;
                        }

                        used.Add(runtime);
                        next = runtime == ushort.MaxValue ? (ushort)1 : (ushort)(runtime + 1);
                        migrated++;
                    }

                    map[(li, ei)] = runtime;
                    ei++;
                }
            }

            li++;
        }

        return map;
    }

    static bool ReadPersistedNumericId(JsonElement e, out ushort id)
    {
        id = 0;

        if (!e.TryGetProperty("id", out var x) ||
            x.ValueKind != JsonValueKind.Number ||
            !x.TryGetInt32(out var v) ||
            v <= 0 ||
            v > 65535)
            return false;

        id = (ushort)v;
        return true;
    }

    static ushort NextFree(HashSet<ushort> used, ushort start)
    {
        uint c = start > 0 ? (uint)start : 1u;

        for (uint a = 0; a < 65535; a++)
        {
            if (c > 65535)
                c = 1;

            var id = (ushort)c;
            if (!used.Contains(id))
                return id;

            c++;
        }

        return 0;
    }

    static void AddRange(HashSet<ushort> target, int start, int length)
    {
        if (start <= 0 || start > 65535)
            return;

        int safeLength = Math.Clamp(length, 1, 16);

        for (int i = 0; i < safeLength; i++)
        {
            int address = start + i;
            if (address > 65535)
                break;

            target.Add((ushort)address);
        }
    }

    static Dictionary<ushort, T> Reconcile<T>(
        Dictionary<ushort, T> previous,
        IEnumerable<ushort> topology,
        T defaultValue)
    {
        var next = new Dictionary<ushort, T>();

        foreach (var address in topology.OrderBy(x => x))
        {
            next[address] = previous.TryGetValue(address, out var old)
                ? old
                : defaultValue;
        }

        return next;
    }

    public bool Rebuild()
    {
        var path = Path.Combine(_env.ContentRootPath, "data", "config", "layout.json");

        if (!File.Exists(path))
        {
            lock (_gate)
            {
                _accessories = [];
                _sensors = [];
                _blocks = [];
                _basicAccessoryStates.Clear();
                _extendedAccessoryStates.Clear();
                _vpinStates.Clear();
                _liveOutputs.Clear();
                _restoredTurnoutDisplayStates.Clear();
                // Native <H> state belongs to the connected command center,
                // not to a saved layout. An unsaved editor must still receive it.
            }

            Console.WriteLine($"LayoutRuntime: no layout at {path}");
            return true;
        }

        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            var root = doc.RootElement;
            var ids = MigrateIds(root, out var migrated);

            var bindings = new List<RuntimeAccessory>();
            var sensors = new List<RuntimeSensor>();
            var blocks = new List<RuntimeBlock>();
            var basicTopology = new HashSet<ushort>();
            var extendedTopology = new HashSet<ushort>();
            var vpinTopology = new HashSet<ushort>();
            var dccExTurnoutTopology = new HashSet<ushort>();

            if (root.TryGetProperty("layers", out var layers) && layers.ValueKind == JsonValueKind.Array)
            {
                int li = 0;

                foreach (var layer in layers.EnumerateArray())
                {
                    int ei = 0;

                    if (layer.TryGetProperty("elements", out var es) && es.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var e in es.EnumerateArray())
                        {
                            if (ids.TryGetValue((li, ei), out var id))
                            {
                                AddElement(
                                    e,
                                    id,
                                    bindings,
                                    sensors,
                                    blocks,
                                    basicTopology,
                                    extendedTopology,
                                    vpinTopology,
                                    dccExTurnoutTopology);
                            }

                            ei++;
                        }
                    }

                    li++;
                }
            }

            lock (_gate)
            {
                // Copy the current assignment under the same lock as sensor promotion.
                foreach (var block in blocks)
                {
                    var old = _blocks.FirstOrDefault(x => x.Id == block.Id);
                    if (old is null) continue;
                    block.LocoId = old.LocoId;
                    block.LocoAddress = old.LocoAddress;
                    block.Arrival = old.Arrival;
                    if (old.SensorAddress == block.SensorAddress)
                        block.TrailingLoco = old.TrailingLoco;
                }

                // A save rebuilds the topology. Keep startup drawings only for
                // the same turnout output and mapping, never as live feedback.
                foreach (var key in _restoredTurnoutDisplayStates.Keys.ToArray())
                {
                    bool Matches(RuntimeAccessory item) => item.Kind == RuntimeAccessoryKind.Turnout &&
                        item.Address == key.Address && TurnoutMode(item) == key.Mode;
                    var previous = _accessories.FirstOrDefault(Matches);
                    if (previous is null || !bindings.Any(item => Matches(item) &&
                        item.Id == previous.Id && item.ClosedValue == previous.ClosedValue &&
                        (!item.TurnoutExtended || (item.TurnoutClosedAspect == previous.TurnoutClosedAspect &&
                            item.TurnoutOpenedAspect == previous.TurnoutOpenedAspect))))
                        _restoredTurnoutDisplayStates.Remove(key);
                }
                _accessories = bindings;
                _sensors = sensors;
                _blocks = blocks;

                // This is the key rule: layout topology owns DCC output existence.
                // Removed endpoints disappear. Protocol changes do not carry state
                // across Basic <-> Extended because they live in different maps.
                _basicAccessoryStates = Reconcile(_basicAccessoryStates, basicTopology, false);
                _extendedAccessoryStates = Reconcile(_extendedAccessoryStates, extendedTopology, (byte)0);
                _vpinStates = Reconcile(_vpinStates, vpinTopology, false);
                _liveOutputs.RemoveWhere(key => key.Mode switch
                {
                    "extended" => !extendedTopology.Contains(key.Address),
                    "vpin" => !vpinTopology.Contains(key.Address),
                    _ => !basicTopology.Contains(key.Address)
                });
                // Keep native <H>/<jT> state even when a turnout has not yet
                // been saved to layout.json. Disconnect invalidates it separately.
            }

            if (migrated > 0)
                Console.WriteLine($"LayoutRuntime: migrated {migrated} legacy/duplicate element ID(s) in RAM");

            Console.WriteLine(
                $"LayoutRuntime rebuilt: " +
                $"{_basicAccessoryStates.Count} basic, " +
                $"{_extendedAccessoryStates.Count} extended, " +
                $"{_sensorStates.Count} sensor state(s), " +
                $"{bindings.Count} binding(s), " +
                $"{blocks.Count} block(s)");

            return true;
        }
        catch (Exception ex)
        {
            Console.WriteLine("LayoutRuntime parse failed: " + ex.Message);
            return false;
        }
    }

    static void AddElement(
        JsonElement e,
        ushort id,
        List<RuntimeAccessory> bindings,
        List<RuntimeSensor> sensors,
        List<RuntimeBlock> blocks,
        HashSet<ushort> basicTopology,
        HashSet<ushort> extendedTopology,
        HashSet<ushort> vpinTopology,
        HashSet<ushort> dccExTurnoutTopology)
    {
        var type = S(e, "type");
        int elementAddress = I(e, "address");
        // Occupancy inputs are independent of turnout and signal outputs.
        if (HasDetectorInput(type) && elementAddress is > 0 and <= 65535)
            sensors.Add(new RuntimeSensor { Id = id, Address = (ushort)elementAddress });

        if (type == "trackblock")
        {
            var sensorAddress =
                I(
                    e,
                    "sensorAddress");

            blocks.Add(
                new RuntimeBlock
                {
                    Id = id,
                    Name = string.IsNullOrWhiteSpace(S(e, "name"))
                        ? S(e, "text", "Block #" + id)
                        : S(e, "name").Trim(),
                    SensorAddress =
                        sensorAddress is >= 1 and <= 65535
                            ? (ushort)sensorAddress
                            : (ushort)0,
                    RailCom = B(e, "railCom")
                });

            return;
        }

        if (TurnoutType(type))
        {
            string mode = S(e, "outputMode", "accessory");
            bool extended = mode == "extended";
            bool vpin = mode == "vpin";
            bool dccexId = mode == "dccex-turnout";
            bool dual = type is "trackturnoutdouble" or "trackturnouttreeway";

            void AddTurnout(
                int address,
                byte channel,
                bool closedValue,
                int closedAspect,
                int openedAspect)
            {
                if (address is <= 0 or > 65535 ||
                    (dccexId && address > 32767))
                    return;

                var a = (ushort)address;

                bindings.Add(new RuntimeAccessory
                {
                    Id = id,
                    Kind = RuntimeAccessoryKind.Turnout,
                    Address = a,
                    Channel = channel,
                    ClosedValue = closedValue,
                    TurnoutExtended = extended,
                    TurnoutVPin = vpin,
                    TurnoutDccExId = dccexId,
                    TurnoutClosedAspect = Math.Clamp(closedAspect, 0, 255),
                    TurnoutOpenedAspect = Math.Clamp(openedAspect, 0, 255)
                });

                if (extended)
                    extendedTopology.Add(a);
                else if (vpin)
                    vpinTopology.Add(a);
                else if (dccexId)
                    dccExTurnoutTopology.Add(a);
                else
                    basicTopology.Add(a);
            }

            if (dual)
            {
                AddTurnout(
                    I(e, "turnout1Address"),
                    0,
                    B(e, "turnout1ClosedValue"),
                    I(e, "turnout1ClosedAspect", 0),
                    I(e, "turnout1OpenedAspect", 1));

                AddTurnout(
                    I(e, "turnout2Address"),
                    1,
                    B(e, "turnout2ClosedValue"),
                    I(e, "turnout2ClosedAspect", 0),
                    I(e, "turnout2OpenedAspect", 1));
            }
            else
            {
                int address = I(e, "turnoutAddress");
                if (address == 0)
                    address = I(e, "address");

                AddTurnout(
                    address,
                    0,
                    B(e, "turnoutClosedValue"),
                    I(e, "turnoutClosedAspect", 0),
                    I(e, "turnoutOpenedAspect", 1));
            }

            return;
        }

        if (SignalType(type))
        {
            JsonElement so = default;
            bool has = e.TryGetProperty("signalOutput", out so) && so.ValueKind == JsonValueKind.Object;
            bool crossing = type == "tracklevelcrossing";

            int address = has ? I(so, "address") : 0;
            if (address == 0 && crossing)
                address = I(e, "basicAccessoryAddress");
            if (address == 0 && !crossing)
                address = I(e, "address");
            if (address is <= 0 or > 65535)
                return;

            string protocol = has
                ? S(so, "protocol", crossing ? "dcc" : "dccext")
                : crossing ? "dcc" : "dccext";

            int outputCount = has
                ? I(so, "outputCount", 1)
                : Math.Clamp(I(e, "addressLength", 1), 1, 16);

            bool extended = protocol == "dccext";
            bool signalVPin = protocol == "vpin";

            bindings.Add(new RuntimeAccessory
            {
                Id = id,
                Kind = RuntimeAccessoryKind.Signal,
                Address = (ushort)address,
                SignalExtended = extended,
                SignalVPin = signalVPin,
                SignalOutputCount = (byte)Math.Clamp(outputCount, 1, 16),
                SignalStates = SignalStateDef.Read(so, Math.Clamp(outputCount, 1, 16))
            });

            if (extended)
                extendedTopology.Add((ushort)address);
            else if (signalVPin)
                AddRange(vpinTopology, address, outputCount);
            else
                AddRange(basicTopology, address, outputCount);

            return;
        }

        if (type == "button")
        {
            int address = I(e, "address");
            if (address is <= 0 or > 65535)
                return;

            string mode = S(e, "outputMode", "accessory");

            if (mode == "extended")
            {
                extendedTopology.Add((ushort)address);
                bindings.Add(new RuntimeAccessory
                {
                    Id = id,
                    Kind = RuntimeAccessoryKind.Signal,
                    Address = (ushort)address,
                    SignalExtended = true,
                    SignalOutputCount = 1
                });
            }
            else if (mode == "vpin")
            {
                if (address > 32767)
                    return;
                vpinTopology.Add((ushort)address);
                bindings.Add(new RuntimeAccessory
                {
                    Id = id,
                    Kind = RuntimeAccessoryKind.VPin,
                    Address = (ushort)address
                });
            }
            else
            {
                if (address > 2048)
                    return;
                basicTopology.Add((ushort)address);
                bindings.Add(new RuntimeAccessory
                {
                    Id = id,
                    Kind = RuntimeAccessoryKind.Accessory,
                    Address = (ushort)address
                });
            }
        }
    }

    public RuntimeAccessory? FindAccessoryById(RuntimeAccessoryKind kind, ushort id, byte channel = 0)
    {
        lock (_gate)
            return _accessories.FirstOrDefault(x => x.Kind == kind && x.Id == id && x.Channel == channel);
    }

    public RuntimeAccessory? FindAccessory(RuntimeAccessoryKind kind, ushort address)
    {
        lock (_gate)
            return _accessories.FirstOrDefault(x => x.Kind == kind && x.Address == address);
    }

    public RuntimeSensor? FindSensorById(ushort id)
    {
        lock (_gate)
            return _sensors.FirstOrDefault(x => x.Id == id);
    }

    public RuntimeSensor? FindSensor(ushort address)
    {
        lock (_gate)
            return _sensors.FirstOrDefault(x => x.Address == address);
    }

    public bool TryGetSensorState(ushort address, out bool on)
    {
        lock (_gate)
            return _sensorStates.TryGetValue(address, out on);
    }

    public bool TryGetBasicAccessoryState(ushort address, out bool active)
    {
        lock (_gate)
            return _basicAccessoryStates.TryGetValue(address, out active);
    }

    public bool TryGetExtendedAccessoryState(ushort address, out byte aspect)
    {
        lock (_gate)
            return _extendedAccessoryStates.TryGetValue(address, out aspect);
    }

    public bool TryGetVPinState(ushort address, out bool active)
    {
        lock (_gate)
            return _vpinStates.TryGetValue(address, out active);
    }

    public bool TryGetTurnoutClosed(ushort address, out bool closed) =>
        TryGetTurnoutClosed(address, out closed, requireConfirmation: false);

    public bool TryGetConfirmedTurnoutClosed(ushort address, out bool closed) =>
        TryGetTurnoutClosed(address, out closed, requireConfirmation: true);

    bool HasLiveTurnoutState(RuntimeAccessory turnout) =>
        turnout.TurnoutDccExId || _liveOutputs.Contains((turnout.Address, TurnoutMode(turnout)));

    bool TryGetTurnoutClosed(ushort address, out bool closed, bool requireConfirmation)
    {
        lock (_gate)
        {
            var turnout = _accessories.FirstOrDefault(x =>
                x.Kind == RuntimeAccessoryKind.Turnout && x.Address == address);
            if (turnout is null || (requireConfirmation && !HasLiveTurnoutState(turnout)))
            {
                closed = false;
                return false;
            }
            return TryGetTurnoutClosedForBinding(turnout, out closed);
        }
    }

    // A target marker is a reservation, not the locomotive already in the block.
    // Read the assignment and detector together so an arrival cannot split the check.
    internal bool MatchesBlockState(int blockId, string condition, int locoAddress)
    {
        if (blockId is < 1 or > 65535) return false;
        var reed = condition != "loco" && ReedDetectionMode;
        lock (_gate)
        {
            var block = _blocks.FirstOrDefault(b => b.Id == blockId);
            if (block == null) return false;
            if (condition == "loco")
                return locoAddress is >= 1 and <= 10239 && block.LocoAddress == locoAddress;

            // Reed contacts only pulse. In that mode the Hub tracks occupancy
            // between pulses. With continuous detection, unknown is never free.
            var occupied = block.Occupied || block.TrailingLoco != 0;
            if (!reed && !occupied)
            {
                if (block.SensorAddress == 0 || !_sensorStates.TryGetValue(block.SensorAddress, out occupied))
                    return false;
            }
            return condition == "occupied" ? occupied
                : condition == "free" && !occupied && !block.TargetOnly;
        }
    }

    // Check both motors against one layout snapshot. An address alone is
    // ambiguous when different output protocols use the same number.
    internal bool MatchesTurnoutState(int elementId, int first, bool firstClosed, int second, bool secondClosed)
    {
        if (elementId <= 0 || first <= 0 || first == second) return false;
        lock (_gate)
        {
            bool foundFirst = false, foundSecond = false;
            foreach (var binding in _accessories)
            {
                if (binding.Kind != RuntimeAccessoryKind.Turnout || binding.Id != elementId) continue;
                if (!TryGetTurnoutClosedForBinding(binding, out var closed)) return false;
                if (binding.Address == first && !foundFirst && closed == firstClosed) foundFirst = true;
                else if (second > 0 && binding.Address == second && !foundSecond && closed == secondClosed) foundSecond = true;
                else return false;
            }
            return foundFirst && (second == 0 || foundSecond);
        }
    }

    // Each protocol has its own state namespace. UI events must resolve the
    // requested binding (not the first same-numbered accessory on the layout).
    bool TryGetTurnoutClosedForBinding(RuntimeAccessory turnout, out bool closed)
    {
        lock (_gate)
        {
            var address = turnout.Address;
            if (turnout.TurnoutExtended)
            {
                if (!_extendedAccessoryStates.TryGetValue(address, out var aspect))
                {
                    closed = false;
                    return false;
                }
                if (aspect == turnout.TurnoutClosedAspect)
                {
                    closed = true;
                    return true;
                }
                if (aspect == turnout.TurnoutOpenedAspect)
                {
                    closed = false;
                    return true;
                }
                closed = false;
                return false;
            }

            bool physical;
            bool known = turnout.TurnoutDccExId
                ? _dccExTurnoutStates.TryGetValue(address, out physical)
                : turnout.TurnoutVPin
                    ? _vpinStates.TryGetValue(address, out physical)
                    : _basicAccessoryStates.TryGetValue(address, out physical);
            if (!known)
            {
                closed = false;
                return false;
            }

            closed = physical == turnout.ClosedValue;
            return true;
        }
    }

    internal bool MatchesSignalState(int elementId, int address, string label)
    {
        if (elementId is < 1 or > 65535 || address is < 1 or > 32767 || string.IsNullOrWhiteSpace(label))
            return false;
        lock (_gate)
        {
            var signal = _accessories.FirstOrDefault(x => x.Kind == RuntimeAccessoryKind.Signal &&
                x.Id == elementId && x.Address == address);
            if (signal is null || !TryGetSignalValue((ushort)address, out var value, (ushort)elementId))
                return false;

            // The address maps also contain initial zeroes before the first live update.
            var mode = signal.SignalExtended ? "extended" : signal.SignalVPin ? "vpin" : "accessory";
            var count = signal.SignalExtended ? 1 : signal.SignalOutputCount;
            for (var i = 0; i < count; i++)
                if (!_liveOutputs.Contains(((ushort)(address + i), mode))) return false;

            // Both the chosen name and the observed output pattern must be unambiguous.
            var matched = false;
            foreach (var state in signal.SignalStates)
            {
                var sameLabel = string.Equals(state.Label, label, StringComparison.OrdinalIgnoreCase);
                var sameValue = state.Value(signal.SignalExtended) == value;
                if (sameLabel != sameValue || (sameLabel && matched)) return false;
                matched |= sameLabel;
            }
            return matched;
        }
    }

    public bool TryGetSignalValue(ushort address, out int value, ushort signalId = 0)
    {
        lock (_gate)
        {
            var signal = _accessories.FirstOrDefault(x =>
                x.Kind == RuntimeAccessoryKind.Signal &&
                x.Address == address &&
                (signalId == 0 || x.Id == signalId));

            if (signal is null)
            {
                value = 0;
                return false;
            }

            if (signal.SignalExtended)
            {
                if (_extendedAccessoryStates.TryGetValue(address, out var aspect))
                {
                    value = aspect;
                    return true;
                }

                value = 0;
                return false;
            }

            int bits = 0;

            for (int i = 0; i < signal.SignalOutputCount; i++)
            {
                var outputAddress = (ushort)(signal.Address + i);

                var states = signal.SignalVPin ? _vpinStates : _basicAccessoryStates;
                if (!states.TryGetValue(outputAddress, out var active))
                {
                    value = 0;
                    return false;
                }

                if (active)
                    bits |= 1 << i;
            }

            value = bits;
            return true;
        }
    }

    // Display hints only. Save all accessory outputs, but restore a visual
    // position exclusively for bindings that are CURRENTLY turnouts.
    // No command station output and no physical runtime state is altered.
    public void RestoreTurnoutDisplayStates(
        IReadOnlyDictionary<ushort, bool> savedBasic,
        IReadOnlyDictionary<ushort, byte> savedExtended)
    {
        lock (_gate)
        {
            _restoredTurnoutDisplayStates.Clear();

            foreach (var turnout in _accessories.Where(
                item => item.Kind == RuntimeAccessoryKind.Turnout))
            {
                if (turnout.TurnoutVPin || turnout.TurnoutDccExId)
                    continue; // Neither HAL VPIN nor native <T> is a DCC accessory.

                if (turnout.TurnoutExtended)
                {
                    if (!savedExtended.TryGetValue(turnout.Address, out var aspect))
                        continue;

                    bool logicalClosed;
                    if (aspect == turnout.TurnoutClosedAspect)
                        logicalClosed = true;
                    else if (aspect == turnout.TurnoutOpenedAspect)
                        logicalClosed = false;
                    else
                        continue;

                    var physicalValue = logicalClosed
                        ? turnout.ClosedValue : !turnout.ClosedValue;
                    _restoredTurnoutDisplayStates[(turnout.Address, "extended")] =
                        physicalValue;
                }
                else if (savedBasic.TryGetValue(turnout.Address, out var physical))
                {
                    _restoredTurnoutDisplayStates[(turnout.Address, "accessory")] =
                        physical;
                }
            }
        }
    }

    // RuntimeStateStore must preserve saved turnout drawings even if the
    // operator restarts the backend without issuing any new turnout commands.
    // Snapshot these persisted hints ONLY for disk storage: the authoritative
    // basic/extended maps and physical queries remain unchanged.
    public (IReadOnlyDictionary<ushort, bool> Basic,
        IReadOnlyDictionary<ushort, byte> Extended) AccessorySaveSnapshot()
    {
        lock (_gate)
        {
            var basic = new Dictionary<ushort, bool>(_basicAccessoryStates);
            var extended = new Dictionary<ushort, byte>(_extendedAccessoryStates);

            foreach (var saved in _restoredTurnoutDisplayStates)
            {
                var (address, mode) = saved.Key;
                if (mode == "accessory")
                {
                    basic[address] = saved.Value;
                    continue;
                }

                if (mode != "extended")
                    continue;

                var turnout = _accessories.FirstOrDefault(item =>
                    item.Kind == RuntimeAccessoryKind.Turnout &&
                    item.TurnoutExtended && item.Address == address);
                if (turnout is null)
                    continue;

                bool logicalClosed = saved.Value == turnout.ClosedValue;
                var aspect = logicalClosed
                    ? turnout.TurnoutClosedAspect
                    : turnout.TurnoutOpenedAspect;
                extended[address] = (byte)aspect;
            }

            return (basic, extended);
        }
    }

    public IReadOnlyDictionary<ushort, bool> BasicAccessoryStatesForPersistence()
    {
        lock (_gate)
            return new Dictionary<ushort, bool>(_basicAccessoryStates);
    }

    public IReadOnlyDictionary<ushort, byte> ExtendedAccessoryStatesForPersistence()
    {
        lock (_gate)
            return new Dictionary<ushort, byte>(_extendedAccessoryStates);
    }

    public IReadOnlyDictionary<ushort, bool> VPinStatesForPersistence()
    {
        lock (_gate)
            return new Dictionary<ushort, bool>(_vpinStates);
    }

    public RuntimeBlock[] BlocksForPersistence()
    {
        lock (_gate)
            return _blocks.Select(x => new RuntimeBlock
            {
                Id = x.Id,
                Name = x.Name,
                SensorAddress = x.SensorAddress,
                RailCom = x.RailCom,
                LocoId = x.LocoId,
                LocoAddress = x.LocoAddress,
                TrailingLoco = x.TrailingLoco
            }).ToArray();
    }

    static string TurnoutMode(RuntimeAccessory turnout) =>
        turnout.TurnoutExtended ? "extended" : turnout.TurnoutVPin ? "vpin"
            : turnout.TurnoutDccExId ? "dccex-turnout" : "accessory";

    // The canvas also needs refreshes and invalidations. Only a live position
    // change may start automation, even when a refresh confirms the position.
    object TurnoutEvent(RuntimeAccessory turnout, bool stateChanged = false)
    {
        lock (_gate)
        {
            var address = turnout.Address;
            var outputMode = TurnoutMode(turnout);
            bool logicalKnown = TryGetTurnoutClosedForBinding(turnout, out var logicalClosed);
            bool confirmed = logicalKnown && HasLiveTurnoutState(turnout);
            bool physicalValue = logicalKnown
                ? logicalClosed ? turnout.ClosedValue : !turnout.ClosedValue
                : false;

            byte? aspect = null;
            if (turnout.TurnoutExtended && TryGetExtendedAccessoryState(address, out var ext))
                aspect = ext;

            return new
            {
                address,
                closed = physicalValue,
                logicalClosed = logicalKnown ? logicalClosed : (bool?)null,
                confirmed,
                turnoutElementId = turnout.Id,
                stateChanged = stateChanged && confirmed,
                outputMode,
                aspect,
                closedAspect = turnout.TurnoutClosedAspect,
                openedAspect = turnout.TurnoutOpenedAspect
            };
        }
    }

    void EmitTurnoutDerivedEventsForAddress(ushort address, string? mode = null, bool stateChanged = false)
    {
        RuntimeAccessory[] turnouts;
        lock (_gate)
            turnouts = _accessories.Where(x => x.Kind == RuntimeAccessoryKind.Turnout && x.Address == address &&
                (mode == null || TurnoutMode(x) == mode)).ToArray();
        foreach (var turnout in turnouts)
            Changed?.Invoke("turnoutChanged", TurnoutEvent(turnout, stateChanged));
    }

    public bool SetTurnout(ushort address, bool physicalValue)
    {
        RuntimeAccessory? turnout;

        lock (_gate)
        {
            turnout = _accessories.FirstOrDefault(x =>
                x.Kind == RuntimeAccessoryKind.Turnout &&
                x.Address == address);
        }

        if (turnout is null)
        {
            Console.WriteLine($"LayoutRuntime: turnout address {address} not found");
            return false;
        }

        if (turnout.TurnoutExtended)
        {
            // Extended turnout physical state is represented by its aspect, not
            // a second bool state. The caller should use SetSignal/SetExtended.
            EmitTurnoutDerivedEventsForAddress(address, "extended");
            return true;
        }

        if (turnout.TurnoutVPin)
            return SetVPin(address, physicalValue);
        if (turnout.TurnoutDccExId)
            return SetDccExTurnoutState(address, physicalValue);

        return SetAccessory(address, physicalValue);
    }

    // A native <T> confirmation or <jT>/<H> feedback must never touch the
    // legacy DCC accessory map, even when both use the same numeric address.
    public bool SetDccExTurnoutState(ushort id, bool thrown, bool fromFeedback = false, bool isSnapshot = false)
    {
        if (id is < 1 or > 32767)
            return false;

        bool changed;
        RuntimeAccessory[] bindings;
        lock (_gate)
        {
            changed = !_dccExTurnoutStates.TryGetValue(id, out var previous) ||
                previous != thrown;
            _dccExTurnoutStates[id] = thrown;
            // DCC-EX <H> is authoritative for the native Turnout ID, even
            // before the editor's layout has been saved to the backend.
            bindings = _accessories
                .Where(x => x.Kind == RuntimeAccessoryKind.Turnout &&
                    x.TurnoutDccExId && x.Address == id)
                .ToArray();
        }

        // Always republish an actual <H>/<jT> response, even if its value is
        // unchanged. This resynchronizes an open editor/canvas after reload.
        if (!changed && !fromFeedback)
            return true;

        var stateChanged = changed && !isSnapshot;
        if (bindings.Length == 0)
        {
            Changed?.Invoke("turnoutChanged", new
            {
                address = id,
                closed = thrown,
                logicalClosed = (bool?)null,
                confirmed = true,
                stateChanged,
                outputMode = "dccex-turnout",
                aspect = (byte?)null
            });
        }
        else
        {
            foreach (var turnout in bindings)
                Changed?.Invoke("turnoutChanged", TurnoutEvent(turnout, stateChanged));
        }
        return true;
    }

    public ushort[] DccExTurnoutIds()
    {
        lock (_gate)
            return _accessories
                .Where(x => x.Kind == RuntimeAccessoryKind.Turnout && x.TurnoutDccExId)
                .Select(x => x.Address).Distinct().OrderBy(x => x).ToArray();
    }

    public void InvalidateDccExTurnoutStates() => InvalidateTurnoutFeedback(nativeOnly: true);

    public void InvalidateTurnoutFeedback(bool nativeOnly = false)
    {
        ushort[] ids;
        lock (_gate)
        {
            ids = nativeOnly ? _dccExTurnoutStates.Keys.ToArray()
                : _dccExTurnoutStates.Keys.Union(_liveOutputs.Select(key => key.Address)).ToArray();
            _dccExTurnoutStates.Clear();
            if (!nativeOnly) _liveOutputs.Clear();
        }
        foreach (var id in ids)
            EmitTurnoutDerivedEventsForAddress(id, nativeOnly ? "dccex-turnout" : null);
    }

    public bool SetSignal(ushort address, int aspect)
    {
        if (aspect is < 0 or > 255)
            return false;

        bool changed, firstLive;

        lock (_gate)
        {
            if (!_extendedAccessoryStates.ContainsKey(address))
                return false;

            changed = _extendedAccessoryStates[address] != (byte)aspect;
            _extendedAccessoryStates[address] = (byte)aspect;
            firstLive = _liveOutputs.Add((address, "extended"));
            _restoredTurnoutDisplayStates.Remove((address, "extended"));
        }

        if (changed)
            Changed?.Invoke("signalAspectChanged", new { address, aspect });

        EmitTurnoutDerivedEventsForAddress(address, "extended", changed || firstLive);
        return true;
    }

    public bool SetAccessory(ushort address, bool active)
    {
        bool changed, firstLive;

        lock (_gate)
        {
            if (!_basicAccessoryStates.ContainsKey(address))
                return false;

            changed = _basicAccessoryStates[address] != active;
            _basicAccessoryStates[address] = active;
            firstLive = _liveOutputs.Add((address, "accessory"));
            _restoredTurnoutDisplayStates.Remove((address, "accessory"));
        }

        if (changed)
            Changed?.Invoke("accessoryChanged", new { address, active });

        EmitTurnoutDerivedEventsForAddress(address, "accessory", changed || firstLive);
        return true;
    }

    public bool SetVPin(ushort address, bool active, bool restored = false)
    {
        bool changed, firstLive;

        lock (_gate)
        {
            if (!_vpinStates.ContainsKey(address))
                return false;

            changed = _vpinStates[address] != active;
            _vpinStates[address] = active;
            firstLive = !restored && _liveOutputs.Add((address, "vpin"));
            if (restored) _liveOutputs.Remove((address, "vpin"));
        }

        if (changed)
            Changed?.Invoke("vpinChanged", new { vpin = address, active, stateChanged = !restored });

        EmitTurnoutDerivedEventsForAddress(address, "vpin", !restored && (changed || firstLive));
        return true;
    }

    // A reconnect does not prove that a previously ON input is still ON,
    // nor that it is now OFF. Drop its *known* status until new hardware
    // feedback arrives. Dispatcher must continue to treat unknown as unsafe.
    public void InvalidateSensorStates()
    {
        bool hadKnown;
        lock (_gate)
        {
            foreach (var pending in _pendingSensorOff.Values)
                pending.Cancel();
            _pendingSensorOff.Clear();
            hadKnown = _sensorStates.Count > 0;
            _sensorStates.Clear();
            foreach (var edge in _brakeEdges.Values)
                if (!edge.Arrival.Task.IsCompleted) edge.Departure = null;
            foreach (var block in _blocks) block.TrailingLoco = 0;
        }

        if (hadKnown)
        {
            Changed?.Invoke("sensorSnapshot", SensorSnapshot());
            SensorTransitionProcessed?.Invoke();
        }
    }

    // Invalidate only sensors owned by one external device. Never emit OFF
    // transitions for a lost connection: the dispatcher must see UNKNOWN.
    public void InvalidateSensorRange(int firstAddress, int count)
    {
        bool changed = false;
        lock (_gate)
        {
            for (int address = firstAddress; address < firstAddress + count; address++)
            {
                if (address is < 1 or > 65535)
                    continue;
                var key = (ushort)address;
                if (_pendingSensorOff.Remove(key, out var pending))
                    pending.Cancel();
                changed |= _sensorStates.Remove(key);
                ObserveBrakeSource(key, null);
                foreach (var block in _blocks.Where(b => b.SensorAddress == key))
                    block.TrailingLoco = 0;
            }
        }
        if (changed)
        {
            Changed?.Invoke("sensorSnapshot", SensorSnapshot());
            SensorTransitionProcessed?.Invoke();
        }
    }

    internal event Action<ushort, long>? SurveyEntry;

    public bool SetSensor(ushort address, bool on)
    {
        var received = System.Diagnostics.Stopwatch.GetTimestamp();
        bool changed = false;
        CancellationTokenSource? pendingOff = null;
        var reedMode = ReedDetectionMode;
        bool unexpectedReedOn = false;
        bool reedBlockChanged = false;
        ushort orientationChanged = 0;

        lock (_gate)
        {
            // Repeated OFF reports (including R-BUS snapshots) must not restart
            // the delay indefinitely. Only ON cancels a pending OFF.
            if (!on && _pendingSensorOff.ContainsKey(address))
                return true;

            if (_pendingSensorOff.Remove(address, out var previous))
                previous.Cancel();

            if (!on && _sensorStates.TryGetValue(address, out var wasOn) && wasOn)
            {
                // A brief loss of current must not release a block or fire LEAVE.
                pendingOff = new CancellationTokenSource();
                _pendingSensorOff[address] = pendingOff;
                ObserveBrakeSource(address, received);
            }
            else
            {
                // The first known OFF sample remains OFF; do not manufacture
                // an occupied state for sensors which have never reported ON.
                changed = !_sensorStates.TryGetValue(address, out var old) || old != on;
                _sensorStates[address] = on;
            }

            if (on)
            {
                // Timestamp the boundary before the arrival can trigger a zero-speed command.
                if (changed) SurveyEntry?.Invoke(address, received);
                if (changed && !reedMode && _brakeEdges.TryGetValue(address, out var brake))
                    brake.Arrival.TrySetResult(received);
                if (!reedMode) ObserveBrakeSource(address, null);
                // A repeated ON report is still a valid reed contact report.
                // Record every ON in reed mode, even if the input was already
                // ON (for example, a simulator toggle or repeated feedback).
                if (reedMode || changed)
                    _sensorOnGenerations[address] = ++_sensorOnSequence;

                if (reedMode)
                {
                    // Detect ALL blocks using this input before promoting a
                    // reservation: even one target is ambiguous if another
                    // block shares its physical reed contact.
                    var blocks = _blocks
                        .Where(block => block.SensorAddress == address)
                        .Take(2)
                        .ToArray();

                    if (blocks.Length == 1 &&
                        blocks[0].TargetOnly &&
                        blocks[0].TargetLocoAddress > 0)
                    {
                        // Promote under the SAME lock used for checking the
                        // target marker. Finish/Stop may release the marker
                        // concurrently; a two-stage check + SetBlock used to
                        // lose a valid reed arrival silently in that window.
                        // Publish the resulting block change after unlocking.
                        var target = blocks[0];
                        if (target.Arrival is { } arrival)
                        {
                            reedBlockChanged = PromoteLocked(target, arrival, target.TargetLocoAddress,
                                reed: true, out orientationChanged);
                            if (!reedBlockChanged) unexpectedReedOn = true;
                        }
                        else
                        {
                            // Script and manual reservations have no Movement plan.
                            reedBlockChanged = AssignBlockLocked(target, "", target.TargetLocoAddress);
                        }
                    }
                    else if (changed &&
                             (blocks.Length > 1 ||
                              (blocks.Length == 1 && !blocks[0].Occupied)))
                    {
                        // A fresh reed contact on an unassigned block has no
                        // expected locomotive. An already-assigned block is
                        // known, and repeated ON snapshots must not retrigger
                        // an alarm after a successful target promotion.
                        unexpectedReedOn = true;
                    }
                    // No block mapping: intermediate point detectors are not
                    // destination-block arrivals; leave their events alone.
                }
            }
        }

        // Block ownership is already committed while holding _gate.
        // Emit changes only AFTER releasing it, before sensorChanged so
        // tracking and Movement observers see the authoritative assignment.
        if (orientationChanged != 0) State.PublishOrientation(orientationChanged);
        if (reedBlockChanged)
            Changed?.Invoke("blockStateChanged", BlockSnapshot());

        if (pendingOff is not null)
            _ = ConfirmSensorOffAsync(address, pendingOff);

        if (unexpectedReedOn)
            UnexpectedReedSensorOn?.Invoke(address);

        // A reed contact is an event, not continuous occupancy. A repeated
        // ON packet must also reach TrainTracking, even if no intervening
        // OFF was received (e.g. feedback devices coalescing short pulses).
        if (changed || (reedMode && on))
        {
            Changed?.Invoke("sensorChanged", new { address, on });
            SensorTransitionProcessed?.Invoke();
        }

        return true;
    }

    async Task ConfirmSensorOffAsync(ushort address, CancellationTokenSource pending)
    {
        try
        {
            await Task.Delay(SensorOffDelayMs, pending.Token);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        bool changed = false;
        lock (_gate)
        {
            if (_pendingSensorOff.TryGetValue(address, out var current) &&
                ReferenceEquals(current, pending) &&
                !pending.IsCancellationRequested)
            {
                _pendingSensorOff.Remove(address);
                changed = _sensorStates.TryGetValue(address, out var previous) && previous;
                _sensorStates[address] = false;
                foreach (var block in _blocks.Where(b => b.SensorAddress == address))
                    block.TrailingLoco = 0;
            }
        }

        if (changed)
        {
            Changed?.Invoke("sensorChanged", new { address, on = false });
            SensorTransitionProcessed?.Invoke();
        }
    }

    // The marker identifies this exact leg. A delayed coroutine may acknowledge
    // its own reed promotion, but must never take another owner's reservation.
    public bool CommitMovementArrival(ushort id, ushort address, string marker)
    {
        ushort orientationChanged;
        lock (_gate)
        {
            var target = _blocks.FirstOrDefault(b => b.Id == id);
            if (target?.Arrival is not { } arrival || arrival.Marker != marker || address == 0)
                return false;
            if (target.LocoAddress == address) return true;
            if (!PromoteLocked(target, arrival, address, reed: false, out orientationChanged))
                return false;
        }
        if (orientationChanged != 0) State.PublishOrientation(orientationChanged);
        Changed?.Invoke("blockStateChanged", BlockSnapshot());
        return true;
    }

    bool PromoteLocked(RuntimeBlock target, ArrivalReservation arrival, ushort address,
        bool reed, out ushort orientationChanged)
    {
        orientationChanged = 0;
        var source = _blocks.FirstOrDefault(b => b.Id == arrival.Source);
        if (source is null || source.LocoAddress != address || target.LocoId != arrival.Marker ||
            target.TargetLocoAddress != address || source == target || address == 0)
            return false;

        AssignBlockLocked(target, "", address);
        target.Arrival = arrival;
        // A long train can still occupy its source until the first confirmed OFF.
        if (!reed && source.SensorAddress != 0 && _sensorStates.GetValueOrDefault(source.SensorAddress))
            source.TrailingLoco = address;
        if (State.SetOrientationLocked(address, arrival.Reversed))
            orientationChanged = address;
        return true;
    }

    // Caller must hold _gate. Shared by manual SetBlock and reed arrival,
    // so they cannot disagree about how a loco transfers between blocks.
    bool AssignBlockLocked(RuntimeBlock target, string locoId, ushort locoAddress)
    {
        bool changed = false;
        bool clearing = string.IsNullOrEmpty(locoId) && locoAddress == 0;

        if (!clearing)
        {
            foreach (var block in _blocks)
            {
                if (block.Id == target.Id || !block.Occupied)
                    continue;

                bool sameAddress = locoAddress > 0 && block.LocoAddress == locoAddress;
                bool sameId = !string.IsNullOrEmpty(locoId) && block.LocoId == locoId;

                if (!sameAddress && !sameId)
                    continue;

                block.Arrival = null;
                block.LocoId = "";
                block.LocoAddress = 0;
                changed = true;
            }
        }

        if (clearing)
        {
            if (target.HasRuntimeState)
            {
                target.Arrival = null;
                target.LocoId = "";
                target.LocoAddress = 0;
                changed = true;
            }
        }
        else if (target.LocoId != locoId || target.LocoAddress != locoAddress)
        {
            target.Arrival = null;
            target.TrailingLoco = 0;
            target.LocoId = locoId;
            target.LocoAddress = locoAddress;
            changed = true;
        }

        return changed;
    }

    public bool SetBlock(
        ushort id,
        string locoId,
        ushort locoAddress,
        string? expectedTargetMarker = null)
    {
        bool changed;
        ushort removed = 0;

        lock (_gate)
        {
            var target = _blocks.FirstOrDefault(x => x.Id == id);
            if (target is null)
                return false;

            if (_closures.ContainsKey(id) && locoId.StartsWith(RuntimeBlock.TargetLocoPrefix, StringComparison.Ordinal))
                return false;

            if (expectedTargetMarker is not null &&
                (!target.TargetOnly ||
                 !string.Equals(
                     target.LocoId,
                     expectedTargetMarker,
                     StringComparison.Ordinal) ||
                 target.TargetLocoAddress != locoAddress))
                return false;

            var previous = target.LocoAddress;
            changed = AssignBlockLocked(target, locoId, locoAddress);
            if (previous != 0 && previous != locoAddress && State.SetOrientationLocked(previous, false))
                removed = previous;
        }
        if (removed != 0) State.PublishOrientation(removed);

        if (changed)
            Changed?.Invoke("blockStateChanged", BlockSnapshot());

        return true;
    }

    // Acquire the target marker atomically with the block-state check.
    // A different movement may have occupied or reserved the block since
    // Dispatcher initially validated it.
    public bool TryReserveTargetBlock(ushort id, string marker,
        ushort source = 0, bool? reversed = null)
    {
        if (string.IsNullOrWhiteSpace(marker) ||
            !marker.StartsWith(RuntimeBlock.TargetLocoPrefix, StringComparison.Ordinal))
            return false;

        lock (_gate)
        {
            var block = _blocks.FirstOrDefault(x => x.Id == id);
            if (block is null || _closures.ContainsKey(id) || block.HasRuntimeState || block.TrailingLoco != 0)
                return false;

            block.Arrival = reversed.HasValue ? new(marker, source, reversed.Value) : null;
            block.LocoId = marker;
            block.LocoAddress = 0;
        }

        Changed?.Invoke("blockStateChanged", BlockSnapshot());
        return true;
    }

    public bool RemoveBlock(ushort id, string locoId = "", ushort expectedLocoAddress = 0)
    {
        ushort removed = 0;
        lock (_gate)
        {
            var block = _blocks.FirstOrDefault(x => x.Id == id);
            if (block is null)
                return false;

            if (!block.HasRuntimeState)
                return true;

            if (locoId.Length > 0 && block.LocoId != locoId)
                return false;

            // Never remove a newly acquired target marker or another locomotive
            // when the previous train's delayed LEAVE finally completes.
            if (expectedLocoAddress > 0 && block.LocoAddress != expectedLocoAddress)
                return false;

            if (block.LocoAddress != 0 && State.SetOrientationLocked(block.LocoAddress, false))
                removed = block.LocoAddress;
            block.Arrival = null;
            block.LocoId = "";
            block.LocoAddress = 0;
        }

        if (removed != 0) State.PublishOrientation(removed);
        Changed?.Invoke("blockStateChanged", BlockSnapshot());
        return true;
    }

    public bool ClearBlocks()
    {
        bool changed = false;
        List<int> removed = [];

        lock (_gate)
        {
            foreach (var block in _blocks)
            {
                block.TrailingLoco = 0;
                block.Arrival = null;
                if (!block.HasRuntimeState)
                    continue;

                if (block.LocoAddress != 0 && State.SetOrientationLocked(block.LocoAddress, false))
                    removed.Add(block.LocoAddress);
                block.LocoId = "";
                block.LocoAddress = 0;
                changed = true;
            }
        }

        foreach (var address in removed) State.PublishOrientation(address);
        if (changed)
            Changed?.Invoke("blockStateChanged", BlockSnapshot());

        return true;
    }

    public object BlockSnapshot()
    {
        lock (_gate)
        {
            var snapshot =
                new Dictionary<string, object>();

            foreach (var block in _blocks)
            {
                var state =
                    new Dictionary<string, object?>
                    {
                        ["blockId"] =
                            block.Id.ToString(),

                        ["locoId"] =
                            string.IsNullOrEmpty(
                                block.LocoId)
                                ? null
                                : block.LocoId
                    };

                if (block.LocoAddress > 0)
                {
                    state["locoAddress"] =
                        block.LocoAddress;
                }

                if (_closures.TryGetValue(block.Id, out var reason))
                {
                    state["closureReason"] = reason;
                    state["closureSensor"] = block.SensorAddress;
                    state["closureName"] = block.Name;
                }

                snapshot[
                    block.Id.ToString()] =
                    state;
            }

            return snapshot;
        }
    }

    public object SensorSnapshot()
    {
        lock (_gate)
        {
            var groups = _sensorStates
                .GroupBy(x => (x.Key / 16) * 16)
                .OrderBy(g => g.Key)
                .Select(g =>
                {
                    int active = 0;
                    int known = 0;

                    foreach (var state in g)
                    {
                        int bit = state.Key - g.Key;
                        if (bit is < 0 or >= 16)
                            continue;

                        known |= 1 << bit;
                        if (state.Value)
                            active |= 1 << bit;
                    }

                    return new[] { g.Key, active, known };
                })
                .ToArray();

            return new { groups };
        }
    }

    public IReadOnlyList<RuntimeSnapshotItem> RuntimeSnapshot()
    {
        lock (_gate)
        {
            var items = new List<RuntimeSnapshotItem>();

            items.Add(new(
                "runtimePhysicalSnapshot",
                new
                {
                    basicAccessories = _basicAccessoryStates
                        .OrderBy(x => x.Key)
                        .Select(x => new
                        {
                            address = x.Key,
                            active = x.Value
                        })
                        .ToArray(),

                    extendedAccessories = _extendedAccessoryStates
                        .OrderBy(x => x.Key)
                        .Select(x => new
                        {
                            address = x.Key,
                            aspect = x.Value
                        })
                        .ToArray()
                }));

            // Physical incremental state follows the authoritative replacement
            // snapshot for backward-compatible live consumers.
            foreach (var state in _basicAccessoryStates.OrderBy(x => x.Key))
                items.Add(new("accessoryChanged", new { address = state.Key, active = state.Value }));

            foreach (var state in _extendedAccessoryStates.OrderBy(x => x.Key))
                items.Add(new("signalAspectChanged", new { address = state.Key, aspect = state.Value }));

            foreach (var state in _vpinStates.OrderBy(x => x.Key))
                items.Add(new("vpinChanged", new { vpin = state.Key, active = state.Value }));

            foreach (var state in _sensorStates.OrderBy(x => x.Key))
                items.Add(new("sensorChanged", new { address = state.Key, on = state.Value }));

            // Semantic turnout rows are derived from topology + physical state.
            foreach (var turnout in _accessories.Where(x => x.Kind == RuntimeAccessoryKind.Turnout))
                items.Add(new("turnoutChanged", TurnoutEvent(turnout)));

            // Feedback for a native DCC-EX turnout may arrive before its
            // element has been saved. Rehydrate these live Turnout IDs too.
            var savedNativeIds = _accessories
                .Where(x => x.Kind == RuntimeAccessoryKind.Turnout && x.TurnoutDccExId)
                .Select(x => x.Address)
                .ToHashSet();
            foreach (var native in _dccExTurnoutStates.OrderBy(x => x.Key))
            {
                if (savedNativeIds.Contains(native.Key))
                    continue;
                items.Add(new("turnoutChanged", new
                {
                    address = native.Key,
                    closed = native.Value,
                    logicalClosed = (bool?)null,
                    confirmed = true,
                    outputMode = "dccex-turnout",
                    aspect = (byte?)null
                }));
            }

            // Sent after physical state rows so the canvas shows the previous
            // turnout drawing until fresh state or a live command supersedes it.
            // This distinct event is NOT physical turnout feedback.
            foreach (var saved in _restoredTurnoutDisplayStates.OrderBy(
                state => state.Key.Address))
                items.Add(new("turnoutDisplayRestored", new
                {
                    address = saved.Key.Address,
                    closed = saved.Value,
                    outputMode = saved.Key.Mode
                }));

            items.Add(new("sensorSnapshot", SensorSnapshot()));
            items.Add(new("blockStateChanged", BlockSnapshot()));

            return items;
        }
    }
}
