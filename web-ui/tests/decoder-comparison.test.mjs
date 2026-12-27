import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const code = readFileSync(new URL("../src/domain/decoderComparison.ts", import.meta.url), "utf8");
const {outputText} = ts.transpileModule(code, {
  compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022},
});
const {baselineValues, cvDifference} = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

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
