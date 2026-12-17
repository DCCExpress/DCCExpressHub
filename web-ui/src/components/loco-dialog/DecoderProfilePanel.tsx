import locoI18n from "i18next";
import { useEffect, useRef, useState } from "react";
import {
  Alert, Badge, Button, Group, NumberInput, Progress, ScrollArea,
  Stack, Table, Text, Title,
} from "@mantine/core";
import { wsApi } from "../../services/wsApi";
import type { Loco } from "../../domain/domainTypes";

type Props = {
  loco: Loco;
  onPatch: (patch: Partial<Loco>) => void;
};

const CORE = [2, 3, 4, 5, 6, 29, 66, 95];
const CURVE = Array.from({ length: 28 }, (_, index) => index + 67);
const ALL = [...CORE, ...CURVE];

const CV_NAMES: Record<number, string> = {
  get 2() { return locoI18n.t("locoEditor.start_voltage"); },
  get 3() { return locoI18n.t("locoEditor.acceleration_delay"); },
  get 4() { return locoI18n.t("locoEditor.braking_delay"); },
  get 5() { return locoI18n.t("locoEditor.maximum_speed"); },
  get 6() { return locoI18n.t("locoEditor.mid_speed"); },
  get 29() { return locoI18n.t("locoEditor.decoder_configuration"); },
  get 66() { return locoI18n.t("locoEditor.forward_trim"); },
  get 95() { return locoI18n.t("locoEditor.reverse_trim"); },
};

export default function DecoderProfilePanel({ loco, onPatch }: Props) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<number[]>([]);
  const [customCv, setCustomCv] = useState<number | string>(4);
  const cancel = useRef(false);
  const [liveValues, setLiveValues] = useState<Record<string, number> | null>(null);
  const locoIdRef = useRef(loco.id);
  useEffect(() => {
    locoIdRef.current = loco.id;
    cancel.current = true;
    setLiveValues(null);
    setErrors([]);
    setMessage("");
  }, [loco.id]);
  const saved = loco.decoderProfile?.cvValues ?? {};
  const values = liveValues ?? saved;
  const readAt = loco.decoderProfile?.readAt;
  const curveEnabled = values["29"] !== undefined
    ? (values["29"] & 0x10) !== 0
    : null;
  const curve = CURVE.map((cv, index) => ({ x: index + 1, y: values[String(cv)] }))
    .filter((point): point is { x: number; y: number } =>
      typeof point.y === "number");
  const line = curve.map(point =>
    `${16 + ((point.x - 1) / 27) * 690},${218 - (point.y / 255) * 198}`
  ).join(" ");

  const read = async (cvs: number[]) => {
    if (busy) return;
    cancel.current = false;
    setBusy(true);
    setErrors([]);
    setMessage("");
    setProgress({ done: 0, total: cvs.length });
    const next = { ...values };
    const failed: number[] = [];
    let succeeded = 0;
    try {
      // Each CV is read on PROG (service mode), never via unverified POM.
      // Sequential requests avoid overloading the command station.
      for (let index = 0; index < cvs.length; index++) {
        if (cancel.current || locoIdRef.current !== loco.id) break;
        const cv = cvs[index]!;
        try {
          const result = await wsApi.programmingRequest(
            `decoder-profile-${loco.id}-${cv}-${Date.now()}`,
            "readCv",
            { cv },
            30000
          );
          if (!result.ok || typeof result.value !== "number" ||
              !Number.isInteger(result.value) || result.value < 0 ||
              result.value > 255) {
            throw new Error(result.message ?? locoI18n.t("locoEditor.decoder_did_not_acknowledge_cv"));
          }
          if (cancel.current || locoIdRef.current !== loco.id) break;
          next[String(cv)] = result.value;
          succeeded++;
          setLiveValues({ ...next });
          // Persist the successful partial profile via the Loco Editor Save.
          onPatch({
            decoderProfile: {
              source: "service",
              cvValues: { ...next },
              readAt: new Date().toISOString(),
            },
          });
        } catch {
          failed.push(cv);
        }
        setProgress({ done: index + 1, total: cvs.length });
      }
      setErrors(failed);
      setMessage(
        locoI18n.t("locoEditor.readResult", { total: succeeded, failed: failed.join(", ") || "—" }) + (cancel.current ? " · " + locoI18n.t("locoEditor.stopped") : "")
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollArea h="100%" type="auto" offsetScrollbars>
      <Stack p="sm" gap="md">
        <Group justify="space-between" align="center">
          <div>
            <Title order={4}>{locoI18n.t("locoEditor.decoder_cv_profile")}</Title>
            <Text size="sm" c="dimmed">
              {locoI18n.t("locoEditor.read_decoder_settings_on_the_programming_track")} </Text>
          </div>
          <Badge variant="light">{locoI18n.t("locoEditor.prog_read_only")}</Badge>
        </Group>
        <Alert color="orange">
          {locoI18n.t("locoEditor.place_only_this_locomotive_on_the_isolated")}</Alert>
        <Group>
          <Button disabled={busy} onClick={() => void read(CORE)}>
            {locoI18n.t("locoEditor.read_core_cvs")} </Button>
          <Button variant="light" disabled={busy} onClick={() => void read(ALL)}>
            {locoI18n.t("locoEditor.read_complete_speed_curve")} </Button>
          <NumberInput label="CV" min={1} max={1024} w={100}
            value={customCv} onChange={setCustomCv} disabled={busy}/>
          <Button variant="subtle" disabled={busy || !Number.isInteger(Number(customCv)) ||
            Number(customCv) < 1 || Number(customCv) > 1024}
            onClick={() => void read([Number(customCv)])}>{locoI18n.t("locoEditor.read_cv")}</Button>
          {busy && <Button color="red" variant="light"
            onClick={() => { cancel.current = true; }}>{locoI18n.t("locoEditor.stop_after_current_cv")}</Button>}
        </Group>
        {busy && <Progress value={progress.total ? 100 * progress.done / progress.total : 0} />}
        {message && <Text size="sm">{message}</Text>}
        {errors.length > 0 && <Alert color="yellow">
          {locoI18n.t("locoEditor.unreadable_cvs_are_omitted_never_replaced_by")} {errors.join(", ")}.
        </Alert>}
        <Group>
          <Text size="sm">{locoI18n.t("locoEditor.last_saved_read")} {readAt ?? locoI18n.t("locoEditor.not_yet_saved")}</Text>
          <Text size="sm">{locoI18n.t("locoEditor.curve_mode")} {curveEnabled === null
            ? locoI18n.t("locoEditor.cv29_not_read") : curveEnabled ? locoI18n.t("locoEditor.28_point_curve_enabled") : locoI18n.t("locoEditor.3_point_speed_curve")}</Text>
        </Group>
        <Title order={5}>{locoI18n.t("locoEditor.decoder_speed_curve_cv_output_0_255")}</Title>
        {curve.length > 0 ? (
          <svg viewBox="0 0 730 240" role="img"
            aria-label={locoI18n.t("locoEditor.decoder_speed_table_cv67_to_cv94")}>
            {[0, 64, 128, 192, 255].map(level =>
              <g key={level}>
                <line x1="16" x2="706" y1={218 - level / 255 * 198}
                  y2={218 - level / 255 * 198} stroke="currentColor"
                  opacity="0.14" />
                <text x="707" y={222 - level / 255 * 198}
                  fill="currentColor" fontSize="11">{level}</text>
              </g>
            )}
            <polyline points={line} fill="none" stroke="#228be6" strokeWidth="2.5" />
            {curve.map(point =>
              <circle key={point.x} cx={16 + (point.x - 1) / 27 * 690}
                cy={218 - point.y / 255 * 198} r="3" fill="#228be6" />
            )}
            <text x="16" y="237" fontSize="11" fill="currentColor">
              {locoI18n.t("locoEditor.step_1_cv67")} </text>
            <text x="620" y="237" fontSize="11" fill="currentColor">
              {locoI18n.t("locoEditor.step_28_cv94")} </text>
          </svg>
        ) : (
          <Text c="dimmed" size="sm">
            {locoI18n.t("locoEditor.read_the_complete_curve_to_display_cv67")}</Text>
        )}
        <Title order={5}>{locoI18n.t("locoEditor.read_cv_values")}</Title>
        <Table striped highlightOnHover>
          <Table.Thead><Table.Tr>
            <Table.Th>CV</Table.Th><Table.Th>{locoI18n.t("locoEditor.setting")}</Table.Th><Table.Th>{locoI18n.t("locoEditor.value")}</Table.Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {ALL.filter(cv => values[String(cv)] !== undefined).map(cv =>
              <Table.Tr key={cv}>
                <Table.Td>{cv}</Table.Td>
                <Table.Td>{CV_NAMES[cv] ?? locoI18n.t("locoEditor.speedPoint", { step: cv - 66 })}</Table.Td>
                <Table.Td>{values[String(cv)]}</Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
        <Text size="xs" c="dimmed">
          {locoI18n.t("locoEditor.cv3_cv4_describe_decoder_acceleration_braking_delay")}</Text>
      </Stack>
    </ScrollArea>
  );
}
