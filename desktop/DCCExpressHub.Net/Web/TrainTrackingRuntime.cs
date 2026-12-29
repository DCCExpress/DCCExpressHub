using System.Text.Json;
using DCCExpressHub.Net.CommandCenter;

namespace DCCExpressHub.Net.Web;

public sealed record TrainTrackingLocoState(
    int LocoAddress,
    string? LocoId,
    int? CurrentBlockId,
    string? CurrentBlockName,
    int[] CurrentSensors,
    string[] CurrentSectionParts,
    int? PredictedNextBlockId,
    string? PredictedNextBlockName,
    int? LastSensor,
    int[] RecentSensorPath,
    string Confidence,
    long UpdatedAt);

public sealed record TrainTrackingLogEntry(
    string Id,
    long Timestamp,
    string Level,
    string Message);

public sealed record TrainTrackingSnapshot(
    bool Enabled,
    bool Active,
    bool Ready,
    string[] ReadinessIssues,
    string[] ReadinessWarnings,
    TrainTrackingLocoState[] Locos,
    TrainTrackingLogEntry[] Logs);

/// <summary>
/// Backend-authoritative physical train tracking.
///
/// This is the C# counterpart of the proven trainTrackingRuntime.ts from
/// feature/movement-train-events. It consumes only backend runtime state:
/// DCC-EX Q/q sensors, logical turnout state, block assignments and logical
/// locomotive feedback. Browsers only render snapshots.
/// </summary>
public sealed class TrainTrackingRuntime
{
    sealed class TrackingState
    {
        public int LocoAddress { get; set; }
        public string? LocoId { get; set; }
        public int? CurrentBlockId { get; set; }
        public string? CurrentBlockName { get; set; }
        public List<int> CurrentSensors { get; } = [];
        public List<string> CurrentSectionParts { get; } = [];
        public int? PredictedNextBlockId { get; set; }
        public string? PredictedNextBlockName { get; set; }
        public int? LastSensor { get; set; }
        public List<int> RecentSensorPath { get; } = [];
        public string Confidence { get; set; } = "certain";
        public long UpdatedAt { get; set; }
    }

    sealed record TurnoutRequirement(
        int Address,
        bool Closed);

    sealed class RoutePart
    {
        public string NodeName { get; set; } = "";
        public string PartKey { get; set; } = "";
        public int? PartIndex { get; set; }
        public int? FromSensor { get; set; }
        public int? ToSensor { get; set; }
        public int[] Detectors { get; set; } = [];
    }

    sealed class RouteEntry
    {
        public int FromBlockId { get; set; }
        public string? FromBlockName { get; set; }
        public int ToBlockId { get; set; }
        public string? ToBlockName { get; set; }
        public int[] BlockPath { get; set; } = [];
        public RoutePart[] PartPath { get; set; } = [];
        public string[] Nodes { get; set; } = [];
        // Occupancy sensors on the traversed turnout chain of each graph edge.
        // Edge index i connects Nodes[i] to Nodes[i + 1].
        public int[][] EdgeSensorPaths { get; set; } = [];
        public TurnoutRequirement[] Turnouts { get; set; } = [];
        public string LocoDirection { get; set; } = "unknown";
        public string ArrivalDirection { get; set; } = "unknown";
    }

    sealed record Candidate(
        TrackingState Tracking,
        RouteEntry Route,
        int[] SensorPath,
        int SensorIndex,
        bool ReturningToSource);

    readonly object _gate = new();
    readonly AppPaths _env;
    readonly LayoutRuntime _layout;
    readonly HubState _hubState;
    readonly ICommandCenter _commandCenter;
    readonly MovementRuntime _movement;
    readonly ILogger<TrainTrackingRuntime> _log;

    readonly List<RouteEntry> _routes = [];
    readonly Dictionary<int, int> _blockSensorToId = [];
    readonly Dictionary<int, int> _blockIdToSensor = [];
    readonly Dictionary<int, string> _blockNames = [];
    // Ordinary rail occupancy addresses are independent from turnout addresses.
    readonly Dictionary<int, int> _railSensorsByElementId = [];
    readonly Dictionary<string, int[]> _nodeSensors =
        new(StringComparer.Ordinal);
    readonly Dictionary<int, bool> _sensorStates = [];
    readonly Dictionary<int, TrackingState> _tracking = [];
    readonly Dictionary<int, RouteEntry> _committedRoutes = [];
    readonly List<TrainTrackingLogEntry> _logs = [];

    bool _enabled = true;
    bool _ready;
    string[] _readinessIssues = [];
    string[] _readinessWarnings = [];
    DateTime _layoutStampUtc = DateTime.MinValue;

    const int MaxLogs = 300;
    const int MaxRecentSensors = 32;

    public event Action<TrainTrackingSnapshot>? Changed;

    public TrainTrackingRuntime(
        AppPaths env,
        LayoutRuntime layout,
        HubState hubState,
        ICommandCenter commandCenter,
        MovementRuntime movement,
        ILogger<TrainTrackingRuntime> log)
    {
        _env = env;
        _layout = layout;
        _hubState = hubState;
        _commandCenter = commandCenter;
        _movement = movement;
        _log = log;

        LoadEnabled();
        RefreshTopology();

        SeedSensorsFromRuntime();
        SeedFromBlocks();

        _layout.Changed +=
            OnLayoutChanged;

        _commandCenter.LocoFeedbackChanged +=
            _ => Publish();
    }

    static long NowMs() =>
        DateTimeOffset.UtcNow
            .ToUnixTimeMilliseconds();

    string LayoutPath() =>
        Path.Combine(
            _env.ContentRootPath,
            "data",
            "config",
            "layout.json");

    string StatePath() =>
        Path.Combine(
            _env.ContentRootPath,
            "data",
            "state",
            "train-tracking.json");

    void LoadEnabled()
    {
        var path = StatePath();

        if (!File.Exists(path))
            return;

        try
        {
            using var doc =
                JsonDocument.Parse(
                    File.ReadAllText(path));

            if (doc.RootElement.TryGetProperty(
                    "enabled",
                    out var enabled))
                _enabled =
                    enabled.ValueKind ==
                    JsonValueKind.True;
        }
        catch
        {
            _enabled = true;
        }
    }

    void SaveEnabled()
    {
        try
        {
            var path = StatePath();
            Directory.CreateDirectory(
                Path.GetDirectoryName(path)!);

            File.WriteAllText(
                path,
                JsonSerializer.Serialize(
                    new
                    {
                        enabled =
                            _enabled
                    }));
        }
        catch (Exception ex)
        {
            _log.LogWarning(
                ex,
                "Train Tracking state could not be saved");
        }
    }

    static int? PositiveInt(
        JsonElement element,
        string property)
    {
        if (!element.TryGetProperty(
                property,
                out var value))
            return null;

        if (value.ValueKind ==
                JsonValueKind.Number &&
            value.TryGetInt32(
                out var number) &&
            number > 0)
            return number;

        return null;
    }

    static string StringValue(
        JsonElement element,
        string property,
        string fallback = "")
    {
        return
            element.TryGetProperty(
                property,
                out var value) &&
            value.ValueKind ==
                JsonValueKind.String
                ? value.GetString() ??
                  fallback
                : fallback;
    }

    static int[] IntArray(
        JsonElement element,
        string property)
    {
        if (!element.TryGetProperty(
                property,
                out var raw) ||
            raw.ValueKind !=
                JsonValueKind.Array)
            return [];

        return raw
            .EnumerateArray()
            .Where(item =>
                item.ValueKind ==
                    JsonValueKind.Number &&
                item.TryGetInt32(
                    out var value) &&
                value > 0)
            .Select(item =>
                item.GetInt32())
            .Distinct()
            .ToArray();
    }

    static void AddTurnoutRequirements(
        JsonElement parent,
        Dictionary<int, bool> result)
    {
        if (parent.ValueKind !=
            JsonValueKind.Object)
            return;

        if (parent.TryGetProperty(
                "turnoutStates",
                out var states) &&
            states.ValueKind ==
                JsonValueKind.Array)
        {
            foreach (var state in
                     states.EnumerateArray())
            {
                if (state.ValueKind !=
                    JsonValueKind.Object)
                    continue;

                var address =
                    PositiveInt(
                        state,
                        "address");

                if (!address.HasValue)
                    continue;

                result[address.Value] =
                    state.TryGetProperty(
                        "closed",
                        out var closed) &&
                    closed.ValueKind ==
                        JsonValueKind.True;
            }
        }

        if (parent.TryGetProperty(
                "turnoutPath",
                out var path) &&
            path.ValueKind ==
                JsonValueKind.Array)
        {
            foreach (var passage in
                     path.EnumerateArray())
                AddTurnoutRequirements(
                    passage,
                    result);
        }
    }

    RouteEntry? ParseRoute(
        JsonElement route)
    {
        if (route.ValueKind !=
            JsonValueKind.Object)
            return null;

        var from =
            PositiveInt(
                route,
                "fromBlockId");
        var to =
            PositiveInt(
                route,
                "toBlockId");

        if (!from.HasValue ||
            !to.HasValue)
            return null;

        var blocks =
            new List<int>();

        if (route.TryGetProperty(
                "blockPath",
                out var blockPath) &&
            blockPath.ValueKind ==
                JsonValueKind.Array)
        {
            foreach (var item in
                     blockPath.EnumerateArray())
            {
                var id =
                    item.ValueKind ==
                        JsonValueKind.Object
                        ? PositiveInt(
                            item,
                            "id")
                        : null;

                if (id.HasValue)
                    blocks.Add(
                        id.Value);
            }
        }

        var parts =
            new List<RoutePart>();

        if (route.TryGetProperty(
                "partPath",
                out var partPath) &&
            partPath.ValueKind ==
                JsonValueKind.Array)
        {
            foreach (var item in
                     partPath.EnumerateArray())
            {
                if (item.ValueKind !=
                    JsonValueKind.Object)
                    continue;

                parts.Add(
                    new RoutePart
                    {
                        NodeName =
                            StringValue(
                                item,
                                "nodeName",
                                "?"),
                        PartKey =
                            StringValue(
                                item,
                                "partKey",
                                ""),
                        PartIndex =
                            PositiveInt(
                                item,
                                "partIndex"),
                        FromSensor =
                            PositiveInt(
                                item,
                                "fromSensor"),
                        ToSensor =
                            PositiveInt(
                                item,
                                "toSensor"),
                        Detectors =
                            IntArray(
                                item,
                                "detectors")
                    });
            }
        }

        var nodes = route.TryGetProperty(
                "nodes",
                out var rawNodes) &&
            rawNodes.ValueKind == JsonValueKind.Array
                ? rawNodes.EnumerateArray()
                    .Where(item => item.ValueKind == JsonValueKind.String)
                    .Select(item => item.GetString() ?? "")
                    .Where(name => name.Length > 0)
                    .ToArray()
                : [];

        var turnouts =
            new Dictionary<int, bool>();

        AddTurnoutRequirements(
            route,
            turnouts);

        var edgeSensorPaths = new List<int[]>();
        if (route.TryGetProperty(
                "edgePath",
                out var edgePath) &&
            edgePath.ValueKind ==
                JsonValueKind.Array)
        {
            foreach (var edge in edgePath.EnumerateArray())
            {
                AddTurnoutRequirements(edge, turnouts);

                var sensors = new List<int>();
                if (edge.ValueKind == JsonValueKind.Object &&
                    edge.TryGetProperty("turnoutPath", out var turnoutPath) &&
                    turnoutPath.ValueKind == JsonValueKind.Array)
                {
                    // turnoutPath is already in physical traversal order.
                    // Resolve each turnout's RAIL occupancy "address", never
                    // its accessory turnoutAddress / turnout1Address.
                    foreach (var passage in turnoutPath.EnumerateArray())
                    {
                        if (passage.ValueKind != JsonValueKind.Object)
                            continue;

                        var elementId = PositiveInt(passage, "elementId");
                        if (!elementId.HasValue ||
                            !_railSensorsByElementId.TryGetValue(
                                elementId.Value, out var occupancySensor))
                            continue;

                        // Consecutive connected turnouts with the same
                        // detector form one virtual occupancy region.
                        if (sensors.Count == 0 || sensors[^1] != occupancySensor)
                            sensors.Add(occupancySensor);
                    }
                }
                edgeSensorPaths.Add(sensors.ToArray());
            }
        }

        return new RouteEntry
        {
            FromBlockId =
                from.Value,
            FromBlockName =
                StringValue(
                    route,
                    "fromBlockName",
                    ""),
            ToBlockId =
                to.Value,
            ToBlockName =
                StringValue(
                    route,
                    "toBlockName",
                    ""),
            BlockPath =
                blocks.ToArray(),
            PartPath =
                parts.ToArray(),
            Nodes = nodes,
            EdgeSensorPaths = edgeSensorPaths.ToArray(),
            Turnouts =
                turnouts
                    .Select(pair =>
                        new TurnoutRequirement(
                            pair.Key,
                            pair.Value))
                    .ToArray(),
            LocoDirection =
                StringValue(
                    route,
                    "locoDirection",
                    "unknown"),
            ArrivalDirection = StringValue(route, "arrivalDirection", "unknown")
        };
    }

    void BuildBlocks(
        JsonElement root)
    {
        _blockSensorToId.Clear();
        _blockIdToSensor.Clear();
        _blockNames.Clear();
        _railSensorsByElementId.Clear();

        if (!root.TryGetProperty(
                "layers",
                out var layers) ||
            layers.ValueKind !=
                JsonValueKind.Array)
            return;

        foreach (var layer in
                 layers.EnumerateArray())
        {
            if (layer.ValueKind !=
                    JsonValueKind.Object ||
                !layer.TryGetProperty(
                    "elements",
                    out var elements) ||
                elements.ValueKind !=
                    JsonValueKind.Array)
                continue;

            foreach (var element in
                     elements.EnumerateArray())
            {
                if (element.ValueKind != JsonValueKind.Object)
                    continue;

                var type = StringValue(element, "type");
                // Mirror the Routes Preview rail-element occupancy lookup.
                // A turnout's accessory address must never become a sensor.
                if (type is "trackstraight" or "trackbridge" or
                    "trackdirection" or "trackend" or "trackcorner" or
                    "trackcurve" or "trackcrossing" or "tracklevelcrossing" or
                    "trackturnoutdoublesingle" or "trackturnoutleft" or "trackturnoutright" or
                    "trackturnouttwoway" or "trackturnouttreeway" or
                    "trackturnoutdouble")
                {
                    var elementId = PositiveInt(element, "id");
                    var railSensor = PositiveInt(element, "address");
                    if (elementId.HasValue &&
                        railSensor is >= 1 and <= 65535)
                        _railSensorsByElementId[elementId.Value] =
                            railSensor.Value;
                }

                if (!string.Equals(type, "trackblock",
                        StringComparison.Ordinal))
                    continue;

                var blockId =
                    PositiveInt(
                        element,
                        "id");

                if (!blockId.HasValue)
                    continue;

                var sensor =
                    PositiveInt(
                        element,
                        "sensorAddress");

                var name =
                    StringValue(
                        element,
                        "name",
                        "Block " +
                        blockId.Value)
                    .Trim();

                _blockNames[
                    blockId.Value] =
                    name.Length > 0
                        ? name
                        : "Block " +
                          blockId.Value;

                if (sensor.HasValue)
                {
                    _blockSensorToId[
                        sensor.Value] =
                        blockId.Value;

                    _blockIdToSensor[
                        blockId.Value] =
                        sensor.Value;
                }
            }
        }
    }

    // routeTable entries have ordered "nodes" but currently no "partPath".
    // Resolve their intermediate sensors using the same saved graph nodes and
    // ordinary rail-element occupancy addresses used by Routes Preview.
    void BuildNodeSensors(JsonElement topology)
    {
        _nodeSensors.Clear();
        if (!topology.TryGetProperty("graph", out var graph) ||
            graph.ValueKind != JsonValueKind.Object ||
            !graph.TryGetProperty("nodes", out var nodes) ||
            nodes.ValueKind != JsonValueKind.Array)
            return;

        foreach (var node in nodes.EnumerateArray())
        {
            if (node.ValueKind != JsonValueKind.Object)
                continue;

            var name = StringValue(node, "name");
            if (name.Length == 0)
                continue;

            var addresses = new HashSet<int>();
            if (node.TryGetProperty("detectors", out var detectors) &&
                detectors.ValueKind == JsonValueKind.Array)
            {
                foreach (var detector in detectors.EnumerateArray())
                {
                    if (detector.ValueKind != JsonValueKind.Object)
                        continue;
                    var address = PositiveInt(detector, "address");
                    if (address is >= 1 and <= 65535)
                        addresses.Add(address.Value);
                }
            }

            foreach (var id in IntArray(node, "elementIds"))
                if (_railSensorsByElementId.TryGetValue(id, out var address))
                    addresses.Add(address);

            _nodeSensors[name] = addresses.OrderBy(value => value).ToArray();
        }
    }

    void ValidateTopology(
        JsonElement? topology)
    {
        var issues =
            new List<string>();
        var warnings =
            new List<string>();

        foreach (var pair in
                 _blockNames)
            if (!_blockIdToSensor.ContainsKey(
                    pair.Key))
                issues.Add(
                    "Block \"" +
                    pair.Value +
                    (_layout.ReedDetectionMode ? "\" has no point sensor." : "\" has no occupancy sensor."));

        if (!_layout.ReedDetectionMode && _routes.Count == 0)
            issues.Add(
                "Route graph has no routes.");

        if (!_layout.ReedDetectionMode &&
            topology.HasValue &&
            topology.Value.ValueKind ==
                JsonValueKind.Object &&
            topology.Value.TryGetProperty(
                "graph",
                out var graph) &&
            graph.ValueKind ==
                JsonValueKind.Object &&
            graph.TryGetProperty(
                "nodes",
                out var nodes) &&
            nodes.ValueKind ==
                JsonValueKind.Array)
        {
            foreach (var node in
                     nodes.EnumerateArray())
            {
                var nodeName =
                    StringValue(
                        node,
                        "name",
                        "?");

                if (!node.TryGetProperty(
                        "sectionParts",
                        out var parts) ||
                    parts.ValueKind !=
                        JsonValueKind.Array)
                    continue;

                foreach (var part in
                         parts.EnumerateArray())
                {
                    if (IntArray(
                            part,
                            "detectors")
                        .Length >
                        0)
                        continue;

                    var partName =
                        StringValue(
                            part,
                            "key",
                            "");

                    if (partName.Length == 0 &&
                        part.TryGetProperty(
                            "index",
                            out var index))
                        partName =
                            index.ToString();

                    warnings.Add(
                        "SectionPart \"" +
                        nodeName +
                        " / " +
                        (partName.Length > 0
                            ? partName
                            : "?") +
                        "\" has no sensor; tracking will be less precise there.");
                }
            }
        }

        _readinessIssues =
            issues.ToArray();
        _readinessWarnings =
            warnings.ToArray();
        _ready =
            issues.Count == 0;
    }

    public void RefreshTopology()
    {
        lock (_gate)
        {
            _routes.Clear();
            _nodeSensors.Clear();

            var path =
                LayoutPath();

            if (!File.Exists(path))
            {
                _ready = false;
                _readinessIssues =
                    ["Layout file not found."];
                _readinessWarnings =
                    [];
                return;
            }

            try
            {
                _layoutStampUtc =
                    File.GetLastWriteTimeUtc(
                        path);

                using var doc =
                    JsonDocument.Parse(
                        File.ReadAllText(path));

                var root =
                    doc.RootElement;

                BuildBlocks(
                    root);

                JsonElement? topology =
                    null;

                if (root.TryGetProperty(
                        "routeTopology",
                        out var rawTopology) &&
                    rawTopology.ValueKind ==
                        JsonValueKind.Object)
                {
                    topology =
                        rawTopology.Clone();

                    BuildNodeSensors(rawTopology);

                    if (rawTopology.TryGetProperty(
                            "routeTable",
                            out var table) &&
                        table.ValueKind ==
                            JsonValueKind.Array)
                    {
                        foreach (var route in
                                 table.EnumerateArray())
                        {
                            var parsed =
                                ParseRoute(
                                    route);

                            if (parsed is not
                                null)
                                _routes.Add(
                                    parsed);
                        }
                    }
                }

                ValidateTopology(
                    topology);

                WriteLog(
                    _ready
                        ? "info"
                        : "warn",
                    _ready
                        ? "Tracking topology ready: " +
                          _routes.Count +
                          " routes, " +
                          _blockSensorToId.Count +
                          " block sensors."
                        : "Tracking cannot start: " +
                          string.Join(
                              " ",
                              _readinessIssues));
            }
            catch (Exception ex)
            {
                _ready = false;
                _readinessIssues =
                    [ex.Message];
                _readinessWarnings =
                    [];

                WriteLog(
                    "error",
                    "Tracking topology load failed: " +
                    ex.Message);
            }
        }

        SeedFromBlocks();
        Publish();
    }

    void EnsureTopologyCurrent()
    {
        var path =
            LayoutPath();

        if (!File.Exists(path))
            return;

        var stamp =
            File.GetLastWriteTimeUtc(
                path);

        if (stamp !=
            _layoutStampUtc)
            RefreshTopology();
    }

    void SeedSensorsFromRuntime()
    {
        lock (_gate)
        {
            var sensors =
                _blockIdToSensor.Values
                    .Concat(
                        _routes.SelectMany(
                            RouteSensorPath))
                    .Distinct()
                    .ToArray();

            foreach (var sensor in
                     sensors)
                if (sensor is >= 1 and <= 65535 &&
                    _layout.TryGetSensorState(
                        (ushort)sensor,
                        out var on))
                    _sensorStates[
                        sensor] =
                        on;
        }
    }

    Dictionary<int, (string? LocoId, int LocoAddress)>
        ReadBlockAssignments()
    {
        var result =
            new Dictionary<
                int,
                (string? LocoId,
                 int LocoAddress)>();

        var element =
            JsonSerializer.SerializeToElement(
                _layout.BlockSnapshot());

        if (element.ValueKind !=
            JsonValueKind.Object)
            return result;

        foreach (var property in
                 element.EnumerateObject())
        {
            if (!int.TryParse(
                    property.Name,
                    out var blockId) ||
                property.Value.ValueKind !=
                    JsonValueKind.Object)
                continue;

            var state =
                property.Value;

            var address =
                state.TryGetProperty(
                    "locoAddress",
                    out var addressElement) &&
                addressElement.TryGetInt32(
                    out var locoAddress)
                    ? locoAddress
                    : 0;

            var locoId =
                state.TryGetProperty(
                    "locoId",
                    out var idElement) &&
                idElement.ValueKind ==
                    JsonValueKind.String
                    ? idElement.GetString()
                    : null;

            result[blockId] =
                (locoId, address);
        }

        return result;
    }

    void SeedFromBlocks()
    {
        EnsureTopologyCurrent();

        var assignments =
            ReadBlockAssignments();

        lock (_gate)
        {
            var assignedLocos =
                new HashSet<int>();

            foreach (var pair in
                     assignments)
            {
                var blockId =
                    pair.Key;
                var locoAddress =
                    pair.Value.LocoAddress;

                if (locoAddress <= 0)
                    continue;

                assignedLocos.Add(
                    locoAddress);

                var sensor =
                    _blockIdToSensor
                        .GetValueOrDefault(
                            blockId,
                            0);

                _tracking.TryGetValue(
                    locoAddress,
                    out var current);

                var blockChanged =
                    current?.CurrentBlockId !=
                    blockId;

                // Movement can commit an arrival while the ON notification is
                // still reaching us. Check the same live state as ArrivalSatisfied;
                // keep _sensorStates for edge detection in OnLayoutChanged.
                if (!_layout.ReedDetectionMode &&
                    current is not null &&
                    blockChanged &&
                    _movement.IsLocoManaged(
                        locoAddress) &&
                    (sensor is < 1 or > ushort.MaxValue ||
                     !_layout.TryGetSensorState((ushort)sensor, out var occupied) ||
                     !occupied))
                {
                    WriteLog(
                        "warn",
                        "Tracking ignored premature Movement block assignment for loco #" +
                        locoAddress +
                        ": " +
                        BlockName(
                            blockId) +
                        " / sensor " +
                        (sensor > 0
                            ? "#" +
                              sensor
                            : "NONE") +
                        " is not ON.");

                    continue;
                }

                if (blockChanged || _layout.ReedDetectionMode)
                    _committedRoutes.Remove(
                        locoAddress);

                var state =
                    current ??
                    new TrackingState
                    {
                        LocoAddress =
                            locoAddress,
                        UpdatedAt =
                            NowMs()
                    };

                state.LocoId =
                    pair.Value.LocoId ??
                    state.LocoId;
                state.CurrentBlockId =
                    blockId;
                state.CurrentBlockName =
                    BlockName(
                        blockId);

                if (_layout.ReedDetectionMode)
                {
                    // In point-detector mode, SetBlock is authoritative.
                    // Neither retained ON inputs nor a previous inferred
                    // section may be presented as physical occupancy.
                    state.CurrentSensors.Clear();
                    state.CurrentSectionParts.Clear();
                    if (blockChanged)
                        state.LastSensor = null; // Updated only by an actual ON report.
                    state.Confidence = "certain";
                    state.UpdatedAt = NowMs();
                }
                else if (sensor > 0 &&
                    (blockChanged ||
                     !state.LastSensor.HasValue))
                {
                    state.LastSensor =
                        sensor;

                    if (!state.CurrentSensors.Contains(
                            sensor))
                        state.CurrentSensors.Add(
                            sensor);

                    AddRecentSensor(
                        state,
                        sensor);

                    state.Confidence =
                        "certain";
                    state.UpdatedAt =
                        NowMs();
                }

                _tracking[
                    locoAddress] =
                    state;
            }

            foreach (var address in
                     _tracking.Keys
                         .Where(address =>
                             !assignedLocos.Contains(
                                 address))
                         .ToArray())
            {
                // Only explicit layout removal clears orientation. Tracking snapshots can lag a transfer.
                _tracking.Remove(
                    address);
                _committedRoutes.Remove(
                    address);
            }
        }
    }

    string BlockName(
        int blockId) =>
        _blockNames.TryGetValue(
            blockId,
            out var name)
            ? name
            : "Block " +
              blockId;

    static void AddRecentSensor(
        TrackingState state,
        int sensor)
    {
        if (state.RecentSensorPath
                .LastOrDefault() !=
            sensor)
            state.RecentSensorPath.Add(
                sensor);

        while (state.RecentSensorPath.Count >
               MaxRecentSensors)
            state.RecentSensorPath.RemoveAt(
                0);
    }

    bool RouteMatchesTurnouts(
        RouteEntry route)
    {
        foreach (var turnout in
                 route.Turnouts)
        {
            if (turnout.Address is < 1 or > 65535 ||
                !_layout.TryGetConfirmedTurnoutClosed(
                    (ushort)turnout.Address,
                    out var closed) ||
                closed !=
                    turnout.Closed)
                return false;
        }

        return true;
    }

    RouteEntry[] DirectRoutesFromBlock(
        int fromBlockId,
        string direction)
    {
        return _routes
            .Where(route =>
                route.FromBlockId ==
                    fromBlockId &&
                string.Equals(
                    route.LocoDirection,
                    direction,
                    StringComparison.OrdinalIgnoreCase) &&
                route.BlockPath.Length ==
                    2 &&
                route.BlockPath[0] ==
                    fromBlockId &&
                route.BlockPath[1] ==
                    route.ToBlockId &&
                RouteMatchesTurnouts(
                    route))
            .ToArray();
    }

    int[] RouteSensorPath(
        RouteEntry route)
    {
        var values =
            new List<int>();

        if (_blockIdToSensor.TryGetValue(
                route.FromBlockId,
                out var fromSensor))
            values.Add(
                fromSensor);

        if (route.PartPath.Length > 0)
        {
            // Preserve the ordering of layouts that already carry partPath.
            foreach (var part in route.PartPath)
            {
                if (part.FromSensor.HasValue)
                    values.Add(part.FromSensor.Value);
                values.AddRange(part.Detectors);
                if (part.ToSensor.HasValue)
                    values.Add(part.ToSensor.Value);
            }
        }
        else
        {
            // Interleave graph node sensors with the traversed edge's
            // turnout-occupancy regions. Nodes alone omit sensors on
            // directly connected turnouts (e.g. #30/#31 -> #1021).
            // The saved edgePath/turnoutPath already contains the exact
            // traversed turnout sequence for each route direction.
            for (var i = 0; i < route.Nodes.Length; i++)
            {
                if (_nodeSensors.TryGetValue(
                        route.Nodes[i], out var detectors))
                    values.AddRange(detectors);

                if (i < route.EdgeSensorPaths.Length)
                    values.AddRange(route.EdgeSensorPaths[i]);
            }
        }

        if (_blockIdToSensor.TryGetValue(
                route.ToBlockId,
                out var toSensor))
            values.Add(
                toSensor);

        return values
            .Where(value =>
                value > 0)
            .Distinct()
            .ToArray();
    }

    string[] SectionPartsForSensors(
        RouteEntry route,
        IEnumerable<int> sensors)
    {
        var active =
            sensors.ToHashSet();

        if (route.PartPath.Length == 0)
            return route.Nodes
                .Where(name =>
                    _nodeSensors.TryGetValue(name, out var nodeSensors) &&
                    nodeSensors.Any(active.Contains))
                .Distinct(StringComparer.Ordinal)
                .ToArray();

        return route.PartPath
            .Where(part =>
                part.FromSensor.HasValue &&
                    active.Contains(
                        part.FromSensor.Value) ||
                part.ToSensor.HasValue &&
                    active.Contains(
                        part.ToSensor.Value) ||
                part.Detectors.Any(
                    active.Contains))
            .Select(part =>
                (part.NodeName.Length > 0
                    ? part.NodeName
                    : "?") +
                " / " +
                (part.PartKey.Length > 0
                    ? part.PartKey
                    : part.PartIndex?.ToString() ??
                      "?"))
            .Distinct(
                StringComparer.Ordinal)
            .ToArray();
    }

    string LocoDirection(
        int locoAddress)
    {
        var decoderForward = !_hubState.Locos.TryGetValue(locoAddress, out var loco) || loco.Forward;
        return _hubState.ToLayoutForward(locoAddress, decoderForward)
            ? "forward"
            : "reverse";
    }

    void CommitManualArrivalOrientation(TrackingState state, RouteEntry route)
    {
        if (route.ArrivalDirection is not ("forward" or "reverse") ||
            route.LocoDirection is not ("forward" or "reverse") ||
            !_hubState.Locos.TryGetValue(state.LocoAddress, out var loco))
            return;

        var reversed = loco.Forward != (route.ArrivalDirection == "forward");
        _hubState.SetLocoOrientationReversed(state.LocoAddress, reversed);
    }

    bool LocoMoving(
        int locoAddress)
    {
        return _hubState.Locos.TryGetValue(
                   locoAddress,
                   out var loco) &&
               loco.Speed > 0;
    }

    Candidate? CandidateFromRoute(
        TrackingState tracking,
        RouteEntry route,
        int sensor,
        bool returningToSource = false)
    {
        var path =
            RouteSensorPath(
                route);

        // Reversing between blocks traverses the committed path backwards.
        // Changing direction alone must never change the assigned block.
        if (returningToSource)
            path = path.Reverse().ToArray();

        var targetIndex =
            Array.IndexOf(
                path,
                sensor);

        if (targetIndex < 0)
            return null;

        int? anchor =
            tracking.LastSensor;

        if (!anchor.HasValue &&
            tracking.CurrentBlockId.HasValue &&
            _blockIdToSensor.TryGetValue(
                tracking.CurrentBlockId.Value,
                out var blockSensor))
            anchor =
                blockSensor;

        var anchorIndex =
            anchor.HasValue
                ? Array.LastIndexOf(
                    path,
                    anchor.Value)
                : -1;

        if (anchorIndex >=
            targetIndex)
            return null;

        return new Candidate(
            tracking,
            route,
            path,
            targetIndex,
            returningToSource);
    }

    Candidate[] CandidatesForSensor(
        TrackingState tracking,
        int sensor)
    {
        if (!tracking.CurrentBlockId.HasValue ||
            !LocoMoving(
                tracking.LocoAddress))
            return [];

        var direction =
            LocoDirection(
                tracking.LocoAddress);

        if (_committedRoutes.TryGetValue(
                tracking.LocoAddress,
                out var committed) &&
            committed.FromBlockId == tracking.CurrentBlockId)
        {
            var originalDirection = string.Equals(
                committed.LocoDirection,
                direction,
                StringComparison.OrdinalIgnoreCase);
            var returningToSource =
                !originalDirection &&
                (committed.LocoDirection is "forward" or "reverse") &&
                (direction is "forward" or "reverse");

            // Retain normal forward tracking. Returning requires the current
            // turnout positions to remain consistent with the path traversed.
            if (originalDirection ||
                (returningToSource && RouteMatchesTurnouts(committed)))
            {
                var candidate = CandidateFromRoute(
                    tracking,
                    committed,
                    sensor,
                    returningToSource);

                if (candidate is not null)
                    return [candidate];
            }
        }

        return DirectRoutesFromBlock(
                tracking.CurrentBlockId.Value,
                direction)
            .Select(route =>
                CandidateFromRoute(
                    tracking,
                    route,
                    sensor))
            .Where(candidate =>
                candidate is not null)
            .Cast<Candidate>()
            .ToArray();
    }

    // Diagnostics only: explain a rejected intermediate sensor without
    // changing the candidate selection or any train-control decisions.
    string ExplainRejectedSensor(int sensor)
    {
        if (_tracking.Count == 0)
            return "No tracked locomotives.";

        return string.Join("; ", _tracking.Values.Select(tracking =>
        {
            var loco = tracking.LocoAddress;
            if (!tracking.CurrentBlockId.HasValue)
                return "Loco #" + loco + ": current block unknown";

            var source = tracking.CurrentBlockId.Value;
            var direction = LocoDirection(loco);
            var speed = _hubState.Locos.TryGetValue(loco, out var feedback)
                ? feedback.Speed : 0;
            var prefix = "Loco #" + loco + " at " + BlockName(source) +
                " (" + direction + ", speed " + speed +
                ", last sensor " + (tracking.LastSensor?.ToString() ?? "none") + "): ";

            if (speed <= 0)
                return prefix + "speed is zero; not considered moving";

            if (_committedRoutes.TryGetValue(loco, out var committed) &&
                committed.FromBlockId == source &&
                !string.Equals(committed.LocoDirection, direction,
                    StringComparison.OrdinalIgnoreCase) &&
                (committed.LocoDirection is "forward" or "reverse") &&
                (direction is "forward" or "reverse"))
            {
                var backPath = RouteSensorPath(committed).Reverse().ToArray();
                if (!RouteMatchesTurnouts(committed))
                    return prefix + "returning on " + BlockName(source) +
                        " <- " + BlockName(committed.ToBlockId) +
                        ", but turnout state no longer matches committed route";
                if (!backPath.Contains(sensor))
                    return prefix + "sensor #" + sensor +
                        " not on committed return path [" +
                        string.Join(" -> ", backPath) + "]";
                if (CandidateFromRoute(tracking, committed, sensor, true) is null)
                    return prefix + "return path sensor ordering rejected [" +
                        string.Join(" -> ", backPath) + "]";
                return prefix + "return-path candidate exists (check competing locomotives)";
            }

            var outgoing = _routes.Where(route =>
                route.FromBlockId == source &&
                route.BlockPath.Length == 2 &&
                route.BlockPath[0] == source &&
                route.BlockPath[1] == route.ToBlockId).ToArray();

            if (outgoing.Length == 0)
                return prefix + "no direct outgoing route in saved graph";

            var directed = outgoing.Where(route =>
                string.Equals(route.LocoDirection, direction,
                    StringComparison.OrdinalIgnoreCase)).ToArray();

            if (directed.Length == 0)
                return prefix + "no route in " + direction +
                    " direction; available: " +
                    string.Join(", ", outgoing.Select(route =>
                        route.ToBlockName ?? BlockName(route.ToBlockId)));

            var containing = directed.Where(route =>
                RouteSensorPath(route).Contains(sensor)).ToArray();

            if (containing.Length == 0)
                return prefix + "sensor #" + sensor +
                    " is absent from " + directed.Length +
                    " outgoing route sensor path(s): " +
                    string.Join(" | ", directed.Select(route =>
                        (route.ToBlockName ?? BlockName(route.ToBlockId)) +
                        " [" + string.Join(" -> ", RouteSensorPath(route)) + "]"));

            var details = containing.Select(route =>
            {
                var routeName = BlockName(source) + " -> " +
                    (route.ToBlockName ?? BlockName(route.ToBlockId));
                var badTurnouts = route.Turnouts.Where(turnout =>
                    turnout.Address is < 1 or > 65535 ||
                    !_layout.TryGetConfirmedTurnoutClosed((ushort)turnout.Address, out var actual) ||
                    actual != turnout.Closed)
                    .Select(turnout =>
                    {
                        bool actual = false;
                        var known = turnout.Address is >= 1 and <= 65535 &&
                            _layout.TryGetConfirmedTurnoutClosed((ushort)turnout.Address,
                                out actual);
                        return "turnout #" + turnout.Address +
                            " expected " + (turnout.Closed ? "Closed" : "Thrown") +
                            ", actual " + (known
                                ? (actual ? "Closed" : "Thrown") : "UNKNOWN");
                    }).ToArray();

                if (badTurnouts.Length > 0)
                    return routeName + ": " + string.Join(", ", badTurnouts);

                if (CandidateFromRoute(tracking, route, sensor) is null)
                    return routeName + ": sensor ordering rejected (last #" +
                        (tracking.LastSensor?.ToString() ?? "none") + ")";

                return routeName + ": candidate exists (check competing locomotives)";
            });

            return prefix + string.Join(" | ", details);
        }));
    }

    void HandleSensorOn(
        int sensor)
    {
        if (!_enabled ||
            !_ready)
            return;

        Candidate[] unique;
        int[] ambiguous;

        lock (_gate)
        {
            var candidates =
                new List<Candidate>();
            var ambiguousLocos =
                new List<int>();

            foreach (var tracking in
                     _tracking.Values)
            {
                var matches =
                    CandidatesForSensor(
                        tracking,
                        sensor);

                if (matches.Length == 1)
                    candidates.Add(
                        matches[0]);
                else if (matches.Length > 1)
                {
                    tracking.Confidence =
                        "ambiguous";
                    tracking.UpdatedAt =
                        NowMs();
                    ambiguousLocos.Add(
                        tracking.LocoAddress);
                }
            }

            unique =
                candidates.ToArray();
            ambiguous =
                ambiguousLocos.ToArray();

            if (ambiguous.Length > 0 ||
                unique.Length > 1)
            {
                foreach (var address in
                         ambiguous
                             .Concat(
                                 unique.Select(
                                     candidate =>
                                         candidate.Tracking
                                             .LocoAddress))
                             .Distinct())
                    if (_tracking.TryGetValue(
                            address,
                            out var trackedState))
                    {
                        trackedState.Confidence =
                            "ambiguous";
                        trackedState.UpdatedAt =
                            NowMs();
                    }

                WriteLog(
                    "warn",
                    "Sensor #" +
                    sensor +
                    " -> ON is ambiguous.");

                return;
            }

            if (unique.Length != 1)
            {
                WriteLog(
                    "warn",
                    "Sensor #" +
                    sensor +
                    " -> ON: no moving tracked locomotive matches graph + direction + turnout state. " +
                    ExplainRejectedSensor(sensor));

                return;
            }

            var candidate =
                unique[0];
            var state =
                candidate.Tracking;

            _committedRoutes[
                state.LocoAddress] =
                candidate.Route;

            if (!state.CurrentSensors.Contains(
                    sensor))
                state.CurrentSensors.Add(
                    sensor);

            state.CurrentSectionParts.Clear();
            state.CurrentSectionParts.AddRange(
                SectionPartsForSensors(
                    candidate.Route,
                    state.CurrentSensors));

            state.LastSensor =
                sensor;
            AddRecentSensor(
                state,
                sensor);
            state.Confidence =
                "likely";
            state.UpdatedAt =
                NowMs();

            var expectedArrivalBlockId = candidate.ReturningToSource
                ? candidate.Route.FromBlockId
                : candidate.Route.ToBlockId;

            if (_blockSensorToId.TryGetValue(
                    sensor,
                    out var destinationBlockId) &&
                destinationBlockId == expectedArrivalBlockId)
            {
                state.CurrentBlockId =
                    destinationBlockId;
                state.CurrentBlockName =
                    BlockName(
                        destinationBlockId);
                state.Confidence =
                    "certain";
                state.CurrentSectionParts.Clear();
                _committedRoutes.Remove(
                    state.LocoAddress);

                if (!candidate.ReturningToSource &&
                    !_movement.IsLocoManaged(state.LocoAddress))
                {
                    // Do not overwrite a reservation held by another locomotive.
                    var reservedForOtherLoco = _layout.BlocksForPersistence()
                        .Any(block => block.Id == destinationBlockId &&
                            ((block.TargetOnly && block.TargetLocoAddress != state.LocoAddress) ||
                             (block.LocoAddress > 0 && block.LocoAddress != state.LocoAddress)));
                    if (!reservedForOtherLoco)
                    {
                        if (_layout.SetBlock(
                            (ushort)destinationBlockId,
                            state.LocoId ?? "",
                            (ushort)state.LocoAddress))
                            CommitManualArrivalOrientation(state, candidate.Route);
                    }
                    else
                        WriteLog("warn",
                            "Tracked loco #" + state.LocoAddress +
                            " reached a block reserved for another locomotive: " +
                            destinationBlockId + ".");
                }

                WriteLog(
                    "match",
                    "Tracked loco #" +
                    state.LocoAddress +
                    (candidate.ReturningToSource ? " returned to " : " into ") +
                    state.CurrentBlockName +
                    " via sensor #" +
                    sensor +
                    ".");
            }
            else
            {
                WriteLog(
                    "match",
                    "Tracked loco #" +
                    state.LocoAddress +
                    (candidate.ReturningToSource ? " returning via sensor #" : " at sensor #") +
                    sensor +
                    ".");
            }
        }

        Publish();
    }

    // Point contacts are arrival events, not sustained occupancy.
    // Only a unique, directly reachable destination block may promote a
    // manually driven locomotive. Dispatcher-managed locomotives retain
    // their separate target-reservation handling in LayoutRuntime.
    void HandleManualReedArrival(int sensor)
    {
        if (!_enabled || !_ready || _routes.Count == 0)
            return;

        if (!_blockSensorToId.TryGetValue(sensor, out var destinationBlockId))
            return;

        lock (_gate)
        {
            var blocks = _layout.BlocksForPersistence();
            var destination = blocks.Where(block => block.SensorAddress == sensor).ToArray();
            if (destination.Length != 1 || destination[0].Id != destinationBlockId)
            {
                WriteLog("warn", "Reed #" + sensor +
                    " cannot identify a unique destination block.");
                return;
            }

            // A pulse from a locomotive's already assigned block is not
            // evidence that the locomotive moved to a different block.
            if (_tracking.Values.Any(state =>
                state.CurrentBlockId == destinationBlockId &&
                state.LocoAddress == destination[0].LocoAddress &&
                state.LocoAddress > 0))
                return;

            var candidates = _tracking.Values
                .Where(state => !_movement.IsLocoManaged(state.LocoAddress))
                .SelectMany(state => _routes
                    .Where(route => state.CurrentBlockId.HasValue &&
                        route.FromBlockId == state.CurrentBlockId.Value &&
                        route.ToBlockId == destinationBlockId &&
                        route.BlockPath.Length == 2 &&
                        string.Equals(route.LocoDirection, LocoDirection(state.LocoAddress),
                            StringComparison.OrdinalIgnoreCase) &&
                        RouteMatchesTurnouts(route))
                    .Select(route => CandidateFromRoute(state, route, sensor))
                    .Where(candidate => candidate is not null)
                    .Cast<Candidate>()
                    .GroupBy(candidate => candidate.Route.ArrivalDirection == "unknown"
                        ? candidate.Route.LocoDirection : candidate.Route.ArrivalDirection)
                    .Select(group => group.First()))
                .ToArray();

            if (candidates.Length != 1)
            {
                WriteLog("warn", "Reed #" + sensor + " at " +
                    BlockName(destinationBlockId) + ": " +
                    (candidates.Length == 0
                        ? _tracking.Count == 0
                            ? "no locomotive assigned to a starting block."
                            : "no matching route for tracked locomotives: " +
                              string.Join("; ", _tracking.Values.Select(state =>
                              {
                                  var from = state.CurrentBlockId;
                                  if (!from.HasValue)
                                      return "#" + state.LocoAddress + " has no source block";
                                  var routes = _routes.Where(route =>
                                      route.FromBlockId == from.Value &&
                                      route.ToBlockId == destinationBlockId &&
                                      route.BlockPath.Length == 2).ToArray();
                                  if (routes.Length == 0)
                                      return "#" + state.LocoAddress + " from " +
                                          BlockName(from.Value) + ": no direct route";
                                  if (!routes.Any(route => string.Equals(route.LocoDirection,
                                          LocoDirection(state.LocoAddress), StringComparison.OrdinalIgnoreCase)))
                                      return "#" + state.LocoAddress + " from " + BlockName(from.Value) +
                                          ": direction mismatch (loco " + LocoDirection(state.LocoAddress) +
                                          ", routes " + string.Join("/", routes.Select(route =>
                                              route.LocoDirection).Distinct()) + ")";
                                  var directionRoutes = routes.Where(route =>
                                      string.Equals(route.LocoDirection,
                                          LocoDirection(state.LocoAddress),
                                          StringComparison.OrdinalIgnoreCase)).ToArray();
                                  var turnoutMatches = directionRoutes.Where(RouteMatchesTurnouts).ToArray();
                                  if (turnoutMatches.Length == 0)
                                  {
                                      var mismatchDetails = directionRoutes.Select(route =>
                                          string.Join(", ", route.Turnouts.Where(turnout =>
                                          {
                                              return turnout.Address is < 1 or > 65535 ||
                                                  !_layout.TryGetConfirmedTurnoutClosed((ushort)turnout.Address, out var actual) ||
                                                  actual != turnout.Closed;
                                          }).Select(turnout =>
                                          {
                                              bool actual = false;
                                              var known = turnout.Address is >= 1 and <= 65535 &&
                                                  _layout.TryGetConfirmedTurnoutClosed((ushort)turnout.Address, out actual);
                                              return "#" + turnout.Address + " expected " +
                                                  (turnout.Closed ? "Closed" : "Thrown") +
                                                  ", actual " + (known
                                                      ? (actual ? "Closed" : "Thrown") : "UNKNOWN");
                                          }))).Where(detail => detail.Length > 0).Distinct().ToArray();
                                      return "#" + state.LocoAddress + " from " + BlockName(from.Value) +
                                          ": turnout mismatch [" + string.Join(" | ", mismatchDetails) + "]";
                                  }
                                  return "#" + state.LocoAddress + ": sensor order mismatch";
                              }))
                        : "multiple possible locomotives; no block assignment changed."));
                return;
            }

            var candidate = candidates[0];
            var state = candidate.Tracking;
            var target = destination[0];

            // A reserved/occupied destination must never be overwritten.
            if (target.HasRuntimeState &&
                (target.TargetOnly || target.LocoAddress != state.LocoAddress))
            {
                WriteLog("warn", "Reed #" + sensor + ": destination " +
                    BlockName(destinationBlockId) + " is already reserved or occupied.");
                return;
            }

            // SetBlock atomically transfers this locomotive from its old block.
            // Its blockStateChanged event will re-seed tracking from the
            // authoritative runtime assignments.
            if (!_layout.SetBlock((ushort)destinationBlockId,
                state.LocoId ?? "", (ushort)state.LocoAddress))
            {
                WriteLog("warn", "Reed #" + sensor +
                    ": manual block transfer was rejected.");
                return;
            }

            CommitManualArrivalOrientation(state, candidate.Route);

            // SeedFromBlocks is called synchronously by SetBlock.
            if (_tracking.TryGetValue(state.LocoAddress, out var updated))
            {
                updated.LastSensor = sensor;
                AddRecentSensor(updated, sensor);
                updated.CurrentSensors.Clear();
                updated.CurrentSectionParts.Clear();
                updated.Confidence = "certain";
                updated.UpdatedAt = NowMs();
            }

            WriteLog("match", "Manual reed tracking: loco #" +
                state.LocoAddress + " arrived at " +
                BlockName(destinationBlockId) + " via sensor #" + sensor + ".");
        }
    }

    void HandleSensorOff(
        int sensor)
    {
        lock (_gate)
        {
            foreach (var state in
                     _tracking.Values)
            {
                if (!state.CurrentSensors.Remove(
                        sensor))
                    continue;

                if (_committedRoutes.TryGetValue(
                        state.LocoAddress,
                        out var route))
                {
                    state.CurrentSectionParts.Clear();
                    state.CurrentSectionParts.AddRange(
                        SectionPartsForSensors(
                            route,
                            state.CurrentSensors));
                }
                else
                {
                    state.CurrentSectionParts.Clear();
                }

                state.UpdatedAt =
                    NowMs();
            }
        }

        Publish();
    }

    void OnLayoutChanged(
        string type,
        object data)
    {
        EnsureTopologyCurrent();

        var element =
            JsonSerializer.SerializeToElement(
                data);

        if (string.Equals(
                type,
                "sensorChanged",
                StringComparison.Ordinal))
        {
            var address =
                PositiveInt(
                    element,
                    "address");

            if (!address.HasValue)
                return;

            var on =
                element.TryGetProperty(
                    "on",
                    out var onElement) &&
                onElement.ValueKind ==
                    JsonValueKind.True;

            bool? previous;

            lock (_gate)
            {
                previous =
                    _sensorStates.TryGetValue(
                        address.Value,
                        out var old)
                        ? old
                        : null;

                _sensorStates[
                    address.Value] =
                    on;
            }

            if (_layout.ReedDetectionMode)
            {
                // Automatic Movements are promoted by LayoutRuntime using
                // their Dispatcher target. Manual locomotives may instead
                // use a uniquely matching direct graph route at a point
                // detector; intermediate detectors never transfer a block.
                if (on)
                {
                    HandleManualReedArrival(address.Value);
                    var assigned = ReadBlockAssignments();
                    lock (_gate)
                    {
                        var blockId = _blockSensorToId.GetValueOrDefault(address.Value);
                        if (blockId > 0 &&
                            assigned.TryGetValue(blockId, out var block) &&
                            block.LocoAddress > 0 &&
                            _tracking.TryGetValue(block.LocoAddress, out var state) &&
                            state.CurrentBlockId == blockId)
                        {
                            state.LastSensor = address.Value;
                            AddRecentSensor(state, address.Value);
                            state.CurrentSensors.Clear();
                            state.CurrentSectionParts.Clear();
                            state.Confidence = "certain";
                            state.UpdatedAt = NowMs();
                        }
                    }
                }
                Publish();
                return;
            }

            if (!previous.HasValue ||
                previous.Value ==
                    on)
            {
                Publish();
                return;
            }

            if (on)
                HandleSensorOn(
                    address.Value);
            else
                HandleSensorOff(
                    address.Value);

            return;
        }

        if (string.Equals(
                type,
                "blockStateChanged",
                StringComparison.Ordinal))
        {
            SeedFromBlocks();
            Publish();
            return;
        }

        if (string.Equals(
                type,
                "turnoutChanged",
                StringComparison.Ordinal) ||
            string.Equals(
                type,
                "accessoryChanged",
                StringComparison.Ordinal) ||
            string.Equals(
                type,
                "signalAspectChanged",
                StringComparison.Ordinal) ||
            string.Equals(
                type,
                "vpinChanged",
                StringComparison.Ordinal))
            Publish();
    }

    void SyncPredictions()
    {
        // Reed mode's only authoritative next-block information is the
        // Dispatcher target reservation, not a guessed graph route.
        // Read once per snapshot, never interpret point contact ON as
        // sustained occupancy.
        var reedTargets = _layout.ReedDetectionMode
            ? _layout.BlocksForPersistence()
                .Where(block => block.TargetOnly && block.TargetLocoAddress > 0)
                .ToArray()
            : Array.Empty<RuntimeBlock>();
        foreach (var state in
                 _tracking.Values)
        {
            state.PredictedNextBlockId =
                null;
            state.PredictedNextBlockName =
                null;

            if (_layout.ReedDetectionMode)
            {
                if (_enabled && state.CurrentBlockId.HasValue)
                {
                    var targetBlocks = reedTargets
                        .Where(block => block.TargetLocoAddress == state.LocoAddress &&
                                        block.Id != state.CurrentBlockId)
                        .Take(2)
                        .ToArray();
                    if (targetBlocks.Length == 1)
                    {
                        state.PredictedNextBlockId = targetBlocks[0].Id;
                        state.PredictedNextBlockName = BlockName(targetBlocks[0].Id);
                    }
                    else if (targetBlocks.Length == 0 && _ready &&
                             !_movement.IsLocoManaged(state.LocoAddress) &&
                             LocoMoving(state.LocoAddress))
                    {
                        // Prediction is only a hint. Actual manual reed
                        // arrivals still require a unique validated match.
                        var routes = DirectRoutesFromBlock(
                            state.CurrentBlockId.Value,
                            LocoDirection(state.LocoAddress));
                        if (routes.Select(candidate => candidate.ToBlockId)
                            .Distinct().Count() == 1)
                        {
                            var predictedRoute = routes[0];
                            state.PredictedNextBlockId = predictedRoute.ToBlockId;
                            state.PredictedNextBlockName =
                                predictedRoute.ToBlockName ?? BlockName(predictedRoute.ToBlockId);
                        }
                    }
                }
                continue;
            }

            if (!_enabled ||
                !_ready ||
                !state.CurrentBlockId.HasValue)
                continue;

            var direction =
                LocoDirection(
                    state.LocoAddress);

            RouteEntry? route =
                null;

            if (_committedRoutes.TryGetValue(
                    state.LocoAddress,
                    out var committed) &&
                committed.FromBlockId == state.CurrentBlockId)
            {
                if (string.Equals(
                        committed.LocoDirection,
                        direction,
                        StringComparison.OrdinalIgnoreCase))
                {
                    // Keep the committed path for sensor attribution, but do
                    // not advertise a path that is no longer confirmed.
                    if (!RouteMatchesTurnouts(committed)) continue;
                    route = committed;
                }
                else if ((committed.LocoDirection is "forward" or "reverse") &&
                         (direction is "forward" or "reverse") &&
                         RouteMatchesTurnouts(committed))
                {
                    // On a mid-route reversal, the next block sensor belongs
                    // to the original departure block, not to a new graph leg.
                    state.PredictedNextBlockId = committed.FromBlockId;
                    state.PredictedNextBlockName = BlockName(committed.FromBlockId);
                    continue;
                }
            }

            if (route is null)
            {
                var routes = DirectRoutesFromBlock(
                    state.CurrentBlockId.Value,
                    direction);

                if (routes.Select(item => item.ToBlockId)
                    .Distinct().Count() == 1)
                    route = routes.FirstOrDefault();
            }

            if (route is null)
                continue;

            state.PredictedNextBlockId =
                route.ToBlockId;
            state.PredictedNextBlockName =
                route.ToBlockName?.Length >
                    0
                    ? route.ToBlockName
                    : BlockName(
                        route.ToBlockId);
        }
    }

    TrainTrackingLocoState Copy(
        TrackingState state) =>
        new(
            state.LocoAddress,
            state.LocoId,
            state.CurrentBlockId,
            state.CurrentBlockName,
            state.CurrentSensors.ToArray(),
            state.CurrentSectionParts.ToArray(),
            state.PredictedNextBlockId,
            state.PredictedNextBlockName,
            state.LastSensor,
            state.RecentSensorPath.ToArray(),
            state.Confidence,
            state.UpdatedAt);

    public bool IsCertainAt(int address, int blockId)
    {
        lock (_gate)
            return _enabled && _ready && _tracking.TryGetValue(address, out var train) &&
                train.Confidence == "certain" && train.CurrentBlockId == blockId;
    }

    public TrainTrackingSnapshot Snapshot()
    {
        lock (_gate)
        {
            SyncPredictions();

            return new(
                _enabled,
                _enabled &&
                    _ready,
                _ready,
                _readinessIssues
                    .ToArray(),
                _readinessWarnings
                    .ToArray(),
                _tracking.Values
                    .OrderBy(state =>
                        state.LocoAddress)
                    .Select(
                        Copy)
                    .ToArray(),
                _logs
                    .ToArray());
        }
    }

    public void SetEnabled(
        bool enabled)
    {
        lock (_gate)
            _enabled =
                enabled;

        SaveEnabled();

        if (enabled)
        {
            RefreshTopology();
            SeedSensorsFromRuntime();
            SeedFromBlocks();
        }

        Publish();
    }

    public void Reset()
    {
        lock (_gate)
        {
            _tracking.Clear();
            _committedRoutes.Clear();
        }

        SeedFromBlocks();
        Publish();
    }

    public void ClearLogs()
    {
        lock (_gate)
            _logs.Clear();

        Publish();
    }

    void WriteLog(
        string level,
        string message)
    {
        _logs.Add(
            new(
                Guid.NewGuid()
                    .ToString("N"),
                NowMs(),
                level,
                message));

        while (_logs.Count >
               MaxLogs)
            _logs.RemoveAt(
                0);

        _log.LogInformation(
            "TrainTracking [{Level}] {Message}",
            level,
            message);
    }

    void Publish()
    {
        var snapshot =
            Snapshot();

        Changed?.Invoke(
            snapshot);
    }
}
