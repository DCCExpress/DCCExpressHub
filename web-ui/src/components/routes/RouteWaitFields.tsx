import { Group, NumberInput, Select } from "@mantine/core";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import type { SequentialMovementStep } from "@/domain/movement";

type WaitValues = Pick<SequentialMovementStep, "waitMode" | "waitSeconds" | "minSeconds" | "maxSeconds">;

export default function RouteWaitFields({ step, start, final, disabled = false, fillWidth = false, label, update }: {
  step: WaitValues;
  start?: boolean;
  final?: boolean;
  disabled?: boolean;
  fillWidth?: boolean;
  label?: string;
  update: (patch: Partial<WaitValues>) => void;
}) {
  const mt = useMovementTranslation();
  const number = (field: "waitSeconds" | "minSeconds" | "maxSeconds", description: string) =>
    <NumberInput w={87} style={{ flexGrow: fillWidth ? 1 : 0 }} size="xs" min={0} max={86400} allowDecimal={false} suffix=" s"
      aria-label={label ? label + " · " + description : description} disabled={disabled}
      value={step[field]} clampBehavior="strict"
      onChange={value => update({ [field]: Number(value) || 0 })}/>;
  return <Group gap={6}>
    <Select size="xs" w={fillWidth ? 158 : 140} allowDeselect={false} value={step.waitMode} disabled={disabled}
      aria-label={label ?? mt(start ? "sequenceDeparture" : "sequenceArrival")}
      data={[
        ...(!final || step.waitMode === "pass" ? [{ value: "pass", label: mt(start ? "sequenceNow" : final ? "sequenceStop" : "sequencePass") }] : []),
        { value: "fixed", label: mt("sequenceFixed") },
        { value: "random", label: mt("sequenceRandom") },
      ]} onChange={value => update({ waitMode: value as WaitValues["waitMode"] })}/>
    {step.waitMode === "fixed" && number("waitSeconds", mt("sequenceFixed"))}
    {step.waitMode === "random" && <Group gap={6} wrap="nowrap" style={{ flexGrow: fillWidth ? 1 : 0 }}>
      {number("minSeconds", mt("sequenceMin"))}–{number("maxSeconds", mt("sequenceMax"))}
    </Group>}
  </Group>;
}
