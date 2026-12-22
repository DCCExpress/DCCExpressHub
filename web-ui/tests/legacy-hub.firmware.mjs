// Opt-in legacy firmware checks, outside the Hub frontend/.NET suite.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = file => fs.readFileSync(path.resolve(ROOT, file), "utf8");

test("ESP32 keeps a persistent previous automation snapshot", () => {
  const header =
    read(
      "../src/AutomationsEndpoint.h"
    );

  const source =
    read(
      "../src/AutomationsEndpoint.cpp"
    );

  assert.match(
    header,
    /automations\.json\.previous/
  );

  assert.match(
    source,
    /backupCurrent\(\)/
  );

  assert.match(
    source,
    /PREVIOUS_PATH/
  );

  assert.match(
    source,
    /\/api\/automations\/previous/
  );

  assert.match(
    source,
    /backupCurrent\(\)[\s\S]*_upload\.commit/
  );
});

test(
  "firmware accepts blockId, locoId and locoAddress",
  () => {
    const source =
      fs.readFileSync(
        path.resolve(
          ROOT,
          "..",
          "src",
          "WsProtocol.cpp"
        ),
        "utf8"
      );

    assert.match(
      source,
      /"setBlock"/
    );

    assert.match(
      source,
      /data\["locoId"\]/
    );

    assert.match(
      source,
      /data\["locoAddress"\]/
    );

    assert.match(
      source,
      /invalid_block_assignment/
    );
  }
);

test("ESP32 DCC-EX uses one paced FIFO TX path for normal commands", () => {
  const header =
    read(
      "../src/DccExBridge.h"
    );

  const source =
    read(
      "../src/DccExBridge.cpp"
    );

  assert.match(
    header,
    /_commandIntervalMs\s*=\s*25/
  );

  assert.match(
    header,
    /MAX_TX_QUEUE_DEPTH\s*=\s*128/
  );

  assert.match(
    source,
    /bool DccExBridge::sendCommand\([\s\S]*enqueueCommand\([\s\S]*false\)/
  );

  assert.match(
    source,
    /void DccExBridge::processTxQueue\(\)/
  );

  assert.match(
    source,
    /_nextCommandTxAt[\s\S]*_commandIntervalMs/
  );

  assert.match(
    source,
    /void DccExBridge::loop\(\)[\s\S]*processTxQueue\(\)/
  );

  assert.match(
    source,
    /clearTxQueue\(\)[\s\S]*resetHeartbeatState\(\)/
  );
});

test("ESP32 DCC-EX ESTOP has a priority lane and blocks stale loco motion", () => {
  const bridge =
    read(
      "../src/DccExBridge.cpp"
    );

  const compiled =
    read(
      "../src/CompiledCommandCenter.h"
    );

  assert.match(
    bridge,
    /_priorityTxQueue/
  );

  assert.match(
    bridge,
    /if \(priority\)[\s\S]*_txQueue\.erase[\s\S]*"<t "/
  );

  assert.match(
    bridge,
    /command\.startsWith\([\s\S]*"<t "[\s\S]*!_priorityTxQueue\.empty\(\)/
  );

  assert.match(
    compiled,
    /sendPriorityCommand\([\s\S]*"<!P>"/
  );

  assert.match(
    compiled,
    /sendPriorityCommand\([\s\S]*"<!>"[\s\S]*sendPriorityCommand\([\s\S]*"<!R>"/
  );
});

test("Firmware: DCC-EX command interval is persisted and editable with a 25 ms default", () => {
  const espConfig =
    read(
      "../src/HubConfigStore.cpp"
    );
  const espApi =
    read(
      "../src/ApiServer.cpp"
    );
  assert.match(
    espConfig,
    /"csbTxMs"[\s\S]*25/
  );
  assert.match(
    espApi,
    /"commandIntervalMs"/
  );
});

test("generic command-center pacing hooks stay optional so Z21 is not forced through DCC-EX TX policy", () => {
  const contract =
    read(
      "../src/ICommandCenter.h"
    );

  const z21 =
    read(
      "../src/Z21CommandCenter.h"
    );

  assert.match(
    contract,
    /virtual void setCommandIntervalMs\([\s\S]*\(void\)intervalMs/
  );

  assert.match(
    contract,
    /virtual uint16_t commandIntervalMs\(\) const \{[\s\S]*return 0/
  );

  assert.doesNotMatch(
    z21,
    /commandIntervalMs|setCommandIntervalMs/
  );
});

test("ESP32 backend owns locomotive counter integration and checkpoint saves", () => {
  const runtime = read("../src/LocoCounterRuntime.cpp");
  const ws = read("../src/WsProtocol.cpp");
  const api = read("../src/ApiServer.cpp");

  assert.match(
    runtime,
    /elapsedMs[\s\S]*3600000\.0/
  );

  assert.match(
    runtime,
    /maxScaleSpeedKmh[\s\S]*speedRatio[\s\S]*elapsedHours/
  );

  assert.match(
    runtime,
    /dailyHours \+=/
  );

  assert.match(
    runtime,
    /dailyKm \+=/
  );

  assert.match(
    ws,
    /_locoCounters\.updateLoco/
  );

  assert.match(
    ws,
    /_locoCounters\.setTrackPower/
  );

  assert.match(
    ws,
    /wasMainOn[\s\S]*!_trackPower[\s\S]*_locoCounters\.requestSave/
  );

  assert.match(
    api,
    /_locoCounters\.requestSave/
  );

  assert.match(
    runtime,
    /_saveRequested[\s\S]*save\(\)/
  );

  assert.match(
    ws,
    /"locoCounterSnapshot"/
  );
});

test("Firmware: backend actual block assignment replaces target-only markers", () => {
  const esp32 =
    read(
      "../src/LayoutRuntime.cpp"
    );
  assert.match(
    esp32,
    /targetOnly\(\)/
  );
  assert.match(
    esp32,
    /else if \(target->locoId != locoId \|\| target->locoAddress != locoAddress\)[\s\S]*target->locoId = locoId;[\s\S]*target->locoAddress = locoAddress;/
  );
});

test("Firmware: Configured command centers apply locomotive direction inversion", () => {
  const esp32 =
    read(
      "../src/ConfiguredCommandCenter.cpp"
    );
  assert.match(
    esp32,
    /const bool physicalForward =[\s\S]*mapDirection\([\s\S]*address,[\s\S]*forward/
  );
  assert.match(
    esp32,
    /_inner\.setLoco\([\s\S]*address,[\s\S]*speed,[\s\S]*physicalForward/
  );
});

test("ESP32 runtime snapshot never turns unknown sensors into OFF", () => {
  const protocol =
    read(
      "../src/WsProtocol.cpp"
    );

  const direct =
    sliceBetween(
      protocol,
      "void WsProtocol::sendRuntimeSnapshot",
      "void WsProtocol::broadcastRuntimeSnapshot"
    );

  const broadcast =
    sliceBetween(
      protocol,
      "void WsProtocol::broadcastRuntimeSnapshot",
      "void WsProtocol::sendProgrammingResponse"
    );

  for (
    const section of
    [direct, broadcast]
  ) {
    assert.ok(
      section.includes(
        "_runtime.getSensorState("
      )
    );

    assert.ok(
      section.includes(
        "continue;"
      )
    );

    assert.ok(
      section.includes(
        'data["on"] ='
      )
    );

    assert.equal(
      section.includes(
        "sensor.on"
      ),
      false,
      "unknown compatibility sensor state must not be serialized as OFF"
    );
  }
});

test("Firmware: native automation endpoints preserve multi-action timetable fields", () => {
  const firmware =
    read(
      "../src/AutomationsEndpoint.cpp"
    );
  assert.match(
    firmware,
    /deserializeJson\([\s\S]*document/
  );
  assert.match(
    firmware,
    /_upload\.commit\(\)/
  );
});

test("Firmware: FastClock supports explicit setTime on web ESP32 and .NET backends", () => {
  const espRuntime =
    read(
      "../src/FastClockRuntime.cpp"
    );
  const espWs =
    read(
      "../src/WsProtocol.cpp"
    );
  assert.match(
    espRuntime,
    /FastClockRuntime::setTime/
  );
  assert.match(
    espWs,
    /action ==[\s\S]*"setTime"[\s\S]*_fastClock\.setTime/
  );
});

test("Firmware: play audio node supports blocking and non-blocking playback", () => {
  const espProtocol =
    read(
      "../src/WsProtocol.cpp"
    );
  assert.match(
    espProtocol,
    /"broadcastPlayAudio"[\s\S]*"playAudio"/
  );
  assert.match(
    espProtocol,
    /"broadcastStopAudio"[\s\S]*"stopAudio"/
  );
});

test("ESP32 turnout commands also publish Basic Accessory feedback", () => {
  const wsProtocol =
    read(
      "../src/WsProtocol.cpp"
    );

  const turnoutCommand =
    wsProtocol.indexOf(
      '"setTurnout"'
    );

  const accessoryFeedback =
    wsProtocol.indexOf(
      '"accessoryChanged"',
      turnoutCommand
    );

  const signalCommand =
    wsProtocol.indexOf(
      '"setSignalAspect"',
      turnoutCommand
    );

  assert.ok(
    turnoutCommand >= 0 &&
    accessoryFeedback > turnoutCommand &&
    signalCommand > accessoryFeedback
  );

  assert.match(
    wsProtocol.slice(
      turnoutCommand,
      signalCommand
    ),
    /accessory\["active"\][\s\S]*physicalValue/
  );
});

test("config files are deletable while assets and runtime files stay protected", () => {
  const fw = read("../src/FileManagementEndpoint.cpp");
  const start = fw.indexOf("bool FileManagementEndpoint::protectedPath");
  const end = fw.indexOf("String FileManagementEndpoint::joinPath", start);
  const protectedBody = fw.slice(start, end);

  assert.match(protectedBody, /realPath == "\/assets"/);
  assert.match(protectedBody, /realPath\.startsWith\("\/assets\/"\)/);
  assert.match(protectedBody, /realPath == "\/index\.html"/);
  assert.match(protectedBody, /realPath == "\/index\.html\.gz"/);
  assert.match(protectedBody, /realPath\.startsWith\("\/state\/"\)/);
  assert.match(protectedBody, /realPath == "\/config"/);

  assert.doesNotMatch(protectedBody, /\/config\/device-config\.json/);
  assert.doesNotMatch(protectedBody, /\/config\/automations\.json/);
  assert.doesNotMatch(protectedBody, /\/config\/signal-logic\.ndjson/);
  assert.match(fw, /entry\["deleteAllowed"\]/);
});
