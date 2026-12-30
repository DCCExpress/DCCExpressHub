import { useId } from "react";
import { ActionIcon, Button, Group, Input, Stack, Text, Textarea, Tooltip } from "@mantine/core";
import { IconArrowsMaximize } from "@tabler/icons-react";
import AppModal from "./common/AppModal";

export default function VehicleNotesEditor({ title, value, onChange, t, notesExpanded, setNotesExpanded, wagon = false, disabled = false }: {
  title: string; value: string; onChange: (value: string) => void; t: (key: string) => string;
  notesExpanded: boolean; setNotesExpanded: (expanded: boolean) => void; wagon?: boolean; disabled?: boolean;
}) {
  const inputId = useId();
  const close = () => setNotesExpanded(false);
  const label = t("locodialog.notes");
  const expandLabel = t("locodialog.expand_notes");
  const field = {
    ...(wagon ? { maxLength: 16000, disabled } : { placeholder: t("locodialog.notes_placeholder") }),
    value,
    onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => onChange(event.currentTarget.value),
  };

  return (
    <>
      <Group mt={wagon ? 0 : "xs"} mb={4} gap="xs">
        <Input.Label htmlFor={inputId}>{label}</Input.Label>
        <Tooltip label={expandLabel}>
          <ActionIcon
            disabled={disabled}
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
      <Textarea {...field} id={inputId} rows={wagon ? 3 : 4} resize="vertical" />

      <AppModal
        opened={notesExpanded}
        onClose={close}
        closeButtonProps={{ "aria-label": t("locodialog.close") }}
        title={<Text fw={700} truncate>{label} · {title}</Text>}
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
            <Text size="xs" c="dimmed">{t(wagon ? "wagon.notesHint" : "locodialog.notes_save_hint")}</Text>
            <Button style={{ flexShrink: 0 }} onClick={close}>{t("locodialog.notes_done")}</Button>
          </Group>
        </Stack>
      </AppModal>
    </>
  );
}
