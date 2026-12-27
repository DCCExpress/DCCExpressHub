import test from "node:test";
import assert from "node:assert/strict";
import { load, recordingCanvas } from "./editor-test-runtime.mjs";

const { LayoutView } = await load("models/editor/core/LayoutView");
const { BlockElement } = await load("models/editor/elements/BlockElement");
const { TrackStraightElement } = await load("models/editor/elements/TrackStraightElement");
const { TrackTurnoutLeftElement } = await load("models/editor/elements/TrackTurnoutLeftElement");
const { TrackSignalElement } = await load("models/editor/elements/TrackSignalElement");
const { TrackLevelCrossingElement } = await load("models/editor/elements/TrackLevelCrossingElement");
const { TrackSensorElement } = await load("models/editor/elements/TrackSensorElement");
const { layoutAddressWarnings, inspectProjectIntegrity } = await load("services/layoutIntegrity");
const { drawAddressWarnings, warningAt } = await load("components/track-canvas/trackCanvasWarnings");

test("plan flags invalid and unbound block sensors and turnouts, independent of live feedback", () => {
  const layout = new LayoutView();
  layout.clearAll();
  const rail = new TrackStraightElement(2, 1);
  rail.address = 700;
  const bound = new BlockElement(2, 1);
  bound.sensorAddress = 700;
  const invalid = new BlockElement(6, 1);
  const dangling = new BlockElement(10, 1);
  dangling.sensorAddress = 701;
  const turnout = new TrackTurnoutLeftElement(12, 1);
  turnout.turnoutAddress = 0;
  for (const element of [rail, bound, invalid, dangling, turnout]) {
    layout.addElement(element, element.layerName);
  }
  for (const address of [0, -1, 1.5, 65536]) {
    invalid.sensorAddress = address;
    assert.deepEqual(layoutAddressWarnings(layout).map(w => [w.kind, w.element.id]), [
      ["block", invalid.id], ["block", dangling.id], ["turnout", turnout.id],
    ]);
  }
  invalid.sensorAddress = 700;
  turnout.turnoutAddress = 701;
  assert.deepEqual(layoutAddressWarnings(layout).map(w => w.element.id), [dangling.id]);
  const secondRail = new TrackStraightElement(10, 1);
  secondRail.address = 701;
  layout.addElement(secondRail, secondRail.layerName);
  assert.deepEqual(layoutAddressWarnings(layout), []);
});

test("signal outputs and standalone sensor inputs agree with the report, even on overlapping layers", () => {
  const layout = new LayoutView();
  layout.clearAll();
  const rail = new TrackStraightElement(2, 1);
  const sensor = new TrackSensorElement(2, 1);
  const signal = new TrackSignalElement(2, 1);
  const crossing = new TrackLevelCrossingElement(4, 1);
  crossing.address = 19;
  crossing.signalOutput.address = 0;
  for (const element of [rail, sensor, signal, crossing]) layout.addElement(element, element.layerName);
  for (const address of [0, -1, 1.5, 65536]) {
    sensor.address = address;
    const warnings = layoutAddressWarnings(layout);
    assert.deepEqual(warnings.map(w => w.kind).sort(), ["sensor", "signal", "signal"]);
    const report = inspectProjectIntegrity(layout, [], null);
    for (const w of warnings) {
      assert.ok(w.message.includes("#" + w.element.id));
      assert.ok(report.issues.some(i => i.level === "warning" && i.message === w.message));
    }
    const marks = drawAddressWarnings(recordingCanvas().ctx, warnings, { scale: 1, offsetX: 0, offsetY: 0 }, 32);
    const title = warningAt(marks, 96, 32);
    assert.ok(title.includes("#" + sensor.id));
    assert.ok(title.includes("#" + signal.id));
  }
  sensor.address = 65535;
  signal.signalOutput.address = 11;
  crossing.address = 0;
  crossing.signalOutput.address = 12;
  assert.deepEqual(layoutAddressWarnings(layout), []);
});

test("warning follows rotated block bounds and hover uses screen coordinates", () => {
  const block = new BlockElement(5, 6);
  const warnings = [{ element: block, kind: "block", message: "B 16" }];
  const { ctx } = recordingCanvas();
  const view = { offsetX: 19, offsetY: -10, scale: 1.5 };
  const paint = () => drawAddressWarnings(ctx, warnings, view, 20);
  assert.equal(warningAt(paint(), 19 + 7 * 30, -10 + 6 * 30), "B 16");
  block.setRotation(90);
  block.x = 7;
  const markers = paint();
  const x = 19 + 8 * 30;
  const y = -10 + 5 * 30;
  assert.equal(warningAt(markers, x, y), "B 16");
  assert.equal(warningAt(markers, x - 30, y), "");
  block.visible = false;
  assert.deepEqual(paint(), []);
});
