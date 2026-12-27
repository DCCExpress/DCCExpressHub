import { useEffect, useState } from "react";
import type { TrainDriverStatePayload } from "@domain/wsTypes";
import type { Direction } from "@domain/types";
import { wsApi } from "../../services/wsApi";
import { wsClient } from "../../services/wsClient";
import { getMovementTaskStates, subscribeMovementTaskStates } from "../../services/movementEngine";
import { getSequentialMovementStates, subscribeSequentialMovementStates } from "../../services/sequentialMovementStates";
import { resolveLocoTaskStatus, movementBlockLabel, type LocoTaskStatus } from "../../services/locoTaskStatus";

// Keep the same task snapshot when switching between the full throttle and cards.
export function useLocoTasks() {
  const [drivers, setDrivers] = useState<TrainDriverStatePayload[]>([]);
  const [movementTasks, setMovementTasks] = useState(getMovementTaskStates);
  const [sequences, setSequences] = useState(getSequentialMovementStates);
  useEffect(() => subscribeMovementTaskStates(() => setMovementTasks(getMovementTaskStates())), []);
  useEffect(() => subscribeSequentialMovementStates(() => setSequences(getSequentialMovementStates())), []);
  useEffect(() => {
    const messages = wsClient.subscribeMessages(message => {
      if (message.type === "trainDriverStateChanged") {
        const driver = message.data as TrainDriverStatePayload;
        setDrivers(previous => [...previous.filter(item => item.taskId !== driver.taskId), driver]);
      } else if (message.type === "trainDriverResponse" &&
                 message.data.action === "snapshot" && message.data.ok &&
                 Array.isArray(message.data.states)) {
        setDrivers(message.data.states);
      }
    });
    const connection = wsClient.subscribeStatus(status => {
      if (status !== "connected") {
        setDrivers([]);
        return;
      }
      wsClient.send({ type: "trainDriverCommand", data: {
        requestId: `loco-driver-snapshot-${Date.now()}`, action: "snapshot",
      } });
    });
    return () => { messages(); connection(); };
  }, []);

  return (address: number) => resolveLocoTaskStatus(address, movementTasks, sequences, drivers,
    id => movementBlockLabel(movementTasks, address, id));
}

export function sendDriverAction(taskId: string, action: "stop" | "resume" | "abort") {
  wsClient.send({ type: "trainDriverCommand", data: {
    requestId: `driver-${action}-${Date.now()}`, action, taskId,
  } });
}

// The controlled sliders keep the Hub's speed (cruise, braking or zero).
// A throttle Stop must cancel the parent even between two child movements.
export function handleTaskThrottle(task: LocoTaskStatus, speed: number, address: number, direction: Direction) {
  if (speed !== 0) {
    // Read back cruise from the Hub, including a possible transition to
    // braking or waiting. Never accelerate a train just to reset a slider.
    wsApi.getLoco(address);
    return;
  }
  if (!endLocoTask(task, "stop")) wsApi.setLoco(address, 0, direction);
}

export function endLocoTask(task: LocoTaskStatus, action: "stop" | "abort") {
  if (task.sequence) {
    wsClient.send({ type: "movementCommand", data: {
      requestId: `throttle-${action}-${Date.now()}`,
      action: action === "abort" ? "sequenceAbort" : "sequenceStop", sequenceId: task.sequence.sequenceId,
    } });
  } else if (task.driver) {
    sendDriverAction(task.driver.taskId, action);
  } else if (task.movement) {
    wsApi.movementCommand(`throttle-${action}-${Date.now()}`, action, { pageId: task.movement.pageId });
  } else {
    return false;
  }
  return true;
}
