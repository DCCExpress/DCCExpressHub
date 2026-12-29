import type { Loco } from "@domain/types";

export function moveLoco(locos: Loco[], id: string, to: number): Loco[] {
  const from = locos.findIndex(loco => loco.id === id);
  if (from < 0 || from === to || to < 0 || to >= locos.length) return locos;
  const next = locos.slice();
  next.splice(from, 1);
  next.splice(to, 0, locos[from]!);
  return next;
}

type Row = { top: number; height: number };

// Use the original row positions throughout the drag. Animated neighbours
// must never move the hit targets under a stationary pointer.
export function dropIndex(rows: Row[], from: number, y: number) {
  let to = from;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (y < row.top + row.height / 2) return Math.min(i, to);
    if (i > from) to = i;
  }
  return to;
}

export function rowOffset(rows: Row[], from: number, to: number, index: number) {
  if (from === to || index < Math.min(from, to) || index > Math.max(from, to)) return 0;
  const source = rows[from]!;
  const target = rows[to]!;
  if (index === from) {
    return target.top - source.top + (to > from ? target.height - source.height : 0);
  }
  const gap = rows[1]!.top - rows[0]!.top - rows[0]!.height;
  return (to > from ? -1 : 1) * (source.height + gap);
}
