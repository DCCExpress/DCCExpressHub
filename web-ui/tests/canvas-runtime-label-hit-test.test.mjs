import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { load } from "./editor-test-runtime.mjs";

test("labels migrate from old layers, survive save and reload and hide independently", async () => {
  const { LayoutView } = await load("models/editor/core/LayoutView");
  const { LabelElement } = await load("models/editor/elements/LabelElement");
  const { getTrackCanvasHitElement: hit } = await load("components/track-canvas/trackCanvasRuntimeHitTest");
  const { applySelectionRect } = await load("components/track-canvas/trackCanvasSelection");
  const layout = LayoutView.fromJSON({layers:["buildings","track","buttons","labels"].map((id,i)=>({
    id, elements:[{type:"label",id:10+i,x:i,y:0,text:id,rotation:0,fontSize:14,offsetX:3}]
  }))});
  const fresh = new LabelElement(5,0);
  assert.equal(fresh.layerName,"labels");
  layout.addElement(fresh,"buildings");
  const restored = LayoutView.fromJSON(JSON.parse(JSON.stringify(layout)));
  assert.equal(restored.labels.elements.length,5);
  assert.equal(restored.getAllElements().length,5);
  assert.ok(restored.labels.elements.every(item=>item.layerName==="labels"));
  const old = restored.labels.elements.find(item=>item.id===10);
  assert.equal(old.text,"buildings");
  assert.equal(old.offsetX,3);
  assert.equal(hit(restored,0,0,true,false,true,true),old);
  assert.equal(hit(restored,0,0,true,true,true,false),null);
  assert.equal(hit(restored,0,0,false,true,true,true),null);
  const rect={startGridX:0,startGridY:0,endGridX:6,endGridY:2};
  assert.equal(applySelectionRect(restored,rect,false,false,true,true).length,5);
  assert.equal(applySelectionRect(restored,rect,false,true,true,false).length,0);
});

test("economy and buildings have independent drawing and selection on legacy layouts", async () => {
  const { getTrackCanvasHitElement } = await load("components/track-canvas/trackCanvasRuntimeHitTest");
  const { applySelectionRect } = await load("components/track-canvas/trackCanvasSelection");
  const { IndustryElement } = await load("models/editor/elements/IndustryElement");
  const { LayoutView } = await load("models/editor/core/LayoutView");
  const painted = [];
  const items = [Object.create(IndustryElement.prototype), {}].map((item, x) =>
    Object.assign(item, { type: x ? "building" : "industry", visible: true, layerName: "buildings",
      hitTest: col => col === x, getBounds: () => ({x,y:0,width:1,height:1}),
      draw: () => painted.push(x), drawMarked: () => painted.push(x+2) }));
  const empty = { elements: [], visible:true, draw() {} };
  const buildings = { id:"buildings", visible:true, elements:items };
  const layout = { pendingBranches:[], track:empty, blocks:empty, sensors:empty, signals:empty, buttons:empty, labels:empty, buildings,
    findLayerOfElement: () => buildings, getAllElements: () => items, getAllVisibleElements: () => items,
    unselectAll: () => items.forEach(item => item.selected = false) };
  for (const b of [true,false]) for (const c of [true,false]) {
    painted.length = 0;
    LayoutView.prototype.draw.call(layout, {}, {showBuildings:b,showEconomyCards:c});
    const selected = applySelectionRect(layout, {startGridX:0,startGridY:0,endGridX:2,endGridY:1},false,b,c);
    for (const [x, visible] of [c,b].entries()) {
      assert.equal(painted.includes(x), visible);
      assert.equal(painted.includes(x+2), visible);
      assert.equal(selected.includes(items[x]), visible);
      for (const edit of [true,false])
        assert.equal(getTrackCanvasHitElement(layout,x,0,edit,b,c),visible ? items[x] : null);
    }
  }
});

const read = path => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("runtime ignores labels and prefers block artwork while editing remains unchanged", () => {
  const code = read("components/track-canvas/trackCanvasRuntimeHitTest.ts");
  assert.match(code, /button \?\? label \?\? visibleElements\.find/);
  assert.match(code, /layout\.blocks\.elements\.find/);
  assert.match(code, /element\.visible && element\.hitTest\(x, y\)/);
  assert.match(code, /if \(block\) return block/);
  assert.match(code, /layout\.getAllVisibleElements\(\)\.filter/);
  assert.match(code, /!\(element instanceof LabelElement\)/);
});

test("mouse click, hover and touch use the same runtime hit-testing policy", () => {
  const down = read("components/track-canvas/trackCanvasMouseDown.ts");
  const move = read("components/track-canvas/trackCanvasMouseMove.ts");
  const canvas = read("components/TrackCanvas.tsx");
  assert.match(down, /getTrackCanvasHitElement\(currentLayout, grid\.x, grid\.y, currentEditMode, showBuildings, showEconomyCards, showLabels\)/);
  assert.match(move, /getTrackCanvasHitElement\(currentLayout, grid\.x, grid\.y, editModeRef\.current, showBuildings, showEconomyCards, showLabels\)/);
  assert.match(canvas, /getTrackCanvasHitElement\(currentLayout, grid\.x, grid\.y, editModeRef\.current, visibilityRef\.current\.showBuildings, visibilityRef\.current\.showEconomyCards, visibilityRef\.current\.showLabels\)/);
  assert.equal((canvas.match(/getTrackCanvasHitElement\(layoutRef\.current, grid\.x, grid\.y, editModeRef\.current, visibilityRef\.current\.showBuildings, visibilityRef\.current\.showEconomyCards, visibilityRef\.current\.showLabels\)/g) ?? []).length, 2);
});
