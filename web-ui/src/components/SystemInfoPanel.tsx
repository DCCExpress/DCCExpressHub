import { stationVolts } from "@/domain/commandCenterTelemetry";
import { useTranslation } from "react-i18next";
import { useCommandCenter } from "@/context/CommandCenterContext";
import i18next from "i18next";
import {
  Badge,
  Card,
  Group,
  Stack,
  Text,
} from "@mantine/core";

import type {
  DccExStatusPayload,
} from "@domain/types";

import type {
  WsConnectionStatus,
} from "@/services/wsClient";

export type SystemFlashInfo = {
  total: number;
  used: number;
  free: number;
  totalBytes?: number;
  usedBytes?: number;
  freeBytes?: number;
  flashChipBytes?: number;
  firmwareBytes?: number;
  firmwarePartitionBytes?: number;
  otaPartitionBytes?: number;
  systemReservedBytes?: number;
};

type DccTrackTelemetry = {
  letter: string;
  mode: string;
  currentMa: number | null;
  tripMa: number | null;
  overload?: boolean;
};

type HubTelemetry = {
  uptimeMs?: number;
  chipModel?: string;
  chipRevision?: number;
  cpuCores?: number;
  cpuFrequencyMhz?: number;
  cpuCore0Percent?: number;
  cpuCore1Percent?: number;
  chipTemperatureC?: number;
  heapSizeBytes?: number;
  freeHeapBytes?: number;
  minimumFreeHeapBytes?: number;
  runtimeMinimumFreeHeapBytes?: number;
  largestFreeHeapBlockBytes?: number;
  internalFreeHeapBytes?: number;
  minimumInternalFreeHeapBytes?: number;
  runtimeMinimumInternalFreeHeapBytes?: number;
  largestInternalFreeHeapBlockBytes?: number;
  psramSizeBytes?: number;
  freePsramBytes?: number;
  minimumFreePsramBytes?: number;
  runtimeMinimumFreePsramBytes?: number;
  largestFreePsramBlockBytes?: number;
  hostname?: string;
  wifiIp?: string;
  wifiRssiDbm?: number;
  wifiSsid?: string;
  wifiMac?: string;
  wifiChannel?: number;
  wsClients?: number;
  runtimeAccessories?: number;
  runtimeSensors?: number;
  flashChipBytes?: number;
  sketchBytes?: number;
  freeSketchBytes?: number;
  sdkVersion?: string;
  resetReason?: string;
};

type ExtendedDccExStatus = DccExStatusPayload & {
  processor?: string;
  build?: string;
  transport?: "tcp" | "serial" | string;
  host?: string;
  port?: number;
  serialPort?: string;
  baudRate?: number;
  alive?: boolean;
  maxLocos?: number;
  tracks?: DccTrackTelemetry[];
  currentUpdatedAtMs?: number;
  linkUptimeMs?: number | null;
  hub?: HubTelemetry;
};

type SystemInfoPanelProps = {
  status: DccExStatusPayload | null;
  wsStatus: WsConnectionStatus;
  flashInfo: SystemFlashInfo | null;
  version: string;
  /** Keep the command-center card visible without mounting the Hub Info card. */
  showHubInfo?: boolean;
};

type TemperatureLevel = {
  label: string;
  color: "green" | "yellow" | "orange" | "red";
};

function getTemperatureLevel(
  temperatureC: number,
): TemperatureLevel {
  if (temperatureC > 85) {
    return {
      label: i18next.t("ui.critical"),
      color: "red",
    };
  }

  if (temperatureC >= 75) {
    return {
      label: i18next.t("ui.warning"),
      color: "orange",
    };
  }

  if (temperatureC >= 65) {
    return {
      label: i18next.t("ui.warm"),
      color: "yellow",
    };
  }

  return {
    label: i18next.t("ui.normal"),
    color: "green",
  };
}

function formatBytes(
  bytes: number | null | undefined,
): string {
  if (
    bytes === null ||
    bytes === undefined ||
    !Number.isFinite(bytes) ||
    bytes < 0
  ) {
    return "—";
  }

  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  return `${Math.round(bytes / 1024)} KB`;
}

function formatUptime(
  uptimeMs: number | null | undefined,
): string {
  if (
    uptimeMs === null ||
    uptimeMs === undefined ||
    !Number.isFinite(uptimeMs)
  ) {
    return "—";
  }

  const totalSeconds =
    Math.max(
      0,
      Math.floor(uptimeMs / 1000),
    );

  const days =
    Math.floor(totalSeconds / 86400);

  const hours =
    Math.floor(
      (totalSeconds % 86400) / 3600,
    );

  const minutes =
    Math.floor(
      (totalSeconds % 3600) / 60,
    );

  const seconds =
    totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }

  return `${hours}h ${minutes}m ${seconds}s`;
}

function formatAge(
  ageMs: number | null | undefined,
): string {
  if (
    ageMs === null ||
    ageMs === undefined ||
    !Number.isFinite(ageMs) ||
    ageMs < 0
  ) {
    return "—";
  }

  const seconds =
    Math.max(
      0,
      Math.floor(ageMs / 1000),
    );

  if (seconds < 2) {
    return i18next.t("ui.justNow");
  }

  if (seconds < 60) {
    return i18next.t(
      "ui.secondsAgo",
      { value1: seconds },
    );
  }

  const minutes =
    Math.floor(seconds / 60);

  if (minutes < 60) {
    return i18next.t(
      "ui.minutesAgo",
      { value1: minutes },
    );
  }

  const hours =
    Math.floor(minutes / 60);

  return i18next.t(
    "ui.hoursAgo",
    { value1: hours },
  );
}

function InfoRow({
  label,
  value,
  color = "blue",
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <Group
      justify="space-between"
      gap="xs"
      wrap="nowrap"
    >
      <Text size="sm" c="dimmed">
        {label}
      </Text>

      <Badge
        size="lg"
        variant="light"
        color={color}
        maw="65%"
      >
        {value}
      </Badge>
    </Group>
  );
}

function currentColor(
  currentMa: number | null,
  tripMa: number | null,
  overload = false,
): string {
  if (overload) {
    return "red";
  }

  if (
    currentMa === null ||
    tripMa === null ||
    tripMa <= 0
  ) {
    return "orange";
  }

  const percent =
    currentMa / tripMa;

  if (percent >= 0.9) {
    return "red";
  }

  if (percent >= 0.7) {
    return "orange";
  }

  return "teal";
}

function currentValue(
  track: DccTrackTelemetry,
): string {
  if (track.overload) {
    return "OVERLOAD";
  }

  const current =
    track.currentMa === null
      ? "—"
      : `${track.currentMa} mA`;

  if (
    track.tripMa === null ||
    track.tripMa <= 0
  ) {
    return current;
  }

  return `${current} / ${track.tripMa} mA`;
}

function wifiRssiColor(
  value: number | undefined,
): string {
  if (value === undefined) {
    return "gray";
  }

  if (value >= -60) {
    return "green";
  }

  if (value >= -72) {
    return "yellow";
  }

  return "red";
}

export default function SystemInfoPanel({
  status,
  wsStatus,
  flashInfo,
  version,
  showHubInfo = true,
}: SystemInfoPanelProps) {
  useTranslation();
  const commandCenter =
    useCommandCenter();

  const telemetry =
    status as ExtendedDccExStatus | null;

  const hub =
    telemetry?.hub;

  // CommandCenterContext is the UI's authoritative live connection state.
  // dccExStatus is periodic telemetry and can briefly lag behind a real Z21
  // connection transition, so use it only as a compatibility fallback.
  const dccAlive =
    wsStatus === "connected" &&
    (
      commandCenter.alive ||
      Boolean(telemetry?.alive)
    );

  const z21 =
    telemetry?.z21 ?? null;

  const locoNet =
    telemetry?.locoNet ?? null;

  const locoNetSerial =
    telemetry?.locoNetSerial ?? null;

  const locoNetStandard =
    dccAlive ? (telemetry?.locoNetStandard ?? null) : null;

  // Prefer the live commandCenterInfo protocol; periodic dccExStatus can
  // arrive later. Do not assume every non-Z21 station is DCC-EX.
  const protocolType = (
    commandCenter.type ||
    telemetry?.commandCenterType ||
    ""
  ).trim().toLowerCase();

  const transport = (
    telemetry?.transport ||
    (protocolType === "loconet-serial" || protocolType === "dcc-ex-serial"
      ? "serial"
      : protocolType === "loconet" || protocolType === "dcc-ex-tcp"
        ? "tcp"
        : protocolType === "z21"
          ? "udp"
          : "")
  ).toLowerCase();

  const isDccEx =
    protocolType === "dcc-ex" ||
    protocolType.startsWith("dcc-ex-");
  const isLocoNetSerial =
    protocolType === "loconet-serial" ||
    (protocolType === "loconet" && (transport === "serial" || transport === "loconet-serial"));
  const isLocoNetTcp =
    protocolType === "loconet-tcp" ||
    (protocolType === "loconet" && !isLocoNetSerial);
  const isLocoNet = isLocoNetSerial || isLocoNetTcp;
  const isZ21 = protocolType === "z21" || protocolType === "yamorc7010" ||
    (!protocolType && z21 !== null);

  const isYaMoRc =
    isZ21 &&
    (telemetry?.commandCenterProfile === "yamorc7010" ||
     z21?.profile === "yamorc7010");

  const profile = telemetry?.commandCenterProfile ?? z21?.profile;
  const ydLan = isLocoNetTcp && (profile === "yd7010" || !!telemetry?.yd7010);
  const ydUsb = isLocoNetSerial && profile === "yd7010-serial";
  const meters = dccAlive && ydLan ? telemetry?.yd7010 : null;

  const commandCenterTitle =
    ydLan || ydUsb || isYaMoRc ? "YaMoRC YD7010"
    : isZ21 && profile === "z21-white" ? "Roco z21 White"
    : isZ21 && profile === "z21" ? "Roco Z21"
    : isLocoNetSerial ? "LocoNet Serial"
    : isLocoNetTcp ? "LocoNet TCP"
    : isZ21 ? "Z21"
    : isDccEx ? (transport === "serial" ? "DCC-EX Serial" : "DCC-EX TCP")
    : commandCenter.name || telemetry?.commandCenterName || "—";

  const targetSerialPort =
    telemetry?.serialPort || commandCenter.serialPort;
  const targetHost =
    telemetry?.host || commandCenter.ip;
  const targetPort =
    telemetry?.port || commandCenter.port;

  const target =
    (isLocoNetSerial || transport === "serial")
      ? targetSerialPort
        ? `${targetSerialPort} @ ${telemetry?.baudRate || 115200} baud`
        : commandCenter.connectionString || "—"
      : targetHost
        ? `${targetHost}:${targetPort ?? (isZ21 ? 21105 : isLocoNetTcp ? 1234 : 2560)}${isZ21 ? " / UDP" : ""}`
        : commandCenter.connectionString || "—";

  const commandVersion = telemetry?.version
    ? isDccEx ? `V-${telemetry.version}` : telemetry.version
    : "—";

  const z21StateAvailable =
    z21 !== null &&
    z21.lastSystemStateAgeMs >= 0;

  const commandStationTemperatureLevel =
    z21StateAvailable
      ? getTemperatureLevel(
          z21.temperatureC,
        )
      : null;

  const tracks =
    telemetry?.tracks ?? [];

  const anyTrackOverload =
    tracks.some(track => Boolean(track.overload));

  const totalTrackCurrentMa =
    tracks.reduce(
      (sum, track) =>
        sum +
        (track.currentMa ?? 0),
      0,
    );

  const temperature =
    hub?.chipTemperatureC;

  const temperatureLevel =
    temperature !== undefined
      ? getTemperatureLevel(temperature)
      : null;

  const heapTotal =
    hub?.heapSizeBytes;

  const heapFree =
    hub?.freeHeapBytes;

  const heapUsedPercent =
    heapTotal &&
    heapFree !== undefined &&
    heapTotal > 0
      ? Math.round(
          ((heapTotal - heapFree) /
            heapTotal) *
            100,
        )
      : null;

  const dataTotal =
    flashInfo?.totalBytes ??
    (flashInfo
      ? flashInfo.total * 1024
      : 0);

  const dataUsed =
    flashInfo?.usedBytes ??
    (flashInfo
      ? flashInfo.used * 1024
      : 0);

  const dataFree =
    flashInfo?.freeBytes ??
    (flashInfo
      ? flashInfo.free * 1024
      : 0);

  const dataUsedPercent =
    dataTotal > 0
      ? Math.round(
          (dataUsed / dataTotal) * 100,
        )
      : null;

  return (
    <Stack gap="sm">
        <Card withBorder p="sm" bg="var(--mantine-color-body)">
          <Stack gap="xs">
            <Group justify="space-between">
              <Text fw={700}>
                {commandCenterTitle}
              </Text>

              <Badge
                color={dccAlive ? "green" : "red"}
                variant={dccAlive ? "light" : "filled"}
              >
                {dccAlive ? i18next.t("ui.online") : i18next.t("ui.offline")}
              </Badge>
            </Group>

            <InfoRow
              label={i18next.t("ui.target")}
              value={target}
              color="cyan"
            />

            {(isDccEx || isZ21 || (telemetry?.version && telemetry.version.length > 0)) && (
              <InfoRow
                label={
                  isDccEx
                    ? i18next.t("ui.dccExVersion")
                    : isYaMoRc
                      ? i18next.t("ui.z21InterfaceFirmware")
                      : i18next.t("ui.firmware")
                }
                value={commandVersion}
                color="violet"
              />
            )}

            {isLocoNet ? (
              <>
                <InfoRow
                  label={i18next.t("ui.protocol")}
                  value="LocoNet"
                  color="indigo"
                />
                <InfoRow
                  label={i18next.t("ui.interface")}
                  value={isLocoNetSerial ? "Serial" : "TCP"}
                  color="cyan"
                />
              </>
            ) : (
              <>
                <InfoRow
                  label={isZ21 ? i18next.t("ui.protocol") : i18next.t("ui.processor")}
                  value={telemetry?.processor || "—"}
                  color="indigo"
                />
                <InfoRow
                  label={isZ21 ? i18next.t("ui.hardware") : i18next.t("ui.motorDriver")}
                  value={telemetry?.hardware || "—"}
                  color="cyan"
                />
              </>
            )}

            {isDccEx && (
              <>
                <InfoRow
                  label={i18next.t("ui.build")}
                  value={telemetry?.build || "—"}
                  color="gray"
                />

                <InfoRow
                  label={i18next.t("ui.maxLocoSlots")}
                  value={
                    telemetry?.maxLocos
                      ? String(telemetry.maxLocos)
                      : "—"
                  }
                  color="blue"
                />
              </>
            )}

            <InfoRow
              label={i18next.t("ui.trackPower")}
              value={
                telemetry?.trackVoltageOn
                  ? "ON"
                  : "OFF"
              }
              color={
                telemetry?.trackVoltageOn
                  ? "green"
                  : "red"
              }
            />

            {isZ21 && (
              <InfoRow
                label={i18next.t("ui.emergencyStop")}
                value={
                  telemetry?.emergencyStop
                    ? "ACTIVE"
                    : "CLEAR"
                }
                color={
                  telemetry?.emergencyStop
                    ? "red"
                    : "green"
                }
              />
            )}

            {tracks.length > 0 && (
              <InfoRow
                label={i18next.t("ui.totalTrackCurrent")}
                value={
                  anyTrackOverload
                    ? "OVERLOAD"
                    : `${totalTrackCurrentMa} mA`
                }
                color={
                  anyTrackOverload
                    ? "red"
                    : "orange"
                }
              />
            )}

            {tracks.map(track => (
              <InfoRow
                key={track.letter}
                label={i18next.t("ui.track", { value1: track.letter, value2: track.mode })}
                value={currentValue(track)}
                color={currentColor(
                  track.currentMa,
                  track.tripMa,
                  track.overload,
                )}
              />
            ))}

            {tracks.length === 0 && (isDccEx || isZ21) && (
              <Text size="xs" c="dimmed">
                {isZ21
                  ? i18next.t("ui.waitingForZ21SystemState")
                  : i18next.t("ui.waitingForDccExTrackmanagerCurrentTelemetry")}
              </Text>
            )}

            {isZ21 && z21 && (
              <>
                <InfoRow
                  label={i18next.t("ui.filteredMainCurrent")}
                  value={
                    z21StateAvailable
                      ? `${z21.filteredMainCurrentMa} mA`
                      : "—"
                  }
                  color="teal"
                />

                <InfoRow
                  label={i18next.t("ui.trackVoltage")}
                  value={
                    z21StateAvailable
                      ? `${(z21.trackVoltageMv / 1000).toFixed(2)} V`
                      : "—"
                  }
                  color="blue"
                />

                <InfoRow
                  label={i18next.t("ui.supplyVoltage")}
                  value={
                    z21StateAvailable
                      ? `${(z21.supplyVoltageMv / 1000).toFixed(2)} V`
                      : "—"
                  }
                  color="blue"
                />

                <InfoRow
                  label={i18next.t("ui.commandStationTemperature")}
                  value={
                    z21StateAvailable
                      ? `${z21.temperatureC} °C`
                      : "—"
                  }
                  color={
                    commandStationTemperatureLevel?.color ??
                    "gray"
                  }
                />

                <InfoRow
                  label={i18next.t("ui.z21CentralState")}
                  value={
                    z21StateAvailable
                      ? `0x${z21.centralState.toString(16).padStart(2, "0").toUpperCase()} · EX 0x${z21.centralStateEx.toString(16).padStart(2, "0").toUpperCase()}`
                      : "—"
                  }
                  color="gray"
                />

                <InfoRow
                  label={i18next.t("ui.z21Capabilities")}
                  value={
                    z21StateAvailable
                      ? `0x${z21.capabilities.toString(16).padStart(2, "0").toUpperCase()}`
                      : "—"
                  }
                  color="gray"
                />

                <InfoRow
                  label={i18next.t("ui.z21BroadcastFlags")}
                  value={z21.broadcastFlags}
                  color="indigo"
                />

                <InfoRow
                  label={i18next.t("ui.z21UdpUptime")}
                  value={formatUptime(
                    z21.udpUptimeMs,
                  )}
                  color="teal"
                />

                <InfoRow
                  label={i18next.t("ui.lastSystemState")}
                  value={formatAge(
                    z21.lastSystemStateAgeMs,
                  )}
                  color="cyan"
                />

                {!isYaMoRc && (
                  <InfoRow
                    label={i18next.t("ui.feedback")}
                    value={i18next.t("ui.z21FeedbackSource")}
                    color="blue"
                  />
                )}

                <Text size="xs" c="dimmed">
                  {i18next.t("ui.z21TelemetryBroadcastHint")}
                </Text>
              </>
            )}

            {isLocoNet && (
              <>
                {ydLan && (
                  <InfoRow label={i18next.t("ui.stationTelemetry")} value="Z21 · UDP 21105" color="indigo" />
                )}
                {meters ? (
                  <>
                    <InfoRow label={i18next.t("ui.totalTrackCurrent")} value={`${meters.currentMa} mA`} color="orange" />
                    <InfoRow label={i18next.t("ui.trackVoltage")} value={stationVolts(meters.trackMv, i18next.language)} color="cyan" />
                    <InfoRow label={i18next.t("ui.supplyVoltage")} value={stationVolts(meters.supplyMv, i18next.language)} color="cyan" />
                    <InfoRow label={i18next.t("ui.commandStationTemperature")} value={`${meters.temperatureC} °C`} color={getTemperatureLevel(meters.temperatureC).color} />
                  </>
                ) : ydLan ? (
                  <Text size="xs" c="dimmed">{i18next.t("ui.stationTelemetryMissing")}</Text>
                ) : (
                  <>
                    {locoNetStandard?.trackCurrentMa != null && (
                      <InfoRow label={i18next.t("ui.locoNetTrackCurrent")} value={`${locoNetStandard.trackCurrentMa} mA`} color="orange" />
                    )}
                    {locoNetStandard?.trackVoltageV != null && (
                      <InfoRow label={i18next.t("ui.locoNetTrackVoltage")} value={stationVolts(locoNetStandard.trackVoltageV * 1000, i18next.language)} color="cyan" />
                    )}
                    {locoNetStandard?.temperatureC != null && (
                      <InfoRow label={i18next.t("ui.locoNetTemperature")} value={`${locoNetStandard.temperatureC} °C`} color="orange" />
                    )}
                  </>
                )}
                <InfoRow
                  label={i18next.t("ui.locoNetReportedPower")}
                  value={locoNetStandard?.reportedTrackPowerOn === true
                    ? "ON"
                    : locoNetStandard?.reportedTrackPowerOn === false
                      ? "OFF" : "NA"}
                  color="teal"
                />
                {isLocoNetSerial && (
                  <InfoRow
                    label={i18next.t("ui.serialLinkUptime")}
                    value={locoNetSerial && locoNetSerial.linkUptimeMs >= 0
                      ? formatUptime(locoNetSerial.linkUptimeMs)
                      : "NA"}
                    color="teal"
                  />
                )}
                <InfoRow
                  label={i18next.t("ui.locoNetRxFrames")}
                  value={locoNetStandard ? String(locoNetStandard.rxFrames) : "NA"}
                  color="cyan"
                />
                <InfoRow
                  label={i18next.t("ui.locoNetTxFrames")}
                  value={locoNetStandard ? String(locoNetStandard.txFrames) : "NA"}
                  color="cyan"
                />
                <InfoRow
                  label={i18next.t("ui.locoNetSensorReports")}
                  value={locoNetStandard ? String(locoNetStandard.sensorReports) : "NA"}
                  color="cyan"
                />
                <InfoRow
                  label={i18next.t("ui.locoNetTurnoutReports")}
                  value={locoNetStandard ? String(locoNetStandard.turnoutReports) : "NA"}
                  color="cyan"
                />
                <InfoRow
                  label={i18next.t("ui.locoNetLastRx")}
                  value={locoNetStandard && locoNetStandard.lastRxAgeMs >= 0
                    ? formatAge(locoNetStandard.lastRxAgeMs)
                    : "NA"}
                  color="teal"
                />
                {ydUsb && <Text size="xs" c="dimmed">{i18next.t("ui.stationTelemetryUsb")}</Text>}
              </>
            )}

            {isDccEx && (
              <>
                {transport === "tcp" && (
                  <InfoRow
                    label={i18next.t("ui.tcpLinkUptime")}
                    value={formatUptime(telemetry?.linkUptimeMs)}
                    color="teal"
                  />
                )}
                <Text size="xs" c="dimmed">
                  {i18next.t("ui.trackCurrentIsRequestedFromDccExEvery1000Ms")}
                </Text>
              </>
            )}
          </Stack>
        </Card>

        {isYaMoRc && locoNet && (
          <Card withBorder p="sm" bg="var(--mantine-color-body)">
            <Stack gap="xs">
              <Group justify="space-between">
                <Text fw={700}>
                  LocoNet / S88
                </Text>

                <Badge
                  color={
                    locoNet.lbServerConnected
                      ? "green"
                      : "red"
                  }
                  variant={
                    locoNet.lbServerConnected
                      ? "light"
                      : "filled"
                  }
                >
                  {locoNet.lbServerConnected
                    ? i18next.t("ui.online")
                    : i18next.t("ui.offline")}
                </Badge>
              </Group>

              <InfoRow
                label={i18next.t("ui.lbServer")}
                value={
                  `${locoNet.host || "—"}:${locoNet.lbServerPort} / TCP`
                }
                color={
                  locoNet.lbServerConnected
                    ? "green"
                    : "red"
                }
              />

              <InfoRow
                label={i18next.t("ui.lbServerVersion")}
                value={locoNet.lbServerVersion || "—"}
                color="violet"
              />

              <InfoRow
                label={i18next.t("ui.lbServerUptime")}
                value={formatUptime(
                  locoNet.lbServerUptimeMs,
                )}
                color="teal"
              />

              <InfoRow
                label={i18next.t("ui.lbServerRx")}
                value={
                  `${locoNet.lbServerLinesObserved} · ${formatAge(locoNet.lastLbServerRxAgeMs)}`
                }
                color="cyan"
              />

              <InfoRow
                label={i18next.t("ui.s88FeedbackSource")}
                value="LBServer · OPC_INPUT_REP"
                color="blue"
              />

              <InfoRow
                label={i18next.t("ui.s88FeedbackReports")}
                value={String(
                  locoNet.sensorFeedbackCount,
                )}
                color={
                  locoNet.sensorFeedbackCount > 0
                    ? "green"
                    : "yellow"
                }
              />

              <InfoRow
                label={i18next.t("ui.lastS88Feedback")}
                value={
                  locoNet.sensorFeedbackCount > 0 &&
                  locoNet.lastSensorAddress > 0
                    ? `#${locoNet.lastSensorAddress} ${locoNet.lastSensorOn ? "ON" : "OFF"} · ${formatAge(locoNet.lastSensorFeedbackAgeMs)}`
                    : "—"
                }
                color={
                  locoNet.sensorFeedbackCount > 0
                    ? "green"
                    : "yellow"
                }
              />

              <InfoRow
                label={i18next.t("ui.sensorInterrogation")}
                value={
                  locoNet.interrogateEnabled
                    ? `${i18next.t("ui.enabled")} · ${formatAge(locoNet.lastInterrogateAgeMs)}`
                    : i18next.t("ui.disabled")
                }
                color={
                  locoNet.interrogateEnabled
                    ? "green"
                    : "red"
                }
              />

              <Text size="xs" c="dimmed">
                {i18next.t("ui.yamorcS88DiagnosticHint")}
              </Text>
            </Stack>
          </Card>
        )}

        {showHubInfo && (
        <Card withBorder p="sm" bg="var(--mantine-color-body)">
          <Stack gap="xs">
            <Group justify="space-between">
              <Text fw={700}>
                DCCExpressHub
              </Text>

              <Badge
                color={
                  wsStatus === "connected"
                    ? "green"
                    : "red"
                }
                variant="light"
              >
                {wsStatus === "connected"
                  ? i18next.t("ui.wsOnline")
                  : `WS ${wsStatus.toUpperCase()}`}
              </Badge>
            </Group>

            <InfoRow
              label={i18next.t("ui.hubVersion")}
              value={`v${version}`}
              color="violet"
            />

            <InfoRow
              label={i18next.t("ui.hostname")}
              value={hub?.hostname || "—"}
              color="gray"
            />

            <InfoRow
              label={i18next.t("ui.hubIp")}
              value={hub?.wifiIp || "—"}
              color="cyan"
            />

            <InfoRow
              label="Wi-Fi"
              value={
                hub?.wifiSsid
                  ? `${hub.wifiSsid} · ${hub.wifiRssiDbm ?? "—"} dBm · ch ${hub.wifiChannel ?? "—"}`
                  : "—"
              }
              color={wifiRssiColor(
                hub?.wifiRssiDbm,
              )}
            />

            <InfoRow
              label="Wi-Fi MAC"
              value={hub?.wifiMac || "—"}
              color="gray"
            />

            <InfoRow
              label={i18next.t("ui.processor")}
              value={
                hub?.chipModel
                  ? `${hub.chipModel} rev ${hub.chipRevision ?? "—"}`
                  : "—"
              }
              color="violet"
            />

            <InfoRow
              label="CPU"
              value={
                hub?.cpuCores !== undefined
                  ? `${hub.cpuCores} cores · ${hub.cpuFrequencyMhz ?? "—"} MHz`
                  : "—"
              }
              color="violet"
            />

            <InfoRow
              label={i18next.t("ui.cpuCore0")}
              value={
                hub?.cpuCore0Percent !== undefined
                  ? `${hub.cpuCore0Percent}%`
                  : "—"
              }
              color={
                (hub?.cpuCore0Percent ?? 0) >= 85
                  ? "red"
                  : "cyan"
              }
            />

            <InfoRow
              label={i18next.t("ui.cpuCore1")}
              value={
                hub?.cpuCore1Percent !== undefined
                  ? `${hub.cpuCore1Percent}%`
                  : "—"
              }
              color={
                (hub?.cpuCore1Percent ?? 0) >= 85
                  ? "red"
                  : "teal"
              }
            />

            <InfoRow
              label={i18next.t("ui.chipTemperature")}
              value={
                temperature !== undefined &&
                temperatureLevel
                  ? `${temperature.toFixed(1)} °C · ${temperatureLevel.label}`
                  : "—"
              }
              color={
                temperatureLevel?.color ??
                "gray"
              }
            />

            <InfoRow
              label={i18next.t("ui.uptime")}
              value={formatUptime(
                hub?.uptimeMs,
              )}
              color="teal"
            />

            <InfoRow
              label={i18next.t("ui.heapFreeTotal")}
              value={
                heapTotal !== undefined
                  ? `${formatBytes(heapFree)} / ${formatBytes(heapTotal)}${
                      heapUsedPercent !== null
                        ? ` · ${heapUsedPercent}% used`
                        : ""
                    }`
                  : "—"
              }
              color={
                (heapFree ?? 999999) < 40000
                  ? "red"
                  : "blue"
              }
            />

            <InfoRow
              label={i18next.t("ui.minimumFreeHeap")}
              value={formatBytes(
                hub?.minimumFreeHeapBytes,
              )}
              color={
                (hub?.minimumFreeHeapBytes ??
                  999999) < 40000
                  ? "red"
                  : "blue"
              }
            />

            <InfoRow
              label={i18next.t("ui.runtimeMinimumFreeHeap")}
              value={formatBytes(
                hub?.runtimeMinimumFreeHeapBytes,
              )}
              color={
                (hub?.runtimeMinimumFreeHeapBytes ??
                  999999) < 40000
                  ? "red"
                  : "teal"
              }
            />

            <InfoRow
              label={i18next.t("ui.largestFreeBlock")}
              value={formatBytes(
                hub?.largestFreeHeapBlockBytes,
              )}
              color={
                (hub?.largestFreeHeapBlockBytes ??
                  999999) < 16000
                  ? "red"
                  : "blue"
              }
            />

            <InfoRow
              label={i18next.t("ui.internalHeapFree")}
              value={formatBytes(
                hub?.internalFreeHeapBytes,
              )}
              color="cyan"
            />

            <InfoRow
              label={i18next.t("ui.minimumInternalHeap")}
              value={formatBytes(
                hub?.minimumInternalFreeHeapBytes,
              )}
              color={
                (hub?.minimumInternalFreeHeapBytes ??
                  999999) < 40000
                  ? "red"
                  : "cyan"
              }
            />

            <InfoRow
              label={i18next.t("ui.runtimeMinimumInternalHeap")}
              value={formatBytes(
                hub?.runtimeMinimumInternalFreeHeapBytes,
              )}
              color={
                (hub?.runtimeMinimumInternalFreeHeapBytes ??
                  999999) < 40000
                  ? "red"
                  : "teal"
              }
            />

            <InfoRow
              label={i18next.t("ui.largestInternalHeapBlock")}
              value={formatBytes(
                hub?.largestInternalFreeHeapBlockBytes,
              )}
              color="cyan"
            />

            {(hub?.psramSizeBytes ?? 0) > 0 && (
              <>
                <InfoRow
                  label={i18next.t("ui.psramFreeTotal")}
                  value={`${formatBytes(
                    hub?.freePsramBytes,
                  )} / ${formatBytes(
                    hub?.psramSizeBytes,
                  )}`}
                  color="indigo"
                />

                <InfoRow
                  label={i18next.t("ui.minimumFreePsram")}
                  value={formatBytes(
                    hub?.minimumFreePsramBytes,
                  )}
                  color="indigo"
                />

                <InfoRow
                  label={i18next.t("ui.runtimeMinimumFreePsram")}
                  value={formatBytes(
                    hub?.runtimeMinimumFreePsramBytes,
                  )}
                  color="indigo"
                />

                <InfoRow
                  label={i18next.t("ui.largestFreePsramBlock")}
                  value={formatBytes(
                    hub?.largestFreePsramBlockBytes,
                  )}
                  color="indigo"
                />
              </>
            )}

            <InfoRow
              label={i18next.t("ui.websocketClients")}
              value={
                hub?.wsClients !== undefined
                  ? String(hub.wsClients)
                  : "—"
              }
              color="cyan"
            />

            <InfoRow
              label={i18next.t("ui.runtimeObjects")}
              value={
                hub?.runtimeAccessories !== undefined &&
                hub?.runtimeSensors !== undefined
                  ? `${hub.runtimeAccessories} accessories · ${hub.runtimeSensors} sensors`
                  : "—"
              }
              color="blue"
            />

            <InfoRow
              label={i18next.t("ui.flashChip")}
              value={formatBytes(
                hub?.flashChipBytes,
              )}
              color="violet"
            />

            <InfoRow
              label="Firmware"
              value={
                hub?.sketchBytes !== undefined
                  ? `${formatBytes(hub.sketchBytes)} · OTA free ${formatBytes(hub.freeSketchBytes)}`
                  : "—"
              }
              color="teal"
            />

            <InfoRow
              label={i18next.t("ui.littlefsData")}
              value={
                dataTotal > 0
                  ? `${formatBytes(dataUsed)} / ${formatBytes(dataTotal)}${
                      dataUsedPercent !== null
                        ? ` · ${dataUsedPercent}%`
                        : ""
                    }`
                  : "—"
              }
              color={
                (dataUsedPercent ?? 0) >= 85
                  ? "red"
                  : (dataUsedPercent ?? 0) >= 70
                    ? "orange"
                    : "teal"
              }
            />

            <InfoRow
              label={i18next.t("ui.littlefsFree")}
              value={
                dataTotal > 0
                  ? formatBytes(dataFree)
                  : "—"
              }
              color="green"
            />

            <InfoRow
              label="ESP-IDF / SDK"
              value={hub?.sdkVersion || "—"}
              color="gray"
            />

            <InfoRow
              label={i18next.t("ui.resetReason")}
              value={hub?.resetReason || "—"}
              color={
                hub?.resetReason === "panic" ||
                hub?.resetReason?.includes(
                  "watchdog",
                )
                  ? "red"
                  : "gray"
              }
            />
          </Stack>
        </Card>
        )}
    </Stack>
  );
}
