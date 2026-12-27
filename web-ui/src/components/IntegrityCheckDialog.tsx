import { loadAutomationPayload } from "@/services/automationApi";
import { savedRouteErrors } from "./routes/routeValidation";
import { createEmptyMovementDocument } from "@/domain/movement";
import { RouteIssue } from "./routes/RouteIssue";
import { automationSpeedChecks } from "@/domain/automationSpeedChecks";
import { useTranslation } from "react-i18next";
import i18next from "i18next";
import { Alert,Badge,Button,Card,Group,Loader,ScrollArea,Stack,Text } from "@mantine/core";
import { IconAlertTriangle,IconCheck,IconRefresh,IconShieldCheck } from "@tabler/icons-react";
import { useCallback,useEffect,useState } from "react";
import { loadSignalLogicRulesWs } from "@/api/signalLogicWsApi";
import { blockLengthSummary } from "../domain/precisionBlockLength";
import { precisionCheckSummary } from "../domain/precisionCheckSummary";
import AppModal from "@/components/common/AppModal";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import { inspectProjectIntegrity,type IntegrityReport } from "@/services/layoutIntegrity";
import type { Loco } from "@domain/types";
import { wsClient } from "@/services/wsClient";

type PrecisionRow = { address:number; loco:string; block:string; direction:string; step:number;
  trainMm:number; blockMm:number; marginMm:number; holdSeconds:number|null; error:string|null };
type Props={opened:boolean;onClose:()=>void;layout:LayoutView;locos:Loco[]};

export default function IntegrityCheckDialog({opened,onClose,layout,locos}:Props){
  useTranslation();
  const [precision,setPrecision]=useState<PrecisionRow[]|null>(null);
  const [showPassed,setShowPassed]=useState(false);
  const [precisionError,setPrecisionError]=useState(false);
  const [loading,setLoading]=useState(false);
  const [loadError,setLoadError]=useState<string|null>(null);
  const [report,setReport]=useState<IntegrityReport|null>(null);

  const [speedChecks,setSpeedChecks]=useState(() => automationSpeedChecks([], null));
  const [movementError,setMovementError]=useState(false);
  const [routeErrors,setRouteErrors]=useState<string[]>([]);
  const runCheck=useCallback(async()=>{
    setLoading(true);setLoadError(null);
    setPrecision(null);setPrecisionError(false);
    setShowPassed(false);
    let placed:Loco[] = [];
    try {
      const response = await fetch("/api/settings/automation/precision-check",{cache:"no-store"});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!Array.isArray(data.addresses)) throw Error();
      const addresses = new Set<number>(data.addresses);
      placed = locos.filter(l => l.active !== false && addresses.has(l.address));
      if (data.enabled) setPrecision(data.rows);
    } catch { setPrecisionError(true); }
    setMovementError(false);
    setRouteErrors([]);
    const automationCheck = loadAutomationPayload().then(({ movement, timetable = [] }) => {
      setSpeedChecks(automationSpeedChecks(placed, movement ?? null));
      setRouteErrors(savedRouteErrors(layout, movement ?? createEmptyMovementDocument(), timetable));
    }).catch(() => {
      setSpeedChecks(automationSpeedChecks(placed, null));
      setMovementError(true);
    });
    try{
      const signalResult=await loadSignalLogicRulesWs();
      setReport(inspectProjectIntegrity(layout,placed,signalResult.document,signalResult.issues,wsClient.getSensorStatesSnapshot()));
    }catch(error){
      setLoadError(error instanceof Error?error.message:String(error));
      setReport(inspectProjectIntegrity(layout,placed,null,[],wsClient.getSensorStatesSnapshot()));
    }finally{await automationCheck;setLoading(false);}
  },[layout,locos]);

  useEffect(()=>{if(opened)void runCheck();},[opened,runCheck]);

  const errors=(report?.issues.filter(x=>x.level==="error").length??0)+routeErrors.length+Number(movementError);
  const {issues,passed,counts}=precisionCheckSummary(precision ?? []);
  const brakeWarnings=issues.length;
  const {invalidLocos,legacyPages}=speedChecks;
  const warnings=(report?.issues.filter(x=>x.level==="warning").length??0)
    +invalidLocos.length+legacyPages.length+brakeWarnings+Number(precisionError);

  return <AppModal opened={opened} onClose={onClose} title={i18next.t("ui.projectIntegrityCheck")} size="lg" centered draggable>
    <Stack gap="sm">
      <Group justify="space-between">
        <Group gap="xs"><IconShieldCheck size={24}/><div>
          <Text fw={700}>{i18next.t("ui.allProjectReferences")}</Text>
          <Text size="sm" c="dimmed">Signal automation is never auto-deleted because of a changed layout ID.</Text>
        </div></Group>
        <Button variant="light" leftSection={<IconRefresh size={16}/>} loading={loading} onClick={()=>void runCheck()}>{i18next.t("ui.checkAgain")}</Button>
      </Group>
      {loading&&!report&&<Group gap="xs"><Loader size="sm"/><Text>{i18next.t("ui.checkingTheCompleteProject")}</Text></Group>}
      {loadError&&<Alert color="red" icon={<IconAlertTriangle size={16}/>}>{loadError}</Alert>}
      {report&&!loading&&<Alert color={errors>0?"red":warnings>0?"yellow":"green"} icon={errors>0?<IconAlertTriangle size={16}/>:<IconCheck size={16}/>}>
        {errors>0?i18next.t("ui.integrityCheckFoundErrorSAndWarningS",{value1:errors,value2:warnings})
          :warnings>0?i18next.t("ui.noBrokenReferencesWarningSFound",{value1:warnings})
          :i18next.t("ui.integrityCheckPassedEveryCheckedReferenceIsValid")}
      </Alert>}
      {report && <Text size="xs" c="dimmed">Sensor status is live feedback: ON and OFF are known; UNKNOWN means no valid current state. Use Check Again after Power ON, reconnect or receiving a new sensor snapshot.</Text>}
      {/* <Alert color="blue" variant="light">
        Signal Logic cleanup is non-destructive: a missing/recreated layout ID is not a reason to delete physical signal, turnout or sensor automation.
      </Alert> */}
      <ScrollArea.Autosize mah="62dvh" offsetScrollbars><Stack gap="xs" pr="xs">
        {movementError && <Alert color="red">{i18next.t("ui.routeLoadError")}</Alert>}
        {routeErrors.length > 0 && <Alert color="red" title={i18next.t("ui.routeErrors")}>
          {routeErrors.map((message, index) => <RouteIssue key={index} message={message} />)}
        </Alert>}
        {invalidLocos.length > 0 && <Alert color="orange" title={i18next.t("precisionAuto.invalidCruise")}>
          {invalidLocos.map(loco=><Text size="xs" key={loco.id}>{loco.name} #{loco.address}</Text>)}
        </Alert>}
        {legacyPages.length > 0 && <Alert color="orange" title={i18next.t("precisionAuto.legacyAction")}>
          {legacyPages.map(page=><Text size="xs" key={page.id}>{page.name}</Text>)}
        </Alert>}
        {precisionError && <Alert color="red">{i18next.t("precisionAuto.failed")}</Alert>}
        {precision && <Card withBorder p="sm">
          <Text fw={600}>{i18next.t("precisionAuto.title")}</Text>
          {precision.length > 0 && <>
            <Group gap="xs" my={4}>
              <Badge variant="light" color="teal" leftSection={<IconCheck size={12}/>}>
                {i18next.t("precisionAuto.passedChecks",{total:passed.length})}
              </Badge>
              <Badge variant="light" color={brakeWarnings ? "orange" : "gray"}>
                {i18next.t("precisionAuto.warningChecks",{total:brakeWarnings})}
              </Badge>
            </Group>
            <Text size="sm" c="dimmed">{i18next.t("precisionAuto.coverage",counts)}</Text>
          </>}
          {!precision.length && <Text c="dimmed" size="sm">{i18next.t("precisionAuto.empty")}</Text>}
          {(brakeWarnings > 0 || showPassed) && <Text size="xs" my={4}>{i18next.t("precisionAuto.legend")}</Text>}
          {issues.map(renderPrecisionRow)}
          {passed.length > 0 && <Button variant="subtle" size="compact-sm" mt="xs" aria-expanded={showPassed}
            onClick={()=>setShowPassed(value=>!value)}>
            {i18next.t(showPassed ? "precisionAuto.hidePassed" : "precisionAuto.showPassed")}
          </Button>}
          {showPassed && passed.map(renderPrecisionRow)}
        </Card>}
        {report?.areas.map(area=><Card key={area.area} withBorder p="sm">
          <Group justify="space-between" mb={area.issues.length?"xs":0}>
            <Text fw={600}>{area.area}</Text>
            <Group gap={5}><Badge variant="light" color="gray">{area.summary??`${area.checked} ${i18next.t("ui.checked")}`}</Badge>
              {!area.issues.length&&<Badge color="green" leftSection={<IconCheck size={11}/>}>OK</Badge>}
            </Group>
          </Group>
          {!!area.issues.length&&<Stack gap={4}>{area.issues.map((issue,index)=><Group key={`${issue.message}-${index}`} gap="xs" wrap="nowrap" align="flex-start">
            <IconAlertTriangle size={15} color={issue.level==="error"?"var(--mantine-color-red-6)":"var(--mantine-color-yellow-6)"} style={{flexShrink:0,marginTop:2}}/>
            <Text size="sm" style={{wordBreak:"break-word"}}>{issue.message}</Text>
          </Group>)}</Stack>}
        </Card>)}
      </Stack></ScrollArea.Autosize>
    </Stack>
  </AppModal>;
}

function renderPrecisionRow(r: PrecisionRow, i: number) {
  const lengths = r.trainMm > 0 && r.marginMm >= 0 && r.error !== "train_size" ? blockLengthSummary(r) : null;
  return <Text size="xs" key={i} c={r.error?"orange":"teal"}>
  {r.loco} #{r.address} → {r.block} · {i18next.t("precisionAuto."+r.direction)} · DCC {r.step||"–"} · {lengths && <>{lengths.required} · {lengths.current} · </>}{r.error ? i18next.t("precisionAuto."+r.error,{defaultValue:r.error}) : r.holdSeconds?.toFixed(3)+" s"}
</Text>;
}
