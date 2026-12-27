import { movementText } from "@/components/movement/movementI18n";

const errors = new Map([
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
