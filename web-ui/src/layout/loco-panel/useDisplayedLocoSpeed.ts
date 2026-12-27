import { useEffect, useRef, useState } from "react";
import type { Loco } from "@domain/types";
import { locoSpeedKmh } from "@domain/locoCounterSettings";
import i18next from "i18next";
import type { LocoSpeedUnit } from "../../services/locoPanelCounterDisplaySettings";

export function formatLocoSpeed(speed: number, unit: LocoSpeedUnit): string {
  return i18next.t(unit === "dcc" ? "ui.speedDcc" : "ui.speedKmh", { speed });
}

export function sliderSpeedLabel(loco: Loco, unit: LocoSpeedUnit) {
  return (step: number) => formatLocoSpeed(unit === "dcc" ? step : locoSpeedKmh(loco, step), unit);
}

/** Use the main throttle's acceleration and braking animation in both views. */
export function useDisplayedLocoSpeed(loco: Loco, step: number, unit: LocoSpeedUnit): number {
  const targetSpeedKmh = locoSpeedKmh(loco, step);
  const [displayedSpeedKmh, setDisplayedSpeedKmh] = useState(targetSpeedKmh);
  const lastValue = useRef(targetSpeedKmh);

  useEffect(() => {
    // Keep the km/h starting value current while showing the exact DCC step.
    if (unit === "dcc") {
      lastValue.current = targetSpeedKmh;
      setDisplayedSpeedKmh(targetSpeedKmh);
      return;
    }
    const start = lastValue.current;
    const delta = targetSpeedKmh - start;
    if (delta === 0) return;

    const duration = Math.min(650, 220 + Math.abs(delta) * 3.5);
    const startedAt = performance.now();
    let frame: number;
    const animate = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - startedAt) / duration));
      const eased = 1 - Math.pow(1 - progress, 3);
      lastValue.current = Math.round(start + delta * eased);
      setDisplayedSpeedKmh(lastValue.current);
      if (progress < 1) frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, [targetSpeedKmh, unit]);

  return unit === "dcc" ? step : displayedSpeedKmh;
}
