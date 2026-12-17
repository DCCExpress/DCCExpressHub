import { useEffect, useMemo, useState } from "react";
import i18n from "i18next";

type Reading = {
  locoId: string;
  address: number;
  mode: string;
  requested: number[];
  cvValues: Record<number, number>;
};
type Snapshot = { id: string; createdAt: string; reading: Reading };

function describe(item: Snapshot) {
  const { address, mode, requested, cvValues } = item.reading;
  const count = Object.keys(cvValues).length;
  const source =
    requested.length === 1
      ? "CV" + requested[0]
      : requested.every((cv, i) => cv === requested[0]! + i)
        ? "CV" + requested[0] + "–" + requested[requested.length - 1]
        : i18n.t("locoEditor.cvCore");
  return [
    new Date(item.createdAt).toLocaleString(i18n.language),
    "#" + address,
    mode.toUpperCase(),
    source,
    count + "/" + requested.length,
    ...(count === requested.length ? [] : [i18n.t("locoEditor.cvPartial")]),
  ].join(" · ");
}

export function useDecoderHistory(locoId: string) {
  const [items, setItems] = useState<Snapshot[]>([]);
  const [selected, select] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void fetch("/api/decoder-history?locoId=" + encodeURIComponent(locoId), {
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const previous: Snapshot[] = await r.json();
        if (current)
          setItems((latest) => {
            const ids = new Set(latest.map((x) => x.id));
            return [...latest, ...previous.filter((x) => !ids.has(x.id))];
          });
      })
      .catch(() => {
        if (current) setLoadFailed(true);
      });
    return () => {
      current = false;
    };
  }, [locoId]);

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

  return {
    latest: items[0],
    options: useMemo(
      () => items.map((x) => ({ value: x.id, label: describe(x) })),
      [items, i18n.language],
    ),
    selected,
    select,
    save,
    loadFailed,
    reading: items.find((x) => x.id === selected)?.reading,
  };
}
