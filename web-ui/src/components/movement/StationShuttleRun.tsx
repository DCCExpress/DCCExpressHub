import { Badge, Group, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { stationLegLabel, taskWaitReason, type LiveMovementTask } from "@/services/locoTaskStatus";
import SequenceStatusBadges from "./SequenceStatusBadges";
import SequenceTaskActions from "./SequenceTaskActions";
import { currentSequenceLeg, SequenceBlockBadge } from "./SequenceProgress";
import type { LayoutView } from "@/models/editor/core/LayoutView";

/** Separate controls for each train using the same station template. */
export default function StationShuttleRun({ state, movement, layout, blockName }: {
  state: SequentialMovementStatePayload;
  movement: LiveMovementTask | undefined;
  layout: LayoutView;
  blockName: (id: number) => string;
}) {
  const { t } = useTranslation();
  const leg = currentSequenceLeg(undefined, state, movement, layout);
  const reason = taskWaitReason(state, movement?.state, blockName, t, "card");
  return <Stack gap={4}>
    <Group justify="space-between" gap={4}>
      <Group gap={4}>
        <Badge size="sm" variant="light">#{state.locoAddress}</Badge>
        <SequenceStatusBadges state={state} />
      </Group>
      <Group gap={4} wrap="nowrap"><SequenceTaskActions state={state} /></Group>
    </Group>
    <Group gap={6} wrap="nowrap">
      <Text size="xs" truncate title={stationLegLabel(state)}>{stationLegLabel(state)}</Text>
      {leg.current != null && <SequenceBlockBadge waiting={state.status === "waiting"} block={blockName(leg.current)} />}
      {leg.target != null && <Text size="xs" truncate>→ {blockName(leg.target)}</Text>}
    </Group>
    <Text size="xs" h="1lh" truncate title={reason || undefined}>{reason}</Text>
  </Stack>;
}
