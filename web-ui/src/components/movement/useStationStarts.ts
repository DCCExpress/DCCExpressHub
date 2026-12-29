import { invalidBinding } from "@/domain/movementEvents";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouteStartCheck } from "@/components/routes/RouteIssue";
import { routeBlockNames, routeIssue, routeStartCheck } from "@/components/routes/routeValidation";
import { currentRouteTable, type PersistedRouteTableEntry } from "@/services/clientRouteGraphCache";
import { publishMovementStartRejection } from "@/services/movementEngine";
import type { Loco } from "@/domain/domainTypes";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import { BlockElement } from "@/models/editor/elements/BlockElement";
import { assignedStationRoute, invalidStationVia, normalizeStationRouteWait, isValidStationRouteWait, type StationRouteDefinition } from "@/domain/layout/stationRoutes";
import { createMovementPage } from "@/domain/movement";
import { getTrainTrackingState, subscribeTrainTrackingState } from "@/services/trainTrackingRuntime";
import { useLocoTasks } from "@/layout/loco-panel/useLocoTasks";
import { stationBlockState, stationStartOptions, stationDeparture, stationTarget } from "@/services/stationShuttlePlan";
import { stationShuttleError } from "@/services/stationShuttleError";
import { getRailComLocomotives, subscribeRailComSensorChanges } from "@/services/railComSensorRuntime";
import { wsApi } from "@/services/wsApi";
import { wsClient } from "@/services/wsClient";
import { useMovementTranslation } from "@/components/movement/movementI18n";

// One live snapshot for all cards. The only departure trigger is the Play click.
export function useStationStarts(layout: LayoutView, locomotives: Loco[], routes: PersistedRouteTableEntry[], enabled: boolean) {
  const locoTask = useLocoTasks();
  const mt = useMovementTranslation();
  const reed = useSyncExternalStore(BlockElement.subscribeDetectionMode, () => BlockElement.reedDetectionMode);
  const [tracking, setTracking] = useState(getTrainTrackingState);
  useEffect(() => enabled ? subscribeTrainTrackingState(setTracking) : undefined, [enabled]);
  const [, refreshLocos] = useState(0);
  useEffect(() => {
    const refresh = () => refreshLocos(i => i + 1);
    if (!enabled) return;
    const offSpeed = wsClient.on("locoState", refresh);
    const offRailCom = subscribeRailComSensorChanges(refresh);
    return () => { offSpeed(); offRailCom(); };
  }, [enabled]);
  const [sensorStates, setSensorStates] = useState<Map<number,boolean>>(
    () => new Map(wsClient.getSensorStatesSnapshot()));
  const [reserved, setReserved] = useState<{loaded:boolean;blocks:Set<number>}>({loaded:false,blocks:new Set()});
  useEffect(() => {
    if (!enabled) return;
    const offSensor = wsClient.on("sensorChanged", data => setSensorStates(old => new Map(old).set(data.address,data.on)));
    const offSnapshot = wsClient.on("sensorSnapshot", data => {
      const map = new Map<number,boolean>();
      for (const [base,active,known] of data.groups) for (let i=0;i<16;i++) {
        const bit = 1<<i;
        if (known & bit) map.set(base+i,(active & bit)!==0);
      }
      setSensorStates(map);
    });
    const offDispatcher = wsClient.subscribeMessages(raw => {
      const m = raw as unknown as {type:string;data?:any};
      const snapshot = m.type==="dispatcherResponse" && m.data?.action==="snapshot" && m.data?.ok===true;
      if (!snapshot && m.type!=="dispatcherChanged") return;
      const data = snapshot ? m.data?.extra : m.data;
      if (!Array.isArray(data?.leases) || !Array.isArray(data?.routes)) return;
      const ids = new Set<number>();
      for(const lease of [...data.leases,...data.routes]) for(const id of [lease.fromBlockId,lease.toBlockId,lease.sourceBlockId,lease.destinationBlockId])
        if(Number.isInteger(id) && id>0) ids.add(id);
      setReserved({loaded:true,blocks:ids});
    });
    const requestDispatcher = () => wsClient.send({type:"dispatcherCommand",data:{action:"snapshot",requestId:`station-route-${Date.now()}`}});
    const offStatus = wsClient.subscribeStatus(status => {
      setReserved({loaded:false,blocks:new Set()});
      // The WebSocket client replays its authoritative sensor cache when
      // listeners are registered. Never clear that cache on a connected status.
      setSensorStates(new Map(wsClient.getSensorStatesSnapshot()));
      if(status==="connected") requestDispatcher();
    });
    return () => {offSensor();offSnapshot();offDispatcher();offStatus();};
  }, [enabled]);

  const pending = useRef(new Set<string>());
  const [, refresh] = useState(0);
  const check = useRouteStartCheck(layout, true);
  const blocks = useMemo(() => new Map(layout.blocks.elements.filter((b): b is BlockElement =>
    b instanceof BlockElement).map(b => [b.id, b])), [layout, check]);
  const stationOf = (id: number) => blocks.get(id)?.stationId;
  const stationName = (id: string) => layout.stations.find(s => s.id === id)?.name ?? id;
  const plans = useMemo(() => {
    const ids = (id: string) => new Set([...blocks.values()].filter(b => b.stationId === id).map(b => b.id));
    return new Map((enabled ? layout.stationRoutes : []).map(route => [route.id,
      [stationStartOptions(route, false, ids, routes, check),
       stationStartOptions(route, true, ids, routes, check)]]));
  }, [enabled, blocks, layout.stationRoutes, routes, check]);

  const feedback = {
    reed, sensors: sensorStates, tracked: tracking.locos,
    reserved: reserved.loaded ? reserved.blocks : undefined,
  };
  return (route: StationRouteDefinition) => {
    const loco = locomotives.find(l => l.id === route.locoId);
    const conflict = assignedStationRoute(layout.stationRoutes, route.id, route.locoId);
    const source = loco && stationDeparture(route, loco, tracking.locos, stationOf);
    const reverse = !!source?.reverse;
    const plan = plans.get(route.id)?.[reverse ? 1 : 0];
    const available = plan?.outbound.filter(c => c.fromBlockId === source?.block) ?? [];
    const homeName = stationName(reverse ? route.toStationId : route.fromStationId);
    const awayName = stationName(reverse ? route.fromStationId : route.toStationId);
    const awayWait = normalizeStationRouteWait(reverse ? route.fromWait : route.toWait);
    const homeWait = normalizeStationRouteWait(route.repeat ? reverse ? route.toWait : route.fromWait : null);
    const { selectedCandidate, waiting } = stationTarget(available,
      id => stationBlockState(blocks.get(id), feedback), plan?.firstStops);
    const busy = (address: number) => !!locoTask(address) || !!wsClient.getLatestLocoState(address)?.speed;
    const issue = !loco ? mt("stationAssign")
      : route.eventActions?.some(a => invalidBinding(loco, a)) ? mt("evtMissing")
      : conflict ? mt("stationOwned", { name: conflict.name })
      : loco.active === false || busy(loco.address) ? mt("stationBusy")
      : !tracking.enabled || !tracking.active || !tracking.ready ? mt("stationTrackingRequired")
      : !source ? mt("stationWrongEnd")
      : !isValidStationRouteWait(homeWait) || !isValidStationRouteWait(awayWait) || invalidStationVia(route) ? mt("stationShuttleInvalid")
      : !available.length ? mt("stationShuttleNoReturn")
      : plan && (plan.outbound.length > 128 || plan.inbound.length > 128) ? mt("stationTooMany")
      : !reserved.loaded ? mt("stationDispatcherLoading")
      : !selectedCandidate ? mt("stationNoFeedback") : undefined;
    const start = async () => {
      if (!route.enabled || issue || !plan || !source || !selectedCandidate || !loco || pending.current.has(route.id)) return;
      pending.current.add(route.id);
      refresh(i => i + 1);
      try {
        const fresh = getTrainTrackingState();
        if (!fresh.enabled || !fresh.ready || !fresh.active || busy(loco.address) ||
            stationDeparture(route, loco, fresh.locos, stationOf)?.block !== source.block)
          throw new Error(mt("stationSourceChanged"));
        const taskId = "station-run-" + route.id + "-" + Date.now();
        const table = currentRouteTable(layout);
        const name = routeBlockNames(layout);
        const liveCheck = routeStartCheck(layout, true);
        const toPage = (candidate: PersistedRouteTableEntry) => {
          if (candidate.locoDirection === "unknown") throw new Error(mt("stationPathMissing"));
          const page = createMovementPage(route.name);
          page.id = taskId;
          page.expectedLocoAddress = loco.address;
          page.routeRef = { fromBlockId: candidate.fromBlockId, toBlockId: candidate.toBlockId,
            direction: candidate.locoDirection, ...(candidate.variantId ? { variantId: candidate.variantId } : {}),
            viaBlockIds: candidate.blockPath.slice(1, -1).map(block => block.id) };
          const problem = routeIssue(page.routeRef, table, name, liveCheck);
          if (problem) throw new Error(problem);
          return page;
        };
        const result = await wsApi.request("trainDriverCommand", {
          requestId: taskId, action: "startStationShuttle", taskId,
          shuttle: { routeId: route.id, name: route.name, homeName, awayName,
            startBlockId: source.block, repeat: !!route.repeat, homeWait, awayWait,
            locoId: loco.id,
            outbound: [selectedCandidate, ...plan.outbound.filter(c => c !== selectedCandidate)].map(toPage),
            inbound: plan.inbound.map(toPage) }
        }, "trainDriverResponse", response => response.requestId === taskId, 10000);
        if (!result.ok) throw new Error(stationShuttleError(result.error || mt("stationStartFailure")));
      } catch (e) {
        publishMovementStartRejection({ name: route.name }, e instanceof Error ? e.message : String(e));
      } finally {
        pending.current.delete(route.id);
        refresh(i => i + 1);
      }
    };
    const origin = source && blocks.get(source.block);
    const identities = origin?.railCom ? getRailComLocomotives(origin.sensorAddress) : [];
    const confirmation = loco && origin && tracking.ready && tracking.active &&
      identities.length === 1 && identities[0] === loco.address ? loco.address + "@" + origin.sensorAddress : null;
    return { start, confirmation, starting: pending.current.has(route.id), issue, waiting, reverse, loco };
  };
}
