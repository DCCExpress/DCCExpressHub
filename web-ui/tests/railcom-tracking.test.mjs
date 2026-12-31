import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

import { load } from "./editor-test-runtime.mjs";

const dynamic = await load("domain/railComDynamic");

function fixture() {
  const handlers = {};
  const wsClient = {
    on: (type, cb) => { handlers[type] = cb; },
    subscribeStatus: cb => { handlers.status = cb; },
  };
  const src = readFileSync(new URL("../src/services/railComSensorRuntime.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const api = {};
  new Function("exports", "require", outputText)(api, path => path === "./wsClient" ? { wsClient } : dynamic);
  return { ...api, ...handlers };
}
const report = (sensorAddress, locomotiveAddress, orientationBit) =>
  ({ sensorAddress, locomotiveAddress, orientationBit });

test("RailCom indexes every current position by loco and keeps block identities unique", () => {
  const rc = fixture();
  const a = report(12, 3, true);
  const b = report(2, 3, false);
  rc.railComStateSnapshot({ entries: [a, b, a, report(2, 1, null), report(2, 0), report(0, 3)] });
  assert.deepEqual(rc.getRailComLocomotives(2), [1, 3]);
  assert.deepEqual(rc.getRailComPositions(3), [
    { sensorAddress: 2, orientationBit: false },
    { sensorAddress: 12, orientationBit: true },
  ]);
  assert.equal(rc.getRailComOrientation(3), null);
  assert.equal(rc.getRailComOrientation(1), null);
  assert.deepEqual(rc.getRailComPositions(0), []);
  rc.railComStateChanged({ entries: [a] });
  assert.deepEqual(rc.getRailComLocomotives(2), []);
  assert.equal(rc.getRailComOrientation(3), true);
  rc.status("disconnected");
  assert.deepEqual(rc.getRailComPositions(3), []);
  assert.deepEqual(rc.getRailComLocomotives(12), []);
});

test("RailCom refreshes orientation on its own and ignores duplicate updates", () => {
  const rc = fixture();
  let count = 0;
  const unsubscribe = rc.subscribeRailComSensorChanges(() => count++);
  const a = report(4, 3, false);
  const b = report(6, 3, null);
  rc.railComStateChanged({ entries: [a, b] });
  rc.railComStateChanged({ entries: [b, { ...a, lastSeenAt: 123 }] });
  assert.equal(count, 1);
  assert.equal(rc.getRailComOrientation(3), false);
  rc.railComStateChanged({ entries: [{ ...a, orientationBit: true }, b] });
  assert.equal(count, 2);
  assert.equal(rc.getRailComOrientation(3), true);
  unsubscribe();
  rc.railComStateChanged({ entries: [] });
  assert.equal(count, 2);
  assert.equal(rc.getRailComOrientation(3), null);
});

test("tracked decoder speed is independent of panel selection, presence and error reports", () => {
  const rc = fixture();
  let changes = 0;
  const off = rc.subscribeRailComReadings(() => changes++);
  const send = hex => rc.rawInfo({ raw: "LocoNet RX: " + hex });
  send("D0403000045A"); // bad checksum
  assert.equal(changes, 0);
  send("D0403000045B");
  assert.equal(rc.getRailComReadings(4).rcSpeed.value, 48);
  assert.equal(rc.getRailComReadings(3).rcSpeed, undefined);
  send("D0403000035C");
  send("D0400000046B");
  send("D04E00000465");
  rc.railComStateChanged({ entries: [] });
  assert.equal(rc.getRailComReadings(4).rcSpeed.value, 0);
  assert.equal(rc.getRailComReadings(3).rcSpeed.value, 48);
  assert.equal(rc.getRailComReadings(4).rcErrors.value, 0);
  rc.railComSenseModeChanged({ mode: "loco" });
  assert.equal(rc.getRailComReadings(4).rcSpeed, undefined);
  send("D0403000045B");
  off();
  assert.equal(changes, 6);
  rc.status("disconnected");
  assert.equal(rc.getRailComReadings(4).rcSpeed, undefined);
  assert.equal(changes, 6);
});
