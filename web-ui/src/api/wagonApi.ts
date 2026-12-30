import type { WagonCatalog, WagonReading } from "@domain/wagons";

export async function getWagons(): Promise<WagonCatalog> {
  const response = await fetch("/api/wagons", { cache: "no-store" });
  if (!response.ok) throw new Error("wagons");
  const catalog = await response.json() as WagonCatalog;
  if (!Array.isArray(catalog.items)) throw new Error("wagons");
  return catalog;
}

export async function saveWagons(catalog: WagonCatalog): Promise<string> {
  const response = await fetch("/api/wagons", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(catalog),
  });
  const result = await response.json();
  if (!response.ok || !result.revision) throw new Error(result.error ?? "save");
  return result.revision;
}

export async function getWagonCounters(): Promise<WagonReading[]> {
  const response = await fetch("/api/wagons/counters", { cache: "no-store" });
  if (!response.ok) throw new Error("counters");
  return (await response.json()).items;
}
