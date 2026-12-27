import { ActionIcon, Badge, Card, Group, ScrollArea, Slider, Stack, Text, Tooltip, useComputedColorScheme } from "@mantine/core";
import { IconArrowBigLeft, IconArrowBigRight, IconPlayerStopFilled } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Direction, Loco } from "@domain/types";
import LocoImage from "../../components/loco/LocoImage";
import FunctionIconAsset from "../../components/loco/FunctionIconAsset";

import { wsApi } from "../../services/wsApi";
import { wsClient } from "../../services/wsClient";
import type { LocoTaskStatus } from "../../services/locoTaskStatus";
import { handleTaskThrottle } from "./useLocoTasks";
import LocoTaskControls from "./LocoTaskControls";
import "./LocoCardsView.css";
import LocoEmergencyButton from "./LocoEmergencyButton";
import { formatLocoSpeed, sliderSpeedLabel, useDisplayedLocoSpeed } from "./useDisplayedLocoSpeed";
import type { LocoSpeedUnit } from "../../services/locoPanelCounterDisplaySettings";

type LiveState = { speed: number; direction: Direction; functionsMask: number };
type Props = { locos: Loco[]; selectedLocoId: string; speedUnit: LocoSpeedUnit; taskFor: (address: number) => LocoTaskStatus | null; onSelect: (loco: Loco) => void; disabled: boolean; emergencyStop: boolean; onEmergencyToggle: () => void; hasLayoutEmergency: boolean };

function SpeedBadge({ loco, step, unit }: { loco: Loco; step: number; unit: LocoSpeedUnit }) {
  const speed = useDisplayedLocoSpeed(loco, step, unit);
  return <Badge color="dark" variant="filled" radius="sm" size="lg" px={6} tt="none"
    styles={{ root: { backgroundColor: "#111", color: "white", flexShrink: 0, minWidth: 76 },
      label: { fontVariantNumeric: "tabular-nums" } }}>
    {formatLocoSpeed(speed, unit)}
  </Badge>;
}

export default function LocoCardsView({ locos, selectedLocoId, speedUnit, taskFor, onSelect, disabled, emergencyStop, onEmergencyToggle, hasLayoutEmergency }: Props) {
  const { t } = useTranslation();
  const light = useComputedColorScheme() === "light";
  const emergencyColor = light ? "red.9" : "red";
  const [live, setLive] = useState<Record<number, LiveState>>({});
  useEffect(() => {
    const unsub = wsClient.on("locoState", data => {
      if (!data.loco) return;
      const { address, speed, direction, functionsMask } = data.loco;
      setLive(old => ({ ...old, [address]: { speed, direction, functionsMask: functionsMask ?? 0 } }));
    });
    for (const loco of locos) {
      const cached = wsClient.getLatestLocoState(loco.address);
      if (cached) setLive(old => ({ ...old, [loco.address]: { speed: cached.speed, direction: cached.direction, functionsMask: cached.functionsMask ?? 0 } }));
      wsApi.getLoco(loco.address);
    }
    return unsub;
  }, [locos]);
  const command = (loco: Loco, speed: number, direction: Direction) => {
    if (disabled || (emergencyStop && speed > 0)) return;
    const task = taskFor(loco.address);
    if (task) return handleTaskThrottle(task, speed, loco.address, direction);
    const value = Math.max(0, Math.min(126, loco.maxSpeed > 0 ? loco.maxSpeed : 126, Math.round(speed)));
    if (wsApi.setLoco(loco.address, value, direction))
      setLive(old => ({ ...old, [loco.address]: { ...old[loco.address], speed: value, direction, functionsMask: old[loco.address]?.functionsMask ?? 0 } }));
  };

  const toggleFunction = (loco: Loco, number: number, nextActive?: boolean) => {
    if (disabled) return;
    const current = live[loco.address] ?? wsClient.getLatestLocoState(loco.address);
    if (!current) return;
    const active = ((current.functionsMask ?? 0) & (1 << number)) !== 0;
    const target = nextActive ?? !active;
    if (wsApi.setLocoFunction(loco.address, number, target))
      setLive(old => {
        const previous = old[loco.address] ?? { speed: current.speed, direction: current.direction, functionsMask: current.functionsMask ?? 0 };
        return { ...old, [loco.address]: { ...previous,
          functionsMask: target ? previous.functionsMask | (1 << number) : previous.functionsMask & ~(1 << number) } };
      });
  };

  const cards = locos.map(loco => ({ loco, taskStatus: taskFor(loco.address) }));
  const managed = cards.some(card => card.taskStatus);
  return <Stack h="100%" gap={0} style={{ minHeight: 0 }}>
    <Group justify="center" mih={26} px={30} style={{ flexShrink: 0 }}>
      {(!managed || !hasLayoutEmergency) && <LocoEmergencyButton compact={managed} emergencyStop={emergencyStop} onToggle={onEmergencyToggle} />}
    </Group>
    <ScrollArea style={{ flex: 1, minHeight: 0 }} type="auto" offsetScrollbars>
    <Stack gap="xs" p="xs">
      {cards.map(({ loco, taskStatus }) => {
        const state = live[loco.address] ?? { speed: 0, direction: "forward" as Direction, functionsMask: 0 };
        const speedLabel = sliderSpeedLabel(loco, speedUnit);
        const locked = disabled;
        const throttleLocked = locked || emergencyStop;
        const cardFunctions = (loco.functions ?? []).filter(fn => fn.showOnLocoCard ?? fn.number < 5)
          .sort((a, b) => a.number - b.number).slice(0, 5);
        // Capture selection before child controls handle or stop the event.
        // Pointer-down also handles slider dragging and momentary functions.
        return <Card key={loco.id} className="loco-list-card" withBorder radius="sm" padding="xs"
          onPointerDownCapture={event => {
            if (event.button === 0 && selectedLocoId !== loco.id) onSelect(loco);
          }}
          onClickCapture={event => {
            if (event.detail === 0 && selectedLocoId !== loco.id) onSelect(loco);
          }}
          style={{ borderColor: selectedLocoId === loco.id ? "var(--mantine-color-lime-6)" : undefined, cursor: "default" }}>
          <div className="loco-card-head">
            <LocoImage locoId={loco.id} locoAddress={loco.address} image={loco.image} name={loco.name} width={94} height={48} />
            <Stack gap={0} miw={0}>
              <Text size="sm" fw={600} truncate title={loco.name}>{loco.name || `#${loco.address}`}</Text>
              <Text size="xs" c="dimmed">#{loco.address}</Text>
            </Stack>
            <SpeedBadge loco={loco} step={state.speed} unit={speedUnit} />
            <Group className="loco-card-functions" mih={taskStatus ? 30 : undefined} gap={3} wrap="nowrap" onClick={event => event.stopPropagation()}>
                {cardFunctions.map(fn => {
                  const number = fn.number;

                  return <Tooltip key={number} label={fn?.name ? `F${number} · ${fn.name}` : `Function F${number}`}>
                    <ActionIcon size={30} radius="sm" variant={(state.functionsMask & (1 << number)) !== 0 ? "filled" : "light"}
                      color={(state.functionsMask & (1 << number)) !== 0 ? "blue" : "gray"}
                      disabled={locked} style={{ cursor: locked ? "default" : "pointer" }} aria-label={`Function F${number}`}
                      onPointerDown={event => {
                        event.stopPropagation();
                        if (fn.momentary) { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); toggleFunction(loco, number, true); }
                      }}
                      onPointerUp={event => { if (fn.momentary) { event.stopPropagation(); toggleFunction(loco, number, false); } }}
                      onPointerCancel={() => { if (fn.momentary) toggleFunction(loco, number, false); }}
                      onClick={event => { event.stopPropagation(); if (!fn.momentary) toggleFunction(loco, number); }}>
                      {fn.icon ? <FunctionIconAsset fn={fn} size={20} /> : <Text size="10px" fw={700}>F{number}</Text>}
                    </ActionIcon>
                  </Tooltip>;
                })}
            </Group>
          </div>
          {taskStatus ? (
            <LocoTaskControls compact task={taskStatus} disabled={locked} emergencyStop={emergencyStop} />
          ) : (
            <>
              <Group wrap="nowrap" gap={5} mt={5} onClick={event => event.stopPropagation()}>
                <Tooltip label="Reverse"><ActionIcon size="sm" variant={state.direction === "reverse" ? "filled" : "light"}
                  disabled={throttleLocked} style={{ cursor: throttleLocked ? "default" : "pointer" }} onClick={() => command(loco, state.speed, "reverse")} aria-label="Reverse"><IconArrowBigLeft size={14}/></ActionIcon></Tooltip>
                <Tooltip label={t("loco.direction.stop")}><ActionIcon size="sm" color="red" variant="light" disabled={locked} style={{ cursor: locked ? "default" : "pointer" }}
                  onClick={() => command(loco, 0, state.direction)} aria-label={t("loco.direction.stop")}><IconPlayerStopFilled size={14}/></ActionIcon></Tooltip>
                <Tooltip label="Forward"><ActionIcon size="sm" variant={state.direction === "forward" ? "filled" : "light"}
                  disabled={throttleLocked} style={{ cursor: throttleLocked ? "default" : "pointer" }} onClick={() => command(loco, state.speed, "forward")} aria-label="Forward"><IconArrowBigRight size={14}/></ActionIcon></Tooltip>
                <Slider style={{ flex: 1, minWidth: 35, cursor: throttleLocked ? "default" : "pointer" }}
                  styles={{ thumb: { cursor: throttleLocked ? "default" : "pointer" }, track: { cursor: throttleLocked ? "default" : "pointer" } }} size="xs" min={0} max={Math.max(1, Math.min(126, loco.maxSpeed || 126))}
                  value={Math.min(state.speed, Math.max(1, Math.min(126, loco.maxSpeed || 126)))} disabled={throttleLocked}
                  onChange={value => {
                    setLive(old => ({ ...old, [loco.address]: { ...state, speed: value } }));
                  }}
                  label={speedLabel} thumbValueText={speedLabel} thumbLabel={`${t("ui.speedLabel")} ${loco.name}`}
                  onChangeEnd={value => command(loco, value, state.direction)} />
              </Group>
              <Text size="xs" c={emergencyStop ? emergencyColor : "dimmed"} truncate="end" mt={2}>
                {emergencyStop ? t("ui.emergencyStopActive") : t("ui.flowTriggerManual")}
              </Text>
            </>
          )}
        </Card>;
      })}
    </Stack>
    </ScrollArea>
  </Stack>;
}
