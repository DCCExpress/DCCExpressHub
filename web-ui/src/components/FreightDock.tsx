import { useEffect, useRef, useState } from "react";
import { IconArrowDownLeft, IconArrowUpRight, IconBuildingWarehouse, IconClock, IconTrain } from "@tabler/icons-react";
import { cityText as t, cargos, cargoLabel, incoming, offers, wagonPlan, type Game, type Town, type TransferOrder } from "@domain/cityEconomy";
import type { Loco } from "@domain/types";
import CityTrain from "./CityTrain";
import FreightYard from "./FreightYard";
import "./freightDock.css";

const money=(n:number)=>n.toLocaleString("hu-HU")+" Ft";
const clock=(s:number)=>Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
type Props={
  game:Game; town:Town; address:number; engine:Loco|undefined; block:string;
  tracks:(ids:number[])=>string; busy:boolean; showTrain:boolean;
  send:(order:TransferOrder)=>void;
};
type Job={order:TransferOrder; start:number; duration:number; revision:number; submit:()=>void};

function Stepper({value,max,set}:{value:number;max:number;set:(v:number)=>void}) {
  return <div className="fd-step">
    <button type="button" disabled={value<=1} onClick={()=>set(value-1)}>−</button>
    <output aria-label={t("amount")}>{value}</output>
    <button type="button" disabled={value>=max} onClick={()=>set(value+1)}>+</button>
    <button type="button" disabled={value>=max} onClick={()=>set(max)}>{t("maximum")}</button>
  </div>;
}

export default function FreightDock({game:g,town,address,engine,block,tracks,busy,showTrain,send}:Props) {
  const [route,pick]=useState("");
  const [bulk,setBulk]=useState(false);
  const yard=!!address && showTrain && !bulk;
  const [count,setCount]=useState(1);
  const [portions,setPortions]=useState<Record<string,number>>({});
  const [speed,setSpeed]=useState("0");
  const [custom,setCustom]=useState(3);
  const [job,setJob]=useState<Job|null>(null);
  const [progress,setProgress]=useState(0);
  const [interrupted,setInterrupted]=useState(false);
  const lock=useRef(false);
  const site=town.site;
  const {slots}=wagonPlan(g,address);
  const free=slots.filter(l=>!l).length;
  const lots=g.loads.filter(l=>l.loco===address && l.target===site.id);
  const total=lots.reduce((sum,l)=>sum+l.quantity,0);
  const rows=offers(g).filter(r=>r.from===town);
  const chosen=rows.find(r=>r.cargo+"-"+r.to.site.id===route);
  const max=Math.min(free,chosen?.max??0);
  const qty=Math.min(count,max);
  const running=g.status==="running";
  const allowed=running && !busy && address>0;
  const seconds=speed==="custom"?custom:Number(speed);
  const planned=chosen && qty && (!job || job.order.action==="load") ? {
    loco:address,source:site.id,target:chosen.to.site.id,cargo:chosen.cargo,quantity:qty,rate:chosen.price
  } : undefined;
  const leaving:number[]=[];
  if(job && job.order.action!=="load"){
    for(const [i,lot] of slots.entries()){
      if(lot?.target===site.id && (job.order.action==="unloadAll" ||
        (lot.source===job.order.target && lot.cargo===job.order.cargo))) leaving.push(i);
    }
    leaving.length=Math.min(leaving.length,Math.floor(progress*job.order.quantity));
  }
  const cancel=()=>{lock.current=false;setJob(null);setProgress(0);};
  useEffect(()=>{
    if(!job) return;
    if(!running || job.revision!==g.revision || busy){
      cancel(); setInterrupted(true); return;
    }
    const timer=window.setInterval(()=>{
      const fraction=Math.min(1,(Date.now()-job.start)/job.duration);
      setProgress(fraction);
      if(fraction>=1 && lock.current){
        cancel();
        job.submit();
      }
    },80);
    return ()=>window.clearInterval(timer);
  },[job,running,g.revision,busy]);
  function start(order:TransferOrder){
    if(!allowed || lock.current || !order.quantity) return;
    setInterrupted(false);
    const submit=()=>{
      send(order);
      pick(""); setCount(1); setPortions({});
    };
    if(!seconds){submit();return;}
    lock.current=true;
    setJob({order,start:Date.now(),duration:seconds*1000*order.quantity,revision:g.revision,submit});
  }
  return <div className="fd">
    {!!address && showTrain && <div className="yard-mode">
      <button type="button" aria-pressed={yard} disabled={!!job || busy} onClick={()=>setBulk(false)}>{t("yard")}</button>
      <button type="button" aria-pressed={!yard} disabled={!!job || busy} onClick={()=>setBulk(true)}>{t("bulk")}</button>
    </div>}
    {yard && <FreightYard game={g} town={town} address={address} engine={engine} block={block}
      tracks={tracks} disabled={busy || !!job} start={start}/>}
    {!!address && !yard && <section className="fd-train">
      <div className="fd-line"><strong><IconTrain size={19}/> {engine?.name || t("loco")} · #{address} · {block}</strong>
        <span>{slots.length-free} / {slots.length}　·　{t("freeWagons")} {free}</span></div>
      {showTrain && <CityTrain game={g} engine={engine} address={address} leaving={leaving} preview={planned} staged={Math.floor(progress*qty)}/>}
      {planned && <div className="fd-note">{t("preview")} · {qty} × {t(planned.cargo)} → {chosen?.to.site.name}</div>}
      {!showTrain && g.loads.filter(l=>l.loco===address).map((l,i)=><div key={i}>{l.quantity} × {t(l.cargo)} → {g.cities.find(c=>c.site.id===l.target)?.site.name}</div>)}
    </section>}
    {job && <div className="fd-work" role="status">
      <div className="fd-line"><b>{t(job.order.action)} · {Math.floor(progress*job.order.quantity)} / {job.order.quantity}</b>
      <span>{clock(Math.ceil((1-progress)*job.duration/1000))}</span>
      <button type="button" onClick={cancel}>{t("cancel")}</button></div>
      <progress max={1} value={progress}/>
    </div>}
    {interrupted && <p role="alert">{t("stockChanged")}</p>}
    <fieldset disabled={busy || !!job}>
      {!yard && <div className="fd-columns">
        <div>
          <section>
            <h3><IconBuildingWarehouse/>{t("stock")}</h3>
            {site.terminal ? <p>{t("terminalHint")}</p> : cargos.map(c=>{
              const n=town.stock[c],due=town.deadlines[c],onWay=incoming(g,town,c);
              if(n===undefined) return null;
              return <div className="fd-stock" key={c}>
                <div className="fd-line"><b>{cargoLabel(c,c===site.product?"out":"in")}</b>
                  {!!onWay && <small>{t("inbound")} +{onWay}</small>}
                  {due!==undefined && <em>{clock(Math.max(0,due-g.seconds))}</em>}<span>{n}/{site.capacity}</span></div>
                <div className="fd-units">{Array.from({length:site.capacity},(_,i)=>
                  <i key={i} className={i<n ? due!==undefined?"urgent":"filled":""}/>)}</div>
              </div>;
            })}
            <small>{t("freightTracks")} · {tracks(site.freightTracks)}</small>
          </section>
          {!!address && <section>
            <h3><IconArrowDownLeft/>{t("unload")}</h3>
            {!lots.length && <small>{t("noCargo")}</small>}
            {lots.map((l,i)=>{
              const key=l.source+"-"+l.cargo+"-"+i;
              const n=Math.min(portions[key]??l.quantity,l.quantity);
              return <div className="fd-lot" key={key}>
                <b>{l.quantity} × {cargoLabel(l.cargo,"in")} {g.cities.find(c=>c.site.id===l.source)?.site.name}</b>
                <div className="fd-line">
                  <Stepper value={n} max={l.quantity} set={v=>setPortions({...portions,[key]:v})}/>
                  <button type="button" disabled={!allowed} onClick={()=>start({action:"unload",site:site.id,loco:address,target:l.source,cargo:l.cargo,quantity:n})}>
                    {t("unload")} · +{money(n*l.rate)}</button>
                </div>
              </div>;
            })}
            {!!total && <button type="button" className="fd-primary" disabled={!allowed}
              onClick={()=>start({action:"unloadAll",site:site.id,loco:address,quantity:total})}>
              {t("unloadAll")} · +{money(lots.reduce((sum,l)=>sum+l.rate*l.quantity,0))}</button>}
          </section>}
        </div>
        <section>
          <h3><IconArrowUpRight/>{t("load")}</h3>
          {!rows.length ? <p>{t(site.product!=="terminal" && town.stock[site.product]===0?"emptyStock":"noOffers")}</p> :
          <>
            {!site.terminal && site.product!=="terminal" && <div className="fd-pool">
              <b>{t(site.product)} · {t("sharedStock")} · {town.stock[site.product]} {t("wagons")}</b>
              {rows.length>1 && <small>{t("sharedHint")}</small>}
            </div>}
            {rows.map(r=>{
              const id=r.cargo+"-"+r.to.site.id;
              return <button type="button" key={id} className="fd-offer" aria-pressed={chosen===r}
                onClick={()=>{pick(chosen===r?"":id);setCount(1);}}>
                <span className="fd-line"><b>{site.terminal?t(r.cargo)+" → ":""}{r.to.site.name}</b>
                {Number.isFinite(r.deadline) && <em><IconClock size={13}/> {clock(Math.max(0,r.deadline-g.seconds))}</em>}
                <b>{money(r.price)}/{t("wagons")}</b></span>
                <small>{t("freightTracks")} · {tracks(r.to.site.freightTracks)}</small>
                <small>{t(r.demand)} · {t("room")} · {r.to.site.terminal?"∞":r.room}　{t("inbound")} · {incoming(g,r.to,r.cargo)}</small>
              </button>;
            })}
            {!!address && (!free?<p>{t("capacityError")}</p>:!chosen?<p>{t("pickDestination")}</p>:
              <div className="fd-confirm">
                <div className="fd-line"><Stepper value={qty} max={max} set={setCount}/><b>{money(qty*chosen.price)}</b></div>
                <button type="button" className="fd-primary" disabled={!allowed || !qty}
                  onClick={()=>start({action:"load",site:site.id,loco:address,target:chosen.to.site.id,cargo:chosen.cargo,quantity:qty})}>
                  {t("load")} · {qty} × {t(chosen.cargo)} → {chosen.to.site.name}</button>
              </div>)}
          </>}
        </section>
      </div>}
      {!!address && <div className="fd-speed">
        <label><IconClock size={16}/> {t("duration")}
          <select value={speed} onChange={e=>setSpeed(e.currentTarget.value)}>
            <option value="0">{t("instant")}</option>
            {[2,5].map(n=><option key={n} value={n}>{n} {t("perWagon")}</option>)}
            <option value="custom">{t("customTime")}</option>
          </select>
        </label>
        {speed==="custom" && <label><input type="number" min={1} max={60} value={custom}
          onChange={e=>setCustom(Math.min(60,Math.max(1,Math.floor(Number(e.target.value)||1))))}/>{t("perWagon")}</label>}
      </div>}
    </fieldset>
  </div>;
}
