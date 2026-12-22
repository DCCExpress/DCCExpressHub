import { useCallback, useEffect, useRef, useState } from "react";
import type { Puzzle } from "@domain/shunting";

type Snapshot = { puzzle: Puzzle | null; swapped: boolean };
type Status = "loading" | "ready" | "saving" | "readError" | "writeError" | "conflict";
const endpoint = "/api/shunting-state";

function legacySave(): Snapshot {
  try {
    const puzzle = JSON.parse(localStorage.getItem("shunting.v1") ?? "null");
    return {
      puzzle: puzzle?.tracks?.length === 4 && puzzle?.rows?.length === 3 &&
        Array.isArray(puzzle.train) && Array.isArray(puzzle.target) ? puzzle : null,
      swapped: localStorage.getItem("shunting.swapColumns") === "true",
    };
  } catch { return { puzzle: null, swapped: false }; }
}

export function useShuntingWorkspace(active: boolean) {
  const [status, setStatus] = useState<Status>("loading");
  const [snapshot, render] = useState<Snapshot>({ puzzle: null, swapped: false });
  const [legacy, setLegacy] = useState<Puzzle | null>(null);
  const current = useRef(snapshot);
  const revision = useRef("");
  const writing = useRef(false);
  const unsaved = useRef(false);
  const [reload, retryRead] = useState(0);

  useEffect(() => {
    // Switching games must not discard an outstanding or failed save.
    if (!active || unsaved.current) return;
    const abort = new AbortController();
    setStatus("loading");
    void (async () => {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: abort.signal });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!("state" in data)) throw Error();
        if (abort.signal.aborted) return;
        const saved = data.state;
        const old = saved ? null : legacySave();
        setLegacy(old?.puzzle ?? null);
        revision.current = saved?.revision ?? "";
        current.current = { puzzle: saved?.puzzle ?? null, swapped: saved?.swapped ?? old?.swapped ?? false };
        render(current.current);
        setStatus("ready");
      } catch {
        if (!abort.signal.aborted) setStatus("readError");
      }
    })();
    return () => abort.abort();
  }, [active, reload]);

  // Serialize writes and coalesce changes that arrive during an outstanding request.
  const flush = useCallback(async () => {
    if (writing.current || !current.current.puzzle) return;
    writing.current = true;
    setStatus("saving");
    try {
      for (;;) {
        const sent = current.current;
        const result = await fetch(endpoint, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...sent, revision: revision.current }),
          keepalive: true,
        });
        if (result.status === 409) { setStatus("conflict"); return; }
        if (!result.ok) throw Error();
        revision.current = (await result.json()).state.revision;
        if (sent === current.current) break;
      }
      unsaved.current = false;
      setStatus("ready");
    } catch { setStatus("writeError"); }
    finally { writing.current = false; }
  }, []);

  const change = useCallback((patch: Partial<Snapshot>) => {
    current.current = { ...current.current, ...patch };
    unsaved.current = !!current.current.puzzle;
    render(current.current);
    void flush();
  }, [flush]);
  const setPuzzle = useCallback((update: Puzzle | ((old: Puzzle | null) => Puzzle | null)) => {
    const puzzle = typeof update === "function" ? update(current.current.puzzle) : update;
    if (puzzle && puzzle !== current.current.puzzle) change({ puzzle });
  }, [change]);
  return { p: snapshot.puzzle, swapped: snapshot.swapped, setPuzzle, status, legacy,
    toggleColumns: () => change({ swapped: !current.current.swapped }),
    retry: () => {
      if (status === "writeError") return void flush();
      unsaved.current = false;
      retryRead(n => n + 1);
    } };
}
