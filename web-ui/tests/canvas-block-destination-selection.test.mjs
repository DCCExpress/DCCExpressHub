import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../src/" + name, import.meta.url), "utf8");

test("Drive to Block starts selection from the assigned loco", () => {
  const source0 = read("components/track-canvas/TrackCanvasBlockLocoPicker.tsx");
  assert.match(source0, /onBeginBlockSelection\(routeLoco\); onClose\(\)/);
  assert.match(source0, /!blockSelectionActive/);
  assert.match(source0, /disabled: !routeLoco/);
});
test("destinations derive from tracked source and route topology", () => {
  const canvas = read("components/TrackCanvas.tsx");
  assert.match(canvas, /getTrainTrackingState\(\)/);
  assert.match(canvas, /loadMovementRouteCandidates\(await loadAutomationMovement\(\)\)/);
  assert.match(canvas, /route\.fromBlockId === sourceId/);
  assert.match(canvas, /route\.toBlockId !== sourceId/);
  assert.match(canvas, /route\.locoDirection !== "unknown"/);
  assert.match(canvas, /"#ffd43b"/);
  assert.match(canvas, /block\.getBounds\(\)/);
});
test("lime destinations submit candidate Movements to the TrainDriver; other clicks cancel", () => {
  const canvas = read("components/TrackCanvas.tsx");
  assert.match(canvas, /!state\.routes\.some\(route => route\.toBlockId === hit\.id\)/);
  assert.match(canvas, /exitBlockSelection\(\)/);
  assert.match(canvas, /applyMovementRouteCandidate\(createMovementPage\(\), route\)/);
  assert.match(canvas, /wsApi\.request\("trainDriverCommand"/);
  assert.match(canvas, /page\.expectedLocoAddress = state\.loco\.address/);
  assert.match(canvas, /blockSelectionRef\.current && ev\.button === 0/);
});
test("Edit toolbar and E shortcut are locked until selection ends", () => {
  const page = read("LiteLayoutPage.tsx");
  const shortcuts = read("hooks/layout/useLayoutPageShortcuts.ts");
  assert.match(page, /disabled=\{blockSelectionActive\}/);
  assert.match(page, /onBlockSelectionChange=\{setBlockSelectionActive\}/);
  assert.match(page, /blockSelectionActive,/);
  assert.match(shortcuts, /!blockSelectionActive/);
});

test("Canvas selection updates the throttle and prevents overlapping requests", () => {
  const source0 = read("layout/LocoPanel.tsx");
  assert.match(source0, /subscribeDriveToBlockLoco/);
  const source1 = read("components/TrackCanvas.tsx");
  assert.match(source1, /registerDriveToBlockCanvas\(loco =>/);
  assert.match(source1, /setDriveToBlockSelectionActive\(true\)/);
  assert.match(source1, /setDriveToBlockSelectionActive\(false\)/);
  const source2 = read("services/driveToBlockSelection.ts");
  assert.match(source2, /if \(!handler \|\| selecting\) return false/);
});

test("destination selection hint moves to status bar and locks other layout surfaces", () => {
  const source0 = read("components/LayoutStatusBar.tsx");
  assert.match(source0, /inert=\{p.blockSelectionActive\}/);
  assert.match(source0, /p.blockSelectionActive && <Button[\s\S]*onClick=\{p.onEmergencyStop\}/);
  const source1 = read("LiteLayoutPage.tsx");
  assert.match(source1, /lite-layout-toolbar" inert=\{blockSelectionActive\}/);
  assert.match(source1, /lite-panel-resizer-left" inert=\{blockSelectionActive\}/);
  assert.match(source1, /lite-panel-resizer-right" inert=\{blockSelectionActive\}/);
  assert.match(source1, /lite-property-panel" inert=\{blockSelectionActive\}/);
  assert.match(source1, /onEmergencyStop=\{emergencyStopAndCancelSelection\}/);
});

test("E-STOP cancels block selection for repeated clicks and backend E-STOP state", () => {
  const page = read("LiteLayoutPage.tsx");
  const canvas = read("components/TrackCanvas.tsx");
  assert.match(page, /const emergencyStopAndCancelSelection = \(\) => \{/);
  assert.match(page, /setCancelBlockSelectionCounter\(value => value \+ 1\)/);
  assert.match(page, /emergencyStopActive=\{commandCenter\.powerInfo\?\.emergencyStop === true\}/);
  assert.match(canvas, /if \(blockSelectionRef\.current\) exitBlockSelection\(\)/);
  assert.match(canvas, /\[cancelBlockSelectionCounter, emergencyStopActive\]/);
});
