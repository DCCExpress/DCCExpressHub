import { useId, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import i18next from "i18next";
import {
  ActionIcon,
  Badge,
  Button,
  Checkbox,
  FileButton,
  Group,
  Input,
  NumberInput,
  ScrollArea,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";

import { IconAlertTriangle, IconArrowsMaximize, IconPhoto } from "@tabler/icons-react";
import { latestCv29, speedStepsMismatch } from "../../domain/decoderComparison";
import { useLocoHistory } from "./DecoderHistoryProvider";
import AppModal from "../common/AppModal";

import type { Loco } from "@domain/types";
import { useLocoImageMirrored } from "../../hooks/useLocoImageMirrored";
import { setLocoImageMirrored } from "../../services/locoImageMirror";
import { wsClient } from "../../services/wsClient";

function subscribeSpeedSteps(update: () => void) {
  const offLoco = wsClient.on("locoState", update);
  const offCenter = wsClient.on("commandCenterInfo", update);
  const offStatus = wsClient.subscribeStatus(update);
  return () => { offLoco(); offCenter(); offStatus(); };
}

function SpeedStepsBadges({ address }: { address: number }) {
  const { t, i18n } = useTranslation();
  const history = useLocoHistory();
  const cv = latestCv29(history.items);
  const steps = useSyncExternalStore(subscribeSpeedSteps,
    () => wsClient.getLatestLocoState(address)?.speedSteps ?? null);
  const color = steps === 128 ? "green" : steps === 28 ? "yellow" : steps === 14 ? "orange" : "gray";
  const mismatch = speedStepsMismatch(steps, cv);
  const unknown = t("locoEditor.speed_steps_unknown");
  const label = t("locoEditor.speed_steps_badge", { steps: steps ?? "?" });
  const hint = steps ? t("locoEditor.speed_steps_hint") : t("locoEditor.speed_steps_unknown_hint");
  const cvHint = cv ? t("locoEditor.cv29_steps_hint", {
    value: cv.value, date: new Date(cv.createdAt).toLocaleString(i18n.language),
  }) : history.loadFailed ? t("locoEditor.cvHistoryError") : t("locoEditor.cv29_steps_missing");
  const message = mismatch ? t("locoEditor.cv29_steps_mismatch") + " " + cvHint : cvHint;
  const events = { hover: true, focus: true, touch: true };
  return (
    <Group gap={4} wrap="nowrap" miw={170} justify="flex-end" style={{ flexShrink: 0 }}>
      <Tooltip label={hint} multiline maw={280} events={events}>
        <Badge size="sm" color={color} variant="light" tabIndex={0} aria-label={`${label}. ${hint}`}>
          {label}
        </Badge>
      </Tooltip>
      <Tooltip label={message} multiline maw={300} events={events}>
        <Badge size="sm" color={mismatch ? "orange" : cv ? "green" : "gray"} variant="light"
          tabIndex={0} aria-label={`CV29: ${cv?.steps ?? unknown}. ${message}`}
          rightSection={mismatch && <IconAlertTriangle size={14} aria-hidden />}>
          CV29: {cv?.steps ?? "?"}
        </Badge>
      </Tooltip>
    </Group>
  );
}

type LocoGeneralTabProps = {
  loco: Loco;
  notesExpanded: boolean;
  setNotesExpanded: (expanded: boolean) => void;
  onPatch: (patch: Partial<Loco>) => void;
  onImageFile: (file: File | null) => void;
  t: (key: string) => string;
};

function LocoNotesEditor({
  loco, onPatch, t, notesExpanded, setNotesExpanded,
}: Omit<LocoGeneralTabProps, "onImageFile">) {
  const inputId = useId();
  const close = () => setNotesExpanded(false);
  const label = t("locodialog.notes");
  const expandLabel = t("locodialog.expand_notes");
  const field = {
    placeholder: t("locodialog.notes_placeholder"),
    value: loco.notes ?? "",
    onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => onPatch({ notes: event.currentTarget.value }),
  };

  return (
    <>
      <Group mt="xs" mb={4} gap="xs">
        <Input.Label htmlFor={inputId}>{label}</Input.Label>
        <Tooltip label={expandLabel}>
          <ActionIcon
            variant="light"
            color="blue"
            size="sm"
            aria-label={expandLabel}
            aria-haspopup="dialog"
            onClick={() => setNotesExpanded(true)}
          >
            <IconArrowsMaximize size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>
      <Textarea {...field} id={inputId} rows={4} resize="vertical" />

      <AppModal
        opened={notesExpanded}
        onClose={close}
        closeButtonProps={{ "aria-label": t("locodialog.close") }}
        title={<Text fw={700} truncate>{label} · {loco.name} (#{loco.address})</Text>}
        centered
        draggable
        size="min(960px, 96vw)"
        xOffset="2vw"
        yOffset="2dvh"
      >
        <Stack gap="sm">
          <Textarea
            {...field}
            data-autofocus
            aria-label={label}
            size="md"
            styles={{ input: { height: "min(68dvh, 720px)", resize: "none" } }}
          />
          <Group wrap="nowrap" justify="space-between">
            <Text size="xs" c="dimmed">{t("locodialog.notes_save_hint")}</Text>
            <Button style={{ flexShrink: 0 }} onClick={close}>{t("locodialog.notes_done")}</Button>
          </Group>
        </Stack>
      </AppModal>
    </>
  );
}

export default function LocoGeneralTab({
  loco,
  onPatch,
  onImageFile,
  notesExpanded,
  setNotesExpanded,
  t,
}: LocoGeneralTabProps) {
  useTranslation();
  const imageMirrored = useLocoImageMirrored(loco.id);
  const resetFile = useRef<() => void>(null);

  return (
    <ScrollArea h="100%">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl">
        <Stack gap="xs">
        {loco.image && (
          <img
            src={loco.image}
            alt={loco.name}
            style={{
              maxHeight: 104,
              maxWidth: 260,
              objectFit: "contain",
              transform: imageMirrored ? "scaleX(-1)" : undefined,
            }}
          />
        )}

        <div>
          <Switch
            label={i18next.t("ui.mirrorLocomotiveImageOnThisDevice")}
            checked={imageMirrored}
            onChange={event => setLocoImageMirrored(loco.id, event.currentTarget.checked)}
          />
          <Text size="xs" c="dimmed" mt={4}> {i18next.t("ui.savedOnlyInThisBrowserItDoesNotChangeThe")} </Text>
        </div>

        <FileButton resetRef={resetFile} onChange={file => {
          onImageFile(file);
          resetFile.current?.();
        }} accept="image/png,image/jpeg,image/webp">
          {props => (
            <Button {...props} variant="light" leftSection={<IconPhoto size={16} />}>
              {t("locodialog.selectimage")}
            </Button>
          )}
        </FileButton>

        <TextInput
          label={t("locodialog.loconame")}
          value={loco.name}
          onChange={event => onPatch({ name: event.currentTarget.value })}
        />

        <NumberInput
          label={t("locodialog.locoaddress")}
          value={loco.address}
          min={1}
          onChange={value => onPatch({ address: Number(value) || 0 })}
        />

        <Checkbox
          label={t("locodialog.loco_direction_invert")}
          description={t("locodialog.loco_direction_invert_description")}
          checked={loco.invert}
          onChange={event => onPatch({ invert: event.currentTarget.checked })}
        />
        </Stack>
        <Stack gap="xs">
          <Group justify="space-between" gap={4}>
            <Text fw={600}>{i18next.t("locoEditor.speed_profile")}</Text>
            <SpeedStepsBadges address={loco.address} />
          </Group>
          <Text c="dimmed" size="xs">{i18next.t("locoEditor.dcc_speed_steps")}</Text>
          <NumberInput
            label={i18next.t("locoEditor.minimum_speed")}
            description={i18next.t("locoEditor.lowest_stable_running_speed_dcc_step")}
            value={loco.minimumSpeed ?? 8}
            min={1}
            max={126}
            onChange={value => onPatch({ minimumSpeed: Math.max(1, Math.min(126, Number(value) || 1)) })}
          />
          <NumberInput
            label={i18next.t("locoEditor.medium_speed")}
            description={i18next.t("locoEditor.reduced_running_speed_dcc_step")}
            value={loco.mediumSpeed ?? 24}
            min={1}
            max={126}
            onChange={value => onPatch({ mediumSpeed: Math.max(1, Math.min(126, Number(value) || 1)) })}
          />
        <NumberInput
          label={t("locodialog.loco_cruising_speed")}
          description={t("locodialog.loco_cruising_speed_description")}
          allowDecimal={false} value={loco.cruisingSpeed ?? Math.min(20, loco.maxSpeed)}
          min={1}
          max={Math.min(126, Math.max(1, loco.maxSpeed))}
          onChange={value => onPatch({ cruisingSpeed: Math.max(1, Math.min(Number(value) || 1, 126, loco.maxSpeed)) })}
        />

        <NumberInput
          label={t("locodialog.loco_max_speed")}
          value={loco.maxSpeed}
          min={1}
          max={126}
          allowDecimal={false}
          onChange={value => onPatch({ maxSpeed: Math.min(126, Number(value) || 0) })}
          onBlur={() => {
            const maxSpeed = Math.max(1, Math.min(126, loco.maxSpeed));
            onPatch({ maxSpeed, cruisingSpeed: Math.min(maxSpeed, loco.cruisingSpeed ?? 20) });
          }}
        />
        </Stack>
      </SimpleGrid>
      <LocoNotesEditor
        key={loco.id}
        loco={loco}
        onPatch={onPatch}
        t={t}
        notesExpanded={notesExpanded}
        setNotesExpanded={setNotesExpanded}
      />
    </ScrollArea>
  );
}
