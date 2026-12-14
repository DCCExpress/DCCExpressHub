import { useState } from "react";
import { IconArrowDownLeft, IconArrowUpRight, IconGasStation, IconPackage, IconPlant2, IconTrain } from "@tabler/icons-react";
import { cargos, cityText as t, offers, wagonPlan, yardOrder, returnOrder, type Cargo, type Game, type Town, type TransferOrder } from "@domain/cityEconomy";
import type { Loco } from "@domain/types";
import CityTrain from "./CityTrain";
import "./freightYard.css";

type Props={game:Game; town:Town; address:number; engine:Loco|undefined; block:string;
  disabled:boolean; start:(order:TransferOrder)=>void; tracks:(ids:number[])=>string};
const icons={Food:IconPlant2,Goods:IconPackage,Fuel:IconGasStation};
function Crate({cargo}:{cargo:Cargo}){
  const Icon=icons[cargo];
  return <span aria-hidden="true" className={"yard-crate yc-"+cargo}><Icon size={20}/></span>;
}

export default function FreightYard({game,town,address,engine,block,disabled,start,tracks}:Props){
  const site=town.site;
  const {slots}=wagonPlan(game,address);
  const rows=offers(game).filter(r=>r.from===town);
  const manifest=game.cities.flatMap(({site:dest})=>cargos.flatMap(cargo=>{
    const count=slots.filter(l=>l?.target===dest.id && l.cargo===cargo).length;
    return count ? [count+" × "+t(cargo)+" → "+dest.name] : [];
  }));
  const [route,setRoute]=useState("");
  const chosen=rows.find(r=>r.cargo+"-"+r.to.site.id===route);
  const [warning,warn]=useState("");
  const free=slots.filter(s=>!s).length;
  const enabled=!disabled && game.status==="running";
  const hasReturns=slots.some(l=>l?.source===site.id);
  const product=site.terminal?chosen?.cargo:site.product==="terminal"?undefined:site.product;
  const supply=product ? site.terminal ? Math.min(free,chosen?.max??0) : town.stock[product]??0 : 0;
  const targets=cargos.filter(c=>site.terminal ? slots.some(l=>l?.target===site.id && l.cargo===c) :
    c!==site.product && town.stock[c]!==undefined);
  function submit(order:TransferOrder|null){
    if(!enabled) return;
    warn(order ? "" : t("yardWrong"));
    if(order) start(order);
  }
  function loadCrate(){
    if(!free || !chosen) return warn(t(free?"pickDestination":"capacityError"));
    submit(yardOrder(game,town,address,null,chosen.cargo,chosen.to.site.id));
  }
  function unloadWagon(wagon:number){
    const lot=slots[wagon-1];
    if(!lot) return;
    submit(lot.source===site.id ? returnOrder(game,town,address,wagon)
      : yardOrder(game,town,address,wagon,lot.cargo,null));
  }
  return <div className="yard">
    <section className="fd-train">
      <div className="fd-line"><strong><IconTrain size={19}/>{engine?.name || t("loco")} · #{address} · {block}</strong>
        <span>{slots.length-free} / {slots.length}　·　{t("freeWagons")} {free}</span></div>
      <CityTrain game={game} engine={engine} address={address} yard={{site:site.id,enabled,onTap:unloadWagon}}/>
      {!!manifest.length && <div className="fd-note">{t("onTrainNow")} · {manifest.join("　·　")}</div>}
    </section>
    <section className="yard-bay">
      <h3><IconArrowDownLeft/>{t("dropYard")} · {site.name}</h3>
      {!targets.length && <small>{t("noCargo")}</small>}
      {targets.map(c=>{
        const stock=town.stock[c]??0;
        const size=site.terminal ? slots.filter(l=>l?.target===site.id&&l.cargo===c).length : site.capacity;
        return <div className="yard-row" key={c}>
          <div><b>{t(c)}</b><small>{site.terminal?"∞":stock+" / "+size}</small></div>
          <div className="yard-boxes">{Array.from({length:size},(_,i)=>{
            return <span key={i} aria-hidden="true" className={i<stock?"yard-stored":"yard-empty"}>
              {i<stock ? <Crate cargo={c}/> : null}
            </span>;
          })}</div>
        </div>;
      })}
    </section>
    <section className="yard-bay" >
      <div className="fd-line"><h3><IconArrowUpRight/>{t("pickupYard")}</h3>
        <select aria-label={t("destination")} value={chosen?route:""} disabled={disabled || !rows.length}
          onChange={e=>{warn("");setRoute(e.target.value);}}>
          <option value="">{t(rows.length?"pickDestination":"noOffers")}</option>
          {rows.map(r=><option key={r.cargo+"-"+r.to.site.id} value={r.cargo+"-"+r.to.site.id}>
            {site.terminal?t(r.cargo)+" → ":""}{r.to.site.name} · {r.to.site.terminal?"∞":r.room} {t("roomShort")} · {t(r.demand)} · {r.price} Ft/{t("wagons")}
          </option>)}
        </select>
      </div>
      {chosen && <div className="yard-demand">
        <b data-demand={chosen.demand}>{t(chosen.demand)}</b>
        <span>{t("room")} · {chosen.to.site.terminal?"∞":chosen.room}</span>
        <strong>{t("canLoadNow")} · {Math.min(free,chosen.max)} {t("wagons")}</strong>
      </div>}
      {product && <div className="yard-row">
        <div><b>{t(product)}</b><small>{site.terminal?"∞":supply+" / "+site.capacity}</small></div>
        <div className="yard-boxes">{Array.from({length:supply},(_,i)=>
          <button type="button" key={i} data-yard={"p"+i} onClick={loadCrate}
            className={chosen&&free?"yard-source":""} disabled={!enabled}
            aria-label={t("load")+" · "+t(product)+" "+(i+1)}><Crate cargo={product}/></button>)}</div>
      </div>}
      {chosen && <small>{t("freightTracks")} · {tracks(chosen.to.site.freightTracks)}</small>}
      {rows.length>1 && <small style={{display:"block"}}>{t("splitTip")}</small>}
      {hasReturns && <small className="yard-return-tip">{t("returnTip")}</small>}
    </section>
    <small role="status">{warning || (!enabled ? t(game.status==="running"?"transfer":"startFirst") : t("yardTip"))}</small>
  </div>;
}
