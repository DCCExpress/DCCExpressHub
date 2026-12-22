import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";
const { selectLeg, removeLast, openRows, compileRows } = await load("components/routes/sequenceRouteRows");
const { normalizeMovementDocument } = await load("domain/movement");
const { routeSegment } = await load("components/routes/sequentialRouteSelection");
function route(ids, key = ids.join("-"), direction = "forward") {
  return { fromBlockId: ids[0], toBlockId: ids.at(-1), locoDirection: direction,
    variantId: key, arrivalDirection: direction,
    blockPath: ids.map((id,nodeIndex)=>({id,nodeIndex})),
    edgePath: ids.slice(1).map((to,i)=>({from:String(ids[i]),to:String(to),turnoutStates:[],turnoutPath:[],locoDirection:direction})) };
}
const ref = route => routeSegment(route, 1, route.locoDirection).routeRef;
const empty = { id:"s",name:"Cycle",steps:[],segments:[],repeat:false,enabled:true };
const ab = route([7,19,20,1]), ba = route([1,21,17,7]), bc = route([1,5]), ac = route([7,19,20,1,5]);
const table = [ab,ba,bc,ac];
const first = selectLeg(empty,ref(ab),false);
const cycle = selectLeg(first,ref(ba),false);
test("two complete routes require only three stops, including after reload",()=>{
  assert.deepEqual(cycle.steps.map(s=>s.blockId),[7,1,7]);
  const saved = {...cycle,repeat:true,waitBeforeStart:true,segments:compileRows(cycle,table,String)};
  const [seq] = normalizeMovementDocument({sequences:[saved]}).sequences;
  assert.equal(seq.waitBeforeStart,true);
  assert.deepEqual(openRows(seq,table).segments,cycle.segments);
  assert.deepEqual(seq.segments.map(s=>s.routeRef.viaBlockIds),[[19,20],[21,17]]);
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
  const { sequencePaths } = await load("components/routes/sequenceRouteRows");
  const draft = selectLeg(first,ref(bc),false);
  draft.steps[1].waitMode = "pass";
  assert.deepEqual(sequencePaths({...draft,segments:compileRows(draft,table,String)}),[[7,19,20,1],[1,5]]);
  assert.deepEqual(sequencePaths(cycle),[[7,19,20,1],[1,21,17,7]]);
  assert.deepEqual(sequencePaths({...cycle,segments:[]}),[[7,1],[1,7]]);
});
