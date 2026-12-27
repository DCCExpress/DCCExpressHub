import type { Loco } from "./types";
import type { MovementRouteRef } from "./movement";

export function brakingRouteDistance(profile: Loco["precisionBraking"], next: MovementRouteRef): number {
  const prev = profile?.routeRef;
  if (!prev || prev.fromBlockId !== next.fromBlockId || prev.toBlockId !== next.toBlockId ||
      prev.direction !== next.direction || prev.variantId !== next.variantId ||
      (prev.viaBlockIds ?? []).length !== next.viaBlockIds.length ||
      prev.viaBlockIds?.some((id, index) => id !== next.viaBlockIds[index])) return 0;
  return profile?.sensorDistanceMm ?? 0;
}

/** Entry feedback only. The runtime validates the measurements for each direction. */
export function brakingPositionCheck(
  frontMm: number, speedMmS: number, holdSeconds: number, checkingCoast: boolean,
) {
  const expectedMm = speedMmS * holdSeconds;
  if (!Number.isFinite(frontMm) || frontMm <= 0 || !(expectedMm - frontMm > 1e-8))
    return null;
  return { expectedMm, blocked: !checkingCoast && expectedMm - frontMm > 20 };
}

export function trialSettingsChanged(current: Loco, saved?: Loco): boolean {
  if (!saved || saved.id !== current.id) return true;
  const cruise = (loco: Loco) => loco.cruisingSpeed ?? Math.min(20, loco.maxSpeed || 126);
  return current.address !== saved.address ||
    !!current.invert !== !!saved.invert ||
    cruise(current) !== cruise(saved) ||
    (current.locomotiveLengthMm ?? current.length) !== (saved.locomotiveLengthMm ?? saved.length) ||
    (current.wagonsLengthMm ?? 0) !== (saved.wagonsLengthMm ?? 0) ||
    (current.trainConsistMode ?? "pull") !== (saved.trainConsistMode ?? "pull");
}
