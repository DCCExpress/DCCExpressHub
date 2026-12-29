export const AUTOMATION_FLOW_VERSION = 1 as const;

export type AutomationFlowNodeKind =
  | "vpinInput"
  | "powerInput"
  | "condition"
  | "getState"
  | "sensorState"
  | "turnoutState"
  | "blockState"
  | "signalStateFilter"
  | "locoState"
  | "parallel"
  | "waitForCondition"
  | "debounce"
  | "cooldown"
  | "setSignal"
  | "getLoco"
  | "audioPlaylist"
  | "trigger"
  | "sensorInput"
  | "blockInput"
  | "turnoutInput"
  | "basicAccessoryInput"
  | "extendedAccessoryInput"
  | "locoInput"
  | "trainEventInput"
  | "setSpeed"
  | "waitForBlock"
  | "waitForSensor"
  | "setSensor"
  | "setTurnout"
  | "setAccessory"
  | "setExtendedAccessory"
  | "setVpin"
  | "setLoco"
  | "locoFunction"
  | "function"
  | "switch"
  | "getBlock"
  | "setBlock"
  | "clearBlock"
  | "getBlockTargetLoco"
  | "setBlockTargetLoco"
  | "clearBlockTargetLoco"
  | "horn"
  | "movementHold"
  | "movementRelease"
  | "delay"
  | "playAudio"
  | "notify"
  | "log";

export type AutomationFlowTurnoutCommand = {
  address: number;
  closed: boolean;
};

export type AutomationArrivalRule = {
  id: string;
  block: string;
  sensor: number;
  state: boolean;
};

export type AutomationFlowPage = {
  id: string;
  name: string;
  enabled: boolean;
  viewportX?: number;
  viewportY?: number;
  viewportZoom?: number;
};

export const retiredFlowKinds = new Set<AutomationFlowNodeKind>(["setSpeed","waitForBlock","horn","setLoco","setBlock","clearBlock","setBlockTargetLoco","clearBlockTargetLoco","setSensor","movementHold","movementRelease"]);

export type FlowRule = {
  source: string;
  address: number;
  field: string;
  operator: string;
  value: string;
};

export const defaultFlowRule: FlowRule = {
  source: "sensor", address: 1, field: "", operator: "eq", value: "true",
};

export const locoConditions = ["stopped", "moving", "forward", "reverse", "functionOn", "functionOff"] as const;

export type AutomationFlowNodeData = Record<string, unknown> & {
  kind: AutomationFlowNodeKind;
  label: string;
  pageId: string;
  collapsed?: boolean;

  route?: string[];
  arrivalRules?: AutomationArrivalRule[];

  speed?: number;
  locoAddress?: number;
  locoLabel?: string;
  locoDirection?:
    | "forward"
    | "reverse";

  locoEventTypes?: string[];
  trainEventTypes?: string[];
  trainTypeFilters?: string[];
  trainResourceTypes?: string[];
  trainResourceFilters?: string[];
  trainBlockFilters?: number[];
  trainSensorFilters?: number[];
  trainLocoAddressFilters?: number[];

  blockElementId?: number;
  blockCondition?: "occupied" | "free" | "loco";
  blockLabel?: string;
  blockName?: string;
  sensorAddress?: number;
  sensorState?: boolean;

  turnoutAddress?: number;
  turnoutClosed?: boolean;
  turnoutTriggerState?: "any" | "closed" | "thrown";
  turnoutAddresses?: number[];
  turnoutElementId?: number;
  turnoutLabel?: string;
  turnoutStateKey?: string;
  turnoutStateLabel?: string;
  turnoutCommands?: AutomationFlowTurnoutCommand[];

  accessoryAddress?: number;
  accessoryActive?: boolean;
  accessoryAspect?: number;

  functionNumber?: number;
  functionBindingId?: number | null;
  functionMode?: "momentary" | "on" | "off";
  pulseMs?: number;
  functionCode?: string;
  rules?: FlowRule[];
  matchAny?: boolean;
  switchField?: string;
  locoCondition?: typeof locoConditions[number];
  functionBindingLabel?: string;
  signalState?: string;
  signalElementId?: number;
  signalLabel?: string;
  outputMode?: "set" | "toggle" | "pulse";
  locoSource?: "event" | "fixed" | "block" | "target";
  waitMode?: "current" | "next";
  timeoutMs?: number;
  stableMs?: number;
  playlist?: {name: string; gapMs: number}[];
  switchRules?: Array<{ id: string; value: string }>;
  delayMs?: number;
  audioName?: string;
  audioWaitForEnd?: boolean;
  message?: string;
  notificationTitle?: string;
  notificationLevel?: "success" | "warning" | "error";

  triggerMode?:
    | "manual"
    | "interval";
  intervalMs?: number;

  triggerPayloadType?:
    | "json"
    | "string"
    | "number"
    | "boolean"
    | "null"
    | "timestamp";
  triggerPayloadValue?: string;
};

export type AutomationFlowNode = {
  id: string;
  type: "automationNode";
  position: {
    x: number;
    y: number;
  };
  data: AutomationFlowNodeData;
};

export type AutomationFlowEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  type?: string;
};

export type AutomationFlowDocument = {
  version: typeof AUTOMATION_FLOW_VERSION;
  pages: AutomationFlowPage[];
  activePageId: string;
  nodes: AutomationFlowNode[];
  edges: AutomationFlowEdge[];
};

const NODE_KINDS =
  new Set<AutomationFlowNodeKind>([
    "vpinInput",
    "powerInput",
    "condition",
    "getState",
    "sensorState",
    "turnoutState",
    "blockState",
    "signalStateFilter",
    "locoState",
    "parallel",
    "waitForCondition",
    "debounce",
    "cooldown",
    "setSignal",
    "getLoco",
    "audioPlaylist",
    "trigger",
    "sensorInput",
    "blockInput",
    "turnoutInput",
    "basicAccessoryInput",
    "extendedAccessoryInput",
    "locoInput",
    "trainEventInput",
    "setSpeed",
    "waitForBlock",
    "waitForSensor",
    "setSensor",
    "setTurnout",
    "setAccessory",
    "setExtendedAccessory",
    "setVpin",
    "setLoco",
    "locoFunction",
    "function",
    "switch",
    "getBlock",
    "setBlock",
    "clearBlock",
    "getBlockTargetLoco",
    "setBlockTargetLoco",
    "clearBlockTargetLoco",
    "horn",
    "movementHold",
    "movementRelease",
    "delay",
    "playAudio",
    "notify",
    "log",
  ]);

export function isAutomationFlowInputNodeKind(
  kind: AutomationFlowNodeKind
): boolean {
  return (
    kind === "powerInput" || kind === "vpinInput" || kind === "trigger" ||
    kind === "sensorInput" ||
    kind === "blockInput" ||
    kind === "turnoutInput" ||
    kind === "basicAccessoryInput" ||
    kind === "extendedAccessoryInput" ||
    kind === "locoInput" ||
    kind === "trainEventInput"
  );
}

export function isAutomationFlowOutputNodeKind(
  kind: AutomationFlowNodeKind
): boolean {
  return (
    kind === "setSignal" || kind === "setLoco" ||
    kind === "setBlock" ||
    kind === "setSensor" ||
    kind === "setTurnout" ||
    kind === "setAccessory" ||
    kind === "setExtendedAccessory" ||
    kind === "setVpin" ||
    kind === "movementHold" ||
    kind === "movementRelease"
  );
}

export function createAutomationFlowId(
  prefix: string
): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return (
    `${prefix}-${Date.now()}-` +
    Math.random()
      .toString(36)
      .slice(2, 10)
  );
}

export function createAutomationFlowPage(
  name = "Main"
): AutomationFlowPage {
  return {
    id:
      createAutomationFlowId(
        "page"
      ),
    name,
    enabled: true,
  };
}

export function createEmptyAutomationFlowDocument(): AutomationFlowDocument {
  const page =
    createAutomationFlowPage();

  return {
    version:
      AUTOMATION_FLOW_VERSION,
    pages: [
      page,
    ],
    activePageId:
      page.id,
    nodes: [],
    edges: [],
  };
}

function finiteNumber(
  value: unknown,
  fallback: number
): number {
  const numeric =
    Number(value);

  return Number.isFinite(numeric)
    ? numeric
    : fallback;
}

function normalizeRoute(
  value: unknown
): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result: string[] = [];

  for (const raw of value) {
    const name =
      String(
        raw ?? ""
      ).trim();

    if (
      name &&
      !result.some(
        item =>
          item.toLocaleLowerCase() ===
          name.toLocaleLowerCase()
      )
    ) {
      result.push(
        name
      );
    }
  }

  return result;
}

function normalizeArrivalRules(
  value: unknown
): AutomationArrivalRule[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result:
    AutomationArrivalRule[] = [];

  const used =
    new Set<string>();

  for (const raw of value) {
    if (
      !raw ||
      typeof raw !== "object"
    ) {
      continue;
    }

    const candidate =
      raw as Record<string, unknown>;

    const block =
      String(
        candidate.block ?? ""
      ).trim();

    const sensor =
      Math.round(
        finiteNumber(
          candidate.sensor,
          0
        )
      );

    if (
      !block ||
      sensor < 1 ||
      sensor > 65535
    ) {
      continue;
    }

    let id =
      String(
        candidate.id ?? ""
      ).trim();

    if (
      !id ||
      used.has(id)
    ) {
      id =
        createAutomationFlowId(
          "arrival"
        );
    }

    used.add(id);

    result.push({
      id,
      block,
      sensor,
      state:
        candidate.state !==
        false,
    });
  }

  return result;
}

function normalizeAddressList(
  value: unknown,
  min: number,
  max: number
): number[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result: number[] = [];

  for (const raw of value) {
    const address =
      Math.round(
        finiteNumber(
          raw,
          0
        )
      );

    if (
      address < min ||
      address > max ||
      result.includes(address)
    ) {
      continue;
    }

    result.push(address);
  }

  return result;
}

function normalizeTurnoutCommands(
  value: unknown
): AutomationFlowTurnoutCommand[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result:
    AutomationFlowTurnoutCommand[] =
    [];

  for (const raw of value) {
    if (
      !raw ||
      typeof raw !== "object"
    ) {
      continue;
    }

    const candidate =
      raw as Record<string, unknown>;

    const address =
      Math.round(
        finiteNumber(
          candidate.address,
          0
        )
      );

    if (
      address < 1 ||
      address > 32767
    ) {
      continue;
    }

    result.push({
      address,
      closed:
        candidate.closed !==
        false,
    });
  }

  return result;
}

function normalizeNodeData(
  raw: unknown,
  fallbackPageId: string
): AutomationFlowNodeData | null {
  if (
    !raw ||
    typeof raw !== "object"
  ) {
    return null;
  }

  const candidate =
    raw as Record<string, unknown>;

  const requestedKind =
    String(
      candidate.kind ?? ""
    ) as AutomationFlowNodeKind;

  const kind:
    AutomationFlowNodeKind =
    requestedKind ===
      "trigger" &&
    candidate.triggerMode ===
      "sensor"
      ? "sensorInput"
      : (
          String(
            candidate.kind ??
            ""
          ) ===
          "accessoryInput"
            ? "basicAccessoryInput"
            : requestedKind
        );

  if (
    !NODE_KINDS.has(
      kind
    )
  ) {
    return null;
  }

  const label =
    typeof candidate.label === "string" &&
    candidate.label.trim()
      ? candidate.label.trim()
      : kind;

  const pageId =
    typeof candidate.pageId === "string" &&
    candidate.pageId.trim()
      ? candidate.pageId.trim()
      : fallbackPageId;

  const locoCondition = kind === "locoState"
    ? locoConditions.find(value => value === candidate.locoCondition) : undefined;

  return {
    kind,
    label,
    pageId,
    collapsed:
      candidate.collapsed ===
      true,
    route:
      normalizeRoute(
        candidate.route
      ),
    arrivalRules:
      normalizeArrivalRules(
        candidate.arrivalRules
      ),
    speed:
      Math.max(
        0,
        Math.min(
          126,
          Math.round(
            finiteNumber(
              candidate.speed,
              20
            )
          )
        )
      ),
    locoAddress:
      Math.max(
        0,
        Math.min(
          10239,
          Math.round(
            finiteNumber(
              candidate.locoAddress,
              0
            )
          )
        )
      ),
    locoLabel:
      typeof candidate.locoLabel ===
        "string"
        ? candidate.locoLabel
        : "",
    locoDirection:
      candidate.locoDirection ===
        "reverse"
        ? "reverse"
        : "forward",
    locoEventTypes:
      normalizeRoute(candidate.locoEventTypes).filter(value =>
        ["speed", "direction", "functions"].includes(value)
      ),
    trainEventTypes:
      normalizeRoute(candidate.trainEventTypes),
    trainTypeFilters:
      normalizeRoute(candidate.trainTypeFilters),
    trainResourceTypes:
      normalizeRoute(candidate.trainResourceTypes),
    trainResourceFilters:
      normalizeRoute(candidate.trainResourceFilters),
    trainBlockFilters:
      normalizeAddressList(
        candidate.trainBlockFilters,
        1,
        65535
      ),
    trainSensorFilters:
      normalizeAddressList(
        candidate.trainSensorFilters,
        1,
        65535
      ),
    trainLocoAddressFilters:
      normalizeAddressList(
        candidate.trainLocoAddressFilters,
        1,
        10239
      ),
    ...(kind === "blockState" && (candidate.blockCondition === "occupied" ||
      candidate.blockCondition === "free" || candidate.blockCondition === "loco")
      ? { blockCondition: candidate.blockCondition } : {}),
    blockElementId:
      Math.max(
        0,
        Math.min(
          65535,
          Math.round(
            finiteNumber(
              candidate.blockElementId,
              0
            )
          )
        )
      ),
    blockLabel:
      typeof candidate.blockLabel ===
        "string"
        ? candidate.blockLabel
        : "",
    blockName:
      typeof candidate.blockName === "string"
        ? candidate.blockName.trim()
        : "",
    sensorAddress:
      Math.max(
        0,
        Math.min(
          65535,
          Math.round(
            finiteNumber(
              candidate.sensorAddress,
              0
            )
          )
        )
      ),
    sensorState:
      candidate.sensorState !==
      false,
    turnoutAddress:
      Math.max(
        0,
        Math.min(
          32767,
          Math.round(
            finiteNumber(
              candidate.turnoutAddress,
              1
            )
          )
        )
      ),
    turnoutClosed:
      candidate.turnoutClosed !==
      false,
    turnoutTriggerState:
      candidate.turnoutTriggerState === "closed" || candidate.turnoutTriggerState === "thrown"
        ? candidate.turnoutTriggerState
        : "any",
    turnoutAddresses:
      normalizeAddressList(
        candidate.turnoutAddresses,
        1,
        32767
      ),
    turnoutElementId:
      Math.max(
        0,
        Math.min(
          65535,
          Math.round(
            finiteNumber(
              candidate.turnoutElementId,
              0
            )
          )
        )
      ),
    turnoutLabel:
      typeof candidate.turnoutLabel ===
        "string"
        ? candidate.turnoutLabel
        : "",
    turnoutStateKey:
      typeof candidate.turnoutStateKey ===
        "string"
        ? candidate.turnoutStateKey
        : "",
    turnoutStateLabel:
      typeof candidate.turnoutStateLabel ===
        "string"
        ? candidate.turnoutStateLabel
        : "",
    turnoutCommands:
      normalizeTurnoutCommands(
        candidate.turnoutCommands
      ),
    accessoryAddress: kind === "signalStateFilter"
      ? (Number.isInteger(candidate.accessoryAddress) ? Number(candidate.accessoryAddress) : 0)
      : Math.max(
        0,
        Math.min(
          kind === "setVpin" || kind === "vpinInput" || kind === "setSignal" ? 32767 : 2048,
          Math.round(
            finiteNumber(
              candidate.accessoryAddress,
              1
            )
          )
        )
      ),
    accessoryActive:
      candidate.accessoryActive !==
      false,
    accessoryAspect:
      Math.max(
        0,
        Math.min(
          255,
          Math.round(
            finiteNumber(
              candidate.accessoryAspect,
              0
            )
          )
        )
      ),
    functionNumber: kind === "locoState"
      ? (Number.isInteger(candidate.functionNumber) ? Number(candidate.functionNumber) : -1)
      : Math.max(
        0,
        Math.min(
          68,
          Math.round(
            finiteNumber(
              candidate.functionNumber,
              2
            )
          )
        )
      ),
    functionBindingId:
      Number.isInteger(
        Number(
          candidate.functionBindingId
        )
      ) &&
      Number(
        candidate.functionBindingId
      ) >
        0
        ? Number(
            candidate.functionBindingId
          )
        : null,
    functionMode: candidate.functionMode === "on" || candidate.functionMode === "off" ? candidate.functionMode : "momentary",
    functionCode: typeof candidate.functionCode === "string" ? candidate.functionCode : "return payload;",
    rules: Array.isArray(candidate.rules) ? candidate.rules.filter(r => r && typeof r.source === "string").map(r => ({
      source: r.source, address: Math.round(finiteNumber(r.address, 0)),
      field: String(r.field ?? ""), operator: String(r.operator ?? "eq"), value: String(r.value ?? ""),
    })) : [],
    matchAny: candidate.matchAny === true,
    switchField: String(candidate.switchField ?? ""),
    signalState: String(candidate.signalState ?? ""),
    ...(kind === "locoState" ? {
      ...(locoCondition ? { locoCondition } : {}),
      functionBindingLabel: String(candidate.functionBindingLabel ?? ""),
    } : {}),
    ...(kind === "signalStateFilter" ? {
      signalElementId: Number.isInteger(candidate.signalElementId) ? Number(candidate.signalElementId) : 0,
      signalLabel: String(candidate.signalLabel ?? ""),
    } : {}),
    outputMode: candidate.outputMode === "pulse" || candidate.outputMode === "toggle" ? candidate.outputMode : "set",
    locoSource: candidate.locoSource === "block" || candidate.locoSource === "target" || candidate.locoSource === "fixed" ? candidate.locoSource : "event",
    waitMode: candidate.waitMode === "next" ? "next" : "current",
    timeoutMs: Math.max(0, Math.min(86400000, Math.round(finiteNumber(candidate.timeoutMs, 0)))),
    stableMs: Math.max(0, Math.min(600000, Math.round(finiteNumber(candidate.stableMs, 0)))),
    playlist: Array.isArray(candidate.playlist) ? candidate.playlist.filter(item => item && typeof item.name === "string").map(item => ({
      name: item.name, gapMs: Math.max(0, Math.min(600000, Math.round(finiteNumber(item.gapMs, 0)))),
    })) : [],
    switchRules: Array.isArray(candidate.switchRules)
      ? candidate.switchRules.filter((r) => r && typeof r.id === "string" && typeof r.value === "string")
      : [{ id: "case-1", value: "OK" }, { id: "case-2", value: "NOK" }],
    pulseMs:
      Math.max(
        1,
        Math.min(
          600000,
          Math.round(
            finiteNumber(
              candidate.pulseMs,
              700
            )
          )
        )
      ),
    delayMs:
      Math.max(
        0,
        Math.min(
          600000,
          Math.round(
            finiteNumber(
              candidate.delayMs,
              500
            )
          )
        )
      ),
    audioName:
      typeof candidate.audioName ===
        "string"
        ? candidate.audioName.trim()
        : "",
    audioWaitForEnd:
      candidate.audioWaitForEnd ===
      true,
    message:
      typeof candidate.message === "string"
        ? candidate.message
        : "",
    notificationTitle:
      typeof candidate.notificationTitle === "string"
        ? candidate.notificationTitle
        : "Flow notification",
    notificationLevel:
      candidate.notificationLevel === "warning" ||
      candidate.notificationLevel === "error"
        ? candidate.notificationLevel
        : "success",
    triggerMode:
      candidate.triggerMode ===
        "interval"
        ? "interval"
        : "manual",
    intervalMs:
      Math.max(
        1000,
        Math.min(
          86400000,
          Math.round(
            finiteNumber(
              candidate.intervalMs,
              60000
            )
          )
        )
      ),
    triggerPayloadType:
      candidate.triggerPayloadType ===
        "string" ||
      candidate.triggerPayloadType ===
        "number" ||
      candidate.triggerPayloadType ===
        "boolean" ||
      candidate.triggerPayloadType ===
        "null" ||
      candidate.triggerPayloadType ===
        "timestamp"
        ? candidate.triggerPayloadType
        : "json",
    triggerPayloadValue:
      typeof candidate.triggerPayloadValue ===
        "string"
        ? candidate.triggerPayloadValue
        : "{}",
  };
}

export function normalizeAutomationFlowDocument(
  raw: unknown
): AutomationFlowDocument {
  if (
    !raw ||
    typeof raw !== "object"
  ) {
    return createEmptyAutomationFlowDocument();
  }

  const candidate =
    raw as Record<string, unknown>;

  const pages: AutomationFlowPage[] = [];
  const usedPageIds =
    new Set<string>();

  for (
    const rawPage of
    Array.isArray(
      candidate.pages
    )
      ? candidate.pages
      : []
  ) {
    if (
      !rawPage ||
      typeof rawPage !== "object"
    ) {
      continue;
    }

    const page =
      rawPage as Record<string, unknown>;

    let id =
      String(
        page.id ?? ""
      ).trim();

    if (
      !id ||
      usedPageIds.has(id)
    ) {
      id =
        createAutomationFlowId(
          "page"
        );
    }

    usedPageIds.add(id);

    const name =
      typeof page.name === "string" &&
      page.name.trim()
        ? page.name.trim()
        : `Page ${pages.length + 1}`;

    pages.push({
      id,
      name,
      enabled:
        page.enabled !==
        false,
      ...(
        Number.isFinite(
          Number(
            page.viewportX
          )
        )
          ? {
              viewportX:
                Number(
                  page.viewportX
                ),
            }
          : {}
      ),
      ...(
        Number.isFinite(
          Number(
            page.viewportY
          )
        )
          ? {
              viewportY:
                Number(
                  page.viewportY
                ),
            }
          : {}
      ),
      ...(
        Number.isFinite(
          Number(
            page.viewportZoom
          )
        )
          ? {
              viewportZoom:
                Number(
                  page.viewportZoom
                ),
            }
          : {}
      ),
    });
  }

  if (
    pages.length === 0
  ) {
    pages.push(
      createAutomationFlowPage()
    );
  }

  const pageIds =
    new Set(
      pages.map(
        page =>
          page.id
      )
    );

  const defaultPageId =
    pages[0]!.id;

  const nodes:
    AutomationFlowNode[] = [];

  const nodeIds =
    new Set<string>();

  for (
    const rawNode of
    Array.isArray(
      candidate.nodes
    )
      ? candidate.nodes
      : []
  ) {
    if (
      !rawNode ||
      typeof rawNode !== "object"
    ) {
      continue;
    }

    const node =
      rawNode as Record<string, unknown>;

    let id =
      String(
        node.id ?? ""
      ).trim();

    if (
      !id ||
      nodeIds.has(id)
    ) {
      id =
        createAutomationFlowId(
          "node"
        );
    }

    const data =
      normalizeNodeData(
        node.data,
        defaultPageId
      );

    if (!data) {
      continue;
    }

    if (
      !pageIds.has(
        data.pageId
      )
    ) {
      data.pageId =
        defaultPageId;
    }

    const position =
      node.position &&
      typeof node.position === "object"
        ? node.position as Record<string, unknown>
        : {};

    nodeIds.add(id);

    nodes.push({
      id,
      type:
        "automationNode",
      position: {
        x:
          finiteNumber(
            position.x,
            0
          ),
        y:
          finiteNumber(
            position.y,
            0
          ),
      },
      data,
    });
  }

  const nodeById =
    new Map(
      nodes.map(
        node =>
          [
            node.id,
            node,
          ] as const
      )
    );

  const edges:
    AutomationFlowEdge[] = [];

  const edgeIds =
    new Set<string>();

  for (
    const rawEdge of
    Array.isArray(
      candidate.edges
    )
      ? candidate.edges
      : []
  ) {
    if (
      !rawEdge ||
      typeof rawEdge !== "object"
    ) {
      continue;
    }

    const edge =
      rawEdge as Record<string, unknown>;

    const source =
      String(
        edge.source ?? ""
      ).trim();

    const target =
      String(
        edge.target ?? ""
      ).trim();

    const sourceNode =
      nodeById.get(
        source
      );

    const targetNode =
      nodeById.get(
        target
      );

    if (
      !sourceNode ||
      !targetNode ||
      sourceNode.data.pageId !==
        targetNode.data.pageId
    ) {
      continue;
    }

    let id =
      String(
        edge.id ?? ""
      ).trim();

    if (
      !id ||
      edgeIds.has(id)
    ) {
      id =
        createAutomationFlowId(
          "edge"
        );
    }

    edgeIds.add(id);

    edges.push({
      id,
      source,
      target,
      ...(sourceNode.data.kind === "waitForSensor" && !edge.sourceHandle ? {sourceHandle: "success"} : {}),
      ...(
        typeof edge.sourceHandle ===
        "string"
          ? {
              sourceHandle:
                edge.sourceHandle,
            }
          : {}
      ),
      ...(
        typeof edge.targetHandle ===
        "string"
          ? {
              targetHandle:
                edge.targetHandle,
            }
          : {}
      ),
      // The visual flow editor uses one consistent curved edge style.
      // Older saved documents may still contain "smoothstep"; normalize them
      // so loading and re-saving migrates the flow to Bezier connections.
      type:
        "bezier",
    });
  }

  const requestedActive =
    typeof candidate.activePageId ===
    "string"
      ? candidate.activePageId
      : "";

  return {
    version:
      AUTOMATION_FLOW_VERSION,
    pages,
    activePageId:
      pageIds.has(
        requestedActive
      )
        ? requestedActive
        : defaultPageId,
    nodes,
    edges,
  };
}

function jsString(
  value: string
): string {
  return JSON.stringify(
    value
  );
}

function indent(
  source: string,
  spaces = 2
): string {
  const prefix =
    " ".repeat(
      spaces
    );

  return source
    .split("\n")
    .map(
      line =>
        line
          ? prefix + line
          : line
    )
    .join("\n");
}

function blockReferenceSource(
  data: AutomationFlowNodeData
): string | null {
  const id =
    Math.round(
      data.blockElementId ??
      0
    );

  if (
    id >= 1 &&
    id <= 65535
  ) {
    return String(
      id
    );
  }

  const name =
    String(
      data.blockName ??
      ""
    ).trim();

  return name
    ? jsString(
        name
      )
    : null;
}

function payloadLocoAddressGuard(
  statement: string
): string {
  return [
    "{",
    "  const locoAddress = Number(payload && typeof payload === \"object\" ? payload.locoAddress : NaN);",
    "  if (!Number.isInteger(locoAddress) || locoAddress < 1 || locoAddress > 10239) {",
    '    throw new Error("This node requires payload.locoAddress (1..10239).");',
    "  }",
    indent(
      statement,
      2
    ),
    "}",
  ].join("\n");
}

function generateStatement(
  data: AutomationFlowNodeData
): string {
  switch (data.kind) {
    case "setSpeed":
      return `run.setSpeed(${Math.max(0, Math.min(126, Math.round(data.speed ?? 20)))});`;

    case "waitForBlock":
      return `await run.waitForBlock(${jsString(data.blockName || "")});`;

    case "waitForSensor":
      return `await dcc.waitForSensor(${Math.max(0, Math.round(data.sensorAddress ?? 0))}, ${data.sensorState !== false ? "true" : "false"});`;

    case "setSensor":
      return `dcc.setSensor(${Math.max(1, Math.min(65535, Math.round(data.sensorAddress ?? 1)))}, ${data.sensorState !== false ? "true" : "false"});`;

    case "setTurnout": {
      const configured =
        normalizeTurnoutCommands(
          data.turnoutCommands
        );

      if (
        configured.length >
        0
      ) {
        return configured
          .map(
            command =>
              `dcc.setTurnout(${command.address}, ${command.closed ? "true" : "false"});`
          )
          .join("\n");
      }

      const legacyAddress =
        Math.round(
          data.turnoutAddress ??
          0
        );

      if (
        legacyAddress >= 1 &&
        legacyAddress <= 32767
      ) {
        return `dcc.setTurnout(${legacyAddress}, ${data.turnoutClosed !== false ? "true" : "false"});`;
      }

      return 'throw new Error("Set Turnout node has no configured turnout.");';
    }

    case "setAccessory":
      return `dcc.setAccessory(${Math.max(1, Math.min(2048, Math.round(data.accessoryAddress ?? 1)))}, ${data.accessoryActive !== false ? "true" : "false"});`;

    case "setVpin":
      return `await dcc.setVpin(${Math.max(1, Math.min(32767, Math.round(data.accessoryAddress ?? 1)))}, ${data.accessoryActive !== false ? "true" : "false"});`;

    case "setExtendedAccessory":
      return `dcc.setSignalAspect(${Math.max(1, Math.min(2048, Math.round(data.accessoryAddress ?? 1)))}, ${Math.max(0, Math.min(255, Math.round(data.accessoryAspect ?? 0)))});`;

    case "setLoco": {
      const speed =
        Math.max(
          0,
          Math.min(
            126,
            Math.round(
              data.speed ??
              20
            )
          )
        );

      const direction =
        data.locoDirection ===
        "reverse"
          ? "reverse"
          : "forward";

      const configuredAddress =
        Math.round(
          data.locoAddress ??
          0
        );

      if (
        configuredAddress >= 1 &&
        configuredAddress <= 10239
      ) {
        return `dcc.setLoco(${configuredAddress}, ${speed}, ${jsString(direction)});`;
      }

      return payloadLocoAddressGuard(
        `dcc.setLoco(locoAddress, ${speed}, ${jsString(direction)});`
      );
    }

    case "getBlock": {
      const block =
        blockReferenceSource(
          data
        );

      if (!block) {
        return 'throw new Error("Get Block node has no configured block.");';
      }

      return [
        'if (!payload || typeof payload !== "object" || Array.isArray(payload)) { payload = {}; }',
        `payload.locoAddress = dcc.getBlock(${block});`,
      ].join("\n");
    }

    case "setBlock": {
      const block =
        blockReferenceSource(
          data
        );

      if (!block) {
        return 'throw new Error("Set Block node has no configured block.");';
      }

      const configuredAddress =
        Math.round(
          data.locoAddress ??
          0
        );

      if (
        configuredAddress >= 1 &&
        configuredAddress <= 10239
      ) {
        return `dcc.setBlock(${block}, ${configuredAddress});`;
      }

      return payloadLocoAddressGuard(
        `dcc.setBlock(${block}, locoAddress);`
      );
    }

    case "clearBlock": {
      const block =
        blockReferenceSource(
          data
        );

      return block
        ? `dcc.clearBlock(${block});`
        : 'throw new Error("Clear Block node has no configured block.");';
    }

    case "getBlockTargetLoco": {
      const block =
        blockReferenceSource(
          data
        );

      if (!block) {
        return 'throw new Error("Get Target node has no configured block.");';
      }

      return [
        'if (!payload || typeof payload !== "object" || Array.isArray(payload)) { payload = {}; }',
        `payload.locoAddress = dcc.getBlockTargetLoco(${block});`,
      ].join("\n");
    }

    case "setBlockTargetLoco": {
      const block =
        blockReferenceSource(
          data
        );

      if (!block) {
        return 'throw new Error("Set Target node has no configured block.");';
      }

      return payloadLocoAddressGuard(
        `dcc.setBlockTargetLoco(${block}, locoAddress);`
      );
    }

    case "clearBlockTargetLoco": {
      const block =
        blockReferenceSource(
          data
        );

      return block
        ? `dcc.clearBlockTargetLoco(${block});`
        : 'throw new Error("Clear Target node has no configured block.");';
    }

    case "locoFunction": {
      const fn =
        Math.max(
          0,
          Math.min(
            68,
            Math.round(
              data.functionNumber ??
              2
            )
          )
        );

      const bindingId =
        Number.isInteger(
          Number(
            data.functionBindingId
          )
        ) &&
        Number(
          data.functionBindingId
        ) >
          0
          ? Number(
              data.functionBindingId
            )
          : null;

      const pulse =
        Math.max(
          1,
          Math.round(
            data.pulseMs ??
            700
          )
        );

      const onCommand =
        bindingId ===
          null
          ? `dcc.setLocoFunction(locoAddress, ${fn}, true);`
          : `dcc.setLocoFunctionBinding(locoAddress, ${bindingId}, true);`;

      const offCommand =
        bindingId ===
          null
          ? `dcc.setLocoFunction(locoAddress, ${fn}, false);`
          : `dcc.setLocoFunctionBinding(locoAddress, ${bindingId}, false);`;

      const mode = data.functionMode === "on" || data.functionMode === "off"
        ? data.functionMode
        : "momentary";
      const commands = mode === "on"
        ? [onCommand]
        : mode === "off"
          ? [offCommand]
          : [onCommand, `await delay(${pulse});`, offCommand];

      return [
        "{",
        "  const locoAddress = Number(payload && typeof payload === \"object\" ? payload.locoAddress : NaN);",
        "  if (!Number.isInteger(locoAddress) || locoAddress < 1 || locoAddress > 10239) {",
        '    throw new Error("Loco Function requires payload.locoAddress (1..10239).");',
        "  }",
        ...commands.map(command => `  ${command}`),
        "}",
      ].join("\n");
    }

    case "horn": {
      const fn =
        Math.max(
          0,
          Math.min(
            68,
            Math.round(
              data.functionNumber ??
              2
            )
          )
        );

      const bindingId =
        Number.isInteger(
          Number(
            data.functionBindingId
          )
        ) &&
        Number(
          data.functionBindingId
        ) >
          0
          ? Number(
              data.functionBindingId
            )
          : null;

      const pulse =
        Math.max(
          1,
          Math.round(
            data.pulseMs ??
            700
          )
        );

      const onCommand =
        bindingId ===
          null
          ? `dcc.setLocoFunction(loco, ${fn}, true);`
          : `dcc.setLocoFunctionBinding(loco, ${bindingId}, true);`;

      const offCommand =
        bindingId ===
          null
          ? `dcc.setLocoFunction(loco, ${fn}, false);`
          : `dcc.setLocoFunctionBinding(loco, ${bindingId}, false);`;

      return [
        onCommand,
        `await delay(${pulse});`,
        offCommand,
      ].join("\n");
    }

    case "movementHold":
      return [
        "{",
        '  const movementId = String(payload && typeof payload === "object" && !Array.isArray(payload) ? payload.movementId ?? "" : "").trim();',
        '  if (!movementId) { throw new Error("Movement Hold requires payload.movementId from a TrainEvent."); }',
        "  movement.hold(movementId);",
        "}",
      ].join("\n");

    case "movementRelease":
      return [
        "{",
        '  const movementId = String(payload && typeof payload === "object" && !Array.isArray(payload) ? payload.movementId ?? "" : "").trim();',
        '  if (!movementId) { throw new Error("Movement Release requires payload.movementId from a TrainEvent."); }',
        "  movement.release(movementId);",
        "}",
      ].join("\n");

    case "delay":
      return `await delay(${Math.max(0, Math.round(data.delayMs ?? 500))});`;

    case "playAudio": {
      const audioName =
        String(
          data.audioName ??
          ""
        ).trim();

      if (!audioName) {
        return 'throw new Error("Play Audio requires an audio name.");';
      }

      return (
        data.audioWaitForEnd ===
        true
          ? `await playAudio(${jsString(audioName)});`
          : `playAudio(${jsString(audioName)});`
      );
    }

    case "notify": {
      const title = jsString(data.notificationTitle || "Flow notification");
      const message = jsString(data.message || "");
      const level = jsString(data.notificationLevel || "success");
      const value = "payload && typeof payload === \"object\" && !Array.isArray(payload) && \"payload\" in payload ? payload.payload : payload";
      const topic = "payload && typeof payload === \"object\" && !Array.isArray(payload) && payload.topic != null ? String(payload.topic) : \"\"";
      return "notify((" + topic + ") || " + title + ", " + message + " || (typeof (" + value + ") === \"string\" ? (" + value + ") : JSON.stringify(" + value + ")), " + level + ");";
    }
    case "log":
      return `log(${jsString(data.message || "")}, "payload:", JSON.stringify(payload, null, 2));`;

    default:
      return "";
  }
}

export type GeneratedAutomationFlowScript = {
  code: string;
  warnings: string[];
};

export type GenerateAutomationFlowPageScriptOptions = {
  testRun?: boolean;
  triggerNodeId?: string;
  inputNodeId?: string;
  inputPayload?: unknown;
};

function triggerPayloadSource(
  trigger:
    AutomationFlowNode |
    undefined,
  warnings: string[],
  runtimePayload: unknown,
  runtimePayloadProvided: boolean
): string {
  if (runtimePayloadProvided) {
    try {
      return (
        JSON.stringify(
          runtimePayload
        ) ??
        "null"
      );
    } catch {
      warnings.push(
        "Runtime input payload could not be serialized. Using null."
      );
      return "null";
    }
  }

  if (!trigger) {
    return "null";
  }

  if (
    trigger.data.kind ===
      "sensorInput"
  ) {
    return JSON.stringify({
      sensorAddress:
        Math.max(
          1,
          Math.min(
            65535,
            Math.round(
              trigger.data.sensorAddress ??
              1
            )
          )
        ),
      sensorState:
        trigger.data.sensorState !==
        false,
    });
  }

  if (
    trigger.data.kind ===
      "blockInput"
  ) {
    return JSON.stringify({
      blockId:
        String(
          trigger.data.blockElementId ??
          trigger.data.blockName ??
          ""
        ),
      blockName:
        trigger.data.blockName ??
        "",
      locoAddress:
        0,
      occupied:
        false,
    });
  }

  if (
    trigger.data.kind ===
      "turnoutInput"
  ) {
    return JSON.stringify({
      turnoutElementId:
        trigger.data.turnoutElementId ??
        0,
      turnoutLabel:
        trigger.data.turnoutLabel ??
        "",
      addresses:
        trigger.data.turnoutAddresses ??
        [],
    });
  }

  if (
    trigger.data.kind ===
      "basicAccessoryInput" ||
    trigger.data.kind ===
      "extendedAccessoryInput"
  ) {
    const address =
      Math.max(
        1,
        Math.min(
          2048,
          Math.round(
            trigger.data.accessoryAddress ??
            1
          )
        )
      );

    return JSON.stringify(
      trigger.data.kind ===
        "extendedAccessoryInput"
        ? {
            eventType:
              "signalAspectChanged",
            address,
            aspect:
              trigger.data.accessoryAspect ??
              0,
          }
        : {
            eventType:
              "accessoryChanged",
            address,
            active:
              trigger.data.accessoryActive !==
              false,
          }
    );
  }

  if (
    trigger.data.kind ===
      "locoInput"
  ) {
    return JSON.stringify({
      locoAddress:
        Math.max(
          1,
          Math.min(
            10239,
            Math.round(
              trigger.data.locoAddress ??
              1
            )
          )
        ),
    });
  }

  const type =
    trigger.data.triggerPayloadType ??
    "json";

  const raw =
    trigger.data.triggerPayloadValue ??
    "{}";

  if (type === "null") {
    return "null";
  }

  if (type === "timestamp") {
    return "Date.now()";
  }

  if (type === "string") {
    return jsString(
      raw
    );
  }

  if (type === "number") {
    const numeric =
      Number(raw);

    if (
      !Number.isFinite(
        numeric
      )
    ) {
      warnings.push(
        "Trigger payload is not a valid number. Using 0."
      );
      return "0";
    }

    return String(
      numeric
    );
  }

  if (type === "boolean") {
    return raw.trim().toLocaleLowerCase() ===
      "false"
      ? "false"
      : "true";
  }

  try {
    return JSON.stringify(
      JSON.parse(
        raw
      )
    );
  } catch {
    warnings.push(
      "Trigger JSON payload is invalid. Using null."
    );
    return "null";
  }
}

function withPayload(
  code: string,
  trigger:
    AutomationFlowNode |
    undefined,
  warnings: string[],
  runtimePayload: unknown,
  runtimePayloadProvided: boolean
): string {
  return [
    `let payload = ${triggerPayloadSource(
      trigger,
      warnings,
      runtimePayload,
      runtimePayloadProvided
    )};`,
    "",
    code,
  ].join("\n");
}

function wrapWithTrigger(
  code: string,
  trigger:
    AutomationFlowNode |
    undefined,
  pageId: string,
  testRun: boolean
): string {
  if (
    !trigger ||
    testRun ||
    trigger.data.kind !==
      "trigger" ||
    trigger.data.triggerMode !==
      "interval"
  ) {
    return code;
  }

  const taskName =
    "FLOW_" +
    pageId.replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );

  const intervalMs =
    Math.max(
      1000,
      Math.min(
        86400000,
        Math.round(
          trigger.data.intervalMs ??
          60000
        )
      )
    );

  return [
    "while (isRunning()) {",
    `  startTask(${jsString(taskName)}, async () => {`,
    indent(
      code,
      4
    ),
    "  });",
    "",
    `  await delay(${intervalMs});`,
    "}",
  ].join("\n");
}

export function generateAutomationFlowPageScript(
  document: AutomationFlowDocument,
  pageId: string,
  options:
    GenerateAutomationFlowPageScriptOptions = {}
): GeneratedAutomationFlowScript {
  const warnings:
    string[] = [];

  const runtimePayloadProvided =
    Object.prototype.hasOwnProperty.call(
      options,
      "inputPayload"
    );

  const pageNodes =
    document.nodes.filter(
      node =>
        node.data.pageId ===
        pageId
    );

  const nodeById =
    new Map(
      pageNodes.map(
        node =>
          [
            node.id,
            node,
          ] as const
      )
    );

  const pageEdges =
    document.edges.filter(
      edge =>
        nodeById.has(
          edge.source
        ) &&
        nodeById.has(
          edge.target
        )
    );

  const incoming =
    new Map<
      string,
      AutomationFlowEdge[]
    >();

  const outgoing =
    new Map<
      string,
      AutomationFlowEdge[]
    >();

  for (const edge of pageEdges) {
    incoming.set(
      edge.target,
      [
        ...(
          incoming.get(
            edge.target
          ) ??
          []
        ),
        edge,
      ]
    );

    outgoing.set(
      edge.source,
      [
        ...(
          outgoing.get(
            edge.source
          ) ??
          []
        ),
        edge,
      ]
    );
  }

  const inputNodes =
    pageNodes.filter(
      node =>
        isAutomationFlowInputNodeKind(
          node.data.kind
        )
    );

  const requestedInputId =
    options.inputNodeId ??
    options.triggerNodeId;

  const requestedInput =
    requestedInputId
      ? inputNodes.find(
          node =>
            node.id ===
            requestedInputId
        )
      : undefined;

  if (
    requestedInputId &&
    !requestedInput
  ) {
    warnings.push(
      "Requested input node was not found. Using the first input node."
    );
  }

  if (
    inputNodes.length >
      1 &&
    !requestedInput
  ) {
    warnings.push(
      "Multiple input nodes found. Preview generation follows only the first input; runtime handles each input independently."
    );
  }

  const trigger =
    requestedInput ??
    inputNodes[0];

  const triggerNextId =
    trigger
      ? (
          outgoing.get(
            trigger.id
          ) ??
          []
        )[0]?.target
      : undefined;

  if (
    requestedInput &&
    !triggerNextId
  ) {
    return {
      code:
        "// The selected input node is not connected.",
      warnings: [
        "The selected input node has no outgoing connection.",
      ],
    };
  }

    if (
      pageNodes.length === 0
    ) {
      return {
        code:
          "// Add nodes to generate a runnable script.",
        warnings: [
          "This page has no nodes.",
        ],
      };
    }

    const roots =
      pageNodes.filter(
        node =>
          !isAutomationFlowInputNodeKind(
            node.data.kind
          ) &&
          (
            incoming.get(
              node.id
            ) ??
            []
          ).filter(
            edge => {
              const sourceKind =
                nodeById.get(
                  edge.source
                )?.data.kind;

              return (
                sourceKind ===
                  undefined ||
                !isAutomationFlowInputNodeKind(
                  sourceKind
                )
              );
            }
          ).length ===
          0
      );

    if (
      triggerNextId
    ) {
      const triggeredRoot =
        nodeById.get(
          triggerNextId
        );

      if (
        triggeredRoot
      ) {
        roots.splice(
          0,
          roots.length,
          triggeredRoot
        );
      }
    }

    if (
      roots.length === 0
    ) {
      return {
        code:
          "// The flow has no start node.",
        warnings: [
          "No start node found. Break the cycle or remove an incoming connection.",
        ],
      };
    }

    if (
      roots.length > 1
    ) {
      warnings.push(
        "Multiple start nodes found. The current linear generator follows only the first one."
      );
    }

    const statements:
      string[] = [];

    let functionGuards = 0;

    const visited =
      new Set<string>();

    let current:
      AutomationFlowNode |
      undefined =
      roots[0];

    while (current) {
      if (
        visited.has(
          current.id
        )
      ) {
        warnings.push(
          "A cycle was detected. Generation stopped before the loop."
        );
        break;
      }

      visited.add(
        current.id
      );

      if (current.data.kind === "sensorState" || current.data.kind === "turnoutState" || current.data.kind === "blockState" || current.data.kind === "signalStateFilter" || current.data.kind === "locoState") {
        // The linear preview uses the same Hub-only reads as the backend.
        const data = current.data;
        const motors = normalizeTurnoutCommands(data.turnoutCommands);
        let match = "false";
        if (data.kind === "sensorState") {
          const address = data.sensorAddress ?? 0;
          if (Number.isInteger(address) && address > 0 && address <= 65535)
            match = `__flowState('sensor', ${address}) === ${data.sensorState !== false}`;
        } else if (data.kind === "locoState") {
          const block = data.blockElementId ?? 0;
          const address = data.locoAddress ?? 0;
          const source = data.locoSource === "event" ? "payload?.locoAddress"
            : data.locoSource === "fixed" && Number.isInteger(address) ? String(address)
            : (data.locoSource === "block" || data.locoSource === "target") &&
              Number.isInteger(block) && block > 0 && block <= 65535
              ? `dcc.${data.locoSource === "block" ? "getBlock" : "getBlockTargetLoco"}(${block})` : null;
          const fn = data.functionNumber ?? -1;
          const binding = data.functionBindingId ?? 0;
          if (source && Number.isInteger(fn) && Number.isInteger(binding))
            match = `__flowLocoMatches(Number(${source} ?? 0), ${jsString(data.locoCondition ?? "")}, ${fn}, ${binding})`;
        } else if (data.kind === "signalStateFilter") {
          const id = data.signalElementId ?? 0;
          const address = data.accessoryAddress ?? 0;
          if (Number.isInteger(id) && Number.isInteger(address))
            match = `__flowSignalMatches(${id}, ${address}, ${jsString(data.signalState ?? "")})`;
        } else if (data.kind === "blockState") {
          const id = data.blockElementId ?? 0;
          const address = data.locoAddress ?? 0;
          if (Number.isInteger(id) && id > 0 && id <= 65535 && Number.isInteger(address))
            match = `__flowBlockMatches(${id}, ${jsString(data.blockCondition ?? "")}, ${address})`;
        } else if (data.turnoutElementId && Number.isInteger(data.turnoutElementId) &&
          motors.length === data.turnoutCommands?.length && motors[0] && motors.length <= 2) {
          match = `__flowTurnoutMatches(${data.turnoutElementId}, ${motors[0].address}, ${motors[0].closed}, ${motors[1]?.address ?? 0}, ${motors[1]?.closed ?? false})`;
        }
        statements.push("if (" + match + ") {");
        functionGuards += 1;
      } else if (current.data.kind === "function") {
        const body = String(current.data.functionCode ?? "return payload;");
        statements.push(
          "payload = await (async () => {\n" + body + "\n})();\n" +
          "if (payload !== null && payload !== undefined) {"
        );
        functionGuards += 1;
      } else if (
        current.data.kind ===
          "setSpeed" ||
        current.data.kind ===
          "waitForBlock" ||
        current.data.kind ===
          "horn"
      ) {
        warnings.push(
          `Node "${current.data.label}" requires SmartDispatcher context and was skipped.`
        );
      } else {
        const statement =
          generateStatement(
            current.data
          );

        if (statement) {
          statements.push(
            statement
          );
        }
      }

      const nextEdges =
        outgoing.get(
          current.id
        ) ??
        [];

      if (
        nextEdges.length ===
        0
      ) {
        break;
      }

      if (
        nextEdges.length >
        1
      ) {
        warnings.push(
          `Node ${current.id} has multiple outputs. The current linear generator follows only the first one.`
        );
      }

      current =
        nodeById.get(
          nextEdges[0]!.target
        );
    }

    for (let i = 0; i < functionGuards; i++) statements.push("}");

    const code =
      statements.length >
      0
        ? statements.join(
            "\n\n"
          )
        : "// No runnable statements on this page.";

    return {
      code:
        wrapWithTrigger(
          withPayload(
            code,
            trigger,
            warnings,
            options.inputPayload,
            runtimePayloadProvided
          ),
          trigger,
          pageId,
          options.testRun ===
            true
        ),
      warnings,
    };
}
