import { Card, Checkbox, Group, Stack, Text } from "@mantine/core";
import { IconAlertTriangleFilled } from "@tabler/icons-react";
import { useEditorSettings } from "../context/EditorSettingsContext";
import { useTranslation } from "react-i18next";

type VisibilitySettingsProps = {
  title?: string;
};

export default function VisibilitySettings({
  title,
}: VisibilitySettingsProps) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useEditorSettings();

  return (
    <Card withBorder p="xs">
      <Stack gap={6}>
        <Group mb={2}>
          <Text fw={500}>{title ?? t("visibility.title")}</Text>
        </Group>

        <Checkbox
          mb={4}
          label={t("visibility.showOccupancyAddress")}
          checked={settings.showOccupacySensorAddress}
          onChange={(e) =>
            updateSettings({
              showOccupacySensorAddress: e.currentTarget.checked,
            })
          }
        />

        <Checkbox
          mb={4}
          label={t("visibility.showSensorAddress")}
          checked={settings.showSensorAddress}
          onChange={(e) =>
            updateSettings({
              showSensorAddress: e.currentTarget.checked,
            })
          }
        />

        <Checkbox
          mb={4}
          label={t("visibility.showTurnoutAddress")}
          checked={settings.showTurnoutAddress}
          onChange={(e) =>
            updateSettings({
              showTurnoutAddress: e.currentTarget.checked,
            })
          }
        />

        <Checkbox
          mb={4}
          label={t("visibility.showSignalAddress")}
          checked={settings.showSignalAddress}
          onChange={(e) =>
            updateSettings({
              showSignalAddress: e.currentTarget.checked,
            })
          }
        />

        <Checkbox
          mb={4}
          label={t("visibility.showSegments")}
          checked={settings.showSegments}
          onChange={(e) =>
            updateSettings({
              showSegments: e.currentTarget.checked,
            })
          }
        />
        <Checkbox
          mb={4}
          label={t("visibility.showPlannedRoutes")}
          checked={settings.showPlannedRoutes}
          onChange={e => updateSettings({ showPlannedRoutes: e.currentTarget.checked })}
        />
        <Checkbox
          mb={4}
          label={t("visibility.showReservedRoutes")}
          checked={settings.showReservedRoutes}
          onChange={e => updateSettings({ showReservedRoutes: e.currentTarget.checked })}
        />
        <Checkbox
          mb={4}
          label={t("visibility.showBlockNames")}
          checked={settings.showBlockNames}
          onChange={(e) =>
            updateSettings({
              showBlockNames: e.currentTarget.checked,
            })
          }
        />
        <Checkbox
          mb={4}
          label={t("visibility.showOrientation")}
          checked={settings.showOrientation !== false}
          onChange={e => updateSettings({ showOrientation: e.currentTarget.checked })}
        />
        <Checkbox
          mb={4}
          label={t("visibility.showBuildings")}
          checked={settings.showBuildings}
          onChange={(e) =>
            updateSettings({
              showBuildings: e.currentTarget.checked,
            })
          }
        />
        <Checkbox
          mb={4}
          label={t("visibility.showLabels")}
          checked={settings.showLabels}
          onChange={e => updateSettings({ showLabels: e.currentTarget.checked })}
        />
        <Checkbox
          mb={4}
          label={t("visibility.showEconomyCards")}
          checked={settings.showEconomyCards}
          onChange={e => updateSettings({ showEconomyCards: e.currentTarget.checked })}
        />
        <Checkbox
          mb={4}
          label={t("visibility.showGrid")}
          checked={settings.showGrid}
          onChange={(e) =>
            updateSettings({
              showGrid: e.currentTarget.checked,
            })
          }
        />
        <Checkbox
          p="xs"
          bg="var(--mantine-color-yellow-light)"
          style={{ borderRadius: "var(--mantine-radius-sm)" }}
          title={t("visibility.layoutWarningsHelp")}
          label={
            <Text component="span" size="sm" fw={700}>
              {t("visibility.showLayoutWarnings")}{" "}
              <IconAlertTriangleFilled aria-hidden size={17} color="#ffd43b"
                style={{ verticalAlign: "text-bottom", filter: "drop-shadow(0 1px 1px #0008)" }} />
            </Text>
          }
          checked={settings.showLayoutWarnings}
          onChange={e => updateSettings({ showLayoutWarnings: e.currentTarget.checked })}
        />
      </Stack>
    </Card>
  );
}
