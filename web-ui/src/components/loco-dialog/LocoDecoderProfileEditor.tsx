import AppModal from "../common/AppModal";
import {
  IconAdjustmentsHorizontal,
  IconCpu,
  IconHistory,
} from "@tabler/icons-react";
import i18n from "i18next";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  NumberInput,
  Pagination,
  Progress,
  SimpleGrid,
  SegmentedControl,
  Select,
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
import {
  cvRange,
  readCvSeries,
  decoderSession,
} from "../../domain/decoderSession";
import { CvHelpPanel } from "../programming/CvHelpPanel";
import type { Loco } from "../../domain/domainTypes";

type Profile = {
  address: number;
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
  const canWrite =
    !disabled && (pom ? caps?.pomProgramming : caps?.serviceModeProgramming);
  const saved = profile?.cvValues ?? {};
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
            args,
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
            setProgress((100 * Object.keys(cvValues).length) / cvs.length);
          if (active.current && !cancel.current) {
            setLive((old) => ({ ...old, [id]: result }));
            if (id === n) setValue(result);
          }
          if (write !== undefined && result !== write)
            throw Error(i18n.t("locoEditor.cvDifference", { write, result }));
        },
      );
      check();
      setMessage(
        write !== undefined
          ? "CV" + n + " = " + write + " · " + t("cvVerified")
          : t("read_cv") + " · " + cvs.length,
      );
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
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
  const identity = [
    [
      t("cv8_manufacturer"),
      live[8] ?? saved[8] ?? profile?.identity?.manufacturerId,
    ],
    [
      t("cv7_version"),
      live[7] ?? saved[7] ?? profile?.identity?.decoderVersion,
    ],
    [
      t("cvLastRead"),
      last ? new Date(last.createdAt).toLocaleString(i18n.language) : undefined,
    ],
  ] as const;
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
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
        {identity.map(([label, detail]) => (
          <Card bg={surface} withBorder p="sm" key={label}>
            <Text size="xs" c="dimmed" fw={600}>
              {label}
            </Text>
            <Text fw={600} mt={4}>
              {detail ?? "—"}
            </Text>
          </Card>
        ))}
      </SimpleGrid>
      {loadError && <Alert color="yellow">{loadError}</Alert>}
      <Card bg={surface} withBorder p="sm">
        <Stack gap="xs">
          <Group gap="xs">
            <IconHistory size={17} />
            <Text fw={600} size="sm">
              {t("cvHistory")}
            </Text>
          </Group>
          {history.loadFailed && (
            <Alert color="yellow">{t("cvHistoryError")}</Alert>
          )}
          <Select
            aria-label={t("cvHistory")}
            clearable
            searchable
            data={history.options}
            value={history.selected}
            onChange={(id) => {
              history.select(id);
              setPage(1);
            }}
            placeholder={history.options.length ? t("cvChoose") : t("cvEmpty")}
            disabled={!!busy || !history.options.length}
          />

          <Text size="xs" c="dimmed">
            {t("cvBaseline")}
          </Text>
        </Stack>
      </Card>
      <Group justify="space-between">
        <Title order={5}>{t("read_cv_values")}</Title>
        {profile && (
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
                <Table.Td>{labels[id] ? t(labels[id]!) : "—"}</Table.Td>
                <Table.Td>
                  {saved[id] ??
                    (id === 7
                      ? profile?.identity?.decoderVersion
                      : id === 8
                        ? profile?.identity?.manufacturerId
                        : null) ??
                    "—"}
                </Table.Td>
                {history.reading && (
                  <Table.Td>{history.reading.cvValues[id] ?? "—"}</Table.Td>
                )}
                <Table.Td
                  c={
                    history.reading?.cvValues[id] !== undefined &&
                    live[id] !== undefined &&
                    live[id] !== history.reading.cvValues[id]
                      ? "orange"
                      : "inherit"
                  }
                >
                  {live[id] ?? "—"}
                </Table.Td>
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
            {pom ? t("cvMain") : t("cvProg")}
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
                  label={t("new_value") + " (0–255)"}
                  w={150}
                  min={0}
                  max={255}
                  allowDecimal={false}
                  disabled={!!busy}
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
                  !!busy || !valid(cv, 1, 1024) || !valid(value, 0, 255)
                }
                onChange={setValue}
              />

              {(saved[n] !== undefined ||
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
                      {t("cvCopy")}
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
                    CV{n} · {labels[n] ? t(labels[n]!) : t("cvHelp")}
                  </summary>
                  <CvHelpPanel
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
