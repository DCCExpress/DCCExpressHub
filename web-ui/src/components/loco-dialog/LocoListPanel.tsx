import { createPortal } from "react-dom";
import { useLocoReorder } from "./useLocoReorder";
import "./LocoListPanel.css";
import locoI18n from "i18next";
import {
  UnstyledButton,
  Button,
  Card,
  Divider,
  Group,
  ScrollArea,
  Stack,
  Checkbox,
  Text,
} from "@mantine/core";

import {
  IconGripVertical,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";

import type { Loco } from "@domain/types";
import LocoImage from "../loco/LocoImage";

type LocoListPanelProps = {
  locos: Loco[];
  selectedId: string;
  onSelect: (id: string) => void;
  onActiveChange: (id: string, active: boolean) => void;
  onReorder: (id: string, to: number) => void;
  onDraggingChange: (dragging: boolean) => void;
  reorderDisabled: boolean;
  onAdd: () => void;
  onDeleteSelected: () => void;
  hasSelectedLoco: boolean;
  t: (key: string) => string;
};

export default function LocoListPanel({
  locos,
  selectedId,
  onSelect,
  onActiveChange,
  onReorder,
  onDraggingChange,
  reorderDisabled,
  onAdd,
  onDeleteSelected,
  hasSelectedLoco,
  t,
}: LocoListPanelProps) {
  const order = useLocoReorder(locos, reorderDisabled, onReorder, onDraggingChange);
  const preview = order.preview;
  const dragged = preview && locos[preview.drag.from];
  return (
    <Card className="loco-dialog-list-panel" withBorder p="sm" style={{ width: 320, display: "flex", flexDirection: "column" }}>
      <Group justify="space-between" mb="sm">
        <Text fw={600}>{t("locodialog.mozdonylista")}</Text>
        <Button size="xs" leftSection={<IconPlus size={14} />} onClick={onAdd}>
          {t("locodialog.newloco")}
        </Button>
      </Group>

      <ScrollArea type="auto" style={{ flex: 1, minHeight: 0 }} viewportRef={order.viewport}
        onScrollPositionChange={order.onScroll}>
        <Stack gap="xs" ref={order.list} className="loco-rows" data-dragging={!!preview || undefined}>
          {locos.map((loco, index) => {
            const { transform, gap, ...handlers } = order.row(index);
            const label = locoI18n.t("locodialog.reorder_loco", {
              name: loco.name || t("locodialog.unknownloco"), address: loco.address, position: index + 1, count: locos.length,
            });
            return <Card
              {...handlers}
              className="loco-row"
              data-gap={gap || undefined}
              onDragStart={e => e.preventDefault()}
              key={loco.id}
              withBorder
              py="sm" pl={5} pr="xs"
              onClick={e => {
                if (order.moved.current || (e.target as HTMLElement).closest(".mantine-Checkbox-root")) return;
                onSelect(loco.id);
              }}
              style={{
                transform,
                borderColor: loco.id === selectedId ? "var(--mantine-color-blue-5)" : undefined,
                backgroundColor: !gap && loco.id === selectedId ? "var(--mantine-color-default-hover)" : undefined,
              }}
            >
              <Group wrap="nowrap" gap="xs">
                {locos.length > 1 && <UnstyledButton className="loco-grip" title={label} aria-label={label}
                  disabled={reorderDisabled} onClick={e => e.stopPropagation()}
                  onKeyDown={e => {
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    order.keyboardMove(index, e.key === "ArrowUp" ? -1 : 1);
                  }}>
                  <IconGripVertical size={18} />
                </UnstyledButton>}
                <LocoImage
                  locoId={loco.id}
                  image={loco.image}
                  name={loco.name}
                  width={96}
                  height={42}
                />

                <Stack gap={0} style={{ minWidth: 0, flex: 1 }}>
                  <Text fw={600} truncate>{loco.name || t("locodialog.unknownloco")}</Text>
                  <Text size="sm" c={loco.active === false ? "orange" : "dimmed"}>{t("locodialog.locoaddress")}: {loco.address}{loco.active === false ? " · " + t("ui.inactive") : ""}</Text>
                  <Text size="sm" c="dimmed">{t("locodialog.loco_speed_max")}: {loco.maxSpeed}</Text>
                  <Checkbox size="xs" mt={4} label={locoI18n.t("locoEditor.active_on_layout")} checked={loco.active !== false}
                    onClick={event => event.stopPropagation()}
                    onChange={event => onActiveChange(loco.id, event.currentTarget.checked)} />
                </Stack>
              </Group>
            </Card>;
          })}
        </Stack>
      </ScrollArea>

      {preview && dragged && createPortal(
        <Card ref={order.ghost} className="loco-drag-preview" withBorder shadow="lg" p="xs" aria-hidden>
          <Group wrap="nowrap" gap="xs">
            <LocoImage locoId={dragged.id} image={dragged.image} name={dragged.name} width={80} height={32} />
            <Text size="sm" fw={600} truncate>{dragged.name || t("locodialog.unknownloco")} #{dragged.address}</Text>
          </Group>
        </Card>, document.body)}

      <Divider my="sm" />

      <Button
        variant="light"
        color="red"
        leftSection={<IconTrash size={14} />}
        onClick={onDeleteSelected}
        disabled={!hasSelectedLoco}
      >
        {t("locodialog.delete")}
      </Button>
    </Card>
  );
}
