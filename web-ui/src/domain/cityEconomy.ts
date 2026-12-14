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
  terminal: boolean; external: boolean; loading: number[]; unloading: number[];
};
export type Town = { site: CitySite; stock: Partial<Record<Cargo, number>>;
  deadlines: Partial<Record<Cargo, number>>; satisfaction: number };
export type BlockTransfer = { blockId: number; address: number };

export function transferSites(cities: Town[], blockId: number) {
  return cities.filter(({site}) => site.loading.includes(blockId) || site.unloading.includes(blockId));
}

export type Lot = { loco: number; source: number; target: number; cargo: Cargo; quantity: number; rate: number };
export type Game = {
  revision: number; status: "running" | "stopped" | "paused"; seconds: number; speed: number;
  cities: Town[]; loads: Lot[]; capacities: Record<number, number>;
  revenue: number; lost: number; delivered: number; imported: number; exported: number;
  log: { time: number; kind: string; city: string; cargo: Cargo; quantity: number; value: number }[];
};
export type CitySnapshot = { instance: string; sequence: number; game: Game; error?: string };

// Shared by the editor, canvas and operation panel, including labels drawn outside React.
const labels: Record<string, [string,string,string]> = {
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
  loadBlocks: ["Felrakóvágányok","Loading tracks","Ladegleise"], unloadBlocks: ["Lerakóvágányok","Unloading tracks","Entladegleise"],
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
  transfer: ["Rakodás", "Load / unload", "Be- und Entladen"],
  noSite: ["Ehhez a blokkhoz nincs rakodóhely rendelve. A város tulajdonságainál válaszd ki a blokkot, majd mentsd a pályát.", "No transfer site here. Assign this block in city properties and save the layout.", "Kein Ladeort. Block in den Stadteigenschaften zuweisen und Plan speichern."],
  departed: ["A mozdony már nincs ebben a blokkban.", "The locomotive is no longer in this block.", "Die Lok ist nicht mehr in diesem Block."],
  transferSite: ["Rakodóhely", "Transfer site", "Ladeort"],
  noTrain: ["Állj meg a kijelölt rakodóvágányon.","Stop on a designated transfer track.","Am vorgesehenen Ladegleis anhalten."],
  saveLayout: ["Ez a város még nincs a szerver mentett pályáján. Mentsd a pályát, majd frissíts.","This city is missing from the saved server layout. Save the layout and refresh.","Diese Stadt fehlt im gespeicherten Gleisplan. Plan speichern und aktualisieren."],
  cityDisabled: ["Kapcsold be a szimulációt a város tulajdonságainál, majd mentsd a pályát.","Enable simulation in city properties and save the layout.","Simulation in den Stadteigenschaften aktivieren und Plan speichern."],
  needSites: ["A mentett pályán két aktív helyszín kell. Adj hozzá két eltérő típusú várost vagy egy várost és egy terminált.","Save two active sites. Use two different city types or a city and a terminal.","Zwei aktive Standorte speichern. Zwei verschiedene Stadttypen oder eine Stadt und ein Terminal verwenden."],
  needProfiles: ["Minden helyszín azonos típusú. Adj hozzá más típusú várost vagy egy városhoz terminált, majd ments.","All sites have the same type. Add a different city type or pair a city with a terminal and save.","Alle Standorte sind gleich. Anderen Stadttyp oder Stadt mit Terminal wählen und speichern."],
  needLoading: ["Nincs érvényes felrakodóblokk. Válassz egyedi nevű blokkot a feladónál, majd ments.","No valid loading block. Assign a uniquely named loading block at the origin and save.","Am Start einen eindeutig benannten Ladeblock zuweisen und speichern."],
  needUnloading: ["Nincs érvényes lerakodóblokk. Válassz egyedi nevű blokkot a célállomásnál, majd ments.","No valid unloading block. Assign a uniquely named unloading block at the destination and save.","Am Ziel einen eindeutig benannten Entladeblock zuweisen und speichern."],
  needRoute: ["Állíts be felrakodást az egyik helyszínen és lerakodást egy másik típusú helyszínen, majd ments.","Assign loading at one site and unloading at a different site type, then save.","Beladung am Start und Entladung an einem anderen Standorttyp einstellen und speichern."],
  setup: ["Helyezz el két eltérő várost vagy egy várost és egy terminált. Rendelj hozzájuk rakodóblokkokat, majd mentsd a pályát.","Place two different cities or one city and a terminal. Assign transfer blocks and save the layout.","Zwei verschiedene Städte oder eine Stadt und ein Terminal platzieren. Ladeblöcke zuweisen und Plan speichern."],
  hint: ["Ugyanaz a blokk fel- és lerakodásra is használható.","The same block can serve both directions.","Ein Block kann zum Be- und Entladen dienen."],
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
  noBlocks: ["Hiányzó rakodóblokk","Missing transfer block","Ladeblock fehlt"],
  next: ["Külső fuvar","External carrier","Spedition"],
  local: ["Helyi ellátás","Local supply","Lokale Versorgung"],
};
export function cityText(key: string) {
  const language = i18next.language?.split("-")[0];
  return labels[key]?.[language === "hu" ? 0 : language === "de" ? 2 : 1] ?? key;
}
