import type { ServerWsPayloadMap } from "@domain/wsTypes";
import { railComDynamic } from "../domain/railComDynamic";
import { wsClient } from "./wsClient";

type RailComEntry = ServerWsPayloadMap["railComStateChanged"]["entries"][number];
type RailComPosition = Pick<RailComEntry, "sensorAddress" | "orientationBit">;

// Read-only, transient identification cache. RailCom is NOT an occupancy source:
// the existing sensorSnapshot/sensorChanged handling stays authoritative.
let addressesBySensor = new Map<number, readonly number[]>();
let positionsByLoco = new Map<number, RailComPosition[]>();
const listeners = new Set<() => void>();

function acceptPresence(entries: RailComEntry[]): void {
  const values = new Map<number, Map<number, boolean | null>>();
  for (const entry of entries) {
    // 0 is a display placeholder in the debug view, NEVER a locomotive.
    if (!Number.isInteger(entry.sensorAddress) || entry.sensorAddress <= 0 ||
        !Number.isInteger(entry.locomotiveAddress) || entry.locomotiveAddress <= 0) continue;
    const locos = values.get(entry.sensorAddress) ?? new Map<number, boolean | null>();
    locos.set(entry.locomotiveAddress, entry.orientationBit ?? null);
    values.set(entry.sensorAddress, locos);
  }
  const next = new Map<number, readonly number[]>();
  const positions = new Map<number, RailComPosition[]>();
  for (const [sensorAddress, locos] of [...values].sort(([a], [b]) => a - b)) {
    next.set(sensorAddress, [...locos.keys()].sort((a, b) => a - b));
    for (const [address, orientationBit] of locos) {
      const reports = positions.get(address) ?? [];
      reports.push({ sensorAddress, orientationBit });
      positions.set(address, reports);
    }
  }
  // Ignore timestamps and frame ordering, but publish orientation-only changes.
  if (positions.size === positionsByLoco.size &&
    [...positions].every(([address, reports]) => {
      const old = positionsByLoco.get(address);
      return old?.length === reports.length && reports.every((report, index) =>
        report.sensorAddress === old[index]?.sensorAddress &&
        report.orientationBit === old[index]?.orientationBit);
    })) return;

  addressesBySensor = next;
  positionsByLoco = positions;
  listeners.forEach(listener => listener());
}

// Display-only telemetry is keyed by decoder address, independent of presence.
export const railComFreshMs = 10_000;
type Reading = { value: number; unit: string; time: number };
type Readings = Readonly<Record<string, Reading>>;
const empty: Readings = {};
const readings = new Map<number, Readings>();
const readingListeners = new Set<() => void>();
let locoMode = false;

export function getRailComReadings(address: number): Readings {
  return readings.get(address) ?? empty;
}

export function subscribeRailComReadings(listener: () => void) {
  readingListeners.add(listener);
  return () => { readingListeners.delete(listener); };
}

function clearReadings() {
  if (!readings.size) return;
  readings.clear();
  readingListeners.forEach(listener => listener());
}

function setLocoMode(next: boolean) {
  if (next !== locoMode) clearReadings();
  locoMode = next;
}

wsClient.on("railComSenseModeChanged", data => setLocoMode(data.mode === "loco"));
wsClient.on("rawInfo", ({ raw }) => {
  const reading = railComDynamic(raw, locoMode);
  if (!reading) return;
  const { address, key, value, unit } = reading;
  readings.set(address, { ...getRailComReadings(address), [key]: { value, unit, time: Date.now() } });
  readingListeners.forEach(listener => listener());
});

// Register once at the transport boundary, not once per canvas or detector.
wsClient.on("railComStateChanged", data => acceptPresence(data.entries));
wsClient.on("railComStateSnapshot", data => {
  setLocoMode(data.senseMode === "loco");
  acceptPresence(data.entries);
});
wsClient.subscribeStatus(status => {
  if (status === "connected") {
    // Read the existing Hub snapshot so the overlay also works when the Log
    // tab has never been opened. This does not interrogate the hardware.
    wsClient.send({ type: "getRailComDebug", data: {} });
  } else {
    clearReadings();
    locoMode = false;
    acceptPresence([]);
  }
});

export function getRailComLocomotives(sensorAddress: number): readonly number[] {
  return addressesBySensor.get(sensorAddress) ?? [];
}

export function getRailComPositions(locoAddress: number): readonly RailComPosition[] {
  return positionsByLoco.get(locoAddress) ?? [];
}

export function getRailComOrientation(locoAddress: number): boolean | null {
  const bits = getRailComPositions(locoAddress)
    .map(report => report.orientationBit)
    .filter(bit => bit !== null);
  const first = bits[0] ?? null;
  return bits.every(bit => bit === first) ? first : null;
}

export function subscribeRailComSensorChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
