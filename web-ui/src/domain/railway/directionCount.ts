import i18next from "i18next";

export function requireSingleDirection(total: number): void {
  if (total === 1) return;
  const key = total === 0 ? "trackReference.missing" : "trackReference.extra";
  throw new Error(i18next.t(key, { total }) || `Direction: ${total} / 1`);
}
