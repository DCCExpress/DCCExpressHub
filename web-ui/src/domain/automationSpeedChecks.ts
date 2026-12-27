import type { Loco } from "./domainTypes";
import type { MovementDocument } from "./movement";

// Match PrecisionStopPlanner.Cruise, including the defaults for older locomotives.
// Saved route, sequence and timetable speeds are not limits on a locomotive.
export function automationSpeedChecks(placed: Loco[], movement: MovementDocument | null) {
  const invalidLocos = placed.filter(loco => {
    const max = Math.min(126, loco.maxSpeed ?? 126);
    const step = loco.cruisingSpeed ?? Math.min(20, max);
    return !Number.isInteger(max) || max < 1 || !Number.isInteger(step) || step < 1 || step > max;
  });
  const legacyPages = movement?.pages.filter(page =>
    page.actions.some(action => action.kind === "speed")
  ) ?? [];
  return { invalidLocos, legacyPages };
}
