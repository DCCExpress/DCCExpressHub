using System.Text.Json;

namespace DCCExpressHub.Net.Web;

// A station shuttle uses the same ownership, termination and child movement
// machinery as a sequence. Its next segment depends on the actual arrival.
public sealed partial class SequentialMovementRuntime
{
    public sealed record StationShuttle(
        string RouteId, string Name, string HomeName, string AwayName,
        int StartBlockId, MovementPageModel[] Outbound, MovementPageModel[] Inbound,
        bool Repeat, Step HomeWait, Step AwayWait, string LocoId);

    sealed class StationJourney(StationShuttle plan, Func<int, int, bool> certain)
    {
        public StationShuttle Plan { get; } = plan;
        public Func<int, int, bool> Certain { get; } = certain;
        public MovementEventMonitor? Monitor;
        public int Source = plan.StartBlockId;
        public int? Target;
        public bool Returning;
        public string From => Returning ? Plan.AwayName : Plan.HomeName;
        public string To => Returning ? Plan.HomeName : Plan.AwayName;
        public int Index => Returning ? 2 : 1;
        public string? ClosedSection;
        public string DepartureWait => ClosedSection ?? ((Returning ? Plan.Inbound : Plan.Outbound)[0].StationViaWaits != null
            ? MovementRuntime.StationSectionWait(Source)
            : "Waiting for an available platform at " + To);
    }

    static bool ValidStationWait(Step? wait) => wait is {
        WaitMode: "fixed" or "random", WaitSeconds: >= 0 and <= 86400,
        MinSeconds: >= 0 and <= 86400, MaxSeconds: >= 0 and <= 86400
    } && (wait.WaitMode == "fixed" || wait.MinSeconds <= wait.MaxSeconds);

    static string? CheckStationPlan(StationShuttle plan, int address)
    {
        if (address <= 0 || !ValidStationWait(plan.HomeWait) || !ValidStationWait(plan.AwayWait) ||
            string.IsNullOrWhiteSpace(plan.RouteId) || string.IsNullOrWhiteSpace(plan.Name) ||
            string.IsNullOrWhiteSpace(plan.HomeName) || string.IsNullOrWhiteSpace(plan.AwayName) ||
            plan.Outbound.Concat(plan.Inbound).Any(p => p?.RouteRef == null || !p.Enabled ||
                p.ExpectedLocoAddress != address || p.RouteRef.FromBlockId == p.RouteRef.ToBlockId))
            return "station_shuttle_invalid";

        // Every possible diversion must have a way back. A repeating service
        // must also be able to leave every home platform it can reach.
        var home = plan.Outbound.Select(p => p.RouteRef!.FromBlockId).ToHashSet();
        var away = plan.Inbound.Select(p => p.RouteRef!.FromBlockId).ToHashSet();
        if (!home.Contains(plan.StartBlockId) || home.Overlaps(away) ||
            plan.Outbound.Any(p => !away.Contains(p.RouteRef!.ToBlockId)) ||
            plan.Inbound.Any(p => away.Contains(p.RouteRef!.ToBlockId) ||
                plan.Repeat && !home.Contains(p.RouteRef.ToBlockId)))
            return "station_shuttle_no_return";
        return null;
    }

    // Reject a stale browser plan if station groups or VIA points have changed.
    internal static bool UniqueStationAssignments(JsonElement root)
    {
        if (!root.TryGetProperty("stationRoutes", out var routes) || routes.ValueKind != JsonValueKind.Array)
            return true;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var route in routes.EnumerateArray())
        {
            if (route.ValueKind != JsonValueKind.Object ||
                route.TryGetProperty("enabled", out var enabled) && enabled.ValueKind == JsonValueKind.False ||
                !route.TryGetProperty("locoId", out var locoId) || locoId.ValueKind != JsonValueKind.String ||
                string.IsNullOrWhiteSpace(locoId.GetString())) continue;
            if (!seen.Add(locoId.GetString()!)) return false;
        }
        return true;
    }

    // Re-resolve the roster ID before every departure. A stale browser must
    // never start another decoder after a change of address.
    bool AssignedLocomotive(StationShuttle plan, JsonElement route)
    {
        if (string.IsNullOrWhiteSpace(plan.LocoId) ||
            !route.TryGetProperty("locoId", out var stored) || stored.GetString() != plan.LocoId)
            return false;
        using var roster = JsonDocument.Parse(File.ReadAllText(Path.Combine(_paths.ConfigRootPath, "locos.json")));
        var address = plan.Outbound[0].ExpectedLocoAddress;
        var found = false;
        foreach (var loco in roster.RootElement.EnumerateArray())
        {
            if (loco.ValueKind != JsonValueKind.Object) continue;
            var sameId = loco.TryGetProperty("id", out var id) && id.GetString() == plan.LocoId;
            var sameAddress = loco.TryGetProperty("address", out var number) && number.GetInt32() == address;
            if (!sameId && !sameAddress) continue;
            if (found || !sameId || !sameAddress ||
                loco.TryGetProperty("active", out var active) && active.ValueKind == JsonValueKind.False) return false;
            var actions = _movement.BindEvents(route, loco);
            var monitor = plan.Outbound[0].EventMonitor;
            if (actions.Length > 0) monitor ??= new MovementEventMonitor(plan.Name, loco);
            foreach (var page in plan.Outbound.Concat(plan.Inbound))
            {
                if (page.EventsLoaded && !page.EventActions.SequenceEqual(actions))
                    throw new InvalidOperationException("station_shuttle_changed");
                page.EventActions = actions;
                page.EventMonitor = monitor;
                page.EventsLoaded = true;
            }
            found = true;
        }
        return found;
    }

    bool MatchesStations(StationShuttle plan, JsonElement root)
    {
        if (!root.TryGetProperty("stationRoutes", out var stations)) return false;
        var route = stations.EnumerateArray().FirstOrDefault(r => r.GetProperty("id").GetString() == plan.RouteId);
        if (route.ValueKind != JsonValueKind.Object ||
            route.TryGetProperty("enabled", out var enabled) && !enabled.GetBoolean() ||
            (route.TryGetProperty("repeat", out var repeat) && repeat.ValueKind == JsonValueKind.True &&
             (!route.TryGetProperty("shuttle", out var legacy) || legacy.ValueKind == JsonValueKind.True)) != plan.Repeat)
            return false;
        if (!UniqueStationAssignments(root) || !AssignedLocomotive(plan, route))
            throw new InvalidOperationException("station_assignment_changed");
        // Read the saved policy on each departure. Older templates use Auto.
        var random = route.TryGetProperty("platformSelection", out var selection) &&
            selection.ValueKind == JsonValueKind.String && selection.GetString() == "random";
        var groups = root.GetProperty("layers").EnumerateArray()
            .SelectMany(layer => layer.GetProperty("elements").EnumerateArray())
            .Where(item => item.TryGetProperty("stationId", out var id) && id.ValueKind == JsonValueKind.String)
            .ToDictionary(item => item.GetProperty("id").GetInt32(), item => item.GetProperty("stationId").GetString());
        var home = route.GetProperty("fromStationId").GetString();
        var away = route.GetProperty("toStationId").GetString();
        var vias = route.GetProperty("via").EnumerateArray().ToArray();
        // Missing returnVia means mirror the old route. [] deliberately means AUTO.
        var back = route.TryGetProperty("returnVia", out var custom) && custom.ValueKind == JsonValueKind.Array
            ? custom.EnumerateArray().ToArray() : vias.Reverse().ToArray();
        if (groups.GetValueOrDefault(plan.StartBlockId) == away)
        {
            (home, away) = (away, home);
            (vias, back) = (back, vias);
        }
        bool Matches(MovementPageModel page, string? from, string? to, IEnumerable<JsonElement> via)
        {
            var path = page.RouteRef!;
            // Bind the saved stop to this specific visit in this alternative.
            // A station VIA can resolve to a different block on each route.
            Dictionary<int, Step>? stops = null;
            if (groups.GetValueOrDefault(path.FromBlockId) != from ||
                groups.GetValueOrDefault(path.ToBlockId) != to) return false;
            var viaPlatforms = new List<(int Leg, int Block)>();
            page.EventFrom = "station:" + from;
            page.EventTo = "station:" + to;
            page.EventVias.Clear();
            var cursor = 0;
            foreach (var point in via)
            {
                var id = point.GetProperty("targetId").GetString();
                var station = point.GetProperty("type").GetString() == "station";
                var next = Array.FindIndex(path.ViaBlockIds, cursor,
                    block => station ? groups.GetValueOrDefault(block) == id : block.ToString() == id);
                if (next < 0) return false;
                page.EventVias[next] = (station ? "station:" : "block:") + id;
                if (station) viaPlatforms.Add((next, path.ViaBlockIds[next]));
                // Older behavior="stop" was only a note. Only explicit waits stop the train.
                if (point.TryGetProperty("wait", out var rawWait))
                {
                    var wait = rawWait.Deserialize<Step>(_json);
                    if (!ValidStationWait(wait)) throw new InvalidOperationException("station_shuttle_invalid");
                    wait!.BlockId = path.ViaBlockIds[next];
                    (stops ??= []).Add(next, wait);
                }
                cursor = next + 1;
            }
            page.StationViaPlatforms = viaPlatforms.ToArray();
            page.StationViaWaits = stops;
            page.StationPlatformRandom = random ? _platformRandom : null;
            return true;
        }
        return !string.IsNullOrEmpty(home) && !string.IsNullOrEmpty(away) && home != away &&
            plan.Outbound.All(p => Matches(p, home, away, vias)) &&
            plan.Inbound.All(p => Matches(p, away, home, back));
    }

    public (bool Ok, string? Error, State? State) StartStationShuttle(
        string id, StationShuttle? plan, Func<int, int, bool> certain)
    {
        if (string.IsNullOrWhiteSpace(id) || plan?.Outbound is not { Length: > 0 and <= 128 } ||
            plan.Inbound is not { Length: <= 128 })
            return (false, "station_shuttle_invalid", null);
        var address = plan.Outbound[0]?.ExpectedLocoAddress ?? 0;
        var issue = CheckStationPlan(plan, address);
        if (issue != null) return (false, issue, null);
        if (_hubState.EmergencyStop) return (false, "emergency_stop_active", null);
        if (!_hubState.TrackPower) return (false, "track_power_off", null);
        var source = _movement.TimetableSourceStatus(plan.StartBlockId);
        if (source.Skip || source.LocoAddress != address || !certain(address, plan.StartBlockId) ||
            _hubState.Locos.TryGetValue(address, out var moving) && moving.Speed != 0)
            return (false, "station_shuttle_tracking", null);
        // Only the route references are supplied by the UI. Do not copy
        // arbitrary actions or speed overrides to a repeatedly executed leg.
        MovementPageModel Page(MovementPageModel p) => new() {
            Name = plan.Name, ExpectedLocoAddress = address, RouteRef = p.RouteRef, StationCertain = certain
        };
        plan = plan with { Outbound = plan.Outbound.Select(Page).ToArray(),
            Inbound = plan.Inbound.Select(Page).ToArray() };
        var station = new StationJourney(plan, certain);
        var run = new Run {
            Definition = new Definition { Id = id, Name = plan.Name, Repeat = plan.Repeat,
                Steps = [plan.HomeWait, plan.AwayWait] },
            Prefix = "sequence-step-station-" + Guid.NewGuid().ToString("N"),
            Cancel = new CancellationTokenSource(), LocoAddress = address, Station = station
        };
        foreach (var page in plan.Outbound) page.Id = run.Prefix + "-out";
        foreach (var page in plan.Inbound) page.Id = run.Prefix + "-back";
        // Register before the expensive topology checks. Stop All or a
        // throttle stop during preflight must cancel this pending departure.
        lock (_gate)
        {
            if (_states.ContainsKey(id) || _running.ContainsKey(id) ||
                _running.Values.Any(active => active.Station is { } other &&
                    (other.Plan.RouteId == plan.RouteId || other.Plan.LocoId == plan.LocoId))) issue = "sequence_already_running";
            else if (!_movement.ReserveSequentialLocomotive(address, run.Prefix, run.Cancel.Token))
                issue = "locomotive_already_managed";
            else _running.Add(id, run);
        }
        if (issue != null)
        {
            run.Dispose();
            return (false, issue, null);
        }
        try
        {
            using var snapshot = StationSnapshot(plan);
            // Validate every alternative's topology without treating parallel
            // routes as consecutive segments for precision orientation.
            issue = _movement.CheckPrecisionRoute([], address, plan.Outbound.Concat(plan.Inbound), snapshot.RootElement);
            if (issue == null) StationOptions(run, station, snapshot.RootElement);
        }
        catch (OperationCanceledException) { issue = "movement_cancelled"; }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Station shuttle preflight failed for {Route}", plan.RouteId);
            issue = ex is InvalidOperationException ? ex.Message : "station_shuttle_changed";
        }
        if (run.Cancel.IsCancellationRequested) issue = "movement_cancelled";
        if (issue != null)
        {
            _movement.EndStationDeparture(address);
            _movement.ReleaseSequentialLocomotive(address, run.Prefix);
            lock (_gate) _running.Remove(id);
            run.Dispose();
            return (false, issue, null);
        }
        Publish(run, "waiting", 1, station.DepartureWait);
        _ = Task.Run(() => Execute(run, 0));
        return (true, null, run.State);
    }

    JsonDocument StationSnapshot(StationShuttle plan)
    {
        var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(_paths.ConfigRootPath, "layout.json")));
        try
        {
            if (!MatchesStations(plan, doc.RootElement)) throw new InvalidOperationException("station_shuttle_changed");
            return doc;
        }
        catch
        {
            doc.Dispose();
            throw;
        }
    }

    (MovementPageModel[] Candidates, int ClearCount) StationOptions(Run run, StationJourney station, JsonElement root)
    {
        var plan = station.Plan;
        var address = run.LocoAddress!.Value;
        var paths = station.Returning ? plan.Inbound : plan.Outbound;
        var next = station.Returning ? plan.Outbound : plan.Inbound;
        var options = new List<(MovementRuntime.StationAlternative Route, bool Clear, int Cost)>();
        string? failure = null;
        foreach (var page in paths.Where(p => p.RouteRef!.FromBlockId == station.Source))
        {
            run.Cancel.Token.ThrowIfCancellationRequested();
            var check = _movement.EvaluateAutoRoute(page, root, out var routePlan);
            if (routePlan == null || !check.Available && check.Reason is not ("route_block_occupied_or_reserved" or
                "route_resource_reserved" or "route_safety_sensor_not_free") && check.Reason?.StartsWith("block_closed:", StringComparison.Ordinal) != true)
            {
                failure ??= check.Reason;
                continue;
            }
            if (!station.Returning || plan.Repeat && !run.CycleEnd.IsCancellationRequested)
            {
                // Check the turn-round in this arrival's reference frame.
                string? error = "station_shuttle_no_return";
                foreach (var follow in next.Where(p => p.RouteRef!.FromBlockId == page.RouteRef!.ToBlockId))
                {
                    error = _movement.CheckPrecisionRoute([page, follow], address, layout: root);
                    if (error == null) break;
                }
                if (error != null) { failure ??= error; continue; }
            }
            options.Add((new(page, routePlan), check.Available, check.Cost));
        }
        if (options.Count == 0) throw new InvalidOperationException(failure ?? "station_shuttle_no_return");
        station.ClosedSection = _movement.CommonClosure(options.Select(item => item.Route), 0);
        var deferred = _movement.QueueStationDeparture(address, options.Select(item => item.Route).ToArray(), 0);
        bool Ready((MovementRuntime.StationAlternative Route, bool Clear, int Cost) item) =>
            item.Clear && !deferred.Contains(item.Route.Page);
        return (options.OrderByDescending(Ready).ThenBy(item => item.Cost)
            .Select(item => item.Route.Page).ToArray(), options.Count(Ready));
    }

    Timer? WatchStationEvents(Run run, StationJourney station)
    {
        if (station.Plan.Outbound[0].EventMonitor is not { } monitor) return null;
        station.Monitor = monitor;
        return WatchEvents(run, monitor);
    }

    Timer WatchEvents(Run run, MovementEventMonitor monitor)
    {
        return new Timer(_ =>
        {
            lock (_gate)
            {
                var state = run.State;
                if (state.Status is not ("running" or "waiting" or "finishing") ||
                    !_running.TryGetValue(state.SequenceId, out var owner) || owner != run ||
                    state.EventProgress == monitor.Read()) return;
                Publish(run, state.Status, state.StepIndex, state.Info, state.Error);
            }
        }, null, 100, 100);
    }

    async Task ExecuteStation(Run run, StationJourney station, CancellationToken token)
    {
        var plan = station.Plan;
        var address = run.LocoAddress!.Value;
        using var watch = WatchStationEvents(run, station);
        var actions = plan.Outbound[0].EventActions;
        _movement.WarnSkippedBindings(address, actions, station.Monitor);
        await _movement.PlayEvents(actions, address, "started", null, true, token, station.Monitor);
        var seconds = 0;
        while (true)
        {
            using var wake = station.Returning
                ? CancellationTokenSource.CreateLinkedTokenSource(token, run.FinishWake.Token)
                : CancellationTokenSource.CreateLinkedTokenSource(token, run.FinishWake.Token, run.CycleEnd.Token);
            while (!wake.IsCancellationRequested)
            {
                if (_hubState.EmergencyStop) throw new InvalidOperationException("emergency_stop_active");
                if (!_hubState.TrackPower) throw new InvalidOperationException("track_power_off");
                if (!station.Certain(address, station.Source))
                    throw new InvalidOperationException("station_shuttle_tracking");
                if (seconds > 0)
                    Publish(run, "waiting", station.Index, $"Stopped at {station.From} · waiting {seconds--} s");
                else
                {
                    using var snapshot = StationSnapshot(plan);
                    var (candidates, clearCount) = StationOptions(run, station, snapshot.RootElement);
                    if (clearCount > 0)
                    {
                        if (wake.IsCancellationRequested) break;
                        if (!station.Certain(address, station.Source))
                            throw new InvalidOperationException("station_shuttle_tracking");
                        // Draw for this section at departure, never during preflight or while queued.
                        // Keep the full set of possible diversions for the Dispatcher.
                        var page = MovementRuntime.ChooseStationRoute(candidates.Take(clearCount), path => path)!;
                        station.Target = page.SectionTarget(0);
                        run.ChildId = page.Id;
                        var result = _movement.StartTransient(page, calibrationBypass: false,
                            stationAlternatives: candidates, startCancellation: wake.Token);
                        token.ThrowIfCancellationRequested();
                        if (!result.Ok)
                        {
                            run.ChildId = null;
                            station.Target = null;
                            if (wake.IsCancellationRequested) break;
                            throw new InvalidOperationException(result.Error ?? "station_shuttle_invalid");
                        }
                        if (run.FinishRequested) _movement.FinishAtNextBlock(page.Id);
                        Publish(run, "running", station.Index, $"Running route {station.Index}/{run.Definition.Steps.Length}");
                        break;
                    }
                    var reason = station.DepartureWait;
                    if (run.State.Info != reason) Publish(run, "waiting", station.Index, reason);
                }
                try { await Task.Delay(1000, wake.Token); }
                catch (OperationCanceledException) when (!token.IsCancellationRequested) { break; }
            }
            token.ThrowIfCancellationRequested();
            if (run.ChildId == null) break;
            var arrival = await WaitForChild(run, token);
            run.ChildId = null;
            station.Source = arrival.CurrentBlockId ?? throw new InvalidOperationException("station_shuttle_tracking");
            station.Target = null;
            if (run.FinishRequested || station.Returning && (!plan.Repeat || run.CycleEnd.IsCancellationRequested))
                break;
            station.Returning = !station.Returning;
            seconds = WaitSeconds(station.Returning ? plan.AwayWait : plan.HomeWait);
        }
        token.ThrowIfCancellationRequested();
        await _movement.PlayEvents(actions, address, "finished", null, true, token, station.Monitor);
        token.ThrowIfCancellationRequested();
        Publish(run, "completed", station.Index, "Finished safely at block #" + station.Source);
    }
}
