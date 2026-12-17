import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { stopGeometry, stopDrawing, stopLimits, defaultStops } = await load("domain/precisionStops");
test("block stop anchors and clearance use the train's direction of travel", () => {
  const pos = (anchor, offsetMm = 0) => stopGeometry(600, 360, 40, {anchor, offsetMm});
  assert.equal(pos("auto").front, 580);
  assert.equal(pos("center").front, 480);
  assert.equal(pos("front", 60).front, 540);
  assert.equal(pos("rear", 40).front, 400);
  assert.equal(pos("rear", 5).fits, false);
  assert.equal(pos("front", 221).fits, false);
});

test("B2 preview matches the sprite width and mirrors the 35/5 mm gap ratio", () => {
  const forward = stopDrawing(400, 360, 35, false, 3.4, 6.6);
  const reverse = stopDrawing(400, 360, 35, true, 3.4, 6.6);
  assert.equal(forward.right - forward.left, 10 * forward.height);
  assert.equal(forward.left - 70, 7 * (670 - forward.right));
  assert.equal(reverse.left, 740 - forward.right);
  assert.equal(reverse.right, 740 - forward.left);
  const solo = stopDrawing(400, 190, 105, false, 3, 0);
  assert.equal(solo.left + solo.right, 740);
  assert.equal(solo.right - solo.left, 3 * solo.height);
});

test("manual offsets must leave both ends clear for the selected train", () => {
  const limits = stopLimits(400, 200, 160, 10);
  assert.deepEqual([limits.min, limits.max], [5, 35]);
  for (const anchor of ["rear", "front"]) {
    for (const offsetMm of [5, 20, 35]) assert.ok(limits.accepts({anchor, offsetMm}));
    for (const offsetMm of [NaN, -1, 0, 4.9, 35.1, 85]) assert.ok(!limits.accepts({anchor, offsetMm}));
  }
  const exact = stopLimits(400, 200, 189, 11);
  assert.ok(exact.accepts({anchor:"front", offsetMm:5.5}));
  assert.ok(!exact.accepts({anchor:"rear", offsetMm:6}));
  for (const bad of [stopLimits(400,200,191,10), stopLimits(400,0,160,10),
    stopLimits(1,200,160,10), stopLimits(400,200,160,-1)]) {
    assert.ok(!bad.accepts(defaultStops().forward));
    assert.ok(!bad.accepts({anchor:"center",offsetMm:0}));
  }
});

test("block cloning and saving keep independent directional stops", async () => {
  const { BlockElement } = await load("models/editor/elements/BlockElement");
  const block = new BlockElement(1, 1);
  block.precisionStops = defaultStops();
  block.precisionStops.reverse = { anchor: "rear", offsetMm: 40 };
  const restored = BlockElement.fromJSON(block.toJSON());
  assert.deepEqual(restored.precisionStops, block.precisionStops);
  restored.clone().precisionStops.reverse.offsetMm = 80;
  assert.equal(restored.precisionStops.reverse.offsetMm, 40);
});
