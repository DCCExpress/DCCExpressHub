import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./editor-test-runtime.mjs";

await load("i18n");
const { BlockElement } = await load("models/editor/elements/BlockElement");
const { previewStationRoute } = await load("services/stationRoutePlanner");
const { stationRouteIssue } = await load("components/routes/routeValidation");
const { currentSequenceLeg } = await load("components/movement/SequenceProgress.tsx");
const { locoTaskDetail, resolveLocoTaskStatus, stationLegLabel, taskWaitReason } = await load("services/locoTaskStatus");
const layout = {
  blocks: { elements: [1, 2, 3, 4].map(id =>
    Object.assign(new BlockElement(1, 1), { id, stationId: id < 3 ? "home" : "away" })) },
};
const line = { fromStationId: "home", toStationId: "away", via: [] };
const path = (fromBlockId, toBlockId) => ({
  fromBlockId, toBlockId, locoDirection: "forward",
  blockPath: [fromBlockId, toBlockId].map(id => ({ id, name: "B" + id })),
});

test("station card requires a return from the actual platform and preview includes both legs", () => {
  const table = [path(1, 3), path(1, 4), path(4, 2)];
  const plans = previewStationRoute(layout, line, 2, table);
  assert.deepEqual(plans.map(p => p.blockIds), [[1, 4], [4, 2]]);
  assert.equal(previewStationRoute(layout, { ...line, repeat: true }, 2, table).length, 0);
  assert.deepEqual(previewStationRoute(layout, { ...line, shuttle: false }, 2, table), plans);
  assert.deepEqual(previewStationRoute(layout, line, 2, [path(1, 3)]), []);
  const reverseOnly = [path(3, 1), path(1, 4)];
  assert.deepEqual(previewStationRoute(layout, line, 2, reverseOnly).map(p => p.blockIds), [[3, 1], [1, 4]]);
  assert.equal(stationRouteIssue(layout, line, table, c => c.fromBlockId === 4 ? "bad turnout" : undefined), "bad turnout");
  assert.equal(stationRouteIssue(layout, line, table, c => c.toBlockId === 3 ? "bad turnout" : undefined), undefined);
});

const state = {
  sequenceId: "task-1", stationRouteId: "line", stationFrom: "Depot", stationTo: "Central",
  currentBlockId: 3, targetBlockId: null, status: "waiting", stepIndex: 2, stepCount: 2,
  locoAddress: 8, info: "Waiting for an available platform at Central",
};

test("shuttle waits keep automatic controls, live leg and a localized TaskMan reason without a child", () => {
  const t = (key, values) => [key, values];
  const task = resolveLocoTaskStatus(8, [], [state], []);
  assert.equal(task.mode, "automatic");
  assert.equal(stationLegLabel(task.sequence), "Depot → Central");
  assert.deepEqual(locoTaskDetail(task, t), ["ui.stationPlatformWait", { station: "Central" }]);
  assert.deepEqual(taskWaitReason(state, undefined, String, t), locoTaskDetail(task, t));
  const leg = currentSequenceLeg(undefined, { ...state, info: "Stopped at Depot · waiting 2 s" }, null, layout);
  assert.deepEqual(leg, { current: 3, target: undefined, seconds: "2" });
  const running = { ...state, status: "running", targetBlockId: 2 };
  assert.equal(currentSequenceLeg(undefined, running, null, layout).target, 2);
  const diverted = { pageId: "sequence-step-station-123-out", state: { currentBlockId: 4, targetBlockId: 1 } };
  assert.deepEqual(currentSequenceLeg(undefined, running, diverted, layout), { current: 4, target: 1, seconds: undefined });
});

test("view-only controls follow the running template, not other routes or completed runs", async () => {
  const { activeRun, movementRuns } = await load("components/movement/useMovementRuns");
  for (const status of ["running", "waiting", "finishing"]) {
    const sequence = { sequenceId: "morning", status };
    const station = { sequenceId: "trip-1", stationRouteId: "line", status };
    const done = { ...station, sequenceId: "trip-2", status: "completed" };
    const runs = movementRuns([sequence, station, done], []);
    assert.equal(activeRun(sequence), true);
    assert.equal(runs.stationRuns("line").active, true);
    assert.equal(runs.stationRuns("copy").active, false);
    assert.equal(runs.stationRuns("morning").active, false);
    assert.equal(movementRuns([done], []).stationRuns("line").active, false);
  }
  for (const status of ["stopped", "aborted", "error", "completed"]) {
    assert.equal(activeRun({ status }), false);
  }
  const task = { pageId: "quick-route-loco-3-station-old-1", state: { status: "stopping" } };
  assert.equal(movementRuns([], [task]).stationRuns("old").active, true);
});

test("two trains sharing a station template retain independent controls and reconnect cleanly", async t => {
  const { wsClient } = await load("services/wsClient");
  const { getSequentialMovementStates } = await load("services/sequentialMovementStates");
  const sent = [];
  t.mock.method(wsClient, "send", command => { sent.push(command.data); return true; });
  const { endLocoTask } = await load("layout/loco-panel/useLocoTasks");
  sent.length = 0;
  let message, status;
  t.mock.method(wsClient, "subscribeMessages", callback => { message = callback; });
  t.mock.method(wsClient, "subscribeStatus", callback => { status = callback; });
  assert.deepEqual(getSequentialMovementStates(), []);
  status("connected");
  assert.equal(sent.shift().action, "sequenceSnapshot");
  const other = { ...state, sequenceId: "task-2", locoAddress: 9, finishAfterCycle: true };
  message({ type: "movementResponse", data: { action: "sequenceSnapshot", ok: true, extra: { states: [state, other] } } });
  assert.equal(getSequentialMovementStates().length, 2);
  endLocoTask(resolveLocoTaskStatus(9, [], getSequentialMovementStates(), []), "stop");
  endLocoTask(resolveLocoTaskStatus(8, [], getSequentialMovementStates(), []), "abort");
  assert.deepEqual(sent.map(s => [s.action, s.sequenceId]), [["sequenceStop", "task-2"], ["sequenceAbort", "task-1"]]);
  message({ type: "sequentialMovementStateChanged", data: { ...state, status: "aborted" } });
  assert.equal(getSequentialMovementStates().length, 2);
  message({ type: "sequentialMovementStateChanged", data: { ...other, status: "stopped" } });
  assert.deepEqual(getSequentialMovementStates().map(s => s.sequenceId), ["task-2"]);
  status("disconnected");
  assert.deepEqual(getSequentialMovementStates(), []);
});

test("station VIA countdown shows the actual block and keeps automatic control during a live child", () => {
  const parent = { ...state, currentBlockId: 2, targetBlockId: 4, info: "Stopped at block #2 · waiting 8 s" };
  const child = { pageId: "sequence-step-station-demo-out", state: {
    status: "running", locoAddress: 8, currentBlockId: 2, targetBlockId: null, moving: false, info: "Arrived: B2"
  } };
  const t = (key, values) => [key, values];
  const blockName = id => "B" + id;
  const task = resolveLocoTaskStatus(8, [child], [parent], [], blockName);
  assert.equal(task.mode, "automatic");
  assert.deepEqual(currentSequenceLeg(undefined, parent, child, layout), { current: 2, target: undefined, seconds: "8" });
  assert.deepEqual(locoTaskDetail(task, t), ["ui.locoDwell", { block: "B2", seconds: "8" }]);
  assert.deepEqual(taskWaitReason(parent, child.state, blockName, t), locoTaskDetail(task, t));
});

test("a VIA hold for onward clearance has a localized reason distinct from timed dwell", () => {
  const waiting = { ...state, info: "Waiting at block #3 for a clear route to the next stop" };
  const t = (key, values) => [key, values];
  const name = id => "B" + id;
  const expected = ["ui.stationSectionWait", { block: "B3" }];
  assert.deepEqual(taskWaitReason(waiting, undefined, name, t), expected);
  assert.deepEqual(locoTaskDetail(resolveLocoTaskStatus(8, [], [waiting], [], name), t), expected);
});
