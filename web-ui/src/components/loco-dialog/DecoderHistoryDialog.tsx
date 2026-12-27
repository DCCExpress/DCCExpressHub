import { useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconCheck,
  IconDownload,
  IconHistory,
  IconSearch,
  IconStar,
  IconStarFilled,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import AppModal from "../common/AppModal";
import { identificationCvs, identifyDecoder } from "../../domain/decoderIdentity";
import type { Snapshot, useDecoderHistory } from "./useDecoderHistory";

function fileName(item: Snapshot) {
  const { address, mode } = item.reading;
  const date = new Date(item.createdAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(pad)
    .join("-");
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(pad)
    .join("");
  return (
    ["CV", address, mode.toUpperCase(), day, time, item.id.slice(0, 8)].join(
      "_",
    ) + ".json"
  );
}

function download(item: Snapshot) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(item, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName(item);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

type Props = {
  history: ReturnType<typeof useDecoderHistory>;
  locoName: string;
  disabled: boolean;
  resetPage: () => void;
};

export default function DecoderHistoryDialog({
  history,
  locoName,
  disabled,
  resetPage,
}: Props) {
  const { t, i18n } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Snapshot>();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [savingId, setSavingId] = useState<string>();
  const [baselineError, setBaselineError] = useState(false);
  const { items, selected, baseline, loading, loadFailed } = history;
  const date = (item: Snapshot) =>
    new Date(item.createdAt).toLocaleString(i18n.language);
  const summary = (item: Snapshot) => {
    const { address, mode, requested, cvValues } = item.reading;
    const source =
      requested.length === 1
        ? "CV" + requested[0]
        : requested.every((cv, i) => cv === requested[0]! + i)
          ? "CV" + requested[0] + "–" + requested.at(-1)
          : requested.join() === identificationCvs.join()
            ? t("decoder.identify")
            : t("locoEditor.cvCore");
    const decoder = identifyDecoder(cvValues);
    return [
      "DCC #" + address,
      mode.toUpperCase(),
      source,
      Object.keys(cvValues).length + "/" + requested.length,
      ...[decoder.manufacturer, decoder.model, decoder.firmware].filter(Boolean),
    ].join(" · ");
  };
  const filter = query.trim().toLowerCase();
  const visible =
    !opened || !filter
      ? items
      : items.filter((item) =>
          [fileName(item), date(item), summary(item)]
            .join(" ")
            .toLowerCase()
            .includes(filter),
        );

  function choose(id: string | null) {
    history.select(id);
    resetPage();
    setOpened(false);
  }

  async function toggleBaseline(id: string) {
    if (savingId) return;
    setSavingId(id);
    setBaselineError(false);
    try {
      await history.toggleBaseline(id);
      resetPage();
    } catch {
      setBaselineError(true);
    } finally {
      setSavingId(undefined);
    }
  }

  async function confirmDelete() {
    if (!pending || deleting) return;
    setDeleting(true);
    setFailed(false);
    try {
      await history.remove(pending.id);
      if (pending.id === selected?.id || pending.id === baseline?.id) resetPage();
      setPending(undefined);
    } catch {
      setFailed(true);
    } finally {
      setDeleting(false);
    }
  }

  const closeLabel = t("common.close");
  const deleteLabel = t("locodialog.delete");
  const downloadLabel = t("locoEditor.cvDownload");
  return (
    <>
      <Group gap="sm">
        <Button
          variant="light"
          leftSection={<IconHistory size={18} />}
          disabled={disabled}
          onClick={() => {
            setQuery("");
            setBaselineError(false);
            setOpened(true);
          }}
        >
          {t("locoEditor.cvHistory")} · {items.length}
        </Button>
        {selected ? (
          <Group gap="xs" wrap="nowrap">
            <Stack gap={0}>
              <Text size="sm" fw={600}>
                {date(selected)}
              </Text>
              <Text size="xs">{summary(selected)}</Text>
            </Stack>
            <ActionIcon
              variant="subtle"
              color="gray"
              disabled={disabled}
              onClick={() => choose(null)}
              title={t("locoEditor.cvClearComparison")}
              aria-label={t("locoEditor.cvClearComparison")}
            >
              <IconX size={16} />
            </ActionIcon>
          </Group>
        ) : (
          <Text size="sm" c="dimmed">
            {loading
              ? t("common.loading")
              : loadFailed
                ? t("locoEditor.cvHistoryError")
                : items.length
                  ? t("locoEditor.cvChoose")
                  : t("locoEditor.cvEmpty")}
          </Text>
        )}
      </Group>
      <AppModal
        opened={opened}
        onClose={() => {
          if (!pending && !savingId) setOpened(false);
        }}
        title={t("locoEditor.cvHistory") + " · " + locoName}
        centered
        draggable
        size="min(810px, 96vw)"
        zIndex={300}
        closeButtonProps={{ "aria-label": closeLabel }}
        closeOnEscape={!pending && !savingId}
        styles={{
          body: {
            height: "clamp(310px, calc(100dvh - 130px), 600px)",
            display: "flex",
            flexDirection: "column",
            gap: "var(--mantine-spacing-sm)",
          },
        }}
      >
        <Text size="sm">{t("locoEditor.cvHistoryHelp")}</Text>
        <TextInput
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          leftSection={<IconSearch size={16} />}
          placeholder={t("locoEditor.cvHistorySearch")}
          aria-label={t("locoEditor.cvHistorySearch")}
        />
        <Stack
          gap="xs"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            scrollbarGutter: "stable",
          }}
        >
          {baselineError && <Alert color="red">{t("locoEditor.cvBaselineError")}</Alert>}
          {loadFailed && (
            <Alert color="yellow">
              {t("locoEditor.cvHistoryError")}
              <Button
                size="compact-sm"
                variant="subtle"
                onClick={history.retry}
              >
                {t("locoEditor.cvHistoryRetry")}
              </Button>
            </Alert>
          )}
          {loading ? (
            <Text size="sm">{t("common.loading")}</Text>
          ) : !visible.length && !loadFailed ? (
            <Text ta="center" c="dimmed" mt="lg">
              {items.length
                ? t("locoEditor.cvNoMatch")
                : t("locoEditor.cvEmpty")}
            </Text>
          ) : (
            opened &&
            visible.map((item) => {
              const active = selected?.id === item.id;
              const starred = baseline?.id === item.id;
              const starLabel = t(starred ? "locoEditor.cvUnsetBaseline" : "locoEditor.cvSetBaseline");
              const partial =
                Object.keys(item.reading.cvValues).length <
                item.reading.requested.length;
              const name = fileName(item);
              return (
                <Card
                  key={item.id}
                  withBorder
                  p="sm"
                  style={{
                    flexShrink: 0,
                    borderColor: active
                      ? "var(--mantine-primary-color-filled)"
                      : undefined,
                  }}
                >
                  <Group justify="space-between" gap="xs">
                    <Stack gap={3} style={{ minWidth: 0, flex: "1 1 320px" }}>
                      <Group gap="xs">
                        <Tooltip label={starLabel} withinPortal zIndex={320}>
                          <ActionIcon size="md" color="yellow" variant="light"
                            aria-label={starLabel + " " + name} aria-pressed={starred}
                            loading={savingId === item.id}
                            disabled={!!savingId || disabled}
                            onClick={() => void toggleBaseline(item.id)}>
                            {starred ? <IconStarFilled size={17}/> : <IconStar size={17}/>}
                          </ActionIcon>
                        </Tooltip>
                        <Text fw={600} size="sm">
                          {date(item)}
                        </Text>
                        {starred && <Badge variant="light" color="yellow">{t("locoEditor.cvBaselineLabel")}</Badge>}
                        {partial && (
                          <Badge variant="light" color="orange">
                            {t("locoEditor.cvPartial")}
                          </Badge>
                        )}
                      </Group>
                      <Text size="sm">{summary(item)}</Text>
                      <Text
                        size="xs"
                        c="light-dark(var(--mantine-color-gray-7), var(--mantine-color-dark-1))"
                        style={{ overflowWrap: "anywhere" }}
                      >
                        {name}
                      </Text>
                    </Stack>
                    <Group gap="xs" wrap="nowrap">
                      <Button
                        size="xs"
                        variant={active ? "filled" : "light"}
                        aria-pressed={active}
                        disabled={!!savingId}
                        leftSection={
                          active ? <IconCheck size={14} /> : undefined
                        }
                        onClick={() => choose(item.id)}
                      >
                        {t("locoEditor.cvCompare")}
                      </Button>
                      <Tooltip label={downloadLabel} withinPortal zIndex={320}>
                        <ActionIcon
                          size="lg"
                          variant="light"
                          color="teal"
                          aria-label={downloadLabel + " " + name}
                          onClick={() => download(item)}
                        >
                          <IconDownload size={18} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label={deleteLabel} withinPortal zIndex={320}>
                        <ActionIcon
                          size="lg"
                          variant="light"
                          color="red"
                          disabled={!!savingId}
                          aria-label={deleteLabel + " " + name}
                          onClick={() => {
                            setFailed(false);
                            setPending(item);
                          }}
                        >
                          <IconTrash size={18} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Group>
                </Card>
              );
            })
          )}
        </Stack>
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            {visible.length} / {items.length}
          </Text>
          <Button variant="default" disabled={!!savingId} onClick={() => setOpened(false)}>
            {closeLabel}
          </Button>
        </Group>
      </AppModal>
      <AppModal
        opened={!!pending}
        onClose={() => {
          if (!deleting) setPending(undefined);
        }}
        title={t("locoEditor.cvDeleteTitle")}
        centered
        draggable
        zIndex={330}
        size="md"
        withCloseButton={!deleting}
        closeButtonProps={{ "aria-label": closeLabel }}
        closeOnClickOutside={false}
      >
        <Stack gap="xs">
          <Text size="sm">{t(pending && pending.id === baseline?.id ? "locoEditor.cvDeleteBaseline" : "locoEditor.cvDeletePrompt")}</Text>
          <Text size="sm" fw={600}>
            {pending && date(pending)}
          </Text>
          <Text size="xs" style={{ overflowWrap: "anywhere" }}>
            {pending && fileName(pending)}
          </Text>
          <Text size="sm" c="red" role="alert" mih={44}>
            {failed && t("locoEditor.cvDeleteError")}
          </Text>
          <Group justify="flex-end">
            <Button
              variant="default"
              data-autofocus
              disabled={deleting}
              onClick={() => setPending(undefined)}
            >
              {t("common.cancel")}
            </Button>
            <Button color="red" loading={deleting} onClick={confirmDelete}>
              {deleteLabel}
            </Button>
          </Group>
        </Stack>
      </AppModal>
    </>
  );
}
