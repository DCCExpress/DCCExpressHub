import RailComReadout from "./RailComReadout";
import { useShowOrientation } from "../../context/EditorSettingsContext";
import { Badge, Card, Group, Stack, Text, SegmentedControl } from "@mantine/core";
import { wsClient } from "../../services/wsClient";
import type { LocoTaskStatus } from "../../services/locoTaskStatus";
import LocoTaskControls from "./LocoTaskControls";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  Direction,
  Loco,
  LocoReservation,
} from "@domain/types";
import { sliderSpeedLabel, useDisplayedLocoSpeed } from "./useDisplayedLocoSpeed";
import MechanicalCounter from "../../components/MechanicalCounter";
import type {
  LocoPanelCounterDisplaySettings,
} from "../../services/locoPanelCounterDisplaySettings";
import {
  getLocoCounterSnapshot,
  subscribeLocoCounterRuntime,
  type LocoCounterSnapshot,
} from "../../services/locoCounterRuntime";
import LocoImage from "../../components/loco/LocoImage";
import LocoDirectionControls from "./LocoDirectionControls";
import LocoEmergencyButton from "./LocoEmergencyButton";
import LocoTargetBlockDialog from "./LocoTargetBlockDialog";
import LocoSpeedControls from "./LocoSpeedControls";

type LocoControlCardProps = {
  loco: Loco;
  taskStatus: LocoTaskStatus | null;
  speed: number;
  direction: Direction;
  alive: boolean;
  emergencyStop: boolean;
  reservation?: LocoReservation | null;
  controlsDisabled?: boolean;
  onOpenPicker: () => void;
  onSpeedChange: (speed: number) => void;
  onSpeedChangeEnd: (speed: number) => void;
  onSpeedPercentChange: (percent: number) => void;
  onForward: () => void;
  onReverse: () => void;
  onStop: () => void;
  onEmergencyToggle: () => void;
  counterDisplaySettings:
    LocoPanelCounterDisplaySettings;
};

export default function LocoControlCard({
  loco,
  taskStatus,
  speed,
  direction,
  alive,
  emergencyStop,
  reservation = null,
  controlsDisabled = false,
  onOpenPicker,
  onSpeedChange,
  onSpeedChangeEnd,
  onSpeedPercentChange,
  onForward,
  onReverse,
  onStop,
  onEmergencyToggle,
  counterDisplaySettings,
}: LocoControlCardProps) {
  const { t } = useTranslation();
  const showOrientation = useShowOrientation();
  const [orientation, setOrientation] = useState<boolean | undefined>(undefined);
  const [orientationError, setOrientationError] = useState("");
  useEffect(() => {
    setOrientation(wsClient.getLatestLocoState(loco.address)?.orientationReversed);
    setOrientationError("");
    return wsClient.on("locoState", data => {
      if (data.loco.address === loco.address) setOrientation(data.loco.orientationReversed);
    });
  }, [loco.address]);
  const orientationRequest = useRef("");
  useEffect(() => wsClient.subscribeMessages(message => {
    if (message.type !== "trainTrackingResponse") return;
    const data = message.data as { requestId?: string; ok?: boolean; message?: string };
    if (data.requestId === orientationRequest.current) {
      setOrientationError(data.ok ? "" : data.message ?? "Orientation change rejected");
    }
  }), []);
  const changeOrientation = (value: string) => {
    const requestId = "orientation-" + loco.address + "-" + Date.now();
    orientationRequest.current = requestId;
    setOrientationError("");
    if (!wsClient.send({ type: "trainTrackingCommand", data: {
      requestId, action: "setOrientation", locoAddress: loco.address, orientationReversed: value === "reversed",
    } })) setOrientationError("Not connected");
  };
  // Keep the former dialog implementation available, but enter canvas
  // destination selection when the throttle's Drive to Block is clicked.
  const [targetDialogOpened, setTargetDialogOpened] = useState(false);
  useEffect(() => {
    if (taskStatus || speed !== 0) setTargetDialogOpened(false);
  }, [taskStatus, speed]);
  const [
    counterSnapshot,
    setCounterSnapshot,
  ] =
    useState<LocoCounterSnapshot | null>(
      () =>
        getLocoCounterSnapshot(
          loco.address
        )
    );

  useEffect(
    () => {
      const update =
        () => {
          setCounterSnapshot(
            getLocoCounterSnapshot(
              loco.address
            )
          );
        };

      update();

      return subscribeLocoCounterRuntime(
        update
      );
    },
    [
      loco.address,
    ]
  );

  const liveCounter =
    counterSnapshot?.address ===
      loco.address
      ? counterSnapshot
      : null;

  const totalKm =
    liveCounter?.totalKm ??
    loco.odometerKm ??
    0;

  const dailyKm =
    liveCounter?.dailyKm ??
    0;

  const totalHours =
    liveCounter?.totalHours ??
    loco.operatingHours ??
    0;

  const dailyHours =
    liveCounter?.dailyHours ??
    0;

  const { speedUnit } = counterDisplaySettings;
  const displayedSpeed = useDisplayedLocoSpeed(loco, speed, speedUnit);

  return (
    <Card withBorder radius="sm" p="8">
      <Stack align="center" gap={0}>
        <LocoImage
          locoId={loco.id}
          locoAddress={loco.address}
          image={loco.image}
          name={loco.name}
          width={400}
          height={60}
          clickable
          onClick={onOpenPicker}
        />
      </Stack>

      <Stack gap="xs" align="center">
        <Text fw={700} ta="center">
          #{loco.address}{" "}
          {loco.name || t("loco.unnamed")}
        </Text>

        {!taskStatus && showOrientation && orientation !== undefined && <Stack gap={3} w="100%">
          <Text size="xs" c="dimmed" ta="center">Orientation · track reference</Text>
          <SegmentedControl size="xs" fullWidth value={orientation ? "reversed" : "normal"}
            disabled={controlsDisabled || !alive || speed !== 0 || Boolean(reservation)}
            onChange={changeOrientation}
            data={[{ label: "Normal", value: "normal" }, { label: "Reversed", value: "reversed" }]} />
          {orientationError && <Text size="xs" c="red">{orientationError}</Text>}
        </Stack>}

        {/* {(reservation) && (
          <Badge
            color="orange"
            variant="light"
            radius="sm"
            maw="100%"
            style={{
              textTransform: "none",
              whiteSpace: "normal",
              textAlign: "center",
            }}
          >
            Foglalt: {reservation.ownerName ?? reservation.ownerId}
          </Badge>
        )} */}

        <div
          style={{
            minHeight:
              44,
            display:
              "flex",
            alignItems:
              "center",
            justifyContent:
              "center",
          }}
        >
          <MechanicalCounter
            value={displayedSpeed}
            digits={3}
            decimals={0}
            digitHeight={30}
            unit={t(speedUnit === "dcc" ? "locopanel.unit_dcc" : "locopanel.unit_kmh")}
            animate={speedUnit === "kmh"}
            accentFraction={
              false
            }
          />
        </div>

        {(
          counterDisplaySettings.showKm ||
          counterDisplaySettings.showWorktime
        ) && (
          <Group
            gap={6}
            justify="center"
            wrap="wrap"
            w="100%"
            className="loco-mechanical-counters"
          >
            {counterDisplaySettings.showKm && (
              <MechanicalCounter
                value={
                  counterDisplaySettings.daily
                    ? dailyKm
                    : totalKm
                }
                digits={
                  counterDisplaySettings.digits
                }
                decimals={
                  counterDisplaySettings.distanceDecimals
                }
                digitHeight={
                  counterDisplaySettings.digitHeight
                }
                unit="km"
                accentFraction={
                  counterDisplaySettings.accentFraction
                }
              />
            )}

            {counterDisplaySettings.showWorktime && (
              <MechanicalCounter
                value={
                  counterDisplaySettings.daily
                    ? dailyHours
                    : totalHours
                }
                digits={
                  counterDisplaySettings.digits
                }
                decimals={
                  counterDisplaySettings.operatingHoursDecimals
                }
                digitHeight={
                  counterDisplaySettings.digitHeight
                }
                unit="h"
                accentFraction={
                  counterDisplaySettings.accentFraction
                }
              />
            )}
          </Group>
        )}

        {counterDisplaySettings.showRailCom && <RailComReadout key={loco.address} address={loco.address} />}

        {!alive && (
          <Badge color="red" variant="light">
            {t("common.offline")}
          </Badge>
        )}

        {taskStatus ? (
          <LocoTaskControls task={taskStatus} disabled={controlsDisabled} emergencyStop={emergencyStop} />
        ) : (
          <>
            <LocoSpeedControls
              speed={speed}
              speedLabel={`${t("ui.speedLabel")} ${loco.name}`}
              speedText={sliderSpeedLabel(loco, speedUnit)}
              maxSpeed={loco.maxSpeed || 100}
              disabled={controlsDisabled || emergencyStop}
              onSpeedChange={onSpeedChange}
              onSpeedChangeEnd={onSpeedChangeEnd}
              onSpeedPercentChange={onSpeedPercentChange}
            />
            <LocoDirectionControls
              directionLocked={emergencyStop}
              speed={speed}
              direction={direction}
              disabled={controlsDisabled}
              onForward={onForward}
              onReverse={onReverse}
              onStop={onStop}
            />
            <LocoEmergencyButton emergencyStop={emergencyStop} onToggle={onEmergencyToggle} />
          </>
        )}
        {!taskStatus && speed === 0 && targetDialogOpened && (
          <LocoTargetBlockDialog loco={loco} opened onClose={() => setTargetDialogOpened(false)} />
        )}
      </Stack>
    </Card>
  );
}
