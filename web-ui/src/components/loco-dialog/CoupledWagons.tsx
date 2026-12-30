import { createPortal } from "react-dom";
import { ActionIcon, Badge, Button, Card, Group, ScrollArea, Select, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconGripVertical, IconPlus, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { Loco } from "@domain/types";
import { wagonLabel, type Wagon } from "@domain/wagons";
import VehicleImage from "../VehicleImage";
import { useLocoReorder } from "./useLocoReorder";

export default function CoupledWagons({ cars, stock, owners, change, disabled, onDrag }: {
  cars: Wagon[]; stock: Wagon[]; owners: Map<string, Loco>; change: (ids: string[]) => void;
  disabled: boolean; onDrag: (active: boolean) => void;
}) {
  const { t } = useTranslation();
  const ids = cars.map(w => w.id);
  function move(id: string, to: number) {
    const next = ids.filter(value => value !== id);
    next.splice(to, 0, id);
    change(next);
  }
  const order = useLocoReorder(cars, disabled, move, onDrag);
  const dragged = order.preview && cars[order.preview.drag.from];
  const options = stock.filter(w => !ids.includes(w.id)).map(w => {
    const owner = owners.get(w.id);
    return { value: w.id, disabled: !!owner || !w.lengthMm,
      label: [wagonLabel(w), w.lengthMm ? w.lengthMm + " mm" : t("wagon.unmeasured"), owner?.name].filter(Boolean).join(" · ") };
  });
  return <>
    <Group justify="space-between" gap={4}>
      <Group gap={6}><Text fw={600} size="sm">{t("wagon.select")}</Text><Badge variant="light">{cars.length}</Badge></Group>
      {!!cars.length && <Button size="compact-xs" color="gray" variant="subtle" disabled={disabled} onClick={() => change([])}>{t("wagon.detachAll")}</Button>}
    </Group>
    <Text size="xs" c="dimmed">{t(cars.length ? "wagon.orderHint" : "wagon.selectHint")}</Text>
    {!!cars.length && <ScrollArea.Autosize mah={202} type="auto" offsetScrollbars="present" viewportRef={order.viewport} onScrollPositionChange={order.onScroll}>
      <Stack gap={6} ref={order.list} className="loco-rows" data-dragging={!!order.preview || undefined}>
        {cars.map((w, index) => {
          const { transform, gap, ...handlers } = order.row(index);
          const title = wagonLabel(w);
          return <Group key={w.id} {...handlers} className="loco-row consist-row" data-gap={gap || undefined}
            style={{ transform }} wrap="nowrap" gap={5} onDragStart={e => e.preventDefault()}>
            <UnstyledButton className="loco-grip" disabled={disabled || cars.length < 2} aria-label={t("wagon.reorder") + " " + title}
              onKeyDown={e => {
                if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                e.preventDefault();
                order.keyboardMove(index, e.key === "ArrowUp" ? -1 : 1);
              }}>
              <IconGripVertical size={16}/>
            </UnstyledButton>
            <Text size="xs" c="dimmed">{index + 1}</Text>
            <VehicleImage src={w.image || "/images/vagon.png"} alt={title}/>
            <div style={{ flex: 1, minWidth: 0 }} title={title}>
              <Text truncate size="sm" fw={600}>{w.name}</Text>
              <Group gap={5} wrap="nowrap"><Badge size="xs" tt="none" variant="light">{w.code}</Badge><Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>{w.lengthMm} mm</Text></Group>
            </div>
            <Group gap={2} wrap="nowrap" onPointerDown={e => e.stopPropagation()}>
              <ActionIcon size="sm" variant="subtle" disabled={disabled || !index} aria-label={t("wagon.up") + " " + title} onClick={() => move(w.id, index - 1)}><IconArrowUp size={15}/></ActionIcon>
              <ActionIcon size="sm" variant="subtle" disabled={disabled || index === cars.length - 1} aria-label={t("wagon.down") + " " + title} onClick={() => move(w.id, index + 1)}><IconArrowDown size={15}/></ActionIcon>
              <ActionIcon size="sm" variant="subtle" color="red" disabled={disabled} aria-label={t("wagon.detach") + " " + title} onClick={() => change(ids.filter(id => id !== w.id))}><IconX size={15}/></ActionIcon>
            </Group>
          </Group>;
        })}
      </Stack>
    </ScrollArea.Autosize>}
    {dragged && createPortal(<Card className="loco-drag-preview" withBorder shadow="lg" p="xs" ref={order.ghost} aria-hidden>{wagonLabel(dragged)}</Card>, document.body)}
    <Select value={null} data={options} disabled={disabled || !options.length} searchable
      placeholder={t("wagon.attach")} aria-label={t("wagon.attach")} leftSection={<IconPlus size={16}/>}
      comboboxProps={{ shadow: "md" }} classNames={{ dropdown: "coupled-wagon-dropdown", input: "consist-add" }}
      onChange={id => { if (id) change([...ids, id]); }} />
  </>;
}
