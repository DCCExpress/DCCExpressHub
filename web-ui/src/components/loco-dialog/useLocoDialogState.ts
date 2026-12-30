import { getWagons } from "@/api/wagonApi";
import type { Wagon } from "@domain/wagons";
import { moveLoco } from "./locoOrder";
import { duplicateBindingIds, migrateBindingNames } from "@/domain/functionBindingNames";
import i18next from "i18next";
import { useEffect, useMemo, useRef, useState } from "react";

import type {
  FunctionBinding,
  Loco,
  LocoAction,
  LocoActionHook,
  LocoFunction,
} from "@domain/types";

import {
  getFunctionBindings,
  getLocos,
  saveFunctionBindings,
  saveLocos,
} from "../../api/domainApi";
import { uploadLocoImage } from "../../api/imageApi";
import { wsApi } from "../../services/wsApi";
import { ensureLocoFunctions } from "@domain/locoFunctions";
import {
  createDefaultFunction,
  createEmptyLoco,
  createEmptyLocoActions,
} from "./locoDialogHelpers";

export function useLocoDialogState(
  opened: boolean,
  onSaved: (() => void) | undefined,
  t: (key: string) => string,
  loadLocos: () => Promise<Loco[]> = getLocos,
  persistLocos: (locos: Loco[]) => Promise<void> = saveLocos,
  consistId?: string
) {
  const [wagons, setWagons] = useState<Wagon[] | null>(null);
  const [locos, setLocos] = useState<Loco[]>([]);
  const [savedLocos, setSavedLocos] = useState<Loco[]>([]);
  const [
    functionBindings,
    setFunctionBindings,
  ] = useState<FunctionBinding[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [reordering, setReordering] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const uploads = useRef(new Map<Loco["id"], File>());
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [activeActionHook, setActiveActionHook] = useState<LocoActionHook>("beforeStart");

  useEffect(() => {
    uploads.current.clear();
    setUploading(false);
    if (!opened) return;
    setNotesExpanded(false);

    void (async () => {
      try {
        setLoading(true);
        setMessage("");
        const [
          data,
          bindings,
          catalog,
        ] = await Promise.all([
          loadLocos(),
          getFunctionBindings(),
          getWagons().catch(() => null),
        ]);

        const loaded = data.map(ensureLocoFunctions);
        setWagons(catalog?.items ?? null);
        setLocos(loaded);
        setSavedLocos(loaded);
        const unique = migrateBindingNames(bindings);
        setFunctionBindings(unique);
        if (unique.some((b, i) => b !== bindings[i])) setMessage(t("ui.functionBindingMigrated"));
        setSelectedId(data.find(loco => loco.id === consistId)?.id ?? data[0]?.id ?? "");
      } catch (error) {
        console.error(error);
        setMessage(t("locodialog.couldnotloadlocos"));
      } finally {
        setLoading(false);
      }
    })();
  }, [opened, t, loadLocos, consistId]);

  const selectedLoco = useMemo(
    () => locos.find(loco => loco.id === selectedId) ?? null,
    [locos, selectedId]
  );

  /*
   * Mantine Select requires every option value to be unique.
   *
   * Function actions reference a DCC function by function number, not by the
   * editor-only function ID. While the user edits a function number it is
   * perfectly possible to have a temporary duplicate (for example two F1
   * entries). Passing both to Select would produce duplicate value "1" and
   * Mantine intentionally throws an exception.
   *
   * Keep the editor state untouched, but expose at most one Select option for
   * each DCC function number. If duplicates temporarily exist, the first one
   * wins until the user finishes editing.
   */
  const functionOptions = useMemo(() => {
    const unique = new Map<string, { value: string; label: string }>();

    for (const fn of selectedLoco?.functions ?? []) {
      const value = String(fn.number);

      if (unique.has(value)) continue;

      unique.set(value, {
        value,
        label: `${fn.icon ? `${fn.icon} ` : ""}F${fn.number} - ${fn.name}`,
      });
    }

    return [...unique.values()];
  }, [selectedLoco?.functions]);

  const updateSelectedLoco = (patch: Partial<Loco>): void => {
    if (!selectedLoco) return;

    setLocos(previous =>
      previous.map(loco =>
        loco.id === selectedLoco.id
          ? { ...loco, ...patch }
          : loco
      )
    );
  };

  const reorderLoco = (id: string, to: number) => {
    setLocos(previous => moveLoco(previous, id, to));
    setMessage("");
  };

  const setLocoActive = (id: string, active: boolean): void => {
    setLocos(previous => previous.map(loco => loco.id === id ? { ...loco, active } : loco));
  };

  const addLoco = (): void => {
    const loco = createEmptyLoco();
    setLocos(previous => [...previous, loco]);
    setSelectedId(loco.id);
  };

  const deleteSelectedLoco = (): void => {
    if (!selectedLoco) return;

    const next = locos.filter(loco => loco.id !== selectedLoco.id);
    setLocos(next);
    setSelectedId(next[0]?.id ?? "");
  };

  const addFunction = (): void => {
    if (!selectedLoco) return;

    const maxFn = selectedLoco.functions.reduce(
      (max, fn) => Math.max(max, fn.number),
      -1
    );

    updateSelectedLoco({
      functions: [
        ...selectedLoco.functions,
        createDefaultFunction(maxFn + 1),
      ],
    });
  };

  const updateFunction = (
    fnId: string,
    patch: Partial<LocoFunction>
  ): void => {
    if (!selectedLoco) return;
    if (patch.showOnLocoCard === true) {
      const selected = selectedLoco.functions.filter(fn => fn.showOnLocoCard ?? fn.number < 5);
      if (!selected.some(fn => fn.id === fnId) && selected.length >= 5) return;
    }

    updateSelectedLoco({
      functions: selectedLoco.functions.map(fn =>
        fn.id === fnId ? { ...fn, ...patch, number: fn.number } : fn
      ),
    });
  };

  const deleteFunction = (fnId: string): void => {
    if (!selectedLoco) return;

    updateSelectedLoco({
      functions: selectedLoco.functions.filter(fn => fn.id !== fnId),
    });
  };

  const updateActionsForHook = (
    hook: LocoActionHook,
    actions: LocoAction[]
  ): void => {
    if (!selectedLoco) return;

    updateSelectedLoco({
      actions: {
        ...createEmptyLocoActions(),
        ...(selectedLoco.actions ?? {}),
        [hook]: actions,
      },
    });
  };

  const sendFunctionTest = async (
    fn: LocoFunction,
    active: boolean
  ): Promise<void> => {
    if (!selectedLoco) return;

    try {
      setMessage("");
      await wsApi.setLocoFunction(selectedLoco.address, fn.number, active);
      setMessage(i18next.t("ui.fSent", { value1: fn.number, value2: active ? "ON" : "OFF" }));
    } catch (error) {
      console.error(error);
      setMessage(i18next.t("ui.fCommandFailed", { value1: fn.number }));
    }
  };

  const setImageFromFile = (file: File | null): void => {
    if (!file || !selectedLoco) return;

    const locoId = selectedLoco.id;
    uploads.current.set(locoId, file);
    setUploading(true);

    void (async () => {
      try {
        setMessage("");
        const imagePath = await uploadLocoImage(file);
        if (uploads.current.get(locoId) !== file) return;

        setLocos(previous =>
          previous.map(loco =>
            loco.id === locoId
              ? { ...loco, image: imagePath }
              : loco
          )
        );

        setMessage(t("common.success"));
      } catch (error) {
        if (uploads.current.get(locoId) !== file) return;
        console.error(error);
        setMessage(i18next.t("ui.imageUploadFailed"));
      } finally {
        if (uploads.current.get(locoId) === file) {
          uploads.current.delete(locoId);
          setUploading(uploads.current.size > 0);
        }
      }
    })();
  };

  const handleSave = async (): Promise<void> => {
    if (uploads.current.size) return;
    if (duplicateBindingIds(functionBindings).size) {
      setMessage(t("ui.functionBindingDuplicate"));
      return;
    }
    try {
      setSaving(true);
      setMessage("");
      const submitted = locos.map(loco => ensureLocoFunctions({
          ...loco,
          minimumSpeed: loco.minimumSpeed ?? 8,
          mediumSpeed: loco.mediumSpeed ?? 24,
          cruisingSpeed: loco.cruisingSpeed ?? Math.min(20, loco.maxSpeed || 126),
        }));
      await Promise.all([
        persistLocos(submitted).then(() => setSavedLocos(submitted)),
        saveFunctionBindings(
          functionBindings
        ),
      ]);
      setMessage(t("common.success"));
      onSaved?.();
    } catch (error) {
      console.error(error);
      setMessage(t(error instanceof Error && error.message === "wagonConflict" ? "wagon.conflict" : "locodialog.couldnotsave"));
    } finally {
      setSaving(false);
    }
  };

  return {
    wagons,
    locos,
    functionBindings,
    setFunctionBindings,
    selectedId,
    setSelectedId,
    reordering,
    setReordering,
    notesExpanded,
    setNotesExpanded,
    loading,
    saving,
    uploading,
    message,
    activeActionHook,
    setActiveActionHook,
    selectedLoco,
    savedLoco: savedLocos.find(loco => loco.id === selectedId),
    functionOptions,
    updateSelectedLoco,
    setLocoActive,
    reorderLoco,
    addLoco,
    deleteSelectedLoco,
    addFunction,
    updateFunction,
    deleteFunction,
    updateActionsForHook,
    sendFunctionTest,
    setImageFromFile,
    handleSave,
  };
}
