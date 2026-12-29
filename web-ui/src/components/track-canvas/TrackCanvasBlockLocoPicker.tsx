import { showNotification } from "@mantine/notifications";
import i18next from "i18next";
import { useTranslation } from "react-i18next";
import { useEffect, useState, useSyncExternalStore } from "react";
import { closureSnapshot, subscribeClosures } from "../../services/blockClosures";
import AppModal from "../common/AppModal";
import { Box, Button, TextInput, Group, Modal, Popover, SegmentedControl, Stack, Text, Tooltip, useMantineColorScheme } from "@mantine/core";
import { cityText } from "@domain/cityEconomy";
import { IconLock, IconLockOpen, IconPackage, IconRoute, IconTrash, IconTrain } from "@tabler/icons-react";

import type { Loco } from "@domain/types";
import type { BlockElement } from "../../models/editor/elements/BlockElement";
import {
  clearOptimisticBlockTargetLoco,
  getBlockTargetLocoAddress,
} from "../../services/blockTargetLocoRuntime";
import { wsApi } from "../../services/wsApi";
import { wsClient } from "../../services/wsClient";
import LocoImage from "../loco/LocoImage";
import LocoPicker from "../loco/LocoPicker";

export type TrackCanvasBlockLocoPickerProps = {
  opened: boolean;
  locos: Loco[];
  selectedBlock: BlockElement | null;
  onTransfer?: ((blockId: number, address: number) => void) | undefined;
  onClose: () => void;
  routeBlockedReason: string | null;
  onBeginBlockSelection?: (loco: Loco) => void;
  blockSelectionActive?: boolean;
  popupX?: number;
  popupY?: number;
};

function showDisconnectedNotification(): void {
  showNotification({
    color: "red",
    title: "WebSocket",
    message: i18next.t(
      "ui.wsLost"
    ),
  });
}

export function TrackCanvasBlockLocoPicker({
  opened,
  locos,
  selectedBlock,
  onClose,
  onTransfer,
  routeBlockedReason,
  onBeginBlockSelection,
  blockSelectionActive = false,
  popupX = 0,
  popupY = 0,
}: TrackCanvasBlockLocoPickerProps) {
  const { t } = useTranslation();
  const closures = useSyncExternalStore(subscribeClosures, closureSnapshot);
  const closure = selectedBlock && closures.get(selectedBlock.id);
  const [closureAction, setClosureAction] = useState<"close" | "open" | null>(null);
  const [reason, setReason] = useState("");
  const closureLabel = t(closure ? "ui.closureOpen" : "ui.closureClose");
  const { colorScheme } = useMantineColorScheme();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingLoco, setPendingLoco] = useState<Loco | null>(null);
  const [orientation, setOrientation] = useState("normal");
  useEffect(() => { setClosureAction(null); setReason(""); setPickerOpen(false); setPendingLoco(null); }, [opened, selectedBlock?.id]);

  /*
   * Actual and target locomotive state are separate.
   *
   * The old picker looked only at selectedBlock.locoAddress. Therefore a
   * target-only block appeared as "empty" to LocoPicker and its Remove button
   * was disabled.
   */
  const targetLocoAddress =
    selectedBlock
      ? getBlockTargetLocoAddress(
          selectedBlock.id
        )
      : 0;

  /*
   * Prefer the real/actual locomotive. If the block has no actual locomotive
   * but does have a target, highlight that target in the list.
   */
  const selectedLocoAddress =
    selectedBlock?.locoAddress &&
    selectedBlock.locoAddress > 0
      ? selectedBlock.locoAddress
      : targetLocoAddress;

  const selectedLocoId =
    selectedLocoAddress > 0
      ? locos.find(
          loco =>
            loco.address ===
            selectedLocoAddress
        )?.id || ""
      : "";

  /*
   * runtimeTransitLocoAddress is included as a visual/runtime fallback. The
   * authoritative target marker normally comes from blockTargetLocoRuntime.
   */
  const canRemoveLoco =
    Boolean(
      selectedBlock &&
      (
        selectedBlock.locoAddress > 0 ||
        targetLocoAddress > 0 ||
        selectedBlock.runtimeTransitLocoAddress > 0
      )
    );

  const removeBlockLoco = () => {
    if (!selectedBlock || !canRemoveLoco) return;
    const blockId = String(selectedBlock.id);
    if (!wsApi.setBlockRemove(blockId, null)) {
      showDisconnectedNotification();
      return;
    }
    clearOptimisticBlockTargetLoco(blockId);
    selectedBlock.locoAddress = 0;
    selectedBlock.runtimeTransitLocoAddress = 0;
    wsApi.getBlocks();
    onClose();
  };

  const routeLoco = locos.find(loco => loco.address === selectedBlock?.locoAddress);
  return (
    <>
    <Popover opened={opened && !closureAction && !pickerOpen && !pendingLoco && !blockSelectionActive} onChange={value => { if (!value) onClose(); }}
      withinPortal withArrow shadow="xl" zIndex={2100} position="bottom" offset={14} closeOnClickOutside closeOnEscape>
      <Popover.Target>
        <Box style={{ position: "fixed", left: popupX, top: popupY, width: 0, height: 0, pointerEvents: "none" }}/>
      </Popover.Target>
      <Popover.Dropdown p={4} style={{ background: "var(--mantine-color-dark-7)", touchAction: "manipulation" }} onPointerDown={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
        <Group gap={4} wrap="nowrap">
          {([
            { key: "remove", label: "Remove locomotive", disabled: !canRemoveLoco, icon: <IconTrash size={28} />, action: removeBlockLoco },
            { key: "select", label: "Select locomotive", disabled: !!closure, icon: <IconTrain size={28} />, action: () => setPickerOpen(true) },
            { key: "route", label: routeBlockedReason ?? i18next.t("ui.quickRouteDrive"), disabled: !routeLoco || !onBeginBlockSelection || !!routeBlockedReason || !!closure, icon: <IconRoute size={28} />,
              action: () => { if (!closure && !routeBlockedReason && routeLoco && onBeginBlockSelection) { onBeginBlockSelection(routeLoco); onClose(); } } },
            { key: "closure", label: closure?.reason ? closureLabel + " · " + closure.reason : closureLabel,
              disabled: !selectedBlock || (!closure && canRemoveLoco),
              icon: closure ? <IconLockOpen color="var(--mantine-color-teal-5)" size={28} /> : <IconLock color="var(--mantine-color-red-5)" size={28} />,
              action: () => setClosureAction(closure ? "open" : "close") },
            ...(onTransfer ? [{ key: "cargo", label: cityText("transfer"), disabled: !selectedBlock || selectedBlock.locoAddress <= 0,
              icon: <IconPackage size={28} />, action: () => {
                if (!selectedBlock || selectedBlock.locoAddress <= 0 || !onTransfer) return;
                onTransfer(selectedBlock.id, selectedBlock.locoAddress);
                onClose();
              } }] : []),
          ] as const).map(button => (
            <Tooltip key={button.key} label={button.label}>
              <Box style={{ display: "flex" }}>
              <Box component="button" type="button" className="signal-aspect-button"
                aria-label={button.label} disabled={button.disabled}
                onPointerDown={event => event.stopPropagation()}
                onClick={button.action}
                style={{ width: "min(68px, 17vw)", height: "min(68px, 17vw)", padding: 0, boxSizing: "border-box",
                  border: `1px solid ${colorScheme === "dark" ? "#666" : "black"}`, borderRadius: 4,
                  display: "grid", placeItems: "center", color: "var(--mantine-color-text)",
                  background: colorScheme === "dark" ? "var(--mantine-color-dark-7)" : "var(--mantine-color-gray-4)",
                  cursor: button.disabled ? "not-allowed" : "pointer",
                  opacity: button.disabled ? 0.35 : 1, pointerEvents: button.disabled ? "none" : "auto", touchAction: "manipulation" }}>
                {button.icon}
              </Box>
              </Box>
            </Tooltip>
          ))}
        </Group>
      </Popover.Dropdown>
    </Popover>
    <AppModal opened={opened && !!closureAction} onClose={onClose} centered size="md" zIndex={3100}
      title={t(closureAction === "open" ? "ui.closureOpen" : "ui.closureClose") + " · " + (selectedBlock?.name ?? "")}>
      <Stack>
        {closureAction === "close" ? <>
          <TextInput autoFocus label={t("ui.closureReason")} maxLength={160} value={reason}
            onChange={event => setReason(event.currentTarget.value)} />
          <Text size="sm">{t("ui.closureManual")}</Text>
        </> : <>
          {closure?.reason && <Text style={{ overflowWrap: "anywhere" }}>{closure.reason}</Text>}
          <Text size="sm">{t("ui.closureResume")}</Text>
        </>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>{t("ui.cancel")}</Button>
          <Button color={closureAction === "close" ? "red" : "teal"} onClick={() => {
            if (!selectedBlock || !closureAction) return;
            if (!wsApi.setBlockClosure(selectedBlock.id, closureAction === "close", reason.trim()))
              return showDisconnectedNotification();
            onClose();
          }}>{t(closureAction === "open" ? "ui.closureOpen" : "ui.closureClose")}</Button>
        </Group>
      </Stack>
    </AppModal>
    <LocoPicker
      opened={opened && pickerOpen && !pendingLoco && !blockSelectionActive}
      locos={locos}
      selectedLocoId={selectedLocoId}
      title={
        selectedBlock?.name && selectedBlock.name !== "element"
          ? i18next.t("ui.block", { value1: selectedBlock.name })
          : i18next.t("ui.assignLocomotiveToBlock")
      }
      onClose={onClose}
      onSelect={loco => {
        if (!selectedBlock) return;
        setOrientation(wsClient.getLatestLocoState(loco.address)?.orientationReversed ? "reversed" : "normal");
        setPendingLoco(loco);
      }}
    />
    <Modal opened={opened && !!pendingLoco} onClose={() => setPendingLoco(null)}
      title="Locomotive orientation" centered zIndex={3100}>
      {pendingLoco && <Stack>
        <LocoImage locoId={pendingLoco.id} image={pendingLoco.image} name={pendingLoco.name} orientationOverride={orientation === "reversed"} width={280} height={70} />
        <Text size="sm">Select the locomotive's orientation relative to the block's Forward direction.</Text>
        <Stack gap={2}>
          <Text size="xs"><strong>Normal:</strong> The A-end faces Forward.</Text>
          <Text size="xs"><strong>Reversed:</strong> The A-end faces Reverse.</Text>
        </Stack>
        <SegmentedControl fullWidth value={orientation} onChange={setOrientation}
          data={[{ label: "Normal", value: "normal" }, { label: "Reversed", value: "reversed" }]} />
        <Button onClick={() => {
        if (!selectedBlock) return;
        const loco = pendingLoco;
        const blockId =
          String(
            selectedBlock.id
          );

        /*
         * Do not destroy the local visual target state until the command is
         * actually queued to the WebSocket. Previously the picker closed even
         * when wsClient.send() returned false, which made a failed assignment
         * look like a successful click.
         */
        const sent =
          wsApi.setBlock(
            blockId,
            loco.id,
            loco.address,
            orientation === "reversed"
          );

        if (!sent) {
          showDisconnectedNotification();
          return;
        }

        /*
         * A manual locomotive assignment replaces every temporary target state
         * for this block.
         */
        clearOptimisticBlockTargetLoco(
          blockId
        );

        selectedBlock.runtimeTransitLocoAddress =
          0;

        /*
         * The Hub's blockStateChanged broadcast is authoritative. Request a
         * snapshot as well so a missed/delayed broadcast cannot leave the
         * canvas stale. WebSocket frames are ordered, therefore getBlocks is
         * processed after the setBlock command.
         */
        wsApi.getBlocks();

        setPendingLoco(null);
        onClose();
      }}>Assign locomotive</Button>
      </Stack>}
    </Modal>
    </>
  );
}
