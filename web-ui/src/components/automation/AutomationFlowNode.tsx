import { turnoutStateLabel } from "./AutomationFlowTurnoutEditor";
import { paletteItem } from "./AutomationFlowPalette";
import i18next from "i18next";
import {
  ActionIcon,
  Badge,
  Card,
  Group,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";

import {
  IconChevronDown,
  IconChevronRight,
  IconPlayerPlay,
} from "@tabler/icons-react";

import {
  Handle,
  Position,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";

import {
  retiredFlowKinds,
  isAutomationFlowInputNodeKind,
  isAutomationFlowOutputNodeKind,
  type AutomationFlowNodeData,
  type AutomationFlowNodeKind,
} from "../../domain/automationFlow";

import {
  dispatchAutomationFlowInject,
  dispatchAutomationFlowNodeCollapsedChange,
} from "./automationFlowEvents";

type AutomationReactFlowNode =
  Node<
    AutomationFlowNodeData,
    "automationNode"
  >;

type AutomationNodeProps =
  NodeProps<
    AutomationReactFlowNode
  >;

const NODE_META:
  Record<
    AutomationFlowNodeKind,
    {
      icon: string;
      color: string;
      title: string;
    }
  > = {
    vpinInput: { icon: "↯", color: "teal", title: "VPIN input" },
    powerInput: { icon: "⏻", color: "green", title: "Track power" },
    condition: { icon: "?", color: "indigo", title: "Condition" },
    locoState: { icon: "=", color: "cyan", title: "Locomotive state" },
    signalStateFilter: { icon: "=", color: "cyan", title: "Signal state" },
    blockState: { icon: "=", color: "cyan", title: "Block state" },
    sensorState: { icon: "=", color: "cyan", title: "Sensor state" },
    turnoutState: { icon: "=", color: "cyan", title: "Turnout state" },
    getState: { icon: "≡", color: "blue", title: "Get state" },
    parallel: { icon: "⑂", color: "grape", title: "Parallel" },
    waitForCondition: { icon: "◷", color: "yellow", title: "Wait for condition" },
    debounce: { icon: "≈", color: "yellow", title: "Debounce" },
    cooldown: { icon: "◴", color: "yellow", title: "Cooldown" },
    setSignal: { icon: "●", color: "orange", title: "Set signal" },
    getLoco: { icon: "▤", color: "blue", title: "Get locomotive" },
    audioPlaylist: { icon: "♫", color: "grape", title: "Audio playlist" },
    trigger: {
      icon: "◉",
      color: "green",
      title:
        "Trigger",
    },
    sensorInput: {
      icon: "📡",
      color: "green",
      title:
        "Sensor event",
    },
    blockInput: {
      icon: "🧱",
      color: "cyan",
      title:
        "Block event",
    },
    turnoutInput: {
      icon: "↪",
      color: "grape",
      title:
        "Turnout event",
    },
    basicAccessoryInput: {
      icon: "⚡",
      color: "yellow",
      title:
        "Basic Accessory event",
    },
    extendedAccessoryInput: {
      icon: "⚡",
      color: "orange",
      title:
        "Extended Accessory event",
    },
    locoInput: {
      icon: "🚂",
      color: "blue",
      title:
        "Loco event",
    },
    trainEventInput: {
      icon: "🚆",
      color: "violet",
      title:
        "Train event",
    },
    setSpeed: {
      icon: "⚡",
      color: "blue",
      title:
        "Set speed",
    },
    waitForBlock: {
      icon: "🧱",
      color: "cyan",
      title:
        "Wait block",
    },
    waitForSensor: {
      icon: "📡",
      color: "teal",
      title:
        "Wait sensor",
    },
    setSensor: {
      icon: "🧪",
      color: "teal",
      title:
        "Set sensor",
    },
    setTurnout: {
      icon: "↪",
      color: "grape",
      title:
        "Set turnout",
    },
    setAccessory: {
      icon: "⚡",
      color: "yellow",
      title:
        "Basic Accessory output",
    },
    setVpin: {
      icon: "⚡",
      color: "green",
      title: "DCC-EX VPIN output",
    },
    setExtendedAccessory: {
      icon: "⚡",
      color: "orange",
      title:
        "Extended Accessory output",
    },
    setLoco: {
      icon: "🚂",
      color: "blue",
      title:
        "Set Loco",
    },
    getBlock: {
      icon: "🧱",
      color: "cyan",
      title:
        "Get Block",
    },
    setBlock: {
      icon: "🧱",
      color: "cyan",
      title:
        "Set Block",
    },
    clearBlock: {
      icon: "🧱",
      color: "gray",
      title:
        "Clear Block",
    },
    getBlockTargetLoco: {
      icon: "🎯",
      color: "indigo",
      title:
        "Get Target",
    },
    setBlockTargetLoco: {
      icon: "🎯",
      color: "indigo",
      title:
        "Set Target",
    },
    clearBlockTargetLoco: {
      icon: "🎯",
      color: "gray",
      title:
        "Clear Target",
    },
    function: { icon: "ƒ", color: "indigo", title: "Function" },
    switch: { icon: "⑂", color: "violet", title: "Switch" },
    locoFunction: {
      icon: "ƒ",
      color: "pink",
      title:
        "Loco Function",
    },
    horn: {
      icon: "📣",
      color: "orange",
      title:
        "Horn",
    },
    movementHold: {
      icon: "⏸",
      color: "red",
      title:
        "Movement Hold",
    },
    movementRelease: {
      icon: "▶",
      color: "green",
      title:
        "Movement Release",
    },
    delay: {
      icon: "⏱",
      color: "gray",
      title:
        "Delay",
    },
    playAudio: {
      icon: "🔊",
      color: "grape",
      title:
        "Play Audio",
    },
    notify: {
      icon: "🔔",
      color: "cyan",
      title: "Notify",
    },
    log: {
      icon: "📝",
      color: "lime",
      title:
        "Log",
    },
  };

function summary(
  data: AutomationFlowNodeData
): string {
  const loco = data.locoSource === "fixed" ? `#${data.locoAddress}`
    : data.locoSource === "block" || data.locoSource === "target" ? data.blockName || "—" : "payload.locoAddress";
  switch (data.kind) {
    case "function": return "JavaScript";
    case "powerInput": return data.accessoryActive ? "ON" : "OFF";
    case "vpinInput": return `VPIN #${data.accessoryAddress} · ${data.accessoryActive ? "ON" : "OFF"}`;
    case "audioPlaylist": return (data.playlist ?? []).map(i => i.name).join(" → ");
    case "locoState": {
      const source = data.locoSource === "fixed"
        ? data.locoLabel || (data.locoAddress ? "#" + data.locoAddress : i18next.t("ui.flowSelectLocomotive"))
        : data.locoSource === "event" ? i18next.t("ui.flow_event")
        : (data.locoSource === "target" ? "→ " : "") + (data.blockName || data.blockLabel || "—");
      const condition = data.locoCondition;
      if (condition === "functionOn" || condition === "functionOff") {
        const fn = data.functionBindingId ? data.functionBindingLabel || "#" + data.functionBindingId
          : (data.functionNumber ?? -1) >= 0 ? "F" + data.functionNumber : "—";
        return `${source} · ${fn} = ${condition === "functionOn" ? "ON" : "OFF"}`;
      }
      return `${source} = ${condition ? i18next.t("ui.flow_" + condition) : "—"}`;
    }
    case "signalStateFilter": return `${data.signalLabel || "—"} = ${data.signalState || "—"}`;
    case "setSignal": return `#${data.accessoryAddress} · ${data.signalState || "—"}`;
    case "parallel": return "A ∥ B";
    case "getLoco": return loco;
    case "debounce":
    case "cooldown": return `${data.delayMs} ms`;
    case "getState":
    case "condition":
    case "waitForCondition": return (data.rules ?? []).map(r =>
      [r.source, r.field || (r.address ? "#" + r.address : ""), ...(data.kind === "getState" ? [] : [r.operator, r.value])].join(" ")
    ).join(data.matchAny ? " ∨ " : " ∧ ");
    case "switch": return `${data.switchRules?.length ?? 0} cases + otherwise`;
    case "trigger": {
      const mode =
        data.triggerMode ===
        "interval"
          ? `Every ${data.intervalMs ?? 60000} ms`
          : "Manual";

      const payloadType =
        (
          data.triggerPayloadType ??
          "json"
        ).toUpperCase();

      return (
        `${mode} · ${payloadType} payload`
      );
    }

    case "sensorInput":
      return (
        `#${data.sensorAddress ?? 1} → ` +
        (
          data.sensorState !==
          false
            ? "ON"
            : "OFF"
        )
      );

    case "blockState": {
      if (!data.blockElementId) return i18next.t("ui.flowSelectBlock");
      const expected = data.blockCondition === "loco"
        ? data.locoAddress ? data.locoLabel || "#" + data.locoAddress : i18next.t("ui.flowSelectLocomotive")
        : data.blockCondition === "free" ? i18next.t("ui.flow_free")
        : data.blockCondition === "occupied" ? i18next.t("ui.flowBlockOccupied") : "—";
      return `${data.blockName || data.blockLabel || "#" + data.blockElementId} = ${expected}`;
    }
    case "blockInput":
      return (
        `${data.blockLabel || data.blockName || "Select block"} · any change`
      );

    case "turnoutInput":
      return (
        `${data.turnoutLabel || "Select turnout"} · ${data.turnoutTriggerState === "closed" ? "Closed" : data.turnoutTriggerState === "thrown" ? "Thrown" : "Any change"}`
      );

    case "basicAccessoryInput":
      return (
        `#${data.accessoryAddress ?? 1} · Basic · any change`
      );

    case "extendedAccessoryInput":
      return (
        `#${data.accessoryAddress ?? 1} · Extended · any aspect`
      );

    case "locoInput":
      return `${data.locoLabel || (data.locoAddress ? `#${data.locoAddress}` : "Select locomotive")} · ${data.locoEventTypes?.length ? data.locoEventTypes.join(", ") : "any change"}`;

    case "trainEventInput": {
      const eventCount = data.trainEventTypes?.length ?? 0;
      const typeCount = data.trainTypeFilters?.length ?? 0;

      return (
        `${eventCount ? `${eventCount} events` : "All events"} · ` +
        `${typeCount ? `${typeCount} train types` : "All train types"}`
      );
    }

    case "setSpeed":
      return `${data.speed ?? 20}`;

    case "waitForBlock":
      return (
        data.blockName ||
        "Block"
      );

    case "sensorState":
      return `#${data.sensorAddress ?? 1} = ${data.sensorState !== false}`;
    case "waitForSensor":
      return (
        `#${data.sensorAddress ?? 0} = ` +
        (
          data.sensorState !==
          false
            ? "ON"
            : "OFF"
        )
      );

    case "setSensor":
      return (
        `#${data.sensorAddress ?? 1} = ` +
        (
          data.sensorState !== false
            ? "ON"
            : "OFF"
        )
      );

    case "turnoutState":
      return data.turnoutElementId && data.turnoutCommands?.length
        ? `${data.turnoutLabel} = ${turnoutStateLabel(data.turnoutStateKey, data.turnoutStateLabel)}`
        : i18next.t("ui.flowSelectTurnout");
    case "setTurnout":
      if (
        data.turnoutLabel
      ) {
        return (
          `${data.turnoutLabel} · ` +
          (
            data.turnoutStateLabel ||
            data.turnoutStateKey ||
            "State"
          )
        );
      }

      return (
        data.turnoutAddress
          ? `#${data.turnoutAddress} · ${data.turnoutClosed !== false ? "Closed" : "Thrown"}`
          : "Select turnout"
      );

    case "setAccessory":
    case "setVpin": {
      const mode = data.outputMode;
      const state = data.accessoryActive !== false ? "ON" : "OFF";
      const operation = mode === "toggle" ? i18next.t("ui.flow_toggle") : mode === "pulse" ? state + " · " + (data.pulseMs ?? 700) + " ms" : state;
      return (data.kind === "setVpin" ? "VPIN " : "") + "#" + data.accessoryAddress + " · " + operation;
    }

    case "setExtendedAccessory":
      return (
        `#${data.accessoryAddress ?? 1} · aspect ${data.accessoryAspect ?? 0}`
      );

    case "setLoco": {
      const source =
        data.locoAddress
          ? (
              data.locoLabel ||
              `#${data.locoAddress}`
            )
          : "payload.locoAddress";

      return (
        `${source} · ${data.speed ?? 20} · ` +
        `${data.locoDirection === "reverse" ? "reverse" : "forward"}`
      );
    }

    case "getBlock":
      return (
        `${data.blockLabel || data.blockName || "Select block"} → payload.locoAddress`
      );

    case "setBlock":
      return (
        `${data.blockLabel || data.blockName || "Select block"} ← ` +
        (
          data.locoAddress
            ? (
                data.locoLabel ||
                `#${data.locoAddress}`
              )
            : "payload.locoAddress"
        )
      );

    case "clearBlock":
      return (
        `${data.blockLabel || data.blockName || "Select block"} · clear`
      );

    case "getBlockTargetLoco":
      return (
        `${data.blockLabel || data.blockName || "Select block"} target → payload.locoAddress`
      );

    case "setBlockTargetLoco":
      return (
        `${data.blockLabel || data.blockName || "Select block"} target ← payload.locoAddress`
      );

    case "clearBlockTargetLoco":
      return (
        `${data.blockLabel || data.blockName || "Select block"} · clear target`
      );

    case "locoFunction":
      return [loco, data.functionBindingId ? "#" + data.functionBindingId : "F" + (data.functionNumber ?? 2),
        data.functionMode === "on" || data.functionMode === "off" ? data.functionMode.toUpperCase() : (data.pulseMs ?? 700) + " ms"].join(" · ");

    case "horn":
      return (
        `F${data.functionNumber ?? 2} · ` +
        `${data.pulseMs ?? 700} ms`
      );

    case "movementHold":
      return "payload.movementId · hold";

    case "movementRelease":
      return "payload.movementId · release";

    case "delay":
      return (
        `${data.delayMs ?? 500} ms`
      );

    case "playAudio": {
      const source =
        String(
          data.audioName ??
          ""
        ).trim();

      const displaySource =
        source
          ? (
              source.startsWith("/") ||
              source.includes(".")
                ? source
                : `/sd/audio/${source}.mp3`
            )
          : "Select audio";

      return (
        displaySource +
        (
          data.audioWaitForEnd ===
          true
            ? " · await"
            : " · continue"
        )
      );
    }

    case "notify":
      return `${data.notificationLevel || "success"} · ${data.notificationTitle || "Flow notification"}`;

    case "log":
      return (
        data.message ||
        "message"
      );

    default:
      return "";
  }
}

export default function AutomationFlowNode({
  id,
  data,
  selected,
}: AutomationNodeProps) {
  const collapsed =
    data.collapsed ===
    true;

  const meta =
    NODE_META[
      data.kind
    ];

  const outputs = data.kind === "switch" ? [...(data.switchRules ?? []), { id: "otherwise", value: i18next.t("ui.flow_else") }]
    : data.kind === "parallel" ? [{id:"a",value:"A"},{id:"b",value:"B"}]
    : data.kind === "condition" ? [{id:"true",value:"✓"},{id:"false",value:"✕"}]
    : data.kind === "waitForSensor" || data.kind === "waitForCondition"
      ? [{id:"success",value:"✓"},{id:"timeout",value:i18next.t("ui.flow_timeout")}] : null;
  const isInput =
    isAutomationFlowInputNodeKind(
      data.kind
    );

  const isOutput =
    isAutomationFlowOutputNodeKind(
      data.kind
    );

  const item = paletteItem(data.kind);
  const isWide =
    isInput || isOutput;

  const hasTarget =
    !isInput;

  return (
    <Card
      withBorder
      p={0}
      radius="md"
      className={
        [
          "automation-flow-node",
          isWide
            ? "automation-flow-node-smart"
            : "",
          collapsed
            ? "automation-flow-node-collapsed"
            : "",
        ]
          .filter(Boolean)
          .join(" ")
      }
      style={{
        "--flow-accent": "var(--mantine-color-" + (item?.color ?? "red") + "-5)",
        borderColor:
          selected
            ? "var(--mantine-color-violet-5)"
            : undefined,
        boxShadow:
          selected
            ? "0 0 0 2px rgba(121, 80, 242, 0.18)"
            : undefined,
      }}
    >
      {hasTarget && (
        <Handle
          type="target"
          position={
            Position.Top
          }
          className="automation-flow-handle"
        />
      )}

      <div
        className="automation-flow-node-header"
      >
        <Group
          gap={6}
          wrap="nowrap"
          h="100%"
        >
          <span className="automation-flow-node-icon">
            {item?.icon ?? meta.icon}
          </span>
          <Text
            size="sm"
            fw={700}
            truncate
            style={{
              flex: 1,
            }}
          >
            {
              data.label ||
              meta.title
            }
          </Text>

          {data.kind ===
            "trigger" && (
            <Tooltip
              label="Inject now"
            >
              <ActionIcon
                size="sm"
                variant="light"
                color="green"
                className="nodrag nopan"
                aria-label="Inject trigger payload now"
                onPointerDown={
                  event =>
                    event.stopPropagation()
                }
                onClick={
                  event => {
                    event.stopPropagation();

                    dispatchAutomationFlowInject({
                      pageId:
                        data.pageId,
                      triggerNodeId:
                        id,
                    });
                  }
                }
              >
                <IconPlayerPlay
                  size={15}
                />
              </ActionIcon>
            </Tooltip>
          )}

          {retiredFlowKinds.has(data.kind) && <Badge size="xs" color="red">LEGACY</Badge>}
          <Tooltip
            label={
              collapsed
                ? "Expand node"
                : "Collapse node"
            }
          >
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              className="automation-flow-node-collapse-icon nodrag nopan"
              aria-label={
                collapsed
                  ? "Expand node"
                  : "Collapse node"
              }
              onPointerDown={
                event =>
                  event.stopPropagation()
              }
              onClick={
                event => {
                  event.stopPropagation();

                  dispatchAutomationFlowNodeCollapsedChange({
                    pageId:
                      data.pageId,
                    nodeId:
                      id,
                    collapsed:
                      !collapsed,
                  });
                }
              }
            >
              {
                collapsed
                  ? (
                    <IconChevronRight
                      size={14}
                    />
                  )
                  : (
                    <IconChevronDown
                      size={14}
                    />
                  )
              }
            </ActionIcon>
          </Tooltip>
        </Group>
      </div>

      {!collapsed && (
        <Stack
          gap={5}
          className="automation-flow-node-body"
        >
          <Text
            size="xs"
            c="dimmed"
            title={summary(data)}
            truncate
          >
            {summary(data)}
          </Text>

        </Stack>
      )}

      {outputs ? (
        <div style={{ display: "flex", justifyContent: "space-around", gap: 8, paddingBottom: 8 }}>
          {outputs.map(rule => (
            <div key={rule.id} style={{ position: "relative", flex: 1, textAlign: "center", fontSize: 10 }}>
              {rule.value}
              <Handle type="source" id={rule.id} position={Position.Bottom}
                className="automation-flow-handle" style={{ left: "50%", bottom: -8, background: rule.id === "true" || rule.id === "success" ? "var(--mantine-color-teal-5)" : rule.id === "false" || rule.id === "timeout" ? "var(--mantine-color-orange-5)" : undefined }} />
            </div>
          ))}
        </div>
      ) : (
      <Handle
        type="source"
        position={
          Position.Bottom
        }
        className="automation-flow-handle"
      />
      )}
    </Card>
  );
}

export const automationFlowNodeTypes: NodeTypes = {
  // React Flow's NodeTypes registry deliberately erases the concrete node-data
  // generic. Keep the component strongly typed above and erase it only at the
  // registry boundary, matching the upstream/Next editor pattern.
  automationNode:
    AutomationFlowNode as never,
};
