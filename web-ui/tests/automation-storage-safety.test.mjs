import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT =
  path.resolve(
    import.meta.dirname,
    ".."
  );

function read(relativePath) {
  return fs.readFileSync(
    path.join(
      ROOT,
      relativePath
    ),
    "utf8"
  );
}

test("shared automation document writes are serialized in the WebUI", () => {
  const api =
    read(
      "src/services/automationApi.ts"
    );

  assert.match(
    api,
    /let automationWriteQueue/
  );

  assert.match(
    api,
    /function enqueueAutomationWrite/
  );

  assert.match(
    api,
    /function mutateAutomationStorage/
  );

  assert.match(
    api,
    /saveAutomationScripts[\s\S]*mutateAutomationStorage/
  );

  assert.match(
    api,
    /saveAutomationTimetable[\s\S]*mutateAutomationStorage/
  );

  assert.match(
    api,
    /saveAutomationFlow[\s\S]*mutateAutomationStorage/
  );

  assert.match(
    api,
    /saveAutomationMovement[\s\S]*mutateAutomationStorage/
  );

  assert.doesNotMatch(
    api,
    /updateAutomationMovementTiming/
  );

  const backend =
    read(
      "../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs"
    );

  const coordinator =
    read(
      "../desktop/DCCExpressHub.Net/Web/AutomationStorageCoordinator.cs"
    );

  assert.match(
    backend,
    /PersistMovementTimingAsync[\s\S]*_automationStorage\.ExecuteAsync/
  );

  assert.match(
    coordinator,
    /SemaphoreSlim/
  );
});

test(".NET keeps a persistent previous automation snapshot", () => {
  const program =
    read(
      "../desktop/DCCExpressHub.Net/Web/AutomationConfigApi.cs"
    );

  assert.match(
    read("../desktop/DCCExpressHub.Net/Web/WatsonWebServerService.Configuration.cs"),
    /\/api\/automations\/previous/
  );

  assert.match(
    program,
    /automations\.json\.previous/
  );

  assert.match(
    program,
    /File\.Copy\([\s\S]*finalPath[\s\S]*previousPath/
  );

  assert.match(
    program,
    /File\.Copy[\s\S]*File\.Move\(\s*tempPath,\s*finalPath,\s*true\s*\)/
  );
});


test("unified backup export and import preserve timetable data through automations payload", () => {
  const service =
    read(
      "src/services/backupService.ts"
    );

  assert.match(
    service,
    /fetch\("\/api\/backup\/workspace"/
  );

  assert.match(
    service,
    /parsed\.automations/
  );

  assert.match(
    service,
    /saveAutomationPayload/
  );
});
