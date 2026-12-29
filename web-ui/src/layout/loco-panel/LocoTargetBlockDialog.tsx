import CruisingSpeedInfo from "@/components/common/CruisingSpeedInfo";
import { movementText } from "@/components/movement/movementI18n";
import { Alert, Badge, Button, Group, Modal, Select, Slider, Stack, Text } from "@mantine/core";
import { closureSnapshot, subscribeClosures } from "../../services/blockClosures";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Loco } from "@domain/types";
import { wsClient } from "../../services/wsClient";
import { getBlockTargetLocoAddress } from "../../services/blockTargetLocoRuntime";
import { createMovementPage } from "../../domain/movement";
import { loadAutomationMovement } from "../../services/automationApi";
import { startTransientMovement } from "../../services/movementEngine";
import { getTrainTrackingState, subscribeTrainTrackingState } from "../../services/trainTrackingRuntime";
import { loadMovementLayout, buildMovementRouteCandidates, applyMovementRouteCandidate, type MovementRouteCandidate } from "../../services/movementRouteCatalog";
import { LayoutView } from "@/models/editor/core/LayoutView";
import { routeStartCheck } from "@/components/routes/routeValidation";
import { RouteIssue } from "@/components/routes/RouteIssue";

async function loadTargets() {
  const [document, data] = await Promise.all([loadAutomationMovement(), loadMovementLayout()]);
  const check = routeStartCheck(LayoutView.fromJSON(data));
  return buildMovementRouteCandidates(data, document).map(route => ({ ...route, issue: check(route) }));
}

type Props = { loco: Loco; opened: boolean; onClose: () => void };

export default function LocoTargetBlockDialog({ loco, opened, onClose }: Props) {
  const closures = useSyncExternalStore(subscribeClosures, closureSnapshot);
  const [tracking, setTracking] = useState(getTrainTrackingState);
  const [blockLocos, setBlockLocos] = useState<Record<string, number>>({});
  useEffect(() => wsClient.on("blockStateChanged", data => {
    const next: Record<string, number> = {};
    for (const [id, block] of Object.entries(data)) {
      if (!block || typeof block !== "object") continue;
      const item = block as { blockId?: string; locoAddress?: number };
      if (typeof item.locoAddress === "number" && item.locoAddress > 0) {
        next[String(item.blockId ?? id)] = item.locoAddress;
      }
    }
    setBlockLocos(next);
  }), []);
  const [candidates, setCandidates] = useState<Awaited<ReturnType<typeof loadTargets>>>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const speed = Math.min(loco.cruisingSpeed ?? 20, loco.maxSpeed || 126);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => subscribeTrainTrackingState(setTracking), []);

  const current = tracking.locos.find(item => item.locoAddress === loco.address);
  const sourceId = current?.currentBlockId ?? null;
  const validSource = tracking.enabled && tracking.active && tracking.ready
    && current?.confidence === "certain" && sourceId !== null;

  useEffect(() => {
    if (!opened) return;
    let cancelled = false;
    setError(null);
    setCandidates([]);
    setSelectedKey(null);
    if (!validSource) return;
    setLoading(true);
    void loadTargets()
      .then(routes => {
        if (cancelled) return;
        setCandidates(routes.filter(route =>
          route.fromBlockId === sourceId &&
          route.toBlockId !== sourceId &&
          route.locoDirection !== "unknown" &&
          route.blockPath.length >= 2
        ));
      })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [opened, sourceId, validSource, closures]);

  // Keep every generated path: two routes to the same destination may
  // use different via blocks and require different turnout settings.
  const availableRoutes = useMemo(() =>
    [...candidates].sort((a, b) =>
      a.toBlockName.localeCompare(b.toBlockName, undefined, { numeric: true }) ||
      a.blockPath.map(block => block.name).join(" → ").localeCompare(
        b.blockPath.map(block => block.name).join(" → "), undefined, { numeric: true }
      )
    ), [candidates]);

  const routeLabel = (route: MovementRouteCandidate) =>
    route.blockPath.map(block => block.name).join(" → ");

  // This is an informational pre-check, not movement authority. The server
  // remains responsible for final dispatcher/sensor safety decisions.
  const routeWarnings = (route: MovementRouteCandidate) => {
    const warnings: string[] = [];
    for (const block of route.blockPath.slice(1)) {
      const occupant = tracking.locos.find(item =>
        item.currentBlockId === block.id && item.locoAddress !== loco.address);
      const assigned = blockLocos[String(block.id)] ?? 0;
      const reserved = getBlockTargetLocoAddress(block.id);
      if (occupant || (assigned > 0 && assigned !== loco.address) ||
          (reserved > 0 && reserved !== loco.address)) {
        warnings.push(block.name);
      }
    }
    return [...new Set(warnings)];
  };

  const selected = availableRoutes.find(route => route.key === selectedKey);
  const close = () => { if (!starting) onClose(); };

  const start = async () => {
    if (!selected || selected.issue || !validSource || selected.fromBlockId !== sourceId || starting) return;
    setStarting(true);
    setError(null);
    try {
      const refreshed = await loadTargets();
      const matches = refreshed.filter(candidate => candidate.key === selected.key &&
        candidate.variantId === selected.variantId);
      if (matches.length !== 1) throw new Error(movementText("routeUnavailable"));
      if (matches[0]!.issue) throw new Error(matches[0]!.issue);
      // Re-check the train's live location before committing a route.
      const live = getTrainTrackingState();
      const tracked = live.locos.find(item => item.locoAddress === loco.address);
      if (!live.enabled || !live.active || !live.ready ||
          tracked?.confidence !== "certain" || tracked.currentBlockId !== sourceId) {
        throw new Error("The locomotive's current block changed. Reopen the dialog.");
      }
      const page = applyMovementRouteCandidate(createMovementPage(), matches[0]!);
      if (!page.routeRef) throw new Error("Selected route has no valid direction.");
      // One-off execution: never persist Drive to block under Saved Movements.
      page.id = `quick-route-loco-${loco.address}`;
      page.name = `Quick route · #${loco.address} · ${routeLabel(selected)}`;
      page.speed = speed;
      page.expectedLocoAddress = loco.address;
      await startTransientMovement(page);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  };

  return (
    <Modal opened={opened} onClose={close} title={`Drive locomotive #${loco.address} to block`} centered zIndex={600}>
      <Stack gap="md">
        <Text size="sm">Locomotive: <strong>{loco.name || `#${loco.address}`}</strong></Text>
        <Text size="sm">Current block: <strong>{current?.currentBlockName ?? "Unknown"}</strong></Text>
        {!validSource && <Alert color="orange">A confirmed current block and active train tracking are required. Automatic movement is not allowed while position is unknown.</Alert>}
        {validSource && !loading && availableRoutes.length === 0 && !error &&
          <Alert color="orange">No reachable destination was found in the generated route topology. Check the route network.</Alert>}
        {error && <Alert color="red">{error}</Alert>}
        <Select
          comboboxProps={{ withinPortal: true, zIndex: 650, position: "bottom", middlewares: { flip: true, shift: true } }}
          label="Destination block"
          placeholder={loading ? "Loading routes…" : "Select a reachable block"}
          data={availableRoutes.map(route => ({
            value: route.key,
            label: `${routeWarnings(route).length ? "⚠ " : ""}${routeLabel(route)}${routeWarnings(route).length ? " · Route not clear" : ""}`,
          }))}
          searchable
          clearable
          nothingFoundMessage="No reachable blocks"
          value={selectedKey}
          onChange={setSelectedKey}
          disabled={!validSource || loading || starting}
        />
        <RouteIssue message={selected?.issue} />
        {selected && <Group gap="xs" align="center">
          <Text size="xs" c="dimmed">Route: {routeLabel(selected)} · {selected.locoDirection}</Text>
          {routeWarnings(selected).length > 0 &&
            <Badge color="orange" variant="light">Route not clear: {routeWarnings(selected).join(", ")}</Badge>}
        </Group>}
        <div>
          <CruisingSpeedInfo speed={speed} />
        </div>
        <Group justify="flex-end">
          <Button variant="default" onClick={close} disabled={starting}>Cancel</Button>
          <Button color="teal" onClick={() => void start()} loading={starting} disabled={!selected || !!selected.issue || !validSource || loading}>Start</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
