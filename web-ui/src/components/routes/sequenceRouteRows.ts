import type { MovementRouteRef, SequentialMovementDefinition as Sequence, SequentialMovementStep as Step } from "@/domain/movement";
import type { PersistedRouteTableEntry as Route } from "@/services/clientRouteGraphCache";
import { advanceRouteDirection } from "@/domain/railway/graph";
import { movementText as mt } from "@/components/movement/movementI18n";
import { compileSegments, hasUniqueReference, routeSegment } from "./sequentialRouteSelection";

export function sequenceStep(blockId: number, direction: Step["direction"]): Step {
  return { blockId, direction, waitMode: "fixed", waitSeconds: 0, minSeconds: 5, maxSeconds: 20 };
}

export function resolveRoute(table: Route[], ref: MovementRouteRef) {
  const matches = table.filter(r => r.fromBlockId === ref.fromBlockId && r.toBlockId === ref.toBlockId &&
    r.locoDirection === ref.direction && (ref.variantId ? r.variantId === ref.variantId : !r.referenceOnly) &&
    r.blockPath.map(b => b.id).join() === [ref.fromBlockId, ...ref.viaBlockIds, ref.toBlockId].join());
  return matches.length === 1 ? matches[0] : undefined;
}

export function removeLast(draft: Sequence): Sequence {
  const segments = draft.segments.slice(0, -1);
  const last = segments.at(-1);
  const steps = last ? draft.steps.slice(0, last.endStepIndex + 1) : [];
  const end = steps.at(-1);
  if (end?.waitMode === "pass") steps[steps.length - 1] = { ...end, waitMode: "fixed", waitSeconds: 0 };
  return { ...draft, steps, segments, repeat: false,
    shuttle: !!draft.shuttle && !!end && steps[0]?.blockId !== end.blockId };
}

export function selectLeg(draft: Sequence, ref: MovementRouteRef, replace: boolean): Sequence {
  const base = replace ? removeLast(draft) : draft;
  const steps = base.steps.slice();
  const from = (replace ? draft.steps[steps.length - 1] : steps.at(-1)) ?? steps.at(-1);
  if (from && from.blockId !== ref.fromBlockId) throw new Error(mt("sequenceBroken"));
  const origin = from ?? (replace ? draft.steps[0] : undefined) ?? sequenceStep(ref.fromBlockId, ref.direction);
  steps[Math.max(0, steps.length - 1)] = { ...origin, blockId: ref.fromBlockId, direction: ref.direction };
  const last = replace ? draft.steps.at(-1) : undefined;
  steps.push({ ...(last ?? sequenceStep(ref.toBlockId, ref.direction)), blockId: ref.toBlockId, direction: ref.direction });
  const closed = steps[0]?.blockId === ref.toBlockId;
  const shuttle = !!draft.shuttle && !closed;
  return { ...base, steps, shuttle, repeat: !!draft.repeat && (closed || shuttle),
    segments: [...base.segments, { routeRef: ref, endStepIndex: steps.length - 1 }] };
}

// Compare the actual track edges, including turnout commands, not just block names.
function pathKey(edges: Route["edgePath"]) {
  return JSON.stringify(edges.map(e => [e.from, e.to, e.turnoutPath.map(t => t.elementId),
    e.turnoutStates.map(t => [t.address, t.closed]).sort()]));
}

// A saved Pass is part of one uninterrupted runtime movement. Recover its editor
// rows only if all subpaths can be identified without guessing.
export function openRows(sequence: Sequence, table: Route[]): Sequence {
  const source = sequence.segments.length ? sequence.segments :
    compileSegments(table, sequence.steps, String);
  const segments: Sequence["segments"] = [];
  let start = 0;
  for (const segment of source) {
    const route = resolveRoute(table, segment.routeRef);
    const parts: Sequence["segments"] = [];
    if (route && segment.endStepIndex < sequence.steps.length && segment.endStepIndex > start + 1) {
      for (let i = start; i < segment.endStepIndex; i++) {
        const a = sequence.steps[i]!, b = sequence.steps[i + 1]!;
        const left = route.blockPath.find(p => p.id === a.blockId);
        const right = route.blockPath.find(p => p.id === b.blockId);
        if (!left || !right) break;
        const key = pathKey(route.edgePath.slice(left.nodeIndex, right.nodeIndex));
        const matches = table.filter(r => r.fromBlockId === a.blockId && r.toBlockId === b.blockId &&
          r.locoDirection === a.direction && pathKey(r.edgePath) === key);
        if (matches.length !== 1) break;
        parts.push(routeSegment(matches[0]!, i + 1, a.direction));
      }
    }
    const restored = route ? routeSegment(route, segment.endStepIndex, segment.routeRef.direction) : segment;
    segments.push(...(parts.length === segment.endStepIndex - start ? parts : [restored]));
    start = segment.endStepIndex;
  }
  return { ...sequence, segments };
}

export class SequenceRouteError extends Error {
  constructor(readonly endStepIndex: number, message: string, readonly returning = false) {
    super(message);
  }
}

export function compileRows(draft: Sequence, table: Route[], name: (id: number) => string) {
  const invalid = draft.steps.find(s => s.waitMode === "random" && s.minSeconds > s.maxSeconds);
  if (invalid) throw new Error(mt("sequenceWaitRange", { block: name(invalid.blockId) }));
  const combined: Sequence["segments"] = [];
  let edges: Route["edgePath"] = [];
  let start = 0, previous = 0;
  for (const { routeRef, endStepIndex: end } of draft.segments) {
    const route = resolveRoute(table, routeRef);
    const origin = draft.steps[previous], destination = draft.steps[end];
    if (!route || !origin || !destination || end <= previous || origin.blockId !== route.fromBlockId ||
        destination.blockId !== route.toBlockId || origin.direction !== route.locoDirection)
      throw new Error(mt("sequenceBroken"));
    edges.push(...route.edgePath);
    const single = previous === start;
    previous = end;
    if (end < draft.steps.length - 1 && destination.waitMode === "pass") {
      if ((route.arrivalDirection ?? origin.direction) !== destination.direction)
        throw new SequenceRouteError(end, mt("sequenceTurnStop", { block: name(destination.blockId) }));
      continue;
    }
    const first = draft.steps[start]!;
    if (first.blockId === destination.blockId) throw new SequenceRouteError(end, mt("sequenceCannotPass"));
    const key = pathKey(edges);
    const matches = single ? [route] : table.filter(r =>
      r.fromBlockId === first.blockId && r.toBlockId === destination.blockId &&
      r.locoDirection === first.direction && pathKey(r.edgePath) === key);
    if (matches.length !== 1) throw new SequenceRouteError(end, mt("sequenceCannotPass"));
    combined.push(routeSegment(matches[0]!, end, first.direction));
    edges = [];
    start = end;
  }
  if (start !== draft.steps.length - 1) throw new Error(mt("sequenceBroken"));
  const segments = compileSegments(table, draft.steps, name, combined);
  if (draft.shuttle) {
    if (draft.steps[0]!.blockId === draft.steps.at(-1)!.blockId)
      throw new Error(mt("sequenceShuttleOpen"));
    for (const { routeRef, endStepIndex } of segments) {
      const route = resolveRoute(table, routeRef);
      if (!route || !hasShuttleReturn(route, table))
        throw new SequenceRouteError(endStepIndex, mt("sequenceShuttleMissing", {
          from: name(routeRef.toBlockId), to: name(routeRef.fromBlockId),
        }), true);
    }
  }
  return segments;
}

// Keep the editor check aligned with ShuttleRoute.cs. The Hub independently
// resolves the inverse from its saved topology before granting a start.
function shuttleKey(route: Route, inverse: boolean): string | null {
  const states = (items: Route["turnoutStates"]) =>
    (items ?? []).map(t => [t.address, t.closed]).sort();
  const ordered = <T,>(items: T[]) => inverse ? [...items].reverse() : items;
  const count = route.edgePath.length;
  const departure = route.locoDirection;
  if (!count || departure === "unknown" || route.nodes?.length !== count + 1) return null;
  const directions = [departure];
  for (const edge of route.edgePath) {
    if (edge.referenceDirections && edge.referenceDirections.departure !== edge.locoDirection) return null;
    const next = advanceRouteDirection({ departure, current: directions.at(-1)! }, edge, true);
    if (!next || next.current === "unknown") return null;
    directions.push(next.current);
  }
  if (route.edgePath.some(edge => edge.referenceDirections) && route.arrivalDirection !== directions.at(-1))
    return null;
  return JSON.stringify([
    ordered(route.nodes),
    ordered(route.blockPath).map(b => [b.id, inverse ? count - b.nodeIndex : b.nodeIndex]),
    ordered(directions).map(d => inverse ? (d === "forward" ? "reverse" : "forward") : d),
    states(route.turnoutStates),
    ordered(route.edgePath).map(e => [inverse ? e.to : e.from, inverse ? e.from : e.to,
      states(e.turnoutStates), ordered(e.turnoutPath).map(t => [t.elementId, states(t.turnoutStates)])]),
  ]);
}

function hasShuttleReturn(route: Route, table: Route[]) {
  const inverse = shuttleKey(route, true);
  if (!inverse || !hasUniqueReference(table, route)) return false;
  const matches = table.filter(r => r.fromBlockId === route.toBlockId &&
    r.toBlockId === route.fromBlockId && shuttleKey(r, false) === inverse);
  return matches.length === 1 && hasUniqueReference(table, matches[0]!);
}

// A continuous runtime segment can contain several editor rows joined by Pass.
// Split at their ordered checkpoints, retaining every intervening physical block.
export function sequencePaths(sequence: Sequence): number[][] {
  const paths = sequence.steps.slice(1).map((step, i) => [sequence.steps[i]!.blockId, step.blockId]);
  let start = 0;
  for (const { routeRef, endStepIndex: end } of sequence.segments) {
    const ids = [routeRef.fromBlockId, ...routeRef.viaBlockIds, routeRef.toBlockId];
    if (end <= start || end >= sequence.steps.length) break;
    let cursor = 0;
    for (let i = start; i < end; i++) {
      if (sequence.steps[i]!.blockId !== ids[cursor]) break;
      const next = ids.indexOf(sequence.steps[i + 1]!.blockId, cursor + 1);
      if (next < 0) break;
      paths[i] = ids.slice(cursor, next + 1);
      cursor = next;
    }
    start = end;
  }
  return sequence.shuttle ? [...paths, ...[...paths].reverse().map(path => [...path].reverse())] : paths;
}
