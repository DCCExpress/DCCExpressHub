import { useMemo, useState } from "react";
import i18next from "i18next";
import AppConfirmDialog from "@/components/common/AppConfirmDialog";
import {
  Button,
  Card,
  Checkbox,
  Group,
  Paper,
  NumberInput,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
  ScrollArea,
} from "@mantine/core";

import { assignWagons, wagonAssignments } from "@domain/wagons";
import type { LocoTrainType } from "@domain/types";
import LocoActionsTab from "./LocoActionsTab";
import LocoFunctionsTab from "./LocoFunctionsTab";
import LocoGeneralTab from "./LocoGeneralTab";
import { DecoderHistoryProvider } from "./DecoderHistoryProvider";
import LocoCounterSettingsPanel from "./LocoCounterSettingsPanel";
import LocoStatisticsTable from "./LocoStatisticsTable";
import LocoCalibrationTab from "./LocoCalibrationTab";
import LocoDecoderProfileEditor from "./LocoDecoderProfileEditor";
import LocoListPanel from "./LocoListPanel";
import CoupledWagons from "./CoupledWagons";
import TrainGeometryPreview from "./TrainGeometryPreview";
import type { useLocoDialogState } from "./useLocoDialogState";
import "./LocoDialogContent.css";

type TFunction = (key: string) => string;
type LocoDialogState = ReturnType<typeof useLocoDialogState>;

type LocoDialogContentProps = {
  openConsist: boolean;
  state: LocoDialogState;
  t: TFunction;
};

const TRAIN_TYPE_OPTIONS: LocoTrainType[] = [
  "passenger",
  "freight",
  "mixed",
  "maintenance",
  "other",
];

const formatDateTime = (value: string | undefined): string => {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString();
};

export default function LocoDialogContent({
  openConsist,
  state,
  t,
}: LocoDialogContentProps) {
  const {
    locos,
    functionBindings,
    setFunctionBindings,
    selectedId,
    setSelectedId,
    selectedLoco,
    activeActionHook,
    setActiveActionHook,
    functionOptions,
    updateSelectedLoco,
    setLocoActive,
    addLoco,
    deleteSelectedLoco,
    addFunction,
    updateFunction,
    deleteFunction,
    updateActionsForHook,
    sendFunctionTest,
    setImageFromFile,
  } = state;

  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const pendingDeleteLoco = locos.find(loco => loco.id === pendingDeleteId) ?? null;
  const requestLocoDeletion = () => {
    if (!selectedLoco) return;
    setPendingDeleteId(selectedLoco.id);
    setDeleteConfirmationOpen(true);
  };
  const confirmLocoDeletion = () => {
    // Never delete a different locomotive if selection changed while the
    // confirmation dialog was open.
    if (pendingDeleteId && selectedLoco?.id === pendingDeleteId) {
      deleteSelectedLoco();
    }
    setDeleteConfirmationOpen(false);
    setPendingDeleteId(null);
  };

  const wagonIds = selectedLoco?.wagonIds ?? [];
  const owners = wagonAssignments(locos);
  const coupled = useMemo(() => {
    const byId = new Map(state.wagons?.map(w => [w.id, w]));
    return (selectedLoco?.wagonIds ?? []).flatMap(id => byId.get(id) ?? []);
  }, [selectedLoco?.wagonIds, state.wagons]);
  const trainTypeOptions = TRAIN_TYPE_OPTIONS.map(value => ({
    value,
    label: t(`locodialog.trainTypes.${value}`),
  }));

  return (
    <>
    <Group className="loco-dialog-content" align="stretch" gap="md" wrap="nowrap" style={{ flex: 1, minHeight: 0 }}>
      <LocoListPanel
        locos={locos}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onActiveChange={setLocoActive}
        onReorder={state.reorderLoco}
        onDraggingChange={state.setReordering}
        reorderDisabled={state.saving || state.uploading}
        onAdd={addLoco}
        
        onDeleteSelected={requestLocoDeletion}
        hasSelectedLoco={!!selectedLoco}
        t={t}
      />

      <Card className="loco-dialog-editor" withBorder p="md" style={{ flex: 1, minWidth: 0 }}>
        {!selectedLoco ? (
          <Stack align="center" justify="center" h="100%">
            <Text fw={600}>{t("locodialog.noselectedloco")}.</Text>
          </Stack>
        ) : (
          <Tabs defaultValue={openConsist ? "extended" : "general"} style={{ height: "100%", display: "flex", flexDirection: "column" }}>
            <Tabs.List>
              <Tabs.Tab value="general">{t("locodialog.tabs.general")}</Tabs.Tab>
              <Tabs.Tab value="functions">{t("locodialog.tabs.functions")}</Tabs.Tab>
              {/* Actions tab is intentionally hidden for alpha8; keep its panel and implementation intact. */}
              {/* <Tabs.Tab value="actions">{t("locodialog.tabs.actions")}</Tabs.Tab> */}
              <Tabs.Tab value="extended">{t("locodialog.extended_params")}</Tabs.Tab>
              <Tabs.Tab value="counters">{i18next.t("locoEditor.mechanical_counters")}</Tabs.Tab>
              <Tabs.Tab value="calibration">{i18next.t("locoEditor.precision_braking_experimental")}</Tabs.Tab>
              <Tabs.Tab value="decoder">{i18next.t("locoEditor.decoder_cv")}</Tabs.Tab>
              <Tabs.Tab value="statistics" style={{ marginLeft: "auto" }}>
                {t("locodialog.tabs.statistics")}
              </Tabs.Tab>
            </Tabs.List>

            <DecoderHistoryProvider key={selectedLoco.id} locoId={selectedLoco.id}>
              <Tabs.Panel value="general" pt="md" style={{ flex: 1, minHeight: 0 }}>
                <LocoGeneralTab
                  loco={selectedLoco}
                  onPatch={updateSelectedLoco}
                  onImageFile={setImageFromFile}
                  notesExpanded={state.notesExpanded}
                  setNotesExpanded={state.setNotesExpanded}
                  t={t}
                />
              </Tabs.Panel>
              <Tabs.Panel value="decoder" pt="md" style={{ flex: 1, minHeight: 0 }}>
                <ScrollArea h="100%" type="auto">
                  <LocoDecoderProfileEditor key={selectedLoco.address} loco={selectedLoco} />
                </ScrollArea>
              </Tabs.Panel>
            </DecoderHistoryProvider>

            <Tabs.Panel value="functions" pt="md" style={{ flex: 1, minHeight: 0 }}>
              <LocoFunctionsTab
                functions={selectedLoco.functions}
                functionBindings={functionBindings}
                onFunctionBindingsChange={setFunctionBindings}
                onAddFunction={addFunction}
                onUpdateFunction={updateFunction}
                onDeleteFunction={deleteFunction}
                onFunctionTest={(fn, active) => void sendFunctionTest(fn, active)}
                t={t}
              />
            </Tabs.Panel>

            <Tabs.Panel value="actions" pt="md" style={{ flex: 1, minHeight: 0 }}>
              <LocoActionsTab
                selectedLoco={selectedLoco}
                activeActionHook={activeActionHook}
                onActiveActionHookChange={setActiveActionHook}
                functionOptions={functionOptions}
                onUpdateActionsForHook={updateActionsForHook}
              />
            </Tabs.Panel>

            <Tabs.Panel
              value="extended"
              pt="md"
              style={{
                flex: 1,
                minHeight: 0,
              }}
            >
              <ScrollArea h="100%" type="auto" offsetScrollbars="present">
                <Stack gap="sm" className="consist-panel" key={selectedId}>
                  <TrainGeometryPreview loco={selectedLoco} cars={coupled} update={updateSelectedLoco} />
                  <div className="consist-columns">
                    <Paper withBorder p="sm">
                      <Stack gap={7}>
                        {state.wagons && coupled.length === wagonIds.length ? (
                          <CoupledWagons cars={coupled} stock={state.wagons} owners={owners}
                            disabled={state.saving || state.uploading} onDrag={state.setReordering}
                            change={ids => {
                              const patch = assignWagons(selectedLoco, ids, state.wagons ?? []);
                              if (patch) updateSelectedLoco(patch);
                            }} />
                        ) : <Text c="orange" size="xs">{t("wagon.loadFailed")}</Text>}
                        {!wagonIds.length && (
                          <NumberInput
                            label={i18next.t("locoEditor.total_wagon_length_mm")}
                            value={selectedLoco.wagonsLengthMm ?? 0}
                            min={0}
                            onChange={value => {
                              const wagonsLengthMm = Math.max(0, Number(value) || 0);
                              const locomotiveLengthMm = selectedLoco.locomotiveLengthMm ?? selectedLoco.length;
                              updateSelectedLoco({ locomotiveLengthMm, wagonsLengthMm, length: locomotiveLengthMm + wagonsLengthMm });
                            }}
                          />
                        )}
                      </Stack>
                    </Paper>
                    <Paper withBorder p="sm">
                      <Stack gap="xs">
                        <Text size="sm" fw={600}>{t("wagon.geometry")}</Text>
                        <Select
                          label={t("locodialog.train_type")}
                          data={trainTypeOptions}
                          value={selectedLoco.trainType ?? "passenger"}
                          allowDeselect={false}
                          onChange={value => updateSelectedLoco({ trainType: (value ?? "passenger") as LocoTrainType })}
                        />
                        <Group grow align="start">
                          <NumberInput
                            label={i18next.t("locoEditor.locomotive_length_mm")}
                            value={selectedLoco.locomotiveLengthMm ?? selectedLoco.length}
                            min={1}
                            onChange={value => {
                              const locomotiveLengthMm = Math.max(1, Number(value) || 1);
                              const wagonsLengthMm = selectedLoco.wagonsLengthMm ?? 0;
                              updateSelectedLoco({ locomotiveLengthMm, wagonsLengthMm, length: locomotiveLengthMm + wagonsLengthMm });
                            }}
                          />
                          <NumberInput
                            label={i18next.t("locoEditor.train_clearance_margin_mm")}
                            value={selectedLoco.trainClearanceMarginMm ?? 30}
                            min={0}
                            max={2000}
                            onChange={value => updateSelectedLoco({ trainClearanceMarginMm: Math.max(0, Number(value) || 0) })}
                          />
                        </Group>
                        <Checkbox
                          label={i18next.t("locoEditor.entire_train_electrically_detectable")}
                          checked={selectedLoco.entireTrainDetectable ?? false}
                          onChange={event => updateSelectedLoco({ entireTrainDetectable: event.currentTarget.checked })}
                        />
                        <Text size="xs" c="dimmed">{selectedLoco.entireTrainDetectable
                          ? t("locoEditor.enable_only_when_the_last_vehicle_also")
                          : t("locoEditor.locomotive_only_detection_an_off_sensor_does")}</Text>
                        <details className="consist-help">
                          <summary>{t("wagon.how")}</summary>
                          <Stack gap={6} mt={6}>
                            {["wagon.minimumHint", "locoEditor.consist_direction_braking",
                              "locoEditor.a_block_detects_electrical_occupancy_along_its",
                              "locoEditor.entire_train_electrically_detectable_occupancy_can_remain"].map(key =>
                              <Text key={key} size="xs">{t(key)}</Text>)}
                          </Stack>
                        </details>
                      </Stack>
                    </Paper>
                  </div>
                </Stack>
              </ScrollArea>
            </Tabs.Panel>

            <Tabs.Panel value="counters" pt="md" style={{ flex: 1, minHeight: 0 }}>
              <ScrollArea h="100%" type="auto">
                <Stack gap="md" maw={620}>
                <TextInput
                  label={t("locodialog.last_run_at")}
                  value={formatDateTime(selectedLoco.lastRunAt)}
                  placeholder={t("locodialog.last_run_at_empty")}
                  disabled
                  readOnly
                />

                <LocoCounterSettingsPanel
                  loco={selectedLoco}
                  onPatch={updateSelectedLoco}
                  t={t}
                />
                </Stack>
              </ScrollArea>
            </Tabs.Panel>

            <Tabs.Panel
              value="calibration"
              pt="md"
              style={{
                flex: 1,
                minHeight: 0,
              }}
            >
              <LocoCalibrationTab
                savedLoco={state.savedLoco}
                saving={state.saving}
                loco={selectedLoco}
                onPatch={updateSelectedLoco}
              />
            </Tabs.Panel>

            <Tabs.Panel
              value="statistics"
              pt="md"
              style={{
                flex: 1,
                minHeight: 0,
              }}
            >
              <LocoStatisticsTable
                locos={locos}
                t={t}
              />
            </Tabs.Panel>
          </Tabs>
        )}
      </Card>
    </Group>
    <AppConfirmDialog
      opened={deleteConfirmationOpen}
      onCancel={() => { setDeleteConfirmationOpen(false); setPendingDeleteId(null); }}
      onConfirm={confirmLocoDeletion}
      title={i18next.t("locoEditor.deleteTitle", { defaultValue: "Delete locomotive?" })}
      message={i18next.t("locoEditor.deleteMessage", {
        defaultValue: "Remove locomotive {{name}} (DCC address {{address}}) from the editor? Save to apply the deletion.",
        name: pendingDeleteLoco?.name || t("locodialog.unknownloco"),
        address: pendingDeleteLoco?.address ?? "—",
      })}
      confirmLabel={t("locodialog.delete")}
      confirmDisabled={!pendingDeleteLoco}
    />
    </>
  );
}
