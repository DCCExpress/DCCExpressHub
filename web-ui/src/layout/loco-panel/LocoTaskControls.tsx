import { Badge, Button, Group, Stack, Text, Tooltip } from "@mantine/core";
import { IconPlayerStop, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { locoTaskDetail, stationLegLabel, taskWaitReason, type LocoTaskStatus } from "../../services/locoTaskStatus";
import { endLocoTask, sendDriverAction } from "./useLocoTasks";
import "./LocoTaskControls.css";

type Props = {
  task: LocoTaskStatus;
  compact?: boolean;
  disabled?: boolean;
  emergencyStop: boolean;
};

export default function LocoTaskControls({ task, compact = false, disabled, emergencyStop }: Props) {
  const { t } = useTranslation();
  const { driver, movement, sequence, mode } = task;
  const stopping = driver?.status === "stopping" || movement?.state.status === "stopping";
  const paused = driver?.status === "paused";
  const waiting = sequence?.status === "waiting" || driver?.status === "waiting";
  const status = emergencyStop ? t("ui.emergencyStopActive")
    : stopping ? t("ui.movementStatusStopping")
    : paused ? t("ui.driverPausedShort")
    : waiting ? t("ui.waiting")
    : sequence?.status === "finishing" ? t("ui.sequenceFinishing")
    : driver?.status === "created" ? t("ui.locoPreparing")
    : t("ui.movementStatusRunning");
  const color = emergencyStop ? "red" : stopping || paused || waiting ? "orange" : "green";
  const name = sequence?.name || movement?.state.movementName || driver?.name || "";
  const title = name.replace(/^Quick route\s*·\s*#\d+\s*·\s*/i, "");
  const stationLeg = stationLegLabel(sequence);
  const route = stationLeg || movement?.state.routeDescription;
  const detail = compact && !sequence?.eventProgress
    ? sequence?.stationRouteId && !movement?.state.moving && sequence.status === "running"
      ? taskWaitReason(sequence, movement?.state, String, t, "card") : ""
    : locoTaskDetail(task, t);
  const progress = stationLeg
    ? t(sequence?.stepIndex === 2 ? "ui.sequenceReturn" : "ui.sequenceOutbound")
    : task.progress && t("ui.sequenceRunningRoute", { progress: task.progress.replace(/^route /, "") });
  const compactSize = compact ? "xs" : "sm";
  const heading = title && <Text size={compactSize} fw={600} truncate maw="100%" title={title}>{title}</Text>;
  const path = route && route !== title && <Text size="xs" truncate maw="100%" title={route}>{route}</Text>;
  const counter = progress && <Text size="xs" truncate={compact ? "end" : "start"} title={progress}>{progress}</Text>;

  return (
    <Stack className="loco-task" gap={compact ? 5 : 8} w="100%" mt={compact ? 6 : 0}>
      <Group className={compact ? "loco-card-task-badges" : "loco-panel-task-badges"} gap={4} justify="space-between" wrap="nowrap">
        <Badge size={compactSize} variant="light" color={mode === "automatic" ? "blue" : "grape"}>
          {mode === "automatic" ? t("ui.locoAutomatic") : t("ui.locoSemiAutomatic")}
        </Badge>
        <Badge size={compactSize} color={color} variant="light" role="status">{status}</Badge>
      </Group>
      <div className={compact ? "loco-card-task-rows" : "loco-panel-task-rows"}>
        <div>{heading}</div>
        <div>{path}</div>
        {compact ? <div>{detail ? <Text size="xs" truncate title={detail}>{detail}</Text> : counter}</div> : (
          <>
            <Group gap={5} justify="center" wrap="nowrap">
              {counter}
              {sequence?.finishAfterCycle && <Badge size="xs" color="indigo" style={{ flexShrink: 0 }}>{t("ui.sequenceLastCycle")}</Badge>}
              {paused && <Button size="compact-xs" color="green" variant="light" disabled={disabled || emergencyStop}
                onClick={() => sendDriverAction(driver.taskId, "resume")}>{t("ui.resume")}</Button>}
            </Group>
            <div>{detail && detail !== status && <Text size="xs" truncate title={detail}>{detail}</Text>}</div>
          </>
        )}
      </div>
      <div className="loco-task-actions">
        <Button size={compactSize} h={compact ? 30 : 40} px={4} color="yellow" variant="light"
          leftSection={<IconPlayerStop size={15} />} disabled={disabled || stopping}
          onClick={() => endLocoTask(task, "stop")}>{t("loco.direction.stop")}</Button>
        <Tooltip label={t("ui.movementAbortEstop")}>
          <Button size={compactSize} h={compact ? 30 : 40} px={4} color="red" variant="light"
            leftSection={<IconX size={15} />} onClick={() => endLocoTask(task, "abort")}>{t("ui.locoAbort")}</Button>
        </Tooltip>
      </div>
    </Stack>
  );
}
