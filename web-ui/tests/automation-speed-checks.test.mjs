import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { automationSpeedChecks } = await load("domain/automationSpeedChecks");
const { loadAutomationMovement } = await load("services/automationApi");
const { normalizeMovementDocument } = await load("domain/movement");
const br110 = { id: "br110", name: "BR110", address: 3, maxSpeed: 80, cruisingSpeed: 48 };

test("BR110 at step 48 ignores stored movement, sequence and scheduled route speeds of 20", async t => {
  const saved = {
    version: 1,
    movement: {
      pages: [{ id: "page", name: "A1", speed: 20, actions: [] }],
      sequences: [{ id: "seq", name: "Sequential movement", speed: 20 }],
    },
    timetable: [{ id: "entry", cron: "*/5 *", actions: [{
      id: "route", targetType: "fromto", targetId: "A1 ← B1 (reverse)", speed: 20, locoAddress: 3,
      routeRef: { fromBlockId: 2, toBlockId: 1, viaBlockIds: [], direction: "reverse" },
    }] }],
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(saved));
  const movement = await loadAutomationMovement();
  assert.equal(movement.pages[0].speed, 20);
  assert.equal(movement.sequences[0].speed, 20);
  assert.deepEqual(automationSpeedChecks([br110], movement), { invalidLocos: [], legacyPages: [] });
});

test("explicit legacy speed actions still flag the affected movement once", () => {
  const movement = normalizeMovementDocument({ pages: [
    { id: "old", actions: ["enter", "leave"].map(when => ({
      id: when, resourceKey: "block:1", when, kind: "speed", speed: 48,
    })) },
    { id: "ok", actions: [{ id: "log", resourceKey: "block:1", when: "enter", kind: "log" }] },
  ] });
  const { legacyPages } = automationSpeedChecks([br110], movement);
  assert.deepEqual(legacyPages.map(page => page.id), ["old"]);
});

test("cruising speed validation respects old defaults and works even if movement loading fails", () => {
  const valid = [{}, { maxSpeed: 12 }, { maxSpeed: 126, cruisingSpeed: 126 }, br110];
  const invalid = [{ maxSpeed: 0 }, { cruisingSpeed: 0 }, { cruisingSpeed: 12.5 },
    { maxSpeed: 47, cruisingSpeed: 48 }, { maxSpeed: 150, cruisingSpeed: 127 }];
  assert.deepEqual(automationSpeedChecks([...valid, ...invalid], null).invalidLocos, invalid);
});
