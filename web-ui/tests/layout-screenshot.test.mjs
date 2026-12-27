import assert from "node:assert/strict";
import { test } from "node:test";
import { load, recordingCanvas } from "./editor-test-runtime.mjs";

const { LayoutView } = await load("models/editor/core/LayoutView");
const { BlockElement } = await load("models/editor/elements/BlockElement");
const { LabelElement } = await load("models/editor/elements/LabelElement");
const { renderLayoutScreenshot } = await load("models/editor/rendering/layoutScreenshot");

async function capture(layout, options = {}, encode = type => new Blob([], { type })) {
  const { ctx, calls } = recordingCanvas();
  const canvas = {
    getContext: () => ctx,
    toBlob: (callback, type) => callback(encode(type)),
  };
  const previous = document.createElement;
  document.createElement = tag => {
    assert.equal(tag, "canvas");
    return canvas;
  };
  try {
    const blob = await renderLayoutScreenshot({
      layout, settings: { showLabels: true }, locos: [], addressWarnings: [], colorScheme: "dark", ...options,
    });
    return { canvas, calls, blob };
  } finally {
    document.createElement = previous;
  }
}

test("full plan PNG frames rotated and negative blocks and preserves the live layout", async () => {
  const layout = new LayoutView();
  const west = new BlockElement(-5, 1);
  const east = Object.assign(new BlockElement(10, -3), { rotation: 90 });
  layout.blocks.elements.push(west, east);
  const before = JSON.stringify(layout);
  const { canvas, calls, blob } = await capture(layout, {
    settings: { showLayoutWarnings: true },
    addressWarnings: [{ element: east, kind: "block", message: "Warning" }],
  });
  assert.equal(blob.type, "image/png");
  assert.deepEqual(calls.find(c => c[0] === "translate"), ["translate", 32 + 6 * 40, 32 + 4 * 40]);
  assert.equal(canvas.width, 2 * (17 * 40 + 64));
  assert.equal(canvas.height, 2 * (6 * 40 + 64));
  assert.ok(calls.some(c => c[2] === "#313131"));
  assert.ok(calls.some(c => c[2] === "#ffd43b"));
  assert.equal(JSON.stringify(layout), before);
});

test("label offsets and visibility affect the crop, and a huge plan is scaled down", async () => {
  const layout = new LayoutView();
  layout.blocks.elements.push(new BlockElement(0, 0));
  layout.labels.elements.push(Object.assign(new LabelElement(0, 0), { offsetX: 100000 }));
  const { canvas } = await capture(layout);
  assert.equal(canvas.width, 4096);
  const hidden = await capture(layout, { settings: { showLabels: false }, colorScheme: "light" });
  assert.equal(hidden.canvas.width, 2 * (3 * 40 + 64));
  assert.ok(hidden.calls.some(c => c[2] === "#F8F9FA"));
});

test("empty plans and failed encodes do not return broken downloads", async () => {
  const layout = new LayoutView();
  await assert.rejects(capture(layout), /empty_layout/);
  layout.blocks.elements.push(new BlockElement(0, 0));
  await assert.rejects(capture(layout, {}, () => null), /png_encoding_failed/);
});
