import { Badge, Group, Text } from "@mantine/core";
import { IconRepeat } from "@tabler/icons-react";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import { sequenceCheckpoints, type SequentialMovementDefinition } from "@/domain/movement";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { sequencePaths } from "./sequenceRouteRows";

type Props = {
  sequence: SequentialMovementDefinition;
  blockName: (id: number) => string;
  runtime: SequentialMovementStatePayload | undefined;
  currentStepIndex: number | null;
};

export default function SequencePathBadges({ sequence, blockName, runtime, currentStepIndex }: Props) {
  const mt = useMovementTranslation();
  const paths = sequencePaths(sequence);
  const waiting = runtime?.status === "waiting";
  // Row zero represents departure. Running highlights the path to the next
  // checkpoint, while waiting highlights the checkpoint just reached.
  const current = currentStepIndex === null ? null : waiting ? currentStepIndex
    : Math.min(currentStepIndex + 1, paths.length);
  const completed = runtime?.status === "completed" ? runtime.stepIndex - 1 : 0;

  return <>
    <Group gap="xs">
      <Badge variant="outline" size="xs">{mt("sequenceRoutes", { count: paths.length })}</Badge>
      {current !== null && current > 0 &&
        <Badge variant="light" size="xs">{current} / {paths.length}</Badge>}
    </Group>
    {sequenceCheckpoints(sequence).map((step, index) => {
      const active = current === index;
      const past = current === null ? index <= completed && completed > 0 : index < current;
      const final = index === paths.length;
      const wait = final && sequence.shuttle ? mt("sequenceStop")
        : step.waitMode === "fixed" ? `${step.waitSeconds} s`
        : step.waitMode === "random" ? `${step.minSeconds}–${step.maxSeconds} s`
        : mt(index === 0 ? "sequenceNow" : final || index === sequence.steps.length - 1 ? "sequenceStop" : "sequencePass");
      return <Group key={index} gap={7} wrap="wrap" aria-current={active ? "step" : undefined}
        style={{ opacity: past ? 0.62 : 1 }}>
        <Badge size="sm" radius="sm" autoContrast
          variant={active ? "filled" : "outline"}
          color={active ? waiting ? "orange" : "lime" : index ? "gray" : "blue"}
          styles={{ root: { height: "auto", maxWidth: "100%", paddingBlock: 3 },
            label: { whiteSpace: "normal", overflowWrap: "anywhere", lineHeight: 1.45, textAlign: "left", textTransform: "none" } }}>
          {index === 0 ? `${mt("start")} · ${blockName(step.blockId)}`
            : paths[index - 1]!.map(blockName).join(" → ")}
        </Badge>
        <Text size="xs" c="dimmed">{wait}</Text>
        {final && sequence.repeat && !runtime?.finishAfterCycle && <Group gap={4} c="teal">
          <IconRepeat size={14}/><Text size="xs">{mt("sequenceRestart")}</Text>
        </Group>}
      </Group>;
    })}
  </>;
}
