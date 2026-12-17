import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import { createRequire } from "node:module";

const code = readFileSync(new URL("../src/domain/decoderSession.ts", import.meta.url), "utf8");
const {outputText} = ts.transpileModule(code, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}});
const {decoderSession,cvRange,readCvSeries} = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));

function fake(address, pom, values) {
  const commands = [];
  const session = decoderSession(address, pom, async (action, args) => {
    commands.push([action, args]);
    if (args.value !== undefined) values[args.cv] = args.value;
    return {ok:true, value:values[args.cv]};
  }, "invalid response", actual => "wrong address " + actual);
  return {commands, session};
}

test("POM always uses the selected address, including a zero byte", async () => {
  const {commands,session} = fake(12,true,{});
  const decoder = await session;
  await decoder.write(4,0);
  assert.equal(await decoder.read(4),0);
  assert.deepEqual(commands,[["pomWriteCv",{address:12,cv:4,value:0}],["pomReadCv",{address:12,cv:4}]]);
});

test("PROG checks the active address before programming", async () => {
  for (const [address, values, order] of [[12,{29:0,1:12},[29,1]],[1234,{29:32,17:196,18:210},[29,17,18]]]) {
    const {session,commands} = fake(address,false,values);
    const decoder = await session;
    await decoder.write(4,255);
    assert.equal(await decoder.read(4),255);
    assert.deepEqual(commands.map(([,args])=>args.cv),[...order,4,4]);
    assert.ok(commands.every(([,args])=>!("address" in args)));
  }
});

test("PROG rejects wrong addresses and invalid replies before writing", async () => {
  for (const values of [{29:0,1:10},{29:32,17:0,18:12},{29:256},{}]) {
    const {session,commands} = fake(12,false,values);
    await assert.rejects(session);
    assert.ok(commands.every(([action])=>action==="readCv"));
  }
});

test("invalid inputs do not send a command", async () => {
  const {session,commands} = fake(12,true,{});
  const decoder = await session;
  for (const [cv,v] of [[0,1],[1025,1],[3,-1],[4,256],[4,1.5],[4,""]])
    await assert.rejects(decoder.write(cv,v));
  assert.equal(commands.length,0);
});

test("CV ranges include both endpoints and reject invalid bounds", () => {
  assert.deepEqual(cvRange(1024,1024),[1024]);
  assert.equal(cvRange(1,1024).length,1024);
  for (const [a,b] of [[0,2],[5,4],[1,1025],["",4],[1.5,4],[1,"4"]])
    assert.deepEqual(cvRange(a,b),[]);
});

test("range reads preserve zero, stop on a bad reply and never retry in PROG", async () => {
  const {commands,session} = fake(12,true,{4:0,5:255,6:-1,7:42});
  const received = {};
  await assert.rejects(readCvSeries(cvRange(4,7),(await session).read,()=>{},
    (id,v)=>{received[id]=v;}), /CV6/);
  assert.deepEqual(received,{4:0,5:255});
  assert.deepEqual(commands.map(([,args])=>args.cv),[4,5,6]);
  assert.ok(commands.every(([action])=>action==="pomReadCv"));
});

test("stop keeps the current reply without starting another read", async () => {
  const {commands,session} = fake(12,true,{1:9,2:4});
  const received = {};
  await assert.rejects(readCvSeries([1,2],(await session).read,
    (_,index)=>{if(index===1) throw Error("stop");},(id,v)=>{received[id]=v;}), /stop/);
  assert.deepEqual(received,{1:9});
  assert.equal(commands.length,1);
});

test("shared bit controls and DEC/HEX/BIN agree for every byte", () => {
  const source = readFileSync(new URL("../src/components/programming/CvByteEditor.tsx", import.meta.url), "utf8");
  const {outputText} = ts.transpileModule(source.replace('import "./CvByteEditor.css";', ""), {fileName:"CvByteEditor.tsx", compilerOptions:{
    module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.ReactJSX, target:ts.ScriptTarget.ES2022,
  }});
  const components = {};
  new Function("exports","require",outputText)(components,createRequire(import.meta.url));
  for (const value of [null, 0]) {
    const keys = components.BitEditor({value, disabled:value===0, onChange:()=>assert.fail()}).props.children;
    for (const key of keys) {
      assert.equal(key.props.disabled,true);
      assert.equal(key.props.children[1].props.children,value===null?"—":"0");
      key.props.onClick();
    }
  }
  for (let value = 0; value < 256; value++) {
    let next;
    const controls = components.BitEditor({value,onChange:v=>{next=v;}}).props.children;
    assert.equal(controls.length,8);
    for (const [index,card] of controls.entries()) {
      const bit = 7-index;
      const button = card.props;
      const active = Boolean(value & (1 << bit));
      assert.equal(button["aria-label"],"Bit "+bit);
      assert.equal(button["aria-pressed"],active);
      assert.equal(button.children[1].props.children,active?"1":"0");
      button.onClick();
      assert.equal(next,value ^ (1 << bit));
    }
    const formats = components.CvValueFormats({value}).props.children.map(el=>el.props.children.join(""));
    assert.deepEqual(formats,["DEC "+value,"HEX 0x"+value.toString(16).padStart(2,"0").toUpperCase(),"BIN "+value.toString(2).padStart(8,"0")]);
  }
});
