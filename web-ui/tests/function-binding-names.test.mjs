import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

test("binding names ignore case, surrounding whitespace and accent composition", async () => {
  const { duplicateBindingIds } = await load("domain/functionBindingNames");
  const names = ["Kürt", " KÜRT ", "ku\u0308rt", "Kürt rövid", "Kurt"];
  assert.deepEqual([...duplicateBindingIds(names.map((name, id) => ({ id: id + 1, name })))], [1, 2, 3]);
});

test("old duplicate names are disambiguated once without changing IDs or existing suffixes", async () => {
  const { migrateBindingNames, duplicateBindingIds } = await load("domain/functionBindingNames");
  const before = ["Horn", "horn", "Horn #2", "Horn"].map((name, i) => ({ id: i + 1, name }));
  const after = migrateBindingNames(before);
  assert.deepEqual(after.map(b => b.id), [1, 2, 3, 4]);
  assert.deepEqual(after.map(b => b.name), ["Horn", "horn #2 (2)", "Horn #2", "Horn #4"]);
  assert.equal(duplicateBindingIds(after).size, 0);
  assert.deepEqual(migrateBindingNames(after), after);
  assert.equal(before[1].name, "horn");
});
