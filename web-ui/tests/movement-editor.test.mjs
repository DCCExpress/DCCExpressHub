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

const webUiRoot =
  path.resolve(
    here,
    ".."
  );

function read(relativePath) {
  return fs.readFileSync(
    path.join(
      webUiRoot,
      relativePath
    ),
    "utf8"
  );
}

test("Movement data is stored beside scripts, timetable and flows", () => {
  const source =
    read(
      "src/services/automationApi.ts"
    );

  assert.match(
    source,
    /movement\?: MovementDocument/
  );

  assert.match(
    source,
    /normalizeMovementDocument\(\s*payload\.movement/
  );

  assert.match(
    source,
    /export async function loadAutomationMovement/
  );

  assert.match(
    source,
    /export async function saveAutomationMovement/
  );

  assert.match(
    source,
    /saveAutomationScripts[\s\S]*current\.movement/
  );

  assert.match(
    source,
    /saveAutomationTimetable[\s\S]*current\.movement/
  );

  assert.match(
    source,
    /saveAutomationFlow[\s\S]*current\.movement/
  );
});

test("Movement documents may be empty and the final Movement can be deleted", () => {
  const domain =
    read(
      "src/domain/movement.ts"
    );

  const dialog =
    read(
      "src/components/movement/MovementEditorDialog.tsx"
    );

  assert.match(
    domain,
    /pages:\s*\[\]/
  );

  assert.match(
    domain,
    /pages\[0\]\?\.id[\s\S]*""/
  );

  assert.doesNotMatch(
    domain,
    /pages\.push\([\s\S]*createMovementPage/
  );

  assert.doesNotMatch(
    dialog,
    /The last movement cannot be deleted/
  );

  assert.doesNotMatch(
    dialog,
    /document\.pages\.length <=[\s\S]*1/
  );

  assert.match(
    dialog,
    /pages\[[\s\S]*nextIndex[\s\S]*\]\?\.id[\s\S]*""/
  );

  assert.match(
    dialog,
    /movementNoConfigured/
  );

  assert.match(
    dialog,
    /movementSaveEmptyList/
  );

  assert.match(
    dialog,
    /onClick=[\s\S]*void save\(\)/
  );
});


test("Automation panel places Movements before Flows and Scripts", () => {
  const source0 = read("src/components/AutomationPanel.tsx");
  assert.match(source0, /ui\.automationMovementTab[\s\S]*ui\.automationFlowsTab[\s\S]*ui\.automationScriptsTab/);
  assert.match(source0, /<MovementPagesTable/);
});

test("Movement editor is split into reusable components", () => {
  const source0 = read("src/components/movement/MovementEditorDialog.tsx");
  assert.match(source0, /<MovementSidebarCard/);
  assert.match(source0, /<MovementRouteSelectDialog/);
  assert.match(source0, /<MovementRouteEditor/);
  assert.match(source0, /<MovementRouteVectorPreview/);
  assert.match(source0, /<MovementExecutionScriptDialog/);
  const source1 = read("src/components/movement/MovementRouteSelectDialog.tsx");
  assert.match(source1, /filteredCandidates\.map/);
  assert.match(source1, /hasRouteEndpoints/);
});

test("Workspace backup preserves automations through the unified payload", () => {
  const source0 = read("src/services/backupService.ts");
  assert.match(source0, /\/api\/backup\/workspace/);
  assert.match(source0, /parsed\.automations/);
  assert.match(source0, /saveAutomationPayload/);
  const source1 = read("src/services/automationApi.ts");
  assert.match(source1, /normalizeMovementDocument/);
});


test("Movement uses a dedicated physical-route engine with JMRI-style actions", () => {
  const movement =
    read("src/domain/movement.ts");
  const engine =
    read("src/services/movementEngine.ts");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  const dispatcher =
    read("../desktop/DCCExpressHub.Net/Web/DispatcherRuntime.cs");

  assert.match(movement, /actions: MovementAction\[\]/);
  assert.match(engine, /The browser no longer executes Movement/);
  assert.match(engine, /action:[\s\S]*"start"[\s\S]*pageId:[\s\S]*page\.id/);
  assert.doesNotMatch(engine, /switchManCommand|navigator\.locks|wsApi\.setLoco\(/);

  assert.match(backend, /Windows authoritative Movement executor/);
  assert.match(backend, /async Task TraverseLeg/);
  assert.match(backend, /async Task RunActions/);
  assert.match(backend, /async Task ExecuteAction/);
  assert.match(backend, /_dispatcher\.AcquireLegAsync/);
  assert.match(backend, /_commandCenter\.SetLocoAsync/);
  assert.match(dispatcher, /TryReserveLegResources/);
  assert.match(dispatcher, /SetTurnoutAsync/);
});


test("backend actual block assignment replaces target-only markers", () => {
  const dotnet =
    read(
      "../desktop/DCCExpressHub.Net/Web/LayoutRuntime.cs"
    );

  assert.match(
    dotnet,
    /TargetOnly/
  );

  assert.match(
    dotnet,
    /else if \(target\.LocoId != locoId \|\| target\.LocoAddress != locoAddress\)[\s\S]*target\.LocoId = locoId;[\s\S]*target\.LocoAddress = locoAddress;/
  );

});


test("Saved route selection prevents reusing an assigned movement variant", () => {
  const source0 = read("src/services/movementRouteCatalog.ts");
  assert.match(source0, /usedByMovementNames/);
  assert.match(source0, /routeRef\.variantId !== raw\.variantId/);
  assert.match(source0, /used:\s*usedByMovementNames.length/);
  const source1 = read("src/components/RoutesDialog.tsx");
  assert.match(source1, /candidate\.usedByMovementNames/);
  assert.match(source1, /!onSelectRoute && candidate.used/);
});


test("Movement editor sidebar selects pages and movement table controls runtime tasks", () => {
  const source0 = read("src/components/movement/MovementSidebarCard.tsx");
  assert.match(source0, /onClick=\{\s*onSelect/);
  const table = read("src/components/movement/MovementPagesTable.tsx");
  assert.match(table, /stopMovement\(t.pageId\)/);
  assert.match(table, /abortMovement\(t.pageId\)/);
  const source1 = read("src/components/movement/MovementEditorDialog.tsx");
  assert.match(source1, /<MovementSidebarCard/);
});


test("Mantine modals keep the blue title bar while fullscreen editors use a slimmer header", () => {
  const css =
    read(
      "src/styles.css"
    );

  const movementDialog =
    read(
      "src/components/movement/MovementEditorDialog.tsx"
    );

  const flowDialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  assert.match(
    css,
    /\.mantine-Modal-header[\s\S]*min-height:\s*48px[\s\S]*var\(--mantine-primary-color-filled\)/
  );

  assert.match(
    css,
    /\.mantine-Modal-title[\s\S]*color:\s*white[\s\S]*font-weight:\s*700/
  );

  assert.match(
    css,
    /\.mantine-Modal-close[\s\S]*color:\s*white/
  );

  assert.match(
    css,
    /\.app-fullscreen-modal-header[\s\S]*min-height:\s*40px/
  );

  assert.match(
    movementDialog,
    /fullScreen[\s\S]*app-fullscreen-modal-header/
  );

  assert.match(
    flowDialog,
    /fullScreen[\s\S]*app-fullscreen-modal-header/
  );
});

test("Movement physical route uses one collapsible card instead of three columns", () => {
  const editor =
    read(
      "src/components/movement/MovementRouteEditor.tsx"
    );

  const row =
    read(
      "src/components/movement/MovementRouteRow.tsx"
    );

  const css =
    read(
      "src/styles/movementEditor.css"
    );

  assert.doesNotMatch(
    editor,
    /movement-route-grid-header/
  );

  assert.match(
    editor,
    /pageId=/
  );

  assert.match(
    row,
    /collapsedStorageKey/
  );

  assert.match(
    row,
    /defaultCollapsed/
  );

  assert.match(
    css,
    /grid-template-columns:\s*36px minmax\(0, 1fr\)/
  );

  assert.doesNotMatch(
    css,
    /movement-route-condition/
  );

  assert.doesNotMatch(
    css,
    /movement-route-actions/
  );
});


test("Movement PlayAudio uses the shared picker without manual path typing", () => {
  const actionEditor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  const audioPicker =
    read(
      "src/layout/property-panel/AudioFilePropertyEditor.tsx"
    );

  assert.match(
    actionEditor,
    /action\.kind ===[\s\S]*"playAudio"[\s\S]*<AudioFileInput/
  );

  assert.match(
    actionEditor,
    /allowManualInput=\{\s*false\s*\}/
  );

  assert.doesNotMatch(
    actionEditor,
    /placeholder="\/sd\/audio\/file\.mp3"/
  );

  assert.match(
    audioPicker,
    /allowManualInput\?: boolean/
  );

  assert.match(
    audioPicker,
    /readOnly=\{[\s\S]*readonly[\s\S]*!allowManualInput/
  );

  assert.match(
    audioPicker,
    /disabled=\{readonly\}/
  );
});


test("Movement start is disabled and notified while track power is off", () => {
  const controls =
    read(
      "src/components/movement/MovementRuntimeControls.tsx"
    );

  const engine =
    read(
      "src/services/movementEngine.ts"
    );

  const powerRuntime =
    read(
      "src/services/trackPowerRuntime.ts"
    );

  const commandCenter =
    read(
      "src/context/CommandCenterContext.tsx"
    );

  assert.match(
    controls,
    /disabled=\{[\s\S]*!trackPowerOn/
  );

  assert.match(
    controls,
    /notifyTrackPowerOff/
  );

  assert.match(
    controls,
    /showNotification\(/
  );

  assert.match(
    engine,
    /if \([\s\S]*!isTrackPowerOn\(\)[\s\S]*throw new Error/
  );

  assert.match(
    powerRuntime,
    /subscribeTrackPower/
  );

  assert.match(
    powerRuntime,
    /setTrackPowerRuntimeState/
  );

  assert.match(
    commandCenter,
    /data\.powerInfo\.trackVoltageOn ===[\s\S]*true/
  );
});


test("Movement Condition and Actions panels use subtle grayscale section styling", () => {
  const row =
    read(
      "src/components/movement/MovementRouteRow.tsx"
    );

  const css =
    read(
      "src/styles/movementEditor.css"
    );

  assert.match(
    row,
    /movement-collapsible-header-condition/
  );

  assert.match(
    row,
    /movement-collapsible-header-actions/
  );

  assert.match(
    row,
    /movement-collapsible-body-condition/
  );

  assert.match(
    row,
    /movement-collapsible-body-actions/
  );

  assert.match(
    css,
    /movement-collapsible-header-condition/
  );

  assert.match(
    css,
    /movement-collapsible-header-actions/
  );

  assert.match(
    css,
    /color-mix/
  );
});


test("Movement block LEAVE fires from source occupancy release", () => {
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");

  assert.match(backend, /BlockLeaveState CreateBlockLeaveState/);
  assert.match(backend, /SeenOccupied[\s\S]*TryGetSensorState/);
  assert.match(backend, /async Task MaybeRunBlockLeave/);
  assert.match(backend, /if \(occupied\)[\s\S]*state\.SeenOccupied/);
  assert.match(backend, /if \(!state\.SeenOccupied\)[\s\S]*return/);
  assert.match(backend, /leg\.From\.Key,[\s\S]*"leave"/);
  assert.match(backend, /RunBlockLeaveFallback/);
});


test("Movement default ARRIVED always comes from the block own occupancy sensor", () => {
  const plan =
    read(
      "src/services/movementPlan.ts"
    );

  const catalog =
    read(
      "src/services/movementRouteCatalog.ts"
    );

  const defaults =
    read(
      "src/services/movementRouteDefaults.ts"
    );

  assert.match(
    plan,
    /const destinationSensor =[\s\S]*sensors\.get\([\s\S]*blockId[\s\S]*\)/
  );

  assert.match(
    plan,
    /auto-arrival-\$\{blockId\}-on/
  );

  assert.match(
    plan,
    /sensor:[\s\S]*destinationSensor[\s\S]*state:\s*true/
  );

  assert.match(
    defaults,
    /current\.kind !==[\s\S]*"block"/
  );

  assert.match(
    defaults,
    /current\.sensor ===[\s\S]*null[\s\S]*\? \[\][\s\S]*sensor:[\s\S]*current\.sensor/
  );

  assert.doesNotMatch(
    catalog,
    /generatedRules/
  );

  assert.doesNotMatch(
    catalog,
    /createMovementId\(\s*"condition"\s*\)/
  );

  assert.match(
    catalog,
    /blockRules:[\s\S]*existingRules/
  );
});

test("Movement block conditions support APPROACH ARRIVED DEPART and LEAVE sensor rules", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source0, /ConditionsSatisfied\(\s*leg.ArrivedWhen/);
  assert.match(source0, /leg.ApproachWhen/);
  assert.match(source0, /leg.DepartWhen/);
  assert.match(source0, /LeaveWhen/);
  const source1 = read("src/components/movement/MovementBlockConditionsEditor.tsx");
  assert.match(source1, /movementApproachDefault/);
  assert.match(source1, /movementArrivedDefault/);
  assert.match(source1, /movementLeaveDefault/);
});


test("Route row and vector show localized segment and via roles", () => {
  const source0 = read("src/components/movement/MovementRouteRow.tsx");
  assert.match(source0, /movementVia/);
  assert.match(source0, /movementSegmentUpper/);
  const source1 = read("src/components/movement/MovementRouteVectorPreview.tsx");
  assert.match(source1, /movementSegmentUpper/);
  assert.match(source1, /selectedKey/);
});


test("Movement block actions support before-depart and after-leave lifecycle phases", () => {
  const domain =
    read("src/domain/movement.ts");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  const actionEditor =
    read("src/components/movement/MovementActionEditor.tsx");

  assert.match(domain, /\| "beforeDepart"/);
  assert.match(domain, /\| "afterLeave"/);
  assert.match(actionEditor, /movementEventBeforeDepart/);
  assert.match(actionEditor, /movementEventAfterLeave/);

  const beforeDepart =
    backend.indexOf('"beforeDepart"');
  const acquire =
    backend.indexOf("await AcquireLeg", beforeDepart);
  assert.ok(beforeDepart >= 0 && acquire > beforeDepart);

  const sourceRelease =
    backend.indexOf("_layout.CommitMovementArrival(");
  const afterLeave =
    backend.indexOf('"afterLeave"', sourceRelease);
  assert.ok(sourceRelease >= 0 && afterLeave > sourceRelease);
});


test("Movement actions are draggable inside their sequence order", () => {
  const editor =
    read("src/components/movement/MovementActionEditor.tsx");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");

  assert.match(editor, /type DragEvent/);
  assert.match(editor, /IconGripVertical/);
  assert.match(editor, /draggable/);
  assert.match(editor, /moveActionByOffset/);
  assert.match(editor, /moveAction\(/);

  assert.match(backend, /execution\.Page\.Actions/);
  assert.match(backend, /action\.When/);
  assert.match(backend, /action\.SequenceId/);
});


test("Movement action drag uses a dedicated handle and darker card headers", () => {
  const actionEditor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  const conditions =
    read(
      "src/components/movement/MovementBlockConditionsEditor.tsx"
    );

  const css =
    read(
      "src/styles/movementEditor.css"
    );

  assert.match(
    actionEditor,
    /className="movement-action-card"/
  );

  assert.match(
    actionEditor,
    /className="movement-action-card-header"/
  );

  assert.match(
    actionEditor,
    /className="movement-action-drag-handle"/
  );

  assert.match(
    actionEditor,
    /className="movement-action-card-header"[\s\S]*draggable[\s\S]*onDragStart/
  );

  assert.doesNotMatch(
    actionEditor,
    /<Card[\s\S]{0,300}\bdraggable\b/
  );

  assert.match(
    conditions,
    /movement-block-event-condition-header/
  );

  assert.match(
    css,
    /movement-action-card[\s\S]*mantine-color-blue-0/
  );

  assert.match(
    css,
    /movement-action-card-header[\s\S]*background:\s*inherit/
  );

  assert.match(
    css,
    /movement-block-event-condition-header[\s\S]*black 18%/
  );

  assert.match(
    css,
    /movement-collapsible-header-condition[\s\S]*black 20%/
  );

  assert.match(
    css,
    /movement-collapsible-header-actions[\s\S]*black 27%/
  );
});


test("Movement condition and action content use nested steppers", () => {
  const conditions =
    read(
      "src/components/movement/MovementBlockConditionsEditor.tsx"
    );

  const actions =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  const css =
    read(
      "src/styles/movementEditor.css"
    );

  assert.match(
    conditions,
    /movement-inner-step-row movement-condition-step-row/
  );

  assert.match(
    conditions,
    /sectionIndex \+ 1/
  );

  assert.match(
    conditions,
    /"arrivedWhen"[\s\S]*"departWhen"[\s\S]*"leaveWhen"/
  );

  assert.match(
    actions,
    /movement-inner-step-row movement-action-step-row/
  );

  assert.match(
    actions,
    /actionIndex \+ 1/
  );

  assert.match(
    css,
    /grid-template-columns:\s*38px minmax\(0, 1fr\)/
  );

  assert.match(
    css,
    /gap:\s*12px/
  );

  assert.match(
    css,
    /movement-inner-step-row\.is-last/
  );
});


test("Movement action sequences support blocking and background execution", () => {
  const source0 = read("src/components/movement/MovementActionEditor.tsx");
  assert.match(source0, /sequenceMode:\s*sequence.mode/);
  assert.match(source0, /movementBlockingSequence/);
  assert.match(source0, /"background"/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source1, /SequenceMode/);
  assert.match(source1, /"blocking"/);
});


test("Approach processing precedes confirmed arrival", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source0, /MaybeRunBlockApproach\([\s\S]*DestinationArrived\?\.Invoke/);
  assert.match(source0, /blockApproachState.Fired/);
  assert.match(source0, /leg.ApproachWhen/);
});


test("Movement physical route highlights stable physical runtime progress", () => {
  const editor =
    read("src/components/movement/MovementRouteEditor.tsx");
  const row =
    read("src/components/movement/MovementRouteRow.tsx");
  const engine =
    read("src/services/movementEngine.ts");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  const css =
    read("src/styles/movementEditor.css");

  assert.match(editor, /runtimeState\.activeRouteResourceKey/);
  assert.match(engine, /activeRouteResourceKey:\s*string \| null/);
  assert.match(backend, /activeRouteResourceKey:/);
  assert.match(backend, /resource\.Key/);
  assert.match(backend, /leg\.To\.Key/);
  assert.match(row, /isCurrent:\s*boolean/);
  assert.match(css, /movement-route-dot\.is-current/);
});


test("Turnout safety sensors participate in leg clearance", () => {
  const source0 = read("src/services/movementSafety.ts");
  assert.match(source0, /movementLegPathSafetySensors/);
  assert.match(source0, /movementLegEffectiveSafetySensors/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source1, /EffectiveSafetySensors/);
  assert.match(source1, /leg.TurnoutStates/);
});


test("Movement route condition sequence and action cards can all collapse", () => {
  const row =
    read(
      "src/components/movement/MovementRouteRow.tsx"
    );

  const conditions =
    read(
      "src/components/movement/MovementBlockConditionsEditor.tsx"
    );

  const actions =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  assert.match(
    row,
    /usePersistentCollapsedState/
  );

  assert.match(
    row,
    /routeCollapsed/
  );

  assert.match(
    row,
    /<Collapse[\s\S]*!routeCollapsed/
  );

  assert.match(
    conditions,
    /collapsedSections/
  );

  assert.match(
    conditions,
    /<Collapse[\s\S]*collapsedSections\.has/
  );

  assert.match(
    actions,
    /collapsedSequenceIds/
  );

  assert.match(
    actions,
    /collapsedActionIds/
  );

  assert.match(
    actions,
    /<Collapse[\s\S]*collapsedSequenceIds\.has/
  );

  assert.match(
    actions,
    /<Collapse[\s\S]*collapsedActionIds\.has/
  );
});


test("Movement stores run timing and cards show live elapsed duration", () => {
  const domain =
    read("src/domain/movement.ts");
  const api =
    read("src/services/automationApi.ts");
  const engine =
    read("src/services/movementEngine.ts");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  const elapsed =
    read("src/components/movement/MovementElapsedBadge.tsx");

  assert.match(domain, /startedAt:\s*number \| null/);
  assert.match(domain, /stoppedAt:\s*number \| null/);
  assert.match(engine, /startedAt:\s*number \| null/);
  assert.match(engine, /stoppedAt:\s*number \| null/);
  assert.doesNotMatch(api, /updateAutomationMovementTiming/);
  assert.match(backend, /PersistMovementTimingAsync/);
  assert.match(backend, /target\["startedAt"\]/);
  assert.match(backend, /target\["stoppedAt"\]/);
  assert.match(elapsed, /window\.setInterval/);
});


test("Movement block direction triangle shows executing moving waiting error and target runtime states", () => {
  const runtime =
    read("src/services/movementBlockRuntime.ts");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  const block =
    read("src/models/editor/elements/BlockElement.ts");
  const canvas =
    read("src/components/TrackCanvas.tsx");

  assert.match(runtime, /wsClient\.on\([\s\S]*"movementStateChanged"/);
  assert.match(runtime, /state\.currentBlockId/);
  assert.match(runtime, /state\.targetBlockId/);
  assert.match(runtime, /state\.moving[\s\S]*state\.desiredSpeed/);

  assert.match(backend, /CurrentBlockId/);
  assert.match(backend, /TargetBlockId/);
  assert.match(backend, /bool Moving/);

  assert.match(block, /getMovementBlockRuntime/);
  assert.match(block, /wsClient\.getLatestLocoState/);
  assert.match(block, /movementRuntime\?\.phase ===[\s\S]*"moving"/);
  assert.match(block, /#a3e635/);
  assert.match(block, /#ffd43b/);
  assert.match(block, /#ff6b6b/);
  assert.match(canvas, /subscribeMovementBlockRuntime/);
  assert.match(canvas, /wsClient\.on\("locoState"/);
});


test("Movement waiting indicator survives stopped-speed polling loops", () => {
  const runtime =
    read("src/services/movementBlockRuntime.ts");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");

  assert.match(runtime, /state\.moving[\s\S]*state\.desiredSpeed[\s\S]*"moving"[\s\S]*"waiting"/);
  assert.match(runtime, /waitingReasonFor/);
  assert.match(runtime, /"route authority"/);
  assert.match(runtime, /"safety sensor"/);

  assert.match(backend, /execution\.Moving = false;[\s\S]*await ApplySpeed/);
  assert.match(backend, /Waiting for block/);
  assert.match(backend, /execution\.Plan\.Blocks\.FirstOrDefault\(block =>/);
  assert.match(backend, /block\.BlockId == result\.BlockingBlock\.Value/);
  assert.match(backend, /BlockLabel\(blockingBlock\)/);
  assert.doesNotMatch(backend, /"Waiting for block " \+ result\.BlockingBlock\.Value/);
  assert.match(backend, /Waiting for route authority/);
  assert.match(backend, /Waiting for safety sensor/);
});


test("Movement editor no longer uses FROM VIA TO combobox route builder", () => {
  const dialog =
    read(
      "src/components/movement/MovementEditorDialog.tsx"
    );

  const chooser =
    read(
      "src/components/movement/MovementRouteSelectDialog.tsx"
    );

  assert.doesNotMatch(
    dialog,
    /MovementRouteSelector/
  );

  assert.doesNotMatch(
    dialog,
    /movementRouteNavigation/
  );

  assert.match(
    dialog,
    /movementSelectRoute/
  );

  assert.match(
    dialog,
    /activeRouteNames/
  );

  assert.match(
    chooser,
    /loadMovementRouteCandidates\([\s\S]*document/
  );

  assert.match(
    chooser,
    /candidate\.fromBlockName/
  );

  assert.match(
    chooser,
    /candidate\.toBlockName/
  );

  assert.match(
    chooser,
    /candidate\.blockPath/
  );
});

test("selected Movement route stores full graph block path and exact route key", () => {
  const source0 = read("src/services/movementRouteCatalog.ts");
  assert.match(source0, /applyMovementRouteCandidate/);
  assert.match(source0, /candidate.blockPath.map/);
  assert.match(source0, /fromBlockId:\s*blockIds\[0\]/);
  assert.match(source0, /variantId: candidate.variantId/);
  const source1 = read("src/components/RoutesDialog.tsx");
  assert.match(source1, /candidate.key ===\s*exactRouteFilter/);
});


test("Movement route chooser has independent clearable FROM and TO filters", () => {
  const dialog =
    read(
      "src/components/movement/MovementRouteSelectDialog.tsx"
    );

  const css =
    read(
      "src/styles/movementEditor.css"
    );

  assert.match(
    dialog,
    /fromFilter/
  );

  assert.match(
    dialog,
    /toFilter/
  );

  assert.match(
    dialog,
    /candidate\.fromBlockName[\s\S]*includes/
  );

  assert.match(
    dialog,
    /candidate\.toBlockName[\s\S]*includes/
  );

  assert.match(
    dialog,
    /setFromFilter\([\s\S]*""/
  );

  assert.match(
    dialog,
    /setToFilter\([\s\S]*""/
  );

  assert.match(
    dialog,
    /IconX/
  );

  assert.match(
    dialog,
    /movementNoRoutesMatchFilter/
  );

  assert.match(
    css,
    /movement-route-candidate-used[\s\S]*mantine-color-red-6/
  );
});


test("Movement route direction badges use distinct forward reverse and unknown colors", () => {
  const dialog =
    read(
      "src/components/movement/MovementRouteSelectDialog.tsx"
    );

  assert.match(
    dialog,
    /candidate\.locoDirection ===[\s\S]*"forward"[\s\S]*\? "blue"/
  );

  assert.match(
    dialog,
    /candidate\.locoDirection ===[\s\S]*"reverse"[\s\S]*\? "orange"/
  );

  assert.match(
    dialog,
    /: "gray"/
  );
});


test("selected Movement route auto-fills name with direction arrows between block names", () => {
  const catalog =
    read(
      "src/services/movementRouteCatalog.ts"
    );

  assert.match(
    catalog,
    /const directionArrow/
  );

  assert.match(
    catalog,
    /"forward"[\s\S]*\? "→"/
  );

  assert.match(
    catalog,
    /"reverse"[\s\S]*\? "←"/
  );

  assert.match(
    catalog,
    /: "↔"/
  );

  assert.match(
    catalog,
    /candidate\.blockPath[\s\S]*join\([\s\S]*directionArrow/
  );

  assert.doesNotMatch(
    catalog,
    /" - "/
  );

  assert.match(
    catalog,
    /name:[\s\S]*generatedName/
  );
});


test("Default arrival requires confirmed block occupancy", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source0, /leg.ArrivedWhen.Length == 0/);
  assert.match(source0, /leg.To.SensorAddress/);
  assert.match(source0, /ConditionsSatisfied\(\s*leg.ArrivedWhen/);
});


test("Movement physical plan reloads when exact route key changes", () => {
  const editor =
    read(
      "src/components/movement/MovementRouteEditor.tsx"
    );

  assert.match(
    editor,
    /const routeSignature =[\s\S]*page\.routeRef/
  );
});


test("Movement route vector merges only an identical single-sensor segment into its block", () => {
  const vector =
    read(
      "src/services/movementRouteVector.ts"
    );

  const preview =
    read(
      "src/components/movement/MovementRouteVectorPreview.tsx"
    );

  assert.match(
    vector,
    /segment\.detectors\.length !==[\s\S]*1/
  );

  assert.match(
    vector,
    /resource\.sensorAddress ===[\s\S]*detector/
  );

  assert.match(
    vector,
    /matchingBlocks\.length !==[\s\S]*1/
  );

  assert.match(
    vector,
    /hiddenSegmentKeys\.add\([\s\S]*segment\.key/
  );

  assert.match(
    vector,
    /mergedSegmentNamesByBlockKey/
  );

  assert.match(
    vector,
    /visibleResources =[\s\S]*!hiddenSegmentKeys\.has/
  );

  assert.match(
    vector,
    /mergedSegmentNames:[\s\S]*mergedSegmentNamesByBlockKey\.get/
  );

  assert.match(
    preview,
    /SEG:\$\{item\.mergedSegmentNames\.join\(","\)\}/
  );

  assert.match(
    preview,
    /movementBlockUpper[\s\S]*mergedSegments/
  );
});

test("Movement vector keeps physical sensors while selected nodes expose a configurable Safety tab", () => {
  const source0 = read("src/components/movement/MovementSelectedResourceEditor.tsx");
  assert.match(source0, /movementSafetyLabel/);
  assert.match(source0, /<MovementSafetyEditor/);
  const source1 = read("src/components/movement/MovementSafetyEditor.tsx");
  assert.match(source1, /movementSafetyTargetOccupancy/);
  assert.match(source1, /movementSafetyIgnored/);
});

test("Movement runtime honors ignored safety sensors but keeps logical target block checks", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source0, /EffectiveSafetySensors\([\s\S]*\.IgnoredSensors/);
  assert.match(source0, /FindTargetOccupancyMismatch\(/);
  assert.match(source0, /FindUnknownOccupiedBlock\(/);
});

test("Intermediate continuation checks clearance and acquires the next leg", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source0, /!blockApproachState.NextLegTurnoutBlocked[\s\S]*EffectiveSafetySensors\([\s\S]*await AcquireLeg\(/);
  assert.match(source0, /await _dispatcher.AcquireLegAsync/);
});

test("Movement vector preview supports selection and localized resource types", () => {
  const source0 = read("src/components/movement/MovementRouteVectorPreview.tsx");
  assert.match(source0, /movementSegmentUpper/);
  assert.match(source0, /onClick=/);
  assert.match(source0, /is-selected/);
});


test("Movement resource editor exposes event and safety controls", () => {
  const source0 = read("src/components/movement/MovementRouteEditor.tsx");
  assert.match(source0, /selectedResource.key/);
  assert.match(source0, /<MovementSelectedResourceEditor/);
  const source1 = read("src/components/movement/MovementRouteRow.tsx");
  assert.match(source1, /movementConditionEvent/);
});


test("Focused Movement Actions tab preserves sequence-capable action editor", () => {
  const focused =
    read(
      "src/components/movement/MovementSelectedResourceEditor.tsx"
    );

  const actions =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  assert.match(
    focused,
    /MovementActionEditor/
  );

  assert.match(
    focused,
    /resourceKey=[\s\S]*resource\.key/
  );

  assert.match(
    actions,
    /type SequenceGroup/
  );

  assert.match(
    actions,
    /sequenceId/
  );

  assert.match(
    actions,
    /MovementSequenceMode/
  );

  assert.match(
    actions,
    /blocking/
  );

  assert.match(
    actions,
    /background/
  );
});


test("Movement direction marker is hidden on idle empty blocks but shown on active target blocks", () => {
  const source0 = read("src/models/editor/elements/BlockElement.ts");
  assert.match(source0, /const occupied =/);
  assert.match(source0, /occupied \|\|[\s\S]*this.drawForwardDirectionTriangle\(/);
  assert.match(source0, /isTargetPreview/);
});


test("Movement final ARRIVED blocking sequences run before the automatic stop", () => {
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");

  const finalLeg =
    backend.indexOf("if (finalLeg)");
  const arrived =
    backend.indexOf('"arrived"', finalLeg);
  const stop =
    backend.indexOf("execution.Moving = false", arrived);
  const applyStop =
    backend.indexOf("await ApplySpeed", stop);

  assert.ok(
    finalLeg >= 0 &&
    arrived > finalLeg &&
    stop > arrived &&
    applyStop > stop,
    "final ARRIVED actions must run before automatic stop"
  );
});



test("Movement never guesses forward when route direction is unknown", () => {
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");

  assert.match(
    backend,
    /if \(plan\.Direction is not \("forward" or "reverse"\)\)[\s\S]*movement_direction_unknown/
  );
  assert.match(
    backend,
    /Forward =[\s\S]*plan\.Direction == "forward"/
  );
});


test(".NET configured command center maps logical and physical directions", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/CommandCenter/ConfiguredCommandCenter.cs");
  assert.match(source0, /LocomotiveDirectionInverted\(address\)\?!forward:forward/);
  assert.match(source0, /MapDirection\(x.Address, x.Forward\)/);
  assert.match(source0, /public Task<bool> SetLocoAsync[\s\S]*MapDirection\([\s\S]*_inner.SetLocoAsync/);
});


test("New Movement sequences and actions never default to a driving speed command", () => {
  const editor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  const domain =
    read(
      "src/domain/movement.ts"
    );

  assert.match(
    domain,
    /kind: MovementActionKind = "log"/
  );

  assert.doesNotMatch(
    editor,
    /createMovementAction\([\s\S]*resourceKey,[\s\S]*when,[\s\S]*"speed",[\s\S]*sequenceId/
  );

  assert.doesNotMatch(
    editor,
    /createMovementAction\([\s\S]*resourceKey,[\s\S]*current\.when,[\s\S]*"speed",[\s\S]*current\.id/
  );

  assert.match(
    editor,
    /createMovementAction\([\s\S]*resourceKey,[\s\S]*when,[\s\S]*"log",[\s\S]*sequenceId/
  );

  assert.match(
    editor,
    /createMovementAction\([\s\S]*resourceKey,[\s\S]*current\.when,[\s\S]*"log",[\s\S]*current\.id/
  );
});


test("Target previews use planned direction while assigned locomotives follow live feedback", () => {
  const source0 = read("src/models/editor/elements/BlockElement.ts");
  assert.match(source0, /wsClient.getLatestLocoState\(/);
  assert.match(source0, /liveLocoState.orientationReversed/);
  assert.match(source0, /isTargetPreview\s*\?[\s\S]*liveDirection \?\? fallbackDirection/);
});

test("Block direction blinking follows live locomotive runtime state", () => {
  const source0 = read("src/models/editor/elements/BlockElement.ts");
  assert.match(source0, /liveLocoState.speed >[\s\S]*const blinking =/);
  assert.match(source0, /const blinkOn =\s*!blinking/);
});


test("Movement arms the requested logical direction at zero speed before departure", () => {
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");

  assert.match(backend, /async Task ArmDirection/);
  assert.match(backend, /execution\.Moving = false/);
  assert.match(backend, /await ApplySpeed\(execution, force: true\)/);
  assert.match(backend, /await Task\.Delay\(150, execution\.Cancellation\.Token\)/);
  assert.match(backend, /await ArmDirection\(execution\)[\s\S]*RunActions/);
});


test("Movements tab exposes global Stop All, Abort All and Emergency Stop controls", () => {
  const source0 = read("src/components/movement/MovementPagesTable.tsx");
  assert.match(source0, /movementStopAll/);
  assert.match(source0, /movementAbortAll/);
  assert.match(source0, /movementEmergencyStop/);
  assert.match(source0, /wsApi.emergencyStop\(\)/);
});


test("Global Movement abort requests E-STOP at most once", () => {
  const engine =
    read("src/services/movementEngine.ts");
  const table =
    read("src/components/movement/MovementPagesTable.tsx");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");

  assert.match(engine, /export function abortAllMovements/);
  assert.match(engine, /"abortAll"/);
  assert.match(table, /abortAllMovements\(\)/);
  assert.doesNotMatch(table, /abortMovement\([\s\S]*false/);

  assert.match(backend, /async Task EnsureEmergencyStopAsync/);
  assert.match(backend, /EmergencyPauseStateKnown[\s\S]*EmergencyPaused/);
  assert.match(backend, /if \([\s\S]*_hubState\.EmergencyStop[\s\S]*\)[\s\S]*return;/);
  assert.match(backend, /_commandCenter\.EmergencyStopAsync/);
});


test("Movement action WHEN choices are event tabs with sequence-only creation", () => {
  const editor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  assert.match(
    editor,
    /<Tabs[\s\S]*value=\{[\s\S]*selectedWhen/
  );

  assert.match(
    editor,
    /options\.map\([\s\S]*<Tabs\.Tab/
  );

  assert.match(
    editor,
    /sequence\.when ===[\s\S]*selectedWhen/
  );

  assert.doesNotMatch(
    editor,
    /label="WHEN"/
  );

  assert.match(
    editor,
    /movementAddBlockingSequence/
  );

  assert.match(
    editor,
    /addSequence\([\s\S]*"blocking"/
  );

  assert.match(
    editor,
    /movementAddBackgroundSequence/
  );

  assert.match(
    editor,
    /addSequence\([\s\S]*"background"/
  );

  assert.match(
    editor,
    /createMovementAction\([\s\S]*resourceKey,[\s\S]*selectedWhen,[\s\S]*"log",[\s\S]*sequenceId,[\s\S]*mode/
  );

  assert.match(
    editor,
    /visibleSequences\.map/
  );
});


test("Movement action event tabs strongly highlight the selected event", () => {
  const editor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  const css =
    read(
      "src/styles/movementEditor.css"
    );

  assert.match(
    editor,
    /className="movement-action-event-tabs"/
  );

  assert.ok(
    css.includes(
      ".movement-action-event-tabs .mantine-Tabs-tab[data-active]"
    )
  );

  assert.ok(
    css.includes(
      "border-bottom-color: var(--mantine-color-yellow-5)"
    )
  );

  assert.ok(
    css.includes(
      "var(--mantine-color-violet-7)"
    )
  );
});

test("Movement action event tabs follow physical event order for each resource kind", () => {
  const editor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  const approach =
    editor.indexOf(
      '"approach"'
    );

  const arrived =
    editor.indexOf(
      '"arrived"',
      approach
    );

  assert.ok(
    approach >= 0 &&
    arrived > approach,
    "Block action tabs must expose APPROACH before ARRIVED"
  );

  assert.match(
    editor,
    /"beforeDepart"[\s\S]*"depart"[\s\S]*"leave"[\s\S]*"afterLeave"/
  );

  assert.match(
    editor,
    /kind ===[\s\S]*"turnout"[\s\S]*"approach"[\s\S]*"leave"/
  );

  assert.match(
    editor,
    /"enter"[\s\S]*"leave"/
  );
});


test("Movement sequence mode is fixed by its add button", () => {
  const actionEditor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  assert.match(
    actionEditor,
    /hasBlockingSequence/
  );

  assert.match(
    actionEditor,
    /hasBackgroundSequence/
  );

  assert.match(
    actionEditor,
    /movementAddBlockingSequence/
  );

  assert.match(
    actionEditor,
    /movementAddBackgroundSequence/
  );

  assert.match(
    actionEditor,
    /movementBlockingSequence/
  );

  assert.match(
    actionEditor,
    /movementBackgroundSequence/
  );

  assert.match(
    actionEditor,
    /sequence\.when ===[\s\S]*selectedWhen[\s\S]*sequence\.mode ===[\s\S]*mode/
  );

  assert.doesNotMatch(
    actionEditor,
    /SEQUENCE_MODE_OPTIONS/
  );

  assert.doesNotMatch(
    actionEditor,
    /label="MODE"/
  );
});


test("Route picker generates candidates and dispatcher retains runtime authority", () => {
  const source0 = read("src/components/RoutesDialog.tsx");
  assert.match(source0, /loadMovementRouteCandidates/);
  assert.match(source0, /onSelectRoute\(page\)/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  assert.match(source1, /_dispatcher.AcquireLegAsync/);
});


test("Selecting a station route preserves explicit actions without inserting dwell time", () => {
  const source0 = read("src/services/movementRouteCatalog.ts");
  assert.match(source0, /applyMovementRouteCandidate[\s\S]*actions:\s*page.actions,/);
});


test("Automation panel remembers the active Scripts Flows Movement tab", () => {
  const source0 = read("src/components/AutomationPanel.tsx");
  assert.match(source0, /dcc-express-hub.automation.activeTab/);
  assert.match(source0, /useState<AutomationPanelTab>[\s\S]*loadAutomationPanelTab\(\)/);
  assert.match(source0, /window.localStorage.setItem\([\s\S]*activeTab/);
});


test("Movement keeps contextual event help inline and loads general help from localized static HTML", () => {
  const actionEditor =
    read(
      "src/components/movement/MovementActionEditor.tsx"
    );

  const editorDialog =
    read(
      "src/components/movement/MovementEditorDialog.tsx"
    );

  assert.match(
    actionEditor,
    /eventHelpKey\(\s*selectedWhen/
  );

  assert.doesNotMatch(
    actionEditor,
    /IconQuestionMark/
  );

  assert.match(
    editorDialog,
    /movement-editor-header-help/
  );

  assert.match(
    editorDialog,
    /\/help\/movement\.\$\{helpLanguage\}\.html/
  );

  assert.match(
    editorDialog,
    /movement-help-frame/
  );

  for (
    const language of
    ["hu", "en", "de"]
  ) {
    const html =
      read(
        `public/help/movement.${language}.html`
      );

    assert.match(
      html,
      /<!doctype html>/i
    );

    assert.match(
      html,
      /Safety|Biztonsági|Sicherheit/i
    );
  }
});


test("Movement supports random audio and DCC accessory actions", () => {
  const domain =
    read("src/domain/movement.ts");
  const backend =
    read("../desktop/DCCExpressHub.Net/Web/MovementRuntime.cs");
  const editor =
    read("src/components/movement/MovementActionEditor.tsx");
  const script =
    read("src/services/movementExecutionScript.ts");

  for (const kind of ["randomPlay", "setAccessory", "setExtendedAccessory"]) {
    assert.match(domain, new RegExp(`"${kind}"`));
    assert.match(editor, new RegExp(`"${kind}"`));
  }

  assert.match(backend, /case "randomPlay":[\s\S]*Random\.Shared\.Next/);
  assert.match(backend, /case "setAccessory":[\s\S]*SetBasicAccessoryAction/);
  assert.match(backend, /case "setExtendedAccessory":[\s\S]*SetExtendedAccessoryAction/);
  assert.match(script, /RANDOM_1_TO_10/);
  assert.match(script, /SET_BASIC_ACCESSORY/);
  assert.match(script, /SET_EXTENDED_ACCESSORY/);
});


test("WebSocket sensor state is sticky for late Movement subscribers", () => {
  const wsClient =
    read(
      "src/services/wsClient.ts"
    );

  assert.match(
    wsClient,
    /latestSensorStates/
  );

  assert.match(
    wsClient,
    /message\.type === "sensorChanged"[\s\S]*latestSensorStates\.set/
  );

  assert.match(
    wsClient,
    /message\.type === "sensorSnapshot"[\s\S]*latestSensorStates\.set/
  );

  assert.match(
    wsClient,
    /type === "sensorChanged"[\s\S]*latestSensorStates/
  );

  assert.match(
    wsClient,
    /type ===[\s\S]*"sensorSnapshot"[\s\S]*latestSensorStates/
  );

  assert.match(
    wsClient,
    /latestSensorStates\.clear\(\)/
  );
});
