import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./editor-test-runtime.mjs";

const { stationBlockState, stationStartOptions, stationSourceKey, stationSources, stationTarget } = await load("services/stationShuttlePlan");
const route = { fromStationId: "A", toStationId: "B", via: [] };
const station = id => new Set({ A: [1, 2, 3], B: [4, 5, 6], C: [8, 9] }[id]);
const path = (...ids) => ({
  fromBlockId: ids[0], toBlockId: ids.at(-1), locoDirection: "forward", blockPath: ids.map(id => ({ id })),
});
const loco = (locoAddress, currentBlockId, confidence = "certain") => ({ locoAddress, currentBlockId, confidence });
const options = (paths, overrides = {}, reverse = false, check = () => undefined) =>
  stationStartOptions({ ...route, ...overrides }, reverse, station, paths, check);

test("all station tasks exclude destinations without a return, including old one-way settings", () => {
  const paths = [path(1, 4), path(1, 5), path(5, 2)];
  assert.deepEqual(options(paths, { shuttle: false }).outbound, [paths[1]]);
  assert.deepEqual(options(paths).outbound, [paths[1]]);
  assert.deepEqual(options(paths).inbound, [paths[2]]);
});

test("known congestion may queue a shuttle, unknown occupancy alone cannot trigger a start", () => {
  const paths = [path(1, 4), path(1, 5), path(1, 6)];
  const status = id => ({ 4: "unknown", 5: "busy", 6: "free" })[id];
  assert.deepEqual(stationTarget(paths, status), { selectedCandidate: paths[2], waiting: false });
  assert.deepEqual(stationTarget(paths.slice(0, 2), status), { selectedCandidate: paths[1], waiting: true });
  assert.equal(stationTarget(paths.slice(0, 1), status).selectedCandidate, undefined);
});

test("reed shuttles can start before the first pulse at a VIA stop and destination", () => {
  const paths = [path(1, 8, 4), path(4, 8, 1)];
  const plan = options(paths, { via: [
    { type: "station", targetId: "C", wait: { waitMode: "fixed", waitSeconds: 1 } },
  ] });
  const sensors = new Map();
  const target = reed => stationTarget(plan.outbound, id =>
    stationBlockState({ id, sensorAddress: id + 10, locoAddress: 0 },
      { reed, sensors, tracked: [], reserved: new Set() }), plan.firstStops);
  assert.deepEqual(target(true), { selectedCandidate: paths[0], waiting: false });
  assert.equal(target(false).selectedCandidate, undefined);
  sensors.set(14, false);
  assert.equal(target(false).selectedCandidate, undefined);
  sensors.set(18, true);
  assert.equal(target(false).waiting, true);
  assert.equal(target(true).waiting, false);
  sensors.set(18, false);
  assert.deepEqual(target(false), { selectedCandidate: paths[0], waiting: false });
});

test("reed starts still require wiring and Dispatcher data and respect train locations and locks", () => {
  const feedback = { reed: true, sensors: new Map(), tracked: [], reserved: new Set() };
  const block = { id: 4, sensorAddress: 14, locoAddress: 0 };
  assert.equal(stationBlockState(undefined, feedback), "unknown");
  assert.equal(stationBlockState({ ...block, sensorAddress: 0 }, feedback), "unknown");
  assert.equal(stationBlockState(block, { ...feedback, reserved: undefined }), "unknown");
  assert.equal(stationBlockState({ ...block, locoAddress: 7 }, feedback), "busy");
  assert.equal(stationBlockState(block, { ...feedback, tracked: [loco(7, 4)] }), "busy");
  const paths = [path(1, 4), path(1, 5)];
  const choose = () => stationTarget(paths, id => stationBlockState({ ...block, id, sensorAddress: id + 10 }, feedback));
  feedback.reserved.add(4);
  assert.deepEqual(choose(), { selectedCandidate: paths[1], waiting: false });
  feedback.reserved.add(5);
  assert.deepEqual(choose(), { selectedCandidate: paths[0], waiting: true });
});

test("open station cards can react to a late detection mode change without a sensor event", async () => {
  const { BlockElement } = await load("models/editor/elements/BlockElement");
  const original = BlockElement.reedDetectionMode;
  const updates = [];
  const unsubscribe = BlockElement.subscribeDetectionMode(() => updates.push(BlockElement.reedDetectionMode));
  try {
    BlockElement.reedDetectionMode = !original;
    BlockElement.reedDetectionMode = !original;
    unsubscribe();
    BlockElement.reedDetectionMode = original;
    assert.deepEqual(updates, [!original]);
  } finally {
    unsubscribe();
    BlockElement.reedDetectionMode = original;
  }
});

test("continuous shuttles exclude a chain of dead ends but keep a cycle through different platforms", () => {
  const deadEnd = [path(1, 4), path(4, 2), path(2, 5), path(5, 3)];
  assert.deepEqual(options(deadEnd, { repeat: true }).outbound, []);
  const cycle = [...deadEnd, path(3, 6), path(6, 1)];
  const plan = options(cycle, { repeat: true });
  assert.deepEqual(plan.outbound, [cycle[0], cycle[2], cycle[4]]);
  assert.deepEqual(plan.inbound, [cycle[1], cycle[3], cycle[5]]);
});

test("shuttles validate wiring in both directions before choosing an arrival platform", () => {
  const paths = [path(1, 4), path(4, 1), path(1, 5), path(5, 1)];
  const plan = options(paths, {}, false, c => c === paths[1] ? "missing turnout address" : undefined);
  assert.equal(plan.errors.get(paths[1]), "missing turnout address");
  assert.deepEqual(plan.outbound, [paths[2]]);
  assert.deepEqual(plan.inbound, [paths[3]]);
});

test("a reverse start reverses ordered VIA checkpoints and the station roles", () => {
  const a = path(1, 7, 8, 5), b = path(5, 9, 7, 1);
  const via = [{ type: "block", targetId: "7" }, { type: "station", targetId: "C" }];
  const invalid = [{ ...a, locoDirection: "unknown" }, path(5, 7, 9, 1), path(1, 8, 7, 5)];
  const plan = options([a, b, ...invalid], { via }, true);
  assert.deepEqual(plan.home, station("B"));
  assert.deepEqual(plan.outbound, [b]);
  assert.deepEqual(plan.inbound, [a]);
});

test("only a single idle, uniquely tracked locomotive with a viable route is preselected", () => {
  const plan = options([path(1, 4), path(4, 1), path(2, 4)]);
  const a = loco(10, 1), b = loco(11, 2);
  const tracked = [a, b, loco(12, 3), loco(13, 4)];
  assert.equal(stationSources(tracked, plan, () => true).soleSource, null);
  const selected = stationSources(tracked, plan, address => address !== 11);
  assert.deepEqual(selected.eligible, [a]);
  assert.equal(selected.soleSource, stationSourceKey(a));
  assert.notEqual(selected.soleSource, stationSourceKey(loco(10, 2)));
  assert.notEqual(selected.soleSource, stationSourceKey(loco(99, 1)));
  assert.deepEqual(stationSources([a, loco(14, 1), loco(15, 2, "likely")], plan, () => true).eligible, []);
});

test("station task binds by roster ID, follows an address change and departs from either endpoint", async () => {
  const { stationDeparture } = await load("services/stationShuttlePlan");
  const task = { ...route, locoId: "engine" };
  const engine = { id: "engine", address: 17 };
  const origin = (block, reverse = false, patch = {}) => stationDeparture(
    { ...task, allowReverse: reverse }, engine,
    [{ ...loco(17, block), locoId: "engine", ...patch }], id => ["", "A", "B", "C"][id]);
  assert.deepEqual(origin(1), { block: 1, reverse: false });
  assert.deepEqual(origin(2), { block: 2, reverse: true });
  assert.deepEqual(origin(2, true), { block: 2, reverse: true });
  assert.equal(origin(3, true), null);
  assert.equal(origin(1, false, { locoId: "other" }), null);
  assert.equal(origin(1, false, { locoAddress: 3 }), null);
  assert.equal(origin(1, false, { confidence: "uncertain" }), null);
});

test("independent return via uses travel order even when launched from B, empty return means AUTO", () => {
  const out = path(1, 7, 4), back = path(4, 8, 6, 1), mirror = path(4, 7, 1);
  const via = [{ type:"block", targetId:"7" }];
  const returnVia = [{ type:"station", targetId:"C" }, { type:"block", targetId:"6" }];
  const routes = [out, back, mirror, path(4, 6, 8, 1)];
  assert.deepEqual(options(routes, { via, returnVia }).inbound, [back]);
  assert.deepEqual(options(routes, { via, returnVia }, true).outbound, [back]);
  assert.deepEqual(options(routes, { via, returnVia }, true).inbound, [out]);
  assert.deepEqual(options(routes, { via }).inbound, [mirror]);
  assert.equal(options(routes, { via, returnVia: [] }).inbound.length, 3);
});

test("station queue status follows the first scheduled stop, including mirrored returns and fixed zero", () => {
  const paths = [path(1, 7, 8, 4), path(4, 8, 7, 1)];
  const via = [{ type: "block", targetId: "7" },
    { type: "station", targetId: "C", wait: { waitMode: "fixed", waitSeconds: 0 } }];
  function queue(plan, busy) {
    return stationTarget(plan.outbound, id => busy.includes(id) ? "busy" : "free", plan.firstStops).waiting;
  }
  const plan = options(paths, { via });
  assert.equal(queue(plan, [4]), false);
  assert.equal(queue(plan, [8]), true);
  assert.equal(queue(plan, [7]), true);
  const reverse = options(paths, { via }, true);
  assert.equal(queue(reverse, [7, 1]), false);
  assert.equal(queue(reverse, [8]), true);
  assert.equal(queue(options(paths, { via, returnVia: [] }, true), [1]), true);
  assert.equal(queue(options(paths, { via: [{ type: "station", targetId: "C", behavior: "stop" }] }), [4]), true);
  assert.equal(stationTarget(plan.outbound, id => id === 8 ? "unknown" : "free", plan.firstStops).selectedCandidate, undefined);
});
