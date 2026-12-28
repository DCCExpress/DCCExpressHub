import type { MovementEventAction } from "../movementEvents";
/** Station-to-station route templates: metadata only, not executable Movement routes. */
export type StationRouteVia = {
  type: "station" | "block";
  targetId: string;
  behavior: "pass" | "stop";
  // A legacy behavior note alone never schedules a stop.
  wait?: StationRouteWait | undefined;
};

export type StationRouteWait = {
  waitMode: "fixed" | "random";
  waitSeconds: number;
  minSeconds: number;
  maxSeconds: number;
};

/** Dwell is tied to the station, including on a reverse start. */
export function normalizeStationRouteWait(value: unknown): StationRouteWait {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const seconds = (n: unknown) => typeof n === "number" && Number.isFinite(n)
    ? Math.max(0, Math.min(86400, Math.trunc(n))) : 0;
  return {
    waitMode: raw.waitMode === "random" ? "random" : "fixed",
    waitSeconds: seconds(raw.waitSeconds),
    minSeconds: seconds(raw.minSeconds),
    maxSeconds: seconds(raw.maxSeconds),
  };
}

export function isValidStationRouteWait(wait: StationRouteWait): boolean {
  return wait.waitMode !== "random" || wait.minSeconds <= wait.maxSeconds;
}

export type StationRouteDefinition = {
  id: string;
  name: string;
  enabled: boolean;
  repeat?: boolean;
  eventActions?: MovementEventAction[];
  platformSelection?: "auto" | "random";
  fromWait?: StationRouteWait;
  toWait?: StationRouteWait;
  fromStationId: string;
  toStationId: string;
  locoId?: string | undefined;
  via: StationRouteVia[];
  /** Absent mirrors the outbound list. An explicit empty list is AUTO. */
  returnVia?: StationRouteVia[] | undefined;
};

export function normalizeStationRoutes(value: unknown): StationRouteDefinition[] {
  if (!Array.isArray(value)) return [];
  const used = new Set<string>();
  return value.flatMap((raw): StationRouteDefinition[] => {
    if (!raw || typeof raw !== "object") return [];
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id.trim() || used.has(r.id) ||
      typeof r.name !== "string" || typeof r.fromStationId !== "string" ||
      typeof r.toStationId !== "string") return [];
    used.add(r.id);
    const points = (list: unknown): StationRouteVia[] => Array.isArray(list) ? list.flatMap((candidate): StationRouteVia[] => {
      if (!candidate || typeof candidate !== "object") return [];
      const item = candidate as Record<string, unknown>;
      if ((item.type !== "station" && item.type !== "block") || typeof item.targetId !== "string") return [];
      const wait = item.wait as Partial<StationRouteWait> | undefined;
      return [{ type: item.type, targetId: item.targetId, behavior: item.behavior === "stop" ? "stop" : "pass",
        ...(wait?.waitMode === "fixed" || wait?.waitMode === "random" ? { wait: normalizeStationRouteWait(wait) } : {}) }];
    }) : [];
    return [{ id: r.id, name: r.name, enabled: r.enabled !== false,
      // Old one-way templates must not gain an endless loop from a stale repeat flag.
      repeat: r.repeat === true && (r.shuttle === undefined || r.shuttle === true),
      ...(Array.isArray(r.eventActions) ? { eventActions: r.eventActions } : {}),
      ...(r.platformSelection === "auto" || r.platformSelection === "random" ? { platformSelection: r.platformSelection } : {}),
      fromWait: normalizeStationRouteWait(r.fromWait), toWait: normalizeStationRouteWait(r.toWait),
      fromStationId: r.fromStationId, toStationId: r.toStationId, via: points(r.via),
      ...(typeof r.locoId === "string" && r.locoId ? { locoId: r.locoId } : {}),
      ...(Array.isArray(r.returnVia) ? { returnVia: points(r.returnVia) } : {}) }];
  });
}

export function stationViaLabel(name: string, via: StationRouteVia) {
  const wait = via.wait;
  if (!wait) return name;
  const seconds = wait.waitMode === "random" ? wait.minSeconds + "–" + wait.maxSeconds : wait.waitSeconds;
  return name + " (" + seconds + " s)";
}

export function invalidStationVia(route: StationRouteDefinition) {
  return [...route.via, ...(route.returnVia ?? [])].find(v => v.wait && !isValidStationRouteWait(v.wait));
}

export function stationWaypoints(route: StationRouteDefinition, reverse: boolean) {
  return reverse ? route.returnVia ?? [...route.via].reverse() : route.via;
}

export function assignedStationRoute(routes: StationRouteDefinition[], id: string, locoId?: string) {
  return locoId ? routes.find(r => r.id !== id && r.enabled && r.locoId === locoId) : undefined;
}

export function cloneStationRoute(route: StationRouteDefinition, newId: string, name: string): StationRouteDefinition {
  return { ...structuredClone(route), id: newId, name, locoId: undefined };
}
