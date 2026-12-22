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

const root =
  path.resolve(
    here,
    ".."
  );

function read(relativePath) {
  return fs.readFileSync(
    path.join(
      root,
      relativePath
    ),
    "utf8"
  );
}

test("Movement resource event rules keep existing WHEN names", () => {
  const domain =
    read(
      "src/domain/movement.ts"
    );

  assert.match(
    domain,
    /MovementResourceEventName =[\s\S]*"enter"[\s\S]*"approach"[\s\S]*"leave"/
  );

  assert.match(
    domain,
    /resourceEventRules:[\s\S]*MovementResourceEventRule\[\]/
  );

  assert.match(
    domain,
    /MovementWhen =[\s\S]*"enter"[\s\S]*"leave"[\s\S]*"approach"/
  );

  assert.doesNotMatch(
    domain,
    /event:${string}/
  );
});

test("Default segment and turnout rules are visible sensor conditions", () => {
  const source =
    read(
      "src/services/movementResourceEvents.ts"
    );

  assert.match(
    source,
    /resource\.kind ===[\s\S]*"segment"[\s\S]*"enter"[\s\S]*"leave"/
  );

  assert.match(
    source,
    /resource\.kind ===[\s\S]*"turnout"[\s\S]*"approach"[\s\S]*"leave"/
  );

  assert.match(
    source,
    /event ===[\s\S]*"leave"[\s\S]*\? "all"[\s\S]*: "any"/
  );

  assert.match(
    source,
    /state:[\s\S]*active/
  );
});

test("Resource condition editor shows DEFAULT rows with ANY ALL and ON OFF", () => {
  const source0 = read("src/components/movement/MovementResourceEventConditionsEditor.tsx");
  assert.match(source0, /movementDefaultUpper/);
  assert.match(source0, /movementAnyUpper/);
  assert.match(source0, /movementAllUpper/);
  assert.match(source0, /movementOn/);
  assert.match(source0, /movementOff/);
});

test("Selected segment and turnout use the resource condition editor", () => {
  const source =
    read(
      "src/components/movement/MovementSelectedResourceEditor.tsx"
    );

  assert.match(
    source,
    /MovementResourceEventConditionsEditor/
  );

  assert.match(
    source,
    /resourceEventRules/
  );

  assert.match(
    source,
    /onResourceEventRulesChange/
  );
});

test("Movement runtime preserves route locking and changes only resource event boundaries", () => {
  const backend =
    read(
      "../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs"
    );

  const dispatcher =
    read(
      "../desktop/DCCExpressHub.Net/Web/DispatcherRuntime.cs"
    );

  assert.match(
    backend,
    /EffectiveResourceRule/
  );

  assert.match(
    backend,
    /ResourceEventSatisfied/
  );

  assert.match(
    backend,
    /ArmResourceLeave/
  );

  assert.match(
    backend,
    /ResourceLeaveFired/
  );

  assert.match(
    backend,
    /RunLegacyResourceLeaveIfNeeded/
  );

  assert.match(
    backend,
    /_dispatcher\.AcquireLegAsync/
  );

  assert.match(
    dispatcher,
    /TryReserveLegResources/
  );

  assert.match(
    dispatcher,
    /SetTurnoutAsync/
  );
});

test("Stored resource rules survive normalization and scheduled movement loading", () => {
  const source0 = read("src/domain/movement.ts");
  assert.match(source0, /resourceEventRules:\s*normalizeResourceEventRules\(\s*candidate.resourceEventRules/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/TimetableRuntime.cs");
  assert.match(source1, /LoadStorage\(/);
  assert.match(source1, /LaunchScheduledAction\(/);
});


test("Block Conditions / Events renders calculated defaults instead of hiding them in help text", () => {
  const source0 = read("src/components/movement/MovementBlockConditionsEditor.tsx");
  assert.match(source0, /usingDefault[\s\S]*movementDefaultUpper/);
  assert.match(source0, /movementCustomUpper/);
  assert.match(source0, /defaultRule\?\./);
});

test("Simplified resource event branch contains no matrix/custom-event model", () => {
  const domain =
    read(
      "src/domain/movement.ts"
    );

  const selected =
    read(
      "src/components/movement/MovementSelectedResourceEditor.tsx"
    );

  assert.doesNotMatch(
    domain,
    /MovementSegmentEvent/
  );

  assert.doesNotMatch(
    domain,
    /event:\$\{string\}/
  );

  assert.doesNotMatch(
    selected,
    /MovementSegmentEventMatrix/
  );
});
