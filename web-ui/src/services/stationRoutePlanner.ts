import type { LayoutView } from "@/models/editor/core/LayoutView";
import { BlockElement } from "@/models/editor/elements/BlockElement";
import { currentRouteTable, type PersistedRouteTableEntry } from "@/services/clientRouteGraphCache";
import { stationStartOptions } from "./stationShuttlePlan";
import type { StationRouteDefinition, StationRouteVia } from "@/domain/layout/stationRoutes";

export type StationRoutePlan = {
  direction: "forward" | "reverse";
  blockIds: number[];
  blockNames: string[];
};

/**
 * Preview the same COMPLETE, direction-aware routeTable entries that the
 * Movement Engine can actually execute. A graph reachability check between
 * isolated waypoints is insufficient: it can join incompatible directions
 * and omit intermediate blocks (e.g. falsely preview C3 -> B1 -> A3).
 */
export function previewStationRoute(
  layout: LayoutView,
  route: StationRouteDefinition,
  limit = 24,
  table = currentRouteTable(layout),
  check: (candidate: PersistedRouteTableEntry) => string | undefined = () => undefined,
): StationRoutePlan[] {
  if (!table.length) return [];

  const blocks = layout.blocks.elements.filter((b): b is BlockElement => b instanceof BlockElement);
  const stationIds = (id: string) => new Set(blocks.filter(b => b.stationId === id).map(b => b.id));
  const plans: StationRoutePlan[] = [];
  const seen = new Set<string>();

  const add = (candidate: PersistedRouteTableEntry, direction: StationRoutePlan["direction"]) => {
    if (plans.length >= limit) return;
    const ids = candidate.blockPath.map(b => b.id);
    const key = direction + ":" + ids.join(",");
    if (seen.has(key)) return;
    seen.add(key);
    plans.push({ direction, blockIds: ids, blockNames: candidate.blockPath.map(b => b.name) });
  };
  for (const reverse of [false, true]) {
    const { outbound, inbound } = stationStartOptions(route, reverse, stationIds, table, check);
    // Interleave to keep both directions visible in a short preview.
    for (let i = 0; i < Math.max(outbound.length, inbound.length); i++) {
      if (outbound[i]) add(outbound[i]!, reverse ? "reverse" : "forward");
      if (inbound[i]) add(inbound[i]!, reverse ? "forward" : "reverse");
      if (plans.length >= limit) return plans;
    }
  }
  return plans;
}

type ViaOptions = Record<StationRouteVia["type"], Set<string>>;

/** Evaluate a proposed change as a whole round trip. Empty editor rows do
 * not constrain other choices, but still prevent saving an incomplete task. */
export function stationEditorChoices(
  route: StationRouteDefinition,
  blocks: Pick<BlockElement, "id" | "stationId">[],
  table: PersistedRouteTableEntry[],
  check: (candidate: PersistedRouteTableEntry) => string | undefined,
) {
  const groups = new Map<string, Set<number>>();
  const stationOf = new Map<number, string>();
  for (const { id, stationId } of blocks) {
    if (!stationId) continue;
    stationOf.set(id, stationId);
    if (!groups.has(stationId)) groups.set(stationId, new Set());
    groups.get(stationId)!.add(id);
  }
  const stationBlocks = (id: string) => groups.get(id) ?? new Set<number>();
  const from = route.fromStationId;
  // Only inspect pairs touching this station. Check wiring once per route,
  // even when comparing many possible VIA blocks on the same pair.
  const pairs = new Map<string, PersistedRouteTableEntry[]>();
  for (const path of table) {
    const a = stationOf.get(path.fromBlockId);
    const b = stationOf.get(path.toBlockId);
    const other = a === from ? b : b === from ? a : undefined;
    if (!other || other === from || check(path)) continue;
    if (!pairs.has(other)) pairs.set(other, []);
    pairs.get(other)!.push(path);
  }

  const fits = (proposal: StationRouteDefinition) => {
    const paths = pairs.get(proposal.toStationId);
    if (!paths) return false;
    const validPoint = (v: StationRouteVia) => v.type !== "station" ||
      (v.targetId !== from && v.targetId !== proposal.toStationId);
    const via = proposal.via.filter(v => v.targetId);
    const returnVia = proposal.returnVia?.filter(v => v.targetId);
    if (!via.every(validPoint) || (returnVia && !returnVia.every(validPoint))) return false;
    // Keep an absent returnVia mirrored and an explicit [] independent.
    const draft = { ...proposal, via, returnVia };
    return [false, true].some(reverse =>
      stationStartOptions(draft, reverse, stationBlocks, paths, () => undefined).outbound.length > 0);
  };
  const destinations = new Set([...pairs.keys()].filter(toStationId => fits({ ...route, toStationId })));

  const rows = (back: boolean, points: StationRouteVia[]) => {
    const pool: ViaOptions = { block: new Set(), station: new Set() };
    for (const path of pairs.get(route.toStationId) ?? []) {
      if (stationOf.get(path.fromBlockId) !== (back ? route.toStationId : from)) continue;
      for (const { id } of path.blockPath.slice(1, -1)) {
        pool.block.add(String(id));
        const station = stationOf.get(id);
        if (station) pool.station.add(station);
      }
    }
    // The extra row is the next Add waypoint action. Replacing a point
    // must keep every other visit, its order, and the opposite leg intact.
    return Array.from({ length: points.length + 1 }, (_, index) => {
      const options: ViaOptions = { block: new Set(), station: new Set() };
      for (const type of ["block", "station"] as const) {
        for (const targetId of pool[type]) {
          const next = points.slice();
          next[index] = { type, targetId, behavior: "pass" };
          if (fits(back ? { ...route, returnVia: next } : { ...route, via: next }))
            options[type].add(targetId);
        }
      }
      return options;
    });
  };
  return {
    destinations,
    outbound: rows(false, route.via),
    inbound: route.returnVia ? rows(true, route.returnVia) : [],
  };
}
