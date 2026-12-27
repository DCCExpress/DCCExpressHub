import type {
  Loco,
  LocoCounterSettings,
} from "./domainTypes";

export const DEFAULT_LOCO_COUNTER_SETTINGS:
  LocoCounterSettings = {
    maxScaleSpeedKmh: 120,
  };

/** Display only. Throttle commands and feedback use unscaled DCC steps. */
export function locoSpeedKmh(loco: Pick<Loco, "maxSpeed" | "counterSettings">, step: number): number {
  const maxStep = Math.max(1, loco.maxSpeed || 100);
  const ratio = Math.max(0, Math.min(1, step / maxStep));
  return Math.round(ratio * resolveLocoCounterSettings(loco.counterSettings).maxScaleSpeedKmh);
}

function clampInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const numeric =
    Number(
      value
    );

  if (
    !Number.isFinite(
      numeric
    )
  ) {
    return fallback;
  }

  return Math.max(
    min,
    Math.min(
      max,
      Math.round(
        numeric
      )
    )
  );
}

export function resolveLocoCounterSettings(
  settings:
    Partial<LocoCounterSettings> |
    null |
    undefined
): LocoCounterSettings {
  return {
    maxScaleSpeedKmh:
      clampInteger(
        settings?.maxScaleSpeedKmh,
        DEFAULT_LOCO_COUNTER_SETTINGS.maxScaleSpeedKmh,
        1,
        400
      ),
  };
}
