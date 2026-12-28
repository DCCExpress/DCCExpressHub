import { migrateBindingNames } from "../domain/functionBindingNames";
import i18next from "i18next";
import { backupKind, isWorkspaceZip } from "../domain/backupFile";
import {
  showNotification,
} from "@mantine/notifications";

import type {
  FunctionBinding,
  Loco,
  SignalLogicDocumentDto,
} from "@domain/types";

import {
  importLocoImages,
  type LocoImageBackup,
} from "@/api/imageApi";

import {
  saveSignalLogicRulesWs,
} from "@/api/signalLogicWsApi";

import {
  isDeviceConfigurationDocument,
  type DeviceConfigurationDocument,
} from "@/DeviceConfigurationPage";

import {
  saveAutomationPayload,
  type AutomationStoragePayload,
} from "@/services/automationApi";

import {
  saveSandboxSource,
} from "@/api/sandboxApi";

import {
  saveFunctionBindings,
} from "@/api/domainApi";

export type BinaryAssetBackup = {
  name: string;
  contentType: string;
  dataBase64: string;
};

export type LocoCounterBackup = {
  version?: number;
  items: Array<{
    address: number;
    totalKm: number;
    totalHours: number;
  }>;
};

export type DccExpressHubBackup = {
  format: "dcc-express-lite-backup";
  version: 4;
  exportedAt: string;
  layout?: unknown;
  locos?: Loco[];
  images?: LocoImageBackup[];
  signalLogic?: SignalLogicDocumentDto;
  devices?: DeviceConfigurationDocument;
  automations?: AutomationStoragePayload;
  functionBindings?: FunctionBinding[];
  locoCounters?: LocoCounterBackup;
  audio?: BinaryAssetBackup[];
  sandboxScript?: {
    path: "/scripts/sandbox.js";
    source: string;
  };
};

export type BackupOperationResult = {
  completed: string[];
  warnings: string[];
};

function errorMessage(
  error: unknown
): string {
  return error instanceof Error
    ? error.message
    : String(error);
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}


function base64ToFile(
  asset: BinaryAssetBackup
): File {
  const binary =
    atob(
      asset.dataBase64
    );

  const bytes =
    new Uint8Array(
      binary.length
    );

  for (
    let index = 0;
    index < binary.length;
    index += 1
  ) {
    bytes[index] =
      binary.charCodeAt(
        index
      );
  }

  return new File(
    [bytes],
    asset.name,
    {
      type:
        asset.contentType ||
        "application/octet-stream",
    }
  );
}

async function importStorageDirectory(
  directory: string,
  files: BinaryAssetBackup[]
): Promise<void> {
  for (const asset of files) {
    const formData =
      new FormData();

    const file =
      base64ToFile(
        asset
      );

    formData.append(
      "file",
      file,
      file.name
    );

    const response =
      await fetch(
        `/upload?path=${encodeURIComponent(
          directory
        )}`,
        {
          method: "POST",
          body: formData,
        }
      );

    if (!response.ok) {
      throw new Error(
        `${directory}/${file.name}: HTTP ${response.status}`
      );
    }
  }
}

export async function exportFullBackup(): Promise<BackupOperationResult> {
  const response = await fetch("/api/backup/workspace", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(i18next.t("ui.zipExportFailed") + " (HTTP " + response.status + ")");
  }
  const blob = await response.blob();
  if (!await isWorkspaceZip(blob)) throw new Error(i18next.t("ui.zipExportFailed"));
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = `dccexpresshub-workspace-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  showNotification({
    color: "teal",
    title: i18next.t("ui.zipExported"),
    message: i18next.t("ui.zipContents"),
  });
  return { completed: ["full workspace data/ and sd/"], warnings: [] };
}

async function postJson(
  path: string,
  body: unknown
): Promise<void> {
  const response =
    await fetch(
      path,
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/json",
        },
        body:
          JSON.stringify(
            body
          ),
      }
    );

  if (!response.ok) {
    let message =
      `${path}: HTTP ${response.status}`;

    try {
      const value =
        await response.json() as {
          message?: unknown;
        };

      if (
        typeof value.message ===
        "string"
      ) {
        message =
          value.message;
      }
    } catch {
      // Keep status fallback.
    }

    throw new Error(
      message
    );
  }
}

export async function importFullBackup(
  file: File
): Promise<BackupOperationResult> {
  const kind = await backupKind(file);
  if (!kind) throw new Error(i18next.t("ui.invalidBackupFormat"));
  if (kind === "zip") {
    const response = await fetch("/api/backup/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/zip" },
      body: file,
    });
    if (!response.ok) {
      throw new Error(`${i18next.t("ui.zipImportFailed")} HTTP ${response.status} — ${await response.text()}`);
    }
    showNotification({
      color: "yellow",
      title: i18next.t("ui.zipStaged"),
      message: i18next.t("ui.zipRestart"),
      autoClose: false,
    });
    return { completed: ["workspace restore staged (backend restart required)"], warnings: [] };
  }
  const parsed =
    JSON.parse(
      await file.text()
    ) as unknown;

  if (
    !isRecord(parsed)
  ) {
    throw new Error(
      i18next.t("ui.thisIsNotAValidDccexpresshubBackupFile")
    );
  }

  if (
    parsed.format !== undefined &&
    parsed.format !==
      "dcc-express-lite-backup"
  ) {
    throw new Error(
      i18next.t("ui.thisIsNotADccexpresshubBackupFile")
    );
  }

  const hasLayout =
    Object.prototype.hasOwnProperty.call(
      parsed,
      "layout"
    ) &&
    parsed.layout !== null;

  const locos =
    Array.isArray(
      parsed.locos
    )
      ? parsed.locos as Loco[]
      : null;

  const images =
    Array.isArray(
      parsed.images
    )
      ? parsed.images as LocoImageBackup[]
      : null;

  const signalLogic =
    isRecord(
      parsed.signalLogic
    ) &&
    Array.isArray(
      parsed.signalLogic.groups
    )
      ? parsed.signalLogic as SignalLogicDocumentDto
      : null;

  const devices =
    isDeviceConfigurationDocument(
      parsed.devices
    )
      ? parsed.devices
      : null;

  const automations =
    isRecord(
      parsed.automations
    ) &&
    Array.isArray(
      parsed.automations.scripts
    )
      ? parsed.automations as unknown as AutomationStoragePayload
      : null;

  const functionBindings =
    Array.isArray(
      parsed.functionBindings
    )
      ? parsed.functionBindings as FunctionBinding[]
      : null;

  const locoCounters =
    isRecord(
      parsed.locoCounters
    ) &&
    Array.isArray(
      parsed.locoCounters.items
    )
      ? parsed.locoCounters as unknown as LocoCounterBackup
      : null;

  const audio =
    Array.isArray(
      parsed.audio
    )
      ? parsed.audio as BinaryAssetBackup[]
      : null;

  const sandboxScript =
    isRecord(
      parsed.sandboxScript
    ) &&
    parsed.sandboxScript.path ===
      "/scripts/sandbox.js" &&
    typeof parsed.sandboxScript.source ===
      "string"
      ? parsed.sandboxScript.source
      : null;

  if (
    !hasLayout &&
    locos === null &&
    images === null &&
    signalLogic === null &&
    devices === null &&
    automations === null &&
    functionBindings === null &&
    locoCounters === null &&
    audio === null &&
    sandboxScript === null
  ) {
    throw new Error(
      i18next.t("ui.theFileContainsNoLayoutLocomotiveImageSignalLogicHal")
    );
  }

  const completed:
    string[] = [];

  const warnings:
    string[] = [];

  if (hasLayout) {
    try {
      await postJson(
        "/api/layout",
        parsed.layout
      );

      completed.push(
        "layout"
      );
    } catch (error) {
      warnings.push(
        `layout: ${errorMessage(error)}`
      );
    }
  }

  if (
    locos !== null
  ) {
    try {
      await postJson(
        "/api/locos",
        locos
      );

      completed.push(
        `${locos.length} locomotives`
      );
    } catch (error) {
      warnings.push(
        `locomotives: ${errorMessage(error)}`
      );
    }
  }

  if (
    images !== null
  ) {
    try {
      await importLocoImages(
        images
      );

      completed.push(
        `${images.length} images`
      );
    } catch (error) {
      warnings.push(
        `images: ${errorMessage(error)}`
      );
    }
  }

  if (
    signalLogic !== null
  ) {
    try {
      await saveSignalLogicRulesWs(
        signalLogic
      );

      completed.push(
        "signal logic"
      );
    } catch (error) {
      warnings.push(
        `signal logic: ${errorMessage(error)}`
      );
    }
  }

  if (
    automations !== null
  ) {
    try {
      await saveAutomationPayload(
        automations
      );

      completed.push(
        `${automations.scripts.length} automations`
      );
    } catch (error) {
      warnings.push(
        `automations: ${errorMessage(error)}`
      );
    }
  }

  if (
    functionBindings !== null
  ) {
    try {
      const unique = migrateBindingNames(functionBindings);
      await saveFunctionBindings(unique);
      if (unique.some((b, i) => b !== functionBindings[i])) warnings.push(i18next.t("ui.functionBindingMigrated"));

      completed.push(
        `${functionBindings.length} function bindings`
      );
    } catch (error) {
      warnings.push(
        `function bindings: ${errorMessage(error)}`
      );
    }
  }

  if (
    locoCounters !== null
  ) {
    try {
      await postJson(
        "/api/loco-counters",
        locoCounters
      );

      completed.push(
        `${locoCounters.items.length} loco counters`
      );
    } catch (error) {
      warnings.push(
        `loco counters: ${errorMessage(error)}`
      );
    }
  }

  if (
    audio !== null
  ) {
    try {
      await importStorageDirectory(
        "/sd/audio",
        audio
      );

      completed.push(
        `${audio.length} audio files`
      );
    } catch (error) {
      warnings.push(
        `audio: ${errorMessage(error)}`
      );
    }
  }

  if (
    sandboxScript !== null
  ) {
    try {
      await saveSandboxSource(
        sandboxScript
      );

      completed.push(
        "JavaScript Sandbox script"
      );
    } catch (error) {
      warnings.push(
        `Sandbox script: ${errorMessage(error)}`
      );
    }
  }

  // Device configuration stays last because future firmware may
  // restart immediately after applying it.
  if (
    devices !== null
  ) {
    try {
      await postJson(
        "/api/device-config",
        devices
      );

      completed.push(
        `${devices.devices.length} HAL devices`
      );
    } catch (error) {
      warnings.push(
        `HAL devices: ${errorMessage(error)}`
      );
    }
  }

  if (
    completed.length === 0
  ) {
    throw new Error(
      i18next.t("ui.noDataCouldBeRestored", { value1: warnings.join("; ") })
    );
  }

  showNotification({
    color:
      warnings.length > 0
        ? "yellow"
        : "teal",
    title:
      warnings.length > 0
        ? "Backup imported with warnings"
        : "Backup imported",
    message:
      `${completed.join(", ")} restored.` +
      (
        warnings.length > 0
          ? ` Skipped: ${warnings.join("; ")}`
          : ""
      ),
  });

  if (
    hasLayout ||
    locos !== null ||
    automations !== null ||
    functionBindings !== null ||
    locoCounters !== null
  ) {
    window.setTimeout(
      () =>
        window.location.reload(),
      250
    );
  }

  return {
    completed,
    warnings,
  };
}
