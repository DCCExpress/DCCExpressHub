import { useState } from "react";
import { cityText as t, wagonPlan, type Cargo, type Game, type Lot } from "@domain/cityEconomy";
import type { Loco } from "@domain/types";
import LocoImage from "./loco/LocoImage";

function Wagon({cargo}: {cargo?: Cargo | undefined}) {
  return <svg viewBox="0 0 84 44" aria-hidden="true">
    <g stroke="#17283c" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M0 33h84M5 30h74v5H5z" fill="#556880"/>
      {[14,24,60,70].map(x=><g key={x}>
        <circle cx={x} cy="38" r="4.6" fill="#24374a"/>
        <circle cx={x} cy="38" r="2" fill="#c6d6dc" stroke="none"/>
      </g>)}
      {!cargo && <path d="M7 29V17h4v8h62v-8h4v12z" fill="#9faebd"/>}
      {cargo==="Goods" && <>
        <path d="M7 30V8l4-3h62l4 3v22z" fill="#4886d4"/>
        <path d="M9 10h66M15 12v15m7-15v15m40-15v15m7-15v15" stroke="#255489"/>
        <path d="M29 11h26v18H29z" fill="#3266ac"/>
        <path d="M32 13l20 14m0-14L32 27" stroke="#a3d8ff"/>
      </>}
      {cargo==="Food" && <>
        <rect x="7" y="6" width="70" height="24" rx="3" fill="#ecf8f2"/>
        <path d="M8 21h68v6H8z" fill="#13a28c" stroke="none"/>
        <path d="M14 10h11m-11 4h11m-11 4h11M33 8v21m18-21v21"/>
        <path d="M61 10v10m-5-7 10 5m0-5-10 5" stroke="#087e75"/>
      </>}
      {cargo==="Fuel" && <>
        <path d="M35 10V3h14v7M16 28v3m52-3v3" fill="#ffa445"/>
        <rect x="6" y="8" width="72" height="21" rx="10" fill="#ed873a"/>
        <path d="M15 13h54" stroke="#ffcd82" strokeWidth="3" strokeLinecap="round"/>
        <path d="M23 8v21M61 8v21M42 12l6 7-6 7-6-7z" fill="#ffefae"/>
      </>}
    </g>
  </svg>;
}

export default function CityTrain({game,address,engine,preview,leaving=[],staged=0,yard}: {
  yard?:{site:number; enabled:boolean; onTap:(wagon:number)=>void};
  game:Game;address:number;engine:Loco|undefined;preview?:Lot|undefined;leaving?:number[];staged?:number
}) {
  const {slots,value}=wagonPlan(game,address);
  const free=slots.flatMap((lot,i)=>lot ? [] : [i]);
  const planned=(i:number)=>preview && free.slice(0,preview.quantity).includes(i) ? preview : null;
  const [picked,setPicked]=useState<number|null>(null);
  const label=(index:number)=>{
    const lot=slots[index] ?? planned(index);
    const target=lot && game.cities.find(c=>c.site.id===lot.target);
    return "#"+(index+1)+" · "+(planned(index)?t("preview")+" · ":"")+(lot ? t(lot.cargo)+" → "+(target?.site.name || "#"+lot.target) : t("emptySlot"));
  };
  return <div className="ce-consist">
    <div className="ce-rail">
      <div className="ce-engine"><LocoImage locoId={engine?.id ?? ""} locoAddress={address}
        image={engine?.image} name={engine?.name} width={72} height={36}/></div>
      {slots.map((lot,i)=>{
        const action=yard && lot ? lot.target===yard.site ? t("unload") : lot.source===yard.site ? t("returnCargo") : null : null;
        const title=action ? action+" · "+label(i) : label(i);
        return <button type="button" key={i} data-wagon={i+1} title={title} aria-label={title}
          disabled={!!yard && (!yard.enabled || !action)}
          className={action ? lot?.source===yard?.site ? "yard-return" : "yard-source" : ""}
          aria-pressed={yard?undefined:picked===i}
          onClick={()=>yard ? yard.onTap(i+1) : setPicked(picked===i ? null : i)}>
        <div className={planned(i)?(free.indexOf(i)<staged?"ce-planned ce-staged":"ce-planned"):leaving.includes(i)?"ce-leaving":""}>
          <Wagon key={lot?.cargo ?? "empty"} cargo={lot?.cargo ?? planned(i)?.cargo}/>
        </div>
        <span>{i+1}{planned(i)?" +":""}</span>
      </button>;})}
    </div>
    {picked!==null && picked<slots.length && <div>{label(picked)}</div>}
    {value>0 && <div>{t("expected")} · <strong>{value.toLocaleString("hu-HU")} Ft</strong></div>}
  </div>;
}
