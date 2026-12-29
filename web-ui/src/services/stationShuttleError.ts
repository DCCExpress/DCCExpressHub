import { movementText } from "@/components/movement/movementI18n";
import type { ServerWsPayloadMap } from "@/domain/wsTypes";
import type { FunctionBinding } from "@/domain/domainTypes";

const errors = new Map([
  ["movement_event_audio_missing", "evtAudioMissing"],
  ["movement_audio_file_missing", "evtAudioFileMissing"],
  ["movement_audio_no_player", "evtAudioNoPlayer"],
  ["movement_audio_failed", "evtAudioFailed"],
  ["movement_event_invalid", "evtInvalid"],
  ["movement_binding_skipped", "evtBindingSkipped"],
  ["movement_binding_ambiguous", "evtBindingAmbiguous"],
  ["movement_binding_unsupported", "evtBindingUnsupported"],
  ["movement_event_binding", "evtMissing"],
  ["movement_function_command_failed", "evtFailed"],
  ["station_assignment_changed", "stationAssignmentChanged"],
  ["station_shuttle_invalid", "stationShuttleInvalid"],
  ["station_shuttle_no_return", "stationShuttleNoReturn"],
  ["station_shuttle_tracking", "stationShuttleTracking"],
  ["station_shuttle_changed", "stationShuttleChanged"],
]);

export function stationShuttleError(error: string): string {
  if (error.startsWith("block_closed:")) return movementText("closureBlocked", { block: error.slice(13) });
  const key = errors.get(error);
  return key ? movementText(key) : error;
}

export function bindingLabel(id: number, name?: string) {
  const label = movementText("evtBindingId", { id });
  return name ? `${label} (${name})` : label;
}

export function movementWarningText(data: ServerWsPayloadMap["hubNotification"], bindings: FunctionBinding[]) {
  const message = stationShuttleError(data.message);
  if (!data.locoAddress || (!data.skippedBindings?.length && !data.detail)) return { title: data.title, message };
  const title = movementText("evtWarningLoco", {
    name: data.locoName?.trim() || movementText("evtWarningUnnamedLoco"), address: data.locoAddress,
  });
  const lines = data.movementName?.trim()
    ? [movementText("evtWarningMovement", { name: data.movementName.trim() }), message]
    : [message];
  if (!data.skippedBindings?.length) {
    if (data.detail) lines.push(data.detail);
    return { title, message: lines.join("\n") };
  }
  const byBinding = new Map<number, string[]>();
  for (const { bindingId, trigger, step } of data.skippedBindings) {
    const steps = byBinding.get(bindingId) ?? [];
    const event = movementText(trigger === "passing" ? "seqEventPass" : "evt_" + trigger);
    steps.push(movementText("evtWarningStep", { event, step }));
    byBinding.set(bindingId, steps);
  }
  const details = Array.from(byBinding, ([id, steps]) =>
    `${bindingLabel(id, bindings.find(b => b.id === id)?.name)} · ${steps.join(", ")}`);
  return { title, message: [...lines, ...details].join("\n") };
}
