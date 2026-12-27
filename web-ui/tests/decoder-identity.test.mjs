import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function domain(name, modules = {}) {
  const src = readFileSync(
    new URL("../src/domain/" + name + ".ts", import.meta.url),
    "utf8",
  );
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function("exports", "require", outputText)(
    exports,
    (key) => modules[key],
  );
  return exports;
}
const registry = domain("decoderManufacturers");
const {
  identifyDecoder,
  protectedCv,
  mergeIdentity,
  savedDecoderBytes,
  updateLive,
  identificationCvs,
  writeContext,
} = domain("decoderIdentity", { "./decoderManufacturers": registry });
const ms480 = { 7: 4, 8: 145, 65: 241, 250: 2 };

test("ZIMO MS480 identification from the user's four bytes, including independent reads", () => {
  assert.deepEqual(identificationCvs, [8, 7, 65, 250]);
  const values = [65, 250, 7, 8].reduce(
    (old, cv) => mergeIdentity(old, { [cv]: ms480[cv] }),
    {},
  );
  const id = identifyDecoder(values);
  assert.equal(id.manufacturer, "ZIMO Elektronik");
  assert.equal(id.model, "MS480");
  assert.equal(id.firmware, "4.241");
  assert.match(id.manual, /^https:\/\/www\.zimo\.at\/.*MS-MN/);
  assert.deepEqual(writeContext(id), {
    decoderManufacturerId: 145,
    decoderTypeCode: 2,
    decoderPatchCv: false,
  });
  assert.equal(protectedCv(65, id), "subversion");
  for (const cv of [7, 8, 65, 248, 249, 250, 251, 252, 253])
    assert.ok(protectedCv(cv, id));
  for (const cv of [1, 3, 4, 29, 66, 247, 254, 839])
    assert.equal(protectedCv(cv, id), undefined);
});

test("manufacturer-specific meaning never leaks to another manufacturer or unknown identity", () => {
  assert.equal(Object.keys(registry.manufacturers).length, 167);
  assert.match(identifyDecoder({ 8: 151 }).manufacturer, /ESU/);
  assert.equal(identifyDecoder({ 8: 162 }).manufacturer, "PIKO");
  for (const vendor of [undefined, 0, 13, 151, 238, 255, 256, -1, null]) {
    const id = identifyDecoder({ ...ms480, 8: vendor });
    assert.equal(id.model, undefined);
    assert.equal(id.manual, undefined);
    assert.equal(id.firmware, "4");
    assert.ok(protectedCv(7, id) && protectedCv(8, id));
    for (const cv of [65, 248, 250, 253])
      assert.equal(protectedCv(cv, id), undefined);
  }
  assert.equal(identifyDecoder({ 8: 145, 250: 255 }).model, undefined);
  assert.equal(identifyDecoder({ 8: 145, 250: 197 }).model, "MX617");
  assert.equal(identifyDecoder({ 8: 145, 250: 123 }).model, "MN340");
});

test("partial versions, zero values and ZIMO patch levels", () => {
  assert.equal(identifyDecoder({ 8: 145, 65: 241 }).firmware, undefined);
  assert.equal(identifyDecoder({ ...ms480, 65: 0 }).firmware, "4.00");
  assert.equal(identifyDecoder({ ...ms480, 65: 8 }).firmware, "4.08");
  assert.equal(identifyDecoder({ ...ms480, 839: 111 }).firmware, "4.241");
  const latest = identifyDecoder({ ...ms480, 7: 5, 65: 19, 839: 11 });
  assert.equal(latest.firmware, "5.19.11");
  assert.equal(protectedCv(839, latest), "patch");
});

test("older profile, different address, changed decoder and firmware do not contaminate live identity", () => {
  const snap = (day, address, cvValues) => ({
    createdAt: "2026-01-0" + day,
    reading: { address, cvValues },
  });
  const history = [
    snap(4, 17, { 8: 151 }),
    snap(3, 12, { 250: 2 }),
    snap(2, 12, { 65: 241 }),
    snap(1, 12, { 7: 4, 8: 145 }),
  ];
  assert.deepEqual(savedDecoderBytes(12, {}, history), ms480);
  assert.deepEqual(savedDecoderBytes(12, { 8: 162 }, history, "2026-01-05"), {
    8: 162,
  });
  assert.deepEqual(mergeIdentity(ms480, { 8: 151 }), { 8: 151 });
  assert.deepEqual(mergeIdentity(ms480, { 7: 5 }), { 8: 145, 7: 5, 250: 2 });
  assert.deepEqual(
    updateLive({ 65: 241, 250: 2 }, ms480, { 7: 4, 8: 151 }, 8),
    { 7: 4, 8: 151 },
  );
  assert.deepEqual(updateLive({ 65: 241, 250: 2 }, ms480, { 7: 5 }, 7), {
    7: 5,
    250: 2,
  });
});
