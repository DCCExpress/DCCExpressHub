import { Badge, Group, Stack, Text, ThemeIcon, Tooltip } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";

export default function CruisingSpeedInfo({ speed, compact = false, details }: {
  speed?: number;
  compact?: boolean;
  details?: string;
}) {
  const { t } = useTranslation();
  const hint = t("precisionAuto.cruiseHint");
  const title = t("locodialog.loco_cruising_speed");

  if (compact) return (
    <Tooltip label={hint} multiline w={250} withArrow events={{ hover: true, focus: true, touch: true }}>
      <Badge tabIndex={0} aria-label={hint} variant="light" color="blue" radius="sm" tt="none"
        leftSection={<IconInfoCircle size={14} style={{ display: "block" }} />}>
        {title}
      </Badge>
    </Tooltip>
  );

  return (
    <Group role="note" gap="xs" wrap="nowrap" px="sm" py={8} w="100%" align={details ? "flex-start" : "center"}
      style={{
        border: "1px solid var(--mantine-color-blue-light-hover)",
        borderRadius: "var(--mantine-radius-md)",
        background: "var(--mantine-color-blue-light)",
      }}>
      <ThemeIcon variant="transparent" color="blue" size={22} aria-hidden="true">
        <IconInfoCircle size={20} />
      </ThemeIcon>
      <Stack gap={4} style={{ flex: 1 }}>
        <Text size="sm" fw={500} lh={1.4}>{hint}</Text>
        {details && <Text size="sm" lh={1.4}>{details}</Text>}
      </Stack>
      {speed !== undefined && <Badge color="blue" variant="filled" style={{ flexShrink: 0 }}>DCC {speed}</Badge>}
    </Group>
  );
}
