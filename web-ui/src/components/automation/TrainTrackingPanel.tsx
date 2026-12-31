import {
  Accordion,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  Table,
  Tooltip,
  ScrollArea,
  Stack,
  Switch,
  Text,
} from "@mantine/core";

import {
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import i18next from "i18next";

import type {
  Loco,
} from "../../domain/domainTypes";

import LocoImage from "../loco/LocoImage";
import { BlockElement } from "../../models/editor/elements/BlockElement";
import { TrackSensorElement } from "../../models/editor/elements/TrackSensorElement";
import { TrackElement } from "../../models/editor/core/TrackElement";
import type { LayoutView } from "../../models/editor/core/LayoutView";
import {
  getRailComLocomotives,
  getRailComOrientation,
  getRailComPositions,
  getRailComReadings,
  railComFreshMs,
  subscribeRailComReadings,
  subscribeRailComSensorChanges,
} from "../../services/railComSensorRuntime";

import {
  clearTrainTrackingLogs,
  getTrainTrackingState,
  installTrainTrackingRuntime,
  refreshTrainTracking,
  resetTrainTrackingState,
  setTrainTrackingEnabled,
  subscribeTrainTrackingState,
  type TrainTrackingState,
} from "../../services/trainTrackingRuntime";

type Props = {
  locos: Loco[];
  layout: LayoutView;
};

function timeText(
  timestamp: number
): string {
  return new Date(
    timestamp
  ).toLocaleTimeString();
}

// Re-mount only when the tracked block, detector or its set of identities
// changes. An orientation change alone does not invalidate a verified address.
function BlockVerification({ address, identities }: { address: number; identities: readonly number[] }) {
  const [stable, setStable] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setStable(true), 2000);
    return () => window.clearTimeout(timer);
  }, []);
  if (!stable) return <Badge size="xs" variant="light" color="yellow">Pending</Badge>;
  if (identities.length !== 1) return <Badge size="xs" variant="light" color="gray">Unverified</Badge>;
  const match = identities[0] === address;
  return <Badge size="xs" variant="light" color={match ? "green" : "red"}>
    {match ? "Verified" : "Mismatch"}
  </Badge>;
}

function RailComSpeed({ address }: { address: number }) {
  const speed = useSyncExternalStore(subscribeRailComReadings, () => getRailComReadings(address).rcSpeed);
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!speed) return;
    const remaining = speed.time + railComFreshMs - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => refresh(v => v + 1), remaining);
    return () => window.clearTimeout(timer);
  }, [speed]);
  if (!speed) return null;
  return <Text size="xs" fw={700} c={Date.now() - speed.time >= railComFreshMs ? "dimmed" : "teal"}
    style={{ whiteSpace: "nowrap" }} title={i18next.t("locopanel.rcSpeed")}>
    {speed.value} {speed.unit}
  </Text>;
}

function RailComOrientation({ address }: { address: number }) {
  if (!getRailComPositions(address).length) return null;
  const bit = getRailComOrientation(address);
  const symbol = bit === null ? "?" : bit ? "F" : "R";
  const label = i18next.t(bit === null
    ? "ui.trainTrackingUnknownOrientation"
    : "ui.trainTrackingOrientation", { symbol });
  return (
    <Tooltip label={label} multiline maw={280} withArrow>
      <Badge size="sm" variant="light" color={bit === null ? "gray" : "blue"}
        aria-label={label} tabIndex={0}>{symbol}</Badge>
    </Tooltip>
  );
}

export default function TrainTrackingPanel({
  locos,
  layout,
}: Props) {
  const [
    state,
    setState,
  ] =
    useState<TrainTrackingState>(
      getTrainTrackingState
    );

  // Only redraw the table when the read-only RailCom presence cache changes.
  // This does not assign locomotives or alter Dispatcher/Train Tracking state.
  const [, setRailComRevision] = useState(0);
  useEffect(
    () => subscribeRailComSensorChanges(
      () => setRailComRevision(value => value + 1)
    ),
    []
  );

  const blocks = new Map<number, BlockElement>();
  const namesBySensor = new Map<number, Set<string>>();
  const sectionsBySensor = new Map<number, Set<string>>();
  function addName(index: Map<number, Set<string>>, sensor: number, name: string) {
    if (!name || name === "element") return;
    const names = index.get(sensor) ?? new Set<string>();
    names.add(name);
    index.set(sensor, names);
  }

  for (const element of layout.getAllElements()) {
    if (element instanceof BlockElement) {
      if (!element.railCom || element.sensorAddress <= 0) continue;
      blocks.set(element.id, element);
      addName(namesBySensor, element.sensorAddress, element.name.trim());
    } else if (element instanceof TrackSensorElement) {
      if (element.railCom && element.address > 0) {
        addName(namesBySensor, element.address, element.name.trim());
      }
    } else if (element instanceof TrackElement && element.hasOccupancySensor && element.address > 0) {
      addName(sectionsBySensor, element.address,
        element.partSegment || (element.section > 0 ? "S" + element.section : ""));
    }
  }

  function railComPosition(address: number) {
    const reports = getRailComPositions(address);
    if (!reports.length) return "–";
    return reports.map(({ sensorAddress }) => {
      const names = namesBySensor.get(sensorAddress) ?? sectionsBySensor.get(sensorAddress);
      return <div key={sensorAddress}>
        {names && [...names].join(" / ") + " · "}#{sensorAddress}
      </div>;
    });
  }

  function railComVerification(address: number, blockId: number | null) {
    const block = blockId === null ? undefined : blocks.get(blockId);
    if (!state.enabled || !state.active || !block) {
      return <Badge size="xs" variant="light" color="gray">
        {state.enabled && state.active ? "Unverified" : "Disabled"}
      </Badge>;
    }
    const identities = getRailComLocomotives(block.sensorAddress);
    return <BlockVerification key={[block.id, block.sensorAddress, ...identities].join(":")}
      address={address} identities={identities} />;
  }

  const [
    pathLocoAddress,
    setPathLocoAddress,
  ] =
    useState<number | null>(
      null
    );

  const pathLoco =
    pathLocoAddress ===
      null
      ? null
      : state.locos.find(
          loco =>
            loco.locoAddress ===
              pathLocoAddress
        ) ??
        null;

  useEffect(
    () => {
      installTrainTrackingRuntime();

      return subscribeTrainTrackingState(
        setState
      );
    },
    []
  );

  return (
    <Stack
      h="100%"
      gap="sm"
    >
      <Group
        justify="space-between"
        align="center"
      >
        <Group gap="sm">
          <Switch
            checked={
              state.enabled
            }
            disabled={
              !state.ready
            }
            label={
              i18next.t(
                "ui.trainTrackingEnabled",
                {
                  defaultValue:
                    "Enable train tracking",
                }
              )
            }
            onChange={
              event =>
                setTrainTrackingEnabled(
                  event.currentTarget.checked
                )
            }
          />

          <Badge
            color={
              state.active
                ? "green"
                : "gray"
            }
            variant="light"
          >
            {
              state.active
                ? i18next.t(
                    "ui.trainTrackingActive",
                    {
                      defaultValue:
                        "Active",
                    }
                  )
                : i18next.t(
                    "ui.trainTrackingInactive",
                    {
                      defaultValue:
                        "Inactive",
                    }
                  )
            }
          </Badge>

          <Badge
            color={
              state.ready
                ? "blue"
                : "yellow"
            }
            variant="light"
          >
            {
              state.ready
                ? i18next.t(
                    "ui.trainTrackingReady",
                    {
                      defaultValue:
                        "Graph ready",
                    }
                  )
                : i18next.t(
                    "ui.trainTrackingNotReady",
                    {
                      defaultValue:
                        "Graph not ready",
                    }
                  )
            }
          </Badge>
        </Group>

        <Group gap="xs">
          <Button
            size="xs"
            variant="light"
            onClick={
              refreshTrainTracking
            }
          >
            {
              i18next.t(
                "ui.refresh",
                {
                  defaultValue:
                    "Refresh",
                }
              )
            }
          </Button>

          <Button
            size="xs"
            variant="light"
            color="orange"
            disabled={
              !state.active
            }
            onClick={
              resetTrainTrackingState
            }
          >
            {
              i18next.t(
                "ui.trainTrackingReset",
                {
                  defaultValue:
                    "Reset tracking",
                }
              )
            }
          </Button>

          <Button
            size="xs"
            variant="subtle"
            color="gray"
            onClick={
              clearTrainTrackingLogs
            }
          >
            {
              i18next.t(
                "ui.clear",
                {
                  defaultValue:
                    "Clear log",
                }
              )
            }
          </Button>
        </Group>
      </Group>


      {
        !state.ready &&
        state.readinessIssues.length > 0 &&
        (
          <Card
            withBorder
            p="xs"
            radius="sm"
          >
            <Stack gap={3}>
              <Text
                size="xs"
                fw={700}
                c="orange"
              >
                {
                  i18next.t(
                    "ui.trainTrackingRequirementsMissing",
                    {
                      defaultValue:
                        "Tracking cannot be enabled yet:",
                    }
                  )
                }
              </Text>

              {
                state.readinessIssues.map(
                  issue => (
                    <Text
                      key={
                        issue
                      }
                      size="xs"
                      ff="monospace"
                    >
                      • {issue}
                    </Text>
                  )
                )
              }
            </Stack>
          </Card>
        )
      }

      {
        state.readinessWarnings.length > 0 &&
        (
          <Accordion
            variant="contained"
            radius="sm"
          >
            <Accordion.Item value="tracking-recommendations">
              <Accordion.Control>
                <Group
                  gap="xs"
                  wrap="nowrap"
                >
                  <Text
                    size="xs"
                    fw={700}
                  >
                    {
                      i18next.t(
                        "ui.trainTrackingRecommendations",
                        {
                          defaultValue:
                            "Recommendations",
                        }
                      )
                    }
                  </Text>

                  <Badge
                    size="xs"
                    variant="light"
                    color="yellow"
                  >
                    {
                      state.readinessWarnings.length
                    }
                  </Badge>
                </Group>
              </Accordion.Control>

              <Accordion.Panel>
                <Stack gap={3}>
                  {
                    state.readinessWarnings.map(
                      warning => (
                        <Text
                          key={
                            warning
                          }
                          size="xs"
                          ff="monospace"
                        >
                          • {warning}
                        </Text>
                      )
                    )
                  }
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        )
      }

      <Text
        size="xs"
        c="dimmed"
      >
        {
          i18next.t(
            "ui.trainTrackingDescription",
            {
              defaultValue:
                "The Hub tracks each locomotive through route sensors using the saved graph, live turnout states and locomotive direction. A block assignment anchors the locomotive to that block's occupancy sensor. Ambiguous matches are logged and never assigned automatically.",
            }
          )
        }
      </Text>

      <details>
        <Text component="summary" size="xs" fw={600} style={{ cursor: "pointer" }}>
          {i18next.t("ui.trainTrackingHelpTitle")}
        </Text>
        <Stack gap={4} mt={4}>
          <Text size="xs">{i18next.t("ui.trainTrackingHelpPosition")}</Text>
          <Text size="xs">{i18next.t("ui.trainTrackingHelpVerification")}</Text>
          <Text size="xs">{i18next.t("ui.trainTrackingHelpOrientation")}</Text>
        </Stack>
      </details>

      <Stack gap={4}>
        <Text
          size="sm"
          fw={700}
        >
          {
            i18next.t(
              "ui.trainTrackingLocomotives",
              {
                defaultValue:
                  "Tracked locomotives",
              }
            )
          }
        </Text>

        {
          state.locos.length ===
            0
            ? (
              <Text
                size="xs"
                c="dimmed"
              >
                {
                  i18next.t(
                    "ui.trainTrackingNoLocomotives",
                    {
                      defaultValue:
                        "No locomotives are anchored for tracking.",
                    }
                  )
                }
              </Text>
            )
            : (
              <ScrollArea type="auto" scrollbarSize={9} offsetScrollbars
                style={{ width: "100%", maxWidth: "100%" }}>
              <Table
                miw={1050}
                withTableBorder
                withColumnBorders
                verticalSpacing={3}
                horizontalSpacing="xs"
                fz="xs"
                striped
                highlightOnHover
              >
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>
                      Loco
                    </Table.Th>

                    <Table.Th>
                      {
                        i18next.t(
                          "ui.trainTrackingBlock",
                          {
                            defaultValue:
                              "Block",
                          }
                        )
                      }
                    </Table.Th>

                    <Table.Th>
                      {i18next.t("ui.trainTrackingRailComPosition")}
                    </Table.Th>

                    <Table.Th>
                      Verification
                    </Table.Th>

                    <Table.Th>
                      {
                        i18next.t(
                          "ui.trainTrackingNextBlock",
                          {
                            defaultValue:
                              "Next block",
                          }
                        )
                      }
                    </Table.Th>

                    <Table.Th>
                      {
                        i18next.t(
                          "ui.trainTrackingActiveSensors",
                          {
                            defaultValue:
                              "Active sensors",
                          }
                        )
                      }
                    </Table.Th>

                    <Table.Th>
                      {
                        i18next.t(
                          "ui.trainTrackingSectionParts",
                          {
                            defaultValue:
                              "Section parts",
                          }
                        )
                      }
                    </Table.Th>

                    <Table.Th>
                      {
                        i18next.t(
                          "ui.trainTrackingLastSensor",
                          {
                            defaultValue:
                              "Last sensor",
                          }
                        )
                      }
                    </Table.Th>

                    <Table.Th>
                      Confidence
                    </Table.Th>

                    <Table.Th>
                      Path
                    </Table.Th>
                  </Table.Tr>
                </Table.Thead>

                <Table.Tbody>
                  {
                    state.locos.map(
                      loco => (
                        <Table.Tr
                          key={
                            loco.locoAddress
                          }
                        >
                          <Table.Td>
                            {
                              (() => {
                                const configured =
                                  locos.find(
                                    item =>
                                      item.address ===
                                        loco.locoAddress
                                  );

                                return (
                                  <Stack
                                    gap={2}
                                    align="center"
                                  >
                                    <LocoImage
                                      locoId={
                                        configured?.id ??
                                        String(
                                          loco.locoAddress
                                        )
                                      }
                                      image={
                                        configured?.image
                                      }
                                      name={
                                        configured?.name ??
                                        `#${loco.locoAddress}`
                                      }
                                      width={64}
                                      height={34}
                                    />

                                    <Group gap={4} wrap="nowrap">
                                      <Text size="xs" fw={700} ff="monospace">
                                        #{loco.locoAddress}
                                      </Text>
                                      <RailComOrientation address={loco.locoAddress} />
                                    </Group>
                                  </Stack>
                                );
                              })()
                            }
                          </Table.Td>

                          <Table.Td>
                            {
                              loco.currentBlockName ??
                              "-"
                            }
                          </Table.Td>

                          <Table.Td>
                            {
                              railComPosition(loco.locoAddress)
                            }
                            <RailComSpeed address={loco.locoAddress} />
                          </Table.Td>

                          <Table.Td>
                            {railComVerification(loco.locoAddress, loco.currentBlockId)}
                          </Table.Td>

                          <Table.Td>
                            {
                              loco.predictedNextBlockName ??
                              "-"
                            }
                          </Table.Td>

                          <Table.Td
                            ff="monospace"
                          >
                            {
                              loco.currentSensors.length >
                                0
                                ? loco.currentSensors
                                    .map(
                                      sensor =>
                                        `#${sensor}`
                                    )
                                    .join(", ")
                                : "-"
                            }
                          </Table.Td>

                          <Table.Td
                            ff="monospace"
                            c="dimmed"
                          >
                            {
                              loco.currentSectionParts.length >
                                0
                                ? loco.currentSectionParts.join(
                                    ", "
                                  )
                                : "-"
                            }
                          </Table.Td>

                          <Table.Td
                            ff="monospace"
                          >
                            {
                              loco.lastSensor ===
                                null
                                ? "-"
                                : `#${loco.lastSensor}`
                            }
                          </Table.Td>

                          <Table.Td>
                            <Badge
                              size="xs"
                              variant="light"
                              color={
                                loco.confidence ===
                                  "certain"
                                  ? "green"
                                  : loco.confidence ===
                                      "likely"
                                    ? "blue"
                                    : "yellow"
                              }
                            >
                              {
                                loco.confidence
                              }
                            </Badge>
                          </Table.Td>

                          <Table.Td>
                            {
                              loco.recentSensorPath.length >
                                0
                                ? (
                                  <Button
                                    size="compact-xs"
                                    variant="subtle"
                                    color="gray"
                                    ff="monospace"
                                    onClick={
                                      () =>
                                        setPathLocoAddress(
                                          loco.locoAddress
                                        )
                                    }
                                    styles={{
                                      label: {
                                        maxWidth:
                                          180,
                                        overflow:
                                          "hidden",
                                        textOverflow:
                                          "ellipsis",
                                        whiteSpace:
                                          "nowrap",
                                      },
                                    }}
                                  >
                                    {
                                      (
                                        loco.recentSensorPath.length >
                                          4
                                          ? "… → "
                                          : ""
                                      ) +
                                      loco.recentSensorPath
                                        .slice(
                                          -4
                                        )
                                        .map(
                                          sensor =>
                                            `#${sensor}`
                                        )
                                        .join(
                                          " → "
                                        )
                                    }
                                  </Button>
                                )
                                : "-"
                            }
                          </Table.Td>
                        </Table.Tr>
                      )
                    )
                  }
                </Table.Tbody>
              </Table>
              </ScrollArea>
            )
        }
      </Stack>

      <Text
        size="sm"
        fw={700}
      >
        {
          i18next.t(
            "ui.trainTrackingLog",
            {
              defaultValue:
                "Tracking log",
            }
          )
        }
      </Text>

      <ScrollArea
        style={{
          flex: 1,
          minHeight: 0,
        }}
        type="auto"
      >
        <Stack gap={4}>
          {
            state.logs.length ===
              0
              ? (
                <Text
                  size="xs"
                  c="dimmed"
                >
                  {
                    i18next.t(
                      "ui.trainTrackingNoLog",
                      {
                        defaultValue:
                          "No tracking events yet.",
                      }
                    )
                  }
                </Text>
              )
              : state.logs
                  .slice()
                  .reverse()
                  .map(
                    entry => (
                      <Group
                        key={
                          entry.id
                        }
                        gap="xs"
                        align="flex-start"
                        wrap="nowrap"
                      >
                        <Text
                          size="xs"
                          ff="monospace"
                          c="dimmed"
                          style={{
                            minWidth:
                              72,
                          }}
                        >
                          {
                            timeText(
                              entry.timestamp
                            )
                          }
                        </Text>

                        <Badge
                          size="xs"
                          variant="light"
                          color={
                            entry.level ===
                              "match"
                              ? "green"
                              : entry.level ===
                                  "warn"
                                ? "yellow"
                                : entry.level ===
                                    "error"
                                  ? "red"
                                  : "blue"
                          }
                        >
                          {
                            entry.level
                          }
                        </Badge>

                        <Text
                          size="xs"
                          ff="monospace"
                          style={{
                            whiteSpace:
                              "pre-wrap",
                            overflowWrap:
                              "anywhere",
                          }}
                        >
                          {
                            entry.message
                          }
                        </Text>
                      </Group>
                    )
                  )
          }
        </Stack>
      </ScrollArea>

      <Modal
        opened={
          pathLoco !==
            null
        }
        onClose={
          () =>
            setPathLocoAddress(
              null
            )
        }
        title={
          pathLoco
            ? i18next.t(
                "ui.trainTrackingPathDialogTitle",
                {
                  defaultValue:
                    "Sensor path — locomotive #{{address}}",
                  address:
                    pathLoco.locoAddress,
                }
              )
            : ""
        }
        centered
        size="lg"
      >
        <Stack gap="xs">
          <Text
            size="xs"
            c="dimmed"
          >
            {
              i18next.t(
                "ui.trainTrackingPathDialogDescription",
                {
                  defaultValue:
                    "Recent sensors retained by Train Tracking.",
                }
              )
            }
          </Text>

          <Text
            ff="monospace"
            size="sm"
            style={{
              whiteSpace:
                "normal",
              overflowWrap:
                "anywhere",
            }}
          >
            {
              pathLoco &&
              pathLoco.recentSensorPath.length >
                0
                ? pathLoco.recentSensorPath
                    .map(
                      sensor =>
                        `#${sensor}`
                    )
                    .join(
                      " → "
                    )
                : "-"
            }
          </Text>
        </Stack>
      </Modal>
    </Stack>
  );
}
