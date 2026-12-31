import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const src = readFileSync(new URL("../src/domain/railComDynamic.ts", import.meta.url), "utf8");
const api = {};
new Function("exports", ts.transpileModule(src, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText)(api);
const decode = hex => api.railComDynamic("LocoNet RX: " + hex, false);
test("RailCom decoder speed includes the final zero and stays separate from QoS", () => {
  assert.deepEqual(decode("D0403000045B"), { address:4,key:"rcSpeed",value:48,unit:"km/h" });
  assert.equal(decode("D0400000046B").value, 0);
  assert.equal(decode("D04E00000465").key, "rcErrors");
  for (const hex of ["D0403000045A","D0200600040D","D00008000423","A001005E"])
    assert.equal(decode(hex), undefined);
});
test("long reports retain data bit 7 and short address marker", () => {
  const b = [224,9,64,1,125,4,69,55];
  assert.deepEqual(decode(Buffer.from([...b,b.reduce((a,x)=>a^x,255)]).toString("hex")),
    {address:4,key:"rcStep",value:55,unit:""});
});

function dynamic(index, value, long = false, debug = false) {
  const field = (index << 1) | (value >> 7);
  const bytes = long ? [224, 9, 64, 1, 125, 4, field, value & 127]
    : [208, 64 | field, value & 127, 0, 4];
  const hex = Buffer.from([...bytes, bytes.reduce((a, x) => a ^ x, 255)]).toString("hex");
  return api.railComDynamic("LocoNet RX: " + hex, false, debug);
}

test("DYN 7 ignores 255 before and after a valid zero, including in Debug", () => {
  for (const long of [false, true]) for (const debug of [false, true]) {
    const reports = [255, 0, 101, 255].map(value => dynamic(7, value, long, debug));
    assert.deepEqual(reports.filter(Boolean), [{ address: 4, key: "rcErrors", value: 0, unit: "%" }]);
    assert.equal(dynamic(7, 100, long, debug).value, 100);
  }
});

test("unknown DYN values are available only in Debug", () => {
  assert.equal(dynamic(5, 255), undefined);
  assert.deepEqual(dynamic(5, 255, false, true), { address: 4, key: "DYN 5", value: 255, unit: "" });
  assert.equal(dynamic(26, 76, true).value, 26);
});
