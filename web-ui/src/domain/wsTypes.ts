
import type {
  ClientWsPayloadMap,
} from "./clientWsCommands.js";

import type {
  AppSettings,
} from "./appSettings.js";

import type {
  BlockAutomationResponsePayload,
} from "./blockAutomation.js";

import type {
  ICommandCenter,
  Loco,
} from "./domainTypes.js";

import type {
  SerializedLayoutDto,
} from "./layout/layoutDto.js";

import type {
  LevelCrossingResponsePayload,
  LevelCrossingRuntimeStateDto,
} from "./levelCrossingLogic.js";

import type {
  RouteGraphResponseDto,
} from "./railway/routeGraphDto.js";

import type {
  ScriptDocumentDto,
  ScriptStateDto,
} from "./scriptTypes.js";

import type {
  SignalLogicDocumentDto,
  SignalLogicIntegrityReportDto,
  SignalLogicRuntimeStateDto,
  SignalLogicValidationIssue,
} from "./signalLogic.js";

import type {
  AddTrainTaskResult,
  LoadTrainTasksResult,
  TaskLifecycleEventPayload,
  TaskManagerActionResult,
  TaskManagerSnapshot,
  TaskRejectedPayload,
  TaskWaitingForLocoPayload,
} from "./task.js";

import type {
  FastClockSnapshot,
} from "./fastClock.js";

import type {
  ServerRuntimeStatsSnapshot,
} from "./serverRuntimeStats.js";

import type {
  RouteReservationChangedPayload,
  RouteReservationRejectedPayload,
  RouteReservationReleasedPayload,
  RouteReservationReleaseRejectedPayload,
} from "./routeReservation.js";

import type {
  AccessoryChangedPayload,
  BlockStateChangedPayload,
  RuntimePhysicalSnapshotPayload,
  LocoReservationChangedPayload,
  LocoStateChangedPayload,
  SensorChangedPayload,
  SensorSnapshotPayload,
  SignalAspectChangedPayload,
  TurnoutChangedPayload,
  VpinChangedPayload,
} from "./railwayRuntimeEvents.js";

import type {
  CommandCenterInfoPayload,
  CommandCenterLockChangedPayload,
  CommandRejectedPayload,
  DccExDirectCommandResponsePayload,
  DccExStatusPayload,
  RBusInfo,
  RBusSensorInfo,
  WsPowerInfoPayload,
  Z21AccessoryInfoPayload,
  Z21SerialNumberPayload,
  Z21SystemStatePayload,
  Z21TurnoutInfoPayload,
} from "./commandCenterTelemetry.js";

import type {
  RuntimeVariableChangedPayload,
  RuntimeVariableRejectedPayload,
  RuntimeVariablesSnapshotPayload,
} from "./runtimeVariables.js";

export type WsMessage<T = unknown> = {
  type: string;
  data?: T;
  uuid?: string | null;
};

export type ClientWsMessage<T = unknown> = {
  type: string;
  data?: T;
  uuid?: string;
};

export type {
  ClientWsPayloadMap,
};

export type ClientWsMessageType = keyof ClientWsPayloadMap;

export const CLIENT_WS_MESSAGE_TYPES = [
  "heartbeat",
  "broadcastPlayAudio",
  "broadcastStopAudio",
  "dispatcherCommand",
  "movementCommand",
  "movementAudioComplete",
  "trainTrackingCommand",
  "scriptCommand",
  "scriptAudioComplete",
  "flowCommand",
  "timetableCommand",
  "setTrackPower",
  "setProgrammingPower",
  "emergencyStop",
  "writeDccExDirectCommand",
  "setLoco",
  "getLoco",
  "setLocoFunction",
  "reserveLoco",
  "releaseLocoReservation",
  "setTurnout",
  "setSensor",
  "setBasicAccessory",
  "setVpin",
  "setSignalAspect",
  "setBlock",
  "setBlockClosure",
  "setBlockRemove",
  "setBlocksReset",
  "getBlocks",
  "getLayoutRuntimeSnapshot",
  "getRailComDebug",
  "setRailComSenseMode",
  "routeLock",
  "routeUnlock",
  "reserveRoute",
  "releaseRouteReservation",
  "clearAllRouteReservations",
  "getRouteReservations",
  "layoutCommand",
  "locosCommand",
  "scriptDocumentCommand",
  "commandCenterConfigCommand",
  "appSettingsCommand",
  "signalLogicCommand",
  "programmingCommand",
  "blockAutomationCommand",
  "levelCrossingCommand",
  "automationCommand",
  "taskManagerCommand",
  "fastClockCommand",
  "fileCommand",
  "runScript",
  "stopScript",
  "getScriptRuntimeState",
  "startTask",
  "startAllTasks",
  "finishTask",
  "abortTask",
  "pauseTask",
  "pauseAllTasks",
  "resumeTask",
  "finishAllTasks",
  "abortAllTasks",
  "setRuntimeVariable",
  "getRuntimeVariables",
  "setEditorEditMode",
  "getTaskRuntimeState",
] as const satisfies readonly ClientWsMessageType[];

export function isClientWsMessageType(value: unknown): value is ClientWsMessageType {
  return typeof value === "string" && (CLIENT_WS_MESSAGE_TYPES as readonly string[]).includes(value);
}

export type TypedClientWsMessage<TType extends ClientWsMessageType = ClientWsMessageType> = {
  [K in TType]: {
    type: K;
    data: ClientWsPayloadMap[K];
    uuid?: string;
  };
}[TType];

export type ClientWsMessageUnion = {
  [K in ClientWsMessageType]: TypedClientWsMessage<K>;
}[ClientWsMessageType];

export type SetLocoMessage = TypedClientWsMessage<"setLoco">;
export type SetLocoFunctionMessage = TypedClientWsMessage<"setLocoFunction">;
export type ReserveLocoMessage = TypedClientWsMessage<"reserveLoco">;
export type ReleaseLocoReservationMessage = TypedClientWsMessage<"releaseLocoReservation">;
export type SetTurnoutMessage = TypedClientWsMessage<"setTurnout">;
export type SetSensorMessage = TypedClientWsMessage<"setSensor">;
export type ReserveRouteMessage = TypedClientWsMessage<"reserveRoute">;
export type ClearAllRouteReservationsMessage = TypedClientWsMessage<"clearAllRouteReservations">;

export type TurnoutChangedMessage = {
  type: "turnoutChanged";
  data: TurnoutChangedPayload;
};

export type AccessoryChangedMessage = {
  type: "accessoryChanged";
  data: AccessoryChangedPayload;
};

export type SignalAspectChangedMessage = {
  type: "signalAspectChanged";
  data: SignalAspectChangedPayload;
};

export type CommandCenterInfo = {
  type: "commandCenterInfo";
  data: CommandCenterInfoPayload;
};

export type RouteReservationChangedMessage = {
  type: "routeReservationChanged";
  data: RouteReservationChangedPayload;
};

export type RouteReservationRejectedMessage = {
  type: "routeReservationRejected";
  data: RouteReservationRejectedPayload;
};

export type RouteReservationReleasedMessage = {
  type: "routeReservationReleased";
  data: RouteReservationReleasedPayload;
};

export type RouteReservationReleaseRejectedMessage = {
  type: "routeReservationReleaseRejected";
  data: RouteReservationReleaseRejectedPayload;
};

export type WsCommandResponseMeta = {
  requestId: string;
  action: string;
  ok: boolean;
  message?: string;
};

export type LayoutResponsePayload = WsCommandResponseMeta & {
  layout?: SerializedLayoutDto;
  routeGraph?: RouteGraphResponseDto;
};

export type LocosResponsePayload = WsCommandResponseMeta & {
  locos?: Loco[];
  count?: number;
};

export type ScriptDocumentResponsePayload = WsCommandResponseMeta & {
  document?: ScriptDocumentDto;
};

export type CommandCenterConfigResponsePayload = WsCommandResponseMeta & {
  config?: ICommandCenter | null;
};

export type AppSettingsResponsePayload = WsCommandResponseMeta & {
  settings?: AppSettings;
};

export type SignalLogicResponsePayload = WsCommandResponseMeta & {
  document?: SignalLogicDocumentDto;
  issues?: SignalLogicValidationIssue[];
  created?: boolean;
  state?: SignalLogicRuntimeStateDto;
  integrity?: SignalLogicIntegrityReportDto;
  deletedSignalAddresses?: number[];
};

export type ProgrammingResponsePayload = WsCommandResponseMeta & {
  serviceRead?: {
    cv: number;
    reason: "missingAck" | "noDecoder";
    attempts: number;
    responseMs: number;
    totalMs: number;
  };
  pomError?: "pending" | "unconfirmedWrite";
  raw?: string;
  value?: number;
  pomRead?: {
    reason: "busy" | "timeout";
    attempts: number;
    lastAck?: string | null;
    unmatchedSlot?: string | null;
  };
};

export type FastClockResponsePayload = WsCommandResponseMeta & {
  snapshot?: FastClockSnapshot;
  speed?: number;
};

export type FileResponsePayload = WsCommandResponseMeta & {
  fileName?: string;
  content?: string;
  data?: unknown;
};

export type TaskManagerResponsePayload = WsCommandResponseMeta & {
  snapshot?: TaskManagerSnapshot;
  addResult?: AddTrainTaskResult;
  actionResult?: TaskManagerActionResult;
  loadResult?: LoadTrainTasksResult;
};

export type DispatcherResponsePayload = {
  requestId: string;
  action: string;
  ok: boolean;
  message?: string | null;
  extra?: {
    lease?: unknown;
    leases?: unknown[];
    routes?: unknown[];
    blockingSensor?: number | null;
    blockingBlock?: number | null;
    turnoutConflicts?: unknown[];
    released?: number;
  } | null;
};

export type DispatcherChangedPayload = {
  leases: unknown[];
  routes: unknown[];
};

export type SafetyEmergencyExpectedBlock = {
  movementName: string;
  locoAddress: number;
  blockId: number;
  blockName: string;
  sensorAddress?: number | null;
  routeBlocks?: Array<{ blockId: number; blockName: string; sensorAddress: number | null }>;
};

export type SafetyEmergencyStopPayload = {
  code:
    | "unknown_occupancy"
    | "target_occupancy_mismatch"
    | string;
  reason: string;
  timestamp: number;
  blockId: number;
  blockName: string;
  sensorAddress: number;
  expectedLocoAddress: number | null;
  expectedBlocks: SafetyEmergencyExpectedBlock[];
  activeLocoAddresses: number[];
  movementNames: string[];
  emergencyStopActive: boolean;
};

export type MovementRuntimeStatePayload = {
  map?: SurveyMapReport | null;
  plannedLegs?: Array<{
    fromBlockId: number;
    toBlockId: number;
    turnoutStates: Array<{ address: number; closed: boolean }>;
  }>;
  pageId: string;
  movementName: string;
  status: "idle" | "running" | "stopping" | "error";
  startedAt: number | null;
  stoppedAt: number | null;
  locoAddress: number | null;
  direction: "forward" | "reverse" | null;
  desiredSpeed: number;
  moving: boolean;
  currentBlockId: number | null;
  targetBlockId: number | null;
  targetReferenceDirection?: "forward" | "reverse" | null;
  targetOrientationReversed?: boolean | null;
  currentResourceKey: string | null;
  activeRouteResourceKey: string | null;
  info: string | null;
  error: string | null;
};

export type TrainDriverStatePayload = {
  taskId: string;
  movementId: string;
  locoAddress: number;
  name: string;
  status: "created" | "running" | "waiting" | "paused" | "stopping" | "stopped" | "completed" | "aborted" | "error";
  info: string | null;
  error: string | null;
  createdAt: number;
};
export type TrainDriverResponsePayload = {
  requestId: string;
  action: string;
  ok: boolean;
  error?: string | null;
  state?: TrainDriverStatePayload | null;
  states?: TrainDriverStatePayload[];
};

export type SequentialMovementStatePayload = {
  eventProgress?: {
    trigger: import("./movementEvents").MovementEventAction["event"];
    kind: import("./movementEvents").MovementEventAction["kind"];
    function: number;
    name: string | null;
    seconds: number;
  } | null;
  sequenceId: string;
  /** Station shuttles have a distinct sequenceId per launch. */
  stationRouteId?: string | null;
  stationFrom?: string | null;
  stationTo?: string | null;
  currentBlockId?: number | null;
  targetBlockId?: number | null;
  repeat?: boolean;
  finishAfterCycle?: boolean;
  name: string;
  status: "running" | "waiting" | "finishing" | "completed" | "stopped" | "aborted" | "error";
  stepIndex: number;
  stepCount: number;
  locoAddress: number | null;
  info: string | null;
  error: string | null;
};

export type SurveyMapPath = {
  from: number; to: number; name: string; nodes: string[]; variant: string; forward: boolean;
  spans: { first: number; second: number; mm: number | null; previousMm: number | null }[];
};
export type SurveyMapReport = {
  token: string; layout: string; address: number; locoId: string; speedStep: number;
  forwardSpeed: number; reverseSpeed: number; paths: SurveyMapPath[]; excluded: number;
  done: number; turning: boolean; finished: boolean;
};

export type SurveySample = {
  speed: number;
  deviation: number | null;
  grade: "single" | "good" | "fair" | "outlier";
};

export type SurveySpeedProfile = {
  locoId: string;
  speedStep: number;
  forward: boolean;
  mean: number;
  samples: SurveySample[];
  distanceMm: number;
  measuredAt: string;
};

export type MovementResponsePayload = WsCommandResponseMeta & {
  extra?: {
    sensors?: Record<string, number>;
    markers?: Record<string, number>;
    map?: SurveyMapReport;
    maps?: SurveyMapReport[];
    profiles?: SurveySpeedProfile[];
    state?: MovementRuntimeStatePayload;
    states?: MovementRuntimeStatePayload[];
    count?: number;
  };
};

export type TimetableRunStatusPayload =
  | "launching"
  | "running"
  | "paused"
  | "error";

export type TimetableActiveRunPayload = {
  id: string;
  timetableEntryId: string;
  timetableActionId: string;
  targetType:
    | "script"
    | "movement"
    | "fromto";
  targetId: string;
  targetName: string;
  executionId: string | null;
  scheduledTime: string;
  scheduledMinuteOfDay: number;
  status:
    TimetableRunStatusPayload;
  message: string | null;
};

export type TimetableRuntimeStatePayload = {
  running: boolean;
  lastTriggeredAt: string | null;
  lastTriggeredTargetName: string | null;
  activeRuns:
    TimetableActiveRunPayload[];
};

export type TimetableResponsePayload = {
  requestId: string;
  action: string;
  ok: boolean;
  message?: string | null;
  state:
    TimetableRuntimeStatePayload;
};

export type AutomationScriptRuntimeStatePayload = {
  executionId: string;
  scriptId: string | null;
  name: string;
  type: string;
  status:
    | "idle"
    | "running"
    | "paused"
    | "error";
  startedAt: number | null;
  stoppedAt: number | null;
  info: string | null;
  error: string | null;
};

export type AutomationScriptLogPayload = {
  executionId: string;
  timestamp: number;
  message: string;
};

export type AutomationScriptResponsePayload = {
  requestId: string;
  action: string;
  ok: boolean;
  message?: string | null;
  extra?: {
    state?: AutomationScriptRuntimeStatePayload;
    states?: AutomationScriptRuntimeStatePayload[];
    count?: number;
    finishing?: boolean;
  } | null;
};

export type FlowRuntimePageStatePayload = {
  pageId: string;
  name: string;
  enabled: boolean;
  activeExecutions: number;
};

export type FlowRuntimeSnapshotPayload = {
  pages:
    FlowRuntimePageStatePayload[];
};

export type FlowRuntimeLogPayload = {
  pageId: string;
  timestamp: number;
  level:
    | "info"
    | "log"
    | "error";
  values: unknown[];
};

export type FlowResponsePayload = {
  requestId: string;
  action: string;
  ok: boolean;
  message?: string | null;
  extra?: {
    state?: FlowRuntimeSnapshotPayload;
    count?: number;
  } | null;
};

export type AutomationModuleStatePayload = {
  id: string;
  name: string;
  enabled: boolean;
};

export type AutomationRuntimeStatePayload = {
  running: boolean;
  tickMs: number;
  modules: AutomationModuleStatePayload[];
};

export type AutomationResponsePayload = WsCommandResponseMeta & {
  state?: AutomationRuntimeStatePayload;
};

export type ServerWsPayloadMap = {
  cityEconomy: import("./cityEconomy").CitySnapshot;
  "ws:welcome": { message: string };
  heartbeatAck: Record<string, never>;
  rawInfo: { raw: string };
  pikoPacket: { direction: "RX" | "TX" | "SYS"; remote: string; detail: string; raw: string };
  z21Packet: { direction: "RX" | "TX"; remote: string; detail: string; raw: string };
  railComStateChanged: {
    entries: Array<{
      sensorAddress: number;
      locomotiveAddress: number;
      lastSeenAt: number;
      source: string;
      orientationBit: boolean | null;
      orientationSource: "none" | "block" | "loco" | "long";
    }>;
    /** Detectors observed since the last RailCom state reset, including empty ones. */
    knownSensors: number[];
  };
  railComStateSnapshot: ServerWsPayloadMap["railComStateChanged"] & {
    senseMode: "off" | "block" | "loco";
    interrogationRequested: boolean;
    interrogationSent: boolean;
  };
  railComSenseModeChanged: { mode: "off" | "block" | "loco" };
  railComSenseModeResponse: {
    ok: boolean;
    mode: "off" | "block" | "loco";
    message: string;
  };
  ack: string;
  error: { message: string };
  commandRejected: CommandRejectedPayload;
  editorEditModeRejected: { reason: string; editingClients?: string[] };

  commandCenterInfo: CommandCenterInfoPayload;
  commandCenterLockChanged: CommandCenterLockChangedPayload;
  powerInfo: WsPowerInfoPayload;

  turnoutChanged: TurnoutChangedPayload;
  // Previous-session canvas position only, never physical turnout feedback.
  turnoutDisplayRestored: {
    address: number;
    closed: boolean;
    outputMode: "accessory" | "extended" | "vpin";
  };
  sensorChanged: SensorChangedPayload;
  sensorSnapshot: SensorSnapshotPayload;
  sensorSettings: { sensorOffDelayMs: number; turnoutCommandIntervalMs: number; turnoutSettlingTimeMs: number; saved?: boolean };
  runtimePhysicalSnapshot: RuntimePhysicalSnapshotPayload;
  accessoryChanged: AccessoryChangedPayload;
  vpinChanged: VpinChangedPayload;
  signalAspectChanged: SignalAspectChangedPayload;
  blockClosureResult: { blockId: number; closed: boolean; error?: string | null };
  blockStateChanged: BlockStateChangedPayload;
  locoState: LocoStateChangedPayload;
  locoCounterSnapshot: {
    items: Array<{
      address: number;
      totalKm: number;
      dailyKm: number;
      totalHours: number;
      dailyHours: number;
      speed: number;
      moving: boolean;
    }>;
  };
  locoReservationChanged: LocoReservationChangedPayload;

  routeReservationChanged: RouteReservationChangedPayload;
  routeReservationRejected: RouteReservationRejectedPayload;
  routeReservationReleased: RouteReservationReleasedPayload;
  routeReservationReleaseRejected: RouteReservationReleaseRejectedPayload;
  allRouteReservationsCleared: Record<string, never>;

  z21SystemState: Z21SystemStatePayload;
  z21TurnoutInfo: Z21TurnoutInfoPayload;
  z21AccessoryInfo: Z21AccessoryInfoPayload;
  z21SerialNumber: Z21SerialNumberPayload;
  dccExDirectCommandResponse: DccExDirectCommandResponsePayload;
  dccExStatus: DccExStatusPayload;
  rbusInfo: RBusInfo;
  rbusSensorChanged: RBusSensorInfo;

  scriptDocumentChanged: ScriptDocumentDto;
  scriptStateChanged: ScriptStateDto | null;
  scriptRejected: { reason: string };

  taskManagerSnapshotChanged: TaskManagerSnapshot;
  taskManagerResponse: TaskManagerResponsePayload;
  taskRejected: TaskRejectedPayload;
  taskWaitingForLoco: TaskWaitingForLocoPayload;
  taskCycleCompleted: TaskLifecycleEventPayload;
  taskCompleted: TaskLifecycleEventPayload;

  fastClockChanged: FastClockSnapshot;

  runtimeVariableChanged: RuntimeVariableChangedPayload;
  runtimeVariableRejected: RuntimeVariableRejectedPayload;
  runtimeVariablesSnapshot: RuntimeVariablesSnapshotPayload;

  serverRuntimeStatsChanged: ServerRuntimeStatsSnapshot;
  automationRuntimeStateChanged: AutomationRuntimeStatePayload;

  layoutResponse: LayoutResponsePayload;
  locosResponse: LocosResponsePayload;
  scriptDocumentResponse: ScriptDocumentResponsePayload;
  commandCenterConfigResponse: CommandCenterConfigResponsePayload;
  appSettingsResponse: AppSettingsResponsePayload;
  signalLogicResponse: SignalLogicResponsePayload;
  programmingResponse: ProgrammingResponsePayload;
  signalLogicStateChanged: SignalLogicRuntimeStateDto;
  blockAutomationResponse: BlockAutomationResponsePayload;
  levelCrossingResponse: LevelCrossingResponsePayload;
  levelCrossingStateChanged: LevelCrossingRuntimeStateDto;
  automationResponse: AutomationResponsePayload;
  fastClockResponse: FastClockResponsePayload;
  fileResponse: FileResponsePayload;

  dispatcherChanged: DispatcherChangedPayload;
  dispatcherResponse: DispatcherResponsePayload;

  playAudio: {
    requestId: string;
    fileName: string;
  };
  stopAudio: {
    fileName: string;
  };
  audioPlaybackStateChanged: {
    enabled: boolean;
  };
  movementStateChanged: MovementRuntimeStatePayload;
  sequentialMovementStateChanged: SequentialMovementStatePayload;
  movementSnapshot: { states: MovementRuntimeStatePayload[] };
  movementResponse: MovementResponsePayload;
  trainDriverStateChanged: TrainDriverStatePayload;
  trainDriverResponse: TrainDriverResponsePayload;
  trainTrackingResponse: {
    requestId: string;
    action: string;
    ok: boolean;
    message?: string | null;
    snapshot: unknown;
  };
  safetyEmergencyStop: SafetyEmergencyStopPayload;

  automationScriptStateChanged: AutomationScriptRuntimeStatePayload;
  automationScriptSnapshot: {
    states: AutomationScriptRuntimeStatePayload[];
    finishing: boolean;
  };
  automationScriptLog: AutomationScriptLogPayload;
  automationScriptResponse: AutomationScriptResponsePayload;

  flowStateChanged: FlowRuntimeSnapshotPayload;
  flowLog: FlowRuntimeLogPayload;
  hubNotification: {
    movementEvent?: boolean;
    locoAddress?: number;
    locoName?: string | null;
    movementName?: string | null;
    detail?: string;
    skippedBindings?: { bindingId: number; trigger: string; step: number }[] | null;
    title: string;
    message: string;
    level: "success" | "warning" | "error";
  };
  flowResponse: FlowResponsePayload;

  timetableStateChanged: TimetableRuntimeStatePayload;
  timetableResponse: TimetableResponsePayload;
  locoActionListStatus: unknown;
  blockActionListStatus: unknown;
};

export type ServerWsMessageType = keyof ServerWsPayloadMap;

export type TypedServerWsMessage<TType extends ServerWsMessageType = ServerWsMessageType> = {
  [K in TType]: {
    type: K;
    data: ServerWsPayloadMap[K];
    uuid?: string | null;
  };
}[TType];
