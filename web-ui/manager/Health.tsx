import { useEffect, useState } from "react";
import { Card, Group, Text, Title, SimpleGrid, Progress } from "@mantine/core";
import {
  IconCpu,
  IconDeviceDesktopAnalytics,
  IconTemperature,
  IconDatabase,
  IconClock,
  IconActivityHeartbeat,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Charts, type Point } from "./Charts";

type Sample = {
  model: string;
  cores?: number;
  history: Point[];
  reset: boolean;
  memory?: number;
  used?: number;
  disk?: number;
  occupied?: number;
  temperature?: number;
  uptime?: number;
  hub?: { pid?: number; threads?: number; uptime?: number; stopped?: boolean };
  load?: number[];
  cpu?: number;
};

export function Health({ token }: { token: string }) {
  const { t, i18n } = useTranslation("manager");
  const [sample, update] = useState<Sample>();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let rows: Point[] = [],
      timer: number,
      closed = false;
    const controller = new AbortController();
    async function poll() {
      if (document.hidden) {
        timer = window.setTimeout(poll, 3000);
        return;
      }
      try {
        const result = await fetch("/api", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token.trim(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ action: "health", since: rows.at(-1)?.[0] }),
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(6000),
          ]),
        });
        if (!result.ok) throw Error();
        const current: Sample = await result.json();
        if (closed) return;
        rows = current.reset
          ? current.history
          : rows.concat(current.history).slice(-1200);
        update({ ...current, history: rows });
        setOffline(false);
      } catch {
        if (closed) return;
        update(undefined);
        setOffline(true);
      }
      timer = window.setTimeout(poll, 3000);
    }
    void poll();
    return () => {
      closed = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [token]);
  const format = (v: number) =>
    v.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
  const uptime = (duration?: number) =>
    duration === undefined
      ? "—"
      : [
          ["day", Math.floor(duration / 86400)],
          ["hour", Math.floor(duration / 3600) % 24],
          ["minute", Math.floor(duration / 60) % 60],
        ]
          .map(([unit, n]) =>
            Number(n) || unit === "minute"
              ? Number(n).toLocaleString(i18n.language, {
                  style: "unit",
                  unit: String(unit),
                  unitDisplay: "short",
                })
              : "",
          )
          .filter(Boolean)
          .join(" ");
  const capacity = (used?: number, total?: number) => {
    if (!total || used === undefined) return {};
    const scale = total >= 2 ** 30 ? 2 ** 30 : 2 ** 20;
    return {
      value: (100 * used) / total,
      detail:
        format(used / scale) +
        " / " +
        format(total / scale) +
        (scale === 2 ** 30 ? " GiB" : " MiB"),
    };
  };
  const metrics = [
    {
      title: "processor",
      icon: IconCpu,
      color: "blue",
      value: sample?.cpu,
      detail: sample?.cores ? t("cores", { count: sample.cores }) : "",
    },
    {
      title: "memory",
      icon: IconDeviceDesktopAnalytics,
      color: "teal",
      ...capacity(sample?.used, sample?.memory),
    },
    {
      title: "storage",
      icon: IconDatabase,
      color: "violet",
      ...capacity(sample?.occupied, sample?.disk),
    },
    {
      title: "temperature",
      icon: IconTemperature,
      color: "orange",
      value: sample?.temperature,
      detail: "CPU",
      thermal: true,
    },
  ];
  return (
    <section>
      <Group justify="space-between" mb="sm" gap="xs">
        <Group gap="xs">
          <IconActivityHeartbeat
            size={22}
            color="var(--mantine-color-teal-5)"
          />
          <Title order={4}>{t("health")}</Title>
        </Group>
        <Text size="sm" c={offline ? "orange" : "dimmed"}>
          {offline ? t("offline") : sample?.model}
        </Text>
      </Group>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
        {metrics.map(({ title, icon: Icon, color, value, detail, thermal }) => (
          <Card withBorder key={title} className="metric">
            <Group gap="xs" wrap="nowrap">
              <Icon size={20} color={"var(--mantine-color-" + color + "-5)"} />
              <Text size="sm" fw={600}>
                {t(title)}
              </Text>
            </Group>
            <Text className="reading">
              {value === undefined
                ? "—"
                : title === "processor"
                  ? value.toLocaleString(i18n.language, { maximumFractionDigits: 2 }) + "%"
                  : format(value) + (thermal ? " °C" : "%")}
            </Text>
            <Text size="xs" c="dimmed" mb="sm">
              {detail || "—"}
            </Text>
            {!thermal ? (
              <Progress
                color={color}
                value={value ?? 0}
                size={5}
                aria-label={t(title)}
              />
            ) : (
              <div className="thermalLine" />
            )}
          </Card>
        ))}
      </SimpleGrid>
      <Group mt="md" justify="space-between" gap="xs">
        <Group gap={6}>
          <IconClock size={16} />
          <Text size="sm">
            {t("uptime")} · {uptime(sample?.uptime)}
          </Text>
        </Group>
        <Text size="sm">
          {t("load")} · {sample?.load?.map(format).join(" / ") || "—"}
        </Text>
      </Group>
      <Charts rows={sample?.history ?? []} />
      <Charts rows={sample?.history ?? []} hub>
        <Group gap="sm" mb="sm" justify="space-between">
          {sample?.hub?.pid ? (
            <Group gap="md">
              <Text size="sm">PID · {sample.hub.pid}</Text>
              <Text size="sm">
                {t("threads")} · {sample.hub.threads}
              </Text>
              <Text size="sm">
                {t("uptime")} · {uptime(sample.hub.uptime)}
              </Text>
            </Group>
          ) : (
            <Text size="sm" c="dimmed">
              {t(sample?.hub?.stopped ? "stopped" : "offline")}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {t("hubScale")}
          </Text>
        </Group>
      </Charts>
    </section>
  );
}
