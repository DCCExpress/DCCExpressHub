import { test } from "node:test";
import assert from "node:assert/strict";
import { load, recordingCanvas } from "./editor-test-runtime.mjs";

const { IndustryElement, INDUSTRY_PRESETS } = await load("models/editor/elements/IndustryElement");
const { ElementFactory } = await load("models/editor/core/ElementFactory");
const { createCursorElement } = await load("components/track-canvas/createCursorElement");
const { profiles } = await load("domain/cityEconomy");

test("all four city palette tools round trip through layout persistence", () => {
  assert.equal(profiles.length, 4);
  for (const profile of profiles) {
    const site = createCursorElement({mode:"draw",elementType:"industry",industryPreset:profile.id});
    assert.ok(site instanceof IndustryElement);
    site.id = 22;
    site.name = "Győr";
    site.citySize = "large";
    site.externalTrade = false;
    site.loadingBlocks = ["A","B"];
    site.unloadingBlocks = ["B"];
    const copy = ElementFactory.create(JSON.parse(JSON.stringify(site.toJSON())));
    assert.equal(copy.profile.id,profile.id);
    assert.equal(copy.citySize,"large");
    assert.equal(copy.externalTrade,false);
    assert.deepEqual(copy.loadingBlocks,["A","B"]);
    assert.deepEqual(copy.unloadingBlocks,["B"]);
    assert.ok(!copy.getEditableProperties().some(p=>p.key==="inputQuantity"));
    const {ctx} = recordingCanvas();
    copy.draw(ctx);
  }
});

test("old industrial elements can be restored but have no placement cursor", () => {
  for (const preset of INDUSTRY_PRESETS) {
    assert.equal(createCursorElement({mode:"draw",elementType:"industry",industryPreset:preset.id}),null);
    const old = new IndustryElement(0,0,preset.id);
    assert.equal(ElementFactory.create(old.toJSON()).preset, preset.id);
  }
});
