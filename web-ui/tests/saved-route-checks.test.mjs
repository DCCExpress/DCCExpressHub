import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./editor-test-runtime.mjs";

await load("i18n");
const { reviewSequence, routeIssue, routeStartCheck, savedRouteErrors, timetableRouteIssues } = await load("components/routes/routeValidation");
const { currentRouteTable } = await load("services/clientRouteGraphCache");
const { resolveMovementRouteVectorEntry } = await load("services/movementRouteVector");
const { LayoutView } = await load("models/editor/core/LayoutView");
const { normalizeTimetableEntries } = await load("services/automationApi");
const { routeSegment } = await load("components/routes/sequentialRouteSelection");
const { selectLeg, openRows } = await load("components/routes/sequenceRouteRows");
const names = id => ["", "A1", "B1", "C1", "B2"][id] ?? "#" + id;

function path(ids, direction = "forward", variantId = ids.join("-")) {
  return { fromBlockId: ids[0], toBlockId: ids.at(-1), locoDirection: direction,
    variantId, nodes: ids.map(String), arrivalDirection: direction, turnoutStates: [],
    blockPath: ids.map((id, nodeIndex) => ({ id, nodeIndex })),
    edgePath: ids.slice(1).map((id, i) => ({ from: String(ids[i]), to: String(id),
      locoDirection: direction, turnoutStates: [], turnoutPath: [] })) };
}
const out = path([1, 2, 3]), back = path([3, 4, 1], "reverse");
const table = [out, back];
const ref = route => routeSegment(route, 1, route.locoDirection).routeRef;
const empty = { id: "s", name: "Loop", enabled: true, steps: [], segments: [], directionMode: "departure" };
const first = selectLeg(empty, ref(out), false);
const loop = selectLeg(first, ref(back), false);

test("start checks follow the chosen variant, including later legs and intermediate blocks, without blocking saves", async () => {
  const { BlockElement } = await load("models/editor/elements/BlockElement");
  const { TrackStraightElement } = await load("models/editor/elements/TrackStraightElement");
  const { TrackTurnoutLeftElement } = await load("models/editor/elements/TrackTurnoutLeftElement");
  const { TrackSignalElement } = await load("models/editor/elements/TrackSignalElement");
  const layout = new LayoutView();
  layout.clearAll();
  const via = new BlockElement(2, 1);
  via.name = "B2";
  via.sensorAddress = 510;
  const turnout = new TrackTurnoutLeftElement(9, 1);
  turnout.name = "V4";
  const signal = new TrackSignalElement(1, 1);
  const spare = new TrackTurnoutLeftElement(14, 1);
  for (const e of [via, turnout, signal, spare]) layout.addElement(e, e.layerName);
  via.id = 4;
  turnout.id = 59;
  const faulty = path([3,4,1], "reverse");
  faulty.edgePath[1].turnoutPath.push({ elementId: 59, turnoutStates: [] });
  const routes = [out, faulty];
  const check = routeStartCheck(layout);
  assert.equal(routeIssue(ref(out), routes, names, check), undefined);
  assert.equal(reviewSequence(loop, routes, names, true, check).issue, undefined);
  const issue = reviewSequence(loop, routes, names, false, check).issue;
  assert.match(issue, /Route 2 .*Start blocked/);
  assert.match(issue, /B2.*510/);
  assert.match(issue, /V4 #59/);
  const actions = [{targetType:"sequential",targetId:"s"}, {targetType:"movement",targetId:"m"},
    {targetType:"fromto",routeRef:ref(faulty)}, {targetType:"fromto",routeRef:ref(out)}];
  const doc = { pages:[{id:"m",name:"Return",routeRef:ref(faulty)}], sequences:[loop] };
  assert.equal(timetableRouteIssues([{actions}], doc, routes, names, check).size, 3);
  assert.equal(timetableRouteIssues([{actions}], doc, routes, names).size, 0);
  turnout.turnoutAddress = 7;
  const rail = new TrackStraightElement(2, 1);
  rail.address = 510;
  layout.addElement(rail, rail.layerName);
  assert.equal(reviewSequence(loop, routes, names, false, routeStartCheck(layout)).issue, undefined);
});

test("closures disable fixed paths and timetable starts but keep waiting and editing possible", async () => {
  const { updateClosures, subscribeClosures, pathOpen } = await load("services/blockClosures");
  const layout = new LayoutView();
  layout.clearAll();
  const check = routeStartCheck(layout);
  let changes = 0;
  const unsubscribe = subscribeClosures(() => changes++);
  try {
    const snapshot = {2:{blockId:"2", closureReason:"", closureName:"B1"}};
    updateClosures(snapshot);
    updateClosures(snapshot);
    assert.equal(changes, 1);
    assert.equal(pathOpen(out), false);
    assert.equal(pathOpen(back), true);
    assert.match(reviewSequence(loop, table, names, false, check).issue, /Track closed · B1/);
    assert.equal(reviewSequence(loop, table, names, true, check).issue, undefined);
    assert.equal(routeStartCheck(layout, true)(out), undefined);
    const actions = [{targetType:"sequential",targetId:"s"}, {targetType:"fromto",routeRef:ref(back)}];
    assert.equal(timetableRouteIssues([{actions}], { pages: [], sequences:[loop] }, table, names, check).size, 1);
    updateClosures({3:{blockId:"3",closureName:"C1",closureReason:"repair"}});
    assert.match(check(out), /C1 · repair/);
    updateClosures({3:{blockId:"3",locoAddress:7}});
    assert.equal(pathOpen(out), true);
    assert.equal(check(out), undefined);
    assert.equal(changes, 3);
  } finally { unsubscribe(); updateClosures({}); }
});

test("stale second route is reported by position and path even with all blocks present", () => {
  assert.equal(reviewSequence(loop, table, names).issue, undefined);
  const changed = [out, { ...back, variantId: "replacement" }];
  const review = reviewSequence(loop, changed, names);
  assert.match(review.issue, /Route 2 · C1 → B2 → A1/);
  assert.deepEqual([...review.rows.keys()], [1]);
  assert.equal(reviewSequence(openRows(loop, changed), changed, names, true).issue, review.issue);
  assert.ok(reviewSequence(loop, [], names).issue);
  assert.ok(reviewSequence(loop, [out, { ...back, locoDirection: "forward" }], names).issue);
  assert.ok(reviewSequence(loop, [out, path([3, 2, 1], "reverse", back.variantId)], names).issue);
});

test("return validation requires the exact reverse and identifies the broken shuttle row", () => {
  const shuttle = { ...first, shuttle: true, repeat: true };
  for (const editing of [false, true]) {
    const bad = reviewSequence(shuttle, table, names, editing);
    assert.match(bad.rows.get(0), /C1 → B1 → A1/);
    const inverse = path([3, 2, 1], "reverse");
    assert.equal(reviewSequence(shuttle, [...table, inverse], names, editing).issue, undefined);
    assert.ok(reviewSequence(shuttle, [...table, inverse, { ...inverse, variantId: "duplicate" }], names, editing).issue);
  }
});

test("timetable retains physical variants and checks direct, movement and sequence targets", () => {
  const doc = { pages: [{ id: "m", name: "M", routeRef: ref(out) }], sequences: [loop] };
  const entries = normalizeTimetableEntries([{ id: "e", cron: "*/5 *", actions: [
    { id: "a", targetType: "fromto", routeRef: ref(out), targetId: "A1 to C1" },
    { id: "b", targetType: "movement", targetId: "m" },
    { id: "c", targetType: "sequential", targetId: "s" },
    { id: "d", targetType: "script", targetId: "script" },
  ] }]);
  assert.equal(entries[0].actions[0].routeRef.variantId, out.variantId);
  assert.equal(timetableRouteIssues(entries, doc, table, names).size, 0);
  assert.equal(timetableRouteIssues(entries, doc, [out], names).size, 1);
  assert.equal(timetableRouteIssues(entries, doc, [back], names).size, 3);
  assert.equal(timetableRouteIssues(entries, {pages:[], sequences:[]}, table, names).size, 2);
});

test("the route preview keeps the selected physical variant and cannot substitute another", () => {
  const alt = { ...out, variantId: "alternative", referenceOnly: true };
  const page = { routeRef: ref(alt) };
  const layout = { routeTopology: { routeTable: [out, alt] } };
  assert.equal(resolveMovementRouteVectorEntry(layout, page), alt);
  layout.routeTopology.routeTable.pop();
  assert.throws(() => resolveMovementRouteVectorEntry(layout, page), /not found/);
});

test("legacy checkpoints must match one route and exclude reference-only alternatives", () => {
  const legacy = { ...ref(out), variantId: undefined, viaBlockIds: [] };
  assert.equal(routeIssue(legacy, table, names), undefined);
  const alternative = path([1, 4, 3]);
  assert.ok(routeIssue(legacy, [...table, alternative], names));
  assert.equal(routeIssue(legacy, [...table, { ...alternative, referenceOnly: true }], names), undefined);
  assert.ok(routeIssue(ref(out), [alternative], names));
});

test("integrity rechecks the live layout and never uses cached routes after the direction is removed", () => {
  const layout = LayoutView.fromJSON(JSON.parse(readFileSync(new URL("./fixtures/c1-yard-topology.json", import.meta.url))));
  const route = currentRouteTable(layout).find(r => r.locoDirection !== "unknown");
  assert.ok(route);
  const page = { id: "m", name: "Yard", routeRef: ref(route) };
  const doc = { pages: [page], sequences: [] };
  assert.match(savedRouteErrors(layout, doc, [])[0], /Yard.*Start blocked/);
  for (const [i, block] of layout.blocks.elements.entries()) {
    const track = layout.track.elements.find(e => e.x === block.x && e.y === block.y);
    track.address = block.sensorAddress = 501 + i;
  }
  assert.deepEqual(savedRouteErrors(layout, doc, []), []);
  const elements = layout.track.elements;
  const direction = elements.splice(elements.findIndex(e => e.type === "trackdirection"), 1)[0];
  assert.match(savedRouteErrors(layout, doc, [])[0], /Yard/);
  elements.push(direction);
  assert.deepEqual(savedRouteErrors(layout, doc, []), []);
});
