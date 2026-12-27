import {
  normalizeAutomationFlowDocument,
  type AutomationFlowDocument,
} from "../domain/automationFlow";

import {
  normalizeMovementDocument,
  type MovementDocument,
} from "../domain/movement";

export const AUTOMATION_STORAGE_VERSION = 1;

export type AutomationScriptDefinition = {
  id: string;
  name: string;
  script: string;
  enabled?: boolean;
  autoStart?: boolean;

  /**
   * When true, Start All may start this script.
   *
   * Resume All / Stop All / Abort All intentionally ignore this flag.
   * Missing values from older automation files normalize to true.
   */
  startWithAll?: boolean;
};

export type TimetableTargetType =
  | "script"
  | "movement"
  | "sequential"
  | "fromto";

export type TimetableActionDefinition = {
  routeRef?: import("../domain/movement").MovementRouteRef | null;
  locoAddress?: number;
  speed?: number;
  id: string;
  targetType:
    TimetableTargetType;
  targetId: string;
};

export type TimetableEntryDefinition = {
  id: string;
  enabled: boolean;
  actions:
    TimetableActionDefinition[];
  /** Two-field railway cron: MINUTE HOUR. Example: */
  cron: string;
};

export type AutomationStoragePayload = {
  version: typeof AUTOMATION_STORAGE_VERSION;
  scripts: AutomationScriptDefinition[];
  timetable?: TimetableEntryDefinition[];
  visualFlow?: AutomationFlowDocument;
  movement?: MovementDocument;
};

export function createAutomationId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `automation-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createTimetableEntryId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `timetable-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createTimetableActionId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `timetable-action-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeAutomationScripts(
  raw: unknown
): AutomationScriptDefinition[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const result: AutomationScriptDefinition[] = [];
  const usedIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;

    const candidate =
      item as Record<string, unknown>;

    const script =
      typeof candidate.script === "string"
        ? candidate.script
        : "";

    const name =
      typeof candidate.name === "string" && candidate.name.trim()
        ? candidate.name.trim()
        : "Automation";

    let id =
      typeof candidate.id === "string" && candidate.id.trim()
        ? candidate.id.trim()
        : createAutomationId();

    while (usedIds.has(id)) {
      id = createAutomationId();
    }

    usedIds.add(id);

    result.push({
      id,
      name,
      script,
      enabled: candidate.enabled !== false,
      autoStart: candidate.autoStart === true,

      // Backward compatibility: scripts created before this field existed
      // participate in Start All by default.
      startWithAll:
        candidate.startWithAll !== false,
    });
  }

  return result;
}

export function normalizeTimetableEntries(
  raw: unknown
): TimetableEntryDefinition[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const result: TimetableEntryDefinition[] = [];
  const usedIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;

    const candidate =
      item as Record<string, unknown>;

    let id =
      typeof candidate.id === "string" && candidate.id.trim()
        ? candidate.id.trim()
        : createTimetableEntryId();

    while (usedIds.has(id)) {
      id = createTimetableEntryId();
    }

    usedIds.add(id);

    const actions:
      TimetableActionDefinition[] = [];

    const rawActions =
      Array.isArray(
        candidate.actions
      )
        ? candidate.actions
        : [];

    const usedActionIds =
      new Set<string>();

    for (
      const rawAction of
      rawActions
    ) {
      if (
        !rawAction ||
        typeof rawAction !==
          "object"
      ) {
        continue;
      }

      const action =
        rawAction as
          Record<string, unknown>;

      let actionId =
        typeof action.id ===
          "string" &&
        action.id.trim()
          ? action.id.trim()
          : createTimetableActionId();

      while (
        usedActionIds.has(
          actionId
        )
      ) {
        actionId =
          createTimetableActionId();
      }

      usedActionIds.add(
        actionId
      );

      const targetType:
        TimetableTargetType =
        action.targetType === "fromto" ? "fromto" :
        action.targetType === "movement" ? "movement" :
        action.targetType === "sequential" ? "sequential" : "script";

      const targetId =
        typeof action.targetId ===
          "string"
          ? action.targetId.trim()
          : "";

      const ref = action.routeRef as Record<string, unknown> | null | undefined;
      const routeRef = ref && typeof ref === "object" &&
        Number.isInteger(ref.fromBlockId) && Number.isInteger(ref.toBlockId) &&
        (ref.direction === "forward" || ref.direction === "reverse") &&
        Array.isArray(ref.viaBlockIds) && ref.viaBlockIds.every(Number.isInteger)
        ? {
            fromBlockId: Number(ref.fromBlockId),
            toBlockId: Number(ref.toBlockId),
            direction: ref.direction as "forward" | "reverse",
            viaBlockIds: ref.viaBlockIds as number[],
            ...(typeof ref.variantId === "string" && ref.variantId ? { variantId: ref.variantId } : {}),
          } : null;
      actions.push({
        id: actionId,
        targetType,
        targetId,
        ...(targetType === "fromto" ? {
          routeRef,
          locoAddress: Number(action.locoAddress) || 0,
          speed: Number(action.speed) || 20,
        } : {}),
      });
    }

    if (
      actions.length ===
      0
    ) {
      const legacyScriptId =
        typeof candidate.scriptId ===
          "string"
          ? candidate.scriptId.trim()
          : "";

      const targetType:
        TimetableTargetType =
        candidate.targetType ===
          "movement"
          ? "movement"
          : "script";

      const targetId =
        typeof candidate.targetId ===
          "string" &&
        candidate.targetId.trim()
          ? candidate.targetId.trim()
          : targetType ===
              "script"
            ? legacyScriptId
            : "";

      if (targetId) {
        actions.push({
          id:
            createTimetableActionId(),
          targetType,
          targetId,
        });
      }
    }

    result.push({
      id,
      enabled:
        candidate.enabled !== false,
      actions,
      cron:
        typeof candidate.cron === "string" && candidate.cron.trim()
          ? candidate.cron.trim()
          : "0 *",
    });
  }

  return result;
}

export function createAutomationPayload(
  scripts: AutomationScriptDefinition[],
  timetable?: TimetableEntryDefinition[],
  visualFlow?: AutomationFlowDocument,
  movement?: MovementDocument
): AutomationStoragePayload {
  return {
    version: AUTOMATION_STORAGE_VERSION,
    scripts: normalizeAutomationScripts(scripts),
    ...(timetable === undefined
      ? {}
      : {
          timetable:
            normalizeTimetableEntries(timetable),
        }),
    ...(visualFlow === undefined
      ? {}
      : {
          visualFlow:
            normalizeAutomationFlowDocument(
              visualFlow
            ),
        }),
    ...(movement === undefined
      ? {}
      : {
          movement:
            normalizeMovementDocument(
              movement
            ),
        }),
  };
}

type LoadedAutomationStorage = {
  scripts: AutomationScriptDefinition[];
  timetable: TimetableEntryDefinition[];
  visualFlow: AutomationFlowDocument;
  movement: MovementDocument;
};


let automationWriteQueue:
  Promise<void> =
  Promise.resolve();

function enqueueAutomationWrite(
  work: () => Promise<void>
): Promise<void> {
  const queued =
    automationWriteQueue
      .catch(
        () => {
          // Keep the queue alive after an earlier failed save.
        }
      )
      .then(
        work
      );

  automationWriteQueue =
    queued;

  return queued;
}

function mutateAutomationStorage(
  mutate: (
    current:
      LoadedAutomationStorage
  ) =>
    AutomationStoragePayload
): Promise<void> {
  return enqueueAutomationWrite(
    async () => {
      const current =
        await loadAutomationStorage();

      await saveAutomationStorage(
        mutate(
          current
        )
      );
    }
  );
}

async function loadAutomationStorage(): Promise<LoadedAutomationStorage> {
  const response =
    await fetch(
      "/api/automations",
      {
        cache: "no-store",
      }
    );

  if (!response.ok) {
    throw new Error(
      `Automation storage could not be loaded (${response.status}).`
    );
  }

  const raw =
    await response.json() as unknown;

  if (
    !raw ||
    typeof raw !== "object"
  ) {
    throw new Error(
      "Invalid automation storage response."
    );
  }

  const payload =
    raw as Record<string, unknown>;

  const version =
    Number(payload.version ?? 0);

  if (
    version !==
    AUTOMATION_STORAGE_VERSION
  ) {
    throw new Error(
      `Unsupported automation storage version: ${version}.`
    );
  }

  return {
    scripts:
      normalizeAutomationScripts(
        payload.scripts
      ),
    timetable:
      normalizeTimetableEntries(
        payload.timetable
      ),
    visualFlow:
      normalizeAutomationFlowDocument(
        payload.visualFlow
      ),
    movement:
      normalizeMovementDocument(
        payload.movement
      ),
  };
}

async function saveAutomationStorage(
  payload: AutomationStoragePayload
): Promise<void> {
  const response =
    await fetch(
      "/api/automations",
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/json",
        },
        body: JSON.stringify(
          payload
        ),
      }
    );

  if (!response.ok) {
    let message =
      `Automation storage could not be saved (${response.status}).`;

    try {
      const body =
        await response.json() as {
          message?: unknown;
        };

      if (
        typeof body.message ===
        "string"
      ) {
        message =
          body.message;
      }
    } catch {
      // Keep the HTTP status fallback.
    }

    throw new Error(
      message
    );
  }
}

export async function loadAutomationPayload(): Promise<AutomationStoragePayload> {
  const current =
    await loadAutomationStorage();

  return createAutomationPayload(
    current.scripts,
    current.timetable,
    current.visualFlow,
    current.movement
  );
}

export async function saveAutomationPayload(
  payload: AutomationStoragePayload
): Promise<void> {
  await enqueueAutomationWrite(
    () =>
      saveAutomationStorage(
        createAutomationPayload(
          payload.scripts,
          payload.timetable,
          payload.visualFlow,
          payload.movement
        )
      )
  );
}

export async function loadAutomationScripts(): Promise<AutomationScriptDefinition[]> {
  return (
    await loadAutomationStorage()
  ).scripts;
}

export async function saveAutomationScripts(
  scripts: AutomationScriptDefinition[]
): Promise<void> {
  await mutateAutomationStorage(
    current =>
      createAutomationPayload(
        scripts,
        current.timetable,
        current.visualFlow,
        current.movement
      )
  );
}

export async function loadAutomationTimetable(): Promise<TimetableEntryDefinition[]> {
  return (
    await loadAutomationStorage()
  ).timetable;
}

export async function saveAutomationTimetable(
  timetable: TimetableEntryDefinition[]
): Promise<void> {
  await mutateAutomationStorage(
    current =>
      createAutomationPayload(
        current.scripts,
        timetable,
        current.visualFlow,
        current.movement
      )
  );
}

export async function loadAutomationFlow(): Promise<AutomationFlowDocument> {
  return (
    await loadAutomationStorage()
  ).visualFlow;
}

export const FLOW_DOCUMENT_SAVED_CHANNEL = "dcc-express-hub.flow.document-saved";

export async function saveAutomationFlow(
  visualFlow: AutomationFlowDocument
): Promise<void> {
  await mutateAutomationStorage(
    current =>
      createAutomationPayload(
        current.scripts,
        current.timetable,
        visualFlow,
        current.movement
      )
  );
  // Notify the other browser windows only after persistence has succeeded.
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(FLOW_DOCUMENT_SAVED_CHANNEL);
    channel.postMessage({ type: "saved" });
    channel.close();
  }
}

export async function loadAutomationMovement(): Promise<MovementDocument> {
  return (
    await loadAutomationStorage()
  ).movement;
}

export async function saveAutomationMovement(
  movement: MovementDocument
): Promise<void> {
  await mutateAutomationStorage(
    current =>
      createAutomationPayload(
        current.scripts,
        current.timetable,
        current.visualFlow,
        movement
      )
  );
}
