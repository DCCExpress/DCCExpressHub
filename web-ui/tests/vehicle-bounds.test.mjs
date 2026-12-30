import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { vehicleBounds } = await load("domain/vehicleBounds");

test("a padded wagon is bounded by the buffers, roof and wheel rims, not the PNG canvas", () => {
  const pixels = new Uint8ClampedArray(200 * 80 * 4);
  for (const [x, y] of [[5, 46], [193, 46], [23, 18], [155, 50]]) {
    pixels[(y * 200 + x) * 4 + 3] = 255;
  }
  pixels[3] = 2;
  assert.deepEqual(vehicleBounds(pixels, 200, 80), { x: 5, y: 18, width: 189, height: 33 });
});

test("opaque image and blank fallback have a nonzero viewBox and preserve edge pixels", () => {
  const pixels = new Uint8ClampedArray(264 * 40 * 4);
  for (const alpha of [255, 0]) {
    assert.deepEqual(vehicleBounds(pixels.fill(alpha), 264, 40), { x: 0, y: 0, width: 264, height: 40 });
  }
});
