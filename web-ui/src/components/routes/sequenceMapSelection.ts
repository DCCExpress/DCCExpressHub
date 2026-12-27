import type { SequentialMovementDefinition as Sequence } from "@/domain/movement";
import type { PersistedRouteTableEntry as Route } from "@/services/clientRouteGraphCache";
import { hasUniqueReference, routeSegment } from "./sequentialRouteSelection";
import { removeLast, selectLeg, sequenceStep } from "./sequenceRouteRows";

// A map click chooses an endpoint, never an arbitrary physical variant.
// Group before checking references so large route tables need no all-pairs scan.
export function mapRouteChoices(table: Route[], from?: number) {
  const groups = new Map<number, Route[]>();
  const result = new Map<number, Route[]>();
  for (const route of table) {
    if (route.fromBlockId === route.toBlockId ||
        (from !== undefined && route.fromBlockId !== from)) continue;
    const id = from === undefined ? route.fromBlockId : route.toBlockId;
    const group = groups.get(id) ?? [];
    group.push(route);
    groups.set(id, group);
  }
  for (const [id, group] of groups) {
    const choices = group.filter(r => r.locoDirection !== "unknown" &&
      r.blockPath[0]?.id === r.fromBlockId && r.blockPath.at(-1)?.id === r.toBlockId &&
      hasUniqueReference(group, r));
    if (choices.length) result.set(id, choices);
  }
  return result;
}

export function appendMapVisit(draft: Sequence, route: Route): Sequence {
  if (route.locoDirection === "unknown" || draft.repeat || draft.steps.length >= 64) return draft;
  if (!draft.steps.length) {
    // The first leg will set the actual departure direction when selected.
    return { ...draft, steps: [sequenceStep(route.fromBlockId, route.locoDirection)] };
  }
  if (draft.steps.at(-1)?.blockId !== route.fromBlockId) return draft;
  return selectLeg(draft, routeSegment(route, draft.steps.length, route.locoDirection).routeRef, false);
}

export function undoMapVisit(draft: Sequence): Sequence {
  const shortened = removeLast(draft);
  // One click per checkpoint, including the origin of the first route.
  return draft.steps.length === 2 ? { ...shortened, steps: draft.steps.slice(0, 1) } : shortened;
}
