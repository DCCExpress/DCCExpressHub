import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

const { LayoutView } = await load("models/editor/core/LayoutView");
const { normalizeStationRoutes, normalizeStationRouteWait, isValidStationRouteWait } = await load("domain/layout/stationRoutes");

const legacy = {
  id: "route-1", name: "Regional", fromStationId: "A", toStationId: "B",
  enabled: true,
  via: [{ type: "block", targetId: "11", behavior: "stop" }, { type: "station", targetId: "C", behavior: "pass" }],
};
const zero = { waitMode: "fixed", waitSeconds: 0, minSeconds: 0, maxSeconds: 0 };

test("legacy station routes become one round trip and retain their VIA points", () => {
  const layout = LayoutView.fromJSON({ stationRoutes: [{ ...legacy, shuttle: false, allowReverse: false }] });
  assert.deepEqual(layout.stationRoutes, [{ ...legacy, repeat: false, fromWait: zero, toWait: zero }]);
  assert.deepEqual(LayoutView.fromJSON(JSON.parse(JSON.stringify(layout))).stationRoutes, layout.stationRoutes);
});

test("a station shuttle retains the repeat switch, independent dwell times and VIA settings across a layout reload", () => {
  const shuttle = {
    ...legacy, repeat: true,
    fromWait: { ...zero, waitSeconds: 10 },
    toWait: { ...zero, waitMode: "random", minSeconds: 5, maxSeconds: 12 },
  };
  const layout = LayoutView.fromJSON({ stationRoutes: [{ ...shuttle, allowReverse: false, shuttle: true }] });
  assert.deepEqual(LayoutView.fromJSON(JSON.parse(JSON.stringify(layout))).stationRoutes, [shuttle]);
});

test("station platform selection survives reload and cloning, with Auto as the legacy fallback", async () => {
  const { cloneStationRoute } = await load("domain/layout/stationRoutes");
  for (const platformSelection of ["auto", "random"]) {
    const layout = LayoutView.fromJSON({ stationRoutes: [{ ...legacy, platformSelection }] });
    const [route] = LayoutView.fromJSON(JSON.parse(JSON.stringify(layout))).stationRoutes;
    assert.equal(route.platformSelection, platformSelection);
    assert.equal(cloneStationRoute(route, "copy", "Copy").platformSelection, platformSelection);
  }
  for (const platformSelection of [undefined, "unknown", true]) {
    assert.equal(normalizeStationRoutes([{ ...legacy, platformSelection }])[0].platformSelection, undefined);
  }
});

test("only explicit repeat enables continuous trips, ignoring stale flags of legacy one-way routes", () => {
  assert.equal(normalizeStationRoutes([{ ...legacy, repeat: true }])[0].repeat, true);
  for (const shuttle of [false, "true", 1]) {
    const [route] = normalizeStationRoutes([{ ...legacy, shuttle, repeat: true }]);
    assert.equal("shuttle" in route, false);
    assert.equal("allowReverse" in route, false);
    assert.equal(route.repeat, false);
  }
  assert.equal(normalizeStationRoutes([{ ...legacy, shuttle: true, repeat: "true" }])[0].repeat, false);
});

test("station wait fields use whole seconds and reject inverted random intervals", () => {
  assert.deepEqual(normalizeStationRouteWait({ waitMode: "pass", waitSeconds: -5, minSeconds: NaN, maxSeconds: 99999 }),
    { ...zero, maxSeconds: 86400 });
  const wait = normalizeStationRouteWait({ waitMode: "random", minSeconds: 12.5, maxSeconds: 10 });
  assert.equal(wait.minSeconds, 12);
  assert.equal(isValidStationRouteWait(wait), false);
  assert.equal(isValidStationRouteWait({ ...wait, maxSeconds: 12 }), true);
  assert.equal(isValidStationRouteWait({ ...wait, waitMode: "fixed" }), true);
});

test("a clone has independent waits and VIA points, no locomotive and no implicit second assignment", async () => {
  const { assignedStationRoute, cloneStationRoute } = await load("domain/layout/stationRoutes");
  const [task] = normalizeStationRoutes([{ ...legacy, locoId:"first", shuttle:true, repeat:true,
    fromWait:{waitSeconds:3}, returnVia:[{type:"station",targetId:"Z"}] }]);
  const copy = cloneStationRoute(task,"copy","Another");
  assert.equal(copy.locoId, undefined);
  assert.equal(copy.id,"copy");
  assert.equal(copy.repeat,true);
  assert.deepEqual(normalizeStationRoutes(JSON.parse(JSON.stringify([task])))[0],task);
  copy.fromWait.waitSeconds = 12;
  copy.returnVia[0].targetId = "X";
  assert.equal(task.fromWait.waitSeconds,3);
  assert.equal(task.returnVia[0].targetId,"Z");
  assert.equal(assignedStationRoute([task],copy.id,"first"),task);
  assert.equal(assignedStationRoute([{...task,enabled:false}],copy.id,"first"),undefined);
  assert.equal(assignedStationRoute([task],task.id,"first"),undefined);
});

test("station VIA dwell is explicit, mirrored by visit and persisted independently on each leg", async () => {
  const { stationWaypoints, stationViaLabel, invalidStationVia, cloneStationRoute } = await load("domain/layout/stationRoutes");
  const fixed = { ...zero, waitSeconds: 7 };
  const random = { ...zero, waitMode: "random", minSeconds: 4, maxSeconds: 9 };
  const via = [legacy.via[0], { ...legacy.via[1], wait: fixed }, { ...legacy.via[0], wait: random }];
  const [route] = normalizeStationRoutes([{ ...legacy, via }]);
  assert.equal(route.via[0].wait, undefined, "a historic Stop note must not surprise the operator");
  assert.deepEqual(stationWaypoints(route, true).map(v => v.wait), [random, fixed, undefined]);
  assert.equal(stationViaLabel("B1", route.via[0]), "B1");
  assert.equal(stationViaLabel("Central", route.via[1]), "Central (7 s)");
  assert.equal(stationViaLabel("B1", route.via[2]), "B1 (4–9 s)");
  const copy = cloneStationRoute(route, "next", "Another");
  copy.via[1].wait.waitSeconds = 0;
  assert.equal(route.via[1].wait.waitSeconds, 7);
  copy.returnVia = [{ ...legacy.via[1], wait: { ...random, minSeconds: 10 } }];
  assert.equal(invalidStationVia(copy), copy.returnVia[0]);
  copy.returnVia[0].wait.maxSeconds = 12;
  assert.equal(invalidStationVia(copy), undefined);
  const loaded = LayoutView.fromJSON(JSON.parse(JSON.stringify({ stationRoutes: [copy] }))).stationRoutes[0];
  assert.equal(loaded.via[1].wait.waitSeconds, 0);
  assert.equal(loaded.returnVia[0].wait.maxSeconds, 12);
  assert.equal(stationViaLabel("Central", loaded.via[1]), "Central (0 s)");
});
