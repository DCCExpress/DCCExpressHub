import {
  Group,
  Text,
  UnstyledButton,
} from "@mantine/core";

import type {
  MovementPage,
} from "../../domain/movement";

import type {
  AutomationBlockOption,
} from "../../services/automationBlockCatalog";

import MovementElapsedBadge from "./MovementElapsedBadge";
import {
  movementText,
  useMovementTranslation,
} from "./movementI18n";

import MovementRuntimeControls, {
  useMovementRuntimeState,
} from "./MovementRuntimeControls";

import type { LayoutView } from "@/models/editor/core/LayoutView";
import { RouteIssue } from "@/components/routes/RouteIssue";

type Props = {
  layout: LayoutView;
  issue: string | undefined;
  page:
    MovementPage;
  catalog:
    AutomationBlockOption[];
  active: boolean;
  onSelect: () => void;
};

function routeLabel(
  page:
    MovementPage,
  catalog:
    AutomationBlockOption[]
): string {
  const ids =
    page.routeRef
      ? [
          page.routeRef.fromBlockId,
          ...page.routeRef.viaBlockIds,
          page.routeRef.toBlockId,
        ]
      : [];

  if (
    ids.length ===
    0
  ) {
    return movementText("movementNoRoute");
  }

  return ids
    .map(
      id =>
        catalog.find(
          block =>
            block.id ===
            id
        )?.name ||
        `#${id}`
    )
    .join(
      " → "
    );
}

export default function MovementSidebarCard({
  layout,
  issue,
  page,
  catalog,
  active,
  onSelect,
}: Props) {
  useMovementTranslation();

  const state =
    useMovementRuntimeState(
      page.id
    );

  const routeIds =
    page.routeRef
      ? [
          page.routeRef.fromBlockId,
          ...page.routeRef.viaBlockIds,
          page.routeRef.toBlockId,
        ]
      : [];

  const routeResolved =
    page.routeRef !==
      null &&
    routeIds.every(
      blockId =>
        catalog.some(
          block =>
            block.id ===
            blockId
        )
    );

  return (
    <div
      className={
        "movement-page-list-card" +
        (
          active
            ? " is-active"
            : ""
        )
    }
  >
      <UnstyledButton
        className="movement-page-list-select"
        onClick={
          onSelect
        }
      >
        <Group
          justify="space-between"
          gap={6}
          wrap="nowrap"
        >
          <Text
            size="sm"
            fw={600}
            truncate
          >
            {
              page.name
            }
          </Text>

          <span
            className={
              page.enabled
                ? "movement-enabled-dot"
                : "movement-disabled-dot"
            }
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
        <RouteIssue message={issue} />
      </UnstyledButton>

      <div
        className="movement-page-list-runtime"
      >
        <MovementRuntimeControls
          layout={layout}
          page={
            page
          }
          compact
          routeResolved={
            routeResolved && !issue
          }
          showStatus
        />


        <MovementElapsedBadge
          page={
            page
          }
          state={
            state
          }
          compact
        />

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
              truncate
              title={
                state.info
              }
            >
              {
                state.info
              }
            </Text>
          )
        }
      </div>
    </div>
  );
}
