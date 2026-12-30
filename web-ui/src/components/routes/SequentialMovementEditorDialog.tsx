import MovementFields from "@/components/movement/MovementFields";
import RouteDirectionBadge from "@/components/routes/RouteDirectionBadge";
import { useEffect, useRef, useState } from "react";
import { ActionIcon, Alert, Badge, Button, Group, Paper, ScrollArea,
  Stack, Switch, Tabs, Text, TextInput, Tooltip } from "@mantine/core";
import { IconArrowRight, IconEdit,
  IconPlus, IconRoute, IconTrash } from "@tabler/icons-react";
import AppModal from "@/components/common/AppModal";
import CruisingSpeedInfo from "@/components/common/CruisingSpeedInfo";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import type { MovementDocument, SequentialMovementDefinition as Sequence, SequentialMovementStep as Step } from "@/domain/movement";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { PersistedRouteTableEntry } from "@/services/clientRouteGraphCache";
import SelectMovementRouteDialog from "./SelectMovementRouteDialog";
import { removeLast, resolveRoute, selectLeg, sequencePaths } from "./sequenceRouteRows";
import { RouteIssue, useRouteStartCheck } from "./RouteIssue";
import MovementEventEditor from "@/components/movement/MovementEventEditor";
import { eventPlaces, invalidBinding, sequenceEventPlaces, validAction } from "@/domain/movementEvents";
import RouteWaitFields from "./RouteWaitFields";

export type SequenceEditorProps = {
  draft: Sequence | null;
  busy: boolean;
  readOnly: boolean;
  error: string | null;
  validationIssue: string | null;
  rowIssues: Map<number, string>;
  layout: LayoutView;
  movements: MovementDocument;
  table: PersistedRouteTableEntry[];
  blockName: (id: number) => string;
  onChange: (draft: Sequence) => void;
  onClose: () => void;
  onSave: () => void;
};

export default function SequentialMovementEditorDialog({
  draft, busy, readOnly, error, validationIssue, rowIssues, layout, movements, table, blockName, onChange, onClose, onSave,
}: SequenceEditorProps) {
  const mt = useMovementTranslation();
  const viewport = useRef<HTMLDivElement>(null);
  const checkStart = useRouteStartCheck(layout);
  const [picker, setPicker] = useState<"add" | "replace" | null>(null);
  useEffect(() => { if (readOnly) setPicker(null); }, [readOnly]);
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
  const actions = draft.eventActions ?? [];
  const places = sequenceEventPlaces(draft, blockName, mt);
  const eventIssue = actions.some(a => a.kind === "playAudio" && !a.audioName) ? mt("evtAudioMissing")
    : actions.length > 64 || actions.some(a => invalidBinding(undefined, a) || !validAction(a) ||
      !eventPlaces(a.event, places).some(p => p.value === a.scope)) ? mt("evtInvalid") : null;
  const issue = error || (!table.length ? mt("routeGraphMissing") : validationIssue) || eventIssue;
  const action = (label: string, icon: React.ReactNode, click: () => void, color = "blue") =>
    <Tooltip label={label}><ActionIcon aria-label={label} color={color} variant="light" onClick={click}>{icon}</ActionIcon></Tooltip>;
  return <>
    <AppModal opened closeOnEscape={!picker} onClose={() => { if (!busy && !picker) onClose(); }} title={<>{mt("sequenceTitle")}{readOnly && <Badge ml="sm" variant="white" color="blue">{mt("movementReadOnly")}</Badge>}</>}
      size="min(1240px, 96vw)" draggable centered
      styles={{ content: { height: "min(730px, 94dvh)", display: "flex", flexDirection: "column", overflow: "hidden" },
        body: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } }}>
      <Stack gap="sm" style={{ flex: 1, minHeight: 0 }}>
        <MovementFields readOnly={readOnly}>
          <Group align="end">
            <TextInput style={{ flex: 1 }} label={mt("name")} value={draft.name}
              onChange={e => patch({ name: e.currentTarget.value })}/>
            <Switch mb={8} label={mt("enabled")} checked={draft.enabled}
              onChange={e => patch({ enabled: e.currentTarget.checked })}/>
          </Group>
        </MovementFields>
        <Tabs defaultValue="route" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <Tabs.List>
            <Tabs.Tab value="route">{mt("evtRoute")}</Tabs.Tab>
            <Tabs.Tab value="events" color={eventIssue ? "red" : "blue"}>{mt("evtTitle")} ({actions.length})</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="events" pt="sm" style={{ minHeight: 0, overflowY: "auto" }}>
            <Text size="sm" c="dimmed" mb="xs">{mt("seqEventBinding")}</Text>
            <MovementEventEditor readOnly={readOnly} sequence places={places} actions={actions}
              onChange={eventActions => patch({ eventActions })}/>
          </Tabs.Panel>
          <Tabs.Panel value="route" pt="sm" style={{ minHeight: 0 }}>
            <ScrollArea viewportRef={viewport} h="100%" offsetScrollbars>
              <MovementFields readOnly={readOnly}>
                <Stack gap="sm">
                  <CruisingSpeedInfo details={readOnly ? "" : mt("sequencePathHelp")} />
                  {origin && <Paper withBorder p="sm" radius="md">
                    <Group justify="space-between">
                      <Group gap="xs"><Badge variant="light">{mt("sequenceDeparture")}</Badge>
                        <Text fw={600}>{blockName(origin.blockId)}</Text></Group>
                      <RouteWaitFields step={origin} start update={change => update(0, change)}/>
                    </Group>
                  </Paper>}
                  {!last && <Stack align="center" py="xl" gap="xs">
                    <IconRoute size={38} color="var(--mantine-color-blue-5)"/>
                    <Text fw={600}>{mt("sequenceFirst")}</Text>
                    <Text size="sm" c="dimmed" ta="center" maw={580}>{mt("sequenceDirectionHelp")}</Text>
                  </Stack>}
                  {segments.map(({ routeRef: ref, endStepIndex: end }, index) => {
                    const final = index === segments.length - 1;
                    const route = resolveRoute(table, ref);
                    const step = steps[end];
                    return <Paper key={index} withBorder radius="md" p="sm"
                      style={rowIssues.has(index) ? { borderColor: "var(--mantine-color-red-6)" } : undefined}>
                      {rowIssues.has(index) && <Text size="xs" fw={600} c="red">{rowIssues.get(index)}</Text>}
                      <Group justify="space-between" gap="xs">
                        <Group gap="xs">
                          <Badge circle variant="filled">{index + 1}</Badge>
                          <Text fw={700}>{blockName(ref.fromBlockId)}</Text><IconArrowRight size={17}/>
                          <Text fw={700}>{blockName(ref.toBlockId)}</Text>
                          <RouteDirectionBadge direction={ref.direction} />
                        </Group>
                        {final && !readOnly && <Group gap={6}>
                          {action(mt("edit"), <IconEdit size={16}/>, () => setPicker("replace"), "violet")}
                          {action(mt("sequenceRemove"), <IconTrash size={16}/>, () => onChange(removeLast(draft)), "red")}
                        </Group>}
                      </Group>
                      <Text size="sm" c="dimmed" mt={4} style={{ overflowWrap: "anywhere" }}>
                        {mt("path")} · {[ref.fromBlockId, ...ref.viaBlockIds, ref.toBlockId].map(blockName).join(" → ")}
                      </Text>
                      {route && <RouteIssue message={checkStart(route)}/>}
                      {step && <Group mt="xs" justify="space-between" gap="xs">
                        <Text size="sm" c="dimmed">{mt("sequenceArrival")} · {blockName(ref.toBlockId)}</Text>
                        <RouteWaitFields step={step} final={final} update={change => update(end, change)}/>
                      </Group>}
                    </Paper>;
                  })}
                  {draft.shuttle && last && origin && <Paper withBorder p="sm" radius="md">
                    <Badge color="teal" variant="light">{mt("sequenceShuttle")}</Badge>
                    <Text size="sm" fw={600} mt={6} style={{ overflowWrap: "anywhere" }}>
                      {[origin.blockId, ...sequencePaths(draft).flatMap(path => path.slice(1))].map(blockName).join(" → ")}
                    </Text>
                    <Text size="sm" c="dimmed" mt={4}>{mt("sequenceShuttleHelp")}</Text>
                  </Paper>}
                </Stack>
              </MovementFields>
            </ScrollArea>
          </Tabs.Panel>
        </Tabs>
        {issue && <Alert color="orange" py="xs" role="alert" mah={96} style={{ overflowY: "auto" }}>{issue}</Alert>}
        <Group justify="space-between" gap="xs">
          <MovementFields readOnly={readOnly}>
            <Group gap="xs">
              {!readOnly && <Button size="xs" leftSection={<IconPlus size={15}/>} variant="light"
                disabled={steps.length >= 64 || !!draft.repeat || !table.length || busy}
                onClick={() => setPicker("add")}>{mt("sequenceAdd")}</Button>}
              <Switch size="xs" color="teal" label={mt("sequenceShuttle")}
                disabled={(!last || closed) && !draft.shuttle} checked={!!draft.shuttle}
                onChange={e => patch({ shuttle: e.currentTarget.checked,
                  repeat: !!draft.repeat && (closed || e.currentTarget.checked) })}/>
              <Switch size="xs" color="teal" label={mt("sequenceRepeat")} disabled={!closed && !draft.shuttle && !draft.repeat}
                checked={!!draft.repeat} onChange={e => patch({ repeat: e.currentTarget.checked })}/>
            </Group>
          </MovementFields>
          <Group gap="xs">
            <Button variant="default" disabled={busy} onClick={onClose}>{mt(readOnly ? "close" : "cancel")}</Button>
            {!readOnly && <Button loading={busy} disabled={!last || !draft.name.trim() || !!validationIssue || !!eventIssue || !table.length}
              onClick={onSave}>{mt("movementSave")}</Button>}
          </Group>
        </Group>
      </Stack>
    </AppModal>
    {!readOnly && picker && <SelectMovementRouteDialog opened layout={layout} movements={movements} editingMovementId={null}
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
