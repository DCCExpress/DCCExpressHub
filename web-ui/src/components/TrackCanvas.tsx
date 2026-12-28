import type { RouteTurnoutElement } from "../models/editor/core/LayoutView";
import { isSwitchManModeEnabled } from "../services/switchManModeRuntime";
import { wsApi } from "../services/wsApi";
import { Alert, Button, Group, Stack, Text, useMantineColorScheme } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { publishMovementStartRejection } from "@/services/movementEngine";
import type { MovementRuntimeStatePayload } from "@/domain/wsTypes";
import AppModal from "./common/AppModal";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { layoutAddressWarnings } from "@/services/layoutIntegrity";
import { drawAddressWarnings, warningAt, type WarningMarker } from "./track-canvas/trackCanvasWarnings";
import { useTranslation } from "react-i18next";

import { IndustryElement } from "../models/editor/elements/IndustryElement";
import { BaseElement } from "../models/editor/core/BaseElement";
import { isTurnoutElement } from "../models/editor/core/LayoutView";
import TrackTurnoutDoubleElement from "../models/editor/elements/TrackTurnoutDoubleElement";
import {
  TrackTurnoutThreeWayElement,
} from "../models/editor/elements/TrackTurnoutThreeWayElement";
import { EmergencyButtonElement } from "../models/editor/elements/EmergencyButtonElement";
import { AutomationButtonElement } from "../models/editor/elements/AutomationButtonElement";
import { AudioButtonElement } from "../models/editor/elements/AudioButtonElement";
import type { Loco } from "@domain/types";
import { BlockElement } from "../models/editor/elements/BlockElement";
import { getTrainTrackingState, subscribeTrainTrackingState } from "../services/trainTrackingRuntime";
import { loadAutomationMovement } from "../services/automationApi";
import { loadMovementRouteCandidates, applyMovementRouteCandidate, type MovementRouteCandidate } from "../services/movementRouteCatalog";
import { currentRouteTable } from "@/services/clientRouteGraphCache";
import { routeBlockNames, routeIssue, routeStartCheck } from "./routes/routeValidation";
import { createMovementPage } from "../domain/movement";

import { useLocoTasks } from "../layout/loco-panel/useLocoTasks";
import { quickRouteBlockReason, quickRouteError } from "../services/locoTaskStatus";
import { activateDriveToBlockLoco, registerDriveToBlockCanvas, setDriveToBlockSelectionActive } from "../services/driveToBlockSelection";
import { getTrackCanvasHitElement } from "./track-canvas/trackCanvasRuntimeHitTest";
import { RouteButtonElement } from "../models/editor/elements/RouteButtonElement";
import { TrackSignalElement } from "../models/editor/elements/TrackSignalElement";
import { TrackLevelCrossingElement } from "../models/editor/elements/TrackLevelCrossingElement";
import { EditorTool } from "../models/editor/types/EditorTypes";
import { subscribeCanvasImageCache } from "../models/editor/rendering/ImageCache";
import { useCommandCenter } from "../context/CommandCenterContext";
import { useEditorSettings } from "../context/EditorSettingsContext";
import { fastClockStore } from "../services/fastClockStore";
import {
  hasMovingMovementBlockRuntime,
  subscribeMovementBlockRuntime,
} from "../services/movementBlockRuntime";
import {
  getBlockTargetLocoAddress,
} from "../services/blockTargetLocoRuntime";

import {
  hasTrainTrackingPredictions,
  subscribeTrainTrackingPredictions,
} from "../services/trainTrackingPredictionRuntime";
import { wsClient } from "../services/wsClient";
import { subscribeRailComSensorChanges } from "../services/railComSensorRuntime";
import "../styles/TrackCanvas.css";

import {
  clamp,
  createCursorElement,
  closeTrackCanvasSignalAspectPopover,
  closeTrackCanvasDoubleTurnoutPopover,
  centerLayoutInView,
  drawScene,
  TrackCanvasBlockLocoPicker,
  TrackCanvasSignalAspectPopover,
  TrackCanvasDoubleTurnoutPopover,
  handleTrackCanvasClickableDown,
  handleTrackCanvasClickableUp,
  fitLayoutToView,
  getAllLayoutElements,
  getDistance,
  getMidpoint,
  handleTrackCanvasKeyDown,
  handleTrackCanvasMouseDown,
  handleTrackCanvasMouseMove,
  handleTrackCanvasWheel,
  getSelectionRect,
  loadSavedViewState,
  openTrackCanvasSignalAspectPopover,
  openTrackCanvasDoubleTurnoutPopover,
  registerTrackCanvasEventListeners,
  reopenTrackCanvasSignalAspectPopover,
  reopenTrackCanvasDoubleTurnoutPopover,
  saveViewState,
  screenToGrid,
  stopTrackCanvasInteraction,
  syncClockElementsWithFastClock,
  type CanvasSize,
  type DoubleTurnoutPopoverState,
  type DragState,
  type PanState,
  type PinchState,
  type PointerPanState,
  type SelectionState,
  type SignalAspectPopoverState,
  type TouchPoint,
  type TrackCanvasProps,
  type ViewState,
} from "./track-canvas";

export default function TrackCanvas({
  addressWarnings,
  editMode = false,
  onIndustryClick,
  onTransfer,
  onBlockSelectionChange,
  cancelBlockSelectionCounter = 0,
  emergencyStopActive = false,
  tool,
  onToolChange,
  layout,
  onLayoutChange,
  onBeforeLayoutChange,
  selectedElement,
  onSelectedElementChange,
  invalidateCounter,
  onInvalidate,
  fitCounter,
  centerCounter = 0,
  viewStorageKey,
  turnoutSelectionMode,
  setBusy,
  locos,
}: TrackCanvasProps) {
  const { t, i18n } = useTranslation();
  const industryClickRef = useRef(onIndustryClick);
  industryClickRef.current = onIndustryClick;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const warnings = useMemo(() => addressWarnings ?? layoutAddressWarnings(layout),
    [addressWarnings, layout, i18n.resolvedLanguage]);
  const warningMarkers = useRef<WarningMarker[]>([]);
  const { settings } = useEditorSettings();
  useLayoutEffect(() => {
    if (canvasRef.current) canvasRef.current.title = "";
  }, [warnings, settings.showLayoutWarnings]);
  const { colorScheme } = useMantineColorScheme();
  const commandCenter = useCommandCenter();
  // Event listeners are installed once; read current visibility from a ref.
  const visibilityRef = useRef(settings);
  visibilityRef.current = settings;

  const [mouseGrid, setMouseGrid] = useState({ x: 0, y: 0 });
  const [hoverGrid, setHoverGrid] = useState<{ x: number; y: number } | null>(null);
  const [currentCursor, setCurrentCursor] = useState<BaseElement | null>(null);
  const paintRef = useRef<() => void>(() => {});
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({ width: 0, height: 0 });
  const [locoPickerOpen, setLocoPickerOpen] = useState(false);
  const [driveToBlockError, setDriveToBlockError] = useState<{ title: string; reason: string; action: string } | null>(null);
  const [blockPopupPoint, setBlockPopupPoint] = useState({ x: 0, y: 0 });
  const [selectedBlock, setSelectedBlock] = useState<BlockElement | null>(null);
  const [driveBlockLocos, setDriveBlockLocos] = useState<Record<string, number>>({});
  const driveBlockLocosRef = useRef(driveBlockLocos);
  driveBlockLocosRef.current = driveBlockLocos;
  useEffect(() => wsClient.on("blockStateChanged", data => {
    const next: Record<string, number> = {};
    for (const [id, block] of Object.entries(data)) {
      if (!block || typeof block !== "object") continue;
      const item = block as { blockId?: string; locoAddress?: number };
      if (typeof item.locoAddress === "number" && item.locoAddress > 0)
        next[String(item.blockId ?? id)] = item.locoAddress;
    }
    driveBlockLocosRef.current = next;
    setDriveBlockLocos(next);
  }), []);
  useEffect(() => subscribeTrainTrackingState(() => requestDraw()), []);
  const driveDestinationAvailable = (blockId: number) =>
    !getTrainTrackingState().locos.some(item => item.currentBlockId === blockId) &&
    !((driveBlockLocosRef.current[String(blockId)] ?? 0) > 0) &&
    !(getBlockTargetLocoAddress(blockId) > 0);

  const [blockSelection, setBlockSelection] = useState<{ loco: Loco; sourceId: number; routes: MovementRouteCandidate[] } | null>(null);
  const blockSelectionRef = useRef<{ loco: Loco; sourceId: number; routes: MovementRouteCandidate[] } | null>(null);
  const blockSelectionBusyRef = useRef(false);
  const onBlockSelectionChangeRef = useRef(onBlockSelectionChange);
  onBlockSelectionChangeRef.current = onBlockSelectionChange;

  const exitBlockSelection = () => {
    blockSelectionRef.current = null;
    setBlockSelection(null);
    onBlockSelectionChangeRef.current?.(false);
    setDriveToBlockSelectionActive(false);
    canvasRef.current && (canvasRef.current.style.cursor = "default");
  };

  const taskFor = useLocoTasks();
  const watchedAddress = blockSelection?.loco.address ?? (locoPickerOpen ? selectedBlock?.locoAddress : 0);
  const [, refreshSpeed] = useState(0);
  useEffect(() => {
    if (!watchedAddress) return;
    return wsClient.on("locoState", ({ loco }) => {
      if (loco.address === watchedAddress) refreshSpeed(n => n + 1);
    });
  }, [watchedAddress]);

  const quickRouteIssue = (address: number) => {
    const reason = quickRouteBlockReason(taskFor(address), wsClient.getLatestLocoState(address)?.speed);
    return reason ? t("ui." + reason) : null;
  };
  const blockReason = watchedAddress ? quickRouteIssue(watchedAddress) : null;
  // Another panel or client can start a task while the destinations are loading.
  // Once submitted, our own driver events must not cancel the accepted request.
  useEffect(() => {
    if (blockReason && blockSelection && blockSelectionRef.current === blockSelection && !blockSelectionBusyRef.current) {
      exitBlockSelection();
      publishMovementStartRejection(blockSelection.loco, blockReason);
    }
  }, [blockReason, blockSelection]);

  const startBlockSelection = async (loco: Loco) => {
    if (editModeRef.current || blockSelectionRef.current) return;
    const issue = quickRouteIssue(loco.address);
    if (issue) { publishMovementStartRejection(loco, issue); return; }
    const tracking = getTrainTrackingState();
    const current = tracking.locos.find(item => item.locoAddress === loco.address);
    const sourceId = current?.currentBlockId;
    if (!tracking.enabled || !tracking.active || !tracking.ready ||
        current?.confidence !== "certain" || sourceId == null) {
      const hu = (i18n.resolvedLanguage ?? i18n.language).toLowerCase().startsWith("hu");
      const reason = !tracking.enabled
        ? (hu ? "A Train Tracking ki van kapcsolva." : "Train Tracking is disabled.")
        : (!tracking.active || !tracking.ready)
          ? (hu ? "A Train Tracking még nem aktív vagy nem áll készen." : "Train Tracking is not active or ready.")
          : !current
            ? (hu ? "A kiválasztott mozdony nem szerepel a követett mozdonyok között." : "The selected locomotive is not registered for tracking.")
            : sourceId == null
              ? (hu ? "A mozdony aktuális blokkja ismeretlen." : "The locomotive's current block is unknown.")
              : (hu ? "A mozdony pozíciója nem megerősített." : "The locomotive's position is not confirmed.");
      setDriveToBlockError({
        title: hu ? "Drive to Block – indítás letiltva" : "Drive to Block – start blocked",
        reason,
        action: hu
          ? "Ellenőrizd és engedélyezd a Train Trackinget, majd nézd meg, hogy a mozdony a megfelelő blokkban szerepel-e megerősített (Certain) pozícióval. A művelet nem indult el."
          : "Check and enable Train Tracking, then verify the locomotive has the correct current block with confirmed (Certain) position. No movement was started.",
      });
      return;
    }
    // Lock the editor while the asynchronously loaded destinations are prepared.
    const state = { loco, sourceId, routes: [] as MovementRouteCandidate[] };
    blockSelectionRef.current = state;
    setBlockSelection(state);
    onBlockSelectionChangeRef.current?.(true);
    setDriveToBlockSelectionActive(true);
    try {
      const routes = await loadMovementRouteCandidates(await loadAutomationMovement());
      if (blockSelectionRef.current !== state) return;
      const check = routeStartCheck(layoutRef.current);
      const paths = routes.filter(route =>
        route.fromBlockId === sourceId && route.toBlockId !== sourceId &&
        route.locoDirection !== "unknown" && route.blockPath.length >= 2);
      const next = { ...state, routes: paths.filter(route => !check(route)) };
      if (!next.routes.length) {
        publishMovementStartRejection(loco, paths.map(check).find(Boolean) ?? "No reachable destination in the route topology.");
        exitBlockSelection();
        return;
      }
      blockSelectionRef.current = next;
      setBlockSelection(next);
    } catch (error) {
      publishMovementStartRejection(loco, error instanceof Error ? error.message : String(error));
      exitBlockSelection();
    }
  };

  const selectDestination = (hit: BaseElement | null) => {
    const state = blockSelectionRef.current;
    if (!state) return false;
    if (blockSelectionBusyRef.current) return true;
    const issue = quickRouteIssue(state.loco.address);
    if (issue) {
      exitBlockSelection();
      publishMovementStartRejection(state.loco, issue);
      return true;
    }
    if (!(hit instanceof BlockElement) || !state.routes.some(route => route.toBlockId === hit.id)) {
      exitBlockSelection();
      return true;
    }
    if (!driveDestinationAvailable(hit.id)) {
      publishMovementStartRejection(state.loco, "Destination block is occupied or has a target locomotive.");
      return true;
    }
    const candidates = state.routes.filter(route => route.toBlockId === hit.id);
    const live = getTrainTrackingState();
    const current = live.locos.find(item => item.locoAddress === state.loco.address);
    if (!live.enabled || !live.active || !live.ready || current?.confidence !== "certain" ||
        current.currentBlockId !== state.sourceId) {
      publishMovementStartRejection(state.loco, "Locomotive position changed. Select Drive to Block again.");
      exitBlockSelection();
      return true;
    }
    const table = currentRouteTable(layout);
    const name = routeBlockNames(layout);
    const candidatePages = candidates.map(route => {
      const page = applyMovementRouteCandidate(createMovementPage(), route);
      page.id = `quick-route-loco-${state.loco.address}`;
      page.name = `Quick route · #${state.loco.address} · ${route.blockPath.map(block => block.name).join(" → ")}`;
      page.expectedLocoAddress = state.loco.address;
      return page;
    });
    const check = routeStartCheck(layout);
    const pages = candidatePages.filter(page => !routeIssue(page.routeRef, table, name, check));
    if (!pages.length) {
      publishMovementStartRejection(state.loco, routeIssue(candidatePages[0]?.routeRef, table, name, check)!);
      exitBlockSelection();
      return true;
    }
    blockSelectionBusyRef.current = true;
    // Drive to Block takes its initial speed from this locomotive's settings.
    // Older locomotive entries default to step 20.
    const preferredSpeed = state.loco.cruisingSpeed ?? 20;
    for (const page of pages)
      page.speed = Math.max(1, Math.min(Math.round(preferredSpeed),
        state.loco.maxSpeed > 0 ? state.loco.maxSpeed : 126, 126));
    const requestId = `driver-start-${Date.now()}-${state.loco.address}`;
    const taskId = `driver-${state.loco.address}-${Date.now()}`;
    void wsApi.request("trainDriverCommand",
      { requestId, action: "startAuto", taskId, candidates: pages },
      "trainDriverResponse", response => response.requestId === requestId, 10000
    ).then(response => {
      if (!response.ok) throw new Error(quickRouteError(response.error || "Train Driver rejected the task", t));
      activateDriveToBlockLoco(state.loco.id);

      exitBlockSelection();
    }).catch(error => {
      publishMovementStartRejection({ name: pages[0]?.name ?? state.loco.name },
        error instanceof Error ? error.message : String(error));
      exitBlockSelection();
    }).finally(() => { blockSelectionBusyRef.current = false; });
    return true;
  };
  // A local or externally reported E-STOP always leaves target-selection mode.
  // The counter handles repeated E-STOP commands while power is already stopped.
  useEffect(() => {
    if (blockSelectionRef.current) exitBlockSelection();
  }, [cancelBlockSelectionCounter, emergencyStopActive]);

  const selectDestinationRef = useRef(selectDestination);
  selectDestinationRef.current = selectDestination;
  const beginBlockSelectionRef = useRef(startBlockSelection);
  beginBlockSelectionRef.current = startBlockSelection;
  useEffect(() => registerDriveToBlockCanvas(loco => {
    void beginBlockSelectionRef.current(loco);
  }), []);

  const [signalAspectPopover, setSignalAspectPopover] =
    useState<SignalAspectPopoverState>({
      opened: false,
      x: 0,
      y: 0,
      signal: null,
      previews: null,
    });

  const [doubleTurnoutPopover, setDoubleTurnoutPopover] =
    useState<DoubleTurnoutPopoverState>({
      opened: false,
      x: 0,
      y: 0,
      turnout: null,
    });

  const touchMoving = useRef(false);
  const drawRafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const turnoutSelectionModeRef = useRef(false);
  const touchPointsRef = useRef<Map<number, TouchPoint>>(new Map());
  const viewRef = useRef<ViewState>(
    loadSavedViewState(viewStorageKey)
  );
  const panRef = useRef<PanState>({ isPanning: false, lastX: 0, lastY: 0 });
  const dragRef = useRef<DragState>({
    isDraggingElement: false,
    elementId: null,
    startMouseGridX: 0,
    startMouseGridY: 0,
    startElementX: 0,
    startElementY: 0,
    draggedElements: [],
  });
  const selectionRef = useRef<SelectionState>({
    isSelecting: false,
    additive: false,
    startGridX: 0,
    startGridY: 0,
    endGridX: 0,
    endGridY: 0,
  });
  const pointerPanRef = useRef<PointerPanState>({
    activePointerId: null,
    isTouchPanning: false,
  });
  const pinchRef = useRef<PinchState>({
    isPinching: false,
    pointer1Id: null,
    pointer2Id: null,
    startDistance: 0,
    startScale: 1,
    worldCenterX: 0,
    worldCenterY: 0,
  });

  const layoutRef = useRef(layout);
  const toolRef = useRef(tool);
  const editModeRef = useRef(editMode);
  const selectedElementRef = useRef<BaseElement | null>(selectedElement);
  const currentCursorRef = useRef<BaseElement | null>(currentCursor);
  const pendingCopiedCursorRef = useRef<BaseElement | null>(null);
  const signalAspectPopoverRef = useRef(signalAspectPopover);
  const doubleTurnoutPopoverRef = useRef(doubleTurnoutPopover);
  const commandCenterRef = useRef(commandCenter);
  const pressedClickableRef = useRef<BaseElement | null>(null);

  // Runtime popup taps are tracked from pointerdown to pointerup.
  // This prevents a small finger movement from re-hit-testing another element
  // and prevents the same tap from falling through into a newly opened popup.
  const pendingRuntimePopupTapRef = useRef<{
    pointerId: number;
    element:
      | IndustryElement
      | AutomationButtonElement
      | TrackSignalElement
      | TrackTurnoutDoubleElement
      | RouteTurnoutElement | TrackTurnoutThreeWayElement;
    automationMode?: AutomationButtonElement["mode"];
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  // Some mobile browsers still emit compatibility mouse events after touch.
  // Ignore those briefly so a touch cannot also execute the desktop mouse path.
  const suppressMouseUntilRef = useRef(0);

  const requestDraw = useCallback(() => {
    if (drawRafRef.current !== null) {
      return;
    }

    drawRafRef.current = window.requestAnimationFrame(() => {
      drawRafRef.current = null;

      if (!mountedRef.current) {
        return;
      }

      paintRef.current();
    });
  }, []);

  useEffect(() => wsClient.on("powerInfo", info => {
    const active = info.emergencyStop === true;
    if (EmergencyButtonElement.emergencyActive !== active) {
      EmergencyButtonElement.emergencyActive = active;
      requestDraw();
    }
  }), [requestDraw]);

  const invalidate = useCallback(() => {
    requestDraw();
  }, [requestDraw]);

  const persistView = () => {
    saveViewState(viewRef.current, viewStorageKey);
  };

  const openSignalAspectPopover = (
    signal: TrackSignalElement,
    clientX: number,
    clientY: number
  ) => {
    openTrackCanvasSignalAspectPopover(
      setSignalAspectPopover,
      signal,
      clientX,
      clientY
    );
  };

  const closeSignalAspectPopover = () => {
    closeTrackCanvasSignalAspectPopover(setSignalAspectPopover);
  };

  const reopenSignalAspectPopover = (
    signal: TrackSignalElement,
    clientX: number,
    clientY: number
  ) => {
    reopenTrackCanvasSignalAspectPopover(
      setSignalAspectPopover,
      signal,
      clientX,
      clientY
    );
  };

  const openDoubleTurnoutPopover = (
    turnout: TrackTurnoutDoubleElement | RouteTurnoutElement | TrackTurnoutThreeWayElement,
    clientX: number,
    clientY: number
  ) => {
    openTrackCanvasDoubleTurnoutPopover(
      setDoubleTurnoutPopover,
      turnout,
      clientX,
      clientY
    );
  };

  const closeDoubleTurnoutPopover = () => {
    closeTrackCanvasDoubleTurnoutPopover(setDoubleTurnoutPopover);
  };

  const reopenDoubleTurnoutPopover = (
    turnout: TrackTurnoutDoubleElement | RouteTurnoutElement | TrackTurnoutThreeWayElement,
    clientX: number,
    clientY: number
  ) => {
    reopenTrackCanvasDoubleTurnoutPopover(
      setDoubleTurnoutPopover,
      turnout,
      clientX,
      clientY
    );
  };

  const setRouteTurnoutsMarked = (rb: RouteButtonElement, redraw = true) => {
    const elems = layoutRef.current.getAllElements();
    for (const elem of elems) {
      const isRouteTurnout =
        isTurnoutElement(elem) ||
        elem instanceof TrackTurnoutDoubleElement ||
        elem instanceof TrackTurnoutThreeWayElement;

      if (isRouteTurnout) {
        const found = rb.routeTurnouts.find(e => e.turnoutId === elem.id);
        elem.marked = Boolean(found);
      }
    }

    if (redraw) invalidate();
  };

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      if (drawRafRef.current !== null) {
        window.cancelAnimationFrame(drawRafRef.current);
        drawRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    commandCenterRef.current = commandCenter;
  }, [commandCenter]);

  useEffect(() => {
    const applyTurnoutRuntime = (
      address: number,
      physicalValue: boolean,
      outputMode: "accessory" | "extended" | "vpin" | "dccex-turnout" = "accessory",
      displayOnly = false
    ) => {
      for (const element of layout.getAllElements()) {
        if (
          isTurnoutElement(element) &&
          element.outputMode === outputMode &&
          element.turnoutAddress === address
        ) {
          element.turnoutClosed = physicalValue;
          continue;
        }

        if (
          (
            element instanceof TrackTurnoutDoubleElement ||
            element instanceof TrackTurnoutThreeWayElement
          ) &&
          element.outputMode === outputMode
        ) {
          if (element.turnout1Address === address) {
            element.turnout1Closed = physicalValue;
          }

          if (element.turnout2Address === address) {
            element.turnout2Closed = physicalValue;
          }
        }
      }

      // Every physical turnout/accessory event may change which legacy
      // RouteButton is active. Recalculate immediately and redraw.
      if (doubleTurnoutPopoverRef.current.opened) {
        setDoubleTurnoutPopover(previous => previous.opened ? { ...previous } : previous);
      }
      if (!displayOnly) layout.checkRoutes();
      invalidate();
    };

    const unsubscribeTurnout =
      wsClient.on("turnoutChanged", data => {
        applyTurnoutRuntime(
          data.address,
          data.closed,
          data.outputMode ?? "accessory"
        );
      });

    const unsubscribeAccessory =
      wsClient.on("accessoryChanged", data => {
        applyTurnoutRuntime(
          data.address,
          data.active
        );
      });

    const unsubscribeDisplay = wsClient.on("turnoutDisplayRestored", data => {
      applyTurnoutRuntime(data.address, data.closed, data.outputMode, true);
    });
    const unsubscribeStatus = wsClient.subscribeStatus(status => {
      if (status !== "connected" && doubleTurnoutPopoverRef.current.opened) {
        closeDoubleTurnoutPopover();
      }
    });

    return () => {
      unsubscribeTurnout();
      unsubscribeAccessory();
      unsubscribeDisplay();
      unsubscribeStatus();
    };
  }, [layout, invalidate]);

  useEffect(() => {
    signalAspectPopoverRef.current = signalAspectPopover;
  }, [signalAspectPopover]);

  useEffect(() => {
    doubleTurnoutPopoverRef.current = doubleTurnoutPopover;
  }, [doubleTurnoutPopover]);

  useEffect(() => {
    return subscribeCanvasImageCache(() => {
      onInvalidate();
    });
  }, [onInvalidate]);

  // RailCom badges must update on Detected/Lost and when snapshots reset.
  // One shared cache coalesces repeated reports without constant redraws.
  useEffect(() => {
    layout.setReservedRoutesVisible(settings.showReservedRoutes);
    invalidate();
  }, [layout, settings.showReservedRoutes, invalidate]);

  useEffect(() => {
    if (!settings.showPlannedRoutes) {
      layout.setPlannedRoutes([]);
      invalidate();
      return;
    }
    const active = new Map<string, NonNullable<MovementRuntimeStatePayload["plannedLegs"]>>();
    const update = (state: MovementRuntimeStatePayload) => {
      if (state.status === "running" && state.plannedLegs?.length) {
        active.set(state.pageId, state.plannedLegs);
      } else active.delete(state.pageId);
    };
    const draw = () => {
      if (layout.setPlannedRoutes([...active.values()].flat())) invalidate();
    };
    let pending = "";
    const changed = wsClient.on("movementStateChanged", state => {
      update(state);
      draw();
    });
    const replace = (states: MovementRuntimeStatePayload[]) => {
      active.clear();
      states.forEach(update);
      draw();
    };
    const snapshot = wsClient.on("movementSnapshot", data => replace(data.states));
    const response = wsClient.on("movementResponse", data => {
      if (pending && data.requestId === pending && data.ok && data.extra?.states) {
        pending = "";
        replace(data.extra.states);
      }
    });
    const status = wsClient.subscribeStatus(value => {
      pending = "";
      if (value !== "connected") return replace([]);
      pending = globalThis.crypto?.randomUUID?.() ?? `plan-${Date.now()}-${Math.random()}`;
      wsApi.movementCommand(pending, "snapshot");
    });
    return () => { changed(); snapshot(); response(); status(); };
  }, [layout, settings.showPlannedRoutes, invalidate]);

  useEffect(() => {
    let pending = "";
    const apply = (leases: unknown[], routes: unknown[]) => {
      layout.setDispatcherRoutes(leases, routes);
      invalidate();
    };
    const changed = wsClient.on("dispatcherChanged", data => {
      if (!Array.isArray(data.leases) || !Array.isArray(data.routes)) return;
      pending = "";
      apply(data.leases, data.routes);
    });
    const snapshot = wsClient.on("dispatcherResponse", data => {
      if (!pending || data.requestId !== pending || data.action !== "snapshot" || !data.ok) return;
      pending = "";
      if (Array.isArray(data.extra?.leases) && Array.isArray(data.extra.routes)) {
        apply(data.extra.leases, data.extra.routes);
      }
    });
    const status = wsClient.subscribeStatus(value => {
      if (value !== "connected") {
        pending = "";
        apply([], []);
        return;
      }
      pending = globalThis.crypto?.randomUUID?.() ?? `canvas-${Date.now()}-${Math.random()}`;
      wsClient.send({ type: "dispatcherCommand", data: { action: "snapshot", requestId: pending } });
    });
    return () => { changed(); snapshot(); status(); };
  }, [layout, invalidate]);

  useEffect(() => subscribeRailComSensorChanges(invalidate), [invalidate]);

  useEffect(() => {
    void fastClockStore.ensureLoaded();

    return fastClockStore.subscribe(() => {
      invalidate();
    });
  }, [invalidate]);

  useEffect(() => {
    return subscribeMovementBlockRuntime(() => {
      invalidate();
    });
  }, [invalidate]);

  useEffect(() => {
    return subscribeTrainTrackingPredictions(
      () => {
        invalidate();
      }
    );
  }, [invalidate]);

  useEffect(() => {
    return wsClient.on("locoState", () => {
      /*
       * Block direction markers use the authoritative locomotive runtime
       * speed/direction cache. Redraw immediately when that live state changes
       * so manual throttle changes are reflected without waiting for an
       * unrelated layout/runtime event.
       */
      invalidate();
    });
  }, [invalidate]);

  // Level-crossing lamps use Date.now() to calculate their blink phase.
  // The canvas itself is otherwise event-driven, so without a periodic redraw
  // the mobile runtime view only appears to blink when some unrelated runtime
  // event (for example sensorSnapshot) happens.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const elements =
        layoutRef.current
          .getAllElements();

      const liveLocoMoving =
        elements.some(
          element => {
            if (
              !(element instanceof BlockElement)
            ) {
              return false;
            }

            const displayLocoAddress =
              element.locoAddress > 0
                ? element.locoAddress
                : getBlockTargetLocoAddress(
                    element.id
                  );

            return (
              displayLocoAddress > 0 &&
              (
                wsClient.getLatestLocoState(
                  displayLocoAddress
                )?.speed ??
                0
              ) > 0
            );
          }
        );

      const needsBlinkRedraw =
        elements.some(element => element instanceof IndustryElement && element.animating) ||
        EmergencyButtonElement.emergencyActive && elements.some(element => element instanceof EmergencyButtonElement) ||
        hasMovingMovementBlockRuntime() ||
        hasTrainTrackingPredictions() ||
        liveLocoMoving ||
        elements.some(e => e.locked && (isTurnoutElement(e) || e instanceof TrackTurnoutDoubleElement || e instanceof TrackTurnoutThreeWayElement)) ||
        elements.some(
          element =>
            element instanceof TrackLevelCrossingElement &&
            element.lightsEnabled &&
            element.blinkingEnabled
        );

      if (needsBlinkRedraw) {
        requestDraw();
      }
    }, 500);

    return () => {
      window.clearInterval(timer);
    };
  }, [requestDraw]);


  useEffect(() => {
    layoutRef.current = layout;
    onSelectedElementChange(null);
    layout.unselectAll();
  }, [layout, onSelectedElementChange]);

  useEffect(() => {
    toolRef.current = tool;
    layout.unselectAll();
    setHoverGrid(null);
  }, [tool, layout]);

  useEffect(() => {
    editModeRef.current = editMode;
    setHoverGrid(null);

    if (editMode) {
      if (signalAspectPopoverRef.current.opened) {
        closeSignalAspectPopover();
      }

      if (doubleTurnoutPopoverRef.current.opened) {
        closeDoubleTurnoutPopover();
      }
    }
  }, [editMode]);

  useEffect(() => {
    if (selectedElementRef.current instanceof RouteButtonElement) {
      const elems = layoutRef.current.getAllElements();
      elems.forEach(elem => {
        elem.marked = false;
      });
    }

    selectedElementRef.current = selectedElement;
    setHoverGrid(null);
  }, [selectedElement]);

  useEffect(() => {
    currentCursorRef.current = currentCursor;
  }, [currentCursor]);

  useEffect(() => {
    if (fitCounter === 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    fitLayoutToView(layoutRef.current, viewRef.current, rect.width, rect.height);
    persistView();
    invalidate();
  }, [fitCounter]);

  useEffect(() => {
    if (centerCounter === 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    centerLayoutInView(layoutRef.current, viewRef.current, rect.width, rect.height);
    persistView();
    invalidate();
  }, [centerCounter]);

  useEffect(() => {
    if (selectedElement) {
      layout.setSelected(selectedElement);
    } else {
      const hasAnySelected = getAllLayoutElements(layout).some(el => el.selected);
      if (!hasAnySelected) {
        layout.unselectAll();
      }
    }

    invalidate();
  }, [selectedElement, layout, invalidate]);

  useEffect(() => {
    onSelectedElementChange(null);
  }, [tool, onSelectedElementChange]);

  useEffect(() => {
    if (tool.mode !== "draw") {
      setCurrentCursor(null);
      layoutRef.current.unselectAll();
      return;
    }

    const pendingCopiedCursor =
      pendingCopiedCursorRef.current;

    if (
      pendingCopiedCursor &&
      pendingCopiedCursor.type ===
        tool.elementType
    ) {
      pendingCopiedCursorRef.current =
        null;

      pendingCopiedCursor.selected =
        true;

      canvasRef.current?.focus();

      setCurrentCursor(
        pendingCopiedCursor
      );

      return;
    }

    const cursor = createCursorElement(tool);
    if (!cursor) { setCurrentCursor(null); return; }
    cursor.selected = true;
    canvasRef.current?.focus();
    setCurrentCursor(cursor);
  }, [tool]);


  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.focus();

    const parent = canvas.parentElement;
    if (!parent) return;

    const updateSize = () => {
      const width = parent.clientWidth, height = parent.clientHeight;
      setCanvasSize(old => old.width === width && old.height === height ? old : {width, height});
    };

    updateSize();

    const ro = new ResizeObserver(() => {
      if (signalAspectPopoverRef.current.opened) {
        closeSignalAspectPopover();
      }

      if (doubleTurnoutPopoverRef.current.opened) {
        closeDoubleTurnoutPopover();
      }

      updateSize();
    });

    ro.observe(parent);

    return () => {
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    turnoutSelectionModeRef.current = turnoutSelectionMode;

    const elems = layoutRef.current.getAllElements();

    if (turnoutSelectionMode) {
      for (const elem of elems) {
        elem.enabled =
          isTurnoutElement(elem) ||
          elem instanceof TrackTurnoutDoubleElement ||
          elem instanceof TrackTurnoutThreeWayElement;
      }

      if (selectedElementRef.current instanceof RouteButtonElement) {
        setRouteTurnoutsMarked(selectedElementRef.current);
      }
    } else {
      for (const elem of elems) {
        elem.enabled = true;
        elem.marked = false;
      }
    }
  }, [turnoutSelectionMode]);

  const paint = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvasSize.width <= 0 || canvasSize.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;

    // Assigning either dimension resets the bitmap even when its size is unchanged.
    const width = Math.floor(canvasSize.width * dpr);
    const height = Math.floor(canvasSize.height * dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (canvas.style.width !== canvasSize.width + "px") canvas.style.width = canvasSize.width + "px";
    if (canvas.style.height !== canvasSize.height + "px") canvas.style.height = canvasSize.height + "px";

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (selectedElementRef.current instanceof RouteButtonElement) {
      setRouteTurnoutsMarked(selectedElementRef.current, false);
    }

    syncClockElementsWithFastClock(layout);

    drawScene(
      ctx,
      canvasSize.width,
      canvasSize.height,
      editMode,
      colorScheme,
      viewRef.current,
      mouseGrid,
      tool,
      hoverGrid,
      currentCursor,
      layout,
      settings,
      dragRef.current.elementId ?? 0,
      selectedElement ?? undefined,
      getSelectionRect(selectionRef.current),
      turnoutSelectionMode,
      locos || []
    );
    if (blockSelection) {
      ctx.save();
      ctx.setTransform(
        dpr * viewRef.current.scale, 0, 0, dpr * viewRef.current.scale,
        dpr * viewRef.current.offsetX, dpr * viewRef.current.offsetY
      );
      ctx.lineWidth = 1 / (dpr * viewRef.current.scale);
      for (const block of layout.blocks.elements) {
        if (!(block instanceof BlockElement) || !block.visible) continue;
        const isSource = block.id === blockSelection.sourceId;
        const isDestination = driveDestinationAvailable(block.id) &&
          blockSelection.routes.some(route => route.toBlockId === block.id);
        if (!isSource && !isDestination) continue;
        // FROM is yellow; reachable destination blocks are lime.
        ctx.strokeStyle = isSource ? "#ffd43b" : "#82c91e";
        const bounds = block.getBounds();
        ctx.strokeRect(bounds.x * layout.gridSize, bounds.y * layout.gridSize,
          bounds.width * layout.gridSize, bounds.height * layout.gridSize);
      }
      ctx.restore();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    warningMarkers.current = settings.showLayoutWarnings
      ? drawAddressWarnings(ctx, warnings, viewRef.current, layout.gridSize)
      : [];
    ctx.restore();
  };

  // Paint directly from the latest committed props. Pan, zoom and live updates
  // share a single pending frame without re-rendering the React control tree.
  useLayoutEffect(() => { paintRef.current = paint; });
  useLayoutEffect(() => {
    requestDraw();
  }, [
    canvasSize,
    editMode,
    colorScheme,
    tool,
    currentCursor,
    layout,
    requestDraw,
    mouseGrid,
    hoverGrid,
    invalidateCounter,
    warnings,
    selectedElement,
    settings,
    turnoutSelectionMode,
    blockSelection,
    driveBlockLocos,
    locos,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (ev: WheelEvent) => {
      handleTrackCanvasWheel(ev, {
        canvas,
        view: viewRef.current,
        isSignalAspectPopoverOpen: signalAspectPopoverRef.current.opened,
        closeSignalAspectPopover,
        persistView,
        invalidate,
      });
    };

    const handleClickableDown = (
      hitElement: BaseElement | null,
      ev: MouseEvent | PointerEvent
    ): boolean => {
      const handled = handleTrackCanvasClickableDown(
        hitElement,
        ev,
        {
          layout: layoutRef.current,
          t,
          commandCenterLocked: commandCenterRef.current.locked,
          setBusy,
          invalidate,
        }
      );
      if (handled) {
        pressedClickableRef.current = hitElement;
        invalidate();
      }
      return handled;
    };

    const handleClickableUp = (
      hitElement: BaseElement | null,
      ev: MouseEvent | PointerEvent
    ): boolean => {
      const pressedElement = pressedClickableRef.current ?? hitElement;
      pressedClickableRef.current = null;
      const handled = handleTrackCanvasClickableUp(pressedElement, ev);
      if (handled) {
        invalidate();
      }
      return handled;
    };

    const handleMouseDown = (ev: MouseEvent) => {
      if (Date.now() < suppressMouseUntilRef.current) {
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }

      if (blockSelectionRef.current && ev.button === 0) {
        const rect = canvas.getBoundingClientRect();
        const grid = screenToGrid(ev.clientX - rect.left, ev.clientY - rect.top,
          viewRef.current, layoutRef.current.gridSize);
        selectDestinationRef.current(getTrackCanvasHitElement(layoutRef.current, grid.x, grid.y, false, visibilityRef.current.showBuildings, visibilityRef.current.showEconomyCards, visibilityRef.current.showLabels));
        ev.preventDefault();
        return;
      }
      if (!editModeRef.current && ev.button === 0 && industryClickRef.current) {
        const rect = canvas.getBoundingClientRect();
        const grid = screenToGrid(ev.clientX - rect.left, ev.clientY - rect.top, viewRef.current, layoutRef.current.gridSize);
        const hit = getTrackCanvasHitElement(layoutRef.current, grid.x, grid.y, false, visibilityRef.current.showBuildings, visibilityRef.current.showEconomyCards, visibilityRef.current.showLabels);
        if (hit instanceof IndustryElement) { ev.preventDefault(); industryClickRef.current(hit.id); return; }
      }
      handleTrackCanvasMouseDown(ev, {
        canvas,
        layoutRef,
        toolRef,
        viewRef,
        editModeRef,
        turnoutSelectionModeRef,
        selectedElementRef,
        showBuildings: visibilityRef.current.showBuildings,
        showEconomyCards: visibilityRef.current.showEconomyCards,
        showLabels: visibilityRef.current.showLabels,
        currentCursorRef,
        signalAspectPopoverRef,
        doubleTurnoutPopoverRef,
        panRef,
        dragRef,
        selectionRef,
        setSelectedBlock,
        setLocoPickerOpen,
        setBlockPopupPoint,
        setRouteTurnoutsMarked,
        onInvalidate,
        onBeforeLayoutChange,
        onLayoutChange,
        onSelectedElementChange,
        openSignalAspectPopover,
        reopenSignalAspectPopover,
        closeSignalAspectPopover,
        openDoubleTurnoutPopover,
        reopenDoubleTurnoutPopover,
        closeDoubleTurnoutPopover,
        handleClickableDown,
        invalidate,
        t,
      });
    };

    const handleMouseMove = (ev: MouseEvent) => {
      const title = warningAt(warningMarkers.current, ev.offsetX, ev.offsetY);
      if (canvas.title !== title) canvas.title = title;
      handleTrackCanvasMouseMove(ev, {
        showBuildings: visibilityRef.current.showBuildings,
        showEconomyCards: visibilityRef.current.showEconomyCards,
        showLabels: visibilityRef.current.showLabels,
        canvas,
        layoutRef,
        toolRef,
        viewRef,
        currentCursorRef,
        panRef,
        selectionRef,
        dragRef,
        editModeRef,
        setMouseGrid,
        setHoverGrid,
        persistView,
        invalidate,
      });
      if (blockSelectionRef.current) {
        const rect = canvas.getBoundingClientRect();
        const grid = screenToGrid(ev.clientX - rect.left, ev.clientY - rect.top,
          viewRef.current, layoutRef.current.gridSize);
        const hit = getTrackCanvasHitElement(layoutRef.current, grid.x, grid.y, false, visibilityRef.current.showBuildings, visibilityRef.current.showEconomyCards, visibilityRef.current.showLabels);
        canvas.style.cursor = hit instanceof BlockElement &&
          driveDestinationAvailable(hit.id) &&
          blockSelectionRef.current.routes.some(route => route.toBlockId === hit.id)
          ? "pointer" : "default";
      }
    };

    const stopInteraction = () => {
      stopTrackCanvasInteraction({
        canvas,
        showBuildings: visibilityRef.current.showBuildings,
        showEconomyCards: visibilityRef.current.showEconomyCards,
        showLabels: visibilityRef.current.showLabels,
        layoutRef,
        dragRef,
        panRef,
        selectionRef,
        currentCursorRef,
        setHoverGrid,
        onSelectedElementChange,
        onLayoutChange,
        persistView,
        invalidate,
      });
    };

    const handleMouseUp = (ev: MouseEvent) => {
      if (Date.now() < suppressMouseUntilRef.current) {
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }

      if (!editModeRef.current && ev.button === 0) {
        const rect = canvas.getBoundingClientRect();
        const mouseX = ev.clientX - rect.left;
        const mouseY = ev.clientY - rect.top;
        const grid = screenToGrid(
          mouseX,
          mouseY,
          viewRef.current,
          layoutRef.current.gridSize
        );
        const hitElement = getTrackCanvasHitElement(layoutRef.current, grid.x, grid.y, editModeRef.current, visibilityRef.current.showBuildings, visibilityRef.current.showEconomyCards, visibilityRef.current.showLabels);
        handleClickableUp(hitElement, ev);
        return;
      }

      stopInteraction();
    };

    const handleMouseLeave = () => {
      canvas.title = "";
      if (pressedClickableRef.current) {
        handleClickableUp(pressedClickableRef.current, new MouseEvent("mouseup"));
      }
      stopInteraction();
      setHoverGrid(null);
    };

    const handleContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
    };

    const handlePointerDown = (ev: PointerEvent) => {
      if (ev.pointerType !== "touch") return;

      ev.preventDefault();
      ev.stopPropagation();
      suppressMouseUntilRef.current = Date.now() + 1000;

      if (
        pendingRuntimePopupTapRef.current &&
        pendingRuntimePopupTapRef.current.pointerId !== ev.pointerId
      ) {
        pendingRuntimePopupTapRef.current = null;
      }

      const currentLayout = layoutRef.current;
      const currentTool = toolRef.current;
      const rect = canvas.getBoundingClientRect();
      const mouseX = ev.clientX - rect.left;
      const mouseY = ev.clientY - rect.top;

      touchPointsRef.current.set(ev.pointerId, { x: mouseX, y: mouseY });

      const grid = screenToGrid(
        mouseX,
        mouseY,
        viewRef.current,
        currentLayout.gridSize
      );

      const hitElement = getTrackCanvasHitElement(currentLayout, grid.x, grid.y, editModeRef.current, visibilityRef.current.showBuildings, visibilityRef.current.showEconomyCards, visibilityRef.current.showLabels);

      if (!editModeRef.current) {
        if (blockSelectionRef.current) {
          selectDestinationRef.current(hitElement);
          return;
        }
        if (hitElement instanceof EmergencyButtonElement) {
          hitElement.press();
          return;
        }
        if (hitElement instanceof AutomationButtonElement && touchPointsRef.current.size === 1) {
          // A drag, pinch or remote change of action during a tap must not start trains.
          pendingRuntimePopupTapRef.current = { pointerId: ev.pointerId, element: hitElement,
            automationMode: hitElement.mode, startX: mouseX, startY: mouseY, moved: false };
          try { canvas.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
          return;
        }
        if (hitElement instanceof AudioButtonElement) {
          hitElement.press(() => {
            invalidate();
          });

          try {
            canvas.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }

          return;
        }

        if (hitElement instanceof BlockElement) {
          ev.stopPropagation();
          setSelectedBlock(hitElement);
          setBlockPopupPoint({ x: ev.clientX, y: ev.clientY });

          window.setTimeout(() => {
            setLocoPickerOpen(true);
          }, 100);

          try {
            canvas.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }

          return;
        }

        if (hitElement instanceof IndustryElement && industryClickRef.current) {
          pendingRuntimePopupTapRef.current = { pointerId: ev.pointerId, element: hitElement, startX: mouseX, startY: mouseY, moved: false };
          try { canvas.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
          return;
        }
        if (hitElement instanceof TrackSignalElement) {
          if (doubleTurnoutPopoverRef.current.opened) {
            closeDoubleTurnoutPopover();
          }

          pendingRuntimePopupTapRef.current = {
            pointerId: ev.pointerId,
            element: hitElement,
            startX: mouseX,
            startY: mouseY,
            moved: false,
          };

          try {
            canvas.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }

          return;
        }

        if (
          hitElement instanceof TrackTurnoutDoubleElement ||
          hitElement instanceof TrackTurnoutThreeWayElement || (isTurnoutElement(hitElement) && isSwitchManModeEnabled())
        ) {
          if (signalAspectPopoverRef.current.opened) {
            closeSignalAspectPopover();
          }

          pendingRuntimePopupTapRef.current = {
            pointerId: ev.pointerId,
            element: hitElement,
            startX: mouseX,
            startY: mouseY,
            moved: false,
          };

          try {
            canvas.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }

          return;
        }

        if (signalAspectPopoverRef.current.opened) {
          closeSignalAspectPopover();
          return;
        }

        if (doubleTurnoutPopoverRef.current.opened) {
          closeDoubleTurnoutPopover();
          return;
        }

        if (currentTool.mode === "cursor") {
          if (handleClickableDown(hitElement, ev)) {
            try {
              canvas.setPointerCapture(ev.pointerId);
            } catch {
              // ignore
            }

            return;
          }
        }
      }

      const points = Array.from(touchPointsRef.current.entries());

      if (points.length === 1) {
        pointerPanRef.current.activePointerId = ev.pointerId;
        pointerPanRef.current.isTouchPanning = true;
        panRef.current.isPanning = true;
        panRef.current.lastX = ev.clientX;
        panRef.current.lastY = ev.clientY;
        pinchRef.current.isPinching = false;
        pinchRef.current.pointer1Id = null;
        pinchRef.current.pointer2Id = null;
        canvas.style.cursor = "grabbing";
      } else if (points.length === 2) {
        const [p1, p2] = points;
        if (!p1 || !p2) return;

        const pt1 = p1[1];
        const pt2 = p2[1];
        const midpoint = getMidpoint(pt1, pt2);
        const startDistance = getDistance(pt1, pt2);

        if (startDistance > 0) {
          pinchRef.current.isPinching = true;
          pinchRef.current.pointer1Id = p1[0];
          pinchRef.current.pointer2Id = p2[0];
          pinchRef.current.startDistance = startDistance;
          pinchRef.current.startScale = viewRef.current.scale;
          pinchRef.current.worldCenterX =
            (midpoint.x - viewRef.current.offsetX) / viewRef.current.scale;
          pinchRef.current.worldCenterY =
            (midpoint.y - viewRef.current.offsetY) / viewRef.current.scale;
          pointerPanRef.current.isTouchPanning = false;
          pointerPanRef.current.activePointerId = null;
          panRef.current.isPanning = false;
        }
      }

      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (ev.pointerType !== "touch") return;

      suppressMouseUntilRef.current = Date.now() + 1000;

      const rect = canvas.getBoundingClientRect();
      const mouseX = ev.clientX - rect.left;
      const mouseY = ev.clientY - rect.top;

      touchPointsRef.current.set(ev.pointerId, { x: mouseX, y: mouseY });

      const pendingPopupTap = pendingRuntimePopupTapRef.current;
      if (
        pendingPopupTap &&
        pendingPopupTap.pointerId === ev.pointerId
      ) {
        const dx = mouseX - pendingPopupTap.startX;
        const dy = mouseY - pendingPopupTap.startY;

        if (Math.hypot(dx, dy) > 12) {
          pendingPopupTap.moved = true;
        }

        ev.preventDefault();
        ev.stopPropagation();
        return;
      }

      if (editModeRef.current) {
        const currentLayout = layoutRef.current;
        const grid = screenToGrid(
          mouseX,
          mouseY,
          viewRef.current,
          currentLayout.gridSize
        );

        setMouseGrid(prev =>
          prev.x === grid.x && prev.y === grid.y
            ? prev
            : { x: grid.x, y: grid.y }
        );
      }

      if (pinchRef.current.isPinching) {
        const id1 = pinchRef.current.pointer1Id;
        const id2 = pinchRef.current.pointer2Id;
        if (id1 == null || id2 == null) return;

        const pt1 = touchPointsRef.current.get(id1);
        const pt2 = touchPointsRef.current.get(id2);
        if (!pt1 || !pt2) return;

        ev.preventDefault();

        const midpoint = getMidpoint(pt1, pt2);
        const distance = getDistance(pt1, pt2);

        if (pinchRef.current.startDistance > 0 && distance > 0) {
          const zoomFactor = distance / pinchRef.current.startDistance;
          const newScale = clamp(pinchRef.current.startScale * zoomFactor, 0.2, 4);

          viewRef.current.scale = newScale;
          viewRef.current.offsetX =
            midpoint.x - pinchRef.current.worldCenterX * newScale;
          viewRef.current.offsetY =
            midpoint.y - pinchRef.current.worldCenterY * newScale;

          touchMoving.current = true;
          invalidate();
        }

        return;
      }

      if (!pointerPanRef.current.isTouchPanning) return;
      if (pointerPanRef.current.activePointerId !== ev.pointerId) return;

      ev.preventDefault();

      const dx = ev.clientX - panRef.current.lastX;
      const dy = ev.clientY - panRef.current.lastY;

      if (!dx && !dy) return;
      panRef.current.lastX = ev.clientX;
      panRef.current.lastY = ev.clientY;
      viewRef.current.offsetX += dx;
      viewRef.current.offsetY += dy;

      touchMoving.current = true;
      invalidate();
    };

    const finishTouchView = () => {
      if (!touchMoving.current) return;
      touchMoving.current = false;
      persistView();
    };

    const handlePointerUp = (ev: PointerEvent) => {
      if (ev.pointerType !== "touch") return;
      finishTouchView();

      ev.preventDefault();
      ev.stopPropagation();
      suppressMouseUntilRef.current = Date.now() + 1000;

      const pendingPopupTap = pendingRuntimePopupTapRef.current;

      if (
        pendingPopupTap &&
        pendingPopupTap.pointerId === ev.pointerId
      ) {
        pendingRuntimePopupTapRef.current = null;
        touchPointsRef.current.delete(ev.pointerId);

        pointerPanRef.current.activePointerId = null;
        pointerPanRef.current.isTouchPanning = false;
        panRef.current.isPanning = false;

        try {
          canvas.releasePointerCapture(ev.pointerId);
        } catch {
          // ignore
        }

        if (!pendingPopupTap.moved) {
          const popupElement = pendingPopupTap.element;
          if (popupElement instanceof AutomationButtonElement) {
            if (!editModeRef.current && popupElement.mode === pendingPopupTap.automationMode) popupElement.press();
            return;
          }
          const popupClientX = ev.clientX;
          const popupClientY = ev.clientY;

          // Wait until the browser has finished the complete tap/click
          // compatibility sequence. The popup must not exist while that
          // originating gesture is still being dispatched.
          window.setTimeout(() => {
            if (!mountedRef.current) {
              return;
            }

            if (popupElement instanceof IndustryElement) { industryClickRef.current?.(popupElement.id); return; }
            if (popupElement instanceof TrackSignalElement) {
              if (doubleTurnoutPopoverRef.current.opened) {
                closeDoubleTurnoutPopover();
              }

              if (signalAspectPopoverRef.current.opened) {
                reopenSignalAspectPopover(
                  popupElement,
                  popupClientX,
                  popupClientY
                );
              } else {
                openSignalAspectPopover(
                  popupElement,
                  popupClientX,
                  popupClientY
                );
              }

              return;
            }

            if (signalAspectPopoverRef.current.opened) {
              closeSignalAspectPopover();
            }

            const currentRect = canvas.getBoundingClientRect();
            const turnoutBounds = popupElement.getBounds();

            const turnoutCenterWorldX =
              (
                turnoutBounds.x +
                turnoutBounds.width / 2
              ) *
              layoutRef.current.gridSize;

            const turnoutCenterClientX =
              currentRect.left +
              viewRef.current.offsetX +
              turnoutCenterWorldX *
                viewRef.current.scale;

            if (doubleTurnoutPopoverRef.current.opened) {
              reopenDoubleTurnoutPopover(
                popupElement,
                turnoutCenterClientX,
                popupClientY
              );
            } else {
              openDoubleTurnoutPopover(
                popupElement,
                turnoutCenterClientX,
                popupClientY
              );
            }
          }, 50);
        }

        return;
      }

      const rect = canvas.getBoundingClientRect();

      if (!editModeRef.current) {
        const mouseX = ev.clientX - rect.left;
        const mouseY = ev.clientY - rect.top;
        const grid = screenToGrid(
          mouseX,
          mouseY,
          viewRef.current,
          layoutRef.current.gridSize
        );
        const hitElement = getTrackCanvasHitElement(layoutRef.current, grid.x, grid.y, editModeRef.current, visibilityRef.current.showBuildings, visibilityRef.current.showEconomyCards, visibilityRef.current.showLabels);
        handleClickableUp(hitElement, ev);
      }

      touchPointsRef.current.delete(ev.pointerId);
      const remaining = Array.from(touchPointsRef.current.entries());

      if (pinchRef.current.isPinching) {
        pinchRef.current.isPinching = false;
        pinchRef.current.pointer1Id = null;
        pinchRef.current.pointer2Id = null;

        if (remaining.length === 1) {
          const [id, pt] = remaining[0]!;
          pointerPanRef.current.activePointerId = id;
          pointerPanRef.current.isTouchPanning = true;
          panRef.current.isPanning = true;
          panRef.current.lastX = pt.x + rect.left;
          panRef.current.lastY = pt.y + rect.top;
        }
      } else if (pointerPanRef.current.activePointerId === ev.pointerId) {
        pointerPanRef.current.activePointerId = null;
        pointerPanRef.current.isTouchPanning = false;
        panRef.current.isPanning = false;
      }

      if (touchPointsRef.current.size === 0) {
        pointerPanRef.current.activePointerId = null;
        pointerPanRef.current.isTouchPanning = false;
        pinchRef.current.isPinching = false;
        pinchRef.current.pointer1Id = null;
        pinchRef.current.pointer2Id = null;
        stopInteraction();
      } else {
        persistView();
        invalidate();
      }

      try {
        canvas.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    };

    const handlePointerCancel = (ev: PointerEvent) => {
      if (ev.pointerType !== "touch") return;
      finishTouchView();

      suppressMouseUntilRef.current = Date.now() + 1000;

      if (
        pendingRuntimePopupTapRef.current?.pointerId === ev.pointerId
      ) {
        pendingRuntimePopupTapRef.current = null;
      }

      if (pressedClickableRef.current) {
        handleClickableUp(pressedClickableRef.current, ev);
      }

      touchPointsRef.current.delete(ev.pointerId);
      pointerPanRef.current.activePointerId = null;
      pointerPanRef.current.isTouchPanning = false;
      pinchRef.current.isPinching = false;
      pinchRef.current.pointer1Id = null;
      pinchRef.current.pointer2Id = null;
      stopInteraction();

      try {
        canvas.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    };

    return registerTrackCanvasEventListeners(
      canvas,
      {
        handleWheel,
        handleMouseDown,
        handleMouseLeave,
        handleContextMenu,
        handleMouseMove,
        handleMouseUp,
        handlePointerDown,
        handlePointerMove,
        handlePointerUp,
        handlePointerCancel,
      }
    );
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && editModeRef.current && toolRef.current.mode === "delete") {
        event.preventDefault();
        onToolChange?.({mode:"cursor",elementType:"general"});
        return;
      }
      if (blockSelectionRef.current && event.key === "Escape") {
        exitBlockSelection();
        event.preventDefault();
        return;
      }
      handleTrackCanvasKeyDown(event, {
        canvasRef,
        layoutRef,
        toolRef,
        editModeRef,
        currentCursorRef,
        selectedElementRef,
        pendingCopiedCursorRef,
        viewRef,
        setCurrentCursor,
        onToolChange,
        onBeforeLayoutChange,
        onLayoutChange,
        onSelectedElementChange,
        closeSignalAspectPopover,
        persistView,
        invalidate,
      });
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <>
      <canvas tabIndex={0} ref={canvasRef} className="track-canvas" />

      <AppModal
        opened={driveToBlockError !== null}
        onClose={() => setDriveToBlockError(null)}
        title={driveToBlockError?.title ?? "Drive to Block"}
        centered
        draggable
        closeOnClickOutside={false}
        size="md"
        zIndex={1100}
      >
        {driveToBlockError && <Stack gap="md">
          <Alert color="orange" icon={<IconAlertTriangle size={20} />}>
            <Text size="sm">{driveToBlockError.reason}</Text>
          </Alert>
          <Text size="sm">{driveToBlockError.action}</Text>
          <Group justify="flex-end">
            <Button onClick={() => setDriveToBlockError(null)}>OK</Button>
          </Group>
        </Stack>}
      </AppModal>

      <TrackCanvasSignalAspectPopover
        state={signalAspectPopover}
        onClose={closeSignalAspectPopover}
      />

      <TrackCanvasDoubleTurnoutPopover
        state={doubleTurnoutPopover}
        onClose={closeDoubleTurnoutPopover}
      />

      <TrackCanvasBlockLocoPicker
        onTransfer={onTransfer}
        opened={locoPickerOpen}
        locos={locos}
        selectedBlock={selectedBlock}
        popupX={blockPopupPoint.x}
        popupY={blockPopupPoint.y}
        onClose={() => setLocoPickerOpen(false)}
        routeBlockedReason={blockReason}
        onBeginBlockSelection={startBlockSelection}
        blockSelectionActive={blockSelection !== null}
      />
    </>
  );
}
