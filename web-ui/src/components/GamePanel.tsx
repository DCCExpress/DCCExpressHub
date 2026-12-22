import {Wagons,ink,wagonLetter} from "./PuzzleWagons";
import ShuntingHelp from "./ShuntingHelp";
import type {SelectedGame} from "@domain/gameSelection";
import GameLocoSelect, {GameLoco} from "./loco/GameLocoSelect";
import {useEffect,useState,useRef} from "react";
import {ActionIcon,Button,Group,Stack,Text,ScrollArea,NativeSelect,Alert} from "@mantine/core";
import {IconHelpCircle} from "@tabler/icons-react";
import {useShuntingWorkspace} from "./useShuntingWorkspace";
import {IconCalendarTime,IconBuildingCommunity,IconTrain,IconChevronRight,IconApps,IconArrowsExchange} from "@tabler/icons-react";
import i18next from "i18next";
import {cityText} from "@domain/cityEconomy";
import {ended,finishRound,countPull,capacities,defaultColors,saveSetup,startRound,elapsed,shunt,solved,type Puzzle} from "@domain/shunting";
import type {Loco} from "@domain/types";
import type {LayoutView} from "../models/editor/core/LayoutView";
import {BlockElement} from "../models/editor/elements/BlockElement";
import {wsClient} from "../services/wsClient";
import AppModal from "./common/AppModal";
import "./gamePanel.css";

const tr=(hu:string,en:string,de:string)=>({hu,de}[i18next.language?.split("-")[0]??""]??en);
export const gamesTitle=()=>tr("Játékok","Games","Spiele");
const puzzleTitle=()=>tr("Tolatási kirakós","Shunting puzzle","Rangierpuzzle");
type Props={layout:LayoutView;locos:Loco[]};
export function GamePicker({open,close,choose}:{open:boolean;close:()=>void;choose:(id:SelectedGame)=>void}){
  return <AppModal opened={open} onClose={close} title={gamesTitle()} centered draggable size="md">
    <Stack gap="sm">
      <button className="game-card" onClick={()=>choose("city")}>
        <IconBuildingCommunity size={32}/><span><b>{cityText("economy")}</b>
        <small>{tr("Szállíts árut a városok között és versenyezz a bevételért.","Deliver cargo between cities and compete for revenue.","Liefere Waren und wetteifere um Einnahmen.")}</small></span><IconChevronRight/>
      </button>
      <button className="game-card" onClick={()=>choose("yard")}>
        <IconTrain size={32}/><span><b>{puzzleTitle()}</b>
        <small>{tr("3 vágány, 3–8 kocsi. Állítsd össze a megadott szerelvényt!","3 sidings, 3–8 wagons. Build the target train.","3 Gleise, 3–8 Wagen. Bilde den vorgegebenen Zug.")}</small></span><IconChevronRight/>
      </button>
      <button className="game-card game-timetable" onClick={()=>choose("timetable")}>
        <IconCalendarTime size={32}/><span><b>{i18next.t("ui.timetable")}</b>
        <small>{tr("Kezeld a menetrendet, a játékórát és az automatikus indulásokat.","Manage the timetable, fast clock and automatic departures.","Fahrplan, Modellzeit und automatische Abfahrten verwalten.")}</small></span><IconChevronRight/>
      </button>
    </Stack>
  </AppModal>;
}

function position(blocks:BlockElement[],address:number){
  const found=blocks.filter(b=>b.locoAddress===address);
  return found.length===1 ? found[0]!.id : 0;
}

// Keep listening while the sidebar is collapsed or showing another control tab.
export function useShunting(layout:LayoutView,active:boolean){
  const workspace=useShuntingWorkspace(active);
  const {p,setPuzzle,status}=workspace;
  const previous=useRef(0);
  const observe=useRef<(blocks:BlockElement[])=>void>(()=>{});
  const loco=p?.loco, tracks=p?.tracks.join(",");
  useEffect(()=>{
    if(!active || !loco || (status!=="ready" && status!=="saving")) return;
    previous.current=wsClient.isConnected()?position(layout.getAllElements().filter((e):e is BlockElement=>e instanceof BlockElement),loco):0;
    observe.current=blocks=>{
      const current=position(blocks,loco);
      const last=previous.current;
      previous.current=current;
      if(last && current && last!==current) setPuzzle(old=>old && countPull(old,last,current));
    };
    const off=wsClient.subscribeStatus(status=>{if(status!=="connected") previous.current=0;});
    return ()=>{off();observe.current=()=>{};};
  },[active,layout,loco,tracks,setPuzzle,status==="ready" || status==="saving"]);
  return {...workspace,observe};
}
type PuzzleState=ReturnType<typeof useShunting>;

function TimetableHelp(){
  const [opened,setOpened]=useState(false);
  const title=i18next.t("ui.timetable")+" · "+tr("Súgó","Help","Hilfe");
  return <>
    <ActionIcon title={title} aria-label={title} variant="subtle" onClick={()=>setOpened(true)}>
      <IconHelpCircle size={21}/>
    </ActionIcon>
    <AppModal opened={opened} onClose={()=>setOpened(false)} title={title} centered draggable size="min(880px, 96vw)">
      <ScrollArea.Autosize mah="70dvh" type="auto" offsetScrollbars>
        <Stack gap="sm">
          <Text fw={700}>{i18next.t("ui.editTimetable")}</Text>
          <Text>{tr(
            "PC-n adj meg egy indulási időt, majd rendelj a sorhoz legalább egy szkriptet vagy Movementet. Mentsd a menetrendet. Tablet módban a szerkesztés le van tiltva.",
            "On a PC, set a departure time, assign at least one script or Movement to the row and save the timetable. Editing is disabled in tablet mode.",
            "Lege am PC eine Abfahrtszeit fest, ordne der Zeile mindestens ein Skript oder Movement zu und speichere den Fahrplan. Im Tablet-Modus ist die Bearbeitung deaktiviert."
          )}</Text>
          <Text fw={700}>{i18next.t("ui.timetableStart")}</Text>
          <Text>{tr(
            "A 08:15 a FastClock szerinti időpont. A +00:02:00 az indítástól számított két valós percet jelent. A FastClock gyorsítása vagy szüneteltetése ezt a késleltetést nem módosítja.",
            "08:15 uses FastClock time. +00:02:00 means two real minutes after starting the timetable. Speeding up or pausing FastClock leaves this delay unchanged.",
            "08:15 bezieht sich auf die FastClock. +00:02:00 bedeutet zwei echte Minuten nach dem Fahrplanstart. Das Beschleunigen oder Anhalten der FastClock ändert diese Verzögerung nicht."
          )}</Text>
          <Text>{tr(
            "Próbához ugorj az első indulás elé. Indítsd el a menetrendet, és ellenőrizd, hogy jár-e a FastClock. Ha a Start szürke, ellenőrizd a Hub kapcsolatát, az óra állapotát és hogy van-e betöltött menetrendi sor.",
            "For a test, jump to just before the first departure. Start the timetable and check that FastClock is advancing. If Start is unavailable, check the Hub connection, clock status and that at least one row has loaded.",
            "Springe zum Test kurz vor die erste Abfahrt. Starte den Fahrplan und prüfe, ob die FastClock läuft. Ist Start ausgegraut, prüfe die Hub-Verbindung, den Uhrstatus und ob mindestens eine Zeile geladen ist."
          )}</Text>
          <Text fw={700}>{i18next.t("ui.timetableStop")}</Text>
          <Text>{tr(
            "A Hub játék- vagy lapváltás után is indít járatokat. A Befejezés minden játékosnál leállítja az új menetrendi indításokat. A már futó szkripteket, mozgásokat és az órát külön ellenőrizd.",
            "The Hub continues scheduling departures when you switch games or tabs. Finish stops new departures for all players. Check active scripts, movements and the clock separately.",
            "Der Hub plant auch nach einem Spiel- oder Tabwechsel weitere Abfahrten. Beenden stoppt neue Abfahrten für alle Spieler. Prüfe laufende Skripte, Fahrten und die Uhr separat."
          )}</Text>
        </Stack>
      </ScrollArea.Autosize>
    </AppModal>
  </>;
}

export function GamePanel({layout,locos,game,pick,host,puzzle,children}:Props & {children:React.ReactNode;puzzle:PuzzleState;game:SelectedGame;pick:()=>void;host:(el:HTMLDivElement|null)=>void}){
  return <Stack gap={8} h="100%" style={{minHeight:0}}>
    <Group justify="space-between" wrap="nowrap" style={{flexShrink:0}}>
      <Text fw={700} size="sm">{game==="yard"?puzzleTitle():game==="timetable"?i18next.t("ui.timetable"):gamesTitle()}</Text>
      {game==="yard" && <ShuntingHelp/>}
      {game==="timetable" && <TimetableHelp/>}
      <Button variant="light" size="xs" leftSection={<IconApps size={16}/>} onClick={pick}>
        {tr("Játékválasztó","Choose game","Spiel wählen")}
      </Button>
    </Group>
    {/* Keep the scheduler configured when the player switches games. */}
    <div hidden={game!=="timetable"} style={{flex:1,minHeight:0}}>{children}</div>
    {game!=="timetable" && <ScrollArea style={{flex:1,minHeight:0}} type="auto" scrollbarSize={9}>
      {game==="yard"?<>
        {puzzle.status==="loading" ? <Text>{i18next.t("shuntingStore.loading")}</Text> :
          puzzle.status==="ready" || puzzle.status==="saving" ? <>
            {puzzle.status==="saving" && <Text size="xs">{i18next.t("shuntingStore.saving")}</Text>}
            {!puzzle.p && puzzle.legacy && <Button variant="light" mb="sm" onClick={()=>puzzle.setPuzzle(puzzle.legacy!)}>
              {i18next.t("shuntingStore.import")}
            </Button>}
            <Shunting layout={layout} locos={locos} puzzle={puzzle}/>
          </> : <Stack>
            <Text c="orange" role="alert">{i18next.t("shuntingStore."+puzzle.status)}</Text>
            <Button onClick={puzzle.retry}>{i18next.t(puzzle.status==="conflict"?"shuntingStore.reload":"shuntingStore.retry")}</Button>
          </Stack>}
      </>:<div ref={host}/>}
    </ScrollArea>}
  </Stack>;
}

function Stopwatch({p}:{p:Puzzle}){
  const [,tick]=useState(0);
  useEffect(()=>{
    if(p.startedAt===undefined || p.finishedAt!==undefined) return;
    const timer=window.setInterval(()=>tick(v=>v+1),500);
    return ()=>window.clearInterval(timer);
  },[p.startedAt,p.finishedAt]);
  const t=elapsed(p);
  return <div className="puzzle-clock">{tr("Idő","Time","Zeit")} <strong>{p.startedAt===undefined?"—":[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(n=>String(n).padStart(2,"0")).join(":")}</strong></div>;
}

function Shunting({layout,locos,puzzle}:Props & {puzzle:PuzzleState}){
  const {p,setPuzzle}=puzzle;
  const [confirmFinish,setConfirmFinish]=useState(false);
  const [setup,setSetup]=useState(false);
  const [draft,setDraft]=useState<number[][]>([[],[],[],[]]);
  const count=draft.flat().length;
  function changeCount(i:number,delta:number){
    const row=draft[i]!;
    const used=draft.flat();
    const free=defaultColors.map((_,j)=>j+1).find(n=>!used.includes(n));
    if(delta>0 && !free) return;
    setDraft(draft.map((r,j)=>i!==j?r:delta<0?row.slice(0,-1):[...row,free!]));
  }
  const [palette,setPalette]=useState(defaultColors);
  function openSettings(){
    setDraft(p?[...p.rows,p.train]:[[],[],[],[]]);
    setPalette(p?.colors??defaultColors);
    setLoco(p?.loco??0);
    setTracks(p?.tracks??[0,0,0,0]);
    setSetup(true);
  }
  const [loco,setLoco]=useState(p?.loco??0);
  const [tracks,setTracks]=useState(p?.tracks??[0,0,0,0]);
  const [,refresh]=useState(0);
  useEffect(()=>{
    const update=()=>refresh(n=>n+1);
    const off=[wsClient.on("blockStateChanged",update),wsClient.on("locoState",update),wsClient.subscribeStatus(update)];
    return ()=>off.forEach(fn=>fn());
  },[]);
  const blocks=layout.getAllElements().filter((e):e is BlockElement=>e instanceof BlockElement);
  const name=(id:number)=>blocks.find(b=>b.id===id)?.name||"#"+id;
  const labels=[tr("Célvágány","Target siding","Zielgleis")+" · 5",tr("Második vágány","Second siding","Gleis 2")+" · 3",tr("Harmadik vágány","Third siding","Gleis 3")+" · 3",tr("Kihúzóvágány","Headshunt","Ausziehgleis")+" · 3"];
  const valid=(address:number,ids:number[])=>address>0 && locos.some(l=>l.address===address) &&
    new Set(ids).size===4 && ids.every(id=>id>0 && blocks.some(b=>b.id===id));
  const settingsLabel=tr("Kirakós beállításai","Puzzle settings","Puzzle einstellen");
  const {swapped,toggleColumns}=puzzle;
  const renderTrack=(i:number)=>{
        const label=labels[i]!;
        const row=draft[i]!,limit=capacities[i]??3;
        const title=i===3?tr("A mozdonyon","On the loco","An der Lok"):label;
        return <div className="puzzle-row" key={i}>
          <NativeSelect label={label} value={tracks[i]} onChange={e=>setTracks(tracks.map((v,j)=>j===i?Number(e.target.value):v))}
            data={[{value:"0",label:"—"},...blocks.map(b=>({value:String(b.id),label:name(b.id),disabled:tracks.includes(b.id)&&tracks[i]!==b.id}))]}/>
          <Group mt={5} gap={6} wrap="nowrap">
            <Button px="sm" h="var(--puzzle-control)" variant="light" aria-label={title+" −"} disabled={!row.length} onClick={()=>changeCount(i,-1)}>−</Button>
            <Text size="sm" fw={600} flex={1}>{i===3?title+" · ":""}{row.length} / {limit}</Text>
            <Button px="sm" h="var(--puzzle-control)" variant="light" aria-label={title+" +"} disabled={row.length>=limit||count>=8} onClick={()=>changeCount(i,1)}>+</Button>
          </Group>
          {row.length>0 && <div className="puzzle-palette">
            {row.map(id=><label key={id} style={{background:palette[id-1],color:ink(palette[id-1]!)}}>
              {wagonLetter(id)}
              <input type="color" aria-label={tr("Vagon színe","Wagon colour","Wagenfarbe")+" "+wagonLetter(id)} value={palette[id-1]}
                onChange={e=>{const value=e.currentTarget.value;setPalette(old=>old.map((c,j)=>id===j+1?value:c));}}/>
            </label>)}
          </div>}
        </div>;
  };
  const settings=<AppModal opened={setup} onClose={()=>setSetup(false)} title={settingsLabel} centered draggable size="min(840px, 96vw)" yOffset="2dvh"
    styles={{content:{display:"flex",flexDirection:"column",overflow:"hidden"},header:{flexShrink:0},body:{overflowY:"auto",minHeight:0,overscrollBehavior:"contain"}}}>
    <Stack gap={8}>
      <Group justify="space-between" gap={6}>
        <Text size="sm" fw={600}>{tr("Vagonok (3–8)","Wagons (3–8)","Wagen (3–8)")} · {count}　{tr("Cél hossza","Target length","Ziellänge")} · {Math.min(count,5)}</Text>
        <Button size="xs" variant="light" leftSection={<IconArrowsExchange size={18}/>}
          aria-pressed={swapped} onClick={toggleColumns}>
          {tr("Oszlopok cseréje","Switch views","Spalten tauschen")}
        </Button>
      </Group>
      <div className="puzzle-settings-grid">
        <Stack gap={10} key="headshunt" style={{order:swapped?1:0,minWidth:0}}>
          <GameLocoSelect locos={locos} addresses={locos.map(l=>l.address)} value={loco?String(loco):null} onChange={v=>setLoco(Number(v))}/>
          {renderTrack(3)}
          <Text size="sm">{tr("Add meg, hol állnak most a kocsik. A szín beállításához koppints a kocsira.","Enter the current positions. Tap to change colour.","Aktuelle Positionen eintragen. Zum Einfärben antippen.")}</Text>
        </Stack>
        <Stack gap={8} key="sidings" style={{minWidth:0}}>
          {[0,1,2].map(renderTrack)}
        </Stack>
      </div>
      <div className="puzzle-settings-actions">
      <Button disabled={!valid(loco,tracks)||count<3} onClick={()=>{
        setPuzzle(startRound({loco,tracks,rows:draft.slice(0,3),train:draft[3]!,colors:palette,...(p?{target:p.target}:{})}));
        setSetup(false);
      }}>{tr("Új cél és stopper indítása","New target and start timer","Neues Ziel und Stoppuhr starten")}</Button>
      <Button variant="light" disabled={!valid(loco,tracks)||count<3} onClick={()=>{
        setPuzzle(old=>saveSetup(old,{loco,tracks,rows:draft.slice(0,3),train:draft[3]!,colors:palette}));
        setSetup(false);
      }}>{tr("Mentés","Save","Speichern")}</Button>
      </div>
    </Stack>
  </AppModal>;
  const configure=<Button onClick={openSettings} variant={p?"light":"filled"}>{settingsLabel}</Button>;
  if(!p) return <Stack>{settings}<Text size="sm">{tr("Válaszd ki a mozdonyt, a vágányokat és a saját vagonjaidat.","Choose your locomotive, tracks and wagons.","Wähle Lok, Gleise und Wagen.")}</Text>{configure}</Stack>;
  if(!p.target.length) return <Stack gap="xs">
    <Text size="sm">{tr("Elrendezés mentve. A játék indításakor új célt kapsz.","Layout saved. Start to draw a new target.","Aufstellung gespeichert. Beim Start wird ein neues Ziel ausgelost.")}</Text>
    <GameLoco locos={locos} address={p.loco}/>
    {[...p.rows,p.train].map((row,i)=><div className="puzzle-row" key={i}>
      <b>{i===3?tr("A mozdonyon","On the loco","An der Lok"):name(p.tracks[i]!)}</b>
      <Wagons colors={p.colors} items={row} size={capacities[i]??3}/>
    </div>)}
    <Button disabled={!valid(p.loco,p.tracks)} onClick={()=>setPuzzle(startRound(p))}>
      {tr("Új cél és stopper indítása","New target and start timer","Neues Ziel und Stoppuhr starten")}
    </Button>
    {configure}{settings}
  </Stack>;
  const current=()=>{
    const here=blocks.filter(b=>b.locoAddress===p.loco);
    return wsClient.isConnected() && valid(p.loco,p.tracks) && here.length===1 &&
      wsClient.getLatestLocoState(p.loco)?.speed===0 ? here[0]?.id : undefined;
  };
  const id=current(),win=solved(p),done=ended(p);
  const finishLabel=tr("Játék befejezése","End game","Spiel beenden");
  return <Stack gap={6} className="puzzle-play">
    <div className="puzzle-stats">
      <Stopwatch p={p}/>
      <div>{tr("Tolatások","Pull-outs","Ausziehfahrten")}<strong>{p.pulls??0}</strong></div>
      <div>{tr("Kapcsolások","Coupling actions","Kupplungsvorgänge")}<strong>{p.moves}</strong></div>
    </div>
    <div className="puzzle-goal"><b>{tr("Cél","Target","Ziel")} · {name(p.tracks[0]!)}</b><Wagons colors={p.colors} items={p.target} size={p.target.length}/></div>
    {p.rows.map((row,i)=><div className="puzzle-row" key={i} data-here={id===p.tracks[i]}>
      <b>{name(p.tracks[i]!)} · {row.length}/{capacities[i]}</b>
      <Wagons colors={p.colors} items={row} size={capacities[i]!}/>
    </div>)}
    <Group justify="space-between" gap={4}>
    <GameLoco locos={locos} address={p.loco}/>
    <Text fw={700} size="sm">{id ? name(id) : "—"}</Text>
    </Group>
    <div className="puzzle-row" data-here={id===p.tracks[3]}>
      <b>{tr("Kihúzó","Headshunt","Ausziehgleis")} · {name(p.tracks[3]!)} · {p.train.length}/3</b>
      <Wagons colors={p.colors} items={p.train} size={3}/>
    </div>
    {win?<Alert color="teal">{tr("Sikerült! A sorrend helyes.","Solved! Correct order.","Geschafft! Richtige Reihenfolge.")}</Alert>:
      done?<Text size="sm" fw={600}>{tr("A játék véget ért. Az elrendezést mentettük.","Game ended. Layout saved.","Spiel beendet. Aufstellung gespeichert.")}</Text>:
      !id || !p.tracks.slice(0,3).includes(id)?<Text size="sm">{tr("A kapcsoláshoz a Hubnak álló mozdonyt kell jeleznie a három tárolóvágány egyikén.","The Hub must report a stopped loco on one of the three sidings.","Der Hub muss eine stehende Lok auf einem der drei Gleise melden.")}</Text>:
      [true,false].map(take=><Group key={String(take)} gap={5}>
        <Text size="sm" flex={1}>{take?tr("Felkapcsolás","Couple","Ankuppeln"):tr("Leakasztás","Uncouple","Abkuppeln")}</Text>
        {[1,2,3].map(n=><Button key={n} variant="light" disabled={shunt(p,id,n,take)===p}
          onClick={()=>{if(current()===id)setPuzzle(shunt(p,id,n,take));}}>{n}</Button>)}
      </Group>)}
    {done && <Button color="teal" onClick={()=>setPuzzle(startRound(p))}>
      {tr("Új cél ebből az állásból","New goal from here","Neues Ziel ab hier")}
    </Button>}
    <details className="puzzle-hints">
      <summary>{tr("Játékszabályok","How to play","Spielregeln")}</summary>
    <Text size="xs">{tr("Állj meg a vágányon, majd igazold a ténylegesen kapcsolt kocsik számát.","Stop on a siding, then confirm the number actually coupled or released.","Halte im Gleis und bestätige die Anzahl der gekuppelten oder getrennten Wagen.")}</Text>
    <Text size="xs" c="dimmed">{tr("Egy tolatás, ha a mozdony egy tárolóvágányról a kihúzóvágányra ér.","One pull-out counts when the loco reaches the headshunt from a siding.","Eine Fahrt zählt, wenn die Lok vom Abstellgleis das Ausziehgleis erreicht.")}</Text>
    </details>
    <Group grow gap={6}>
      {configure}
      {!done && <Button variant="light" color="red" onClick={()=>setConfirmFinish(true)}>{finishLabel}</Button>}
    </Group>
    {settings}
    <AppModal opened={confirmFinish && !done} onClose={()=>setConfirmFinish(false)} title={finishLabel} centered draggable size="sm">
      <Stack gap="sm">
        <Text size="sm">{tr("Leállítod a stoppert és a számlálókat? A kocsik helyzete megmarad. A játék befejezése nem állítja meg a mozdonyt.","Stop the timer and counters? Wagon positions are saved. Ending the game does not stop the locomotive.","Uhr und Zähler anhalten? Die Wagenpositionen bleiben erhalten. Die Lok wird dadurch nicht angehalten.")}</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={()=>setConfirmFinish(false)}>{tr("Folytatás","Continue","Weiterspielen")}</Button>
          <Button color="red" onClick={()=>{
            setPuzzle(old=>old && finishRound(old));
            setConfirmFinish(false);
          }}>{finishLabel}</Button>
        </Group>
      </Stack>
    </AppModal>
  </Stack>;
}
