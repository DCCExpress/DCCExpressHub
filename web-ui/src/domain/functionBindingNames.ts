import type { FunctionBinding } from "@domain/types";

// Match the Hub's ordinal comparison without expanding e.g. ß into SS.
function nameKey(name: string) {
  return Array.from(name.trim().normalize(), c => {
    const upper = c.toUpperCase();
    return upper.length === c.length && c !== "ı" ? upper : c;
  }).join("");
}

export function duplicateBindingIds(bindings: FunctionBinding[]) {
  const first = new Map<string, number>();
  const duplicates = new Set<number>();
  for (const { id, name } of bindings) {
    const key = nameKey(name);
    if (!key) continue;
    const previous = first.get(key);
    if (previous === undefined) first.set(key, id);
    else {
      duplicates.add(previous);
      duplicates.add(id);
    }
  }
  return duplicates;
}

// Only for old data. Keep all IDs and reserve existing names before adding suffixes.
export function migrateBindingNames(bindings: FunctionBinding[]) {
  const reserved = new Set(bindings.map(b => nameKey(b.name)));
  const seen = new Set<string>();
  return bindings.map(binding => {
    const key = nameKey(binding.name);
    if (!key || !seen.has(key)) {
      seen.add(key);
      return binding;
    }
    const base = binding.name.trim() + " #" + binding.id;
    let name = base;
    for (let i = 2; reserved.has(nameKey(name)); i++) name = base + " (" + i + ")";
    reserved.add(nameKey(name));
    return { ...binding, name };
  });
}
