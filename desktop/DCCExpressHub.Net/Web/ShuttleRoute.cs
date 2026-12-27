using System.Text.Json;

namespace DCCExpressHub.Net.Web;

// An inverse must retrace the same track, including every turnout crossing.
// Route IDs are direction-specific, so resolve the return ID independently.
internal static class ShuttleRoute
{
    static IEnumerable<JsonElement> Items(JsonElement item, string key) =>
        item.TryGetProperty(key, out var value) ? value.EnumerateArray() : [];

    static IEnumerable<(int, bool)> States(JsonElement item) =>
        Items(item, "turnoutStates").Select(s =>
            (s.GetProperty("address").GetInt32(), s.GetProperty("closed").GetBoolean())).Order();

    static bool SameTrack(JsonElement a, JsonElement b, bool reverse)
    {
        if (a.GetProperty("from").GetString() != b.GetProperty(reverse ? "to" : "from").GetString() ||
            a.GetProperty("to").GetString() != b.GetProperty(reverse ? "from" : "to").GetString() ||
            !States(a).SequenceEqual(States(b))) return false;
        var outward = Items(a, "turnoutPath").ToArray();
        if (reverse) Array.Reverse(outward);
        var back = Items(b, "turnoutPath").ToArray();
        return outward.Length == back.Length && outward.Zip(back).All(pair =>
            pair.First.GetProperty("elementId").GetInt32() == pair.Second.GetProperty("elementId").GetInt32() &&
            States(pair.First).SequenceEqual(States(pair.Second)));
    }

    static bool ValidReferences(JsonElement route, List<string> directions)
    {
        var edges = Items(route, "edgePath");
        if (!edges.Any(e => e.TryGetProperty("referenceDirections", out _))) return true;
        return route.TryGetProperty("arrivalDirection", out var arrival) &&
            arrival.GetString() == directions[^1] && edges.All(e =>
                !e.TryGetProperty("referenceDirections", out var local) ||
                local.GetProperty("departure").GetString() == e.GetProperty("locoDirection").GetString());
    }

    static bool IsInverse(JsonElement route, JsonElement candidate)
    {
        var edges = Items(route, "edgePath").Reverse().ToArray();
        var back = Items(candidate, "edgePath").ToArray();
        if (edges.Length == 0 || edges.Length != back.Length ||
            !edges.Zip(back).All(pair => SameTrack(pair.First, pair.Second, reverse: true)) ||
            !States(route).SequenceEqual(States(candidate))) return false;
        var nodes = Items(route, "nodes").Select(n => n.GetString()).Reverse().ToArray();
        if (nodes.Length != edges.Length + 1 ||
            !nodes.SequenceEqual(Items(candidate, "nodes").Select(n => n.GetString()))) return false;
        var blocks = Items(route, "blockPath").Reverse().Select(b =>
            (b.GetProperty("id").GetInt32(), edges.Length - b.GetProperty("nodeIndex").GetInt32()));
        if (!blocks.SequenceEqual(Items(candidate, "blockPath").Select(b =>
            (b.GetProperty("id").GetInt32(), b.GetProperty("nodeIndex").GetInt32())))) return false;

        // A reference flip changes the local direction at arrival. Compare
        // opposite local directions at every node, not only the two ends.
        var directions = SequentialMovementRuntime.NodeDirections(route);
        var reverse = SequentialMovementRuntime.NodeDirections(candidate);
        return directions != null && reverse != null &&
            ValidReferences(route, directions) && ValidReferences(candidate, reverse) &&
            directions.AsEnumerable().Reverse().Zip(reverse).All(d => d.First != d.Second);
    }

    // A current-block start at a Pass point needs its own variant ID. Only
    // accept a saved suffix of this exact path, including the local reference.
    public static MovementRouteRefModel Suffix(JsonElement table, MovementRouteRefModel reference, int blockId)
    {
        var route = MovementPlanBuilder.SelectRoute(new() { RouteRef = reference }, table);
        var blocks = Items(route, "blockPath").SkipWhile(b => b.GetProperty("id").GetInt32() != blockId).ToArray();
        var offset = blocks.First().GetProperty("nodeIndex").GetInt32();
        var ids = blocks.Select(b => (b.GetProperty("id").GetInt32(), b.GetProperty("nodeIndex").GetInt32() - offset));
        var edges = Items(route, "edgePath").Skip(offset).ToArray();
        var nodes = Items(route, "nodes").Skip(offset).Select(n => n.GetString());
        var directions = (SequentialMovementRuntime.NodeDirections(route) ??
            throw new InvalidOperationException("Invalid shuttle directions")).Skip(offset);
        var suffix = table.EnumerateArray().Single(candidate =>
            candidate.GetProperty("fromBlockId").GetInt32() == blockId &&
            candidate.GetProperty("toBlockId").GetInt32() == reference.ToBlockId &&
            ids.SequenceEqual(Items(candidate, "blockPath").Select(b =>
                (b.GetProperty("id").GetInt32(), b.GetProperty("nodeIndex").GetInt32()))) &&
            nodes.SequenceEqual(Items(candidate, "nodes").Select(n => n.GetString())) &&
            SequentialMovementRuntime.NodeDirections(candidate) is { } local &&
            directions.SequenceEqual(local) && ValidReferences(candidate, local) &&
            edges.Zip(Items(candidate, "edgePath")).All(pair => SameTrack(pair.First, pair.Second, reverse: false)));
        var result = MovementPlanBuilder.RouteRefFromRoute(suffix);
        MovementPlanBuilder.SelectRoute(new() { RouteRef = result }, table);
        return result;
    }

    public static (MovementRouteRefModel Route, Dictionary<int, string> Directions) Resolve(
        JsonElement table, MovementRouteRefModel reference)
    {
        var route = MovementPlanBuilder.SelectRoute(new() { RouteRef = reference }, table);
        var inverse = table.EnumerateArray().Single(candidate =>
            candidate.GetProperty("fromBlockId").GetInt32() == reference.ToBlockId &&
            candidate.GetProperty("toBlockId").GetInt32() == reference.FromBlockId &&
            IsInverse(route, candidate));
        var back = MovementPlanBuilder.RouteRefFromRoute(inverse);
        // Also reject legacy references that Movement would resolve ambiguously.
        MovementPlanBuilder.SelectRoute(new() { RouteRef = back }, table);
        return (back, SequentialMovementRuntime.BlockDirections(inverse) ??
            throw new InvalidOperationException("Invalid return block directions"));
    }
}
