import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./editor-test-runtime.mjs";

const { LayoutView } = await load("models/editor/core/LayoutView");
const { RouteButtonElement } = await load("models/editor/elements/RouteButtonElement");
const { default: TrackTurnoutDoubleElement } = await load("models/editor/elements/TrackTurnoutDoubleElement");
const { TrackTurnoutThreeWayElement } = await load("models/editor/elements/TrackTurnoutThreeWayElement");
const { inspectProjectIntegrity, turnoutAddressWarnings, routeTurnoutWarnings } = await load("services/layoutIntegrity");
const { TrackTurnoutLeftElement } = await load("models/editor/elements/TrackTurnoutLeftElement");

test("turnout warnings follow physical IDs, including unaddressed passages and repeated visits", () => {
  const layout = new LayoutView();
  layout.clearAll();
  const first = new TrackTurnoutLeftElement(12, 3);
  const other = new TrackTurnoutLeftElement(15, 3);
  const double = new TrackTurnoutDoubleElement(19, 3);
  double.turnout1Address = 22;
  for (const element of [first, other, double]) layout.addElement(element, element.layerName);
  const warnings = turnoutAddressWarnings(layout.track.elements);
  assert.equal(warnings.size, 3);
  assert.ok(warnings.get(first.id).message.includes("#" + first.id));
  assert.ok(warnings.get(first.id).message.includes("(12, 3)"));
  const edge = { turnoutPath: [{ elementId: first.id, turnoutStates: [] }] };
  assert.deepEqual(routeTurnoutWarnings(warnings, [edge, edge]).map(w => w.id), [first.id]);
  assert.deepEqual(routeTurnoutWarnings(warnings, [{ turnoutPath: [] }]), []);
  first.turnoutAddress = 40;
  double.turnout2Address = 23;
  const corrected = turnoutAddressWarnings(layout.track.elements);
  assert.deepEqual([...corrected.keys()], [other.id]);
  assert.deepEqual(routeTurnoutWarnings(corrected, [edge]), []);
});

test("route integrity accepts Double and ThreeWay turnouts", () => {
  const layout = new LayoutView();
  layout.clearAll();

  const doubleTurnout = new TrackTurnoutDoubleElement(0, 0);
  const threeWayTurnout = new TrackTurnoutThreeWayElement(4, 0);
  const route = new RouteButtonElement(0, 4);

  layout.addElement(doubleTurnout, doubleTurnout.layerName);
  layout.addElement(threeWayTurnout, threeWayTurnout.layerName);
  layout.addElement(route, route.layerName);

  route.routeTurnouts = [
    {
      turnoutId: doubleTurnout.id,
      closed: false,
      secondClosed: false,
    },
    {
      turnoutId: threeWayTurnout.id,
      closed: true,
      secondClosed: false,
    },
  ];

  const report = inspectProjectIntegrity(
    layout,
    [],
    null
  );

  const routeArea = report.areas.find(
    area => area.area === "Route buttons"
  );

  assert.ok(routeArea);
  assert.equal(routeArea.checked, 1);
  assert.deepEqual(
    routeArea.issues.filter(issue => issue.level === "error"),
    []
  );
});
