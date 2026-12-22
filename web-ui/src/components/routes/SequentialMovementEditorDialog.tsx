import RouteDirectionBadge from "@/components/routes/RouteDirectionBadge";
import { useRef, useState } from "react";
import { ActionIcon, Alert, Badge, Button, Group, NumberInput, Paper, ScrollArea,
  Select, Stack, Switch, Text, TextInput, Tooltip } from "@mantine/core";
import { IconArrowRight, IconEdit,
  IconPlus, IconRoute, IconTrash } from "@tabler/icons-react";
import AppModal from "@/components/common/AppModal";
import CruisingSpeedInfo from "@/components/common/CruisingSpeedInfo";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import type { MovementDocument, SequentialMovementDefinition as Sequence, SequentialMovementStep as Step } from "@/domain/movement";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { PersistedRouteTableEntry } from "@/services/clientRouteGraphCache";
import SelectMovementRouteDialog from "./SelectMovementRouteDialog";
import { removeLast, selectLeg } from "./sequenceRouteRows";

type Props = {
  draft: Sequence | null;
  busy: boolean;
  error: string | null;
  validationIssue: string | null;
  layout: LayoutView;
  movements: MovementDocument;
  table: PersistedRouteTableEntry[];
  blockName: (id: number) => string;
  onChange: (draft: Sequence) => void;
  onClose: () => void;
  onSave: () => void;
};

function Wait({ step, start, final, update }: {
  step: Step; start?: boolean; final?: boolean; update: (patch: Partial<Step>) => void;
}) {
  const mt = useMovementTranslation();
  const number = (field: "waitSeconds" | "minSeconds" | "maxSeconds", label: string) =>
    <NumberInput w={87} size="xs" min={0} max={86400} allowDecimal={false} suffix=" s"
      aria-label={label} value={step[field]} clampBehavior="strict"
      onChange={value => update({ [field]: Number(value) || 0 })}/>;
  return <Group gap={6}>
    <Select size="xs" w={140} allowDeselect={false} value={step.waitMode}
      aria-label={mt(start ? "sequenceDeparture" : "sequenceArrival")}
      data={[
        ...(!final || step.waitMode === "pass" ? [{ value: "pass", label: mt(start ? "sequenceNow" : final ? "sequenceStop" : "sequencePass") }] : []),
        { value: "fixed", label: mt("sequenceFixed") },
        { value: "random", label: mt("sequenceRandom") },
      ]} onChange={value => update({ waitMode: value as Step["waitMode"] })}/>
    {step.waitMode === "fixed" && number("waitSeconds", mt("sequenceFixed"))}
    {step.waitMode === "random" && <>{number("minSeconds", mt("sequenceMin"))}–{number("maxSeconds", mt("sequenceMax"))}</>}
  </Group>;
}

export default function SequentialMovementEditorDialog({
  draft, busy, error, validationIssue, layout, movements, table, blockName, onChange, onClose, onSave,
}: Props) {
  const mt = useMovementTranslation();
  const viewport = useRef<HTMLDivElement>(null);
  const [picker, setPicker] = useState<"add" | "replace" | null>(null);
  if (!draft) return null;
  const { steps, segments } = draft;
  const origin = steps[0];
  const last = segments.at(-1);
  const lock = picker === "replace" ? (segments.length > 1 ? last?.routeRef.fromBlockId : undefined)
    : last?.routeRef.toBlockId;
  const closed = !!last && origin?.blockId === last.routeRef.toBlockId;
  const patch = (change: Partial<Sequence>) => onChange({ ...draft, ...change });
  const update = (index: number, change: Partial<Step>) =>
    patch({ steps: steps.map((step, i) => i === index ? { ...step, ...change } : step) });
  const issue = error || (!table.length ? mt("sequenceRefreshRoutes") : validationIssue);
  const action = (label: string, icon: React.ReactNode, click: () => void, color = "blue") =>
    <Tooltip label={label}><ActionIcon aria-label={label} color={color} variant="light" onClick={click}>{icon}</ActionIcon></Tooltip>;
  return <>
    <AppModal opened closeOnEscape={!picker} onClose={() => { if (!busy && !picker) onClose(); }} title={mt("sequenceTitle")}
      size="min(1050px, 96vw)" draggable centered
      styles={{ content: { height: "min(730px, 94dvh)", display: "flex", flexDirection: "column", overflow: "hidden" },
        body: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } }}>
      <Stack gap="sm" style={{ flex: 1, minHeight: 0 }}>
        <ScrollArea viewportRef={viewport} style={{ flex: 1, minHeight: 0 }} offsetScrollbars>
          <Stack gap="sm">
            <Group align="end">
              <TextInput style={{ flex: 1 }} label={mt("name")} value={draft.name}
                onChange={e => patch({ name: e.currentTarget.value })}/>
              <Switch mb={8} label={mt("enabled")} checked={draft.enabled}
                onChange={e => patch({ enabled: e.currentTarget.checked })}/>
            </Group>
            <CruisingSpeedInfo details={mt("sequencePathHelp")} />
            {origin && <Paper withBorder p="sm" radius="md">
              <Group justify="space-between">
                <Group gap="xs"><Badge variant="light">{mt("sequenceDeparture")}</Badge>
                  <Text fw={600}>{blockName(origin.blockId)}</Text></Group>
                <Wait step={origin} start update={change => update(0, change)}/>
              </Group>
            </Paper>}
            {!last && <Stack align="center" py="xl" gap="xs">
              <IconRoute size={38} color="var(--mantine-color-blue-5)"/>
              <Text fw={600}>{mt("sequenceFirst")}</Text>
            </Stack>}
            {segments.map(({ routeRef: ref, endStepIndex: end }, index) => {
              const final = index === segments.length - 1;
              const step = steps[end];
              return <Paper key={index} withBorder radius="md" p="sm">
                <Group justify="space-between" gap="xs">
                  <Group gap="xs">
                    <Badge circle variant="filled">{index + 1}</Badge>
                    <Text fw={700}>{blockName(ref.fromBlockId)}</Text><IconArrowRight size={17}/>
                    <Text fw={700}>{blockName(ref.toBlockId)}</Text>
                    <RouteDirectionBadge direction={ref.direction} />
                  </Group>
                  {final && <Group gap={6}>
                    {action(mt("edit"), <IconEdit size={16}/>, () => setPicker("replace"), "violet")}
                    {action(mt("sequenceRemove"), <IconTrash size={16}/>, () => onChange(removeLast(draft)), "red")}
                  </Group>}
                </Group>
                <Text size="sm" c="dimmed" mt={4} style={{ overflowWrap: "anywhere" }}>
                  {mt("path")} · {[ref.fromBlockId, ...ref.viaBlockIds, ref.toBlockId].map(blockName).join(" → ")}
                </Text>
                {step && <Group mt="xs" justify="space-between" gap="xs">
                  <Text size="sm" c="dimmed">{mt("sequenceArrival")} · {blockName(ref.toBlockId)}</Text>
                  <Wait step={step} final={final} update={change => update(end, change)}/>
                </Group>}
              </Paper>;
            })}
          </Stack>
        </ScrollArea>
        {issue && <Alert color="orange" py="xs" role="alert" mah={96} style={{ overflowY: "auto" }}>{issue}</Alert>}
        <Group justify="space-between" gap="xs">
          <Group gap="xs">
            <Button size="xs" leftSection={<IconPlus size={15}/>} variant="light"
              disabled={steps.length >= 64 || !!draft.repeat || !table.length || busy}
              onClick={() => setPicker("add")}>{mt("sequenceAdd")}</Button>
            <Switch size="xs" color="teal" label={mt("sequenceRepeat")} disabled={!closed && !draft.repeat}
              checked={!!draft.repeat} onChange={e => patch({ repeat: e.currentTarget.checked })}/>
          </Group>
          <Group gap="xs">
            <Button variant="default" disabled={busy} onClick={onClose}>{mt("cancel")}</Button>
            <Button loading={busy} disabled={!last || !draft.name.trim() || !!validationIssue || !table.length}
              onClick={onSave}>{mt("movementSave")}</Button>
          </Group>
        </Group>
      </Stack>
    </AppModal>
    {picker && <SelectMovementRouteDialog opened layout={layout} movements={movements} editingMovementId={null}
      onMovementsChange={() => {}} onClose={() => setPicker(null)}
      sequenceFrom={lock ? { id: lock, name: blockName(lock) } : null}
      onSelectRoute={page => {
        if (!page.routeRef || (lock && page.routeRef.fromBlockId !== lock)) return;
        onChange(selectLeg(draft, page.routeRef, picker === "replace"));
        setPicker(null);
        requestAnimationFrame(() => {
          const el = viewport.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
      }}/>}
  </>;
}
