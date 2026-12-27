import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { trialSettingsChanged, brakingPositionCheck, brakingRouteDistance } = await load("domain/brakingTrialSettings");

test("the full route timing distance cannot follow a shortened or rerouted trial", () => {
  const routeRef = { fromBlockId: 222, viaBlockIds: [226], toBlockId: 207, direction: "forward" };
  const profile = { routeRef, sensorDistanceMm: 2110 };
  assert.equal(brakingRouteDistance(profile, { ...routeRef }), 2110);
  assert.equal(brakingRouteDistance(profile, { ...routeRef, fromBlockId: 226, viaBlockIds: [] }), 0);
  assert.equal(brakingRouteDistance(profile, { ...routeRef, viaBlockIds: [225] }), 0);
  assert.equal(brakingRouteDistance(profile, { ...routeRef, viaBlockIds: [] }), 0);
});

test("a short delayed stop needs confirmation before correction, gross discrepancies block entry", () => {
  const speed = 39.81;
  const hold = 310 / speed;
  assert.equal(brakingPositionCheck(70, speed, 0, false), null);
  assert.equal(brakingPositionCheck(310, speed, hold, false), null);
  assert.equal(brakingPositionCheck(380, speed, hold, false), null);
  assert.equal(brakingPositionCheck(306, speed, hold, false).blocked, false);
  assert.equal(brakingPositionCheck(74, speed, hold, false).blocked, true);
  assert.equal(brakingPositionCheck(230, 90.753, 3.416, false).blocked, true);
  assert.equal(brakingPositionCheck(362, speed, 9.646, true).blocked, false);
  assert.equal(brakingPositionCheck(NaN, speed, hold, false), null);
});
const saved = { id: "a", address: 12, length: 140, maxSpeed: 80 };

test("trial requires a saved locomotive and matching physical settings", () => {
  assert.ok(trialSettingsChanged(saved));
  for (const patch of [{ id: "b" }, { address: 13 }, { invert: true }, { cruisingSpeed: 21 },
    { locomotiveLengthMm: 150 }, { wagonsLengthMm: 170 }, { trainConsistMode: "push" }]) {
    const draft = { ...saved, ...patch };
    assert.ok(trialSettingsChanged(draft, saved));
    assert.equal(trialSettingsChanged(draft, { ...draft }), false);
  }
});

test("trial inputs, unrelated edits and explicit legacy defaults do not require a save", () => {
  assert.equal(trialSettingsChanged({ ...saved, name: "Test", invert: false, cruisingSpeed: 20,
    locomotiveLengthMm: 140, wagonsLengthMm: 0, trainConsistMode: "pull",
    precisionBraking: { sensorDistanceMm: 350 } }, saved), false);
});
