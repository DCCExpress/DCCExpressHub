import { drawScene, type TrackCanvasColorScheme } from "@/components/track-canvas/trackCanvasDraw";
import { drawAddressWarnings } from "@/components/track-canvas/trackCanvasWarnings";
import type { EditorSettings } from "@/context/EditorSettingsContext";
import type { LayoutAddressWarning } from "@/services/layoutIntegrity";
import { ELEMENT_TYPES } from "@domain/layout/elementTypes";
import type { Loco } from "@domain/types";
import type { LayoutView } from "../core/LayoutView";
import { LabelElement } from "../elements/LabelElement";

type ScreenshotOptions = {
  layout: LayoutView;
  locos: Loco[];
  settings: EditorSettings;
  colorScheme: TrackCanvasColorScheme;
  addressWarnings: LayoutAddressWarning[];
};

function visibleBounds(ctx: CanvasRenderingContext2D, layout: LayoutView, settings: EditorSettings) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const grid = layout.gridSize;
  for (const element of layout.getAllVisibleElements()) {
    if (!element.visible) continue;
    if (element.type === ELEMENT_TYPES.INDUSTRY
      ? !settings.showEconomyCards
      : element.layerName === "buildings" && !settings.showBuildings) continue;

    if (element instanceof LabelElement) {
      if (!settings.showLabels) continue;
      // The label's grid cell is only its handle. Include the offset text too.
      ctx.font = element.fontSize + "px Arial";
      const x = element.centerX + element.offsetX, y = element.centerY + element.offsetY;
      const halfWidth = ctx.measureText(element.text).width / 2 + 4;
      left = Math.min(left, x - halfWidth);
      right = Math.max(right, x + halfWidth);
      top = Math.min(top, y - element.fontSize);
      bottom = Math.max(bottom, y + element.fontSize);
      continue;
    }

    const b = element.getBounds();
    left = Math.min(left, b.x * grid);
    top = Math.min(top, b.y * grid);
    right = Math.max(right, (b.x + b.width) * grid);
    bottom = Math.max(bottom, (b.y + b.height) * grid);
  }
  if (!(right > left && bottom > top)) throw new Error("empty_layout");
  return { left, top, width: right - left, height: bottom - top };
}

/** Render the whole plan independently of the live canvas pan, zoom and size. */
export async function renderLayoutScreenshot({
  layout, locos, settings, colorScheme, addressWarnings,
}: ScreenshotOptions): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");
  const bounds = visibleBounds(ctx, layout, settings);

  // Use 2x resolution for crisp text and symbols. Limit the backing store
  // to 4096 per side, including padding, even for very large layouts.
  const density = 2;
  const padding = 32;
  const available = 4096 / density - padding * 2;
  const scale = Math.min(1, available / bounds.width, available / bounds.height);
  const dimension = (size: number) => Math.min(available, Math.ceil(size * scale)) + padding * 2;
  const width = dimension(bounds.width);
  const height = dimension(bounds.height);
  canvas.width = width * density;
  canvas.height = height * density;
  const view = {
    scale,
    offsetX: padding - bounds.left * scale,
    offsetY: padding - bounds.top * scale,
  };
  ctx.scale(density, density);
  drawScene(ctx, width, height, false, colorScheme, view, { x: 0, y: 0 },
    { mode: "cursor", elementType: ELEMENT_TYPES.GENERAL }, null, null, layout, settings,
    undefined, undefined, null, false, locos);
  if (settings.showLayoutWarnings) drawAddressWarnings(ctx, addressWarnings, view, layout.gridSize);

  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("png_encoding_failed")), "image/png",
  ));
}
