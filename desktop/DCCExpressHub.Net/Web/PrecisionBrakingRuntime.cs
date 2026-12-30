using System.Text.Json;
using System.Text.Json.Nodes;
using DCCExpressHub.Net.CommandCenter;

namespace DCCExpressHub.Net.Web;

/// <summary>
/// Operator-supervised braking trials on a physically isolated test track.
/// Never claims Movement/Dispatcher/SwitchMan route authority.
/// </summary>
public sealed class PrecisionBrakingRuntime
{
    public sealed record TrialRequest(string LocoId, int LocoAddress,
        MovementRouteRefModel RouteRef, int SpeedStep,
        double TargetDistanceMm, bool IsolatedTestTrackConfirmed, int ReturnSpeedStep = 20,
        double? TargetFrontClearanceMm = null, double SensorDistanceMm = 0,
        bool LocomotiveOnlyConfirmed = false);
    // Positive distance from the entry boundary to the leading end in either direction.
    public sealed record TrialMeasurement(double ActualDistanceMm, bool Approve = false,
        bool ConfirmPosition = false, bool Skip = false);
    public sealed record TrialState(string Status, string? Error,
        string? LocoId, int? LocoAddress, int? SensorAddress,
        string? Direction, int? SpeedStep, double? SpeedMmPerSecond,
        double? TargetDistanceMm, double? ActualDistanceMm,
        IReadOnlyList<PrecisionBrakingProfile.LearnedPoint> Profile,
        double CommandedRampSeconds, string? HoldReason, bool ReedMode,
        int? TargetBlockId, string? TargetBlockName, double? TargetBlockLengthMm,
        bool CanApprove, bool Skipped, string? PendingBaseline, double? ReferenceSpeedMmS);
    readonly object _sync = new();
    readonly ICommandCenter _commandCenter;
    readonly AutomationExclusiveGate _exclusive;
    readonly CalibrationRuntime _speedCalibration;
    readonly MovementRuntime _movement;
    readonly ScriptRuntime _scripts;
    readonly FlowRuntime _flows;
    readonly TimetableRuntime _timetable;
    readonly LocoStorageCoordinator _storage;
    readonly LocoCounterRuntime _counters;
    readonly AppPaths _paths;
    readonly MovementPlanBuilder _planBuilder;
    readonly LayoutRuntime _layout;
    double? _targetBlockLengthMm;
    string? _targetBlockName;
    double? _locomotiveLengthMm;
    string? _trainingEngine;
    readonly ILogger<PrecisionBrakingRuntime> _log;
    CancellationTokenSource? _cts;
    bool _ownsGate;
    int? _referenceSensor;
    TrialRequest? _active;
    double _currentSpeedMmS;
    string _status = "idle";
    string? _error;
    double? _actual;
    double _commandedRampSeconds;
    int? _startSensor;
    long? _startOffTicks;
    double _sensorDistanceMm;
    PrecisionBrakingTraining _training = new();
    string? _holdReason;

    public PrecisionBrakingRuntime(ICommandCenter commandCenter,
        AutomationExclusiveGate exclusive, CalibrationRuntime speedCalibration,
        MovementRuntime movement, ScriptRuntime scripts, FlowRuntime flows,
        TimetableRuntime timetable, LocoStorageCoordinator storage,
        AppPaths paths, MovementPlanBuilder planBuilder,
        LayoutRuntime layout, ILogger<PrecisionBrakingRuntime> log, LocoCounterRuntime counters)
    {
        _commandCenter = commandCenter;
        _exclusive = exclusive;
        _speedCalibration = speedCalibration;
        _movement = movement;
        _scripts = scripts;
        _flows = flows;
        _timetable = timetable;
        _storage = storage;
        _counters = counters;
        _paths = paths;
        _planBuilder = planBuilder;
        _layout = layout;
        _log = log;
        _commandCenter.SensorFeedbackChanged += OnSensor;
        _commandCenter.ConnectionChanged += connected =>
        {
            if (!connected) _ = StopAsync();
        };
    }

    public TrialState Snapshot()
    {
        lock (_sync)
            return new TrialState(_status, _error, _active?.LocoId,
                _active?.LocoAddress, _referenceSensor,
                _active?.RouteRef.Direction, _active?.SpeedStep,
                _active is null ? null : _currentSpeedMmS,
                _active?.TargetDistanceMm, _actual,
                PrecisionBrakingProfile.Learn(_training.Samples), _commandedRampSeconds,
                _holdReason, _layout.ReedDetectionMode, _active?.RouteRef.ToBlockId,
                _targetBlockName, _targetBlockLengthMm,
                _status == "recorded" && _training.CanApprove,
                _status == "recorded" && _training.Skipped, _training.PendingBaseline,
                _training.Reference(_active?.RouteRef.Direction)?.ApproachMillimetersPerSecond);
    }

    bool Busy() =>
        _speedCalibration.Snapshot().Status == "running" ||
        _movement.Snapshot().Any(x => x.Status is "running" or "paused" or "stopping") ||
        _scripts.Snapshot().Any(x => x.Status is "running" or "paused") ||
        _flows.Snapshot().Pages.Any(x => x.ActiveExecutions > 0) ||
        _timetable.Snapshot().Running ||
        _timetable.Snapshot().ActiveRuns.Length > 0;

    string LocoFile => Path.Combine(_paths.ContentRootPath, "data", "config", "locos.json");

    static JsonObject? FindLoco(JsonArray root, string id) =>
        root.OfType<JsonObject>().FirstOrDefault(
            loco => string.Equals(loco["id"]?.GetValue<string>(), id, StringComparison.Ordinal));

    // Read the persisted, operator-approved profile for a SPECIFIC locomotive.
    // Unlike Snapshot(), this survives reopening the editor or restarting the Hub.
    public sealed record SavedProfile(
        bool Validated, string? UpdatedAt, int Samples,
        IReadOnlyList<PrecisionBrakingProfile.LearnedPoint> Profile,
        int RawSamples = 0, string? ConfirmationToken = null)
    {
        public bool CanConfirmSolo => ConfirmationToken != null;
    }

    public sealed record SoloConfirmation(string LocoId, string ConfirmationToken, bool ConfirmSolo);

    public async Task<SavedProfile?> ConfirmSoloAsync(SoloConfirmation request, CancellationToken token)
    {
        if (!request.ConfirmSolo || string.IsNullOrWhiteSpace(request.LocoId) ||
            string.IsNullOrWhiteSpace(request.ConfirmationToken) || !_exclusive.TryEnterCalibration())
            return null;
        try
        {
            if (Busy()) return null;
            var restored = await _storage.ExecuteAsync(async () =>
            {
                if (!File.Exists(LocoFile)) return false;
                var root = JsonNode.Parse(await File.ReadAllTextAsync(LocoFile, token)) as JsonArray;
                var loco = root == null ? null : FindLoco(root, request.LocoId);
                if (loco == null || !PrecisionBrakingStorage.ConfirmSolo(loco, request.ConfirmationToken))
                    return false;
                var temp = LocoFile + ".braking-approve.tmp";
                await File.WriteAllTextAsync(temp, root!.ToJsonString(), token);
                File.Move(temp, LocoFile, true);
                return true;
            }, token);
            return restored ? await GetSavedProfileAsync(request.LocoId, token) : null;
        }
        finally { _exclusive.ExitCalibration(); }
    }

    public Task<SavedProfile> GetSavedProfileAsync(
        string locoId, CancellationToken token = default)
    {
        return _storage.ExecuteAsync(async () =>
        {
            if (string.IsNullOrWhiteSpace(locoId) || !File.Exists(LocoFile))
                return new SavedProfile(false, null, 0, []);

            var root = JsonNode.Parse(await File.ReadAllTextAsync(LocoFile, token)) as JsonArray;
            var loco = root is null ? null : FindLoco(root, locoId);
            var saved = loco?["precisionBraking"] as JsonObject;
            if (saved is null)
                return new SavedProfile(false, null, 0, []);

            // Historic braking measurements were saved without a validation flag.
            // Display those existing samples, but NEVER grant braking authority
            // from them. Only explicit operator approval certifies a profile.
            var validated = saved["validated"] is JsonValue flag &&
                flag.TryGetValue<bool>(out var approved) && approved;
            var trials = new List<PrecisionBrakingProfile.Trial>();
            var raw = saved["trials"] as JsonArray;
            if (raw is not null)
                foreach (var entry in raw.OfType<JsonObject>())
                {
                    try
                    {
                        var sample = entry.Deserialize<PrecisionBrakingProfile.Trial>(
                            new JsonSerializerOptions(JsonSerializerDefaults.Web));
                        if (sample is not null && PrecisionBrakingProfile.ValidTrial(sample))
                            trials.Add(sample);
                    }
                    catch (JsonException) { /* Skip unreadable legacy samples. */ }
                }

            return new SavedProfile(
                validated && trials.Count > 0,
                saved["updatedAt"]?.ToString(),
                trials.Count,
                PrecisionBrakingProfile.Learn(trials),
                raw?.Count ?? 0, PrecisionBrakingStorage.SoloConfirmationToken(loco!));
        }, token);
    }

    // Physical length belongs to the selected destination block in layout.json.
    // Never use screen pixel dimensions as a substitute for millimetres.
    double? ReadBlockLengthMm(int blockId, out string? blockName)
    {
        blockName = null;
        var path = Path.Combine(_paths.ConfigRootPath, "layout.json");
        if (!File.Exists(path)) return null;
        var root = JsonNode.Parse(File.ReadAllText(path));
        if (root?["layers"] is not JsonArray layers) return null;
        foreach (var layer in layers.OfType<JsonObject>())
            if (layer["elements"] is JsonArray elements)
                foreach (var element in elements.OfType<JsonObject>())
                {
                    if (element["type"]?.ToString() != "trackblock" ||
                        !int.TryParse(element["id"]?.ToString(), out var id) || id != blockId)
                        continue;
                    blockName = element["name"]?.ToString().Trim();
                    return double.TryParse(element["length"]?.ToString(),
                        System.Globalization.NumberStyles.Float,
                        System.Globalization.CultureInfo.InvariantCulture, out var length) &&
                        double.IsFinite(length) && length > 0 ? length : null;
                }
        return null;
    }

    // Route plans carry logical Closed/Open; command stations expect the
    // physical output value configured on the layout accessory. Match Dispatcher.
    async Task<bool> CommandRouteTurnoutAsync(
        ushort address, bool closed, CancellationToken token)
    {
        var turnout = _layout.FindAccessory(RuntimeAccessoryKind.Turnout, address);
        if (turnout is null) return false;
        var physicalValue = closed ? turnout.ClosedValue : !turnout.ClosedValue;
        if (turnout.TurnoutExtended)
        {
            var aspect = closed ? turnout.TurnoutClosedAspect : turnout.TurnoutOpenedAspect;
            var ok = await _commandCenter.SetSignalAspectAsync(address, aspect, token);
            if (ok) _layout.SetSignal(address, aspect);
            return ok;
        }
        if (turnout.TurnoutDccExId)
        {
            var ok = await _commandCenter.SetDccExTurnoutAsync(address, physicalValue, token);
            if (ok) _layout.SetDccExTurnoutState(address, physicalValue);
            return ok;
        }
        if (turnout.TurnoutVPin)
        {
            var ok = await _commandCenter.SetVPinAsync(address, physicalValue, token);
            if (ok) _layout.SetVPin(address, physicalValue);
            return ok;
        }
        var success = await _commandCenter.SetTurnoutAsync(address, physicalValue, token);
        if (success) _layout.SetTurnout(address, physicalValue);
        return success;
    }

    // Feedback can arrive asynchronously after the command acknowledgement.
    // Never mistake the first 250 ms without feedback for a verified mismatch.
    async Task<(bool Verified, string Reason)> WaitForTurnoutAsync(
        ushort address, bool expectedClosed, CancellationToken token)
    {
        var deadline = DateTime.UtcNow.AddSeconds(3);
        bool hadFeedback = false;
        bool lastClosed = false;
        while (DateTime.UtcNow < deadline)
        {
            token.ThrowIfCancellationRequested();
            if (!_commandCenter.Connected)
                return (false, $"braking_turnout_{address}_disconnected");
            if (_layout.TryGetTurnoutClosed(address, out var closed))
            {
                hadFeedback = true;
                lastClosed = closed;
                if (closed == expectedClosed)
                {
                    // Native <T> and <jT>/<H> report the logical turnout state,
                    // not proof that a Slow servo has completed its travel.
                    // Respect the existing operator-configured settling time.
                    var turnout = _layout.FindAccessory(RuntimeAccessoryKind.Turnout, address);
                    if (turnout?.TurnoutDccExId == true)
                    {
                        await Task.Delay(_layout.TurnoutSettlingTimeMs, token);
                        if (!_commandCenter.Connected ||
                            !_layout.TryGetTurnoutClosed(address, out var settled) ||
                            settled != expectedClosed)
                            return (false, $"braking_turnout_{address}_position_changed");
                    }
                    return (true, "");
                }
            }
            await Task.Delay(100, token);
        }
        _log.LogWarning(
            "Precision Braking turnout #{Address}: expected closed={Expected}, feedbackKnown={Known}, lastClosed={Actual}",
            address, expectedClosed, hadFeedback, lastClosed);
        return (false, hadFeedback
            ? $"braking_turnout_{address}_position_mismatch_expected_{(expectedClosed ? "closed" : "open")}"
            : $"braking_turnout_{address}_feedback_unknown");
    }

    public async Task<(bool Ok, string Error)> StartAsync(TrialRequest request)
    {
        if (!request.IsolatedTestTrackConfirmed)
            return (false, "isolated_test_track_confirmation_required");
        if (!request.LocomotiveOnlyConfirmed)
            return (false, "braking_locomotive_only_required");
        if (_layout.ReedDetectionMode)
            return (false, "braking_requires_occupancy");
        if (!double.IsFinite(request.SensorDistanceMm) || request.SensorDistanceMm <= 0)
            return (false, "braking_sensor_distance_required");
        if (string.IsNullOrWhiteSpace(request.LocoId) ||
            request.LocoAddress is < 1 or > 9999 ||
            request.RouteRef is null ||
            request.RouteRef.FromBlockId is < 1 or > 65535 ||
            request.RouteRef.ToBlockId is < 1 or > 65535 ||
            request.RouteRef.FromBlockId == request.RouteRef.ToBlockId ||
            request.RouteRef.Direction is not ("forward" or "reverse") ||
            request.SpeedStep is < 1 or > 126 ||
            request.ReturnSpeedStep is < 1 or > 126 ||
            !double.IsFinite(request.TargetDistanceMm) ||
            request.TargetDistanceMm is < 10 or > 10000)
            return (false, "invalid_braking_trial");
        lock (_sync)
            if (_cts is not null) return (false, "braking_trial_already_running");
        if (!_commandCenter.Connected || _commandCenter.EmergencyPaused)
            return (false, "command_center_not_ready");
        if (!_exclusive.TryEnterCalibration())
            return (false, "calibration_active");
        var preparing = new CancellationTokenSource();
        var preparingToken = preparing.Token;
        lock (_sync)
        {
            _ownsGate = true;
            _cts = preparing;
            _active = request;
            _status = "preparing";
            _training = new();
            _holdReason = null;
            _actual = null;
            _commandedRampSeconds = _currentSpeedMmS = 0;
            _targetBlockName = null;
            _targetBlockLengthMm = null;
            _error = null;
            _referenceSensor = null;
        }
        var started = false;
        try
        {
            preparingToken.ThrowIfCancellationRequested();
            if (Busy()) return (false, "automation_active");
            if (!File.Exists(LocoFile)) return (false, "locomotive_data_missing");
            var root = JsonNode.Parse(await File.ReadAllTextAsync(LocoFile)) as JsonArray;
            var loco = root is null ? null : FindLoco(root, request.LocoId);
            if (loco is null || loco["address"]?.GetValue<int>() != request.LocoAddress)
                return (false, "locomotive_not_found");
            // Route is selected explicitly in Precision Braking. Only the
            // authoritative persisted route graph determines its physical path.
            // Speed Calibration's saved route is not used for route authority.
            // Identify the physical starting end of the selected A-C route.
            // The trial direction follows the occupied block, never a stale UI direction.
            if (request.SpeedStep != PrecisionStopPlanner.Cruise(loco))
                return (false, "Save the locomotive cruising speed before starting a trial.");
            var currentBlocks = _layout.BlocksForPersistence();
            var occupiedByLoco = currentBlocks.Where(block =>
                !block.TargetOnly && block.LocoAddress == request.LocoAddress)
                .ToArray();
            // Some layouts track by address but have no persistent LocoId binding.
            // A matching, nonempty different LocoId is still a conflict.
            var matching = occupiedByLoco.Where(block =>
                string.IsNullOrWhiteSpace(block.LocoId) ||
                string.Equals(block.LocoId, request.LocoId, StringComparison.Ordinal))
                .ToArray();
            if (matching.Length != 1 || occupiedByLoco.Length != 1)
                return (false, matching.Length == 0
                    ? "braking_locomotive_block_unknown_assign_locomotive_to_layout"
                    : "braking_locomotive_block_ambiguous");

            var pathBlocks = new[] { request.RouteRef.FromBlockId }
                .Concat(request.RouteRef.ViaBlockIds ?? [])
                .Append(request.RouteRef.ToBlockId).ToArray();
            var position = Array.IndexOf(pathBlocks, (int)matching[0].Id);
            if (position < 0)
                return (false, "braking_locomotive_outside_selected_route");

            // Timing needs the exact endpoints of the measured distance.
            if (position != 0 && position != pathBlocks.Length - 1)
                return (false, "braking_start_at_endpoint");
            var actualRoute = position == 0 ? request.RouteRef : Reverse(request.RouteRef);
            var destinationLength = ReadBlockLengthMm(actualRoute.ToBlockId, out var destinationName);
            if (request.TargetFrontClearanceMm.HasValue)
            {
                var clearance = request.TargetFrontClearanceMm.Value;
                if (destinationLength is null || !double.IsFinite(clearance) ||
                    clearance < 0 || destinationLength.Value - clearance is < 10 or > 10000)
                    return (false, "braking_invalid_destination_geometry");
                request = request with {
                    RouteRef = actualRoute,
                    TargetDistanceMm = destinationLength.Value - clearance
                };
            }
            else request = request with { RouteRef = actualRoute };
            lock (_sync) _active = request;
            var plan = _planBuilder.Build(new MovementPageModel
            {
                Id = "precision-braking-route-validation",
                Name = "Precision Braking",
                RouteRef = actualRoute,
                ExpectedLocoAddress = request.LocoAddress
            });
            if (plan.Legs.Length == 0 || plan.Direction != actualRoute.Direction)
                return (false, "braking_route_invalid");
            // Validate the return route before departing, not after the trial.
            var returnRoute = Reverse(actualRoute);
            var returnPlan = _planBuilder.Build(new MovementPageModel
            {
                Id = "precision-braking-return-preflight",
                Name = "Precision Braking return",
                RouteRef = returnRoute,
                ExpectedLocoAddress = request.LocoAddress
            });
            if (returnPlan.Legs.Length == 0 ||
                returnPlan.Direction != returnRoute.Direction)
                return (false, "braking_return_route_invalid");
            // Fail closed when the route's actual starting block does not
            // contain the locomotive selected in the editor.
            var startBlock = _layout.BlocksForPersistence()
                .FirstOrDefault(block => block.Id == actualRoute.FromBlockId);
            if (startBlock is null ||
                startBlock.TargetOnly ||
                startBlock.LocoAddress != request.LocoAddress ||
                (!string.IsNullOrWhiteSpace(startBlock.LocoId) &&
                 !string.Equals(startBlock.LocoId, request.LocoId,
                    StringComparison.Ordinal)))
                return (false, "braking_start_block_locomotive_mismatch");

            // ARRIVED reference is derived from the selected route's target
            // block occupancy sensor, never supplied as a user-entered address.
            var targetBlock = _layout.BlocksForPersistence()
                .FirstOrDefault(block => block.Id == actualRoute.ToBlockId);
            if (targetBlock is null || targetBlock.SensorAddress == 0)
                return (false, "braking_target_block_sensor_missing");
            var referenceSensor = targetBlock.SensorAddress;
            var blockLengthMm = destinationLength;
            var locomotiveLengthMm = double.TryParse((loco["locomotiveLengthMm"] ?? loco["length"])?.ToString(),
                System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out var locomotiveLength)
                ? locomotiveLength : 0;
            // The operator removes the wagons for training. Keep the saved
            // consist intact for subsequent automatic movements.
            if (request.TargetFrontClearanceMm.HasValue)
            {
                if (blockLengthMm is null || locomotiveLengthMm <= 1 ||
                    !double.IsFinite(locomotiveLengthMm) ||
                    !double.IsFinite(request.TargetFrontClearanceMm.Value) ||
                    request.TargetFrontClearanceMm.Value < 0 ||
                    blockLengthMm.Value < locomotiveLengthMm + request.TargetFrontClearanceMm.Value)
                    return (false, "braking_train_does_not_fit_block");
                var expected = blockLengthMm.Value - request.TargetFrontClearanceMm.Value;
                if (Math.Abs(expected - request.TargetDistanceMm) > 1)
                    return (false, "braking_target_geometry_mismatch");
            }
            lock (_sync)
            {
                _targetBlockLengthMm = blockLengthMm;
                _targetBlockName = destinationName;
                _locomotiveLengthMm = locomotiveLengthMm > 0 ? locomotiveLengthMm : null;
                _trainingEngine = PrecisionBrakingStorage.EngineIdentity(loco);
            }

            // Reject missing feedback before touching any turnouts. The same
            // state is rechecked below immediately before sending throttle.
            if (!_layout.TryGetSensorState(referenceSensor, out var initialSensorOn))
            {
                _log.LogWarning(
                    "Precision Braking preflight: reference sensor #{Sensor} is UNKNOWN before turnout commands",
                    referenceSensor);
                return (false, $"reference_sensor_unknown_{referenceSensor}");
            }
            if (initialSensorOn)
            {
                _log.LogWarning(
                    "Precision Braking preflight: reference sensor #{Sensor} is ON before turnout commands",
                    referenceSensor);
                return (false, $"reference_sensor_occupied_{referenceSensor}");
            }

            if (startBlock.SensorAddress == 0 || startBlock.SensorAddress == referenceSensor ||
                !_layout.TryGetSensorState(startBlock.SensorAddress, out var startOn) || !startOn)
                return (false, "braking_start_sensor_not_occupied");
            var turnoutStates = new Dictionary<ushort, bool>();
            foreach (var turnout in plan.Legs.SelectMany(leg => leg.TurnoutStates))
            {
                if (turnoutStates.TryGetValue(turnout.Address, out var previous)
                    && previous != turnout.Closed)
                    return (false, "braking_route_turnout_conflict");
                turnoutStates[turnout.Address] = turnout.Closed;
            }
            // Place and verify switches BEFORE issuing any nonzero throttle.
            // A command acknowledgment alone does not prove mechanical position.
            foreach (var turnout in turnoutStates)
            {
                preparingToken.ThrowIfCancellationRequested();
                if (!_commandCenter.Connected)
                    return (false, "command_center_disconnected");
                if (!await CommandRouteTurnoutAsync(turnout.Key, turnout.Value, preparingToken))
                    return (false, "braking_turnout_command_failed");
                var verification = await WaitForTurnoutAsync(
                    turnout.Key, turnout.Value, preparingToken);
                if (!verification.Verified)
                    return (false, verification.Reason);
            }
            if (Busy() || !_commandCenter.Connected || _commandCenter.EmergencyPaused)
                return (false, "braking_start_interlock_failed");
            // A supervised trial still requires live, known, FREE
            // reference feedback before starting any locomotive movement.
            if (!_layout.TryGetSensorState(referenceSensor, out var sensorOn))
            {
                _log.LogWarning(
                    "Precision Braking start rejected: reference sensor #{Sensor} is UNKNOWN (no live feedback received)",
                    referenceSensor);
                return (false, $"reference_sensor_unknown_{referenceSensor}");
            }
            if (sensorOn)
            {
                _log.LogWarning(
                    "Precision Braking start rejected: reference sensor #{Sensor} is ON (occupied)",
                    referenceSensor);
                return (false, $"reference_sensor_occupied_{referenceSensor}");
            }

            preparingToken.ThrowIfCancellationRequested();
            lock (_sync)
            {
                preparingToken.ThrowIfCancellationRequested();
                _referenceSensor = referenceSensor;
                _sensorDistanceMm = request.SensorDistanceMm;
                _startSensor = startBlock.SensorAddress;
                _startOffTicks = null;
                _error = null;
            }

            // Only retire samples for the step being retrained.
            await InvalidateProfileAsync();

            // The operator must place the locomotive BEFORE the reference sensor.
            // Stop immediately if issuing the initial speed command fails.
            preparingToken.ThrowIfCancellationRequested();
            if (_layout.ReedDetectionMode ||
                !_layout.TryGetSensorState(startBlock.SensorAddress, out startOn) || !startOn ||
                !_layout.TryGetSensorState(referenceSensor, out var targetOn) || targetOn)
                return (false, "braking_endpoint_sensors_not_ready");
            lock (_sync)
            {
                preparingToken.ThrowIfCancellationRequested();
                _counters.SetSoloTrial(request.LocoAddress);
                _status = "armed";
            }
            if (!await _commandCenter.SetLocoAsync(request.LocoAddress,
                    request.SpeedStep, actualRoute.Direction == "forward", preparingToken))
            {
                await StopAsync();
                return (false, "locomotive_command_failed");
            }
            started = true;
            // Supervised calibration: the operator retains Stop and E-STOP
            // control while waiting for a physical reference-sensor report.
            return (true, "");
        }
        catch (OperationCanceledException)
        {
            return (false, "braking_trial_cancelled");
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Precision braking trial could not start");
            await StopAsync();
            return (false, "braking_trial_start_failed");
        }
        finally
        {
            if (!started)
            {
                lock (_sync)
                {
                    _cts?.Cancel();
                    _cts?.Dispose();
                    _cts = null;
                    _active = null;
                    _referenceSensor = null;
                    if (_status == "preparing")
                        _status = "error";
                }
                ReleaseGate();
            }
        }
    }

    void OnSensor(int address, bool active)
    {
        var ticks = System.Diagnostics.Stopwatch.GetTimestamp();
        TrialRequest trial;
        CancellationToken token;
        lock (_sync)
        {
            if (_status is not ("armed" or "returning") || _cts is null || _active is null)
                return;
            if (!active)
            {
                if (_startSensor == address)
                    _startOffTicks ??= ticks;
                return;
            }
            if (_referenceSensor != address) return;
            _currentSpeedMmS = PrecisionBrakingProfile.TrialSpeed(_sensorDistanceMm,
                _startOffTicks is long off ? System.Diagnostics.Stopwatch.GetElapsedTime(off, ticks).TotalSeconds : null);
            _status = "braking";
            trial = _active;
            token = _cts.Token;
        }
        _ = Task.Run(() => BrakeAsync(trial, ticks, token));
    }

    async Task BrakeAsync(TrialRequest trial, long sensorTicks, CancellationToken token)
    {
        try
        {
            double seconds;
            lock (_sync)
            {
                token.ThrowIfCancellationRequested();
                var hold = _training.Plan(trial.SpeedStep,
                    trial.RouteRef.Direction, _currentSpeedMmS, trial.TargetDistanceMm,
                    _targetBlockLengthMm, trial.TargetFrontClearanceMm ?? 0);
                seconds = hold.Seconds;
                _holdReason = hold.Reason;
                _commandedRampSeconds = seconds;
            }
            _log.LogInformation(
                "Precision braking loco {Loco}: DCC {Step}, target {Target}mm, hold {Seconds:F3}s before zero ({Reason})",
                trial.LocoAddress, trial.SpeedStep, trial.TargetDistanceMm, seconds, _holdReason);
            // Count from the actual ON event, including worker dispatch and logging.
            var remaining = seconds - System.Diagnostics.Stopwatch.GetElapsedTime(sensorTicks).TotalSeconds;
            if (remaining > 0)
                await Task.Delay(TimeSpan.FromSeconds(remaining), token);
            token.ThrowIfCancellationRequested();
            if (!await _commandCenter.SetLocoAsync(
                    trial.LocoAddress, 0,
                    trial.RouteRef.Direction == "forward", token))
                throw new InvalidOperationException("braking_command_failed");
            lock (_sync)
                if (_status == "braking") _status = "measure";
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            _log.LogError(ex, "Precision braking stop command failed");
            lock (_sync)
            {
                _error = ex.Message;
                _status = "error";
            }
            try { await _commandCenter.EmergencyStopAsync(); }
            finally { ReleaseGate(); }
        }
    }

    public async Task<(bool Ok, string Error)> RecordAsync(TrialMeasurement measurement)
    {
        PrecisionBrakingProfile.Trial row;
        lock (_sync)
        {
            if (_status != "measure" || _active is null)
                return (false, "braking_trial_not_ready_for_measurement");
            if (_cts is null || _cts.IsCancellationRequested)
                return (false, "braking_trial_cancelled");
            if (measurement.Skip)
            {
                if (measurement.Approve || !_training.Skip(_holdReason))
                    return (false, "braking_measurement_inconsistent");
                _actual = null;
                _status = "recorded";
                return (true, "");
            }
            if (!double.IsFinite(measurement.ActualDistanceMm) ||
                measurement.ActualDistanceMm is <= 0 or > 20000)
                return (false, "invalid_measured_distance");
            var trial = _active;
            var speed = _currentSpeedMmS;
            if (!double.IsFinite(speed) || speed <= 0)
                return (false, "braking_sensor_timing_missing_or_invalid");
            var sample = new PrecisionBrakingProfile.Trial(trial.SpeedStep,
                trial.RouteRef.Direction, speed, trial.TargetDistanceMm,
                measurement.ActualDistanceMm, DateTimeOffset.UtcNow, _commandedRampSeconds);
            var error = _training.Record(sample, _holdReason, measurement.ConfirmPosition, measurement.Approve);
            if (error != null) return (false, error);
            row = _training.Samples[^1];
            _actual = measurement.ActualDistanceMm;
            _status = "recorded";
        }
        try
        {
            _log.LogInformation(
                "Precision braking measurement {Direction} DCC {Step}: front {Front} mm, target {Target} mm, approach {Speed:F3} mm/s, hold {Seconds:F3} s, verification pending {Pending}",
                row.Direction, row.DccStep, row.ActualDistanceMm, row.TargetDistanceMm,
                row.ApproachMillimetersPerSecond, row.CommandedRampSeconds, row.VerificationPending);
            // Approval includes the just-recorded physical measurement.
            if (measurement.Approve)
                return await ApproveAsync();
            return (true, "");
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Failed saving braking measurement");
            lock (_sync)
            {
                _error = "braking_measurement_save_failed";
                _status = "error";
            }
            return (false, "braking_measurement_save_failed");
        }
    }

    public (bool Ok, string Error) RequestBaseline()
    {
        lock (_sync)
        {
            if (_status != "recorded" || _active == null || _cts is not { IsCancellationRequested: false } ||
                !_training.RequestBaseline(_active.RouteRef.Direction))
                return (false, "braking_baseline_request_unavailable");
            return (true, "");
        }
    }

    public (bool Ok, string Error) ContinueTraining()
    {
        lock (_sync)
        {
            if (_status != "recorded" || _active is null || _cts is null ||
                _cts.IsCancellationRequested)
                return (false, "braking_measurement_required");
            var trial = _active;
            var token = _cts.Token;
            _status = "return_preparing";
            _ = Task.Run(() => ReturnToStartAsync(trial, token));
            return (true, "");
        }
    }

    async Task ReturnToStartAsync(TrialRequest trial, CancellationToken token)
    {
        try
        {
            token.ThrowIfCancellationRequested();

            // Return must use exactly the route selected for this trial.
            var forwardRoute = trial.RouteRef;
            var reverseRoute = Reverse(forwardRoute);
            var origin = _layout.BlocksForPersistence()
                .FirstOrDefault(block => block.Id == forwardRoute.FromBlockId);
            if (origin is null || origin.SensorAddress == 0 ||
                !_layout.TryGetSensorState(origin.SensorAddress, out var occupied) ||
                occupied)
                throw new InvalidOperationException("braking_return_start_sensor_not_free");

            var plan = _planBuilder.Build(new MovementPageModel
            {
                Id = "precision-braking-return-validation",
                Name = "Precision Braking return",
                RouteRef = reverseRoute,
                ExpectedLocoAddress = trial.LocoAddress
            });
            if (plan.Legs.Length == 0 ||
                plan.Direction != reverseRoute.Direction)
                throw new InvalidOperationException("braking_return_route_invalid");

            var turnouts = new Dictionary<ushort, bool>();
            foreach (var turnout in plan.Legs.SelectMany(leg => leg.TurnoutStates))
            {
                if (turnouts.TryGetValue(turnout.Address, out var old) &&
                    old != turnout.Closed)
                    throw new InvalidOperationException("braking_return_turnout_conflict");
                turnouts[turnout.Address] = turnout.Closed;
            }
            foreach (var turnout in turnouts)
            {
                token.ThrowIfCancellationRequested();
                if (!await CommandRouteTurnoutAsync(
                    turnout.Key, turnout.Value, token))
                    throw new InvalidOperationException("braking_return_turnout_command_failed");
                var verification = await WaitForTurnoutAsync(
                    turnout.Key, turnout.Value, token);
                if (!verification.Verified)
                    throw new InvalidOperationException(verification.Reason);
            }
            if (!_commandCenter.Connected || _commandCenter.EmergencyPaused)
                throw new InvalidOperationException("braking_return_command_center_not_ready");

            if (_layout.ReedDetectionMode ||
                !_layout.TryGetSensorState(origin.SensorAddress, out occupied) || occupied)
                throw new InvalidOperationException("braking_return_start_sensor_not_free");
            lock (_sync)
            {
                token.ThrowIfCancellationRequested();
                var reverseTargetLength = ReadBlockLengthMm(reverseRoute.ToBlockId, out var reverseName);
                if (reverseTargetLength is null || _locomotiveLengthMm is null ||
                    !trial.TargetFrontClearanceMm.HasValue ||
                    reverseTargetLength.Value < _locomotiveLengthMm.Value + trial.TargetFrontClearanceMm.Value)
                    throw new InvalidOperationException("braking_return_block_geometry_invalid");
                _targetBlockLengthMm = reverseTargetLength;
                _targetBlockName = reverseName;
                _active = trial with {
                    RouteRef = reverseRoute,
                    TargetDistanceMm = reverseTargetLength.Value - trial.TargetFrontClearanceMm.Value,
                    SpeedStep = trial.SpeedStep
                };
                _actual = null;
                _startSensor = forwardRoute.ToBlockId == reverseRoute.FromBlockId
                    ? _layout.BlocksForPersistence().FirstOrDefault(b => b.Id == reverseRoute.FromBlockId)?.SensorAddress
                    : null;
                _startOffTicks = null;
                _currentSpeedMmS = 0;
                _commandedRampSeconds = 0;
                _holdReason = null;
                _referenceSensor = origin.SensorAddress;
                _status = "returning";
            }

            // Same cruise speed in both directions; braking profile is direction-specific.
            var speed = trial.SpeedStep;
            if (!await _commandCenter.SetLocoAsync(
                trial.LocoAddress, speed, trial.RouteRef.Direction != "forward", token))
                throw new InvalidOperationException("braking_return_command_failed");

            // OnSensor handles both legs. Keep the calibration gate until
            // approval or stop, including while the operator measures.
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            _log.LogError(ex, "Precision Braking return failed");
            lock (_sync)
            {
                _status = "error";
                _error = ex.Message;
            }
            try { await _commandCenter.EmergencyStopAsync(); }
            catch (Exception stopEx)
            {
                _log.LogError(stopEx, "Precision Braking return E-STOP failed");
            }
        }
        finally
        {
            // Preserve exclusive calibration ownership until the reverse
            // physical stopping measurement is recorded (or Stop/E-STOP).
            if (_status == "error") ReleaseGate();
        }
    }

    static MovementRouteRefModel Reverse(MovementRouteRefModel route) => new()
    {
        FromBlockId = route.ToBlockId,
        ToBlockId = route.FromBlockId,
        Direction = route.Direction == "forward" ? "reverse" : "forward",
        ViaBlockIds = (route.ViaBlockIds ?? []).Reverse().ToArray()
    };

    async Task StopPowerOnlyAsync(TrialRequest trial)
    {
        try { await _commandCenter.SetLocoAsync(trial.LocoAddress, 0,
            trial.RouteRef.Direction == "forward"); }
        catch (Exception ex) { _log.LogWarning(ex, "Stop command failed"); }
    }

    void ReleaseGate()
    {
        bool release;
        lock (_sync)
        {
            _cts?.Cancel();
            _cts?.Dispose();
            _cts = null;
            release = _ownsGate;
            if (release) _counters.SetSoloTrial(null);
            _ownsGate = false;
        }
        if (release) _exclusive.ExitCalibration();
    }

    public async Task StopAsync()
    {
        TrialRequest? trial;
        bool startStillPreparing;
        lock (_sync)
        {
            trial = _active;
            startStillPreparing = _status == "preparing";
            _cts?.Cancel();
            if (_status is "preparing" or "armed" or "braking" or "measure" or "recorded" or "saving" or "return_preparing" or "returning")
                _status = "stopped";
        }
        if (trial is not null)
        {
            // _active always contains the actual travel direction, including
            // the return trip. Never invert it a second time during Stop.
            await StopPowerOnlyAsync(trial);
        }
        // The starting task owns final cleanup while it is still preparing;
        // releasing its gate here would let a second Start overlap it.
        if (!startStillPreparing)
            ReleaseGate();
    }

    public async Task<(bool Ok, string Error)> ApproveAsync()
    {
        TrialRequest? trial;
        PrecisionBrakingProfile.Trial[] samples;
        lock (_sync)
        {
            if (_status != "recorded" || _active is null)
                return (false, "braking_training_not_ready_for_approval");
            if (PrecisionBrakingProfile.NeedsVerification(_training.Samples))
                return (false, "braking_verification_pending");
            if (!_training.CanApprove)
                return (false, "braking_both_directions_required");
            trial = _active;
            samples = _training.Samples.ToArray();
            _status = "saving";
        }
        try
        {
            await _storage.ExecuteAsync(async () =>
            {
                var root = JsonNode.Parse(await File.ReadAllTextAsync(LocoFile)) as JsonArray
                    ?? throw new InvalidOperationException("invalid_locomotive_data");
                var loco = FindLoco(root, trial.LocoId)
                    ?? throw new InvalidOperationException("locomotive_not_found");
                var data = loco["precisionBraking"] as JsonObject ?? new JsonObject();
                if (PrecisionBrakingStorage.EngineIdentity(loco) != _trainingEngine)
                    throw new InvalidOperationException("braking_engine_changed");
                if (PrecisionStopPlanner.Cruise(loco) != trial.SpeedStep)
                    throw new InvalidOperationException("cruising_speed_changed");
                var merged = PrecisionStopPlanner.Approved(loco).Where(t => t.DccStep != trial.SpeedStep).Concat(samples);
                data["trials"] = JsonSerializer.SerializeToNode(merged,
                    new JsonSerializerOptions(JsonSerializerDefaults.Web));
                data["validated"] = true;
                data["updatedAt"] = DateTimeOffset.UtcNow.ToString("O");
                loco["precisionBraking"] = data;
                var temp = LocoFile + ".braking-approve.tmp";
                await File.WriteAllTextAsync(temp, root.ToJsonString());
                File.Move(temp, LocoFile, true);
                return true;
            });
            lock (_sync) _status = "completed";
            ReleaseGate();
            return (true, "");
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Braking profile approval failed");
            var failure = ex.Message == "braking_engine_changed" ? ex.Message : "braking_approval_failed";
            lock (_sync) { _status = "error"; _error = failure; }
            ReleaseGate();
            return (false, failure);
        }
    }

    public async Task AbortTrainingAsync()
    {
        await StopAsync();
        lock (_sync)
        {
            _training = new();
            _status = "aborted";
        }
        await InvalidateProfileAsync();
    }

    async Task InvalidateProfileAsync()
    {
        TrialRequest? trial;
        lock (_sync) trial = _active;
        if (trial is null) return;
        await _storage.ExecuteAsync(async () =>
        {
            var root = JsonNode.Parse(await File.ReadAllTextAsync(LocoFile)) as JsonArray;
            var loco = root is null ? null : FindLoco(root, trial.LocoId);
            if (loco is null) return false;
            var data = loco["precisionBraking"] as JsonObject ?? new JsonObject();
            var retained = PrecisionStopPlanner.Approved(loco).Where(t => t.DccStep != trial.SpeedStep).ToArray();
            data["validated"] = retained.Length > 0;
            data["trials"] = JsonSerializer.SerializeToNode(retained, JsonSerializerOptions.Web);
            loco["precisionBraking"] = data;
            var temp = LocoFile + ".braking-abort.tmp";
            await File.WriteAllTextAsync(temp, root!.ToJsonString());
            File.Move(temp, LocoFile, true);
            return true;
        });
    }

    public async Task EmergencyStopAsync()
    {
        await _commandCenter.EmergencyStopAsync();
        await StopAsync();
    }
}
