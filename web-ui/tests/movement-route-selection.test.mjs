import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const {applyMovementRouteCandidate} = await load("services/movementRouteCatalog");
const page = {
  actions: [{id: "explicit"}],
  blockRules: [{blockId: 7}, {blockId: 4}],
  safetyRules: [{ignoredSensors: [1003]}],
};
const route = {
  variantId: "via-2",
  locoDirection: "forward",
  blockPath: [7,2,1].map(id => ({id, name: "B" + id, blockType: "station"})),
};

test("changing route keeps explicit actions, discards old safety overrides and never inserts station dwell", () => {
  const saved = applyMovementRouteCandidate(page, route);
  assert.deepEqual(saved.routeRef, {
    fromBlockId: 7, toBlockId: 1, viaBlockIds: [2], direction: "forward", variantId: "via-2",
  });
  assert.deepEqual(saved.actions, [{id: "explicit"}]);
  assert.deepEqual(saved.blockRules, [{blockId: 7}]);
  assert.deepEqual(saved.safetyRules, []);
  assert.deepEqual(page.safetyRules, [{ignoredSensors: [1003]}]);
});

test("unknown direction or a single endpoint cannot create a movement route", () => {
  assert.equal(applyMovementRouteCandidate(page, {...route, locoDirection: "unknown"}).routeRef, null);
  assert.equal(applyMovementRouteCandidate(page, {...route, blockPath: route.blockPath.slice(0,1)}).routeRef, null);
});
