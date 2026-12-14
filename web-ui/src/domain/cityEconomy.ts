import i18next from "i18next";

export const profiles = [
  { id: "agricultureCity", product: "Food", color: "#216556", icon: "farm" },
  { id: "industrialCity", product: "Goods", color: "#315b92", icon: "goodsFactory" },
  { id: "energyCity", product: "Fuel", color: "#925323", icon: "oilField" },
  { id: "externalTerminal", product: "terminal", color: "#584586", icon: "warehouse" },
] as const;
export const cargos = ["Food", "Goods", "Fuel"] as const;
export type Cargo = typeof cargos[number];
export function cargoLabel(cargo: Cargo, direction: "out" | "in" | "both") {
  const arrow = direction === "out" ? "→" : direction === "in" ? "←" : "↔";
  return cityText(cargo) + "\u00a0" + arrow;
}

export const rate = { Food: 500, Goods: 600, Fuel: 700 };
export type CitySite = {
  id: number; name: string; product: Cargo | "terminal"; size: number; capacity: number;
  terminal: boolean; external: boolean; freightTracks: number[];
};
export type Town = { site: CitySite; stock: Partial<Record<Cargo, number>>;
  deadlines: Partial<Record<Cargo, number>>; satisfaction: number };
export type BlockTransfer = { blockId: number; address: number };

// Keep the most urgent offer first within each group and its group first in the list.
export function groupOffers<T extends { from: Town; cargo: Cargo }>(offers: T[]) {
  const groups = new Map<string, T[]>();
  for (const offer of offers) {
    const key = offer.from.site.id + "-" + offer.cargo;
    const group = groups.get(key);
    if (group) group.push(offer);
    else groups.set(key, [offer]);
  }
  return [...groups.values()];
}

export function transferSites(cities: Town[], blockId: number) {
  return cities.filter(({site}) => site.freightTracks.includes(blockId));
}

export type Lot = { loco: number; source: number; target: number; cargo: Cargo; quantity: number; rate: number; wagons?:number[] };

export function chooseTransferSite(sites: Town[], loads: Lot[], address: number, selected: number | null) {
  return sites.find(town => town.site.id === selected)
    ?? sites.find(town => loads.some(lot => lot.loco === address && lot.target === town.site.id))
    ?? sites[0];
}

export type Player = {id:number; name:string; color:string};
export type FreightScore = {player:number; loco:number; revenue:number; delivered:number};
export type PlayerCommand =
  | {action:"savePlayer";player:number;name:string;color:string}
  | {action:"assignPlayer";player:number;loco:number}
  | {action:"removePlayer";player:number};
export type Game = {
  players?:Player[];
  assignments?:Record<number,number>;
  scores?:FreightScore[];
  revision: number; status: "running" | "stopped" | "paused"; seconds: number; speed: number;
  cities: Town[]; loads: Lot[]; capacities: Record<number, number>;
  revenue: number; lost: number; delivered: number; imported: number; exported: number;
  log: { time: number; kind: string; city: string; cargo: Cargo; quantity: number; value: number; loco?:number; player?:number }[];
};
export type CitySnapshot = { instance: string; sequence: number; game: Game; error?: string };

// HTTP and WebSocket responses may arrive in either order.
export function latestCitySnapshot(current:CitySnapshot|undefined, next:CitySnapshot) {
  return current && current.instance===next.instance && current.sequence>=next.sequence ? current : next;
}

export function scoreTotal(scores:FreightScore[]) {
  return scores.reduce((sum,s)=>({revenue:sum.revenue+s.revenue,delivered:sum.delivered+s.delivered}),
    {revenue:0,delivered:0});
}

export function standings(game:Game) {
  const rows=(game.players??[]).map(player=>({
    ...player,...scoreTotal((game.scores??[]).filter(s=>s.player===player.id)),
    locos:Object.entries(game.assignments??{}).filter(([,id])=>id===player.id).map(([a])=>Number(a)),
    rank:0
  })).sort((a,b)=>b.revenue-a.revenue || b.delivered-a.delivered || a.id-b.id);
  rows.forEach((row,i)=>{
    const prev=rows[i-1];
    row.rank=prev && prev.revenue===row.revenue && prev.delivered===row.delivered ? prev.rank : i+1;
  });
  return rows;
}

export const incoming = (g: Game, town: Town, c: Cargo) => g.loads.reduce((sum,l)=>sum+(l.target===town.site.id && l.cargo===c ? l.quantity : 0),0);

export function destinationDemand(to:Town,room:number) {
  if(to.site.terminal) return "terminal";
  const supplied=to.site.capacity-room;
  if(supplied*10 < to.site.capacity*3) return "urgent";
  return supplied*2 < to.site.capacity ? "highDemand" : "normalDemand";
}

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
      rows.push({from,to,cargo,room,max,price,deadline,priority,demand:destinationDemand(to,room)});
    }
  }
  return rows.sort((a,b)=>a.deadline-b.deadline || b.priority-a.priority);
}

export type TransferOrder = { action:"load"|"unload"|"unloadAll"|"returnCargo"; loco:number; site:number; target?:number; cargo?:Cargo; quantity:number; wagon?:number };

export function canUnloadLot(game: Game, lot: Lot, blocks: readonly {id:number; locoAddress:number}[],
  speed: number | undefined, trackPower: boolean | undefined) {
  if (game.status !== "running" || (speed === undefined ? trackPower !== false : speed !== 0)) return false;
  const town = game.cities.find(c => c.site.id === lot.target);
  if (!town || !blocks.some(b => b.locoAddress === lot.loco && town.site.freightTracks.includes(b.id))) return false;
  const stock = town.stock[lot.cargo];
  return town.site.terminal || (stock !== undefined && lot.cargo !== town.site.product &&
    stock + lot.quantity <= town.site.capacity);
}

export function wagonPlan(game: Game, address: number) {
  const slots: (Lot | null)[] = Array(game.capacities[address] ?? 4).fill(null);
  let value = 0;
  for (const lot of game.loads) {
    if (lot.loco !== address) continue;
    value += lot.quantity * lot.rate;
    for (let n = 0; n < lot.quantity; n++) {
      const index=lot.wagons?.[n];
      const slot=index===undefined ? slots.indexOf(null) : index-1;
      if(slot>=0 && slot<slots.length) slots[slot]=lot;
    }
  }
  return { slots, value };
}

export const cityDisplayKeys = ["cityArt","cityStocks","cityMood","cityInbound","cityMotion","cityZoom"] as const;

export function returnOrder(game:Game,town:Town,address:number,wagon:number):TransferOrder|null {
  const lot=wagonPlan(game,address).slots[wagon-1];
  if(game.status!=="running" || !lot || lot.source!==town.site.id) return null;
  return {action:"returnCargo",site:lot.source,target:lot.target,loco:address,wagon,cargo:lot.cargo,quantity:1};
}

export function yardOrder(game:Game, town:Town, address:number, wagon:number|null, cargo:Cargo,
  destination:number | null):TransferOrder | null {
  if(game.status!=="running" || !address) return null;
  const {slots}=wagonPlan(game,address);
  if(wagon===null && destination!==null) wagon=slots.indexOf(null)+1;
  if(!wagon || !Number.isInteger(wagon)) return null;
  const lot=slots[wagon-1];
  if(lot===undefined) return null;
  const site=town.site.id;
  if(destination===null){
    if(!lot || lot.target!==site || lot.cargo!==cargo) return null;
    if(!town.site.terminal && (town.stock[cargo]??town.site.capacity)>=town.site.capacity) return null;
    return {action:"unload",site,loco:address,wagon,cargo,target:lot.source,quantity:1};
  }
  if(lot || !offers(game).some(r=>r.from.site.id===site && r.to.site.id===destination && r.cargo===cargo)) return null;
  return {action:"load",site,loco:address,wagon,cargo,target:destination,quantity:1};
}
export type CityDisplay = Record<typeof cityDisplayKeys[number], boolean>;

// Shared by the editor, canvas and operation panel, including labels drawn outside React.
const labels: Record<string, [string,string,string]> = {
  liveStock: ["Élő készlet","Live stock","Live-Bestand"],
  syncStock: ["Készlet frissítése…","Updating stock…","Bestand wird aktualisiert…"],
  sharedYard: ["A helyszín összes vágánya ugyanazt a készletet használja.","All tracks at this site share one stock.","Alle Gleise dieses Standorts teilen sich einen Bestand."],
  race: ["Verseny","Race","Rennen"],
  ranking: ["Élő ranglista","Live standings","Rangliste"],
  player: ["Játékos","Player","Spieler"],
  addPlayer: ["Új játékos","Add player","Spieler hinzufügen"],
  playerName: ["Játékos neve","Player name","Spielername"],
  playerColor: ["Játékos színe","Player color","Spielerfarbe"],
  playerNameError: ["Adj meg egy 1–32 karakteres nevet.","Enter a name of 1–32 characters.","Gib einen Namen mit 1–32 Zeichen ein."],
  duplicatePlayer: ["Ez a név már foglalt.","Name already taken.","Name bereits vergeben."],
  unassigned: ["Nincs játékos","Unassigned","Nicht zugewiesen"],
  assign: ["Mozdonyok kiosztása","Assign locomotives","Loks zuweisen"],
  editPlayer: ["Szerkesztés","Edit","Bearbeiten"],
  removePlayer: ["Játékos törlése","Remove player","Spieler entfernen"],
  playerInUse: ["Csak mozdony és eredmény nélküli játékos törölhető.","Only players without locomotives or scores can be removed.","Nur Spieler ohne Loks und Punkte können entfernt werden."],
  loadedDriver: ["Játékosváltáshoz előbb ürítsd ki a vonatot.","Empty the train before changing players.","Vor dem Spielerwechsel den Zug entladen."],
  raceRules: ["A lerakott áru díja számít. Azonos bevételnél a több kézbesített vagon dönt. A külső fuvarok elmaradt bevétele közös.",
    "Delivered freight earns points in Ft. More delivered wagons break revenue ties. Missed revenue is shared.",
    "Es zählt der Erlös bei Ablieferung. Bei Gleichstand entscheiden mehr gelieferte Wagen. Entgangene Einnahmen gelten für alle."],
  sharedOnly: ["Játékoshoz nem rendelt bevétel","Revenue without a player","Einnahmen ohne Spieler"],
  trainTotal: ["Mozdony összesen","Locomotive total","Lok gesamt"],
  setupRace: ["Adj hozzá egy játékost, majd rendelj hozzá egy vagy több mozdonyt.","Add a player, then assign one or more locomotives.","Füge einen Spieler hinzu und weise ihm eine oder mehrere Loks zu."],
  oldServer: ["A versenyhez frissítsd a Hub szerverét.","Update the Hub server to enable racing.","Aktualisiere den Hub für das Rennen."],
  returnCargo: ["Visszavétel","Return to stock","Zurück ins Lager"],
  returnTip: ["A sárgával jelölt vagonra koppintva visszateszed az árut a feladó raktárába. Fuvardíj nem jár.","Tap a yellow-marked wagon to return cargo to the sender without payment.","Tippe auf einen gelb markierten Wagen, um die Fracht ohne Erlös zurückzugeben."],
  sourceFull: ["A feladó raktára megtelt. Az áru a vagonban maradt.","Origin warehouse full. Cargo stayed on board.","Lager am Ausgangsort voll. Die Fracht bleibt im Wagen."],
  yard: ["Rakodóplacc","Freight yard","Ladeplatz"],
  bulk: ["Tömeges rakodás","Bulk transfer","Sammelumschlag"],
  dropYard: ["Lerakóplacc","Unloading bay","Entladeplatz"],
  pickupYard: ["Felrakóplacc","Loading bay","Beladeplatz"],
  yardTip: ["Lerakáshoz koppints a zölddel jelölt vagonra. Felrakáshoz válassz célt, majd koppints egy ládára. Az áru az első szabad helyre kerül.",
    "Tap a green-marked wagon to unload. To load, choose a destination and tap a crate. Cargo goes to the first free slot.",
    "Tippe zum Entladen auf einen grün markierten Wagen. Wähle zum Beladen ein Ziel und tippe auf eine Kiste. Die Fracht kommt auf den ersten freien Platz."],
  yardWrong: ["Ez a hely nem fogadja a kiválasztott árut.","This slot cannot accept that cargo.","Dieses Feld nimmt die gewählte Fracht nicht an."],
  destination: ["Célállomás","Destination","Ziel"],
  unloadAll: ["Mind lerakása","Unload all","Alle entladen"],
  maximum: ["Maximum","Max","Maximum"],
  preview: ["Tervezett rakomány","Planned cargo","Geplante Ladung"],
  perWagon: ["mp/vagon","s/wagon","s/Wagen"],
  instant: ["Azonnal","Instant","Sofort"],
  duration: ["Rakodási idő","Transfer time","Umschlagzeit"],
  room: ["Szabad hely a célban","Space at destination","Freie Plätze am Ziel"],
  freeWagons: ["Szabad vagon","Free wagons","Freie Wagen"],
  highDemand: ["Nagy igény","High demand","Hoher Bedarf"],
  normalDemand: ["Normál igény","Normal demand","Normaler Bedarf"],
  roomShort: ["hely","spaces","Plätze"],
  canLoadNow: ["Most vihetsz","Load now","Jetzt ladbar"],
  splitTip: ["Megosztáshoz rakj fel néhány ládát, majd válts célt. A már felrakott áru célja megmarad.","Load some crates, then switch destinations. Loaded crates keep their destination.","Lade einige Kisten und wechsle dann das Ziel. Geladene Kisten behalten ihr Ziel."],
  onTrainNow: ["Ezen a vonaton","On this train","Auf diesem Zug"],
  pickDestination: ["Válassz célállomást a felrakáshoz.","Choose a destination to load.","Wähle ein Ziel zum Beladen."],
  stockChanged: ["A rakodás megszakadt. Ellenőrizd az aktuális állapotot.","Transfer cancelled. Check current state.","Umschlag abgebrochen. Prüfe den aktuellen Stand."],
  customTime: ["Egyéni","Custom","Eigene Zeit"],
  cityView: ["Élő városok","Live cities","Lebendige Städte"],
  wagonView: ["Vagonok megjelenítése","Show wagons","Wagen anzeigen"],
  expected: ["Várható bevétel","Expected revenue","Erwartete Einnahmen"],
  emptySlot: ["Üres","Empty","Leer"],
  cityArt: ["Városgrafika","City illustration","Stadtgrafik"],
  cityStocks: ["Készletjelzők","Stock indicators","Bestandsanzeigen"],
  cityMood: ["Elégedettség kijelzése","Show satisfaction","Zufriedenheit anzeigen"],
  cityInbound: ["Úton lévő rakomány","Inbound freight","Eingehende Fracht"],
  cityMotion: ["Animációk","Animations","Animationen"],
  cityZoom: ["Automatikus részletesség","Automatic detail","Automatischer Detailgrad"],
  help: ["Játéksúgó","Game guide","Spielanleitung"],
  economy: ["Városi gazdaság","City economy","Stadtwirtschaft"],
  agricultureCity: ["Agrárváros","Agricultural city","Agrarstadt"],
  industrialCity: ["Iparváros","Industrial city","Industriestadt"],
  energyCity: ["Energiaváros","Energy city","Energiestadt"],
  externalTerminal: ["Külső terminál","External terminal","Außenterminal"],
  Food: ["Élelmiszer","Food","Lebensmittel"], Goods: ["Iparcikk","Goods","Waren"], Fuel: ["Üzemanyag","Fuel","Kraftstoff"],
  terminal: ["Külpiac","World market","Weltmarkt"],
  profile: ["Városprofil","City profile","Stadtprofil"], citySize: ["Településméret","City size","Stadtgröße"],
  small: ["Kicsi","Small","Klein"], medium: ["Közepes","Medium","Mittel"], large: ["Nagy","Large","Groß"],
  external: ["Külső fuvarozók engedélyezése","Allow external carriers","Externe Speditionen zulassen"],
  production: ["Termelés","Production","Produktion"], needs: ["Szükséglet","Demand","Bedarf"],
  freightTracks: ["Tehervágányok","Freight tracks","Gütergleise"],
  cities: ["Városok","Cities","Städte"], freight: ["Fuvarok","Freight","Fracht"], trains: ["Vonatok","Trains","Züge"], stats: ["Statisztika","Statistics","Statistik"],
  start: ["Indítás","Start","Start"], pause: ["Szünet","Pause","Pause"], stop: ["Leállítás","Stop","Stopp"], reset: ["Újrakezdés","Reset","Neustart"],
  running: ["Fut","Running","Aktiv"], stopped: ["Leállítva","Stopped","Gestoppt"], paused: ["Szünetel","Paused","Pausiert"],
  revenue: ["Bevétel","Revenue","Einnahmen"], lost: ["Elmaradt bevétel","Lost revenue","Entgangene Einnahmen"],
  share: ["Vasúti részesedés","Rail share","Bahnanteil"], satisfaction: ["Elégedettség","Satisfaction","Zufriedenheit"],
  delivered: ["Vasúti fuvar","Rail freight","Bahnfracht"], import: ["Külső import","Outside import","Externer Import"],
  export: ["Külső export","Outside export","Externer Export"], delivery: ["Kézbesítve","Delivered","Geliefert"],
  wagons: ["vagon","wagons","Wagen"], load: ["Felrakás","Load","Beladen"], unload: ["Lerakás","Unload","Entladen"],
  stock: ["Készletek","Stocks","Bestände"], inbound: ["Úton","In transit","Unterwegs"], capacity: ["Kapacitás","Capacity","Kapazität"],
  loco: ["Mozdony","Locomotive","Lok"], amount: ["Vagonok","Wagons","Wagen"], save: ["Mentés","Save","Speichern"],
  open: ["Rakodás","Transfer","Umschlag"], available: ["Elérhető","Available","Verfügbar"],
  return: ["Visszfuvar","Return load","Rückfracht"], log: ["Eseménynapló","Event log","Ereignisse"],
  cancel: ["Mégse","Cancel","Abbrechen"], noData: ["Még nincs forgalom.","No traffic yet.","Noch kein Verkehr."],
  ready: ["Ellátva","Supplied","Versorgt"], urgent: ["Sürgős","Urgent","Dringend"],
  clock: ["Játékidő","Game time","Spielzeit"], speed: ["Játéksebesség","Game speed","Spieltempo"],
  empty: ["Üres szerelvény","Empty train","Leerzug"], noCargo: ["Nincs ide címzett rakomány.","No freight for this stop.","Keine Fracht für dieses Ziel."],
  noOffers: ["Most nincs szabad fuvar.","No freight available now.","Zurzeit keine Fracht verfügbar."],
  sharedStock: ["Közös készlet", "Shared stock", "Gemeinsamer Vorrat"],
  sharedHint: ["A célok ugyanabból a készletből választhatók. Ha az utolsó vagont felrakod, a többi ajánlat is eltűnik.", "These destinations share one stock. Loading the last wagon removes the other offers too.", "Alle Ziele teilen sich diesen Vorrat. Wenn du den letzten Wagen belädst, verschwinden auch die anderen Angebote."],
  routeLimit: ["Erre a célra legfeljebb", "Route limit", "Für dieses Ziel höchstens"],
  emptyStock: ["Elfogyott a készlet. A következő termelés után nézd meg újra.", "Out of stock. Check again after the next production cycle.", "Vorrat aufgebraucht. Sieh nach der nächsten Produktion wieder nach."],
  transfer: ["Rakodás", "Load / unload", "Be- und Entladen"],
  noSite: ["Válaszd ki ezt a blokkot a város Tehervágányok mezőjében, majd mentsd a pályát.","Select this block under Freight tracks in city properties and save the layout.","Diesen Block in den Stadteigenschaften unter Gütergleise auswählen und den Gleisplan speichern."],
  departed: ["A mozdony már nincs ebben a blokkban.", "The locomotive is no longer in this block.", "Die Lok ist nicht mehr in diesem Block."],
  transferSite: ["Rakodóhely", "Transfer site", "Ladeort"],
  noTrain: ["Állj meg egy kijelölt tehervágányon.","Stop on a designated freight track.","Auf einem zugewiesenen Gütergleis anhalten."],
  saveLayout: ["Ez a város még nincs a szerver mentett pályáján. Mentsd a pályát, majd frissíts.","This city is missing from the saved server layout. Save the layout and refresh.","Diese Stadt fehlt im gespeicherten Gleisplan. Plan speichern und aktualisieren."],
  cityDisabled: ["Kapcsold be a szimulációt a város tulajdonságainál, majd mentsd a pályát.","Enable simulation in city properties and save the layout.","Simulation in den Stadteigenschaften aktivieren und Plan speichern."],
  needSites: ["A mentett pályán két aktív helyszín kell. Adj hozzá két eltérő típusú várost vagy egy várost és egy terminált.","Save two active sites. Use two different city types or a city and a terminal.","Zwei aktive Standorte speichern. Zwei verschiedene Stadttypen oder eine Stadt und ein Terminal verwenden."],
  needProfiles: ["Minden helyszín azonos típusú. Adj hozzá más típusú várost vagy egy városhoz terminált, majd ments.","All sites have the same type. Add a different city type or pair a city with a terminal and save.","Alle Standorte sind gleich. Anderen Stadttyp oder Stadt mit Terminal wählen und speichern."],
  needRoute: ["Két eltérő típusú helyszínhez rendelj legalább egy-egy egyedi nevű tehervágányt, majd ments.","Assign at least one uniquely named freight track to each of two different site types and save.","Zwei Standorten unterschiedlichen Typs je mindestens ein eindeutig benanntes Gütergleis zuweisen und speichern."],
  setup: ["Helyezz el két eltérő várost vagy egy várost és egy terminált. Rendelj hozzájuk tehervágányokat, majd mentsd a pályát.","Place two different cities or one city and a terminal. Assign freight tracks and save the layout.","Zwei verschiedene Städte oder eine Stadt und ein Terminal platzieren. Gütergleise zuweisen und Plan speichern."],
  hint: ["Minden kijelölt tehervágányon fel- és lerakodhatsz.","Load and unload on any assigned freight track.","Auf jedem zugewiesenen Gütergleis kannst du be- und entladen."],
  terminalHint: ["Mindhárom árut fogadja és kiadja. A vasúti fuvardíj 70%-át fizeti.","Trades all three goods at 70% of the rail rate.","Handelt alle drei Waren für 70 % des Frachttarifs."],
  rules: ["Kritikus készletnél 3 játékperc után külső fuvarozó érkezik. A piros összeg kiesett bevétel, nem levonás.","At critical stock an outside carrier arrives after 3 game minutes. Red amounts are missed earnings, not charges.","Bei kritischem Bestand übernimmt nach 3 Spielminuten eine Spedition. Rot zeigt entgangene Einnahmen, keine Abbuchung."],
  confirm: ["Minden játékos készlete, rakománya és statisztikája alaphelyzetbe kerül.","Reset stocks, cargo and statistics for all players?","Bestände, Ladungen und Statistik für alle zurücksetzen?"],
  stale: ["A készlet megváltozott. Ellenőrizd újra.","Stock changed. Check again.","Bestand geändert. Bitte erneut prüfen."],
  storage: ["Mentési vagy betöltési hiba.","Could not save or load.","Speichern oder Laden fehlgeschlagen."],
  wrongBlock: ["A vonat nincs a megfelelő blokkon.","Train is on the wrong block.","Zug im falschen Block."],
  stopTrain: ["A rakodáshoz igazoltan álló mozdony kell.","Confirm the locomotive has stopped before transfer.","Zum Umschlag muss die Lok nachweislich stehen."],
  capacityError: ["Nincs elég szabad vagon.","Insufficient free wagons.","Zu wenige freie Wagen."],
  startFirst: ["Indítsd el a gazdaságot.","Start the economy first.","Zuerst die Simulation starten."],
  invalid: ["Érvénytelen művelet.","Invalid action.","Ungültige Aktion."],
  offline: ["A gazdasági szerver nem érhető el.","Economy server unavailable.","Wirtschaftsserver nicht erreichbar."],
  refresh: ["Frissítés","Refresh","Aktualisieren"], legacy: ["Korábbi ipar","Legacy industry","Bisherige Industrie"],
  routeTip: ["A rakományt a megadott célállomáson adhatod le. A mennyiség a szabad vagonokhoz igazodik.","Deliver to the named destination. Quantities are capped by free wagons.","Am angegebenen Ziel entladen. Die Menge ist auf freie Wagen begrenzt."],
  carrierTip: ["A külső fuvarozó 3 játékperc után lép be. A felrakott árut 6 játékpercig beszámítjuk.","Outside carriers step in after 3 game minutes. Freight in transit counts for 6 game minutes.","Speditionen übernehmen nach 3 Spielminuten. Ladungen werden 6 Spielminuten angerechnet."],
  noBlocks: ["Hiányzó tehervágány","Missing freight track","Gütergleis fehlt"],
  next: ["Külső fuvar","External carrier","Spedition"],
  local: ["Helyi ellátás","Local supply","Lokale Versorgung"],
};
export function cityText(key: string) {
  const language = i18next.language?.split("-")[0];
  return labels[key]?.[language === "hu" ? 0 : language === "de" ? 2 : 1] ?? key;
}
