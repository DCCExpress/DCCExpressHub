import AppModal from "../common/AppModal";
import {
  IconAdjustmentsHorizontal,
  IconCpu,
  IconStarFilled,
} from "@tabler/icons-react";
import i18n from "i18next";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  NumberInput,
  Pagination,
  Progress,
  SegmentedControl,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { wsApi } from "../../services/wsApi";
import { wsClient } from "../../services/wsClient";
import {
  getCommandCenterInfo,
  type CommandCenterInfo,
} from "../../api/commandCenterInfo";
import { BitEditor, CvValueFormats } from "../programming/CvByteEditor";
import { useDecoderHistory } from "./useDecoderHistory";
import { baselineValues, cvDifference } from "../../domain/decoderComparison";
import DecoderHistoryDialog from "./DecoderHistoryDialog";
import {
  cvRange,
  readCvSeries,
  decoderSession,
} from "../../domain/decoderSession";
import { CvHelpPanel } from "../programming/CvHelpPanel";
import { DecoderInfo, decoderCvHelp } from "../programming/DecoderInfo";
import { identifyDecoder, identificationCvs, mergeIdentity, protectedCv, savedDecoderBytes, updateLive, writeContext } from "../../domain/decoderIdentity";
import type { Loco } from "../../domain/domainTypes";

type Profile = {
  address: number;
  readAt?: string;
  cvValues: Record<string, number>;
  identity?: {
    manufacturerId?: number;
    decoderVersion?: number;
    userId1?: number;
    userId2?: number;
  };
};
const core = [2, 3, 4, 5, 6, 7, 8, 29, 66, 95];
const labels: Record<number, string> = {
  2: "start_voltage",
  3: "acceleration_delay",
  4: "braking_delay",
  5: "maximum_speed",
  6: "mid_speed",
  7: "cv7_version",
  8: "cv8_manufacturer",
  29: "decoder_configuration",
  66: "forward_trim",
  95: "reverse_trim",
};
const t = (key: string) => i18n.t("locoEditor." + key);
function ComparedValue({ value, reference }: {
  value: number | undefined;
  reference: number | undefined;
}) {
  const difference = cvDifference(value, reference);
  if (!difference) return <Table.Td>{value ?? "—"}</Table.Td>;
  const higher = difference === "higher";
  const label = i18n.t(higher ? "locoEditor.cvHigher" : "locoEditor.cvLower", { value, reference });
  return (
    <Table.Td>
      <Badge
        variant="light"
        color={higher ? "orange" : "cyan"}
        c={higher ? "light-dark(#973900, #ffbd80)" : "light-dark(#005c70, #7beaff)"}
        size="lg"
        radius="sm"
        title={label}
        aria-label={label}
      >
        {higher ? "↑" : "↓"} {value}
      </Badge>
    </Table.Td>
  );
}

const valid = (v: number | string, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export default function LocoDecoderProfileEditor({ loco }: { loco: Loco }) {
  const address = loco.address;
  const [info, setInfo] = useState<CommandCenterInfo | null>(null);
  const [connected, setConnected] = useState(false);
  const [profile, setProfile] = useState<Profile>();
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState("pom");
  const history = useDecoderHistory(loco.id);
  const [from, setFrom] = useState<number | string>(1);
  const [to, setTo] = useState<number | string>(29);
  const range = cvRange(from, to);
  const [unsaved, setUnsaved] = useState<Parameters<typeof history.save>[0]>();
  const [page, setPage] = useState(1);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cv, setCv] = useState<number | string>(4);
  const [value, setValue] = useState<number | string>("");
  const [live, setLive] = useState<Record<number, number>>({});
  const [pending, setPending] = useState<{ cv: number; value: number } | null>(
    null,
  );
  const [opened, setOpened] = useState(false);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const active = useRef(false);
  const running = useRef(false);
  const cancel = useRef(false);
  useEffect(() => {
    active.current = true;
    const unsub = wsClient.subscribeStatus((status) => {
      setConnected(status === "connected");
      if (status !== "connected") {
        cancel.current = true;
        setPending(null);
        setLive({});
        setValue("");
        setInfo(null);
      }
    });
    return () => {
      active.current = false;
      cancel.current = true;
      unsub();
    };
  }, []);
  useEffect(() => {
    if (!connected) return;
    let current = true;
    let retry: ReturnType<typeof setTimeout>;
    const refresh = () =>
      void getCommandCenterInfo()
        .then((result) => {
          if (current) {
            setInfo(result);
            if (!result.connected) retry = setTimeout(refresh, 4000);
            setMode(
              result.capabilities.pomRead && !result.capabilities.rawCommand
                ? "pom"
                : "prog",
            );
          }
        })
        .catch((e) => {
          if (current) setError(String(e));
        });
    refresh();
    return () => {
      clearTimeout(retry);
      current = false;
    };
  }, [connected]);
  useEffect(() => {
    let current = true;
    void fetch("/api/decoder-profiles", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error(t("could_not_load_saved_decoder_profiles"));
        const list = (await r.json()) as Profile[];
        if (current) setProfile(list.find((p) => p.address === address));
      })
      .catch((e) => {
        if (current) setLoadError(String(e));
      });
    return () => {
      current = false;
    };
  }, [address]);
  const pom = mode === "pom";
  const caps = info?.capabilities;
  const pomTarget = i18n.t(
    caps?.pomRead === false
      ? "locoEditor.cvPomWriteTarget"
      : "locoEditor.cvPomTarget",
    {
      name: loco.name,
      address,
    },
  );
  const disabled =
    !!busy ||
    !!unsaved ||
    !connected ||
    !info?.connected ||
    !valid(address, 1, 10239);
  const canRead =
    !disabled && (pom ? caps?.pomRead : caps?.serviceModeProgramming);
  const cached = useMemo(() => savedDecoderBytes(address, {
    8: profile?.identity?.manufacturerId,
    7: profile?.identity?.decoderVersion,
    ...profile?.cvValues,
  }, history.items, profile?.readAt), [address, profile, history.items]);
  const identity = mergeIdentity(cached, live);
  const decoder = identifyDecoder(identity);
  const fromStorage = Object.keys(identity).some(key => live[Number(key)] === undefined);
  const readOnly = !!protectedCv(Number(cv), decoder);
  const canWrite =
    !disabled && !readOnly && !history.loading && (pom ? caps?.pomProgramming : caps?.serviceModeProgramming);
  const baseline = history.baseline;
  const saved = baselineValues(baseline?.reading.cvValues, profile);
  const n = Number(cv);
  const select = (v: number | string) => {
    setCv(v);
    if (typeof v === "number")
      setPage(Math.floor(rows.filter((id) => id < v).length / pageSize) + 1);
    setValue(live[Number(v)] ?? "");
    setMessage("");
    setError("");
  };
  async function persist(reading: Parameters<typeof history.save>[0]) {
    if (active.current) setBusy(t("cvSaving"));
    try {
      await history.save(reading);
      if (active.current) setUnsaved(undefined);
    } catch {
      if (active.current) setUnsaved(reading);
    } finally {
      if (active.current) setBusy("");
    }
  }
  async function run(cvs: number[], write?: number) {
    if (
      !cvs.length ||
      (write !== undefined && protectedCv(cvs[0]!, decoder)) ||
      running.current ||
      !(write === undefined ? canRead : canWrite)
    )
      return;
    running.current = true;
    setProgress(0);
    cancel.current = false;
    setPending(null);
    setMessage("");
    setError("");
    setBusy(pom ? "POM" : t("cvChecking"));
    const cvValues: Record<number, number> = {};
    const missed: number[] = [];
    const locoNetBatch = write === undefined && cvs.length > 1 &&
      ["loconet", "loconet-serial"].includes(info?.type.toLowerCase() ?? "");
    const check = () => {
      if (cancel.current || !active.current) throw Error(t("stopped"));
    };
    try {
      const session = await decoderSession(
        address,
        pom,
        async (action, args) => {
          check();
          return wsApi.programmingRequest(
            "loco-cv-" + wsApi.clientUuid + "-" + Date.now() + "-" + args.cv,
            action,
            action === "writeCv" || action === "pomWriteCv" ? {...args, ...writeContext(decoder)} : args,
            30000,
          );
        },
        t("decoder_did_not_acknowledge_cv"),
        (actual) => i18n.t("locoEditor.cvMismatch", { actual, address }),
      );
      check();
      if (write !== undefined) {
        const target = cvs[0]!;
        setBusy("CV" + target);
        setLive((old) => {
          const next = { ...old };
          delete next[target];
          return next;
        });
        await session.write(target, write);
        setMessage("CV" + target + " = " + write + " · " + t("cvSent"));
        if (pom) return;
      }
      if (write === undefined) {
        setLive((old) => {
          const next = { ...old };
          for (const id of cvs) delete next[id];
          return next;
        });
        if (cvs.includes(n)) setValue("");
      }
      await readCvSeries(
        cvs,
        session.read,
        (id, index) => {
          check();
          setBusy("CV" + id + " · " + (index + 1) + "/" + cvs.length);
        },
        (id, result) => {
          cvValues[id] = result;
          if (active.current)
            setProgress((100 * (Object.keys(cvValues).length + missed.length)) / cvs.length);
          if (active.current && !cancel.current) {
            const received = identificationCvs.includes(id) || id === 839 ? { ...cvValues } : { [id]: result };
            setLive((old) => updateLive(old, identity, received, id));
            if (id === n) setValue(result);
          }
          if (write !== undefined && result !== write)
            throw Error(i18n.t("locoEditor.cvDifference", { write, result }));
        },
        locoNetBatch ? {
          pause: () => new Promise<void>(resolve => setTimeout(resolve, pom ? 750 : 500)),
          missed: (id, reason) => {
            check();
            missed.push(id);
            setProgress((100 * (Object.keys(cvValues).length + missed.length)) / cvs.length);
            setError(reason);
          },
        } : undefined,
      );
      check();
      if (missed.length) return;
      setMessage(
        write !== undefined
          ? "CV" + n + " = " + write + " · " + t("cvVerified")
          : t("read_cv") + " · " + cvs.length,
      );
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (active.current && missed.length) {
        setMessage(i18n.t(pom ? "locoEditor.cvPartialBatch" : "locoEditor.cvProgPartial", {
          received: Object.keys(cvValues).length, total: cvs.length,
          missed: missed.map(id => "CV" + id).join(", "),
        }));
      }
      if (Object.keys(cvValues).length)
        await persist({ address, mode, requested: cvs, cvValues });
      running.current = false;
      if (active.current) setBusy("");
    }
  }
  const pageSize = 32;
  const rows = [
    ...new Set([
      ...core,
      ...Object.keys(saved).map(Number),
      ...(baseline?.reading.requested ?? []),
      ...Object.keys(live).map(Number),
      ...(history.reading?.requested ?? []),
      ...(valid(cv, 1, 1024) ? [n] : []),
    ]),
  ].sort((a, b) => a - b);
  const pages = Math.ceil(rows.length / pageSize);
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * pageSize;

  const surface =
    "light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))";
  const locked = !!busy || !!pending;
  const last = history.latest;
  const cvName = (id: number) => decoderCvHelp(id, decoder)?.name ?? (labels[id] ? t(labels[id]!) : undefined);
  return (
    <Stack gap="md" p="sm">
      <Group justify="space-between">
        <Group gap="xs">
          <IconCpu size={23} />
          <Title order={4}>{loco.name}</Title>
          <Badge variant="light">DCC #{address}</Badge>
        </Group>
        <Button
          leftSection={<IconAdjustmentsHorizontal size={18} />}
          onClick={() => setOpened(true)}
        >
          {t("cvProgram")}
        </Button>
      </Group>
      <Card bg={surface} withBorder p="sm">
        <DecoderInfo decoder={decoder} cached={fromStorage}/>
        <Text size="xs" c="dimmed" mt={4}>
          {t("cvLastRead")} · {last ? new Date(last.createdAt).toLocaleString(i18n.language) : "—"}
        </Text>
      </Card>
      {loadError && <Alert color="yellow">{loadError}</Alert>}
      <Card bg={surface} withBorder p="sm">
        <Stack gap="xs">
          <DecoderHistoryDialog
            history={history}
            locoName={loco.name}
            disabled={locked}
            resetPage={() => setPage(1)}
          />

          {baseline ? (
            <Group gap="xs">
              <IconStarFilled size={16} color="var(--mantine-color-yellow-6)" />
              <Text size="sm" fw={600}>
                {t("stored_baseline")} · {new Date(baseline.createdAt).toLocaleString(i18n.language)}
                {" · DCC #"}{baseline.reading.address} · {baseline.reading.mode.toUpperCase()}
              </Text>
              {Object.keys(saved).length < baseline.reading.requested.length &&
                <Badge color="orange" variant="light">{t("cvPartial")}</Badge>}
            </Group>
          ) : profile && (
            <Text size="sm" fw={600}>{t("cvAddressProfile")} · DCC #{address}</Text>
          )}
          <Text size="xs" c="dimmed">
            {t("cvBaseline")}
          </Text>
        </Stack>
      </Card>
      <Group justify="space-between">
        <Title order={5}>{t("read_cv_values")}</Title>
        {profile && !baseline && (
          <Badge variant="light">
            CV105/106 · {profile.identity?.userId1 ?? "—"}/
            {profile.identity?.userId2 ?? "—"}
          </Badge>
        )}
      </Group>
      {pages > 1 && (
        <Group justify="space-between">
          <Pagination
            size="sm"
            total={pages}
            value={currentPage}
            onChange={setPage}
          />
          <Text size="xs" c="dimmed">
            CV{rows[offset]}–
            {rows[Math.min(rows.length, offset + pageSize) - 1]}
          </Text>
        </Group>
      )}
      <Table.ScrollContainer minWidth={520}>
        <Table striped highlightOnHover verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>CV</Table.Th>
              <Table.Th>{t("setting")}</Table.Th>
              <Table.Th>{t("stored_baseline")}</Table.Th>
              {history.reading && <Table.Th>{t("cvSnapshot")}</Table.Th>}
              <Table.Th>{t("cvLive")}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.slice(offset, offset + pageSize).map((id) => (
              <Table.Tr
                key={id}
                bg={
                  n === id ? "var(--mantine-color-blue-light)" : "transparent"
                }
                onClick={() => {
                  if (!busy) {
                    select(id);
                    setOpened(true);
                  }
                }}
                style={{ cursor: "pointer" }}
              >
                <Table.Td>
                  <Button variant="subtle" size="compact-xs" disabled={!!busy}>
                    CV{id}
                  </Button>
                </Table.Td>
                <Table.Td>{cvName(id) ?? "—"}</Table.Td>
                <Table.Td>{saved[id] ?? "—"}</Table.Td>
                {history.reading && (
                  <ComparedValue value={history.reading.cvValues[id]} reference={saved[id]} />
                )}
                <ComparedValue value={live[id]}
                  reference={baseline || profile ? saved[id] : history.reading?.cvValues[id]} />
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <AppModal
        opened={opened}
        onClose={() => {
          if (!locked) setOpened(false);
        }}
        title={t("cvProgram") + " · " + loco.name + " · DCC #" + address}
        centered
        draggable
        size="min(780px, 96vw)"
        zIndex={300}
        closeOnEscape={!locked}
        closeOnClickOutside={false}
        withCloseButton={!locked}
        styles={{
          body: {
            height: "min(720px, calc(100dvh - 120px))",
            display: "flex",
            flexDirection: "column",
            gap: "var(--mantine-spacing-sm)",
          },
        }}
      >
        <Stack
          gap="sm"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            scrollbarGutter: "stable",
            paddingRight: 4,
          }}
        >
          <Group justify="space-between">
            <Title order={5}>{t("cvMode")}</Title>
            <SegmentedControl
              disabled={!!busy}
              value={mode}
              onChange={(v) => {
                setPage(1);
                setMode(v);
                setMessage("");
                setError("");
                setValue("");
                setLive({});
              }}
              data={[
                { value: "pom", label: "POM · MAIN" },
                { value: "prog", label: "PROG" },
              ]}
            />
          </Group>
          <Alert
            style={{ flexShrink: 0 }}
            color={pom && caps?.pomRead ? "blue" : "yellow"}
            title={pom ? pomTarget : null}
          >
            {pom && caps?.pomRead && (
              <Text size="sm" fw={600}>
                {t("cvRailCom")}
              </Text>
            )}
            {pom ? t("cvMain") : t("cvProg") + " " + t("cvProgContact")}
          </Alert>
          {(!connected || (info && !info.connected)) && (
            <Alert color="red" style={{ flexShrink: 0 }}>
              {i18n.t("ui.offline2")}
            </Alert>
          )}
          {pom && caps && !caps.pomRead && (
            <Text size="sm" c="dimmed">
              {t("cvNoPom")}
            </Text>
          )}
          <Group justify="space-between">
            <DecoderInfo decoder={decoder} cached={fromStorage}/>
            <Button size="xs" variant="light" disabled={!canRead}
              title={i18n.t("decoder.identifyHelp")}
              onClick={() => void run(identificationCvs)}>
              {i18n.t("decoder.identify")}
            </Button>
          </Group>
          <Card bg={surface} withBorder style={{ flexShrink: 0 }}>
            <Stack gap="sm">
              <Group justify="space-between">
                <Text fw={700}>{t("cvEdit")}</Text>
                {valid(value, 0, 255) ? (
                  <CvValueFormats value={Number(value)} />
                ) : (
                  <Text size="xs" c="dimmed">
                    DEC —　 HEX —　 BIN —
                  </Text>
                )}
              </Group>
              <Group align="end">
                <NumberInput
                  label="CV"
                  min={1}
                  max={1024}
                  allowDecimal={false}
                  w={100}
                  disabled={!!busy}
                  value={cv}
                  onChange={select}
                />
                <NumberInput
                  label={t(readOnly ? "value" : "new_value") + " (0–255)"}
                  w={150}
                  min={0}
                  max={255}
                  allowDecimal={false}
                  disabled={!!busy}
                  readOnly={readOnly}
                  hideControls={readOnly}
                  value={value}
                  onChange={setValue}
                />
                <Button
                  disabled={!canRead || !valid(cv, 1, 1024)}
                  onClick={() => void run([n])}
                >
                  {t("read_cv")}
                </Button>
                <Button
                  color="orange"
                  disabled={
                    !canWrite || !valid(cv, 1, 1024) || !valid(value, 0, 255)
                  }
                  onClick={() => setPending({ cv: n, value: Number(value) })}
                >
                  {i18n.t("ui.writeCv")}
                </Button>
              </Group>
              <BitEditor
                value={valid(value, 0, 255) ? Number(value) : null}
                disabled={
                  !!busy || readOnly || !valid(cv, 1, 1024) || !valid(value, 0, 255)
                }
                onChange={setValue}
              />

              {readOnly && <Text c="blue" size="sm" fw={600}>{i18n.t("decoder.protected")} · {cvName(n)}</Text>}
              {!readOnly && (saved[n] !== undefined ||
                history.reading?.cvValues[n] !== undefined) && (
                <Group gap="xs">
                  {" "}
                  {saved[n] !== undefined && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => setValue(saved[n]!)}
                    >
                      {t("cvCopy")} · {saved[n]}
                    </Button>
                  )}
                  {history.reading?.cvValues[n] !== undefined && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => setValue(history.reading!.cvValues[n]!)}
                    >
                      {t("cvCopyHistory")} · {history.reading.cvValues[n]}
                    </Button>
                  )}
                </Group>
              )}
              {history.reading?.cvValues[n] !== undefined && (
                <Group gap="xs">
                  <Text size="xs" c="dimmed">
                    {t("cvSnapshot")}
                  </Text>
                  <CvValueFormats value={history.reading.cvValues[n]!} />
                </Group>
              )}
              {!busy && valid(cv, 1, 1024) && (
                <details
                  open={helpOpen}
                  onToggle={(event) => setHelpOpen(event.currentTarget.open)}
                >
                  <summary style={{ cursor: "pointer" }}>
                    CV{n} · {cvName(n) ?? t("cvHelp")}
                  </summary>
                  <CvHelpPanel
                    decoder={decoder}
                    cv={n}
                    value={Number(value) || 0}
                    onChange={setValue}
                  />
                </details>
              )}
            </Stack>
          </Card>
          <Card bg={surface} withBorder style={{ flexShrink: 0 }}>
            <Stack gap="sm">
              <Group justify="space-between">
                <Text fw={700}>{t("cvBatch")}</Text>
                <Button
                  size="xs"
                  variant="light"
                  disabled={!canRead}
                  onClick={() => void run(core)}
                >
                  {t("cvCore")}
                </Button>
              </Group>
              <Group align="end" gap="xs">
                <NumberInput
                  label={t("cvFrom")}
                  w={110}
                  value={from}
                  min={1}
                  max={1024}
                  allowDecimal={false}
                  disabled={!!busy}
                  onChange={setFrom}
                />
                <NumberInput
                  label={t("cvTo")}
                  w={110}
                  value={to}
                  min={1}
                  max={1024}
                  allowDecimal={false}
                  disabled={!!busy}
                  onChange={setTo}
                />
                <Button
                  disabled={!canRead || range.length === 0}
                  onClick={() => void run(range)}
                >
                  {t("cvRange")} · {range.length}
                </Button>
              </Group>
              {range.length === 0 && (
                <Text size="sm" c="red">
                  {t("cvBounds")}
                </Text>
              )}
            </Stack>
          </Card>
        </Stack>
        <Stack gap="xs" style={{ maxHeight: "40%", overflowY: "auto" }}>
          {unsaved && (
            <Alert color="red">
              {t("cvSaveError")}{" "}
              <Button
                disabled={!!busy}
                variant="light"
                size="xs"
                onClick={() => void persist(unsaved)}
              >
                {t("cvRetry")}
              </Button>
            </Alert>
          )}
          {error && <Alert color="red">{error}</Alert>}
          {message && (
            <Alert
              color={error || message.includes(t("cvSent")) ? "yellow" : "teal"}
            >
              {message}
            </Alert>
          )}

          {busy && <Progress value={progress} animated />}
          <Group justify="flex-end">
            {busy === t("cvSaving") ? (
              <Text size="sm">{busy}</Text>
            ) : (
              busy && (
                <Button
                  color="red"
                  size="xs"
                  variant="light"
                  onClick={() => {
                    cancel.current = true;
                  }}
                >
                  {busy} · {t("stop_after_current_cv")}
                </Button>
              )
            )}

            <Button
              variant="default"
              disabled={locked}
              onClick={() => setOpened(false)}
            >
              {i18n.t("ui.close")}
            </Button>
          </Group>
        </Stack>
      </AppModal>
      <AppModal
        draggable
        zIndex={320}
        opened={!!pending}
        onClose={() => setPending(null)}
        title={i18n.t("ui.writeCv")}
        centered
      >
        {pending && (
          <Stack>
            <Text fw={700}>
              {pom ? pomTarget : `${loco.name} · #${address} · PROG`}
            </Text>
            <Title order={3}>
              CV{pending.cv} · {live[pending.cv] ?? "—"} → {pending.value}
            </Title>
            <Alert color="orange">
              {pom ? t("cvMain") : t("cvProg")} {t("cvWarning")}
            </Alert>
            <Group justify="end">
              <Button variant="default" onClick={() => setPending(null)}>
                {i18n.t("ui.cancel")}
              </Button>
              <Button
                color="orange"
                disabled={!canWrite}
                onClick={() => void run([pending.cv], pending.value)}
              >
                {i18n.t("ui.writeCv")}
              </Button>
            </Group>
          </Stack>
        )}
      </AppModal>
    </Stack>
  );
}
