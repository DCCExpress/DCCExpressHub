export function hasRouteEndpoints(from: string | null, to: string | null, lockedFrom = false) {
  return (lockedFrom || !!from?.trim()) && !!to?.trim();
}
