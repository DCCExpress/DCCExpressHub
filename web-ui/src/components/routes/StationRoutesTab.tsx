import MovementFields from "@/components/movement/MovementFields";
import { useMovementReadOnly, useMovementRuns } from "@/components/movement/useMovementRuns";
import MovementEventEditor from "@/components/movement/MovementEventEditor";
import { invalidBinding, missingBinding, eventPlaces, validAction, type EventPlace } from "@/domain/movementEvents";
import { bindingLabel } from "@/services/stationShuttleError";
import { Tabs, ActionIcon, Box, Button, Group, Paper, Select, Stack, Table, Text, TextInput, Badge, ScrollArea, SegmentedControl, Switch, Tooltip } from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import AppModal from "@/components/common/AppModal";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { Graph } from "@/domain/railway/graph";
import { BlockElement } from "@/models/editor/elements/BlockElement";
import {
  assignedStationRoute, cloneStationRoute, stationWaypoints, stationViaLabel, invalidStationVia, isValidStationRouteWait, normalizeStationRouteWait, type StationRouteDefinition, type StationRouteVia,
} from "@/domain/layout/stationRoutes";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import { useRouteTable, useRouteStartCheck } from "./RouteIssue";
import { stationEditorChoices } from "@/services/stationRoutePlanner";
import RouteWaitFields from "./RouteWaitFields";
import "./StationRoutesTab.css";

type Props = {
  layout: LayoutView;
  graph: Graph;
  editingRouteId: string | null;
  clone?: boolean | undefined;
  locos: import("@/domain/domainTypes").Loco[];
  onSave: () => Promise<void>;
  onChanged: () => void;
  editorOnly?: boolean;
  onDismiss?: () => void;
};
// Keep a saved but no longer reachable value visible for correction.
function selectable(options: { value: string; label: string }[], allowed: Set<string> | undefined, current: string) {
  return options.filter(o => allowed?.has(o.value) || o.value === current)
    .map(o => ({ ...o, disabled: !allowed?.has(o.value) }));
}

const blank = (): StationRouteDefinition => ({
  id: `station-route-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  name: "", fromStationId: "", toStationId: "", via: [], enabled: true, repeat: false, platformSelection: "auto",
  fromWait: normalizeStationRouteWait(null), toWait: normalizeStationRouteWait(null),
});

export default function StationRoutesTab({ layout, editingRouteId, locos, clone, onSave, onChanged, editorOnly = false, onDismiss }: Props) {
  const mt = useMovementTranslation();
  const [draft, setDraft] = useState<StationRouteDefinition | null>(null);
  const { stationRuns } = useMovementRuns();
  const readOnly = useMovementReadOnly(draft?.id, !!draft && stationRuns(draft.id).active);
  const table = useRouteTable(layout, draft !== null);
  const check = useRouteStartCheck(layout, true);
  const [customReturn, setCustomReturn] = useState<StationRouteVia[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setError(null);
    setCustomReturn([]);
    if (editingRouteId === null) {
      setDraft(null);
      return;
    }
    if (editingRouteId === "") {
      setDraft(blank());
      return;
    }
    const route = layout.stationRoutes.find(item => item.id === editingRouteId);
    setDraft(!route ? null : clone
      ? cloneStationRoute(route, blank().id, mt("stationCopyName", { name: route.name }))
      : structuredClone(route));
  }, [editingRouteId, layout, clone]);

  const stations = layout.stations.map(s => ({ value: s.id, label: s.name }));
  const layoutBlocks = useMemo(() => layout.blocks.elements.filter((e): e is BlockElement => e instanceof BlockElement),
    [layout, check]);
  const choices = useMemo(() => draft?.fromStationId
    ? stationEditorChoices(draft, layoutBlocks, table, check) : undefined, [draft, layoutBlocks, table, check]);
  const destinations = selectable(stations, choices?.destinations, draft?.toStationId ?? "");
  const noDestination = !!draft?.fromStationId && !destinations.some(o => !o.disabled);
  const blocks = layoutBlocks.map(e => ({ value: String(e.id), label: e.name || mt("movementBlockNumber", { id: e.id }) }));
  const owner = (id?: string) => assignedStationRoute(layout.stationRoutes, draft?.id ?? "", id);
  const conflict = draft?.enabled ? owner(draft.locoId) : undefined;
  const hasLoco = !!draft?.locoId && locos.some(l => l.id === draft.locoId);
  const nameFor = (id: string) => stations.find(s => s.value === id)?.label ?? id;
  const viaName = (via: StationRouteVia) => (via.type === "station" ? stations : blocks)
    .find(option => option.value === via.targetId)?.label ?? via.targetId;
  const update = (patch: Partial<StationRouteDefinition>) =>
    setDraft(current => current && !readOnly ? { ...current, ...patch } : current);
  const viaPanel = (back: boolean) => {
    if (!draft) return null;
    const points = stationWaypoints(draft, back);
    const mirrored = back && draft.returnVia === undefined;
    const rows = back ? choices?.inbound : choices?.outbound;
    const next = rows?.[points.length];
    const canAdd = !mirrored && !!next && (next.block.size > 0 || next.station.size > 0) &&
      points.every(p => p.targetId);
    const set = (via: StationRouteVia[]) => update(back ? { returnVia: via } : { via });
    const change = (index: number, patch: Partial<StationRouteVia>) =>
      set(points.map((v, i) => i === index ? { ...v, ...patch } : v));
    const move = (index: number, delta: number) => {
      const via = [...points];
      const next = index + delta;
      [via[index], via[next]] = [via[next]!, via[index]!];
      set(via);
    };
    return <Paper p="sm" withBorder className="station-via-panel">
      <Stack gap="xs">
        <Group justify="space-between" gap="xs">
          <Text size="sm" fw={600} c={back ? "teal" : "blue"}>
            {mt(back ? "stationInbound" : "stationOutbound")} · {nameFor(back ? draft.toStationId : draft.fromStationId) || "…"} → {nameFor(back ? draft.fromStationId : draft.toStationId) || "…"}
          </Text>
          {!readOnly && <Button size="compact-xs" variant="light" leftSection={<IconPlus size={14}/>}
            disabled={!canAdd}
            onClick={() => set([...points, { type: next?.block.size ? "block" : "station", targetId: "", behavior: "pass" }])}>{mt("stationAddVia")}</Button>}
        </Group>
        {back && <Switch size="xs" checked={mirrored} label={mt("stationMirror")}
          onChange={e => {
            if (e.currentTarget.checked) setCustomReturn(points);
            update({ returnVia: e.currentTarget.checked ? undefined : customReturn });
          }}/>}
        {(!points.length || mirrored) && <Text c="dimmed" size="xs">
          {points.length ? points.map(v => stationViaLabel(viaName(v), v)).join(" → ") : mt("stationAutoVia")}
        </Text>}
        {!mirrored && draft.toStationId && !points.length && !canAdd &&
          <Text size="xs" c="dimmed">{mt("stationNoVia")}</Text>}
        {!mirrored && points.length > 0 && <Text size="xs" c="dimmed">{mt("stationViaHelp")}</Text>}
        {!mirrored && points.map((via,i) => <Box key={i} className="station-via-row">
          <Text size="xs">{i + 1}.</Text>
          <Select size="xs" aria-label={mt("stationViaType")} allowDeselect={false}
            data={[
              { value: "station", label: mt("stationViaStation"), disabled: !rows?.[i]?.station.size },
              { value: "block", label: mt("trainTrackingBlock"), disabled: !rows?.[i]?.block.size },
            ]}
            value={via.type} onChange={type => change(i, { type: type === "block" ? "block" : "station", targetId: "" })}/>
          <Select size="xs" searchable className="station-via-target"
            data={selectable(via.type === "station" ? stations : blocks, rows?.[i]?.[via.type], via.targetId)}
            disabled={!rows?.[i]?.[via.type].size}
            aria-label={mt("movementVia")} value={via.targetId || null}
            onChange={targetId => change(i, { targetId: targetId ?? "" })} placeholder={mt(rows?.[i]?.[via.type].size ? "stationViaAvailable" : "stationNoVia")}/>
          <Box className="station-via-wait">
            <RouteWaitFields fillWidth label={mt("stationViaWait", { via: viaName(via) || String(i + 1) })}
              step={via.wait ?? { ...normalizeStationRouteWait(null), waitMode: "pass" }}
              update={patch => {
                const wait = patch.waitMode === "pass" ? undefined :
                  normalizeStationRouteWait({ ...via.wait, ...patch });
                change(i, { wait, behavior: wait ? "stop" : "pass" });
              }}/>
          </Box>
          {!readOnly && <Group gap={5} wrap="nowrap" className="station-via-actions">
            <ActionIcon variant="subtle" aria-label={mt("movementMoveUp")} disabled={i === 0}
              onClick={() => move(i, -1)}><IconArrowUp size={15}/></ActionIcon>
            <ActionIcon variant="subtle" aria-label={mt("movementMoveDown")} disabled={i === points.length - 1}
              onClick={() => move(i, 1)}><IconArrowDown size={15}/></ActionIcon>
            <ActionIcon variant="subtle" aria-label={mt("remove")} color="red"
              onClick={() => set(points.filter((_, j) => i !== j))}><IconTrash size={15}/></ActionIcon>
          </Group>}
        </Box>)}
      </Stack>
    </Paper>;
  };
  const waits = (["fromWait", "toWait"] as const).map(field => {
    const from = field === "fromWait";
    const station = (from ? draft?.fromStationId : draft?.toStationId) || "";
    return {
      field,
      wait: normalizeStationRouteWait(draft?.[field]),
      label: nameFor(station) || mt(from ? "stationFrom" : "stationTo"),
    };
  });
  const invalidVia = draft && invalidStationVia(draft);
  const invalidWait = waits.find(row => !isValidStationRouteWait(row.wait)) ??
    (invalidVia ? { label: viaName(invalidVia) || mt("movementVia") } : undefined);
  const complete = draft && draft.fromStationId && draft.toStationId &&
    draft.fromStationId !== draft.toStationId && draft.via.every(v => !!v.targetId) &&
    (!draft.returnVia || draft.returnVia.every(v => !!v.targetId)) &&
    stations.some(s => s.value === draft.fromStationId) && stations.some(s => s.value === draft.toStationId);
  const pathMissing = complete && !choices?.destinations.has(draft.toStationId);
  const selectedLoco = locos.find(l => l.id === draft?.locoId);
  const actions = draft?.eventActions ?? [];
  const places: EventPlace[] = [
    { value: "all", label: mt("evtAll"), passing: false },
    { value: "ends", label: mt("evtEnds"), passing: false },
    { value: "stops", label: mt("evtStops"), passing: false },
  ];
  if (draft) {
    for (const id of new Set([draft.fromStationId, draft.toStationId]))
      if (id) places.push({ value: "station:" + id, label: nameFor(id), passing: false });
    for (const point of [...draft.via, ...(draft.returnVia ?? [])]) {
      const value = point.type + ":" + point.targetId;
      if (point.targetId && !places.some(p => p.value === value && p.passing === !point.wait))
        places.push({ value, label: viaName(point) || point.targetId, passing: !point.wait });
    }
  }
  const skipped = [...new Set(actions.filter(a => missingBinding(selectedLoco, a)).map(a => bindingLabel(a.bindingId)))];
  const actionError = actions.some(a => invalidBinding(selectedLoco, a)) ? mt("evtMissing")
    : actions.some(a => a.kind === "playAudio" && !a.audioName) ? mt("evtAudioMissing")
    : actions.length > 64 || actions.some(a => !validAction(a) || !eventPlaces(a.event, places).some(p => p.value === a.scope))
      ? mt("evtInvalid") : null;
  const valid = !actionError && !!draft?.name.trim() && hasLoco && !conflict && !invalidWait && complete && !pathMissing;
  const persist = async (next: StationRouteDefinition[]) => {
    if (readOnly) return;
    setSaving(true);
    setError(null);
    const previous = layout.stationRoutes;
    layout.stationRoutes = next;
    try {
      await onSave();
      onChanged();
      setDraft(null);
      onDismiss?.();
    } catch (e) {
      layout.stationRoutes = previous;
      setError(String(e));
    } finally { setSaving(false); }
  };
  const closeEditor = () => {
    if (saving) return;
    setDraft(null);
    onDismiss?.();
  };
  return (
    <>
    {!editorOnly && <Stack gap="sm" pt="sm" style={{ flex: 1, minHeight: 0 }}>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">Define station-to-station routes for later dispatcher use. No trains are started here.</Text>
        <Button size="xs" leftSection={<IconPlus size={14}/>} onClick={() => setDraft(blank())}>New route</Button>
      </Group>
      {error && <Text c="red" size="sm">{error}</Text>}
      <ScrollArea style={{ flex: 1, minHeight: 0 }}>
        <Table withTableBorder striped highlightOnHover>
          <Table.Thead><Table.Tr><Table.Th>Name</Table.Th><Table.Th>From → To</Table.Th><Table.Th>Via (ordered)</Table.Th><Table.Th>{mt("stationRepeatContinuously")}</Table.Th><Table.Th>Enabled</Table.Th><Table.Th w={150}>Actions</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {layout.stationRoutes.map(route => <Table.Tr key={route.id}>
              <Table.Td>{route.name}</Table.Td>
              <Table.Td>{nameFor(route.fromStationId)} → {nameFor(route.toStationId)}</Table.Td>
              <Table.Td>{route.via.length ? route.via.map(v => stationViaLabel(viaName(v), v)).join(" → ") : "Direct"}</Table.Td>
              <Table.Td><Badge color={route.repeat ? "teal" : "gray"}>{mt(route.repeat ? "enabled" : "disabled")}</Badge></Table.Td>
              <Table.Td><Badge color={route.enabled ? "teal" : "gray"}>{route.enabled ? "Yes" : "No"}</Badge></Table.Td>
              <Table.Td><Group gap={4} wrap="nowrap">
                <Button size="compact-xs" variant="light" onClick={() => setDraft({ ...route, via: route.via.map(v => ({...v})) })}>{mt(stationRuns(route.id).active ? "movementViewSettings" : "edit")}</Button>
                <ActionIcon color="red" variant="light" aria-label="Delete route" disabled={saving || stationRuns(route.id).active}
                  onClick={() => { if (window.confirm(`Delete station route "${route.name}"?`)) void persist(layout.stationRoutes.filter(r => r.id !== route.id)); }}><IconTrash size={15}/></ActionIcon>
              </Group></Table.Td>
            </Table.Tr>)}
            {!layout.stationRoutes.length && <Table.Tr><Table.Td colSpan={6}><Text ta="center" c="dimmed">No station routes defined yet.</Text></Table.Td></Table.Tr>}
          </Table.Tbody>
        </Table>

      </ScrollArea>
      </Stack>}
      <AppModal opened={draft !== null} onClose={closeEditor} title={<>{mt("stationEditorTitle")}{readOnly && <Badge ml="sm" variant="white" color="blue">{mt("movementReadOnly")}</Badge>}</>}
        size="min(1160px, 94vw)" centered draggable
        styles={{ content: { height: "min(760px, 94dvh)", display: "flex", flexDirection: "column", overflow: "hidden" },
          body: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } }}>
        {draft && <Stack gap="sm" style={{ flex: 1, minHeight: 0 }}>
          <ScrollArea style={{ flex: 1, minHeight: 0 }} offsetScrollbars>
            <Stack gap="sm" className="station-editor-fields">
              <MovementFields readOnly={readOnly}>
                <div className="station-name-row">
                  <TextInput className="station-field" label={mt("name")} value={draft.name} onChange={e => update({ name: e.currentTarget.value })}/>
                  <Switch label={mt("enabled")} checked={draft.enabled} onChange={e => update({enabled:e.currentTarget.checked})}/>
                </div>
                <Select className="station-field" label={mt("locomotive")} searchable required allowDeselect={false}
                  value={hasLoco ? draft.locoId! : null} placeholder={mt("stationAssign")}
                  error={conflict ? mt("stationOwned", { name: conflict.name }) : undefined}
                  data={locos.map(l => {
                    const task = owner(l.id);
                    return { value: l.id, disabled: !!task, label: l.name + " #" + l.address +
                      (task ? " · 🔒 " + task.name : "") };
                  })} onChange={id => update({ locoId: id ?? undefined })}/>
                <div className="station-endpoints">
                  <Select className="station-field" label={mt("stationFrom")} searchable data={stations} value={draft.fromStationId || null}
                    onChange={id => {
                      const fromStationId = id ?? "";
                      const keep = draft.toStationId && fromStationId &&
                        stationEditorChoices({ ...draft, fromStationId }, layoutBlocks, table, check)
                          .destinations.has(draft.toStationId);
                      update({ fromStationId, toStationId: keep ? draft.toStationId : "" });
                    }}/>
                  <Select className="station-field" label={mt("stationTo")} searchable data={destinations}
                    disabled={!draft.fromStationId || noDestination} value={draft.toStationId || null}
                    onChange={toStationId => update({ toStationId: toStationId ?? "" })}/>
                </div>
                <Group gap="xl">
                  <Switch size="sm" color="teal" label={mt("stationRepeatContinuously")}
                    checked={!!draft.repeat} onChange={e => update({ repeat: e.currentTarget.checked })}/>
                  <Group gap="xs">
                    <Text size="sm" fw={500}>{mt("stationPlatformSelection")}</Text>
                    <Tooltip label={mt("stationPlatformHint")} multiline w={280} withArrow>
                      <SegmentedControl size="xs" color="blue" aria-label={mt("stationPlatformSelection")}
                        value={draft.platformSelection ?? "auto"}
                        onChange={value => update({ platformSelection: value === "random" ? "random" : "auto" })}
                        data={[
                          { value: "auto", label: mt("stationPlatformAuto") },
                          { value: "random", label: mt("stationPlatformRandom") },
                        ]}/>
                    </Tooltip>
                  </Group>
                </Group>
              </MovementFields>
              <Tabs defaultValue="route" keepMounted={false}>
                <Tabs.List>
                  <Tabs.Tab value="route">{mt("evtRoute")}</Tabs.Tab>
                  <Tabs.Tab value="events" color={actionError ? "red" : skipped.length ? "orange" : "blue"}>{mt("evtTitle")} ({actions.length})</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="route" pt="sm">
                  <MovementFields readOnly={readOnly}>
                    <Stack gap="sm">
                      <Paper withBorder p="sm" radius="md">
                        <Stack gap="xs">
                          <Text fw={600} size="sm">{mt("stationWaitTitle")}</Text>
                          {waits.map(({ field, wait, label }) =>
                            <Group key={field} justify="space-between" gap="xs">
                              <Text size="sm" fw={500} truncate="end"
                                title={label} style={{ flex: "1 1 150px" }}>{label}</Text>
                              <Box w="min(370px, 100%)">
                                <RouteWaitFields step={wait} final fillWidth label={label}
                                  update={patch => update({ [field]: normalizeStationRouteWait({ ...wait, ...patch }) })}/>
                              </Box>
                            </Group>)}
                        </Stack>
                      </Paper>
                      {viaPanel(false)}
                      {viaPanel(true)}
                    </Stack>
                  </MovementFields>
                </Tabs.Panel>
                <Tabs.Panel value="events" pt="sm">
                  <MovementEventEditor readOnly={readOnly} loco={selectedLoco} places={places} actions={actions}
                    onChange={eventActions => update({ eventActions })}/>
                </Tabs.Panel>
              </Tabs>
            </Stack>
          </ScrollArea>
          {selectedLoco && skipped.length > 0 && !actionError && (
            <Text role="status" c="orange" size="sm" mah={72} style={{ overflowY: "auto" }}>
              {mt("evtBindingUnresolved")} {skipped.join(", ")}
            </Text>
          )}
          {(error || actionError || invalidWait || noDestination || pathMissing) && <Text role="alert" c="red" size="sm" mah={72} style={{ overflowY: "auto" }}>
            {error || actionError || (invalidWait ? mt("sequenceWaitRange", { block: invalidWait.label }) : mt(noDestination ? "stationNoDestination" : "stationShuttleNoReturn"))}
          </Text>}
          <Group justify="flex-end">
            <Button variant="default" disabled={saving} onClick={closeEditor}>{mt(readOnly ? "close" : "cancel")}</Button>
            {!readOnly && <Button loading={saving} disabled={!valid} onClick={() => void persist(layout.stationRoutes.some(r => r.id === draft.id) ? layout.stationRoutes.map(r => r.id === draft.id ? draft : r) : [...layout.stationRoutes, draft])}>{mt("movementSave")}</Button>}
          </Group>
        </Stack>}
      </AppModal>
    </>
  );
}
