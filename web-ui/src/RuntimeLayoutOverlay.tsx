import { useTranslation } from "react-i18next";
import i18next from "i18next";
import { ActionIcon, Alert, Box, Center, Group, Loader } from "@mantine/core";
import { showNotification } from "@mantine/notifications";
import { IconArrowsMaximize, IconCrosshair, IconPlayerStop } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";

import type { Loco } from "@domain/types";
import FullscreenLoader from "@/components/FullscreenLoader";
import TrackCanvas from "@/components/TrackCanvas";
import { useCommandCenter } from "@/context/CommandCenterContext";
import type { BaseElement } from "./models/editor/core/BaseElement";
import { isTurnoutElement, LayoutView } from "@/models/editor/core/LayoutView";
import { TrackLevelCrossingElement } from "./models/editor/elements/TrackLevelCrossingElement";
import { TrackSensorElement } from "./models/editor/elements/TrackSensorElement";
import { TrackSignalElement } from "./models/editor/elements/TrackSignalElement";
import { BlockElement } from "./models/editor/elements/BlockElement";
import { ButtonElement } from "./models/editor/elements/ButtonElement";
import { AutomationButtons } from "./components/movement/AutomationButtons";
import TrackTurnoutDoubleElement from "./models/editor/elements/TrackTurnoutDoubleElement";
import { TrackTurnoutThreeWayElement } from "./models/editor/elements/TrackTurnoutThreeWayElement";
import { getCanvasImage } from "@/models/editor/rendering/ImageCache";
import type { EditorTool } from "@/models/editor/types/EditorTypes";
import { wsApi } from "@/services/wsApi";
import { wsClient, type WsConnectionStatus } from "@/services/wsClient";
import { getSwitchManModeState } from "@/services/switchManModeRuntime";

const CURSOR_TOOL: EditorTool = { mode: "cursor", elementType: "general" };
type RuntimeLayoutOverlayProps = { locos: Loco[]; open: boolean; embedded?: boolean };

export default function RuntimeLayoutOverlay({ locos, open, embedded = false }: RuntimeLayoutOverlayProps) {
  useTranslation();
  const commandCenter = useCommandCenter();
  const [layout, setLayout] = useState(() => new LayoutView());
  const [selectedElement, setSelectedElement] = useState<BaseElement | null>(null);
  const [invalidateCounter, setInvalidateCounter] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>(wsClient.getStatus());
  const [canvasBusy, setCanvasBusy] = useState(false);
  const [canvasBusyText, setCanvasBusyText] = useState("Loading...");
  const [fitCounter, setFitCounter] = useState(0);
  const [centerCounter, setCenterCounter] = useState(0);

  const invalidate = useCallback(() => setInvalidateCounter(value => value + 1), []);
  const setBusy = useCallback((busy: boolean, text?: string) => {
    setCanvasBusy(busy);
    if (text) setCanvasBusyText(text);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/layout", { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(i18next.t("ui.theLayoutCouldNotBeLoadedFromTheExCsb1"));
        return response.json();
      })
      .then(data => {
        if (cancelled) return;
        const nextLayout = LayoutView.fromJSON(data);
        nextLayout.checkRoutes();
        setLayout(nextLayout);
      })
      .catch(loadError => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : String(loadError));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => wsClient.subscribeStatus(setWsStatus), []);

  // Keep tablet/mobile turnout lock indicators in sync with the authoritative
  // backend, just like the full Layout Page does.
  useEffect(() => {
    const applyLocks = (raw: unknown) => {
      const ownId = getSwitchManModeState().ownerId;
      const lockColors = new Map<number, "red" | "yellow" | "white">();
      if (Array.isArray(raw)) for (const item of raw) {
        const address = Number(item?.address);
        const ownerId = typeof item?.ownerId === "string" ? item.ownerId : "";
        if (!Number.isInteger(address) || address < 1 || address > 32767) continue;
        lockColors.set(address, ownerId === ownId ? "white"
          : /^(movement|dispatcher|timetable|script|flow):/.test(ownerId) ? "red" : "yellow");
      }
      let changed = false;
      for (const element of layout.getAllElements()) {
        const addresses = isTurnoutElement(element)
          ? [element.turnoutAddress]
          : element instanceof TrackTurnoutDoubleElement || element instanceof TrackTurnoutThreeWayElement
            ? [element.turnout1Address, element.turnout2Address] : [];
        if (!addresses.length) continue;
        const colors = addresses.map(address => lockColors.get(address)).filter(
          (value): value is "red" | "yellow" | "white" => value !== undefined);
        const locked = colors.length > 0;
        const color = colors.includes("red") ? "red" : colors.includes("yellow") ? "yellow" : "white";
        if (element.locked !== locked || element.lockIndicatorColor !== color) {
          element.locked = locked;
          element.lockIndicatorColor = color;
          changed = true;
        }
      }
      if (changed) invalidate();
    };
    const unsubscribe = wsClient.subscribeMessages(message => {
      const raw = message as unknown as { type?: string; data?: { action?: string; locks?: unknown; extra?: { locks?: unknown } } };
      if (raw.type === "switchManChanged") applyLocks(raw.data?.locks);
      else if (raw.type === "switchManResponse" && raw.data?.action === "snapshot")
        applyLocks(raw.data?.extra?.locks);
    });
    const requestSnapshot = () => {
      wsClient.send({ type: "switchManCommand", data: {
        requestId: `tablet-switchman-snapshot-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        action: "snapshot"
      } });
    };
    const unsubscribeStatus = wsClient.subscribeStatus(status => {
      if (status === "connected") requestSnapshot();
    });
    if (wsClient.isConnected()) requestSnapshot();
    const timer = window.setInterval(() => {
      if (layout.getAllElements().some(element => element.locked)) invalidate();
    }, 450);
    return () => { unsubscribe(); unsubscribeStatus(); window.clearInterval(timer); };
  }, [layout, invalidate]);

  useEffect(() => { for (const loco of locos) if (loco.image) getCanvasImage(loco.image); }, [locos]);

  useEffect(() => wsClient.on("error", data => {
    if (data.message === "track_power_off") {
      showNotification({ color: "red", title: i18next.t("ui.trackPowerIsOff"), message: i18next.t("ui.turnPowerOnBeforeOperatingATurnout") });
    } else if (data.message === "turnout_address_out_of_range") {
      showNotification({ color: "red", title: i18next.t("ui.invalidTurnoutAddress"), message: i18next.t("ui.useALinearDccAccessoryAddressBetween1And2048") });
    }
  }), []);

  useEffect(() => wsClient.on("turnoutChanged", data => {
    for (const element of layout.getAllElements()) {
      if (isTurnoutElement(element) && element.outputMode === (data.outputMode ?? "accessory") && element.turnoutAddress === data.address) {
        element.turnoutClosed = data.closed;
      } else if ((element instanceof TrackTurnoutDoubleElement || element instanceof TrackTurnoutThreeWayElement) && element.outputMode === (data.outputMode ?? "accessory")) {
        if (element.turnout1Address === data.address) element.turnout1Closed = data.closed;
        if (element.turnout2Address === data.address) element.turnout2Closed = data.closed;
      }
    }
    layout.checkRoutes();
    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("sensorChanged", data => {
    for (const element of layout.getAllElements()) if (element instanceof TrackSensorElement && element.address === data.address) element.on = data.on;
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

  // useEffect(() => wsClient.on("accessoryChanged", data => {
  //   for (const element of layout.getAllElements()) {
  //     if (element instanceof TrackSignalElement && element.outputMode === "accessory" && element.address <= data.address && element.lastAddress >= data.address) {
  //       element.setValue(data.address, data.active);
  //     } else if (element instanceof ButtonElement && element.outputMode === "accessory" && element.address === data.address) {
  //       element.on = data.active === element.activeValue;
  //     } else if (element instanceof TrackLevelCrossingElement && element.basicAccessoryAddress === data.address) {
  //       element.barrierClosed = data.active === element.basicAccessoryClosedValue;
  //     }
  //   }
  //   invalidate();
  // }), [layout, invalidate]);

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
      if (element instanceof TrackSignalElement && element.signalOutput.protocol === "vpin") {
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

  useEffect(() => wsClient.on("signalAspectChanged", data => {
    for (const element of layout.getAllElements()) {
      if (element instanceof TrackSignalElement && element.signalOutput.protocol === "dccext" && element.signalOutput.address === data.address) {
        element.setCurrentStateByAspect(data.aspect);
      }
    }
    invalidate();
  }), [layout, invalidate]);

  useEffect(() => wsClient.on("blockStateChanged", data => {
    const blocks = layout.getAllElements().filter((element): element is BlockElement => element instanceof BlockElement);
    for (const block of blocks) block.locoAddress = 0;
    for (const [wireBlockId, state] of Object.entries(data)) {
      const blockId = Number(wireBlockId);
      if (!Number.isInteger(blockId) || blockId < 1 || blockId > 0xffff) continue;
      const block = blocks.find(item => item.id === blockId);
      if (!block) continue;
      block.locoAddress = state.locoAddress ?? locos.find(loco => loco.id === state.locoId)?.address ?? 0;
    }
    invalidate();
  }), [layout, locos, invalidate]);

  useEffect(() => {
    if (wsStatus === "connected") {
      wsApi.getLayoutRuntimeSnapshot();
      return;
    }
    // Disconnected sensors are unknown, not a retained visual ON.
    for (const element of layout.getAllElements()) {
      if (element instanceof TrackSensorElement) element.on = false;
    }
    invalidate();
  }, [wsStatus, layout, invalidate]);
  useEffect(() => {
    if (!open || loading || error) return;
    const frame = window.requestAnimationFrame(() => invalidate());
    return () => window.cancelAnimationFrame(frame);
  }, [open, loading, error, invalidate]);
  useEffect(() => { if (!open) { setFitCounter(0); setCenterCounter(0); } }, [open]);

  if (!open) return null;
  if (loading) return <Center className={embedded ? "tablet-runtime-layout-overlay" : "mobile-runtime-layout-overlay"}><Loader /></Center>;
  if (error) return <Box className={embedded ? "tablet-runtime-layout-overlay" : "mobile-runtime-layout-overlay"} p="md"><Alert color="red">{error}</Alert></Box>;

  return (
    <>
      <Box className={embedded ? "tablet-runtime-layout-overlay" : "mobile-runtime-layout-overlay"}>
        <Box className="mobile-runtime-layout-canvas">
          <AutomationButtons layout={layout} locos={locos} invalidate={invalidate} />
          <TrackCanvas
            editMode={false}
            tool={CURSOR_TOOL}
            layout={layout}
            onLayoutChange={setLayout}
            selectedElement={selectedElement}
            onSelectedElementChange={setSelectedElement}
            invalidateCounter={invalidateCounter}
            onInvalidate={invalidate}
            fitCounter={fitCounter}
            centerCounter={centerCounter}
            viewStorageKey="dcc-express.mobile.trackCanvas.view"
            turnoutSelectionMode={false}
            setBusy={setBusy}
            locos={locos}
          />
        </Box>
      </Box>
      {open && <Group className={embedded ? "tablet-layout-tools" : "mobile-layout-tools"} gap="xs" wrap="nowrap">
        <ActionIcon size={52} radius="xl" variant="filled" color="cyan" aria-label={i18next.t("ui.centerLayoutView")} title={i18next.t("ui.centerLayoutView")} onClick={() => setCenterCounter(value => value + 1)}>
          <IconCrosshair size={25} />
        </ActionIcon>
        <ActionIcon size={52} radius="xl" variant="filled" color="teal" aria-label={i18next.t("ui.fitLayoutView")} title={i18next.t("ui.fitLayoutView")} onClick={() => setFitCounter(value => value + 1)}>
          <IconArrowsMaximize size={25} />
        </ActionIcon>
        <ActionIcon
          size={52}
          radius="xl"
          variant={commandCenter.powerInfo?.emergencyStop ? "filled" : "light"}
          color={commandCenter.powerInfo?.emergencyStop ? "red" : "gray"}
          className={commandCenter.powerInfo?.emergencyStop ? "blinkBadge" : ""}
          aria-label={commandCenter.powerInfo?.emergencyStop ? i18next.t("ui.clearEmergencyStop") : i18next.t("ui.emergencyStop")}
          title={commandCenter.powerInfo?.emergencyStop ? i18next.t("ui.clearEmergencyStop") : i18next.t("ui.emergencyStop")}
          onClick={() => wsApi.emergencyStop()}
        >
          <IconPlayerStop size={27} />
        </ActionIcon>
      </Group>}
      <FullscreenLoader visible={open && canvasBusy} text={canvasBusyText} />
    </>
  );
}
