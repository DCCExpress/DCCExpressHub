import { useState, useMemo } from "react";
import {
  Card,
  Group,
  SimpleGrid,
  SegmentedControl,
  Text,
  Title,
} from "@mantine/core";
import { useTranslation } from "react-i18next";

type Value = number | null;
export type Point = [
  time: number,
  cpu: Value,
  memory: Value,
  temp: Value,
  hubCpu: Value,
  rss: Value,
  newRun: number,
];
const hubSeries = [
  ["hubCpu", "blue", 4],
  ["hubMemory", "teal", 5],
] as const;
const series = [
  ["processor", "blue", 1],
  ["memory", "teal", 2],
  ["temperature", "orange", 3],
] as const;

export function Charts({
  rows,
  hub = false,
  children,
}: {
  rows: Point[];
  hub?: boolean;
  children?: React.ReactNode;
}) {
  const { t, i18n } = useTranslation("manager");
  const [range, setRange] = useState("5");
  const end = rows.at(-1)?.[0] ?? Date.now();
  const start = end - Number(range) * 60000;
  const visible = useMemo(
    () => rows.filter((p) => p[0] >= start),
    [rows, start],
  );
  return (
    <section style={{ marginTop: 28 }}>
      <Group justify="space-between" mb="sm">
        <Title order={4}>{t(hub ? "hubPerformance" : "performance")}</Title>
        <SegmentedControl
          name={hub ? "hub-range" : "system-range"}
          aria-label={
            t(hub ? "hubPerformance" : "performance") + " · " + t("range")
          }
          value={range}
          onChange={setRange}
          data={[5, 15, 60].map((minutes) => ({
            value: String(minutes),
            label: (minutes === 60 ? 1 : minutes).toLocaleString(
              i18n.language,
              {
                style: "unit",
                unit: minutes === 60 ? "hour" : "minute",
                unitDisplay: "short",
              },
            ),
          }))}
        />
      </Group>
      {children}
      <SimpleGrid cols={{ base: 1, md: hub ? 2 : 3 }} spacing="sm">
        {(hub ? hubSeries : series).map(([label, color, index]) => (
          <Plot
            key={label + range}
            rows={visible}
            start={start}
            end={end}
            index={index}
            label={t(label)}
            color={"var(--mantine-color-" + color + "-5)"}
          />
        ))}
      </SimpleGrid>
    </section>
  );
}

function Plot({
  rows,
  start,
  end,
  index,
  label,
  color,
}: {
  rows: Point[];
  start: number;
  end: number;
  index: 1 | 2 | 3 | 4 | 5;
  label: string;
  color: string;
}) {
  const { t, i18n } = useTranslation("manager");
  const [cursor, move] = useState<number>();
  const unit = index === 5 ? " MiB" : index === 3 ? " °C" : "%";
  const format = (n: number) =>
    n.toLocaleString(i18n.language, { maximumFractionDigits: 2 }) + unit;
  const clock = (n: number, precise = false) =>
    new Date(n).toLocaleTimeString(i18n.language, {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: precise ? "2-digit" : undefined,
    });
  const { points, segments, min, max, avg, low, high } = useMemo(() => {
    const values = rows.flatMap((row) =>
      row[index] === null ? [] : [row[index] as number],
    );
    const min = Math.min(...values),
      max = Math.max(...values);
    const low =
      index === 3 && values.length ? Math.floor((min - 2) / 5) * 5 : 0;
    const high =
      index === 5 && values.length
        ? Math.ceil((max + 1) / 10) * 10
        : index === 3 && values.length
          ? Math.ceil((max + 2) / 5) * 5
          : 100;
    const points: { x: number; y: number; time: number; value: number }[] = [];
    const segments: string[] = [];
    let gap = true;
    for (const row of rows) {
      const value = row[index];
      if (value === null) {
        gap = true;
        continue;
      }
      const x = (100 * (row[0] - start)) / (end - start),
        y = (100 * (high - value)) / (high - low);
      if (
        gap ||
        (index >= 4 && row[6]) ||
        row[0] - (points.at(-1)?.time ?? 0) > 6000
      )
        segments.push("");
      segments[segments.length - 1] += x.toFixed(2) + "," + y.toFixed(2) + " ";
      points.push({ x, y, time: row[0], value });
      gap = false;
    }
    return {
      points,
      segments,
      min,
      max,
      avg: values.reduce((a, b) => a + b, 0) / values.length,
      low,
      high,
    };
  }, [rows, index, start, end]);
  const active =
    cursor === undefined || !points.length
      ? undefined
      : points.reduce((best, p) =>
          Math.abs(p.x - cursor) < Math.abs(best.x - cursor) ? p : best,
        );
  const dot =
    active ?? (rows.at(-1)?.[index] != null ? points.at(-1) : undefined);
  const id = "fill" + index;
  return (
    <Card withBorder className="metric">
      <Group justify="space-between">
        <Text fw={600}>{label}</Text>
        <Text size="sm" fw={700} style={{ color }}>
          {dot ? format(dot.value) : "—"}
        </Text>
      </Group>
      <div
        style={{
          position: "relative",
          height: 132,
          margin: "20px 6px 6px 38px",
          touchAction: "pan-y",
        }}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          move(((e.clientX - box.left) * 100) / box.width);
        }}
        onPointerLeave={() => move(undefined)}
      >
        {[high, (high + low) / 2, low].map((n, i) => (
          <Text
            key={i}
            size="xs"
            c="dimmed"
            style={{
              position: "absolute",
              right: "104%",
              top: i * 50 + "%",
              transform: "translateY(-50%)",
            }}
          >
            {n.toLocaleString(i18n.language)}
          </Text>
        ))}
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={label}
        >
          <defs>
            <linearGradient id={id} x2="0" y2="1">
              <stop stopColor={color} stopOpacity=".34" />
              <stop offset="100%" stopColor={color} stopOpacity=".035" />
            </linearGradient>
          </defs>
          <path
            d="M0 0H100 M0 50H100 M0 100H100"
            stroke="currentColor"
            opacity=".16"
            strokeDasharray="2 2"
            vectorEffect="non-scaling-stroke"
          />
          {segments.map((line, i) => {
            const first = line.split(",")[0],
              last = line.trim().split(" ").at(-1)?.split(",")[0];
            return (
              <g key={i}>
                <polygon
                  points={first + ",100 " + line + last + ",100"}
                  fill={"url(#" + id + ")"}
                />
                <polyline
                  points={line}
                  fill="none"
                  stroke={color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
        </svg>
        {!points.length && (
          <Text size="xs" c="dimmed" pos="absolute" top="35%">
            {t("noSamples")}
          </Text>
        )}
        {dot && (
          <span
            style={{
              position: "absolute",
              left: dot.x + "%",
              top: dot.y + "%",
              transform: "translate(-50%,-50%)",
              background: color,
              width: 8,
              height: 8,
              borderRadius: "50%",
            }}
          />
        )}
        {active && (
          <div
            style={{
              position: "absolute",
              left: active.x + "%",
              insetBlock: 0,
              borderLeft: "1px dashed " + color,
              pointerEvents: "none",
            }}
          >
            <Text
              size="xs"
              role="tooltip"
              style={{
                position: "absolute",
                top: active.y > 50 ? 8 : 90,
                right: active.x > 50 ? 6 : undefined,
                left: active.x <= 50 ? 6 : undefined,
                background: "var(--mgr-canvas)",
                padding: "4px 7px",
                borderRadius: 6,
                whiteSpace: "nowrap",
              }}
            >
              {clock(active.time, true)} · {format(active.value)}
            </Text>
          </div>
        )}
      </div>
      <Group justify="space-between" ml={38} mb="md">
        {[start, end].map((time) => (
          <Text key={time} size="xs" c="dimmed">
            {clock(time)}
          </Text>
        ))}
      </Group>
      <Group justify="space-between" gap={4}>
        {[
          [t("minimum"), min],
          [t("mean"), avg],
          [t("maximum"), max],
        ].map(([name, n]) => (
          <div key={name}>
            <Text size="xs" c="dimmed">
              {name}
            </Text>
            <Text fw={600} size="sm">
              {points.length ? format(Number(n)) : "—"}
            </Text>
          </div>
        ))}
      </Group>
    </Card>
  );
}
