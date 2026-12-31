import SurveyMapPanel, { SavedSurveyMaps } from "./SurveyMapPanel";
import { Tabs, Accordion, Alert, Badge, Button, Checkbox, Group, NumberInput, Paper, SegmentedControl, Select, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconRulerMeasure } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import type { SurveySample, SurveySpeedProfile } from "@/domain/wsTypes";
import type { Loco } from "@domain/types";
import { createMovementPage } from "@/domain/movement";
import { LayoutView } from "@/models/editor/core/LayoutView";
import { loadAutomationMovement } from "@/services/automationApi";
import { buildAutomationSensorCatalog } from "@/services/automationSensorCatalog";
import type { LiveMovementTask } from "@/services/locoTaskStatus";
import { abortMovement, startTransientMovement, stopMovement, surveyError, surveyProfiles, surveySensors } from "@/services/movementEngine";
import { applyMovementRouteCandidate, buildMovementRouteCandidates, loadMovementLayout } from "@/services/movementRouteCatalog";
import { getTrainTrackingState, subscribeTrainTrackingState } from "@/services/trainTrackingRuntime";
import { routeStartCheck } from "../routes/routeValidation";
import { useMovementTranslation } from "./movementI18n";

const gradeColors = { single: "gray", good: "green", fair: "yellow", outlier: "red" };

function Samples({ values }: { values: SurveySample[] }) {
  return <Group gap={4}>
    {values.map(({ speed, deviation, grade }, i) =>
      <Badge key={i} size="lg" radius="sm" variant="light" color={gradeColors[grade]}
        style={{ textTransform: "none", fontVariantNumeric: "tabular-nums" }}>
        {grade === "outlier" && "✕ "}{speed.toFixed(2)}
        {deviation != null && ` · ${deviation.toFixed(1)}%`}
      </Badge>)}
  </Group>;
}

function SavedSpeeds({ loco, refresh }: { loco: Loco; refresh: number | null }) {
  const t = useMovementTranslation();
  const [profiles, setProfiles] = useState<SurveySpeedProfile[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setFailed(false);
    void surveyProfiles(loco.address).then(rows => {
      if (current) setProfiles(rows.filter(row => row.locoId === loco.id));
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [loco.address, loco.id, refresh]);
  if (failed) return <Alert color="orange">{t("surveyProfilesFailed")}</Alert>;
  if (!profiles.length) return null;
  return <Accordion variant="separated">
    <Accordion.Item value="profiles">
      <Accordion.Control>{t("surveyProfiles")} · {loco.name} ({profiles.length})</Accordion.Control>
      <Accordion.Panel>
        <Stack gap="xs">
          {profiles.map(row => <Paper key={row.speedStep + String(row.forward)} withBorder p="xs">
            <Group gap="xs" justify="space-between">
              <Text fw={600} size="sm">DCC {row.speedStep} · {t(row.forward ? "surveyForward" : "surveyBackward")}</Text>
              <Text fw={700} size="sm">{row.mean.toFixed(2)} mm/s</Text>
            </Group>
            <Text size="xs" c="dimmed" mb={4}>{row.distanceMm} mm · {new Date(row.measuredAt).toLocaleString()}</Text>
            <Samples values={row.samples} />
          </Paper>)}
        </Stack>
      </Accordion.Panel>
    </Accordion.Item>
  </Accordion>;
}

async function routesFrom(block: number) {
  const [layout, document] = await Promise.all([loadMovementLayout(), loadAutomationMovement()]);
  const check = routeStartCheck(LayoutView.fromJSON(layout));
  const names = new Map(buildAutomationSensorCatalog(layout).map(s => [s.address, s.name]));
  return buildMovementRouteCandidates(layout, document)
    .filter(r => r.fromBlockId === block && r.toBlockId !== block && r.locoDirection !== "unknown")
    .map(r => ({ ...r, issue: check(r), names }));
}

export default function TrackSurveyTab(props: { locos: Loco[]; tasks: LiveMovementTask[] }) {
  const t = useMovementTranslation();
  const mapping = props.tasks.some(({ state }) => state.map && ["running", "stopping"].includes(state.status));
  return <Tabs defaultValue={mapping ? "map" : "reference"} keepMounted={false}>
    <Tabs.List>
      <Tabs.Tab value="reference" leftSection={<IconRulerMeasure size={17} />}>{t("surveyReference")}</Tabs.Tab>
      <Tabs.Tab value="map">{t("mapTab")}</Tabs.Tab>
      <Tabs.Tab value="saved">{t("mapArchive")}</Tabs.Tab>
    </Tabs.List>
    <Tabs.Panel value="reference" pt="sm"><ReferenceSurvey {...props} /></Tabs.Panel>
    <Tabs.Panel value="map" pt="sm"><SurveyMapPanel {...props} /></Tabs.Panel>
    <Tabs.Panel value="saved" pt="sm"><SavedSurveyMaps locos={props.locos} /></Tabs.Panel>
  </Tabs>;
}

function ReferenceSurvey({ locos, tasks }: { locos: Loco[]; tasks: LiveMovementTask[] }) {
  const t = useMovementTranslation();
  const [tracking, setTracking] = useState(getTrainTrackingState);
  useEffect(() => subscribeTrainTrackingState(setTracking), []);
  const [address, choose] = useState<string | null>(null);
  const loco = locos.find(l => String(l.address) === address);
  const tracked = tracking.locos.find(l => l.locoAddress === loco?.address);
  const source = tracking.enabled && tracking.ready && tracking.active && tracked?.confidence === "certain"
    ? tracked.currentBlockId : null;
  const [routes, setRoutes] = useState<Awaited<ReturnType<typeof routesFrom>>>([]);
  const [key, select] = useState<string | null>(null);
  const route = routes.find(r => r.key === key && r.fromBlockId === source);
  const [sensors, setSensors] = useState<Awaited<ReturnType<typeof surveySensors>>>([]);
  const [first, setFirst] = useState<string | null>(null);
  const [second, setSecond] = useState<string | null>(null);
  const [roundTrips, setRounds] = useState("3");
  const [mm, setMm] = useState<string | number>("");
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = "quick-route-loco-" + address + "-survey";
  const task = tasks.find(item => item.pageId === id)?.state;
  const running = task?.status === "running" || task?.status === "stopping";
  const speed = Math.min(loco?.cruisingSpeed ?? 20, loco?.maxSpeed || 126);
  const name = t("surveyTitle") + " · " + loco?.name + " #" + address;
  const page = useMemo(() => route && !route.issue && loco ? {
    ...applyMovementRouteCandidate(createMovementPage(), route), id, name, speed, expectedLocoAddress: loco.address,
  } : null, [route, id, name, speed, loco?.address]);

  useEffect(() => {
    let active = true;
    setRoutes([]); select(null); setError("");
    if (source && !running) void routesFrom(source)
      .then(rows => {
        if (!active) return;
        setRoutes(rows);
        if (!rows.length) setError(t("surveyNoRoutes"));
      })
      .catch(() => { if (active) setError(t("surveyLoad")); });
    return () => { active = false; };
  }, [source, address, running]);

  useEffect(() => {
    let active = true;
    setSensors([]); setFirst(null); setSecond(null); setMm(""); confirm(false);
    if (page) void surveySensors(page).then(rows => {
      if (active) {
        setSensors(rows);
        if (rows.length < 2) setError(t("surveyTooFew"));
        else if (rows.length === 2 && rows[0]!.position < rows[1]!.position) {
          setFirst(String(rows[0]!.address));
          setSecond(String(rows[1]!.address));
        }
      }
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : t("surveyLoad")); });
    return () => { active = false; };
  }, [page]);

  const option = ({ address }: { address: number }) => {
    const label = route?.names.get(address);
    return { value: String(address), label: label ? label + " · #" + address : "#" + address };
  };
  const options = sensors.filter(s => sensors.some(other =>
    other.address !== s.address && other.position >= s.position)).map(option);
  const from = sensors.find(s => s.address === Number(first));
  const ends = sensors.filter(s => from && s.address !== from.address && s.position >= from.position)
    .map(option);
  const to = sensors.find(s => s.address === Number(second));
  const returnValid = !!from?.reverse && !!to?.reverse && from.reverse !== to.reverse;
  const ready = !!page && !!from && ends.some(s => s.value === second) &&
    (roundTrips === "0" || returnValid) && Number(mm) > 0 && confirmed;
  async function start() {
    if (!page || !route || !ready || !source || busy || running) return;
    setBusy(true); setError(""); confirm(false);
    try {
      const current = (await routesFrom(source)).filter(r => r.key === key && r.variantId === route.variantId);
      if (current.length !== 1 || current[0]?.issue) throw new Error(current[0]?.issue || t("surveyInvalid"));
      await startTransientMovement(page, { first: Number(first), second: Number(second), distanceMm: Number(mm), roundTrips: Number(roundTrips), autoRetry: roundTrips === "3" });
    } catch (e) { setError(e instanceof Error ? e.message : t("surveyInvalid")); }
    finally { setBusy(false); }
  }
  return <Stack gap="sm" pr="xs">
    <Text size="sm" c="dimmed">{t("surveyHint")}</Text>
    <Select label={t("surveyLoco")} value={address} disabled={busy}
      data={locos.map(l => ({ value: String(l.address), label: l.name + " #" + l.address }))}
      onChange={choose} searchable />
    {loco && !running && <Group><Text size="sm">{t("surveySource")} · {source ? tracked?.currentBlockName : t("surveyUnknown")}</Text>
      <Badge>DCC {speed}</Badge></Group>}
    {source && !running && <>
      <Select label={t("surveyTarget")} value={key} disabled={busy} searchable
        data={routes.map((r, i) => ({
          value: r.key,
          label: (i + 1) + ". " + r.blockPath.map(b => b.name).join(" → ") +
            (r.turnoutStates.length ? " · " + r.turnoutStates.map(s => "#" + s.address + (s.closed ? " ↔" : " ↗")).join(" ") : ""),
        }))}
        onChange={value => { setError(""); select(value); }} />
      {route?.issue && <Alert color="orange">{route.issue}</Alert>}
      {page && sensors.length >= 2 && <>
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <Select label={t("surveyFirst")} disabled={busy} value={first} data={options}
            onChange={v => { setFirst(v); setSecond(null); setMm(""); confirm(false); }} />
          <Select label={t("surveySecond")} disabled={busy || !first} value={second} data={ends}
            onChange={v => { setSecond(v); setMm(""); confirm(false); }} />
        </SimpleGrid>
        <SegmentedControl fullWidth value={roundTrips} disabled={busy}
          data={[{ value: "0", label: t("surveyOnce") }, { value: "1", label: t("surveyOneRound") },
            { value: "3", label: t("surveyThreeRounds") }]}
          onChange={v => { setRounds(v); confirm(false); setError(""); }} />
        {from && to && <Group gap="sm">
          <Badge variant="light">{t("surveyOut")} · #{first} → #{second}</Badge>
          {roundTrips !== "0" && (returnValid
            ? <Badge color="teal" variant="light">{t("surveyBack")} · #{to.reverse} → #{from.reverse}</Badge>
            : <Alert color="orange">{t("surveyMarkers")}</Alert>)}
        </Group>}
        {roundTrips !== "0" && <Text size="xs" c="dimmed">{t("surveyTurnHint")}</Text>}
        <NumberInput label={t("surveyDistance")} value={mm} min={0} decimalScale={1} suffix=" mm" disabled={busy}
          onChange={v => { setMm(v); confirm(false); }} />
        {roundTrips === "3" && <Text size="sm" c="orange">{t("surveyRetryHint")}</Text>}
        <Checkbox label={t("surveyConfirm")} checked={confirmed} disabled={busy}
          onChange={e => confirm(e.currentTarget.checked)} />
        <Button onClick={() => void start()} disabled={!ready} loading={busy}>{t("surveyStart")}</Button>
      </>}
    </>}
    {error && <Alert color="red">{error}</Alert>}
    {tasks.filter(item => /^quick-route-loco-\d+-survey$/.test(item.pageId)).map(({ pageId, state }) => {
      const result = state.survey;
      const active = state.status === "running" || state.status === "stopping";
      const rounds = result?.reference.roundTrips ?? 0;
      return <Paper key={pageId} withBorder p="sm">
        <Text fw={600}>{state.movementName}</Text>
        <Text size="sm">{state.routeDescription}</Text>
        {result && <Stack gap={4} my="xs">
          <Text size="sm">{rounds === 0 && <>#{result.reference.first} → #{result.reference.second} · </>}{result.reference.distanceMm} mm · DCC {result.speedStep}</Text>
          {rounds > 0 && <>
            <Group gap="xs">
              {result.pass <= rounds * 2
                ? <Badge>{result.pass} / {rounds * 2}</Badge>
                : <Badge color="orange">{t("surveyRetry")} {Math.ceil((result.pass - rounds * 2) / 2)} / 2</Badge>}
              {active && <Text size="sm">{result.turning ? t("surveyTurning") :
                t(result.pass % 2 === 1 ? "surveyOut" : "surveyBack")}</Text>}
            </Group>
            {[
              { label: t("surveyOut"), forward: result.outboundForward, values: result.outboundSamples, mean: result.outboundMean },
              { label: t("surveyBack"), forward: !result.outboundForward, values: result.inboundSamples, mean: result.inboundMean },
            ].map(row => <Stack key={row.label} gap={3}>
              <Group gap="xs" justify="space-between">
                <Text size="sm">{row.label} · {t(row.forward ? "surveyForward" : "surveyBackward")}</Text>
                <Text size="sm" fw={600}>{t("surveyMean")} · {row.mean?.toFixed(2) ?? "—"} mm/s</Text>
              </Group>
              <Samples values={row.values ?? []} />
            </Stack>)}
            {rounds === 3 && <Text size="xs" c="dimmed">{t("surveyGrades")}</Text>}
            {active && result.retryPending && <Text size="sm" c="orange">
              {result.needsOutbound || result.needsInbound
                ? t("surveyRetry") + " · " + [result.needsOutbound && t("surveyOut"), result.needsInbound && t("surveyBack")].filter(Boolean).join(" + ")
                : t("surveyReturnHome")}
            </Text>}
          </>}
        </Stack>}
        {result?.saveStatus && <Text size="sm" fw={600} c={result.saveStatus === "saved" ? "teal" : "orange"}>
          {t(result.saveStatus === "saved" ? "surveySaved" : result.saveStatus === "unstable" ? "surveyUnstable" : "surveySaveFailed")}
        </Text>}
        {active ? <>
          <Text size="sm">{state.info}</Text>
          <Group grow mt="xs"><Button color="orange" onClick={() => stopMovement(pageId)}>{t("surveyStop")}</Button>
            <Button color="red" onClick={() => abortMovement(pageId)}>{t("surveyAbort")}</Button></Group>
        </> : state.error ? <Text c="orange">{surveyError(state.error)}</Text>
          : state.info === "Movement aborted" || state.info === "Movement stopped" ? <Text>{t("surveyStopped")}</Text>
          : !result?.mmPerSecond ? <Text c="orange">{t("surveyMissing")}</Text>
          : rounds === 0 ? <Text c="teal" fw={700}>{result.seconds?.toFixed(3)} s · {result.mmPerSecond.toFixed(2)} mm/s</Text>
          : result.inbound.length < rounds ? <Text c="orange">{t("surveyStopped")}</Text> : null}
      </Paper>;
    })}
    {loco && <SavedSpeeds key={loco.id} loco={loco} refresh={task?.stoppedAt ?? null} />}
  </Stack>;
}
