import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { approachSpeedDifference, trialSettingsChanged, trialLocomotiveLength, brakingMeasurementMode, brakingPositionCheck, brakingRouteDistance } = await load("domain/brakingTrialSettings");

test("approach comparisons use the trial as reference and include both 5% boundaries", () => {
  assert.deepEqual(approachSpeedDifference(80, 84), { delta: 4, percent: 5, withinTolerance: true });
  assert.deepEqual(approachSpeedDifference(80, 76), { delta: -4, percent: -5, withinTolerance: true });
  assert.deepEqual(approachSpeedDifference(80, 72), { delta: -8, percent: -10, withinTolerance: false });
  assert.equal(approachSpeedDifference(80, 85).withinTolerance, false);
  for (const invalid of [null, undefined, 0, -1, NaN, Infinity]) {
    assert.equal(approachSpeedDifference(80, invalid), null);
    assert.equal(approachSpeedDifference(invalid, 80), null);
  }
});

const forward = { direction: "forward", dccStep: 48, samples: 2 };
const reverse = { direction: "reverse", dccStep: 48, samples: 1 };
const trial = { direction: "reverse", speedStep: 48, profile: [forward, reverse], holdReason: "predicted" };

test("the last required fine-tuning stop can approve both directions, including at zero delay", () => {
  const mode = brakingMeasurementMode({ ...trial, commandedRampSeconds: 0 });
  assert.equal(mode.refinement, true);
  assert.equal(mode.baseline, false);
  assert.equal(mode.canApproveWithSample, true);
  for (const profile of [[forward], [reverse], [{ ...forward, samples: 1 }, reverse], [{ ...forward, dccStep: 24 }, reverse]]) {
    assert.equal(brakingMeasurementMode({ ...trial, profile }).canApproveWithSample, false);
  }
});

test("a speed guard only permits skipping, while other invalid stops cannot be recorded or skipped", () => {
  for (const holdReason of ["speed_changed", "too_fast", "invalid_duration", "invalid_geometry", "missing_input", "inconsistent", undefined]) {
    const mode = brakingMeasurementMode({ ...trial, holdReason });
    assert.equal(mode.skip, holdReason === "speed_changed");
    assert.equal(mode.baseline || mode.refinement || mode.canApproveWithSample, false);
  }
});

test("a manual baseline replacement supersedes verification only for the requested direction", () => {
  const waiting = { ...reverse, samples: 2, nextHold: { reason: "verifying" } };
  const checking = { ...trial, profile: [forward, waiting] };
  assert.equal(brakingMeasurementMode(checking).verifying, true);
  assert.equal(brakingMeasurementMode(checking).canApproveWithSample, false);
  assert.equal(brakingMeasurementMode({ ...checking, pendingBaseline: "forward" }).verifying, true);
  const replacement = brakingMeasurementMode({ ...checking, holdReason: "baseline", pendingBaseline: "reverse" });
  assert.equal(replacement.baseline, true);
  assert.equal(replacement.verifying, false);
  assert.equal(replacement.canApproveWithSample, false);
  assert.equal(brakingMeasurementMode({ ...trial, pendingBaseline: "forward" }).canApproveWithSample, false);
  assert.equal(brakingMeasurementMode({ ...trial, holdReason: "verifying" }).canApproveWithSample, false);
});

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
    { locomotiveLengthMm: 150 }, { trainDetectionOffsetMm: 10 }]) {
    const draft = { ...saved, ...patch };
    assert.ok(trialSettingsChanged(draft, saved));
    assert.equal(trialSettingsChanged(draft, { ...draft }), false);
  }
});

test("solo trials ignore wagons, total length, consist orientation and wagon detection", () => {
  const withWagons = { ...saved, length: 720, locomotiveLengthMm: 140, wagonsLengthMm: 580,
    trainConsistMode: "push", entireTrainDetectable: true };
  assert.equal(trialLocomotiveLength(saved), 140);
  assert.equal(trialLocomotiveLength(withWagons), 140);
  assert.equal(trialSettingsChanged(withWagons, saved), false);
  assert.equal(trialSettingsChanged({ ...withWagons, wagonsLengthMm: 300, length: 440,
    trainConsistMode: "pull", entireTrainDetectable: false }, withWagons), false);
  assert.equal(trialSettingsChanged({ ...withWagons, locomotiveLengthMm: 145 }, withWagons), true);
});

test("trial inputs, unrelated edits and explicit legacy defaults do not require a save", () => {
  assert.equal(trialSettingsChanged({ ...saved, name: "Test", invert: false, cruisingSpeed: 20,
    locomotiveLengthMm: 140, wagonsLengthMm: 0, trainConsistMode: "pull",
    precisionBraking: { sensorDistanceMm: 350 } }, saved), false);
});
