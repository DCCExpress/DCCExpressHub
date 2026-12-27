namespace DCCExpressHub.Net.Web;

/// <summary>
/// One active driver per locomotive. Owns task lifetime; MovementRuntime remains
/// responsible for track authority, SwitchMan locks, throttle and sensor safety.
/// Driver tasks are transient and never modify Saved Movements.
/// </summary>
public sealed class TrainDriverRuntime
{
    public sealed record DriverState(
        string TaskId,
        string MovementId,
        int LocoAddress,
        string Name,
        string Status,
        string? Info,
        string? Error,
        long CreatedAt);

    readonly object _gate = new();
    readonly MovementRuntime _movement;
    readonly SequentialMovementRuntime _sequences;
    readonly Dictionary<string, DriverState> _tasks = new(StringComparer.Ordinal);
    readonly Dictionary<int, string> _activeByLoco = new();
    sealed class Preparation : CancellationTokenSource
    {
        public bool Aborted;
    }
    readonly Dictionary<string, Preparation> _preparing = new(StringComparer.Ordinal);

    public event Action<DriverState>? Changed;

    public TrainDriverRuntime(MovementRuntime movement, SequentialMovementRuntime sequences)
    {
        _movement = movement;
        _sequences = sequences;
        _movement.Changed += OnMovementChanged;
    }

    public DriverState[] Snapshot()
    {
        lock (_gate)
            return _tasks.Values.OrderBy(x => x.CreatedAt).ToArray();
    }

    public bool IsLocoManaged(int address)
    {
        lock (_gate)
            if (_activeByLoco.ContainsKey(address)) return true;
        return _movement.IsLocoManaged(address);
    }

    public (bool Ok, string? Error, DriverState? State) Start(
        string taskId,
        MovementPageModel page) =>
        StartCore(taskId, page, null);

    // Station-to-station AUTO: preserve all allowed destination tracks for
    // the entire task. Unlike Drive-to-Block, the destinations may differ.
    // MovementRuntime can only switch at a stopped, physically reached block.
    public (bool Ok, string? Error, DriverState? State) StartStation(
        string taskId,
        MovementPageModel[] candidates)
    {
        if (candidates is null || candidates.Length is < 1 or > 128)
            return (false, "invalid_station_route_candidates", null);

        var first = candidates[0];
        if (first?.RouteRef is null || first.ExpectedLocoAddress is not > 0 ||
            candidates.Any(candidate =>
                candidate?.RouteRef is null ||
                candidate.Id != first.Id ||
                candidate.ExpectedLocoAddress != first.ExpectedLocoAddress ||
                candidate.RouteRef.FromBlockId != first.RouteRef.FromBlockId))
            return (false, "station_route_candidates_mismatch", null);

        var ranked = candidates
            .Select((page, index) =>
                (Page: page, Index: index, Check: _movement.EvaluateAutoRoute(page)))
            .Where(item => item.Check.Available)
            .OrderBy(item => item.Index == 0 ? 0 : 1)
            .ThenBy(item => item.Check.Cost)
            .ToArray();
        // Preserve the browser-selected initial target whenever still safe;
        // when no candidate is immediately clear, let Dispatcher wait safely.
        var selected = ranked.Length > 0 ? ranked[0].Page : first;
        return StartCore(taskId, selected, candidates);
    }

    (bool Ok, string? Error, DriverState? State) StartCore(
        string taskId,
        MovementPageModel page,
        MovementPageModel[]? stationAlternatives)
    {
        if (string.IsNullOrWhiteSpace(taskId) || page is null ||
            string.IsNullOrWhiteSpace(page.Id) || !page.ExpectedLocoAddress.HasValue ||
            page.ExpectedLocoAddress <= 0 || page.RouteRef is null)
            return (false, "invalid_train_driver_request", null);

        var address = page.ExpectedLocoAddress.Value;
        using var preparation = new Preparation();
        DriverState pending;
        lock (_gate)
        {
            if (_tasks.ContainsKey(taskId))
                return (false, "train_driver_task_exists", null);
            if (_tasks.Values.Any(task =>
                task.MovementId == page.Id &&
                _activeByLoco.TryGetValue(task.LocoAddress, out var owner) &&
                owner == task.TaskId))
                return (false, "train_driver_movement_already_managed", null);
            if (_activeByLoco.ContainsKey(address) || _movement.IsLocoManaged(address))
                return (false, "locomotive_already_managed", null);

            pending = new DriverState(taskId, page.Id, address, page.Name,
                "created", "Preparing movement", null, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            _tasks.Add(taskId, pending);
            _activeByLoco.Add(address, taskId);
            _preparing.Add(taskId, preparation);
        }

        // Existing MovementRuntime validates physical source, track power,
        // safety sensors, Dispatcher and calibration exclusivity.
        (bool Ok, string? Error) result;
        try
        {
            Changed?.Invoke(pending);
            result = preparation.IsCancellationRequested ? (false, "movement_cancelled") :
                _movement.StartTransient(page, calibrationBypass: false,
                    stationAlternatives: stationAlternatives, startCancellation: preparation.Token);
        }
        catch (Exception ex)
        {
            result = (false, ex.Message);
        }
        lock (_gate) _preparing.Remove(taskId);
        if (!result.Ok)
        {
            DriverState failed;
            lock (_gate)
            {
                failed = preparation.IsCancellationRequested
                    ? pending with { Status = preparation.Aborted ? "aborted" : "stopped", Info = null }
                    : pending with { Status = "error", Info = null, Error = result.Error };
                _tasks[taskId] = failed;
                _activeByLoco.Remove(address);
            }
            Changed?.Invoke(failed);
            return (false, result.Error, failed);
        }

        // Movement.Changed can fire synchronously during StartTransient.
        // Never overwrite a terminal/advanced state with a stale "running".
        DriverState state;
        lock (_gate)
        {
            state = _tasks[taskId];
            if (state.Status == "created")
            {
                state = state with { Status = "running", Info = "Movement started" };
                _tasks[taskId] = state;
            }
        }
        Changed?.Invoke(state);
        return (true, null, state);
    }

    // AUTO Drive to Block: the backend evaluates every candidate against
    // current sensor feedback before choosing the concrete Movement route.
    // This avoids binding to the first topology route merely by table order.
    public (bool Ok, string? Error, DriverState? State) StartAuto(
        string taskId, MovementPageModel[] candidates)
    {
        if (candidates is null || candidates.Length == 0 || candidates.Length > 128)
            return (false, "invalid_auto_route_candidates", null);
        var first = candidates[0];
        if (first.ExpectedLocoAddress is not > 0 || first.RouteRef is null)
            return (false, "invalid_auto_route_candidates", null);
        var source = first.RouteRef.FromBlockId;
        var destination = first.RouteRef.ToBlockId;
        var address = first.ExpectedLocoAddress.Value;
        if (_movement.QuickRouteIssue(address) is { } issue) return (false, issue, null);
        if (source == destination || candidates.Any(page =>
                page.ExpectedLocoAddress != address || page.RouteRef is null ||
                page.RouteRef.FromBlockId != source ||
                page.RouteRef.ToBlockId != destination))
            return (false, "auto_route_candidates_mismatch", null);

        var viable = candidates
            .Select(page => (Page: page, Check: _movement.EvaluateAutoRoute(page)))
            .Where(item => item.Check.Available)
            .OrderBy(item => item.Check.Cost)
            .ThenBy(item => item.Page.RouteRef!.Direction, StringComparer.Ordinal)
            .ToArray();
        // An occupied intermediate block or a temporary SwitchMan/Dispatcher
        // lease must not reject the Drive to Block task. MovementRuntime starts
        // at speed zero until AcquireLeg obtains authority, then continues.
        // Prefer a fully clear route when possible; otherwise accept a topology
        // candidate and let the Dispatcher wait safely for its first leg.
        var selected = viable.Length > 0 ? viable[0].Page : candidates[0];
        // StartTransient still performs all authoritative Movement validation,
        // Dispatcher reservations and SwitchMan turnout acquisition.
        return Start(taskId, selected);
    }

    const string PauseOwnerPrefix = "train-driver-pause:";

    // A sequence also owns its locomotive between child movements, during
    // a dwell or a restart delay, when there is no active driver task.
    public bool StopLocomotive(int address)
    {
        if (_sequences.StopLocomotive(address)) return true;
        string? taskId;
        lock (_gate) _activeByLoco.TryGetValue(address, out taskId);
        return taskId is not null && Stop(taskId);
    }

    public bool Stop(string taskId) => EndRun(taskId, false);
    public bool Abort(string taskId) => EndRun(taskId, true);

    public int StopAllMovements(bool abort)
    {
        int preparing;
        lock (_gate)
        {
            preparing = _preparing.Keys.Count(id => _tasks[id].Status == "created");
            foreach (var start in _preparing.Values)
            {
                start.Aborted |= abort;
                start.Cancel();
            }
        }
        var count = _sequences.StopAllMovements(abort);
        if (count == 0 && preparing > 0 && abort) _movement.EmergencyStop();
        return count + preparing;
    }

    bool EndRun(string taskId, bool abort)
    {
        DriverState current;
        bool preparing;
        lock (_gate)
        {
            if (!_tasks.TryGetValue(taskId, out var state) ||
                !_activeByLoco.TryGetValue(state.LocoAddress, out var owner) || owner != taskId)
                return false;
            current = state;
            preparing = _preparing.TryGetValue(taskId, out var start);
            if (start is not null)
            {
                start.Aborted |= abort;
                start.Cancel();
            }
        }
        // Registration and Stop share MovementRuntime's gate. If registration
        // won the race, the new execution must also receive the stop.
        if (_sequences.StopMovement(current.MovementId, abort)) return true;
        if (preparing && abort) _movement.EmergencyStop();
        return preparing;
    }

    // Explicit holds are distinct from a throttle Stop. A stopped train may
    // lack the distance needed to reach calibrated cruise before braking.
    public bool Pause(string taskId)
    {
        DriverState current;
        lock (_gate)
        {
            if (!_tasks.TryGetValue(taskId, out var state) ||
                !_activeByLoco.TryGetValue(state.LocoAddress, out var owner) ||
                owner != taskId)
                return false;
            if (state.Status == "paused")
                return true;
            current = state;
        }

        if (!_movement.Hold(current.MovementId, PauseOwnerPrefix + taskId))
            return false;

        DriverState updated;
        lock (_gate)
        {
            if (!_activeByLoco.TryGetValue(current.LocoAddress, out var owner) || owner != taskId)
                return false;
            updated = _tasks[taskId] with
            {
                Status = "paused",
                Info = "Paused by train driver; speed zero requested",
                Error = null
            };
            _tasks[taskId] = updated;
        }
        Changed?.Invoke(updated);
        return true;
    }

    public bool Resume(string taskId)
    {
        DriverState current;
        lock (_gate)
        {
            if (!_tasks.TryGetValue(taskId, out var state) ||
                state.Status != "paused" ||
                !_activeByLoco.TryGetValue(state.LocoAddress, out var owner) ||
                owner != taskId)
                return false;
            current = state;
        }

        // Release only our own hold. Other holds remain in force.
        // MovementRuntime revalidates held Dispatcher authority before applying speed.
        var released = _movement.Release(current.MovementId, PauseOwnerPrefix + taskId, out var sensor);

        DriverState updated;
        lock (_gate)
        {
            if (!_tasks.TryGetValue(taskId, out var latest) || latest.Status != "paused" ||
                !_activeByLoco.TryGetValue(current.LocoAddress, out var active) || active != taskId)
                return false;
            updated = released ? latest with
            {
                Status = "running",
                Info = "Resume requested; awaiting movement authority",
                Error = null
            } : latest with { Error = sensor.HasValue ? $"resume_sensor:{sensor.Value}" : "resume_blocked" };
            _tasks[taskId] = updated;
        }
        Changed?.Invoke(updated);
        return released;
    }

    void OnMovementChanged(MovementRuntimeState movement)
    {
        DriverState? updated = null;
        lock (_gate)
        {
            // All Movement entry points (Timetable, Automation, direct Start,
            // Drive to Block) share one locomotive-owned driver. An explicit
            // driver task is already registered before Movement.StartTransient.
            if (movement.LocoAddress is not > 0)
                return;
            var address = movement.LocoAddress.Value;
            DriverState? current = null;
            var created = false;
            if (_activeByLoco.TryGetValue(address, out var taskId) &&
                _tasks.TryGetValue(taskId, out var active) &&
                active.MovementId == movement.PageId)
                current = active;

            if (current is null)
            {
                if (movement.Status != "running" || _activeByLoco.ContainsKey(address))
                    return;
                // A repeating shuttle reuses one child per direction. Keep
                // its driver snapshot bounded across unlimited round trips.
                var driverId = "movement:" + movement.PageId;
                if (!movement.PageId.StartsWith("sequence-step-station-", StringComparison.Ordinal))
                    driverId += ":" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                current = new DriverState(
                    driverId,
                    movement.PageId, address, movement.MovementName,
                    "running", movement.Info, movement.Error,
                    DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
                _tasks[current.TaskId] = current;
                _activeByLoco[address] = current.TaskId;
                created = true;
            }

            var status = movement.Status switch
            {
                "running" => "running",
                "stopping" => "stopping",
                "idle" when movement.Info == "Movement aborted" => "aborted",
                "idle" when movement.Info == "Movement stopped" => "stopped",
                "idle" => "completed",
                "error" => "error",
                "aborted" => "aborted",
                "completed" => "completed",
                _ => movement.Status
            };
            // Progress updates must not clear an explicit hold.
            if (current.Status == "paused" && status == "running")
                return;
            updated = current with
            {
                Status = status, Info = movement.Info, Error = movement.Error
            };
            if (!created && updated == current)
                return;
            _tasks[current.TaskId] = updated;
            if (status is "completed" or "aborted" or "stopped" or "error")
                _activeByLoco.Remove(address);
        }
        Changed?.Invoke(updated);
    }
}
