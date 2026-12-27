import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import { RouteIssue, useRouteStartCheck, useRouteTable } from "./routes/RouteIssue";
import { routeBlockNames, timetableRouteIssues } from "./routes/routeValidation";

import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  NumberInput,
  ScrollArea,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { showNotification } from "@mantine/notifications";
import {
  IconCalendarTime,
  IconClock,
  IconDeviceFloppy,
  IconPlayerPause,
  IconPlayerPlay,
  IconFlag,
  IconRefresh,
} from "@tabler/icons-react";

import {
  pauseFastClock,
  resetFastClock,
  runFastClock,
  setFastClockSpeed,
  setFastClockTime,
} from "@/api/fastClockApi";
import {
  enumerateTimetableCronOccurrences,
} from "@/domain/timetableCron";

import type {
  MovementPage,
  MovementDocument,
} from "@/domain/movement";
import {
  loadAutomationTimetable,
  type AutomationScriptDefinition,
  type TimetableEntryDefinition,
} from "@/services/automationApi";
import {
  fastClockStore,
  type FastClockViewState,
} from "@/services/fastClockStore";
import {
  getAutomationFinishing,
  subscribeAutomationFinishing,
} from "@/services/clientScriptRunner";
import {
  timetableScheduler,
  type TimetableActiveRun,
  type TimetableSchedulerState,
} from "@/services/timetableScheduler";

type TimetablePanelProps = {
  layout: LayoutView;
  sequences: MovementDocument["sequences"];
  scripts: AutomationScriptDefinition[];
  movements: MovementPage[];
  onOpenTimetable: () => void;
  timetableRevision?: number;
  editingEnabled?: boolean;
};

type ExpandedTimetableRow = {
  key: string;
  time: string;
  absoluteMinute: number;
  dayOffset: number;
  targetName: string;
  targetMissing: boolean;
  routeError?: string | undefined;
  targetType:
    "script" |
    "movement" |
    "sequential" |
    "fromto";
  isCurrent: boolean;
  activeRun: TimetableActiveRun | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const FAST_CLOCK_TEST_LEAD_MS =
  15 * 1000;
const TIMETABLE_NEXT_ROW_COUNT = 10;
const TIMETABLE_LOOKAHEAD_MINUTES =
  24 *
  60 *
  (
    TIMETABLE_NEXT_ROW_COUNT +
    1
  );

function normalizeDayTime(value: number): number {
  const normalized = value % DAY_MS;
  return normalized < 0 ? normalized + DAY_MS : normalized;
}

function formatClockTime(timeMs: number): string {
  const totalSeconds = Math.floor(normalizeDayTime(timeMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map(value => String(value).padStart(2, "0"))
    .join(":");
}

function formatTimetableTime(
  hour: number,
  minute: number
): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export default function TimetablePanel({
  layout,
  sequences,
  scripts,
  movements,
  onOpenTimetable,
  timetableRevision = 0,
  editingEnabled = true,
}: TimetablePanelProps) {
  const { t } = useTranslation();

  const [clockState, setClockState] = useState<FastClockViewState>(
    () => fastClockStore.getViewState()
  );
  const [speedInput, setSpeedInput] = useState<number>(
    () => fastClockStore.getViewState().snapshot?.speed ?? 1
  );
  const [busy, setBusy] = useState(false);
  const [timetable, setTimetable] = useState<TimetableEntryDefinition[]>([]);
  const table = useRouteTable(layout, timetable.length > 0);
  const checkStart = useRouteStartCheck(layout);
  const routeIssues = useMemo(() => timetableRouteIssues(timetable, { pages: movements, sequences },
    table, routeBlockNames(layout), checkStart), [checkStart, timetable, movements, sequences, table, layout, t]);
  const [timetableLoading, setTimetableLoading] = useState(true);
  const [timetableError, setTimetableError] = useState<string | null>(null);
  const [schedulerState, setSchedulerState] = useState<TimetableSchedulerState>(
    () => timetableScheduler.getState()
  );
  const [automationFinishing, setAutomationFinishingState] = useState(
    () => getAutomationFinishing()
  );

  useEffect(() => fastClockStore.subscribe(setClockState), []);
  useEffect(() => timetableScheduler.subscribe(setSchedulerState), []);
  useEffect(
    () => subscribeAutomationFinishing(setAutomationFinishingState),
    []
  );

  useEffect(() => {
    if (clockState.snapshot) {
      setSpeedInput(clockState.snapshot.speed);
    }
  }, [clockState.snapshot?.speed]);

  useEffect(() => {
    let cancelled = false;

    setTimetableLoading(true);
    setTimetableError(null);

    void loadAutomationTimetable()
      .then(entries => {
        if (!cancelled) {
          setTimetable(entries);
        }
      })
      .catch(error => {
        if (!cancelled) {
          setTimetableError(
            error instanceof Error
              ? error.message
              : String(error)
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setTimetableLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [timetableRevision]);

  useEffect(() => {
    timetableScheduler.configure(
      scripts,
      movements,
      timetable
    );
  }, [
    scripts,
    movements,
    timetable,
  ]);

  const snapshot = clockState.snapshot;

  const formattedTime = useMemo(
    () => (snapshot ? formatClockTime(snapshot.timeMs) : "--:--:--"),
    [snapshot?.timeMs]
  );

  // The store redraws the clock every animation frame. Timetable expansion only
  // changes when the FastClock enters another minute, so keep it minute-based.
  const fastClockMinute = snapshot
    ? Math.floor(normalizeDayTime(snapshot.timeMs) / MINUTE_MS)
    : -1;


  const firstRunnableTimetableMinute =
    useMemo(
      () => {
        if (
          fastClockMinute <
          0
        ) {
          return null;
        }

        let earliestAbsoluteMinute:
          number | null =
          null;
        let earliestMinuteOfDay:
          number | null =
          null;

        const searchStartMs =
          fastClockMinute *
          MINUTE_MS;

        for (
          const entry of
          timetable
        ) {
          if (
            !entry.enabled ||
            entry.actions.length ===
              0
          ) {
            continue;
          }

          const hasRunnableAction =
            entry.actions.some(
              action => {
                if (routeIssues.has(action)) return false;
                if (action.targetType === "fromto") return !!action.routeRef;
                if (action.targetType === "sequential") return sequences.some(sequence => sequence.id === action.targetId && sequence.enabled);
                if (
                  action.targetType ===
                  "movement"
                ) {
                  return movements.some(
                    movement =>
                      movement.id ===
                        action.targetId &&
                      movement.enabled
                  );
                }

                return scripts.some(
                  script =>
                    script.id ===
                      action.targetId &&
                    script.script.trim()
                      .length >
                      0
                );
              }
            );

          if (
            !hasRunnableAction
          ) {
            continue;
          }

          const firstOccurrence =
            enumerateTimetableCronOccurrences(
              entry.cron,
              searchStartMs,
              24 * 60 + 1,
              true
            )[0];

          if (
            !firstOccurrence
          ) {
            continue;
          }

          if (
            earliestAbsoluteMinute ===
              null ||
            firstOccurrence.absoluteMinute <
              earliestAbsoluteMinute
          ) {
            earliestAbsoluteMinute =
              firstOccurrence.absoluteMinute;
            earliestMinuteOfDay =
              firstOccurrence.minuteOfDay;
          }
        }

        return earliestMinuteOfDay;
      },
      [
        fastClockMinute,
        timetable,
        scripts,
        movements,
        sequences,
        routeIssues,
      ]
    );

  const expandedRows =
    useMemo<
      ExpandedTimetableRow[]
    >(
      () => {
        if (!snapshot) {
          return [];
        }

        const scriptsById =
          new Map(
            scripts.map(
              script => [
                script.id,
                script,
              ] as const
            )
          );

        const sequencesById = new Map(sequences.map(sequence => [sequence.id, sequence] as const));

        const movementsById =
          new Map(
            movements.map(
              movement => [
                movement.id,
                movement,
              ] as const
            )
          );

        const activeRows:
          ExpandedTimetableRow[] =
          schedulerState.activeRuns.map(
            activeRun => {
              let absoluteMinute =
                activeRun.scheduledMinuteOfDay;

              if (
                absoluteMinute >
                fastClockMinute
              ) {
                absoluteMinute -=
                  24 *
                  60;
              }

              return {
                key:
                  `active:${activeRun.id}`,
                time:
                  activeRun.scheduledTime,
                absoluteMinute,
                dayOffset:
                  0,
                targetName:
                  activeRun.targetName,
                targetMissing:
                  false,
                targetType:
                  activeRun.targetType,
                isCurrent:
                  activeRun.scheduledMinuteOfDay ===
                  fastClockMinute,
                activeRun,
              };
            }
          );

        activeRows.sort(
          (
            left,
            right
          ) => {
            if (
              left.absoluteMinute !==
              right.absoluteMinute
            ) {
              return (
                left.absoluteMinute -
                right.absoluteMinute
              );
            }

            return left.targetName.localeCompare(
              right.targetName
            );
          }
        );

        const activeKeys =
          new Set(
            activeRows.map(
              row => {
                const run =
                  row.activeRun!;

                return (
                  `${run.timetableEntryId}:${run.timetableActionId}:${row.absoluteMinute}`
                );
              }
            )
          );

        const nextRows:
          ExpandedTimetableRow[] = [];

        for (
          const entry of
          timetable
        ) {
          if (!entry.enabled) {
            continue;
          }

          // Current + Offset is relative to starting the timetable scheduler,
          // not to the FastClock. Show its delay explicitly instead of trying
          // to expand it as an HH:MM cron occurrence (which returns no rows).
          const offsetMatch = /^\+(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(entry.cron.trim());
          const offsetMinutes = offsetMatch
            ? (Number(offsetMatch[1]) * 3600 + Number(offsetMatch[2]) * 60 + Number(offsetMatch[3])) / 60
            : null;
          const occurrences = offsetMinutes !== null
            ? [{
                absoluteMinute: fastClockMinute + offsetMinutes,
                minuteOfDay: (fastClockMinute + Math.floor(offsetMinutes)) % (24 * 60),
                dayOffset: 0,
                hour: 0,
                minute: 0,
              }]
            : enumerateTimetableCronOccurrences(
                entry.cron,
                snapshot.timeMs,
                TIMETABLE_LOOKAHEAD_MINUTES
              );

          for (
            const occurrence of
            occurrences
          ) {
            for (
              const action of
              entry.actions
            ) {
              const occurrenceKey =
                `${entry.id}:${action.id}:${occurrence.absoluteMinute}`;

              if (
                activeKeys.has(
                  occurrenceKey
                )
              ) {
                continue;
              }

              const target =
                action.targetType === "fromto" ? (action.routeRef ? {name: action.targetId || "From–To"} : undefined) :
                action.targetType === "sequential"
                  ? sequencesById.get(action.targetId)
                  : action.targetType ===
                  "movement"
                  ? movementsById.get(
                      action.targetId
                    )
                  : scriptsById.get(
                      action.targetId
                    );

              nextRows.push({
                key:
                  `${entry.id}:${action.id}:${occurrence.absoluteMinute}`,
                time:
                  offsetMinutes !== null
                    ? entry.cron.trim()
                    : formatTimetableTime(
                        occurrence.hour,
                        occurrence.minute
                      ),
                absoluteMinute:
                  occurrence.absoluteMinute,
                dayOffset:
                  occurrence.dayOffset,
                targetName:
                  target?.name ??
                  (
                    action.targetType === "fromto" ? "Missing From–To route" :
                    action.targetType === "sequential" ? "Missing Sequential Movement" :
                    action.targetType ===
                      "movement"
                      ? t(
                          "ui.timetableMissingMovement"
                        )
                      : t(
                          "ui.missingScript"
                        )
                  ),
                routeError: routeIssues.get(action),
                targetMissing:
                  !target || routeIssues.has(action),
                targetType:
                  action.targetType,
                isCurrent:
                  offsetMinutes === null &&
                  occurrence.dayOffset ===
                    0 &&
                  occurrence.absoluteMinute ===
                    fastClockMinute,
                activeRun:
                  null,
              });
            }
          }
        }

        nextRows.sort(
          (
            left,
            right
          ) => {
            if (
              left.absoluteMinute !==
              right.absoluteMinute
            ) {
              return (
                left.absoluteMinute -
                right.absoluteMinute
              );
            }

            return left.targetName.localeCompare(
              right.targetName
            );
          }
        );

        return [
          ...activeRows,
          ...nextRows.slice(
            0,
            TIMETABLE_NEXT_ROW_COUNT
          ),
        ];
      },
      [
        fastClockMinute,
        timetable,
        scripts,
        movements,
        schedulerState.activeRuns,
        sequences,
        routeIssues,
        snapshot !== null,
        t,
      ]
    );

  const executeClockCommand = async (
    operation: () => Promise<NonNullable<FastClockViewState["snapshot"]>>,
    fallbackMessage: string,
    rebaseSchedulerAfter = false
  ): Promise<void> => {
    if (busy) return;

    setBusy(true);

    try {
      const next = await operation();
      fastClockStore.applyServerSnapshot(next);
      setSpeedInput(next.speed);

      if (rebaseSchedulerAfter) {
        timetableScheduler.rebase();
      }
    } catch (error) {
      showNotification({
        color: "red",
        title: t("ui.fastClockError"),
        message:
          error instanceof Error
            ? error.message
            : fallbackMessage,
      });
    } finally {
      setBusy(false);
    }
  };

  const applySpeed = (): void => {
    const speed = Math.max(1, Math.round(Number(speedInput) || 1));

    void executeClockCommand(
      () => setFastClockSpeed(speed),
      t("ui.fastClockSpeedSetFailed")
    );
  };


  const jumpBeforeFirstTimetableStart =
    (): void => {
      if (
        firstRunnableTimetableMinute ===
        null
      ) {
        return;
      }

      const firstStartMs =
        firstRunnableTimetableMinute *
        MINUTE_MS;

      const targetMs =
        normalizeDayTime(
          firstStartMs -
            FAST_CLOCK_TEST_LEAD_MS
        );

      void executeClockCommand(
        () =>
          setFastClockTime(
            targetMs
          ),
        t(
          "ui.fastClockSetTimeFailed"
        ),
        true
      );
    };

  return (
    <Stack
      gap="sm"
      h="100%"
      style={{
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <Card
        withBorder
        p="sm"
        style={{
          flexShrink: 0,
        }}
      >
          <Stack gap="sm">
            <Group justify="space-between" align="center" wrap="wrap">
              <div>
                <Text fw={700}>FastClock</Text>
                <Text size="xs" c="dimmed">
                  {t("ui.timetableTimeBase")}
                </Text>
              </div>

              <Group gap={6}>
                <Badge
                  size="sm"
                  variant="light"
                  color={clockState.connected ? "green" : "red"}
                >
                  {clockState.connected ? t("ui.online") : t("ui.offline")}
                </Badge>

                <Badge
                  size="sm"
                  variant="light"
                  color={snapshot?.running ? "green" : "gray"}
                >
                  {snapshot?.running ? t("ui.running") : t("ui.pausedShort")}
                </Badge>
              </Group>
            </Group>

            <Text
              fw={800}
              ta="center"
              style={{
                fontSize: "clamp(2rem, 10vw, 4rem)",
                lineHeight: 1,
                fontVariantNumeric: "tabular-nums",
                fontFamily: "monospace",
                letterSpacing: "0.04em",
              }}
            >
              {formattedTime}
            </Text>

            <Group grow gap="xs">
              <Button
                size="xs"
                variant="light"
                color="green"
                leftSection={<IconPlayerPlay size={15} />}
                disabled={busy || !clockState.connected || !snapshot || snapshot.running}
                onClick={() => {
                  void executeClockCommand(
                    runFastClock,
                    t("ui.fastClockStartFailed")
                  );
                }}
              >
                {t("ui.start")}
              </Button>

              <Button
                size="xs"
                variant="light"
                color="yellow"
                leftSection={<IconPlayerPause size={15} />}
                disabled={busy || !clockState.connected || !snapshot || !snapshot.running}
                onClick={() => {
                  void executeClockCommand(
                    pauseFastClock,
                    t("ui.fastClockPauseFailed")
                  );
                }}
              >
                {t("ui.pause")}
              </Button>

              <Button
                size="xs"
                variant="light"
                color="blue"
                leftSection={<IconRefresh size={15} />}
                disabled={busy || !clockState.connected}
                onClick={() => {
                  void executeClockCommand(
                    resetFastClock,
                    t("ui.fastClockResetFailed"),
                    true
                  );
                }}
              >
                {t("ui.reset")}
              </Button>
            </Group>

            <Divider />

            <Group align="center" wrap="nowrap">
              <div style={{ flexShrink: 0 }}>
                <Text size="sm" fw={500}>
                  {t("ui.speedLabel")}
                </Text>
                <Text size="xs" c="dimmed">
                  {t("ui.realTimeSpeedDescription")}
                </Text>
              </div>

              <NumberInput
                aria-label={t("ui.speedLabel")}
                min={1}
                max={100}
                step={1}
                value={speedInput}
                onChange={(value: string | number) => {
                  const numeric = typeof value === "number" ? value : Number(value);
                  setSpeedInput(Number.isFinite(numeric) ? numeric : 1);
                }}
                style={{ flex: 1 }}
              />

              <Button
                size="sm"
                variant="light"
                leftSection={<IconDeviceFloppy size={15} />}
                disabled={busy || !clockState.connected}
                onClick={applySpeed}
              >
                {t("ui.apply")}
              </Button>
            </Group>
          </Stack>
        </Card>

      <Card
        withBorder
        p="sm"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <Stack
          gap="sm"
          h="100%"
          style={{
            minHeight: 0,
          }}
        >
            <Group justify="space-between" align="flex-start" wrap="wrap">
              <div>
                <Text fw={700}>{t("ui.timetable")}</Text>
                <Text size="xs" c="dimmed">
                  {t(
                    "ui.timetableNextRowsDescription"
                  )}
                </Text>
              </div>
            </Group>

            <Group
              grow
              gap="xs"
              wrap="wrap"
            >
              <Button
                color="cyan"
                variant="light"
                leftSection={
                  <IconClock
                    size={16}
                  />
                }
                disabled={
                  busy ||
                  !clockState.connected ||
                  !snapshot ||
                  timetableLoading ||
                  firstRunnableTimetableMinute ===
                    null
                }
                onClick={
                  jumpBeforeFirstTimetableStart
                }
              >
                {
                  t(
                    "ui.timetableJumpBeforeFirst",
                    {
                      seconds:
                        FAST_CLOCK_TEST_LEAD_MS /
                        1000,
                    }
                  )
                }
              </Button>

              <Button
                color="green"
                variant="light"
                leftSection={<IconPlayerPlay size={16} />}
                disabled={
                  schedulerState.running ||
                  !clockState.connected ||
                  !snapshot ||
                  timetableLoading ||
                  timetable.length === 0
                }
                onClick={() => timetableScheduler.start()}
              >
                {t("ui.timetableStart")}
              </Button>

              <Button
                color="red"
                variant="light"
                leftSection={<IconFlag size={16} />}
                disabled={!schedulerState.running}
                onClick={() => timetableScheduler.stop()}
              >
                {t("ui.timetableStop")}
              </Button>

              <Button
                color="blue"
                variant="light"
                leftSection={<IconCalendarTime size={17} />}
                disabled={!editingEnabled}
                onClick={onOpenTimetable}
              >
                {t("ui.editTimetable")}
              </Button>
            </Group>

            <Group justify="space-between" align="center" wrap="wrap">
              <Group gap="xs" wrap="wrap">
                <Badge variant="light" color="blue">
                  {t("ui.rowsCount", { value1: expandedRows.length })}
                </Badge>

                <Badge
                  size="sm"
                  variant={schedulerState.running ? "filled" : "light"}
                  color={schedulerState.running ? "green" : "gray"}
                >
                  {schedulerState.running
                    ? t("ui.timetableActive")
                    : t("ui.timetableStopped")}
                </Badge>

                {schedulerState.activeRuns.length > 0 && (
                  <Badge variant="filled" color="green">
                    {t("ui.activeRunsCount", { value1: schedulerState.activeRuns.length })}
                  </Badge>
                )}

                {automationFinishing && (
                  <Badge size="sm" variant="light" color="orange">
                    {t("ui.finishingNoNewStarts")}
                  </Badge>
                )}
              </Group>

              {schedulerState.lastTriggeredAt &&
                schedulerState.lastTriggeredTargetName && (
                  <Text size="xs" c="dimmed">
                    {t("ui.lastStart")} {schedulerState.lastTriggeredAt} ·{" "}
                    {schedulerState.lastTriggeredTargetName}
                  </Text>
                )}
            </Group>

            <Divider />

            {timetableError && (
              <Alert color="red" variant="light">
                {timetableError}
              </Alert>
            )}

            <ScrollArea
              style={{
                flex: 1,
                minHeight: 0,
              }}
              type="auto"
              scrollbarSize={9}
              offsetScrollbars
              className="lite-info-scroll"
            >
              {timetableLoading ? (
                <Group justify="center" py="md">
                  <Loader size="sm" />
                </Group>
              ) : !snapshot ? (
                <Text size="sm" c="dimmed" ta="center" py="sm">
                  {t("ui.fastClockStateUnavailable")}
                </Text>
              ) : expandedRows.length === 0 ? (
                <Text size="sm" c="dimmed" ta="center" py="sm">
                  {t(
                    "ui.noUpcomingTimetableRows"
                  )}
                </Text>
              ) : (
                <Table
                  striped
                  highlightOnHover
                  withRowBorders
                  verticalSpacing={5}
                  stickyHeader
                >
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th w={82}>{t("ui.timeColumn")}</Table.Th>
                    <Table.Th>{t("ui.timetableTarget")}</Table.Th>
                  </Table.Tr>
                </Table.Thead>

                <Table.Tbody>
                  {expandedRows.map(row => (
                    <Table.Tr
                      key={row.key}
                      style={
                        row.activeRun
                          ? {
                              backgroundColor:
                                "var(--mantine-color-green-light)",
                            }
                          : row.isCurrent
                            ? {
                                backgroundColor:
                                  "var(--mantine-color-blue-light)",
                              }
                            : {}
                      }
                    >
                      <Table.Td>
                        <Group gap={5} wrap="nowrap">
                          <Text
                            fw={700}
                            ff="monospace"
                            style={{ fontVariantNumeric: "tabular-nums" }}
                          >
                            {row.time}
                          </Text>

                          {row.isCurrent && (
                            <Badge size="xs" variant="filled" color="blue">
                              {t("ui.now")}
                            </Badge>
                          )}

                          {row.dayOffset > 0 && (
                            <Badge size="xs" variant="light" color="gray">
                              {t("ui.nextDay")}
                            </Badge>
                          )}
                        </Group>
                      </Table.Td>

                      <Table.Td>
                        <Stack gap={2}>
                          <Group gap={6} wrap="wrap">
                            <Text
                              size="sm"
                              {...(row.targetMissing
                                ? { c: "red" as const }
                                : {})}
                              fw={
                                row.activeRun || row.isCurrent || row.targetMissing
                                  ? 700
                                  : 500
                              }
                            >
                              {row.targetName}
                            </Text>

                            <Badge
                              size="xs"
                              variant="light"
                              color={
                                row.targetType ===
                                  "movement"
                                  ? "violet"
                                  : "blue"
                              }
                            >
                              {
                                row.targetType === "fromto" ? "From–To" :
                                row.targetType === "sequential" ? "Sequential Movement" :
                                row.targetType ===
                                  "movement"
                                  ? "Movement"
                                  : t(
                                      "ui.timetableScriptType"
                                    )
                              }
                            </Badge>

                            {row.activeRun && (
                              <Badge
                                size="xs"
                                variant="filled"
                                color={
                                  row.activeRun.status === "error"
                                    ? "red"
                                    : row.activeRun.status === "paused"
                                      ? "yellow"
                                      : row.activeRun.status === "launching"
                                        ? "blue"
                                        : "green"
                                }
                              >
                                {row.activeRun.status === "error"
                                  ? "ERROR"
                                  : row.activeRun.status === "paused"
                                    ? t("ui.pausedShort")
                                    : row.activeRun.status === "launching"
                                      ? t("ui.launchingShort")
                                      : t("ui.runningShort")}
                              </Badge>
                            )}
                          </Group>

                          {row.activeRun && (
                            <Text
                              size="xs"
                              c="dimmed"
                              style={{ whiteSpace: "pre-wrap" }}
                            >
                              {
                                row.activeRun.message ||
                                (
                                  row.activeRun.targetType ===
                                    "movement"
                                    ? t(
                                        "ui.running"
                                      )
                                    : t(
                                        "ui.scriptRunning"
                                      )
                                )
                              }
                            </Text>
                          )}
                          <RouteIssue message={row.routeError} />
                        </Stack>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                  </Table.Tbody>
                </Table>
              )}
            </ScrollArea>
          </Stack>
      </Card>
    </Stack>
  );
}
