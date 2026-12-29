import { useEffect, useState } from "react";
import { getSequentialMovementStates, subscribeSequentialMovementStates } from "@/services/sequentialMovementStates";
import { getMovementTaskStates, subscribeMovementTaskStates } from "@/services/movementEngine";
import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import type { LiveMovementTask } from "@/services/locoTaskStatus";

export function activeRun(state?: SequentialMovementStatePayload) {
  return state?.status === "running" || state?.status === "waiting" || state?.status === "finishing";
}

export function movementRuns(sequenceStates: SequentialMovementStatePayload[], liveTasks: LiveMovementTask[]) {
  const activeSequences = sequenceStates.filter(activeRun);
  // Count each shuttle by its parent, never by its transient child movements.
  const stationSingles = liveTasks.filter(({ pageId, state }) =>
    pageId.startsWith("quick-route-loco-") && pageId.includes("-station-") &&
    (state.status === "running" || state.status === "stopping"));
  const stationRuns = (id: string) => {
    const runningTasks = stationSingles.filter(({ pageId }) => pageId.includes(`-station-${id}-`));
    const shuttles = activeSequences.filter(state => state.stationRouteId === id);
    return { runningTasks, shuttles, active: !!(runningTasks.length || shuttles.length) };
  };
  return { sequenceStates, liveTasks, activeSequences, stationSingles, stationRuns };
}

export function useMovementRuns() {
  const [sequenceStates, setSequenceStates] = useState(getSequentialMovementStates);
  useEffect(() => subscribeSequentialMovementStates(() => setSequenceStates(getSequentialMovementStates())), []);
  const [liveTasks, setLiveTasks] = useState(getMovementTaskStates);
  useEffect(() => subscribeMovementTaskStates(() => setLiveTasks(getMovementTaskStates())), []);
  return movementRuns(sequenceStates, liveTasks);
}

// A viewer stays read-only until closed, even after a stop or a disconnect.
export function useMovementReadOnly(id: string | undefined, active: boolean) {
  const [lockedId, setLockedId] = useState<string>();
  useEffect(() => {
    if (!id || active) setLockedId(id);
  }, [id, active]);
  return !!id && (active || id === lockedId);
}
