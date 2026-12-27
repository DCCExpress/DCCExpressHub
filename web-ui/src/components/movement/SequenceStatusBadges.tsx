import { Badge } from "@mantine/core";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { useMovementTranslation } from "./movementI18n";

const statuses = {
  running: ["green", "movementStatusRunning"],
  waiting: ["orange", "waiting"],
  finishing: ["teal", "sequenceFinishing"],
  completed: ["gray", "sequenceCompleted"],
  stopped: ["gray", "stopped"],
  aborted: ["gray", "sequenceAborted"],
  error: ["red", "movementStatusError"],
  idle: ["gray", "movementStatusIdle"],
  disabled: ["gray", "disabled"],
} as const;

export default function SequenceStatusBadges({ state, enabled = true }: {
  state: SequentialMovementStatePayload | undefined;
  enabled?: boolean;
}) {
  const mt = useMovementTranslation();
  const [color, label] = statuses[state?.status ?? (enabled ? "idle" : "disabled")];
  return <>
    <Badge size="xs" color={color} variant="light">{mt(label)}</Badge>
    {state?.finishAfterCycle && <Badge size="xs" color="indigo">{mt("sequenceLastCycle")}</Badge>}
  </>;
}
