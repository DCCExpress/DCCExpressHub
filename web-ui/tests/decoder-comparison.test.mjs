import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const code = readFileSync(new URL("../src/domain/decoderComparison.ts", import.meta.url), "utf8");
const {outputText} = ts.transpileModule(code, {
  compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022},
});
const {baselineValues, cvDifference, latestCv29, speedStepsMismatch} = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

test("latest successful CV29 survives partial reads and ignores the selected baseline", () => {
  const items = [{3: 7}, {29: 0}, {29: 2}].map((cvValues, i) => ({
    createdAt: String(3-i), reading: {requested: [3,29], cvValues}, isBaseline: i === 2,
  }));
  assert.deepEqual(latestCv29(items), {createdAt: "2", value: 0, steps: "14"});
  items.splice(1,1);
  assert.equal(latestCv29(items).steps, "28/128");
  assert.equal(latestCv29(items.slice(0,1)), null);
});

test("only CV29 bit 1 matters and both sources must be known to warn", () => {
  for (let value = 0; value < 256; value++) {
    const cv = latestCv29([{createdAt: "1", reading: {cvValues: {29: value}}}]);
    assert.equal(speedStepsMismatch(null, cv), false);
    assert.equal(speedStepsMismatch(14, cv), !!(value & 2));
    for (const steps of [28,128]) assert.equal(speedStepsMismatch(steps, cv), !(value & 2));
  }
  assert.equal(speedStepsMismatch(128, null), false);
});

test("a partial locomotive baseline never inherits CVs from the address profile", () => {
  const profile = { cvValues:{3:5,4:15}, identity:{decoderVersion:4,manufacturerId:145} };
  const partial = {3:0,17:205};
  assert.deepEqual(baselineValues(partial,profile), partial);
  assert.deepEqual(baselineValues(undefined,profile), {3:5,4:15,7:4,8:145});
  assert.deepEqual(profile.cvValues, {3:5,4:15});
  assert.deepEqual(baselineValues(undefined,undefined), {});
});

test("only different, known CV values have a direction, including zero", () => {
  assert.equal(cvDifference(0,255),"lower");
  assert.equal(cvDifference(255,0),"higher");
  assert.equal(cvDifference(0,0),undefined);
  assert.equal(cvDifference(undefined,0),undefined);
  assert.equal(cvDifference(0,undefined),undefined);
});
