import type { Loco } from "./domainTypes";

export const triggers = ["started", "arrived", "beforeDeparture", "departing", "departed", "passing", "finished"] as const;
export type MovementEventAction = {
  event: typeof triggers[number];
  scope: string;
  bindingId: number;
  kind: "on" | "off" | "pulse" | "playAudio" | "delay";
  audioName?: string;
  audioWaitForEnd?: boolean;
  delayMs: number;
  pulseMs: number;
};
export type EventPlace = { value: string; label: string; passing: boolean };
export function eventPlaces(event: MovementEventAction["event"], places: EventPlace[]) {
  return places.filter(p => p.value === "all" ||
    (event !== "started" && event !== "finished" && p.passing === (event === "passing")));
}

export function boundFunction(loco: Loco | undefined, id: number) {
  const matches = loco?.functions?.filter(f => id > 0 && f.bindingId === id);
  return matches?.length === 1 ? matches[0] : undefined;
}

export function missingBinding(loco: Loco | undefined, action: MovementEventAction) {
  return action.kind !== "delay" && action.kind !== "playAudio" && !boundFunction(loco, action.bindingId);
}

export function invalidBinding(loco: Loco | undefined, action: MovementEventAction) {
  return missingBinding(loco, action) && (!Number.isInteger(action.bindingId) || action.bindingId <= 0);
}

export function validAction(a: MovementEventAction) {
  return triggers.includes(a.event) && (a.kind === "playAudio"
    ? !!a.audioName?.startsWith("/sd/") && !/[\\?#%:]/.test(a.audioName) &&
      !a.audioName.split("/").slice(2).some(part => !part || part === "." || part === "..") &&
      /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(a.audioName)
    : a.kind === "delay" ? a.delayMs > 0 : ["on", "off", "pulse"].includes(a.kind)) &&
    Number.isInteger(a.delayMs) && a.delayMs >= 0 && a.delayMs <= 600000 &&
    (a.kind !== "pulse" || (Number.isInteger(a.pulseMs) && a.pulseMs > 0 && a.pulseMs <= 600000));
}

// Reorder only the active event. Other events can be interleaved in saved layouts.
export function moveEventAction(actions: MovementEventAction[], event: MovementEventAction["event"], from: number, to: number) {
  const group = actions.filter(a => a.event === event);
  if (!group[from] || !group[to] || from === to) return actions;
  group.splice(to, 0, ...group.splice(from, 1));
  let index = 0;
  return actions.map(a => a.event === event ? group[index++]! : a);
}
