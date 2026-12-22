import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { precisionCheckSummary } = await load("domain/precisionCheckSummary");

test("precision overview separates warnings while counting all checked combinations", () => {
  const rows = [10, 12].flatMap(address => ["forward", "reverse"].flatMap(direction =>
    Array.from({length: 9}, (_, index) => ({address, direction, block: String(index), error: null}))));
  const result = precisionCheckSummary(rows);
  assert.deepEqual(result.counts, {trains: 2, blocks: 9, directions: 2});
  assert.equal(result.passed.length, 36);
  assert.equal(result.issues.length, 0);
  rows[12].error = "train_size";
  const mixed = precisionCheckSummary(rows);
  assert.deepEqual(mixed.issues, [rows[12]]);
  assert.equal(mixed.passed.length, 35);
  assert.equal(precisionCheckSummary(mixed.issues).passed.length, 0);
  assert.deepEqual(precisionCheckSummary([]).counts, {trains: 0, blocks: 0, directions: 0});
});
