import { closureSnapshot, subscribeClosures } from "@/services/blockClosures";
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import { currentRouteTable } from "@/services/clientRouteGraphCache";
import { routeStartCheck } from "./routeValidation";
import { useTranslation } from "react-i18next";
import { turnoutAddressWarnings, type TurnoutAddressWarning } from "@/services/layoutIntegrity";

// LayoutView is edited in place. Recheck on edits and saves, not on every clock tick.
export const RouteRevision = createContext(0);

export function useRouteStartCheck(layout: LayoutView, forStation = false) {
  const closures = useSyncExternalStore(subscribeClosures, closureSnapshot);
  const revision = useContext(RouteRevision);
  const { i18n } = useTranslation();
  return useMemo(() => routeStartCheck(layout, forStation), [layout, revision, i18n.language, closures, forStation]);
}

export function useTurnoutWarnings(layout: LayoutView) {
  const revision = useContext(RouteRevision);
  const { i18n } = useTranslation();
  return useMemo(() => turnoutAddressWarnings(layout.track.elements),
    [layout, revision, i18n.language]);
}

export function TurnoutWarnings({ warnings }: { warnings: TurnoutAddressWarning[] }) {
  return <>{warnings.map(warning =>
    <Text key={warning.id} component="span" size="xs" fw={600} c="orange"
      style={{ display: "block", overflowWrap: "anywhere" }}>
      <IconAlertTriangle size={14} aria-hidden style={{ verticalAlign: "middle", marginRight: 4 }}/>
      {warning.message}
    </Text>)}</>;
}

export function useRouteTable(layout: LayoutView, enabled: boolean) {
  const revision = useContext(RouteRevision);
  return useMemo(() => enabled ? currentRouteTable(layout) : [], [layout, revision, enabled]);
}

export function RouteIssue({ message }: { message: string | undefined }) {
  return message ? <Text component="span" size="xs" c="red" fw={600}
    style={{ display: "block", overflowWrap: "anywhere", whiteSpace: "pre-line" }}>
    <IconAlertTriangle size={15} aria-hidden style={{ verticalAlign: "middle", marginRight: 4 }} />
    {message}
  </Text> : null;
}
