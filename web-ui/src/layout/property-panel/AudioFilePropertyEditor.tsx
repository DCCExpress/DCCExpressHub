import { useTranslation } from "react-i18next";
import i18next from "i18next";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconDeviceSdCard,
  IconFolder,
  IconFolderOpen,
  IconPlayerPlayFilled,
  IconRefresh,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { BaseElement } from "../../models/editor/core/BaseElement";
import type { IEditableProperty } from "../../models/editor/elements/PropertyDescriptor";
import type { PropertyChangeHandler } from "./propertyPanelTypes";

import AppModal from "../../components/common/AppModal";

type StorageEntry = {
  name: string;
  path: string;
  type: "file" | "directory";
  size: number;
};

type StorageListing = {
  path: string;
  available?: boolean;
  message?: string;
  entries: StorageEntry[];
};

type AudioFileInputProps = {
  compact?: boolean;
  label: string;
  value: string;
  readonly?: boolean;
  allowManualInput?: boolean;
  description?: string;
  onChange: (value: string) => void;
  onTest?: (
    source?: string
  ) => void;
};

type AudioFilePropertyEditorProps = {
  prop: IEditableProperty;
  selectedElement: BaseElement;
  onChange: PropertyChangeHandler;
};

const AUDIO_EXTENSIONS = /\.(?:mp3|wav|ogg|flac|m4a|aac)$/i;
const DEFAULT_AUDIO_PATH = "/sd/audio";
const SD_ROOT = "/sd";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parentPath(path: string): string {
  if (path === SD_ROOT || path === "/") return SD_ROOT;

  const normalized = path.replace(/\/+$/, "");
  const slash = normalized.lastIndexOf("/");

  if (slash <= SD_ROOT.length) {
    return SD_ROOT;
  }

  return normalized.slice(0, slash);
}

export function AudioFileInput({
  compact = false,
  label,
  value,
  readonly = false,
  allowManualInput = true,
  description,
  onChange,
  onTest,
}: AudioFileInputProps) {
  useTranslation();

  const [opened, setOpened] = useState(false);
  const [currentPath, setCurrentPath] = useState(DEFAULT_AUDIO_PATH);
  const [entries, setEntries] = useState<StorageEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = useCallback(async (path: string, allowAudioFallback = false) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/list?path=${encodeURIComponent(path)}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        if (allowAudioFallback && path === DEFAULT_AUDIO_PATH) {
          setCurrentPath(SD_ROOT);
          await loadDirectory(SD_ROOT, false);
          return;
        }

        throw new Error(i18next.t("ui.couldNotOpenHttp", { value1: path, value2: response.status }));
      }

      const listing = await response.json() as StorageListing;

      if (listing.available === false) {
        setEntries([]);
        setError(listing.message || "SD card is not available.");
        return;
      }

      const visibleEntries = (listing.entries ?? [])
        .filter(entry => entry.type === "directory" || AUDIO_EXTENSIONS.test(entry.name))
        .sort((left, right) => {
          if (left.type !== right.type) {
            return left.type === "directory" ? -1 : 1;
          }

          return left.name.localeCompare(right.name);
        });

      setEntries(visibleEntries);
    } catch (loadError) {
      setEntries([]);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [i18next.resolvedLanguage]);

  useEffect(() => {
    if (!opened) return;

    const startPath =
      value.startsWith("/sd/")
        ? parentPath(value)
        : DEFAULT_AUDIO_PATH;

    setCurrentPath(startPath);
    void loadDirectory(startPath, startPath === DEFAULT_AUDIO_PATH);
  }, [opened, value, loadDirectory]);

  const selectedName = useMemo(() => {
    if (!value) return "No audio file selected";
    const parts = value.split("/").filter(Boolean);
    return parts.at(-1) ?? value;
  }, [value]);

  const chooseFile = (entry: StorageEntry) => {
    onChange(entry.path);
    setOpened(false);
  };

  return (
    <>
      <Stack gap={6}>
        <TextInput
          size={compact ? "xs" : "sm"}
          label={label}
          description={description}
          value={value}
          placeholder="/sd/audio/horn.mp3"
          readOnly={
            readonly ||
            !allowManualInput
          }
          onChange={
            event => {
              if (
                !readonly &&
                allowManualInput
              ) {
                onChange(
                  event.currentTarget.value
                );
              }
            }
          }
          rightSection={
            <Group gap={2} wrap="nowrap">
              <ActionIcon
                size="sm"
                variant="subtle"
                title={i18next.t("ui.chooseAudioFromHubSdCard")}
                disabled={readonly}
                onClick={event => {
                  event.preventDefault();
                  event.stopPropagation();
                  setOpened(true);
                }}
              >
                <IconFolderOpen size={16} />
              </ActionIcon>

              <ActionIcon
                size="sm"
                variant="subtle"
                title={i18next.t("ui.testAudio")}
                disabled={!value || !onTest}
                onClick={event => {
                  event.preventDefault();
                  event.stopPropagation();
                  onTest?.();
                }}
              >
                <IconPlayerPlayFilled size={16} />
              </ActionIcon>
            </Group>
          }
          rightSectionWidth={68}
        />

        {!compact && <Text size="xs" c="dimmed">
          {i18next.t("ui.selected")} {selectedName}{i18next.t("ui.thePickerReadsAudioFilesDirectlyFromTheHubSd")}
        </Text>}
      </Stack>

      <AppModal
        opened={opened}
        onClose={() => setOpened(false)}
        title={i18next.t("ui.chooseAudioFromSdCard")}
        size="lg"
        centered
        draggable
        returnFocus={false}
      >
        <Stack gap="sm">
          <Group justify="space-between" wrap="nowrap">
            <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
              <IconDeviceSdCard size={20} />
              <Text fw={700} truncate>{currentPath}</Text>
            </Group>

            <Group gap={6} wrap="nowrap">
              <ActionIcon
                variant="light"
                title={i18next.t("ui.parentFolder")}
                disabled={currentPath === SD_ROOT || loading}
                onClick={() => {
                  const nextPath = parentPath(currentPath);
                  setCurrentPath(nextPath);
                  void loadDirectory(nextPath);
                }}
              >
                <IconArrowLeft size={17} />
              </ActionIcon>

              <ActionIcon
                variant="light"
                title={i18next.t("ui.refresh")}
                loading={loading}
                onClick={() => void loadDirectory(currentPath)}
              >
                <IconRefresh size={17} />
              </ActionIcon>
            </Group>
          </Group>

          {error && (
            <Alert color="red" icon={<IconAlertTriangle size={18} />}>
              {error}
            </Alert>
          )}

          <ScrollArea.Autosize mah="55vh">
            {loading ? (
              <Group justify="center" py="xl"><Loader /></Group>
            ) : entries.length === 0 ? (
              <Text c="dimmed" ta="center" py="xl">
                {i18next.t("ui.noSupportedAudioFilesOrFoldersFoundHere")}
              </Text>
            ) : (
              <Stack gap={6}>
                {entries.map(entry => (
                  <Card
                    key={entry.path}
                    withBorder
                    p="sm"
                    radius="sm"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      if (entry.type === "directory") {
                        setCurrentPath(entry.path);
                        void loadDirectory(entry.path);
                      } else {
                        chooseFile(entry);
                      }
                    }}
                  >
                    <Group justify="space-between" wrap="nowrap">
                      <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                        {entry.type === "directory" && (
                          <IconFolder size={20} />
                        )}

                        <div style={{ minWidth: 0 }}>
                          <Text fw={600} truncate>{entry.name}</Text>
                          <Text size="xs" c="dimmed">
                            {entry.type === "directory" ? i18next.t("ui.directory2") : formatFileSize(entry.size)}
                          </Text>
                        </div>
                      </Group>

                      {entry.type === "file" && (
                        <Group
                          gap="xs"
                          wrap="nowrap"
                        >
                          <Badge
                            variant="filled"
                            color="dark"
                          >
                            {i18next.t("ui.audio2")}
                          </Badge>

                          {onTest && (
                            <ActionIcon
                              variant="filled"
                              color="cyan"
                              title={i18next.t("ui.testAudio")}
                              onPointerDown={
                                event => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                }
                              }
                              onMouseDown={
                                event => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                }
                              }
                              onClick={
                                event => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  onTest(
                                    entry.path
                                  );
                                }
                              }
                            >
                              <IconPlayerPlayFilled
                                size={16}
                              />
                            </ActionIcon>
                          )}
                        </Group>
                      )}
                    </Group>
                  </Card>
                ))}
              </Stack>
            )}
          </ScrollArea.Autosize>

          <Group justify="space-between">
            <Button
              variant="subtle"
              onClick={() => {
                setCurrentPath(SD_ROOT);
                void loadDirectory(SD_ROOT);
              }}
            >
              {i18next.t("ui.sdRoot")}
            </Button>
            <Button variant="default" onClick={() => setOpened(false)}>
              {i18next.t("ui.cancel")}
            </Button>
          </Group>
        </Stack>
      </AppModal>
    </>
  );
}

export default function AudioFilePropertyEditor({
  prop,
  selectedElement,
  onChange,
}: AudioFilePropertyEditorProps) {
  const value = String((selectedElement as any)[prop.key] ?? "");

  return (
    <AudioFileInput
      label={prop.label}
      value={value}
      readonly={prop.readonly === true}
      onChange={nextValue => onChange(prop, nextValue)}
      {...(
        prop.callback
          ? {
              onTest: () => {
                prop.callback?.();
              },
            }
          : {}
      )}
    />
  );
}
