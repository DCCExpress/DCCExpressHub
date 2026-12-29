import type {
  SequentialMovementStatePayload,
  TrainDriverStatePayload,
} from "@/domain/wsTypes";
import type { MovementEngineState } from "./movementEngine";
import type { TFunction } from "i18next";

export function driverPauseMessage(driver: TrainDriverStatePayload, t: TFunction): string {
  const sensor = driver.error?.match(/^resume_sensor:(\d+)$/)?.[1];
  if (sensor) return t("ui.resumeSensorBlocked", { sensor });
  return driver.error === "resume_blocked" ? t("ui.resumeAuthorityBlocked") : t("ui.driverPaused");
}

export type LiveMovementTask = { pageId: string; state: MovementEngineState };

export type LocoTaskStatus = {
  mode: "automatic" | "semiAutomatic";
  /** Most useful live message for this locomotive, without route-counter clutter. */
  message: string;
  /** Lower priority sequence progress, e.g. "route 4/10". */
  progress: string | null;
  /** The parent task remains active even when no child Movement is running. */
  sequence: SequentialMovementStatePayload | null;
  movement: LiveMovementTask | null;
  driver: TrainDriverStatePayload | null;
};

export function quickRouteBlockReason(task: LocoTaskStatus | null, speed: number | undefined) {
  return task ? "quickRouteManaged" : speed ? "quickRouteMoving" : null;
}

export function quickRouteError(message: string, t: TFunction): string {
  if (message.startsWith("block_closed:")) return t("ui.closureBlocked", { block: message.slice(13) });
  if (message === "locomotive_moving") return t("ui.quickRouteMoving");
  if (["locomotive_already_managed", "locomotive_reserved_by_sequence",
       "train_driver_movement_already_managed", "movement_already_running"].includes(message))
    return t("ui.quickRouteManaged");
  return message;
}

const LIVE_SEQUENCES = new Set(["running", "waiting", "finishing"]);
const LIVE_DRIVERS = new Set(["created", "running", "waiting", "paused", "stopping"]);

export function stationLegLabel(state: SequentialMovementStatePayload | null): string {
  return state?.stationRouteId && state.stationFrom && state.stationTo
    ? `${state.stationFrom} → ${state.stationTo}` : "";
}

export function resolveLocoTaskStatus(
  locoAddress: number,
  movements: readonly LiveMovementTask[],
  sequences: readonly SequentialMovementStatePayload[],
  drivers: readonly TrainDriverStatePayload[],
  blockName?: (id: number) => string,
): LocoTaskStatus | null {
  const sequence = [...sequences].reverse().find(item =>
    item.locoAddress === locoAddress && LIVE_SEQUENCES.has(item.status)) ?? null;
  const movement = movements
    .filter(item => item.state.locoAddress === locoAddress &&
      (item.state.status === "running" || item.state.status === "stopping"))
    .sort((a, b) =>
      Number(b.pageId.startsWith("sequence-step-")) - Number(a.pageId.startsWith("sequence-step-")) ||
      (b.state.startedAt ?? 0) - (a.state.startedAt ?? 0))[0] ?? null;
  const driver = [...drivers].reverse().find(item =>
    item.locoAddress === locoAddress && LIVE_DRIVERS.has(item.status)) ?? null;

  if (!sequence && !movement && !driver) return null;

  const sequenceInfo = sequence?.info?.trim() || "";
  const driverInfo = driver?.info?.trim() || "";
  const movementInfo = movement?.state.info?.trim() || (sequence ? driverInfo : "");
  const routeMatch = /\bRunning route\s+(\d+\s*\/\s*\d+)\b/i.exec(sequenceInfo);
  const progress = routeMatch ? `route ${routeMatch[1]!.replace(/\s/g, "")}` : null;

  // The child movement reports useful live sensor/authority messages while
  // the parent only says "Running route n/m". Between child movements the
  // parent's station dwell/wait remains authoritative.
  const usefulMovementInfo = movementInfo &&
    !/^(?:Movement started|Movement completed|Movement in progress|Running|Stopping)$/i.test(movementInfo);
  const rawMessage =
    sequence?.status === "waiting"
      ? sequenceInfo || "Waiting for next route"
      : sequence?.status === "finishing"
        ? sequenceInfo || "Finishing at next safe block"
        : usefulMovementInfo
          ? movementInfo
          : (sequenceInfo && !routeMatch)
            ? sequenceInfo
            : movementInfo && !/^(?:Movement started|Movement completed)$/i.test(movementInfo)
              ? movementInfo
              : sequence
                ? "Running sequence"
                : driver?.status === "paused"
                  ? driverInfo || "Train Driver paused"
                  : driver?.status === "waiting"
                    ? driverInfo || "Train Driver waiting"
                    : movement?.state.status === "stopping"
                      ? "Stopping"
                      : movement
                        ? movement.state.targetBlockName
                          ? `Moving to ${movement.state.targetBlockName}`
                          : "Movement running"
                        : driverInfo || `Train Driver: ${driver?.status ?? "running"}`;

  const message = blockName
    ? rawMessage.replace(/\bblock\s+#(\d+)\b/gi, (_match, id: string) =>
        blockName(Number(id)))
    : rawMessage;

  // Quick Route and operator-started Station Routes share the same ID
  // convention. A sequence owns the whole run, including any approach.
  const movementId = movement?.pageId ?? driver?.movementId;
  const mode = !sequence && movementId?.startsWith("quick-route-loco-") ? "semiAutomatic" : "automatic";
  return { mode, message, progress, sequence, movement, driver };
}

/** The sequence already displays its own progress, dwell and finish messages. */
export function sequenceLegDetail(
  sequence: SequentialMovementStatePayload | undefined,
  movements: readonly LiveMovementTask[],
  blockName: (id: number) => string,
  t: TFunction,
): string {
  if (sequence?.status !== "running" || sequence.locoAddress == null) return "";
  const task = resolveLocoTaskStatus(sequence.locoAddress, movements, [sequence], [], blockName);
  if (!task?.movement?.pageId.startsWith("sequence-step-") || !task.movement.state.info) return "";
  return locoTaskDetail(task, t);
}

export function eventDetail(sequence: SequentialMovementStatePayload | null, t: TFunction): string {
  const event = sequence?.eventProgress;
  if (!event) return "";
  const fn = "F" + event.function;
  const label = event.name && event.name !== fn ? event.name + " (" + fn + ")" : fn;
  return [
    event.seconds > 0 ? t("ui.sequenceWaitDuration", { seconds: event.seconds }) : "",
    event.kind === "delay" ? t("ui.movementActionDelay")
      : event.kind === "playAudio" ? [event.name, t("ui.movementActionPlayAudio")].filter(Boolean).join(" · ")
      : label + " · " + t("ui.evt_" + event.kind),
    sequence?.stationRouteId && event.trigger === "beforeDeparture" ? t("ui.stationSecured")
      : sequence?.stationRouteId && event.trigger === "departing" ? t("ui.stationDeparting")
      : !sequence?.stationRouteId && event.trigger === "passing" ? t("ui.seqEventPass")
      : t("ui.evt_" + event.trigger),
  ].filter(Boolean).join(" · ");
}

export function locoTaskDetail(task: LocoTaskStatus, t: TFunction): string {
  if (task.driver?.status === "paused") return driverPauseMessage(task.driver, t);
  return eventDetail(task.sequence, t) || formatTaskMessage(task.message, t);
}

/** A sequence owns the wait between legs. During a leg, only a stopped
 * movement is waiting for authority; a moving train also reports arrival feedback. */
export function taskWaitReason(
  sequence: SequentialMovementStatePayload | null,
  movement: MovementEngineState | undefined,
  blockName: (id: number) => string,
  t: TFunction,
  scope: "traffic" | "card" = "traffic",
): string {
  if (sequence?.eventProgress) {
    const rolling = ["departed", "passing"].includes(sequence.eventProgress.trigger);
    return rolling && scope === "traffic" ? "" : eventDetail(sequence, t);
  }
  const scheduled = sequence?.status === "waiting";
  const info = (scheduled ? sequence.info : movement?.info ?? sequence?.info)?.trim() ?? "";
  if (info.startsWith("block_closed:")) return formatTaskMessage(info, t);
  // The card also shows the next expected sensor while the train is moving.
  if (!scheduled && scope === "traffic" && movement?.moving) return "";
  if (sequence?.stationRouteId && !movement?.moving) {
    const phase = stationPhase(info, t);
    if (phase) return phase;
  }
  if (!scheduled && !/^(?:Waiting\b|Movement held at\b)/i.test(info)) return "";
  const text = info.replace(/\bblock\s+#(\d+)\b/gi, (_, id: string) => blockName(Number(id)));
  return formatTaskMessage(text, t) || t("ui.waiting");
}

function stationPhase(info: string, t: TFunction): string {
  switch (info) {
    case "Waiting for clear station section": return t("ui.stationClearWait");
    case "Waiting for station turnout alignment": return t("ui.stationAlignmentWait");
    case "Setting station turnouts": return t("ui.stationSettingTurnouts");
    case "Station route secured": return t("ui.stationSecured");
    case "Station departing": return t("ui.stationDeparting");
    default: return "";
  }
}

function formatTaskMessage(text: string, t: TFunction): string {
  if (text.startsWith("block_closed:")) return t("ui.closureWait", { block: text.slice("block_closed:".length) });
  const phase = stationPhase(text, t);
  if (phase) return phase;
  const section = /^Waiting at (.+) for a clear route to the next stop$/.exec(text);
  if (section) return t("ui.stationSectionWait", { block: section[1] });
  const platform = /^Waiting for an available platform at (.+)$/.exec(text);
  if (platform) return t("ui.stationPlatformWait", { station: platform[1] });
  const dwell = /^(Stopped|Restart) at (.+) · waiting (\d+) s$/.exec(text);
  if (dwell) return t(dwell[1] === "Restart" ? "ui.locoRestartWait" : "ui.locoDwell",
    { block: dwell[2], seconds: dwell[3] });
  const start = /^Waiting before departure · (\d+) s$/.exec(text);
  if (start) return t("ui.locoDepartureWait", { seconds: start[1] });
  if (text === "Finishing at next safe block") return t("ui.sequenceFinishNextBlock");
  if (text === "Preparing movement") return t("ui.locoPreparing");
  if (text === "Waiting for next route") return t("ui.waiting");
  if (text === "Approaching sequence start block") return t("ui.locoApproachStart");
  if (text === "Waiting for turnout lock") return t("ui.locoTurnoutWait");
  if (text === "Waiting for route authority" || text === "Waiting for held route safety before departure")
    return t("ui.locoRouteWait");
  const from = /^Starting from (.+)$/.exec(text);
  if (from) return t("ui.locoStartingFrom", { block: from[1] });
  const safety = /^Waiting for safety sensor (#\d+)/.exec(text);
  if (safety) return t("ui.movementRuntimeWaitSafety", { sensors: safety[1] });
  const leave = /^Waiting to leave (.+)$/.exec(text);
  if (leave) return t("ui.movementRuntimeWaitLeave", { block: leave[1] });
  const departure = /^Waiting for departure condition at (.+)$/.exec(text);
  if (departure) return t("ui.movementRuntimeWaitDeparture", { block: departure[1] });
  const arrival = /^Waiting for arrival at (.+)$/.exec(text);
  if (arrival) return t("ui.movementRuntimeWaitArrival", { block: arrival[1] });
  const waiting = /^Waiting for (.+)$/.exec(text);
  if (waiting) return t("ui.locoWaitingFor", { target: waiting[1] });
  if (/^(Running sequence|Movement started|Movement running|Stopping|Stopping Movement\.\.\.|Train Driver: \w+)$/.test(text))
    return "";
  return text;
}

/** Resolve a block label from the last backend Movement snapshots, including
 * completed sequence legs (which still carry their known block names). */
export function movementBlockLabel(
  movements: readonly LiveMovementTask[],
  locoAddress: number,
  blockId: number,
): string {
  const recent = movements
    .filter(item => item.state.locoAddress === locoAddress)
    .sort((a, b) => (b.state.startedAt ?? 0) - (a.state.startedAt ?? 0));
  for (const item of recent) {
    if (item.state.currentBlockId === blockId && item.state.currentBlockName)
      return item.state.currentBlockName;
    if (item.state.targetBlockId === blockId && item.state.targetBlockName)
      return item.state.targetBlockName;
  }
  return `Block #${blockId}`;
}

export function formatLocoTaskStatus(status: LocoTaskStatus): string {
  return status.progress
    ? `${status.message} (${status.progress})`
    : status.message;
}
