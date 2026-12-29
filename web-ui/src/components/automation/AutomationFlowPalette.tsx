import { defaultFlowRule } from "../../domain/automationFlow";
import {
  useState,
  type ReactNode,
} from "react";

import {
  ActionIcon,
  Badge,
  Button,
  Group,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";

import {
  IconAntenna,
  IconTrafficLights,
  IconTrain,
  IconSquareCheck,
  IconBolt,
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconGitBranch,
  IconNote,
  IconBell,
  IconRoute,
  IconVolume,
} from "@tabler/icons-react";

import i18next from "i18next";

import type {
  AutomationFlowNodeData,
  AutomationFlowNodeKind,
} from "../../domain/automationFlow";

import CollapsiblePanelCard from "../common/CollapsiblePanelCard";

type PaletteGroup =
  | "states"
  | "trigger"
  | "output"
  | "timing"
  | "locoBlocks"
  | "utility"
  | "logic";

type PaletteItem = {
  kind: AutomationFlowNodeKind;
  group: PaletteGroup;
  icon: ReactNode;
  labelKey: string;
  fallback: string;
  color: string;
};

const GROUPS: Array<{
  id: PaletteGroup;
  labelKey: string;
  fallback: string;
  color: string;
  defaultCollapsed?: boolean;
}> = [
  {
    id: "trigger",
    labelKey: "ui.flowGroupInputs",
    fallback: "Inputs",
    color: "green",
  },
  {
    id: "states", labelKey: "ui.flowGroupStates", fallback: "States", color: "cyan",
  },
  {
    id: "output",
    labelKey: "ui.flowGroupOutput",
    fallback: "Outputs",
    color: "orange",
  },
  {
    id: "timing", labelKey: "ui.flowGroupTiming", fallback: "Timing", color: "yellow",
  },
  {
    id: "locoBlocks",
    labelKey: "ui.flowGroupLocoBlocks",
    fallback: "Locomotive / Blocks",
    color: "blue",
  },
  {
    id: "logic",
    labelKey: "ui.flowGroupLogic",
    fallback: "Logic",
    color: "indigo",
  },
  {
    id: "utility",
    labelKey: "ui.flowGroupMedia",
    fallback: "Media & diagnostics",
    color: "gray",
    defaultCollapsed: true,
  },
];

const ITEMS: PaletteItem[] = [
  {
    kind: "trigger",
    group: "trigger",
    icon: (
      <Text
        size="sm"
        fw={700}
      >
        ◉
      </Text>
    ),
    labelKey: "ui.flowNodeTrigger",
    fallback: "Trigger",
    color: "green",
  },
  {
    kind: "sensorState", group: "states", icon: <IconAntenna size={16} />,
    labelKey: "ui.flow_sensorState", fallback: "Sensor state", color: "cyan",
  },
  {
    kind: "turnoutState", group: "states", icon: <IconRoute size={16} />,
    labelKey: "ui.flow_turnoutState", fallback: "Turnout state", color: "cyan",
  },
  {
    kind: "signalStateFilter", group: "states", icon: <IconTrafficLights size={16} />,
    labelKey: "ui.flow_signalStateFilter", fallback: "Signal state", color: "cyan",
  },
  {
    kind: "locoState", group: "states", icon: <IconTrain size={16} />,
    labelKey: "ui.flow_locoState", fallback: "Locomotive state", color: "cyan",
  },
  {
    kind: "blockState", group: "states", icon: <IconSquareCheck size={16} />,
    labelKey: "ui.flow_blockState", fallback: "Block state", color: "cyan",
  },
  {
    kind: "sensorInput",
    group: "trigger",
    icon: <IconAntenna size={16} />,
    labelKey: "ui.flowNodeSensorInput",
    fallback: "Sensor event",
    color: "green",
  },
  {
    kind: "blockInput",
    group: "trigger",
    icon: <IconGitBranch size={16} />,
    labelKey: "ui.flowNodeBlockInput",
    fallback: "Block event",
    color: "cyan",
  },
  {
    kind: "turnoutInput",
    group: "trigger",
    icon: <IconGitBranch size={16} />,
    labelKey: "ui.flowNodeTurnoutInput",
    fallback: "Turnout event",
    color: "grape",
  },
  {
    kind: "basicAccessoryInput",
    group: "trigger",
    icon: <IconBolt size={16} />,
    labelKey: "ui.flowNodeBasicAccessoryInput",
    fallback: "Basic Accessory event",
    color: "yellow",
  },
  {
    kind: "extendedAccessoryInput",
    group: "trigger",
    icon: <IconBolt size={16} />,
    labelKey: "ui.flowNodeExtendedAccessoryInput",
    fallback: "Extended Accessory event",
    color: "orange",
  },
  {
    kind: "locoInput",
    group: "trigger",
    icon: <IconRoute size={16} />,
    labelKey: "ui.flowNodeLocoInput",
    fallback: "Loco event",
    color: "blue",
  },
  {
    kind: "trainEventInput",
    group: "trigger",
    icon: <IconRoute size={16} />,
    labelKey: "ui.flowNodeTrainEventInput",
    fallback: "Train event",
    color: "violet",
  },
  {
    kind: "getBlock",
    group: "locoBlocks",
    icon: <IconGitBranch size={16} />,
    labelKey: "ui.flowNodeGetBlock",
    fallback: "Get Block",
    color: "cyan",
  },
  {
    kind: "getBlockTargetLoco",
    group: "locoBlocks",
    icon: <IconRoute size={16} />,
    labelKey: "ui.flowNodeGetTarget",
    fallback: "Get Target",
    color: "indigo",
  },
  {
    kind: "locoFunction",
    group: "locoBlocks",
    icon: <IconVolume size={16} />,
    labelKey: "ui.flowNodeLocoFunction",
    fallback: "Loco Function",
    color: "pink",
  },
  {
    kind: "waitForSensor",
    group: "timing",
    icon: <IconAntenna size={16} />,
    labelKey: "ui.flowNodeWaitSensor",
    fallback: "Wait sensor",
    color: "teal",
  },
  {
    kind: "setTurnout",
    group: "output",
    icon: <IconGitBranch size={16} />,
    labelKey: "ui.flowNodeSetTurnout",
    fallback: "Turnout output",
    color: "grape",
  },
  {
    kind: "setAccessory",
    group: "output",
    icon: <IconBolt size={16} />,
    labelKey: "ui.flowNodeSetAccessory",
    fallback: "Basic Accessory output",
    color: "yellow",
  },
  {
    kind: "setVpin",
    group: "output",
    icon: <IconBolt size={16} />,
    labelKey: "ui.flowNodeSetVpin",
    fallback: "DCC-EX VPIN output",
    color: "green",
  },
  {
    kind: "setExtendedAccessory",
    group: "output",
    icon: <IconBolt size={16} />,
    labelKey: "ui.flowNodeSetExtendedAccessory",
    fallback: "Extended Accessory output",
    color: "orange",
  },
  {
    kind: "function",
    group: "logic",
    icon: <IconBolt size={16} />,
    labelKey: "ui.flowNodeFunction",
    fallback: "Function",
    color: "indigo",
  },
  {
    kind: "switch",
    group: "logic",
    icon: <IconGitBranch size={16} />,
    labelKey: "ui.flowNodeSwitch",
    fallback: "Switch",
    color: "violet",
  },
  {
    kind: "delay",
    group: "timing",
    icon: <IconClock size={16} />,
    labelKey: "ui.flowNodeDelay",
    fallback: "Delay",
    color: "gray",
  },
  {
    kind: "playAudio",
    group: "utility",
    icon: <IconVolume size={16} />,
    labelKey: "ui.flowNodePlayAudio",
    fallback: "Play Audio",
    color: "grape",
  },
  {
    kind: "notify",
    group: "utility",
    icon: <IconBell size={16} />,
    labelKey: "ui.flowNodeNotify",
    fallback: "Notify",
    color: "cyan",
  },
  {
    kind: "log",
    group: "utility",
    icon: <IconNote size={16} />,
    labelKey: "ui.flowNodeLog",
    fallback: "Log",
    color: "lime",
  },
  {
    kind: "vpinInput", group: "trigger", icon: <IconBolt size={16} />,
    labelKey: "ui.flow_vpinInput", fallback: "VPIN input", color: "teal",
  },
  {
    kind: "powerInput", group: "trigger", icon: <IconBolt size={16} />,
    labelKey: "ui.flow_powerInput", fallback: "Track power", color: "green",
  },
  {
    kind: "condition", group: "logic", icon: <IconGitBranch size={16} />,
    labelKey: "ui.flow_condition", fallback: "Condition", color: "indigo",
  },
  {
    kind: "getState", group: "logic", icon: <IconNote size={16} />,
    labelKey: "ui.flow_getState", fallback: "Get state", color: "blue",
  },
  {
    kind: "parallel", group: "logic", icon: <IconGitBranch size={16} />,
    labelKey: "ui.flow_parallel", fallback: "Parallel", color: "grape",
  },
  {
    kind: "waitForCondition", group: "timing", icon: <IconClock size={16} />,
    labelKey: "ui.flow_waitForCondition", fallback: "Wait for condition", color: "yellow",
  },
  {
    kind: "debounce", group: "timing", icon: <IconClock size={16} />,
    labelKey: "ui.flow_debounce", fallback: "Debounce", color: "yellow",
  },
  {
    kind: "cooldown", group: "timing", icon: <IconClock size={16} />,
    labelKey: "ui.flow_cooldown", fallback: "Cooldown", color: "yellow",
  },
  {
    kind: "setSignal", group: "output", icon: <IconBolt size={16} />,
    labelKey: "ui.flow_setSignal", fallback: "Set signal", color: "orange",
  },
  {
    kind: "getLoco", group: "locoBlocks", icon: <IconRoute size={16} />,
    labelKey: "ui.flow_getLoco", fallback: "Get locomotive", color: "blue",
  },
  {
    kind: "audioPlaylist", group: "utility", icon: <IconVolume size={16} />,
    labelKey: "ui.flow_audioPlaylist", fallback: "Audio playlist", color: "grape",
  },
];

export const flowDragType = "application/x-dccexpress-flow-node";

export function paletteItem(kind: string) {
  return ITEMS.find(item => item.kind === kind);
}

function t(
  key: string,
  fallback: string
): string {
  return i18next.t(
    key,
    {
      defaultValue:
        fallback,
    }
  );
}

export function createDefaultAutomationNodeData(
  kind: AutomationFlowNodeKind,
  pageId: string
): AutomationFlowNodeData {
  const item =
    ITEMS.find(
      entry =>
        entry.kind === kind
    );

  const base: AutomationFlowNodeData = {
    kind,
    label:
      item
        ? t(
            item.labelKey,
            item.fallback
          )
        : kind,
    pageId,
  };

  switch (kind) {
    case "vpinInput": return { ...base, accessoryAddress: 1, accessoryActive: true };
    case "powerInput": return { ...base, accessoryActive: true };
    case "condition":
    case "waitForCondition":
    case "getState": return { ...base, rules: [{ ...defaultFlowRule }], timeoutMs: 30000 };
    case "locoState": return { ...base, locoSource: "fixed", locoAddress: 0, locoCondition: "moving", functionNumber: 0 };
    case "getLoco": return { ...base, locoSource: "event" };
    case "signalStateFilter":
    case "setSignal": return { ...base, accessoryAddress: 0 };
    case "audioPlaylist": return { ...base, playlist: [{ name: "", gapMs: 0 }], audioWaitForEnd: true };
    case "cooldown": return { ...base, delayMs: 60000 };
    case "debounce": return { ...base, delayMs: 200 };
    case "waitForSensor": return { ...base, sensorAddress: 1, sensorState: true, timeoutMs: 30000 };
    case "function":
      return { ...base, functionCode: "return payload;" };
    case "switch":
      return { ...base, switchRules: [{ id: "case-1", value: "OK" }, { id: "case-2", value: "NOK" }] };
    case "trigger":
      return {
        ...base,
        triggerMode:
          "manual",
        intervalMs:
          60000,
        triggerPayloadType:
          "json",
        triggerPayloadValue:
          '{\n  "locoAddress": 18\n}',
      };

    case "sensorState":
    case "sensorInput":
      return {
        ...base,
        sensorAddress: 1,
        sensorState: true,
      };

    case "blockState":
      return { ...base, blockElementId: 0, blockCondition: "occupied", locoAddress: 0 };
    case "blockInput":
      return {
        ...base,
        blockElementId: 0,
        blockLabel: "",
        blockName: "",
      };

    case "turnoutInput":
      return {
        ...base,
        turnoutTriggerState: "any",
        turnoutAddress: 0,
        turnoutElementId: 0,
        turnoutLabel: "",
        turnoutAddresses: [],
      };

    case "basicAccessoryInput":
      return {
        ...base,
        accessoryAddress: 1,
        accessoryActive: true,
      };

    case "extendedAccessoryInput":
      return {
        ...base,
        accessoryAddress: 1,
        accessoryAspect: 0,
      };

    case "locoInput":
      return {
        ...base,
        locoAddress: 0,
        locoLabel: "",
      };

    case "trainEventInput":
      return {
        ...base,
        trainEventTypes: [],
        trainTypeFilters: [],
        trainResourceTypes: [],
        trainResourceFilters: [],
        trainBlockFilters: [],
        trainSensorFilters: [],
        trainLocoAddressFilters: [],
      };

    case "turnoutState":
    case "setTurnout":
      return {
        ...base,
        turnoutAddress: 0,
        turnoutClosed: true,
        turnoutElementId: 0,
        turnoutLabel: "",
        turnoutStateKey: "",
        turnoutStateLabel: "",
        turnoutCommands: [],
      };

    case "setAccessory":
      return {
        ...base,
        accessoryAddress: 1,
        accessoryActive: true,
      };

    case "setVpin":
      return {
        ...base,
        accessoryAddress: 1,
        accessoryActive: true,
      };

    case "setExtendedAccessory":
      return {
        ...base,
        accessoryAddress: 1,
        accessoryAspect: 0,
      };

    case "getBlock":
    case "getBlockTargetLoco":
      return {
        ...base,
        blockElementId: 0,
        blockLabel: "",
        blockName: "",
      };

    case "locoFunction":
      return {
        ...base,
        functionNumber: 2,
        pulseMs: 700,
      };

    case "delay":
      return {
        ...base,
        delayMs: 500,
      };

    case "playAudio":
      return {
        ...base,
        audioName: "",
        audioWaitForEnd: false,
      };

    case "notify":
      return {
        ...base,
        notificationTitle: "Flow notification",
        notificationLevel: "success",
        message: "",
      };

    case "log":
      return {
        ...base,
        message: "",
      };

    default:
      return base;
  }
}

type Props = {
  onAdd: (
    kind:
      AutomationFlowNodeKind
  ) => void;
};

export default function AutomationFlowPalette({
  onAdd,
}: Props) {
  const [
    collapseCommand,
    setCollapseCommand,
  ] =
    useState<{
      collapsed: boolean;
      revision: number;
    } | undefined>(
      undefined
    );

  const setAllCollapsed =
    (
      collapsed: boolean
    ): void => {
      setCollapseCommand(
        current => ({
          collapsed,
          revision:
            (
              current?.revision ??
              0
            ) + 1,
        })
      );
    };

  return (
    <Stack
      gap="xs"
      h="100%"
    >
      <Group
        justify="space-between"
        wrap="nowrap"
      >
        <Text
          fw={700}
          size="sm"
        >
          {
            t(
              "ui.flowNodes",
              "Nodes"
            )
          }
        </Text>

        <Group
          gap={4}
          wrap="nowrap"
        >
          <Tooltip
            label={
              t(
                "ui.flowCollapseAll",
                "Collapse all"
              )
            }
          >
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={
                t(
                  "ui.flowCollapseAll",
                  "Collapse all"
                )
              }
              onClick={
                () =>
                  setAllCollapsed(
                    true
                  )
              }
            >
              <IconChevronRight
                size={16}
              />
            </ActionIcon>
          </Tooltip>

          <Tooltip
            label={
              t(
                "ui.flowExpandAll",
                "Expand all"
              )
            }
          >
            <ActionIcon
              size="sm"
              variant="subtle"
              color="violet"
              aria-label={
                t(
                  "ui.flowExpandAll",
                  "Expand all"
                )
              }
              onClick={
                () =>
                  setAllCollapsed(
                    false
                  )
              }
            >
              <IconChevronDown
                size={16}
              />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      <Text
        size="xs"
        c="dimmed"
      >
        {
          t(
            "ui.flowNodesDescription",
            "Add nodes, then connect them from left to right."
          )
        }
      </Text>

      <ScrollArea
        style={{
          flex: 1,
        }}
      >
        <Stack
          gap="xs"
          pr={4}
        >
          {GROUPS.map(
            group => {
              const items =
                ITEMS.filter(
                  item =>
                    item.group ===
                    group.id
                );

              return (
                <CollapsiblePanelCard
                  key={
                    group.id
                  }
                  title={
                    <Group
                      gap="xs"
                      wrap="nowrap"
                    >
                      <Text
                        size="sm"
                        fw={700}
                      >
                        {
                          t(
                            group.labelKey,
                            group.fallback
                          )
                        }
                      </Text>

                      <Badge
                        size="xs"
                        variant="light"
                        color={
                          group.color
                        }
                      >
                        {
                          items.length
                        }
                      </Badge>
                    </Group>
                  }
                  collapsedStorageKey={
                    `dcc-express-flow-palette-${group.id}-collapsed`
                  }
                  expandTooltip={
                    t(
                      "ui.flowExpandCategory",
                      "Expand category"
                    )
                  }
                  collapseTooltip={
                    t(
                      "ui.flowCollapseCategory",
                      "Collapse category"
                    )
                  }
                  defaultCollapsed={
                    group.defaultCollapsed ===
                    true
                  }
                  clickableHeader
                  headerClassName="automation-flow-palette-group-header"
                  bodyClassName="automation-flow-palette-group-body"
                  cardPadding={0}
                  {...(
                    collapseCommand !==
                    undefined
                      ? {
                          collapseCommand,
                        }
                      : {}
                  )}
                >
                  <Stack gap={6}>
                    {items.map(
                      item => (
                        <Button
                          key={
                            item.kind
                          }
                          size="xs"
                          variant="light"
                          color={
                            item.color
                          }
                          leftSection={
                            item.icon
                          }
                          className="automation-flow-palette-button"
                          draggable
                          onDragStart={event => {
                            event.dataTransfer.effectAllowed = "copy";
                            event.dataTransfer.setData(flowDragType, item.kind);
                          }}
                          onClick={
                            () =>
                              onAdd(
                                item.kind
                              )
                          }
                        >
                          {
                            t(
                              item.labelKey,
                              item.fallback
                            )
                          }
                        </Button>
                      )
                    )}
                  </Stack>
                </CollapsiblePanelCard>
              );
            }
          )}
        </Stack>
      </ScrollArea>
    </Stack>
  );
}
