import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Badge, Button, Group, Paper, Stack, Switch, Text, TextInput, Tooltip,
  UnstyledButton, useComputedColorScheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconArrowBackUp, IconRefresh, IconRoute, IconTrash } from "@tabler/icons-react";
import AppModal from "@/components/common/AppModal";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import { sequenceCheckpoints, type SequentialMovementDefinition as Sequence } from "@/domain/movement";
import type { PersistedRouteTableEntry as Route } from "@/services/clientRouteGraphCache";
import RouteDirectionBadge from "./RouteDirectionBadge";
import SequenceMap from "./SequenceMap";
import type { SequenceEditorProps } from "./SequentialMovementEditorDialog";
import RouteWaitFields from "./RouteWaitFields";
import { appendMapVisit, mapRouteChoices, undoMapVisit } from "./sequenceMapSelection";
import { resolveRoute } from "./sequenceRouteRows";
import { routeTurnoutWarnings } from "@/services/layoutIntegrity";
import { RouteIssue, useRouteStartCheck, useTurnoutWarnings } from "./RouteIssue";

export default function SequenceMapEditorDialog(props: SequenceEditorProps) {
  return props.draft && <MapEditor {...props} draft={props.draft}/>;
}

function MapEditor({ draft, table, busy, layout, error, validationIssue, rowIssues, blockName,
  onChange, onClose, onSave }: SequenceEditorProps & { draft: Sequence }) {
  const mt = useMovementTranslation();
  const compact = useMediaQuery("(max-width: 850px)");
  const [selected, setSelected] = useState(0);
  const [target, setTarget] = useState<number>();
  const [hover, setHover] = useState<Route>();
  const [reversePreview, setReversePreview] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const { steps, segments } = draft;
  const current = steps.at(-1)?.blockId;
  const closed = segments.length > 0 && current === steps[0]?.blockId;
  const locked = busy || !!draft.repeat || steps.length >= 64;
  const choices = useMemo(() => locked ? new Map<number, Route[]>() : mapRouteChoices(table, current),
    [locked, table, current]);
  const variants = target === undefined ? undefined : choices.get(target);
  const legs = useMemo(() => segments.map(s => resolveRoute(table, s.routeRef)), [table, segments]);
  const routes = useMemo(() => legs.filter(r => r !== undefined), [legs]);
  const warnings = useTurnoutWarnings(layout);
  const checkStart = useRouteStartCheck(layout);
  const preview = hover && table.includes(hover) ? hover : variants?.[0];
  const blocked = routes.some(route => checkStart(route)) || (preview && checkStart(preview));
  const mapWarnings = routeTurnoutWarnings(warnings, [...routes, ...(preview ? [preview] : [])].flatMap(r => r.edgePath));
  const invalid = new Set([...rowIssues.keys()].map(i => segments[i]!.routeRef.toBlockId));
  const visits = sequenceCheckpoints(draft).map((step, i) => ({ ...step, returning: i >= steps.length }));
  const active = visits[selected];
  const editIndex = active?.returning ? visits.length - 1 - selected : selected;
  const step = steps[editIndex];
  const issue = error || (!table.length ? mt("routeGraphMissing") : validationIssue);
  const patch = (change: Partial<Sequence>) => onChange({ ...draft, ...change });
  const inspect = (index: number) => {
    setTarget(undefined);
    setHover(undefined);
    setReversePreview(false);
    setSelected(index);
  };
  const append = (route: Route) => {
    if (busy) return;
    const next = appendMapVisit(draft, route);
    // The clicked variant disappears or the clicked block becomes disabled.
    // Keep focus inside this dialog for the next undo shortcut.
    editor.current?.focus({ preventScroll: true });
    inspect(next.steps.length - 1);
    onChange(next);
  };
  const pick = (id: number) => {
    const options = choices.get(id);
    if (!options?.length) return;
    if (current === undefined || options.length === 1) append(options[0]!);
    else { setTarget(id); setHover(undefined); }
  };
  const undo = () => {
    if (busy) return;
    if (variants) return inspect(selected);
    if (!steps.length) return;
    editor.current?.focus({ preventScroll: true });
    inspect(Math.max(0, steps.length - 2));
    onChange(undoMapVisit(draft));
  };
  useLayoutEffect(() => {
    const box = list.current;
    const row = box?.children[selected] as HTMLElement | undefined;
    if (!box || !row || variants) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }, [selected, variants, visits.length]);

  const waitText = (visit: typeof visits[number], index: number) => {
    if (visit.returning && index === visits.length - 1) return mt("sequenceStop");
    if (visit.waitMode === "random") return visit.minSeconds + "–" + visit.maxSeconds + " s";
    if (visit.waitMode === "pass") return mt(index ? "sequencePass" : "sequenceNow");
    return visit.waitSeconds + " s";
  };
  const hint = variants ? mt("sequenceMapVariants") : !steps.length ? mt("sequenceMapStart")
    : draft.repeat ? mt("sequenceMapRepeat") : steps.length >= 64 ? mt("sequenceMapLimit")
    : !choices.size ? mt("sequenceMapEnd") : mt("sequenceMapNext", { block: blockName(current!) });
  const dim = "var(--mantine-color-dimmed)";
  const choiceColor = useComputedColorScheme("dark") === "dark" ? "var(--mantine-color-yellow-4)" : "#913400";
  const removeLabel = mt("sequenceMapRemoveLast", { block: current === undefined ? "" : blockName(current) });
  const rowStyle = { display: "block", width: "100%", borderRadius: 6, padding: "8px 10px", marginBottom: 4,
    border: "1px solid var(--mantine-color-default-border)" };

  return <AppModal opened draggable centered title={mt("sequenceMapTitle")}
    onClose={() => { if (!busy) { if (variants) inspect(selected); else onClose(); } }}
    closeOnClickOutside={false} size="min(1540px, 97vw)" yOffset="2dvh" xOffset="1.5vw"
    styles={{ content: { height: "96dvh", maxHeight: "96dvh", display: "flex", flexDirection: "column", overflow: "hidden" },
      body: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } }}>
    <Stack ref={editor} tabIndex={-1} gap="xs" style={{ flex: 1, minHeight: 0, outline: "none" }}
      onKeyDown={e => {
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
        e.stopPropagation();
        if (e.target instanceof HTMLInputElement && e.target.type !== "checkbox") return;
        e.preventDefault();
        if (!e.shiftKey) undo();
      }}>
      <div style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
        <Stack gap="xs" style={{ minHeight: compact ? 840 : 480, height: "100%" }}>
          <Group gap="md">
            <TextInput style={{ flex: 1, minWidth: 150 }} size="sm" aria-label={mt("name")}
              placeholder={mt("name")} value={draft.name} disabled={busy}
              onChange={e => patch({ name: e.currentTarget.value })}/>
            <Switch size="xs" label={mt("enabled")} checked={draft.enabled} disabled={busy}
              onChange={e => patch({ enabled: e.currentTarget.checked })}/>
            <Switch size="xs" color="teal" label={mt("sequenceShuttle")} checked={!!draft.shuttle}
              disabled={busy || !!variants || !segments.length || closed}
              onChange={e => {
                if (active?.returning) inspect(editIndex);
                patch({ shuttle: e.currentTarget.checked, repeat: !!draft.repeat && e.currentTarget.checked });
              }}/>
            <Switch size="xs" color="teal" label={mt("sequenceRepeat")} checked={!!draft.repeat}
              disabled={busy || !!variants || (!closed && !draft.shuttle)}
              onChange={e => patch({ repeat: e.currentTarget.checked })}/>
          </Group>
          <Text size="sm" fw={variants ? 700 : 500} role="status" px="xs" py={5}
            style={{ borderRadius: 6, color: variants ? choiceColor : undefined,
              background: variants ? "var(--mantine-color-orange-light)" : undefined,
              borderInlineStart: "4px solid " + (variants ? "var(--mantine-color-orange-5)" : "transparent") }}>
            {hint}
          </Text>
          <div style={{ display: "grid", gap: 12, flex: 1, minHeight: 0,
            gridTemplateColumns: compact ? "minmax(0,1fr)" : "minmax(0,1fr) 392px",
            gridTemplateRows: compact ? "minmax(280px, 1fr) 390px" : "minmax(0,1fr)" }}>
            <SequenceMap layout={layout} blockName={blockName} visits={visits} current={current}
              selected={selected} choices={choices} routes={routes} invalid={invalid}
              preview={preview} warnings={mapWarnings} reversePreview={reversePreview}
              pick={pick} inspect={inspect} hover={route => { setReversePreview(false); setHover(route); }}/>
            <Paper withBorder radius="md" p="xs" style={{ display: "flex", flexDirection: "column", minHeight: 0,
              borderColor: variants ? "var(--mantine-color-orange-5)" : undefined }}>
              <Group justify="space-between" mb="xs" gap="xs" wrap="nowrap">
                <Group gap={6} wrap="nowrap" style={{ color: variants ? choiceColor : undefined }}>
                  <IconRoute size={18} style={{ flexShrink: 0 }}/><Text size="sm" fw={700}>
                  {mt(variants ? "sequenceMapAlternatives" : "sequenceMapVisits")}</Text>
                  <Badge color={variants ? "orange" : "blue"} variant="light">{variants?.length ?? visits.length}</Badge>
                </Group>
                {variants && <Button size="compact-xs" variant="subtle" onClick={() => inspect(selected)}>{mt("back")}</Button>}
              </Group>
              {variants ? <div key="variants" style={{ overflowY: "auto" }}>
                {variants.map((route, i) => <UnstyledButton key={i} style={{ ...rowStyle,
                  background: (hover ?? variants[0]) === route ? "var(--mantine-color-teal-light)" : undefined }}
                  onPointerEnter={() => setHover(route)} onFocus={() => setHover(route)}
                  onClick={() => append(route)}>
                  <Group gap={6}><Badge circle>{i + 1}</Badge><RouteDirectionBadge direction={route.locoDirection}/></Group>
                  <Text size="sm" fw={600} mt={4}>{route.blockPath.map(b => blockName(b.id)).join(" → ")}</Text>
                  <Text size="xs" c="dimmed">{route.turnoutStates.map(t =>
                    "#" + t.address + " " + mt(t.closed ? "sequenceClosed" : "sequenceThrown")).join(" · ")}</Text>
                  <RouteIssue message={checkStart(route)}/>
                </UnstyledButton>)}
              </div> : <>
                <div ref={list} style={{ flex: 1, overflowY: "auto", position: "relative" }}>
                  {!visits.length && <Stack gap="xs">
                    <Text size="sm" c="dimmed">{mt("sequenceMapHelp")}</Text>
                    <Text size="sm" c="dimmed">{mt("sequenceDirectionHelp")}</Text>
                  </Stack>}
                  {visits.map((visit, i) => {
                    const leg = visit.returning ? visits.length - 1 - i : i - 1;
                    const route = legs[leg];
                    const removable = i === steps.length - 1;
                    return <div key={i} style={{ ...rowStyle, display: "flex", alignItems: "center", padding: 0,
                      borderColor: rowIssues.has(leg) ? "var(--mantine-color-red-6)" : i === selected ? "var(--mantine-color-blue-6)" : undefined,
                      background: i === selected ? "var(--mantine-color-blue-light)" : undefined }}
                      onPointerEnter={() => { setReversePreview(visit.returning); setHover(route); }}
                      onPointerLeave={() => { setReversePreview(false); setHover(undefined); }}>
                      <UnstyledButton aria-pressed={i === selected} onClick={() => inspect(i)}
                        style={{ flex: 1, minWidth: 0, padding: "8px 10px", overflowWrap: "anywhere" }}>
                        <Group justify="space-between" gap={4}>
                          <Group gap={6}>
                            <Badge circle color={visit.returning ? "violet" : "blue"}>{i + 1}</Badge>
                            <Text size="sm" fw={700}>{blockName(visit.blockId)}</Text>
                            {visit.returning ? <Badge color="violet" size="xs" variant="light">{mt("sequenceReturn")}</Badge>
                              : route && <RouteDirectionBadge direction={route.locoDirection}/>}
                          </Group>
                          <Text size="xs" fw={600}>{waitText(visit, i)}</Text>
                        </Group>
                        {route && <Text size="xs" mt={4} c="dimmed">
                          {(visit.returning ? [...route.blockPath].reverse() : route.blockPath).map(b => blockName(b.id)).join(" → ")}
                        </Text>}
                        {route && <RouteIssue message={checkStart(route)}/>}
                      </UnstyledButton>
                      {removable && <Tooltip label={removeLabel} withArrow>
                        <ActionIcon color="red" variant="light" size="sm" mr="xs"
                          aria-label={removeLabel} disabled={busy} onClick={undo}>
                          <IconTrash size={16}/>
                        </ActionIcon>
                      </Tooltip>}
                    </div>;
                  })}
                </div>
                {step && <Stack gap={6} pt="xs" style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
                  <Text size="sm" fw={700}>{mt("sequenceMapVisit", { number: selected + 1, block: blockName(step.blockId) })}
                    {" · "}{mt(selected ? "sequenceArrival" : "sequenceDeparture")}</Text>
                  {active?.returning && !editIndex ? <Text size="xs" c="dimmed">{mt("sequenceStop")}</Text> :
                    <RouteWaitFields key={editIndex} step={step} start={editIndex === 0} final={editIndex === steps.length - 1 && editIndex > 0}
                      update={change => patch({ steps: steps.map((s, i) => i === editIndex ? { ...s, ...change } : s) })}/>}
                  <Text size="xs" c="dimmed">{mt(draft.shuttle ? "sequenceShuttleHelp" : "sequenceMapWait")}</Text>
                </Stack>}
              </>}
            </Paper>
          </div>
          <Text size="xs" style={{ height: 38, overflowY: "auto", whiteSpace: "pre-line" }}
            role={issue || blocked ? "alert" : "note"} c={issue || blocked ? "red" : dim}>
            {issue || mt(blocked ? "routeDraftBlocked" : "sequenceMapLegend")}
          </Text>
        </Stack>
      </div>
      <Group justify="space-between" gap="xs">
        <Group gap={6}>
          <Button size="xs" variant="light" leftSection={<IconArrowBackUp size={16}/>}
            disabled={!steps.length || busy} onClick={undo}>{mt("sequenceMapUndo")}</Button>
          <Button size="xs" color="red" variant="subtle" leftSection={<IconRefresh size={16}/>}
            disabled={!steps.length || busy} onClick={() => {
              inspect(0);
              patch({ steps: [], segments: [], repeat: false, shuttle: false });
            }}>{mt("sequenceRestart")}</Button>
        </Group>
        <Group gap={6}>
          <Button variant="default" disabled={busy} onClick={onClose}>{mt("cancel")}</Button>
          <Button loading={busy} disabled={!segments.length || !draft.name.trim() || !!validationIssue || !table.length || !!variants}
            onClick={onSave}>{mt("movementSave")}</Button>
        </Group>
      </Group>
    </Stack>
  </AppModal>;
}
