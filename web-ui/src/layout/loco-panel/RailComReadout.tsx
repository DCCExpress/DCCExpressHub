import { Badge, Group, Paper, Stack, Text, Tooltip } from "@mantine/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { getRailComPositions, getRailComReadings, railComFreshMs, subscribeRailComReadings, subscribeRailComSensorChanges } from "@/services/railComSensorRuntime";

export default function RailComReadout({ address }: { address: number }) {
  const { t } = useTranslation();
  const values = useSyncExternalStore(subscribeRailComReadings, () => getRailComReadings(address));
  const [now, tick] = useState(Date.now);
  const [, refresh] = useState(0);
  useEffect(() => {
    const off = subscribeRailComSensorChanges(() => refresh(v => v + 1));
    const timer = window.setInterval(() => tick(Date.now()), 1000);
    return () => { off(); window.clearInterval(timer); };
  }, [address]);
  const positions = getRailComPositions(address);
  const age = (v: { time: number }) => Math.max(0, Math.floor((now - v.time) / 1000));
  return <Paper p="xs" withBorder w="100%">
    <Stack gap={3}>
      <Group justify="space-between" gap={4}>
        <Text fw={700} size="sm">RailCom · #{address}</Text>
        {!Object.keys(values).length && <Text size="xs" c="dimmed">{t("locopanel.rcMissing")}</Text>}
      </Group>
      <Group gap="xs" justify="space-between">
        {["rcSpeed", ...Object.keys(values).filter(k => k !== "rcSpeed")].map(key => {
          const v = values[key];
          const stale = v && now - v.time >= railComFreshMs;
          return <Text key={key} size="xs">
            {t("locopanel." + key)}{" "}
            <Text span fw={700} c={!v || stale ? "dimmed" : "teal"}>
              {v ? v.value + " " + v.unit + (stale && key !== "rcSpeed" ? " · " + age(v) + " s" : "") : "—"}
            </Text>
          </Text>;
        })}
      </Group>
      {positions.map(p => {
        const symbol = p.orientationBit == null ? "?" : p.orientationBit ? "F" : "R";
        const hint = p.orientationBit == null
          ? t("ui.trainTrackingUnknownOrientation")
          : t("ui.trainTrackingOrientation", { symbol });
        return <Group key={p.sensorAddress} gap={5}>
          <Text size="xs">{t("locopanel.rcSensor")} #{p.sensorAddress} · {t("locopanel.rcOrientation")}</Text>
          <Tooltip label={hint} multiline maw={280} withArrow>
            <Badge size="sm" variant="light" color={symbol === "?" ? "gray" : "blue"}
              aria-label={hint} tabIndex={0}>{symbol}</Badge>
          </Tooltip>
        </Group>;
      })}
    </Stack>
  </Paper>;
}
