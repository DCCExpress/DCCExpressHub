import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./editor-test-runtime.mjs";
const { formatLocoTaskStatus, resolveLocoTaskStatus, locoTaskDetail, sequenceLegDetail, taskWaitReason } = await load("services/locoTaskStatus");

test("throttle Stop ends the parent sequence even during dwell, without a speed override or resume", async t => {
  const { wsClient } = await load("services/wsClient");
  const sent = [];
  t.mock.method(wsClient, "send", message => { sent.push(message); return true; });
  const { handleTaskThrottle, endLocoTask } = await load("layout/loco-panel/useLocoTasks");
  sent.length = 0;
  const driver = { taskId: "run-18", movementId: "m", locoAddress: 18, status: "running" };
  const throttle = (task, speed) => handleTaskThrottle(task, speed, 18, "reverse");
  for (const status of ["running", "waiting", "finishing"]) {
    const task = resolveLocoTaskStatus(18, [], [sequence(status, "A1")], status === "waiting" ? [] : [driver]);
    throttle(task, 99);
    throttle(task, 0);
    throttle(task, 1);
    endLocoTask(task, "abort");
    assert.deepEqual(sent.splice(0).map(({ type, data }) => [type, data.action, data.sequenceId]),
      [["getLoco", undefined, undefined], ["movementCommand", "sequenceStop", "s1"],
       ["getLoco", undefined, undefined], ["movementCommand", "sequenceAbort", "s1"]]);
  }
  for (const status of ["running", "waiting", "paused", "stopping"]) {
    throttle(resolveLocoTaskStatus(18, [], [], [{ ...driver, status }]), 126);
  }
  assert.deepEqual(sent.splice(0).map(m => [m.type, m.data.locoAddress]), Array(4).fill(["getLoco", 18]));
  const single = resolveLocoTaskStatus(18, [], [], [driver]);
  throttle(single, 0);
  endLocoTask(single, "abort");
  assert.deepEqual(sent.splice(0).map(({ type, data }) => [type, data.action, data.taskId]),
    [["trainDriverCommand", "stop", "run-18"], ["trainDriverCommand", "abort", "run-18"]]);
  const leg = resolveLocoTaskStatus(18, [movement("Starting")], [], []);
  throttle(leg, 0);
  endLocoTask(leg, "abort");
  assert.deepEqual(sent.map(({ type, data }) => [type, data.action, data.pageId]),
    [["movementCommand", "stop", "sequence-step-s1-3"], ["movementCommand", "abort", "sequence-step-s1-3"]]);
});

const sequence = (status, info) => ({
  sequenceId: "s1", name: "Szabadbattyán–C1", status,
  locoAddress: 18, stepIndex: 4, stepCount: 10, info, error: null,
});
const movement = (info, startedAt = 1) => ({
  pageId: "sequence-step-s1-3",
  state: {
    status: "running", startedAt, stoppedAt: null, locoAddress: 18,
    currentBlockName: "C1", currentBlockId: 21,
    targetBlockName: "S3.2", targetBlockId: 24,
    desiredSpeed: 35, currentResourceKey: null,
    activeRouteResourceKey: null, info, error: null,
  },
});

test("sequential dwell remains active when child Movement is already idle", () => {
  const status = resolveLocoTaskStatus(18, [], [
    sequence("waiting", "Stopped at block #21 · waiting 10 s"),
  ], [], id => id === 21 ? "C1" : `#${id}`);
  assert.ok(status);
  assert.equal(formatLocoTaskStatus(status), "Stopped at C1 · waiting 10 s");
  assert.equal(status.progress, null);
  assert.equal(status.mode, "automatic");
});

test("Quick Route is semi-automatic from preparation to release, sequence ownership takes priority", () => {
  for (const movementId of ["quick-route-loco-18", "quick-route-loco-18-station-abc-100"]) {
    const driver = { taskId: "task", locoAddress: 18, movementId, status: "created" };
    const leg = { ...movement("Waiting for S6.2"), pageId: movementId };
    assert.equal(resolveLocoTaskStatus(18, [], [], [driver]).mode, "semiAutomatic");
    assert.equal(resolveLocoTaskStatus(18, [leg], [], []).mode, "semiAutomatic");
    assert.equal(resolveLocoTaskStatus(18, [leg], [sequence("finishing", "")], []).mode, "automatic");
    assert.equal(resolveLocoTaskStatus(19, [leg], [], [driver]), null);
    for (const status of ["completed", "stopped", "aborted", "error"]) {
      assert.equal(resolveLocoTaskStatus(18, [], [], [{ ...driver, status }]), null);
    }
  }
  assert.equal(resolveLocoTaskStatus(18, [movement("Running")], [], []).mode, "automatic");
});

test("live child sensor wait outranks generic Running route counter", () => {
  const status = resolveLocoTaskStatus(18,
    [movement("Waiting for S3.2")],
    [sequence("running", "Running route 4/10")], []);
  assert.ok(status);
  assert.equal(status.message, "Waiting for S3.2");
  assert.equal(status.progress, "route 4/10");
  assert.equal(formatLocoTaskStatus(status), "Waiting for S3.2 (route 4/10)");
});

test("expanded sequence details show only the active leg of the same locomotive", () => {
  const leg = movement("Waiting for S9.1");
  const detail = (status, item) => sequenceLegDetail(sequence(status, "Running route 4/6"),
    [item], id => "B" + id, (key, values) => [key, values]);
  assert.deepEqual(detail("running", leg), ["ui.locoWaitingFor", { target: "S9.1" }]);
  assert.equal(detail("waiting", leg), "");
  assert.equal(detail("completed", leg), "");
  assert.equal(detail("running", { ...leg, pageId: "quick-route-loco-18" }), "");
  assert.equal(detail("running", { ...leg, state: { ...leg.state, locoAddress: 19 } }), "");
  assert.equal(detail("running", movement("Movement started")), "");
});

test("TaskMan gives a scheduled wait priority over the last leg and resolves the block name", () => {
  const reason = (info, leg) => taskWaitReason(sequence("waiting", info), leg, id => "B" + id, (key, values) => [key, values]);
  assert.deepEqual(reason("Stopped at block #21 · waiting 6 s", movement("Waiting for S9.1").state),
    ["ui.locoDwell", { block: "B21", seconds: "6" }]);
  assert.deepEqual(reason("block_closed:D1"), ["ui.closureWait", { block: "D1" }]);
  assert.deepEqual(locoTaskDetail(resolveLocoTaskStatus(18, [], [sequence("waiting", "block_closed:D1")], []),
    (key, values) => [key, values]), ["ui.closureWait", { block: "D1" }]);
  assert.deepEqual(reason("Restart at block #2 · waiting 10 s"), ["ui.locoRestartWait", { block: "B2", seconds: "10" }]);
  assert.deepEqual(reason("Waiting before departure · 8 s"), ["ui.locoDepartureWait", { seconds: "8" }]);
});

test("TaskMan lists stopped legs waiting for resources without counting a moving train", () => {
  const parent = sequence("running", "Running route 4/6");
  const reason = (info, moving = false) => taskWaitReason(parent, { info, moving }, String, key => key);
  assert.equal(reason("Waiting for safety sensor #14"), "ui.movementRuntimeWaitSafety");
  assert.equal(reason("Waiting for turnout lock"), "ui.locoTurnoutWait");
  assert.equal(reason("Waiting for route authority"), "ui.locoRouteWait");
  assert.equal(reason("Waiting for arrival at C1", true), "");
  assert.equal(reason("Starting from block #21"), "");
  assert.equal(reason("Movement started"), "");
  assert.equal(taskWaitReason(null, movement("Waiting for S3.2").state, String, key => key), "ui.locoWaitingFor");
});

test("TaskMan sequence card keeps live feedback while moving without inflating the wait counter", () => {
  const parent = sequence("running", "Running route 4/6");
  const leg = { info: "Waiting for S5.1", moving: true };
  const t = (key, values) => [key, values];
  assert.deepEqual(taskWaitReason(parent, leg, String, t, "card"), ["ui.locoWaitingFor", { target: "S5.1" }]);
  assert.equal(taskWaitReason(parent, leg, String, t), "");
  assert.equal(taskWaitReason(parent, undefined, String, t, "card"), "");
  assert.deepEqual(taskWaitReason(sequence("waiting", "Stopped at block #3 · waiting 6 s"), leg, () => "C1", t, "card"),
    ["ui.locoDwell", { block: "C1", seconds: "6" }]);
});

test("the panel keeps the driver's live sensor and dwell details between movement snapshots", () => {
  const t = (key, values) => [key, values];
  const driver = { locoAddress: 18, status: "running", info: "Waiting for safety sensor #14" };
  const task = resolveLocoTaskStatus(18, [], [sequence("running", "Running route 4/10")], [driver]);
  assert.deepEqual(locoTaskDetail(task, t), ["ui.movementRuntimeWaitSafety", { sensors: "#14" }]);
  const dwell = resolveLocoTaskStatus(18, [], [sequence("waiting", "Stopped at block #21 · waiting 10 s")], [driver], () => "C1");
  assert.deepEqual(locoTaskDetail(dwell, t), ["ui.locoDwell", { block: "C1", seconds: "10" }]);
});

test("dwell status outranks the completed child's obsolete information", () => {
  const status = resolveLocoTaskStatus(18,
    [movement("Movement completed")],
    [sequence("waiting", "Stopped at block #21 · waiting 10 s")], []);
  assert.equal(status?.message, "Stopped at block #21 · waiting 10 s");
});

test("completed sequences and terminated movements release Manual display", () => {
  assert.equal(resolveLocoTaskStatus(18, [], [sequence("completed", "Sequence completed")], []), null);
  assert.equal(resolveLocoTaskStatus(12, [movement("Waiting for S3.2")], [sequence("running", "Running route 4/10")], []), null);
});

test("ordinary Movement info remains the primary status without a sequence", () => {
  const status = resolveLocoTaskStatus(18, [movement("Waiting for B2")], [], []);
  assert.equal(status?.message, "Waiting for B2");
  assert.equal(status?.progress, null);
});

test("Train Driver pause stays visible outside sequential tasks", () => {
  const driver = {
    taskId: "driver1", movementId: "m1", locoAddress: 18,
    name: "Test", status: "paused",
    info: "Paused by train driver; speed zero requested", error: null, createdAt: 123,
  };
  const status = resolveLocoTaskStatus(18, [], [], [driver]);
  assert.equal(status?.message, driver.info);
});


test("Quick Route needs a stopped locomotive with no active owner, including a station dwell", async () => {
  const { quickRouteBlockReason, quickRouteError } = await load("services/locoTaskStatus");
  const task = (address, status) => resolveLocoTaskStatus(address, [], [
    { ...sequence(status, "A1"), stationRouteId: "station" }
  ], []);
  for (const status of ["running", "waiting", "finishing"]) {
    assert.equal(quickRouteBlockReason(task(18, status), 0), "quickRouteManaged");
    assert.equal(quickRouteBlockReason(task(7, status), 0), null);
  }
  for (const status of ["created", "running", "waiting", "paused", "stopping"]) {
    const driver = { taskId: "driver", movementId: "quick-route-loco-18", locoAddress: 18, status };
    assert.equal(quickRouteBlockReason(resolveLocoTaskStatus(18, [], [], [driver]), 0), "quickRouteManaged");
  }
  assert.equal(quickRouteBlockReason(resolveLocoTaskStatus(18, [movement("Brake")], [], []), 0), "quickRouteManaged");
  for (const status of ["stopped", "completed", "aborted", "error"]) {
    assert.equal(quickRouteBlockReason(task(18, status), 0), null);
    assert.equal(quickRouteBlockReason(task(18, status), 9), "quickRouteMoving");
  }
  assert.equal(quickRouteError("locomotive_already_managed", key => key), "ui.quickRouteManaged");
  assert.equal(quickRouteError("locomotive_moving", key => key), "ui.quickRouteMoving");
  assert.equal(quickRouteError("track_power_off", key => key), "track_power_off");
});

test("station event countdown overrides the card reason, then restores sensor information", () => {
  const t = (key, args) => key === "ui.sequenceWaitDuration" ? args.seconds + " s" : key;
  const parent = { ...sequence("running", "Running route 1/2"), eventProgress: {
    trigger: "beforeDeparture", name: "Engine", function: 6, kind: "on", seconds: 15,
  }};
  const leg = { info: "Waiting for S1", moving: false };
  const expected = "15 s · Engine (F6) · ui.evt_on · ui.evt_beforeDeparture";
  assert.equal(taskWaitReason(parent, leg, String, t, "card"), expected);
  assert.equal(taskWaitReason(parent, leg, String, t), expected);
  assert.equal(locoTaskDetail({ sequence: parent }, t), expected);
  parent.eventProgress = { trigger: "passing", name: null, function: 2, kind: "pulse", seconds: 0 };
  assert.equal(taskWaitReason(parent, leg, String, t, "card"), "F2 · ui.evt_pulse · ui.seqEventPass");
  assert.equal(taskWaitReason({ ...parent, stationRouteId: "station" }, leg, String, t, "card"),
    "F2 · ui.evt_pulse · ui.evt_passing");
  assert.equal(taskWaitReason(parent, leg, String, t), "");
  parent.eventProgress = null;
  assert.equal(taskWaitReason(parent, leg, String, t, "card"), "ui.locoWaitingFor");
});

test("audio actions show the file instead of a decoder function", () => {
  const state = { ...sequence("running", "Running route 1/2"), eventProgress: {
    trigger: "arrived", kind: "playAudio", function: -1, name: "Platform.wav", seconds: 0,
  }};
  assert.equal(taskWaitReason(state, undefined, String, k => k, "card"),
    "Platform.wav · ui.movementActionPlayAudio · ui.evt_arrived");
});

test("station departure phases appear on the card until sensor tracking takes over", () => {
  const parent = { ...sequence("running", "Running route 1/2"), stationRouteId: "station" };
  const t = key => key;
  for (const [info,key] of [["Waiting for clear station section","stationClearWait"],
    ["Setting station turnouts","stationSettingTurnouts"], ["Waiting for station turnout alignment","stationAlignmentWait"], ["Station route secured","stationSecured"],
    ["Station departing","stationDeparting"]]) {
    assert.equal(taskWaitReason(parent, { info, moving: false }, String, t, "card"), "ui." + key);
    assert.equal(locoTaskDetail({ sequence: parent, message: info }, t), "ui." + key);
    assert.equal(taskWaitReason(parent, { info, moving: true }, String, t), "");
  }
  parent.eventProgress = {trigger:"beforeDeparture", kind:"playAudio", name:"Platform.wav", seconds:0};
  assert.match(taskWaitReason(parent, undefined, String, t, "card"), /Platform.wav.*stationSecured/);
});

test("a delay shows remaining seconds without a function number", () => {
  const state = { ...sequence("running", "Running route 1/2"), eventProgress: {
    trigger: "arrived", kind: "delay", function: -1, name: null, seconds: 4,
  }};
  assert.equal(taskWaitReason(state, undefined, String, (k,v) => v ? v.seconds + " s" : k, "card"),
    "4 s · ui.movementActionDelay · ui.evt_arrived");
});
