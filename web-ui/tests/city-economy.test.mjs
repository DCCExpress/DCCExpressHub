import { test } from "node:test";
import assert from "node:assert/strict";
import { load, recordingCanvas } from "./editor-test-runtime.mjs";

const { IndustryElement, INDUSTRY_PRESETS } = await load("models/editor/elements/IndustryElement");
const { ElementFactory } = await load("models/editor/core/ElementFactory");
const { createCursorElement } = await load("components/track-canvas/createCursorElement");
const { transferSites, chooseTransferSite, profiles, cargoLabel, cargos, cityText } = await load("domain/cityEconomy");

test("one stock serves multiple destinations without merging producers or terminal cargo types", async () => {
  const { groupOffers } = await load("domain/cityEconomy");
  const from = {site:{id:333}, stock:{Goods:1}};
  const first = {from, cargo:"Goods", to:331, max:1};
  const second = {...first, to:332};
  const other = {...first, from:{site:{id:334}}};
  const terminal = {...first, from:{site:{id:335, terminal:true}}};
  const fuel = {...terminal, cargo:"Fuel"};
  const groups = groupOffers([first, other, second, terminal, fuel]);
  assert.deepEqual(groups, [[first, second], [other], [terminal], [fuel]]);
  assert.equal(groups[0][0].from.stock.Goods, 1);
  assert.deepEqual(groupOffers([]), []);
});

test("wagon diagram uses only this loco, recorded rates, and free capacity", async () => {
  const { wagonPlan } = await load("domain/cityEconomy");
  const goods = {loco:12, cargo:"Goods", target:331, quantity:2, rate:600};
  const fuel = {loco:12, cargo:"Fuel", target:333, quantity:1, rate:490};
  const game = {loads:[goods, {...goods,loco:3}, fuel], capacities:{3:40}};
  assert.deepEqual(wagonPlan(game,12), {slots:[goods,goods,fuel,null],value:1690});
  assert.equal(wagonPlan(game,3).slots.length,40);
  assert.deepEqual(wagonPlan(game,7), {slots:[null,null,null,null],value:0});
  goods.quantity=1;
  assert.deepEqual(wagonPlan(game,12), {slots:[goods,fuel,null,null],value:1090});
});

test("live city zoom, inbound cargo and preferences stay independent of saved game state", async () => {
  const { cityDisplayKeys } = await load("domain/cityEconomy");
  const city = new IndustryElement(0,0,"industrialCity");
  city.liveTown={site:{capacity:10},stock:{Food:2,Goods:8},deadlines:{Food:180},satisfaction:86};
  city.inbound={Food:3};
  city.gameSeconds=25;
  const labels=viewportScale=>{
    const {ctx,calls}=recordingCanvas();
    city.draw(ctx,{viewportScale});
    return calls.filter(c=>c[0]==="fillText").map(c=>c[1]).join(" ");
  };
  assert.match(labels(3),/2\/10 \+3/);
  assert.match(labels(3),/86%.*2:35/);
  assert.doesNotMatch(labels(.3),/86%|\+3/);
  city.cityZoom=false;
  assert.match(labels(.3),/2\/10 \+3/);
  for(const key of cityDisplayKeys) city[key]=false;
  assert.doesNotMatch(labels(3),/86%|\+3/);
  const saved=city.toJSON();
  assert.equal(saved.liveTown,undefined);
  const copy=IndustryElement.fromJSON(saved);
  for(const key of cityDisplayKeys) assert.equal(copy[key],false);
  delete saved.cityDisplay;
  assert.equal(IndustryElement.fromJSON(saved).cityArt,true);
  city.liveView=false;
  assert.match(labels(3),/2\/10/);
});

test("outbound and inbound stock warnings use opposite thresholds", async () => {
  const {stockColor}=await load("models/editor/elements/cityDrawing");
  assert.equal(stockColor(.8,true),stockColor(.2,false));
  assert.notEqual(stockColor(.8,true),stockColor(.8,false));
  assert.notEqual(stockColor(.3,false),stockColor(.2,false));
});

test("dock quotes share the last goods wagon and reserve incoming warehouse space", async () => {
  const {offers}=await load("domain/cityEconomy");
  const town=(id,product,Goods)=>({site:{id,product,freightTracks:[id],capacity:10},stock:{Goods},deadlines:{}});
  const origin=town(1,"Goods",1),farm=town(2,"Food",2),energy=town(3,"Fuel",6);
  const game={cities:[origin,farm,energy],loads:[{target:2,cargo:"Goods",quantity:3}]};
  assert.deepEqual(offers(game).map(r=>[r.to.site.id,r.room,r.max,r.price]),[[2,5,1,600],[3,4,1,600]]);
  origin.stock.Goods=0;
  assert.deepEqual(offers(game),[]);
});

test("Trains quick unload requires the actual stopped locomotive, destination and room for that lot", async () => {
  const {canUnloadLot}=await load("domain/cityEconomy");
  const town={site:{id:331,product:"Food",capacity:10,freightTracks:[1,2,3]},stock:{Goods:9}};
  const game={status:"running",cities:[town]};
  const lot={loco:12,target:331,quantity:1,cargo:"Goods"};
  const blocks=[{id:1,locoAddress:12}];
  assert.ok(canUnloadLot(game,lot,blocks,0,true));
  assert.ok(!canUnloadLot(game,lot,blocks,1,true));
  assert.ok(!canUnloadLot(game,lot,blocks,undefined,true));
  assert.ok(canUnloadLot(game,lot,blocks,undefined,false));
  assert.ok(!canUnloadLot(game,lot,[{id:4,locoAddress:12},{id:1,locoAddress:7}],0,true));
  assert.ok(!canUnloadLot(game,{...lot,quantity:2},blocks,0,true));
  assert.ok(!canUnloadLot({...game,status:"paused"},lot,blocks,0,true));
  assert.ok(!canUnloadLot(game,{...lot,target:332},blocks,0,true));
  town.site.terminal=true;
  assert.ok(canUnloadLot(game,{...lot,quantity:3},blocks,0,true));
});

test("yard transfers one numbered wagon and rejects wrong bays, occupied slots and paused play", async () => {
  const {yardOrder,wagonPlan}=await load("domain/cityEconomy");
  const farm={site:{id:1,product:"Food",capacity:10,freightTracks:[1]},stock:{Food:6,Goods:5,Fuel:3},deadlines:{}};
  const factory={site:{id:2,product:"Goods",capacity:10,freightTracks:[2]},stock:{Food:3},deadlines:{}};
  const lot={source:2,target:1,loco:12,cargo:"Goods",quantity:2,rate:600,wagons:[1,3]};
  const game={cities:[farm,factory],capacities:{12:6},loads:[lot],status:"running"};
  assert.deepEqual(wagonPlan(game,12).slots,[lot,null,lot,null,null,null]);
  assert.deepEqual(yardOrder(game,farm,12,null,"Food",2),{action:"load",site:1,loco:12,wagon:2,cargo:"Food",target:2,quantity:1});
  assert.equal(yardOrder({...game,capacities:{12:3},loads:[{...lot,quantity:3,wagons:[1,2,3]}]},farm,12,null,"Food",2),null);
  assert.equal(yardOrder(game,farm,12,null,"Goods",null),null);
  assert.equal(yardOrder(game,{...farm,stock:{Goods:10}},12,3,"Goods",null),null);
  assert.deepEqual(yardOrder(game,farm,12,6,"Food",2),{action:"load",site:1,loco:12,wagon:6,cargo:"Food",target:2,quantity:1});
  assert.deepEqual(yardOrder(game,farm,12,3,"Goods",null),{action:"unload",site:1,loco:12,wagon:3,cargo:"Goods",target:2,quantity:1});
  assert.equal(yardOrder(game,farm,12,3,"Fuel",null),null);
  assert.equal(yardOrder(game,factory,12,3,"Goods",null),null);
  assert.equal(yardOrder(game,farm,12,3,"Food",2),null);
  assert.equal(yardOrder(game,farm,12,7,"Food",2),null);
  game.status="paused";
  assert.equal(yardOrder(game,farm,12,1,"Goods",null),null);
});

test("returning a crate uses the exact loaded wagon at its original sender only", async () => {
  const {returnOrder}=await load("domain/cityEconomy");
  const game={status:"running",capacities:{12:6},loads:[
    {loco:12,source:1,target:2,cargo:"Food",quantity:2,rate:500,wagons:[4,6]}]};
  const sender={site:{id:1}};
  assert.deepEqual(returnOrder(game,sender,12,6),{action:"returnCargo",site:1,target:2,loco:12,wagon:6,cargo:"Food",quantity:1});
  assert.equal(returnOrder(game,{site:{id:2}},12,6),null);
  assert.equal(returnOrder(game,sender,12,5),null);
  assert.equal(returnOrder(game,sender,7,4),null);
  assert.equal(returnOrder({...game,status:"paused"},sender,12,4),null);
});

test("standings preserve earnings after handover and rank equal players together", async () => {
  const {standings,scoreTotal}=await load("domain/cityEconomy");
  const game={players:[1,2,3,4].map(id=>({id})),assignments:{12:2,18:1,10:1},scores:[
    {player:1,loco:12,revenue:600,delivered:1},{player:1,loco:18,revenue:900,delivered:2},
    {player:2,loco:12,revenue:1500,delivered:3},{player:3,loco:17,revenue:1500,delivered:2},
    {player:0,loco:10,revenue:700,delivered:1}]};
  const rows=standings(game);
  assert.deepEqual(rows.map(r=>[r.id,r.rank,r.revenue,r.delivered]),[[1,1,1500,3],[2,1,1500,3],[3,3,1500,2],[4,4,0,0]]);
  assert.deepEqual(rows[0].locos,[10,18]);
  assert.deepEqual(scoreTotal(game.scores.filter(s=>s.loco===12)),{revenue:2100,delivered:4});
  assert.deepEqual(standings({}),[]);
});

test("a late HTTP response cannot restore stock taken by another train", async () => {
  const {latestCitySnapshot,yardOrder}=await load("domain/cityEconomy");
  const source={site:{id:1,product:"Goods",capacity:10,freightTracks:[1,2]},stock:{Goods:1},deadlines:{}};
  const target={site:{id:2,product:"Food",capacity:10,freightTracks:[3]},stock:{Goods:2},deadlines:{}};
  const old={instance:"hub",sequence:4,game:{status:"running",cities:[source,target],loads:[],capacities:{}}};
  const live=structuredClone(old);
  live.sequence++;
  live.game.cities[0].stock.Goods=0;
  assert.ok(yardOrder(old.game,source,8,1,"Goods",2));
  const current=latestCitySnapshot(latestCitySnapshot(old,live),old);
  assert.equal(current,live);
  assert.equal(yardOrder(current.game,current.game.cities[0],8,1,"Goods",2),null);
});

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

test("destination demand counts inbound cargo and split deliveries independently",async()=>{
  const {offers,yardOrder}=await load("domain/cityEconomy");
  const town=(id,product,Food)=>({site:{id,product,capacity:10,freightTracks:[id]},stock:{Food},deadlines:{}});
  const farm=town(1,"Food",4);
  const game={cities:[farm,town(2,"Goods",1),town(3,"Fuel",3)],loads:[],capacities:{12:4},status:"running"};
  const routes=()=>offers(game).filter(r=>r.from===farm).map(r=>[r.to.site.id,r.room,r.demand]);
  assert.deepEqual(routes(),[[2,9,"urgent"],[3,7,"highDemand"]]);
  for(const target of [2,2,3,3]){
    const order=yardOrder(game,farm,12,null,"Food",target);
    game.loads.push({...order,source:1,wagons:[order.wagon]});
    farm.stock.Food--;
    if(game.loads.length===2) assert.deepEqual(routes(),[[2,7,"highDemand"],[3,7,"highDemand"]]);
  }
  assert.deepEqual(game.loads.map(l=>[l.target,l.wagon]),[[2,1],[2,2],[3,3],[3,4]]);
  assert.equal(offers({...game, cities:[town(1,"Food",1),game.cities[2]]})[0].demand,"normalDemand");
});
