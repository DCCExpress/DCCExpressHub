import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";
const { selectLeg, removeLast, openRows, compileRows, sequencePaths } = await load("components/routes/sequenceRouteRows");
const { normalizeMovementDocument, sequenceCheckpoints } = await load("domain/movement");
const { routeSegment } = await load("components/routes/sequentialRouteSelection");
const { mapRouteChoices, appendMapVisit, undoMapVisit } = await load("components/routes/sequenceMapSelection");
function route(ids, key = ids.join("-"), direction = "forward") {
  return { fromBlockId: ids[0], toBlockId: ids.at(-1), locoDirection: direction,
    variantId: key, arrivalDirection: direction, nodes:ids.map(String), turnoutStates:[],
    blockPath: ids.map((id,nodeIndex)=>({id,nodeIndex})),
    edgePath: ids.slice(1).map((to,i)=>({from:String(ids[i]),to:String(to),turnoutStates:[],turnoutPath:[],locoDirection:direction})) };
}
const ref = route => routeSegment(route, 1, route.locoDirection).routeRef;
const empty = { id:"s",name:"Cycle",steps:[],segments:[],repeat:false,enabled:true };
const ab = route([7,19,20,1]), ba = route([1,21,17,7]), bc = route([1,5]), ac = route([7,19,20,1,5]);
const table = [ab,ba,bc,ac];
const first = selectLeg(empty,ref(ab),false);
const cycle = selectLeg(first,ref(ba),false);
test("map offers saved variants grouped by endpoint without guessing an ambiguous legacy path", () => {
  const alt = route([7,3,1]);
  const unknown = route([7,9], "unknown", "unknown");
  const old = { ...route([7,10]), variantId: undefined };
  const options = [ab, ba, alt, unknown, old, old, route([7,7])];
  assert.deepEqual([...mapRouteChoices(options).keys()], [7,1]);
  assert.deepEqual([...mapRouteChoices(options, 7)], [[1,[ab,alt]]]);
  assert.deepEqual(mapRouteChoices(options, 9).size, 0);
});
test("map clicks retain visits, wait properties and exact variants through the original editor", () => {
  const start = appendMapVisit(empty, ab);
  start.steps[0].waitSeconds = 12;
  const outbound = appendMapVisit(start, ab);
  const round = appendMapVisit(outbound, ba);
  round.steps[2].waitSeconds = 7;
  assert.deepEqual(round.steps.map(s => [s.blockId,s.waitSeconds]), [[7,12],[1,0],[7,7]]);
  const saved = { ...round, segments: compileRows(round,table,String) };
  assert.deepEqual(openRows(saved,table).segments, cycle.segments);
  assert.deepEqual(undoMapVisit(round).steps, outbound.steps);
  assert.deepEqual(undoMapVisit(outbound).steps, start.steps);
  assert.deepEqual(undoMapVisit(start).steps, []);
  assert.equal(appendMapVisit(start,ba),start);
  assert.deepEqual(appendMapVisit({...round,repeat:true},ab).steps,round.steps);
  assert.deepEqual(sequenceCheckpoints({...outbound,shuttle:true}).map(s=>s.blockId),[7,1,7]);
});
test("two complete routes require only three stops, including after reload",()=>{
  assert.deepEqual(cycle.steps.map(s=>s.blockId),[7,1,7]);
  const saved = {...cycle,repeat:true,waitBeforeStart:true,segments:compileRows(cycle,table,String)};
  const [seq] = normalizeMovementDocument({sequences:[saved]}).sequences;
  assert.equal(seq.waitBeforeStart,true);
  assert.deepEqual(openRows(seq,table).segments,cycle.segments);
  assert.deepEqual(seq.segments.map(s=>s.routeRef.viaBlockIds),[[19,20],[21,17]]);
});
test("sequence events keep distinct visits, stop types and return bindings after reload", async () => {
  const { sequenceEventPlaces, eventPlaces } = await load("domain/movementEvents");
  const outbound = selectLeg(first,ref(bc),false);
  const actions = [
    {event:"arrived",scope:"back:1:1",bindingId:10,kind:"pulse",delayMs:100,pulseMs:500},
    {event:"started",scope:"all",bindingId:0,kind:"delay",delayMs:500,pulseMs:0},
  ];
  const saved = {...outbound,shuttle:true,eventActions:actions,segments:compileRows(outbound,table,String)};
  const [seq,legacy] = normalizeMovementDocument({sequences:[saved,{...first,id:"legacy"}]}).sequences;
  assert.equal(legacy.eventActions,undefined);
  assert.deepEqual(openRows(seq,table).eventActions,actions);
  const scopes = (s, event) => eventPlaces(event, sequenceEventPlaces(s,String,String)).map(p=>p.value);
  assert.deepEqual(scopes(seq,"arrived"),["all","out:1:1","out:2:5","back:1:1","back:0:7"]);
  assert.deepEqual(scopes(seq,"departing"),["all","out:0:7","out:1:1","out:2:5","back:1:1"]);
  assert.deepEqual(scopes(seq,"finished"),["all"]);
  assert.deepEqual(scopes(cycle,"arrived"),["all","out:1:1","out:2:7"]);
  assert.ok(!scopes({...seq,shuttle:false},"arrived").includes(actions[0].scope));
  seq.steps[1].waitMode = "pass";
  assert.deepEqual(scopes(seq,"passing"),["all","out:1:1","back:1:1"]);
  assert.deepEqual(scopes(seq,"arrived"),["all","out:2:5","back:0:7"]);
});
test("tail replacement keeps the origin, wait and previous route, trimming clears repeat",()=>{
  assert.throws(()=>selectLeg(cycle,ref(ab),true));
  assert.throws(()=>selectLeg(first,ref(ab),false));
  const changed=selectLeg({...cycle,repeat:true},ref(bc),true);
  assert.equal(changed.repeat,false);
  assert.deepEqual(changed.segments[0],first.segments[0]);
  assert.deepEqual(removeLast(changed).steps,first.steps);
  assert.deepEqual(removeLast(first).steps,[]);
  assert.equal(selectLeg(first,ref(ba),true).steps[0].blockId,1);
});
test("Pass joins the physical path, restores rows and never accepts a different turnout plan",()=>{
  const draft=selectLeg(first,ref(bc),false);
  draft.steps[1].waitMode="pass";
  const segments=compileRows(draft,table,String);
  assert.equal(segments.length,1);
  assert.equal(segments[0].routeRef.variantId,ac.variantId);
  assert.deepEqual(openRows({...draft,segments},table).segments,draft.segments);
  const wrong=structuredClone(ac);
  wrong.edgePath[0].turnoutStates=[{address:12,closed:false}];
  assert.throws(()=>compileRows(draft,[ab,bc,wrong],String));
});
test("Pass cannot reverse or close a loop, and a missing route cannot be substituted",()=>{
  const draft=structuredClone(cycle);
  draft.steps[1].waitMode="pass";
  assert.throws(()=>compileRows(draft,table,String));
  assert.throws(()=>compileRows(cycle,[ab,route([1,21,17,7],"different")],String));
  const reverse=route([1,5],"reverse","reverse");
  const turn=selectLeg(first,ref(reverse),false);
  turn.steps[1].waitMode="pass";
  assert.throws(()=>compileRows(turn,[ab,reverse,ac],String));
});
test("card paths retain intermediate blocks across pass checkpoints and repeated stops", async () => {
  const draft = selectLeg(first,ref(bc),false);
  draft.steps[1].waitMode = "pass";
  assert.deepEqual(sequencePaths({...draft,segments:compileRows(draft,table,String)}),[[7,19,20,1],[1,5]]);
  assert.deepEqual(sequencePaths(cycle),[[7,19,20,1],[1,21,17,7]]);
  assert.deepEqual(sequencePaths({...cycle,segments:[]}),[[7,1],[1,7]]);
});

test("shuttle saves only outward rows and mirrors Pass checkpoints, via blocks and start indices",()=>{
  const draft = {...selectLeg(first,ref(bc),false), shuttle:true, repeat:true};
  draft.steps[1].waitMode = "pass";
  const ca = route([5,1,20,19,7],"return","reverse");
  const routes = [...table,ca];
  const segments = compileRows(draft,routes,String);
  assert.equal(segments.length,1);
  const [saved,old] = normalizeMovementDocument({sequences:[
    {...draft,segments}, {...cycle,id:"old",repeat:true}
  ]}).sequences;
  assert.equal(saved.shuttle,true);
  assert.equal(saved.repeat,true);
  assert.equal(saved.steps.length,3);
  assert.deepEqual(sequenceCheckpoints(saved).map(s=>s.blockId),[7,1,5,1,7]);
  assert.deepEqual(sequencePaths(saved),[[7,19,20,1],[1,5],[5,1],[1,20,19,7]]);
  assert.deepEqual(compileRows(openRows(saved,routes),routes,String),segments);
  assert.equal(old.shuttle,false);
  assert.deepEqual(sequenceCheckpoints(old),cycle.steps);
  assert.throws(()=>compileRows({...cycle,shuttle:true},table,String));
  assert.equal(selectLeg({...first,shuttle:true},ref(ba),false).shuttle,false);
  assert.equal(removeLast({...first,shuttle:true,repeat:true}).shuttle,false);
});

test("shuttle requires the exact inverse turnout chain and independently resolvable return variant",()=>{
  const out = route([1,2],"out"), back = route([2,1],"back","reverse");
  const draft = {...selectLeg(empty,ref(out),false),shuttle:true};
  out.edgePath[0].turnoutPath = [3,4].map(elementId=>({elementId,turnoutStates:[{address:elementId,closed:true}]}));
  back.edgePath[0].turnoutPath = structuredClone(out.edgePath[0].turnoutPath).reverse();
  const bad = structuredClone(back);
  bad.variantId="bad";
  bad.edgePath[0].turnoutPath.reverse();
  assert.throws(()=>compileRows(draft,[out,bad],String));
  bad.edgePath[0].turnoutPath.reverse();
  bad.edgePath[0].turnoutPath[0].turnoutStates[0].closed=false;
  assert.throws(()=>compileRows(draft,[out,bad],String));
  assert.doesNotThrow(()=>compileRows(draft,[out,bad,back],String));
  assert.throws(()=>compileRows(draft,[out,back,{...back,variantId:"back2"}],String));
  const legacy = {...back,variantId:undefined};
  assert.doesNotThrow(()=>compileRows(draft,[out,legacy],String));
  assert.throws(()=>compileRows(draft,[out,legacy,route([2,3,1],"other","reverse")],String));
});

test("return departs opposite the local arrival reference, even if it matches outward departure",()=>{
  const out=route([1,2]), back=route([2,1]);
  for (const r of [out,back]) {
    r.arrivalDirection="reverse";
    r.edgePath[0].referenceDirections={departure:"forward",arrival:"reverse"};
  }
  const shuttle={...selectLeg(empty,ref(out),false),shuttle:true};
  assert.doesNotThrow(()=>compileRows(shuttle,[out,back],String));
  assert.throws(()=>compileRows(shuttle,[out,route([2,1],"wrong","reverse")],String));
});
