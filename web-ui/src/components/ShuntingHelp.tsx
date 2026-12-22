import {useState} from "react";
import {ActionIcon,Button,ScrollArea,Tooltip} from "@mantine/core";
import {IconHelpCircle,IconTrain,IconArrowRight,IconRefresh} from "@tabler/icons-react";
import {useTranslation} from "react-i18next";
import {exampleRound} from "@domain/shuntingExample";
import {capacities} from "@domain/shunting";
import {Wagons} from "./PuzzleWagons";
import AppModal from "./common/AppModal";
import "./shuntingHelp.css";

const frames=exampleRound();

export default function ShuntingHelp(){
  const [opened,open]=useState(false);
  const [step,setStep]=useState(0);
  const {i18n}=useTranslation();
  const lang=i18n.language?.split("-")[0];
  const t=(hu:string,en:string,de:string)=>lang==="hu"?hu:lang==="de"?de:en;
  const title=t("Tolatási kirakós · Súgó","Shunting puzzle · Help","Rangierpuzzle · Hilfe");
  const {p,block}=frames[step]!;
  const steps=[
    [t("Vedd fel a D és E kocsit","Pick up D and E","D und E ankuppeln"),
      t("A mozdony az A2-n áll. A terepasztalon kapcsold hozzá a két kocsit, majd igazold a panelen egyetlen gombnyomással.","The loco is stopped at A2. Physically couple both wagons, then confirm with one tap.","Die Lok steht auf A2. Kupple beide Wagen auf der Anlage an und bestätige mit einem Tastendruck."),
      t("Felkapcsolás · 2","Couple · 2","Ankuppeln · 2")],
    [t("Húzd ki a szerelvényt","Pull out the train","Zug ausziehen"),
      t("Az A2 üres. D és E a mozdonyon van. Vezess a K kihúzóvágányra. A Hub követi a mozdonyt, így a játékban ehhez nem kell gombot nyomnod.","A2 is empty. D and E are coupled. Drive onto headshunt K. The Hub tracks this move without a tap in the game.","A2 ist leer. D und E sind angekuppelt. Fahre auf das Ausziehgleis K. Der Hub erkennt die Fahrt ohne Tastendruck im Spiel."),
      t("Példa · K-ra érkezés","Demo · Arrive at K","Demo · Ankunft auf K")],
    [t("Tolass be az A1-re","Shunt into A1","Nach A1 rangieren"),
      t("A kihúzás egy tolatásnak számít. Az A1-en három kocsi áll, még kettő elfér. Állítsd be az útvonalat, majd állj meg az A1-en.","The pull-out counts once. Three wagons occupy A1, leaving room for two. Set the route and stop at A1.","Die Ausziehfahrt zählt einmal. Drei Wagen stehen auf A1, zwei passen noch hinein. Stelle die Fahrstraße und halte auf A1."),
      t("Példa · A1-re érkezés","Demo · Arrive at A1","Demo · Ankunft auf A1")],
    [t("Hagyd ott mindkét kocsit","Leave both wagons","Beide Wagen abstellen"),
      t("A terepasztalon akaszd le a két kocsit, majd válaszd a 2-t. A D és E ebben a sorrendben kerül az A, B és C elé.","Uncouple both wagons on the layout, then choose 2. D and E go in front of A, B and C in that order.","Kupple beide Wagen auf der Anlage ab und wähle 2. D und E stehen in dieser Reihenfolge vor A, B und C."),
      t("Leakasztás · 2","Uncouple · 2","Abkuppeln · 2")],
    [t("Megvan a cél!","Target reached!","Ziel erreicht!"),
      t("Az A1 sorrendje D E A B C. A mozdonyon nincs kocsi, a stopper megállt. Az A3-on semmit sem kellett átrendezned.","A1 reads D E A B C. The loco has no wagons and the timer stops. A3 stayed untouched.","Auf A1 steht D E A B C. Die Lok ist allein, die Uhr stoppt. A3 blieb unverändert."),
      t("Példa újra","Replay example","Beispiel wiederholen")]
  ];
  const [heading,body,action]=steps[step]!;
  const rules=[
    [t("01 · A saját pályád","01 · Your layout","01 · Deine Anlage"),
      t("A Kirakós beállításaiban válassz mozdonyt és négy külön blokkot. A célvágányon 5, a másik kettőn 3–3 kocsi fér el. A kihúzón a mozdonynak és 3 kocsinak legyen hely. Az Oszlopok cseréje csak a nézetet módosítja.","Choose a loco and four different blocks in Puzzle settings. Allow 5 wagons on the target siding, 3 on each other siding and the loco plus 3 on the headshunt. Switching columns changes only the view.","Wähle eine Lok und vier verschiedene Blöcke. Das Zielgleis fasst 5 Wagen, die beiden anderen je 3. Auf das Ausziehgleis passen die Lok und 3 Wagen. Der Spaltentausch ändert nur die Ansicht.")],
    [t("02 · A valódi sorrend","02 · Actual wagon order","02 · Tatsächliche Reihenfolge"),
      t("A + és − gombokkal rögzíts 3–8 kocsit, a mozdonyon lévőket is beleértve. A vágányon az első betű a következő felvehető kocsi. Koppints a színre a módosításhoz. Az azonos színű kocsikat a betű különbözteti meg.","Use + and − to enter 3–8 wagons including any already coupled. The first letter on a siding is the next wagon to pick up. Tap a wagon to set its colour. Letters distinguish wagons of the same colour.","Erfasse mit + und − insgesamt 3–8 Wagen einschließlich angekuppelter Wagen. Der erste Buchstabe im Gleis ist der nächste aufzunehmende Wagen. Antippen ändert die Farbe. Die Buchstaben unterscheiden gleichfarbige Wagen.")],
    [t("03 · Mentés vagy indítás","03 · Save or start","03 · Speichern oder starten"),
      t("A Mentés ezen az eszközön tárolja az elrendezést. A megoldható feladat folytatható. Az Új cél és stopper indítása gomb a jelenlegi állásból sorsol célt. 3–5 kocsinál mindegyik, több kocsinál 5 kerül a célba.","Save stores the layout on this device. A playable round can continue. New target and start timer draws a goal from the actual layout. Use all wagons for 3–5, and five for larger sets.","Speichern sichert die Aufstellung auf diesem Gerät. Eine lösbare Runde kann weiterlaufen. Neues Ziel und Stoppuhr starten nutzt die aktuelle Aufstellung. Bei 3–5 Wagen gehören alle ins Ziel, sonst fünf.")],
    [t("04 · Mi számít egy lépésnek?","04 · What counts?","04 · Was zählt?"),
      t("Minden igazolt felkapcsolás vagy leakasztás egy művelet, akár három kocsival is. Egy tárolóvágányról a kihúzóra érkezés egy tolatás, üres mozdonnyal is. A stopper a súgó olvasása közben is jár.","Each confirmed coupling or release counts once, even with three wagons. Each arrival on the headshunt from a siding counts once, even with the loco alone. The timer continues while help is open.","Jedes bestätigte An- oder Abkuppeln zählt einmal, auch mit drei Wagen. Jede Fahrt vom Abstellgleis zum Ausziehgleis zählt einmal, auch ohne Wagen. Die Uhr läuft während der Hilfe weiter.")]
  ];
  const faq=[
    [t("Miért nincsenek kapcsológombok?","Why are the controls missing?","Warum fehlen die Tasten?"),
      t("Ellenőrizd a Hub kapcsolatát és a vonatkövetést. A kiválasztott mozdonynak egyértelműen az egyik tárolóvágányon kell állnia, 0 sebességgel. A kihúzón nem lehet kapcsolást igazolni. A szürke számhoz nincs elég kocsi vagy szabad hely.","Check the Hub connection and tracking. The selected loco must be reported on exactly one siding at speed 0. No coupling is confirmed on the headshunt. A disabled number means too few wagons or free spaces.","Prüfe Verbindung und Zugverfolgung. Die gewählte Lok muss mit Geschwindigkeit 0 eindeutig auf einem Abstellgleis stehen. Auf dem Ausziehgleis gibt es keine Kupplungstasten. Grau bedeutet zu wenige Wagen oder freie Plätze.")],
    [t("Melyik kocsit akasztom le?","Which wagon comes off?","Welcher Wagen wird abgestellt?"),
      t("Ha a mozdonyon D és E látszik, a Leakasztás 1 az E-t teszi a vágányon álló sor elejére. A D a mozdonyon marad. A Hub a mozdonyt követi, a kocsik sorrendjét a te visszajelzéseidből számolja.","With D E on the loco, Uncouple 1 puts E at the front of the siding. D stays attached. The Hub tracks the loco and uses your confirmations to track wagons.","Bei D E an der Lok stellt Abkuppeln 1 den Wagen E an den Anfang des Gleises. D bleibt angekuppelt. Der Hub verfolgt die Lok und berechnet die Wagenfolge aus deinen Bestätigungen.")],
    [t("Eltér a képernyő a pályától?","Does the display differ from the layout?","Stimmt die Anzeige nicht mehr?"),
      t("A beállításokban javítsd a kocsik helyét és színét, majd ments. Ha a régi cél már nem érhető el, indíts új kört. A program nem rendezi át a valódi kocsikat.","Correct the positions and colours in settings and save. Start a new round if the previous goal is unreachable. The app does not rearrange real wagons.","Korrigiere Positionen und Farben in den Einstellungen und speichere. Ist das alte Ziel unerreichbar, starte eine neue Runde. Die App bewegt keine echten Wagen.")],
    [t("Hogyan fejezem be a játékot?","How do I finish?","Wie beende ich die Runde?"),
      t("A helyes sorrend és az üres mozdony automatikusan lezárja a kört. A Játék befejezése gombbal előbb is leállíthatod a számlálókat. A mozdonyt külön állítsd meg! Az Új cél ebből az állásból megtartja az összes kocsit és nullázza a számlálókat.","The correct order and an empty loco finish the round automatically. End game stops the counters early. Stop the locomotive separately! New goal from here keeps wagon positions and resets the counters.","Die richtige Reihenfolge und eine Lok ohne Wagen beenden die Runde automatisch. Spiel beenden stoppt die Zähler vorzeitig. Halte die Lok separat an! Neues Ziel ab hier behält alle Wagenpositionen und setzt die Zähler zurück.")]
  ];
  return <>
    <Tooltip label={title}><ActionIcon aria-label={title} variant="subtle" onClick={()=>{setStep(0);open(true);}}><IconHelpCircle size={21}/></ActionIcon></Tooltip>
    <AppModal opened={opened} onClose={()=>open(false)} title={title} centered draggable size="min(1100px, 96vw)" xOffset="2vw" yOffset="3dvh"
      styles={{
        inner:{overflow:"hidden"},
        content:{display:"flex",flexDirection:"column",height:"min(880px, 94dvh)",overflow:"hidden"},
        header:{flexShrink:0},
        body:{flex:"1 1 0",minHeight:0,overflow:"hidden",padding:0,paddingTop:0}
      }}>
      <ScrollArea h="100%" type="always" scrollbars="y" offsetScrollbars="y" scrollbarSize={10}
        styles={{viewport:{overscrollBehavior:"contain"}}}>
      <div className="sh-help" style={{padding:"clamp(8px, 1.5vw, 18px)"}}>
        <p>{i18n.t("shuntingStore.help")}</p>
        <section className="sh-demo">
          <div className="sh-board">
            <div className="sh-line sh-target"><b>{t("Cél","Goal","Ziel")} A1</b><Wagons items={p.target} size={5}/></div>
            {p.rows.map((row,i)=><div className="sh-line" key={i} data-active={block===i+1}>
              <b>A{i+1} {block===i+1 && <IconTrain size={17}/>}</b>
              <Wagons items={row} size={capacities[i]!}/>
            </div>)}
            <div className="sh-line" data-active={block===4}><b>K {block===4 && <IconTrain size={17}/>}</b>
              <span>{t("Kihúzóvágány","Headshunt","Ausziehgleis")}</span></div>
            <div className="sh-line sh-engine"><b><IconTrain size={20}/> #12</b><Wagons items={p.train} size={3}/></div>
            <div className="sh-tally"><span>{t("Tolatások","Pull-outs","Ausziehfahrten")} <b>{p.pulls}</b></span>
              <span>{t("Kapcsolások","Couplings","Kupplungen")} <b>{p.moves}</b></span></div>
          </div>
          <div className="sh-step">
            <small>{t("PRÓBAKÖR","PRACTICE","PROBERUNDE")}　{step+1} / {steps.length}</small>
            <progress value={step+1} max={steps.length}/>
            <div aria-live="polite"><h2>{heading}</h2><p>{body}</p></div>
            <div className="sh-buttons">
              <Button variant="default" disabled={!step} onClick={()=>setStep(step-1)}>{t("Vissza","Back","Zurück")}</Button>
              <Button color="teal" rightSection={step===4?<IconRefresh size={16}/>:<IconArrowRight size={16}/>} onClick={()=>setStep((step+1)%steps.length)}>{action}</Button>
            </div>
            <small>{t("Csak bemutató. A saját játékod és a terepasztal állása nem változik.","Demo only. Your game and layout stay untouched.","Nur eine Demo. Spielstand und Anlage bleiben unverändert.")}</small>
          </div>
        </section>
        <div className="sh-guide">{rules.map(([name,info])=><article key={name}><h3>{name}</h3><p>{info}</p></article>)}</div>
        {faq.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </div>
      </ScrollArea>
    </AppModal>
  </>;
}
