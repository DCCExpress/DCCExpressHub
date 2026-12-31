using System.Text.Json;
using System.Security.Cryptography;

namespace DCCExpressHub.Net.Web;

public sealed partial class MovementRuntime
{
    sealed record MapRoute(MovementPageModel Page, MovementPlanModel Plan, int[] Markers)
    {
        public int From => Page.RouteRef!.FromBlockId;
        public int To => Page.RouteRef!.ToBlockId;
        public bool Opposite(MapRoute other) => From == other.To && To == other.From &&
            (Plan.Legs[^1].ArrivalReferenceDirection ?? Plan.Direction) != other.Plan.Direction &&
            Plan.RouteNodes.SequenceEqual(other.Plan.RouteNodes.Reverse()) &&
            Plan.Legs[0].TurnoutStates.OrderBy(t => t.Address)
                .SequenceEqual(other.Plan.Legs[0].TurnoutStates.OrderBy(t => t.Address));
    }

    sealed record MapTour(SurveyMap Report, List<MapRoute> Routes, TrainTrackingRuntime Tracking);
    static string MapId(int address) => $"quick-route-loco-{address}-map";
    static string MapHash(object data) =>
        Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(data)));

    string LayoutKey(JsonElement root) =>
        MapHash(new { topology = root.GetProperty("routeTopology"), reed = _layout.ReedDetectionMode });

    MapTour PlanSurveyMap(int address, int start, TrainTrackingRuntime tracking)
    {
        if (start <= 0 || !tracking.IsCertainAt(address, start) || Block(start) is not {} source || source.LocoAddress != address)
            throw new InvalidOperationException("survey_position");
        var step = PrecisionStopPlanner.Cruise(_env, address, out var id);
        var profiles = SurveyProfiles(address).Where(s => s.SpeedStep == step &&
            double.IsFinite(s.Mean) && s.Mean > 0).ToArray();
        if (string.IsNullOrWhiteSpace(id) || step <= 0 ||
            profiles.SingleOrDefault(p => p.Forward) is not {} forward ||
            profiles.SingleOrDefault(p => !p.Forward) is not {} reverse)
            throw new InvalidOperationException("map_profiles");

        using var snapshot = _planBuilder.LoadPlanSnapshot();
        var root = snapshot.RootElement;
        var key = LayoutKey(root);
        var saved = SurveyMapStore.Read(_env, key, id, step);
        var leases = _dispatcher.Snapshot();
        var candidates = new List<MapRoute>();
        int count = 0;
        // Visit adjacent blocks. Longer routes are composed from these stops,
        // never treating an intermediate occupied block as a pass-through.
        foreach (var route in root.GetProperty("routeTopology").GetProperty("routeTable").EnumerateArray())
        {
            if (!route.TryGetProperty("blockPath", out var path) || path.GetArrayLength() != 2) continue;
            count++;
            try
            {
                var page = new MovementPageModel { Id = MapId(address), Name = $"Survey #{address}",
                    ExpectedLocoAddress = address, Speed = step, RouteRef = MovementPlanBuilder.RouteRefFromRoute(route) };
                if (page.RouteRef.FromBlockId == page.RouteRef.ToBlockId) continue;
                var plan = _planBuilder.Build(page, root);
                if (plan.Legs.Length != 1 || plan.Blocks.Length != 2 || ClosedBlock(plan) != null ||
                    plan.Resources.Any(r => r.Detectors.Length > 1) ||
                    plan.Blocks.Any(b => b.BlockId is not int bid || Block(bid) is not {} live ||
                        b.SensorAddress is not (> 0 and <= 65535) || b.SensorAddress != live.SensorAddress ||
                        live.TargetOnly || live.TargetLocoAddress > 0 ||
                        (bid != start && (live.Occupied || live.LocoAddress > 0 || live.TrailingLoco != 0)) ||
                        (!_layout.ReedDetectionMode &&
                         (!_layout.TryGetSensorState(live.SensorAddress, out var occupied) || occupied != (bid == start)))))
                    continue;
                var sections = TrackSurvey.Sections(plan);
                if (sections.Count < 2 || sections.Distinct().Count() != sections.Count ||
                    sections.Skip(1).SkipLast(1).Contains(source.SensorAddress) ||
                    sections[^1] != plan.Blocks[^1].SensorAddress ||
                    !SafetyFree(sections.Skip(1).Where(a => a != source.SensorAddress).Select(a => (ushort)a)))
                    continue;
                var resources = StationResources(new(page, plan), 0).ToHashSet();
                if (_dispatcher.StationSectionBusy(address, resources) ||
                    leases.Any(l => l.ToBlockId == page.RouteRef.ToBlockId || l.ResourceTokens.Any(resources.Contains)))
                    continue;
                candidates.Add(new(page, plan, sections.Skip(1).ToArray()));
            }
            catch (InvalidOperationException) { /* Stale or incomplete topology. */ }
        }

        // A depth-first tour consumes each physical link once in each direction.
        // Retracing the same link restores orientation even on a reversing loop.
        var routes = new List<MapRoute>();
        var paths = new List<SurveyPath>();
        var used = new HashSet<MapRoute>();
        var bySource = candidates.ToLookup(c => c.From);
        var precision = _layout.PrecisionEnabled ? new PrecisionStopPlanner(_env) : null;
        string? blocked = null;
        void Add(MapRoute route, bool direction)
        {
            var spans = route.Markers.Zip(route.Markers.Skip(1), (a,b) => new SurveySpan(a,b)).ToArray();
            var point = new SurveyPath(route.From,route.To,route.Plan.DescribeRoute(),route.Plan.RouteNodes,
                route.Page.RouteRef!.VariantId ?? "", direction, spans);
            if (saved != null &&
                saved.Paths.FirstOrDefault(p => SurveyMapStore.SameRoute(p, point)) is { } old)
                foreach (var (i,span) in spans.Index())
                    spans[i] = span with { PreviousMm = old.Spans.FirstOrDefault(s =>
                        s.First == span.First && s.Second == span.Second)?.Mm };
            routes.Add(route);
            paths.Add(point);
        }
        void Visit(int block, bool reversed)
        {
            foreach (var route in bySource[block])
            {
                if (used.Contains(route)) continue;
                var back = bySource[route.To].FirstOrDefault(b => !used.Contains(b) &&
                    route.Opposite(b) && b.Opposite(route));
                if (back == null) continue;
                var direction = (route.Plan.Direction == "forward") ^ reversed;
                var next = ResolveArrivalOrientation(direction, reversed, route.Plan.Legs[0].ArrivalReferenceDirection);
                if (((back.Plan.Direction == "forward") ^ next) == direction ||
                    ResolveArrivalOrientation(!direction, next, back.Plan.Legs[0].ArrivalReferenceDirection) != reversed)
                    continue;
                if (precision != null && (precision.Plan(route.Plan, address, direction, step).Error ??
                        precision.Plan(back.Plan, address, !direction, step).Error) is string issue)
                {
                    blocked ??= issue;
                    continue;
                }
                if (used.Count >= 256) throw new InvalidOperationException("map_limit");
                used.Add(route);
                used.Add(back);
                Add(route, direction);
                Visit(route.To, next);
                Add(back, !direction);
            }
        }
        Visit(start, _hubState.IsLocoOrientationReversed(address));
        if (!paths.Any(p => p.Spans.Length != 0))
            throw new InvalidOperationException(blocked ?? "map_empty");
        var token = MapHash(new { key, address, profiles, paths, precision = precision != null });
        return new(new(token,key,address,id,step,forward.Mean,reverse.Mean,paths.ToArray(),count-paths.Count),
            routes,tracking);
    }

    public SurveyMap[] SavedMaps() => SurveyMapStore.ListSaved(_env);

    public SurveyMap PreviewMap(int address, int start, TrainTrackingRuntime tracking) =>
        PlanSurveyMap(address, start, tracking).Report;

    public (bool Ok, string? Error) StartMap(int address, int start, TrainTrackingRuntime tracking, string token)
    {
        var tour = PlanSurveyMap(address, start, tracking);
        if (token != tour.Report.Token) return (false, "map_changed");
        tour = tour with { Report = tour.Report with { Token = Guid.NewGuid().ToString("N") } };
        return StartSavedPage(tour.Routes[0].Page, false, tour: tour);
    }

    public void SaveMap(int address, string token)
    {
        var state = GetState(MapId(address));
        if (state.Status != "idle" || state.Map is not { Finished: true } map || token != map.Token)
            throw new InvalidOperationException("map_incomplete");
        using var snapshot = _planBuilder.LoadPlanSnapshot();
        if (map.Layout != LayoutKey(snapshot.RootElement) ||
            PrecisionStopPlanner.Cruise(_env, address, out var id) != map.SpeedStep || map.LocoId != id)
            throw new InvalidOperationException("map_changed");
        SurveyMapStore.Save(_env, map);
    }

    async Task RunMap(Execution execution, MapTour tour)
    {
        var token = execution.Cancellation.Token;
        var report = tour.Report;
        var address = execution.LocoAddress;
        for (var i = 0; i < tour.Routes.Count; i++)
        {
            var route = tour.Routes[i];
            var path = report.Paths[i];
            if (i > 0) await Task.Delay(3000, token);
            token.ThrowIfCancellationRequested();
            if (execution.FinishAtNextBlock) break;
            if (!_hubState.TrackPower || _hubState.EmergencyStop || execution.EmergencyAbort ||
                (_commandCenter.EmergencyPauseStateKnown && _commandCenter.EmergencyPaused) ||
                execution.SafetyError != null || IsHeld(execution) || _exclusiveGate.CalibrationActive ||
                (_hubState.Locos.TryGetValue(address, out var live) && live.Speed != 0) ||
                execution.CurrentBlockId != route.From || Block(route.From)?.LocoAddress != address ||
                !tour.Tracking.IsCertainAt(address, route.From) ||
                _hubState.ToDecoderForward(address,route.Plan.Direction == "forward") != path.Forward ||
                (!_layout.ReedDetectionMode &&
                    (!_layout.TryGetSensorState((ushort)route.Plan.Blocks[0].SensorAddress!.Value, out var on) ||
                     !on || FindUnknownOccupiedBlock() != null)))
                throw new InvalidOperationException("survey_position");

            using (var snapshot = _planBuilder.LoadPlanSnapshot())
            {
                if (LayoutKey(snapshot.RootElement) != report.Layout ||
                    PrecisionStopPlanner.Cruise(_env, address, out var id) != report.SpeedStep || id != report.LocoId)
                    throw new InvalidOperationException("map_changed");
                // Rebuild using current block settings. The Dispatcher acquires
                // the actual lease inside RunPass; the preview reserves nothing.
                execution.Plan = _planBuilder.Build(route.Page, snapshot.RootElement);
            }
            var plan = execution.Plan;
            if (AutoSectionBlocker(route.Page, plan, 0) != null ||
                _dispatcher.StationSectionBusy(address, StationResources(new(route.Page,plan), 0).ToHashSet()) ||
                !TrackSurvey.Sections(plan).Skip(1).SequenceEqual(route.Markers) ||
                route.Markers.Any(a => _layout.TryGetSensorState((ushort)a, out var value) ? value : !_layout.ReedDetectionMode))
                throw new InvalidOperationException("map_changed");
            if (execution.Precision)
            {
                var stop = new PrecisionStopPlanner(_env).Plan(plan,address,path.Forward,report.SpeedStep);
                if (stop.Error != null) throw new InvalidOperationException(stop.Error);
                execution.Holds.Clear();
                execution.RegisterPrecisionPlan(plan, stop.Holds!);
            }
            execution.Page = route.Page;
            execution.Forward = path.Forward;
            execution.MotionStartedPublished = execution.PrecisionStopped = false;
            execution.AfterArrivedBlocks.Clear();
            execution.ResourceLeaves.Clear();
            execution.ResourceLeaveFired.Clear();
            execution.TargetBlockId = null;
            var clock = new SurveyClock(route.Markers, report.SpeedStep);
            execution.MapClock = clock;
            Publish(execution, execution.State with {
                Map = report with { Turning = false }, Direction = plan.Direction,
                PlannedLegs = MovementDisplayLeg.FromPlan(plan), RouteDescription = path.Name,
                TargetBlockId = null, CurrentResourceKey = null, ActiveRouteResourceKey = null, Info = null
            });
            token.ThrowIfCancellationRequested();
            _layout.SurveyEntry += clock.Entry;
            try { await RunPass(execution); }
            finally { _layout.SurveyEntry -= clock.Entry; execution.MapClock = null; }
            token.ThrowIfCancellationRequested();
            if (execution.FinishAtNextBlock) break;
            if (execution.CurrentBlockId != route.To || Block(route.To)?.LocoAddress != address)
                throw new InvalidOperationException("survey_position");
            var spans = clock.Finish(path.Spans, path.Forward ? report.ForwardSpeed : report.ReverseSpeed);
            var results = report.Paths.ToArray();
            results[i] = path with { Spans = spans };
            report = report with { Paths = results, Done = i+1, Turning = i+1 < results.Length };
            ReleaseAllPreparedLegs(execution);
            Publish(execution, execution.State with {
                Map = report, DesiredSpeed = 0, Moving = false, TargetBlockId = null, Info = null
            });
        }
        token.ThrowIfCancellationRequested();
        if (report.Done == report.Paths.Length)
            Publish(execution, execution.State with { Map = report with { Finished = true } });
    }
}
