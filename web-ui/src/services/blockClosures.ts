import type { BlockState } from "../domain/domainTypes";

type Closure = { reason: string; sensor: number; name: string };
let closed = new Map<number, Closure>();
const listeners = new Set<() => void>();

export const closureSnapshot = () => closed as ReadonlyMap<number, Closure>;
export const getBlockClosure = (id: number) => closed.get(id);
export const pathOpen = (route: { blockPath: readonly { id: number }[] }) =>
  route.blockPath.every(block => !closed.has(block.id));

export function subscribeClosures(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// A full snapshot replaces the old state. An empty reason is still a closure.
export function updateClosures(snapshot: Record<string, BlockState>) {
  const next = new Map<number, Closure>();
  let changed = false;
  for (const [key, state] of Object.entries(snapshot)) {
    if (typeof state?.closureReason !== "string") continue;
    const id = Number(state.blockId ?? key);
    const item = { reason: state.closureReason, sensor: state.closureSensor ?? 0, name: state.closureName || "#" + id };
    const previous = closed.get(id);
    if (!previous || previous.name !== item.name || previous.sensor !== item.sensor || previous.reason !== item.reason)
      changed = true;
    next.set(id, item);
  }
  if (!changed && closed.size === next.size) return;
  closed = next;
  for (const listener of listeners) listener();
}
