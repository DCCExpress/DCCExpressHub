import { ActionIcon, Tooltip } from "@mantine/core";
import { IconFlag, IconFlag3 } from "@tabler/icons-react";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { useMovementTranslation } from "./movementI18n";
import { MOVEMENT_CARD_ACTION_SIZE, MOVEMENT_CARD_ICON_SIZE } from "./movementCardActionSizing";

type Props = {
  state: SequentialMovementStatePayload | undefined;
  busy?: boolean;
  size?: "sm" | "md";
  onFinish: (action: "sequenceFinish" | "sequenceFinishAfterCycle") => void;
};

export default function SequenceFinishButtons({ state, busy, size = MOVEMENT_CARD_ACTION_SIZE, onFinish }: Props) {
  const mt = useMovementTranslation();
  const active = !busy && (state?.status === "running" || state?.status === "waiting");
  const pending = !!state?.finishAfterCycle;
  const canFinishCycle = active && state?.repeat && !pending;
  const iconSize = size === "md" ? 17 : MOVEMENT_CARD_ICON_SIZE;
  const nextBlock = mt("sequenceFinishNextBlock");
  const cycleEnd = mt(pending ? "sequenceLastCycle" : "sequenceFinishAfterCycle");
  return <>
    <Tooltip label={nextBlock}>
      <ActionIcon size={size} aria-label={nextBlock} color="teal" variant="light"
        disabled={!active} onClick={() => onFinish("sequenceFinish")}>
        <IconFlag size={iconSize}/>
      </ActionIcon>
    </Tooltip>
    <Tooltip label={cycleEnd}>
      <ActionIcon size={size} aria-label={cycleEnd} color="indigo"
        variant={pending ? "filled" : "light"} aria-pressed={pending} aria-disabled={!canFinishCycle}
        disabled={!pending && !canFinishCycle}
        onClick={() => { if (canFinishCycle) onFinish("sequenceFinishAfterCycle"); }}>
        <IconFlag3 size={iconSize}/>
      </ActionIcon>
    </Tooltip>
  </>;
}
