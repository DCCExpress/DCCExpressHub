import type { Loco } from "./types";
import type { MovementRouteRef } from "./movement";

export function approachSpeedDifference(trial?: number | null, measured?: number | null) {
  if (!trial || !measured || trial <= 0 || measured <= 0 ||
      !Number.isFinite(trial) || !Number.isFinite(measured)) return null;
  const delta = measured - trial;
  return { delta, percent: 100 * delta / trial, withinTolerance: Math.abs(delta) <= trial * 0.05 };
}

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

type TrainingState = {
  direction: string | null;
  speedStep: number | null;
  holdReason?: string | null;
  pendingBaseline?: string | null;
  profile: Array<{
    dccStep: number;
    direction: string;
    samples: number;
    nextHold?: { reason: string } | null;
  }>;
};

// A zero hold alone cannot distinguish a baseline from a protective stop.
// The backend makes the final decision when it receives the new sample.
export function brakingMeasurementMode(state: TrainingState | null) {
  const baseline = state?.holdReason === "baseline";
  const skip = state?.holdReason === "speed_changed";
  const refinement = state?.holdReason === "predicted" || state?.holdReason === "verifying";
  const points = state?.profile.filter(p => p.dccStep === state.speedStep) ?? [];
  const verifying = points.some(p => p.direction !== state?.pendingBaseline && p.nextHold?.reason === "verifying");
  const opposite = state?.direction === "forward" ? "reverse" : "forward";
  const canApproveWithSample = state?.holdReason === "predicted" && !state.pendingBaseline && !verifying
    && points.some(p => p.direction === state?.direction && p.samples >= 1)
    && points.some(p => p.direction === opposite && p.samples >= 2);
  return { baseline, skip, refinement, verifying, canApproveWithSample };
}

// Only the locomotive travels on the test track. Legacy entries store its
// length in `length`; newer entries use `length` for the whole consist.
export function trialLocomotiveLength(loco: Loco): number {
  return loco.locomotiveLengthMm ?? loco.length;
}

export function trialSettingsChanged(current: Loco, saved?: Loco): boolean {
  if (!saved || saved.id !== current.id) return true;
  const cruise = (loco: Loco) => loco.cruisingSpeed ?? Math.min(20, loco.maxSpeed || 126);
  return current.address !== saved.address ||
    !!current.invert !== !!saved.invert ||
    cruise(current) !== cruise(saved) ||
    trialLocomotiveLength(current) !== trialLocomotiveLength(saved) ||
    (current.trainDetectionOffsetMm ?? 0) !== (saved.trainDetectionOffsetMm ?? 0);
}
