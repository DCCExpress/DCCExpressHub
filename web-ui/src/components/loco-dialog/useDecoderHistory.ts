import { useEffect, useState } from "react";

type Reading = {
  locoId: string;
  address: number;
  mode: string;
  requested: number[];
  cvValues: Record<number, number>;
};
export type Snapshot = { id: string; createdAt: string; reading: Reading };

export function useDecoderHistory(locoId: string) {
  const [items, setItems] = useState<Snapshot[]>([]);
  const [selectedId, select] = useState<string | null>(null);
  const [baselineId, setBaselineId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setLoadFailed(false);
    void fetch("/api/decoder-history?locoId=" + encodeURIComponent(locoId), {
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const entries: (Snapshot & { isBaseline?: boolean })[] = await r.json();
        if (current) {
          setBaselineId(entries.find(item => item.isBaseline)?.id ?? null);
          // Keep the downloadable snapshot independent of the current selection.
          const previous = entries.map(({id,createdAt,reading}) => ({id,createdAt,reading}));
          setItems((latest) => {
            const ids = new Set(latest.map((x) => x.id));
            return [...latest, ...previous.filter((x) => !ids.has(x.id))];
          });
        }
      })
      .catch(() => {
        if (current) setLoadFailed(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [locoId, attempt]);

  async function save(reading: Omit<Reading, "locoId">) {
    const response = await fetch("/api/decoder-history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...reading, locoId }),
      keepalive: true,
    });
    if (!response.ok) throw Error();
    const item: Snapshot = await response.json();
    setItems((old) => [item, ...old.filter((x) => x.id !== item.id)]);
    select(item.id);
  }

  async function remove(id: string) {
    const query = new URLSearchParams({ locoId, id });
    const response = await fetch("/api/decoder-history?" + query, {
      method: "DELETE",
    });
    if (!response.ok) throw Error();
    setItems((old) => old.filter((x) => x.id !== id));
    select((current) => (current === id ? null : current));
    setBaselineId((current) => (current === id ? null : current));
  }

  async function toggleBaseline(id: string) {
    const clear = id === baselineId;
    const query = new URLSearchParams({ locoId, id });
    const response = await fetch("/api/decoder-history/baseline?" + query, {
      method: clear ? "DELETE" : "POST",
    });
    if (!response.ok) throw Error();
    setBaselineId(clear ? null : id);
  }

  const selected = items.find((x) => x.id === selectedId);
  return {
    baseline: items.find(item => item.id === baselineId),
    toggleBaseline,
    latest: items[0],
    items,
    loading,
    retry: () => setAttempt((previous) => previous + 1),
    remove,
    selected,
    select,
    save,
    loadFailed,
    reading: selected?.reading,
  };
}
