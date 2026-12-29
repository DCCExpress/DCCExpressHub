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

test('38 selectable event nodes and 11 readable retired kinds', () => {
  const palette = read('components/automation/AutomationFlowPalette.tsx').split('const ITEMS:')[1].split('];')[0];
  const kinds = [...palette.matchAll(/kind:\s*"([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(kinds).size,38);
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

test("state filters keep a single ordinary wire, explicit false values and both turnout motors", () => {
  const data = [
    {kind:"trigger"},
    {kind:"sensorState",sensorAddress:12,sensorState:false},
    {kind:"turnoutState",turnoutElementId:21,turnoutLabel:"V4",turnoutStateKey:"co",
     turnoutCommands:[{address:31,closed:true},{address:32,closed:false}]},
    {kind:"log",message:"matched"},
  ];
  const doc = normalize({pages:[{id:"p",name:"Test"}],
    nodes:data.map((d,i)=>({id:String(i),data:{...d,pageId:"p"}})),
    edges:[0,1,2].map(i=>({source:String(i),target:String(i+1)}))});
  const saved = normalize(JSON.parse(JSON.stringify(doc)));
  assert.equal(saved.edges.length,3);
  assert.ok(saved.edges.every(edge=>!edge.sourceHandle));
  for (const i of [1,2]) {
    assert.ok(!input(saved.nodes[i].data.kind));
    for (const [key,value] of Object.entries(data[i])) assert.deepEqual(saved.nodes[i].data[key], value);
  }
  const {code} = generate(saved, "p", {inputNodeId:"0",inputPayload:{address:99}});
  assert.ok(code.includes("__flowState('sensor', 12) === false"));
  assert.ok(code.includes("__flowTurnoutMatches(21, 31, true, 32, false)"));
  assert.doesNotMatch(code,/waitForSensor|setSensor|setTurnout/);
});

test("block filters remember occupancy or the selected locomotive without replacing the payload", () => {
  for (const condition of ["occupied", "free", "loco"]) {
    const data = [
      {kind:"trigger"},
      {kind:"blockState",blockElementId:42,blockName:"B1",blockCondition:condition,locoAddress:7,locoLabel:"BR110 (#7)"},
      {kind:"log",message:"matched"},
    ];
    const saved = normalize(JSON.parse(JSON.stringify(normalize({
      pages:[{id:"p",name:"Test"}],nodes:data.map((d,i)=>({id:String(i),data:{...d,pageId:"p"}})),
      edges:[{source:"0",target:"1"},{source:"1",target:"2"}],
    }))));
    assert.equal(saved.edges.length,2);
    assert.ok(!input(saved.nodes[1].data.kind));
    for (const [key,value] of Object.entries(data[1])) assert.deepEqual(saved.nodes[1].data[key],value);
    const {code} = generate(saved,"p",{inputNodeId:"0",inputPayload:{address:99}});
    assert.ok(code.includes(`__flowBlockMatches(42, "${condition}", 7)`));
    assert.doesNotMatch(code,/setBlock|payload\.locoAddress =/);
  }
});

test("signal filters keep a high VPin address, the signal identity and its custom aspect", () => {
  const filter = {kind:"signalStateFilter",signalElementId:51,accessoryAddress:28000,
    signalLabel:"S1 · #28000",signalState:'Clear "40"'};
  const saved = normalize(JSON.parse(JSON.stringify(normalize({
    pages:[{id:"p",name:"Test"}],
    nodes:[{kind:"trigger"},filter,{kind:"log",message:"matched"}]
      .map((data,i)=>({id:String(i),data:{...data,pageId:"p"}})),
    edges:[{source:"0",target:"1"},{source:"1",target:"2"}],
  }))));
  for (const [key,value] of Object.entries(filter)) assert.equal(saved.nodes[1].data[key],value);
  assert.ok(!input(filter.kind));
  assert.equal(saved.edges.length,2);
  assert.ok(saved.edges.every(edge=>!edge.sourceHandle));
  const {code} = generate(saved,"p",{inputNodeId:"0",inputPayload:{address:99}});
  assert.ok(code.includes(`__flowSignalMatches(51, 28000, ${JSON.stringify(filter.signalState)})`));
  assert.doesNotMatch(code,/setSignal|waitForSignal/);
});

test("locomotive state filters retain source, condition and optional function binding", () => {
  for (const [locoCondition,locoSource,expression,binding] of [
    ["moving","fixed","7",0], ["stopped","event","payload?.locoAddress",0],
    ["forward","block","dcc.getBlock(42)",0], ["reverse","target","dcc.getBlockTargetLoco(42)",0],
    ["functionOn","fixed","7",12], ["functionOff","event","payload?.locoAddress",0],
  ]) {
    const filter = {kind:"locoState",locoAddress:7,locoLabel:"BR110 (#7)",blockElementId:42,
      locoCondition,locoSource,functionNumber:0,functionBindingId:binding || null,functionBindingLabel:binding ? "Horn" : ""};
    const saved = normalize(JSON.parse(JSON.stringify(normalize({
      pages:[{id:"p",name:"Test"}],
      nodes:[{kind:"trigger"},filter,{kind:"log",message:"matched"}]
        .map((data,i)=>({id:String(i),data:{...data,pageId:"p"}})),
      edges:[{source:"0",target:"1"},{source:"1",target:"2"}],
    }))));
    for (const [key,value] of Object.entries(filter)) assert.equal(saved.nodes[1].data[key],value);
    assert.ok(!input(filter.kind));
    assert.equal(saved.edges.length,2);
    assert.ok(saved.edges.every(edge=>!edge.sourceHandle));
    const {code} = generate(saved,"p",{inputNodeId:"0",inputPayload:{locoAddress:3}});
    assert.ok(code.includes(`__flowLocoMatches(Number(${expression} ?? 0), "${locoCondition}", 0, ${binding})`));
    assert.doesNotMatch(code,/setLoco|payload\.locoAddress =/);
    for(const lang of ["en","hu","de"]) assert.ok(JSON.parse(read("i18n/ui."+lang+".json"))["flow_"+locoCondition]);
  }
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
