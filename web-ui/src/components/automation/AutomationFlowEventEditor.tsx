import {
  Alert,
  Button,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import i18next from "i18next";
import { useEffect, useState } from "react";
import {
  defaultFlowRule,
  locoConditions,
  type AutomationFlowNodeData as Data,
  type FlowRule,
} from "../../domain/automationFlow";
import type { SerializedLayoutDto } from "../../domain/layout/layoutDto";
import type { AutomationBlockOption } from "../../services/automationBlockCatalog";
import { AudioFileInput } from "../../layout/property-panel/AudioFilePropertyEditor";
import { audioManager } from "../../services/audioManager";
import AutomationFlowLocoInputEditor from "./AutomationFlowLocoInputEditor";
import AutomationFlowBlockEditor from "./AutomationFlowBlockEditor";

type Props = {
  data: Data;
  onChange: (patch: Partial<Data>) => void;
  blocks: AutomationBlockOption[];
};
function t(key: string) {
  return i18next.t("ui.flow_" + key);
}
const options = (values: string[]) =>
  values.map((value) => ({ value, label: t(value) }));
const fields = [
  "sensor",
  "block",
  "blockLoco",
  "blockTarget",
  "turnout",
  "accessory",
  "aspect",
  "signal",
  "vpin",
  "power",
  "speed",
  "direction",
  "payload",
];

function SignalEditor({ data, onChange }: Props) {
  const filter = data.kind === "signalStateFilter";
  const [items, setItems] = useState<
    { value: string; address: number; label: string; states: string[] }[]
  >([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/layout", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const layout: SerializedLayoutDto = await response.json();
        const entries = (layout.layers ?? []).flatMap((layer) =>
          (layer.elements ?? []).flatMap((el) => {
            const out = el.signalOutput;
            if (
              !String(el.type).startsWith("tracksignal") &&
              el.type !== "tracklevelcrossing"
            )
              return [];
            const addr = out?.address ?? el.address;
            if (!addr) return [];
            if (filter && (el.type === "tracklevelcrossing" || !Number.isInteger(el.id) ||
              Number(el.id) < 1 || Number(el.id) > 65535 || addr < 1 || addr > 32767)) return [];
            const labels =
              out?.states?.map((s) => s.label.trim()).filter(Boolean) ?? [];
            return [
              {
                value: String(filter ? el.id : addr),
                address: addr,
                label: (el.name || el.label || t("signal")) + " · #" + addr,
                states: !labels.length ? ["Red", "Green"] : filter
                  ? labels.filter(label => labels.filter(other => other.toLowerCase() === label.toLowerCase()).length === 1)
                  : [...new Set(labels)],
              },
            ];
          }),
        );
        const unique = entries.filter(
          (item) => entries.filter((x) => x.value === item.value).length === 1,
        );
        setItems(unique);
        setError(unique.length !== entries.length || !unique.length);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [filter]);
  const selected = items.find((i) => i.address === data.accessoryAddress &&
    (!filter || i.value === String(data.signalElementId)));
  const aspect = data.signalState || null;
  const missingAspect = filter && aspect !== null && !selected?.states.includes(aspect);
  const invalid = filter && items.length > 0 &&
    ((!!data.signalElementId && !selected) || selected?.states.length === 0 || missingAspect);
  return (
    <>
      {(error || invalid) && <Alert color="yellow">{t(filter ? "signalFilterInvalid" : "signalUnique")}</Alert>}
      <Select
        searchable
        label={t("signal")}
        data={items}
        value={selected?.value ?? null}
        allowDeselect={false}
        onChange={(v) => {
          const item = items.find(i => i.value === v);
          if (!item) return;
          onChange({
            accessoryAddress: item.address, signalState: "",
            ...(filter ? { signalElementId: Number(v), signalLabel: item.label } : {}),
          });
        }}
      />
      <Select
        label={t("signalState")}
        disabled={!selected}
        value={missingAspect ? null : aspect}
        data={selected?.states ?? []}
        allowDeselect={false}
        onChange={(v) => onChange({ signalState: v ?? "" })}
      />
    </>
  );
}

function Rules({ data, onChange, blocks }: Props) {
  const rules = data.rules ?? [];
  const read = data.kind === "getState";
  return (
    <>
      {rules.map((r, index) => {
        const edit = (patch: Partial<FlowRule>) =>
          onChange({
            rules: rules.map((item, i) =>
              index === i ? { ...item, ...patch } : item,
            ),
          });
        const binary = [
          "sensor",
          "block",
          "turnout",
          "vpin",
          "accessory",
          "power",
        ].includes(r.source);
        const loco = ["speed", "direction"].includes(r.source);
        return (
          <Paper key={index} p="xs" withBorder>
            <Stack gap="xs">
              <Select
                label={t("source")}
                value={r.source}
                data={options(fields)}
                allowDeselect={false}
                onChange={(v) => {
                  if (v)
                    edit({
                      ...defaultFlowRule,
                      source: v,
                      address: ["power", "direction", "speed"].includes(v)
                        ? 0
                        : v.startsWith("block")
                          ? 0
                          : 1,
                      value:
                        v === "direction"
                          ? "forward"
                          : [
                                "speed",
                                "aspect",
                                "blockLoco",
                                "blockTarget",
                              ].includes(v)
                            ? "0"
                            : "true",
                    });
                }}
              />
              {r.source === "payload" ? (
                <TextInput
                  label={t("field")}
                  placeholder="loco.trainType"
                  value={r.field}
                  onChange={(e) => edit({ field: e.currentTarget.value })}
                />
              ) : r.source.startsWith("block") ? (
                <Select
                  label={t("blockName")}
                  data={blocks.map((b) => ({
                    label: b.name,
                    value: String(b.id),
                  }))}
                  searchable
                  allowDeselect={false}
                  value={r.address ? String(r.address) : null}
                  onChange={(v) => edit({ address: Number(v) })}
                />
              ) : (
                r.source !== "power" && (
                  <NumberInput
                    label={t("address")}
                    description={loco ? t("fromEvent") : undefined}
                    min={loco ? 0 : 1}
                    max={
                      loco
                        ? 10239
                        : r.source === "vpin" || r.source === "turnout"
                          ? 32767
                          : r.source === "sensor"
                            ? 65535
                            : 2048
                    }
                    allowDecimal={false}
                    value={r.address}
                    onChange={(v) => edit({ address: Number(v) })}
                  />
                )
              )}
              {!read && (
                <>
                  <Select
                    label={t("compare")}
                    allowDeselect={false}
                    data={Object.entries({
                      eq: "=",
                      ne: "≠",
                      ...(!binary && r.source !== "direction"
                        ? { gt: ">", lt: "<", gte: "≥", lte: "≤" }
                        : {}),
                    }).map(([value, label]) => ({ value, label }))}
                    value={r.operator}
                    onChange={(v) => edit({ operator: v ?? "eq" })}
                  />
                  {binary ? (
                    <Select
                      label={t("value")}
                      allowDeselect={false}
                      value={r.value}
                      data={[
                        {
                          value: "true",
                          label:
                            r.source === "block"
                              ? t("occupied")
                              : r.source === "turnout"
                                ? t("closed")
                                : "ON",
                        },
                        {
                          value: "false",
                          label:
                            r.source === "block"
                              ? t("free")
                              : r.source === "turnout"
                                ? t("thrown")
                                : "OFF",
                        },
                      ]}
                      onChange={(v) => edit({ value: v ?? "" })}
                    />
                  ) : r.source === "direction" ? (
                    <Select
                      label={t("value")}
                      allowDeselect={false}
                      value={r.value}
                      data={options(["forward", "reverse"])}
                      onChange={(v) => edit({ value: v ?? "" })}
                    />
                  ) : (
                    <TextInput
                      label={t("value")}
                      value={r.value}
                      onChange={(e) => edit({ value: e.currentTarget.value })}
                    />
                  )}
                  {rules.length > 1 && (
                    <Button
                      size="xs"
                      color="red"
                      variant="subtle"
                      onClick={() =>
                        onChange({ rules: rules.filter((_, i) => i !== index) })
                      }
                    >
                      {t("remove")}
                    </Button>
                  )}
                </>
              )}
            </Stack>
          </Paper>
        );
      })}
      {(!read || !rules.length) && (
        <Button
          disabled={rules.length >= 32}
          variant="light"
          onClick={() =>
            onChange({ rules: [...rules, { ...defaultFlowRule }] })
          }
        >
          {t("addRule")}
        </Button>
      )}
      {rules.length > 1 && (
        <Select
          label={t("combine")}
          data={options(["all", "any"])}
          allowDeselect={false}
          value={data.matchAny ? "any" : "all"}
          onChange={(v) => onChange({ matchAny: v === "any" })}
        />
      )}
      {read && <Text size="xs">{t("stateHint")}</Text>}
    </>
  );
}

export default function AutomationFlowEventEditor(props: Props) {
  const { data, onChange } = props;
  const kind = data.kind;
  function ms(
    key: "delayMs" | "pulseMs" | "timeoutMs" | "stableMs",
    initial = 0,
  ) {
    return (
      <NumberInput
        allowDecimal={false}
        min={key === "delayMs" || key === "pulseMs" ? 1 : 0}
        max={key === "timeoutMs" ? 86400000 : 600000}
        label={t(key)}
        description={key === "timeoutMs" ? t("timeoutHint") : undefined}
        value={data[key] ?? initial}
        onChange={(v) => onChange({ [key]: Number(v) })}
      />
    );
  }
  switch (kind) {
    case "condition":
    case "getState":
      return <Rules {...props} />;
    case "waitForCondition":
    case "waitForSensor":
      return (
        <>
          {kind === "waitForCondition" ? (
            <Rules {...props} />
          ) : (
            <Select
              label={t("waitMode")}
              data={options(["current", "next"])}
              value={data.waitMode ?? "current"}
              allowDeselect={false}
              onChange={(v) =>
                onChange({ waitMode: v === "next" ? "next" : "current" })
              }
            />
          )}
          {ms("stableMs")}
          {ms("timeoutMs")}
        </>
      );
    case "debounce":
    case "cooldown":
      return (
        <>
          {ms("delayMs")}
          <Text size="xs">{t(kind + "Hint")}</Text>
        </>
      );
    case "parallel":
      return <Alert>{t("parallelHint")}</Alert>;
    case "vpinInput":
    case "powerInput":
      return (
        <>
          {kind === "vpinInput" && (
            <NumberInput
              label="VPIN"
              min={1}
              max={32767}
              allowDecimal={false}
              value={data.accessoryAddress ?? 1}
              onChange={(v) => onChange({ accessoryAddress: Number(v) })}
            />
          )}
          <Select
            label={t("value")}
            data={["ON", "OFF"]}
            value={data.accessoryActive !== false ? "ON" : "OFF"}
            allowDeselect={false}
            onChange={(v) => onChange({ accessoryActive: v === "ON" })}
          />
        </>
      );
    case "signalStateFilter":
    case "setSignal":
      return <SignalEditor {...props} />;
    case "locoState":
    case "locoFunction":
    case "getLoco":
      return (
        <>
          <Select
            label={t("locoSource")}
            data={options(["event", "fixed", "blockSource", "target"])}
            value={
              data.locoSource === "block"
                ? "blockSource"
                : (data.locoSource ?? "event")
            }
            allowDeselect={false}
            onChange={(v) =>
              onChange({
                locoSource:
                  v === "blockSource"
                    ? "block"
                    : v === "fixed" || v === "target"
                      ? v
                      : "event",
              })
            }
          />
          {data.locoSource === "fixed" && kind === "locoState" && (
            <AutomationFlowLocoInputEditor mode="filter" data={data} onChange={onChange} />
          )}
          {data.locoSource === "fixed" && kind !== "locoState" && (
            <NumberInput
              label={t("address")}
              min={1}
              max={10239}
              allowDecimal={false}
              value={data.locoAddress || ""}
              onChange={(v) => onChange({ locoAddress: Number(v) })}
            />
          )}
          {(data.locoSource === "block" || data.locoSource === "target") && (
            <AutomationFlowBlockEditor data={data} onChange={onChange} />
          )}
          {kind === "locoState" ? (
            <Select
              label={i18next.t("ui.flowExpectedState")}
              data={options([...locoConditions])}
              value={data.locoCondition ?? null}
              allowDeselect={false}
              onChange={v => {
                const locoCondition = locoConditions.find(c => c === v);
                if (locoCondition) onChange({ locoCondition });
              }}
            />
          ) : kind === "getLoco" ? (
            <Text size="xs">{t("locoHint")}</Text>
          ) : (
            !data.functionBindingId && (
              <NumberInput
                label={t("fn")}
                min={0}
                max={68}
                allowDecimal={false}
                value={data.functionNumber ?? 2}
                onChange={(v) => onChange({ functionNumber: Number(v) })}
              />
            )
          )}
        </>
      );
    case "setVpin":
    case "setAccessory":
      return (
        <>
          <Select
            label={t("operation")}
            allowDeselect={false}
            data={options(["set", "pulse", "toggle"])}
            value={data.outputMode ?? "set"}
            onChange={(v) =>
              onChange({
                outputMode: v === "pulse" || v === "toggle" ? v : "set",
              })
            }
          />
          {data.outputMode === "pulse" && ms("pulseMs", 700)}
        </>
      );
    case "switch":
      return (
        <TextInput
          label={t("field")}
          description={t("switchHint")}
          value={data.switchField ?? ""}
          placeholder="event"
          onChange={(e) => onChange({ switchField: e.currentTarget.value })}
        />
      );
    case "audioPlaylist": {
      const playlist = data.playlist ?? [];
      return (
        <>
          {playlist.map((clip, i) => {
            const edit = (patch: Partial<typeof clip>) =>
              onChange({
                playlist: playlist.map((c, j) =>
                  i === j ? { ...c, ...patch } : c,
                ),
              });
            return (
              <Paper key={i} p="xs" withBorder>
                <Stack gap="xs">
                  <AudioFileInput
                    label={t("clip") + " " + (i + 1)}
                    value={clip.name}
                    onChange={(name) => edit({ name })}
                    onTest={(src) => {
                      if (src || clip.name) audioManager.play(src || clip.name);
                    }}
                  />
                  <NumberInput
                    label={t("gapMs")}
                    min={0}
                    max={600000}
                    value={clip.gapMs}
                    allowDecimal={false}
                    onChange={(v) => edit({ gapMs: Number(v) })}
                  />
                  <Group gap="xs">
                    <Button
                      size="xs"
                      variant="light"
                      disabled={!i}
                      onClick={() => {
                        const list = [...playlist];
                        list.splice(i, 1);
                        list.splice(i - 1, 0, clip);
                        onChange({ playlist: list });
                      }}
                    >
                      ↑
                    </Button>
                    <Button
                      size="xs"
                      variant="light"
                      color="red"
                      onClick={() =>
                        onChange({
                          playlist: playlist.filter((_, j) => i !== j),
                        })
                      }
                    >
                      {t("remove")}
                    </Button>
                  </Group>
                </Stack>
              </Paper>
            );
          })}
          <Button
            variant="light"
            onClick={() =>
              onChange({ playlist: [...playlist, { name: "", gapMs: 0 }] })
            }
          >
            {t("addClip")}
          </Button>
          <Text size="xs">{t("playlistHint")}</Text>
        </>
      );
    }
    default:
      return null;
  }
}
