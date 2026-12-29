import { getBlockClosure } from "./blockClosures";
import { advanceRouteDirection, type Edge, type RouteDirectionState } from "@domain/railway/graph";
import { stationWaypoints, type StationRouteDefinition } from "@/domain/layout/stationRoutes";
import type { MovementRouteCandidate } from "@/services/movementRouteCatalog";
import type { LocoTrackingState } from "@/services/trainTrackingRuntime";

type Endpoints = Pick<MovementRouteCandidate, "fromBlockId" | "toBlockId">;
type Candidate = Endpoints & {
  locoDirection: string;
  blockPath: Array<{ id: number }>;
  edgePath?: Array<Pick<Edge, "locoDirection" | "referenceDirections">>;
  arrivalDirection?: string;
};

// A local reference flip is possible without reversing the locomotive.
// A discontinuity between adjacent edges, however, requires a reversal.
function continuousDirection(candidate: Candidate): boolean {
  const direction = candidate.locoDirection;
  if (direction !== "forward" && direction !== "reverse") return false;
  let state: RouteDirectionState = { departure: direction, current: direction };
  for (const edge of candidate.edgePath ?? []) {
    if (edge.referenceDirections && edge.referenceDirections.departure !== edge.locoDirection) return false;
    const next = advanceRouteDirection(state, edge, true);
    if (!next) return false;
    state = next;
  }
  return !candidate.arrivalDirection || candidate.arrivalDirection === state.current;
}

/** Match complete routes, reversing the order of the VIA points on the return leg. */
export function stationDirections<T extends Candidate>(
  route: StationRouteDefinition,
  reverse: boolean,
  stationBlocks: (stationId: string) => Set<number>,
  candidates: T[],
) {
  const firstStops = new Map<T, number>();
  const home = stationBlocks(reverse ? route.toStationId : route.fromStationId);
  const away = stationBlocks(reverse ? route.fromStationId : route.toStationId);
  const matches = (from: Set<number>, to: Set<number>, backwards: boolean) => {
    const checkpoints = stationWaypoints(route, backwards).map(point => ({
      ids: point.type === "block" ? new Set([Number(point.targetId)]) : stationBlocks(point.targetId),
      stop: !!point.wait,
    }));
    return candidates.filter(candidate => {
      if (!from.has(candidate.fromBlockId) || !to.has(candidate.toBlockId) ||
          !continuousDirection(candidate)) return false;
      const path = candidate.blockPath;
      if (path.length < 2 || path[0]?.id !== candidate.fromBlockId || path.at(-1)?.id !== candidate.toBlockId)
        return false;
      let cursor = 1;
      let firstStop: number | undefined;
      for (const { ids, stop } of checkpoints) {
        while (cursor < path.length - 1 && !ids.has(path[cursor]!.id)) cursor++;
        if (cursor >= path.length - 1) return false;
        if (stop) firstStop ??= cursor;
        cursor++;
      }
      if (firstStop !== undefined) firstStops.set(candidate, firstStop);
      return true;
    });
  };
  const departures = matches(home, away, reverse);
  const arrivals = matches(away, home, !reverse);
  return { home, departures, arrivals, firstStops };
}

/** A round trip may end at any home platform. A repeating service must
 * still have a departure from that platform, even after later cycles. */
export function stationShuttlePlan<T extends Endpoints>(outbound: T[], inbound: T[], repeat: boolean) {
  let before: number;
  do {
    before = outbound.length + inbound.length;
    const returns = new Set(inbound.map(c => c.fromBlockId));
    outbound = outbound.filter(c => returns.has(c.toBlockId));
    const starts = new Set(outbound.map(c => c.fromBlockId));
    const ends = new Set(outbound.map(c => c.toBlockId));
    inbound = inbound.filter(c => ends.has(c.fromBlockId) && (!repeat || starts.has(c.toBlockId)));
  } while (repeat && before !== outbound.length + inbound.length);
  return { outbound, inbound };
}

export function stationStartOptions<T extends Candidate>(
  route: StationRouteDefinition,
  reverse: boolean,
  stationBlocks: (stationId: string) => Set<number>,
  candidates: T[],
  check: (candidate: T) => string | undefined,
) {
  const { home, departures, arrivals, firstStops } = stationDirections(route, reverse, stationBlocks, candidates);
  const errors = new Map<T, string>();
  for (const candidate of [...departures, ...arrivals]) {
    const issue = check(candidate);
    if (issue) errors.set(candidate, issue);
  }
  const outbound = departures.filter(c => !errors.has(c));
  const inbound = arrivals.filter(c => !errors.has(c));
  const plan = stationShuttlePlan(outbound, inbound, !!route.repeat);
  return { home, ...plan, departures, errors, firstStops };
}

/** An address and a location together identify an operator's choice. Never
 * transfer it to a new arrival when the same block changes hands. */
export function stationSourceKey(loco: LocoTrackingState) {
  return `${loco.locoAddress}@${loco.currentBlockId}`;
}

export function stationSources(
  tracked: LocoTrackingState[],
  options: { home: Set<number>; outbound: Endpoints[] },
  isIdle: (address: number) => boolean,
) {
  const confirmed = tracked.filter(loco => loco.confidence === "certain" &&
    loco.currentBlockId !== null && options.home.has(loco.currentBlockId) &&
    !tracked.some(other => other !== loco && other.currentBlockId === loco.currentBlockId));
  const idle = confirmed.filter(loco => isIdle(loco.locoAddress));
  const eligible = idle.filter(loco => options.outbound.some(c => c.fromBlockId === loco.currentBlockId));
  const soleSource = eligible.length === 1 ? stationSourceKey(eligible[0]!) : null;
  return { confirmed, idle, eligible, soleSource };
}

/** A reed contact reports arrival pulses. Its last level does not describe
 * occupancy. The route wiring check still requires a real sensor element. */
export function stationBlockState(
  block: { id: number; sensorAddress: number; locoAddress: number } | undefined,
  feedback: {
    reed: boolean;
    sensors: ReadonlyMap<number, boolean>;
    reserved: ReadonlySet<number> | undefined;
    tracked: readonly Pick<LocoTrackingState, "currentBlockId">[];
  },
): "unknown" | "busy" | "free" {
  const { reed, sensors, reserved, tracked } = feedback;
  if (!reserved || !block?.sensorAddress) return "unknown";
  const occupied = reed ? block.locoAddress > 0 : sensors.get(block.sensorAddress);
  if (occupied === undefined) return "unknown";
  return occupied || getBlockClosure(block.id) || reserved.has(block.id) || tracked.some(t => t.currentBlockId === block.id)
    ? "busy" : "free";
}

/** UNKNOWN is never a free platform. Only known congestion can queue a
 * shuttle, and only the backend can authorize its eventual departure. */
export function stationTarget<T extends Candidate>(
  candidates: T[],
  state: (id: number) => "free" | "busy" | "unknown",
  firstStops?: ReadonlyMap<T, number>,
) {
  let queued: T | undefined;
  for (const candidate of candidates) {
    // Preserve the destination feedback check even when its occupancy can wait.
    if (state(candidate.toBlockId) === "unknown") continue;
    const end = firstStops?.get(candidate) ?? candidate.blockPath.length - 1;
    if (state(candidate.blockPath[end]!.id) === "unknown") continue;
    const section = candidate.blockPath.slice(1, end + 1);
    if (!section.some(block => state(block.id) === "busy"))
      return { selectedCandidate: candidate, waiting: false };
    queued ??= candidate;
  }
  return { selectedCandidate: queued, waiting: !!queued };
}

/** Never substitute another train when a block changes hands. */
export function stationDeparture(
  route: StationRouteDefinition, loco: { id: string; address: number },
  tracked: LocoTrackingState[], stationOf: (block: number) => string | null | undefined,
) {
  const matches = tracked.filter(t => t.locoAddress === loco.address);
  const position = matches[0];
  if (route.locoId !== loco.id || matches.length !== 1 || !position || position.confidence !== "certain" ||
      (position.locoId && position.locoId !== loco.id) || position.currentBlockId == null ||
      tracked.some(t => t !== position && t.currentBlockId === position.currentBlockId)) return null;
  const station = stationOf(position.currentBlockId);
  const reverse = station === route.toStationId;
  if (!reverse && station !== route.fromStationId) return null;
  return { reverse, block: position.currentBlockId };
}
