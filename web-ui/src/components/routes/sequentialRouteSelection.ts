import type { PersistedRouteTableEntry as SavedRoute } from "@/services/clientRouteGraphCache";
import type { SequentialMovementSegment, SequentialMovementStep } from "@/domain/movement";
import { movementText } from "@/components/movement/movementI18n";

export type RouteChoice = {
  start: number;
  end: number;
  candidates: SavedRoute[];
  selected: SavedRoute | undefined;
};

/** Ordered checkpoints must all occur on the SAME physical route. */
export function followsCheckpoints(route: SavedRoute, checkpoints: number[]): boolean {
  let pos = 0;
  for (const block of route.blockPath) {
    if (block.id === checkpoints[pos]) pos++;
  }
  return pos === checkpoints.length;
}

export function hasUniqueReference(table: SavedRoute[], route: SavedRoute): boolean {
  const ids = route.blockPath.map(block => block.id);
  return (!!route.variantId || !route.referenceOnly) && table.filter(other =>
    (route.variantId ? other.variantId === route.variantId : !other.referenceOnly) &&
    other.fromBlockId === route.fromBlockId && other.toBlockId === route.toBlockId &&
    other.locoDirection === route.locoDirection && followsCheckpoints(other, ids)).length === 1;
}

function referenceDirectionAt(route: SavedRoute, blockId: number): "forward" | "reverse" | "unknown" {
  const block = route.blockPath.find(item => item.id === blockId);
  let direction = route.locoDirection;
  if (!block) return "unknown";
  for (const edge of route.edgePath.slice(0, block.nodeIndex)) {
    const next = edge.referenceDirections?.arrival ?? edge.locoDirection;
    if (next !== "unknown") direction = next;
  }
  return direction;
}

export function compileSegments(
  routeTable: SavedRoute[],
  steps: SequentialMovementStep[],
  blockName: (id: number) => string,
  previous: SequentialMovementSegment[] = [],
  choices: RouteChoice[] = [],
): SequentialMovementSegment[] {
  if (steps.length < 2 || steps.length > 64)
    throw new Error("A sequence needs between 2 and 64 blocks.");
  const missingRow = steps.findIndex(step => !step.blockId);
  if (missingRow >= 0)
    throw new Error(`Row ${missingRow + 1}: choose a block before saving.`);
  const duplicatedRow = steps.findIndex((step, i) => i > 0 && step.blockId === steps[i - 1]?.blockId);
  if (duplicatedRow >= 0)
    throw new Error(`Row ${duplicatedRow + 1}: ${blockName(steps[duplicatedRow]!.blockId)} is the same block as the previous row.`);
  const invalidWaitRow = steps.findIndex(step => step.waitMode === "random" && step.minSeconds > step.maxSeconds);
  if (invalidWaitRow >= 0)
    throw new Error(`Row ${invalidWaitRow + 1} (${blockName(steps[invalidWaitRow]!.blockId)}): random wait minimum exceeds maximum.`);

  if (!routeTable.length)
    throw new Error("No saved route topology. Generate and save the route graph first.");

  const segments: SequentialMovementSegment[] = [];
  let start = 0;
  while (start < steps.length - 1) {
    // Direction belongs to DEPARTURE from the current block.
    const direction = steps[start]!.direction;
    let end = start + 1;
    while (end < steps.length - 1 && steps[end]!.waitMode === "pass") {
      end++;
    }

    const checkpoints = steps.slice(start, end + 1).map(step => step.blockId);
    if (checkpoints[0] === checkpoints[checkpoints.length - 1]) {
      throw new Error(
        `Rows ${start + 1}–${end + 1}: the route returns to ${blockName(checkpoints[0]!)} without an intermediate stop. ` +
        "Set Fixed 0 s (a valid stop) or a longer wait at an intermediate block."
      );
    }

    const matching = routeTable.filter(route =>
      route.fromBlockId === checkpoints[0] &&
      route.toBlockId === checkpoints[checkpoints.length - 1] &&
      route.locoDirection === direction &&
      followsCheckpoints(route, checkpoints) &&
      steps.slice(start + 1, end).every(step =>
        referenceDirectionAt(route, step.blockId) === step.direction)
    );
    if (!matching.length) {
      throw new Error(`Rows ${start + 1}–${end + 1}: no single ${direction} route from ${blockName(checkpoints[0]!)} to ${blockName(checkpoints[checkpoints.length - 1]!)} via ${checkpoints.map(blockName).join(" → ")}. Add a Fixed stop at an intermediate block or check the saved Routes.`);
    }

    // Ordered subsequence + equal length implies an exact block-by-block match.
    const exact = matching.filter(route => route.blockPath.length === checkpoints.length);
    const saved = previous.find(segment => segment.endStepIndex === end)?.routeRef;
    const prior = saved && saved.fromBlockId === checkpoints[0] &&
      saved.toBlockId === checkpoints.at(-1) && saved.direction === direction ? saved : undefined;
    const retained = prior ? matching.filter(route => prior.variantId
      ? route.variantId === prior.variantId
      : route.blockPath.slice(1, -1).map(block => block.id).join() === prior.viaBlockIds.join()) : [];
    // Preserve explicit saved paths even when a shorter route has since appeared.
    let candidates = prior || !exact.length ? matching : exact;
    const selected = prior ? (retained.length === 1 ? retained[0] : undefined)
      : candidates.length === 1 ? candidates[0] : undefined;
    // Older route tables have no physical ID. The server then matches ordered
    // checkpoints, excluding reference-only paths. Never save an ambiguous ref.
    if (candidates.some(route => !route.variantId)) {
      const resolvable = candidates.filter(route => hasUniqueReference(routeTable, route));
      if (!resolvable.length || (selected && !resolvable.includes(selected)))
        throw new Error(movementText("sequenceRefreshRoutes"));
      candidates = resolvable;
    }
    if (candidates.length > 1 || !selected) {
      choices.push({ start, end, candidates, selected });
    }
    if (!selected) throw new Error(movementText("sequenceChoosePath"));
    segments.push(routeSegment(selected, end, direction));
    start = end;
  }
  return segments;
}

export function routeSegment(selected: SavedRoute, end: number, direction: SequentialMovementStep["direction"]): SequentialMovementSegment {
  return {
    routeRef: {
      fromBlockId: selected.fromBlockId,
      toBlockId: selected.toBlockId,
      direction,
      ...(selected.variantId ? { variantId: selected.variantId } : {}),
      viaBlockIds: selected.blockPath.slice(1, -1).map(block => block.id),
    },
    endStepIndex: end,
  };
}
