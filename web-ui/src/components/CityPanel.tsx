import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ActionIcon, Tooltip, Alert, Badge, Button, Card, Group, NumberInput, Progress, SegmentedControl, Select, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconHelpCircle, IconBuildingCommunity, IconPackage, IconTrain, IconChartBar, IconWorld, IconRefresh, IconPlayerPlay, IconPlayerPause, IconPlayerStop, IconArrowRight, IconPlant2, IconGasStation } from "@tabler/icons-react";
import { cityText as t, cargoLabel, transferSites, chooseTransferSite, type BlockTransfer, cargos, rate, profiles, type Cargo, type CitySnapshot, type Town, type Game } from "@domain/cityEconomy";
import type { LayoutView } from "../models/editor/core/LayoutView";
import { BlockElement } from "../models/editor/elements/BlockElement";
import { IndustryElement } from "../models/editor/elements/IndustryElement";
import { wsClient } from "../services/wsClient";
import type { Loco } from "@domain/types";
import LocoImage from "./loco/LocoImage";
import AppModal from "./common/AppModal";
import LegacyEconomy from "./EconomyPanel";
import "./cityPanel.css";

type Props = { transfer: BlockTransfer | null; locos: Loco[]; layout: LayoutView; invalidate: () => void; host: HTMLDivElement | null; industryId: number | null; onCloseIndustry: () => void };
type Command = { action: string; site?: number; target?: number; loco?: number; cargo?: Cargo; quantity?: number };
const color = { Food: "teal", Goods: "blue", Fuel: "orange", terminal: "violet" };
const icons = { Food: IconPlant2, Goods: IconPackage, Fuel: IconGasStation, terminal: IconWorld };
const money = (n: number) => n.toLocaleString("hu-HU") + " Ft";
const clock = (n: number) => [Math.floor(n/3600), Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,"0")).join(":");
const title = (town: Town) => t(profiles.find(p=>p.product===town.site.product)?.id ?? "");
const used = (g: Game, n: number) => g.loads.reduce((sum,l)=>sum+(l.loco===n ? l.quantity : 0),0);
const incoming = (g: Game, town: Town, c: Cargo) => g.loads.reduce((sum,l)=>sum+(l.target===town.site.id && l.cargo===c ? l.quantity : 0),0);

export function offers(g: Game) {
  const rows = [];
  for (const from of g.cities) for (const to of g.cities) {
    if (from === to || !from.site.freightTracks.length || !to.site.freightTracks.length || from.site.terminal && to.site.terminal) continue;
    for (const cargo of cargos) {
      if (!from.site.terminal && from.site.product !== cargo || to.site.product === cargo) continue;
      const available = from.site.terminal ? 40 : from.stock[cargo] ?? 0;
      const room = to.site.terminal ? 40 : to.site.capacity - (to.stock[cargo] ?? to.site.capacity) - incoming(g,to,cargo);
      const max = Math.min(available, room);
      if (max < 1) continue;
      const deadline = Math.min(from.deadlines[cargo] ?? Infinity,to.deadlines[cargo] ?? Infinity);
      const external = from.site.terminal || to.site.terminal;
      const price = rate[cargo] * (external ? .7 : 1);
      const priority = (Number.isFinite(deadline) ? 100 : 0) + room / to.site.capacity - (external ? 10 : 0);
      rows.push({from,to,cargo,max,price,deadline,priority});
    }
  }
  return rows.sort((a,b)=>a.deadline-b.deadline || b.priority-a.priority);
}

function Stock({town,g}: {town:Town;g:Game}) {
  if (town.site.terminal) return <Text size="sm" c="dimmed">{t("terminalHint")}</Text>;
  return <Stack gap={9}>{cargos.map(c => {
    const n = town.stock[c];
    if (n === undefined) return null;
    const out = c === town.site.product;
    const due = town.deadlines[c];
    const onWay = incoming(g,town,c);
    const Icon = icons[c];
    return <div key={c}>
      <Group justify="space-between" gap={4} mb={4}>
        <Group gap={5}><Icon size={15}/><Text size="xs" fw={600}>{cargoLabel(c, out ? "out" : "in")}</Text></Group>
        <Group gap={5}>
          {onWay > 0 && <Badge variant="light" size="xs">{t("inbound")} +{onWay}</Badge>}
          {due !== undefined && <Badge color="red" size="sm" title={t("next")}>{clock(Math.max(0,due-g.seconds))}</Badge>}
          <Text size="xs" fw={700}>{n}/{town.site.capacity}</Text>
        </Group>
      </Group>
      <Progress size={6} color={due !== undefined ? "red" : out ? "blue" : "teal"} value={100*n/town.site.capacity}/>
    </div>;
  })}</Stack>;
}

function Capacity({initial,min,onSave}: {initial:number;min:number;onSave:(n:number)=>void}) {
  const [value,set] = useState<number|string>(initial);
  return <Group align="end" gap="xs">
    <NumberInput size="xs" style={{flex:1}} label={t("capacity")} min={Math.max(1,min)} max={40} allowDecimal={false} value={value} onChange={set}/>
    <Button size="xs" variant="light" disabled={!value || value===initial} onClick={()=>onSave(Number(value))}>{t("save")}</Button>
  </Group>;
}

export default function CityPanel(props: Props) {
  const elements = props.layout.getAllElements().filter((e):e is IndustryElement=>e instanceof IndustryElement);
  const old = elements.some(e=>!e.profile);
  const clicked = elements.find(e=>e.id===props.industryId);
  const { i18n } = useTranslation();
  const language = i18n.language?.split("-")[0];
  const helpLanguage = language === "hu" || language === "de" ? language : "en";
  const [helpOpen, setHelpOpen] = useState(false);
  const [classic,setClassic] = useState(false);
  const [selected,select] = useState<number|null>(null);
  const [view,setView] = useState("cities");
  const [loco,choose] = useState<string|null>(null);
  const [quantity,amount] = useState<number|string>(4);
  const [confirm,ask] = useState(false);
  const [snapshot,setSnapshot] = useState<CitySnapshot>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const sending = useRef(false);
  const receive = useCallback((next:CitySnapshot)=>{
    setSnapshot(old=>old && old.instance===next.instance && old.sequence>=next.sequence ? old : next);
  },[]);
  const refresh = useCallback(async()=>{
    try {
      const r=await fetch("/api/city-economy",{cache:"no-store"});
      if(!r.ok) throw Error();
      const next = await r.json();
      if (!next?.game) throw Error();
      receive(next);
      setError(e=>e==="offline" ? "" : e);
    } catch { setError("offline"); }
  },[receive]);
  useEffect(()=>{
    void refresh();
    const off = wsClient.on("cityEconomy",receive);
    const timer=window.setInterval(()=>void refresh(),10000);
    return ()=>{off();window.clearInterval(timer);};
  },[refresh,receive]);
  const transfer=props.transfer;
  useEffect(()=>{
    if (!transfer) return;
    select(null);
    setError("");
    amount(4);
    void refresh();
  },[transfer,refresh]);
  const g=snapshot?.game;
  const sites=transfer && g ? transferSites(g.cities,transfer.blockId) : [];
  const transferTown=transfer && g ? chooseTransferSite(sites,g.loads,transfer.address,selected) : undefined;
  const transferSiteId=transferTown?.site.id;
  useEffect(()=>{
    // Keep the transfer site open for return freight after the last wagon is unloaded.
    if (transferSiteId !== undefined && selected !== transferSiteId) select(transferSiteId);
  },[transferSiteId,selected]);
  useEffect(()=>{
    if (!g) return;
    let changed=false;
    for(const el of props.layout.getAllElements()) if (el instanceof IndustryElement && el.profile) {
      const town=g.cities.find(c=>c.site.id===el.id);
      if(el.liveTown!==town) { el.liveTown=town; changed=true; }
    }
    if(changed) props.invalidate();
  },[g,props.layout,props.invalidate]);
  const send = async (command:Command)=>{
    if(!g || sending.current) return;
    sending.current=true; setBusy(true); setError("");
    try {
      const r=await fetch("/api/city-economy",{method:"POST",headers:{"Content-Type":"application/json"},
        body: JSON.stringify({...command,revision:g.revision})});
      const data=await r.json();
      if(r.ok) receive(data);
      else {setError(data.error ?? "invalid"); void refresh();}
    } catch {setError("offline");}
    finally {sending.current=false;setBusy(false);}
  };
  const host=props.host;
  const legacyView=old && classic;
  const legacySwitch=old && <Button size="compact-xs" variant="subtle" onClick={()=>setClassic(!classic)}>{t(classic ? "economy" : "legacy")}</Button>;
  const legacy=old && <LegacyEconomy {...props} industryId={clicked && !clicked.profile ? clicked.id : null} host={legacyView ? host : null}/>;
  if(!g) return <>{legacy}
    <AppModal opened={!!transfer} onClose={props.onCloseIndustry} title={t("transfer")} size="sm">
      <Text>{error ? t(error) : "…"}</Text>
      <Button mt="sm" onClick={()=>void refresh()}>{t("refresh")}</Button>
    </AppModal>{host && createPortal(<Stack p="sm"><Text size="sm">{error ? t(error) : "…"}</Text><Button onClick={()=>{setError(""); void refresh();}}>{t("refresh")}</Button>{legacySwitch}</Stack>,host)}</>;
  const blocks=props.layout.getAllElements().filter((e):e is BlockElement=>e instanceof BlockElement);
  const blockNames=(ids:number[])=>ids.map(id=>blocks.find(b=>b.id===id)?.name ?? "#"+id).join(", ") || "—";
  const city=(id:number)=>g.cities.find(c=>c.site.id===id);
  const name=(id:number)=>city(id)?.site.name ?? "#"+id;
  const platform=blocks.find(b=>b.id===transfer?.blockId);
  const departed=transfer && platform?.locoAddress!==transfer.address;
  const town=transfer ? transferTown : city(clicked?.profile ? clicked.id : selected ?? -1);
  const trainHeader=(a:number)=>{
    const engine=props.locos.find(l=>l.address===a);
    const block=transfer?.address===a ? platform : blocks.find(b=>b.locoAddress===a);
    return <Group gap="xs" wrap="nowrap">
      <LocoImage locoId={engine?.id ?? ""} locoAddress={a} image={engine?.image} name={engine?.name} width={76} height={34}/>
      <div style={{flex:1,minWidth:0}}>
        <Text size="sm" fw={700} truncate>{engine?.name || t("loco")} · #{a}</Text>
        <Text size="xs" c="dimmed" truncate>{block?.name || "—"}</Text>
      </div>
      <Badge size="sm">{used(g,a)} / {g.capacities[a]??4}</Badge>
    </Group>;
  };
  const latest=g.log[0];
  const rail=g.delivered+g.imported+g.exported;
  const share=rail ? Math.round(1000*g.delivered/rail)/10+"%" : "—";
  const running=g.status==="running";
  const addresses=[...new Set([...blocks.map(b=>b.locoAddress),...g.loads.map(l=>l.loco)])].filter(a=>a>0);
  const at=(ids:number[],n:number)=>transfer
    ? !departed && transfer.address===n && ids.includes(transfer.blockId)
    : blocks.some(b=>ids.includes(b.id)&&b.locoAddress===n);
  const local=town ? addresses.filter(n=>at(town.site.freightTracks,n)) : [];
  const address=transfer ? transfer.address : local.includes(Number(loco)) ? Number(loco) : local[0] ?? 0;
  const free=(g.capacities[address] ?? 4)-used(g,address);
  const rows=offers(g);
  const amountFor=(max:number)=>Math.max(0, Math.min(Number(quantity)||0,max));
  const banner=(error || snapshot.error) && <Alert color="red" radius="md" withCloseButton onClose={()=>setError("")}>{t(error || snapshot.error || "")}</Alert>;
  const open=(id:number)=>{choose(null);select(id);setError("");};
  const close=()=>{select(null);choose(null);setError("");props.onCloseIndustry();};
  const controls=<Group gap={5} wrap="wrap">
    <Button size="compact-sm" color={running?"yellow":"teal"} disabled={busy}
      leftSection={running?<IconPlayerPause size={13}/>:<IconPlayerPlay size={13}/>}
      onClick={()=>void send({action:running?"pause":"start"})}>{t(running?"pause":"start")}</Button>
    <Button size="compact-sm" variant="default" disabled={busy || g.status==="stopped"} title={t("stop")} aria-label={t("stop")} onClick={()=>void send({action:"stop"})}><IconPlayerStop size={14}/></Button>
    <SegmentedControl size="xs" aria-label={t("speed")} value={String(g.speed)} data={[1,5,15,60].map(n=>({label:n+"×",value:String(n)}))}
      onChange={v=>void send({action:"speed",quantity:Number(v)})}/>
  </Group>;
  const traffic=(row:typeof rows[number], inDialog=false)=>{
    const {from,to,cargo,max,price,deadline}=row;
    const qty=amountFor(Math.min(max,free));
    const quote=inDialog ? qty*price : max*price;
    const Icon=icons[cargo];
    return <div className="ce-route" key={from.site.id+"-"+to.site.id+"-"+cargo}>
      <Group gap={6} align="center">
        <Icon size={17}/><Text size="sm" fw={700}>{!inDialog && <>{from.site.name} </>}→ {to.site.name}</Text>
        {Number.isFinite(deadline) && <Badge size="xs" color="red">{clock(deadline-g.seconds)}</Badge>}
      </Group>
      <Group justify="space-between" gap={6}>
        <Text size="xs" c="dimmed">{cargoLabel(cargo, "out")} · {max} {t("wagons")} · {money(price)}/{t("wagons")}</Text>
        {inDialog ? <Button size="compact-sm" color="teal" disabled={!running||busy||!qty||!at(from.site.freightTracks,address)}
          onClick={()=>void send({action:"load",site:from.site.id,loco:address,target:to.site.id,cargo,quantity:qty})}>{t("load")} · {qty} · {money(quote)}</Button>
        : <Button size="compact-xs" variant="light" onClick={()=>open(from.site.id)}>{t("open")}</Button>}
      </Group>
    </div>;
  };
  const header=(c:Town)=>{
    const Icon=icons[c.site.product];
    return <Group gap="xs" wrap="nowrap">
      <div className="ce-icon" style={{background:profiles.find(p=>p.product===c.site.product)?.color}}><Icon size={21}/></div>
      <div style={{flex:1,minWidth:0}}><Text truncate fw={800}>{c.site.name}</Text><Text size="xs" c="dimmed">{title(c)}</Text></div>
      {!c.site.terminal && <Badge color={c.satisfaction>=60?"teal":"orange"} variant="light" title={t("satisfaction")}>{c.satisfaction}%</Badge>}
    </Group>;
  };
  const tabs=[["cities",IconBuildingCommunity],["freight",IconPackage],["trains",IconTrain],["stats",IconChartBar]] as const;
  const panel=<Stack className="ce" p="xs" gap="sm">
    <div className="ce-head">
      <Group justify="space-between" gap={4}><Group gap={4} wrap="nowrap">
          <Text size="sm" fw={800}>{t("economy")}</Text>
          <Tooltip label={t("help")}>
            <ActionIcon aria-label={t("help")} variant="subtle" color="white" onClick={()=>setHelpOpen(true)}>
              <IconHelpCircle size={21}/>
            </ActionIcon>
          </Tooltip>
        </Group>
        <Badge size="sm" color={running?"teal":"gray"}>{t(g.status)} · {clock(g.seconds)}</Badge></Group>
      <div className="ce-kpis">{[[t("revenue"),money(g.revenue)],[t("lost"),money(g.lost)],[t("share"),share]].map(([label,v])=>
        <div key={label}><small>{label}</small><strong>{v}</strong></div>)}</div>
      {controls}
    </div>
    {banner}
    <div className="ce-nav">{tabs.map(([key,Icon])=><button type="button" aria-pressed={key===view} key={key} onClick={()=>setView(key)}><Icon size={18}/>{t(key)}</button>)}</div>
    {g.cities.length<2 && <Alert color="blue">{t("setup")}</Alert>}
    {view==="cities" && g.cities.length>1 && <Text size="xs" c="dimmed">{t("carrierTip")}</Text>}
    {view!=="stats" && latest && g.seconds-latest.time<180 && (
      <Alert color={latest.kind==="delivery"?"teal":"orange"} radius="md" p="xs">
        <Group justify="space-between" gap={4}>
          <Text size="xs" fw={700}>{latest.city} · {t(latest.kind)}</Text>
          <Text size="xs" fw={800}>{latest.kind==="delivery"?"+":"−"}{money(latest.value)}</Text>
        </Group>
        <Text size="xs">{latest.quantity} × {cargoLabel(latest.cargo, latest.kind === "export" ? "out" : "in")} · {clock(latest.time)}</Text>
      </Alert>
    )}
    {view==="cities" && [...g.cities].sort((a,b)=>Object.keys(b.deadlines).length-Object.keys(a.deadlines).length).map(c=>
      <Card key={c.site.id} withBorder radius="md" p="sm">
        <Stack gap="sm">{header(c)}<Stock town={c} g={g}/>
        {!c.site.freightTracks.length && <Text size="xs" c="orange">{t("noBlocks")}</Text>}
        <Button size="xs" variant="light" color={color[c.site.product]} rightSection={<IconArrowRight size={14}/>} onClick={()=>open(c.site.id)}>{t("open")}</Button></Stack>
      </Card>)}
    {view==="freight" && <>{rows.length ? rows.map(row=>traffic(row)) : <Text size="sm">{t("noOffers")}</Text>}<Text size="xs" c="dimmed">{t("rules")}</Text></>}
    {view==="trains" && (addresses.length ? addresses.map(a=>
      <Card withBorder radius="md" p="sm" key={a}><Stack gap={8}>
        {trainHeader(a)}
        {!used(g,a) && <Text size="sm" c="dimmed">{t("empty")}</Text>}
        {g.loads.filter(l=>l.loco===a).map((l,i)=>{
          const destination=city(l.target);
          const CargoIcon=icons[l.cargo];
          return <div key={i} className="ce-route">
            <Group gap={6} wrap="nowrap">
              <CargoIcon size={16}/>
              <Text size="sm" fw={600}>{l.quantity} × {cargoLabel(l.cargo, "out")} {name(l.target)}</Text>
            </Group>
            <Text size="xs" c="dimmed">{t("freightTracks")} · {blockNames(destination?.site.freightTracks ?? [])}</Text>
          </div>;
        })}
        <Capacity initial={g.capacities[a]??4} min={used(g,a)} onSave={n=>void send({action:"capacity",loco:a,quantity:n})}/>
      </Stack></Card>) : <Text size="sm">{t("noTrain")}</Text>)}
    {view==="stats" && <>
      <Progress.Root size={10}>{[g.delivered,g.imported,g.exported].map((v,i)=><Progress.Section key={i} value={rail?100*v/rail:0} color={["teal","orange","red"][i]!}/>)}</Progress.Root>
      {([["delivered",g.delivered],["import",g.imported],["export",g.exported]] as const).map(([k,v])=>
        <Group key={k} justify="space-between"><Text size="sm">{t(k)}</Text><Text size="sm" fw={700}>{v} {t("wagons")}</Text></Group>)}
      <Text size="xs" c="dimmed">{t("rules")}</Text>
      <Text fw={700} size="sm">{t("log")}</Text>
      {!g.log.length && <Text c="dimmed" size="sm">{t("noData")}</Text>}
      {g.log.map((e,i)=><div className="ce-route" key={i}>
        <Group gap={5} justify="space-between"><Text fw={700} size="sm">{e.city}</Text><Text size="xs" c={e.kind==="delivery"?"teal":"red"}>{e.kind==="delivery"?"+":"−"}{money(e.value)}</Text></Group>
        <Text c="dimmed" size="xs">{clock(e.time)} · {t(e.kind)} · {e.quantity} × {cargoLabel(e.cargo, e.kind === "export" ? "out" : "in")}</Text></div>)}
    </>}
    <Group justify="space-between" gap={4}><Button size="compact-xs" variant="subtle" leftSection={<IconRefresh size={13}/>} onClick={()=>{setError(""); void refresh();}}>{t("refresh")}</Button>
      <Button size="compact-xs" color="red" variant="subtle" onClick={()=>ask(true)}>{t("reset")}</Button>{legacySwitch}</Group>
  </Stack>;
  const unloadable=g.loads.filter(l=>l.loco===address && l.target===town?.site.id);
  const localRows=rows.filter(r=>r.from===town);
  return <>
    {legacy}
    {host && createPortal(legacyView ? legacySwitch : panel,host)}
    <AppModal opened={!!transfer || !!town || !!clicked?.profile} onClose={close} title={t(transfer ? "transfer" : "economy")} size="lg" draggable>
      {transfer && trainHeader(transfer.address)}
      {transfer && sites.length>1 && !departed && <Select my="sm" label={t("transferSite")} allowDeselect={false}
        value={String(town?.site.id)} data={sites.map(c=>({value:String(c.site.id),label:c.site.name}))}
        onChange={v=>{select(Number(v));setError("");}}/>}
      {departed ? <Alert color="orange">{t("departed")}</Alert> :
       transfer && !town ? <Alert mt="sm">{t(error || snapshot.error || "noSite")}
         <Button ml="xs" size="xs" onClick={()=>void refresh()}>{t("refresh")}</Button></Alert> :
       !town ? <Alert>{t(clicked?.simulationEnabled === false ? "cityDisabled" : snapshot.error || "saveLayout")}<Button ml="xs" size="xs" onClick={()=>{setError(""); void refresh();}}>{t("refresh")}</Button></Alert> :
        <Stack className="ce" gap="md">
          {header(town)}
          {!transfer && Object.keys(town.deadlines).length>0 && <Alert color="orange" variant="light" radius="md">{t("carrierTip")}</Alert>}
          {banner}
          {!transfer && <SimpleGrid cols={{base:1,sm:2}} spacing="sm">
            <Card radius="md" p="sm" withBorder><Stock town={town} g={g}/></Card>
            <Card radius="md" p="sm" withBorder>
              <Text c="dimmed" size="xs">{t("freightTracks")}</Text><Text size="sm" fw={700}>{blockNames(town.site.freightTracks)}</Text>
            </Card>
          </SimpleGrid>}
          {!running && controls}
          <Text size="xs" c="dimmed">{t("routeTip")}</Text>
          {!address ? <Alert color="blue">{t("noTrain")}</Alert> :
            <div className="ce-train">
              <Group grow align="end">
                {!transfer && <Select label={t("loco")} value={String(address)} onChange={choose} allowDeselect={false}
                  data={local.map(a=>({value:String(a),label:"#"+a+" · "+(blocks.find(b=>b.locoAddress===a)?.name??"")}))}/>}
                <NumberInput label={t("amount")} min={1} max={40} allowDecimal={false} value={quantity} onChange={amount}/>
              </Group>
              <Group mt="xs" gap="xs">
                {!transfer && <><IconTrain size={18}/><Text size="sm" fw={700}>{used(g,address)} / {g.capacities[address]??4}</Text></>}
                {g.loads.filter(l=>l.loco===address).map((l,i)=><Badge key={i} variant="light" color={color[l.cargo]}>{l.quantity} × {l.target === town.site.id ? <>{cargoLabel(l.cargo, "in")} {name(l.source)}</> : <>{cargoLabel(l.cargo, "out")} {name(l.target)}</>}</Badge>)}
              </Group>
            </div>}
          {!!address && <Stack gap={6}>
            <Text size="sm" fw={800}>{t("unload")}</Text>
            {!unloadable.length && <Text size="sm" c="dimmed">{t("noCargo")}</Text>}
            {unloadable.map((l,i)=>{
              const qty=amountFor(l.quantity);
              return <Group key={i} className="ce-route" justify="space-between">
                <Text fw={700} size="sm">{cargoLabel(l.cargo, "in")} {name(l.source)}</Text>
                <Button color="teal" size="xs" disabled={busy||!running||!qty||!at(town.site.freightTracks,address)}
                  onClick={()=>void send({action:"unload",site:town.site.id,loco:address,target:l.source,cargo:l.cargo,quantity:qty})}>
                  {t("unload")} · {qty} · +{money(qty*l.rate)}
                </Button>
              </Group>;
            })}
          </Stack>}
          <Stack gap={6}>
            <Text size="sm" fw={800}>{unloadable.length?t("return"):t("load")}</Text>
            {localRows.length ? localRows.map(row=>traffic(row,true)) : <Text size="sm" c="dimmed">{t("noOffers")}</Text>}
          </Stack>
        </Stack>}
    </AppModal>
    <AppModal opened={helpOpen} onClose={()=>setHelpOpen(false)} size="min(1100px, 96vw)"
      title={t("economy")+" · "+t("help")} centered>
      {helpOpen && <iframe title={t("help")} src={`/help/city-economy.${helpLanguage}.html`}
        style={{display:"block",width:"100%",height:"min(76dvh, 880px)",border:0,borderRadius:12}}/>}
    </AppModal>
    <AppModal opened={confirm} onClose={()=>ask(false)} title={t("reset")} size="sm">
      <Text size="sm">{t("confirm")}</Text>
      <Group mt="md" justify="end"><Button variant="default" onClick={()=>ask(false)}>{t("cancel")}</Button>
        <Button color="red" onClick={()=>{ask(false);void send({action:"reset"});}}>{t("reset")}</Button></Group>
    </AppModal>
  </>;
}
