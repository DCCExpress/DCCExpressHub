import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

test("binding warnings distinguish the locomotive, binding and event step in all languages", async () => {
  const { default: i18n } = await load("i18n");
  const { movementWarningText } = await load("services/stationShuttleError");
  const warning = {
    title: "#7 · #32, #35", message: "movement_binding_skipped", locoAddress: 7,
    skippedBindings: [
      { bindingId: 32, trigger: "started", step: 2 },
      { bindingId: 35, trigger: "started", step: 3 },
      { bindingId: 32, trigger: "departing", step: 1 },
    ],
  };
  for (const lang of ["hu", "en", "de"]) {
    await i18n.changeLanguage(lang);
    const { title, message } = movementWarningText(warning, [{ id: 32, name: "Horn" }]);
    assert.match(title, /DCC.*7/);
    const [, horn, missing] = message.split("\n");
    assert.match(horn, /32 .*Horn.*2.*1/);
    assert.match(missing, /35.*3/);
    assert.doesNotMatch(message, /ui\.|undefined|#7/);
    assert.equal(movementWarningText({ ...warning, skippedBindings: null }, []).title, warning.title);
    const named = { ...warning, locoName: "Csörgő 2182", movementName: "A → B" };
    const binding = movementWarningText(named, []);
    assert.match(binding.title, /^Csörgő 2182 · DCC.*7$/);
    assert.match(binding.message, /^.+: A → B\n/);
    assert.match(binding.message, /32 .*2.*1/);
    const audio = movementWarningText({ ...named, locoAddress: 8, locoName: "M62", movementName: "Express",
      skippedBindings: null, message: "movement_audio_failed", detail: "platform.wav" }, []);
    assert.match(audio.title, /^M62 · DCC.*8$/);
    assert.match(audio.message, /^.+: Express\n.*\nplatform\.wav$/);
  }
});
