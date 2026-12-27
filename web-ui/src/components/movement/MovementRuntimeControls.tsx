import {
  useEffect,
  useState,
} from "react";

import {
  ActionIcon,
  Badge,
  Group,
  Text,
  Tooltip,
} from "@mantine/core";

import {
  showNotification,
} from "@mantine/notifications";

import {
  IconX,
  IconPlayerPlay,
  IconPlayerStop,
} from "@tabler/icons-react";

import type {
  MovementPage,
} from "../../domain/movement";

import {
  publishMovementStartRejection,
  abortMovement,
  getMovementEngineState,
  startMovement,
  stopMovement,
  subscribeMovementEngineState,
  type MovementEngineState,
} from "../../services/movementEngine";

import {
  isTrackPowerOn,
  subscribeTrackPower,
} from "../../services/trackPowerRuntime";

import {
  useMovementTranslation,
} from "./movementI18n";
import { MOVEMENT_CARD_ACTION_SIZE, MOVEMENT_CARD_ICON_SIZE } from "./movementCardActionSizing";

import type { LayoutView } from "@/models/editor/core/LayoutView";
import { currentRouteTable } from "@/services/clientRouteGraphCache";
import { routeBlockNames, routeIssue, routeStartCheck } from "@/components/routes/routeValidation";

type Props = {
  layout: LayoutView;
  page:
    MovementPage;
  compact?: boolean;
  routeResolved?: boolean;
  showStatus?: boolean;
  showInfo?: boolean;
  onStateChange?: (
    state:
      MovementEngineState
  ) => void;
};

export function movementRuntimeStatusColor(
  state:
    MovementEngineState
): string {
  if (
    state.status ===
    "running"
  ) {
    return "green";
  }

  if (
    state.status ===
    "stopping"
  ) {
    return "yellow";
  }

  if (
    state.status ===
      "error" ||
    state.error
  ) {
    return "red";
  }

  return "gray";
}

export function useTrackPowerOn(): boolean {
  const [
    powerOn,
    setPowerOn,
  ] =
    useState(
      () =>
        isTrackPowerOn()
    );

  useEffect(
    () =>
      subscribeTrackPower(
        setPowerOn
      ),
    []
  );

  return powerOn;
}

export function useMovementRuntimeState(
  pageId: string
): MovementEngineState {
  const [
    state,
    setState,
  ] =
    useState<MovementEngineState>(
      () =>
        getMovementEngineState(
          pageId
        )
    );

  useEffect(
    () =>
      subscribeMovementEngineState(
        pageId,
        setState
      ),
    [
      pageId,
    ]
  );

  return state;
}

export default function MovementRuntimeControls({
  layout,
  page,
  compact = false,
  routeResolved = true,
  showStatus = true,
  showInfo = false,
  onStateChange,
}: Props) {
  const mt =
    useMovementTranslation();

  const state =
    useMovementRuntimeState(
      page.id
    );

  const trackPowerOn =
    useTrackPowerOn();

  useEffect(
    () => {
      onStateChange?.(
        state
      );
    },
    [
      onStateChange,
      state,
    ]
  );

  const idle =
    state.status ===
      "idle" ||
    state.status ===
      "error";

  const notifyTrackPowerOff =
    (): void => {
      publishMovementStartRejection(page, mt("movementTrackPowerOff") + "\n" + mt("movementTurnPowerOnBeforeStart"));
    };

  const run =
    async (): Promise<void> => {
      if (
        !trackPowerOn
      ) {
        notifyTrackPowerOff();

        return;
      }

      try {
        const issue = routeIssue(page.routeRef, currentRouteTable(layout), routeBlockNames(layout), routeStartCheck(layout));
        if (issue) throw new Error(issue);
        await startMovement(
          page
        );

        showNotification({
          color: "green",
          title:
            mt("movementCompleted"),
          message:
            page.name,
        });
      } catch (error) {
        publishMovementStartRejection(page, error instanceof Error ? error.message : String(error));
      }
    };

  const iconSize =
    compact
      ? MOVEMENT_CARD_ICON_SIZE
      : 15;

  const buttonSize =
    compact
      ? MOVEMENT_CARD_ACTION_SIZE
      : "sm";

  return (
    <Group
      gap={4}
      wrap="nowrap"
      className={
        compact
          ? "movement-runtime-controls is-compact"
          : "movement-runtime-controls"
      }
    >
      {
        showStatus && (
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
        )
      }

      <Tooltip
        withArrow
        label={
          trackPowerOn
            ? mt("movementStart")
            : mt("movementTrackPowerOff")
        }
      >
        <span
          style={{
            display:
              "inline-flex",
          }}
          onPointerDown={
            event => {
              if (
                !trackPowerOn
              ) {
                event.stopPropagation();
                notifyTrackPowerOff();
              }
            }
          }
        >
          <ActionIcon
            size={
              buttonSize
            }
            variant="light"
            color="green"
            disabled={
              !idle ||
              !page.enabled ||
              !routeResolved ||
              !trackPowerOn
            }
            onClick={
              event => {
                event.stopPropagation();

                void run();
              }
            }
          >
            <IconPlayerPlay
              size={
                iconSize
              }
            />
          </ActionIcon>
        </span>
      </Tooltip>

      <Tooltip
        withArrow
        label={mt("movementStop")}
      >
        <ActionIcon
          size={
            buttonSize
          }
          variant="light"
          color="yellow"
          disabled={
            idle
          }
          onClick={
            event => {
              event.stopPropagation();

              stopMovement(
                page.id
              );
            }
          }
        >
          <IconPlayerStop
            size={
              iconSize
            }
          />
        </ActionIcon>
      </Tooltip>

      <Tooltip
        withArrow
        label={mt("movementAbortEstop")}
      >
        <ActionIcon
          size={
            buttonSize
          }
          variant="light"
          color="red"
          disabled={
            idle
          }
          onClick={
            event => {
              event.stopPropagation();

              abortMovement(
                page.id
              );
            }
          }
        >
          <IconX
            size={
              iconSize
            }
          />
        </ActionIcon>
      </Tooltip>

      {
        showInfo &&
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
            truncate
            className="movement-runtime-info"
          >
            {
              state.info
            }
          </Text>
        )
      }
    </Group>
  );
}
