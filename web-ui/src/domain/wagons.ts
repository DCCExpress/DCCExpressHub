import type { Loco } from "./types";

export type Wagon = {
  id: string;
  code: string;
  name: string;
  article: string;
  kind: "passenger" | "freight";
  lengthMm: number | null;
  image: string;
  notes: string;
};
export type WagonCatalog = { revision: string; items: Wagon[] };
export type WagonReading = { id: string; totalHours: number; totalKm: number };

export type WagonTemplate = Omit<Wagon, "id" | "code">;
export const wagonTemplates: WagonTemplate[] = [
  { article: "Tillig 16418", name: "MÁV Bc Y/B 70", kind: "passenger", lengthMm: 204, image: "/images/mav-bc-16418.png", notes: "" },
  { article: "Tillig 12605", name: "MÁV-START AByee Halberstadt", kind: "passenger", lengthMm: 220, image: "/images/mav-start-abyee-12605.png", notes: "" },
];

const tilligFreight = {
  article: "Tillig 01500", kind: "freight", lengthMm: 118, notes: "",
} as const;
const slidingWall: WagonTemplate = {
  ...tilligFreight, name: "MÁV Hbis-tt", image: "/images/mav-hbis-tt.png",
};
const container: WagonTemplate = {
  ...tilligFreight, name: "MÁV Sgmmns EVERGREEN", image: "/images/mav-sgmmns-evergreen.png",
};
export const tillig01500 = [slidingWall, slidingWall, container];

export function nextWagonCode(stock: Wagon[], kind: Wagon["kind"]) {
  const used = new Set(stock.map(w => w.code.trim().toUpperCase()));
  const prefix = kind === "freight" ? "TH" : "SZ";
  for (let n = 1; ; n++) {
    const code = prefix + String(n).padStart(2, "0");
    if (!used.has(code)) return code;
  }
}

export function codeIssue(stock: Wagon[], wagon: Wagon) {
  const code = wagon.code.trim().toUpperCase();
  if (!code) return "codeRequired";
  return stock.some(w => w.id !== wagon.id && w.code.trim().toUpperCase() === code) ? "duplicate" : null;
}

export function wagonLabel(w: Wagon) {
  return [w.name, w.code.trim()].filter(Boolean).join(" · ");
}

export function wagonAssignments(locos: readonly Loco[]) {
  const owners = new Map<string, Loco>();
  for (const loco of locos)
    for (const id of loco.wagonIds ?? []) owners.set(id, loco);
  return owners;
}

export function assignWagons(loco: Loco, ids: string[], catalog: Wagon[]): Partial<Loco> | null {
  const lengths = new Map<string, number>();
  for (const w of catalog) if (w.lengthMm && w.lengthMm > 0) lengths.set(w.id, w.lengthMm);
  if (new Set(ids).size !== ids.length || ids.some(id => !lengths.has(id))) return null;
  const wagonsLengthMm = ids.reduce((n, id) => n + lengths.get(id)!, 0);
  const locomotiveLengthMm = loco.locomotiveLengthMm ?? loco.length;
  return { wagonIds: ids, wagonsLengthMm, locomotiveLengthMm, length: locomotiveLengthMm + wagonsLengthMm };
}

export function wagonDuration(hours: number) {
  const s = Math.floor(hours * 3600);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, "0")).join(":");
}
