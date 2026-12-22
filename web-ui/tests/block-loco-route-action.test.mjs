import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = relative => readFileSync(new URL("../src/" + relative, import.meta.url), "utf8");

test("locomotive card route action is separate from block assignment", () => {
  const picker = read("components/loco/LocoPicker.tsx");
  assert.match(picker, /onClick=\{\(\) => onSelect\(loco\)\}/);
  assert.match(picker, /onDriveToBlock &&/);
  assert.match(picker, /event\.stopPropagation\(\)/);
  assert.match(picker, /onDriveToBlock\(loco\)/);
});

test("block click keeps assignment picker separate from Quick Route", () => {
  const picker = read("components/track-canvas/TrackCanvasBlockLocoPicker.tsx");
  assert.match(picker, /opened=\{opened && pickerOpen && !pendingLoco && !blockSelectionActive\}/);
  assert.match(picker, /wsApi\.setBlock\(/);
  assert.match(picker, /onBeginBlockSelection\(routeLoco\); onClose\(\)/);
});

test("route icon requires the card locomotive to be the block's actual loco", () => {
  const picker = read("components/loco/LocoPicker.tsx");
  const block = read("components/track-canvas/TrackCanvasBlockLocoPicker.tsx");
  assert.match(picker, /disabled=\{canDriveToBlock \? !canDriveToBlock\(loco\) : false\}/);
  assert.match(block, /loco\.address === selectedBlock\?\.locoAddress/);
  assert.match(block, /disabled: !routeLoco \|\| !onBeginBlockSelection/);
  assert.doesNotMatch(block, /canDriveToBlock=\{loco =>[\s\S]*?getBlockTargetLocoAddress/);
});

test("runtime canvas checks block overlay before labels and underlying track", () => {
  const canvas = read("components/TrackCanvas.tsx");
  const hitTest = read("components/track-canvas/trackCanvasRuntimeHitTest.ts");
  assert.match(canvas, /getTrackCanvasHitElement\(currentLayout, grid\.x, grid\.y, editModeRef\.current/);
  assert.match(hitTest, /layout\.blocks\.elements\.find/);
  assert.match(hitTest, /element\.visible && element\.hitTest\(x, y\)/);
  assert.match(hitTest, /if \(block\) return block/);
  assert.match(hitTest, /!\(element instanceof LabelElement\)/);
});
