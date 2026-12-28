import { Checkbox, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { AutomationButtonElement } from "@/models/editor/elements/AutomationButtonElement";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { MovementDocument } from "@/domain/movement";

type Props = {
  button: AutomationButtonElement;
  layout: LayoutView;
  movements: MovementDocument;
  before: () => void;
  changed: () => void;
};

export function AutomationButtonSettings({ button, layout, movements, before, changed }: Props) {
  const { t } = useTranslation();
  const group = (key: "stationRouteIds" | "sequenceIds", title: string,
    items: { id: string; name: string; enabled: boolean }[]) => {
    const ids = button[key];
    const missing = ids.filter(id => !items.some(item => item.id === id));
    const toggle = (id: string, checked: boolean) => {
      before();
      button[key] = checked ? [...ids, id] : ids.filter(value => value !== id);
      changed();
    };
    return <Stack gap={6}>
      <Text size="sm" fw={700}>{title}</Text>
      {!items.length && !missing.length && <Text size="xs" c="dimmed">{t("ui.autoButtonEmpty")}</Text>}
      {items.map(item => <Checkbox key={item.id} size="sm" checked={ids.includes(item.id)}
        label={item.enabled ? item.name : item.name + " · " + t("ui.disabled")}
        disabled={!item.enabled && !ids.includes(item.id)}
        onChange={event => toggle(item.id, event.currentTarget.checked)} />)}
      {missing.map(id => <Checkbox key={id} size="sm" checked color="orange"
        label={t("ui.autoButtonMissing", { id })} onChange={() => toggle(id, false)} />)}
    </Stack>;
  };
  return <Stack gap="sm">
    <Text size="xs">{t("ui.autoButtonHint")}</Text>
    {group("stationRouteIds", t("ui.automationMovementTypeStation"), layout.stationRoutes)}
    {group("sequenceIds", t("ui.automationMovementTypeSequential"), movements.sequences)}
  </Stack>;
}
