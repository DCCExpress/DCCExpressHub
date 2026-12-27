import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./editor-test-runtime.mjs";

const { stationEditorChoices } = await load("services/stationRoutePlanner");
const blocks = ["A", "A", "B", "B", "C", "D", "E", "E", "F", null]
  .map((stationId, i) => ({ id: i + 1, stationId }));
const path = (...ids) => ({
  fromBlockId: ids[0], toBlockId: ids.at(-1), locoDirection: "forward",
  blockPath: ids.map(id => ({ id })), edgePath: ids.slice(1).map(() => ({ locoDirection: "forward" })),
});
const block = targetId => ({ type: "block", targetId: String(targetId), behavior: "pass" });
const station = targetId => ({ type: "station", targetId, behavior: "pass" });
const choices = (table, patch = {}, check = () => undefined) =>
  stationEditorChoices({ fromStationId: "A", toStationId: "B", via: [], ...patch }, blocks, table, check);

test("destinations need complete, connected out-and-back paths and valid wiring", () => {
  const table = [
    path(1,3), path(3,1),                 // B
    path(1,5),                            // C: no return
    path(1,10), path(10,6), path(6,1),    // D: two pieces do not make a route
    path(1,7), path(8,2),                 // E: incompatible platforms at both ends
    path(1,9), path(9,1),                 // F: wiring error on return
    path(1,2), path(2,1),
  ];
  const result = choices(table, { toStationId: "" }, p => p.fromBlockId === 9 ? "broken" : undefined);
  assert.deepEqual([...result.destinations], ["B"]);
  assert.equal(choices([], {}).destinations.size, 0);
});

test("reject an intermediate reversal but allow a valid local reference change", () => {
  const out = path(1,5,3);
  out.edgePath[1].locoDirection = "reverse";
  out.arrivalDirection = "reverse";
  const table = [out, path(3,5,1)];
  assert.equal(choices(table).destinations.size, 0);
  assert.equal(choices(table).outbound[0].block.size, 0);
  out.edgePath[0].referenceDirections = { departure: "forward", arrival: "reverse" };
  assert.deepEqual([...choices(table).destinations], ["B"]);
  assert.deepEqual([...choices(table).outbound[0].block], ["5"]);
  table[1].edgePath[1].locoDirection = "reverse";
  assert.equal(choices(table, { returnVia: [] }).destinations.size, 0);
});

test("mirrored VIA options require a viable reverse visit, including the actual platform at a VIA station", () => {
  const table = [path(1,5,7,10,3), path(3,10,8,6,1)];
  const result = choices(table);
  assert.deepEqual([...result.outbound[0].block], ["10"]);
  assert.deepEqual([...result.outbound[0].station], ["E"]);
  assert.equal(choices(table, { via: [station("C")] }).destinations.size, 0);
  const own = choices(table, { returnVia: [] });
  assert.deepEqual([...own.outbound[0].block], ["5", "7", "10"]);
  assert.deepEqual([...own.inbound[0].station], ["E", "D"]);
});

test("custom VIA lists constrain each other and use ordered complete paths, even with unfinished rows", () => {
  const table = [path(1,5,7,3), path(3,8,6,1), path(2,9,4), path(4,10,2)];
  const draft = { via: [block(""), station("E")], returnVia: [block(""), block(6)] };
  const result = choices(table, draft);
  assert.deepEqual([...result.outbound[0].block], ["5"]);
  assert.deepEqual([...result.inbound[0].block], ["8"]);
  assert.deepEqual([...result.inbound[0].station], ["E"]);
  assert.equal(result.outbound[2].block.size, 0);
  assert.equal(choices(table, { via: [block(9)], returnVia: [block(6)] }).destinations.size, 0);
  assert.equal(choices(table, { via: [block(7), block(5)], returnVia: [] }).destinations.size, 0);
  assert.deepEqual([...choices(table, { via: [], returnVia: [block(6)] }).outbound[0].block], ["5", "7"]);
});

test("repeat removes dead ends and VIA choices that would break the cycle", () => {
  const table = [path(1,5,3), path(3,5,2)];
  assert.deepEqual([...choices(table).destinations], ["B"]);
  assert.equal(choices(table, { repeat: true }).destinations.size, 0);
  const cyclic = choices([...table, path(2,6,4), path(4,6,2)], { repeat: true });
  assert.deepEqual([...cyclic.destinations], ["B"]);
  assert.deepEqual([...cyclic.outbound[0].block], ["6"]);
});
