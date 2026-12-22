import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { trialSettingsChanged } = await load("domain/brakingTrialSettings");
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
