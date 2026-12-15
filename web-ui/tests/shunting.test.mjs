import {test} from "node:test";
import assert from "node:assert/strict";
import {load} from "./editor-test-runtime.mjs";
const {newPuzzle,shunt,solved}=await load("domain/shunting");
test("only adjacent wagons move, with a three-wagon headshunt",()=>{
  const p=newPuzzle(7,[11,12,13,14]);
  assert.equal(new Set(p.target).size,5);
  const q=shunt(p,11,2,true);
  assert.deepEqual(q.train,[1,2]);
  assert.equal(shunt(q,12,2,true),q);
  assert.equal(shunt(q,14,1,false),q);
  assert.equal(shunt(q,12,1,false),q);
  const r=shunt(q,13,1,false);
  assert.deepEqual(r.rows[2],[2,7,8]);
  assert.deepEqual(r.train,[1]);
  assert.deepEqual(shunt(r,11,1,false).rows[0],[1,3]);
});
test("finish requires the exact order on the long siding",()=>{
  const p={...newPuzzle(7,[11,12,13,14]),target:[4,5,1,2,3]};
  const q=shunt(shunt(p,12,2,true),11,2,false);
  assert.ok(solved(q));
  assert.equal(shunt(q,11,1,true),q);
  assert.equal(solved({...q,target:[5,4,1,2,3]}),false);
});
test("custom wagon counts, palette and goal survive moves and storage",()=>{
  for(let n=3;n<=8;n++){
    const colors=Array.from({length:8},(_,i)=>i%2?"#ffffff":"#000000");
    const p=newPuzzle(7,[11,12,13,14],n,colors);
    assert.deepEqual(p.rows.flat(),Array.from({length:n},(_,i)=>i+1));
    assert.equal(new Set(p.target).size,Math.min(n,5));
    assert.ok(p.target.every(id=>id>=1 && id<=n));
    assert.equal(solved(p),false);
    const q=JSON.parse(JSON.stringify(shunt(p,11,1,true)));
    assert.deepEqual(q.colors,colors);
    assert.deepEqual(q.train,[1]);
    assert.deepEqual(q.target,p.target);
  }
  for(const n of [2,3.5,9]) assert.throws(()=>newPuzzle(7,[11,12,13,14],n),RangeError);
});
test("only reachable goals are offered with limited siding space",async()=>{
  const {reachableGoals}=await load("domain/shunting");
  for(let n=3;n<=8;n++){
    const p=newPuzzle(7,[11,12,13,14],n);
    const goals=reachableGoals(p.rows,p.target.length);
    assert.equal(goals.length,[6,24,120,720,360,120][n-3]);
    assert.ok(goals.includes(p.target.join("")));
  }
});
test("count only siding to headshunt arrivals, independently from couplings",async()=>{
  const {countPull}=await load("domain/shunting");
  let p=newPuzzle(7,[11,12,13,14]);
  for(const [a,b] of [[0,14],[14,11],[11,14],[14,14],[14,12],[12,13],[13,14],[99,14]])
    p=countPull(p,a,b);
  assert.equal(p.pulls,2);
  assert.equal(p.moves,0);
  p=shunt(p,11,1,true);
  assert.equal(p.pulls,2);
  assert.equal(p.moves,1);
  const won={...p,train:[],rows:[p.target,[],[]]};
  assert.equal(countPull(won,11,14),won);
});
test("every supported starting distribution keeps its wagons and gets a different reachable goal",async()=>{
  const {startRound}=await load("domain/shunting");
  for(let a=0;a<=5;a++)for(let b=0;b<=3;b++)for(let c=0;c<=3;c++)for(let d=0;d<=3;d++){
    const total=a+b+c+d;
    if(total<3||total>8)continue;
    let id=0;
    const rows=[a,b,c,d].map(n=>Array.from({length:n},()=>++id));
    const train=rows.pop();
    const p=startRound({loco:7,tracks:[1,2,3,4],rows,train},1000);
    assert.deepEqual(p.rows,rows);
    assert.deepEqual(p.train,train);
    assert.notDeepEqual(p.target,rows[0]);
    assert.equal(p.target.length,Math.min(5,total));
    assert.equal(solved(p),false);
  }
});
test("next round preserves the final order, colours and tracks, restarting only scores and clock",async()=>{
  const {startRound,elapsed}=await load("domain/shunting");
  const p={...newPuzzle(7,[1,2,3,4]),target:[4,5,1,2,3]};
  const won=shunt(shunt(p,2,2,true),1,2,false);
  assert.ok(solved(won));
  assert.ok(won.finishedAt>=p.startedAt);
  assert.equal(elapsed(won,won.finishedAt+10000),elapsed(won,won.finishedAt));
  const q=startRound(won,1000);
  assert.deepEqual(q.rows,won.rows);
  assert.deepEqual(q.colors,won.colors);
  assert.deepEqual(q.tracks,won.tracks);
  assert.notDeepEqual(q.target,won.target);
  assert.equal(q.moves+q.pulls,0);
  assert.equal(elapsed(q,4500),3);
});
test("save stores the whole layout without rolling a target or restarting a valid round",async()=>{
  const {saveSetup,startRound,countPull}=await load("domain/shunting");
  const config={loco:7,tracks:[1,2,3,4],rows:[[1],[2],[3]],train:[],colors:["red","green","blue"]};
  const saved=saveSetup(null,config);
  assert.equal(solved(saved),false);
  assert.equal(countPull(saved,1,4),saved);
  assert.equal(saved.startedAt,undefined);
  const p={...startRound(saved,123),moves:4,pulls:2};
  const changed={...config,loco:12,tracks:[5,6,7,8],colors:["blue","green","red"],rows:[[2],[1],[3]]};
  assert.deepEqual(saveSetup(p,changed),{...p,...changed});
  const pending=saveSetup(p,{...config,rows:[[1,4],[2],[3]]});
  assert.equal(pending.target.length,0);
  assert.equal(pending.startedAt,undefined);
  assert.deepEqual(startRound(pending).rows,pending.rows);
});
test("manual finish freezes a saved unsolved round and keeps coupled wagons for the next goal",async()=>{
  const {finishRound,elapsed,countPull,startRound,ended}=await load("domain/shunting");
  const playing=shunt({...newPuzzle(7,[1,2,3,4]),startedAt:1000},1,2,true);
  const stopped=JSON.parse(JSON.stringify(finishRound(playing,6000)));
  assert.ok(ended(stopped));
  assert.equal(solved(stopped),false);
  assert.equal(elapsed(stopped,90000),5);
  assert.equal(finishRound(stopped),stopped);
  assert.equal(countPull(stopped,1,4),stopped);
  assert.equal(shunt(stopped,1,2,false),stopped);
  const next=startRound(stopped,10000);
  assert.equal(ended(next),false);
  assert.deepEqual(next.rows,playing.rows);
  assert.deepEqual(next.train,playing.train);
  assert.equal(next.moves,0);
});
test("help demo follows real coupling rules without changing earlier frames",async()=>{
  const {exampleRound}=await load("domain/shuntingExample");
  const frames=exampleRound();
  assert.deepEqual(frames.map(f=>f.block),[2,2,4,1,1]);
  assert.deepEqual(frames[0].p.rows[1],[4,5]);
  assert.deepEqual(frames[1].p.train,[4,5]);
  assert.deepEqual(frames[1].p.rows[1],[]);
  const last=frames.at(-1).p;
  assert.deepEqual(last.rows[0],[4,5,1,2,3]);
  assert.deepEqual(last.rows[2],[6,7,8]);
  assert.equal(last.pulls,1);
  assert.equal(last.moves,2);
  assert.ok(solved(last));
});
