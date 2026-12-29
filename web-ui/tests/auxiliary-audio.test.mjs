import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./editor-test-runtime.mjs";

test("Flow and Debug leave the main window's speaker and pending playback alone", async () => {
  const { wsClient } = await load("services/wsClient");
  const { audioManager } = await load("services/audioManager");
  const key = "dcc-express-audio-enabled";
  localStorage.setItem(key, "true");
  const sent = [];
  const plays = [];
  wsClient.isConnected = () => true;
  audioManager.play = (_, callbacks) => plays.push(callbacks);

  async function openWindow(hash, name = "") {
    window.location.hash = hash;
    window.name = name;
    const handlers = {};
    let status;
    wsClient.on = (type, fn) => { handlers[type] = fn; };
    wsClient.subscribeStatus = fn => { status = fn; fn("connected"); };
    wsClient.send = message => { sent.push(message); return true; };
    // Each window has its own runtime, but shares the same stored preference.
    const runtime = await load("services/broadcastAudioRuntime.ts?window=" + hash.slice(1));
    runtime.installBroadcastAudioRuntime();
    return { runtime, status, handlers };
  }

  const main = await openWindow("#layout");
  const request = { requestId: "movement-backend:event-3:test", fileName: "/sd/audio/test.wav" };
  main.handlers.playAudio(request);
  const flow = await openWindow("#flows", "DCCExpressHubFlows");
  const debug = await openWindow("#debug");
  for (const child of [flow, debug]) {
    child.status("disconnected");
    child.status("connected");
    child.handlers.playAudio(request);
    assert.equal(child.runtime.isBroadcastAudioEnabled(), false);
  }
  assert.equal(plays.length, 1);
  assert.equal(localStorage.getItem(key), "true");
  plays[0].onEnded();
  assert.deepEqual(sent, [
    { type: "audioPlaybackState", data: { enabled: true } },
    { type: "movementAudioComplete", data: { requestId: request.requestId, ok: true } },
  ]);
});
