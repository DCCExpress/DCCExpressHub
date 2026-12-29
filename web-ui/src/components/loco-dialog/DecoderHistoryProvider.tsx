import { createContext, useContext, type ReactNode } from "react";
import { useDecoderHistory } from "./useDecoderHistory";

const History = createContext<ReturnType<typeof useDecoderHistory> | null>(null);

export function DecoderHistoryProvider({ locoId, children }: { locoId: string; children: ReactNode }) {
  const history = useDecoderHistory(locoId);
  return <History.Provider value={history}>{children}</History.Provider>;
}

export function useLocoHistory() {
  const history = useContext(History);
  if (!history) throw new Error("Missing DecoderHistoryProvider");
  return history;
}
