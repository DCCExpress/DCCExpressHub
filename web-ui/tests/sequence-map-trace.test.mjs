import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { LayoutView } = await load("models/editor/core/LayoutView");
const { TrackStraightElement: Rail } = await load("models/editor/elements/TrackStraightElement");
const { TrackTurnoutRightElement: Right } = await load("models/editor/elements/TrackTurnoutRightElement");
const { BlockElement: Block } = await load("models/editor/elements/BlockElement");
const { createSequenceMapTrace, sequenceMapCopy } = await load("components/routes/sequenceMapTrace");

function junction() {
  const layout = new LayoutView();
  layout.clearAll();
  const turnout = Object.assign(new Right(0, 0), { turnoutAddress: 0 });
  const a = new Rail(-1, 0), b = new Rail(1, 0), c = new Rail(1, 1);
  c.rotation = 45;
  const rails = { a, b, c };
  const blocks = {};
  layout.addElement(turnout, "track");
  for (const [name, rail] of Object.entries(rails)) {
    layout.addElement(rail, "track");
    blocks[name] = new Block(rail.x, rail.y);
    layout.addElement(blocks[name], "blocks");
  }
  const graph = { nodes: Object.entries(rails).map(([name, rail]) => ({ name, elementIds: [rail.id] })) };
  const route = (from, to) => ({
    blockPath: [blocks[from], blocks[to]],
    edgePath: [{ from, to, turnoutPath: [{ elementId: turnout.id, turnoutStates: [] }] }],
    turnoutStates: [],
  });
  return { layout, graph, route, turnout, rails };
}

test("sequence preview follows a turnout without an address in either direction without changing it", () => {
  const { layout, graph, route, turnout, rails } = junction();
  const original = turnout.turnoutClosed;
  const trace = createSequenceMapTrace(layout, graph);
  for (const [from, to] of [["a","b"], ["b","a"], ["a","c"], ["c","a"]]) {
    const path = trace(route(from, to));
    assert.deepEqual(path.map(p => p.rail.id), [rails[from].id, turnout.id, rails[to].id]);
    assert.equal(turnout.turnoutClosed, original);
  }
  // No inferred branch leaks into the live layout's route highlighting.
  assert.deepEqual(layout.createPathTracer()(route("a","b").blockPath.map(b => b.id), new Map(), true), []);
});

test("sequence preview refuses missing or ambiguous turnout geometry", () => {
  const { layout, graph, route, rails } = junction();
  assert.deepEqual(createSequenceMapTrace(layout)(route("a", "b")), []);
  graph.nodes[1].elementIds.push(rails.c.id);
  assert.deepEqual(createSequenceMapTrace(layout, graph)(route("a","b")), []);
});

test("sequence map keeps occupied rails and turnout branches neutral without changing the live layout", () => {
  const { layout, rails, turnout } = junction();
  const free = new Rail(0, 0).stateColor;
  for (const track of [rails.a, turnout]) {
    track.address = 42;
    track.occupied = true;
  }
  const copy = sequenceMapCopy(layout);
  for (const track of [rails.a, turnout]) {
    const preview = copy.track.elements.find(t => t.id === track.id);
    assert.equal(preview.address, 42);
    preview.occupied = true;
    assert.equal(preview.stateColor, free);
    assert.equal(preview.getConnectionColor(0), free);
    assert.notEqual(track.stateColor, free);
    assert.equal(track.isTrackOccupied(), true);
  }
});
