import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./editor-test-runtime.mjs";

const { screenshotCrop } = await load("services/screenshot");

test("fractional pixel ratios round the two edges independently", () => {
  const rect = { x: 10, y: 1, width: 10, height: 13 };
  assert.deepEqual(screenshotCrop(rect, 800, 600, 1000, 750),
    { x: 13, y: 1, width: 12, height: 17 });
});

test("downscaled captures use the actual image size on each axis", () => {
  const rect = { x: 31, y: 99, width: 300, height: 501 };
  assert.deepEqual(screenshotCrop(rect, 8192, 4097, 4096, 2048),
    { x: 16, y: 49, width: 150, height: 251 });
});

test("a selection crossing the left and bottom edges is clipped to the image", () => {
  const rect = { x: -7, y: 30, width: 12, height: 35 };
  assert.deepEqual(screenshotCrop(rect, 100, 50, 150, 75),
    { x: 0, y: 45, width: 8, height: 30 });
});
