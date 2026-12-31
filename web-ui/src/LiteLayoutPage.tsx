import {readSelectedGame,persistSelectedGame,type SelectedGame} from "@domain/gameSelection";
import { TrackTurnoutDoubleSingleElement } from "./models/editor/elements/TrackTurnoutDoubleSingleElement";
import WagonDialog from "./components/WagonDialog";
import { useTranslation } from "react-i18next";
import i18next from "i18next";
import { openAuxiliaryWindow } from "@/services/auxiliaryWindows";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Switch,
  Divider,
  Group,
  Modal,
  NumberInput,
  ScrollArea,
  SimpleGrid,
  Stack,
  Tabs,
  Tooltip,
  Text,
  Title,
} from "@mantine/core";
import {
  IconArrowLeft,
  IconAlertTriangle,
  IconChevronLeft,
  IconChevronRight,
  IconDeviceFloppy,
  IconDownload,
  IconEdit,
  IconFocusCentered,
  IconHelpCircle,
  IconLayoutSidebar,
  IconLayoutSidebarRight,
  IconPlus,
  IconPointer,
  IconPower,
  IconRefresh,
  IconSettings,
  IconShieldCheck,
  IconTrafficLights,
  IconTrain,
  IconTrash,
  IconUserShield,
  IconUpload,
  IconSeparator,
  IconBook,
  IconGripHorizontal,
  IconBug,
  IconLockOpen,
  IconListCheck,
  IconClipboardList,
  IconRoute,
  IconVolume,
  IconServerCog,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { showNotification } from "@mantine/notifications";

import type { DccExStatusPayload, Loco } from "@domain/types";
import { ELEMENT_TYPES, type ElementType } from "@domain/layout/elementTypes";
import { getElementTypeName } from "@domain/layout/elementTypeNames";
import TrackCanvas from "@/components/TrackCanvas";
import FullscreenLoader from "@/components/FullscreenLoader";
import AppModal from "@/components/common/AppModal";
import SignalLogicDialog from "@/components/SignalLogicDialog";
import IntegrityCheckDialog from "@/components/IntegrityCheckDialog";
import SystemInfoPanel from "@/components/SystemInfoPanel";
import SafetyEmergencyStopDialog from "@/components/SafetyEmergencyStopDialog";
import VisibilitySettings from "@/components/VisibilitySettings";
import EditorShortcutsHelp from "@/layout/property-panel/EditorShortcutsHelp";
import { useCommandCenter } from "@/context/CommandCenterContext";
import { useLayoutPageShortcuts } from "@/hooks/layout/useLayoutPageShortcuts";
import IndustryCargoSelectPropertyEditor from "@/layout/property-panel/IndustryCargoSelectPropertyEditor";
import IndustryBlockSelectPropertyEditor from "@/layout/property-panel/IndustryBlockSelectPropertyEditor";
import BasicPropertyEditor from "@/layout/property-panel/BasicPropertyEditor";
import BlockTypeSelectPropertyEditor from "@/layout/property-panel/BlockTypeSelectPropertyEditor";
import StationSelectPropertyEditor from "@/layout/property-panel/StationSelectPropertyEditor";
import PrecisionStopEditor from "@/layout/property-panel/PrecisionStopEditor";
import BlockEventConfigPropertyEditor from "@/layout/property-panel/BlockEventConfigPropertyEditor";
import SignalAspectPropertyEditor from "@/layout/property-panel/SignalAspectPropertyEditor";
import TurnoutBitPropertyEditor from "@/layout/property-panel/TurnoutBitPropertyEditor";
import RouteTurnoutSelectionPropertyEditor from "@/layout/property-panel/RouteTurnoutSelectionPropertyEditor";
import LocoPanel from "@/layout/LocoPanel";
import LayoutStatusBar from "@/components/LayoutStatusBar";
import AutomationPanel from "@/components/AutomationPanel";
import MovementTaskManager from "@/components/movement/MovementTaskManager";
import { AutomationButtons } from "@/components/movement/AutomationButtons";
import { AutomationButtonSettings } from "@/components/movement/AutomationButtonSettings";
import { AutomationButtonElement } from "@/models/editor/elements/AutomationButtonElement";
import TimetableDialog from "@/components/TimetableDialog";
import TimetablePanel from "@/components/TimetablePanel";
import { RouteRevision } from "@/components/routes/RouteIssue";
import { savedRouteErrors } from "@/components/routes/routeValidation";
import { layoutAddressWarnings } from "@/services/layoutIntegrity";
import RoutesDialog from "@/components/RoutesDialog";
import SelectMovementRouteDialog from "@/components/routes/SelectMovementRouteDialog";
import StationRouteEditorDialog from "@/components/routes/StationRouteEditorDialog";
import { restorePersistedTopologyMetadata } from "@/services/layoutTopologyPersistence";
import {
  attachClientRouteTopologyToLayoutJson,
  ensureClientRouteGraph,
  hydrateClientRouteGraphCache,
} from "@/services/clientRouteGraphCache";
import type { BaseElement } from "./models/editor/core/BaseElement";
import { TrackElement } from "./models/editor/core/TrackElement";
import { isTurnoutElement, LayoutView } from "@/models/editor/core/LayoutView";
import { TrackCornerElement } from "./models/editor/elements/TrackCornerElement";
import { TrackCrossingElement } from "./models/editor/elements/TrackCrossingElement";
import { TrackCurveElement } from "./models/editor/elements/TrackCurveElement";
import { TrackEndElement } from "./models/editor/elements/TrackEndElement";
import { TrackLevelCrossingElement } from "./models/editor/elements/TrackLevelCrossingElement";
import { EmergencyButtonElement } from "./models/editor/elements/EmergencyButtonElement";
import { AudioButtonElement } from "./models/editor/elements/AudioButtonElement";
import { BlockElement } from "./models/editor/elements/BlockElement";
import { ButtonElement } from "./models/editor/elements/ButtonElement";
import { TrackSensorElement } from "./models/editor/elements/TrackSensorElement";
import { TrackSignalElement } from "./models/editor/elements/TrackSignalElement";
import type { IEditableProperty } from "@/models/editor/elements/PropertyDescriptor";
import { TrackBridgeElement } from "./models/editor/elements/TrackBridgeElement";
import { TrackStraightElement } from "./models/editor/elements/TrackStraightElement";
import { TrackDirectionElement } from "./models/editor/elements/TrackDirectionElement";
import TrackTurnoutDoubleElement from "./models/editor/elements/TrackTurnoutDoubleElement";
import { TrackTurnoutLeftElement } from "./models/editor/elements/TrackTurnoutLeftElement";
import { TrackTurnoutRightElement } from "./models/editor/elements/TrackTurnoutRightElement";
import { TrackTurnoutTwoWayElement } from "./models/editor/elements/TrackTurnoutTwoWayElement";
import { TrackTurnoutThreeWayElement } from "./models/editor/elements/TrackTurnoutThreeWayElement";
import { ClockElement } from "./models/editor/elements/ClockElement";
import { LabelElement } from "./models/editor/elements/LabelElement";
import { IconDeviceGamepad2 } from "@tabler/icons-react";
import LayoutScreenshotMenu from "@/components/LayoutScreenshotMenu";
import { GamePanel, GamePicker, gamesTitle, useShunting } from "@/components/GamePanel";
import { backupAccept } from "./domain/backupFile";
import EconomyPanel from "@/components/CityPanel";
import { cityText, profiles, cargos, cargoLabel, type BlockTransfer } from "@domain/cityEconomy";
import { IndustryElement } from "./models/editor/elements/IndustryElement";
import { IconPlant2, IconGasStation, IconPackage, IconWorld } from "@tabler/icons-react";
import { TreeElement } from "./models/editor/elements/TreeElement";
import { BushElement } from "./models/editor/elements/BushElement";
import { LampElement } from "./models/editor/elements/LampElement";
import { StationBuildingElement } from "./models/editor/elements/StationBuildingElement";
import { SwitchmanHutElement } from "./models/editor/elements/SwitchmanHutElement";
import { GardenHouseElement } from "./models/editor/elements/GardenHouseElement";
import { RouteButtonElement } from "./models/editor/elements/RouteButtonElement";
import ElementPreview from "@/models/editor/rendering/ElementPreviewRenderer";
import type { EditorTool } from "@/models/editor/types/EditorTypes";
import { wsApi } from "@/services/wsApi";
import { wsClient, type WsConnectionStatus } from "@/services/wsClient";
import {
  abortAllClientScriptExecutions,
  getActiveClientScriptExecutions,
} from "@/services/clientScriptRunner";
import {
  isBroadcastAudioEnabled,
  setBroadcastAudioEnabled,
  subscribeBroadcastAudioEnabled,
} from "@/services/broadcastAudioRuntime";
import {
  getSwitchManModeState,
  setSwitchManModeEnabled,
  subscribeSwitchManModeState,
  type SwitchManModeState,
} from "@/services/switchManModeRuntime";

import {
  installTrainTrackingRuntime,
} from "@/services/trainTrackingRuntime";
import {
  createAutomationId,
  loadAutomationPayload,
  type TimetableEntryDefinition,
  saveAutomationMovement,
  normalizeAutomationScripts,
  saveAutomationScripts,
  type AutomationScriptDefinition,
} from "@/services/automationApi";
import type {
  AutomationFlowDocument,
} from "@/domain/automationFlow";
import {
  createEmptyMovementDocument,
  type MovementDocument,
} from "@/domain/movement";
import {
  exportFullBackup,
  importFullBackup,
} from "@/services/backupService";
import "@/styles/propertypanel.css";
import EmbeddedCommandCenterConfigDialog from "@/components/EmbeddedCommandCenterConfigDialog";
import { getCommandCenterInfo } from "@/api/commandCenterInfo";
type LiteLayoutPageProps = {
  version: string;
  locos: Loco[];
  automationFlow:
    AutomationFlowDocument;
  onAutomationFlowChange: (
    document:
      AutomationFlowDocument
  ) => void;
  onBack: () => void;
  onOpenLocoEditor: (id?: string) => void;
  tabletMode?: boolean;
};

type PickerItem = {
  type: ElementType;
  label: string;
  preview: BaseElement;
};

type LayoutWithLegacyAutomation = {
  automationScript?: string;
  automationScripts?: AutomationScriptDefinition[];
  layers?: Array<{
    elements?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
};

function WagonIcon() {
  return (
    <svg aria-hidden="true" width="20" height="16" viewBox="0 0 20 16" fill="none"
      stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 10.5V4.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6M.8 10.5h18.4" />
      <path d="M5 6.5h1.5m2.75 0h1.5m2.75 0H15" strokeWidth="2.4" />
      <circle cx="5" cy="12.5" r="1.7" />
      <circle cx="15" cy="12.5" r="1.7" />
    </svg>
  );
}

function prepareLayoutForLoad(raw: unknown): {
  layoutData: unknown;
  legacyAutomationScripts: AutomationScriptDefinition[];
} {
  const source =
    raw && typeof raw === "object"
      ? structuredClone(raw) as LayoutWithLegacyAutomation
      : {} as LayoutWithLegacyAutomation;

  let legacyAutomationScripts = normalizeAutomationScripts(source.automationScripts);

  if (
    legacyAutomationScripts.length === 0 &&
    typeof source.automationScript === "string" &&
    source.automationScript.trim()
  ) {
    legacyAutomationScripts = [
      {
        id: createAutomationId(),
        name: "Layout automation",
        script: source.automationScript,
      },
    ];
  }

  const legacyButtonScripts: AutomationScriptDefinition[] = [];

  if (Array.isArray(source.layers)) {
    for (const layer of source.layers) {
      if (!Array.isArray(layer.elements)) continue;

      layer.elements = layer.elements.filter((element, index) => {
        if (element.type !== ELEMENT_TYPES.BUTTON_SCRIPT) {
          return true;
        }

        const script = typeof element.script === "string" ? element.script.trim() : "";

        if (script) {
          const name =
            typeof element.name === "string" && element.name.trim()
              ? element.name.trim()
              : `Script Button ${index + 1}`;

          legacyButtonScripts.push({
            id: createAutomationId(),
            name,
            script,
          });
        }

        return false;
      });
    }
  }

  if (legacyAutomationScripts.length === 0 && legacyButtonScripts.length > 0) {
    legacyAutomationScripts = legacyButtonScripts;
  }

  delete source.automationScript;
  delete source.automationScripts;

  return {
    layoutData: source,
    legacyAutomationScripts,
  };
}

function serializeLayoutOnly(layout: LayoutView): string {
  const plainLayout = JSON.parse(JSON.stringify(layout)) as Record<string, unknown>;

  delete plainLayout.automationScript;
  delete plainLayout.automationScripts;

  /*
   * Save/export the authoritative client-generated route topology only when
   * its fingerprint and revisions match the current layout.
   */
  attachClientRouteTopologyToLayoutJson(
    layout,
    plainLayout
  );

  return JSON.stringify(plainLayout);
}

function createClockPreview(): ClockElement {
  const clock = new ClockElement(0, 0);
  clock.scale = 0.35;
  return clock;
}

function createSignalPreview(): TrackSignalElement {
  return new TrackSignalElement(0, 0);
}

function createStationBuildingPreview(): StationBuildingElement {
  const building = new StationBuildingElement(0, 0);
  building.size = 1;
  return building;
}

function createSwitchmanHutPreview(): SwitchmanHutElement {
  const building = new SwitchmanHutElement(0, 0);
  building.size = 1;
  return building;
}

function createGardenHousePreview(): GardenHouseElement {
  const building = new GardenHouseElement(0, 0);
  building.gardenWidth = 2;
  building.gardenHeight = 2;
  return building;
}

async function readHttpErrorMessage(
  response: Response,
  fallback: string
): Promise<string> {
  const fallbackWithStatus =
    `${fallback} (HTTP ${response.status})`;

  try {
    const body =
      (await response.text()).trim();

    if (!body) {
      return fallbackWithStatus;
    }

    try {
      const parsed =
        JSON.parse(body) as {
          message?: unknown;
        };

      if (
        typeof parsed.message === "string" &&
        parsed.message.trim()
      ) {
        return parsed.message.trim();
      }
    } catch {
      // Plain-text backend response; show it as-is.
    }

    return body;
  } catch {
    return fallbackWithStatus;
  }
}

const RAILWAY_PICKER_ITEMS: PickerItem[] = [
  { type: ELEMENT_TYPES.TRACK_DIRECTION, get label() { return i18next.t("ui.direction"); }, preview: new TrackDirectionElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_STRAIGHT, get label() { return i18next.t("ui.straight"); }, preview: new TrackStraightElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_END, get label() { return i18next.t("ui.trackEnd"); }, preview: new TrackEndElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_CORNER, get label() { return i18next.t("ui.corner"); }, preview: new TrackCornerElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_CURVE, get label() { return i18next.t("ui.curve"); }, preview: new TrackCurveElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_CROSSING, get label() { return i18next.t("ui.crossing"); }, preview: new TrackCrossingElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_LEVEL_CROSSING, get label() { return i18next.t("ui.levelCrossing"); }, preview: new TrackLevelCrossingElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_TURNOUT_LEFT, get label() { return i18next.t("ui.leftTurnout"); }, preview: new TrackTurnoutLeftElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_TURNOUT_RIGHT, get label() { return i18next.t("ui.rightTurnout"); }, preview: new TrackTurnoutRightElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_TURNOUT_TWO_WAY, get label() { return i18next.t("ui.yTurnout"); }, preview: new TrackTurnoutTwoWayElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_TURNOUT_THREE_WAY, get label() { return i18next.t("ui.wThreeWayTurnout"); }, preview: new TrackTurnoutThreeWayElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_BRIDGE, label: "Bridge", preview: new TrackBridgeElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE, get label() { return i18next.t("ui.doubleTurnout2"); }, preview: new TrackTurnoutDoubleElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_TURNOUT_DOUBLE_SINGLE, label: "Double Turnout (Single Drive)", preview: new TrackTurnoutDoubleSingleElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_SENSOR, get label() { return i18next.t("ui.sensor2"); }, preview: new TrackSensorElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_BLOCK, get label() { return i18next.t("ui.block2"); }, preview: new BlockElement(0, 0) },
  { type: ELEMENT_TYPES.TRACK_SIGNAL, get label() { return i18next.t("ui.signal2"); }, preview: createSignalPreview() },
  { type: ELEMENT_TYPES.BUTTON, get label() { return i18next.t("ui.outputButton"); }, preview: new ButtonElement(0, 0) },
  { type: ELEMENT_TYPES.BUTTON_ROUTE, get label() { return i18next.t("ui.route"); }, preview: new RouteButtonElement(0, 0) },
  { type: ELEMENT_TYPES.BUTTON_AUDIO, get label() { return i18next.t("ui.audioButton"); }, preview: new AudioButtonElement(0, 0) },
  { type: ELEMENT_TYPES.CLOCK, get label() { return i18next.t("fastClock.title"); }, preview: createClockPreview() },
  { type: ELEMENT_TYPES.LABEL, get label() { return i18next.t("ui.label"); }, preview: new LabelElement(0, 0) },
  { type: ELEMENT_TYPES.BUTTON_EMERGENCY, label: "Emergency Stop", preview: new EmergencyButtonElement(0, 0) },
  { type: ELEMENT_TYPES.BUTTON_AUTOMATION, get label() { return i18next.t("ui.locoAutomatic"); }, preview: new AutomationButtonElement(0, 0) },
];

const DECORATION_PICKER_ITEMS: PickerItem[] = [
  {
    type: ELEMENT_TYPES.TREE,
    get label() { return i18next.t("ui.tree"); },
    preview: new TreeElement(0, 0),
  },
  {
    type: ELEMENT_TYPES.BUSH,
    get label() { return i18next.t("ui.bush"); },
    preview: new BushElement(0, 0),
  },
  {
    type: ELEMENT_TYPES.LAMP,
    get label() { return i18next.t("ui.lamp"); },
    preview: new LampElement(0, 0),
  },
  {
    type: ELEMENT_TYPES.STATION_BUILDING,
    get label() { return i18next.t("ui.stationBuilding"); },
    preview: createStationBuildingPreview(),
  },
  {
    type: ELEMENT_TYPES.SWITCHMAN_HUT,
    get label() { return i18next.t("ui.switchmanHut"); },
    preview: createSwitchmanHutPreview(),
  },
  {
    type: ELEMENT_TYPES.GARDEN_HOUSE,
    get label() { return i18next.t("ui.gardenHouse"); },
    preview: createGardenHousePreview(),
  },
];

const SHOW_SCREENSHOT_MENU = false;
const LOCO_WIDTH_KEY = "dcc-express-lite.layout.locoPanelWidth";
const PROPERTY_WIDTH_KEY = "dcc-express-lite.layout.propertyPanelWidth";
const LOCO_COLLAPSED_KEY = "dcc-express-lite.layout.locoPanelCollapsed";
const PROPERTY_COLLAPSED_KEY = "dcc-express-lite.layout.propertyPanelCollapsed";
const RIGHT_PANEL_MODE_KEY = "dcc-express-lite.layout.rightPanelMode";
const RUNTIME_TAB_SESSION_KEY = "dcc-express-lite.layout.runtimeTab";
const tabletStorageKey = (key: string) => `${key}.tablet`;
const RIGHT_LOCO_STORAGE_KEY = "dcc-express-lite.loco-panel.right.selected-loco-id";
const LAYOUT_ELEMENT_PICKER_TAB_KEY = "dcc-express-lite.layout.elementPickerTab";

type LayoutElementPickerTab = "railway" | "decorations" | "industries";
type RightPanelMode = "property" | "loco";
type RuntimeTab = "tasks" | "automation" | "economy" | "settings" | "log";

type SwitchManLockSnapshotItem = {
  address?: unknown;
  ownerId?: unknown;
};

function switchManLockColor(ownerId: string, ownOwnerId: string): "red" | "yellow" | "white" {
  if (ownerId === ownOwnerId) return "white";
  // Known automated owners. Unrecognized owners remain other-owner yellow.
  if (ownerId.startsWith("movement:") || ownerId.startsWith("dispatcher:") ||
      ownerId.startsWith("timetable:") || ownerId.startsWith("script:") ||
      ownerId.startsWith("flow:")) return "red";
  return "yellow";
}

function switchManTurnoutAddresses(element: BaseElement): number[] {
  if (isTurnoutElement(element)) {
    return Number.isInteger(element.turnoutAddress) && element.turnoutAddress > 0
      ? [element.turnoutAddress]
      : [];
  }

  if (
    element instanceof TrackTurnoutDoubleElement ||
    element instanceof TrackTurnoutThreeWayElement
  ) {
    return [element.turnout1Address, element.turnout2Address]
      .filter(address => Number.isInteger(address) && address > 0);
  }

  return [];
}

function applySwitchManLocksToLayout(
  layout: LayoutView,
  rawLocks: unknown
): boolean {
  const ownOwnerId = getSwitchManModeState().ownerId;
  const lockColors = new Map<number, "red" | "yellow" | "white">();

  if (Array.isArray(rawLocks)) {
    for (const rawLock of rawLocks) {
      const lock = rawLock as SwitchManLockSnapshotItem | null;
      const address = Number(lock?.address);
      if (Number.isInteger(address) && address >= 1 && address <= 32767) {
        lockColors.set(address, switchManLockColor(
          typeof lock?.ownerId === "string" ? lock.ownerId : "", ownOwnerId));
      }
    }
  }

  let changed = false;
  for (const element of layout.getAllElements()) {
    const addresses = switchManTurnoutAddresses(element);
    if (addresses.length === 0) continue;

    const colors = addresses.map(address => lockColors.get(address)).filter(
      (color): color is "red" | "yellow" | "white" => color !== undefined);
    const nextLocked = colors.length > 0;
    // Automatic authority wins on a multi-motor turnout.
    const nextColor = colors.includes("red") ? "red"
      : colors.includes("yellow") ? "yellow" : colors.includes("white") ? "white" : "red";
    if (element.locked !== nextLocked || element.lockIndicatorColor !== nextColor) {
      element.locked = nextLocked;
      element.lockIndicatorColor = nextColor;
      changed = true;
    }
  }

  return changed;
}

function readStoredNumber(key: string, fallback: number): number {
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) && value >= 240 && value <= 640 ? value : fallback;
}

function readStoredBoolean(key: string): boolean {
  return localStorage.getItem(key) === "true";
}

function readStoredRightPanelMode(): RightPanelMode {
  return localStorage.getItem(RIGHT_PANEL_MODE_KEY) === "loco" ? "loco" : "property";
}

function readStoredRuntimeTab(tabletMode = false): RuntimeTab | "timetable" {
  const key = tabletMode ? tabletStorageKey(RUNTIME_TAB_SESSION_KEY) : RUNTIME_TAB_SESSION_KEY;
  let value: string | null = null;
  try {
    value = window.localStorage.getItem(key)
      ?? window.sessionStorage.getItem(key);
  } catch {
    // Storage may be disabled; the UI still works with its default tab.
  }
  // Keep the saved Info tab selection when upgrading to Settings.
  if (value === "info") return "settings";
  return value === "tasks" || value === "economy" || value === "automation" ||
    value === "timetable" || value === "settings" || value === "log"
    ? value : tabletMode ? "tasks" : "automation";
}

function persistRuntimeTab(tab: RuntimeTab, tabletMode = false): void {
  const key = tabletMode ? tabletStorageKey(RUNTIME_TAB_SESSION_KEY) : RUNTIME_TAB_SESSION_KEY;
  try {
    window.localStorage.setItem(key, tab);
    window.sessionStorage.setItem(key, tab);
  } catch {
    // Keep the current in-memory choice if storage is unavailable.
  }
}

function readStoredLayoutElementPickerTab(): LayoutElementPickerTab {
  const value = localStorage.getItem(LAYOUT_ELEMENT_PICKER_TAB_KEY);
  return value === "decorations" || value === "industries" ? value : "railway";
}

function updateProperty(element: BaseElement, property: IEditableProperty, rawValue: unknown): void {
  if (property.type === "number") {
    const numberValue = typeof rawValue === "number" ? rawValue : Number(rawValue);
    if (!Number.isNaN(numberValue) && (!property.validate || property.validate(numberValue))) {
      (element as unknown as Record<string, unknown>)[property.key] = numberValue;
    }
    return;
  }

  if (property.type === "boolean" || property.type === "checkbox") {
    (element as unknown as Record<string, unknown>)[property.key] = Boolean(rawValue);
    return;
  }

  (element as unknown as Record<string, unknown>)[property.key] = rawValue;
}

function LitePropertyPanel({
  movements,
  locos, precision,
  selectedElement,
  layout,
  setLayout,
  onBeforeLayoutChange,
  onLayoutEdited,
  turnoutSelectionMode,
  setTurnoutSelectionMode,
  setBusy,
  invalidate,
  selectionRevision,
}: {
  selectedElement: BaseElement | null;
  movements: MovementDocument;
  locos: Loco[];
  precision: boolean;
  layout: LayoutView;
  setLayout: React.Dispatch<React.SetStateAction<LayoutView>>;
  onBeforeLayoutChange: () => void;
  onLayoutEdited: () => void;
  turnoutSelectionMode: boolean;
  setTurnoutSelectionMode: (on: boolean) => void;
  setBusy: (busy: boolean, text?: string) => void;
  invalidate: () => void;
  selectionRevision: number;
}) {
  const { t } = useTranslation();

  const [
    routeSelectOpened,
    setRouteSelectOpened,
  ] = useState(false);

  const properties = useMemo(
    () => selectedElement?.getEditableProperties() ?? [],
    [selectedElement, i18next.resolvedLanguage],
  );

  const selectedElements = useMemo(
    () =>
      layout
        .getAllElements()
        .filter(element => element.selected),
    [
      layout,
      selectedElement,
      selectionRevision,
    ]
  );

  const bulkOccupancyTracks =
    selectedElement === null &&
    selectedElements.length > 1 &&
    selectedElements.every(
      (
        element
      ): element is TrackElement =>
        element instanceof TrackElement &&
        element.hasOccupancySensor
    )
      ? selectedElements
      : [];

  const bulkOccupancyMixed =
    bulkOccupancyTracks.length > 1 &&
    new Set(
      bulkOccupancyTracks.map(
        element =>
          element.address
      )
    ).size > 1;

  const bulkOccupancySelectionKey =
    bulkOccupancyTracks
      .map(
        element =>
          `${element.id}:${element.address}`
      )
      .join("|");

  const [
    bulkOccupancyInput,
    setBulkOccupancyInput,
  ] = useState<
    string |
    number
  >("");

  useEffect(
    () => {
      if (
        bulkOccupancyTracks.length <= 1
      ) {
        setBulkOccupancyInput(
          ""
        );
        return;
      }

      setBulkOccupancyInput(
        bulkOccupancyMixed
          ? ""
          : bulkOccupancyTracks[0]!.address
      );
    },
    [
      bulkOccupancySelectionKey,
      bulkOccupancyMixed,
    ]
  );

  if (!selectedElement) {
    if (
      bulkOccupancyTracks.length > 1
    ) {
      return (
        <ScrollArea h="100%">
          <Stack gap="xs">
            <Text
              fw={800}
            >
              {i18next.t(
                "ui.trackElements"
              )}{" "}
              ·{" "}
              {
                bulkOccupancyTracks.length
              }
            </Text>

            <Card
              withBorder
              p="xs"
            >
              <NumberInput
                label={
                  i18next.t(
                    "ui.sensorAddress"
                  )
                }
                min={0}
                value={
                  bulkOccupancyInput
                }
                onChange={
                  nextValue => {
                    setBulkOccupancyInput(
                      nextValue
                    );

                    if (
                      nextValue ===
                        ""
                    ) {
                      return;
                    }

                    const numeric =
                      Math.trunc(
                        Number(
                          nextValue
                        )
                      );

                    if (
                      !Number.isFinite(
                        numeric
                      ) ||
                      numeric < 0
                    ) {
                      return;
                    }

                    if (bulkOccupancyTracks.every(element => element.address === numeric)) return;
                    onBeforeLayoutChange();
                    for (
                      const element of
                      bulkOccupancyTracks
                    ) {
                      element.address =
                        numeric;
                    }
                    onLayoutEdited();
                    invalidate();
                  }
                }
              />

              {bulkOccupancyMixed && (
                <Text
                  size="xs"
                  c="dimmed"
                  mt={4}
                >
                  {i18next.t(
                    "ui.mixedValue"
                  )}
                </Text>
              )}
            </Card>
          </Stack>
        </ScrollArea>
      );
    }

    if (
      selectedElements.length >
        1
    ) {
      return (
        <Stack gap="xs">
          <Text
            fw={800}
          >
            {i18next.t(
              "ui.properties"
            )}
          </Text>

          <Text
            size="sm"
            c="dimmed"
          >
            {i18next.t(
              "ui.noCommonEditableProperty"
            )}
          </Text>
        </Stack>
      );
    }

    return (
      <ScrollArea h="100%">
        <Stack gap="xs">
          <VisibilitySettings title={i18next.t("ui.layoutVisibility")} />
          <EditorShortcutsHelp />
        </Stack>
      </ScrollArea>
    );
  }

  const onChange = (property: IEditableProperty, value: unknown) => {
    if (property.readonly) return;
    onBeforeLayoutChange();
    updateProperty(selectedElement, property, value);
    onLayoutEdited();
    invalidate();
  };

  return (
    <ScrollArea h="100%">
      <Stack gap="xs">
        <Group
          justify="space-between"
          align="center"
          wrap="nowrap"
        >
          <Text
            fw={800}
            truncate
          >
            {selectedElement instanceof AutomationButtonElement ? t("ui.autoButton") : getElementTypeName(selectedElement.type)}
          </Text>

          {selectedElement instanceof
            RouteButtonElement && (
            <Button
              size="xs"
              variant="light"
              leftSection={
                <IconListCheck
                  size={14}
                />
              }
              onClick={
                () =>
                  setRouteSelectOpened(
                    true
                  )
              }
            >
              {i18next.t(
                "ui.selectGeneratedRoute"
              )}
            </Button>
          )}
        </Group>

        {selectedElement instanceof AutomationButtonElement && (
          <AutomationButtonSettings button={selectedElement} layout={layout} movements={movements}
            before={onBeforeLayoutChange} changed={() => { onLayoutEdited(); invalidate(); }} />
        )}
        {selectedElement instanceof IndustryElement && selectedElement.profile && (
          <Card radius="md" p="sm" style={{ background: selectedElement.profile.color, color: "white" }}>
            <Text size="xs" fw={700} tt="uppercase" opacity={0.8}>{cityText("profile")}</Text>
            <Text fw={800} size="lg">{cityText(selectedElement.preset)}</Text>
            {selectedElement.profile.product === "terminal" ? <Text size="sm">{cityText("terminalHint")}</Text> : <>
              <Text size="sm" fw={700} mt={6}>{cargoLabel(selectedElement.profile.product, "out")}</Text>
              <Text size="sm">{cargos.filter(c => c !== selectedElement.profile?.product).map(c => cargoLabel(c, "in")).join(" · ")}</Text>
            </>}
            <Text mt="xs" size="xs" opacity={0.9}>{cityText("hint")}</Text>
          </Card>
        )}
        {properties.filter(property => !(property.key === "railCom" && properties.some(item => item.key === "sensorAddress" || item.key === "address"))).map(property => (
          <Card key={property.key} withBorder p="xs">
            {property.type === "turnoutSelection" ? (
              <RouteTurnoutSelectionPropertyEditor
                prop={property}
                selectedElement={selectedElement}
                layout={layout}
                turnoutSelectionMode={turnoutSelectionMode}
                setTurnoutSelectionMode={setTurnoutSelectionMode}
                onLayoutChange={setLayout}
                onBeforeLayoutChange={onBeforeLayoutChange}
                onUpdateSelectedElement={() => { onLayoutEdited(); invalidate(); }}
                setBusy={setBusy}
                routeSelectOpened={
                  routeSelectOpened
                }
                onRouteSelectClose={
                  () =>
                    setRouteSelectOpened(
                      false
                    )
                }
              />
            ) : property.type === "bittoggle" ? (
              <TurnoutBitPropertyEditor
                prop={property}
                selectedElement={selectedElement}
                onChange={onChange}
              />
            ) : property.type === "signal2" ? (
              <SignalAspectPropertyEditor
                prop={property}
                selectedElement={selectedElement}
                onBeforeLayoutChange={onBeforeLayoutChange}
                onUpdateSelectedElement={() => { onLayoutEdited(); invalidate(); }}
              />
            ) : property.type === "industryCargoSelect" && selectedElement instanceof IndustryElement ? (
              <IndustryCargoSelectPropertyEditor prop={property} industry={selectedElement} layout={layout} onChange={onChange} />
            ) : property.type === "industryBlockSelect" && selectedElement instanceof IndustryElement ? (
              <IndustryBlockSelectPropertyEditor prop={property} industry={selectedElement} layout={layout} onChange={onChange} />
            ) : property.type === "stationSelect" && selectedElement instanceof BlockElement ? (
              <StationSelectPropertyEditor
                block={selectedElement}
                layout={layout}
                onBeforeLayoutChange={onBeforeLayoutChange}
                onChange={() => { onLayoutEdited(); invalidate(); }}
              />
            ) : property.type === "blockTypeSelect" ? (
              <BlockTypeSelectPropertyEditor
                prop={property}
                selectedElement={selectedElement}
                onChange={onChange}
              />
            ) : (
              <BasicPropertyEditor
                prop={property}
                selectedElement={selectedElement}
                onChange={onChange}
              />
            )}
            {(property.key === "address" || property.key === "sensorAddress") &&
              properties.some(item => item.key === "railCom") && (
              <div style={{ marginTop: 12 }}>
                <BasicPropertyEditor
                  prop={properties.find(item => item.key === "railCom")!}
                  selectedElement={selectedElement}
                  onChange={onChange}
                />
              </div>
            )}
          </Card>
        ))}

        {selectedElement instanceof BlockElement && (
          <Card key={`block-settings-${selectedElement.id}`} withBorder p="xs">
            {precision && <PrecisionStopEditor block={selectedElement} locos={locos}
              layout={layout} before={onBeforeLayoutChange} changed={() => { invalidate(); onLayoutEdited(); }} />}
            {precision ? (
              <details>
                <summary style={{ cursor: "pointer", fontSize: "var(--mantine-font-size-sm)" }}>
                  {t("stopPoint.advanced")}
                </summary>
                <Text size="xs" my="xs">{t("stopPoint.occupancyOnly")}</Text>
                <BlockEventConfigPropertyEditor precision block={selectedElement} layout={layout} onChange={invalidate} />
              </details>
            ) : (
              <BlockEventConfigPropertyEditor block={selectedElement} layout={layout} onChange={invalidate} />
            )}
          </Card>
        )}
      </Stack>
    </ScrollArea>
  );
}

function SensorSettingsCard({ onPrecision }: { onPrecision: (enabled: boolean) => void }) {
  const { t } = useTranslation();
  const [precision, setPrecision] = useState(false);
  const [modeLoaded, setModeLoaded] = useState(false);
  const [detectionMode, setDetectionMode] = useState<"occupancy" | "reed">("occupancy");
  const [detectionSaving, setDetectionSaving] = useState(false);
  const [detectionError, setDetectionError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void fetch("/api/settings/automation", { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("Could not load automation settings");
        return response.json();
      })
      .then(data => {
        if (active) { const mode = data.detectionMode === "reed" ? "reed" : "occupancy"; BlockElement.reedDetectionMode = mode === "reed"; setDetectionMode(mode); setPrecision(data.usePrecisionBraking === true); onPrecision(data.usePrecisionBraking === true && mode === "occupancy"); setModeLoaded(true); }
      })
      .catch(error => { if (active) setDetectionError(String(error)); });
    return () => { active = false; };
  }, []);
  const saveDetectionMode = async (mode: "occupancy" | "reed", enabled = precision) => {
    if (!modeLoaded || detectionSaving) return;
    setDetectionSaving(true);
    setDetectionError(null);
    try {
      const response = await fetch("/api/settings/automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ detectionMode: mode, usePrecisionBraking: enabled }),
      });
      if (!response.ok) throw new Error((await response.json()).message ?? "Could not save automation detection mode");
      setPrecision(enabled);
      onPrecision(enabled);
      BlockElement.reedDetectionMode = mode === "reed";
      setDetectionMode(mode);
      showNotification({ message: "Automation detection mode saved", color: "green" });
    } catch (error) {
      setDetectionError(String(error));
    } finally {
      setDetectionSaving(false);
    }
  };
  const [sensorOffMs, setSensorOffMs] = useState<number | string>(250);
  const [commandIntervalMs, setCommandIntervalMs] = useState<number | string>(150);
  const [settlingMs, setSettlingMs] = useState<number | string>(100);
  const [saved, setSaved] = useState({ sensorOffMs: 250, commandIntervalMs: 150, settlingMs: 100 });
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const unsubscribe = wsClient.on("sensorSettings", data => {
      setSensorOffMs(data.sensorOffDelayMs);
      setCommandIntervalMs(data.turnoutCommandIntervalMs);
      setSettlingMs(data.turnoutSettlingTimeMs);
      setSaved({
        sensorOffMs: data.sensorOffDelayMs,
        commandIntervalMs: data.turnoutCommandIntervalMs,
        settlingMs: data.turnoutSettlingTimeMs,
      });
      setSaving(false);
      setLoaded(true);
      if (data.saved) showNotification({ message: "Settings saved", color: "green" });
    });
    wsClient.send({ type: "sensorSettings", data: { action: "get" } });
    return unsubscribe;
  }, []);

  const isInt = (value: number | string, min: number, max: number) =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
  const valid = isInt(sensorOffMs, 100, 1000) &&
    isInt(commandIntervalMs, 0, 5000) && isInt(settlingMs, 0, 30000);
  const dirty = sensorOffMs !== saved.sensorOffMs ||
    commandIntervalMs !== saved.commandIntervalMs || settlingMs !== saved.settlingMs;

  return (
    <Card withBorder p="sm" bg="var(--mantine-color-body)">
      <Stack gap="xs">
        <Group gap="xs"><IconSettings size={17} /><Text fw={600}>Settings</Text></Group>
        <Text fw={600} size="sm">Automation detection mode</Text>
        <Text size="xs" c="dimmed">Occupancy uses continuous feedback. Reed uses assigned locomotives and logical block reservations.</Text>
        <Group gap="xs">
          <Button size="xs" disabled={!modeLoaded || detectionSaving} variant={detectionMode === "occupancy" ? "filled" : "outline"} onClick={() => void saveDetectionMode("occupancy")}>Occupancy</Button>
          <Button size="xs" disabled={!modeLoaded || detectionSaving || precision} variant={detectionMode === "reed" ? "filled" : "outline"} onClick={() => void saveDetectionMode("reed")}>Reed / Point</Button>
        </Group>
        <Switch label={t("precisionAuto.title")} description={[t("precisionAuto.help"), t("brakeLog.approach"), t("brakeLog.coast")].join(" ")}
          disabled={!modeLoaded || detectionSaving || detectionMode === "reed"} checked={precision}
          onChange={event => void saveDetectionMode(detectionMode, event.currentTarget.checked)} />
        {detectionError && <Text c="red" size="xs">{detectionError}</Text>}
        <NumberInput
          label="Sensor OFF delay (ms)"
          description="ON is immediate; OFF must remain stable for this time."
          value={sensorOffMs}
          onChange={setSensorOffMs}
          min={100} max={1000} step={50} allowDecimal={false} clampBehavior="strict"
        />
        <NumberInput
          label="Turnout command interval (ms)"
          description="Minimum interval between commands for different turnouts."
          value={commandIntervalMs}
          onChange={setCommandIntervalMs}
          min={0} max={5000} step={50} allowDecimal={false} clampBehavior="strict"
        />
        <NumberInput
          label="Turnout settling time (ms)"
          description="Wait before granting route authority. Settling times of multiple turnouts overlap."
          value={settlingMs}
          onChange={setSettlingMs}
          min={0} max={30000} step={50} allowDecimal={false} clampBehavior="strict"
        />
        <Group justify="flex-end">
          <Button
            size="xs"
            leftSection={<IconDeviceFloppy size={15} />}
            disabled={!loaded || !valid || !dirty || saving}
            loading={saving}
            onClick={() => {
              if (!valid || typeof sensorOffMs !== "number" ||
                  typeof commandIntervalMs !== "number" || typeof settlingMs !== "number") return;
              if (!wsClient.send({ type: "sensorSettings", data: {
                action: "save", sensorOffDelayMs: sensorOffMs,
                turnoutCommandIntervalMs: commandIntervalMs,
                turnoutSettlingTimeMs: settlingMs,
              } })) {
                showNotification({ message: "WebSocket is not connected", color: "red" });
                return;
              }
              setSaving(true);
            }}
          >Save</Button>
        </Group>
      </Stack>
    </Card>
  );
}

export default function LiteLayoutPage({
  version,
  locos,
  automationFlow,
  onAutomationFlowChange,
  onBack,
  onOpenLocoEditor,
  tabletMode = false,
}: LiteLayoutPageProps) {
  const [precisionMode, setPrecisionMode] = useState(false);
  useTranslation();
  useEffect(() => {
    let active = true;
    void fetch("/api/settings/automation", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (active && data) {
        BlockElement.reedDetectionMode = data.detectionMode === "reed";
        setPrecisionMode(data.usePrecisionBraking === true && !BlockElement.reedDetectionMode);
      } })
      .catch(() => { /* Retain occupancy default if settings are unavailable. */ });
    return () => { active = false; };
  }, []);
  const commandCenter = useCommandCenter();
  const [
    broadcastAudioEnabled,
    setBroadcastAudioEnabledState,
  ] =
    useState<boolean>(
      isBroadcastAudioEnabled
    );

  useEffect(
    () =>
      subscribeBroadcastAudioEnabled(
        setBroadcastAudioEnabledState
      ),
    []
  );

  const [
    switchManModeState,
    setSwitchManModeState,
  ] =
    useState<SwitchManModeState>(
      getSwitchManModeState
    );

  const [
    switchManModeBusy,
    setSwitchManModeBusy,
  ] =
    useState(false);

  useEffect(
    () =>
      subscribeSwitchManModeState(
        setSwitchManModeState
      ),
    []
  );

  const toggleSwitchManMode =
    useCallback(
      async (): Promise<void> => {
        if (
          switchManModeBusy
        ) {
          return;
        }

        setSwitchManModeBusy(
          true
        );

        try {
          await setSwitchManModeEnabled(
            !switchManModeState.enabled
          );
        } catch (
          switchManError
        ) {
          showNotification({
            color:
              "red",
            title:
              i18next.t(
                "ui.switchManMode"
              ),
            message:
              switchManError instanceof Error
                ? switchManError.message
                : String(
                    switchManError
                  ),
          });
        } finally {
          setSwitchManModeBusy(
            false
          );
        }
      },
      [
        switchManModeBusy,
        switchManModeState.enabled,
      ]
    );

  useEffect(
    () => {
      installTrainTrackingRuntime();
    },
    []
  );

  useEffect(
    () => {
      let active = true;

      void getCommandCenterInfo(true)
        .then(info => {
          if (active) {
            setEmbeddedCommandCenter(
              info.embedded === true
            );
          }
        })
        .catch(() => {
          if (active) {
            setEmbeddedCommandCenter(false);
          }
        });

      return () => {
        active = false;
      };
    },
    []
  );

  const [layout, setLayout] = useState(() => new LayoutView());
  const [automationScripts, setAutomationScripts] = useState<AutomationScriptDefinition[]>([]);
  const [movementDocument, setMovementDocument] =
    useState<MovementDocument>(
      () =>
        createEmptyMovementDocument()
    );
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const [selectedElement, setSelectedElement] = useState<BaseElement | null>(null);
  const [
    selectionRevision,
    setSelectionRevision,
  ] = useState(0);
  const [tool, setTool] = useState<EditorTool>({ mode: "cursor", elementType: "general" });
  const [editMode, setEditMode] = useState(false);
  const [cityTransferAvailable, setCityTransferAvailable] = useState(false);
  const [transfer, setTransfer] = useState<BlockTransfer | null>(null);
  const [industryDialogId, setIndustryDialogId] = useState<number | null>(null);
  const [gamePicker,setGamePicker]=useState(false);
  const [initialTab] = useState(() => readStoredRuntimeTab(tabletMode));
  const [activeGame,setActiveGame]=useState<SelectedGame | null>(() =>
    initialTab==="timetable" ? "timetable" : readSelectedGame());
  useEffect(()=>{
    if(initialTab==="timetable"){
      persistSelectedGame("timetable");
      persistRuntimeTab("economy",tabletMode);
    }
  },[initialTab,tabletMode]);
  const canTransferCargo = activeGame === "city" && cityTransferAvailable;
  useEffect(() => {
    if (!canTransferCargo) setTransfer(null);
  }, [canTransferCargo]);
  const puzzle=useShunting(layout,activeGame==="yard" && !editMode);
  const [economyHost, setEconomyHost] = useState<HTMLDivElement | null>(null);
  const [blockSelectionActive, setBlockSelectionActive] = useState(false);
  const [cancelBlockSelectionCounter, setCancelBlockSelectionCounter] = useState(0);
  const emergencyStopAndCancelSelection = () => {
    setCancelBlockSelectionCounter(value => value + 1);
    wsApi.emergencyStop();
  };
  const [turnoutSelectionMode, setTurnoutSelectionMode] = useState(false);
  const [canvasBusy, setCanvasBusy] = useState(false);
  const [canvasBusyText, setCanvasBusyText] = useState("Loading...");
  const [pickerOpened, setPickerOpened] = useState(false);
  const [layoutElementPickerTab, setLayoutElementPickerTab] =
    useState<LayoutElementPickerTab>(readStoredLayoutElementPickerTab);
  const [wagonEditorOpened, setWagonEditorOpened] = useState(false);
  const [signalLogicOpened, setSignalLogicOpened] = useState(false);
  const [integrityCheckOpened, setIntegrityCheckOpened] = useState(false);
  const [temperatureAlertOpened, setTemperatureAlertOpened] = useState(false);
  const [invalidateCounter, setInvalidateCounter] = useState(0);
  const [fitCounter, setFitCounter] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>(() => wsClient.getStatus());
  const [dccExStatus, setDccExStatus] = useState<DccExStatusPayload | null>(null);
  const [locoPanelWidth, setLocoPanelWidth] = useState(() => readStoredNumber(tabletMode ? tabletStorageKey(LOCO_WIDTH_KEY) : LOCO_WIDTH_KEY, tabletMode ? 240 : 380));
  const [propertyPanelWidth, setPropertyPanelWidth] = useState(() => readStoredNumber(tabletMode ? tabletStorageKey(PROPERTY_WIDTH_KEY) : PROPERTY_WIDTH_KEY, tabletMode ? 260 : 380));
  const [locoPanelCollapsed, setLocoPanelCollapsed] = useState(() => readStoredBoolean(tabletMode ? tabletStorageKey(LOCO_COLLAPSED_KEY) : LOCO_COLLAPSED_KEY));
  const [tabletLocoPosition, setTabletLocoPosition] = useState<"floating" | "sidebar">(() =>
    localStorage.getItem("dccexpress.tablet-loco-position") === "sidebar" ? "sidebar" : "floating");
  const floatingPanelRef = useRef<HTMLDivElement>(null);
  const floatingDragRef = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null);
  const floatingCoordsRef = useRef<{ x: number; y: number } | null>(null);
  const [floatingCoords, setFloatingCoords] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("dccexpress.tablet-floating-coords") ?? "null");
      return saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : null;
    } catch { return null; }
  });
  const clampFloatingPanel = useCallback((x: number, y: number) => {
    const panel = floatingPanelRef.current;
    const parent = panel?.parentElement;
    if (!panel || !parent) return { x, y };
    return {
      x: Math.max(0, Math.min(x, Math.max(0, parent.clientWidth - panel.offsetWidth))),
      y: Math.max(Math.min(26, Math.max(0, parent.clientHeight - panel.offsetHeight)),
        Math.min(y, Math.max(0, parent.clientHeight - panel.offsetHeight))),
    };
  }, []);
  const setFloatingPosition = useCallback((position: { x: number; y: number }) => {
    floatingCoordsRef.current = position;
    setFloatingCoords(position);
  }, []);
  const floatingCleanupRef = useRef<(() => void) | null>(null);
  const beginFloatingDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || !floatingPanelRef.current || floatingDragRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const panel = floatingPanelRef.current;
    const parentRect = panel.parentElement?.getBoundingClientRect();
    if (!parentRect) return;
    const panelRect = panel.getBoundingClientRect();
    const left = panelRect.left - parentRect.left;
    const top = panelRect.top - parentRect.top;
    floatingDragRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left, top };
    setFloatingPosition({ x: left, y: top });

    // Follow the gesture on window, not on the moving handle. Pointer capture
    // on the panel caused the grip to stop receiving its own move/up events.
    const move = (pointer: PointerEvent) => {
      const drag = floatingDragRef.current;
      if (!drag || pointer.pointerId !== drag.pointerId) return;
      setFloatingPosition(clampFloatingPanel(
        drag.left + pointer.clientX - drag.x,
        drag.top + pointer.clientY - drag.y
      ));
    };
    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== floatingDragRef.current?.pointerId) return;
      floatingCleanupRef.current?.();
      floatingCleanupRef.current = null;
      floatingDragRef.current = null;
      if (floatingCoordsRef.current) {
        localStorage.setItem("dccexpress.tablet-floating-coords", JSON.stringify(floatingCoordsRef.current));
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", cancel);
    };
    const cancel = () => {
      cleanup();
      floatingCleanupRef.current = null;
      floatingDragRef.current = null;
      if (floatingCoordsRef.current) {
        localStorage.setItem("dccexpress.tablet-floating-coords", JSON.stringify(floatingCoordsRef.current));
      }
    };
    floatingCleanupRef.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("blur", cancel);
  };
  useEffect(() => () => { floatingCleanupRef.current?.(); floatingCleanupRef.current = null; }, []);
  useEffect(() => {
    if (!tabletMode || tabletLocoPosition !== "floating") return;
    const panel = floatingPanelRef.current;
    const parent = panel?.parentElement;
    if (!panel || !parent) return;
    const observer = new ResizeObserver(() => {
      setFloatingCoords(current => current ? clampFloatingPanel(current.x, current.y) : null);
    });
    observer.observe(parent);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [tabletMode, tabletLocoPosition, clampFloatingPanel]);

  const [propertyPanelCollapsed, setPropertyPanelCollapsed] = useState(() => readStoredBoolean(tabletMode ? tabletStorageKey(PROPERTY_COLLAPSED_KEY) : PROPERTY_COLLAPSED_KEY));
  const [rightPanelMode, setRightPanelMode] = useState<RightPanelMode>(() => tabletMode ? (localStorage.getItem(tabletStorageKey(RIGHT_PANEL_MODE_KEY)) === "loco" ? "loco" : "property") : readStoredRightPanelMode());
  const [runtimeTab, setRuntimeTab] = useState<RuntimeTab>(initialTab==="timetable" ? "economy" : initialTab);
  function openGame(game: SelectedGame) {
    setActiveGame(game);
    persistSelectedGame(game);
    setRightPanelMode("property");
    setPropertyPanelCollapsed(false);
    setRuntimeTab("economy");
    persistRuntimeTab("economy",tabletMode);
    setGamePicker(false);
  }
  const resizeRef = useRef<{ side: "left" | "right"; startX: number; startWidth: number } | null>(null);
  const temperatureCriticalRef = useRef(false);
  const [commandCenterConfigOpened, setCommandCenterConfigOpened] = useState(false);
  const [embeddedCommandCenter, setEmbeddedCommandCenter] = useState(false);
  const [timetableOpened, setTimetableOpened] = useState(false);
  const [routesOpened, setRoutesOpened] = useState(false);
  const [selectMovementRouteOpened, setSelectMovementRouteOpened] = useState(false);
  const [stationEdit, setStationEdit] = useState<{ id: string; clone: boolean } | null>(null);
  const [routesMovementPageId, setRoutesMovementPageId] =
    useState<string | null>(
      null
    );
  const [timetableRevision, setTimetableRevision] = useState(0);
  const [routeRevision, setRouteRevision] = useState(0);
  const [savedTimetable, setSavedTimetable] = useState<TimetableEntryDefinition[]>([]);
  const routeErrors = useMemo(() => savedRouteErrors(layout, movementDocument, savedTimetable),
    [layout, movementDocument, savedTimetable, routeRevision, i18next.resolvedLanguage]);
  const addressWarnings = useMemo(() => layoutAddressWarnings(layout),
    [layout, routeRevision, i18next.resolvedLanguage]);
  const checkCount = routeErrors.length + addressWarnings.length;
  const hasCheckErrors = routeErrors.length > 0 || addressWarnings.some(w => w.kind === "block");

  const invalidate = useCallback(() => setInvalidateCounter(value => value + 1), []);

  // Editor-only undo/redo. History contains serialized layout states, never DCC commands.
  const historyLayoutRef = useRef(layout);
  historyLayoutRef.current = layout;
  const undoHistoryRef = useRef<string[]>([]);
  const redoHistoryRef = useRef<string[]>([]);
  const pendingHistoryRef = useRef<string | null>(null);
  const commitLayoutHistory = useCallback(() => {
    const before = pendingHistoryRef.current;
    pendingHistoryRef.current = null;
    if (before === null) return;
    const after = JSON.stringify(historyLayoutRef.current);
    if (before === after) return; // e.g. click without dragging
    setRouteRevision(value => value + 1);
    const stack = undoHistoryRef.current;
    if (stack[stack.length - 1] !== before) stack.push(before);
    if (stack.length > 60) stack.shift();
    redoHistoryRef.current = [];
  }, []);
  const beforeLayoutChange = useCallback(() => {
    commitLayoutHistory();
    pendingHistoryRef.current = JSON.stringify(historyLayoutRef.current);
  }, [commitLayoutHistory]);
  const onCanvasLayoutChange = useCallback<React.Dispatch<React.SetStateAction<LayoutView>>>(
    update => {
      commitLayoutHistory();
      setLayout(update);
    }, [commitLayoutHistory]
  );
  const restoreHistory = useCallback((direction: "undo" | "redo") => {
    commitLayoutHistory();
    const source = direction === "undo" ? undoHistoryRef.current : redoHistoryRef.current;
    const destination = direction === "undo" ? redoHistoryRef.current : undoHistoryRef.current;
    const current = JSON.stringify(historyLayoutRef.current);
    let previous: string | undefined;
    do { previous = source.pop(); } while (previous === current);
    if (previous === undefined) return;
    destination.push(current);
    if (destination.length > 60) destination.shift();
    const restored = LayoutView.fromJSON(JSON.parse(previous));
    historyLayoutRef.current = restored;
    setLayout(restored);
    setSelectedElement(null);
    setSelectionRevision(value => value + 1);
    setTurnoutSelectionMode(false);
    invalidate();
  }, [commitLayoutHistory, invalidate]);
  const undoLayout = useCallback(() => restoreHistory("undo"), [restoreHistory]);
  const redoLayout = useCallback(() => restoreHistory("redo"), [restoreHistory]);

  const handleSelectedElementChange =
    useCallback(
      (
        element:
          BaseElement |
          null
      ) => {
        setSelectedElement(
          element
        );

        setSelectionRevision(
          value =>
            value + 1
        );
      },
      []
    );

  const forceReleaseAllSwitchManLocks = useCallback(async (): Promise<void> => {
    const activeScripts =
      getActiveClientScriptExecutions();

    const confirmMessage =
      activeScripts.length > 0
        ? i18next.t(
            "ui.forceReleaseAllTurnoutLocksWithScriptsConfirm",
            {
              value1: activeScripts
                .map(script => script.name)
                .join(", "),
            }
          )
        : i18next.t(
            "ui.forceReleaseAllTurnoutLocksConfirm"
          );

    if (
      !window.confirm(
        confirmMessage
      )
    ) {
      return;
    }

    if (
      activeScripts.length > 0
    ) {
      abortAllClientScriptExecutions(
        "Turnout locks were force-released by the user."
      );

      const abortDeadline =
        Date.now() +
        2000;

      while (
        getActiveClientScriptExecutions()
          .length > 0 &&
        Date.now() <
          abortDeadline
      ) {
        await new Promise<void>(
          resolve =>
            window.setTimeout(
              resolve,
              50
            )
        );
      }
    }

    const requestId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `switchman-unlock-${Date.now()}`;

    try {
      const released = await new Promise<number>((resolve, reject) => {
        let settled = false;
        const finish = (callback: () => void) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          unsubscribe();
          callback();
        };

        const unsubscribe = wsClient.subscribeMessages(message => {
          const raw = message as unknown as {
            type?: string;
            data?: {
              requestId?: string;
              action?: string;
              ok?: boolean;
              message?: string | null;
              extra?: { released?: number } | null;
            };
          };

          if (
            raw.type !== "switchManResponse" ||
            raw.data?.requestId !== requestId ||
            raw.data?.action !== "forceReleaseAll"
          ) {
            return;
          }

          if (!raw.data.ok) {
            finish(() => reject(new Error(raw.data?.message || i18next.t("ui.turnoutLockReleaseFailed"))));
            return;
          }

          finish(() => resolve(Number(raw.data?.extra?.released ?? 0)));
        });

        const timer = window.setTimeout(() => {
          finish(() => reject(new Error(i18next.t("ui.turnoutLockReleaseTimeout"))));
        }, 5000);

        const sent = wsClient.send({
          type: "switchManCommand",
          data: {
            requestId,
            action: "forceReleaseAll",
          },
        });

        if (!sent) {
          finish(() => reject(new Error(i18next.t("ui.noWebSocketConnection"))));
        }
      });

      showNotification({
        color: "green",
        title: i18next.t("ui.turnoutLocksReleased"),
        message: released > 0
          ? i18next.t(
              "ui.turnoutLocksReleasedCount",
              { value1: released }
            )
          : i18next.t("ui.noActiveTurnoutLocks"),
      });
    } catch (unlockError) {
      showNotification({
        color: "red",
        title: i18next.t("ui.releaseAllTurnoutLocksFailed"),
        message: unlockError instanceof Error ? unlockError.message : String(unlockError),
      });
    }
  }, []);

  // Mirror the backend-authoritative SwitchMan lock snapshot onto the layout
  // turnout elements. The backend broadcasts switchManChanged on every acquire
  // and release; we also explicitly request one snapshot when this LayoutView
  // instance becomes active so a lock acquired before page mount is not missed.
  useEffect(() => {
    let disposed = false;

    const applyLocks = (locks: unknown): void => {
      if (disposed) return;

      if (applySwitchManLocksToLayout(layout, locks)) {
        invalidate();
      }
    };

    const unsubscribeMessages =
      wsClient.subscribeMessages(message => {
        const raw = message as unknown as {
          type?: string;
          data?: {
            action?: string;
            extra?: { locks?: unknown } | null;
            locks?: unknown;
          };
        };

        if (raw.type === "switchManChanged") {
          applyLocks(raw.data?.locks);
          return;
        }

        if (
          raw.type === "switchManResponse" &&
          raw.data?.action === "snapshot"
        ) {
          applyLocks(raw.data?.extra?.locks);
        }
      });

    const unsubscribeStatus =
      wsClient.subscribeStatus(status => {
        if (status !== "connected") {
          return;
        }

        const requestId =
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `switchman-snapshot-${Date.now()}`;

        wsClient.send({
          type: "switchManCommand",
          data: {
            requestId,
            action: "snapshot",
          },
        });
      });

    return () => {
      disposed = true;
      unsubscribeMessages();
      unsubscribeStatus();
    };
  }, [layout, invalidate]);

  const setBusy = useCallback((busy: boolean, text?: string) => {
    setCanvasBusy(busy);
    if (text) setCanvasBusyText(text);
  }, []);

  const loadLayout = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [
        layoutResponse,
        automation,
      ] = await Promise.all([
        fetch("/api/layout", { cache: "no-store" }),
        loadAutomationPayload(),
      ]);
      const storedAutomations = automation.scripts;
      const storedMovements = automation.movement ?? createEmptyMovementDocument();

      if (!layoutResponse.ok) {
        throw new Error(i18next.t("ui.theLayoutCouldNotBeLoadedFromTheExCsb1"));
      }

      const prepared = prepareLayoutForLoad(await layoutResponse.json());
      const nextLayout = LayoutView.fromJSON(prepared.layoutData);

      restorePersistedTopologyMetadata(
        nextLayout,
        prepared.layoutData
      );

      hydrateClientRouteGraphCache(
        nextLayout,
        prepared.layoutData
      );

      nextLayout.checkRoutes();
      // A freshly loaded layout starts a new editing session.
      pendingHistoryRef.current = null;
      undoHistoryRef.current = [];
      redoHistoryRef.current = [];
      historyLayoutRef.current = nextLayout;
      setLayout(nextLayout);
      setAutomationScripts(
        storedAutomations.length > 0
          ? storedAutomations
          : prepared.legacyAutomationScripts
      );
      const regularMovements = {
        ...storedMovements,
        pages: storedMovements.pages.filter(page => !page.id.startsWith("quick-route-loco-")),
      };
      setMovementDocument(regularMovements);
      setSavedTimetable(automation.timetable ?? []);
      // Migrate away the old Drive-to-block slots once. Future quick routes
      // use the backend transient start and never enter automation storage.
      if (regularMovements.pages.length !== storedMovements.pages.length) {
        void saveAutomationMovement(regularMovements).catch(error =>
          console.warn("Could not remove legacy Quick Route definitions:", error)
        );
      }

      setSelectedElement(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, [i18next.resolvedLanguage,]);

  useEffect(() => {
    void loadLayout();
  }, [loadLayout]);

  useEffect(() => {
    if (!editMode || !(selectedElement instanceof RouteButtonElement)) {
      setTurnoutSelectionMode(false);
    }
  }, [editMode, selectedElement]);

  useEffect(() => {
    /*
     * Frontend route graph / segmentation is now authoritative.
     *
     * Do NOT call layout.resetRoutes() when entering edit mode: resetRoutes()
     * clears TrackElement.section, which made the generated S1/S2/... labels
     * disappear exactly when Layout Visibility -> Show segments was enabled.
     *
     * Route highlighting can still be recalculated in view mode, while the
     * generated section + travelDirection metadata stays attached to the
     * physical layout elements until the next graph generation.
     */
    if (!editMode) {
      layout.checkRoutes();
    }

    invalidate();
  }, [editMode, layout, invalidate]);

  useEffect(() => wsClient.subscribeStatus(setWsStatus), []);
  useEffect(() => {
    let expiry: number | undefined;
    const unsubscribe = wsClient.on("dccExStatus", status => {
      window.clearTimeout(expiry);
      setDccExStatus(status);
      if (status.yd7010) {
        expiry = window.setTimeout(() => {
          setDccExStatus(current => current === status ? { ...current, yd7010: null } : current);
        }, 4500);
      }
    });
    return () => { unsubscribe(); window.clearTimeout(expiry); };
  }, []);

  useEffect(() => {
    const temperature = dccExStatus?.chipTemperatureC;
    if (temperature === undefined) return;

    if (temperature > 85 && !temperatureCriticalRef.current) {
      temperatureCriticalRef.current = true;
      setTemperatureAlertOpened(true);
    } else if (temperature < 80) {
      temperatureCriticalRef.current = false;
    }
  }, [dccExStatus?.chipTemperatureC]);

  useEffect(() => wsClient.on("error", data => {
    if (data.message === "track_power_off") {
      showNotification({
        color: "red",
        title: i18next.t("ui.trackPowerIsOff"),
        message: i18next.t("ui.turnPowerOnBeforeOperatingATurnout"),
      });
    } else if (data.message === "turnout_address_out_of_range") {
      showNotification({
        color: "red",
        title: i18next.t("ui.invalidTurnoutAddress"),
        message: i18next.t("ui.useALinearDccAccessoryAddressBetween1And2048"),
      });
    } else if (data.message === "turnout_locked") {
      const lockInfo = data as typeof data & {
        address?: number;
        ownerName?: string | null;
      };

      showNotification({
        color: "orange",
        title: i18next.t("ui.turnoutLocked"),
        message: lockInfo.ownerName
          ? i18next.t(
              "ui.turnoutLockedByOwner",
              {
                value1: lockInfo.address ?? "?",
                value2: lockInfo.ownerName,
              }
            )
          : i18next.t(
              "ui.turnoutLockedMessage",
              { value1: lockInfo.address ?? "?" }
            ),
      });

      // A RouteButton currently updates its local element optimistically after
      // the WebSocket send. If the backend rejects the physical command because
      // SwitchMan owns the turnout, immediately re-apply the authoritative
      // runtime state so the canvas cannot keep showing the rejected position.
      wsApi.getLayoutRuntimeSnapshot();
    }
  }), []);

  useEffect(() => {
    const focusCanvasForRotate = (event: KeyboardEvent) => {
      if (!editMode || event.key.toLowerCase() !== "r" || event.ctrlKey || event.altKey || event.metaKey) return;

      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName;
      const isTypingField = tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT" || target?.isContentEditable === true;
      if (isTypingField || target?.closest('[role="dialog"]')) return;

      document.querySelector<HTMLCanvasElement>(".lite-track-card canvas.track-canvas")?.focus();
    };

    window.addEventListener("keydown", focusCanvasForRotate, true);
    return () => window.removeEventListener("keydown", focusCanvasForRotate, true);
  }, [editMode]);

  useEffect(() => {
    localStorage.setItem(tabletMode ? tabletStorageKey(LOCO_WIDTH_KEY) : LOCO_WIDTH_KEY, String(locoPanelWidth));
  }, [locoPanelWidth]);

  useEffect(() => {
    localStorage.setItem(tabletMode ? tabletStorageKey(PROPERTY_WIDTH_KEY) : PROPERTY_WIDTH_KEY, String(propertyPanelWidth));
  }, [propertyPanelWidth]);

  useEffect(() => {
    localStorage.setItem(tabletMode ? tabletStorageKey(LOCO_COLLAPSED_KEY) : LOCO_COLLAPSED_KEY, String(locoPanelCollapsed));
  }, [locoPanelCollapsed]);

  useEffect(() => {
    localStorage.setItem(tabletMode ? tabletStorageKey(PROPERTY_COLLAPSED_KEY) : PROPERTY_COLLAPSED_KEY, String(propertyPanelCollapsed));
  }, [propertyPanelCollapsed]);

  useEffect(() => {
    localStorage.setItem(tabletMode ? tabletStorageKey(RIGHT_PANEL_MODE_KEY) : RIGHT_PANEL_MODE_KEY, rightPanelMode);
  }, [rightPanelMode]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const resize = resizeRef.current;
      if (!resize) return;
      const delta = event.clientX - resize.startX;
      const nextWidth = Math.max(240, Math.min(640,
        resize.startWidth + (resize.side === "left" ? delta : -delta),
      ));
      if (resize.side === "left") setLocoPanelWidth(nextWidth);
      else setPropertyPanelWidth(nextWidth);
    };
    const handlePointerUp = () => {
      resizeRef.current = null;
      document.body.classList.remove("lite-panel-resizing");
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  useEffect(() => wsClient.on("turnoutChanged", data => {
    for (const element of layout.getAllElements()) {
      if (isTurnoutElement(element) && element.outputMode === (data.outputMode ?? "accessory") && element.turnoutAddress === data.address) {
        element.turnoutClosed = data.closed;
      } else if (
        (element instanceof TrackTurnoutDoubleElement ||
          element instanceof TrackTurnoutThreeWayElement) &&
        element.outputMode === (data.outputMode ?? "accessory")
      ) {
        if (element.turnout1Address === data.address) element.turnout1Closed = data.closed;
        if (element.turnout2Address === data.address) element.turnout2Closed = data.closed;
      }
    }
    layout.checkRoutes();
    invalidate();
  }), [layout, invalidate]);

  // Previous-session turnout positions are canvas hints, not physical feedback.
  useEffect(() => wsClient.on("turnoutDisplayRestored", data => {
    for (const element of layout.getAllElements()) {
      if (isTurnoutElement(element) &&
          element.outputMode === data.outputMode &&
          element.turnoutAddress === data.address) {
        element.turnoutClosed = data.closed;
      } else if (
        (element instanceof TrackTurnoutDoubleElement ||
          element instanceof TrackTurnoutThreeWayElement) &&
        element.outputMode === data.outputMode
      ) {
        if (element.turnout1Address === data.address)
          element.turnout1Closed = data.closed;
        if (element.turnout2Address === data.address)
          element.turnout2Closed = data.closed;
      }
    }
    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("sensorChanged", data => {
    for (const element of layout.getAllElements()) {
      if (element instanceof TrackSensorElement && element.address === data.address) {
        element.on = data.on;
      }
    }
    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("locoState", () => {
    invalidate();
  }), [invalidate]);

  useEffect(() => wsClient.on("accessoryChanged", data => {
    for (const element of layout.getAllElements()) {
      if (
        element instanceof TrackSignalElement &&
        element.signalOutput.protocol === "dcc" &&
        element.signalOutput.address <= data.address &&
        element.lastAddress >= data.address
      ) {
        element.setValue(
          data.address,
          data.active
        );
      } else if (
        element instanceof ButtonElement &&
        element.outputMode === "accessory" &&
        element.address === data.address
      ) {
        element.on =
          data.active ===
          element.activeValue;
      }
    }

    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("vpinChanged", data => {
    for (const element of layout.getAllElements()) {
      if (
        element instanceof TrackSignalElement &&
        element.signalOutput.protocol === "vpin"
      ) {
        element.setValue(data.vpin, data.active, "vpin");
      } else if (
        element instanceof ButtonElement &&
        element.outputMode === "vpin" &&
        element.address === data.vpin
      ) {
        element.on = data.active === element.activeValue;
      }
    }
    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("sensorSnapshot", data => {
    // Full replacement: a previously ON sensor absent from the latest
    // snapshot is UNKNOWN, not still occupied.
    for (const element of layout.getAllElements()) {
      if (element instanceof TrackSensorElement) element.on = false;
    }
    for (const [baseAddress, activeBits, knownBits] of data.groups) {
      for (const element of layout.getAllElements()) {
        if (!(element instanceof TrackSensorElement)) continue;
        const offset = element.address - baseAddress;
        if (offset < 0 || offset > 15) continue;
        const bit = 1 << offset;
        if ((knownBits & bit) === 0) continue;
        element.on = (activeBits & bit) !== 0;
      }
    }
    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("signalAspectChanged", data => {
    for (const element of layout.getAllElements()) {
      if (
        element instanceof TrackSignalElement &&
        element.signalOutput.protocol === "dccext" &&
        element.signalOutput.address === data.address
      ) {
        element.setCurrentStateByAspect(data.aspect);
      }
    }
    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("blockStateChanged", data => {
    const blocks = layout.getAllElements().filter(
      (element): element is BlockElement => element instanceof BlockElement,
    );
    for (const block of blocks) block.locoAddress = 0;
    for (const [wireBlockId, state] of Object.entries(data ?? {})) {
      const blockId = Number(wireBlockId);
      if (!Number.isInteger(blockId) || blockId < 1 || blockId > 0xffff) continue;
      const block = blocks.find(item => item.id === blockId);
      if (!block || state === null || typeof state !== "object") continue;

      const blockState = state as {
        locoAddress?: number | null;
        locoId?: string | number | null;
      };

      block.locoAddress = blockState.locoAddress ??
        locos.find(loco => String(loco.id) === String(blockState.locoId))?.address ?? 0;
    }
    puzzle.observe.current(blocks);
    invalidate();
  }), [layout, locos, invalidate, puzzle.observe]);

  useEffect(() => {
    if (wsStatus === "connected") {
      wsApi.getLayoutRuntimeSnapshot();
      return;
    }
    // Keep stale feedback visually neutral until a new snapshot arrives.
    for (const element of layout.getAllElements()) {
      if (element instanceof TrackSensorElement) element.on = false;
    }
    invalidate();
  }, [wsStatus, layout, invalidate]);

  const persistRouteTopology = useCallback(async (): Promise<void> => {
    setRouteRevision(value => value + 1);
    const ensuredRouteGraph =
      ensureClientRouteGraph(
        layout
      );

    if (ensuredRouteGraph.rebuilt) {
      invalidate();
    }

    const response = await fetch(
      "/api/layout",
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/json",
        },
        body:
          serializeLayoutOnly(
            layout
          ),
      }
    );

    if (!response.ok) {
      throw new Error(
        await readHttpErrorMessage(
          response,
          i18next.t(
            "ui.theLayoutCouldNotBeSavedToTheExCsb1"
          )
        )
      );
    }
  }, [
    i18next.resolvedLanguage,
    layout,
    invalidate,
  ]);

  const saveLayout = useCallback(async () => {
    setSaving(true);
    setError(null);

    try {
      /*
       * Route topology generation is best-effort during SAVE.
       *
       * An incomplete/invalid railway graph must NEVER prevent the editor
       * layout itself from being persisted. serializeLayoutOnly() only attaches
       * routeTopology when the cache contains a fresh graph for this exact
       * topology fingerprint; otherwise it removes stale routeTopology data.
       */
      try {
        const ensuredRouteGraph =
          ensureClientRouteGraph(
            layout
          );

        if (ensuredRouteGraph.rebuilt) {
          invalidate();
        }
      } catch (graphError) {
        console.warn(
          "Route graph generation failed during layout save. Saving layout without routeTopology.",
          graphError
        );
      }

      setRouteRevision(value => value + 1);
      const layoutResponse = await fetch(
        "/api/layout",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: serializeLayoutOnly(layout),
        }
      );

      if (!layoutResponse.ok) {
        throw new Error(
          await readHttpErrorMessage(
            layoutResponse,
            i18next.t("ui.theLayoutCouldNotBeSavedToTheExCsb1")
          )
        );
      }

      await saveAutomationScripts(automationScripts);

      // A bridge may cross a straight ground rail only at right angles.
      // Keep saving the layout; notify the operator about any mismatch.
      const groundRails = layout.track.elements.filter(
        element => element.type === ELEMENT_TYPES.TRACK_STRAIGHT
      );
      const mismatchedBridges = layout.track.elements.filter(bridge => {
        if (bridge.type !== ELEMENT_TYPES.TRACK_BRIDGE) return false;
        const ground = groundRails.find(
          rail => rail.x === bridge.x && rail.y === bridge.y
        );
        if (!ground) return false;
        const delta = ((bridge.rotation - ground.rotation) % 180 + 180) % 180;
        return Math.abs(delta - 90) > 0.001;
      });
      if (mismatchedBridges.length > 0) {
        showNotification({
          color: "yellow",
          title: "Bridge orientation warning",
          message: `${mismatchedBridges.length} bridge element(s) are not at 90° to the track underneath. Layout was saved.`,
        });
      }

      showNotification({
        color: "teal",
        title: i18next.t("ui.projectSaved"),
        message: i18next.t("ui.layoutAndAutomationScriptsWereSavedToTheirSeparateHub"),
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setSaving(false);
    }
  }, [i18next.resolvedLanguage, layout, automationScripts, invalidate]);

  const exportLayout = useCallback(async () => {
    setSaving(true);
    setError(null);

    try {
      // Export/import has one authoritative implementation. Persist the current
      // editor layout first so the backup service always reads the latest project.
      await saveLayout();
      await exportFullBackup();
    } catch (exportError) {
      const message =
        exportError instanceof Error
          ? exportError.message
          : String(exportError);

      setError(message);
    } finally {
      setSaving(false);
    }
  }, [saveLayout]);

  const importProject = useCallback(
    async (file: File): Promise<void> => {
      setSaving(true);
      setError(null);

      try {
        await importFullBackup(file);
      } catch (importError) {
        const message =
          importError instanceof Error
            ? importError.message
            : String(importError);

        setError(message);
      } finally {
        setSaving(false);

        if (importFileRef.current) {
          importFileRef.current.value = "";
        }
      }
    },
    []
  );

  useLayoutPageShortcuts({
    saveLayoutToServer: saveLayout,
    setTool,
    setEditMode,
    blockSelectionActive,
    editMode,
    undoLayout,
    redoLayout,
    enabled: !tabletMode,
  });

  const beginResize = (side: "left" | "right", event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    resizeRef.current = {
      side,
      startX: event.clientX,
      startWidth: side === "left" ? locoPanelWidth : propertyPanelWidth,
    };
    document.body.classList.add("lite-panel-resizing");
  };

  const workspaceStyle = {
    "--lite-loco-width": locoPanelCollapsed ? "0px" : `${locoPanelWidth}px`,
    "--lite-property-width": propertyPanelCollapsed ? "0px" : `${propertyPanelWidth}px`,
  } as CSSProperties;

  const overloadedTracks =
    ((dccExStatus as any)?.tracks ?? [])
      .filter((track: any) => Boolean(track.overload));

  const anyTrackOverload =
    overloadedTracks.length > 0;

  const overloadedTrackNames =
    overloadedTracks
      .map((track: any) => track.letter)
      .join(", ");


  return (
    <RouteRevision.Provider value={routeRevision}>
    {!editMode && <AutomationButtons layout={layout} locos={locos} movements={movementDocument} invalidate={invalidate} />}
    <Stack gap={6} className={tabletMode ? "lite-layout-page lite-layout-page-tablet" : "lite-layout-page"}>
      <input
        ref={importFileRef}
        type="file"
        accept={backupAccept(navigator.userAgent)}
        hidden
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) void importProject(file);
        }}
      />

      {tabletMode && <Card withBorder px={6} py={3} radius="sm" className="lite-layout-toolbar">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <ActionIcon variant="subtle" onClick={onBack} title={i18next.t("ui.home")} aria-label={i18next.t("ui.back")}>
              <IconArrowLeft size={20} />
            </ActionIcon>
            <Title order={5}>Tablet Control</Title>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Button
              size="xs"
              variant={commandCenter.powerInfo?.trackVoltageOn ? "filled" : "light"}
              color={commandCenter.powerInfo?.trackVoltageOn ? "green" : "red"}
              leftSection={<IconPower size={16} />}
              disabled={wsStatus !== "connected" || !commandCenter.alive}
              onClick={() => { void wsApi.setTrackPower(!commandCenter.powerInfo?.trackVoltageOn); }}
              title={commandCenter.powerInfo?.trackVoltageOn ? i18next.t("ui.turnTrackPowerOff") : i18next.t("ui.turnTrackPowerOn")}
            >
              {i18next.t("ui.power")} {commandCenter.powerInfo?.trackVoltageOn ? i18next.t("ui.on") : i18next.t("ui.off")}
            </Button>
            {SHOW_SCREENSHOT_MENU && <LayoutScreenshotMenu layout={layout} locos={locos} addressWarnings={addressWarnings}
              onEmergencyStop={emergencyStopAndCancelSelection} />}
            <Button size="xs" variant="light" onClick={() => setTabletLocoPosition(current => {
              const next = current === "floating" ? "sidebar" : "floating";
              localStorage.setItem("dccexpress.tablet-loco-position", next);
              if (next === "sidebar") setLocoPanelCollapsed(false);
              return next;
            })} title="Switch locomotive panel between bottom overlay and left sidebar">
              {tabletLocoPosition === "floating" ? "Left panel" : "Floating panel"}
            </Button>
            <ActionIcon size="lg" aria-expanded={!locoPanelCollapsed} variant={locoPanelCollapsed ? "light" : "filled"} onClick={() => setLocoPanelCollapsed(value => !value)} title={i18next.t("ui.toggleLocomotivePanel")} aria-label={i18next.t("ui.toggleLocomotivePanel")}>
              <IconLayoutSidebar size={18} />
            </ActionIcon>
            <ActionIcon variant="light" onClick={() => setFitCounter(value => value + 1)} title={i18next.t("ui.fitLayout")} aria-label={i18next.t("ui.fitLayout")}>
              <IconFocusCentered size={19} />
            </ActionIcon>
            <ActionIcon variant="light" loading={loading} onClick={() => void loadLayout()} title={i18next.t("ui.reload")} aria-label={i18next.t("ui.reloadLayout")}>
              <IconRefresh size={19} />
            </ActionIcon>
          </Group>
        </Group>
      </Card>}
      {!tabletMode && (
      <Card withBorder px={6} py={3} radius="sm" className="lite-layout-toolbar" inert={blockSelectionActive} style={{ opacity: blockSelectionActive ? 0.55 : 1 }}>
        <Group justify="space-between" align="center" wrap="nowrap">
          <Group gap="xs">
            <ActionIcon variant="subtle" color="gray" onClick={onBack} aria-label={i18next.t("ui.back")} title={i18next.t("ui.home")}>
              <IconArrowLeft size={20} />
            </ActionIcon>
            <Title order={3} lh={1}>{i18next.t("ui.layoutPanel")}</Title>
            <Badge size="sm" variant="light" color="violet">v{version}</Badge>
          </Group>

          <Group gap={6} wrap="nowrap">
            <ActionIcon
              variant={editMode ? "filled" : "light"}
              color="violet"
              disabled={blockSelectionActive}
              title={i18next.t("ui.editMode")}
              onClick={() => {
                setEditMode(value => !value);
                setTool({ mode: "cursor", elementType: "general" });
                setSelectedElement(null);
              }}
            >
              <IconEdit size={18} />
            </ActionIcon>

            {editMode && (
              <>
                <ActionIcon variant={tool.mode === "cursor" ? "filled" : "light"} onClick={() => setTool({ mode: "cursor", elementType: "general" })} title={i18next.t("ui.select")}>
                  <IconPointer size={18} />
                </ActionIcon>
                <ActionIcon variant={tool.mode === "draw" ? "filled" : "light"} onClick={() => setPickerOpened(true)} title={i18next.t("ui.addLayoutElement")}>
                  <IconPlus size={18} />
                </ActionIcon>
                <ActionIcon variant={tool.mode==="delete"?"filled":"light"} color="red" onClick={()=>{setTool({mode:"delete",elementType:"general"});setSelectedElement(null);}} title="Delete mode: click elements to delete, ESC to exit">
                  <IconTrash size={18} />
                </ActionIcon>
              </>
            )}

            <Divider orientation="vertical" className="lite-toolbar-divider" />
            <ActionIcon variant="light" onClick={() => setFitCounter(value => value + 1)} aria-label={i18next.t("ui.fitLayout")} title={i18next.t("ui.fitLayout")}>
              <IconFocusCentered size={19} />
            </ActionIcon>
            <ActionIcon variant="light" loading={loading} onClick={() => void loadLayout()} aria-label={i18next.t("ui.reloadLayout")} title={i18next.t("ui.reload")}>
              <IconRefresh size={19} />
            </ActionIcon>
            <ActionIcon color="teal" variant="light" loading={saving} onClick={() => void saveLayout()} aria-label={i18next.t("ui.saveLayout")} title={i18next.t("ui.save2")}>
              <IconDeviceFloppy size={19} />
            </ActionIcon>
            <ActionIcon color="blue" variant="light" onClick={exportLayout} aria-label={i18next.t("ui.exportBackup")} title={i18next.t("ui.exportBackup")}>
              <IconDownload size={19} />
            </ActionIcon>
            <ActionIcon
              color="cyan"
              variant="light"
              onClick={() => importFileRef.current?.click()}
              aria-label={i18next.t("ui.importBackup")}
              title={i18next.t("ui.importBackup")}
            >
              <IconUpload size={19} />
            </ActionIcon>

            <Divider orientation="vertical" className="lite-toolbar-divider" />

            {embeddedCommandCenter && (
              <Button
                size="xs"
                variant="light"
                color="cyan"
                leftSection={<IconServerCog size={16} />}
                onClick={() => setCommandCenterConfigOpened(true)}
                title="Configure command center"
              >
                CC Config
              </Button>
            )}

            <Button
              size="xs"
              variant={commandCenter.powerInfo?.trackVoltageOn ? "filled" : "light"}
              color={commandCenter.powerInfo?.trackVoltageOn ? "green" : "red"}
              leftSection={<IconPower size={16} />}
              disabled={wsStatus !== "connected" || !commandCenter.alive}
              onClick={() => wsApi.setTrackPower(!commandCenter.powerInfo?.trackVoltageOn)}
              title={commandCenter.powerInfo?.trackVoltageOn ? i18next.t("ui.turnTrackPowerOff") : i18next.t("ui.turnTrackPowerOn")}
            > {i18next.t("ui.power")} {commandCenter.powerInfo?.trackVoltageOn ? i18next.t("ui.on") : i18next.t("ui.off")}
            </Button>

            <Divider orientation="vertical" className="lite-toolbar-divider" />
            <Button size="xs" variant="light" color="violet" leftSection={<IconTrain size={16} />} onClick={() => onOpenLocoEditor()} title={i18next.t("ui.editLocomotives")}> {i18next.t("ui.locos")} </Button>
            <Button size="xs" variant="light" color="violet" leftSection={<WagonIcon />}
              onClick={() => setWagonEditorOpened(true)}>{i18next.t("wagon.title")}</Button>
            <Button
              data-signal-automation-button="true"
              size="xs"
              variant="light"
              color="yellow"
              leftSection={<IconTrafficLights size={16} />}
              onClick={() => setSignalLogicOpened(true)}
              title={i18next.t("ui.automaticSignalAspects")}
            >
              {i18next.t("ui.signals2")}
              <span
                data-signal-automation-state="true"
                style={{
                  marginLeft: 6,
                  fontWeight: 800,
                  fontSize: 10,
                  opacity: 0.9,
                }}
              >
                OFF
              </span>
            </Button>
            <Button size="xs" variant="light" color={hasCheckErrors ? "red" : checkCount ? "orange" : "teal"}
              leftSection={checkCount ? <IconAlertTriangle size={16} /> : <IconShieldCheck size={16} />}
              onClick={() => setIntegrityCheckOpened(true)}
              title={routeErrors[0] ?? addressWarnings[0]?.message ?? i18next.t("ui.checkAllProjectReferences")}>
              {i18next.t("ui.check")}{checkCount ? " (" + checkCount + ")" : ""}
            </Button>
            <Button variant="light" leftSection={<IconBug size={16} />} onClick={() => { const url = new URL(window.location.href); url.searchParams.delete("flowPageId"); url.hash = "debug"; openAuxiliaryWindow(url.toString(), "DCCExpressHubDebug"); }}>
              Debug
            </Button>
            {SHOW_SCREENSHOT_MENU && <LayoutScreenshotMenu layout={layout} locos={locos} addressWarnings={addressWarnings}
              onEmergencyStop={emergencyStopAndCancelSelection} />}
            <Button
              component="a"
              href={`https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=${i18next.resolvedLanguage ?? "en"}`}
              target="_blank"
              rel="noopener noreferrer"
              size="xs"
              variant="light"
              color="blue"
              leftSection={<IconBook size={16} />}
              title={i18next.t("ui.documentation")}
            >{i18next.t("ui.documentation")}</Button>
            <ActionIcon size="lg" aria-expanded={!locoPanelCollapsed} variant={locoPanelCollapsed ? "light" : "filled"} onClick={() => setLocoPanelCollapsed(value => !value)} title={i18next.t("ui.toggleLocomotivePanel")} aria-label={i18next.t("ui.toggleLocomotivePanel")}>
              <IconLayoutSidebar size={18} />
            </ActionIcon>
            <ActionIcon size="lg" aria-expanded={!propertyPanelCollapsed} variant={propertyPanelCollapsed ? "light" : "filled"} onClick={() => setPropertyPanelCollapsed(value => !value)} title={i18next.t("ui.togglePropertyPanel")} aria-label={i18next.t("ui.togglePropertyPanel")}>
              <IconLayoutSidebarRight size={18} />
            </ActionIcon>
          </Group>
        </Group>
      </Card>
      )}

      {error && <Alert color="red">{error}</Alert>}

      <div className={`lite-layout-workspace${tabletMode ? (tabletLocoPosition === "floating" ? " tablet-floating-layout" : " tablet-sidebar-layout") : ""}`} style={workspaceStyle}>
        {!locoPanelCollapsed && (
          <div
            ref={floatingPanelRef}
            className="lite-loco-panel"
            inert={blockSelectionActive}
            style={{
              opacity: blockSelectionActive ? 0.55 : 1,
              ...(tabletMode && tabletLocoPosition === "floating" && floatingCoords
                ? { left: floatingCoords.x, top: floatingCoords.y, bottom: "auto", transform: "none" }
                : {}),
            }}
          >
            {tabletMode && tabletLocoPosition === "floating" && (
              <div className="tablet-floating-grip"
                role="button" tabIndex={0} aria-label="Move locomotive controller"
                title="Drag to move the locomotive controller"
                onPointerDown={beginFloatingDrag}>
                <IconGripHorizontal size={22} stroke={2} />
              </div>
            )}
            <LocoPanel key={tabletMode ? tabletLocoPosition : "desktop"} locos={locos} tabletMode={tabletMode} hasLayoutEmergency />
          </div>
        )}

        <div className="lite-panel-resizer lite-panel-resizer-left" inert={blockSelectionActive} onPointerDown={event => { if (!blockSelectionActive) beginResize("left", event); }}>
          <button type="button" onPointerDown={event => event.stopPropagation()} onClick={() => setLocoPanelCollapsed(value => !value)} title={i18next.t("ui.toggleLocomotivePanel")} aria-label={i18next.t("ui.toggleLocomotivePanel")}>
            {locoPanelCollapsed ? <IconChevronRight size={16} /> : <IconChevronLeft size={16} />}
          </button>
        </div>

        <GamePicker open={gamePicker} close={()=>setGamePicker(false)} choose={openGame}/>
        <EconomyPanel onTransferAvailable={setCityTransferAvailable} transfer={canTransferCargo ? transfer : null} locos={locos} layout={layout} invalidate={invalidate} host={economyHost} industryId={industryDialogId} onCloseIndustry={() => { setIndustryDialogId(null); setTransfer(null); }} />
        <Card withBorder p={4} className="lite-track-card">
          <TrackCanvas
            addressWarnings={addressWarnings}
            editMode={editMode}
            onIndustryClick={setIndustryDialogId}
            onTransfer={canTransferCargo ? (blockId, address) => setTransfer({blockId, address}) : undefined}
            onBlockSelectionChange={setBlockSelectionActive}
            cancelBlockSelectionCounter={cancelBlockSelectionCounter}
            emergencyStopActive={commandCenter.powerInfo?.emergencyStop === true}
            tool={tool}
            onToolChange={setTool}
            layout={layout}
            onLayoutChange={onCanvasLayoutChange}
            onBeforeLayoutChange={beforeLayoutChange}
            selectedElement={selectedElement}
            onSelectedElementChange={handleSelectedElementChange}
            invalidateCounter={invalidateCounter}
            onInvalidate={invalidate}
            fitCounter={fitCounter}
            turnoutSelectionMode={turnoutSelectionMode}
            setBusy={setBusy}
            locos={locos}
          />
        </Card>

        <div className="lite-panel-resizer lite-panel-resizer-right" inert={blockSelectionActive} onPointerDown={event => { if (!blockSelectionActive) beginResize("right", event); }}>
          <button type="button" onPointerDown={event => event.stopPropagation()} onClick={() => setPropertyPanelCollapsed(value => !value)} title={i18next.t("ui.togglePropertyPanel")} aria-label={i18next.t("ui.togglePropertyPanel")}>
            {propertyPanelCollapsed ? <IconChevronLeft size={16} /> : <IconChevronRight size={16} />}
          </button>
        </div>

        {!propertyPanelCollapsed && (
          rightPanelMode === "loco" ? (
            <div className="lite-property-panel lite-right-loco-panel" inert={blockSelectionActive} style={{ opacity: blockSelectionActive ? 0.55 : 1 }}>
              <LocoPanel locos={locos} tabletMode={tabletMode} selectedLocoStorageKey={RIGHT_LOCO_STORAGE_KEY} hasLayoutEmergency />
            </div>
          ) : (
            <Card withBorder p="sm" className="lite-property-panel" inert={blockSelectionActive} style={{ opacity: blockSelectionActive ? 0.55 : 1 }}>
              {editMode ? (
                <>
                  <Title order={5} mb="sm">
                    {
                      selectedElement ||
                      layout
                        .getAllElements()
                        .filter(
                          element =>
                            element.selected
                        ).length >
                        1
                        ? i18next.t(
                            "ui.properties"
                          )
                        : i18next.t(
                            "ui.display"
                          )
                    }
                  </Title>
                  <LitePropertyPanel
                    movements={movementDocument}
                    locos={locos} precision={precisionMode}
                    selectedElement={selectedElement}
                    layout={layout}
                    setLayout={onCanvasLayoutChange}
                    onBeforeLayoutChange={beforeLayoutChange}
                    onLayoutEdited={commitLayoutHistory}
                    turnoutSelectionMode={turnoutSelectionMode}
                    setTurnoutSelectionMode={setTurnoutSelectionMode}
                    setBusy={setBusy}
                    invalidate={invalidate}
                    selectionRevision={
                      selectionRevision
                    }
                  />
                </>
              ) : (
                <Tabs
                  value={runtimeTab}
                  onChange={value => {
                    const nextTab: RuntimeTab =
                      value === "economy" ||
                      value === "tasks" ||
                      value === "settings" ||
                      value === "log"
                        ? value
                        : "automation";

                    setRuntimeTab(nextTab);
                    persistRuntimeTab(nextTab, tabletMode);
                  }}
                  className="lite-runtime-tabs"
                >
                  <Tabs.List grow mb="sm">
                    <Tooltip label="TaskMan" withArrow>
                      <Tabs.Tab value="tasks" aria-label="TaskMan"><IconClipboardList size={20} aria-hidden="true" /></Tabs.Tab>
                    </Tooltip>
                    <Tooltip label={i18next.t("ui.automation2")} withArrow>
                      <Tabs.Tab value="automation" aria-label={i18next.t("ui.automation2")}><IconRoute size={20} aria-hidden="true" /></Tabs.Tab>
                    </Tooltip>
                    <Tooltip label={gamesTitle()} withArrow>
                      <Tabs.Tab value="economy" aria-label={gamesTitle()}><IconDeviceGamepad2 size={21} aria-hidden="true"/></Tabs.Tab>
                    </Tooltip>
                    <Tooltip label={i18next.t("ui.settings")} withArrow>
                      <Tabs.Tab value="settings" aria-label={i18next.t("ui.settings")}><IconSettings size={20} aria-hidden="true" /></Tabs.Tab>
                    </Tooltip>
                  </Tabs.List>

                  <Tabs.Panel value="tasks" className="lite-info-tab-panel">
                    <MovementTaskManager document={movementDocument} locos={locos} layout={layout} />
                  </Tabs.Panel>

                  <Tabs.Panel value="automation" className="lite-info-tab-panel">
                    <Stack h="100%" gap="xs">
                      <Group justify="flex-end">
                        <Group gap="xs">
                          <Button
                            size="xs"
                            variant="light"
                            color="blue"
                            leftSection={<IconRoute size={15} />}
                            disabled={tabletMode}
                            onClick={() => {
                              setRoutesMovementPageId(null);
                              setRoutesOpened(true);
                            }}
                          >
                            {i18next.t("ui.routes")}
                          </Button>

                          <Button
                            size="xs"
                            variant="light"
                            color="red"
                            leftSection={<IconLockOpen size={15} />}
                            onClick={() => void forceReleaseAllSwitchManLocks()}
                          >
                            {i18next.t("ui.releaseAllTurnoutLocks")}
                          </Button>
                        </Group>
                      </Group>

                      <div style={{ flex: 1, minHeight: 0 }}>
                        <AutomationPanel
                          locos={locos}
                          scripts={automationScripts}
                          onScriptsChange={setAutomationScripts}
                          flows={automationFlow}
                          onFlowsChange={onAutomationFlowChange}
                          editorsEnabled={!tabletMode}
                          showScriptFlowTabs={!tabletMode}
                          allowCreate={!tabletMode}
                          onOpenFlowEditor={pageId => {
                            const url = new URL(window.location.href);
                            url.hash = "flows";
                            if (pageId) url.searchParams.set("flowPageId", pageId);
                            else url.searchParams.delete("flowPageId");
                            openAuxiliaryWindow(url.toString(), "DCCExpressHubFlows");
                          }}
                          movements={movementDocument}
                          onMovementsChange={setMovementDocument}
                          stationRoutes={layout.stationRoutes}
                          layout={layout}
                          stationNames={layout.stations}
                          onPersistRouteTopology={persistRouteTopology}
                          onOpenStationRoutes={(id, clone = false) => {
                            setStationEdit({ id, clone });
                          }}
                          onSelectMovementRoute={pageId => {
                            setRoutesMovementPageId(pageId);
                            setSelectMovementRouteOpened(true);
                          }}
                        />
                      </div>
                    </Stack>
                  </Tabs.Panel>

                  <Tabs.Panel value="economy" className="lite-info-tab-panel">
                    <GamePanel puzzle={puzzle} layout={layout} locos={locos} game={activeGame??"city"} pick={()=>setGamePicker(true)} host={setEconomyHost}>
                    <TimetablePanel
                      layout={layout}
                      sequences={movementDocument.sequences}
                      scripts={automationScripts}
                      movements={movementDocument.pages}
                      timetableRevision={timetableRevision}
                      editingEnabled={!tabletMode}
                      onOpenTimetable={() => setTimetableOpened(true)}
                    />
                    </GamePanel>
                  </Tabs.Panel>

                  <Tabs.Panel value="settings" className="lite-info-tab-panel">
                    <ScrollArea h="100%" type="auto" scrollbarSize={9} className="lite-info-scroll">
                      <Stack gap="sm">
                        <SensorSettingsCard onPrecision={setPrecisionMode} />
                        <SystemInfoPanel
                          status={dccExStatus}
                          wsStatus={wsStatus}
                          flashInfo={null}
                          version={version}
                          showHubInfo={false}
                        />
                      </Stack>
                    </ScrollArea>
                  </Tabs.Panel>


                </Tabs>
              )}
            </Card>
          )
        )}
      </div>

      <LayoutStatusBar
          stationReading={dccExStatus?.yd7010}
        wsStatus={wsStatus}
        emergencyStop={commandCenter.powerInfo?.emergencyStop === true}
        onEmergencyStop={emergencyStopAndCancelSelection}
        anyTrackOverload={anyTrackOverload}
        overloadedTrackNames={overloadedTrackNames}
        broadcastAudioEnabled={broadcastAudioEnabled}
        onToggleAudio={() => setBroadcastAudioEnabled(!broadcastAudioEnabled)}
        switchManModeEnabled={switchManModeState.enabled}
        switchManOwnedCount={switchManModeState.ownedAddresses.length}
        switchManModeBusy={switchManModeBusy}
        onToggleSwitchMan={() => { void toggleSwitchManMode(); }}
        blockSelectionActive={blockSelectionActive}
        rightPanelMode={rightPanelMode}
        onToggleRightPanel={() => { setRightPanelMode(value => value === "property" ? "loco" : "property"); setPropertyPanelCollapsed(false); }}
        elementCount={layout.getAllElements().length}
        locoCount={locos.length}
      />

      <AppModal
        opened={pickerOpened}
        onClose={() => setPickerOpened(false)}
        title={i18next.t("ui.addLayoutElement")}
        size="lg"
        returnFocus={false}
        centered
        draggable
        styles={{
          content: {
            height: "min(620px, calc(100dvh - 32px))",
            display: "flex",
            flexDirection: "column",
          },
          body: {
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
          },
        }}
      >
        <Tabs
          value={layoutElementPickerTab}
          onChange={value => {
            const nextValue: LayoutElementPickerTab =
              value === "decorations" || value === "industries" ? value : "railway";

            setLayoutElementPickerTab(nextValue);
            localStorage.setItem(
              LAYOUT_ELEMENT_PICKER_TAB_KEY,
              nextValue
            );
          }}
          style={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Tabs.List grow>
            <Tabs.Tab value="railway">
              {i18next.t("ui.railwayElements")}
            </Tabs.Tab>
            <Tabs.Tab value="decorations">
              {i18next.t("ui.decorations")}
            </Tabs.Tab>
            <Tabs.Tab value="industries">{cityText("cities")}</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel
            value="railway"
            pt="sm"
            style={{ flex: 1, minHeight: 0 }}
          >
            <ScrollArea h="100%" type="auto">
              <SimpleGrid cols={{ base: 2, sm: 4 }}>
                {RAILWAY_PICKER_ITEMS.map(item => (
                  <Card
                    key={item.type}
                    withBorder
                    p="xs"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ElementPreview
                      element={item.preview}
                      label={item.label}
                      width={54}
                      height={54}
                      translateX={4}
                      translateY={10}
                      onClick={() => {
                        setTool({
                          mode: "draw",
                          elementType: item.type,
                        });
                        setPickerOpened(false);
                      }}
                    />
                  </Card>
                ))}
              </SimpleGrid>
            </ScrollArea>
          </Tabs.Panel>

          <Tabs.Panel
            value="decorations"
            pt="sm"
            style={{ flex: 1, minHeight: 0 }}
          >
            <ScrollArea h="100%" type="auto">
              <SimpleGrid cols={{ base: 2, sm: 4 }}>
                {DECORATION_PICKER_ITEMS.map(item => (
                  <Card
                    key={item.type}
                    withBorder
                    p="xs"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ElementPreview
                      element={item.preview}
                      label={item.label}
                      width={54}
                      height={54}
                      translateX={4}
                      translateY={10}
                      onClick={() => {
                        setTool({
                          mode: "draw",
                          elementType: item.type,
                        });
                        setPickerOpened(false);
                      }}
                    />
                  </Card>
                ))}
              </SimpleGrid>
            </ScrollArea>
          </Tabs.Panel>
          <Tabs.Panel value="industries" pt="sm" style={{ flex: 1, minHeight: 0 }}>
            <ScrollArea h="100%" type="auto">
              <Text size="sm" c="dimmed" mb="md">{cityText("setup")}</Text>
              <SimpleGrid cols={{ base: 1, xs: 2 }}>
                {profiles.map(preset => {
                  const Icon = { Food: IconPlant2, Goods: IconPackage, Fuel: IconGasStation, terminal: IconWorld }[preset.product];
                  return <button type="button" className="ce-picker" key={preset.id}
                    style={{ borderTopColor: preset.color }}
                    onClick={() => {
                      setTool({ mode: "draw", elementType: ELEMENT_TYPES.INDUSTRY, industryPreset: preset.id });
                      setPickerOpened(false);
                    }}>
                    <span className="ce-icon" style={{ background: preset.color }}><Icon size={22} /></span>
                    <strong>{cityText(preset.id)}</strong>
                    {preset.product === "terminal" ? <span>{cityText("terminalHint")}</span> : <>
                      <span>{cityText("production")} · {cargoLabel(preset.product, "out")}</span>
                      <span>{cityText("needs")} · {cargos.filter(c => c !== preset.product).map(c => cargoLabel(c, "in")).join(" / ")}</span>
                    </>}
                  </button>;
                })}
              </SimpleGrid>
            </ScrollArea>
          </Tabs.Panel>
        </Tabs>
      </AppModal>

      <Modal
        opened={temperatureAlertOpened}
        onClose={() => setTemperatureAlertOpened(false)}
        title={i18next.t("ui.criticalHubEsp32Temperature")}
        size="sm"
        centered
      >
        <Stack>
          <Alert color="red" icon={<IconAlertTriangle size={20} />} title={i18next.t("ui.dccexpresshubTemperatureIsCritical")}>
            The ESP32 reports {dccExStatus?.chipTemperatureC?.toFixed(1) ?? "—"} °C. Check enclosure ventilation,
            nearby heat sources and sustained processor/network load.
          </Alert>
          <Text size="sm" c="dimmed"> {i18next.t("ui.thisIsTheInternalSiliconTemperatureOfTheEsp32Not")} </Text>
          <Button color="red" onClick={() => setTemperatureAlertOpened(false)}>{i18next.t("ui.acknowledge")}</Button>
        </Stack>
      </Modal>

      <EmbeddedCommandCenterConfigDialog
        opened={commandCenterConfigOpened}
        onClose={() => setCommandCenterConfigOpened(false)}
      />

      <SafetyEmergencyStopDialog />

      {wagonEditorOpened && <WagonDialog onOpenConsist={id => { setWagonEditorOpened(false); onOpenLocoEditor(id); }} onClose={() => setWagonEditorOpened(false)} />}
      <SignalLogicDialog
        opened={signalLogicOpened}
        onClose={() => setSignalLogicOpened(false)}
        layout={layout}
      />

      <IntegrityCheckDialog
        opened={integrityCheckOpened}
        onClose={() => setIntegrityCheckOpened(false)}
        layout={layout}
        locos={locos}
      />

      <RoutesDialog
        opened={routesOpened}
        onClose={() => setRoutesOpened(false)}
        mode="network"
        layout={layout}
        movements={movementDocument}
        editingMovementId={null}
        onMovementsChange={setMovementDocument}
        onPersistRouteTopology={persistRouteTopology}
        onGenerated={invalidate}
      />

      <SelectMovementRouteDialog
        opened={selectMovementRouteOpened}
        onClose={() => {
          setSelectMovementRouteOpened(false);
          setRoutesMovementPageId(null);
        }}
        layout={layout}
        movements={movementDocument}
        editingMovementId={routesMovementPageId}
        onMovementsChange={setMovementDocument}
        onPersistRouteTopology={persistRouteTopology}
      />

      <StationRouteEditorDialog
        layout={layout}
        editingRouteId={stationEdit?.id ?? null}
        clone={stationEdit?.clone}
        locos={locos}
        onClose={() => setStationEdit(null)}
        onSave={persistRouteTopology}
        onChanged={invalidate}
      />

      <TimetableDialog
        opened={timetableOpened}
        onClose={() => setTimetableOpened(false)}
        onSaved={entries => {
          setSavedTimetable(entries);
          setTimetableRevision(value => value + 1);
        }}
        scripts={automationScripts}
        movements={movementDocument.pages}
        layout={layout}
        movementDocument={movementDocument}
      />

      <FullscreenLoader visible={canvasBusy} text={canvasBusyText} />
    </Stack>
    </RouteRevision.Provider>
  );
}
