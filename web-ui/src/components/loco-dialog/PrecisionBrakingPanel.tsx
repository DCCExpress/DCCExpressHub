import { BrakingInfo } from "../movement/BrakeDiagnostics";
import locoI18n from "i18next";
import { Alert, Badge, Button, Card, Checkbox, Group, NumberInput, Select, Stack, Table, Text } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import AppModal from "@/components/common/AppModal";
import type { Loco } from "@domain/types";
import PrecisionBrakingRouteSelector, { type BrakingRouteSelection } from "./PrecisionBrakingRouteSelector";
import PrecisionBrakingDiagram, { CurrentStopDiagram } from "./PrecisionBrakingDiagram";
import { brakingMeasurementMode, brakingPositionCheck, brakingRouteDistance, trialLocomotiveLength, trialSettingsChanged } from "@domain/brakingTrialSettings";

type Point = { dccStep: number; direction: string; millimetersPerSecond: number; samples: number; baselineStoppingDistanceMm?: number | null; estimatedDecelerationMmS2?: number | null; lastTargetMm?: number | null; lastErrorMm?: number; nextHold?: { seconds: number; reason: string } | null; verifiedCoastMmS?: number | null };

function directionLabel(direction: string | null) {
  return direction === "forward" ? locoI18n.t("locoEditor.forward") : direction === "reverse" ? locoI18n.t("locoEditor.reverse") : "—";
}

function StopError({ error, target }: { error: number | null | undefined; target: number | null | undefined }) {
  if (error == null) return <>—</>;
  const deviation = Math.abs(error);
  const rating = deviation <= 10 ? locoI18n.t("locoEditor.excellent") : deviation <= 20 ? locoI18n.t("locoEditor.good") : locoI18n.t("locoEditor.outside");
  return <Group gap={4}>
    <Text size="sm">{error.toFixed(1)} mm{target != null && target > 0 && ` (${(100 * deviation / target).toFixed(1)}%)`}</Text>
    <Badge color={deviation <= 20 ? "green" : "orange"} size="sm">{rating}</Badge>
  </Group>;
}
type State = {
  targetBlockId?: number; targetBlockName?: string; targetBlockLengthMm?: number;
  status: string; error: string | null; locoId: string | null; locoAddress: number | null;
  sensorAddress: number | null; direction: string | null; speedStep: number | null;
  speedMmPerSecond: number | null; targetDistanceMm: number | null; actualDistanceMm: number | null;
  profile: Point[]; commandedRampSeconds?: number; holdReason?: string | null; reedMode?: boolean;
  canApprove: boolean; skipped: boolean; pendingBaseline: string | null; referenceSpeedMmS: number | null;
};

function RecordedError({ point, training }: { point: Point; training: boolean }) {
  return training && point.samples === 1
    ? <Badge variant="light">{locoI18n.t("precisionBrakingMeasurement.baseline")}</Badge>
    : <StopError error={point.lastErrorMm} target={point.lastTargetMm} />;
}

function nextHoldLabel(point: Point, pendingBaseline?: string | null) {
  if (point.direction === pendingBaseline) return locoI18n.t("precisionBrakingMeasurement.baseline");
  return point.nextHold ? point.nextHold.seconds.toFixed(3) + " s" : "—";
}

function MeasurementComparison({ state, front }: { state: State; front?: number | null }) {
  const target = state.targetDistanceMm;
  const speed = state.speedMmPerSecond;
  const baseline = state.holdReason === "baseline";
  const error = !baseline && front != null && target != null ? front - target : null;
  const previous = state.profile.find(p => p.dccStep === state.speedStep && p.direction === state.direction);
  const reference = baseline ? front : previous?.baselineStoppingDistanceMm;

  return <Table.ScrollContainer minWidth={790}>
    <Table striped verticalSpacing={6}>
      <Table.Thead><Table.Tr>
        <Table.Th>{locoI18n.t("locoEditor.direction_dcc")} {state.speedStep}</Table.Th><Table.Th>mm/s</Table.Th>
        <Table.Th>{locoI18n.t("locoEditor.target_mm")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.front_mm")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.error")}</Table.Th>
        <Table.Th>{locoI18n.t("locoEditor.base_front_mm")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.next_hold")}</Table.Th>
      </Table.Tr></Table.Thead>
      <Table.Tbody>
        {["forward", "reverse"].map(direction => {
          const point = state.profile.find(p => p.direction === direction && p.dccStep === state.speedStep);
          const measured = point?.lastTargetMm != null && point.lastErrorMm != null
            ? point.lastTargetMm + point.lastErrorMm : null;
          return <Table.Tr key={direction}>
            <Table.Td>{directionLabel(direction)} · {point ? "#" + point.samples : "—"}</Table.Td>
            {point ? <>
              <Table.Td>{point.millimetersPerSecond.toFixed(1)}</Table.Td>
              <Table.Td>{point.lastTargetMm?.toFixed(1) ?? "—"}</Table.Td>
              <Table.Td>{measured?.toFixed(1) ?? "—"}</Table.Td>
              <Table.Td><RecordedError point={point} training /></Table.Td>
              <Table.Td>{point.baselineStoppingDistanceMm?.toFixed(1) ?? "—"}</Table.Td>
              <Table.Td>{nextHoldLabel(point, state.pendingBaseline)}</Table.Td>
            </> : <Table.Td colSpan={6}>{locoI18n.t("locoEditor.no_recorded_measurement_yet")}</Table.Td>}
          </Table.Tr>;
        })}
        {front !== undefined && <Table.Tr h="4rem" bg="var(--mantine-color-blue-light)">
          <Table.Td><Text fw={700} size="sm">{directionLabel(state.direction)} {locoI18n.t("locoEditor.preview")}</Text></Table.Td>
          <Table.Td>{speed?.toFixed(1) ?? "—"}</Table.Td>
          <Table.Td>{target?.toFixed(1) ?? "—"}</Table.Td>
          <Table.Td>{front?.toFixed(1) ?? "—"}</Table.Td>
          <Table.Td><StopError error={error} target={target} /></Table.Td>
          <Table.Td>{reference?.toFixed(1) ?? "—"}</Table.Td>
          <Table.Td>—</Table.Td>
        </Table.Tr>}
      </Table.Tbody>
    </Table>
  </Table.ScrollContainer>;
}

const holdNotes: Record<string, string> = {
  get verifying() { return locoI18n.t("precisionBrakingMeasurement.verifying"); },
  get missing_input() { return locoI18n.t("locoEditor.speed_could_not_be_measured_stop_the"); },
  get speed_changed() { return locoI18n.t("locoEditor.approach_speed_changed_by_more_than_5"); },
  get inconsistent() { return locoI18n.t("locoEditor.the_measured_position_is_shorter_than_the"); },
  get too_fast() { return locoI18n.t("locoEditor.an_immediate_stop_overshoots_the_target_reduce"); },
  get invalid_duration() { return locoI18n.t("locoEditor.the_calculated_delay_cannot_be_timed_check"); },
  get invalid_geometry() { return locoI18n.t("locoEditor.the_target_would_exceed_the_available_block"); },
};
type SavedProfile = {
  validated: boolean; updatedAt: string | null; samples: number; rawSamples?: number; profile: Point[];
  canConfirmSolo?: boolean; confirmationToken?: string | null;
};


function trialError(message?: string | null) {
  if (message === "braking_sensor_distance_required") return locoI18n.t("locoEditor.enter_the_travel_distance_between_the_two");
  if (message && ["braking_measurement_inconsistent", "braking_confirm_position", "braking_verification_pending",
      "braking_start_at_endpoint", "braking_both_directions_required", "braking_skip_required",
      "braking_baseline_request_unavailable", "braking_locomotive_only_required", "braking_engine_changed"].includes(message))
    return locoI18n.t("precisionBrakingMeasurement." + message);
  return message ?? locoI18n.t("locoEditor.precision_braking_request_failed");
}

async function request(path: string, data?: unknown): Promise<State> {
  const init: RequestInit = {
    cache: "no-store",
    method: path ? "POST" : "GET",
  };
  if (data !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(data);
  }
  const response = await fetch("/api/precision-braking" + path, init);
  const value = await response.json();
  if (!response.ok || value.ok === false) throw new Error(trialError(value.message));
  return value as State;
}

async function savedProfileRequest(locoId: string, confirmationToken?: string): Promise<SavedProfile> {
  const path = confirmationToken ? "confirm-solo" : "profile";
  const response = await fetch("/api/precision-braking/" + path, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(confirmationToken ? { locoId, confirmationToken, confirmSolo: true } : { locoId }),
  });
  const result = await response.json();
  if (!response.ok || result.ok === false)
    throw new Error(result.message ?? locoI18n.t("locoEditor.could_not_load_saved_braking_profile"));
  return result as SavedProfile;
}

type PanelProps = {
  loco: Loco;
  savedLoco: Loco | undefined;
  saving: boolean;
  onPatch: (patch: Partial<Loco>) => void;
};

export default function PrecisionBrakingPanel(props: PanelProps) {
  // Never reuse a previous locomotive's pending requests or operator confirmations.
  return <LocomotiveTrial key={props.loco.id} {...props} />;
}

function LocomotiveTrial({ loco, savedLoco, saving, onPatch }: PanelProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<State | null>(null);
  const [savedProfile, setSavedProfile] = useState<SavedProfile | null>(null);
  const [savedLoading, setSavedLoading] = useState(true);
  const [savedError, setSavedError] = useState("");
  const [soloConfirmed, setSoloConfirmed] = useState(false);
  const [soloResult, setSoloResult] = useState<"success" | "error" | null>(null);
  const settingsChanged = trialSettingsChanged(loco, savedLoco);
  const savedLength = savedLoco && trialLocomotiveLength(savedLoco);
  useEffect(() => {
    let mounted = true;
    setSavedProfile(null);
    setSavedLoading(true);
    setSavedError("");
    setSoloResult(null);
    void savedProfileRequest(loco.id)
      .then(profile => { if (mounted) setSavedProfile(profile); })
      .catch(e => { if (mounted) setSavedError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (mounted) setSavedLoading(false); });
    return () => { mounted = false; };
  }, [loco.id, savedLoco?.address, savedLoco?.invert, savedLoco?.cruisingSpeed, savedLoco?.maxSpeed,
    savedLoco?.trainDetectionOffsetMm, savedLength]);

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedRoute, setSelectedRoute] = useState<BrakingRouteSelection | null>(null);
  const speedStep = loco.cruisingSpeed ?? Math.min(20, loco.maxSpeed || 126);
  const [scale, setScale] = useState<"H0" | "TT" | "N">("H0");
  const scaleRatio = { H0: 87, TT: 120, N: 160 }[scale];
  const realSpeedKmh = (mmPerSecond: number) => mmPerSecond * scaleRatio * 0.0036;
  const [distance, setDistance] = useState<number | string>(200);
  const [measuredOverlap, setMeasuredOverlap] = useState<number | string>("");
  const [confirmPosition, setConfirmPosition] = useState(false);
  useEffect(() => {
    setMeasuredOverlap("");
    setConfirmPosition(false);
  }, [loco.id, state?.status, state?.direction, state?.targetBlockId]);
  const [confirmed, setConfirmed] = useState(false);
  // Braking trial UI preferences are local to this browser and locomotive.
  // They do not change decoder CVs, speed calibration or saved trial data.
  const prefsKey = `dcc-express-hub:precision-braking:${loco.id}`;
  const savePreference = (key: "distance" | "scale", value: number | string) => {
    try {
      const previous = JSON.parse(window.localStorage.getItem(prefsKey) ?? "{}") as Record<string, unknown>;
      window.localStorage.setItem(prefsKey, JSON.stringify({ ...previous, [key]: value }));
    } catch { /* Storage can be blocked; keep the live setting. */ }
  };
  useEffect(() => {
    try {
      const prefs = JSON.parse(window.localStorage.getItem(prefsKey) ?? "{}") as Record<string, unknown>;
      setScale(prefs.scale === "TT" || prefs.scale === "N" ? prefs.scale : "H0");
      if (typeof prefs.distance === "number" && prefs.distance >= 10 && prefs.distance <= 10000)
        setDistance(prefs.distance);
      else setDistance(200);
    } catch {
      setDistance(200);
    }
  }, [prefsKey]);
  const refresh = useCallback(async () => {
    try { setState(await request("")); } catch { /* backend may be offline */ }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const action = async (path: string, data?: unknown) => {
    setBusy(true); setError("");
    try {
      setState(await request(path, data));
      if (path === "/measure" || path === "/start") setMeasuredOverlap("");
      // Training retires the current step only. Approval persists the new trials.
      // Refresh from the disk-backed endpoint after either transition.
      if (path === "/start" || path === "/abort" || path === "/approve" ||
          (path === "/measure" && !!(data as { approve?: boolean } | undefined)?.approve)) {
        setSavedProfile(null);
        setSavedLoading(true);
        try {
          setSavedProfile(await savedProfileRequest(loco.id));
          setSoloResult(null);
          setSavedError("");
        } catch (e) {
          setSavedError(e instanceof Error ? e.message : String(e));
        } finally {
          setSavedLoading(false);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const active = state?.locoId === loco.id &&
    ["preparing", "armed", "braking", "measure", "recorded", "saving", "return_preparing", "returning"].includes(state.status);
  const other = state && ["preparing", "armed", "braking", "measure", "recorded", "saving", "return_preparing", "returning"].includes(state.status) && state.locoId !== loco.id;
  const recorded = active && state?.status === "recorded";
  const soloToken = savedProfile?.canConfirmSolo ? savedProfile.confirmationToken : null;
  const soloDisabled = !state || active || !!other || settingsChanged || busy || saving || savedLoading;
  useEffect(() => {
    setSoloConfirmed(false);
  }, [soloToken, settingsChanged, active, other]);
  useEffect(() => {
    if (!active) setConfirmed(false);
  }, [active, settingsChanged]);
  const confirmSolo = async () => {
    if (soloDisabled || !soloToken || !soloConfirmed) return;
    setBusy(true);
    setSoloConfirmed(false);
    setSoloResult(null);
    try {
      const profile = await savedProfileRequest(loco.id, soloToken);
      setSavedProfile(profile);
      setSavedError("");
      setSoloResult(profile.validated ? "success" : "error");
    } catch {
      setSoloResult("error");
    } finally {
      setBusy(false);
    }
  };
  const locomotiveLength = trialLocomotiveLength(loco);
  const blockLength = selectedRoute?.blockLengthMm ?? 0;
  const desiredFrontGap = Number(distance);
  const targetDistance = blockLength - desiredFrontGap;
  const sourceBlockLength = selectedRoute?.sourceBlockLengthMm ?? 0;
  // Both endpoints must fit the uncoupled locomotive and the front clearance.
  const fitsDestination = (length: number) => length > 0 && locomotiveLength > 0 &&
    Number.isFinite(desiredFrontGap) && desiredFrontGap >= 0 &&
    length - desiredFrontGap >= locomotiveLength &&
    length - desiredFrontGap >= 10 && length - desiredFrontGap <= 10000;
  const startBlockers: string[] = [];
  if (settingsChanged)
    startBlockers.push(t("locoEditor.save_before_braking_trial"));
  if (!confirmed) startBlockers.push(locoI18n.t("locoEditor.confirm_that_the_test_track_is_isolated"));
  if (state?.reedMode) startBlockers.push(locoI18n.t("locoEditor.reed"));
  const sensorDistanceMm = loco.precisionBraking?.sensorDistanceMm ?? 0;
  if (!Number.isFinite(sensorDistanceMm) || sensorDistanceMm <= 0)
    startBlockers.push(locoI18n.t("locoEditor.enter_the_travel_distance_between_the_two"));
  if (!selectedRoute) startBlockers.push(locoI18n.t("locoEditor.routeRequired"));
  if (selectedRoute && !fitsDestination(sourceBlockLength))
    startBlockers.push(t("locoEditor.fit", {block: "A", length: sourceBlockLength || "—", train: locomotiveLength, gap: desiredFrontGap}));
  if (selectedRoute && !fitsDestination(blockLength))
    startBlockers.push(t("locoEditor.fit", {block: "C", length: blockLength || "—", train: locomotiveLength, gap: desiredFrontGap}));
  if (!Number.isInteger(Number(speedStep)) || Number(speedStep) < 1 || Number(speedStep) > 126)
    startBlockers.push(locoI18n.t("locoEditor.approach_speed_must_be_a_dcc_step"));
  if (other) startBlockers.push(locoI18n.t("locoEditor.another_locomotive_has_an_active_braking_trial"));
  if (active) startBlockers.push(locoI18n.t("locoEditor.this_locomotive_already_has_an_active_braking"));
  if (busy) startBlockers.push(locoI18n.t("locoEditor.a_braking_request_is_being_processed"));
  const targetEndpoint = state?.targetBlockId === selectedRoute?.routeRef.fromBlockId
    ? selectedRoute?.fromName : state?.targetBlockId === selectedRoute?.routeRef.toBlockId
      ? selectedRoute?.toName : undefined;
  const targetName = state?.targetBlockName?.trim() || targetEndpoint?.trim() || "—";
  const measuredBlockLength = state?.targetBlockLengthMm ?? 0;
  // Measure from the entry boundary to the leading end of the locomotive.
  const frontPosition = measuredOverlap === "" ? NaN : Number(measuredOverlap);
  const rearPosition = frontPosition - locomotiveLength;
  const frontGap = measuredBlockLength - frontPosition;
  const rearGap = rearPosition;
  const { baseline, skip, refinement, verifying, canApproveWithSample } = brakingMeasurementMode(state);
  const acceptsDistance = baseline || refinement;
  const pendingHint = state?.pendingBaseline
    ? t("precisionBrakingMeasurement.pendingBaseline", { direction: directionLabel(state.pendingBaseline) })
    : verifying ? t("precisionBrakingMeasurement.braking_verification_pending") : null;
  const measurementConsistent = acceptsDistance && measuredBlockLength > 0 && locomotiveLength > 0 &&
    Number.isFinite(frontPosition) && frontPosition > 0 && frontPosition <= 20000 &&
    (state?.speedMmPerSecond ?? 0) > 0;
  const currentPoint = state?.profile.find(p => p.dccStep === state.speedStep && p.direction === state.direction);
  const check = refinement ? brakingPositionCheck(frontPosition, state?.speedMmPerSecond ?? 0,
    state?.commandedRampSeconds ?? 0, currentPoint?.nextHold?.reason === "verifying" || !!currentPoint?.verifiedCoastMmS) : null;
  const canRecord = measurementConsistent && !busy && (!check || (!check.blocked && confirmPosition));
  // Display persisted history, or show the previous in-memory session
  // if this Hub process still holds samples that were never approved.
  const showingTraining = active && state?.locoId === loco.id;
  const sessionPreview = !showingTraining && !savedProfile?.samples &&
    state?.locoId === loco.id && (state?.profile.length ?? 0) > 0;
  const displayedProfile = showingTraining || sessionPreview
    ? state?.profile ?? []
    : savedProfile?.profile ?? [];

  return <Stack gap="md">
    <Group justify="flex-end">
      <Button component="a" variant="subtle" size="xs"
        href={`https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=${locoI18n.resolvedLanguage ?? "en"}#locomotives-precision-braking`}
        target="_blank" rel="noopener noreferrer">
        {locoI18n.t("locoEditor.f_kez_si_cv_be_ll_t")} </Button>
    </Group>
    {!active && soloToken && <Alert color="orange" title={t("precisionBrakingMeasurement.restoreTitle", {
      name: loco.name, address: loco.address, step: speedStep,
    })}>
      <Stack gap="sm">
        <Text size="sm">{t("precisionBrakingMeasurement.restoreHint")}</Text>
        {settingsChanged && <Text size="sm">{t("locoEditor.save_before_braking_trial")}</Text>}
        <Checkbox label={t("precisionBrakingMeasurement.restoreConfirmation")}
          checked={soloConfirmed} disabled={soloDisabled} onChange={event => setSoloConfirmed(event.currentTarget.checked)} />
        <Button style={{ alignSelf: "flex-start" }} disabled={soloDisabled || !soloConfirmed} onClick={() => void confirmSolo()}>
          {t("precisionBrakingMeasurement.restore")}
        </Button>
      </Stack>
    </Alert>}
    {!active && soloResult === "error" && <Alert color="red" role="alert">{t("precisionBrakingMeasurement.restoreFailed")}</Alert>}
    {!active && soloResult === "success" && !settingsChanged &&
      <Alert color="green">{t("locoEditor.operator_approved_braking_profile_is_saved")}</Alert>}
    <BrakingInfo />
    <Alert color="orange" title={locoI18n.t("locoEditor.isolated_test_track_only")}>
      {locoI18n.t("locoEditor.trials_issue_physical_locomotive_speed_commands_directly")}</Alert>
    <Card withBorder p="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <Text fw={700}>{locoI18n.t("locoEditor.precision_braking_trial")}</Text>
          <Badge color={active ? "orange" : "gray"}>{t("locoEditor." + (state?.status ?? "offline"), { defaultValue: state?.status ?? "—" })}</Badge>
        </Group>
        {other && <Alert color="orange">{locoI18n.t("locoEditor.another_locomotive_is_being_calibrated")}</Alert>}
        <Group justify="flex-end">
          <Select label={locoI18n.t("locoEditor.scale")} w={160} value={scale}
            data={[{ value: "H0", label: "H0 (1:87)" }, { value: "TT", label: "TT (1:120)" }, { value: "N", label: "N (1:160)" }]}
            onChange={value => {
              if (value === "H0" || value === "TT" || value === "N") {
                setScale(value);
                savePreference("scale", value);
              }
            }} />
        </Group>
        <PrecisionBrakingDiagram
          sensorDistanceMm={sensorDistanceMm}
          locomotiveLengthMm={locomotiveLength}
          blockLengthMm={blockLength}
          sourceBlockLengthMm={selectedRoute?.sourceBlockLengthMm ?? 0}
        />
        <PrecisionBrakingRouteSelector locoId={loco.id} savedRouteRef={loco.precisionBraking?.routeRef}
          selected={selectedRoute} disabled={!!active || !!other || busy}
          onSelect={route => {
            setSelectedRoute(route);
            if (route) {
              onPatch({
                precisionBraking: {
                  ...loco.precisionBraking,
                  routeRef: route.routeRef,
                  sensorDistanceMm: brakingRouteDistance(loco.precisionBraking, route.routeRef),
                  updatedAt: new Date().toISOString(),
                },
              });
            }
          }} />
        <NumberInput
          label={t("locoEditor.measurementTravel") + " (mm)" + (selectedRoute ? " · " + selectedRoute.label : "")}
          description={t("locoEditor.travel_from_start_off_to_destination_on") + ". " +
            t("locoEditor.use_only_if_the_start_section_clears")}
          min={1}
          max={100000}
          value={sensorDistanceMm || ""}
          disabled={!!active || !!other || busy}
          onChange={value => {
            const sensorDistanceMm = Number(value);
            if (!Number.isFinite(sensorDistanceMm) || sensorDistanceMm < 0) return;
            onPatch({
              precisionBraking: {
                ...loco.precisionBraking,
                sensorDistanceMm,
                updatedAt: new Date().toISOString(),
              },
            });
          }}
        />
        <Text size="sm">{t("locodialog.loco_cruising_speed")} · DCC {speedStep}</Text>
        <Text size="xs">{locoI18n.t("locoEditor.a_block")} {sourceBlockLength || "—"} {locoI18n.t("locoEditor.mm_c_block")} {blockLength || "—"} {locoI18n.t("locoEditor.mm_train")} {locomotiveLength} mm</Text>
        <NumberInput label={locoI18n.t("locoEditor.desired_front_clearance_to_block_end_mm")} value={distance}
          onChange={v => { setDistance(v); savePreference("distance", v); }}
          min={0} max={10000} disabled={!!active} />
        {selectedRoute && fitsDestination(sourceBlockLength) && fitsDestination(blockLength) && <Text size="xs" c="dimmed">{locoI18n.t("locoEditor.the_backend_detects_whether_the_locomotive_is")}</Text>}
        <Checkbox checked={confirmed} onChange={event => setConfirmed(event.currentTarget.checked)}
          label={locoI18n.t("locoEditor.i_confirm_the_track_is_physically_isolated")} disabled={!!active} />
        {!active && startBlockers.length > 0 && <Alert color="orange" title={locoI18n.t("locoEditor.why_start_trial_is_disabled")}>
          <Stack gap={4}>
            {startBlockers.map(reason => <Text size="sm" key={reason}>• {reason}</Text>)}
          </Stack>
        </Alert>}
        <Group>
          {!active && <Button disabled={saving || startBlockers.length > 0}
            loading={busy} onClick={() => void action("/start", {
              locoId: loco.id, locoAddress: loco.address, routeRef: selectedRoute?.routeRef,
              speedStep: Number(speedStep), returnSpeedStep: Number(speedStep),
              targetDistanceMm: targetDistance,
              targetFrontClearanceMm: desiredFrontGap,
              sensorDistanceMm,
              isolatedTestTrackConfirmed: confirmed,
              locomotiveOnlyConfirmed: confirmed,
            })}>{locoI18n.t("locoEditor.start_trial")}</Button>}
          {recorded && <Button disabled={busy} onClick={() => void action("/continue")}>{locoI18n.t("locoEditor.continue_trial")}</Button>}
          {active && <>
            <Button color="green" disabled={busy || !recorded || !state?.canApprove} onClick={() => void action("/approve")}>{locoI18n.t("locoEditor.finish")}</Button>
            <Button color="red" variant="outline" disabled={busy} onClick={() => void action("/abort")}>{locoI18n.t("locoEditor.abort")}</Button>
          </>}
          <Button color="red" onClick={() => void action("/estop")}>E-STOP</Button>
        </Group>
        {active && <Text size="sm">{locoI18n.t("locoEditor.reference_sensor")} {state?.sensorAddress} {locoI18n.t("locoEditor.approach")} {state?.speedMmPerSecond?.toFixed(1) ?? "—"} mm/s ({state?.speedMmPerSecond != null ? realSpeedKmh(state.speedMmPerSecond).toFixed(1) : "—"} {locoI18n.t("locoEditor.km_h_target")} {state?.targetDistanceMm} {locoI18n.t("locoEditor.mm_hold_before_speed_0")} {state?.commandedRampSeconds?.toFixed(3) ?? "—"} s</Text>}
        {active && !recorded && state?.holdReason && holdNotes[state.holdReason] &&
          <Alert color="orange">{holdNotes[state.holdReason]}</Alert>}
        {state?.status === "preparing" && active &&
          <Alert color="blue">{locoI18n.t("locoEditor.validating_selected_route_locomotive_and_turnout_positions")}</Alert>}
        {state?.status === "armed" && active && <Alert color="blue">{locoI18n.t("locoEditor.locomotive_moving_braking_begins_on_sensor_on")}</Alert>}
        {state?.status === "braking" && active && <Alert color="blue">{locoI18n.t("locoEditor.waiting_to_send_speed_0_do_not")}</Alert>}
        {recorded && <Stack gap="xs">
          <Alert color={verifying || state.skipped ? "orange" : "blue"}>
            {state.skipped && <Text size="sm">{t("precisionBrakingMeasurement.skipped")}</Text>}
            {pendingHint ?? (!state.skipped && (state.canApprove
              ? t("locoEditor.measurement_recorded_continue_trial_starts_the_return")
              : t("precisionBrakingMeasurement.braking_both_directions_required")))}
          </Alert>
          {!state.pendingBaseline && <Group gap="sm">
            <Button size="xs" variant="light" disabled={busy} onClick={() => void action("/rebaseline")}>
              {t("precisionBrakingMeasurement.requestBaseline", { direction: directionLabel(state.direction) })}
            </Button>
            <Text size="xs" c="dimmed" style={{ flex: "1 1 18rem" }}>{t("precisionBrakingMeasurement.requestHint")}</Text>
          </Group>}
        </Stack>}
        {state?.status === "measure" && active && <AppModal opened onClose={() => {}}
          withCloseButton={false} closeOnEscape={false} closeOnClickOutside={false}
          title={[t("locoEditor.precision_braking_trial"), directionLabel(state.direction), targetName, state.targetDistanceMm + " mm"].join(" · ")} size="64rem" centered draggable
          styles={{
            content: { height: acceptsDistance ? "min(47rem, 94dvh)" : "min(28rem, 94dvh)", display: "flex", flexDirection: "column", overflow: "hidden" },
            body: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: "var(--mantine-spacing-sm)" },
          }}>
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
            <Stack gap="xs">
              <Group>
                {skip && <Badge variant="light" color="orange">{t("precisionBrakingMeasurement.guard")}</Badge>}
                {acceptsDistance && <Badge variant="light" color={baseline ? "blue" : "teal"}>
                  {baseline ? t("precisionBrakingMeasurement.baseline") : t("precisionBrakingMeasurement.refinement")}
                </Badge>}
                <Text size="sm" fw={600}>{t("precisionBrakingMeasurement.speeds", {
                  current: state.speedMmPerSecond?.toFixed(2) ?? "—", reference: state.referenceSpeedMmS?.toFixed(2) ?? "—",
                })}</Text>
              </Group>
              {!acceptsDistance ? <>
                <Alert color={skip ? "orange" : "red"} role="alert">
                  {holdNotes[state.holdReason ?? ""] ?? t("precisionBrakingMeasurement.braking_measurement_inconsistent")}
                </Alert>
                {skip && <Text size="sm">{t("precisionBrakingMeasurement.skipHint")}</Text>}
                {error && <Text role="alert" size="sm" c="red">{error}</Text>}
                <MeasurementComparison state={state} />
              </> : <>
                <CurrentStopDiagram blockName={targetName} reverse={state.direction === "reverse"}
                  distance={measurementConsistent ? frontPosition : null} />
                <NumberInput label={t("precisionBrakingMeasurement.distance")}
                  description={t("precisionBrakingMeasurement.fieldHint")} min={1} max={20000}
                  data-autofocus value={measuredOverlap} onChange={v => {
                    setMeasuredOverlap(v);
                    setConfirmPosition(false);
                    setError("");
                  }} />
                <Stack gap={4} mih="3rem">
                  {error ? <Text role="alert" size="sm" c="red">{error}</Text>
                    : check ? <>
                      <Text size="sm" c={check.blocked ? "red" : "orange"} role="status">
                        {t("precisionBrakingMeasurement.modelMismatch", { expected: check.expectedMm.toFixed(1), actual: frontPosition.toFixed(1) })}
                      </Text>
                      {check.blocked
                        ? <Text size="sm">{t("precisionBrakingMeasurement.braking_measurement_inconsistent")}</Text>
                        : <Checkbox checked={confirmPosition} onChange={e => setConfirmPosition(e.currentTarget.checked)}
                            label={t("precisionBrakingMeasurement.braking_confirm_position")} />}
                    </> : <>
                      <Text size="sm">{baseline ? t("precisionBrakingMeasurement.baselineHint")
                        : pendingHint ?? (canApproveWithSample ? t("locoEditor.ok_records_this_stop_and_waits_ok")
                        : t("precisionBrakingMeasurement.braking_both_directions_required"))}</Text>
                      {state.holdReason && holdNotes[state.holdReason] && <Text size="sm" c="orange">{holdNotes[state.holdReason]}</Text>}
                    </>}
                </Stack>
                <MeasurementComparison state={state} front={measurementConsistent ? frontPosition : null} />
                <Stack gap={4} mih="3rem">
                  {measurementConsistent && <Text size="xs" c="dimmed">{t("precisionBrakingMeasurement.positionReport", {rear: rearPosition.toFixed(1), front: frontPosition.toFixed(1), clearance: frontGap.toFixed(1)})}</Text>}
                  {measurementConsistent && rearGap < 0 && <Text c="orange" size="sm">{t("precisionBrakingMeasurement.rearOutside", {distance: Math.abs(rearGap).toFixed(1)})}</Text>}
                  {measurementConsistent && frontGap < 0 && <Text c="orange" size="sm">{t("precisionBrakingMeasurement.frontOutside", {distance: Math.abs(frontGap).toFixed(1)})}</Text>}
                </Stack>
              </>}
            </Stack>
          </div>
          <Group gap="xs" style={{ flexShrink: 0 }}>
            {skip && <Button disabled={busy} onClick={() => void action("/measure", { actualDistanceMm: 0, skip: true })}>
              {t("precisionBrakingMeasurement.skip")}
            </Button>}
            {acceptsDistance && <>
              <Button disabled={!canRecord} onClick={() => void action("/measure", { actualDistanceMm: frontPosition, confirmPosition })}>OK</Button>
              <Button color="green" disabled={!canRecord || !!check || !canApproveWithSample} onClick={() => void action("/measure", { actualDistanceMm: frontPosition, approve: true })}>{locoI18n.t("locoEditor.ok_approved")}</Button>
            </>}
            <Button color="red" variant="outline" disabled={busy} onClick={() => void action("/abort")}>{locoI18n.t("locoEditor.abort")}</Button>
            <Button color="red" onClick={() => void action("/estop")}>E-STOP</Button>
          </Group>
        </AppModal>}
        {active && state?.status === "return_preparing" &&
          <Alert color="blue">{locoI18n.t("locoEditor.measurement_saved_setting_and_checking_turnouts_for")}</Alert>}
        {active && state?.status === "returning" &&
          <Alert color="blue">{locoI18n.t("locoEditor.returning_toward_the_starting_block_the_entry")}</Alert>}
        {state?.status === "completed" && state.locoId === loco.id &&
          <Alert color="green">{locoI18n.t("locoEditor.operator_approved_braking_profile_is_saved")}</Alert>}
        {(error || state?.error) && <Alert color="red">{error || trialError(state?.error)}</Alert>}
      </Stack>
    </Card>
    <Card withBorder p="md">
      <Group justify="space-between" mb="sm">
        <Text fw={700}>{locoI18n.t("locoEditor.adaptive_stopping_profile")}</Text>
        {showingTraining
          ? <Badge color="orange">{locoI18n.t("locoEditor.training_not_approved")}</Badge>
          : savedProfile?.validated && savedProfile.profile.some(p => p.dccStep === speedStep)
            ? <Badge color="green">{locoI18n.t("locoEditor.validated")} {savedProfile.samples} {locoI18n.t("locoEditor.trials")}</Badge>
            : savedProfile && savedProfile.samples > 0
              ? <Badge color="orange">{locoI18n.t("locoEditor.stored_measurements_not_validated")}</Badge>
              : sessionPreview
                ? <Badge color="orange">{locoI18n.t("locoEditor.previous_session_not_saved")}</Badge>
                : null}
      </Group>
      <Text size="xs" c="dimmed" mb="sm">{locoI18n.t("locoEditor.base_front_is_the_position_after_an")}</Text>
      {savedError && !showingTraining && <Alert color="red">{locoI18n.t("locoEditor.cannot_load_saved_stopping_profile")} {savedError}</Alert>}
      {savedLoading && !showingTraining && <Text size="sm" c="dimmed">{locoI18n.t("locoEditor.loading_saved_stopping_profile")}</Text>}
      {!savedLoading && !savedError && !showingTraining && !sessionPreview && savedProfile && !savedProfile.validated &&
        (savedProfile.samples > 0
          ? <Alert color="orange">{locoI18n.t("locoEditor.these_measurements_exist_on_disk_but_were")}</Alert>
          : (savedProfile.rawSamples ?? 0) > 0
            ? <Alert color="orange">{locoI18n.t("locoEditor.there_are")} {savedProfile.rawSamples} {locoI18n.t("locoEditor.saved_measurements_but_they_cannot_be_interpreted")}</Alert>
            : <Text c="dimmed" size="sm">{locoI18n.t("locoEditor.no_stored_braking_measurements_found_for_this")}</Text>)}
      {sessionPreview && <Alert color="orange">{locoI18n.t("locoEditor.the_previous_trial_measurements_still_exist_in")}</Alert>}
      {showingTraining && !displayedProfile.length && <Text c="dimmed" size="sm">{locoI18n.t("locoEditor.no_training_measurements_yet")}</Text>}
      {displayedProfile.length > 0 &&
        <Table.ScrollContainer minWidth={750}>
        <Table striped><Table.Thead><Table.Tr><Table.Th>{locoI18n.t("locoEditor.direction")}</Table.Th><Table.Th>DCC</Table.Th><Table.Th>mm/s</Table.Th><Table.Th>{locoI18n.t("locoEditor.real_speed_km_h")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.base_front_mm")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.est_decel_mm_s_alt")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.last_error")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.next_hold")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.trials_alt")}</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{displayedProfile.map(point => <Table.Tr key={point.direction + point.dccStep}>
            <Table.Td>{directionLabel(point.direction)}</Table.Td><Table.Td>{point.dccStep}</Table.Td>
            <Table.Td>{point.millimetersPerSecond.toFixed(1)}</Table.Td>
            <Table.Td>{realSpeedKmh(point.millimetersPerSecond).toFixed(1)}</Table.Td>
            <Table.Td>{point.baselineStoppingDistanceMm != null ? point.baselineStoppingDistanceMm.toFixed(1) : "—"}</Table.Td>
            <Table.Td>{point.estimatedDecelerationMmS2?.toFixed(2) ?? "—"}</Table.Td>
            <Table.Td><RecordedError point={point} training={!!(showingTraining || sessionPreview)} /></Table.Td>
            <Table.Td>{nextHoldLabel(point, showingTraining ? state?.pendingBaseline : null)}</Table.Td>
            <Table.Td>{point.samples}</Table.Td></Table.Tr>)}</Table.Tbody></Table>
        </Table.ScrollContainer>}
      {displayedProfile.map(point => point.nextHold && !(showingTraining && point.direction === state?.pendingBaseline) && holdNotes[point.nextHold.reason] &&
        <Alert key={point.direction + point.dccStep} color="orange">{directionLabel(point.direction)} · DCC {point.dccStep} · {holdNotes[point.nextHold.reason]}</Alert>)}
      {displayedProfile.map(point => point.verifiedCoastMmS != null &&
        <Text key={point.direction + point.dccStep} size="sm">{t("precisionBrakingMeasurement.verifiedCoast",
          { direction: directionLabel(point.direction), speed: point.verifiedCoastMmS.toFixed(1) })}</Text>)}
    </Card>
  </Stack>;
}
