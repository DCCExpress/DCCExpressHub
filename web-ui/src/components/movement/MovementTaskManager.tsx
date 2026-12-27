import { useTranslation } from "react-i18next";
import type { TrainDriverStatePayload } from "@/domain/wsTypes";
import { getSequentialMovementStates, subscribeSequentialMovementStates } from "../../services/sequentialMovementStates";
import { driverPauseMessage, resolveLocoTaskStatus, stationLegLabel, taskWaitReason } from "../../services/locoTaskStatus";
import { ActionIcon, Badge, Button, Group, Paper, Stack, Text, Tooltip, Divider, SimpleGrid, ScrollArea } from "@mantine/core";
import { IconX, IconPlayerStop, IconPlayerPlay } from "@tabler/icons-react";
import SequenceTaskActions from "./SequenceTaskActions";
import { currentSequenceLeg, SequenceBlockBadge } from "./SequenceProgress";
import "./MovementTaskManager.css";
import SequenceStatusBadges from "./SequenceStatusBadges";
import { useEffect, useState } from "react";
import type { MovementDocument } from "../../domain/movement";
import type { Loco } from "../../domain/domainTypes";
import type { LayoutView } from "../../models/editor/core/LayoutView";
import { BlockElement } from "../../models/editor/elements/BlockElement";
import LocoImage from "../loco/LocoImage";
import { wsClient } from "../../services/wsClient";
import {
  abortAllMovements, abortMovement, getMovementTaskStates, stopAllMovements, stopMovement, subscribeMovementTaskStates,
  type MovementEngineState,
} from "../../services/movementEngine";

type Task = { pageId: string; state: MovementEngineState };
type Lock = { address: number; ownerName: string; ownerId: string };
type Lease = { ownerId: string; ownerName: string; locoAddress: number; fromBlockId?: number; toBlockId?: number; sourceBlockId?: number; destinationBlockId?: number };
type Traffic = { locks: Lock[]; leases: Lease[]; routes: Lease[] };
const emptyTraffic: Traffic = { locks: [], leases: [], routes: [] };
type Props = { document: MovementDocument; locos: Loco[]; layout: LayoutView };

// Reuse the same classification for Dispatcher leases and SwitchMan locks.
function routeTypeForOwner(owner: Pick<Lease, "ownerId" | "ownerName">): "QR" | "SR" | "S2S" | null {
  const ownerId = owner.ownerId.toLowerCase();
  const ownerName = owner.ownerName.toLowerCase();
  if (ownerId.includes("sequence-step-") && ownerId.includes("-station-")) return "S2S";
  if (ownerId.includes("sequence-step-") || ownerName.includes("sequential movement"))
    return "SR";
  if (ownerId.includes("quick-route-loco-")) {
    return ownerId.includes("-station-") || ownerName.includes("station route")
      ? "S2S" : "QR";
  }
  if (ownerName.includes("station route") || ownerName.includes("station-to-station"))
    return "S2S";
  if (ownerName.includes("quick route")) return "QR";
  return null;
}

const driverLabels = {
  created: "ui.taskDriverCreated",
  running: "ui.movementStatusRunning",
  waiting: "ui.waiting",
  paused: "ui.driverPausedShort",
  stopping: "ui.movementStatusStopping",
} as const;

export default function MovementTaskManager({ document, locos, layout }: Props) {
  const { t } = useTranslation();
  const [tasks, setTasks] = useState<Task[]>(getMovementTaskStates);
  const [drivers, setDrivers] = useState<TrainDriverStatePayload[]>([]);
  const [sequences, setSequences] = useState(getSequentialMovementStates);
  const [traffic, setTraffic] = useState<Traffic>(emptyTraffic);
  const [loaded, setLoaded] = useState({ locks: false, dispatcher: false });
  const liveTraffic = loaded.locks && loaded.dispatcher;

  useEffect(() => subscribeMovementTaskStates(() => setTasks(getMovementTaskStates())), []);
  useEffect(() => subscribeSequentialMovementStates(() => setSequences(getSequentialMovementStates())), []);

  // The backend's initial broadcasts may arrive before the Tasks tab mounts.
  // Request authoritative snapshots on mount AND after every reconnect,
  // then keep them current with the normal change broadcasts.
  useEffect(() => {
    const unsubscribeMessages = wsClient.subscribeMessages(message => {
      const frame = message as unknown as {
        type?: string;
        data?: {
          action?: string;
          ok?: boolean;
          locks?: Lock[];
          leases?: Lease[];
          routes?: Lease[];
          extra?: { locks?: Lock[]; leases?: Lease[]; routes?: Lease[] } | null;
        };
      };
      if (frame.type === "trainDriverStateChanged") {
        const driver = frame.data as unknown as TrainDriverStatePayload;
        if (driver?.taskId) setDrivers(previous => [...previous.filter(t => t.taskId !== driver.taskId), driver]);
      } else if (frame.type === "trainDriverResponse" && frame.data?.action === "snapshot" && frame.data?.ok === true) {
        const states = (frame.data as unknown as { states?: TrainDriverStatePayload[] }).states;
        if (Array.isArray(states)) setDrivers(states);
      }
      const isSwitchManSnapshot =
        frame.type === "switchManResponse" &&
        frame.data?.action === "snapshot" &&
        frame.data.ok === true;
      const isDispatcherSnapshot =
        frame.type === "dispatcherResponse" &&
        frame.data?.action === "snapshot" &&
        frame.data.ok === true;

      if (frame.type === "switchManChanged" || isSwitchManSnapshot) {
        const locks = isSwitchManSnapshot ? frame.data?.extra?.locks : frame.data?.locks;
        if (Array.isArray(locks)) {
          setTraffic(previous => ({ ...previous, locks }));
          setLoaded(previous => ({ ...previous, locks: true }));
        }
      } else if (frame.type === "dispatcherChanged" || isDispatcherSnapshot) {
        const data = isDispatcherSnapshot ? frame.data?.extra : frame.data;
        if (Array.isArray(data?.leases) && Array.isArray(data?.routes)) {
          setTraffic(previous => ({ ...previous, leases: data.leases!, routes: data.routes! }));
          setLoaded(previous => ({ ...previous, dispatcher: true }));
        }
      }
    });

    const unsubscribeStatus = wsClient.subscribeStatus(status => {
      if (status !== "connected") {
        setDrivers([]);
        setTraffic(emptyTraffic);
        setLoaded({ locks: false, dispatcher: false });
        return;
      }

      const requestId = () =>
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `taskman-${Date.now()}`;
      wsClient.send({
        type: "switchManCommand",
        data: { action: "snapshot", requestId: requestId() },
      });
      wsClient.send({ type: "trainDriverCommand", data: { action: "snapshot", requestId: requestId() } });
      wsClient.send({
        type: "dispatcherCommand",
        data: { action: "snapshot", requestId: requestId() },
      });
    });

    return () => {
      unsubscribeMessages();
      unsubscribeStatus();
    };
  }, []);

  const active = tasks
    .filter(task => !task.pageId.startsWith("sequence-step-") &&
      (task.state.status === "running" || task.state.status === "stopping"))
    .sort((a, b) => (a.state.startedAt ?? 0) - (b.state.startedAt ?? 0));

  const activeSequences = sequences
    .filter(state => ["running", "waiting", "finishing"].includes(state.status))
    .map(state => {
      const task = state.locoAddress == null ? null : resolveLocoTaskStatus(state.locoAddress, tasks, [state], drivers);
      const movement = task?.movement?.pageId.startsWith("sequence-step-") ? task.movement : null;
      return { state, movement };
    });
  const blockNames = new Map(
    layout.getAllElements()
      .filter((element): element is BlockElement => element instanceof BlockElement)
      .map(block => [block.id, block.name.trim()] as const),
  );
  const blockLabel = (id: number | null | undefined, backendName?: string | null) => {
    if (id == null) return "?";
    const name = blockNames.get(id);
    return name && name !== "element" ? name : (backendName?.trim() || `#${id}`);
  };

  const reservations = [...traffic.leases, ...traffic.routes];
  const paused = new Map(drivers.filter(driver => driver.status === "paused").map(driver => {
    return [driver.movementId, driverPauseMessage(driver, t)] as const;
  }));
  // The counter and the explanation list must represent the same runs, once each.
  const waiting = [
    ...active.map(({ pageId, state }) => ({
      key: pageId, address: state.locoAddress,
      reason: paused.get(pageId) ?? taskWaitReason(null, state, blockLabel, t),
    })),
    ...activeSequences.map(({ state, movement }) => ({
      key: `sequence:${state.sequenceId}`, address: state.locoAddress,
      reason: taskWaitReason(state, movement?.state, blockLabel, t),
    })),
  ].filter(item => item.reason);

  return (
    <Stack h="100%" gap="xs" p="xs" style={{ minHeight: 0, overflow: "hidden" }}>
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <Text fw={600}>{t("ui.taskManagerTitle")}</Text>
          <Badge variant="light" color={active.length + activeSequences.length ? "green" : "gray"}>{active.length + activeSequences.length} {t("ui.active")}</Badge>
        </Group>
        <Group gap="xs" wrap="wrap">
          <Button size="xs" color="yellow" variant="light" leftSection={<IconPlayerStop size={14} />}
            disabled={!active.length && !activeSequences.length} onClick={() => stopAllMovements()}>
            {t("ui.movementStopAll")}
          </Button>
          <Button size="xs" color="red" variant="light" leftSection={<IconX size={14} />}
            disabled={!active.length && !activeSequences.length} onClick={() => abortAllMovements()}>{t("ui.movementAbortAll")}</Button>
        </Group>
      </Group>

      <ScrollArea type="auto" scrollbarSize={8} style={{ flex: "1 1 0", minHeight: 0 }}>
        <Stack gap="xs" pr="xs">
          <Paper withBorder p="sm" radius="sm">
        <Group justify="space-between" mb="xs">
          <Text size="sm" fw={600}>{t("ui.taskTrafficControl")}</Text>
          {!liveTraffic && <Badge size="xs" color="gray">{t("ui.taskAwaitingState")}</Badge>}
        </Group>
        <SimpleGrid cols={4} spacing="xs">
          {[
            { label: t("ui.taskMovements"), value: active.length + activeSequences.length },
            { label: t("ui.taskWaiting"), value: waiting.length },
            { label: t("ui.taskReservations"), value: loaded.dispatcher ? reservations.length : "—" },
            { label: t("ui.taskLocks"), value: loaded.locks ? traffic.locks.length : "—" },
          ].map(({ label, value }) => (
            <Stack key={label} gap={0} miw={0}>
              <Text size="lg" fw={700}>{value}</Text>
              <Text size="xs" c="dimmed" truncate title={label}>{label}</Text>
            </Stack>
          ))}
        </SimpleGrid>
        <Divider my="xs"/>
        <Text size="sm" fw={600}>Dispatcher</Text>
        {loaded.dispatcher && reservations.length === 0 && <Text size="xs" c="dimmed">{t("ui.taskNoReservations")}</Text>}
        <Stack className="taskman-dispatcher" gap={3}>
          {reservations.map((lease, index) => {
            const loco = locos.find(item => item.address === lease.locoAddress);
            const name = loco?.name?.trim() || t("ui.taskLoco");
            const from = blockLabel(lease.fromBlockId ?? lease.sourceBlockId);
            const to = blockLabel(lease.toBlockId ?? lease.destinationBlockId);
            const route = `${from} → ${to}`;
            const routeType = routeTypeForOwner(lease);
            return <Group key={lease.ownerId + index} gap={6} wrap="nowrap">
              {loco?.image && (
                <div className="taskman-dispatcher-image" aria-hidden="true">
                  <LocoImage locoId={loco.id} image={loco.image} name={name} width={52} height={18} />
                </div>
              )}
              <Text size="xs" fw={600} c="blue" truncate title={name}>{name}</Text>
              <Text size="xs" fw={600} c="blue" style={{ flexShrink: 0 }}>#{lease.locoAddress}</Text>
              <Text size="xs" title={route} maw="42%" style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                <Text span inherit truncate>{from}</Text>
                {" → "}
                <Text span inherit truncate>{to}</Text>
              </Text>
              {routeType && <Text size="xs" c="dimmed" fw={600} ml="auto">{routeType}</Text>}
            </Group>;
          })}
        </Stack>
        <Divider my="xs"/>
        <Text size="sm" fw={600}>SwitchMan</Text>
        {loaded.locks && traffic.locks.length === 0 && <Text size="xs" c="dimmed">{t("ui.taskNoLocks")}</Text>}
        {traffic.locks.map(lock => {
          const routeType = routeTypeForOwner(lock);
          // SwitchMan and Dispatcher share the exact same owner ID for a
          // reserved leg, so display the real locked section rather than the
          // full Movement name (which may span many more blocks).
          const lease = reservations.find(item => item.ownerId === lock.ownerId);
          const address = lease?.locoAddress;
          const name = address ? locos.find(loco => loco.address === address)?.name?.trim() : null;
          const owner = address ? `${name || t("ui.taskLoco")} #${address}` : null;
          const fromId = lease?.fromBlockId ?? lease?.sourceBlockId;
          const toId = lease?.toBlockId ?? lease?.destinationBlockId;
          const route = fromId != null && toId != null
            ? `${blockLabel(fromId)} → ${blockLabel(toId)}`
            : null;
          return <Group key={lock.address} justify="space-between" gap="xs" wrap="nowrap">
            <Badge size="xs" color="yellow">#{lock.address}</Badge>
            <Group gap={6} style={{ flex: 1, minWidth: 0, rowGap: 0 }}>
              {owner && <Text size="xs" fw={600} c="blue" truncate title={owner} maw="100%">{owner}</Text>}
              <Text size="xs" c={route ? "inherit" : "dimmed"} truncate maw="100%">
                {route ?? (routeType ? t("ui.taskAwaitingRoute") : lock.ownerName)}
              </Text>
            </Group>
            {routeType && <Text size="xs" c="dimmed" fw={600}>{routeType}</Text>}
          </Group>;
        })}
        {waiting.length > 0 && <>
          <Divider my="xs"/>
          <Text size="sm" fw={600}>{t("ui.taskWhyWaiting")}</Text>
          {waiting.map(({ key, address, reason }) => (
            <Text key={key} size="xs">#{address ?? "?"} · {reason}</Text>
          ))}
        </>}
      </Paper>

          {!active.length && !activeSequences.length && <Text c="dimmed" size="sm">{t("ui.taskNoMovements")}</Text>}
          {activeSequences.map(({ state, movement }) => {
            const definition = document.sequences.find(item => item.id === state.sequenceId);
            const loco = locos.find(item => item.address === state.locoAddress);
            const leg = currentSequenceLeg(definition, state, movement, layout);
            const reason = taskWaitReason(state, movement?.state, blockLabel, t, "card");
            const target = leg.target == null ? null : blockLabel(leg.target, movement?.state.targetBlockName);
            const stationLeg = stationLegLabel(state);
            return <Paper key={state.sequenceId} className="taskman-sequence" withBorder p="sm" radius="sm">
              <div className="taskman-sequence-content">
                <Stack gap={2} align="center" miw={0}>
                  <LocoImage locoId={loco?.id ?? ""} image={loco?.image} name={loco?.name} width={110} height={40}/>
                  <Text size="xs" fw={600} maw="100%" truncate title={loco?.name}>{loco?.name || t("ui.locomotive")}</Text>
                  <Text size="xs" c="dimmed">#{state.locoAddress ?? "?"}</Text>
                </Stack>
                <Stack className="taskman-sequence-info" gap={5} miw={0}>
                  <Text fw={600} size="sm" truncate title={state.name}>{state.name}</Text>
                  {stationLeg && <Text size="xs" truncate title={stationLeg}>{stationLeg}</Text>}
                  <Group className="taskman-sequence-status" gap={3}>
                    <SequenceStatusBadges state={state} />
                  </Group>
                  <Group gap={6} wrap="nowrap" mih={20}>
                    {leg.current != null && <SequenceBlockBadge waiting={state.status === "waiting"}
                      block={blockLabel(leg.current, state.status === "waiting" ? null : movement?.state.currentBlockName)} />}
                    {target && <Text size="sm" truncate title={target}>→ {target}</Text>}
                    {leg.seconds && <Text size="sm" style={{ whiteSpace: "nowrap" }}>
                      {t("ui.sequenceWaitDuration", { seconds: leg.seconds })}
                    </Text>}
                    {leg.current == null && !target && !leg.seconds &&
                      <Text size="xs" truncate>{t(state.info === "Approaching sequence start block" ? "ui.locoApproachStart" : "ui.locoPreparing")}</Text>}
                  </Group>
                </Stack>
                <div className="taskman-sequence-actions">
                  <SequenceTaskActions size="md" state={state} />
                </div>
              </div>
              <Text size="xs" fw={500} mt="xs" h="1lh" truncate title={reason || undefined}>
                {reason}
              </Text>
            </Paper>;
          })}
          {active.map(({ pageId, state }) => {
        const page = document.pages.find(item => item.id === pageId);
        const loco = locos.find(item => item.address === state.locoAddress);
        const driver = [...drivers]
          .filter(item => item.movementId === pageId)
          .sort((a, b) => b.createdAt - a.createdAt)
          .find((item): item is TrainDriverStatePayload & { status: keyof typeof driverLabels } =>
            Object.hasOwn(driverLabels, item.status));
        const isQuickRoute = pageId.startsWith("quick-route-loco-");
        const fullName = state.movementName || page?.name || (isQuickRoute
          ? t("ui.taskQuickRoute")
          : `${t("ui.taskMovement")} · ${pageId}`);
        // Existing quick routes use "Quick route · #12 · A1 → B1".
        // Keep the locomotive identity under its image, and show the path separately.
        const quickRouteMatch = isQuickRoute
          ? /^Quick route\\s*·\\s*(?:#\\d+\\s*·\\s*)?(.*)$/i.exec(fullName)
          : null;
        const isStationRoute = isQuickRoute && (pageId.includes("-station-") || fullName.startsWith("Station Route ·"));
        const title = isStationRoute ? fullName : isQuickRoute ? t("ui.taskQuickRoute") : fullName;
        const route = state.routeDescription?.trim() || quickRouteMatch?.[1]?.trim() || null;
        const taskStatus = state.locoAddress == null ? null : resolveLocoTaskStatus(
          state.locoAddress, tasks, sequences, drivers,
          id => blockLabel(id),
        );
        return (
          <Paper key={pageId} withBorder p="sm" radius="sm">
            <Group justify="space-between" align="center" wrap="nowrap">
              <Stack gap={2} align="center" style={{ width: 110, flexShrink: 0 }}>
                <LocoImage locoId={loco?.id ?? ""} image={loco?.image} name={loco?.name} width={110} height={40} />
                <Text size="xs" fw={600} ta="center" style={{ maxWidth: "100%" }} lineClamp={2}>
                  {loco?.name || t("ui.locomotive")}
                </Text>
                {state.locoAddress !== null && (
                  <Text size="xs" c="dimmed" ta="center">#{state.locoAddress}</Text>
                )}
              </Stack>
              <Stack gap={3} style={{ minWidth: 0, flex: 1 }}>
                <Text size="sm" fw={600} truncate>{title}</Text>
                <Group gap={6} wrap="wrap">
                  <Badge color={state.status === "stopping" ? "yellow" : "green"} size="xs">{t(state.status === "stopping" ? "ui.movementStatusStopping" : "ui.movementStatusRunning")}</Badge>
                  {driver && <Badge size="xs" variant="light" color={driver.status === "paused" ? "yellow" : "blue"}>
                    {t("ui.taskTrainDriver")} · {t(driverLabels[driver.status])}
                  </Badge> }
                  <Text size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>
                    {t("ui.movementSpeed")} {state.desiredSpeed}
                    {state.currentBlockId != null && (
                      <> · {blockLabel(state.currentBlockId, state.currentBlockName)}
                        {state.targetBlockId != null && <> → {blockLabel(state.targetBlockId, state.targetBlockName)}</>}
                      </>
                    )}
                  </Text>
                </Group>
                {route && <Text size="sm" fw={500} lineClamp={2}>{route}</Text>}
              </Stack>
              <Group gap={5} wrap="nowrap">
                {driver?.status === "paused" && (
                  <Tooltip label={t("ui.taskResumeDriver")}>
                    <ActionIcon aria-label={t("ui.taskResumeDriver")} variant="light" color="green"
                      onClick={() => wsClient.send({ type: "trainDriverCommand", data: {
                        requestId: `driver-resume-${Date.now()}`, action: "resume", taskId: driver.taskId,
                      } })}><IconPlayerPlay size={17} /></ActionIcon>
                  </Tooltip>
                )}
                <Tooltip label={t("ui.movementStop")}>
                  <ActionIcon aria-label={t("ui.movementStop")} variant="light" color="yellow"
                    disabled={state.status === "stopping"}
                    onClick={() => driver ? wsClient.send({type:"trainDriverCommand", data:{requestId:`driver-stop-${Date.now()}`,action:"stop",taskId:driver.taskId}}) : stopMovement(pageId)}><IconPlayerStop size={17} /></ActionIcon>
                </Tooltip>
                <Tooltip label={t("ui.movementAbortEstop")}>
                  <ActionIcon aria-label={t("ui.movementAbortEstop")} variant="light" color="red"
                    onClick={() => driver ? wsClient.send({type:"trainDriverCommand", data:{requestId:`driver-abort-${Date.now()}`,action:"abort",taskId:driver.taskId}}) : abortMovement(pageId)}><IconX size={17} /></ActionIcon>
                </Tooltip>
              </Group>
            </Group>
            {paused.has(pageId) ? (
              <Text size="xs" fw={500} mt="xs" c="orange">{paused.get(pageId)}</Text>
            ) : taskStatus && (
              <Text size="xs" fw={500} mt="xs" style={{ width: "100%" }}>
                {taskStatus.message}
                {taskStatus.progress ? ` (${taskStatus.progress})` : ""}
              </Text>
            )}
          </Paper>
        );
          })}
        </Stack>
      </ScrollArea>
    </Stack>
  );
}
