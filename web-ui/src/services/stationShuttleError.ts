import { movementText } from "@/components/movement/movementI18n";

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
  const key = errors.get(error);
  return key ? movementText(key) : error;
}
