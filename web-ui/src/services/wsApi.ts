// src/services/wsApi.ts
import i18n from "i18next";

import type {
  AutomationCommandAction,
  ClientWsMessageType,
  ClientWsPayloadMap,
  Direction,
  LevelCrossingCommandAction,
  LevelCrossingLogicDocumentDto,
  ProgrammingCommandAction,
  ProgrammingCommandPayload,
  ProgrammingResponsePayload,
  ReservationOwnerType,
  RuntimeVariableKey,
  RuntimeVariableValue,
  ScriptRunSource,
  ServerWsMessageType,
  ServerWsPayloadMap,
  TypedClientWsMessage,
} from "@domain/types";

import { generateId } from "../helpers";
import { wsClient } from "./wsClient";

class WebSocketApi {
  private readonly uuid = generateId();

  get clientUuid(): string {
    return this.uuid;
  }

  connect(url: string): void {
    wsClient.connect(url);
  }

  disconnect(): void {
    wsClient.disconnect();
  }

  send<TType extends ClientWsMessageType>(
    type: TType,
    data: ClientWsPayloadMap[TType]
  ): boolean {
    const message: TypedClientWsMessage<TType> = {
      type,
      data,
    };

    return wsClient.send(message);
  }

  private waitUntilConnected(timeoutMs: number): Promise<void> {
    if (wsClient.isConnected()) return Promise.resolve();

    return new Promise((resolve, reject) => {
      let timeoutHandle: number | null = null;
      let pollHandle: number | null = null;
      let unsubscribe: () => void = () => {};
      let settled = false;

      const cleanup = (): void => {
        if (timeoutHandle !== null) {
          window.clearTimeout(timeoutHandle);
          timeoutHandle = null;
        }

        if (pollHandle !== null) {
          window.clearInterval(pollHandle);
          pollHandle = null;
        }

        unsubscribe();
      };

      const resolveOnce = (): void => {
        if (settled) return;
        if (!wsClient.isConnected()) return;

        settled = true;
        cleanup();
        resolve();
      };

      const rejectOnce = (error: Error): void => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };

      unsubscribe = wsClient.subscribeStatus(status => {
        if (status === "connected") {
          resolveOnce();
        }
      });

      pollHandle = window.setInterval(() => {
        resolveOnce();
      }, 25);

      timeoutHandle = window.setTimeout(() => {
        rejectOnce(new Error("WebSocket connection timed out."));
      }, timeoutMs);

      resolveOnce();
    });
  }

  async request<
    TClientType extends ClientWsMessageType,
    TServerType extends ServerWsMessageType
  >(
    clientType: TClientType,
    data: ClientWsPayloadMap[TClientType],
    responseType: TServerType,
    matches: (data: ServerWsPayloadMap[TServerType]) => boolean,
    timeoutMs = 10000
  ): Promise<ServerWsPayloadMap[TServerType]> {
    await this.waitUntilConnected(timeoutMs);

    return new Promise((resolve, reject) => {
      let timeoutHandle: number | null = null;
      let settled = false;
      let unsubscribeResponse: () => void = () => {};
      let unsubscribeStatus: () => void = () => {};

      const cleanup = (): void => {
        if (timeoutHandle !== null) {
          window.clearTimeout(timeoutHandle);
          timeoutHandle = null;
        }
        unsubscribeResponse();
        unsubscribeStatus();
      };

      const resolveOnce = (responseData: ServerWsPayloadMap[TServerType]): void => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(responseData);
      };

      const rejectOnce = (error: Error): void => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };

      unsubscribeResponse = wsClient.on(responseType, responseData => {
        if (!matches(responseData)) return;
        resolveOnce(responseData);
      });

      unsubscribeStatus = wsClient.subscribeStatus(status => {
        if (status === "connected" || status === "connecting" || status === "reconnecting") return;
        rejectOnce(new Error(`WebSocket request failed because connection is ${status}: ${String(clientType)}`));
      });

      const sendWhenOpen = (): void => {
        if (!wsClient.isConnected()) {
          rejectOnce(new Error("WebSocket is not connected."));
          return;
        }

        const sent = this.send(clientType, data);
        if (!sent) rejectOnce(new Error("WebSocket is not connected."));
      };

      timeoutHandle = window.setTimeout(() => {
        rejectOnce(new Error(`WebSocket request timed out: ${String(clientType)}`));
      }, timeoutMs);

      sendWhenOpen();
    });
  }

  setTrackPower(on: boolean): boolean {
    return this.send("setTrackPower", { on });
  }

  powerOn(): boolean {
    return this.setTrackPower(true);
  }

  powerOff(): boolean {
    return this.setTrackPower(false);
  }

  setProgrammingPower(on: boolean): boolean {
    return this.send("setProgrammingPower", { on });
  }

  emergencyStop(): boolean {
    return this.send("emergencyStop", {});
  }

  broadcastPlayAudio(
    requestId: string,
    fileName: string
  ): boolean {
    return this.send(
      "broadcastPlayAudio",
      {
        requestId,
        fileName,
      }
    );
  }

  broadcastStopAudio(
    fileName: string
  ): boolean {
    return this.send(
      "broadcastStopAudio",
      {
        fileName,
      }
    );
  }

  audioPlaybackState(
    enabled: boolean
  ): boolean {
    return this.send(
      "audioPlaybackState",
      {
        enabled,
      }
    );
  }

  dispatcherCommand(
    requestId: string,
    action:
      ClientWsPayloadMap[
        "dispatcherCommand"
      ]["action"],
    values:
      Omit<
        ClientWsPayloadMap[
          "dispatcherCommand"
        ],
        "requestId" |
        "action"
      > =
        {}
  ): boolean {
    return this.send(
      "dispatcherCommand",
      {
        ...values,
        requestId,
        action,
      }
    );
  }

  dispatcherRequest(
    requestId: string,
    action:
      ClientWsPayloadMap[
        "dispatcherCommand"
      ]["action"],
    values:
      Omit<
        ClientWsPayloadMap[
          "dispatcherCommand"
        ],
        "requestId" |
        "action"
      > =
        {},
    timeoutMs =
      15000
  ) {
    return this.request(
      "dispatcherCommand",
      {
        ...values,
        requestId,
        action,
      },
      "dispatcherResponse",
      response =>
        response.requestId ===
          requestId,
      timeoutMs
    );
  }

  movementCommand(
    requestId: string,
    action:
      | "snapshot"
      | "start"
      | "stop"
      | "abort"
      | "stopAll"
      | "abortAll",
    values: {
      pageId?: string;
      emergencyStop?: boolean;
    } = {}
  ): boolean {
    return this.send(
      "movementCommand",
      {
        requestId,
        action,
        ...values,
      }
    );
  }

  movementAudioComplete(
    requestId: string,
    ok: boolean
  ): boolean {
    return this.send(
      "movementAudioComplete",
      {
        requestId,
        ok,
      }
    );
  }

  scriptCommand(
    requestId: string,
    action:
      ClientWsPayloadMap[
        "scriptCommand"
      ]["action"],
    values:
      Omit<
        ClientWsPayloadMap[
          "scriptCommand"
        ],
        "requestId" |
        "action"
      > =
        {}
  ): boolean {
    return this.send(
      "scriptCommand",
      {
        ...values,
        requestId,
        action,
      }
    );
  }

  scriptRequest(
    requestId: string,
    action:
      ClientWsPayloadMap[
        "scriptCommand"
      ]["action"],
    values:
      Omit<
        ClientWsPayloadMap[
          "scriptCommand"
        ],
        "requestId" |
        "action"
      > =
        {},
    timeoutMs =
      15000
  ) {
    return this.request(
      "scriptCommand",
      {
        ...values,
        requestId,
        action,
      },
      "automationScriptResponse",
      response =>
        response.requestId ===
          requestId,
      timeoutMs
    );
  }

  scriptAudioComplete(
    requestId: string,
    ok: boolean
  ): boolean {
    return this.send(
      "scriptAudioComplete",
      {
        requestId,
        ok,
      }
    );
  }

  flowCommand(
    requestId: string,
    action:
      ClientWsPayloadMap[
        "flowCommand"
      ]["action"],
    values:
      Omit<
        ClientWsPayloadMap[
          "flowCommand"
        ],
        "requestId" |
        "action"
      > =
        {}
  ): boolean {
    return this.send(
      "flowCommand",
      {
        ...values,
        requestId,
        action,
      }
    );
  }

  flowRequest(
    requestId: string,
    action:
      ClientWsPayloadMap[
        "flowCommand"
      ]["action"],
    values:
      Omit<
        ClientWsPayloadMap[
          "flowCommand"
        ],
        "requestId" |
        "action"
      > =
        {},
    timeoutMs =
      15000
  ) {
    return this.request(
      "flowCommand",
      {
        ...values,
        requestId,
        action,
      },
      "flowResponse",
      response =>
        response.requestId ===
          requestId,
      timeoutMs
    );
  }

  timetableCommand(
    requestId: string,
    action:
      | "snapshot"
      | "start"
      | "stop"
      | "rebase"
      | "setFinishing",
    finishing?: boolean
  ): boolean {
    return this.send(
      "timetableCommand",
      {
        requestId,
        action,
        ...(finishing === undefined
          ? {}
          : {
              finishing,
            }),
      }
    );
  }

  writeDccExDirectCommand(command: string): boolean {
    return this.send("writeDccExDirectCommand", { command });
  }

  setLoco(locoAddress: number, speed: number, direction: Direction): boolean {
    return this.send("setLoco", { locoAddress, speed, direction });
  }

  getLoco(locoAddress: number): boolean {
    return this.send("getLoco", { locoAddress });
  }

  setLocoFunction(locoAddress: number, functionNumber: number, active: boolean): boolean {
    return this.send("setLocoFunction", { locoAddress, functionNumber, active });
  }

  reserveLoco(locoAddress: number, ownerId: string, ownerType: ReservationOwnerType, ownerName?: string, reason?: string): boolean {
    return this.send("reserveLoco", { locoAddress, ownerId, ownerType, ...(ownerName ? { ownerName } : {}), ...(reason ? { reason } : {}) });
  }

  releaseLocoReservation(locoAddress: number, ownerId: string): boolean {
    return this.send("releaseLocoReservation", { locoAddress, ownerId });
  }

  setTurnout(address: number, closed: boolean): boolean {
    return this.send("setTurnout", { address, closed });
  }

  setDccExTurnout(address: number, closed: boolean): boolean {
    return this.send("setDccExTurnout", { address, closed });
  }

  setSensor(address: number, on: boolean): boolean {
    return this.send("setSensor", { address, on });
  }

  setBasicAccessory(address: number, active: boolean): boolean {
    return this.send("setBasicAccessory", { address, active });
  }

  setVpin(vpin: number, active: boolean): boolean {
    return this.send("setVpin", { vpin, active });
  }

  setSignalAspect(
    address: number,
    aspect: number,
    turnoutPhysicalValue?: boolean
  ): boolean {
    return this.send("setSignalAspect", {
      address,
      aspect,
      ...(turnoutPhysicalValue === undefined ? {} : { turnoutPhysicalValue }),
    });
  }

  programmingCommand(
    requestId: string,
    action: ProgrammingCommandAction,
    values: Omit<ProgrammingCommandPayload, "requestId" | "action"> = {}
  ): boolean {
    return this.send("programmingCommand", { requestId, action, ...values });
  }

  programmingRequest(
    requestId: string,
    action: ProgrammingCommandAction,
    values: Omit<ProgrammingCommandPayload, "requestId" | "action"> = {},
    timeoutMs = 25000
  ): Promise<ProgrammingResponsePayload> {
    return this.request(
      "programmingCommand",
      { requestId, action, ...values },
      "programmingResponse",
      response => response.requestId === requestId,
      timeoutMs
    ).then(response => {
      if (!response.ok && response.message === "CV_READ_ONLY")
        return { ...response, message: "CV" + values.cv + " · " + i18n.t("decoder.protected") };
      if (!response.ok && response.serviceRead) {
        const detail = response.serviceRead;
        const key = detail.reason === "missingAck" ? "cvProgAck" : "cvProgAbsent";
        const message = [
          i18n.t("locoEditor." + key, detail),
          i18n.t("locoEditor.cvProgContact"),
          i18n.t("locoEditor.cvProgTiming", detail),
        ].join(" ");
        return { ...response, message };
      }
      if (!response.ok && response.pomError === "pending")
        return { ...response, message: i18n.t("locoEditor.cvPomPending") };
      if (!response.ok && response.pomError === "unconfirmedWrite")
        return { ...response, message: i18n.t("locoEditor.cvPomWriteUnconfirmed", { cv: values.cv, address: values.address }) };
      if (action === "pomReadCv" && !response.ok && response.pomRead) {
        const { reason, attempts, lastAck, unmatchedSlot } = response.pomRead;
        const key = reason === "busy" ? "cvPomBusy" :
          unmatchedSlot ? "cvPomMismatch" : lastAck ? "cvPomAckOnly" : "cvPomSilent";
        const message = [
          i18n.t(`locoEditor.${key}`, { attempts, address: values.address }),
          lastAck && `ACK ${lastAck}`,
          unmatchedSlot && `RX ${unmatchedSlot}`,
        ].filter(Boolean).join(" · ");
        return { ...response, message };
      }
      if (action === "pomReadCv" && !response.ok && /timeout|timed out/i.test(response.message ?? "")) {
        return { ...response, message: i18n.t("locoEditor.cvPomTimeout") };
      }
      return response;
    });
  }

  setBlock(blockId: string, locoId: string | null, locoAddress?: number, orientationReversed?: boolean): boolean {
    return this.send("setBlock", {
      blockId,
      locoId,
      ...(locoAddress === undefined ? {} : { locoAddress }),
      ...(orientationReversed === undefined ? {} : { orientationReversed }),
    });
  }

  setBlockClosure(blockId: number, closed: boolean, reason: string): boolean {
    return this.send("setBlockClosure", { blockId, closed, reason });
  }

  setBlockRemove(blockId: string, locoId: string | null): boolean {
    return this.send("setBlockRemove", { blockId, locoId });
  }

  setBlocksReset(): boolean {
    return this.send("setBlocksReset", {});
  }

  getBlocks(): boolean {
    return this.send("getBlocks", {});
  }

  getLayoutRuntimeSnapshot(): boolean {
    return this.send("getLayoutRuntimeSnapshot", {});
  }

  routeLock(): boolean {
    return this.send("routeLock", {});
  }

  routeUnlock(): boolean {
    return this.send("routeUnlock", {});
  }

  reserveRoute(fromBlockName: string, toBlockName: string): boolean {
    return this.send("reserveRoute", { fromBlockName, toBlockName });
  }

  releaseRouteReservation(fromBlockName: string, toBlockName: string): boolean {
    return this.send("releaseRouteReservation", { fromBlockName, toBlockName });
  }

  clearAllRouteReservations(): boolean {
    return this.send("clearAllRouteReservations", {});
  }

  getRouteReservations(): boolean {
    return this.send("getRouteReservations", {});
  }

  levelCrossingCommand(
    requestId: string,
    action: LevelCrossingCommandAction,
    document?: LevelCrossingLogicDocumentDto
  ): boolean {
    return this.send("levelCrossingCommand", {
      requestId,
      action,
      ...(document === undefined ? {} : { document }),
    });
  }

  automationCommand(
    requestId: string,
    action: AutomationCommandAction
  ): boolean {
    return this.send("automationCommand", {
      requestId,
      action,
    });
  }

  runScript(script: string | undefined, source: ScriptRunSource, elementId: string | null): boolean {
    return this.send("runScript", { ...(script !== undefined ? { script } : {}), source, elementId });
  }

  stopScript(): boolean {
    return this.send("stopScript", {});
  }

  getScriptRuntimeState(): boolean {
    return this.send("getScriptRuntimeState", {});
  }

  startTask(taskIdOrName: string): boolean {
    return this.send("startTask", { taskIdOrName });
  }

  startAllTasks(): boolean {
    return this.send("startAllTasks", {});
  }

  pauseTask(taskIdOrName: string): boolean {
    return this.send("pauseTask", { taskIdOrName });
  }

  pauseAllTasks(): boolean {
    return this.send("pauseAllTasks", {});
  }

  resumeTask(taskIdOrName: string): boolean {
    return this.send("resumeTask", { taskIdOrName });
  }

  finishTask(taskIdOrName: string): boolean {
    return this.send("finishTask", { taskIdOrName });
  }

  abortTask(taskIdOrName: string): boolean {
    return this.send("abortTask", { taskIdOrName });
  }

  finishAllTasks(): boolean {
    return this.send("finishAllTasks", {});
  }

  abortAllTasks(): boolean {
    return this.send("abortAllTasks", {});
  }

  setRuntimeVariable<TKey extends RuntimeVariableKey>(key: TKey, value: RuntimeVariableValue<TKey>): boolean {
    return this.send("setRuntimeVariable", { key, value });
  }

  getRuntimeVariables(): boolean {
    return this.send("getRuntimeVariables", {});
  }

  setEditorEditMode(editMode: boolean): boolean {
    return this.send("setEditorEditMode", { editMode });
  }

  getTaskRuntimeState(): boolean {
    return this.send("getTaskRuntimeState", {});
  }
}

export const wsApi = new WebSocketApi();
