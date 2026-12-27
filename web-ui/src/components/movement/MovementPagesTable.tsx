import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  ActionIcon,
  Badge,
  Button,
  Paper,
  Group,
  NumberInput,
  ScrollArea,
  Stack,
  Tabs,
  Text,
  Tooltip,
} from "@mantine/core";

import {
  showNotification,
} from "@mantine/notifications";

import {
  IconAlertTriangle,
  IconCopy,
  IconEdit,
  IconPlayerStop,
  IconPlayerPlay,
  IconPlus,
  IconRoute,
  IconSquare,
  IconSquareCheck,
  IconTrash,
  IconX,
} from "@tabler/icons-react";

import type { StationRouteDefinition } from "@/domain/layout/stationRoutes";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import type { Loco } from "@/domain/domainTypes";
import { previewStationRoute, type StationRoutePlan } from "@/services/stationRoutePlanner";
import AppModal from "@/components/common/AppModal";
import { useStationStarts } from "./useStationStarts";
import { assignedStationRoute, stationWaypoints, stationViaLabel } from "@/domain/layout/stationRoutes";
import LocoImage from "@/components/loco/LocoImage";
import StationShuttleRun from "./StationShuttleRun";
import SequentialMovementsTab from "@/components/routes/SequentialMovementsTab";
import { RouteIssue, useRouteStartCheck, useRouteTable } from "@/components/routes/RouteIssue";
import { routeBlockNames, routeIssue, stationRouteIssue } from "@/components/routes/routeValidation";
import { getSequentialMovementStates, subscribeSequentialMovementStates } from "@/services/sequentialMovementStates";
import { stationShuttleError } from "@/services/stationShuttleError";

import type {
  MovementDocument,
  MovementPage,
} from "../../domain/movement";

import {
  saveAutomationMovement,
} from "../../services/automationApi";

import {
  loadAutomationBlockCatalog,
  type AutomationBlockOption,
} from "../../services/automationBlockCatalog";

import {
  abortAllMovements,
  getMovementEngineState,
  stopAllMovements,
  stopMovement,
  abortMovement,
  getMovementTaskStates,
  subscribeMovementTaskStates,
  subscribeMovementEngineState,
  type MovementEngineState,
} from "../../services/movementEngine";

import {
  useCommandCenter,
} from "../../context/CommandCenterContext";

import {
  wsApi,
} from "../../services/wsApi";

import MovementElapsedBadge from "./MovementElapsedBadge";
import { MOVEMENT_CARD_ACTION_SIZE, MOVEMENT_CARD_ICON_SIZE } from "./movementCardActionSizing";

import {
  useMovementTranslation,
} from "./movementI18n";

import MovementRuntimeControls, {
  movementRuntimeStatusColor,
  useMovementRuntimeState,
} from "./MovementRuntimeControls";

type Props = {
  document:
    MovementDocument;
  onDocumentChange: (
    document:
      MovementDocument
  ) => void;
  onSelectRoute: (
    pageId:
      string | null
  ) => void;
  stationRoutes: StationRouteDefinition[];
  layout: LayoutView;
  locos: Loco[];
  stationNames: Array<{ id: string; name: string }>;
  onOpenStationRoutes: (routeId: string, clone?: boolean) => void;
  onPersistRouteTopology?: (() => Promise<void>) | undefined;
  allowCreate?: boolean;
};

function routeLabel(
  page:
    MovementPage,
  catalog:
    AutomationBlockOption[]
): string {
  const name =
    (
      blockId:
        number | null
    ): string => {
      if (
        blockId ===
        null
      ) {
        return "—";
      }

      return (
        catalog.find(
          block =>
            block.id ===
            blockId
        )?.name ??
        `#${blockId}`
      );
    };

  return (
    page.routeRef
      ? [
          page.routeRef.fromBlockId,
          ...page.routeRef.viaBlockIds,
          page.routeRef.toBlockId,
        ]
      : []
  )
    .map(
      name
    )
    .join(
      " → "
    );
}

function MovementCard({
  layout,
  issue,
  page,
  catalog,
  onEnabledChange,
  onPlannedDurationChange,
  onSelectRoute,
  onDelete,
}: {
  layout: LayoutView;
  issue: string | undefined;
  page:
    MovementPage;
  catalog:
    AutomationBlockOption[];
  onEnabledChange: (
    enabled:
      boolean
  ) => void;
  onPlannedDurationChange: (seconds: number | null) => void;
  onSelectRoute: () => void;
  onDelete: () => void;
}) {
  const mt =
    useMovementTranslation();

  const state =
    useMovementRuntimeState(
      page.id
    );

  const hasRoute =
    page.routeRef !==
      null;

  const routeIds =
    page.routeRef
      ? [
          page.routeRef.fromBlockId,
          ...page.routeRef.viaBlockIds,
          page.routeRef.toBlockId,
        ]
      : [];

  const routeResolved =
    hasRoute &&
    routeIds.every(
      blockId =>
        catalog.some(
          block =>
            block.id ===
            blockId
        )
    );

  const idle =
    state.status ===
      "idle" ||
    state.status ===
      "error";

  const running =
    state.status ===
    "running";



  return (
    <Paper
      withBorder
      radius="sm"
      p="sm"
      style={{
        opacity:
          page.enabled
            ? 1
            : 0.6,
      }}
    >
      <Stack
        gap="xs"
      >
        <Group
          justify="space-between"
          wrap="nowrap"
        >
          <div
            style={{
              minWidth: 0,
              flex: 1,
            }}
          >
            <Group
              gap="xs"
              wrap="wrap"
            >
              <Text
                fw={700}
                size="sm"
                truncate
              >
                {
                  page.name
                }
              </Text>

              <Badge
                size="xs"
                variant="light"
                color={
                  movementRuntimeStatusColor(
                    state
                  )
                }
              >
                {
                  mt(
                    state.status === "running"
                      ? "movementStatusRunning"
                      : state.status === "stopping"
                        ? "movementStatusStopping"
                        : state.status === "error"
                          ? "movementStatusError"
                          : "movementStatusIdle"
                  )
                }
              </Badge>

              <MovementElapsedBadge
                page={
                  page
                }
                state={
                  state
                }
                compact
              />
            </Group>

            <Text
              size="xs"
              c="dimmed"
              truncate
            >
              {
                routeLabel(
                  page,
                  catalog
                )
              }
            </Text>
          </div>

          <Group
            gap={4}
            wrap="nowrap"
          >
            <Tooltip
              withArrow
              label={mt(page.enabled ? "movementDisableAction" : "movementEnableAction")}
            >
              <ActionIcon
                size={MOVEMENT_CARD_ACTION_SIZE}
                color={page.enabled ? "teal" : "gray"}
                variant={page.enabled ? "light" : "subtle"}
                aria-label={mt(page.enabled ? "movementDisableAction" : "movementEnableAction")}
                aria-pressed={page.enabled}
                onClick={() => {
                  const enabled = !page.enabled;
                  // Preserve the existing behavior: disabling an active
                  // movement requests a stop before saving the new setting.
                  if (!enabled && !idle) stopMovement(page.id);
                  onEnabledChange(enabled);
                }}
              >
                {page.enabled ? <IconSquareCheck size={MOVEMENT_CARD_ICON_SIZE} /> : <IconSquare size={MOVEMENT_CARD_ICON_SIZE} />}
              </ActionIcon>
            </Tooltip>
            <MovementRuntimeControls
              layout={layout}
              compact
              page={
                page
              }
              routeResolved={
                routeResolved && !issue
              }
              showStatus={
                false
              }
            />

            <Tooltip
              withArrow
              label={mt("movementEdit")}
            >
              <ActionIcon
                size={MOVEMENT_CARD_ACTION_SIZE}
                variant="light"
                color="violet"
                disabled={
                  running
                }
                onClick={
                  onSelectRoute
                }
              >
                <IconEdit
                  size={MOVEMENT_CARD_ICON_SIZE}
                />
              </ActionIcon>
            </Tooltip>

            <Tooltip
              withArrow
              label={mt("movementDelete")}
            >
              <ActionIcon
                size={MOVEMENT_CARD_ACTION_SIZE}
                variant="light"
                color="red"
                disabled={
                  running
                }
                onClick={
                  onDelete
                }
              >
                <IconTrash
                  size={MOVEMENT_CARD_ICON_SIZE}
                />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>

        <Group
          justify="space-between"
          wrap="wrap"
        >
          <Group gap="xs" align="center">
            <Text size="xs" c="dimmed">Planned (min)</Text>
            <NumberInput
              size="xs"
              w={86}
              min={0}
              max={1440}
              allowDecimal
              decimalScale={2}
              placeholder="—"
              aria-label="Planned movement duration in minutes"
              value={page.plannedDurationSeconds == null ? "" : page.plannedDurationSeconds / 60}
              onBlur={event => {
                const value = event.currentTarget.value.trim().replace(",", ".");
                const minutes = Number(value);
                if (value === "") {
                  if (page.plannedDurationSeconds != null) onPlannedDurationChange(null);
                } else if (Number.isFinite(minutes) && minutes > 0) {
                  const seconds = Math.round(minutes * 60);
                  if (seconds !== page.plannedDurationSeconds) onPlannedDurationChange(seconds);
                }
              }}
            />
            <Text size="xs" c="dimmed">Measured: {state.startedAt != null && state.stoppedAt != null && state.stoppedAt > state.startedAt
              ? `${Math.round((state.stoppedAt - state.startedAt) / 1000)} s`
              : page.startedAt != null && page.stoppedAt != null && page.stoppedAt > page.startedAt
                ? `${Math.round((page.stoppedAt - page.startedAt) / 1000)} s`
                : "—"}</Text>
          </Group>
          {
            !hasRoute && (
              <Text
                size="xs"
                c="orange"
              >
                {mt("movementRouteEndpointsMissing")}
              </Text>
            )
          }

          {
            hasRoute && issue ? <RouteIssue message={issue}/> : hasRoute &&
            !routeResolved && (
              <Text
                size="xs"
                c="red"
              >
                {mt("movementRouteMissingBlock")}
              </Text>
            )
          }

          {
            state.info && (
              <Text
                size="xs"
                c={
                  state.status ===
                    "error"
                    ? "red"
                    : state.status ===
                        "running"
                      ? "blue"
                      : "dimmed"
                }
              >
                {
                  state.info
                }
              </Text>
            )
          }

          {
            state.error && (
              <Text
                size="xs"
                c="red"
              >
                {
                  state.error
                }
              </Text>
            )
          }
        </Group>
      </Stack>
    </Paper>
  );
}

type MovementCollectionTab = "movement" | "stationRoutes" | "sequential";

const MOVEMENT_COLLECTION_TAB_KEY = "dcc-express-hub.automation.movements.activeTab";
const SHOW_NORMAL_MOVEMENT_TAB = false;

function loadMovementCollectionTab(): MovementCollectionTab {
  if (typeof window === "undefined") return "movement";
  try {
    const saved = window.localStorage.getItem(MOVEMENT_COLLECTION_TAB_KEY);
    if (saved === "movement" || saved === "stationRoutes" || saved === "sequential") return saved;
  } catch { /* Browsers may restrict local storage. */ }
  return "movement";
}

function StationVerification({ confirmation }: { confirmation: string | null }) {
  const mt = useMovementTranslation();
  const [verified, setVerified] = useState<string | null>(null);
  useEffect(() => {
    setVerified(null);
    if (!confirmation) return;
    const timer = window.setTimeout(() => setVerified(confirmation), 2000);
    return () => window.clearTimeout(timer);
  }, [confirmation]);
  return confirmation && verified === confirmation
    ? <Badge size="xs" color="green">{mt("stationVerified")}</Badge> : null;
}

export default function MovementPagesTable({
  document,
  onDocumentChange,
  onSelectRoute,
  stationRoutes,
  layout,
  locos,
  stationNames,
  onOpenStationRoutes,
  onPersistRouteTopology,
  allowCreate = true,
}: Props) {
  const [selectedTab, setSelectedTab] = useState<MovementCollectionTab>(loadMovementCollectionTab);
  const collectionTab = !SHOW_NORMAL_MOVEMENT_TAB && selectedTab === "movement" ? "sequential" : selectedTab;
  const routes = useRouteTable(layout, document.pages.length > 0 || stationRoutes.length > 0);
  const blockName = routeBlockNames(layout);
  const checkStart = useRouteStartCheck(layout);
  const stationIssues = useMemo(() => new Map(stationRoutes.map(route =>
    [route.id, stationRouteIssue(layout, route, routes, checkStart)])),
    [stationRoutes, layout, routes, checkStart]);
  const changeCollectionTab = (value: string | null) => {
    if (value !== "movement" && value !== "stationRoutes" && value !== "sequential") return;
    setSelectedTab(value);
    try { window.localStorage.setItem(MOVEMENT_COLLECTION_TAB_KEY, value); } catch { /* Storage not available. */ }
  };
  const [sequenceStates, setSequenceStates] = useState(getSequentialMovementStates);
  useEffect(() => subscribeSequentialMovementStates(() => setSequenceStates(getSequentialMovementStates())), []);
  const activeSequences = sequenceStates.filter(state =>
    state.status === "running" || state.status === "waiting" || state.status === "finishing");
  const [liveTasks, setLiveTasks] = useState(getMovementTaskStates);
  useEffect(() => subscribeMovementTaskStates(() => setLiveTasks(getMovementTaskStates())), []);
  // Count each shuttle by its parent, never by its transient child movements.
  const stationSingles = liveTasks.filter(({ pageId, state }) =>
    pageId.startsWith("quick-route-loco-") && pageId.includes("-station-") &&
    (state.status === "running" || state.status === "stopping"));
  const [deletingStationRouteId, setDeletingStationRouteId] = useState<string | null>(null);
  const deleteStationRoute = async (route: StationRouteDefinition): Promise<void> => {
    if (!onPersistRouteTopology || deletingStationRouteId) return;
    const active = activeSequences.some(state => state.stationRouteId === route.id) ||
      stationSingles.some(({ pageId }) => pageId.includes(`-station-${route.id}-`));
    if (active) {
      showNotification({ color: "orange", title: mt("movementRunningTitle"), message: mt("movementStopBeforeDelete") });
      return;
    }
    if (!window.confirm(mt("movementDeleteConfirm", { name: route.name }))) return;
    const previous = layout.stationRoutes;
    setDeletingStationRouteId(route.id);
    layout.stationRoutes = previous.filter(item => item.id !== route.id);
    try {
      await onPersistRouteTopology();
    } catch (error) {
      layout.stationRoutes = previous;
      showNotification({
        color: "red",
        title: mt("movementSaveFailed"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setDeletingStationRouteId(null);
    }
  };
  const toggleStationRoute = async (route: StationRouteDefinition): Promise<void> => {
    if (!onPersistRouteTopology || deletingStationRouteId) return;
    const previous = layout.stationRoutes;
    if (!route.enabled && (!route.locoId || assignedStationRoute(previous, route.id, route.locoId))) return;
    setDeletingStationRouteId(route.id);
    layout.stationRoutes = previous.map(item =>
      item.id === route.id ? { ...item, enabled: !route.enabled } : item
    );
    try {
      await onPersistRouteTopology();
    } catch (error) {
      layout.stationRoutes = previous;
      showNotification({
        color: "red",
        title: mt("movementSaveFailed"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setDeletingStationRouteId(null);
    }
  };
  const stationStart = useStationStarts(layout, locos, routes, collectionTab === "stationRoutes");
  const [stationPreview, setStationPreview] = useState<{ route: StationRouteDefinition; plans: StationRoutePlan[]; error: string | null } | null>(null);
  const showStationPreview = (route: StationRouteDefinition) => {
    try {
      setStationPreview({ route, plans: previewStationRoute(layout, route, 24, routes, checkStart),
        error: stationRouteIssue(layout, route, routes, checkStart) ?? null });
    } catch(error) {
      setStationPreview({route,plans:[],error:error instanceof Error ? error.message : String(error)});
    }
  };
  const mt =
    useMovementTranslation();

  const commandCenter =
    useCommandCenter();

  const [
    catalog,
    setCatalog,
  ] =
    useState<
      AutomationBlockOption[]
    >([]);

  const [
    runtimeStates,
    setRuntimeStates,
  ] =
    useState<
      Record<
        string,
        MovementEngineState
      >
    >({});

  useEffect(
    () => {
      let disposed =
        false;

      void loadAutomationBlockCatalog()
        .then(
          blocks => {
            if (
              !disposed
            ) {
              setCatalog(
                blocks
              );
            }
          }
        )
        .catch(
          () => {
            // The editor itself will surface a detailed layout load error.
          }
        );

      return () => {
        disposed =
          true;
      };
    },
    []
  );

  const movementSignature =
    document.pages
      .map(
        page =>
          page.id
      )
      .join(
        "\u001f"
      );

  useEffect(
    () => {
      const unsubscribes =
        document.pages.map(
          page =>
            subscribeMovementEngineState(
              page.id,
              state => {
                setRuntimeStates(
                  current => ({
                    ...current,
                    [page.id]:
                      state,
                  })
                );
              }
            )
        );

      setRuntimeStates(
        Object.fromEntries(
          document.pages.map(
            page => [
              page.id,
              getMovementEngineState(
                page.id
              ),
            ]
          )
        )
      );

      return () => {
        for (
          const unsubscribe of
          unsubscribes
        ) {
          unsubscribe();
        }
      };
    },
    [
      movementSignature,
    ]
  );

  const pageCount =
    document.pages.length;

  const enabledCount =
    useMemo(
      () =>
        document.pages.filter(
          page =>
            page.enabled
        ).length,
      [
        document.pages,
      ]
    );

  const stationRoutesEnabledCount =
    stationRoutes.filter(route => route.enabled).length;

  const activeCount =
    document.pages.filter(
      page => {
        const status =
          runtimeStates[
            page.id
          ]?.status ??
          "idle";

        return (
          status !==
            "idle" &&
          status !==
            "error"
        );
      }
    ).length +
    stationSingles.length + activeSequences.length;

  const stopAll =
    (): void => {
      const sent =
        stopAllMovements();

      showNotification({
        color:
          sent
            ? "yellow"
            : "red",
        title:
          mt("movementStopAll"),
        message:
          sent
            ? mt(
                "movementStoppingCount",
                {
                  count:
                    activeCount,
                }
              )
            : mt(
                "movementCommandFailed"
              ),
      });
    };

  const abortAll =
    (): void => {
      const sent =
        abortAllMovements();

      showNotification({
        color:
          "red",
        title:
          mt("movementAbortAll"),
        message:
          sent
            ? mt(
                "movementAbortedAndEstop",
                {
                  count:
                    activeCount,
                }
              )
            : mt(
                "movementCommandFailed"
              ),
      });
    };

  const toggleEmergencyStop =
    (): void => {
      if (
        !commandCenter.alive ||
        !commandCenter.powerInfo
      ) {
        showNotification({
          color:
            "red",
          title:
            mt("movementEmergencyStop"),
          message:
            mt("movementCommandCenterUnavailable"),
        });

        return;
      }

      const clearing =
        commandCenter.powerInfo
          .emergencyStop ===
        true;

      const sent =
        wsApi.emergencyStop();

      showNotification({
        color:
          sent
            ? clearing
              ? "yellow"
              : "red"
            : "red",
        title:
          clearing
            ? mt("movementClearEstop")
            : mt("movementEmergencyStop"),
        message:
          sent
            ? clearing
              ? mt("movementResumeRequested")
              : mt("movementEstopRequested")
            : mt("movementCommandFailed"),
      });
    };

  const persist =
    async (
      next:
        MovementDocument
    ): Promise<boolean> => {
      const withRuntimeTiming:
        MovementDocument = {
        ...next,
        pages:
          next.pages.map(
            page => {
              const runtime =
                getMovementEngineState(
                  page.id
                );

              if (
                runtime.startedAt ===
                null
              ) {
                return page;
              }

              return {
                ...page,
                startedAt:
                  runtime.startedAt,
                stoppedAt:
                  runtime.stoppedAt,
              };
            }
          ),
      };

      onDocumentChange(
        withRuntimeTiming
      );

      try {
        await saveAutomationMovement(
          withRuntimeTiming
        );

        return true;
      } catch (error) {
        showNotification({
          color: "red",
          title:
            mt("movementSaveFailed"),
          message:
            error instanceof Error
              ? error.message
              : String(
                  error
                ),
        });

        return false;
      }
    };

  const deletePage =
    (
      page:
        MovementPage
    ): void => {
      const runtime =
        getMovementEngineState(
          page.id
        );

      if (
        runtime.status === "running" ||
        runtime.status === "stopping"
      ) {
        showNotification({
          color: "orange",
          title:
            mt("movementRunningTitle"),
          message:
            mt("movementStopBeforeDelete"),
        });

        return;
      }

      if (
        !window.confirm(
          mt(
            "movementDeleteConfirm",
            {
              name:
                page.name,
            }
          )
        )
      ) {
        return;
      }

      const pages =
        document.pages.filter(
          current =>
            current.id !==
            page.id
        );

      void persist({
        ...document,
        pages,
        activePageId:
          document.activePageId ===
            page.id
            ? pages[0]?.id ??
              ""
            : document.activePageId,
      });
    };

  return (
    <Stack gap="sm" h="100%" style={{ minHeight: 0 }}>
      <Group
        gap="xs"
        wrap="wrap"
      >
        <Button
          size="xs"
          variant="light"
          color="yellow"
          leftSection={
            <IconPlayerStop
              size={14}
            />
          }
          disabled={
            activeCount ===
            0
          }
          onClick={
            stopAll
          }
        >
          {mt("movementStopAll")}
        </Button>

        <Button
          size="xs"
          variant="light"
          color="red"
          leftSection={
            <IconX
              size={14}
            />
          }
          disabled={
            activeCount ===
            0
          }
          onClick={
            abortAll
          }
        >
          {mt("movementAbortAll")}
        </Button>

        <Button
          size="xs"
          variant={
            commandCenter.powerInfo
              ?.emergencyStop
              ? "filled"
              : "light"
          }
          color="red"
          leftSection={
            <IconAlertTriangle
              size={14}
            />
          }
          disabled={
            !commandCenter.alive ||
            !commandCenter.powerInfo
          }
          onClick={
            toggleEmergencyStop
          }
        >
          {
            commandCenter.powerInfo
              ?.emergencyStop
              ? mt("movementClearEstop")
              : mt("movementEmergencyStop")
          }
        </Button>
      </Group>
      <Tabs value={collectionTab} onChange={changeCollectionTab} keepMounted={false}
        style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
        <Tabs.List grow>
          {SHOW_NORMAL_MOVEMENT_TAB && (
            <Tabs.Tab value="movement">{mt("automationMovementTypeNormal")} ({document.pages.filter(page => !page.id.startsWith("quick-route-loco-")).length})</Tabs.Tab>
          )}
          <Tabs.Tab value="stationRoutes">{mt("automationMovementTypeStation")} ({stationRoutes.length})</Tabs.Tab>
          <Tabs.Tab value="sequential">{mt("automationMovementTypeSequential")} ({document.sequences.length})</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="movement" pt="sm" style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
          <Stack gap="sm" h="100%" style={{ minHeight: 0 }}>
            <Group
        justify="space-between"
        align="center"
        wrap="wrap"
      >
        <Group
          gap="xs"
        >
          <IconRoute
            size={17}
          />

          <Text
            fw={700}
            size="sm"
          >
            {mt("movementSavedMovements")}
          </Text>

          <Badge
            variant="light"
            color="violet"
          >
            {
              pageCount
            }
          </Badge>

          <Badge
            variant="light"
            color={
              enabledCount >
                0
                ? "green"
                : "gray"
            }
          >
            {
              mt(
                "movementEnabledCount",
                {
                  count:
                    enabledCount,
                }
              )
            }
          </Badge>
        </Group>

        <Group
          gap="xs"
          wrap="wrap"
        >
          <Button
            size="xs"
            leftSection={
              <IconPlus
                size={14}
              />
            }
            onClick={
              () =>
                onSelectRoute(
                  null
                )
            }
            disabled={!allowCreate}
          >
            {mt("movementNew")}
          </Button>
        </Group>
      </Group>
            <Text
        size="xs"
        c="dimmed"
      >
        {mt("movementPagesHelp")}
      </Text>
            <ScrollArea style={{ flex: 1, minHeight: 0 }} type="always">
              <Stack gap="sm">
                {
            document.pages.filter(page => !page.id.startsWith("quick-route-loco-")).map(
              page => (
                <MovementCard
                  layout={layout}
                  issue={routeIssue(page.routeRef, routes, blockName, checkStart)}
                  key={
                    page.id
                  }
                  page={
                    page
                  }
                  catalog={
                    catalog
                  }
                  onSelectRoute={
                    () =>
                      onSelectRoute(
                        page.id
                      )
                  }
                  onPlannedDurationChange={seconds => {
                    void persist({
                      ...document,
                      pages: document.pages.map(current =>
                        current.id === page.id
                          ? { ...current, plannedDurationSeconds: seconds }
                          : current
                      ),
                    });
                  }}
                  onEnabledChange={
                    enabled => {
                      void persist({
                        ...document,
                        pages:
                          document.pages.map(
                            current =>
                              current.id ===
                              page.id
                                ? {
                                    ...current,
                                    enabled,
                                  }
                                : current
                          ),
                      });
                    }
                  }
                  onDelete={
                    () =>
                      deletePage(
                        page
                      )
                  }
                />
              )
            )
          }
              </Stack>
            </ScrollArea>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="stationRoutes" pt="sm" style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
          <Stack gap="sm" h="100%" style={{ minHeight: 0 }}>
            <Group justify="space-between" wrap="wrap">
              <Group gap="xs" wrap="wrap" align="center">
                <IconRoute size={17} />
                <Text fw={700} size="sm">{mt("movementSavedStationRoutes")}</Text>
                <Badge variant="light" color="violet">{stationRoutes.length}</Badge>
                <Badge variant="light" color={stationRoutesEnabledCount > 0 ? "green" : "gray"}>
                  {mt("movementEnabledCount", { count: stationRoutesEnabledCount })}
                </Badge>
              </Group>
              <Button size="xs" leftSection={<IconPlus size={14}/>}
                disabled={!allowCreate} onClick={() => onOpenStationRoutes("")}>{mt("movementNew")}</Button>
            </Group>
            <ScrollArea style={{ flex: 1, minHeight: 0 }} type="always">
              <Stack gap="sm">
                {stationRoutes.map(route => {
            const launch = stationStart(route);
            const { loco } = launch;
            const issue = stationIssues.get(route.id) ?? launch.issue;
            const locked = !route.enabled && (!loco || !!assignedStationRoute(stationRoutes, route.id, route.locoId));
            const runningTasks = stationSingles.filter(({pageId}) => pageId.includes(`-station-${route.id}-`));
            const shuttles = activeSequences.filter(state => state.stationRouteId === route.id);
            const active = runningTasks.length > 0 || shuttles.length > 0;
            const failure = sequenceStates.find(state => state.stationRouteId === route.id && state.status === "error");
            const stationName = (id: string) => stationNames.find(s => s.id === id)?.name ?? id;
            const viaLabel = (back: boolean) => stationWaypoints(route, back).map(v => {
              return stationViaLabel(v.type === "station" ? stationName(v.targetId) : blockName(Number(v.targetId)), v);
            }).join(" → ");
            const live = shuttles[0];
            const back = live ? live.stationFrom === stationName(route.toStationId) : launch.reverse;
            const leg = (reverse: boolean) => {
              const via = viaLabel(reverse);
              const from = stationName(reverse ? route.toStationId : route.fromStationId);
              const to = stationName(reverse ? route.fromStationId : route.toStationId);
              const highlight = active && reverse === back;
              return <Stack gap={0} style={{ opacity: active && !highlight ? 0.65 : 1 }}>
                <Text size="sm" truncate title={from + " → " + to} fw={highlight ? 700 : 500}
                  c={highlight ? "teal" : "inherit"}>{from} → {to}</Text>
                <Text size="xs" truncate title={via} c="dimmed">{via ? mt("stationViaLabel", { via }) : mt("stationAutoVia")}</Text>
              </Stack>;
            };
            return <Paper key={route.id} withBorder radius="sm" p="sm" style={{ opacity: route.enabled ? 1 : 0.6 }}>
              <Stack gap="xs">
                <Group justify="space-between" align="center">
                  <Group gap="xs">
                    <IconRoute size={17}/><Text fw={600}>{route.name}</Text>
                    <Badge variant="light" size="xs" color="teal">
                      {route.repeat ? mt("stationRepeatContinuously") + " · ∞" : mt("stationRoundTrip")}
                    </Badge>
                    {route.platformSelection === "random" && (
                      <Badge variant="light" size="xs" color="blue" title={mt("stationPlatformHint")}>
                        {mt("stationPlatformSelection")} · {mt("stationPlatformRandom")}
                      </Badge>
                    )}
                  </Group>
                  <Badge color={route.enabled ? "teal" : "gray"}>{mt(route.enabled ? "enabled" : "disabled")}</Badge>
                </Group>
                {loco && <Group gap="xs" wrap="nowrap">
                  <LocoImage locoId={loco.id} image={loco.image} name={loco.name} width={78} height={32}/>
                  <Text size="sm" fw={600} truncate>{loco.name} #{loco.address}</Text>
                  <StationVerification confirmation={launch.confirmation}/>
                </Group>}
                {leg(false)}
                {leg(true)}
                {!active && (route.enabled || locked) && issue && <RouteIssue message={locked ? launch.issue : issue}/>}
                {!active && !issue && launch.waiting && <Text size="xs" c="orange">{mt("stationQueue")}</Text>}
                {!active && failure?.error && <Text size="xs" c="red">#{failure.locoAddress} · {stationShuttleError(failure.error)}</Text>}
                <Group justify="flex-end">
                  <Group gap={4}>
                    <Tooltip withArrow label={mt(route.enabled ? "movementDisableAction" : "movementEnableAction")}>
                      <ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} color={route.enabled ? "teal" : "gray"}
                        variant={route.enabled ? "light" : "subtle"}
                        aria-label={mt(route.enabled ? "movementDisableAction" : "movementEnableAction")}
                        aria-pressed={route.enabled}
                        disabled={!onPersistRouteTopology || deletingStationRouteId !== null || active || locked || launch.starting}
                        onClick={() => void toggleStationRoute(route)}>
                        {route.enabled ? <IconSquareCheck size={MOVEMENT_CARD_ICON_SIZE}/> : <IconSquare size={MOVEMENT_CARD_ICON_SIZE}/>}
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={mt("movementStart")}><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} color="green" variant="light" loading={launch.starting} disabled={active || !route.enabled || !!issue || deletingStationRouteId !== null} aria-label={mt("movementStart")} onClick={() => void launch.start()}><IconPlayerPlay size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
                    {runningTasks.length > 0 && <>
                      <Tooltip label={mt("stationStopRuns")}><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} color="yellow" variant="light" aria-label={mt("stationStopRuns")} disabled={!runningTasks.some(t => t.state.status === "running")} onClick={() => runningTasks.forEach(t => stopMovement(t.pageId))}><IconPlayerStop size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
                      <Tooltip label={mt("stationAbortRuns")}><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} color="red" variant="light" aria-label={mt("stationAbortRuns")} disabled={!runningTasks.length} onClick={() => runningTasks.forEach(t => abortMovement(t.pageId))}><IconX size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
                    </>}
                    <Tooltip label={mt("preview")}><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} variant="light" aria-label={mt("preview")} onClick={() => showStationPreview(route)}><IconRoute size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
                    <Tooltip label={mt("edit")}><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} variant="light" disabled={active || launch.starting} aria-label={mt("edit")} onClick={() => onOpenStationRoutes(route.id)}><IconEdit size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>
                    {allowCreate && <Tooltip label={mt("stationClone")}><ActionIcon size={MOVEMENT_CARD_ACTION_SIZE}
                      variant="light" aria-label={mt("stationClone")} onClick={() => onOpenStationRoutes(route.id, true)}>
                      <IconCopy size={MOVEMENT_CARD_ICON_SIZE}/></ActionIcon></Tooltip>}
                    <Tooltip withArrow label={mt("movementDelete")}>
                      <ActionIcon size={MOVEMENT_CARD_ACTION_SIZE} color="red" variant="light"
                        aria-label={mt("movementDelete")}
                        disabled={!onPersistRouteTopology || active || launch.starting || deletingStationRouteId !== null}
                        loading={deletingStationRouteId === route.id}
                        onClick={() => void deleteStationRoute(route)}>
                        <IconTrash size={MOVEMENT_CARD_ICON_SIZE}/>
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Group>
                {runningTasks.length > 0 && <Text size="xs" c="green">{mt("movementStatusRunning")} · {runningTasks.map(t => `#${t.state.locoAddress ?? "?"}`).join(", ")}</Text>}
                {shuttles.map(state => <StationShuttleRun key={state.sequenceId}
                  state={state} layout={layout} blockName={blockName} movement={liveTasks.find(({ pageId, state: child }) =>
                    pageId.startsWith("sequence-step-") && child.locoAddress === state.locoAddress &&
                    (child.status === "running" || child.status === "stopping"))} />)}
              </Stack>
            </Paper>;
          })}
                {stationRoutes.length === 0 &&
                  <Text c="dimmed" ta="center" size="sm">{mt("automationNoStationRoutes")}</Text>}
              </Stack>
            </ScrollArea>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="sequential" pt="sm" style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
          <SequentialMovementsTab
            presentation="cards"
            liveTasks={liveTasks}
            layout={layout}
            movements={document}
            locos={locos}
            onMovementsChange={onDocumentChange}
            onPersistRouteTopology={onPersistRouteTopology}
            allowCreate={allowCreate}
          />
        </Tabs.Panel>
      </Tabs>
      <AppModal opened={stationPreview !== null} onClose={() => setStationPreview(null)}
        title={stationPreview ? `${mt("preview")} · ${stationPreview.route.name}` : mt("preview")}
        size="min(750px, 90vw)" draggable centered>
        <Stack gap="sm">
          <Text size="xs" c="dimmed">{mt("stationPreviewHint")}</Text>
          {stationPreview?.error && <Text c="red" size="sm">{stationPreview.error}</Text>}
          {stationPreview && !stationPreview.error && stationPreview.plans.length === 0 &&
            <Text c="orange" size="sm">{mt("stationPathMissing")}</Text>}
          <ScrollArea.Autosize mah={420}>
            <Stack gap="xs">
              {stationPreview?.plans.map((plan,i) => <Paper withBorder p="xs" key={i}>
                <Group gap="xs"><Badge variant="light" color={plan.direction === "reverse" ? "orange" : "blue"}>{mt(plan.direction)}</Badge>
                  <Text size="sm">{plan.blockNames.join(" → ")}</Text></Group>
              </Paper>)}
            </Stack>
          </ScrollArea.Autosize>
          <Group justify="flex-end"><Button variant="default" onClick={() => setStationPreview(null)}>{mt("close")}</Button></Group>
        </Stack>
      </AppModal>
    </Stack>
  );
}
