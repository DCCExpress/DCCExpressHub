import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here =
  path.dirname(
    fileURLToPath(
      import.meta.url
    )
  );

const repoRoot =
  path.resolve(
    here,
    "..",
    ".."
  );

function read(relativePath) {
  return fs.readFileSync(
    path.join(
      repoRoot,
      relativePath
    ),
    "utf8"
  );
}

test(".NET DCC-EX normal TX waits for actual worker write completion", () => {
  const source =
    read(
      "desktop/DCCExpressHub.Net/CommandCenter/DccExCommandCenter.cs"
    );

  assert.match(
    source,
    /private int _commandIntervalMs = 25/
  );

  assert.match(
    source,
    /private const int MaxQueuedCommands = 128/
  );

  assert.match(
    source,
    /private async Task RunTxQueueAsync/
  );

  assert.match(
    source,
    /public Task<bool> SendRawAsync[\s\S]*QueueRawAsync/
  );

  assert.match(
    source,
    /return await item[\s\S]*\.Completion[\s\S]*\.Task[\s\S]*\.WaitAsync\(ct\)/
  );

  assert.match(
    source,
    /await _transport\.WriteAsync\([\s\S]*item\.Command/
  );

  assert.match(
    source,
    /item\?\.Completion\.TrySetResult\(sent\)/
  );
});

test(".NET DCC-EX ESTOP bypasses pacing and closes the motion race", () => {
  const source =
    read(
      "desktop/DCCExpressHub.Net/CommandCenter/DccExCommandCenter.cs"
    );

  assert.match(
    source,
    /private async Task<bool> SendEmergencySequenceAsync/
  );

  assert.match(
    source,
    /Interlocked\.Increment\([\s\S]*ref _motionBarrier/
  );

  assert.match(
    source,
    /cancelOnEmergency[\s\S]*_motionBarrier/
  );

  assert.match(
    source,
    /var txHeld =[\s\S]*false[\s\S]*await _tx\.WaitAsync\(ct\)[\s\S]*txHeld =[\s\S]*true/
  );

  assert.match(
    source,
    /finally[\s\S]*if \(txHeld\)[\s\S]*_tx\.Release\(\)[\s\S]*Interlocked\.Decrement\([\s\S]*ref _motionBarrier/
  );

  assert.match(
    source,
    /SendEmergencySequenceAsync\([\s\S]*\["<!>", "<!R>"\]/
  );

  assert.doesNotMatch(
    source,
    /EmergencyStopAsync[\s\S]{0,1200}SendRawAsync/
  );
});

test("DCC-EX command interval is persisted and editable with a 25 ms default", () => {
  const netConfig =
    read(
      "desktop/DCCExpressHub.Net/Web/CommandCenterConfigStore.cs"
    );

  const netProgram =
    read(
      "desktop/DCCExpressHub.Runtime/HubRuntime.cs"
    );

  const ui =
    read(
      "web-ui/src/components/CommandCenterSettingsDialog.tsx"
    );

  assert.match(
    netConfig,
    /CommandIntervalMs \{ get; init; \} = 25/
  );

  assert.match(
    netProgram,
    /SetCommandIntervalMs\([\s\S]*persistedCc\.CommandIntervalMs/
  );

  assert.match(
    ui,
    /DCC-EX command interval/
  );

  assert.match(
    ui,
    /min=\{0\}[\s\S]*max=\{1000\}[\s\S]*step=\{5\}/
  );

  assert.match(
    ui,
    /Emergency stop bypasses this delay/
  );
});
