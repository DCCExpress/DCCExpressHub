import locoI18n from "i18next";
import { Card, Group, SegmentedControl, Stack, Text } from "@mantine/core";

type ConsistMode = "pull" | "push";

type Props = {
  trainLengthMm: number;
  locomotiveLengthMm: number;
  wagonsLengthMm: number;
  entireTrainDetectable: boolean;
  clearanceMarginMm: number;
  mode: ConsistMode;
  onModeChange: (mode: ConsistMode) => void;
};

export default function TrainGeometryPreview({
  trainLengthMm,
  locomotiveLengthMm,
  wagonsLengthMm,
  entireTrainDetectable,
  clearanceMarginMm,
  mode,
  onModeChange,
}: Props) {
  const height = 40;
  const locomotiveWidth = 113 * height / 44;
  const wagonWidth = 264;
  const startX = (650 - locomotiveWidth - wagonWidth) / 2;
  const locomotiveX = mode === "pull" ? startX + wagonWidth : startX;
  const wagonX = mode === "pull" ? startX : startX + locomotiveWidth;
  const trackY = 156;
  const blockLeft = 100;
  const blockRight = 550;

  return (
    <Stack gap="sm">
      <Group justify="space-between" align="center" wrap="wrap">
        <Text fw={600}>{locoI18n.t("locoEditor.train_geometry")}</Text>
        <SegmentedControl
          size="xs"
          value={mode}
          onChange={value => onModeChange(value as ConsistMode)}
          data={[{ label: locoI18n.t("locoEditor.pull"), value: "pull" }, { label: locoI18n.t("locoEditor.push"), value: "push" }]}
        />
      </Group>
      <Card withBorder p="sm">
        <svg viewBox="0 0 650 225" width="100%" role="img"
          aria-label={mode === "pull" ? locoI18n.t("locoEditor.train_pulling_to_the_right_within_a") : locoI18n.t("locoEditor.train_pushing_to_the_right_within_a")}>
          <defs>
            <marker id="train-geometry-forward-arrow" markerWidth="9" markerHeight="9" refX="8" refY="4" orient="auto">
              <path d="M0 0 L8 4 L0 8 Z" fill="currentColor" />
            </marker>
          </defs>
          <text x="325" y="17" textAnchor="middle" fill="currentColor" fontSize="14">{locoI18n.t("locoEditor.forward")}</text>
          <path d="M170 33 H480" fill="none" stroke="currentColor" strokeWidth="3" markerEnd="url(#train-geometry-forward-arrow)" />

          {/* The consist sits about 80 px below the direction arrow. */}
          <image href="/images/bobo.png" x={locomotiveX} y="113"
            width={locomotiveWidth} height={height} preserveAspectRatio="xMidYMid meet" />
          <image href="/images/vagon.png" x={wagonX} y="113"
            width={wagonWidth} height={height} preserveAspectRatio="xMidYMid meet" />

          {/* Track sleepers and rails are purely illustrative. */}
          {Array.from({ length: 31 }, (_, index) => (
            <path key={index} d={`M${25 + index * 20} ${trackY - 7} v17`}
              stroke="#64748b" strokeWidth="3" />
          ))}
          <path d={`M20 ${trackY - 3} H630 M20 ${trackY + 6} H630`}
            fill="none" stroke="#94a3b8" strokeWidth="2" />

          {/* The highlighted block occupies only the section between boundary lines. */}
          <path d={`M${blockLeft} ${trackY + 2} H${blockRight}`}
            stroke="#ef4444" strokeWidth="7" strokeLinecap="butt" />
          <path d={`M${blockLeft} ${trackY - 23} V${trackY + 30} M${blockRight} ${trackY - 23} V${trackY + 30}`}
            stroke="#ef4444" strokeWidth="3" strokeDasharray="5 3" fill="none" />
          <text x="325" y="205" textAnchor="middle" fill="#ef4444" fontSize="13">{locoI18n.t("locoEditor.block")}</text>
        </svg>
      </Card>
      <Text size="xs" c="dimmed">
        {locoI18n.t("locoEditor.locomotive")} {locomotiveLengthMm} {locoI18n.t("locoEditor.mm_wagons")} {wagonsLengthMm} {locoI18n.t("locoEditor.mm_total")} {trainLengthMm} {locoI18n.t("locoEditor.mm_clearance")} {clearanceMarginMm} mm
      </Text>
      <Text size="xs" c="dimmed">
        {entireTrainDetectable
          ? locoI18n.t("locoEditor.entire_train_electrically_detectable_occupancy_can_remain")
          : locoI18n.t("locoEditor.locomotive_only_detection_an_off_sensor_does")}
      </Text>
    </Stack>
  );
}
