import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { AutomationButtonElement, automationButtonMode } = await load("models/editor/elements/AutomationButtonElement");
const { LayoutView } = await load("models/editor/core/LayoutView");
const { getTrackCanvasHitElement } = await load("components/track-canvas/trackCanvasRuntimeHitTest");

test("automation button saves only selections, clones independently and respects hidden layers", () => {
  const view = new LayoutView();
  const button = new AutomationButtonElement(5, 6);
  button.name = "Morning";
  button.stationRouteIds = ["route-1"];
  button.sequenceIds = ["s", "s", "deleted"];
  button.mode = "flag";
  button.onPress = () => assert.fail("runtime handler was copied");
  view.addElement(button);
  assert.equal(view.buttons.elements[0], button);
  const loaded = LayoutView.fromJSON(JSON.parse(JSON.stringify(view)));
  const copy = loaded.buttons.elements[0];
  assert.ok(copy instanceof AutomationButtonElement);
  assert.equal(copy.id, button.id);
  assert.equal(copy.name, "Morning");
  assert.deepEqual(copy.sequenceIds, ["s", "deleted"]);
  assert.deepEqual(copy.stationRouteIds, ["route-1"]);
  assert.equal(copy.mode, "start");
  assert.equal(copy.onPress, undefined);
  const clone = copy.clone();
  loaded.addElement(clone);
  assert.notEqual(clone.id, copy.id);
  clone.sequenceIds.pop();
  assert.equal(copy.sequenceIds.length, 2);
  assert.equal(getTrackCanvasHitElement(loaded, 6, 6, false), copy);
  loaded.buttons.visible = false;
  assert.equal(getTrackCanvasHitElement(loaded, 6, 6, false), null);
});

test("global flag follows unrelated station, sequence and waiting tasks until all end", () => {
  const state = { sequenceId: "started-on-another-client", repeat: true, status: "running" };
  const station = { ...state, sequenceId: "other", stationRouteId: "remote", status: "waiting" };
  assert.equal(automationButtonMode([], false), "busy");
  assert.equal(automationButtonMode([], true), "start");
  assert.equal(automationButtonMode([state], true), "flag");
  assert.equal(automationButtonMode([station], true), "flag");
  assert.equal(automationButtonMode([{ ...state, finishAfterCycle: true }, station], true), "flag");
  assert.equal(automationButtonMode([{ ...state, repeat: false }, { ...station, finishAfterCycle: true }], true), "ending");
  assert.equal(automationButtonMode([{ ...state, status: "finishing" }], true), "ending");
  assert.equal(automationButtonMode(["completed", "stopped", "aborted", "error"].map(status => ({ ...state, status })), true), "start");
});
