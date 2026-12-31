import { Loader, Alert, Badge, Button, Checkbox, Grid, Group, Paper, Progress, Select, Stack, Text } from "@mantine/core";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SurveyMapReport } from "@/domain/wsTypes";
import type { Loco } from "@domain/types";
import { LayoutView } from "@/models/editor/core/LayoutView";
import { currentRouteTable, type PersistedRouteTableEntry as Route } from "@/services/clientRouteGraphCache";
import type { LiveMovementTask } from "@/services/locoTaskStatus";
import { abortMovement, stopMovement, savedSurveyMaps, surveyError, surveyMapCommand } from "@/services/movementEngine";
import { loadMovementLayout } from "@/services/movementRouteCatalog";
import { getTrainTrackingState, subscribeTrainTrackingState } from "@/services/trainTrackingRuntime";
import SequenceMap from "../routes/SequenceMap";
import { useMovementTranslation } from "./movementI18n";

function Tour({ report, running }: { report: SurveyMapReport; running: boolean }) {
  const t = useMovementTranslation();
  const [layout, setLayout] = useState<LayoutView>();
  const [failed, setFailed] = useState(false);
  const [focus, setFocus] = useState<number>();
  useEffect(() => {
    let current = true;
    void loadMovementLayout().then(raw => {
      if (current) setLayout(LayoutView.fromJSON(raw));
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, []);
  const { paths, done } = report;
  const active = running && !report.turning ? done : -1;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = list.current;
    const row = container?.children[done];
    if (!running || !container || !row) return;
    const offset = row.getBoundingClientRect().top - container.getBoundingClientRect().top;
    if (offset < 0 || offset + row.clientHeight > container.clientHeight) container.scrollTop += offset;
  }, [done, running]);
  const table = useMemo(() => layout ? currentRouteTable(layout) : [], [layout]);
  const names = new Map(table.flatMap(r => [[r.fromBlockId, r.fromBlockName], [r.toBlockId, r.toBlockName]] as const));
  const mapped = paths.map(p => table.find(r => r.fromBlockId === p.from && r.toBlockId === p.to &&
    r.nodes.length === p.nodes.length && r.nodes.every((node, i) => node === p.nodes[i])));
  const colors = new Map<Route, string>();
  // Draw completed paths over planned ones, then the active route on top.
  for (const i of [...paths.keys()].reverse()) {
    const route = mapped[i];
    if (route && i !== active) colors.set(route, i < done ? "#12b886" : "#399aff");
  }
  const current = mapped[active];
  if (current) colors.set(current, "#ff922b");
  return <Stack gap="xs">
    <Group gap="xs">
      <Badge color="blue">{t("mapPlanned")} · {paths.length}</Badge>
      <Badge color="teal">{t("mapDone")} · {done}</Badge>
      <Badge color="gray" variant="light">{t("mapExcluded")} · {report.excluded}</Badge>
      <Text size="sm">DCC {report.speedStep} · {t("surveyForward")} {report.forwardSpeed.toFixed(2)} · {t("surveyBackward")} {report.reverseSpeed.toFixed(2)} mm/s</Text>
    </Group>
    <Progress color="teal" value={100 * done / paths.length} />
    {running && paths[done] && <Text fw={600} c="orange">{report.turning ? t("mapPause") + " · " : ""}
      {done + 1} / {paths.length} · {paths[done]?.name}</Text>}
    <Grid>
      <Grid.Col span={{ base: 12, md: 7 }}>
        {(failed || (layout && mapped.includes(undefined))) && <Alert color="orange">{t("mapDrawing")}</Alert>}
        {layout && <div style={{ height: 330 }}>
          <SequenceMap layout={layout} blockName={id => names.get(id) || "#" + id} visits={[]} selected={-1}
            current={paths[done]?.from ?? paths.at(-1)?.to} choices={new Map()} warnings={[]} invalid={new Set()}
            routes={[...colors.keys()]} surveyColors={colors} preview={focus == null ? undefined : mapped[focus]}
            reversePreview={false} pick={() => {}} inspect={() => {}} hover={() => {}} />
        </div>}
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 5 }}>
        <Stack ref={list} gap={6} mah={330} style={{ overflowY: "auto" }}>
          {paths.map((path, i) => <Paper key={i} withBorder p="xs" component="button" type="button"
            style={{ textAlign: "left", cursor: "pointer", flexShrink: 0 }}
            onMouseEnter={() => setFocus(i)} onMouseLeave={() => setFocus(undefined)}
            onFocus={() => setFocus(i)} onBlur={() => setFocus(undefined)} onClick={() => setFocus(i)}>
            <Group gap="xs">
              <Badge color={i < done ? "teal" : i === active ? "orange" : "blue"}>{i + 1}</Badge>
              <Text fw={600} size="sm">{path.name}</Text>
              <Text size="xs" c="dimmed">{t(path.forward ? "surveyForward" : "surveyBackward")}</Text>
            </Group>
            {!path.spans.length && <Text size="xs" c="dimmed">{t("mapTransit")}</Text>}
            {path.spans.map(({ first, second, mm, previousMm }) => <Text key={first} size="sm" style={{ fontVariantNumeric: "tabular-nums" }}>
              #{first} → #{second} · {mm == null ? "—" : mm.toFixed(1) + " mm"}
              {previousMm != null && <Text span size="xs" c="dimmed"> · {t("mapPrevious")} {previousMm.toFixed(1)} mm
                {mm != null && " (Δ " + (mm > previousMm ? "+" : "") + (mm - previousMm).toFixed(1) + " mm)"}</Text>}
            </Text>)}
          </Paper>)}
        </Stack>
      </Grid.Col>
    </Grid>
    <Text size="sm" c="dimmed">{t("mapEstimate")}</Text>
  </Stack>;
}

export function SavedSurveyMaps({ locos }: { locos: Loco[] }) {
  const t = useMovementTranslation();
  const [reports, setReports] = useState<SurveyMapReport[]>();
  const [selected, select] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void savedSurveyMaps().then(rows => {
      if (current) setReports(rows);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, []);
  if (failed) return <Alert color="orange">{t("mapFailed")}</Alert>;
  if (!reports) return <Loader size="sm" />;
  const report = reports.find(r => r.token === selected) ?? reports[0];
  if (!report) return <Text c="dimmed">{t("mapArchiveEmpty")}</Text>;
  return <Stack gap="sm">
    <Select label={t("mapArchive")} value={report.token} onChange={select} allowDeselect={false}
      data={reports.map(r => ({
        value: r.token,
        label: (locos.find(l => l.id === r.locoId)?.name || t("surveyLoco")) + " #" + r.address +
          " · DCC " + r.speedStep + " · " + r.paths.reduce((sum, p) => sum + p.spans.length, 0) +
          " " + t("mapDistances") + (reports.length > 1 ? " · " + r.layout.slice(0, 6) : "")
      }))} />
    <Tour key={report.token} report={report} running={false} />
  </Stack>;
}

export default function SurveyMapPanel({ locos, tasks }: { locos: Loco[]; tasks: LiveMovementTask[] }) {
  const t = useMovementTranslation();
  const [tracking, setTracking] = useState(getTrainTrackingState);
  useEffect(() => subscribeTrainTrackingState(setTracking), []);
  const live = tasks.find(({ state }) => state.map && ["running", "stopping"].includes(state.status));
  const [choice, choose] = useState<string | null>(() => {
    const recent = tasks.find(({ state }) => state.map)?.state.map;
    return recent ? String(recent.address) : null;
  });
  const address = live?.state.map?.address ?? Number(choice);
  const pageId = "quick-route-loco-" + address + "-map";
  const task = tasks.find(item => item.pageId === pageId)?.state;
  const tracked = tracking.locos.find(l => l.locoAddress === address);
  const source = tracking.enabled && tracking.ready && tracking.active && tracked?.confidence === "certain"
    ? tracked.currentBlockId : null;
  const [preview, setPreview] = useState<SurveyMapReport>();
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  useEffect(() => {
    if (address) choose(String(address));
    setPreview(undefined);
    confirm(false);
    setError("");
  }, [address, source, !!live]);
  const draft = !live && preview?.address === address && preview.paths[0]?.from === source ? preview : undefined;
  const report = draft ?? (task?.map?.locoId === locos.find(l => l.address === address)?.id || live ? task?.map : undefined);
  async function send(action: "previewMap" | "startMap" | "saveMap") {
    if (!address || busy || live) return;
    setBusy(true);
    setError("");
    confirm(false);
    try {
      const result = await surveyMapCommand(action, address, source ?? 0, report?.token);
      if (action === "saveMap") setSaved(report!.token);
      else setPreview(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("mapFailed"));
      setPreview(undefined);
    } finally { setBusy(false); }
  }
  return <Stack gap="sm">
    <Group align="end">
      {live ? <Text fw={700} pb={5}>{locos.find(l => l.address === address)?.name || t("surveyLoco")} #{address}</Text>
        : <Select label={t("surveyLoco")} value={address ? String(address) : null} disabled={busy} searchable
        data={locos.map(l => ({ value: String(l.address), label: l.name + " #" + l.address }))} onChange={choose} />}
      {live ? <>
        <Button color="orange" onClick={() => stopMovement(pageId)}>{t("surveyStop")}</Button>
        <Button color="red" onClick={() => abortMovement(pageId)}>{t("surveyAbort")}</Button>
      </> : <>
        {!!address && <Text size="sm" pb={6}>{t("surveySource")} · {source ? tracked?.currentBlockName : t("surveyUnknown")}</Text>}
        <Button variant="light" disabled={!source || busy} onClick={() => void send("previewMap")}>{t("mapPreview")}</Button>
      </>}
    </Group>
    {!live && <Text size="sm">{t("mapHint")}</Text>}
    {error && <Alert color="red">{error}</Alert>}
    {!live && !draft && !error && task?.error && <Alert color="orange">{surveyError(task.error)}</Alert>}
    {report && <>
      <Tour key={report.token} report={report} running={!!live} />
      {draft ? <Group justify="space-between">
        <Checkbox style={{ flex: "1 1 270px" }} label={t("surveyConfirm")} checked={confirmed} disabled={busy}
          onChange={e => confirm(e.currentTarget.checked)} />
        <Button disabled={!confirmed || busy} onClick={() => void send("startMap")}>{t("surveyStart")}</Button>
      </Group> : !live && report.finished && task?.status === "idle" ?
        <Button color="teal" disabled={busy || report.token === saved} onClick={() => void send("saveMap")}>
          {t(report.token === saved ? "mapSaved" : "mapSave")}
        </Button> : !live && !task?.error && <Text c="orange">{t("surveyStopped")}</Text>}
    </>}
  </Stack>;
}
