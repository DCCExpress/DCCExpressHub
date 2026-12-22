import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { compileSegments, routeSegment } = await load("components/routes/sequentialRouteSelection");
const steps = ids => ids.map((blockId, index) => ({
  blockId, direction: "forward", waitMode: index % 3 ? "pass" : "fixed",
}));
function route(variantId, ids) {
  return {
    variantId, fromBlockId: ids[0], toBlockId: ids.at(-1), locoDirection: "forward",
    blockPath: ids.map((id, nodeIndex) => ({ id, nodeIndex })),
    edgePath: ids.slice(1).map(() => ({ locoDirection: "forward" })),
  };
}
const direct = route("direct", [7, 19, 20, 1]);
const loop = route("loop", [7, 19, 20, 3, 5, 21, 1]);
const back = route("back", [1, 21, 17, 7]);
const leg = steps([7, 19, 20, 1]);

test("exact paths beat detours independently on both sides of a stop", () => {
  const full = steps([7, 19, 20, 1, 21, 17, 7]);
  const table = [loop, direct, back];
  const saved = compileSegments(table, full, String);
  assert.deepEqual(saved.map(s => [s.endStepIndex, s.routeRef.variantId]), [[3, "direct"], [6, "back"]]);
  assert.deepEqual(compileSegments(table, full, String, saved), saved);
});
test("a unique ordered fallback keeps all intermediate blocks and survives new alternatives", () => {
  const saved = compileSegments([loop], leg, String);
  assert.deepEqual(saved[0].routeRef.viaBlockIds, [19, 20, 3, 5, 21]);
  assert.deepEqual(compileSegments([direct, loop], leg, String, saved), saved);
});
test("physical ties require selection and a missing saved path cannot silently reroute", () => {
  const other = route("other", [7, 19, 20, 1]);
  const choices = [];
  assert.throws(() => compileSegments([loop, direct, other], leg, String, [], choices));
  assert.deepEqual(choices[0].candidates, [direct, other]);
  const saved = [routeSegment(other, 3, "forward")];
  assert.deepEqual(compileSegments([direct, other], leg, String, saved), saved);
  assert.throws(() => compileSegments([direct], leg, String, saved));
});
test("direction and checkpoint order still constrain exact and fallback routes", () => {
  const flipped = route("flip", [7, 19, 20, 1]);
  flipped.edgePath[0].referenceDirections = { arrival: "reverse" };
  assert.throws(() => compileSegments([flipped, route("wrong", [7, 20, 19, 1])], leg, String));
});
test("legacy references remain usable only if the server can resolve them uniquely", () => {
  const legacy = { ...direct, variantId: undefined };
  assert.equal(compileSegments([legacy], leg, String).length, 1);
  assert.throws(() => compileSegments([legacy, { ...loop, variantId: undefined }], leg, String));
});
