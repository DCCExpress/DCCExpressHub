import SequenceProgress, { currentSequenceStepIndex } from "@/components/movement/SequenceProgress";
import SequencePathBadges from "./SequencePathBadges";
import { compileRows, openRows } from "./sequenceRouteRows";
import CruisingSpeedInfo from "@/components/common/CruisingSpeedInfo";
import { useEffect, useMemo, useState } from "react";
import {
  ActionIcon, Alert, Badge, Button, Collapse, Group, Menu, ScrollArea, Select,
  Paper, Stack, Table, Text, Tooltip,
} from "@mantine/core";
import { IconAlertTriangle, IconChevronDown, IconChevronUp, IconDotsVertical, IconEdit, IconPlayerPlay, IconPlayerStop, IconPlus, IconTrash, IconX, IconSquare, IconSquareCheck, IconRoute, IconCircleNumber1, IconRepeat } from "@tabler/icons-react";
import SequenceFinishButtons from "@/components/movement/SequenceFinishButtons";
import SequenceStatusBadges from "@/components/movement/SequenceStatusBadges";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { Loco } from "@/domain/domainTypes";
import { BlockElement } from "@/models/editor/elements/BlockElement";
import { currentRouteTable } from "@/services/clientRouteGraphCache";
import { reviewSequence, routeStartCheck } from "./routeValidation";
import { RouteIssue, useRouteTable, useRouteStartCheck } from "./RouteIssue";
import i18next from "i18next";
import { saveAutomationMovement } from "@/services/automationApi";
import { sequenceCommand } from "@/services/sequenceCommands";
import { wsApi } from "@/services/wsApi";
import { wsClient } from "@/services/wsClient";
import {
  sequenceCheckpoints, type MovementDocument, type SequentialMovementDefinition,
} from "@/domain/movement";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { publishMovementStartRejection } from "@/services/movementEngine";
import { stationShuttleError } from "@/services/stationShuttleError";
import { eventDetail, sequenceLegDetail, type LiveMovementTask } from "@/services/locoTaskStatus";
import AppModal from "@/components/common/AppModal";
import SequentialMovementEditorDialog from "@/components/routes/SequentialMovementEditorDialog";
import SequenceMapEditorDialog from "./SequenceMapEditorDialog";
import LocoImage from "@/components/loco/LocoImage";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import { MOVEMENT_CARD_ACTION_SIZE, MOVEMENT_CARD_ICON_SIZE } from "@/components/movement/movementCardActionSizing";

type Props = {
  layout: LayoutView;
  movements: MovementDocument;
  liveTasks: readonly LiveMovementTask[];
  locos: Loco[];
  onMovementsChange: (next: MovementDocument) => void;
  onPersistRouteTopology?: (() => Promise<void>) | undefined;
  presentation?: "cards" | "table" | undefined;
  allowCreate?: boolean;
};


export default function SequentialMovementsTab({ layout, movements, liveTasks = [], locos, onMovementsChange, onPersistRouteTopology, presentation = "table", allowCreate = true }: Props) {
  const mt = useMovementTranslation();
  // Read the live layout on each render; its block names can be edited in place
  // without replacing the LayoutView instance.
  const blocks = layout.blocks.elements
    .filter((e): e is BlockElement => e instanceof BlockElement)
    .map(e => ({ value: String(e.id), label: e.name?.trim() || `Block #${e.id}` }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const names = new Map(blocks.map(block => [Number(block.value), block.label]));
  const blockName = (id: number): string => names.get(id) ?? `Block #${id}`;
  // Runtime messages originate on the server with numeric block IDs.
  // Resolve every block reference against the current layout for display.
  const formatRuntimeMessage = (message: string | null | undefined): string =>
    message === "movement_route_topology_missing" || message === "movement_route_topology_incomplete" ? mt("routeGraphMissing") :
    message === "sequence_not_repeating" ? mt("sequenceNotRepeating") :
    message === "sequence_shuttle_unavailable" ? mt("sequenceShuttleUnavailable") :
    message === "sequence_shuttle_requires_open_path" ? mt("sequenceShuttleOpen") :
    message === "sequence_partial_route_unavailable" ? mt("sequencePartialUnavailable") :
    stationShuttleError(message ?? "")
      .replace(/^Running route (\d+\/\d+)$/, (_, progress: string) => mt("sequenceRunningRoute", { progress }))
      .replace(/^invalid_sequence_segment:\s*/i, "Invalid sequence segment — ")
      .replace(/^sequence_segment_requires_stop:\s*/i, "Sequence stop required — ")
      .replace(/\bblock\s+#(\d+)\b/gi, (_match, id: string) => blockName(Number(id)));
  // Each card's secondary details can be expanded independently.
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const toggleCardDetails = (id: string) =>
    setExpandedCards(current => ({ ...current, [id]: !current[id] }));
  const [startDialog, setStartDialog] = useState<{ sequenceId: string; mode: "current" | "approach" } | null>(null);
  const [startLoco, setStartLoco] = useState<string | null>(null);
  const [startStep, setStartStep] = useState<string | null>(null);
  const [draft, setDraft] = useState<SequentialMovementDefinition | null>(null);
  const [mapEditor, setMapEditor] = useState(false);
  const Editor = mapEditor ? SequenceMapEditorDialog : SequentialMovementEditorDialog;
  const [states, setStates] = useState<Record<string, SequentialMovementStatePayload>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editorRouteTable = useRouteTable(layout, !!draft || movements.sequences.length > 0);
  const checkStart = useRouteStartCheck(layout);
  const routeIssues = useMemo(() => new Map(movements.sequences.map(sequence =>
    [sequence.id, reviewSequence(sequence, editorRouteTable, blockName, false, checkStart).issue])),
    [movements.sequences, editorRouteTable, checkStart, i18next.language]);

  useEffect(() => {
    const unsubscribe = wsClient.on("sequentialMovementStateChanged", state => {
      if (!state.stationRouteId) setStates(current => ({ ...current, [state.sequenceId]: state }));
    });
    void wsApi.request("movementCommand",
      { requestId: `sequence-snapshot-${Date.now()}`, action: "sequenceSnapshot" },
      "movementResponse", response => response.action === "sequenceSnapshot", 10000)
      .then(response => {
        const extra = response.extra as unknown as { states?: SequentialMovementStatePayload[] } | undefined;
        if (extra?.states) setStates(current => ({
          ...current,
          ...Object.fromEntries(extra.states!.filter(state => !state.stationRouteId).map(state => [state.sequenceId, state])),
        }));
      })
      .catch(() => { /* Disconnected; the live subscription remains active. */ });
    return unsubscribe;
  }, []);

  const blank = (): SequentialMovementDefinition => ({
    id: `sequential-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: mt("sequenceTitle"), directionMode: "departure", enabled: true, speed: 20,
    steps: [], repeat: false, segments: [],
  });
  const editSequence = (sequence: SequentialMovementDefinition) => {
    setError(null);
    setMapEditor(false);
    try {
      setDraft(openRows(sequence, currentRouteTable(layout)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const draftReview = useMemo(() => draft ? reviewSequence(draft, editorRouteTable, blockName, true) : null,
    [draft, editorRouteTable, i18next.language]);
  const status = (id: string) => states[id];
  const closureWait = (state?: SequentialMovementStatePayload) =>
    state?.status === "waiting" && state.info?.startsWith("block_closed:")
      ? mt("closureWait", { block: state.info.slice("block_closed:".length) }) : "";
  const active = (id: string) => ["running", "waiting", "finishing"].includes(status(id)?.status ?? "");
  const activeSequence = movements.sequences.find(sequence => sequence.id === startDialog?.sequenceId);
  const assignedLocos = layout.blocks.elements
    .filter((block): block is BlockElement => block instanceof BlockElement && block.locoAddress > 0)
    .map(block => ({ address: block.locoAddress, blockId: block.id }))
    .filter((item, index, all) => all.findIndex(other => other.address === item.address) === index);
  // In current-block mode the loco must stand at a runnable checkpoint.
  const startCheckpoints = activeSequence ? sequenceCheckpoints(activeSequence) : [];
  const sequenceStartBlocks = new Set(
    startCheckpoints.slice(0, -1).map(step => step.blockId),
  );
  // Go-to-start must be executable as ONE physical Movement, not a series of
  // guessed connections. Match the backend ApproachRoute() requirements;
  // temporarily occupied/locked routes remain selectable (Dispatcher waits).
  const firstBlockId = activeSequence?.steps[0]?.blockId;
  const approachSourceBlocks = new Set(
    editorRouteTable
      .filter(route =>
        route.toBlockId === firstBlockId &&
        (route.locoDirection === "forward" || route.locoDirection === "reverse") &&
        route.blockPath.length >= 2 &&
        route.blockPath[0]?.id === route.fromBlockId &&
        route.blockPath[route.blockPath.length - 1]?.id === route.toBlockId)
      .map(route => route.fromBlockId),
  );
  const startCandidates = startDialog?.mode === "current"
    ? assignedLocos.filter(item => sequenceStartBlocks.has(item.blockId))
    : startDialog?.mode === "approach"
      ? assignedLocos.filter(item =>
          item.blockId === firstBlockId || approachSourceBlocks.has(item.blockId))
      : [];
  const selectedAssignment = startCandidates.find(item => String(item.address) === startLoco);
  const selectedLoco = locos.find(item => item.address === selectedAssignment?.address);
  const selectedLocoBlock = selectedAssignment?.blockId;
  const approachPaths = startDialog?.mode === "approach" && selectedLocoBlock && selectedLocoBlock !== firstBlockId
    ? editorRouteTable.filter(route => route.fromBlockId === selectedLocoBlock && route.toBlockId === firstBlockId &&
      route.locoDirection !== "unknown" && route.blockPath.length >= 2)
    : [];
  const approachIssue = approachPaths.length && approachPaths.every(route => checkStart(route))
    ? checkStart(approachPaths[0]!) : undefined;
  const startingSteps = startCheckpoints.flatMap((step, index) =>
    step.blockId === selectedLocoBlock && index < startCheckpoints.length - 1
      ? [{ value: String(index), label: `#${index + 1} · ${blockName(step.blockId)} → ${blockName(startCheckpoints[index + 1]!.blockId)}` }]
      : []);

  const persist = async (next: MovementDocument) => {
    setBusy(true);
    setError(null);
    try {
      await saveAutomationMovement(next);
      onMovementsChange(next);
      setDraft(null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!draft?.segments.length) return;
    if (!draft.name.trim()) { setError("Enter a sequence name."); return; }
    if (draft.repeat && !draft.shuttle && (!draft.steps[0]?.blockId || draft.steps[0].blockId !== draft.steps[draft.steps.length - 1]?.blockId)) {
      setError("Restart Sequence requires the last block to match the first block."); return;
    }
    if (draftReview?.issue) { setError(draftReview.issue); return; }
    try {
      // Recheck the selected physical variants against the latest graph at save time.
      const table = currentRouteTable(layout);
      const segments = compileRows(draft, table, blockName);
      const saved: SequentialMovementDefinition = { ...draft, name: draft.name.trim(), directionMode: "departure", waitBeforeStart: true, segments };
      await onPersistRouteTopology?.();
      await persist({
        ...movements,
        sequences: [...movements.sequences.filter(sequence => sequence.id !== saved.id), saved],
      });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const command = async (
    action: "sequenceStart" | "sequenceStop" | "sequenceAbort" | "sequenceFinish" | "sequenceFinishAfterCycle",
    sequenceId: string,
    start?: { startMode: "current" | "approach"; locoAddress: number; startStepIndex?: number },
  ) => {
    // Keep Stop and Abort available while the server acknowledges either flag.
    const blocking = action !== "sequenceFinishAfterCycle" && action !== "sequenceFinish";
    if (blocking) setBusy(true);
    setError(null);
    try {
      if (action === "sequenceStart") {
        const sequence = movements.sequences.find(item => item.id === sequenceId);
        if (!sequence) throw new Error(mt("missingSequence"));
        const issue = reviewSequence(sequence, currentRouteTable(layout), blockName, false, routeStartCheck(layout)).issue;
        if (issue) throw new Error(issue);
      }
      const response = await sequenceCommand(action, sequenceId, start);
      const extra = response.extra as unknown as { state?: SequentialMovementStatePayload } | undefined;
      if (extra?.state) setStates(current => ({ ...current, [sequenceId]: extra.state! }));
      if (action === "sequenceStart") setStartDialog(null);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (action === "sequenceStart") {
        publishMovementStartRejection({ name: movements.sequences.find(item => item.id === sequenceId)?.name ?? "" }, formatRuntimeMessage(message));
      } else setError(message);
    } finally { if (blocking) setBusy(false); }
  };

  const shuttleBadge = (sequence: SequentialMovementDefinition) => {
    if (!sequence.shuttle) return null;
    const state = status(sequence.id);
    const turn = sequence.steps.length;
    const returning = state && (state.stepIndex > turn ||
      (state.stepIndex === turn && state.status !== "waiting"));
    return <Badge size="xs" variant="light" color="teal">
      {mt("sequenceShuttle")}{state && active(sequence.id) &&
        ` · ${mt(returning ? "sequenceReturn" : "sequenceOutbound")}`}
    </Badge>;
  };

  const enabledSequenceCount = movements.sequences.filter(sequence => sequence.enabled).length;

  const sequenceControls = (sequence: SequentialMovementDefinition) => (
    <Group gap={4} wrap={presentation === "cards" ? "wrap" : "nowrap"}>
      <Tooltip label={sequence.enabled ? "Disable sequence" : "Enable sequence"}>
        <ActionIcon size={MOVEMENT_CARD_ACTION_SIZE}
          aria-label={sequence.enabled ? "Disable sequence" : "Enable sequence"}
          aria-pressed={sequence.enabled}
          color={sequence.enabled ? "teal" : "gray"}
          variant={sequence.enabled ? "light" : "subtle"}
          disabled={busy || active(sequence.id)}
          onClick={() => void persist({
            ...movements,
            sequences: movements.sequences.map(item =>
              item.id === sequence.id ? { ...item, enabled: !item.enabled } : item),
          })}
        >
          {sequence.enabled ? <IconSquareCheck size={MOVEMENT_CARD_ICON_SIZE}/> : <IconSquare size={MOVEMENT_CARD_ICON_SIZE}/>}
        </ActionIcon>
      </Tooltip>
      <Tooltip label="Start normally from first block">
        <ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} aria-label="Start sequence normally" color="green" variant="light"
          disabled={busy || !sequence.enabled || !!routeIssues.get(sequence.id) || active(sequence.id)}
          onClick={() => void command("sequenceStart", sequence.id)}><IconPlayerPlay size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon>
      </Tooltip>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} aria-label="More sequence start modes" color="blue" variant="light"
            disabled={busy || !sequence.enabled || !!routeIssues.get(sequence.id) || active(sequence.id)}>
            <IconDotsVertical size={MOVEMENT_CARD_ICON_SIZE}/>
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item onClick={() => { setStartLoco(null); setStartStep(null); setStartDialog({ sequenceId: sequence.id, mode: "current" }); }}>
            Start from current block
          </Menu.Item>
          <Menu.Item onClick={() => { setStartLoco(null); setStartStep(null); setStartDialog({ sequenceId: sequence.id, mode: "approach" }); }}>
            Go to starting block
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <SequenceFinishButtons state={status(sequence.id)} busy={busy}
        onFinish={action => void command(action, sequence.id)} />
      <Tooltip label="Stop"><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} aria-label="Stop sequence" color="yellow" variant="light"
        disabled={busy || !active(sequence.id)}
        onClick={() => void command("sequenceStop", sequence.id)}><IconPlayerStop size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
      <Tooltip label="Abort / E-STOP"><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} aria-label="Abort sequence" color="red" variant="light"
        disabled={busy || !active(sequence.id)}
        onClick={() => void command("sequenceAbort", sequence.id)}><IconX size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
      <Tooltip label="Edit"><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} aria-label="Edit sequence" color="violet" variant="light"
        disabled={busy}
        onClick={() => { editSequence(sequence); }}>
        <IconEdit size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
      <Tooltip label="Delete"><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} aria-label="Delete sequence" color="red" variant="light"
        disabled={busy || active(sequence.id)}
        onClick={() => { if (window.confirm(`Delete sequence "${sequence.name}"?`))
          void persist({ ...movements, sequences: movements.sequences.filter(item => item.id !== sequence.id) }); }}>
        <IconTrash size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
    </Group>
  );

  return <Stack gap="sm" style={{ height: "100%", minHeight: 0 }}>
    <Group justify="space-between" align="center" gap="xs" wrap="wrap">
      <Group gap="xs" align="center" wrap="wrap">
        <IconRoute size={17}/>
        <Text fw={700} size="sm">{mt("movementSavedSequences")}</Text>
        <Badge variant="light" color="violet">{movements.sequences.length}</Badge>
        <Badge variant="light" color={enabledSequenceCount > 0 ? "green" : "gray"}>
          {mt("movementEnabledCount", { count: enabledSequenceCount })}
        </Badge>
      </Group>
      <Group gap={6} wrap="nowrap">
        <Button size="xs" leftSection={<IconPlus size={14}/>} disabled={!allowCreate}
          onClick={() => { setError(null); setMapEditor(false); setDraft(blank()); }}>{mt("movementNew")}</Button>
        <Tooltip label={mt("sequenceMapNew")}>
          <Button size="xs" color="teal" leftSection={<IconRoute size={16}/>} disabled={!allowCreate}
            aria-label={mt("sequenceMapNew")}
            onClick={() => { setError(null); setMapEditor(true); setDraft(blank()); }}>{mt("movementNew")}</Button>
        </Tooltip>
      </Group>
    </Group>
    {error && <Alert color="red" variant="light" title="Sequence cannot start or save" icon={<IconAlertTriangle size={17}/>}> <Text size="sm">{formatRuntimeMessage(error)}</Text> </Alert>}
    <ScrollArea style={{ flex: 1, minHeight: 0 }} type="always">
      {presentation === "cards" ? (
        <Stack gap="sm">
          {movements.sequences.map(sequence => {
            const runtime = status(sequence.id);
            const wait = closureWait(runtime);
            const info = eventDetail(runtime ?? null, i18next.t) || formatRuntimeMessage(runtime?.info);
            const legDetail = expandedCards[sequence.id] && sequenceLegDetail(runtime, liveTasks, blockName, i18next.t);
            const currentStepIndex = currentSequenceStepIndex(sequence, runtime, layout);
            return <Paper key={sequence.id} withBorder radius="sm" p="sm"
              style={{ opacity: sequence.enabled ? 1 : 0.6 }}>
              <Stack gap="xs">
                {/* Keep the sequence name readable independently of the action toolbar. */}
                <Group gap="xs">
                  <Text fw={700} size="sm" style={{ overflowWrap: "anywhere" }}>
                    <span title={mt(sequence.repeat ? "sequenceRepeat" : "sequenceSingleRun")} style={{ display: "inline-flex", verticalAlign: "middle", marginRight: 6, padding: 3, borderRadius: 5, backgroundColor: "var(--mantine-color-blue-6)", color: "white" }}>{sequence.repeat ? <IconRepeat size={15} stroke={2.5}/> : <IconCircleNumber1 size={15} stroke={2.5}/>}</span>{sequence.name}
                  </Text>
                  <SequenceStatusBadges state={runtime} enabled={sequence.enabled} />
                </Group>
                <Group justify="space-between" align="center" gap="xs" wrap="nowrap">
                  {sequenceControls(sequence)}
                  <Tooltip label={expandedCards[sequence.id] ? "Hide details" : "Show details"}>
                    <ActionIcon
                      size={MOVEMENT_CARD_ACTION_SIZE}
                      aria-label={expandedCards[sequence.id] ? "Hide sequence details" : "Show sequence details"}
                      aria-expanded={Boolean(expandedCards[sequence.id])}
                      variant="subtle"
                      color="gray"
                      onClick={() => toggleCardDetails(sequence.id)}
                    >
                      {expandedCards[sequence.id] ? <IconChevronUp size={MOVEMENT_CARD_ICON_SIZE}/> : <IconChevronDown size={MOVEMENT_CARD_ICON_SIZE}/>}
                    </ActionIcon>
                  </Tooltip>
                </Group>
                <SequenceProgress sequence={sequence} runtime={runtime} currentStepIndex={currentStepIndex} blockName={blockName}>
                  {shuttleBadge(sequence)}
                </SequenceProgress>
                {wait ? <Text size="xs" c="orange">{wait}</Text> : <RouteIssue message={routeIssues.get(sequence.id)} />}
                <Collapse expanded={Boolean(expandedCards[sequence.id])}>
                  <Stack gap="xs" pt="xs">
                    <SequencePathBadges sequence={sequence} blockName={blockName}
                      runtime={runtime} currentStepIndex={currentStepIndex} />
                    {info && !wait && <Text size="xs" c="blue">{info}</Text>}
                    {legDetail && legDetail !== info && <Text size="xs">{legDetail}</Text>}
                    {runtime?.error && <Text size="xs" c="red">{formatRuntimeMessage(runtime.error)}</Text>}
                  </Stack>
                </Collapse>
              </Stack>
            </Paper>;
          })}
          {!movements.sequences.length && <Text ta="center" size="sm" c="dimmed">No sequential movements configured.</Text>}
        </Stack>
      ) : (
      <Table withTableBorder striped highlightOnHover>
        <Table.Thead><Table.Tr>
          <Table.Th>Name</Table.Th><Table.Th>Block sequence</Table.Th><Table.Th>{mt("movementCruiseSpeed")}</Table.Th>
          <Table.Th>Status</Table.Th><Table.Th>Actions</Table.Th>
        </Table.Tr></Table.Thead>
        <Table.Tbody>
          {movements.sequences.map(sequence => <Table.Tr key={sequence.id}>
            <Table.Td><Text fw={600} size="sm">{sequence.name}</Text>{shuttleBadge(sequence)}</Table.Td>
            <Table.Td>
              <SequenceProgress sequence={sequence} runtime={status(sequence.id)} blockName={blockName}
                currentStepIndex={currentSequenceStepIndex(sequence, status(sequence.id), layout)} />
              {!closureWait(status(sequence.id)) && <RouteIssue message={routeIssues.get(sequence.id)} />}
            </Table.Td>
            <Table.Td><CruisingSpeedInfo compact /></Table.Td>
            <Table.Td>
              <Group gap={4}><SequenceStatusBadges state={status(sequence.id)} enabled={sequence.enabled} /></Group>
              <Text size="xs" c="dimmed">{closureWait(status(sequence.id)) || eventDetail(status(sequence.id) ?? null, i18next.t) || formatRuntimeMessage(status(sequence.id)?.info ?? status(sequence.id)?.error)}</Text>
            </Table.Td>
            <Table.Td>{sequenceControls(sequence)}</Table.Td>
          </Table.Tr>)}
          {!movements.sequences.length && <Table.Tr><Table.Td colSpan={5}><Text size="sm" c="dimmed" ta="center">No sequential movements configured.</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
      )}
    </ScrollArea>
    <AppModal opened={startDialog !== null} size="sm" centered draggable
      title={startDialog?.mode === "current" ? "Start from current block" : "Go to starting block"}
      onClose={() => { if (!busy) setStartDialog(null); }}>
      {startDialog && activeSequence && <Stack gap="sm">
        <Select label="Locomotive / current block" placeholder="Select locomotive"
          data={startCandidates.map(item => {
            const loco = locos.find(candidate => candidate.address === item.address);
            return {
              value: String(item.address),
              label: `${loco?.name || `Loco #${item.address}`} · #${item.address} · ${blockName(item.blockId)}`,
            };
          })}
          renderOption={({ option }) => {
            const assignment = startCandidates.find(item => String(item.address) === option.value);
            const loco = locos.find(item => item.address === assignment?.address);
            return <Group gap="sm" wrap="nowrap">
              <LocoImage locoId={loco?.id ?? ""} image={loco?.image}
                name={loco?.name} width={100} height={38}/>
              <Stack gap={0} style={{ minWidth: 0 }}>
                <Text size="sm" fw={500} truncate>{loco?.name || `Loco #${assignment?.address ?? "?"}`}</Text>
                <Text size="xs" c="dimmed">#{assignment?.address ?? "?"} · {blockName(assignment?.blockId ?? 0)}</Text>
              </Stack>
            </Group>;
          }}
          searchable value={startLoco}
          nothingFoundMessage={startDialog.mode === "current"
            ? "No locomotive assigned to a runnable sequence block."
            : "No locomotive has a single saved route to the sequence start block."}
          onChange={value => { setStartLoco(value); setStartStep(null); }}/>
        {selectedAssignment && <Group gap="sm" wrap="nowrap" align="center">
          <LocoImage locoId={selectedLoco?.id ?? ""} image={selectedLoco?.image}
            name={selectedLoco?.name} width={150} height={56}/>
          <Stack gap={2} style={{ minWidth: 0 }}>
            <Text fw={600} size="sm">{selectedLoco?.name || `Loco #${selectedAssignment.address}`}</Text>
            <Text size="xs" c="dimmed">#{selectedAssignment.address} · {blockName(selectedAssignment.blockId)}</Text>
          </Stack>
        </Group>}
        {startDialog.mode === "current" &&
          <Select label="Start at sequence step" placeholder="Choose block occurrence"
            description="For repeated blocks, choose the exact position in the sequence."
            data={startingSteps} value={startStep} onChange={setStartStep}
            nothingFoundMessage="This locomotive is not in a runnable sequence block."/>}
        {startDialog.mode === "approach" &&
          <Text size="sm" c="dimmed">
            Only locomotives with a single saved route to {blockName(activeSequence.steps[0]!.blockId)}
            are listed (or those already there). A temporarily busy route can wait for Dispatcher authority.
            The sequence starts after arrival and the confirmed stop.
          </Text>}
        <RouteIssue message={routeIssues.get(activeSequence.id)} />
        <RouteIssue message={approachIssue} />
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setStartDialog(null)} disabled={busy}>Cancel</Button>
          <Button loading={busy}
            disabled={!!routeIssues.get(activeSequence.id) || !!approachIssue || !selectedAssignment || (startDialog.mode === "current" && startStep === null)}
            onClick={() => void command("sequenceStart", activeSequence.id, {
              startMode: startDialog.mode,
              locoAddress: Number(startLoco),
              ...(startDialog.mode === "current" ? { startStepIndex: Number(startStep) } : {}),
            })}>Start</Button>
        </Group>
      </Stack>}
    </AppModal>
    {draft && <Editor
      draft={draft}
      busy={busy}
      error={error ? formatRuntimeMessage(error) : null}
      layout={layout}
      movements={movements}
      table={editorRouteTable}
      blockName={blockName}
      validationIssue={draftReview?.issue ?? null}
      rowIssues={draftReview?.rows ?? new Map()}
      onChange={next => { setError(null); setDraft(next); }}
      onClose={() => setDraft(null)}
      onSave={() => void save()}
    />}
  </Stack>;
}
