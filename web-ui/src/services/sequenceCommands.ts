import type { MovementCommandPayload } from "@/domain/clientWsCommands";
import { wsApi } from "./wsApi";
import { movementText } from "@/components/movement/movementI18n";

export async function sequenceCommand(
  action: Extract<MovementCommandPayload["action"], `sequence${string}`>,
  sequenceId?: string,
  start?: Pick<MovementCommandPayload, "startMode" | "locoAddress" | "startStepIndex">,
) {
  const requestId = `seq-${Date.now()}-${Math.random()}`;
  const result = await wsApi.request("movementCommand",
    { requestId, action, ...(sequenceId ? { sequenceId } : {}), ...start },
    "movementResponse", response => response.requestId === requestId, 15000);
  if (!result.ok) throw new Error(result.message || movementText("autoButtonRejected"));
  return result;
}
