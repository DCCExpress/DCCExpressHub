using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using DCCExpressHub.Net.CommandCenter;

namespace DCCExpressHub.Net.Web;

public sealed record MovementRuntimeState(
    string PageId,
    string MovementName,
    string Status,
    long? StartedAt,
    long? StoppedAt,
    int? LocoAddress,
    string? Direction,
    int DesiredSpeed,
    bool Moving,
    int? CurrentBlockId,
    int? TargetBlockId,
    string? CurrentResourceKey,
    string? ActiveRouteResourceKey,
    string? Info,
    string? Error,
    string? RouteDescription = null,
    string? CurrentBlockName = null,
    string? TargetBlockName = null,
    string? TargetReferenceDirection = null,
    bool? TargetOrientationReversed = null)
{
    internal int? StationViaSeconds { get; init; }
    internal bool StationSectionBlocked { get; init; }
    internal int? StationSectionTarget { get; init; }
    public MovementDisplayLeg[] PlannedLegs { get; init; } = [];
    public SurveyMap? Map { get; init; }
    public SurveyReading? Survey { get; init; }
}

public sealed record MovementDisplayLeg(int? FromBlockId, int? ToBlockId,
    DispatcherTurnoutRequirement[] TurnoutStates)
{
    public static MovementDisplayLeg[] FromPlan(MovementPlanModel plan) =>
        plan.Legs.Select(leg => new MovementDisplayLeg(leg.From.BlockId,
            leg.To.BlockId, leg.TurnoutStates)).ToArray();
}

public sealed record MovementAudioRequest(
    string RequestId,
    string FileName,
    bool WaitForEnd);

public sealed class MovementSensorCondition
{
    public string Id { get; set; } = "";
    public int Sensor { get; set; }
    public bool State { get; set; } = true;
}

public sealed class MovementResourceEventRule
{
    public string ResourceKey { get; set; } = "";
    public string Event { get; set; } = "";
    public string Match { get; set; } = "all";
    public MovementSensorCondition[] Conditions { get; set; } = [];
}

public sealed class MovementBlockRule
{
    public int BlockId { get; set; }
    public MovementSensorCondition[] ApproachWhen { get; set; } = [];
    public MovementSensorCondition[] ArrivedWhen { get; set; } = [];
    public MovementSensorCondition[] DepartWhen { get; set; } = [];
    public MovementSensorCondition[] LeaveWhen { get; set; } = [];
}

public sealed class MovementSafetyRule
{
    public int FromBlockId { get; set; }
    public int ToBlockId { get; set; }
    public int[] IgnoredSensors { get; set; } = [];
}

public sealed class MovementActionModel
{
    public string Id { get; set; } = "";
    public string ResourceKey { get; set; } = "";
    public string When { get; set; } = "";
    public string SequenceId { get; set; } = "";
    public string SequenceMode { get; set; } = "blocking";
    public string Kind { get; set; } = "log";
    public int Speed { get; set; } = 20;
    public int FunctionNumber { get; set; } = 2;
    public int? FunctionBindingId { get; set; }
    public bool FunctionActive { get; set; } = true;
    public int PulseMs { get; set; } = 700;
    public int DelayMs { get; set; } = 500;
    public int MinDelayMs { get; set; } = 500;
    public int MaxDelayMs { get; set; } = 1500;
    public string AudioName { get; set; } = "";
    public bool AudioWaitForEnd { get; set; }
    public int RandomPlayChancePercent { get; set; } = 30;
    public int AccessoryAddress { get; set; } = 1;
    public bool AccessoryActive { get; set; } = true;
    public int AccessoryAspect { get; set; }
    public string Message { get; set; } = "";
}

public sealed class MovementRouteRefModel
{
    public int FromBlockId { get; set; }
    public int ToBlockId { get; set; }
    public string Direction { get; set; } = "";
    public int[] ViaBlockIds { get; set; } = [];
    public string? VariantId { get; set; }
}

public sealed class MovementPageModel
{
    // Server-only data, populated from the saved station template.
    internal MovementEventMonitor? EventMonitor { get; set; }
    internal bool EventsLoaded { get; set; }
    internal MovementEventAction[] EventActions { get; set; } = [];
    internal Dictionary<int, string> EventVias { get; } = [];
    internal string EventFrom { get; set; } = "";
    internal string EventTo { get; set; } = "";
    internal Dictionary<int, SequentialMovementRuntime.Step>? StationViaWaits { get; set; }
    internal (int Leg, int Block)[] StationViaPlatforms { get; set; } = [];

    // Arrival leg 0 leads to the first intermediate block, or the destination.
    internal int SectionEnd(int firstLeg)
    {
        var end = RouteRef!.ViaBlockIds.Length;
        if (StationViaWaits != null)
            foreach (var index in StationViaWaits.Keys)
                if (index >= firstLeg && index < end) end = index;
        return end;
    }

    internal int SectionTarget(int firstLeg)
    {
        var end = SectionEnd(firstLeg);
        return end < RouteRef!.ViaBlockIds.Length ? RouteRef.ViaBlockIds[end] : RouteRef.ToBlockId;
    }

    internal Random? StationPlatformRandom { get; set; }
    internal Func<int, int, bool>? StationCertain { get; init; }

    internal MovementPageModel AtCruise(int step)
    {
        var copy = (MovementPageModel)MemberwiseClone();
        copy.Speed = step;
        return copy;
    }
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public bool Enabled { get; set; } = true;
    public int Speed { get; set; } = 20;
    public MovementRouteRefModel? RouteRef { get; set; }
    public int? ExpectedLocoAddress { get; set; }
    public MovementBlockRule[] BlockRules { get; set; } = [];
    public MovementResourceEventRule[] ResourceEventRules { get; set; } = [];
    public MovementSafetyRule[] SafetyRules { get; set; } = [];
    public MovementActionModel[] Actions { get; set; } = [];
}

public sealed class MovementPlanResourceModel
{
    public string Key { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Name { get; set; } = "";
    public string Label { get; set; } = "";
    public int? BlockId { get; set; }
    public int? SensorAddress { get; set; }
    public int? NodeIndex { get; set; }
    public int[] Detectors { get; set; } = [];
    public DispatcherTurnoutRequirement[] TurnoutStates { get; set; } = [];
}

public sealed class MovementPlanLegModel
{
    public int Index { get; set; }
    public string? DepartureReferenceDirection { get; set; }
    public string? ArrivalReferenceDirection { get; set; }
    public MovementPlanResourceModel From { get; set; } = new();
    public MovementPlanResourceModel To { get; set; } = new();
    public MovementPlanResourceModel[] Resources { get; set; } = [];
    public DispatcherTurnoutRequirement[] TurnoutStates { get; set; } = [];
    public MovementSensorCondition[] ApproachWhen { get; set; } = [];
    public int ApproachDelayMs { get; set; }
    public MovementSensorCondition[] DepartWhen { get; set; } = [];
    public MovementSensorCondition[] LeaveWhen { get; set; } = [];
    public bool LeaveWhenExplicit { get; set; }
    public int LeaveDelayMs { get; set; }
    public MovementSensorCondition[] ArrivedWhen { get; set; } = [];
    public int ArrivedDelayMs { get; set; }
}

public sealed class MovementPlanModel
{
    internal string[] RouteNodes { get; init; } = [];
    public string Direction { get; set; } = "unknown";
    public MovementPlanResourceModel[] Resources { get; set; } = [];
    public MovementPlanResourceModel[] Blocks { get; set; } = [];
    public MovementPlanLegModel[] Legs { get; set; } = [];

    public string DescribeRoute() => string.Join(" \u2192 ", Blocks.Select(block => block.Name));
}

public sealed record MovementSafetyExpectedBlock(
    string MovementName,
    int LocoAddress,
    int BlockId,
    string BlockName)
{
    public int? SensorAddress { get; init; }
    public MovementSafetyRouteBlock[] RouteBlocks { get; init; } = [];
}

public sealed record MovementSafetyRouteBlock(int BlockId, string BlockName, int? SensorAddress);

public sealed record MovementSafetyEmergencyStop(
    string Code,
    string Reason,
    long Timestamp,
    int BlockId,
    string BlockName,
    int SensorAddress,
    int? ExpectedLocoAddress,
    MovementSafetyExpectedBlock[] ExpectedBlocks,
    int[] ActiveLocoAddresses,
    string[] MovementNames,
    bool EmergencyStopActive);

/// <summary>
/// Windows authoritative Movement executor.
///
/// The browser is intentionally NOT part of the safety loop. It may request
/// start/stop/abort and render state, but route authority, turnout locking,
/// sensor conditions, throttle, block transitions and action execution live
/// here in the backend.
/// </summary>
public sealed partial class MovementRuntime
{
    sealed class ResourceLeaveState
    {
        public required MovementPlanResourceModel Resource { get; init; }
    }

    sealed class BlockApproachState
    {
        public bool Fired { get; set; }
        public bool NextLegTurnoutBlocked { get; set; }
        public ushort? BlockingTurnout { get; set; }
        public string? BlockingOwnerName { get; set; }
    }

    sealed class BlockLeaveState
    {
        public bool SeenOccupied { get; set; }
        public bool Fired { get; set; }
    }

    sealed record DepartureObservation(BlockLeaveState Leave, long ReedBaseline);
    sealed class PreparedLeg(DispatcherLegLeaseInfo lease)
    {
        public DispatcherLegLeaseInfo Lease { get; } = lease;
        public DepartureObservation? Departure { get; set; }
    }

    internal sealed record StationAlternative(MovementPageModel Page, MovementPlanModel Plan);

    sealed class Execution
    {
        public readonly object StationOwner = new();
        public CancellationTokenSource? EventLifetime;
        public Task EventTail = Task.CompletedTask;
        // Station-to-station AUTO may change the destination only while stopped
        // at an already reached block, before claiming the next Dispatcher leg.
        public required MovementPageModel Page { get; set; }
        public required MovementPlanModel Plan { get; set; }
        public string? ClosedSection;
        public StationAlternative[] StationAlternatives { get; init; } = [];
        public required int LocoAddress { get; init; }
        public required bool Forward { get; set; }
        public required CancellationTokenSource Cancellation { get; init; }
        public required MovementRuntimeState State { get; set; }
        public int DesiredSpeed { get; set; }
        public bool Moving { get; set; }
        public bool EmergencyAbort { get; set; }
        public volatile bool FinishAtNextBlock;
        public bool Precision;
        public volatile bool PrecisionStopped;
        public readonly Dictionary<MovementPlanModel,Dictionary<int,PrecisionStopPlanner.StopPlan>> Holds = new();

        public void RegisterPrecisionPlan(MovementPlanModel plan, Dictionary<int,PrecisionStopPlanner.StopPlan> holds)
        {
            // Only change this execution's validated plan, never the saved block rules.
            foreach (var leg in plan.Legs)
            {
                leg.ApproachWhen = [];
                leg.LeaveWhenExplicit = false;
                leg.LeaveWhen = [new MovementSensorCondition {
                    Id = $"auto-leave-{leg.From.BlockId}-off",
                    Sensor = leg.From.SensorAddress!.Value, State = false
                }];
                leg.ArrivedWhen = [new MovementSensorCondition {
                    Id = $"auto-arrival-{leg.To.BlockId}-on",
                    Sensor = leg.To.SensorAddress!.Value, State = true
                }];
                leg.ApproachDelayMs = leg.LeaveDelayMs = leg.ArrivedDelayMs = 0;
            }
            Holds[plan] = holds;
        }
        public readonly SemaphoreSlim ThrottleGate = new(1,1);
        public string? SafetyError { get; set; }
        public bool MotionStartedPublished { get; set; }
        public SurveyClock? MapClock { get; set; }
        public MapTour? Tour { get; init; }
        public TrackSurvey? Survey { get; init; }
        public SurveyReturn? ReturnSurvey { get; init; }
        public string? SurveyLocoId { get; init; }
        public bool ResumeAfterExternalHold { get; set; }
        public string? ActiveLegOwnerId { get; set; }
        public int? CurrentBlockId { get; set; }
        public int? TargetBlockId { get; set; }
        public ConcurrentBag<Task> BackgroundTasks { get; } = [];
        public Dictionary<int, int> FunctionNumbersByBindingId { get; } = [];
        public Dictionary<uint, ResourceLeaveState> ResourceLeaves { get; } =
            [];
        public HashSet<uint> ResourceLeaveFired { get; } =
            [];
        public HashSet<string> ExternalHolds { get; } =
            new(StringComparer.Ordinal);
        public Dictionary<int, PreparedLeg> PreparedLegLeases { get; } =
            [];
        public HashSet<int> AfterArrivedBlocks { get; } = [];
    }

    readonly record struct TargetOccupancyMismatch(
        RuntimeBlock Block,
        int ExpectedLocoAddress,
        string MovementName);

    readonly object _gate = new();
    readonly LayoutRuntime _layout;
    readonly DispatcherRuntime _dispatcher;
    readonly SwitchManManager _switchMan;
    readonly MovementPlanBuilder _planBuilder;
    readonly TrainEventRuntime _trainEvents;
    readonly ICommandCenter _commandCenter;
    readonly HubState _hubState;
    readonly AppPaths _env;
    readonly AutomationStorageCoordinator _automationStorage;
    readonly AutomationExclusiveGate _exclusiveGate;
    readonly ILogger<MovementRuntime> _log;

    public sealed record BrakeTrace(DateTimeOffset Time, int Address, int Sensor,
        PrecisionStopPlanner.StopPlan Plan, double? RequestedMs, double? CompletedMs, string Outcome,
        double? MeasuredMmS);

    readonly Queue<BrakeTrace> _brakeHistory = new();
    public BrakeTrace[] BrakeHistory()
    {
        lock (_brakeHistory) return _brakeHistory.Reverse().ToArray();
    }

    void RecordBrake(BrakeTrace trace)
    {
        lock (_brakeHistory)
        {
            if (_brakeHistory.Count >= 30) _brakeHistory.Dequeue();
            _brakeHistory.Enqueue(trace);
        }
    }
    readonly Dictionary<string, Execution> _executions = new(StringComparer.Ordinal);
    // Reserve a locomotive across Sequential Movement waits and direction changes.
    readonly Dictionary<int, (string Prefix, CancellationToken Stop)> _sequenceOwners = [];
    readonly Dictionary<string, MovementRuntimeState> _states = new(StringComparer.Ordinal);
    readonly ConcurrentDictionary<string, TaskCompletionSource<bool>> _pendingAudio = new(StringComparer.Ordinal);
    readonly JsonSerializerOptions _json = new(JsonSerializerDefaults.Web);
    int _occupancySafetyTripActive;

    public event Action<MovementRuntimeState>? Changed;
    public event Action<string, long>? MotionStarted;
    public event Action<string, long>? DestinationArrived;
    public event Action<MovementAudioRequest>? AudioRequested;
    public event Action<LocoFeedback>? LocoChanged;
    public event Action? PowerStateChanged;
    public event Action<MovementSafetyEmergencyStop>? SafetyEmergencyStop;

    public MovementRuntime(
        LayoutRuntime layout,
        DispatcherRuntime dispatcher,
        SwitchManManager switchMan,
        MovementPlanBuilder planBuilder,
        TrainEventRuntime trainEvents,
        ICommandCenter commandCenter,
        HubState hubState,
        AppPaths env,
        AutomationStorageCoordinator automationStorage,
        AutomationExclusiveGate exclusiveGate,
        ILogger<MovementRuntime> log)
    {
        _layout = layout;
        _dispatcher = dispatcher;
        _switchMan = switchMan;
        _planBuilder = planBuilder;
        _trainEvents = trainEvents;
        _commandCenter = commandCenter;
        _hubState = hubState;
        _env = env;
        _automationStorage = automationStorage;
        _exclusiveGate = exclusiveGate;
        _log = log;

        _layout.SensorTransitionProcessed +=
            OnSensorTransitionProcessed;
        _layout.UnexpectedReedSensorOn +=
            OnUnexpectedReedSensorOn;
    }

    static long NowMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    static string BlockLabel(
        RuntimeBlock block)
    {
        var idLabel =
            "#" + block.Id;

        if (string.IsNullOrWhiteSpace(
                block.Name))
            return idLabel;

        var name =
            block.Name.Trim();

        return name;
    }

    static string OccupancyError(
        RuntimeBlock block) =>
        "Unknown occupancy detected: block " +
        BlockLabel(block) +
        ", sensor #" +
        block.SensorAddress +
        ".";

    // A sensor address shared by multiple blocks makes its physical occupancy
    // ambiguous. Never infer a locomotive owner from such a reading.
    static string? DuplicateBlockSensorError(
        IReadOnlyList<RuntimeBlock> blocks)
    {
        var duplicate = blocks
            .Where(block => block.SensorAddress > 0)
            .GroupBy(block => block.SensorAddress)
            .FirstOrDefault(group => group.Count() > 1);

        if (duplicate is null)
            return null;

        return "Occupancy sensor #" + duplicate.Key +
               " is assigned to multiple blocks: " +
               string.Join(", ", duplicate.Select(BlockLabel)) +
               ". Assign a unique block occupancy sensor address before running Movements.";
    }

    RuntimeBlock? FindUnknownOccupiedBlock()
    {
        var blocks = _layout.BlocksForPersistence();
        foreach (var block in blocks)
        {
            if (block.SensorAddress == 0 ||
                !_layout.TryGetSensorState(
                    block.SensorAddress,
                    out var occupied) ||
                !occupied)
                continue;

            // A confirmed transfer can leave the same train over its source
            // sensor. OFF or loss of feedback invalidates this evidence.
            if (block.Occupied)
                continue;

            if (block.TrailingLoco != 0 && blocks.Any(b => b.LocoAddress == block.TrailingLoco))
                continue;

            if (block.TargetOnly &&
                block.TargetLocoAddress > 0)
                continue;

            return block;
        }

        return null;
    }

    TargetOccupancyMismatch? FindTargetOccupancyMismatch(
        IReadOnlyList<Execution> executions)
    {
        var blocks =
            _layout.BlocksForPersistence();

        foreach (var execution in executions)
        {
            if (execution.TargetBlockId is not
                (>= 1 and <= 65535))
                continue;

            var block =
                blocks.FirstOrDefault(x =>
                    x.Id ==
                    (ushort)execution.TargetBlockId.Value);

            if (block is null ||
                block.SensorAddress == 0 ||
                !_layout.TryGetSensorState(
                    block.SensorAddress,
                    out var occupied) ||
                !occupied)
                continue;

            // The target sensor is allowed to become occupied only by the
            // locomotive that this Movement is actually sending there.
            var correctRealLoco =
                block.LocoAddress ==
                execution.LocoAddress;

            var correctTargetLoco =
                block.TargetOnly &&
                block.TargetLocoAddress ==
                execution.LocoAddress;

            if (!correctRealLoco &&
                !correctTargetLoco)
            {
                return new TargetOccupancyMismatch(
                    block,
                    execution.LocoAddress,
                    execution.Page.Name);
            }
        }

        return null;
    }

    MovementSafetyEmergencyStop CreateSafetyTrip(
        string code,
        RuntimeBlock block,
        IReadOnlyList<Execution> executions,
        int? expectedLocoAddress = null,
        string? movementName = null)
    {
        var blockName =
            string.IsNullOrWhiteSpace(
                block.Name)
                ? "#" + block.Id
                : block.Name.Trim();

        string reason =
            code switch
            {
                "target_occupancy_mismatch" =>
                    "Unexpected target occupancy: block " +
                    BlockLabel(block) +
                    ", sensor #" +
                    block.SensorAddress +
                    " became occupied but Movement " +
                    (string.IsNullOrWhiteSpace(movementName)
                        ? ""
                        : "'" + movementName + "' ") +
                    "expects locomotive #" +
                    (expectedLocoAddress?.ToString() ?? "?") +
                    ".",

                "unexpected_reed_sensor" =>
                    "Unexpected reed sensor ON: block " +
                    BlockLabel(block) +
                    ", sensor #" +
                    block.SensorAddress +
                    " reported a train without an assigned locomotive " +
                    "or an expected target reservation.",

                _ =>
                    OccupancyError(
                        block)
            };

        var blocks =
            _layout.BlocksForPersistence();

        var expectedBlocks =
            executions
                .Where(x =>
                    x.TargetBlockId is
                        >= 1 and <= 65535)
                .Select(x =>
                {
                    var blockId =
                        x.TargetBlockId!.Value;

                    var target =
                        blocks.FirstOrDefault(
                            block =>
                                block.Id ==
                                (ushort)blockId);

                    var targetName =
                        target is null ||
                        string.IsNullOrWhiteSpace(
                            target.Name)
                            ? "#" + blockId
                            : target.Name;

                    return new MovementSafetyExpectedBlock(
                        MovementName:
                            x.Page.Name,
                        LocoAddress:
                            x.LocoAddress,
                        BlockId:
                            blockId,
                        BlockName:
                            targetName)
                    {
                        SensorAddress = target?.SensorAddress,
                        RouteBlocks = code == "unexpected_reed_sensor"
                            ? x.Plan.Blocks.Where(b => b.BlockId.HasValue).Select(b =>
                            {
                                var id = b.BlockId!.Value;
                                var live = blocks.FirstOrDefault(item => item.Id == id);
                                return new MovementSafetyRouteBlock(id,
                                    live is null ? b.Name : BlockLabel(live),
                                    live?.SensorAddress ?? b.SensorAddress);
                            }).ToArray()
                            : []
                    };
                })
                .Distinct()
                .OrderBy(x =>
                    x.MovementName,
                    StringComparer.Ordinal)
                .ThenBy(x =>
                    x.LocoAddress)
                .ToArray();

        return new MovementSafetyEmergencyStop(
            Code:
                code,
            Reason:
                reason,
            Timestamp:
                NowMs(),
            BlockId:
                block.Id,
            BlockName:
                blockName,
            SensorAddress:
                block.SensorAddress,
            ExpectedLocoAddress:
                expectedLocoAddress,
            ExpectedBlocks:
                expectedBlocks,
            ActiveLocoAddresses:
                executions
                    .Select(x =>
                        x.LocoAddress)
                    .Distinct()
                    .OrderBy(x => x)
                    .ToArray(),
            MovementNames:
                executions
                    .Select(x =>
                        x.Page.Name)
                    .Where(x =>
                        !string.IsNullOrWhiteSpace(x))
                    .Distinct(
                        StringComparer.Ordinal)
                    .OrderBy(
                        x => x,
                        StringComparer.Ordinal)
                    .ToArray(),
            EmergencyStopActive:
                false);
    }

    void OnUnexpectedReedSensorOn(ushort sensorAddress)
    {
        if (!_layout.ReedDetectionMode)
            return;

        var blocks = _layout.BlocksForPersistence()
            .Where(block => block.SensorAddress == sensorAddress)
            .ToArray();

        // Sensors that are not configured as block contacts may be used by
        // scripts and other detectors; they are not unexpected block arrivals.
        if (blocks.Length == 0)
            return;

        Execution[] executions;
        lock (_gate)
            executions = _executions.Values.ToArray();

        // Reed contacts may be triggered during normal manual driving.
        // Movement safety must not issue a global E-STOP when no automatic
        // Movement is running; manual train tracking is a separate concern.
        if (executions.Length == 0)
            return;

        var ambiguous = blocks.Length > 1;
        var trip = CreateSafetyTrip(
            ambiguous ? "ambiguous_reed_sensor" : "unexpected_reed_sensor",
            blocks[0],
            executions);

        if (ambiguous)
            trip = trip with
            {
                Reason = "Ambiguous reed sensor ON: sensor #" +
                    sensorAddress +
                    " belongs to multiple blocks (" +
                    string.Join(", ", blocks.Select(BlockLabel)) +
                    "). Cannot safely identify an arriving train."
            };

        // An unexpected reed arrival during an active Movement remains a
        // safety violation, even when the contact was triggered manually.
        _ = TripOccupancySafetyAsync(trip);
    }

    void OnSensorTransitionProcessed()
    {
        Execution[] executions;

        lock (_gate)
            executions =
                _executions.Values.ToArray();

        if (executions.Length == 0)
            return;

        if (_layout.ReedDetectionMode) return;

        // Keep the fail-closed occupancy check. If a live sensor is shared
        // across blocks, report the mapping conflict rather than pretending
        // the event belongs to whichever block was checked first.
        var liveBlocks = _layout.BlocksForPersistence();
        var ambiguousLiveSensor = liveBlocks
            .Where(block => block.SensorAddress > 0 &&
                _layout.TryGetSensorState(block.SensorAddress, out var on) && on)
            .GroupBy(block => block.SensorAddress)
            .FirstOrDefault(group => group.Count() > 1);

        if (ambiguousLiveSensor is not null)
        {
            var blocks = ambiguousLiveSensor.ToArray();
            _log.LogCritical(
                "Ambiguous live occupancy: sensor #{Sensor} belongs to blocks {Blocks}; emergency stop requested.",
                ambiguousLiveSensor.Key,
                string.Join(", ", blocks.Select(BlockLabel)));
            _ = TripOccupancySafetyAsync(
                CreateSafetyTrip("unknown_occupancy", blocks[0], executions));
            return;
        }

        var unknownOccupancy = _layout.ReedDetectionMode
            ? null : FindUnknownOccupiedBlock();

        if (unknownOccupancy is not null)
        {
            var sensorBlocks = _layout.BlocksForPersistence()
                .Where(block => block.SensorAddress == unknownOccupancy.SensorAddress)
                .ToArray();
            if (sensorBlocks.Length > 1)
                _log.LogCritical(
                    "Ambiguous block occupancy: sensor #{Sensor} is assigned to {Blocks}",
                    unknownOccupancy.SensorAddress,
                    string.Join(", ", sensorBlocks.Select(BlockLabel)));

            _ =
                TripOccupancySafetyAsync(
                    CreateSafetyTrip(
                        "unknown_occupancy",
                        unknownOccupancy,
                        executions));

            return;
        }

        var mismatch =
            FindTargetOccupancyMismatch(
                executions);

        if (mismatch.HasValue)
        {
            _ =
                TripOccupancySafetyAsync(
                    CreateSafetyTrip(
                        "target_occupancy_mismatch",
                        mismatch.Value.Block,
                        executions,
                        mismatch.Value.ExpectedLocoAddress,
                        mismatch.Value.MovementName));
        }
    }

    async Task PublishSafetyEmergencyStopAsync(
        MovementSafetyEmergencyStop trip)
    {
        await EnsureEmergencyStopAsync();

        SafetyEmergencyStop?.Invoke(
            trip with
            {
                EmergencyStopActive =
                    _hubState.EmergencyStop
            });
    }

    async Task TripOccupancySafetyAsync(
        MovementSafetyEmergencyStop trip)
    {
        if (Interlocked.Exchange(
                ref _occupancySafetyTripActive,
                1) != 0)
            return;

        try
        {
            Execution[] executions;

            lock (_gate)
                executions =
                    _executions.Values.ToArray();

            // Also publish and request E-STOP when no Movement is active.
            // Reed automation and manual/script-driven trains can still move.
            _log.LogCritical(
                "{Error} Emergency stop requested.",
                trip.Reason);

            foreach (var execution in executions)
            {
                execution.SafetyError =
                    trip.Reason;
                execution.EmergencyAbort =
                    true;
                execution.Moving =
                    false;
                execution.DesiredSpeed =
                    0;

                Patch(
                    execution,
                    status:
                        "error",
                    desiredSpeed:
                        0,
                    info:
                        trip.Code switch
                        {
                            "target_occupancy_mismatch" =>
                                "Emergency stop: target occupancy mismatch",
                            "unexpected_reed_sensor" =>
                                "Emergency stop: unexpected reed sensor",
                            "ambiguous_reed_sensor" =>
                                "Emergency stop: ambiguous reed sensor",
                            _ =>
                                "Emergency stop: unknown occupancy"
                        },
                    setInfo:
                        true,
                    error:
                        trip.Reason,
                    setError:
                        true);
            }

            await PublishSafetyEmergencyStopAsync(
                trip);

            foreach (var execution in executions)
                execution.Cancellation.Cancel();
        }
        finally
        {
            Interlocked.Exchange(
                ref _occupancySafetyTripActive,
                0);
        }
    }

    void EmitTrainEvent(
        Execution execution,
        string eventName,
        MovementPlanResourceModel resource)
    {
        _trainEvents.PublishMovement(
            execution.State with
            {
                LocoAddress = execution.LocoAddress,
                Direction = _hubState.ToLayoutForward(execution.LocoAddress, execution.Forward)
                    ? "forward"
                    : "reverse"
            },
            resource,
            eventName);
    }

    Task EmitTrainEventBlocking(
        Execution execution,
        string eventName,
        MovementPlanResourceModel resource)
    {
        return _trainEvents.PublishMovementBlockingAsync(
            execution.State with
            {
                LocoAddress =
                    execution.LocoAddress,
                Direction =
                    _hubState.ToLayoutForward(execution.LocoAddress, execution.Forward)
                        ? "forward"
                        : "reverse"
            },
            resource,
            eventName,
            execution.Cancellation.Token);
    }

    static bool IsHeld(
        Execution execution)
    {
        lock (execution.ExternalHolds)
            return execution.ExternalHolds.Count > 0;
    }

    void ReleaseAllPreparedLegs(
        Execution execution)
    {
        DispatcherLegLeaseInfo[] prepared;

        lock (execution.PreparedLegLeases)
        {
            prepared =
                execution.PreparedLegLeases
                    .Values
                    .Select(preparedLeg => preparedLeg.Lease)
                    .ToArray();

            execution.PreparedLegLeases.Clear();
        }

        foreach (var lease in prepared)
            _dispatcher.ReleaseLeg(
                lease.OwnerId);

        if (prepared.Length > 0)
            execution.TargetBlockId =
                null;
    }

    bool TryStorePreparedLegLease(
        Execution execution,
        int legIndex,
        PreparedLeg prepared)
    {
        // Lock order is deliberate: Hold() registers ExternalHolds first and
        // only then releases PreparedLegLeases. This makes "check held + store"
        // atomic relative to an external Hold request.
        lock (execution.ExternalHolds)
        {
            if (execution.ExternalHolds.Count > 0)
                return false;

            lock (execution.PreparedLegLeases)
                execution.PreparedLegLeases[
                    legIndex] =
                    prepared;

            return true;
        }
    }

    async Task WaitForExternalHolds(
        Execution execution,
        MovementPlanLegModel leg)
    {
        if (!IsHeld(execution))
            return;

        execution.Moving = false;
        execution.DesiredSpeed = 0;

        Patch(
            execution,
            desiredSpeed: 0,
            info:
                "Movement held at " +
                leg.From.Name,
            setInfo: true);

        await ApplySpeed(
            execution,
            force: true);

        while (IsHeld(execution))
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();

            Patch(
                execution,
                info:
                    "Movement held at " +
                    leg.From.Name,
                setInfo: true);

            await Task.Delay(
                100,
                execution.Cancellation.Token);
        }

        execution.DesiredSpeed =
            execution.Page.Speed;

        Patch(
            execution,
            desiredSpeed:
                execution.DesiredSpeed,
            info:
                "Movement hold released at " +
                leg.From.Name,
            setInfo: true);
    }

    static MovementRuntimeState Idle(string pageId) =>
        new(
            pageId,
            "",
            "idle",
            null,
            null,
            null,
            null,
            0,
            false,
            null,
            null,
            null,
            null,
            null,
            null);

    public MovementRuntimeState GetState(string pageId)
    {
        lock (_gate)
            return _states.TryGetValue(pageId, out var state)
                ? state
                : Idle(pageId);
    }

    public bool SaveAutomationSettings(string mode, bool precision)
    {
        lock (_gate)
            return _executions.Count == 0 && _sequenceOwners.Count == 0 &&
                !_exclusiveGate.CalibrationActive && _layout.SaveDetectionMode(mode, precision);
    }

    public bool IsLocoManaged(int locoAddress)
    {
        lock (_gate)
            return _sequenceOwners.ContainsKey(locoAddress) ||
                _executions.Values.Any(execution => execution.LocoAddress == locoAddress);
    }

    internal string? QuickRouteIssue(int address)
    {
        if (IsLocoManaged(address)) return "locomotive_already_managed";
        return _hubState.Locos.TryGetValue(address, out var loco) && loco.Speed != 0
            ? "locomotive_moving" : null;
    }

    public bool IsLocoExecutionRunning(int locoAddress)
    {
        lock (_gate)
            return _executions.Values.Any(execution => execution.LocoAddress == locoAddress);
    }

    public bool ReserveSequentialLocomotive(int locoAddress, string prefix, CancellationToken stop)
    {
        if (locoAddress <= 0 || string.IsNullOrWhiteSpace(prefix)) return false;
        lock (_gate)
        {
            if (_sequenceOwners.ContainsKey(locoAddress) ||
                _executions.Values.Any(execution => execution.LocoAddress == locoAddress))
                return false;
            _sequenceOwners[locoAddress] = (prefix, stop);
            return true;
        }
    }

    public void ReleaseSequentialLocomotive(int locoAddress, string prefix)
    {
        lock (_gate)
        {
            if (_sequenceOwners.TryGetValue(locoAddress, out var owner) &&
                owner.Prefix == prefix)
                _sequenceOwners.Remove(locoAddress);
        }
    }

    public MovementRuntimeState[] Snapshot()
    {
        lock (_gate)
            return _states.Values
                .OrderBy(x => x.PageId, StringComparer.Ordinal)
                .ToArray();
    }

    void Publish(Execution execution, MovementRuntimeState state)
    {
        // Resolve the visible block labels from the authoritative route plan,
        // never display internal layout element IDs as user-facing names.
        string? BlockName(int? id) =>
            id is null ? null :
            execution.Plan.Blocks.FirstOrDefault(block => block.BlockId == id)?.Name;

        var targetLeg = state.TargetBlockId is null ? null :
            execution.Plan.Legs.FirstOrDefault(leg =>
                leg.From.BlockId == state.CurrentBlockId &&
                leg.To.BlockId == state.TargetBlockId);
        var targetDirection = targetLeg is null ? null :
            targetLeg.ArrivalReferenceDirection ?? execution.Plan.Direction;
        if (targetDirection is not ("forward" or "reverse"))
            targetDirection = null;

        state = state with
        {
            CurrentBlockName = BlockName(state.CurrentBlockId),
            TargetBlockName = BlockName(state.TargetBlockId),
            TargetReferenceDirection = targetDirection,
            TargetOrientationReversed = targetDirection is null ? null :
                execution.Forward != (targetDirection == "forward")
        };
        // Polling may recompute the same waiting state many times per second.
        // Suppress identical publications before they fan out to Driver/Timetable/WS.
        if (execution.State == state)
            return;

        execution.State = state;

        lock (_gate)
            _states[execution.Page.Id] = state;

        Changed?.Invoke(state);
    }

    void Patch(
        Execution execution,
        string? status = null,
        int? desiredSpeed = null,
        string? currentResourceKey = null,
        bool setCurrentResource = false,
        string? activeRouteResourceKey = null,
        bool setActiveRoute = false,
        string? info = null,
        bool setInfo = false,
        string? error = null,
        bool setError = false,
        long? stoppedAt = null,
        bool setStoppedAt = false)
    {
        var s = execution.State;

        Publish(
            execution,
            s with
            {
                Status = status ?? s.Status,
                DesiredSpeed = desiredSpeed ?? s.DesiredSpeed,
                Moving = execution.Moving,
                CurrentBlockId = execution.CurrentBlockId,
                TargetBlockId = execution.TargetBlockId,
                CurrentResourceKey = setCurrentResource ? currentResourceKey : s.CurrentResourceKey,
                ActiveRouteResourceKey = setActiveRoute ? activeRouteResourceKey : s.ActiveRouteResourceKey,
                Info = setInfo ? info : s.Info,
                Error = setError ? error : s.Error,
                StoppedAt = setStoppedAt ? stoppedAt : s.StoppedAt
            });
    }

    RuntimeBlock? Block(int id) =>
        id is >= 1 and <= 65535
            ? _layout.BlocksForPersistence()
                .FirstOrDefault(x => x.Id == (ushort)id)
            : null;

    // Timetable preflight: a source block must actually contain an assigned
    // locomotive. A target-only or predicted loco is not a source locomotive.
    // Use the same authoritative runtime block state as StartSavedPage().
    public bool HasSourceLocomotive(int blockId)
    {
        var block = Block(blockId);
        return block is not null && block.LocoAddress > 0;
    }

    // Only timetable scheduling uses this non-runnable classification.
    // Manual Movement starts remain fail-closed and return their full errors.
    // UNKNOWN/OFF sensor feedback cannot establish physical locomotive
    // presence even when the block has a stale manually assigned loco.
    public (bool Skip, int LocoAddress, string Reason) TimetableSourceStatus(int blockId)
    {
        var block = Block(blockId);
        if (block is null)
            return (false, 0, "source_block_missing"); // let Movement report a configuration error

        if (block.LocoAddress == 0)
            return (true, 0, "source_block_empty");

        if (!_layout.ReedDetectionMode && block.SensorAddress > 0)
        {
            if (!_layout.TryGetSensorState(block.SensorAddress, out var on))
                return (true, block.LocoAddress,
                    $"source sensor #{block.SensorAddress} is UNKNOWN for block {BlockLabel(block)}");

            if (!on)
                return (true, block.LocoAddress,
                    $"source sensor #{block.SensorAddress} is OFF for block {BlockLabel(block)}, assigned loco #{block.LocoAddress}");
        }

        if (IsLocoManaged(block.LocoAddress))
            return (true, block.LocoAddress,
                $"locomotive #{block.LocoAddress} is already managed by an active Movement");

        return (false, block.LocoAddress, "ready");
    }

    bool ConditionsSatisfied(IEnumerable<MovementSensorCondition> conditions)
    {
        var any = false;

        foreach (var condition in conditions)
        {
            any = true;

            if (condition.Sensor is < 1 or > 65535 ||
                !_layout.TryGetSensorState((ushort)condition.Sensor, out var state) ||
                state != condition.State)
                return false;
        }

        return any;
    }

    bool ArrivalSatisfied(
        MovementPlanLegModel leg,
        long reedArrivalBaseline,
        int expectedLocoAddress)
    {
        if (_layout.ReedDetectionMode)
        {
            // SetSensor can commit the reserved target BEFORE this coroutine
            // resumes, or even before its polling baseline was captured.
            // The authoritative block assignment is therefore also ARRIVED.
            if (leg.To.BlockId is >= 1 and <= 65535 &&
                Block(leg.To.BlockId.Value)?.LocoAddress == expectedLocoAddress)
                return true;

            // Also retain pulse-edge detection if no target promotion happened.
            // This handles momentary pulses between polling iterations.
            return leg.To.SensorAddress is >= 1 and <= 65535 &&
                   _layout.SensorOnGeneration((ushort)leg.To.SensorAddress.Value) >
                   reedArrivalBaseline;
        }

        if (!ConditionsSatisfied(
                leg.ArrivedWhen))
            return false;

        // A Movement may have additional/custom arrival conditions, but the
        // destination block itself must physically become occupied as well.
        // Never commit ARRIVED solely from an upstream/auxiliary sensor.
        if (leg.To.SensorAddress is not
            (>= 1 and <= 65535))
            return false;

        return _layout.TryGetSensorState(
                (ushort)leg.To.SensorAddress.Value,
                out var destinationOccupied) &&
            destinationOccupied;
    }

    MovementResourceEventRule EffectiveResourceRule(
        MovementPageModel page,
        MovementPlanResourceModel resource,
        string eventName)
    {
        var explicitRule =
            page.ResourceEventRules.FirstOrDefault(x =>
                string.Equals(x.ResourceKey, resource.Key, StringComparison.Ordinal) &&
                string.Equals(x.Event, eventName, StringComparison.Ordinal));

        if (explicitRule is not null)
            return explicitRule;

        var leaving =
            string.Equals(
                eventName,
                "leave",
                StringComparison.Ordinal);

        return new MovementResourceEventRule
        {
            ResourceKey =
                resource.Key,
            Event =
                eventName,
            Match =
                leaving
                    ? "all"
                    : "any",
            Conditions =
                resource.Detectors
                    .Where(sensor =>
                        sensor is >= 1 and <= 65535)
                    .Distinct()
                    .OrderBy(sensor =>
                        sensor)
                    .Select(sensor =>
                        new MovementSensorCondition
                        {
                            Id =
                                "default-" +
                                resource.Key +
                                "-" +
                                eventName +
                                "-" +
                                sensor,
                            Sensor =
                                sensor,
                            State =
                                !leaving
                        })
                    .ToArray()
        };
    }

    bool ResourceEventSatisfied(
        MovementPageModel page,
        MovementPlanResourceModel resource,
        string eventName)
    {
        var rule =
            EffectiveResourceRule(
                page,
                resource,
                eventName);

        if (rule.Conditions.Length == 0)
            return false;

        bool Matches(
            MovementSensorCondition condition) =>
            condition.Sensor is >= 1 and <= 65535 &&
            _layout.TryGetSensorState(
                (ushort)condition.Sensor,
                out var state) &&
            state == condition.State;

        return string.Equals(
                rule.Match,
                "any",
                StringComparison.Ordinal)
            ? rule.Conditions.Any(
                Matches)
            : rule.Conditions.All(
                Matches);
    }

    ushort[] EffectiveSafetySensors(
        MovementPageModel page,
        MovementPlanLegModel leg)
    {
        if (_layout.ReedDetectionMode)
            return []; // Dispatcher still guards logical blocks, routes and turnout locks.

        var ignored = page.SafetyRules
            .FirstOrDefault(x =>
                x.FromBlockId == leg.From.BlockId &&
                x.ToBlockId == leg.To.BlockId)?
            .IgnoredSensors
            .Where(x => x is >= 1 and <= 65535)
            .ToHashSet() ?? [];

        var sourceSensor = leg.From.SensorAddress;
        var sourceNode = leg.From.NodeIndex;
        var result = new HashSet<ushort>();

        foreach (var resource in leg.Resources)
        {
            var safetyResource =
                string.Equals(resource.Kind, "turnout", StringComparison.Ordinal) ||
                (string.Equals(resource.Kind, "segment", StringComparison.Ordinal) &&
                 resource.NodeIndex.HasValue &&
                 resource.NodeIndex != sourceNode);

            if (!safetyResource)
                continue;

            foreach (var detector in resource.Detectors)
            {
                if (detector is < 1 or > 65535 ||
                    detector == sourceSensor ||
                    ignored.Contains(detector))
                    continue;

                result.Add((ushort)detector);
            }
        }

        if (leg.To.SensorAddress is >= 1 and <= 65535 &&
            !ignored.Contains(leg.To.SensorAddress.Value))
            result.Add((ushort)leg.To.SensorAddress.Value);

        return result.OrderBy(x => x).ToArray();
    }

    bool SafetyFree(IEnumerable<ushort> sensors)
    {
        if (_layout.ReedDetectionMode) return true;
        foreach (var sensor in sensors)
            if (!_layout.TryGetSensorState(sensor, out var on) || on)
                return false;

        return true;
    }

    async Task WaitUntil(
        Execution execution,
        Func<bool> predicate,
        string info,
        bool stopWhileWaiting = true,
        int pollMs = 75)
    {
        while (!predicate())
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();

            if (stopWhileWaiting)
            {
                execution.Moving = false;
                await ApplySpeed(
                    execution,
                    force: false);
            }

            Patch(
                execution,
                info: info,
                setInfo: true);

            await Task.Delay(
                pollMs,
                execution.Cancellation.Token);
        }
    }

    async Task<long> ApplySpeed(
        Execution execution,
        bool force,
        CancellationToken? cancellationToken = null)
    {
        if (!execution.Precision)
        {
            return await SendSpeed(execution, force, cancellationToken);
        }
        await execution.ThrottleGate.WaitAsync(cancellationToken ?? execution.Cancellation.Token);
        try { return await SendSpeed(execution, force, cancellationToken); }
        finally { execution.ThrottleGate.Release(); }
    }

    async Task<long> SendSpeed(Execution execution, bool force, CancellationToken? cancellationToken)
    {
        // An externally held train must NEVER receive a non-zero throttle
        // command, even if a concurrent Movement action changes DesiredSpeed.
        var speed =
            !execution.PrecisionStopped && execution.Moving && !IsHeld(execution)
                ? Math.Clamp(execution.DesiredSpeed, 0, 126)
                : 0;

        execution.Survey?.Throttle(speed);
        execution.MapClock?.Throttle(speed);
        var live = _hubState.Locos.GetValueOrDefault(
            execution.LocoAddress,
            new(execution.LocoAddress, 0, execution.Forward, 0));

        if (!force &&
            live.Speed == speed &&
            live.Forward == execution.Forward)
            return 0;

        if (!await _commandCenter.SetLocoAsync(
                execution.LocoAddress,
                speed,
                execution.Forward,
                cancellationToken ??
                    execution.Cancellation.Token))
            throw new InvalidOperationException("movement_loco_command_failed");

        // Timestamp command completion before broadcasting to UI subscribers.
        var completed = System.Diagnostics.Stopwatch.GetTimestamp();
        // Preserve function reports received while the speed command was in flight.
        var updated = _hubState.Locos.AddOrUpdate(execution.LocoAddress,
            live with { Speed = speed, Forward = execution.Forward },
            (_, latest) => latest with { Speed = speed, Forward = execution.Forward });

        LocoChanged?.Invoke(
            updated);
        return completed;
    }

    void ApplyFunctionState(Execution execution, int functionNumber, bool active) =>
        ApplyFunctionState(execution.LocoAddress, execution.Forward, functionNumber, active);

    void ApplyFunctionState(int address, bool forward, int functionNumber, bool active)
    {
        if (functionNumber is < 0 or > 31) return;
        var bit = 1u << functionNumber;
        var updated = _hubState.Locos.AddOrUpdate(address,
            new LocoFeedback(address, 0, forward, active ? bit : 0u),
            (_, live) => live with { FunctionsMask = active ? live.FunctionsMask | bit : live.FunctionsMask & ~bit });
        LocoChanged?.Invoke(updated);
    }

    async Task ArmDirection(Execution execution)
    {
        execution.Moving = false;
        await ApplySpeed(execution, force: true);
        await Task.Delay(150, execution.Cancellation.Token);
    }

    async Task PersistMovementTimingAsync(
        string pageId,
        long? startedAt,
        long? stoppedAt)
    {
        var path =
            Path.Combine(
                _env.ContentRootPath,
                "data",
                "config",
                "automations.json");

        if (!File.Exists(path))
            return;

        await _automationStorage.ExecuteAsync(
            async () =>
            {
                try
                {
                    var root =
                        JsonNode.Parse(
                            await File.ReadAllTextAsync(
                                path)) as
                            JsonObject;

                    var pages =
                        root?["movement"]?["pages"] as
                            JsonArray;

                    if (root is null ||
                        pages is null)
                        return false;

                    JsonObject? target =
                        null;

                    foreach (var node in pages)
                    {
                        if (node is not JsonObject page)
                            continue;

                        var id =
                            page["id"]?
                                .GetValue<string>();

                        if (string.Equals(
                                id,
                                pageId,
                                StringComparison.Ordinal))
                        {
                            target =
                                page;
                            break;
                        }
                    }

                    if (target is null)
                        return false;

                    target["startedAt"] =
                        startedAt.HasValue
                            ? JsonValue.Create(
                                startedAt.Value)
                            : null;

                    target["stoppedAt"] =
                        stoppedAt.HasValue
                            ? JsonValue.Create(
                                stoppedAt.Value)
                            : null;

                    var tempPath =
                        path +
                        ".movement-timing.tmp";

                    Directory.CreateDirectory(
                        Path.GetDirectoryName(
                            path)!);

                    await File.WriteAllTextAsync(
                        tempPath,
                        root.ToJsonString(
                            new JsonSerializerOptions
                            {
                                WriteIndented =
                                    false
                            }));

                    File.Move(
                        tempPath,
                        path,
                        true);

                    return true;
                }
                catch (Exception ex)
                {
                    _log.LogWarning(
                        ex,
                        "Movement timing could not be persisted for {PageId}",
                        pageId);

                    return false;
                }
            });
    }

    Dictionary<int, int> LoadFunctionBindingMap(int locoAddress)
    {
        var result = new Dictionary<int, int>();
        var path = Path.Combine(_env.ContentRootPath, "data", "config", "locos.json");

        if (!File.Exists(path))
            return result;

        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(path));

            if (doc.RootElement.ValueKind != JsonValueKind.Array)
                return result;

            foreach (var loco in doc.RootElement.EnumerateArray())
            {
                if (!loco.TryGetProperty("address", out var a) ||
                    !a.TryGetInt32(out var address) ||
                    address != locoAddress ||
                    !loco.TryGetProperty("functions", out var functions) ||
                    functions.ValueKind != JsonValueKind.Array)
                    continue;

                foreach (var fn in functions.EnumerateArray())
                {
                    if (!fn.TryGetProperty("bindingId", out var binding) ||
                        !binding.TryGetInt32(out var bindingId) ||
                        !fn.TryGetProperty("number", out var number) ||
                        !number.TryGetInt32(out var functionNumber))
                        continue;

                    if (bindingId > 0 && functionNumber is >= 0 and <= 68)
                        result.TryAdd(bindingId, functionNumber);
                }

                break;
            }
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Movement could not load locomotive function bindings");
        }

        return result;
    }

    static string AudioPath(string name)
    {
        var value =
            (name ?? "")
                .Trim();

        if (value.Length == 0)
            return "";

        if (value.StartsWith(
                "/",
                StringComparison.Ordinal))
            return value;

        return
            "/sd/audio/" +
            value +
            (
                value.Contains(
                    '.')
                    ? ""
                    : ".mp3"
            );
    }

    Task<bool> RequestAudio(
        Execution execution,
        string fileName,
        bool waitForEnd) =>
        RequestAudio(execution.Page.Id, fileName, waitForEnd, execution.Cancellation.Token);

    async Task<bool> RequestAudio(string source, string fileName, bool waitForEnd, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        var requestId =
            "movement-backend:" +
            source +
            ":" +
            Guid.NewGuid().ToString("N");

        if (!waitForEnd)
        {
            AudioRequested?.Invoke(
                new MovementAudioRequest(
                    requestId,
                    fileName,
                    false));

            return true;
        }

        var tcs =
            new TaskCompletionSource<bool>(
                TaskCreationOptions.RunContinuationsAsynchronously);

        if (!_pendingAudio.TryAdd(requestId, tcs))
            return false;

        using var registration =
            token.Register(
                () => tcs.TrySetCanceled(token));

        try
        {
            AudioRequested?.Invoke(new MovementAudioRequest(requestId, fileName, true));
            return await tcs.Task;
        }
        finally
        {
            _pendingAudio.TryRemove(requestId, out _);
        }
    }

    public bool CompleteAudio(
        string requestId,
        bool ok)
    {
        return _pendingAudio.TryGetValue(requestId, out var pending) && pending.TrySetResult(ok);
    }

    public void FailPendingAudio()
    {
        foreach (var pending in _pendingAudio.Values)
            pending.TrySetResult(false);
    }


    async Task<string?> AcquireActionTurnoutLock(
        Execution execution,
        ushort address,
        bool required)
    {
        if (!required)
            return null;

        var ownerId =
            "movement-action:" +
            execution.Page.Id +
            ":" +
            Guid.NewGuid().ToString("N");

        var lease =
            await _switchMan.AcquireAsync(
                [address],
                ownerId,
                "Movement action: " +
                    execution.Page.Name,
                0,
                execution.Cancellation.Token);

        if (!lease.Ok)
            throw new InvalidOperationException(
                lease.Error ??
                "movement_action_turnout_locked");

        return ownerId;
    }

    async Task SetBasicAccessoryAction(
        Execution execution,
        int rawAddress,
        bool active)
    {
        var address =
            (ushort)Math.Clamp(
                rawAddress,
                1,
                2048);

        var turnout =
            _layout.FindAccessory(
                RuntimeAccessoryKind.Turnout,
                address);

        var lockOwner =
            await AcquireActionTurnoutLock(
                execution,
                address,
                turnout is not null &&
                !turnout.TurnoutExtended &&
                !turnout.TurnoutVPin);

        try
        {
            if (!await _commandCenter.SetAccessoryAsync(
                    address,
                    active,
                    execution.Cancellation.Token))
                throw new InvalidOperationException(
                    "movement_accessory_command_failed");

            _layout.SetAccessory(
                address,
                active);
        }
        finally
        {
            if (lockOwner is not null)
                _switchMan.ReleaseOwned(
                    [address],
                    lockOwner);
        }
    }

    async Task SetExtendedAccessoryAction(
        Execution execution,
        int rawAddress,
        int rawAspect)
    {
        var address =
            (ushort)Math.Clamp(
                rawAddress,
                1,
                2048);

        var aspect =
            Math.Clamp(
                rawAspect,
                0,
                255);

        var turnout =
            _layout.FindAccessory(
                RuntimeAccessoryKind.Turnout,
                address);

        var lockOwner =
            await AcquireActionTurnoutLock(
                execution,
                address,
                turnout?.TurnoutExtended ==
                    true);

        try
        {
            if (!await _commandCenter.SetSignalAspectAsync(
                    address,
                    aspect,
                    execution.Cancellation.Token))
                throw new InvalidOperationException(
                    "movement_extended_accessory_command_failed");

            _layout.SetSignal(
                address,
                aspect);
        }
        finally
        {
            if (lockOwner is not null)
                _switchMan.ReleaseOwned(
                    [address],
                    lockOwner);
        }
    }

    int ResolveFunctionNumber(
        Execution execution,
        MovementActionModel action)
    {
        if (!action.FunctionBindingId.HasValue)
            return Math.Clamp(
                action.FunctionNumber,
                0,
                68);

        if (!execution.FunctionNumbersByBindingId.TryGetValue(
                action.FunctionBindingId.Value,
                out var functionNumber))
            throw new InvalidOperationException(
                "movement_function_binding_not_found:" +
                action.FunctionBindingId.Value);

        return Math.Clamp(
            functionNumber,
            0,
            68);
    }

    async Task ExecuteAction(
        Execution execution,
        MovementActionModel action)
    {
        execution.Cancellation.Token.ThrowIfCancellationRequested();

        switch (action.Kind)
        {
            case "speed":
                execution.DesiredSpeed = Math.Clamp(action.Speed, 0, 126);
                Patch(
                    execution,
                    desiredSpeed: execution.DesiredSpeed);
                await ApplySpeed(execution, force: true);
                return;

            case "function":
                {
                    var fn =
                        ResolveFunctionNumber(
                            execution,
                            action);

                    if (!await _commandCenter.SetLocoFunctionAsync(
                            execution.LocoAddress,
                            fn,
                            action.FunctionActive,
                            execution.Cancellation.Token))
                        throw new InvalidOperationException("movement_function_command_failed");

                    ApplyFunctionState(
                        execution,
                        fn,
                        action.FunctionActive);

                    return;
                }

            case "horn":
                {
                    var fn =
                        ResolveFunctionNumber(
                            execution,
                            action);

                    if (!await _commandCenter.SetLocoFunctionAsync(
                            execution.LocoAddress,
                            fn,
                            true,
                            execution.Cancellation.Token))
                        throw new InvalidOperationException("movement_horn_on_failed");

                    ApplyFunctionState(
                        execution,
                        fn,
                        true);

                    try
                    {
                        await Task.Delay(
                            Math.Clamp(action.PulseMs, 1, 600000),
                            execution.Cancellation.Token);
                    }
                    finally
                    {
                        if (await _commandCenter.SetLocoFunctionAsync(
                                execution.LocoAddress,
                                fn,
                                false,
                                CancellationToken.None))
                            ApplyFunctionState(
                                execution,
                                fn,
                                false);
                    }

                    return;
                }

            case "delay":
                await Task.Delay(
                    Math.Clamp(action.DelayMs, 0, 600000),
                    execution.Cancellation.Token);
                return;

            case "randomDelay":
                {
                    var min = Math.Clamp(Math.Min(action.MinDelayMs, action.MaxDelayMs), 0, 600000);
                    var max = Math.Clamp(Math.Max(action.MinDelayMs, action.MaxDelayMs), min, 600000);
                    var ms = Random.Shared.Next(min, max + 1);
                    await Task.Delay(ms, execution.Cancellation.Token);
                    return;
                }

            case "playAudio":
                {
                    var path = AudioPath(action.AudioName);
                    if (path.Length == 0)
                        return;

                    if (!await RequestAudio(
                            execution,
                            path,
                            action.AudioWaitForEnd))
                        throw new InvalidOperationException("movement_audio_failed");

                    return;
                }

            case "randomPlay":
                {
                    var roll =
                        Random.Shared.Next(
                            1,
                            11);

                    var threshold =
                        Math.Clamp(
                            (int)Math.Round(
                                action.RandomPlayChancePercent /
                                10d,
                                MidpointRounding.AwayFromZero),
                            1,
                            9);

                    if (roll > threshold)
                    {
                        Patch(
                            execution,
                            info:
                                "Random audio skipped: " +
                                roll +
                                "/" +
                                threshold,
                            setInfo:
                                true);

                        return;
                    }

                    Patch(
                        execution,
                        info:
                            "Random audio playing: " +
                            roll +
                            "/" +
                            threshold,
                        setInfo:
                            true);

                    var path =
                        AudioPath(
                            action.AudioName);

                    if (path.Length == 0)
                        return;

                    if (!await RequestAudio(
                            execution,
                            path,
                            action.AudioWaitForEnd))
                        throw new InvalidOperationException(
                            "movement_audio_failed");

                    return;
                }

            case "setAccessory":
                await SetBasicAccessoryAction(
                    execution,
                    action.AccessoryAddress,
                    action.AccessoryActive);
                return;

            case "setExtendedAccessory":
                await SetExtendedAccessoryAction(
                    execution,
                    action.AccessoryAddress,
                    action.AccessoryAspect);
                return;

            case "log":
                _log.LogInformation(
                    "Movement {Movement}: {Message}",
                    execution.Page.Name,
                    action.Message);
                return;
        }
    }

    async Task RunActionSequence(
        Execution execution,
        IEnumerable<MovementActionModel> actions)
    {
        foreach (var action in actions)
            await ExecuteAction(execution, action);
    }

    async Task RunActions(
        Execution execution,
        string resourceKey,
        string when)
    {
        var matching = execution.Page.Actions
            .Where(x =>
                string.Equals(x.ResourceKey, resourceKey, StringComparison.Ordinal) &&
                string.Equals(x.When, when, StringComparison.Ordinal))
            .ToArray();

        var sequenceOrder = new List<uint>();
        var groups = new Dictionary<uint, List<MovementActionModel>>();
        var modes = new Dictionary<uint, string>();

        foreach (var action in matching)
        {
            var sequenceToken =
                DispatcherRuntime.ResourceToken(
                    string.IsNullOrWhiteSpace(action.SequenceId)
                        ? "legacy:" + resourceKey + ":" + when
                        : action.SequenceId);

            if (!groups.TryGetValue(sequenceToken, out var items))
            {
                items = [];
                groups[sequenceToken] = items;
                modes[sequenceToken] = action.SequenceMode;
                sequenceOrder.Add(sequenceToken);
            }

            items.Add(action);
        }

        foreach (var id in sequenceOrder)
        {
            var items = groups[id];

            if (string.Equals(modes[id], "background", StringComparison.Ordinal))
            {
                var task = RunActionSequence(execution, items)
                    .ContinueWith(
                        t =>
                        {
                            if (t.IsFaulted)
                                _log.LogError(
                                    t.Exception,
                                    "Movement background sequence failed: {Movement}",
                                    execution.Page.Name);
                        },
                        CancellationToken.None,
                        TaskContinuationOptions.ExecuteSynchronously,
                        TaskScheduler.Default);

                execution.BackgroundTasks.Add(task);
            }
            else
            {
                await RunActionSequence(execution, items);
            }
        }
    }

    bool ArmResourceLeave(
        Execution execution,
        MovementPlanResourceModel resource)
    {
        var resourceToken =
            DispatcherRuntime.ResourceToken(
                resource.Key);

        execution.ResourceLeaveFired.Remove(
            resourceToken);

        var rule =
            EffectiveResourceRule(
                execution.Page,
                resource,
                "leave");

        if (rule.Conditions.Length == 0)
            return false;

        execution.ResourceLeaves[
            resourceToken] =
            new ResourceLeaveState
            {
                Resource =
                    resource
            };

        return true;
    }

    async Task DrainReadyResourceLeaves(
        Execution execution)
    {
        var ready =
            execution.ResourceLeaves
                .Where(pair =>
                    ResourceEventSatisfied(
                        execution.Page,
                        pair.Value.Resource,
                        "leave"))
                .Select(pair =>
                    pair.Key)
                .ToArray();

        foreach (var key in ready)
        {
            if (!execution.ResourceLeaves.Remove(
                    key,
                    out var state))
                continue;

            execution.ResourceLeaveFired.Add(
                key);

            EmitTrainEvent(
                execution,
                "leave",
                state.Resource);

            await RunActions(
                execution,
                state.Resource.Key,
                "leave");
        }
    }

    async Task RunLegacyResourceLeaveIfNeeded(
        Execution execution,
        MovementPlanResourceModel resource)
    {
        await DrainReadyResourceLeaves(
            execution);

        var resourceToken =
            DispatcherRuntime.ResourceToken(
                resource.Key);

        if (execution.ResourceLeaveFired.Contains(
                resourceToken) ||
            execution.ResourceLeaves.ContainsKey(
                resourceToken))
            return;

        execution.ResourceLeaveFired.Add(
            resourceToken);

        EmitTrainEvent(
            execution,
            "leave",
            resource);

        await RunActions(
            execution,
            resource.Key,
            "leave");
    }

    async Task WaitResourceEntry(
        Execution execution,
        MovementPlanLegModel leg,
        MovementPlanResourceModel resource,
        BlockLeaveState blockLeaveState,
        BlockApproachState blockApproachState)
    {
        var eventName =
            string.Equals(resource.Kind, "turnout", StringComparison.Ordinal)
                ? "approach"
                : "enter";

        var rule =
            EffectiveResourceRule(
                execution.Page,
                resource,
                eventName);

        if (rule.Conditions.Length == 0)
            return;

        while (!ResourceEventSatisfied(
                   execution.Page,
                   resource,
                   eventName))
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();
            // A missing upstream contact must never keep the survey locomotive
            // moving past an occupied destination. TraverseLeg stops before release.
            if ((execution.Survey != null || execution.Tour != null) && leg.To.SensorAddress is > 0 and <= 65535 &&
                _layout.TryGetSensorState((ushort)leg.To.SensorAddress.Value, out var arrived) && arrived)
                throw new InvalidOperationException("survey_missed:" + resource.Name);

            await DrainReadyResourceLeaves(
                execution);

            await MaybeRunBlockLeave(
                execution,
                leg,
                blockLeaveState);

            await MaybeRunBlockApproach(
                execution,
                leg,
                blockApproachState);

            Patch(
                execution,
                info:
                    "Waiting for " +
                    resource.Name,
                setInfo:
                    true);

            await Task.Delay(
                75,
                execution.Cancellation.Token);
        }
    }

    DepartureObservation ObserveDeparture(MovementPlanLegModel leg) =>
        new(CreateBlockLeaveState(leg),
            _layout.ReedDetectionMode && leg.To.SensorAddress is >= 1 and <= 65535
                ? _layout.SensorOnGeneration((ushort)leg.To.SensorAddress.Value)
                : 0);

    BlockLeaveState CreateBlockLeaveState(
        MovementPlanLegModel leg)
    {
        var sensor =
            leg.From.SensorAddress;

        return new BlockLeaveState
        {
            SeenOccupied =
                sensor is >= 1 and <= 65535 &&
                _layout.TryGetSensorState(
                    (ushort)sensor.Value,
                    out var occupied) &&
                occupied,
            Fired =
                false
        };
    }

    void EvaluateNextLegTurnoutAvailability(
        Execution execution,
        MovementPlanLegModel leg,
        BlockApproachState state)
    {
        state.NextLegTurnoutBlocked =
            false;

        state.BlockingTurnout =
            null;

        state.BlockingOwnerName =
            null;

        var next =
            execution.Plan.Legs.ElementAtOrDefault(
                leg.Index + 1);

        if (next is null)
            return;

        var ownOwnerPrefix =
            "movement:" +
            execution.Page.Id +
            ":leg:";

        foreach (var requirement in
                 next.TurnoutStates)
        {
            if (!_switchMan.IsLocked(
                    requirement.Address,
                    out var lockInfo) ||
                lockInfo is null)
                continue;

            if (lockInfo.OwnerId.StartsWith(
                    ownOwnerPrefix,
                    StringComparison.Ordinal))
                continue;

            state.NextLegTurnoutBlocked =
                true;

            state.BlockingTurnout =
                requirement.Address;

            state.BlockingOwnerName =
                lockInfo.OwnerName;

            Patch(
                execution,
                info:
                    "Next leg blocked by turnout #" +
                    requirement.Address +
                    " owned by " +
                    lockInfo.OwnerName +
                    "; train will stop at " +
                    leg.To.Name,
                setInfo:
                    true);

            return;
        }
    }

    async Task WaitBlockEventDelay(
        Execution execution,
        int delayMs,
        string label)
    {
        var remaining =
            Math.Clamp(
                delayMs,
                0,
                600000);

        if (remaining <= 0)
            return;

        Patch(
            execution,
            info:
                label +
                " delay: " +
                remaining +
                " ms",
            setInfo:
                true);

        while (remaining > 0)
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();

            var slice =
                Math.Min(
                    remaining,
                    100);

            await Task.Delay(
                slice,
                execution.Cancellation.Token);

            remaining -=
                slice;
        }
    }

    async Task MaybeRunBlockApproach(
        Execution execution,
        MovementPlanLegModel leg,
        BlockApproachState state)
    {
        if (state.Fired ||
            leg.ApproachWhen.Length == 0 ||
            !ConditionsSatisfied(
                leg.ApproachWhen))
            return;

        state.Fired =
            true;

        await WaitBlockEventDelay(
            execution,
            execution.Precision ? 0 : leg.ApproachDelayMs,
            "Approach " +
            leg.To.Name);

        EvaluateNextLegTurnoutAvailability(
            execution,
            leg,
            state);

        EmitTrainEvent(
            execution,
            "arrival",
            leg.To);

        await RunActions(
            execution,
            leg.To.Key,
            "approach");

        Patch(
            execution,
            info:
                "Approaching: " +
                leg.To.Name,
            setInfo:
                true);
    }

    async Task MaybeRunBlockLeave(
        Execution execution,
        MovementPlanLegModel leg,
        BlockLeaveState state)
    {
        // Point sensors cannot prove the trailing end has left a block.
        // Emit LEAVE only after a confirmed destination arrival.
        if (_layout.ReedDetectionMode)
            return;

        if (state.Fired ||
            leg.LeaveWhen.Length == 0)
            return;

        if (leg.LeaveWhenExplicit)
        {
            if (!ConditionsSatisfied(
                    leg.LeaveWhen))
                return;
        }
        else
        {
            var sensor =
                leg.From.SensorAddress;

            if (sensor is null ||
                sensor is < 1 or > 65535)
                return;

            if (!_layout.TryGetSensorState(
                    (ushort)sensor.Value,
                    out var occupied))
                return;

            if (occupied)
            {
                state.SeenOccupied =
                    true;
                return;
            }

            if (!state.SeenOccupied)
                return;
        }

        state.Fired =
            true;

        await WaitBlockEventDelay(
            execution,
            execution.Precision ? 0 : leg.LeaveDelayMs,
            "Leave " +
            leg.From.Name);

        EmitTrainEvent(
            execution,
            "leave",
            leg.From);

        await RunActions(
            execution,
            leg.From.Key,
            "leave");

        Patch(
            execution,
            info:
                "Left block: " +
                leg.From.Name,
            setInfo:
                true);
    }

    async Task WaitForBlockLeave(
        Execution execution,
        MovementPlanLegModel leg,
        BlockLeaveState state)
    {
        if (_layout.ReedDetectionMode)
            return;

        if (state.Fired ||
            leg.LeaveWhen.Length == 0)
            return;

        while (!state.Fired)
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();

            await DrainReadyResourceLeaves(
                execution);

            await MaybeRunBlockLeave(
                execution,
                leg,
                state);

            if (state.Fired)
                return;

            Patch(
                execution,
                info:
                    "Waiting to leave " +
                    leg.From.Name,
                setInfo:
                    true);

            await Task.Delay(
                100,
                execution.Cancellation.Token);
        }
    }

    async Task RunBlockLeaveFallback(
        Execution execution,
        MovementPlanLegModel leg,
        BlockLeaveState state)
    {
        if (state.Fired)
            return;

        state.Fired =
            true;

        await RunActions(
            execution,
            leg.From.Key,
            "leave");

        Patch(
            execution,
            info:
                "Left block: " +
                leg.From.Name,
            setInfo:
                true);
    }

    bool TargetBlockBasicallyFree(
        MovementPlanLegModel leg)
    {
        if (leg.To.BlockId is null)
            return false;

        var block =
            Block(
                leg.To.BlockId.Value);

        /*
         * Simple baseline rule: the target may be used only when it has no
         * real locomotive and no target marker from anybody else.
         */
        return block is not null && !_layout.IsBlockClosed(block.Id) &&
               block.LocoAddress == 0 &&
               string.IsNullOrEmpty(
                   block.LocoId);
    }

    static bool HasBlockingAction(
        MovementPageModel page,
        string resourceKey,
        string when) =>
        page.Actions.Any(action =>
            string.Equals(
                action.ResourceKey,
                resourceKey,
                StringComparison.Ordinal) &&
            string.Equals(
                action.When,
                when,
                StringComparison.Ordinal) &&
            string.Equals(
                action.SequenceMode,
                "blocking",
                StringComparison.Ordinal));

    // Return the exact current blocker from the authoritative runtime state.
    // Do not infer FREE from a stale UI indicator or a sensor that is UNKNOWN.
    // Dispatcher still independently checks leases, locks and all safety sensors
    // before granting authority to the next leg.
    string? NextLegAvailabilityBlocker(
        MovementPlanLegModel leg,
        IReadOnlyList<ushort> sensors)
    {
        if (leg.To.BlockId is not (>= 1 and <= 65535))
            return "destination block is not configured";

        var target = Block(leg.To.BlockId.Value);
        if (target is null)
            return "destination block " + leg.To.Name + " is missing";

        if (_layout.IsBlockClosed(target.Id)) return "block_closed:" + leg.To.Name;
        if (target.LocoAddress > 0)
            return "destination " + leg.To.Name +
                   " is still assigned to loco #" + target.LocoAddress;

        if (target.TargetOnly)
            return "destination " + leg.To.Name +
                   " still has a target reservation" +
                   (target.TargetLocoAddress > 0
                       ? " for loco #" + target.TargetLocoAddress
                       : "");

        if (!string.IsNullOrEmpty(target.LocoId))
            return "destination " + leg.To.Name +
                   " still has an occupied block assignment";

        if (_layout.ReedDetectionMode) return null;

        foreach (var sensor in sensors)
        {
            if (!_layout.TryGetSensorState(sensor, out var on))
                return "safety sensor #" + sensor + " is UNKNOWN";
            if (on)
                return "safety sensor #" + sensor + " is ON (occupied)";
        }

        return null;
    }

    static bool SameCompletedLeg(
        MovementPlanLegModel completed,
        MovementPlanLegModel candidate) =>
        completed.From.BlockId == candidate.From.BlockId &&
        completed.To.BlockId == candidate.To.BlockId &&
        completed.DepartureReferenceDirection == candidate.DepartureReferenceDirection &&
        completed.ArrivalReferenceDirection == candidate.ArrivalReferenceDirection &&
        completed.Resources.Select(item => item.Key)
            .SequenceEqual(candidate.Resources.Select(item => item.Key)) &&
        completed.TurnoutStates.SequenceEqual(candidate.TurnoutStates);

    // Start with complete, eligible routes in cost order. Keep the destination
    // draw independent of how many VIA tracks lead there. Each subsequent
    // draw narrows those routes, so incompatible tracks cannot be combined.
    internal static T? ChooseStationRoute<T>(
        IEnumerable<T> ranked, Func<T, MovementPageModel> pageOf, int firstLeg = 0) where T : class
    {
        var routes = ranked.ToArray();
        if (routes.Length < 2) return routes.FirstOrDefault();
        var first = pageOf(routes[0]);
        if (first.StationPlatformRandom is not { } random) return routes[0];

        void ChooseTrack(Func<MovementPageModel, int> track)
        {
            var groups = routes.GroupBy(route => track(pageOf(route))).ToArray();
            if (groups.Length > 1) routes = groups[random.Next(groups.Length)].ToArray();
        }

        // Draw only as far as the next stop. Later choices use fresh occupancy
        // after the dwell, with the completed physical prefix held fixed.
        ChooseTrack(page => page.SectionTarget(firstLeg));
        var end = first.SectionEnd(firstLeg);
        for (var i = 0; i < first.StationViaPlatforms.Length && routes.Length > 1; i++)
            if (first.StationViaPlatforms[i].Leg >= firstLeg && first.StationViaPlatforms[i].Leg < end)
                ChooseTrack(page => page.StationViaPlatforms[i].Block);
        return routes[0];
    }

    // A continuation must preserve the exact physical legs already travelled
    // and have its own validated braking plan when precision is enabled.
    StationAlternative? StationContinuation(Execution execution, int firstLeg, bool afterStop)
    {
        if (execution.Moving || execution.CurrentBlockId == null) return null;
        var current = execution.Plan;
        var choices = execution.StationAlternatives;
        if (choices.Length == 0) choices = [new(execution.Page, current)];
        var alternatives = choices.Where(option =>
                (!execution.Precision || execution.Holds.ContainsKey(option.Plan)) &&
                option.Plan.Legs.Length > firstLeg &&
                option.Plan.Legs[firstLeg].From.BlockId == execution.CurrentBlockId &&
                (!afterStop || option.Page.StationViaWaits?.ContainsKey(firstLeg - 1) == true) &&
                Enumerable.Range(0, firstLeg).All(index =>
                    SameCompletedLeg(current.Legs[index], option.Plan.Legs[index]))).ToArray();
        var deferred = QueueStationDeparture(execution.LocoAddress, alternatives, firstLeg, onlyIfQueued: !afterStop);
        execution.ClosedSection = CommonClosure(alternatives, firstLeg);
        var ranked = alternatives.Where(option => !deferred.Contains(option.Page) &&
                AutoSectionBlocker(option.Page, option.Plan, firstLeg) == null)
            .OrderBy(option => RouteCost(option.Plan, firstLeg));
        return ChooseStationRoute(ranked, option => option.Page, firstLeg);
    }

    void UseStationRoute(Execution execution, StationAlternative candidate, int firstLeg)
    {
        execution.Page = candidate.Page;
        execution.Plan = candidate.Plan;
        Publish(execution, execution.State with
        {
            PlannedLegs = MovementDisplayLeg.FromPlan(candidate.Plan),
            RouteDescription = candidate.Plan.DescribeRoute(),
            StationSectionTarget = candidate.Page.SectionTarget(firstLeg),
            StationSectionBlocked = false, StationViaSeconds = null, Info = null
        });
    }

    MovementPlanLegModel? TrySelectStationAlternative(Execution execution, MovementPlanLegModel blockedLeg)
    {
        if (execution.StationAlternatives.Length < 2 || blockedLeg.From.BlockId is null) return null;
        var candidate = StationContinuation(execution, blockedLeg.Index, afterStop: false);
        if (candidate == null) return null;
        var alternateLeg = candidate.Plan.Legs[blockedLeg.Index];
        _log.LogInformation(
            "Station Route {Movement} loco #{Loco}: replanning at {Current} from blocked {OldTarget} to {NewTarget}; destination {Destination}",
            execution.Page.Name, execution.LocoAddress, blockedLeg.From.Name,
            blockedLeg.To.Name, alternateLeg.To.Name, candidate.Plan.Blocks[^1].Name);
        UseStationRoute(execution, candidate, blockedLeg.Index);
        return alternateLeg;
    }

    static bool ResolveArrivalOrientation(bool decoderForward, bool departureReversed,
        string? arrivalDirection) => arrivalDirection switch
    {
        "forward" => !decoderForward,
        "reverse" => decoderForward,
        null => departureReversed,
        _ => throw new InvalidOperationException("movement_invalid_reference_direction")
    };

    // Reed promotion can win the race with cancellation, including a prepared leg.
    void ReconcileStoppedPosition(Execution execution)
    {
        var assigned = _layout.BlocksForPersistence()
            .FirstOrDefault(block => block.LocoAddress == execution.LocoAddress);
        execution.CurrentBlockId = assigned?.Id;
        execution.TargetBlockId = null;
    }

    async Task<MovementPlanLegModel?> WaitPreDepartureAvailability(
        Execution execution,
        MovementPlanLegModel leg)
    {
        var sensors =
            EffectiveSafetySensors(
                execution.Page,
                leg);

        string? previousBlocker = null;
        while (true)
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();

            // Re-read block assignments and live feedback every 150 ms. A
            // temporarily blocked train automatically resumes as soon as ALL
            // checks clear; it never requires a manual restart.
            var blocker =
                NextLegAvailabilityBlocker(leg, sensors);
            if (blocker is null)
            {
                if (previousBlocker is not null)
                {
                    _log.LogInformation(
                        "Movement {Movement} loco #{Loco}: next leg {From}->{To} became available after waiting for {Blocker}",
                        execution.Page.Name,
                        execution.LocoAddress,
                        leg.From.Name,
                        leg.To.Name,
                        previousBlocker);

                    Patch(
                        execution,
                        info: "Next leg available: " +
                              leg.From.Name + " -> " + leg.To.Name,
                        setInfo: true);
                }
                return leg;
            }

            execution.Moving = false;
            await ApplySpeed(execution, force: false);

            if (execution.FinishAtNextBlock && blocker.StartsWith("block_closed:", StringComparison.Ordinal))
                return null;

            // Replanning is allowed ONLY at a confirmed stopped block,
            // before the next leg's Dispatcher lease is acquired. The
            // Dispatcher performs full live checks again after the switch.
            var alternative = TrySelectStationAlternative(execution, leg);
            if (alternative is not null)
                return alternative;

            if (!string.Equals(
                    previousBlocker,
                    blocker,
                    StringComparison.Ordinal))
            {
                _log.LogInformation(
                    "Movement {Movement} loco #{Loco}: next leg {From}->{To} waiting: {Blocker}",
                    execution.Page.Name,
                    execution.LocoAddress,
                    leg.From.Name,
                    leg.To.Name,
                    blocker);
                previousBlocker = blocker;
            }

            Patch(
                execution,
                info: blocker.StartsWith("block_closed:", StringComparison.Ordinal) ? blocker :
                      "Waiting for next leg " +
                      leg.From.Name + " -> " + leg.To.Name +
                      ": " + blocker +
                      (execution.StationAlternatives.Length > 1
                          ? "; checking " + (execution.StationAlternatives
                              .Select(item => item.Plan.Blocks[^1].BlockId)
                              .Distinct().Count() - 1) +
                            " alternative station destination(s)"
                          : ""),
                setInfo: true);

            await Task.Delay(
                150,
                execution.Cancellation.Token);
        }
    }

    static bool RetryableDispatcherFailure(
        DispatcherAcquireResult result)
    {
        if (result.Error?.StartsWith("block_closed:", StringComparison.Ordinal) == true) return true;
        if (result.BlockingSensor.HasValue ||
            result.BlockingBlock.HasValue &&
            string.Equals(
                result.Error,
                "destination_block_busy",
                StringComparison.Ordinal))
            return true;

        var error =
            result.Error ??
            "";

        return
            string.Equals(
                error,
                "safety_sensor_not_free",
                StringComparison.Ordinal) ||
            string.Equals(
                error,
                "destination_block_busy",
                StringComparison.Ordinal) ||
            string.Equals(
                error,
                "turnout_locked",
                StringComparison.Ordinal) ||
            string.Equals(
                error,
                "turnout_lock_timeout",
                StringComparison.Ordinal) ||
            string.Equals(
                error,
                "dispatcher_resource_locked",
                StringComparison.Ordinal);
    }

    async Task<DispatcherLegLeaseInfo> AcquireLeg(
        Execution execution,
        MovementPlanLegModel leg)
    {
        if (leg.From.BlockId is null ||
            leg.To.BlockId is null)
            throw new InvalidOperationException("movement_leg_block_missing");

        var arrivalReversed = ResolveArrivalOrientation(execution.Forward,
            _hubState.IsLocoOrientationReversed(execution.LocoAddress),
            leg.ArrivalReferenceDirection);

        var ownerId =
            "movement:" +
            execution.Page.Id +
            ":leg:" +
            leg.Index +
            ":" +
            Guid.NewGuid().ToString("N");

        while (true)
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();

            if (execution.Page.StationCertain != null &&
                YieldStationDeparture(execution, leg.Index))
            {
                await Task.Delay(150, execution.Cancellation.Token);
                continue;
            }

            var station = execution.Page.StationCertain != null;
            if (station)
            {
                var section = StationResources(new(execution.Page, execution.Plan), leg.Index).ToHashSet();
                if (!_dispatcher.TryClaimStationSection(execution.StationOwner, execution.LocoAddress, section))
                {
                    var wait = CommonClosure([new(execution.Page, execution.Plan)], leg.Index) ?? "Waiting for route authority";
                    if (execution.State.Info != wait)
                        Patch(execution, info: wait, setInfo: true);
                    await Task.Delay(150, execution.Cancellation.Token);
                    continue;
                }
            }

            var result =
                await _dispatcher.AcquireLegAsync(
                    new DispatcherLegRequest(
                        ownerId,
                        "Movement: " + execution.Page.Name,
                        (ushort)execution.LocoAddress,
                        (ushort)leg.From.BlockId.Value,
                        (ushort)leg.To.BlockId.Value,
                        leg.TurnoutStates,
                        EffectiveSafetySensors(
                            execution.Page,
                            leg),
                        leg.Resources
                            .Where(resource =>
                                string.Equals(
                                    resource.Kind,
                                    "segment",
                                    StringComparison.Ordinal))
                            .Select(resource =>
                                DispatcherRuntime.ResourceToken(
                                    "segment:" +
                                    resource.Name))
                            .Distinct()
                            .OrderBy(
                                token => token)
                            .ToArray(),
                        0, ArrivalOrientationReversed: arrivalReversed)
                    {
                        StationOwner = station ? execution.StationOwner : null,
                        SettingTurnouts = station ? () => Patch(execution, info: "Setting station turnouts", setInfo: true) : null
                    },
                    execution.Cancellation.Token);

            if (result.Ok && result.Lease is not null)
            {
                if (execution.Page.StationCertain != null)
                    EndStationDeparture(execution.LocoAddress);
                execution.TargetBlockId = leg.To.BlockId;

                Patch(
                    execution,
                    info:
                        "Route authority acquired to " +
                        leg.To.Name,
                    setInfo:
                        true);

                return result.Lease;
            }

            if (station && (leg.Index == 0 || execution.Page.StationViaWaits?.ContainsKey(leg.Index - 1) == true))
                _dispatcher.ReleaseStationSection(execution.StationOwner);

            if (!RetryableDispatcherFailure(
                    result))
                throw new InvalidOperationException(
                    result.Error ??
                    "dispatcher_acquire_failed");

            execution.Moving = false;
            await ApplySpeed(execution, force: false);

            Patch(
                execution,
                info: result.Error?.StartsWith("block_closed:", StringComparison.Ordinal) == true ? result.Error :
                    result.BlockingSensor.HasValue
                        ? "Waiting for safety sensor #" + result.BlockingSensor.Value
                        : result.BlockingBlock.HasValue
                            ? "Waiting for block " +
                              (execution.Plan.Blocks.FirstOrDefault(block =>
                                   block.BlockId == result.BlockingBlock.Value)?.Name
                               ?? (Block(result.BlockingBlock.Value) is { } blockingBlock
                                   ? BlockLabel(blockingBlock)
                                   : "#" + result.BlockingBlock.Value))
                            : result.Error == "turnout_locked"
                                ? "Waiting for turnout lock"
                                : "Waiting for route authority",
                setInfo: true);

            await Task.Delay(
                150,
                execution.Cancellation.Token);
        }
    }

    async Task WaitForHeldLegReady(
        Execution execution,
        DispatcherLegLeaseInfo lease,
        MovementPlanLegModel leg)
    {
        while (true)
        {
            execution.Cancellation.Token.ThrowIfCancellationRequested();

            var authority =
                _dispatcher.ValidateHeldLeg(
                    lease.OwnerId);

            if (authority.Ok)
                return;

            if (!string.Equals(
                    authority.Error,
                    "safety_sensor_not_free",
                    StringComparison.Ordinal))
                throw new InvalidOperationException(
                    authority.Error ??
                    "movement_authority_lost_before_departure");

            execution.Moving =
                false;

            await ApplySpeed(
                execution,
                force:
                    false);

            Patch(
                execution,
                info:
                    authority.BlockingSensor.HasValue
                        ? "Waiting for safety sensor #" +
                          authority.BlockingSensor.Value +
                          " before departure"
                        : "Waiting for held route safety before departure",
                setInfo:
                    true);

            await Task.Delay(
                100,
                execution.Cancellation.Token);
        }
    }

    async Task TraverseLeg(
        Execution execution,
        MovementPlanLegModel leg)
    {
        execution.CurrentBlockId = leg.From.BlockId;

        Patch(
            execution,
            currentResourceKey: leg.From.Key,
            setCurrentResource: true,
            activeRouteResourceKey: leg.From.Key,
            setActiveRoute: true);

        await WaitForExternalHolds(
            execution,
            leg);

        PreparedLeg? prepared;

        lock (execution.PreparedLegLeases)
            execution.PreparedLegLeases.Remove(
                leg.Index,
                out prepared);
        var preparedLease = prepared?.Lease;

        if (leg.DepartWhen.Length > 0)
        {
            await WaitUntil(
                execution,
                () => ConditionsSatisfied(leg.DepartWhen),
                "Waiting for departure condition at " + leg.From.Name);
        }

        /*
         * BEFORE DEPART intentionally runs before route authority is acquired
         * for normal/station starts. A through leg may already have been
         * prepared at the previous ARRIVED boundary; that fast path is only
         * used when there is no blocking ARRIVED/BEFORE DEPART sequence.
         */
        if (preparedLease is null)
        {
            var available = await WaitPreDepartureAvailability(execution, leg);
            if (available == null) return;
            leg = available;
        }

        EmitTrainEvent(
            execution,
            "beforeLeave",
            leg.From);

        await RunActions(
            execution,
            leg.From.Key,
            "beforeDepart");

        if (IsHeld(
                execution))
        {
            if (preparedLease is not null)
            {
                _dispatcher.ReleaseLeg(
                    preparedLease.OwnerId);

                preparedLease =
                    null;

                execution.TargetBlockId =
                    null;
            }

            await WaitForExternalHolds(
                execution,
                leg);
        }

        /*
         * BEFORE START is intentionally blocking and runs before route
         * authority / turnout acquisition. Announcements and departure delays
         * must finish before downstream turnouts are reserved or changed.
         */
        await EmitTrainEventBlocking(
            execution,
            "beforeStart",
            leg.From);

        /*
         * Keep rolling while acquiring/setting the next leg when the simple
         * movement authority is already clear. The dispatcher still validates
         * the destination block, every effective safety sensor, resource
         * ownership and turnout ownership before granting the lease.
         */
        var lease =
            preparedLease ??
            await AcquireLeg(
                execution,
                leg);

        execution.ActiveLegOwnerId =
            lease.OwnerId;

        // Observe the actual destination ON independently of 100 ms movement
        // polling and blocking arrival actions. Never keep a timer beyond its lease.
        var precise = execution.Precision;
        using var brakeLifetime = precise
            ? CancellationTokenSource.CreateLinkedTokenSource(execution.Cancellation.Token) : null;
        var edge = new LayoutRuntime.BrakeEdge((ushort)(leg.From.SensorAddress ?? 0));
        var sensor = (ushort)(leg.To.SensorAddress ?? 0);
        async Task Brake(CancellationToken token)
        {
            PrecisionStopPlanner.StopPlan? stop = null;
            long since = 0;
            double? requestedMs = null, completedMs = null;
            string outcome = "cancelled";
            try
            {
                since = await edge.Arrival.Task.WaitAsync(token);
                stop = execution.Holds[execution.Plan][leg.Index];
                var hold = stop.HoldSeconds;
                while (since != 0)
                {
                    token.ThrowIfCancellationRequested();
                    if (!_layout.TryGetSensorState(sensor, out var detected) || !detected ||
                        !_hubState.TrackPower || _hubState.EmergencyStop ||
                        !execution.Moving || IsHeld(execution) ||
                        execution.DesiredSpeed != execution.Page.Speed ||
                        !_hubState.Locos.TryGetValue(execution.LocoAddress, out var live) ||
                        live.Speed != execution.Page.Speed || live.Forward != execution.Forward)
                        throw new InvalidOperationException("precision_approach_interrupted");
                    var remaining = hold - System.Diagnostics.Stopwatch.GetElapsedTime(since).TotalSeconds;
                    if (remaining <= 0) break;
                    await Task.Delay(TimeSpan.FromSeconds(Math.Min(remaining, 0.05)), token);
                }
                token.ThrowIfCancellationRequested();
                execution.PrecisionStopped = true;
                execution.ResumeAfterExternalHold = false;
                execution.Moving = false;
                execution.DesiredSpeed = 0;
                if (since != 0) requestedMs = System.Diagnostics.Stopwatch.GetElapsedTime(since).TotalMilliseconds;
                var completed = await ApplySpeed(execution, true, token);
                if (since != 0) completedMs = System.Diagnostics.Stopwatch.GetElapsedTime(since, completed).TotalMilliseconds;
                outcome = since == 0 ? "noTimestamp" : "sent";
                Patch(execution, desiredSpeed: 0);
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
            catch (Exception ex)
            {
                _log.LogError(ex, "Precision stop failed for {Loco}", execution.LocoAddress);
                execution.SafetyError = ex.Message == "precision_approach_interrupted"
                    ? ex.Message : "precision_stop_failed";
                outcome = execution.SafetyError;
                execution.PrecisionStopped = true;
                execution.Cancellation.Cancel();
            }
            finally
            {
                if (stop != null)
                    RecordBrake(new(DateTimeOffset.UtcNow, execution.LocoAddress, sensor, stop,
                        requestedMs, completedMs, outcome, outcome == "sent" ? edge.Speed(stop.MeasurementMm, since) : null));
            }
        }
        Task? brake = null;
        var legCompleted = false;
        try
        {
            if (leg.DepartWhen.Length > 0)
            {
                await WaitUntil(
                    execution,
                    () => ConditionsSatisfied(leg.DepartWhen),
                    "Waiting for departure condition at " + leg.From.Name);
            }

            await RunActions(
                execution,
                leg.From.Key,
                "depart");

            // A through train can reach the next detector while the previous
            // leg is still processing LEAVE. Check ownership in motion, not
            // pre-departure clearance of sensors the train now occupies.
            var departure = preparedLease != null && execution.Moving ? prepared?.Departure : null;
            if (departure != null)
            {
                var authority = _dispatcher.ValidateHeldLegAuthority(lease.OwnerId);
                if (!authority.Ok)
                    throw new InvalidOperationException(authority.Error ?? "movement_authority_lost_before_departure");
            }
            else
                await WaitForHeldLegReady(execution, lease, leg);

            await WaitForExternalHolds(
                execution,
                leg);

            var station = execution.Page.StationCertain != null;
            var leavingStop = (station || execution.Page.EventActions.Length > 0) &&
                (leg.Index == 0 || execution.Page.StationViaWaits?.ContainsKey(leg.Index - 1) == true);
            var origin = leg.Index == 0 ? execution.Page.EventFrom :
                execution.Page.EventVias.GetValueOrDefault(leg.Index - 1, "");
            if (leavingStop)
            {
                async Task<bool> Ready()
                {
                    while (!execution.FinishAtNextBlock)
                    {
                        await WaitForExternalHolds(execution, leg);
                        await WaitForHeldLegReady(execution, lease, leg);
                        execution.Cancellation.Token.ThrowIfCancellationRequested();
                        if (!_hubState.TrackPower || _hubState.EmergencyStop)
                            throw new InvalidOperationException(_hubState.EmergencyStop ? "emergency_stop_active" : "track_power_off");
                        if (leg.From.BlockId is int source && execution.Page.StationCertain?.Invoke(execution.LocoAddress, source) == false)
                            throw new InvalidOperationException("station_shuttle_tracking");
                        // A lock does not prove that the reported position stayed
                        // unchanged throughout an announcement or engine run-up.
                        var aligned = lease.TurnoutStates.All(t =>
                            _layout.TryGetConfirmedTurnoutClosed(t.Address, out var closed) && closed == t.Closed);
                        // A sequence holds the current leg. Station shuttles also need
                        // the entire section up to the next scheduled stop to be clear.
                        if (aligned && !IsHeld(execution) &&
                            (!station || AutoSectionBlocker(execution.Page, execution.Plan, leg.Index, held: lease) == null))
                            return !execution.FinishAtNextBlock;
                        var reason = aligned ? "Waiting for clear station section" : "Waiting for station turnout alignment";
                        if (execution.State.Info != reason)
                            Patch(execution, info: reason, setInfo: true);
                        await Task.Delay(150, execution.Cancellation.Token);
                    }
                    return false;
                }

                if (!await Ready()) return;
                foreach (var trigger in new[] { "beforeDeparture", "departing" })
                {
                    if (!station && !execution.Page.EventActions.Any(a => a.Event == trigger)) continue;
                    Patch(execution, info: trigger == "beforeDeparture" ? "Station route secured" : "Station departing", setInfo: true);
                    await PlayEvents(execution.Page.EventActions, execution.LocoAddress, trigger,
                        origin, leg.Index == 0, execution.Cancellation.Token, execution.Page.EventMonitor);
                    if (!await Ready()) return;
                }
            }

            EmitTrainEvent(
                execution,
                "starting",
                leg.From);

            if (precise)
            {
                if (sensor == 0 || !_layout.ArmBrake(sensor, edge))
                    throw new InvalidOperationException("precision_destination_not_clear");
                execution.PrecisionStopped = false;
                brake = Brake(brakeLifetime!.Token);
            }
            if (departure == null || !execution.Moving)
            {
                if (departure != null)
                    await WaitForHeldLegReady(execution, lease, leg);
                departure = ObserveDeparture(leg);
                execution.DesiredSpeed = execution.Page.Speed;
                execution.Moving = true;
                await ApplySpeed(execution, force: true);
            }
            var reedArrivalBaseline = departure.ReedBaseline;
            var blockLeaveState = departure.Leave;

            if (leavingStop) QueueRollingEvent(execution, "departed", origin, leg.Index == 0);

            if (!execution.MotionStartedPublished &&
                execution.DesiredSpeed > 0)
            {
                execution.MotionStartedPublished = true;
                MotionStarted?.Invoke(
                    execution.Page.Id,
                    NowMs());
            }

            var blockApproachState =
                new BlockApproachState();

            await MaybeRunBlockApproach(
                execution,
                leg,
                blockApproachState);

            var approachSegments =
                leg.Resources
                    .Where(resource =>
                        string.Equals(
                            resource.Kind,
                            "segment",
                            StringComparison.Ordinal))
                    .ToArray();

            var approachSegment =
                approachSegments.LastOrDefault();

            if (approachSegment is null &&
                leg.ApproachWhen.Length == 0)
            {
                EvaluateNextLegTurnoutAvailability(
                    execution,
                    leg,
                    blockApproachState);

                EmitTrainEvent(
                    execution,
                    "approach",
                    leg.To);

                await RunActions(
                    execution,
                    leg.To.Key,
                    "approach");

                blockApproachState.Fired =
                    true;
            }

            MovementPlanResourceModel? previousSegment =
                execution.Plan.Resources.FirstOrDefault(resource =>
                    string.Equals(resource.Kind, "segment", StringComparison.Ordinal) &&
                    resource.NodeIndex == leg.From.NodeIndex);

            var pendingTurnouts =
                new List<MovementPlanResourceModel>();

            // In reed mode intermediate section detectors are not continuous
            // occupancy signals. Do not block a leg on those sensors or emit
            // speculative resource entry events before the destination reed.
            foreach (var resource in _layout.ReedDetectionMode
                         ? Array.Empty<MovementPlanResourceModel>()
                         : leg.Resources)
            {
                execution.Cancellation.Token.ThrowIfCancellationRequested();

                await WaitResourceEntry(
                    execution,
                    leg,
                    resource,
                    blockLeaveState,
                    blockApproachState);

                Patch(
                    execution,
                    activeRouteResourceKey: resource.Key,
                    setActiveRoute: true);

                if (string.Equals(resource.Kind, "turnout", StringComparison.Ordinal))
                {
                    ArmResourceLeave(
                        execution,
                        resource);

                    EmitTrainEvent(
                        execution,
                        "enter",
                        resource);

                    await RunActions(
                        execution,
                        resource.Key,
                        "approach");

                    pendingTurnouts.Add(
                        resource);
                }
                else if (string.Equals(resource.Kind, "segment", StringComparison.Ordinal))
                {
                    ArmResourceLeave(
                        execution,
                        resource);

                    await DrainReadyResourceLeaves(
                        execution);

                    foreach (var turnout in pendingTurnouts.ToArray())
                    {
                        await RunLegacyResourceLeaveIfNeeded(
                            execution,
                            turnout);
                    }

                    pendingTurnouts.Clear();

                    if (previousSegment is not null &&
                        !string.Equals(
                            previousSegment.Key,
                            resource.Key,
                            StringComparison.Ordinal))
                    {
                        await RunLegacyResourceLeaveIfNeeded(
                            execution,
                            previousSegment);
                    }

                    EmitTrainEvent(
                        execution,
                        "enter",
                        resource);

                    await RunActions(
                        execution,
                        resource.Key,
                        "enter");

                    previousSegment =
                        resource;
                }

                await MaybeRunBlockLeave(
                    execution,
                    leg,
                    blockLeaveState);

                await MaybeRunBlockApproach(
                    execution,
                    leg,
                    blockApproachState);

                if (!blockApproachState.Fired &&
                    leg.ApproachWhen.Length == 0 &&
                    string.Equals(
                        approachSegment?.Key,
                        resource.Key,
                        StringComparison.Ordinal))
                {
                    EvaluateNextLegTurnoutAvailability(
                        execution,
                        leg,
                        blockApproachState);

                    EmitTrainEvent(
                        execution,
                        "arrival",
                        leg.To);

                    await RunActions(
                        execution,
                        leg.To.Key,
                        "approach");

                    blockApproachState.Fired =
                        true;
                }
            }

            if (!_layout.ReedDetectionMode && leg.ArrivedWhen.Length == 0)
                throw new InvalidOperationException(
                    "movement_destination_has_no_arrival_condition");

            if (_layout.ReedDetectionMode &&
                leg.To.SensorAddress is not (>= 1 and <= 65535))
                throw new InvalidOperationException(
                    "reed_destination_sensor_missing");

            // ENTER observes the destination detector once per dispatched leg.
            // It must not commit arrival, release authority or start the stop delay.
            // Publish on the movement loop, never inside the sensor/brake callback.
            var blockEntered = false;
            void PublishBlockEntry()
            {
                if (blockEntered || execution.Cancellation.IsCancellationRequested)
                    return;
                blockEntered = true;
                EmitTrainEvent(execution, "enter", leg.To);
            }

            while (!ArrivalSatisfied(
                       leg,
                       reedArrivalBaseline,
                       execution.LocoAddress))
            {
                execution.Cancellation.Token.ThrowIfCancellationRequested();

                // Custom Arrived conditions may still be waiting for the tail.
                // Reed uses the existing pulse/assignment check, not a stale ON.
                if (!blockEntered && !_layout.ReedDetectionMode && !precise &&
                    leg.To.SensorAddress is >= 1 and <= 65535 &&
                    _layout.TryGetSensorState(sensor, out var occupied) && occupied)
                    PublishBlockEntry();

                await DrainReadyResourceLeaves(
                    execution);

                await MaybeRunBlockLeave(
                    execution,
                    leg,
                    blockLeaveState);

                await MaybeRunBlockApproach(
                    execution,
                    leg,
                    blockApproachState);

                Patch(
                    execution,
                    info:
                        "Waiting for arrival at " +
                        leg.To.Name,
                    setInfo:
                        true);

                await Task.Delay(
                    100,
                    execution.Cancellation.Token);
            }

            if (precise)
            {
                // A missing event timestamp cannot justify additional coasting.
                edge.Arrival.TrySetResult(0);
                PublishBlockEntry();
                await brake!;
                execution.Cancellation.Token.ThrowIfCancellationRequested();
                if (!_layout.TryGetSensorState(sensor, out var stillOn) || !stillOn)
                    throw new InvalidOperationException("precision_arrival_lost");
            }

            // Commit the physical arrival before any cancellable ARRIVED/LEAVE work.
            // A reed pulse may already have promoted this exact reservation.
            if (!_layout.CommitMovementArrival(lease.ToBlockId, lease.LocoAddress, lease.TargetMarker))
                throw new InvalidOperationException("movement_destination_commit_failed");
            execution.CurrentBlockId = lease.ToBlockId;
            execution.TargetBlockId = null;
            // If entry and arrival coincide, preserve the immediate handoff
            // before running subscribers, including for short reed pulses.
            PublishBlockEntry();
            Patch(execution, currentResourceKey: leg.To.Key, setCurrentResource: true);

            await WaitBlockEventDelay(
                execution,
                precise ? 0 : leg.ArrivedDelayMs,
                "Arrived " +
                leg.To.Name);

            var finalLegForMeasurement =
                ReferenceEquals(
                    execution.Plan.Legs.LastOrDefault(),
                    leg) ||
                leg.Index ==
                    execution.Plan.Legs.Length - 1;

            if (finalLegForMeasurement)
                DestinationArrived?.Invoke(
                    execution.Page.Id,
                    NowMs());

            await DrainReadyResourceLeaves(
                execution);

            await MaybeRunBlockLeave(
                execution,
                leg,
                blockLeaveState);

            await MaybeRunBlockApproach(
                execution,
                leg,
                blockApproachState);

            Patch(
                execution,
                activeRouteResourceKey: leg.To.Key,
                setActiveRoute: true);

            var finalLeg =
                execution.FinishAtNextBlock ||
                ReferenceEquals(
                    execution.Plan.Legs.LastOrDefault(),
                    leg) ||
                leg.Index == execution.Plan.Legs.Length - 1;

            // Once ARRIVED is committed, a mid-leg Hold must not resume
            // the locomotive directly: the next departure must reacquire its
            // own safety/route authority through the normal Movement path.
            execution.ResumeAfterExternalHold =
                false;

            EmitTrainEvent(
                execution,
                "arrived",
                leg.To);

            if (!finalLeg && execution.Page.StationViaWaits?.ContainsKey(leg.Index) != true &&
                execution.Page.EventVias.TryGetValue(leg.Index, out var passing))
                QueueRollingEvent(execution, "passing", passing, false);

            // Give TrainEvent-triggered backend Flow branches a deterministic
            // window to register movement.hold() before the next leg can
            // acquire authority or keep rolling.
            await Task.Delay(
                50,
                execution.Cancellation.Token);

            // A scheduled VIA stop uses the same braking and arrival path as
            // the destination. Do not acquire or prepare the next leg yet.
            if (finalLeg || execution.Page.StationViaWaits?.ContainsKey(leg.Index) == true)
            {
                // ARRIVED blocking actions are allowed to roll the train a bit
                // farther before the automatic final stop.
                await RunActions(
                    execution,
                    leg.To.Key,
                    "arrived");

                execution.Moving = false;
                execution.DesiredSpeed = 0;

                Patch(
                    execution,
                    desiredSpeed: 0);

                await ApplySpeed(execution, force: true);

                await EndRollingEvents(execution);
                if (execution.Page.StationCertain != null)
                    _dispatcher.ReleaseStationSection(execution.StationOwner);

                if (leg.To.BlockId is >= 1 and <= 65535 &&
                    execution.AfterArrivedBlocks.Add(
                        leg.To.BlockId.Value))
                    EmitTrainEvent(
                        execution,
                        "afterArrived",
                        leg.To);
            }
            else
            {
                var next =
                    execution.Plan.Legs.ElementAtOrDefault(
                        leg.Index + 1);

                _dispatcher.ReleaseMovementLeg(lease);

                var held =
                    IsHeld(
                        execution);

                var mayPrepareNext =
                    !precise && !held &&
                    !execution.FinishAtNextBlock &&
                    next is not null &&
                    !blockApproachState.NextLegTurnoutBlocked &&
                    next.DepartWhen.Length == 0 &&
                    TargetBlockBasicallyFree(
                        next) &&
                    SafetyFree(
                        EffectiveSafetySensors(
                            execution.Page,
                            next)) &&
                    !HasBlockingAction(
                        execution.Page,
                        leg.To.Key,
                        "arrived") &&
                    !HasBlockingAction(
                        execution.Page,
                        next.From.Key,
                        "beforeDepart");

                /*
                 * Safety invariant:
                 * no train may continue out of the newly arrived block until
                 * the NEXT leg has its own Dispatcher lease. That lease owns
                 * every required SwitchMan turnout and SetTurnoutAsync must
                 * complete before motion is allowed again.
                 *
                 * Previously mayKeepRolling was applied BEFORE AcquireLeg().
                 * This created a gap where the previous leg had already
                 * released its turnouts but the train was still moving while
                 * the next leg had not acquired/confirmed them yet.
                 */
                execution.DesiredSpeed =
                    held
                        ? 0
                        : execution.Page.Speed;

                execution.Moving =
                    false;

                Patch(
                    execution,
                    desiredSpeed:
                        execution.DesiredSpeed);

                await ApplySpeed(
                    execution,
                    force: true);

                if (mayPrepareNext &&
                    next is not null &&
                    !IsHeld(
                        execution))
                {
                    var nextLease =
                        await AcquireLeg(
                            execution,
                            next);

                    var preparedNext = new PreparedLeg(nextLease);
                    if (!TryStorePreparedLegLease(
                            execution,
                            next.Index,
                            preparedNext))
                    {
                        _dispatcher.ReleaseLeg(
                            nextLease.OwnerId);

                        execution.Moving =
                            false;
                        execution.DesiredSpeed =
                            0;

                        Patch(
                            execution,
                            desiredSpeed:
                                0,
                            info:
                                "Movement hold cancelled prepared next leg",
                            setInfo:
                                true);

                        await ApplySpeed(
                            execution,
                            force:
                                true);
                    }
                    // A detector may have changed since acquisition. In that case
                    // stay stopped and let TraverseLeg wait under this lease.
                    else if (_dispatcher.ValidateHeldLeg(nextLease.OwnerId).Ok &&
                             !execution.FinishAtNextBlock && !IsHeld(execution))
                    {
                        var observation = ObserveDeparture(next);
                        execution.Moving = true;
                        execution.DesiredSpeed = execution.Page.Speed;
                        await ApplySpeed(execution, force: true);
                        if (execution.Moving)
                        {
                            preparedNext.Departure = observation;
                            Patch(execution, desiredSpeed: execution.DesiredSpeed,
                                info: $"Next leg prepared and protected: {next.From.Name} -> {next.To.Name}",
                                setInfo: true);
                        }
                    }
                }

                await RunActions(
                    execution,
                    leg.To.Key,
                    "arrived");

                if (!execution.Moving &&
                    leg.To.BlockId is >= 1 and <= 65535 &&
                    execution.AfterArrivedBlocks.Add(
                        leg.To.BlockId.Value))
                    EmitTrainEvent(
                        execution,
                        "afterArrived",
                        leg.To);
            }

            await MaybeRunBlockLeave(
                execution,
                leg,
                blockLeaveState);

            await WaitForBlockLeave(
                execution,
                leg,
                blockLeaveState);

            foreach (var turnout in pendingTurnouts.ToArray())
            {
                await RunLegacyResourceLeaveIfNeeded(
                    execution,
                    turnout);
            }

            pendingTurnouts.Clear();

            if (previousSegment is not null)
            {
                await RunLegacyResourceLeaveIfNeeded(
                    execution,
                    previousSegment);
            }

            await DrainReadyResourceLeaves(
                execution);

            if (_layout.ReedDetectionMode || leg.LeaveWhen.Length == 0)
            {
                await RunBlockLeaveFallback(
                    execution,
                    leg,
                    blockLeaveState);
            }

            EmitTrainEvent(
                execution,
                "afterLeave",
                leg.From);

            await RunActions(
                execution,
                leg.From.Key,
                "afterLeave");

            Patch(
                execution,
                info: "Arrived: " + leg.To.Name,
                setInfo: true);

            legCompleted = true;
        }
        finally
        {
            if (precise)
            {
                _layout.DisarmBrake(sensor, edge);
                brakeLifetime!.Cancel();
                if (brake != null) await brake;
            }
            var safeToRelease = true;

            if (!legCompleted)
            {
                // A failed/cancelled leg must STOP the physical locomotive
                // before its Dispatcher authority and SwitchMan locks go away.
                // RunExecution's outer catch runs only AFTER this finally.
                execution.Moving = false;
                execution.DesiredSpeed = 0;
                try
                {
                    await ApplySpeed(
                        execution,
                        force: true,
                        cancellationToken: CancellationToken.None);
                }
                catch (Exception stopError)
                {
                    safeToRelease = false;
                    _log.LogCritical(
                        stopError,
                        "Movement {Movement} loco #{Loco}: zero-speed not confirmed. Retaining Dispatcher authority {Owner} and attempting E-STOP.",
                        execution.Page.Name,
                        execution.LocoAddress,
                        lease.OwnerId);
                    try
                    {
                        await EnsureEmergencyStopAsync();
                    }
                    catch (Exception emergencyError)
                    {
                        _log.LogCritical(
                            emergencyError,
                            "Movement {Movement}: emergency-stop attempt failed; route authority retained.",
                            execution.Page.Name);
                    }
                }
            }

            if (safeToRelease)
            {
                if (string.Equals(
                        execution.ActiveLegOwnerId,
                        lease.OwnerId,
                        StringComparison.Ordinal))
                    execution.ActiveLegOwnerId =
                        null;

                _dispatcher.ReleaseMovementLeg(lease);
            }
            else
            {
                _log.LogCritical(
                    "Dispatcher lease {Owner} for loco #{Loco} remains locked after unconfirmed STOP. Operator intervention required.",
                    lease.OwnerId,
                    execution.LocoAddress);
            }

            /*
             * When ARRIVED already prepared the next leg, keep that target
             * visible/authoritative. The next TraverseLeg owns clearing it.
             */
            lock (execution.PreparedLegLeases)
            {
                if (execution.PreparedLegLeases.Count == 0)
                    execution.TargetBlockId =
                        null;
            }
        }
    }

    internal static string StationSectionWait(int blockId) =>
        $"Waiting at block #{blockId} for a clear route to the next stop";

    async Task WaitAtStationVia(Execution execution, SequentialMovementRuntime.Step stop, int firstLeg)
    {
        var token = execution.Cancellation.Token;
        var duration = SequentialMovementRuntime.WaitSeconds(stop);
        var started = System.Diagnostics.Stopwatch.GetTimestamp();
        while (!execution.FinishAtNextBlock)
        {
            token.ThrowIfCancellationRequested();
            if (_hubState.EmergencyStop) throw new InvalidOperationException("emergency_stop_active");
            if (!_hubState.TrackPower) throw new InvalidOperationException("track_power_off");
            var left = duration - (int)System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalSeconds;
            if (left > 0)
            {
                if (execution.State.StationViaSeconds != left)
                    Publish(execution, execution.State with {
                        StationViaSeconds = left, Info = $"Stopped at block #{stop.BlockId} · waiting {left} s"
                    });
                await Task.Delay(100, token);
                continue;
            }

            // Do not restart the timer or prepare a lease while the onward
            // section is busy. The train remains stopped at this VIA.
            if (execution.CurrentBlockId != stop.BlockId ||
                execution.Page.StationCertain?.Invoke(execution.LocoAddress, stop.BlockId) != true)
                throw new InvalidOperationException("station_shuttle_tracking");
            var next = StationContinuation(execution, firstLeg, afterStop: true);
            token.ThrowIfCancellationRequested();
            if (next != null)
            {
                UseStationRoute(execution, next, firstLeg);
                return;
            }
            var wait = execution.ClosedSection ?? StationSectionWait(stop.BlockId);
            if (!execution.State.StationSectionBlocked || execution.State.Info != wait)
                Publish(execution, execution.State with {
                    StationViaSeconds = null, StationSectionBlocked = true, StationSectionTarget = null,
                    Info = wait
                });
            await Task.Delay(200, token);
        }
        Publish(execution, execution.State with { StationViaSeconds = null, StationSectionBlocked = false, Info = null });
    }

    async Task RunPass(Execution execution)
    {
        await ArmDirection(execution);

        await RunActions(
            execution,
            "movement",
            "start");

        // A Station Route can choose a different *future* leg while
        // stopped. Re-read the plan after every completed block.
        for (var legIndex = 0; legIndex < execution.Plan.Legs.Length; legIndex++)
        {
            await TraverseLeg(execution, execution.Plan.Legs[legIndex]);
            // TraverseLeg releases the incoming lease after a confirmed stop.
            // Keep trailing protection but never hold a free route for an announcement.
            var endpoint = legIndex == execution.Plan.Legs.Length - 1;
            if (execution.Page.EventActions.Length > 0 &&
                execution.CurrentBlockId == execution.Plan.Legs[legIndex].To.BlockId &&
                (endpoint || execution.Page.StationViaWaits?.ContainsKey(legIndex) == true))
                await PlayEvents(execution.Page.EventActions, execution.LocoAddress, "arrived",
                    endpoint ? execution.Page.EventTo : execution.Page.EventVias[legIndex],
                    endpoint, execution.Cancellation.Token, execution.Page.EventMonitor);
            // A diversion may have changed both the plan and the VIA block.
            if (!execution.FinishAtNextBlock &&
                execution.Page.StationViaWaits?.TryGetValue(legIndex, out var stop) == true)
                await WaitAtStationVia(execution, stop, legIndex + 1);
            // Finish means the last block arrival has completed with the
            // normal final-leg zero-speed command, not a task cancellation.
            if (execution.FinishAtNextBlock)
            {
                // Verify the train is stopped before releasing even a
                // previously prepared route reservation.
                execution.Moving = false;
                execution.DesiredSpeed = 0;
                await ApplySpeed(execution, force: true);
                ReleaseAllPreparedLegs(execution);
                break;
            }
        }

        await DrainReadyResourceLeaves(
            execution);

        execution.Moving = false;
        execution.DesiredSpeed = 0;
        await ApplySpeed(execution, force: true);

        await RunActions(
            execution,
            "movement",
            "complete");

        if (!execution.BackgroundTasks.IsEmpty)
            await Task.WhenAll(
                execution.BackgroundTasks.ToArray());

        // Finishing a Movement (including a timetable/sequential child)
        // is NOT proof of arrival unless the destination still owns the
        // locomotive. Never publish "Movement completed" with an empty
        // reed destination; that previously hid a lost target commit.
        if (_layout.ReedDetectionMode &&
            execution.CurrentBlockId is >= 1 and <= 65535)
        {
            var arrivedBlock = Block(execution.CurrentBlockId.Value);
            if (arrivedBlock?.LocoAddress != execution.LocoAddress)
                throw new InvalidOperationException(
                    "reed_arrival_block_assignment_missing: block #" +
                    execution.CurrentBlockId.Value +
                    " does not contain locomotive #" +
                    execution.LocoAddress);

            _log.LogInformation(
                "Reed Movement completed: locomotive #{LocoAddress} confirmed in block #{BlockId}, finishRequested={FinishRequested}",
                execution.LocoAddress,
                execution.CurrentBlockId.Value,
                execution.FinishAtNextBlock);
        }
    }

    async Task RunExecution(Execution execution)
    {
        try
        {
            var reading = await RunPasses(execution);
            var stoppedAt = NowMs();

            Publish(
                execution,
                execution.State with
                {
                    Status = "idle",
                    StoppedAt = stoppedAt,
                    DesiredSpeed = 0,
                    Moving = false,
                    CurrentBlockId = execution.CurrentBlockId,
                    TargetBlockId = null,
                    CurrentResourceKey = null,
                    ActiveRouteResourceKey = null,
                    Info = "Movement completed",
                    Survey = reading,
                    Error = null
                });
        }
        catch (OperationCanceledException)
        {
            execution.Moving = false;
            execution.DesiredSpeed = 0;

            string? stopCommandError = null;
            try
            {
                // A user Stop is graceful: confirm the zero-speed command
                // before the task is marked stopped or its leases are freed.
                await ApplySpeed(
                    execution,
                    force: true,
                    cancellationToken:
                        CancellationToken.None);
            }
            catch (Exception ex)
            {
                stopCommandError = ex.Message;
                _log.LogError(ex,
                    "Could not stop locomotive {LocoAddress} for movement {Movement}",
                    execution.LocoAddress, execution.Page.Name);
            }

            ReconcileStoppedPosition(execution);
            var safetyError =
                execution.SafetyError;

            Publish(
                execution,
                execution.State with
                {
                    Status = safetyError is null && stopCommandError is null
                        ? "idle"
                        : "error",
                    StoppedAt = NowMs(),
                    DesiredSpeed = 0,
                    Moving = false,
                    CurrentBlockId = execution.CurrentBlockId,
                    TargetBlockId = null,
                    CurrentResourceKey = null,
                    ActiveRouteResourceKey = null,
                    Info = safetyError is not null
                        ? "Emergency stop: unknown occupancy"
                        : stopCommandError is not null
                            ? "Movement stop failed: locomotive stop not confirmed"
                            : execution.EmergencyAbort
                                ? "Movement aborted"
                                : "Movement stopped",
                    Error = safetyError ?? stopCommandError
                });
        }
        catch (Exception ex)
        {
            execution.Moving = false;
            execution.DesiredSpeed = 0;

            try
            {
                await ApplySpeed(
                    execution,
                    force: true,
                    cancellationToken:
                        CancellationToken.None);
            }
            catch
            {
            }

            ReconcileStoppedPosition(execution);
            _log.LogError(
                ex,
                "Movement {Movement} failed",
                execution.Page.Name);

            Publish(
                execution,
                execution.State with
                {
                    Status = "error",
                    StoppedAt = NowMs(),
                    DesiredSpeed = 0,
                    Moving = false,
                    CurrentBlockId = execution.CurrentBlockId,
                    TargetBlockId = execution.TargetBlockId,
                    ActiveRouteResourceKey = null,
                    Info = "Movement failed",
                    Error = ex.Message
                });
        }
        finally
        {
            if (execution.Page.StationCertain != null)
            {
                _dispatcher.ReleaseStationSection(execution.StationOwner);
                EndStationDeparture(execution.LocoAddress);
            }
            ReleaseAllPreparedLegs(
                execution);

            await PersistMovementTimingAsync(
                execution.Page.Id,
                execution.State.StartedAt,
                execution.State.StoppedAt);

            lock (_gate)
                _executions.Remove(
                    execution.Page.Id);

            try { await EndRollingEvents(execution); }
            catch (Exception ex) { _log.LogError(ex, "Function cleanup failed for {Loco}", execution.LocoAddress); }
            finally { execution.Cancellation.Dispose(); }
        }
    }

    static MovementPageModel NormalizeSavedPage(
        MovementPageModel page)
    {
        page.Id =
            (page.Id ?? "")
                .Trim();

        page.Name =
            string.IsNullOrWhiteSpace(
                page.Name)
                ? "Movement"
                : page.Name.Trim();

        page.Speed =
            Math.Clamp(
                page.Speed,
                0,
                126);

        if (page.RouteRef is not null)
        {
            page.RouteRef.Direction =
                (page.RouteRef.Direction ?? "")
                    .Trim()
                    .ToLowerInvariant();

            page.RouteRef.ViaBlockIds =
                (page.RouteRef.ViaBlockIds ?? [])
                    .Where(id =>
                        id is >= 1 and <= 65535 &&
                        id != page.RouteRef.FromBlockId &&
                        id != page.RouteRef.ToBlockId)
                    .Distinct()
                    .ToArray();

            if (page.RouteRef.FromBlockId is < 1 or > 65535 ||
                page.RouteRef.ToBlockId is < 1 or > 65535 ||
                page.RouteRef.FromBlockId == page.RouteRef.ToBlockId ||
                page.RouteRef.Direction is not ("forward" or "reverse"))
                page.RouteRef = null;
        }

        page.BlockRules ??= [];
        page.ResourceEventRules ??= [];
        page.SafetyRules ??= [];
        page.Actions ??= [];

        foreach (var rule in page.BlockRules)
        {
            rule.ApproachWhen ??= [];
            rule.ArrivedWhen ??= [];
            rule.DepartWhen ??= [];
            rule.LeaveWhen ??= [];
        }

        foreach (var rule in page.ResourceEventRules)
            rule.Conditions ??= [];

        foreach (var rule in page.SafetyRules)
            rule.IgnoredSensors ??= [];

        return page;
    }

    MovementPageModel? LoadSavedMovementPage(
        string pageId)
    {
        if (string.IsNullOrWhiteSpace(
                pageId))
            return null;

        var path =
            Path.Combine(
                _env.ContentRootPath,
                "data",
                "config",
                "automations.json");

        if (!File.Exists(path))
            return null;

        try
        {
            using var document =
                JsonDocument.Parse(
                    File.ReadAllText(
                        path));

            var root =
                document.RootElement;

            if (!root.TryGetProperty(
                    "movement",
                    out var movement) ||
                movement.ValueKind !=
                    JsonValueKind.Object ||
                !movement.TryGetProperty(
                    "pages",
                    out var pages) ||
                pages.ValueKind !=
                    JsonValueKind.Array)
                return null;

            foreach (var pageJson in
                     pages.EnumerateArray())
            {
                if (!pageJson.TryGetProperty(
                        "id",
                        out var idElement) ||
                    idElement.ValueKind !=
                        JsonValueKind.String ||
                    !string.Equals(
                        idElement.GetString(),
                        pageId,
                        StringComparison.Ordinal))
                    continue;

                var page =
                    JsonSerializer.Deserialize<MovementPageModel>(
                        pageJson.GetRawText(),
                        _json);

                return page is null
                    ? null
                    : NormalizeSavedPage(
                        page);
            }
        }
        catch (Exception ex)
        {
            _log.LogWarning(
                ex,
                "Movement definition could not be loaded: {PageId}",
                pageId);
        }

        return null;
    }

    public (bool Ok, string? Error) Start(
        string pageId) =>
        Start(pageId, null);

    public (bool Ok, string? Error) Start(
        string pageId,
        int? expectedSourceLocoAddress)
    {
        var page =
            LoadSavedMovementPage(
                pageId);

        if (page is null)
            return (
                false,
                "movement_not_found");

        // A timetable preflight must not accidentally start a different loco
        // if the source assignment changes between preflight and Start().
        if (expectedSourceLocoAddress is > 0)
        {
            if (page.ExpectedLocoAddress is > 0 &&
                page.ExpectedLocoAddress.Value != expectedSourceLocoAddress.Value)
                return (false, "movement_source_loco_mismatch");

            page.ExpectedLocoAddress = expectedSourceLocoAddress;
        }

        return StartSavedPage(
            page,
            false);
    }

    public string? CheckPrecisionRoute(IEnumerable<MovementPageModel> pages, int address,
        IEnumerable<MovementPageModel>? skippedSegments = null, JsonElement? layout = null)
    {
        try
        {
            // Every leg must still be executable, even with precision braking off.
            var precision = _layout.PrecisionEnabled;
            if (precision && _layout.ReedDetectionMode) return "precision_requires_occupancy";
            var planner = precision ? new PrecisionStopPlanner(_env) : null;
            var reversed = _hubState.IsLocoOrientationReversed(address);
            using var snapshot = layout.HasValue ? null : _planBuilder.LoadPlanSnapshot();
            var root = layout ?? snapshot!.RootElement;
            // Starting at a later checkpoint still requires a valid saved
            // sequence. Skipped legs must not change the actual orientation.
            if (skippedSegments != null)
                foreach (var skipped in skippedSegments)
                {
                    try { _planBuilder.Build(skipped, root); }
                    catch (InvalidOperationException ex) { return $"{skipped.Name}: {ex.Message}"; }
                }
            foreach (var page in pages)
            {
                if (page.Actions.Any(a => a.Kind == "speed"))
                    return "Remove legacy speed actions before starting this movement.";
                MovementPlanModel plan;
                try { plan = _planBuilder.Build(page, root); }
                catch (InvalidOperationException ex) { return $"{page.Name}: {ex.Message}"; }
                if (page.StationCertain == null && ClosedBlock(plan) is string closure) return closure;
                if (planner is null) continue;
                if (plan.Direction is not ("forward" or "reverse")) return "precision_direction_missing";
                var forward = (plan.Direction == "forward") ^ reversed;
                var stop = planner.Plan(plan, address, forward, planner.StepFor(address));
                if (stop.Error != null) return stop.Error;
                foreach (var leg in plan.Legs)
                    reversed = ResolveArrivalOrientation(forward, reversed, leg.ArrivalReferenceDirection);
            }
            return null;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Route preflight failed");
            return _layout.PrecisionEnabled ? "Precision braking: verify saved locomotive, route and block data."
                : "movement_route_topology_incomplete";
        }
    }

    // Advisory AUTO routing preflight. No authority is granted here:
    // Dispatcher.AcquireLegAsync remains the final fail-closed arbiter.
    // Unknown sensor state, occupied intermediate/destination blocks and
    // another locomotive's target reservations are never treated as free.
    public (bool Available, int Cost, string? Reason) EvaluateAutoRoute(
        MovementPageModel page, JsonElement? layout = null) =>
        EvaluateAutoRoute(page, layout, out _);

    internal (bool Available, int Cost, string? Reason) EvaluateAutoRoute(
        MovementPageModel page, JsonElement? layout, out MovementPlanModel? plan)
    {
        plan = null;
        try { plan = layout.HasValue ? _planBuilder.Build(page, layout.Value) : _planBuilder.Build(page); }
        catch (Exception ex) { return (false, int.MaxValue, ex.Message); }
        if (plan.Direction is not ("forward" or "reverse") ||
            plan.Blocks.Length < 2 ||
            page.ExpectedLocoAddress is not > 0)
            return (false, int.MaxValue, "invalid_auto_route");
        var source = plan.Blocks[0];
        if (source.BlockId is not > 0)
            return (false, int.MaxValue, "missing_source");
        var liveSource = Block(source.BlockId.Value);
        if (liveSource is null || liveSource.LocoAddress != page.ExpectedLocoAddress)
            return (false, int.MaxValue, "source_loco_mismatch");
        if (_layout.PrecisionEnabled && CheckPrecisionRoute([page], liveSource.LocoAddress, layout: layout) is string precisionError)
            return (false, int.MaxValue, precisionError);
        var reason = AutoSectionBlocker(page, plan, 0, preflight: true);
        return reason == null ? (true, RouteCost(plan, 0), null) : (false, int.MaxValue, reason);
    }

    static int RouteCost(MovementPlanModel plan, int firstLeg) =>
        (plan.Legs.Length - firstLeg) * 100 + plan.Legs.Skip(firstLeg).Sum(leg => leg.TurnoutStates.Length);

    // Keep the entire plan for topology, precision and orientation checks.
    string? ClosedBlock(MovementPlanModel plan, int first = 0, int? last = null)
    {
        for (var i = first; i <= (last ?? plan.Blocks.Length - 1); i++)
            if (plan.Blocks[i].BlockId is int id && _layout.IsBlockClosed(id))
                return "block_closed:" + plan.Blocks[i].Name;
        return null;
    }

    internal string? CommonClosure(IEnumerable<StationAlternative> options, int first)
    {
        string? closure = null;
        foreach (var route in options)
        {
            var end = route.Page.StationViaWaits == null ? route.Plan.Legs.Length - 1 : route.Page.SectionEnd(first);
            var reason = ClosedBlock(route.Plan, first, end + 1);
            if (reason == null) return null;
            closure ??= reason;
        }
        return closure;
    }

    // Check occupancy, reservations and closures only up to the next scheduled stop.
    string? AutoSectionBlocker(MovementPageModel page, MovementPlanModel plan, int firstLeg, bool preflight = false, DispatcherLegLeaseInfo? held = null)
    {
        var end = page.StationViaWaits == null ? plan.Legs.Length - 1 : page.SectionEnd(firstLeg);
        if (ClosedBlock(plan, firstLeg, end + 1) is string closure) return closure;
        var leases = _dispatcher.Snapshot();
        if (page.StationCertain != null && _dispatcher.StationSectionBusy(page.ExpectedLocoAddress ?? 0,
            StationResources(new(page, plan), firstLeg).ToHashSet())) return "route_resource_reserved";
        var lastCheck = preflight ? plan.Legs.Length - 1 : end;
        for (var i = firstLeg; i <= lastCheck; i++)
        {
            var leg = plan.Legs[i];
            if (leg.To.BlockId is not > 0) return "missing_route_block";
            var live = Block(leg.To.BlockId.Value);
            if (live == null) return "route_block_missing";
            var occupied = false;
            if (!_layout.ReedDetectionMode && (live.SensorAddress == 0 ||
                !_layout.TryGetSensorState(live.SensorAddress, out occupied)))
                return "route_sensor_unknown";
            if (i > end) continue;
            var ownTarget = i == firstLeg && held != null && live.LocoId == held.TargetMarker;
            if (occupied || live.Occupied || live.LocoAddress > 0 || (page.StationCertain != null && live.TrailingLoco != 0) ||
                (!ownTarget && (live.TargetLocoAddress > 0 || (!preflight && (live.TargetOnly || !string.IsNullOrEmpty(live.LocoId))))))
                return "route_block_occupied_or_reserved";
            if (!SafetyFree(EffectiveSafetySensors(page, leg)))
                return "route_safety_sensor_not_free";

            // The Dispatcher still acquires each leg under its own locks.
            if (leases.Length == 0 || (i != firstLeg && page.StationViaWaits == null)) continue;
            var segments = leg.Resources.Where(r => r.Kind == "segment")
                .Select(r => DispatcherRuntime.ResourceToken("segment:" + r.Name)).ToHashSet();
            if (leases.Any(lease => lease.LocoAddress != page.ExpectedLocoAddress &&
                (lease.ToBlockId == leg.To.BlockId || lease.ResourceTokens.Any(segments.Contains))))
                return "route_resource_reserved";
        }
        return null;
    }

    public (bool Ok, string? Error) StartTransient(
        MovementPageModel page,
        bool calibrationBypass = true,
        MovementPageModel[]? stationAlternatives = null,
        CancellationToken startCancellation = default,
        SurveyReference? survey = null) =>
        StartSavedPage(
            page,
            calibrationBypass,
            stationAlternatives,
            startCancellation,
            survey);

    (bool Ok, string? Error) StartSavedPage(
        MovementPageModel page,
        bool calibrationBypass,
        MovementPageModel[]? stationAlternatives = null,
        CancellationToken startCancellation = default,
        SurveyReference? survey = null, MapTour? tour = null)
    {
        if (!calibrationBypass &&
            _exclusiveGate.CalibrationActive)
            return (
                false,
                "calibration_active");

        // Direct transient requests must obey the same rule as Drive to Block.
        var quickRoute = page.Id?.StartsWith("quick-route-loco-", StringComparison.Ordinal) == true;
        if (quickRoute)
        {
            if (page.ExpectedLocoAddress is not > 0) return (false, "invalid_transient_movement");
            if (QuickRouteIssue(page.ExpectedLocoAddress.Value) is { } issue) return (false, issue);
        }

        MovementPlanModel plan;
        SurveyReturn? surveyReturn = null;

        try
        {
            plan = _planBuilder.Build(page);
            if (survey is { } pair)
            {
                if (!quickRoute || calibrationBypass || plan.Legs.Length == 0) return (false, "survey_pair");
                if (_hubState.EmergencyStop || (_commandCenter.EmergencyPauseStateKnown && _commandCenter.EmergencyPaused))
                    return (false, "survey_position");
                if (SurveyIssue(pair, plan) is string issue) return (false, issue);
                if (pair.RoundTrips > 0) surveyReturn = PrepareSurveyReturn(page, plan, pair);
            }
            if (page.StationCertain == null && ClosedBlock(plan) is string closure) return (false, closure);
        }
        catch (Exception ex)
        {
            _log.LogWarning(
                ex,
                "Movement plan build failed for {Movement}",
                page.Name);

            return (
                false,
                ex.Message);
        }

        if (string.IsNullOrWhiteSpace(page.Id) ||
            string.IsNullOrWhiteSpace(page.Name))
            return (false, "invalid_movement");

        if (!page.Enabled)
            return (false, "movement_disabled");

        if (!_hubState.TrackPower)
            return (false, "track_power_off");

        if (plan.Direction is not ("forward" or "reverse"))
        {
            var diagnostic =
                "movement_direction_unknown" +
                $" planDirection={plan.Direction}" +
                $" routeRefDirection={page.RouteRef?.Direction ?? "missing"}";

            _log.LogError(
                "Movement direction validation failed for {Movement}: {Diagnostic}",
                page.Name,
                diagnostic);

            return (
                false,
                diagnostic);
        }

        var source =
            plan.Blocks.FirstOrDefault();

        if (source?.BlockId is null)
            return (false, "movement_source_missing");

        var blockWithoutSensor =
            _layout.ReedDetectionMode ? null : plan.Blocks.FirstOrDefault(block =>
                block.BlockId is >= 1 and <= 65535 &&
                block.SensorAddress is not
                    (>= 1 and <= 65535));

        if (blockWithoutSensor is not null)
            return (
                false,
                "Movement cannot start: block " +
                blockWithoutSensor.Name +
                " has no occupancy sensor configured.");

        // Fail closed before registering an execution: every block on the
        // resolved route (FROM, VIA and TO) needs a real configured occupancy
        // input and a fresh, known value from the command center. A stored
        // block.sensorAddress alone does not prove the sensor exists.
        foreach (var routeBlock in _layout.ReedDetectionMode
                     ? Array.Empty<MovementPlanResourceModel>()
                     : plan.Blocks.Where(block => block.BlockId.HasValue))
        {
            var blockId = routeBlock.BlockId!.Value;
            var liveBlock = Block(blockId);
            var blockName = !string.IsNullOrWhiteSpace(routeBlock.Name)
                ? routeBlock.Name
                : liveBlock is null ? $"#{blockId}" : BlockLabel(liveBlock);
            var sensorAddress = liveBlock?.SensorAddress ?? (ushort)0;

            if (liveBlock is null)
                return (false,
                    $"Movement cannot start: block {blockName} (#{blockId}) " +
                    "does not exist in the current layout.");

            if (sensorAddress == 0 || routeBlock.SensorAddress != sensorAddress)
                return (false,
                    $"Movement cannot start: block {blockName} has no valid " +
                    "occupancy sensor or the saved route sensor binding is outdated. " +
                    "Regenerate the route graph and verify the block sensor configuration.");

            if (_layout.FindSensor(sensorAddress) is null)
                return (false,
                    $"Movement cannot start: block {blockName}, sensor #{sensorAddress} " +
                    "is not registered among the layout sensors. Configure a track " +
                    "occupancy sensor with this address before starting.");

            if (!_layout.TryGetSensorState(sensorAddress, out _))
                return (false,
                    $"Movement cannot start: block {blockName}, sensor #{sensorAddress} " +
                    "is UNKNOWN (no current feedback). Check the sensor connection " +
                    "and wait for a fresh sensor report after Power ON.");
        }

        if (_layout.ReedDetectionMode)
        {
            // Reed mode still requires an actual destination contact, but
            // does not require an initial ON/OFF snapshot of that contact.
            foreach (var routeBlock in plan.Blocks.Skip(1))
            {
                if (routeBlock.BlockId is not (>= 1 and <= 65535) ||
                    routeBlock.SensorAddress is not (>= 1 and <= 65535) ||
                    Block(routeBlock.BlockId.Value) is not { } liveBlock ||
                    liveBlock.SensorAddress != routeBlock.SensorAddress ||
                    _layout.FindSensor((ushort)routeBlock.SensorAddress.Value) is null)
                    return (false,
                        "Reed movement requires a configured destination point sensor for block " +
                        routeBlock.Name + ". Check the saved route and block sensor address.");
            }
        }

        var sourceBlock =
            Block(source.BlockId.Value);

        if (sourceBlock is null ||
            sourceBlock.LocoAddress == 0)
            return (false, "movement_source_loco_missing");

        if (!_layout.ReedDetectionMode && source.SensorAddress is not
            (>= 1 and <= 65535))
            return (
                false,
                "movement_source_sensor_missing");

        if (!_layout.ReedDetectionMode &&
            (!_layout.TryGetSensorState(
                (ushort)source.SensorAddress!.Value,
                out var sourceOccupied) ||
            !sourceOccupied))
            return (
                false,
                "Movement cannot start: locomotive #" +
                sourceBlock.LocoAddress +
                " is assigned to block " +
                source.Name +
                " but occupancy sensor #" +
                source.SensorAddress.Value +
                " is not ON.");

        var duplicateSensorError = _layout.ReedDetectionMode
            ? null : DuplicateBlockSensorError(_layout.BlocksForPersistence());

        if (duplicateSensorError is not null)
        {
            _log.LogCritical("Movement start blocked: {Error}", duplicateSensorError);
            return (false, duplicateSensorError);
        }

        var unknownOccupancy = _layout.ReedDetectionMode
            ? null : FindUnknownOccupiedBlock();

        if (unknownOccupancy is not null)
        {
            var occupancyError =
                OccupancyError(
                    unknownOccupancy);

            _log.LogCritical(
                "{Error} Movement start blocked and emergency stop requested.",
                occupancyError);

            _ =
                PublishSafetyEmergencyStopAsync(
                    CreateSafetyTrip(
                        "unknown_occupancy",
                        unknownOccupancy,
                        Array.Empty<Execution>()));

            return (
                false,
                occupancyError);
        }

        if (page.ExpectedLocoAddress is > 0 &&
            sourceBlock.LocoAddress !=
                page.ExpectedLocoAddress.Value)
            return (
                false,
                "movement_source_loco_mismatch");

        int cruise;
        string? surveyLocoId;
        try { cruise = PrecisionStopPlanner.Cruise(_env, sourceBlock.LocoAddress, out surveyLocoId); }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Cannot resolve locomotive cruising speed");
            return (false, "invalid_locomotive_data");
        }
        if (cruise == 0) return (false, $"Invalid cruising speed or maximum for locomotive #{sourceBlock.LocoAddress}.");
        if (page.Actions.Any(a => a.Kind == "speed"))
            return (false, "Remove legacy speed actions before starting this movement. The locomotive sets the cruising speed.");
        page = page.AtCruise(cruise);

        // Build the allowed station alternatives on the backend, from the
        // same saved route graph as the active Movement. Never take an
        // arbitrary browser path as a live Dispatcher authorization.
        var alternatives = new List<StationAlternative>();
        if (stationAlternatives is { Length: > 1 and <= 128 })
        {
            foreach (var alternative in stationAlternatives)
            {
                if (alternative?.RouteRef is null ||
                    alternative.Id != page.Id || alternative.Actions.Any(a => a.Kind == "speed") ||
                    alternative.ExpectedLocoAddress != sourceBlock.LocoAddress ||
                    alternative.RouteRef.FromBlockId != source.BlockId ||
                    alternative.RouteRef.Direction != plan.Direction)
                    continue;
                try
                {
                    var candidatePlan = _planBuilder.Build(alternative);
                    if (candidatePlan.Direction == plan.Direction &&
                        candidatePlan.Legs.Length > 0 &&
                        candidatePlan.Blocks[0].BlockId == source.BlockId)
                        alternatives.Add(new StationAlternative(alternative.AtCruise(cruise), candidatePlan));
                }
                catch (Exception ex)
                {
                    _log.LogWarning(ex,
                        "Skipping invalid alternative for Station Route {Movement}",
                        page.Name);
                }
            }
        }

        var execution =
            new Execution
            {
                Page = page,
                Plan = plan,
                Tour = tour,
                SurveyLocoId = surveyLocoId,
                Survey = survey == null ? null : new TrackSurvey(survey, page.Speed),
                ReturnSurvey = surveyReturn == null ? null : surveyReturn with { Page = surveyReturn.Page.AtCruise(cruise) },
                StationAlternatives = alternatives.ToArray(),
                LocoAddress =
                    sourceBlock.LocoAddress,
                Forward =
                    _hubState.ToDecoderForward(
                        sourceBlock.LocoAddress,
                        plan.Direction == "forward"),
                Cancellation =
                    new CancellationTokenSource(),
                DesiredSpeed =
                    Math.Clamp(page.Speed, 0, 126),
                Moving = false,
                CurrentBlockId =
                    source.BlockId,
                State =
                    new MovementRuntimeState(
                        page.Id,
                        page.Name,
                        "running",
                        NowMs(),
                        null,
                        sourceBlock.LocoAddress,
                        plan.Direction,
                        Math.Clamp(page.Speed, 0, 126),
                        false,
                        source.BlockId,
                        null,
                        source.Key,
                        source.Key,
                        "Starting from " + source.Name,
                        null,
                        plan.DescribeRoute())
                    { PlannedLegs = MovementDisplayLeg.FromPlan(plan), Map = tour?.Report,
                      Survey = survey == null ? null : new SurveyReading(survey, page.Speed, null, null) { Pass = 1,
                          OutboundForward = _hubState.ToDecoderForward(sourceBlock.LocoAddress, plan.Direction == "forward") } }
            };

        foreach (var pair in LoadFunctionBindingMap(execution.LocoAddress))
            execution.FunctionNumbersByBindingId[pair.Key] = pair.Value;

        // Atomically claim both the task ID and locomotive. Checking the
        // address before constructing the execution is not sufficient: two
        // requests can race through the initial validation.
        lock (_gate)
        {
            // The locomotive may have started while the route was being validated.
            if (quickRoute && QuickRouteIssue(execution.LocoAddress) is { } quickIssue)
            {
                execution.Cancellation.Dispose();
                return (false, quickIssue);
            }
            if (_sequenceOwners.TryGetValue(execution.LocoAddress, out var sequence) &&
                !page.Id.StartsWith(sequence.Prefix + "-", StringComparison.Ordinal))
            {
                execution.Cancellation.Dispose();
                return (false, "locomotive_reserved_by_sequence");
            }
            if (_executions.ContainsKey(page.Id) || (tour != null && _executions.Values.Any(e => e.Tour != null)))
            {
                execution.Cancellation.Dispose();
                return (false, "movement_already_running");
            }
            if (_executions.Values.Any(active =>
                active.LocoAddress == execution.LocoAddress))
            {
                execution.Cancellation.Dispose();
                return (false, "locomotive_already_managed");
            }
            try
            {
                if (_layout.PrecisionEnabled)
                {
                    if (plan.Direction is not ("forward" or "reverse")) return (false, "precision_direction_missing");
                    if (_layout.ReedDetectionMode || _exclusiveGate.CalibrationActive)
                        return (false, "precision_requires_occupancy");
                    var planner = new PrecisionStopPlanner(_env);
                    var stop = planner.Plan(plan, execution.LocoAddress, execution.Forward, page.Speed);
                    if (stop.Error != null) return (false, stop.Error);
                    execution.Precision = true;
                    execution.RegisterPrecisionPlan(plan, stop.Holds!);
                    if (surveyReturn != null)
                    {
                        var back = planner.Plan(surveyReturn.Plan, execution.LocoAddress,
                            _hubState.ToDecoderForward(execution.LocoAddress, surveyReturn.Plan.Direction == "forward"), page.Speed);
                        if (back.Error != null) return (false, back.Error);
                        execution.RegisterPrecisionPlan(surveyReturn.Plan, back.Holds!);
                    }
                    foreach (var alternative in alternatives)
                    {
                        var other = planner.Plan(alternative.Plan, execution.LocoAddress, execution.Forward, page.Speed);
                        if (other.Error == null) execution.RegisterPrecisionPlan(alternative.Plan, other.Holds!);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "Invalid precision braking configuration");
                return (false, "Precision braking: verify saved locomotive, route and block data.");
            }
            // Stop may have arrived while validating a new leg. Check under
            // the same lock used by Stop to find registered executions.
            if (startCancellation.IsCancellationRequested || sequence.Stop.IsCancellationRequested)
            {
                execution.Cancellation.Dispose();
                return (false, startCancellation.IsCancellationRequested ? "movement_cancelled" : "sequence_stopped");
            }
            _executions[page.Id] = execution;
            _states[page.Id] = execution.State;
        }

        Changed?.Invoke(execution.State);

        _ = PersistMovementTimingAsync(
            page.Id,
            execution.State.StartedAt,
            null);

        _ = Task.Run(
            () => RunExecution(execution));

        return (true, null);
    }

    public bool Hold(
        string pageId,
        string ownerId)
    {
        Execution? execution;

        lock (_gate)
            _executions.TryGetValue(
                pageId,
                out execution);

        if (execution is null)
            return false;

        var owner =
            string.IsNullOrWhiteSpace(
                ownerId)
                ? "external"
                : ownerId.Trim();

        lock (execution.ExternalHolds)
        {
            if (execution.ExternalHolds.Count == 0 &&
                execution.Moving)
                execution.ResumeAfterExternalHold =
                    true;

            execution.ExternalHolds.Add(
                owner);
        }

        // A hold must never keep a future route/turnout group reserved.
        // The currently active leg is intentionally kept until its normal
        // ARRIVED handoff so a train stopped mid-leg does not lose authority.
        ReleaseAllPreparedLegs(
            execution);

        execution.Moving = false;
        execution.DesiredSpeed = 0;

        Patch(
            execution,
            desiredSpeed: 0,
            info: "Movement hold requested",
            setInfo: true);

        _ = ApplySpeed(
                execution,
                force: true,
                cancellationToken:
                    CancellationToken.None)
            .ContinueWith(
                _ => { },
                CancellationToken.None,
                TaskContinuationOptions.ExecuteSynchronously,
                TaskScheduler.Default);

        return true;
    }

    public bool Release(string pageId, string ownerId) =>
        Release(pageId, ownerId, out _);

    public bool Release(string pageId, string ownerId, out ushort? blockingSensor)
    {
        blockingSensor = null;
        Execution? execution;

        lock (_gate)
            _executions.TryGetValue(
                pageId,
                out execution);

        if (execution is null)
            return false;

        var owner =
            string.IsNullOrWhiteSpace(
                ownerId)
                ? "external"
                : ownerId.Trim();

        bool restart;
        lock (execution.ExternalHolds)
        {
            if (!execution.ExternalHolds.Contains(owner) ||
                execution.Cancellation.IsCancellationRequested)
                return false;

            restart = execution.ExternalHolds.Count == 1 &&
                execution.ResumeAfterExternalHold;
            if (restart)
            {
                // A failed check must leave the hold and the restart intent intact.
                // Only another explicit release may retry, never a sensor edge.
                if (!_hubState.TrackPower || _hubState.EmergencyStop || execution.PrecisionStopped ||
                    string.IsNullOrWhiteSpace(execution.ActiveLegOwnerId))
                    return false;
                var authority = _dispatcher.ValidateHeldLeg(execution.ActiveLegOwnerId);
                if (!authority.Ok)
                {
                    blockingSensor = authority.BlockingSensor;
                    return false;
                }
                execution.ResumeAfterExternalHold = false;
                execution.DesiredSpeed = execution.Page.Speed;
                execution.Moving = true;
            }
            execution.ExternalHolds.Remove(owner);
        }

        if (restart)
        {
            Patch(execution, desiredSpeed: execution.DesiredSpeed,
                info: "Movement hold released; resuming active leg", setInfo: true);
            _ = ApplySpeed(execution, force: true, cancellationToken: CancellationToken.None)
                .ContinueWith(_ => { }, CancellationToken.None,
                    TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        }
        else
            Patch(execution, info: "Movement hold released", setInfo: true);

        return true;
    }

    public string[] HoldOwners(
        string pageId)
    {
        Execution? execution;

        lock (_gate)
            _executions.TryGetValue(
                pageId,
                out execution);

        if (execution is null)
            return [];

        lock (execution.ExternalHolds)
            return execution.ExternalHolds
                .OrderBy(
                    x => x,
                    StringComparer.Ordinal)
                .ToArray();
    }

    // A graceful finish is carried out by TraverseLeg at the next verified
    // block ARRIVED boundary. Do not cancel or drop Dispatcher authority here.
    public bool FinishAtNextBlock(string pageId)
    {
        lock (_gate)
        {
            if (!_executions.TryGetValue(pageId, out var execution))
                return false;
            execution.FinishAtNextBlock = true;
            return true;
        }
    }

    public bool Stop(string pageId)
    {
        Execution? execution;

        lock (_gate)
            _executions.TryGetValue(
                pageId,
                out execution);

        if (execution is null)
            return false;

        execution.Moving = false;
        execution.DesiredSpeed = 0;

        Patch(
            execution,
            status: "stopping",
            desiredSpeed: 0,
            info: "Stopping Movement...",
            setInfo: true);

        // The execution cancellation handler owns the final throttle command.
        // Do not race it with a second, fire-and-forget SetLocoAsync call:
        // RunExecution must await the zero-speed command before publishing
        // the terminal state and releasing movement resources.
        execution.Cancellation.Cancel();

        return true;
    }

    // Some stations toggle pause. Serialize concurrent Abort requests and
    // recheck the published state before sending another station command.
    readonly SemaphoreSlim _emergencyGate = new(1, 1);

    async Task EnsureEmergencyStopAsync()
    {
        await _emergencyGate.WaitAsync();
        try { await ApplyEmergencyStopAsync(); }
        finally { _emergencyGate.Release(); }
    }

    async Task ApplyEmergencyStopAsync()
    {
        /*
         * DccExCommandCenter.EmergencyStopAsync() is deliberately a toggle:
         * when pause is already active it performs the safe resume sequence.
         * Movement Abort must NEVER resume an existing emergency stop.
         */
        if (
            (
                _commandCenter.EmergencyPauseStateKnown &&
                _commandCenter.EmergencyPaused
            ) ||
            _hubState.EmergencyStop
        )
        {
            _hubState.EmergencyStop =
                true;

            PowerStateChanged?.Invoke();
            return;
        }

        var ok =
            await _commandCenter.EmergencyStopAsync(
                CancellationToken.None);

        if (!ok)
        {
            _log.LogCritical("Command center rejected or failed to send emergency stop");
            return;
        }

        _hubState.EmergencyStop =
            _commandCenter.EmergencyPauseStateKnown
                ? _commandCenter.EmergencyPaused
                : true;

        PowerStateChanged?.Invoke();

        // Z21 emergency stop (LAN_X_SET_STOP) pauses the command station,
        // but does not clear each locomotive's last speed command. Otherwise
        // a locomotive may resume at its old speed when E-STOP is released.
        // Send an explicit zero for every known locomotive while still paused.
        if (_hubState.EmergencyStop)
        {
            var locos = _hubState.Locos.Values.ToArray();
            foreach (var loco in locos)
            {
                try
                {
                    var zeroSent = await _commandCenter.SetLocoAsync(
                        loco.Address, 0, loco.Forward, CancellationToken.None);
                    if (!zeroSent)
                    {
                        _log.LogCritical(
                            "Emergency stop: zero-speed command failed for locomotive #{Address}",
                            loco.Address);
                        continue;
                    }

                    var zero = loco with { Speed = 0 };
                    _hubState.Locos[loco.Address] = zero;
                    LocoChanged?.Invoke(zero);
                }
                catch (Exception ex)
                {
                    _log.LogCritical(ex,
                        "Emergency stop: could not set locomotive #{Address} speed to zero",
                        loco.Address);
                }
            }
        }
    }

    public void EmergencyStop() =>
        _ =
            EnsureEmergencyStopAsync();

    public bool Abort(
        string pageId,
        bool emergencyStop)
    {
        Execution? execution;

        lock (_gate)
            _executions.TryGetValue(
                pageId,
                out execution);

        if (execution is null)
            return false;

        execution.EmergencyAbort = true;

        var stopped =
            Stop(pageId);

        if (stopped && emergencyStop)
            _ = EnsureEmergencyStopAsync();

        return stopped;
    }

    public int StopAll(bool emergencyStop, bool hasSequences = false)
    {
        string[] pageIds;

        lock (_gate)
            pageIds =
                _executions.Keys.ToArray();

        var count = 0;

        foreach (var pageId in pageIds)
        {
            if (emergencyStop)
            {
                Execution? execution;

                lock (_gate)
                    _executions.TryGetValue(
                        pageId,
                        out execution);

                if (execution is not null)
                    execution.EmergencyAbort =
                        true;
            }

            if (Stop(pageId))
                count++;
        }

        if (emergencyStop && (count > 0 || hasSequences))
            _ = EnsureEmergencyStopAsync();

        return count;
    }
}
