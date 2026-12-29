import { AudioFileInput } from "@/layout/property-panel/AudioFilePropertyEditor";
import { audioManager } from "@/services/audioManager";
import { useEffect, useState } from "react";
import { ActionIcon, Box, Button, Checkbox, Group, NumberInput, Select, Stack, Tabs, Text } from "@mantine/core";
import { IconClock, IconArrowDown, IconArrowUp, IconVolume, IconPlus, IconTrash } from "@tabler/icons-react";
import { getFunctionBindings } from "@/api/domainApi";
import { bindingLabel } from "@/services/stationShuttleError";
import type { Loco, FunctionBinding } from "@/domain/domainTypes";
import { moveEventAction, boundFunction, invalidBinding, missingBinding, eventPlaces, triggers, validAction, type EventPlace, type MovementEventAction } from "@/domain/movementEvents";
import MovementFields from "@/components/movement/MovementFields";
import EventSteps from "./EventSteps";
import { useMovementTranslation } from "./movementI18n";

type Props = {
  loco?: Loco | undefined;
  sequence?: boolean;
  readOnly: boolean;
  places: EventPlace[];
  actions: MovementEventAction[];
  onChange: (actions: MovementEventAction[]) => void;
};

export default function MovementEventEditor({ loco, sequence, places, actions, onChange, readOnly }: Props) {
  const mt = useMovementTranslation();
  const [bindings, setBindings] = useState<FunctionBinding[]>([]);
  useEffect(() => {
    let active = true;
    void getFunctionBindings().then(list => { if (active) setBindings(list); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const ids = [...new Set((loco?.functions ?? []).map(f => f.bindingId).filter((id): id is number => !!id && id > 0))];
  const options = sequence ? bindings.map(b => ({ value: String(b.id), label: b.name })) : ids.flatMap(id => {
    const fn = boundFunction(loco, id);
    const name = bindings.find(b => b.id === id)?.name || fn?.name || bindingLabel(id);
    return fn ? [{ value: String(id), label: name + " · F" + fn.number }] : [];
  });
  const unresolved = (a: MovementEventAction) => sequence
    ? a.kind !== "delay" && a.kind !== "playAudio" && !bindings.some(b => b.id === a.bindingId)
    : missingBinding(loco, a);
  const groups = triggers.map(event => ({
    event,
    scopes: eventPlaces(event, places),
    rows: actions.flatMap((action, index) => action.event === event ? [{ action, index }] : []),
  }));
  return <Tabs defaultValue={actions[0]?.event ?? "arrived"} variant="pills" keepMounted={false}>
    <Tabs.List aria-label={mt("evtTrigger")}>
      {groups.map(({ event, rows, scopes }) => {
        const invalid = rows.some(({ action }) => !validAction(action) ||
          invalidBinding(loco, action) || !scopes.some(p => p.value === action.scope));
        const skipped = rows.some(({ action }) => unresolved(action));
        return <Tabs.Tab key={event} value={event} px="xs" fz="sm"
          rightSection={rows.length ? <Text size="xs" fw={700}>{invalid || skipped ? "! " : ""}{rows.length}</Text> : null}
          color={invalid ? "red" : skipped ? "orange" : "blue"}>
          {mt(sequence && event === "passing" ? "seqEventPass" : "evt_" + event)}
        </Tabs.Tab>;
      })}
    </Tabs.List>
    {groups.map(({ event, rows, scopes }) => (
      <Tabs.Panel key={event} value={event} pt="sm">
        <Stack gap="xs">
          <Group justify="space-between">
            <Text size="sm" style={{ flex: "1 1 300px" }}>{mt(sequence && event === "passing" ? "seqEventPassHint" : "evtHint_" + event)}</Text>
            {!readOnly && <>
              <Button size="xs" variant="light" color="teal" leftSection={<IconClock size={15}/>} disabled={actions.length >= 64}
                onClick={() => onChange([...actions, { event, scope: "all", kind: "delay",
                  bindingId: 0, delayMs: 1000, pulseMs: 0 }])}>{mt("movementActionDelay")}</Button>
              <Button size="xs" variant="light" leftSection={<IconVolume size={15}/>} disabled={actions.length >= 64}
                onClick={() => onChange([...actions, { event, scope: "all", kind: "playAudio", audioName: "",
                  audioWaitForEnd: false, bindingId: 0, delayMs: 0, pulseMs: 0 }])}>{mt("movementActionPlayAudio")}</Button>
              <Button size="xs" leftSection={<IconPlus size={14}/>} disabled={!options.length || actions.length >= 64}
                onClick={() => onChange([...actions, { event, scope: "all", kind: "off",
                  bindingId: Number(options[0]!.value), delayMs: 0, pulseMs: 500 }])}>{mt("evtAdd")}</Button>
            </>}
          </Group>
          {!readOnly && !options.length && <Text size="xs" c="dimmed">{mt("evtAudioOnly")}</Text>}
          <MovementFields readOnly={readOnly}>
            <EventSteps readOnly={readOnly} onMove={(from, to) => onChange(moveEventAction(actions, event, from, to))}>
              {rows.map(({ action: a, index: i }, position) => {
                const patch = (change: Partial<MovementEventAction>) => onChange(actions.map((item, j) => i === j ? { ...item, ...change } : item));
                const missing = unresolved(a);
                const invalid = !scopes.some(p => p.value === a.scope);
                return <Group key={i} align="end" gap="xs">
                  <Select size="xs" flex="1 1 135px" label={mt("evtPlace")} allowDeselect={false} error={invalid}
                    data={scopes.map(({ value, label }) => ({ value, label }))} value={invalid ? null : a.scope}
                    placeholder={a.scope} onChange={v => v && patch({ scope: v })}/>
                  {a.kind === "delay" ? (
                    <Group c="teal" gap={5} h={30} wrap="nowrap">
                      <IconClock size={16}/><Text size="sm" fw={600}>{mt("movementActionDelay")}</Text>
                    </Group>
                  ) : a.kind === "playAudio" ? <>
                    <Box flex="2 1 230px" miw={0}>
                      <AudioFileInput compact label={mt("movementAudioFile")} allowManualInput={false}
                        value={a.audioName ?? ""} onChange={audioName => patch({ audioName })}
                        onTest={source => { void audioManager.play(source ?? a.audioName ?? ""); }}/>
                    </Box>
                    <Checkbox size="xs" mb={6} label={mt("movementWaitAudioEnd")} checked={!!a.audioWaitForEnd}
                      onChange={e => patch({ audioWaitForEnd: e.currentTarget.checked })}/>
                  </> : <>
                    <Select size="xs" flex="1 1 155px" label={mt("evtBinding")} allowDeselect={false} searchable
                      data={options} value={missing ? null : String(a.bindingId)} error={invalidBinding(loco, a)}
                      placeholder={"⚠ " + bindingLabel(a.bindingId, bindings.find(b => b.id === a.bindingId)?.name)}
                      onChange={v => v && patch({ bindingId: Number(v) })}/>
                    <Select size="xs" w={105} label={mt("evtKind")} allowDeselect={false} value={a.kind}
                      data={["on","off","pulse"].map(value => ({ value, label: mt("evt_" + value) }))}
                      onChange={v => v && patch({ kind: v as MovementEventAction["kind"] })}/>
                    <NumberInput size="xs" w={105} label={mt("evtLength")} min={1} max={600000} allowDecimal={false}
                      disabled={a.kind !== "pulse"} value={a.pulseMs} onChange={v => patch({ pulseMs: Number(v) })}/>
                  </>}
                  <NumberInput size="xs" w={140} label={mt(a.kind === "delay" ? "movementDelayMs" : "evtDelay")} min={a.kind === "delay" ? 1 : 0} max={600000} allowDecimal={false}
                    value={a.delayMs} onChange={v => patch({ delayMs: Number(v) })}/>
                  {!readOnly && <Group gap={3}>
                    <ActionIcon aria-label={mt("evtUp")} variant="subtle" disabled={!position} onClick={() => onChange(moveEventAction(actions, event, position, position - 1))}><IconArrowUp size={16}/></ActionIcon>
                    <ActionIcon aria-label={mt("evtDown")} variant="subtle" disabled={position === rows.length - 1} onClick={() => onChange(moveEventAction(actions, event, position, position + 1))}><IconArrowDown size={16}/></ActionIcon>
                    <ActionIcon aria-label={mt("evtDelete")} variant="subtle" color="red" onClick={() => onChange(actions.filter((_,j) => j !== i))}><IconTrash size={16}/></ActionIcon>
                  </Group>}
                </Group>;
              })}
            </EventSteps>
          </MovementFields>
        </Stack>
      </Tabs.Panel>
    ))}
  </Tabs>;
}
