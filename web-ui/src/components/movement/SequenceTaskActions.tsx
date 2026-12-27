import { ActionIcon, Tooltip } from "@mantine/core";
import { showNotification } from "@mantine/notifications";
import { IconPlayerStop, IconX } from "@tabler/icons-react";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { wsApi } from "@/services/wsApi";
import { stationShuttleError } from "@/services/stationShuttleError";
import { useMovementTranslation } from "./movementI18n";
import { MOVEMENT_CARD_ACTION_SIZE, MOVEMENT_CARD_ICON_SIZE } from "./movementCardActionSizing";
import SequenceFinishButtons from "./SequenceFinishButtons";

/** Target the parent run, including during station waits without an active child. */
export default function SequenceTaskActions({ state, size = MOVEMENT_CARD_ACTION_SIZE }: {
  state: SequentialMovementStatePayload;
  size?: "sm" | "md";
}) {
  const mt = useMovementTranslation();
  const iconSize = size === "md" ? 17 : MOVEMENT_CARD_ICON_SIZE;
  const command = async (action: "sequenceStop" | "sequenceAbort" | "sequenceFinish" | "sequenceFinishAfterCycle") => {
    const requestId = `task-${action}-${Date.now()}-${Math.random()}`;
    try {
      const response = await wsApi.request("movementCommand",
        { requestId, action, sequenceId: state.sequenceId }, "movementResponse",
        message => message.requestId === requestId, 15000);
      if (!response.ok) {
        const detail = response.message || mt("movementCommandFailed");
        throw new Error(state.stationRouteId ? stationShuttleError(detail) : detail);
      }
    } catch (error) {
      showNotification({ color: "red", title: state.name,
        message: error instanceof Error ? error.message : mt("movementCommandFailed") });
    }
  };
  return <>
    <SequenceFinishButtons size={size} state={state} onFinish={command} />
    <Tooltip label={mt("movementStop")}>
      <ActionIcon size={size} color="yellow" variant="light" aria-label={mt("movementStop")}
        onClick={() => void command("sequenceStop")}>
        <IconPlayerStop size={iconSize}/>
      </ActionIcon>
    </Tooltip>
    <Tooltip label={mt("movementAbortEstop")}>
      <ActionIcon size={size} color="red" variant="light" aria-label={mt("movementAbortEstop")}
        onClick={() => void command("sequenceAbort")}>
        <IconX size={iconSize}/>
      </ActionIcon>
    </Tooltip>
  </>;
}
