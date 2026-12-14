import { test } from "node:test";
import assert from "node:assert/strict";
import { load, recordingCanvas } from "./editor-test-runtime.mjs";

const { IndustryElement, INDUSTRY_PRESETS } = await load("models/editor/elements/IndustryElement");
const { ElementFactory } = await load("models/editor/core/ElementFactory");
const { createCursorElement } = await load("components/track-canvas/createCursorElement");
const { transferSites, chooseTransferSite, profiles, cargoLabel, cargos, cityText } = await load("domain/cityEconomy");

test("freight tracks can be shared by multiple sites", () => {
  const town = freightTracks => ({site: {freightTracks}});
  const cities = [town([7]), town([7, 8]), town([9])];
  assert.deepEqual(transferSites(cities, 7), cities.slice(0, 2));
  assert.deepEqual(transferSites(cities, 8), [cities[1]]);
  assert.deepEqual(transferSites(cities, 11), []);
});

test("shared track opens at this train's destination and keeps the selected site for return freight", () => {
  const cities = [11, 12, 13].map(id => ({site: {id, freightTracks: [id === 13 ? 8 : 7]}}));
  const sites = transferSites(cities, 7);
  const loads = [{loco: 9, target: 11}, {loco: 7, target: 13}, {loco: 7, target: 12}];
  const destination = chooseTransferSite(sites, loads, 7, null);
  assert.equal(destination, cities[1]);
  assert.equal(chooseTransferSite(sites, loads, 7, 11), cities[0]);
  assert.equal(chooseTransferSite(sites, [], 7, destination.site.id), destination);
  assert.equal(chooseTransferSite(sites, loads, 7, 13), destination);
  assert.equal(chooseTransferSite(sites, [...loads, {loco: 7, target: 11}], 7, null), cities[0]);
  assert.equal(chooseTransferSite(sites, loads, 8, null), cities[0]);
  assert.equal(chooseTransferSite([], loads, 7, null), undefined);
});

test("legacy assignments merge once and cleared tracks stay cleared", () => {
  const data = new IndustryElement(0,0,"agricultureCity").toJSON();
  delete data.freightTracks;
  const legacy = {...data, loadingBlocks:["A","B"], unloadingBlocks:["B","C"]};
  const city = IndustryElement.fromJSON(legacy);
  assert.deepEqual(city.freightTracks, ["A","B","C"]);
  assert.deepEqual(IndustryElement.fromJSON({...data,loadingBlock:"X",unloadingBlock:"Y"}).freightTracks, ["X","Y"]);
  assert.deepEqual(IndustryElement.fromJSON({...legacy,freightTracks:[]}).freightTracks, []);
  city.freightTracks = [];
  assert.deepEqual(IndustryElement.fromJSON(city.toJSON()).freightTracks, []);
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
    site.freightTracks = ["A","B"];
    const copy = ElementFactory.create(JSON.parse(JSON.stringify(site.toJSON())));
    assert.equal(copy.profile.id,profile.id);
    assert.equal(copy.citySize,"large");
    assert.equal(copy.externalTrade,false);
    assert.deepEqual(copy.freightTracks,["A","B"]);
    assert.deepEqual(copy.getEditableProperties().filter(p=>p.type==="industryBlockSelect").map(p=>p.key),["freightTracks"]);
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
