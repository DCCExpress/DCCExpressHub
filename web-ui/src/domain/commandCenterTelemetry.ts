/**
 * Szerver -> kliens power állapot payload.
 * Ez a WS contract része, nem azonos a belső CommandCenter PowerInfo típussal.
 */
export type WsPowerInfoPayload = {
  emergencyStop: boolean;
  trackVoltageOn: boolean;
  trackVoltageOff: boolean;
  shortCircuit: boolean;
  programmingModeActive: boolean;
};

export type Z21SystemStatePayload = {
  mainCurrentMa: number;
  progCurrentMa: number;
  filteredMainCurrentMa: number;
  temperatureC: number;
  supplyVoltageMv: number;
  vccVoltageMv: number;
  centralState: number;
  centralStateEx: number;
  reserved: number;
  capabilities: number;

  powerInfo: WsPowerInfoPayload;

  flags: {
    highTemperature: boolean;
    powerLost: boolean;
    shortCircuitExternal: boolean;
    shortCircuitInternal: boolean;
    rcn213: boolean;

    capDcc: boolean;
    capMm: boolean;
    capRailCom: boolean;
    capLocoCmds: boolean;
    capAccessoryCmds: boolean;
    capDetectorCmds: boolean;
    capNeedsUnlockCode: boolean;
  };
};

export type CommandCenterInfoPayload = {
  modelScale?: "H0" | "TT" | "N";
  alive: boolean;
  power?: boolean;
  type?: string;
  name?: string;
  transport?: "tcp" | "serial" | string;
  ip?: string;
  port?: number;
  serialPort?: string;
  baudRate?: number;
  connectionString?: string;
};

export type DccExStatusPayload = {
  yd7010?: { trackMv: number; supplyMv: number; currentMa: number; temperatureC: number } | null;
  commandCenterType?: string;
  commandCenterName?: string;
  commandCenterProfile?: string | null;
  version: string;
  hardware: string;
  trackVoltageOn: boolean;
  voltageMeasured: boolean;
  trackVoltageV: number | null;
  mainCurrentMa: number;
  progCurrentMa: number;
  uptimeMs: number;
  freeHeapBytes: number;
  cpuCores?: number;
  cpuFrequencyMhz?: number;
  cpuCore0Percent?: number;
  cpuCore1Percent?: number;
  chipTemperatureC?: number;
  arduinoCore?: number;
  networkCore?: number;
  wsClients?: number;
  wsCommandQueueLength?: number;
  droppedWsCommands?: number;
  droppedWsTelemetry?: number;
  droppedWsControl?: number;
  droppedWsLowMemory?: number;
  droppedWsRawLines?: number;
  minimumFreeHeapBytes?: number;
  largestFreeHeapBlockBytes?: number;
  resetReason?: string;

  // Native Windows backend connection state. Optional so the same contract
  // remains compatible with embedded firmware payloads.
  alive?: boolean;
  transport?: "tcp" | "serial" | string;
  host?: string;
  port?: number;
  serialPort?: string;
  baudRate?: number;
  emergencyStop?: boolean;
  linkUptimeMs?: number | null;
  z21?: {
    profile: string;
    broadcastFlags: string;
    udpUptimeMs: number;
    mainCurrentMa: number;
    progCurrentMa: number;
    filteredMainCurrentMa: number;
    temperatureC: number;
    supplyVoltageMv: number;
    trackVoltageMv: number;
    centralState: number;
    centralStateEx: number;
    capabilities: number;
    lastSystemStateAgeMs: number;
  } | null;

  locoNetStandard?: {
    rxFrames: number;
    txFrames: number;
    sensorReports: number;
    turnoutReports: number;
    powerReports: number;
    reportedTrackPowerOn: boolean | null;
    lastRxAgeMs: number;
    lastPowerReportAgeMs: number;
    trackCurrentMa: number | null;
    trackVoltageV: number | null;
    temperatureC: number | null;
  } | null;

  locoNetSerial?: {
    port: string;
    baudRate: number;
    linkUptimeMs: number;
    rxPackets: number;
    txPackets: number;
  } | null;

  locoNet?: {
    lbServerEnabled: boolean;
    lbServerConnected: boolean;
    host: string;
    lbServerPort: number;
    lbServerUptimeMs: number;
    lastLbServerRxAgeMs: number;
    lbServerLinesObserved: number;
    lbServerVersion: string;
    binaryFeedbackEnabled: boolean;
    binaryPort: number;
    sensorFeedbackCount: number;
    lastSensorAddress: number;
    lastSensorOn: boolean | null;
    lastSensorFeedbackAgeMs: number;
    lastInterrogateAgeMs: number;
    interrogateEnabled: boolean;
  } | null;
};

export type CommandCenterLockChangedPayload = {
  locked: boolean;
  lockOwner: string | null;
  reason?: "route" | "task-route" | null;
};

export type CommandRejectedPayload = {
  reason: string;
  lockOwner: string | null;
};

export type DccExDirectCommandResponsePayload = {
  response: string;
};

export type RBusInfo = {
  group: number;
  bytes: number[];
};

export type RBusSensorInfo = {
  address: number;
  moduleAddress: number;
  input: number;
  on: boolean;
  group: number;
  byteIndex: number;
  bitIndex: number;
};

export type Z21SerialNumberPayload = {
  serialNumber: number;
};

export type Z21TurnoutInfoPayload = {
  address: number;
  closed: boolean;
  valid: boolean;
  state: string;
  source?: string;
  rawState?: number;
  functionAddress?: number;
};

export type Z21AccessoryInfoPayload = {
  address: number;
  active: boolean;
};

export function stationVolts(mv: number, language: string) {
  return (mv / 1000).toLocaleString(language, {
    minimumFractionDigits: 1, maximumFractionDigits: 2,
  }) + " V";
}
