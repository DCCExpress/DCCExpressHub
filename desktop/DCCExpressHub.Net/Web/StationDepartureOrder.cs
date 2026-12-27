namespace DCCExpressHub.Net.Web;

public sealed partial class MovementRuntime
{
    // One entry per stopped shuttle. Insertion order breaks ties without relying
    // on wall-clock time, task scheduling, the platform draw or loco address.
    sealed record StationDeparture(int Address, StationAlternative[] Routes, int FirstLeg);
    readonly List<StationDeparture> _stationDepartures = [];

    internal void EndStationDeparture(int address)
    {
        lock (_stationDepartures)
            _stationDepartures.RemoveAll(wait => wait.Address == address);
    }

    // Register after the scheduled dwell. Refresh the possible routes on each
    // retry without losing the train's place. Never hold this lock while
    // consulting the layout, Dispatcher or switch locks.
    internal HashSet<MovementPageModel> QueueStationDeparture(
        int address, StationAlternative[] routes, int firstLeg, bool onlyIfQueued = false)
    {
        var departure = new StationDeparture(address, routes, firstLeg);
        StationDeparture[] older;
        lock (_stationDepartures)
        {
            var index = _stationDepartures.FindIndex(wait => wait.Address == address);
            // A diversion or lease retry can update a pending departure, but
            // must never enqueue a train passing through an intermediate block.
            if (onlyIfQueued && (index < 0 || _stationDepartures[index].FirstLeg != firstLeg))
                return [];
            if (index < 0)
            {
                index = _stationDepartures.Count;
                _stationDepartures.Add(departure);
            }
            else _stationDepartures[index] = departure;
            if (index == 0) return [];
            older = _stationDepartures.Take(index).ToArray();
        }
        return DeferredStationRoutes(departure, older);
    }

    // Selecting a route does not reserve anything. Keep the queue entry until
    // the first actual lease, including retries, but never slow a rolling train.
    bool YieldStationDeparture(Execution execution, int firstLeg) =>
        QueueStationDeparture(execution.LocoAddress, [new(execution.Page, execution.Plan)],
            firstLeg, onlyIfQueued: true).Count != 0;

    HashSet<MovementPageModel> DeferredStationRoutes(StationDeparture departure, StationDeparture[] older)
    {
        var priority = new HashSet<uint>();
        foreach (var wait in older)
        {
            Execution? child;
            lock (_gate) child = _executions.Values.FirstOrDefault(e => e.LocoAddress == wait.Address);
            if (child != null && (child.Cancellation.IsCancellationRequested || IsHeld(child))) continue;
            foreach (var route in wait.Routes)
            {
                // Check live eligibility even if the older shuttle is asleep
                // between retries. A blocked request cannot hold up the queue.
                var first = route.Plan.Legs[wait.FirstLeg];
                if ((first.DepartWhen.Length > 0 && !ConditionsSatisfied(first.DepartWhen)) ||
                    first.TurnoutStates.Any(t => _switchMan.IsLocked(t.Address, out _)) ||
                    AutoSectionBlocker(route.Page, route.Plan, wait.FirstLeg) != null) continue;
                priority.UnionWith(StationResources(route, wait.FirstLeg));
            }
        }
        HashSet<MovementPageModel> deferred = [];
        if (priority.Count > 0)
            foreach (var route in departure.Routes)
                if (priority.Overlaps(StationResources(route, departure.FirstLeg)))
                    deferred.Add(route.Page);
        return deferred;
    }

    // Only compare the path up to the next scheduled stop. These tokens
    // express precedence, never permission to move or a future reservation.
    static IEnumerable<uint> StationResources(StationAlternative route, int firstLeg)
    {
        var end = route.Page.SectionEnd(firstLeg);
        for (var i = firstLeg; i <= end; i++)
        {
            var leg = route.Plan.Legs[i];
            yield return DispatcherRuntime.ResourceToken("block:" + leg.To.BlockId);
            foreach (var segment in leg.Resources.Where(r => r.Kind == "segment"))
                yield return DispatcherRuntime.ResourceToken("segment:" + segment.Name);
            foreach (var turnout in leg.TurnoutStates)
                yield return DispatcherRuntime.ResourceToken("turnout:" + turnout.Address);
        }
    }
}
