import type { PrecisionStopDto, PrecisionStopsDto } from "./layout/layoutDto";

export const defaultStops = (): PrecisionStopsDto => ({
  forward: { anchor: "auto", offsetMm: 0 },
  reverse: { anchor: "auto", offsetMm: 0 },
});

export function stopLimits(length: number, engine: number, wagons: number, margin: number) {
  const validTrain = [engine, wagons, margin].every(Number.isFinite) &&
    engine > 1 && wagons >= 0 && margin >= 0 && margin <= 2000;
  const min = margin / 2;
  const max = length - (engine + wagons) - min;
  const fits = validTrain && Number.isFinite(length) && length > 1 && max >= min;
  const accepts = (stop: PrecisionStopDto) => fits && (
    stop.anchor === "auto" || stop.anchor === "center" ||
    ((stop.anchor === "front" || stop.anchor === "rear") &&
      Number.isFinite(stop.offsetMm) && stop.offsetMm >= min && stop.offsetMm <= max)
  );
  return { validTrain, fits, min, max, accepts };
}

// Share the available drawing space between the two gaps. Keep the
// artwork and its band together, even when a stop falls outside the block.
export function stopDrawing(length: number, train: number, rearGap: number, reverse: boolean,
  engineRatio: number, wagonRatio: number) {
  const scale = 600 / Math.max(length, 1);
  const height = Math.min(42, Math.max(0, train) * scale / (engineRatio + wagonRatio));
  const width = height * (engineRatio + wagonRatio);
  const free = length - train;
  const room = 600 - width;
  const offset = free <= 0 ? room / 2 + (rearGap - free / 2) * scale
    : rearGap < 0 ? rearGap * scale
    : rearGap > free ? room + (rearGap - free) * scale
    : room * rearGap / free;
  const left = 70 + (reverse ? room - offset : offset);
  return { left, right: left + width, height };
}

// Distances are measured along the direction of travel. Mirror only when drawing.
export function stopGeometry(length: number, train: number, margin: number, stop: PrecisionStopDto) {
  const front = stop.anchor === "center" ? (length + train) / 2
    : stop.anchor === "rear" ? train + stop.offsetMm
    : length - (stop.anchor === "front" ? stop.offsetMm : margin / 2);
  const rearGap = front - train;
  const frontGap = length - front;
  return { front, frontGap, rearGap, fits: length > 1 && train > 0 && margin >= 0 &&
    Math.min(frontGap, rearGap) >= margin / 2 };
}
