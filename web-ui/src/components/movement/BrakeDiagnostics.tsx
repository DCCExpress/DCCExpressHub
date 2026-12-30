import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Loader, Paper, ScrollArea, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconActivity, IconInfoCircle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { approachSpeedDifference } from "@domain/brakingTrialSettings";
import AppModal from "@/components/common/AppModal";

type Trace = {
  time: string;
  address: number;
  sensor: number;
  outcome: string;
  requestedMs: number | null;
  completedMs: number | null;
  measuredMmS?: number | null;
  plan: {
    loco: string; block: string; direction: string; step: number;
    blockMm: number; targetMm: number; speedMmS: number; baseStopMm: number; holdSeconds: number;
    trialApproachMmS?: number;
    measurementMm?: number | null;
  };
};

export function BrakingInfo() {
  const { t } = useTranslation();
  return <Alert variant="light" color="blue" icon={<IconInfoCircle size={18}/>} title={t("brakeLog.setup")}>
    <Stack gap={4}>
      <Text size="sm">{t("brakeLog.approach")}</Text>
      <Text size="sm">{t("brakeLog.coast")}</Text>
    </Stack>
  </Alert>;
}

function BrakeEntry({ row }: { row: Trace }) {
  const { t, i18n } = useTranslation();
  const { plan, requestedMs, completedMs, outcome } = row;
  const planned = plan.holdSeconds * 1000;
  const lag = completedMs == null ? null : completedMs - planned;
  const difference = approachSpeedDifference(plan.trialApproachMmS, row.measuredMmS);
  const format = (value: number | null | undefined, unit: string) => value == null ? "—" :
    value.toLocaleString(i18n.language, { maximumFractionDigits: 2 }) + " " + unit;
  const signed = (value: number) => value.toLocaleString(i18n.language,
    { maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const values = [
    ["block", format(plan.blockMm,"mm")],
    ["target", format(plan.targetMm,"mm")],
    ["base", format(plan.baseStopMm,"mm")],
    ["speed", format(plan.speedMmS,"mm/s")],
    ["hold", format(planned,"ms")],
    ["timer", format(requestedMs == null ? null : requestedMs - planned,"ms")],
    ["send", format(completedMs == null || requestedMs == null ? null : completedMs - requestedMs,"ms")],
    ["distance", format(lag == null ? null : lag * plan.speedMmS / 1000,"mm")],
  ];
  const message = t((outcome.startsWith("precision_") ? "precisionAuto." : "brakeLog.") + outcome);
  return <Paper p="sm" withBorder>
    <Group justify="space-between" gap="xs">
      <Text size="sm" fw={700}>{plan.loco} #{row.address} → {plan.block}</Text>
      <Text size="xs" c="dimmed">{new Date(row.time).toLocaleTimeString(i18n.language)}</Text>
    </Group>
    <Group gap="xs" mb="xs">
      <Badge variant="light">{t("precisionAuto." + plan.direction)} · DCC {plan.step}</Badge>
      <Text size="xs">OCC #{row.sensor}</Text>
      <Text size="xs" fw={600} c={outcome === "sent" ? "teal" : "orange"}>{message}</Text>
    </Group>
    <Paper withBorder p="xs" mb="xs">
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <div>
          <Text size="xs" c="dimmed">{t("brakeLog.trial")}</Text>
          <Text size="sm" fw={600}>{format(plan.trialApproachMmS, "mm/s")}</Text>
        </div>
        <div>
          <Text size="xs" c="dimmed">{t("brakeLog.measured")}</Text>
          <Text size="sm" fw={600}>{format(row.measuredMmS, "mm/s")}</Text>
        </div>
        <div style={{ gridColumn: "span 2" }}>
          {difference ? <>
            <Text size="xs" c="dimmed">{t("brakeLog.difference")}</Text>
            <Badge color={difference.withinTolerance ? "teal" : "orange"} size="lg" tt="none" variant="light">
              {signed(difference.percent)}% · {signed(difference.delta)} mm/s
            </Badge>
          </> : <Text size="xs" c="dimmed">{t(plan.measurementMm ? "brakeLog.noTiming" : "brakeLog.noDistance")}</Text>}
        </div>
      </SimpleGrid>
    </Paper>
    <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
      {values.map(([key, value]) => <div key={key}>
        <Text size="xs" c="dimmed">{t("brakeLog." + key)}</Text>
        <Text size="sm" fw={600} style={{ fontVariantNumeric: "tabular-nums" }}>{value}</Text>
      </div>)}
    </SimpleGrid>
  </Paper>;
}

export default function BrakeDiagnostics() {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [rows, setRows] = useState<Trace[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      try {
        const response = await fetch("/api/settings/automation/precision-history",
          { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data.rows)) throw Error();
        if (!controller.signal.aborted) {
          setRows(data.rows);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, 2000);
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [opened]);
  return <>
    <Button size="compact-xs" variant="light" leftSection={<IconActivity size={16}/>}
      onClick={() => { setRows(null); setFailed(false); setOpened(true); }}>{t("brakeLog.title")}</Button>
    <AppModal opened={opened} onClose={() => setOpened(false)} title={t("brakeLog.title")} size="52rem" centered draggable>
      <Stack gap="xs">
        <Text size="sm">{t("brakeLog.legend")}</Text>
        <Text size="sm">{t("brakeLog.comparison")}</Text>
        {failed && <Alert color="orange">{t("brakeLog.failed")}</Alert>}
        <ScrollArea h="min(58dvh, 32rem)" offsetScrollbars>
          <Stack gap="xs">
            {!rows && !failed && <Loader size="sm"/>}
            {rows?.length === 0 && <Text size="sm" c="dimmed">{t("brakeLog.empty")}</Text>}
            {rows?.map(row => <BrakeEntry row={row} key={row.time + "-" + row.address}/>)}
          </Stack>
        </ScrollArea>
      </Stack>
    </AppModal>
  </>;
}
