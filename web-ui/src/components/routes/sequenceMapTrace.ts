import type { Graph } from "@/domain/railway/graph";
import { isTurnoutElement, LayoutView } from "@/models/editor/core/LayoutView";
import { TrackTurnoutDoubleSingleElement } from "@/models/editor/elements/TrackTurnoutDoubleSingleElement";
import type { PersistedRouteTableEntry as Route } from "@/services/clientRouteGraphCache";
import { TrackElement } from "@/models/editor/core/TrackElement";

export function sequenceMapCopy(layout: LayoutView) {
  const copy = LayoutView.fromJSON(JSON.parse(JSON.stringify(layout)));
  for (const rail of copy.track.elements) {
    if (rail instanceof TrackElement) rail.neutralTrackColor = true;
  }
  return copy;
}

// The route graph retains the physical passage even when a turnout has no
// DCC address. Use the adjoining sections solely to draw that passage.
export function createSequenceMapTrace(layout: LayoutView, graph?: Pick<Graph, "nodes">) {
  const trace = layout.createPathTracer();
  const cell = (p: { x: number; y: number }) => p.x + "," + p.y;
  const elements = new Map(layout.track.elements.map(t => [t.id, t]));
  const sectionCells = new Map(graph?.nodes.map(node => {
    const cells = new Set<string>();
    for (const id of node.elementIds) {
      const rail = elements.get(id);
      if (rail) cells.add(cell(rail));
    }
    return [node.name, cells] as const;
  }));

  return (route: Route) => {
    const branches = new Map<number, boolean>();
    for (const edge of route.edgePath) {
      const path = edge.turnoutPath;
      for (const [i, passage] of path.entries()) {
        const rail = elements.get(passage.elementId);
        if (!isTurnoutElement(rail) || rail.turnoutAddress > 0) continue;
        const before = path[i - 1], after = path[i + 1];
        const from = before && elements.get(before.elementId);
        const to = after && elements.get(after.elementId);
        const connects = (a: string, b: string) => Boolean(
          (before ? from && cell(from) === a : sectionCells.get(edge.from)?.has(a)) &&
          (after ? to && cell(to) === b : sectionCells.get(edge.to)?.has(b)));
        const matches = (closed: boolean) => {
          if (rail instanceof TrackTurnoutDoubleSingleElement) {
            return rail.getActiveConnectionPairs(closed).some(([a, b]) =>
              connects(cell(a), cell(b)) || connects(cell(b), cell(a)));
          }
          const c = rail.getConnections();
          const a = cell(c.entry), b = cell(closed ? c.straight : c.div);
          return connects(a, b) || connects(b, a);
        };
        const straight = matches(true);
        if (straight === matches(false) || (branches.has(rail.id) && branches.get(rail.id) !== straight)) return [];
        branches.set(rail.id, straight);
      }
    }
    return trace(route.blockPath.map(b => b.id),
      new Map(route.turnoutStates.map(t => [t.address, t.closed])), true, branches);
  };
}
