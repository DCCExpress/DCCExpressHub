import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
const source = ts.transpileModule(read('domain/automationFlow.ts'), {
  compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}
}).outputText;
const {generateAutomationFlowPageScript: generate, normalizeAutomationFlowDocument: normalize, retiredFlowKinds, isAutomationFlowInputNodeKind: input}
  = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('33 selectable event nodes and 11 readable retired kinds', () => {
  const palette = read('components/automation/AutomationFlowPalette.tsx').split('const ITEMS:')[1].split('];')[0];
  const kinds = [...palette.matchAll(/kind:\s*"([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(kinds).size,33);
  assert.equal(kinds.filter(input).length,10);
  assert.equal(retiredFlowKinds.size,11);
  for (const kind of retiredFlowKinds) assert.ok(!kinds.includes(kind));
  const all=[...kinds,...retiredFlowKinds];
  const doc = normalize({pages:[{id:'p',name:'P'}],
    nodes:all.map(kind=>({id:kind,data:{pageId:'p',kind}})),edges:[]});
  assert.deepEqual(doc.nodes.map(n=>n.data.kind),all);
  for(const lang of ['en','hu','de']){
    const labels = JSON.parse(read('i18n/ui.'+lang+'.json'));
    for (const m of palette.matchAll(/labelKey:\s*"ui\.([^"]+)"/g))
      assert.ok(labels[m[1]],lang+' '+m[1]);
  }
});

test('settings and branch handles survive JSON persistence and old sensor waits keep their success wire',()=>{
 const rules=[{source:'payload',field:'loco.speed',address:0,operator:'gt',value:'14'}];
 const data=[
  {kind:'powerInput',accessoryActive:false},
  {kind:'waitForSensor',timeoutMs:2500,waitMode:'next',stableMs:100},
  {kind:'condition',rules,matchAny:true},
  {kind:'getLoco',locoSource:'target',blockElementId:9},
  {kind:'setSignal',accessoryAddress:28000,signalState:'Stop'},
  {kind:'vpinInput',accessoryAddress:32767},
  {kind:'setVpin',accessoryAddress:32767,outputMode:'pulse',pulseMs:800},
  {kind:'audioPlaylist',playlist:[{name:'a.mp3',gapMs:500},{name:'b.wav',gapMs:0}]},
  {kind:'switch',switchField:'state'},
 ];
 const doc=normalize({pages:[{id:'p',name:'P'}],nodes:data.map((d,i)=>({id:String(i),data:{...d,pageId:'p'}})),
 edges:[{source:'0',target:'1'},{source:'1',target:'2'},{source:'1',target:'3',sourceHandle:'timeout'},
 {source:'2',target:'4',sourceHandle:'true'}]});
 const saved=normalize(JSON.parse(JSON.stringify(doc)));
 assert.deepEqual(saved.edges.map(e=>e.sourceHandle),[undefined,'success','timeout','true']);
 data.forEach((item,i)=>Object.entries(item).forEach(([key,value])=>assert.deepEqual(saved.nodes[i].data[key],value,key)));
});

for (const wait of [false, true]) {
  test("sensor-triggered audio preserves wait mode " + wait, () => {
    const doc = normalize({
      pages: [{id: "p", name: "Arrival"}],
      nodes: [
        {id: "s", data: {pageId: "p", kind: "sensorInput", sensorAddress: 1001}},
        {id: "a", data: {pageId: "p", kind: "playAudio", audioName: "arrival.mp3", audioWaitForEnd: wait}},
        {id: "l", data: {pageId: "p", kind: "log", message: "done"}},
      ],
      edges: [{source: "s", target: "a"}, {source: "a", target: "l"}],
    });
    const {code} = generate(doc, "p", {inputNodeId: "s", inputPayload: {address: 1001, state: true}});
    assert.match(code, /playAudio\("arrival\.mp3"\);[\s\S]*log\("done"/);
    assert.equal(code.includes('await playAudio("arrival.mp3")'), wait);
  });
}
