import {
  Stack,
  Tabs,
} from "@mantine/core";

import i18next from "i18next";

import {
  useState,
} from "react";

import type {
  AutomationFlowDocument,
} from "../domain/automationFlow";

import type { StationRouteDefinition } from "@/domain/layout/stationRoutes";
import type { LayoutView } from "@/models/editor/core/LayoutView";

import type {
  MovementDocument,
} from "../domain/movement";

import type {
  AutomationScriptDefinition,
} from "../services/automationApi";

import type {
  Loco,
} from "../domain/domainTypes";

import AutomationFlowsTable from "./automation/AutomationFlowsTable";
import AutomationScriptsTable from "./automation/AutomationScriptsTable";
import MovementPagesTable from "./movement/MovementPagesTable";
import TrainTrackingPanel from "./automation/TrainTrackingPanel";

type AutomationPanelTab =
  | "scripts"
  | "flows"
  | "movement"
  | "tracking";

const AUTOMATION_PANEL_TAB_STORAGE_KEY =
  "dcc-express-hub.automation.activeTab";

function loadAutomationPanelTab(): AutomationPanelTab {
  if (
    typeof window ===
      "undefined"
  ) {
    return "scripts";
  }

  const stored =
    window.localStorage.getItem(
      AUTOMATION_PANEL_TAB_STORAGE_KEY
    );

  return stored ===
      "flows" ||
    stored ===
      "movement" ||
    stored ===
      "tracking" ||
    stored ===
      "scripts"
    ? stored
    : "scripts";
}

type AutomationPanelProps = {
  locos:
    Loco[];
  scripts:
    AutomationScriptDefinition[];
  onScriptsChange: (
    scripts:
      AutomationScriptDefinition[]
  ) => void;
  flows:
    AutomationFlowDocument;
  onFlowsChange: (
    flows:
      AutomationFlowDocument
  ) => void;
  onOpenFlowEditor: (
    pageId:
      string
  ) => void;
  movements:
    MovementDocument;
  onMovementsChange: (
    movements:
      MovementDocument
  ) => void;
  onSelectMovementRoute: (
    pageId:
      string | null
  ) => void;
  stationRoutes: StationRouteDefinition[];
  layout: LayoutView;
  stationNames: Array<{ id: string; name: string }>;
  onOpenStationRoutes: (routeId: string, clone?: boolean) => void;
  onPersistRouteTopology?: (() => Promise<void>) | undefined;
  /** Tablet may operate running scripts/flows without opening their editors. */
  editorsEnabled?: boolean;
  showScriptFlowTabs?: boolean;
  allowCreate?: boolean;
};

export default function AutomationPanel({
  locos,
  scripts,
  onScriptsChange,
  flows,
  onFlowsChange,
  onOpenFlowEditor,
  movements,
  onMovementsChange,
  onSelectMovementRoute,
  stationRoutes,
  layout,
  stationNames,
  onOpenStationRoutes,
  onPersistRouteTopology,
  editorsEnabled = true,
  showScriptFlowTabs = true,
  allowCreate = true,
}: AutomationPanelProps) {
  const [
    activeTab,
    setActiveTab,
  ] =
    useState<AutomationPanelTab>(
      () => {
        const stored = loadAutomationPanelTab();
        return showScriptFlowTabs || (stored !== "scripts" && stored !== "flows") ? stored : "movement";
      }
    );

  const changeTab =
    (
      value:
        string | null
    ): void => {
      if (!showScriptFlowTabs && (value === "scripts" || value === "flows")) return;
      if (
        value !==
          "scripts" &&
        value !==
          "flows" &&
        value !==
          "movement" &&
        value !==
          "tracking"
      ) {
        return;
      }

      setActiveTab(
        value
      );

      if (
        typeof window !==
          "undefined"
      ) {
        window.localStorage.setItem(
          AUTOMATION_PANEL_TAB_STORAGE_KEY,
          value
        );
      }
    };

  return (
    <Tabs
      value={
        activeTab
      }
      onChange={
        changeTab
      }
      h="100%"
      keepMounted={
        false
      }
      className="automation-runtime-tabs"
    >
      <Stack
        gap="xs"
        h="100%"
      >
        <Tabs.List>
          <Tabs.Tab
            value="movement"
          >
            {
              i18next.t(
                "ui.automationMovementTab",
                {
                  defaultValue:
                    "Movements",
                }
              )
            }
          </Tabs.Tab>

          <Tabs.Tab
            value="tracking"
          >
            {
              i18next.t(
                "ui.automationTrackingTab",
                {
                  defaultValue:
                    "Tracking",
                }
              )
            }
          </Tabs.Tab>

          {showScriptFlowTabs && <>
          <Tabs.Tab
            value="flows"
          >
            {
              i18next.t(
                "ui.automationFlowsTab",
                {
                  defaultValue:
                    "Flows",
                }
              )
            }
          </Tabs.Tab>

          <Tabs.Tab
            value="scripts"
          >
            {
              i18next.t(
                "ui.automationScriptsTab",
                {
                  defaultValue:
                    "Scripts",
                }
              )
            }
          </Tabs.Tab>
          </>}
        </Tabs.List>

        {showScriptFlowTabs && <>
        <Tabs.Panel
          value="scripts"
          style={{
            flex: 1,
            minHeight: 0,
          }}
        >
          <AutomationScriptsTable
            scripts={
              scripts
            }
            onScriptsChange={
              onScriptsChange
            }
            editorsEnabled={editorsEnabled}
          />
        </Tabs.Panel>

        <Tabs.Panel
          value="flows"
          style={{
            flex: 1,
            minHeight: 0,
          }}
        >
          <AutomationFlowsTable
            document={
              flows
            }
            onDocumentChange={
              onFlowsChange
            }
            onOpenEditor={
              onOpenFlowEditor
            }
            editorsEnabled={editorsEnabled}
          />
        </Tabs.Panel>

        </>}
        <Tabs.Panel
          value="movement"
          style={{
            flex: 1,
            minHeight: 0,
          }}
        >
          <MovementPagesTable
            document={movements}
            onDocumentChange={onMovementsChange}
            onSelectRoute={onSelectMovementRoute}
            stationRoutes={stationRoutes}
            layout={layout}
            locos={locos}
            stationNames={stationNames}
            onOpenStationRoutes={onOpenStationRoutes}
            onPersistRouteTopology={onPersistRouteTopology}
            allowCreate={allowCreate}
          />
        </Tabs.Panel>

        <Tabs.Panel
          value="tracking"
          style={{
            flex: 1,
            minHeight: 0,
          }}
        >
          <TrainTrackingPanel
            locos={
              locos
            }
            layout={layout}
          />
        </Tabs.Panel>
      </Stack>
    </Tabs>
  );
}
