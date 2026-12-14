import { test } from "node:test";
import assert from "node:assert/strict";
import { load, recordingCanvas } from "./editor-test-runtime.mjs";

const { IndustryElement, INDUSTRY_PRESETS } = await load("models/editor/elements/IndustryElement");
const { ElementFactory } = await load("models/editor/core/ElementFactory");
const { createCursorElement } = await load("components/track-canvas/createCursorElement");
const { transferSites, profiles, cargoLabel, cargos, cityText } = await load("domain/cityEconomy");

test("block transfers include shared and one-way sites exactly once", () => {
  const town = (loading, unloading) => ({site: {loading, unloading}});
  const sender = town([7], []);
  const receiver = town([], [7]);
  const both = town([7], [7, 8]);
  const cities = [sender, receiver, both, town([9], [10])];
  assert.deepEqual(transferSites(cities, 7), [sender, receiver, both]);
  assert.deepEqual(transferSites(cities, 8), [both]);
  assert.deepEqual(transferSites(cities, 11), []);
});

test("cargo labels put the direction after each translated name", () => {
  for (const cargo of cargos) {
    for (const [direction, arrow] of [["out", "→"], ["in", "←"], ["both", "↔"]]) {
      assert.equal(cargoLabel(cargo, direction), cityText(cargo) + "\u00a0" + arrow);
    }
  }
});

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
