import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import i18next from "i18next";

const read = path => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const { outputText } = ts.transpileModule(read("services/wsApi.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

for (const lng of ["hu", "de", "en"]) {
  test("PoM errors retain station evidence in " + lng, async () => {
    const i18n = i18next.createInstance();
    await i18n.init({ lng, resources: { [lng]: { translation: JSON.parse(read("i18n/" + lng + ".json")) } } });
    const exports = {};
    new Function("exports", "require", outputText)(exports, name =>
      name === "i18next" ? { __esModule: true, default: i18n } : { generateId: () => "test" });
    const api = exports.wsApi;
    for (const [key, reason, lastAck, unmatchedSlot] of [
      ["cvPomSilent", "timeout"],
      ["cvPomAckOnly", "timeout", "B47F0135"],
      ["cvPomMismatch", "timeout", "B47F0135", "E70E7C2F00000300000003000049"],
      ["cvPomBusy", "busy", "B47F0080"],
    ]) {
      api.request = async () => ({ ok: false, message: "POM read timed out.",
        pomRead: { reason, attempts: 2, lastAck, unmatchedSlot } });
      const { message } = await api.programmingRequest("id", "pomReadCv", { address: 17, cv: 4 });
      assert.ok(i18n.exists("locoEditor." + key));
      assert.ok(message.startsWith(i18n.t("locoEditor." + key, { address: 17, attempts: 2 })));
      assert.match(message, /#17/);
      if (lastAck) assert.ok(message.includes(lastAck));
      if (unmatchedSlot) assert.ok(message.includes(unmatchedSlot));
    }
    api.request = async () => ({ ok: false, message: "POM read timed out." });
    assert.equal((await api.programmingRequest("id", "pomReadCv")).message, i18n.t("locoEditor.cvPomTimeout"));
    for (const [pomError, key] of [["pending", "cvPomPending"], ["unconfirmedWrite", "cvPomWriteUnconfirmed"]]) {
      api.request = async () => ({ ok: false, pomError });
      const request = { address: 3, cv: 4, value: 6 };
      const result = await api.programmingRequest("write", "pomWriteCv", request);
      assert.equal(result.ok, false);
      assert.ok(i18n.exists("locoEditor." + key));
      assert.equal(result.message, i18n.t("locoEditor." + key, request));
    }
  });
}
