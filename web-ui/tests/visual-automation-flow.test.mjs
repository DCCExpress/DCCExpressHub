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

test("automation storage preserves visualFlow while scripts and timetable are saved", () => {
  const source =
    read(
      "src/services/automationApi.ts"
    );

  assert.match(
    source,
    /visualFlow\?: AutomationFlowDocument/
  );

  assert.match(
    source,
    /saveAutomationScripts[\s\S]*current\.visualFlow/
  );

  assert.match(
    source,
    /saveAutomationTimetable[\s\S]*current\.visualFlow/
  );

  assert.match(
    source,
    /export async function saveAutomationFlow/
  );
});

test("Layout opens the selected flow in the auxiliary editor", () => {
  const source0 = read("src/LiteLayoutPage.tsx");
  assert.match(source0, /onOpenFlowEditor[\s\S]*url.hash = "flows"/);
  assert.match(source0, /openAuxiliaryWindow\(url.toString\(\), "DCCExpressHubFlows"\)/);
});

test("visual flow editor supports pages and no longer exposes SmartDispatcher nodes", () => {
  const editor =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  const palette =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  const properties =
    read(
      "src/components/automation/AutomationFlowPropertiesPanel.tsx"
    );

  const node =
    read(
      "src/components/automation/AutomationFlowNode.tsx"
    );

  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  assert.match(
    editor,
    /const addPage/
  );

  assert.match(
    editor,
    /const deleteActivePage/
  );

  assert.match(
    editor,
    /activePage\.enabled/
  );

  assert.match(
    editor,
    /<ReactFlow/
  );

  assert.doesNotMatch(
    palette,
    /kind: "smartDispatcher"/
  );

  assert.doesNotMatch(
    properties,
    /AutomationFlowSmartDispatcherEditor/
  );

  assert.doesNotMatch(
    node,
    /smartDispatcher/
  );

  assert.doesNotMatch(
    domain,
    /\| "smartDispatcher"/
  );

  assert.doesNotMatch(
    domain,
    /"await smartDispatcher\("/
  );
});

test("SmartDispatcher uses exact saved per-transition turnout plans", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/ScriptRuntime.cs");
  assert.match(source0, /plan\.Legs/);
  assert.match(source0, /resource\.TurnoutStates/);
  assert.match(source0, /DispatcherLegRequest\([\s\S]*leg\.TurnoutStates/);
});

test("SmartDispatcher logs route, clearance, arrival and failures", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/ScriptRuntime.cs");
  assert.match(source0, /SmartDispatcher route resolved:/);
  assert.match(source0, /SmartDispatcher clearance blocked:/);
  assert.match(source0, /SmartDispatcher clearance granted:/);
  assert.match(source0, /SmartDispatcher arrival confirmed:/);
  assert.match(source0, /SmartDispatcher route completed/);
  assert.match(source0, /__smartAbort\(runId\)/);
});

test("script Dispatcher and SmartDispatcher use shared backend authority instead of browser Web Locks", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/ScriptRuntime.cs");
  assert.match(source0, /DispatcherRuntime\.ResourceToken/);
  assert.match(source0, /DispatcherOwners\.TryAdd/);
  assert.match(source0, /DispatcherOwners\.TryRemove/);
  const source1 = read("src/services/clientScriptRunner.ts");
  assert.match(source1, /wsApi\.scriptRequest/);
  assert.match(source1, /runClientScript/);
});


test("SmartDispatcher remains available only through the script runtime", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/ScriptRuntime.cs");
  assert.match(source0, /async function smartDispatcher\(blocks, callback, options/);
  assert.match(source0, /__smartAbort/);
  const source1 = read("src/domain/automationFlow.ts");
  assert.match(source1, /retiredFlowKinds/);
});


test("node palette is grouped into persistent collapsible categories", () => {
  const editor =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  const collapsible =
    read(
      "src/components/common/CollapsiblePanelCard.tsx"
    );

  const hook =
    read(
      "src/hooks/usePersistentCollapsedState.ts"
    );

  assert.match(
    editor,
    /const GROUPS/
  );

  assert.match(
    editor,
    /<CollapsiblePanelCard/
  );

  assert.match(
    editor,
    /dcc-express-flow-palette-/
  );

  assert.match(
    collapsible,
    /<Collapse/
  );

  assert.match(
    hook,
    /localStorage\.setItem/
  );
});

test("basic DCC command nodes generate script API calls", () => {
  const source =
    read(
      "src/domain/automationFlow.ts"
    );

  assert.match(
    source,
    /case "setSensor":[\s\S]*dcc\.setSensor/
  );

  assert.match(
    source,
    /case "setTurnout":[\s\S]*dcc\.setTurnout/
  );

  assert.match(
    source,
    /case "setAccessory":[\s\S]*dcc\.setAccessory/
  );
});


test("flow inspector has Properties and Log tabs", () => {
  const inspector =
    read(
      "src/components/automation/AutomationFlowInspector.tsx"
    );

  assert.match(
    inspector,
    /value="properties"/
  );

  assert.match(
    inspector,
    /value="log"/
  );

  assert.match(
    inspector,
    /AutomationFlowLogPanel/
  );
});

test("Flow runtime log forwards backend events to the editor", () => {
  const source0 = read("src/components/automation/useAutomationFlowRuntime.ts");
  assert.match(source0, /wsClient\.on\(\s*"flowLog"/);
  assert.match(source0, /dispatchAutomationFlowRuntimeLog\(\{/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/FlowRuntime.cs");
  assert.match(source1, /new FlowRuntimeLog\(/);
  assert.match(source1, /WriteLog\(/);
});

test("trigger supports manual editor inject and interval mode", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const palette =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  assert.match(
    domain,
    /triggerMode/
  );

  assert.match(
    domain,
    /wrapWithTrigger/
  );

  assert.match(
    domain,
    /startTask/
  );

  assert.match(
    palette,
    /kind: "trigger"/
  );

  assert.doesNotMatch(
    dialog,
    /flowExecution\.runTest/
  );

  assert.doesNotMatch(
    dialog,
    /flowExecution\.run\(\)/
  );

  assert.match(
    dialog,
    /flowExecution\.inject/
  );
});

test("sensor nodes are event inputs and the runtime scans enabled pages", () => {
  const source0 = read("../desktop/DCCExpressHub.Net/Web/FlowRuntime.cs");
  assert.match(source0, /"sensorInput"/);
  assert.match(source0, /if \(!page\.Enabled\)/);
  const source1 = read("src/domain/automationFlow.ts");
  assert.match(source1, /case "waitForSensor"/);
});

test("enabled flow pages stay live at app scope and disabling a page aborts its executions", () => {
  const app =
    read(
      "src/App.tsx"
    );

  const layoutPage =
    read(
      "src/LiteLayoutPage.tsx"
    );

  const runtime =
    read(
      "src/components/automation/useAutomationFlowRuntime.ts"
    );

  const cards =
    read(
      "src/components/automation/AutomationFlowsTable.tsx"
    );

  assert.match(
    app,
    /const \[[\s\S]*automationFlow,[\s\S]*setAutomationFlow/
  );

  assert.match(
    app,
    /useAutomationFlowRuntime\([\s\S]*automationFlow[\s\S]*\)/
  );

  assert.doesNotMatch(
    layoutPage,
    /useAutomationFlowRuntime/
  );

  assert.doesNotMatch(
    runtime,
    /runtimeEnabled/
  );

  assert.match(
    runtime,
    /abortAutomationFlowPageExecutions/
  );

  assert.doesNotMatch(
    cards,
    /flowRunFlows/
  );

  assert.doesNotMatch(
    cards,
    /runtimeEnabled/
  );

  assert.match(
    cards,
    /abortAutomationFlowPageExecutions/
  );
});

test("flow editor is split into palette, properties, log and inspector components", () => {
  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  assert.match(
    dialog,
    /AutomationFlowPalette/
  );

  assert.match(
    dialog,
    /AutomationFlowInspector/
  );

  assert.doesNotMatch(
    dialog,
    /const renderNodeProperties/
  );
});


test("trigger injects a typed payload and downstream nodes share it", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const payloadEditor =
    read(
      "src/components/automation/AutomationFlowPayloadEditor.tsx"
    );

  assert.match(
    domain,
    /triggerPayloadType/
  );

  assert.match(
    domain,
    /triggerPayloadValue/
  );

  assert.match(
    domain,
    /let payload =/
  );

  assert.match(
    domain,
    /JSON\.parse/
  );

  assert.match(
    payloadEditor,
    /value:\s*"json"/
  );

  assert.match(
    payloadEditor,
    /JSON value passed to every downstream node/
  );
});

test("loco function consumes payload.locoAddress and preserves payload", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const palette =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  const properties =
    read(
      "src/components/automation/AutomationFlowPropertiesPanel.tsx"
    );

  assert.match(
    domain,
    /case "locoFunction"/
  );

  assert.match(
    domain,
    /payload\.locoAddress/
  );

  assert.match(
    domain,
    /dcc\.setLocoFunction\(locoAddress/
  );

  assert.match(
    palette,
    /kind: "locoFunction"/
  );

  assert.match(
    properties,
    /Uses payload\.locoAddress/
  );
});

test("play audio node supports blocking and non-blocking playback", () => {
  const source0 = read("src/domain/automationFlow.ts");
  assert.match(source0, /case "playAudio"/);
  assert.match(source0, /audioWaitForEnd/);
  assert.match(source0, /await playAudio\(/);
  assert.match(source0, /:\s*.playAudio\(/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/ScriptRuntime.cs");
  assert.match(source1, /playAudio: source => __dccPlayAudio/);
  assert.match(source1, /FLOW PlayAudio START/);
  assert.match(source1, /FLOW PlayAudio END/);
});

test("log node writes the message and serialized payload to the runtime log", () => {
  const source0 = read("src/domain/automationFlow.ts");
  assert.match(source0, /case "log"[\s\S]*JSON\.stringify\(payload, null, 2\)/);
  const source1 = read("src/components/automation/useAutomationFlowRuntime.ts");
  assert.match(source1, /"flowLog"[\s\S]*dispatchAutomationFlowRuntimeLog/);
});


test("trigger node play button injects that specific trigger once", () => {
  const node =
    read(
      "src/components/automation/AutomationFlowNode.tsx"
    );

  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  const commands =
    read(
      "src/domain/clientWsCommands.ts"
    );

  const execution =
    read(
      "src/components/automation/useAutomationFlowExecution.ts"
    );

  assert.match(
    node,
    /IconPlayerPlay/
  );

  assert.match(
    node,
    /trigger:\s*\{[\s\S]*icon:\s*"◉"/
  );

  const palette =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  assert.match(
    palette,
    /kind:\s*"trigger"[\s\S]*◉/
  );

  assert.doesNotMatch(
    palette,
    /kind:\s*"trigger"[\s\S]{0,200}IconPlayerPlay/
  );

  assert.match(
    node,
    /dispatchAutomationFlowInject/
  );

  assert.match(
    dialog,
    /AUTOMATION_FLOW_INJECT_EVENT/
  );

  assert.match(
    dialog,
    /flowExecution\.inject\(detail\.triggerNodeId\)/
  );

  assert.match(
    commands,
    /inputNodeId\?: string/
  );

  assert.match(
    execution,
    /startFlow\("inject", inputNodeId\)/
  );
});


test("turnout node uses the layout-backed turnout selector", () => {
  const properties =
    read(
      "src/components/automation/AutomationFlowPropertiesPanel.tsx"
    );

  const editor =
    read(
      "src/components/automation/AutomationFlowTurnoutEditor.tsx"
    );

  const catalog =
    read(
      "src/services/automationTurnoutCatalog.ts"
    );

  assert.match(
    properties,
    /AutomationFlowTurnoutEditor/
  );

  assert.match(
    editor,
    /loadAutomationTurnoutCatalog/
  );

  assert.match(
    editor,
    /searchable/
  );

  assert.match(
    catalog,
    /\/api\/layout/
  );

  assert.match(
    catalog,
    /label:[\s\S]*addressLabel/
  );
});

test("turnout catalog exposes semantic simple, double and three-way states", () => {
  const catalog =
    read(
      "src/services/automationTurnoutCatalog.ts"
    );

  for (
    const state of [
      '"closed"',
      '"thrown"',
      '"oo"',
      '"oc"',
      '"co"',
      '"cc"',
      '"left"',
      '"straight"',
      '"right"',
    ]
  ) {
    assert.match(
      catalog,
      new RegExp(state)
    );
  }

  assert.match(
    catalog,
    /ooMotor1Value/
  );

  assert.match(
    catalog,
    /ccMotor2Value/
  );

  assert.match(
    catalog,
    /leftMotor1Value/
  );

  assert.match(
    catalog,
    /rightMotor2Value/
  );

  assert.match(
    catalog,
    /semanticClosed/
  );
});

test("turnout flow generation uses stored semantic commands and rejects an unconfigured new node", () => {
  const source0 = read("src/domain/automationFlow.ts");
  assert.match(source0, /dcc\.setTurnout\(\$\{command.address\}, \$\{command.closed/);
  assert.match(source0, /dcc\.setTurnout\(\$\{legacyAddress/);
  assert.match(source0, /throw new Error\("Set Turnout node has no configured turnout/);
});


test("locomotive and block nodes are grouped separately", () => {
  const palette =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  assert.match(
    palette,
    /id: "locoBlocks"/
  );

  for (
    const kind of [
      "getLoco",
      "locoFunction",
      "getBlock",
      "getBlockTargetLoco",
    ]
  ) {
    assert.match(
      palette,
      new RegExp(
        `kind: "${kind}",\\s*group: "locoBlocks"`
      )
    );
  }
});

test("block flow nodes use the layout block catalog", () => {
  const editor =
    read(
      "src/components/automation/AutomationFlowBlockEditor.tsx"
    );

  const catalog =
    read(
      "src/services/automationBlockCatalog.ts"
    );

  assert.match(
    editor,
    /loadAutomationBlockCatalog/
  );

  assert.match(
    editor,
    /searchable/
  );

  assert.match(
    catalog,
    /"trackblock"/
  );

  assert.match(
    catalog,
    /\/api\/layout/
  );
});

test("get block nodes write payload locoAddress and setters consume it", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  assert.match(
    domain,
    /case "getBlock":[\s\S]*payload\.locoAddress = dcc\.getBlock/
  );

  assert.match(
    domain,
    /case "getBlockTargetLoco":[\s\S]*payload\.locoAddress = dcc\.getBlockTargetLoco/
  );

  assert.match(
    domain,
    /case "setBlock":[\s\S]*dcc\.setBlock/
  );

  assert.match(
    domain,
    /case "setBlockTargetLoco":[\s\S]*dcc\.setBlockTargetLoco/
  );

  assert.match(
    domain,
    /payloadLocoAddressGuard/
  );
});

test("loco output supports a fixed locomotive or payload locoAddress", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const properties =
    read(
      "src/components/automation/AutomationFlowPropertiesPanel.tsx"
    );

  const locoEditor =
    read(
      "src/components/automation/AutomationFlowLocoInputEditor.tsx"
    );

  assert.match(
    domain,
    /case "setLoco"/
  );

  assert.match(
    domain,
    /configuredAddress/
  );

  assert.match(
    domain,
    /dcc\.setLoco\(\$\{configuredAddress\}/
  );

  assert.match(
    domain,
    /dcc\.setLoco\(locoAddress/
  );

  assert.match(
    properties,
    /mode="output"/
  );

  assert.match(
    locoEditor,
    /flowLocoOutputSourceHint/
  );

  assert.match(
    locoEditor,
    /clearable/
  );

  assert.match(
    properties,
    /locoDirection/
  );
});


test("automation runtime is split into Scripts and Flows tabs", () => {
  const panel =
    read(
      "src/components/AutomationPanel.tsx"
    );

  assert.match(
    panel,
    /value="scripts"/
  );

  assert.match(
    panel,
    /value="flows"/
  );

  assert.match(
    panel,
    /AutomationScriptsTable/
  );

  assert.match(
    panel,
    /AutomationFlowsTable/
  );
});

test("automation scripts are rendered in a runtime table instead of cards", () => {
  const scripts =
    read(
      "src/components/automation/AutomationScriptsTable.tsx"
    );

  assert.match(
    scripts,
    /<Table/
  );

  assert.match(
    scripts,
    /pauseClientScript/
  );

  assert.match(
    scripts,
    /abortClientScript/
  );

  assert.match(
    scripts,
    /setAutomationFinishing/
  );

  assert.match(
    scripts,
    /wsApi\.emergencyStop/
  );
});

test("Layout shares application flow state and opens a separate editor", () => {
  const source0 = read("src/App.tsx");
  assert.match(source0, /automationFlow=\{automationFlow\} onAutomationFlowChange=\{setAutomationFlow\}/);
  const source1 = read("src/LiteLayoutPage.tsx");
  assert.match(source1, /onFlowsChange=\{onAutomationFlowChange\}/);
  assert.match(source1, /onOpenFlowEditor=/);
  const source2 = read("src/AutomationFlowPage.tsx");
  assert.match(source2, /initialPageId=/);
});

test("control station badges are distinct from WS status and appear in the layout status row", () => {
  const source0 = read("src/components/LayoutStatusBar.tsx");
  assert.match(source0, /data-command-center-status-role="layout-ws"/);
  assert.match(source0, /p.wsStatus === "connected"/);
  assert.match(source0, /p.switchManModeBusy/);
  const source1 = read("src/LiteLayoutPage.tsx");
  assert.match(source1, /<LayoutStatusBar/);
});

test("Standalone flows route opens the Flow dialog", () => {
  const source0 = read("src/App.tsx");
  assert.match(source0, /page === "flows"/);
  assert.match(source0, /<AutomationFlowPage/);
  const source1 = read("src/AutomationFlowPage.tsx");
  assert.match(source1, /<AutomationFlowDialog/);
});


test("flow editor side panels are resizable and persisted", () => {
  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  const sizing =
    read(
      "src/components/automation/useAutomationFlowPanelSizes.ts"
    );

  const css =
    read(
      "src/styles/automationFlow.css"
    );

  assert.match(
    dialog,
    /automation-flow-splitter-left/
  );

  assert.match(
    dialog,
    /automation-flow-splitter-right/
  );

  assert.match(
    dialog,
    /panelSizes\.beginResize/
  );

  assert.match(
    sizing,
    /dcc-express-flow\.left-panel-width/
  );

  assert.match(
    sizing,
    /dcc-express-flow\.right-panel-width/
  );

  assert.match(
    sizing,
    /localStorage\.setItem/
  );

  assert.match(
    sizing,
    /resetWidth/
  );

  assert.match(
    css,
    /--automation-flow-left-width/
  );

  assert.match(
    css,
    /--automation-flow-right-width/
  );

  assert.match(
    css,
    /automation-flow-panel-resizing/
  );
});


test("flow edges are selectable deletable and use vertical handles", () => {
  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  const node =
    read(
      "src/components/automation/AutomationFlowNode.tsx"
    );

  const css =
    read(
      "src/styles/automationFlow.css"
    );

  assert.match(
    dialog,
    /selectedEdgeId/
  );

  assert.match(
    dialog,
    /onEdgeClick/
  );

  assert.match(
    dialog,
    /onEdgeDoubleClick/
  );

  assert.match(
    dialog,
    /event\.key !==\s*"Delete"/
  );

  assert.match(
    dialog,
    /interactionWidth:\s*24/
  );

  assert.match(
    node,
    /Position\.Top/
  );

  assert.match(
    node,
    /Position\.Bottom/
  );

  assert.match(
    css,
    /react-flow__edge\.selected/
  );
});

test("new flow nodes are placed in the visible canvas center", () => {
  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  assert.match(
    dialog,
    /canvasRef/
  );

  assert.match(
    dialog,
    /getBoundingClientRect/
  );

  assert.match(
    dialog,
    /screenToFlowPosition/
  );

  assert.match(
    dialog,
    /visibleCenter\.x/
  );

  assert.match(
    dialog,
    /visibleCenter\.y/
  );

  assert.doesNotMatch(
    dialog,
    /index \*\s*120/
  );
});


test("saved flows use reorderable enable-only runtime cards", () => {
  const flows =
    read(
      "src/components/automation/AutomationFlowsTable.tsx"
    );

  assert.match(
    flows,
    /draggable/
  );

  assert.match(
    flows,
    /IconGripVertical/
  );

  assert.match(
    flows,
    /IconArrowUp/
  );

  assert.match(
    flows,
    /IconArrowDown/
  );

  assert.match(
    flows,
    /moveDraggedPageToIndex/
  );

  assert.match(
    flows,
    /saveAutomationFlow/
  );

  assert.match(
    flows,
    /checked=\{[\s\S]*page\.enabled/
  );

  assert.doesNotMatch(
    flows,
    /flowTriggerManualEditorOnly/
  );

  assert.doesNotMatch(
    flows,
    /flowSensorTriggerLabel/
  );

  assert.doesNotMatch(
    flows,
    /flowNoInputNodes/
  );

  assert.match(
    flows,
    /<IconEdit/
  );

  assert.doesNotMatch(
    flows,
    /IconPlayerPlay/
  );

  assert.doesNotMatch(
    flows,
    /IconPlayerPause/
  );

  assert.doesNotMatch(
    flows,
    /IconPlayerStop/
  );

  assert.doesNotMatch(
    flows,
    /<Table/
  );
});

test("automation script deletion requires confirmation", () => {
  const scripts =
    read(
      "src/components/automation/AutomationScriptsTable.tsx"
    );

  assert.match(
    scripts,
    /deleteConfirmOpened/
  );

  assert.match(
    scripts,
    /deleteScriptConfirmTitle/
  );

  assert.match(
    scripts,
    /deleteScriptConfirmMessage/
  );

  const deleteButton =
    scripts.indexOf(
      'color="red"'
    );

  assert.ok(
    deleteButton >= 0
  );

  assert.match(
    scripts,
    /setDeleteConfirmOpened\(\s*true\s*\)/
  );
});


test("automation scripts use reorderable cards with grouped runtime controls", () => {
  const source0 = read("src/components/automation/AutomationScriptsTable.tsx");
  assert.match(source0, /function moveScript\(/);
  assert.match(source0, /onDragOverScript/);
  assert.match(source0, /startAllSavedClientScripts/);
  assert.match(source0, /abortAllSavedClientScripts/);
});


test("block turnout basic and extended accessory and loco events are first-class flow inputs", () => {
  const source0 = read("src/domain/automationFlow.ts");
  assert.match(source0, /"blockInput"/);
  assert.match(source0, /"turnoutInput"/);
  assert.match(source0, /"basicAccessoryInput"/);
  assert.match(source0, /"extendedAccessoryInput"/);
  assert.match(source0, /"locoInput"/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/FlowRuntime.cs");
  assert.match(source1, /"blockInput"/);
  assert.match(source1, /"turnoutInput"/);
  assert.match(source1, /"basicAccessoryInput"/);
  assert.match(source1, /"extendedAccessoryInput"/);
  assert.match(source1, /"locoInput"/);
});


test("flow editor toolbar omits run and test and keeps page delete beside add page", () => {
  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  assert.doesNotMatch(
    dialog,
    /flowExecution\.runTest/
  );

  assert.doesNotMatch(
    dialog,
    /flowExecution\.run\(\)/
  );

  const addPage =
    dialog.indexOf(
      '"ui.flowAddPage"'
    );

  const deletePage =
    dialog.indexOf(
      '"ui.flowDeletePage"',
      addPage
    );

  const pageName =
    dialog.indexOf(
      "<TextInput",
      deletePage
    );

  assert.ok(
    addPage >= 0 &&
    deletePage > addPage &&
    pageName > deletePage
  );
});


test("flow palette has first-class output nodes including basic and extended accessories", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const palette =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  const properties =
    read(
      "src/components/automation/AutomationFlowPropertiesPanel.tsx"
    );

  const node =
    read(
      "src/components/automation/AutomationFlowNode.tsx"
    );

  assert.match(
    palette,
    /id: "output"/
  );

  for (
    const kind of [
      "setSignal",
      "setVpin",
      "setTurnout",
      "setAccessory",
      "setExtendedAccessory",
    ]
  ) {
    assert.match(
      palette,
      new RegExp(
        `kind: "${kind}",\\s*group: "output"`
      )
    );
  }

  assert.match(
    domain,
    /\| "setExtendedAccessory"/
  );

  assert.match(
    domain,
    /accessoryAspect\?: number/
  );

  assert.match(
    domain,
    /case "setExtendedAccessory":[\s\S]*dcc\.setSignalAspect/
  );

  assert.match(
    properties,
    /flowExtendedAccessoryAspect/
  );

  assert.match(
    node,
    /setExtendedAccessory:/
  );

  assert.match(
    domain,
    /isAutomationFlowOutputNodeKind/
  );

  assert.match(
    node,
    /const isOutput =\s*isAutomationFlowOutputNodeKind\(\s*data\.kind/
  );
  assert.match(node, /const isWide =\s*isInput \|\| isOutput/);
  assert.match(node, /item\?\.icon \?\? meta\.icon/);
});

test("block output supports a fixed locomotive or payload locoAddress", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const properties =
    read(
      "src/components/automation/AutomationFlowPropertiesPanel.tsx"
    );

  assert.match(
    domain,
    /case "setBlock":[\s\S]*configuredAddress/
  );

  assert.match(
    domain,
    /dcc\.setBlock\(\$\{block\}, \$\{configuredAddress\}\)/
  );

  assert.match(
    domain,
    /dcc\.setBlock\(\$\{block\}, locoAddress\)/
  );

  assert.match(
    properties,
    /data\.kind ===[\s\S]*"setBlock"[\s\S]*AutomationFlowLocoInputEditor/
  );
});


test("flow nodes have a dark draggable header and collapse only from the chevron button", () => {
  const node =
    read(
      "src/components/automation/AutomationFlowNode.tsx"
    );

  const css =
    read(
      "src/styles/automationFlow.css"
    );

  assert.match(
    node,
    /data\.collapsed ===[\s\S]*true/
  );

  assert.match(
    node,
    /automation-flow-node-header/
  );

  assert.doesNotMatch(
    node,
    /className="automation-flow-node-header"[\s\S]{0,500}aria-expanded/
  );

  assert.match(
    node,
    /automation-flow-node-collapse-icon nodrag nopan/
  );

  assert.match(
    node,
    /aria-label=\{[\s\S]*"Expand node"[\s\S]*"Collapse node"/
  );

  assert.match(
    node,
    /dispatchAutomationFlowNodeCollapsedChange/
  );

  assert.match(
    node,
    /IconChevronRight/
  );

  assert.match(
    node,
    /IconChevronDown/
  );

  assert.match(
    node,
    /!collapsed &&/
  );

  assert.match(
    node,
    /dispatchAutomationFlowInject/
  );

  assert.match(
    node,
    /event\.stopPropagation\(\)/
  );

  assert.match(
    css,
    /\.automation-flow-node-header/
  );

  assert.match(
    css,
    /background:\s*rgba\(0, 0, 0, 0\.16\)/
  );

  assert.match(
    css,
    /\.automation-flow-node-header[\s\S]*cursor:\s*grab/
  );

  assert.match(
    css,
    /\.automation-flow-node-collapsed/
  );
});


test("flow palette category cards have dark full-width clickable headers", () => {
  const palette =
    read(
      "src/components/automation/AutomationFlowPalette.tsx"
    );

  const panel =
    read(
      "src/components/common/CollapsiblePanelCard.tsx"
    );

  const header =
    read(
      "src/components/common/CollapsibleCardHeader.tsx"
    );

  const css =
    read(
      "src/styles/automationFlow.css"
    );

  assert.match(
    palette,
    /clickableHeader/
  );

  assert.match(
    palette,
    /headerClassName="automation-flow-palette-group-header"/
  );

  assert.match(
    palette,
    /cardPadding=\{0\}/
  );

  assert.match(
    panel,
    /clickableHeader\?: boolean/
  );

  assert.match(
    panel,
    /headerClassName\?: string/
  );

  assert.match(
    header,
    /role=\{[\s\S]*"button"/
  );

  assert.match(
    header,
    /aria-expanded/
  );

  assert.match(
    header,
    /onClick=\{[\s\S]*onToggle/
  );

  assert.match(
    header,
    /cursor:[\s\S]*clickableHeader[\s\S]*\? "pointer"/
  );

  assert.match(
    css,
    /\.automation-flow-palette-group-header/
  );

  assert.match(
    css,
    /background:\s*rgba\(0, 0, 0, 0\.14\)/
  );

  assert.match(
    css,
    /aria-expanded="false"/
  );
});


test("flow edges and connection preview use bezier curves with hover and selected styling", () => {
  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const css =
    read(
      "src/styles/automationFlow.css"
    );

  assert.match(
    dialog,
    /ConnectionLineType\.Bezier/
  );

  assert.match(
    dialog,
    /connectionLineType=\{[\s\S]*ConnectionLineType\.Bezier/
  );

  assert.match(
    dialog,
    /type:\s*"bezier"/
  );

  assert.doesNotMatch(
    dialog,
    /type:\s*"smoothstep"/
  );

  assert.match(
    domain,
    /type:\s*"bezier"/
  );

  assert.doesNotMatch(
    domain,
    /:\s*"smoothstep"/
  );

  assert.match(
    css,
    /\.react-flow__edge-path/
  );

  assert.match(
    css,
    /\.react-flow__edge:hover \.react-flow__edge-path/
  );

  assert.match(
    css,
    /\.react-flow__edge\.selected \.react-flow__edge-path/
  );

  assert.match(
    css,
    /\.react-flow__connection-path/
  );
});


test("flow canvas supports collapse all and expand all for the current page", () => {
  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  const inspector =
    read(
      "src/components/automation/AutomationFlowInspector.tsx"
    );

  const properties =
    read(
      "src/components/automation/AutomationFlowPropertiesPanel.tsx"
    );

  const node =
    read(
      "src/components/automation/AutomationFlowNode.tsx"
    );

  const events =
    read(
      "src/components/automation/automationFlowEvents.ts"
    );

  assert.match(
    dialog,
    /pageId=\{[\s\S]*activePageId/
  );

  assert.match(
    inspector,
    /pageId:\s*string/
  );

  assert.match(
    inspector,
    /<AutomationFlowPropertiesPanel[\s\S]*pageId=/
  );

  assert.match(
    properties,
    /dispatchAutomationFlowNodeCollapse/
  );

  assert.match(
    properties,
    /"ui\.flowCollapseAll"/
  );

  assert.match(
    properties,
    /"ui\.flowExpandAll"/
  );

  assert.match(
    properties,
    /pageId,[\s\S]*collapsed:\s*true/
  );

  assert.match(
    properties,
    /pageId,[\s\S]*collapsed:\s*false/
  );

  assert.match(
    events,
    /AUTOMATION_FLOW_NODE_COLLAPSE_EVENT/
  );

  assert.match(
    events,
    /pageId:\s*string/
  );

  assert.match(
    events,
    /collapsed:\s*boolean/
  );

  assert.match(
    dialog,
    /AUTOMATION_FLOW_NODE_COLLAPSE_EVENT/
  );

  assert.match(
    dialog,
    /node\.data\.pageId ===[\s\S]*detail\.pageId/
  );

  assert.match(
    dialog,
    /collapsed:[\s\S]*detail\.collapsed/
  );
});

test("flow node palette supports collapse all and expand all categories", () => {
  const source0 = read("src/components/automation/AutomationFlowPalette.tsx");
  assert.match(source0, /setCollapseCommand/);
  assert.match(source0, /setAllCollapsed\(\s*true/);
  assert.match(source0, /setAllCollapsed\(\s*false/);
});


test("flow node collapsed state is persisted in the flow document", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  const node =
    read(
      "src/components/automation/AutomationFlowNode.tsx"
    );

  const dialog =
    read(
      "src/components/automation/AutomationFlowDialog.tsx"
    );

  const events =
    read(
      "src/components/automation/automationFlowEvents.ts"
    );

  assert.match(
    domain,
    /collapsed\?: boolean/
  );

  assert.match(
    domain,
    /collapsed:[\s\S]*candidate\.collapsed ===[\s\S]*true/
  );

  assert.match(
    node,
    /data\.collapsed ===[\s\S]*true/
  );

  assert.match(
    node,
    /dispatchAutomationFlowNodeCollapsedChange/
  );

  assert.match(
    events,
    /AUTOMATION_FLOW_NODE_COLLAPSED_CHANGE_EVENT/
  );

  assert.match(
    events,
    /nodeId:\s*string/
  );

  assert.match(
    dialog,
    /AUTOMATION_FLOW_NODE_COLLAPSED_CHANGE_EVENT/
  );

  assert.match(
    dialog,
    /node\.id ===[\s\S]*detail\.nodeId/
  );

  assert.match(
    dialog,
    /collapsed:[\s\S]*detail\.collapsed/
  );
});


test("legacy accessory flow inputs migrate to Basic Accessory inputs", () => {
  const domain =
    read(
      "src/domain/automationFlow.ts"
    );

  assert.match(
    domain,
    /"accessoryInput"[\s\S]*"basicAccessoryInput"/
  );
});

test("force turnout unlock aborts active automation before releasing locks", () => {
  const source =
    read(
      "src/LiteLayoutPage.tsx"
    );

  assert.match(
    source,
    /abortAllClientScriptExecutions/
  );

  assert.match(
    source,
    /forceReleaseAllTurnoutLocksWithScriptsConfirm/
  );

  const abortIndex =
    source.indexOf(
      "abortAllClientScriptExecutions("
    );

  const releaseIndex =
    source.indexOf(
      'action: "forceReleaseAll"'
    );

  assert.ok(
    abortIndex >= 0 &&
    releaseIndex > abortIndex
  );
});


test("Confirmed script abort waits for backend response and releases smart dispatcher ownership", () => {
  const source0 = read("src/services/clientScriptRunner.ts");
  assert.match(source0, /abortClientScriptConfirmed[\s\S]*await wsApi.scriptRequest\([\s\S]*"abort"/);
  const source1 = read("../desktop/DCCExpressHub.Net/Web/ScriptRuntime.cs");
  assert.match(source1, /execution.Cancellation.Token.Register/);
  assert.match(source1, /SmartAbort\(/);
  assert.match(source1, /DispatcherOwners\.TryRemove/);
});
