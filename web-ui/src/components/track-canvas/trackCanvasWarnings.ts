import type { LayoutAddressWarning } from "@/services/layoutIntegrity";
import type { ViewState } from "./TrackCanvas.types";

export type WarningMarker = { x: number; y: number; radius: number; message: string };

// Screen coordinates keep the exclamation mark upright on rotated blocks.
// Read the current bounds on each paint so dragging also moves the marker.
export function drawAddressWarnings(ctx: CanvasRenderingContext2D, warnings: LayoutAddressWarning[],
  view: ViewState, gridSize: number): WarningMarker[] {
  const markers: WarningMarker[] = [];
  if (!warnings.length) return markers;
  const cell = gridSize * view.scale;
  const radius = Math.max(5, Math.min(9, cell * 0.29));
  // Leave the turnout blades visible even when fitting a dense plan.
  const inset = radius * 0.55;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const { element, message } of warnings) {
    if (!element.visible) continue;
    const b = element.getBounds();
    const x = view.offsetX + (b.x + b.width) * cell - inset;
    const y = view.offsetY + b.y * cell + inset;
    markers.push({ x, y, radius, message });
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius, y + radius * 0.8);
    ctx.lineTo(x - radius, y + radius * 0.8);
    ctx.closePath();
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#ffd43b";
    ctx.fill();
    ctx.lineWidth = radius * 0.23;
    ctx.beginPath();
    ctx.moveTo(x, y - radius * 0.32);
    ctx.lineTo(x, y + radius * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y + radius * 0.46, radius * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = "#1c1917";
    ctx.fill();
  }
  ctx.restore();
  return markers;
}

export function warningAt(markers: WarningMarker[], x: number, y: number): string {
  // An overlay sensor or signal can share a cell with another warning.
  return markers.filter(m => Math.abs(x - m.x) <= m.radius && Math.abs(y - m.y) <= m.radius)
    .map(m => m.message).join("\n");
}
