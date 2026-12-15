import {GameLoco} from "./loco/GameLocoSelect";
import { useState } from "react";
import { IconPencil, IconTrophy, IconUserPlus } from "@tabler/icons-react";
import { cityText as t, standings, scoreTotal, type Game, type Player, type PlayerCommand } from "@domain/cityEconomy";
import type { Loco } from "@domain/types";
import "./cityRace.css";

const colors=["#2585df","#e58b22","#1caf89","#995fdc","#d84e71","#52a8bc","#c18e4e","#85af37"];
const money=(n:number)=>n.toLocaleString("hu-HU")+" Ft";
type Actions={game:Game;busy:boolean;send:(cmd:PlayerCommand)=>Promise<boolean>};

export function DriverName({player}:{player:Player|undefined}){
  return <span className="cr-driver"><i style={{background:player?.color??"#8794a2"}}/>{player?.name??t("unassigned")}</span>;
}

export function TrainScore({game,address}:{game:Game;address:number}){
  const total=scoreTotal((game.scores??[]).filter(s=>s.loco===address));
  const owner=game.players?.find(p=>p.id===game.assignments?.[address]);
  return <div className="cr-train">
    <DriverName player={owner}/>
    <div>{t("trainTotal")} · <b>{money(total.revenue)}</b> · {total.delivered} {t("wagons")}</div>
  </div>;
}

function PlayerEditor({game,busy,send,initial,close}:Actions & {initial:Player;close:()=>void}){
  const [name,setName]=useState(initial.name);
  const [color,setColor]=useState(initial.color);
  const inUse=Object.values(game.assignments??{}).includes(initial.id) || game.scores?.some(s=>s.player===initial.id);
  return <form className="cr-editor" onSubmit={async e=>{
    e.preventDefault();
    if(name.trim() && await send({action:"savePlayer",player:initial.id,name:name.trim(),color})) close();
  }}>
    <label>{t("playerName")}<input autoFocus maxLength={32} required value={name} onChange={e=>setName(e.target.value)}/></label>
    <div className="cr-colors" role="group" aria-label={t("playerColor")}>
      {colors.map(c=><button type="button" key={c} aria-label={t("playerColor")+" "+c}
        aria-pressed={c===color} style={{background:c}} onClick={()=>setColor(c)}>{c===color?"✓":""}</button>)}
    </div>
    <div className="cr-row">
      <button type="button" disabled={busy} onClick={close}>{t("cancel")}</button>
      <button className="cr-action" type="submit" disabled={busy || !name.trim()}>{t("save")}</button>
    </div>
    {initial.id>0 && (inUse ? <small>{t("playerInUse")}</small> :
      <button type="button" disabled={busy} onClick={async()=>{
        if(await send({action:"removePlayer",player:initial.id})) close();
      }}>{t("removePlayer")}</button>)}
  </form>;
}

export default function CityRace({game,busy,send,locos,addresses}:Actions & {locos:Loco[];addresses:number[]}){
  const [edit,setEdit]=useState<Player|null>(null);
  if(!game.players) return <p>{t("oldServer")}</p>;
  const players=game.players;
  const ranking=standings(game);
  const ids=[...new Set([...addresses,...locos.map(l=>l.address)])].filter(a=>a>0&&a<=10239).sort((a,b)=>a-b);
  const name=(a:number)=>(locos.find(l=>l.address===a)?.name || t("loco"))+" #"+a;
  const shared=game.revenue-ranking.reduce((sum,row)=>sum+row.revenue,0);
  const nextColor=colors.find(c=>!players.some(p=>p.color===c))??colors[players.length%colors.length]!;
  return <div className="cr-race">
    <div className="cr-row"><strong><IconTrophy size={18}/>{t("ranking")}</strong>
      {!edit && <button className="cr-action" type="button" onClick={()=>setEdit({id:0,name:"",color:nextColor})}>
        <IconUserPlus size={16}/>{t("addPlayer")}</button>}</div>
    {edit && <PlayerEditor key={edit.id} game={game} busy={busy} send={send} initial={edit} close={()=>setEdit(null)}/>}
    {!players.length && <small>{t("setupRace")}</small>}
    {ranking.map(row=><div key={row.id} className="cr-standing" style={{borderInlineStartColor:row.color}}>
      <div className="cr-row">
        <strong><span>#{row.rank}</span><DriverName player={row}/></strong>
        <button type="button" disabled={!!edit || busy} aria-label={t("editPlayer")+" "+row.name} onClick={()=>setEdit(row)}>
          <IconPencil size={15}/></button>
      </div>
      <div className="cr-row"><b>{money(row.revenue)}</b><span>{row.delivered} {t("wagons")}</span></div>
      <progress value={row.revenue} max={ranking[0]?.revenue || 1} style={{accentColor:row.color}}/>
      <small>{row.locos.map(name).join(" · ") || "—"}</small>
    </div>)}
    <small>{t("raceRules")}</small>
    <div className="cr-row"><span>{t("lost")}</span><b>{money(game.lost)}</b></div>
    {shared>0 && <div className="cr-row"><span>{t("sharedOnly")}</span><b>{money(shared)}</b></div>}
    {!!players.length && <>
      <strong>{t("assign")}</strong>
      {!ids.length && <small>{t("noTrain")}</small>}
      {ids.map(a=>{
        const current=game.assignments?.[a]??0;
        const locked=!!current && game.loads.some(l=>l.loco===a);
        return <label className="cr-assignment" key={a}>
          <GameLoco locos={locos} address={a}/>
          <select value={current} disabled={busy||locked} onChange={e=>void send({action:"assignPlayer",loco:a,player:Number(e.target.value)})}>
            <option value="0">{t("unassigned")}</option>
            {players.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
          </select>
          {locked && <small>{t("loadedDriver")}</small>}
        </label>;
      })}
    </>}
  </div>;
}
