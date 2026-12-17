import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const code=ts.transpileModule(readFileSync(new URL("../src/domain/gameSelection.ts",import.meta.url),"utf8"),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function open(local,session=new Map()){
  const storage=map=>({getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)});
  const api={};
  vm.runInNewContext(code,{exports:api,localStorage:storage(local),sessionStorage:storage(session)});
  return api;
}
test("all games survive a fresh session and a stale tab cannot override the latest choice",()=>{
  const local=new Map();
  assert.equal(open(local).readSelectedGame(),null);
  open(local).persistSelectedGame("yard");
  assert.equal(open(local).readSelectedGame(),"yard");
  open(local).persistSelectedGame("timetable");
  assert.equal(open(local).readSelectedGame(),"timetable");
  open(local).persistSelectedGame("city");
  assert.equal(open(local,new Map([["layout.game","yard"]])).readSelectedGame(),"city");
  assert.equal(open(local).readSelectedGame(),"city");
});
test("upgrade copies a previous session choice to persistent storage",()=>{
  const local=new Map();
  assert.equal(open(local,new Map([["layout.game","yard"]])).readSelectedGame(),"yard");
  assert.equal(open(local).readSelectedGame(),"yard");
});
