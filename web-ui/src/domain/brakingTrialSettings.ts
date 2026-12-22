import type { Loco } from "./types";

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
