import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./editor-test-runtime.mjs";

await load("i18n");
const { currentSequenceStepIndex, currentSequenceLeg } = await load("components/movement/SequenceProgress.tsx");
const { BlockElement } = await load("models/editor/elements/BlockElement");

const sequence = {
  shuttle: true,
  steps: [1, 2, 3, 4, 5, 6].map(blockId => ({ blockId, waitMode: "fixed", waitSeconds: 0 })),
};

function progress(stepIndex, detectedId, status = "running", plan = sequence) {
  const block = Object.assign(new BlockElement(1, 1), { id: detectedId, locoAddress: 3 });
  return currentSequenceStepIndex(plan, { stepIndex, status, locoAddress: 3 }, { blocks: { elements: [block] } });
}

test("a shuttle highlights only the current visit on either side of the turnaround", () => {
  assert.equal(progress(3, 4), 3);
  assert.equal(progress(7, 4), 7);
  assert.equal(progress(8, 4), 7);
  assert.equal(progress(10, 1, "finishing"), 10);
});

test("detection advances within a pass-through leg but cannot skip a stop or a wait", () => {
  const plan = { ...sequence, steps: sequence.steps.map(step =>
    step.blockId === 2 ? { ...step, waitMode: "pass" } : step) };
  assert.equal(progress(1, 3, "running", plan), 2);
  assert.equal(progress(1, 4, "running", plan), 0);
  assert.equal(progress(6, 5, "waiting"), 5);
  const block = Object.assign(new BlockElement(1, 1), { id: 2, locoAddress: 3 });
  assert.equal(currentSequenceStepIndex(plan, { stepIndex: 1, status: "waiting", locoAddress: 3,
    info: "block_closed:C" }, { blocks: { elements: [block] } }), 1);
});

test("use confirmed progress without detection and clear the highlight when inactive", () => {
  assert.equal(progress(8, 99), 7);
  assert.equal(progress(0, 1), null);
  assert.equal(progress(8, 4, "stopped"), null);
});

const layout = { blocks: { elements: [] } };
const live = { pageId: "sequence-step-test-1", state: { currentBlockId: 2, targetBlockId: 42 } };

test("TaskMan shows just the live transition, including VIA blocks, and follows shuttle return checkpoints", () => {
  const state = { stepIndex: 2, status: "running", locoAddress: 3 };
  assert.deepEqual(currentSequenceLeg(sequence, state, live, layout),
    { current: 2, target: 42, seconds: undefined });
  assert.deepEqual(currentSequenceLeg(sequence, { ...state, stepIndex: 7 }, null, layout),
    { current: 5, target: 4, seconds: undefined });
  const approach = { ...state, info: "Approaching sequence start block" };
  assert.equal(currentSequenceLeg(sequence, approach, null, layout).target, undefined);
  assert.equal(currentSequenceLeg(undefined, approach, live, layout).target, 42);
});

test("TaskMan uses the scheduled stop instead of stale running data during waits", () => {
  const wait = info => currentSequenceLeg(sequence, { stepIndex: 3, status: "waiting", info }, live, layout);
  assert.deepEqual(wait("Stopped at block #3 · waiting 6 s"), { current: 3, target: undefined, seconds: "6" });
  assert.deepEqual(wait("Restart at block #1 · waiting 12 s"), { current: 1, target: undefined, seconds: "12" });
  assert.deepEqual(wait("block_closed:C"), { current: 2, target: undefined, seconds: undefined });
  assert.deepEqual(wait("Waiting before departure · 8 s"), { current: 3, target: undefined, seconds: "8" });
});
