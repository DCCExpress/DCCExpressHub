import { Badge, Group, Paper, SegmentedControl, Stack, Text } from "@mantine/core";
import { IconArrowRight } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { Loco } from "@domain/types";
import type { Wagon } from "@domain/wagons";
import VehicleImage from "../VehicleImage";

export default function TrainGeometryPreview({ loco, cars, update }: {
  loco: Loco; cars: Wagon[]; update: (patch: Partial<Loco>) => void;
}) {
  const { t } = useTranslation();
  const mode = loco.trainConsistMode ?? "pull";
  const length = loco.locomotiveLengthMm ?? loco.length;
  const wagons = loco.wagonsLengthMm ?? 0;
  const margin = loco.trainClearanceMarginMm ?? 30;
  const engine = { id: "engine", code: loco.name, lengthMm: length, image: loco.image || "/images/bobo.png" };
  const vehicles: Pick<Wagon, 'id' | 'code' | 'lengthMm' | 'image'>[] = cars.length ? [...cars] : wagons ? [{ id: "manual", code: t("wagon.title"), lengthMm: wagons, image: "" }] : [];
  if (mode === "pull") vehicles.reverse().push(engine);
  else vehicles.unshift(engine);
  const scale = Math.min(1.38, 800 / Math.max(1, length + wagons));
  const metrics = [length, wagons, length + wagons, length + wagons + margin];
  const labels = ["engine", "title", "total", "minimum"];
  return <Paper p="sm" withBorder>
    <Group justify="space-between" gap={4}>
      <Group gap={6}><Text fw={600} size="sm">{t("locoEditor.forward")}</Text><IconArrowRight size={20} color="var(--mantine-color-blue-5)" /></Group>
      <SegmentedControl size="xs" value={mode} onChange={value => update({ trainConsistMode: value === "push" ? "push" : "pull" })}
        data={["pull", "push"].map(value => ({ value, label: t("locoEditor." + value) }))} />
    </Group>
    <div className="consist-track" role="img" aria-label={mode === "pull" ? t("locoEditor.train_pulling_to_the_right_within_a") : t("locoEditor.train_pushing_to_the_right_within_a")}>
      {vehicles.map((v, i) => <Stack key={i} gap={6} align="center" style={{ width: (v.lengthMm ?? 0) * scale, minWidth: 0 }}>
        <Badge size="sm" tt="none" title={v.code} variant="light" maw="100%">{v.code}</Badge>
        <VehicleImage src={v.image || "/images/vagon.png"} alt={v.code} />
      </Stack>)}
    </div>
    <div className="consist-metrics">{metrics.map((value, i) => <div key={i}>
      <Text size="xs" c="dimmed">{t("wagon." + labels[i])}</Text>
      <Text fw={700} c={i === 3 ? "blue" : "inherit"}>{value} mm</Text>
    </div>)}</div>
  </Paper>;
}
