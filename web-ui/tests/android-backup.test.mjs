import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { backupAccept, backupKind } = await load("domain/backupFile");
test("Android document picker leaves MIME filtering to Hub", () => {
  assert.equal(backupAccept("Mozilla/5.0 (Linux; Android 14; wv)"), undefined);
  assert.match(backupAccept("Windows"), /application\/zip/);
});
test("ZIP detection tolerates Android provider names and MIME types, retaining JSON imports", async () => {
  for (const type of ["application/octet-stream", "application/x-zip-compressed", ""]) {
    const file = new File([new Uint8Array([80,75,3,4])], "document", {type});
    assert.equal(await backupKind(file), "zip");
  }
  assert.equal(await backupKind(new File(["{}"], "old.JSON")), "json");
  assert.equal(await backupKind(new File(["invalid"], "bad.zip")), null);
});
