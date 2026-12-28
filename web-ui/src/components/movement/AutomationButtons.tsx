import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { showNotification } from "@mantine/notifications";
import { useCommandCenter } from "@/context/CommandCenterContext";
import type { Loco } from "@/domain/domainTypes";
import type { MovementDocument } from "@/domain/movement";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import { AutomationButtonElement, automationButtonMode } from "@/models/editor/elements/AutomationButtonElement";
import { loadAutomationMovement } from "@/services/automationApi";
import { currentRouteTable } from "@/services/clientRouteGraphCache";
import { publishMovementStartRejection } from "@/services/movementEngine";
import { sequenceCommand } from "@/services/sequenceCommands";
import {
  getSequentialMovementStates, hasSequenceSnapshot, subscribeSequentialMovementStates,
} from "@/services/sequentialMovementStates";
import { useRouteTable } from "../routes/RouteIssue";
import { reviewSequence, routeBlockNames, routeStartCheck, stationRouteIssue } from "../routes/routeValidation";
import { useMovementTranslation } from "./movementI18n";
import { useStationStarts } from "./useStationStarts";

type Props = {
  layout: LayoutView;
  locos: Loco[];
  movements?: MovementDocument;
  invalidate: () => void;
};

function liveMode() {
  return automationButtonMode(getSequentialMovementStates(), hasSequenceSnapshot());
}

// Avoid station planning and extra subscriptions on layouts without these buttons.
export function AutomationButtons(props: Props) {
  const buttons = props.layout.buttons.elements.filter((item): item is AutomationButtonElement =>
    item instanceof AutomationButtonElement);
  return buttons.length ? <Controller {...props} buttons={buttons} /> : null;
}

function Controller({ layout, locos, movements, buttons, invalidate }: Props & { buttons: AutomationButtonElement[] }) {
  const mt = useMovementTranslation();
  const { powerInfo } = useCommandCenter();
  const mode = useSyncExternalStore(subscribeSequentialMovementStates, liveMode);
  const stations = buttons.some(b => b.stationRouteIds.length > 0);
  const stationStart = useStationStarts(layout, locos, useRouteTable(layout, stations), stations);
  const [loaded, setLoaded] = useState<{ layout: LayoutView; doc: MovementDocument | null }>();
  const overlayDoc = loaded?.layout === layout ? loaded.doc : undefined;
  const needsDoc = !movements && buttons.some(b => b.sequenceIds.length > 0);
  useEffect(() => {
    if (!needsDoc) return;
    let active = true;
    void loadAutomationMovement().then(doc => { if (active) setLoaded({ layout, doc }); })
      .catch(() => { if (active) setLoaded({ layout, doc: null }); });
    return () => { active = false; };
  }, [needsDoc, layout]);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);

  async function press(button: AutomationButtonElement) {
    // A redraw racing a remote start/stop must never invert the user's click.
    if (busy.current || button.mode !== mode || mode !== liveMode() || mode === "busy" || mode === "ending") return;
    busy.current = true;
    setPending(true);
    try {
      if (mode === "flag") {
        await sequenceCommand("sequenceFinishAllAfterCycle");
        return;
      }
      const reject = (name: string, reason: string) => publishMovementStartRejection({ name }, reason);
      const label = button.name || mt("autoButton");
      if (!button.sequenceIds.length && !button.stationRouteIds.length) return reject(label, mt("autoButtonSelect"));
      if (button.sequenceIds.length && !movements && !overlayDoc) return reject(label, mt("autoButtonRejected"));
      if (!powerInfo?.trackVoltageOn) return reject(label, mt("movementTrackPowerOff"));
      if (powerInfo.emergencyStop) return reject(label, mt("autoButtonEmergency"));
      const table = currentRouteTable(layout);
      const check = routeStartCheck(layout);
      const names = routeBlockNames(layout);
      const starts: Promise<void>[] = [];
      for (const id of button.stationRouteIds) {
        const route = layout.stationRoutes.find(item => item.id === id);
        if (!route) { reject(label, mt("autoButtonMissing", { id })); continue; }
        if (!route.enabled) { reject(route.name, mt("disabled")); continue; }
        const launch = stationStart(route);
        const issue = stationRouteIssue(layout, route, table, check) ?? launch.issue;
        if (issue) { reject(route.name, issue); continue; }
        starts.push(launch.start());
      }
      for (const id of button.sequenceIds) {
        const sequence = (movements ?? overlayDoc)?.sequences.find(item => item.id === id);
        if (!sequence) { reject(label, mt("autoButtonMissing", { id })); continue; }
        if (!sequence.enabled) { reject(sequence.name, mt("disabled")); continue; }
        const issue = reviewSequence(sequence, table, names, false, check).issue;
        if (issue) { reject(sequence.name, issue); continue; }
        starts.push(sequenceCommand("sequenceStart", id).then(() => {}, error =>
          reject(sequence.name, error instanceof Error ? error.message : String(error))));
      }
      await Promise.all(starts);
    } catch (error) {
      showNotification({ color: "red", message: error instanceof Error ? error.message : mt("autoButtonRejected") });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  useLayoutEffect(() => () => {
    for (const button of layout.buttons.elements)
      if (button instanceof AutomationButtonElement) button.mode = "start";
  }, [layout]);

  useLayoutEffect(() => {
    let redraw = false;
    for (const button of buttons) {
      const next = pending || (mode === "start" && button.sequenceIds.length && !movements && overlayDoc === undefined)
        ? "busy" : mode;
      if (button.mode !== next) { button.mode = next; redraw = true; }
      button.onPress = () => { void press(button); };
    }
    if (redraw) invalidate();
    return () => { for (const button of buttons) delete button.onPress; };
  });
  return null;
}
