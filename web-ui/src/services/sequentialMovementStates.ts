import type { SequentialMovementStatePayload } from "@/domain/wsTypes";
import { wsClient } from "./wsClient";

const states = new Map<string, SequentialMovementStatePayload>();
const listeners = new Set<() => void>();
let installed = false;
let snapshotReady = false;

export function hasSequenceSnapshot(): boolean {
  return snapshotReady;
}

function publish(): void {
  for (const listener of listeners) listener();
}

// Shuttles use a fresh id on every launch. Keep only the most recent result
// for each template, while independent trains on the same line remain live.
function update(state: SequentialMovementStatePayload): void {
  if (state.stationRouteId && !["running", "waiting", "finishing"].includes(state.status)) {
    for (const [id, old] of states) {
      if (old.stationRouteId === state.stationRouteId &&
          !["running", "waiting", "finishing"].includes(old.status)) states.delete(id);
    }
  }
  states.set(state.sequenceId, state);
}

function install(): void {
  if (installed) return;
  installed = true;

  wsClient.subscribeMessages(message => {
    if (message.type === "sequentialMovementStateChanged") {
      const state = message.data as SequentialMovementStatePayload;
      if (!state?.sequenceId) return;
      update(state);
      publish();
    } else if (
      message.type === "movementResponse" &&
      message.data?.action === "sequenceSnapshot" &&
      message.data.ok === true
    ) {
      const snapshot = (message.data.extra as
        { states?: SequentialMovementStatePayload[] } | undefined)?.states;
      if (!Array.isArray(snapshot)) return;
      snapshotReady = true;
      states.clear();
      for (const state of snapshot) {
        if (state?.sequenceId) update(state);
      }
      publish();
    }
  });

  wsClient.subscribeStatus(status => {
    if (status !== "connected") {
      snapshotReady = false;
      states.clear();
      publish();
      return;
    }
    wsClient.send({
      type: "movementCommand",
      data: {
        action: "sequenceSnapshot",
        requestId: `sequence-status-${Date.now()}`,
      },
    });
  });
}

export function getSequentialMovementStates(): SequentialMovementStatePayload[] {
  install();
  return [...states.values()];
}

export function subscribeSequentialMovementStates(listener: () => void): () => void {
  install();
  listeners.add(listener);
  listener();
  return () => { listeners.delete(listener); };
}
