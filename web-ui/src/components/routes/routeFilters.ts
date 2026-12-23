export function hasRouteEndpoints(from: string | null, to: string | null, lockedFrom = false) {
  return (!lockedFrom && !!from?.trim()) || !!to?.trim();
}

export function matchesRouteBlock(block: { id: number | string; name: string }, selected: string | null, search: string) {
  return selected !== null
    ? String(block.id) === selected
    : block.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
}
