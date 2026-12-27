import { useCallback, useState } from "react";
import { ActionIcon, Menu, useMantineColorScheme } from "@mantine/core";
import { showNotification } from "@mantine/notifications";
import { IconCamera, IconLayoutDashboard, IconRoute, IconSelect } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useEditorSettings } from "@/context/EditorSettingsContext";
import { renderLayoutScreenshot } from "@/models/editor/rendering/layoutScreenshot";
import { captureHub, downloadScreenshot, type ScreenshotKind, type ScreenshotRect } from "@/services/screenshot";
import ScreenshotSelection from "./ScreenshotSelection";

type Props = Pick<Parameters<typeof renderLayoutScreenshot>[0], "layout" | "locos" | "addressWarnings"> & {
  onEmergencyStop: () => void;
};

export default function LayoutScreenshotMenu({ onEmergencyStop, ...props }: Props) {
  const { t } = useTranslation();
  const { settings } = useEditorSettings();
  const { colorScheme } = useMantineColorScheme();
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const cancel = useCallback(() => setSelecting(false), []);

  async function save(kind: ScreenshotKind, rect?: ScreenshotRect) {
    if (busy) return;
    setSelecting(false);
    setBusy(true);
    try {
      const png = await (kind === "layout"
        ? renderLayoutScreenshot({ ...props, settings, colorScheme })
        : captureHub(rect));
      downloadScreenshot(png, kind);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const message = code === "empty_layout" ? t("ui.screenshotEmpty") : t("ui.screenshotError");
      showNotification({ color: "red", title: t("ui.screenshot"), message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Menu position="bottom-end" shadow="md" transitionProps={{ duration: 0 }}>
      <Menu.Target>
        <ActionIcon variant="light" color="cyan" title={t("ui.screenshot")} aria-label={t("ui.screenshot")}
          aria-busy={busy} disabled={busy} style={busy ? { cursor: "progress" } : undefined}>
          <IconCamera size={20} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown data-screenshot-exclude>
        <Menu.Label>{t("ui.screenshot")}</Menu.Label>
        <Menu.Item leftSection={<IconRoute size={18} />} onClick={() => void save("layout")}>
          {t("ui.screenshotLayout")}
        </Menu.Item>
        <Menu.Item leftSection={<IconLayoutDashboard size={18} />} onClick={() => void save("hub")}>
          {t("ui.screenshotHub")}
        </Menu.Item>
        <Menu.Item leftSection={<IconSelect size={18} />} onClick={() => setSelecting(true)}>
          {t("ui.screenshotRectangle")}
        </Menu.Item>
      </Menu.Dropdown>
      {selecting && <ScreenshotSelection onCancel={cancel} onEmergencyStop={onEmergencyStop}
        onSelect={rect => void save("rectangle", rect)} />}
    </Menu>
  );
}
