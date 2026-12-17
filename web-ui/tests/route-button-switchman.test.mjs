import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./editor-test-runtime.mjs";

const { LayoutView } = await load("models/editor/core/LayoutView");
const { RouteButtonElement } = await load("models/editor/elements/RouteButtonElement");
const { TrackTurnoutLeftElement } = await load("models/editor/elements/TrackTurnoutLeftElement");
const { TrackTurnoutThreeWayElement } = await load("models/editor/elements/TrackTurnoutThreeWayElement");
const { executeLegacyRouteButton } = await load("services/routeButtonExecutor");
const { setSwitchManModeEnabled, canReuseTurnoutLock, getSwitchManModeState, operateSwitchManTurnouts } = await load("services/switchManModeRuntime");
const { wsApi } = await load("services/wsApi");
const { wsClient } = await load("services/wsClient");

function createRoute(...turnouts) {
  const layout = new LayoutView();
  layout.clearAll();
  for (const turnout of turnouts) layout.addElement(turnout, turnout.layerName);
  const route = new RouteButtonElement(0, -5);
  layout.addElement(route, route.layerName);
  route.routeTurnouts = turnouts.map(t => ({
    turnoutId: t.id,
    closed: true,
    ...(t.turnout2Address === undefined ? {} : { secondClosed: true }),
  }));
  return { layout, route };
}

test("SwitchMan popup skips set only for a currently confirmed motor position", async () => {
  const { TrackCanvasDoubleTurnoutPopover } = await load("components/track-canvas/TrackCanvasDoubleTurnoutPopover.tsx");
  const turnout = new TrackTurnoutLeftElement(0, 0);
  turnout.turnoutAddress = 7;
  turnout.outputMode = "dccex-turnout";
  turnout.turnoutClosed = false;
  const actions = [];
  const originalSend = wsClient.send;
  const receive = (type, data) => {
    for (const listener of wsClient.messageListeners) listener({ type, data });
  };
  const feedback = (confirmed, outputMode = turnout.outputMode) =>
    receive("turnoutChanged", { address: 7, outputMode, closed: false, confirmed });
  wsClient.send = ({data}) => {
    actions.push(data.action);
    queueMicrotask(() => receive("switchManResponse", {
      action: data.action, requestId: data.requestId, ok: true, extra: {locks: []},
    }));
    return true;
  };
  function buttons(node) {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (!node?.props) return [];
    return node.type === "button" ? [node] : buttons(node.props.children);
  }
  async function click(closed, pressed, expected, duringAcquire) {
    const tree = TrackCanvasDoubleTurnoutPopover({
      state: { opened: true, x: 100, y: 100, turnout }, onClose: () => {},
    });
    const button = buttons(tree).find(b => b.key === String(closed));
    assert.equal(button.props["aria-pressed"], pressed);
    actions.length = 0;
    button.props.onClick();
    duringAcquire?.();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(actions, expected);
  }
  const set = ["acquire", "set"];
  try {
    await setSwitchManModeEnabled(true);
    for (const polarity of [false, true]) {
      turnout.turnoutClosedValue = polarity;
      const selected = !polarity;
      feedback(false);
      feedback(true, "accessory");
      await click(selected, false, set);
      feedback(true);
      await click(selected, true, ["acquire"]);
      await click(!selected, false, set);
      await click(selected, true, set, () => feedback(false));
      feedback(true);
      for (const listener of wsClient.statusListeners) listener("disconnected");
      await click(selected, false, set);
    }
    turnout.outputMode = "accessory";
    feedback(true);
    receive("turnoutDisplayRestored", { address: 7, outputMode: "accessory", closed: false });
    await click(false, false, set);
    feedback(true);
    receive("runtimePhysicalSnapshot", {basicAccessories: [], extendedAccessories: []});
    await click(false, false, set);
  } finally {
    await setSwitchManModeEnabled(false);
    wsClient.send = originalSend;
  }
});

test("SwitchMan RouteButton locks every motor before setting, without the legacy route lock", async () => {
  const one = new TrackTurnoutLeftElement(0, 0);
  one.turnoutAddress = 25;
  one.turnoutClosedValue = false;
  const pair = new TrackTurnoutThreeWayElement(1, 0);
  pair.turnout1Address = 20;
  pair.turnout2Address = 21;
  pair.turnout1ClosedValue = true;
  pair.turnout2ClosedValue = false;
  const { layout, route } = createRoute(one, pair);

  const originalSubscribe = wsClient.subscribeMessages;
  const originalSend = wsClient.send;
  const originalRouteLock = wsApi.routeLock;
  const originalRouteUnlock = wsApi.routeUnlock;
  const originalSetTurnout = wsApi.setTurnout;
  const listeners = new Set(wsClient.messageListeners);
  const sent = [];
  const busy = [];
  let legacyCommands = 0;
  let rejectAcquisition = false;

  wsClient.subscribeMessages = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  wsClient.send = message => {
    sent.push(message);
    if (message.type === "switchManCommand") {
      const { requestId, action } = message.data;
      queueMicrotask(() => {
        for (const listener of listeners) listener({
          type: "switchManResponse",
          data: {
            requestId, action,
            ok: !(rejectAcquisition && action === "acquire"),
            message: rejectAcquisition && action === "acquire" ? "turnout_locked" : null,
            extra: { locks: [], conflicts: [] },
          },
        });
      });
    }
    return true;
  };
  wsApi.routeLock = () => { legacyCommands++; return true; };
  wsApi.routeUnlock = () => { legacyCommands++; return true; };
  wsApi.setTurnout = () => { legacyCommands++; return true; };
  try {
    await setSwitchManModeEnabled(true);
    const succeeded = await executeLegacyRouteButton({
      routeButton: route, layout, commandCenterLocked: false,
      setBusy: value => busy.push(value),
    });
    assert.equal(succeeded, true);
    const calls = sent.filter(message => message.type === "switchManCommand");
    assert.deepEqual(calls.map(message => message.data.action), ["acquire", "set", "set", "set"]);
    assert.deepEqual(calls[0].data.addresses, [25, 20, 21]);
    assert.deepEqual(calls.slice(1).map(message => [message.data.address, message.data.closed]), [
      [25, false], [20, true], [21, false],
    ]);
    assert.equal(legacyCommands, 0);
    assert.deepEqual(busy, [true, false]);
    assert.equal(one.turnoutClosed, true);
    assert.equal(pair.turnout1Closed, true);
    assert.equal(pair.turnout2Closed, true);

    const ownerId = getSwitchManModeState().ownerId;
    for (const closed of [true, false]) {
      const start = sent.length;
      assert.equal(await operateSwitchManTurnouts([{address:25, closed}], true), true);
      assert.deepEqual(sent.slice(start).map(m => m.data.action), ["acquire"]);
    }
    const snapshot = locks => {
      for (const listener of listeners) listener({ type: "switchManChanged", data: { locks } });
    };
    snapshot([{ address: 25, ownerId }, { address: 20, ownerId },
      { address: 21, ownerId: "manual-switchman:other" }, { address: 30, ownerId: "movement:42" }]);
    assert.equal(canReuseTurnoutLock(25), true);
    assert.equal(canReuseTurnoutLock(21), false);
    assert.equal(canReuseTurnoutLock(20, 21), false);
    assert.equal(canReuseTurnoutLock(30), false);
    assert.equal(canReuseTurnoutLock(99), false);
    one.locked = true;
    for (const physical of [true, false]) {
      one.turnoutClosed = physical;
      const start = sent.length;
      one.toggle();
      await new Promise(resolve => setImmediate(resolve));
      const commands = sent.slice(start).map(m => m.data);
      assert.deepEqual(commands.map(c => c.action), ["acquire", "set"]);
      assert.equal(commands[1].ownerId, ownerId);
      assert.equal(commands[1].closed, !physical === one.turnoutClosedValue);
      assert.equal(one.locked, true);
    }
    assert.equal(legacyCommands, 0);
    snapshot([]);

    // A conflicting lock rejects the entire route, before any motor command.
    const second = new TrackTurnoutLeftElement(3, 0);
    second.turnoutAddress = 30;
    const rejected = createRoute(second);
    const before = sent.length;
    rejectAcquisition = true;
    assert.equal(await executeLegacyRouteButton({
      routeButton: rejected.route, layout: rejected.layout, commandCenterLocked: false,
    }), false);
    assert.deepEqual(
      sent.slice(before).filter(message => message.type === "switchManCommand")
        .map(message => message.data.action),
      ["acquire"]
    );
    assert.equal(second.turnoutClosed, false);
    assert.equal(legacyCommands, 0);
    rejectAcquisition = false;

    // The planner must not send a partial route if two configured elements
    // require contradictory logical states for the same DCC address.
    const original = new TrackTurnoutLeftElement(3, 0);
    original.turnoutAddress = 25;
    original.turnoutClosedValue = false;
    const duplicate = new TrackTurnoutLeftElement(4, 0);
    duplicate.turnoutAddress = 25;
    duplicate.turnoutClosedValue = true;
    const conflicting = createRoute(original, duplicate);
    const prior = sent.length;
    assert.equal(await executeLegacyRouteButton({
      routeButton: conflicting.route, layout: conflicting.layout, commandCenterLocked: false,
    }), false);
    assert.equal(sent.length, prior);
  } finally {
    rejectAcquisition = false;
    await setSwitchManModeEnabled(false);
    wsClient.subscribeMessages = originalSubscribe;
    wsClient.send = originalSend;
    wsApi.routeLock = originalRouteLock;
    wsApi.routeUnlock = originalRouteUnlock;
    wsApi.setTurnout = originalSetTurnout;
  }
});
