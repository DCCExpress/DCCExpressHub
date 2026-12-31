namespace DCCExpressHub.Net.Web;

public sealed partial class MovementRuntime
{
    sealed record SurveyReturn(MovementPageModel Page, MovementPlanModel Plan, SurveyReference Pair);

    internal (Dictionary<int,int> Sensors, Dictionary<int,int> Markers) SurveySensors(MovementPageModel page)
    {
        var plan = _planBuilder.Build(page);
        return (TrackSurvey.Sensors(plan), TrackSurvey.ReverseMarkers(plan, _layout.ReedDetectionMode));
    }

    string? SurveyIssue(SurveyReference pair, MovementPlanModel plan)
    {
        if (!TrackSurvey.Fits(pair, plan)) return "survey_pair";
        foreach (var address in new[] { pair.First, pair.Second })
            if (_layout.TryGetSensorState(address, out var on) && on) return "survey_occupied:" + address;
        return null;
    }

    SurveyReturn PrepareSurveyReturn(MovementPageModel page, MovementPlanModel outbound, SurveyReference pair)
    {
        var markers = TrackSurvey.ReverseMarkers(outbound, _layout.ReedDetectionMode);
        if (!markers.TryGetValue(pair.Second, out var first) || !markers.TryGetValue(pair.First, out var second))
            throw new InvalidOperationException("survey_markers");
        var inbound = pair with { First = (ushort)first, Second = (ushort)second };
        using var snapshot = _planBuilder.LoadPlanSnapshot();
        var root = snapshot.RootElement;
        var routes = root.GetProperty("routeTopology").GetProperty("routeTable").EnumerateArray();
        var reversed = outbound.RouteNodes.Reverse().ToArray();
        var arrival = outbound.Legs[^1].ArrivalReferenceDirection ?? outbound.Direction;
        foreach (var route in routes)
        {
            if (!route.TryGetProperty("nodes", out var nodes) ||
                !nodes.EnumerateArray().Select(n => n.GetString()).SequenceEqual(reversed)) continue;
            var back = new MovementPageModel {
                Id = page.Id, Name = page.Name, Speed = page.Speed, ExpectedLocoAddress = page.ExpectedLocoAddress,
                RouteRef = MovementPlanBuilder.RouteRefFromRoute(route)
            };
            if (back.RouteRef.FromBlockId != outbound.Blocks[^1].BlockId ||
                back.RouteRef.ToBlockId != outbound.Blocks[0].BlockId ||
                back.RouteRef.Direction == arrival) continue;
            var plan = _planBuilder.Build(back, root);
            if (!plan.Blocks.Select(b => b.BlockId).SequenceEqual(outbound.Blocks.Reverse().Select(b => b.BlockId)) ||
                !plan.RouteNodes.SequenceEqual(reversed) ||
                !plan.Legs.Reverse().Zip(outbound.Legs).All(p =>
                    p.First.TurnoutStates.OrderBy(t => t.Address).SequenceEqual(p.Second.TurnoutStates.OrderBy(t => t.Address))))
                continue;
            if (!TrackSurvey.Fits(inbound, plan)) throw new InvalidOperationException("survey_markers");
            return new(back, plan, inbound);
        }
        throw new InvalidOperationException("survey_reverse");
    }

    public SurveySpeedProfile[] SurveyProfiles(int address)
    {
        PrecisionStopPlanner.Cruise(_env, address, out var id);
        return string.IsNullOrWhiteSpace(id) ? [] : SurveySpeedStore.ForLocomotive(_env, id);
    }

    // One execution owns the locomotive and cancellation token across all passes.
    // Each pass goes through normal Dispatcher acquisition and final stopping.
    async Task<SurveyReading?> RunPasses(Execution execution)
    {
        if (execution.Tour is { } tour)
        {
            await RunMap(execution, tour);
            return null;
        }
        var survey = execution.Survey;
        var outbound = execution.Page;
        var outboundForward = execution.Forward;
        var plan = execution.Plan;
        var token = execution.Cancellation.Token;
        while (true)
        {
            token.ThrowIfCancellationRequested();
            if (survey != null) _layout.SurveyEntry += survey.OnEntry;
            try { await RunPass(execution); }
            finally { if (survey != null) _layout.SurveyEntry -= survey.OnEntry; }
            if (survey == null) return null;
            token.ThrowIfCancellationRequested();
            var reading = survey.CompletePass() with { OutboundForward = outboundForward };
            if (reading.MmPerSecond == null || execution.FinishAtNextBlock || execution.EmergencyAbort)
                return reading;
            if (reading.Complete)
            {
                try
                {
                    SurveySpeedStore.Save(_env, execution.SurveyLocoId ?? "", execution.LocoAddress, reading, token);
                    return reading with { SaveStatus = "saved" };
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex)
                {
                    _log.LogWarning(ex, "Survey save failed for locomotive {Address}", execution.LocoAddress);
                    return reading with { SaveStatus = "failed" };
                }
            }
            if (survey.Pass >= survey.Total && !reading.RetryPending)
                return reading with { SaveStatus = "unstable" };

            ReleaseAllPreparedLegs(execution);
            Publish(execution, execution.State with {
                Survey = reading with { Turning = true }, DesiredSpeed = 0, Moving = false,
                TargetBlockId = null, CurrentResourceKey = null, ActiveRouteResourceKey = null, Info = null
            });
            await Task.Delay(3000, token);
            token.ThrowIfCancellationRequested();
            if (execution.FinishAtNextBlock) return reading;
            var back = execution.ReturnSurvey!;
            var returning = survey.Pass % 2 == 1;
            var nextPlan = returning ? back.Plan : plan;
            var nextPair = returning ? back.Pair : reading.Reference;
            var source = nextPlan.Blocks[0];
            if (!_hubState.TrackPower || _hubState.EmergencyStop ||
                (_commandCenter.EmergencyPauseStateKnown && _commandCenter.EmergencyPaused) || execution.EmergencyAbort || execution.SafetyError != null ||
                IsHeld(execution) || _exclusiveGate.CalibrationActive ||
                !_hubState.Locos.TryGetValue(execution.LocoAddress, out var loco) || loco.Speed != 0 ||
                source.BlockId is not int id || execution.CurrentBlockId != id ||
                Block(id)?.LocoAddress != execution.LocoAddress || nextPair.ConfirmBlock?.Invoke(id) == false ||
                (!_layout.ReedDetectionMode && (source.SensorAddress is not int addr ||
                    !_layout.TryGetSensorState((ushort)addr, out var occupied) || !occupied || FindUnknownOccupiedBlock() != null)))
                throw new InvalidOperationException("survey_position");
            if (ClosedBlock(nextPlan) is string closure) throw new InvalidOperationException(closure);
            if (SurveyIssue(nextPair, nextPlan) is string issue) throw new InvalidOperationException(issue);

            token.ThrowIfCancellationRequested();
            var nextForward = _hubState.ToDecoderForward(execution.LocoAddress, nextPlan.Direction == "forward");
            if (nextForward != (returning ? !outboundForward : outboundForward))
                throw new InvalidOperationException("survey_position");
            survey.Next(nextPair);
            execution.Page = returning ? back.Page : outbound;
            execution.Plan = nextPlan;
            execution.Forward = nextForward;
            execution.MotionStartedPublished = execution.PrecisionStopped = false;
            execution.AfterArrivedBlocks.Clear();
            execution.ResourceLeaves.Clear();
            execution.ResourceLeaveFired.Clear();
            execution.TargetBlockId = null;
            Publish(execution, execution.State with {
                Direction = nextPlan.Direction, RouteDescription = nextPlan.DescribeRoute(),
                PlannedLegs = MovementDisplayLeg.FromPlan(nextPlan), Survey = reading with { Pass = survey.Pass }
            });
        }
    }
}
