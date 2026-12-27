export type ScreenshotKind = "layout" | "hub" | "rectangle";

export function downloadScreenshot(blob: Blob, kind: ScreenshotKind) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    const timestamp = new Date().toISOString().replaceAll(":", "-");
    link.href = url;
    link.download = `DCCExpressHub-${kind}-${timestamp}.png`;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

export type ScreenshotRect = { x: number; y: number; width: number; height: number };

// Round the edges separately. The canvas may be scaled down on large displays.
export function screenshotCrop(rect: ScreenshotRect, viewportWidth: number, viewportHeight: number,
  imageWidth: number, imageHeight: number): ScreenshotRect {
  const edge = (value: number, viewport: number, pixels: number) =>
    Math.min(pixels, Math.max(0, Math.round(value * pixels / viewport)));
  const x = edge(rect.x, viewportWidth, imageWidth);
  const y = edge(rect.y, viewportHeight, imageHeight);
  return {
    x, y,
    width: edge(rect.x + rect.width, viewportWidth, imageWidth) - x,
    height: edge(rect.y + rect.height, viewportHeight, imageHeight) - y,
  };
}

export async function captureHub(rect?: ScreenshotRect): Promise<Blob> {
  const width = window.innerWidth, height = window.innerHeight;
  const { domToCanvas } = await import("modern-screenshot");
  const frame = await domToCanvas(document.body, {
    width, height,
    style: { margin: "0" },
    scale: Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(width, height)),
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    features: { restoreScrollPosition: true },
    filter: node => !(node instanceof Element) || (
      !node.matches("script, style, iframe, [hidden], [data-screenshot-exclude], input[type=password]") &&
      getComputedStyle(node).display !== "none"
    ),
  });
  let image = frame;
  if (rect) {
    if (window.innerWidth !== width || window.innerHeight !== height) throw new Error("viewport_resized");
    const crop = screenshotCrop(rect, width, height, frame.width, frame.height);
    if (!crop.width || !crop.height) throw new Error("empty_capture");
    image = document.createElement("canvas");
    image.width = crop.width;
    image.height = crop.height;
    const ctx = image.getContext("2d");
    if (!ctx) throw new Error("canvas_unavailable");
    ctx.drawImage(frame, -crop.x, -crop.y);
  }
  return new Promise((resolve, reject) => image.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("png_encoding_failed")), "image/png",
  ));
}
