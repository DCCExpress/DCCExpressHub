import test from "node:test";
import assert from "node:assert/strict";

import { load } from "./editor-test-runtime.mjs";

const { blockLengthSummary, parseBlockLengthError } = await load("domain/precisionBlockLength");
test("a missing or short block shows the minimum separately from the configured length", async () => {
  const {default: i18n} = await load("i18n");
  await i18n.changeLanguage("hu");
  const row = parseBlockLengthError("Precision braking: Szergej #12 / C1 / forward DCC 20: block_size (360 + 10 / 1 mm)");
  assert.equal(row.context, "Szergej #12 / C1 / forward DCC 20");
  assert.match(blockLengthSummary(row).required, /minimum 370 mm/);
  assert.match(blockLengthSummary(row).current, /nincs beállítva.*1 mm/);
  const short = parseBlockLengthError("Precision braking: A3: too_short (360,5 + 10 / 350 mm)");
  assert.match(blockLengthSummary(short).required, /minimum 371 mm/);
  assert.match(blockLengthSummary(short).current, /350 mm/);
  assert.equal(parseBlockLengthError("Precision braking: A3: unapproved (360 + 10 / 400 mm)"), null);
});

test("the length warning names the actual source, via or destination block", async () => {
  const {default: i18n} = await load("i18n");
  await i18n.changeLanguage("hu");
  for (const [role, name, label] of [["source","A3","Induló blokk"],["via","B2","Köztes blokk"],["destination","C1","Célblokk"]]) {
    const row = parseBlockLengthError("Precision braking: Test #12 / " + name + " / forward DCC 20 [" + role + "]: block_size (360 + 10 / 1 mm)");
    assert.ok(blockLengthSummary(row).current.startsWith(label + ": " + name + " — "));
  }
});
