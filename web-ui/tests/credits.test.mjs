import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("all credit sections have translations and match the public sources", () => {
  const { intro, groups } = JSON.parse(read("../src/components/credits.json"));
  const document = read("../../CREDITS.md");
  function translated(text) {
    for (const language of ["en", "hu", "de"]) assert.ok(text[language]?.trim());
    assert.ok(document.includes(text.en), text.en);
  }
  translated(intro);
  for (const group of groups) {
    translated(group.title);
    if (group.note) translated(group.note);
    for (const link of group.links) {
      assert.equal(new URL(link.url).protocol, "https:");
      assert.ok(document.includes("[" + link.name + "](" + link.url + ")"), link.name);
      if (link.description) translated(link.description);
    }
  }
});

test("notices include the locked non-dev web package versions", () => {
  const { packages } = JSON.parse(read("../package-lock.json"));
  const notices = read("../../THIRD_PARTY_NOTICES.md");
  for (const [path, entry] of Object.entries(packages)) {
    if (!path || entry.dev) continue;
    const name = entry.name ?? path.split("node_modules/").at(-1);
    const id = name + "@" + entry.version;
    assert.ok(notices.includes(id), id);
  }
});
