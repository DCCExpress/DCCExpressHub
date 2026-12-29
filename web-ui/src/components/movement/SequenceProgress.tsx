import type { ReactNode } from "react";
import { Badge, Group, Text } from "@mantine/core";
import { sequenceCheckpoints, type SequentialMovementDefinition } from "@/domain/movement";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { LiveMovementTask } from "@/services/locoTaskStatus";
import { BlockElement } from "@/models/editor/elements/BlockElement";
import { useMovementTranslation } from "./movementI18n";

/**
 * The server's stepIndex is 1-based: the last confirmed checkpoint.
 * During a non-stop leg the train may have reached a later block without
 * the sequence runtime advancing, so prefer the locomotive's actual layout
 * block assignment when it matches a checkpoint in the current leg.
 *
 * Repeated block IDs are disambiguated using the sequence's progress; an
 * earlier visit to B1 must not also highlight a later B1 in the same route.
 */
export function currentSequenceStepIndex(
  sequence: SequentialMovementDefinition,
  runtime: SequentialMovementStatePayload | undefined,
  layout: LayoutView,
): number | null {
  if (!runtime || (runtime.status !== "running" && runtime.status !== "waiting" && runtime.status !== "finishing") ||
      runtime.stepIndex < 1 || sequence.steps.length === 0)
    return null;

  const checkpoints = sequenceCheckpoints(sequence);
  const confirmedIndex = Math.min(runtime.stepIndex - 1, checkpoints.length - 1);
  // A closure can stop a train at a pass-through block within the current route.
  if (runtime.status === "waiting" && !runtime.info?.startsWith("block_closed:")) return confirmedIndex;

  const locoAddress = runtime.locoAddress;
  if (locoAddress == null || locoAddress <= 0) return confirmedIndex;

  const occupiedBlockIds = new Set(
    layout.blocks.elements
      .filter((block): block is BlockElement =>
        block instanceof BlockElement && block.locoAddress === locoAddress)
      .map(block => block.id),
  );
  const currentLegEnd = checkpoints.findIndex((step, index) =>
    index > confirmedIndex && (step.waitMode !== "pass" || index === sequence.steps.length - 1));

  const detectedIndex = checkpoints.findIndex((step, index) =>
    index >= confirmedIndex && (currentLegEnd < 0 || index <= currentLegEnd) && occupiedBlockIds.has(step.blockId));

  return detectedIndex >= 0 ? detectedIndex : confirmedIndex;
}

/** TaskMan shows one block transition. Prefer the actual leg, including VIA
 * blocks, over the plan. During a dwell the previous leg may still be visible. */
export function currentSequenceLeg(
  sequence: SequentialMovementDefinition | undefined,
  runtime: SequentialMovementStatePayload,
  movement: LiveMovementTask | null | undefined,
  layout: LayoutView,
) {
  const live = movement?.pageId.startsWith("sequence-step-") ? movement.state : null;
  const index = sequence ? currentSequenceStepIndex(sequence, runtime, layout) : null;
  const steps = sequence && index != null ? sequenceCheckpoints(sequence) : [];
  const checkpoint = runtime.currentBlockId ?? (index == null ? undefined : steps[index]?.blockId);
  if (runtime.status === "waiting") {
    if (runtime.info?.startsWith("block_closed:"))
      return { current: live?.currentBlockId ?? checkpoint, target: undefined, seconds: undefined };
    const waitBlock = /^(?:Stopped|Restart) at block #(\d+)/.exec(runtime.info ?? "");
    const duration = /· (?:waiting )?(\d+) s$/.exec(runtime.info ?? "");
    return { current: waitBlock ? Number(waitBlock[1]) : checkpoint, target: undefined, seconds: duration?.[1] };
  }
  const approach = runtime.info === "Approaching sequence start block" || movement?.pageId.endsWith("-approach");
  const current = live?.currentBlockId ?? (approach ? undefined : checkpoint);
  const next = index != null && current === checkpoint && !approach ? steps[index + 1]?.blockId : undefined;
  return { current, target: live?.targetBlockId ?? runtime.targetBlockId ?? next, seconds: undefined };
}

export function SequenceBlockBadge({ block, waiting }: { block: string; waiting: boolean }) {
  const mt = useMovementTranslation();
  return (
    <Badge size="sm" color={waiting ? "orange" : "lime"} variant="filled" radius="sm"
      aria-current="step" aria-label={mt(waiting ? "sequenceWaitingAt" : "sequenceCurrentBlock", { block })}
      title={block}>
      {block}
    </Badge>
  );
}

type Props = {
  sequence: SequentialMovementDefinition;
  runtime: SequentialMovementStatePayload | undefined;
  currentStepIndex: number | null;
  blockName: (id: number) => string;
  children?: ReactNode;
};

export default function SequenceProgress({ sequence, runtime, currentStepIndex, blockName, children }: Props) {
  const mt = useMovementTranslation();
  const waiting = runtime?.status === "waiting";
  const names = sequenceCheckpoints(sequence).map(step => blockName(step.blockId));

  return (
    <Group gap={5} wrap="wrap" align="center" role="group" aria-label={mt("sequenceBlockList", { blocks: names.join(" → ") })}>
      {children}
      {names.map((block, index) => (
        <Group key={index} gap={5} wrap="nowrap">
          {index > 0 && <Text size="xs" c="dimmed">→</Text>}
          {index === currentStepIndex ? (
            <SequenceBlockBadge block={block} waiting={waiting} />
          ) : (
            <Text size="xs" c="dimmed">{block}</Text>
          )}
        </Group>
      ))}
    </Group>
  );
}
