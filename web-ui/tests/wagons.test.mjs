import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { assignWagons, wagonAssignments, wagonDuration, wagonTemplates, tillig01500, nextWagonCode, codeIssue, wagonLabel } = await load("domain/wagons");
const cars = wagonTemplates.map((w, index) => ({ ...w, id: String(index) }));
const engine = { id: "br110", length: 335, locomotiveLengthMm: 115, wagonsLengthMm: 220, trainConsistMode: "push" };

test("coupling replaces manual length, preserves order and does not change braking authority", () => {
  const loco = { ...engine, precisionBraking: { validated: true } };
  const joined = { ...loco, ...assignWagons(loco, ["1", "0"], cars) };
  assert.deepEqual(joined.wagonIds, ["1", "0"]);
  assert.equal(joined.length, 539);
  assert.equal(joined.wagonsLengthMm, 424);
  assert.equal(joined.trainConsistMode, "push");
  assert.equal(joined.precisionBraking, loco.precisionBraking);
  assert.equal(assignWagons(joined, [], cars).length, 115);
  assert.equal(assignWagons({ length: 115 }, ["0"], cars).length, 319);
});
test("physical identities distinguish duplicate articles, and missing or repeated ids are rejected", () => {
  const same = [...cars, { ...cars[0], id: "copy" }];
  assert.equal(assignWagons(engine, ["0", "copy"], same).wagonsLengthMm, 408);
  assert.equal(assignWagons(engine, ["1", "1"], same), null);
  assert.equal(assignWagons(engine, ["deleted"], same), null);
  assert.equal(wagonAssignments([{ ...engine, active: false, wagonIds: ["0"] }]).get("0").id, engine.id);
  assert.equal(wagonDuration(28.5), "28:30:00");
});

test("Tillig 01500 wagons have independent codes and editable 118 mm defaults", () => {
  const stock = [];
  for (const [i, template] of tillig01500.entries()) {
    stock.push({ ...template, id: String(i), code: nextWagonCode(stock, template.kind) });
  }
  assert.deepEqual(stock.map(w => w.code), ["TH01", "TH02", "TH03"]);
  assert.equal(stock[0].name, stock[1].name);
  assert.equal(wagonLabel(stock[1]), "MÁV Hbis-tt · TH02");
  assert.ok(stock.every(w => w.kind === "freight" && w.article === "Tillig 01500" && w.lengthMm === 118));
  assert.equal(assignWagons(engine, ["0", "1", "2"], stock).wagonsLengthMm, 354);
  stock[0].lengthMm = null;
  assert.equal(assignWagons(engine, ["0"], stock), null);
  stock[0].lengthMm = 100;
  assert.equal(assignWagons(engine, ["0", "1"], stock).wagonsLengthMm, 218);
  assert.equal(assignWagons(engine, ["0"], stock).length, 215);
  assert.equal(nextWagonCode(stock, "passenger"), "SZ01");
  assert.equal(codeIssue(stock, { ...stock[0], code: " th02 " }), "duplicate");
  assert.equal(codeIssue(stock, { ...stock[0], code: "   " }), "codeRequired");
  assert.equal(codeIssue(stock, { ...stock[0], code: " TH01 " }), null);
});
