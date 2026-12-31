import { Health } from "./Health";
import {
  IconTrain,
  IconLayoutDashboard,
  IconSettings,
  IconCloudDownload,
  IconUpload,
  IconServer,
  IconLogout,
  IconWorld,
} from "@tabler/icons-react";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  FileInput,
  Group,
  MantineProvider,
  PasswordInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import "@mantine/core/styles.css";
import "./manager.css";
import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import { version as hubVersion } from "../package.json";
import { version } from "../../hub-manager/version.json";
import { QRCodeSVG } from "qrcode.react";

const messages = {
  localPackage: ["Local Hub package", "Lokales Hub-Paket", "Helyi Hub-csomag"],
  upload: ["Upload and install", "Hochladen und installieren", "Feltöltés és telepítés"],
  uploadHint: [
    "Use only a trusted build. Paste the SHA-256 from the sender. The Hub stays stopped after installation.",
    "Nur vertrauenswürdige Pakete verwenden. Den SHA-256-Wert des Absenders einfügen. Der Hub bleibt nach der Installation gestoppt.",
    "Csak megbízható csomagot válassz. Illeszd be a készítőtől kapott SHA-256 értéket. A Hub telepítés után leállítva marad.",
  ],
  uploadPackage: [
    "Invalid Hub package. Check the original file name, version and architecture.",
    "Ungültiges Hub-Paket. Originaldateinamen, Version und Architektur prüfen.",
    "Érvénytelen Hub-csomag. Ellenőrizd az eredeti fájlnevet, a verziót és az architektúrát.",
  ],
  uploadBusy: ["Another upload is in progress.", "Ein Upload läuft bereits.", "Már folyamatban van egy feltöltés."],
  uploadSize: ["Select a non-empty package up to 512 MiB.", "Ein nicht leeres Paket bis 512 MiB wählen.", "A csomag nem lehet üres vagy 512 MiB-nál nagyobb."],
  hubPerformance: ["Hub performance", "Hub-Leistung", "Hub teljesítménye"],
  hubCpu: ["Hub CPU", "Hub-CPU", "Hub CPU-terhelése"],
  hubMemory: ["Hub memory (RSS)", "Hub-Speicher (RSS)", "Hub memória (RSS)"],
  hubScale: [
    "100% CPU represents all cores combined.",
    "100 % CPU entspricht der Leistung aller Kerne zusammen.",
    "A 100% az összes processzormag együttes kapacitása.",
  ],
  threads: ["Threads", "Threads", "Szálak"],
  minimum: ["Min", "Min.", "Min."],
  maximum: ["Max", "Max.", "Max."],
  performance: ["System performance", "Systemleistung", "Rendszerteljesítmény"],
  mean: ["Avg", "Ø", "Átlag"],
  noSamples: [
    "No samples yet",
    "Noch keine Messwerte",
    "Még nincs mérési adat",
  ],
  range: ["Time range", "Zeitraum", "Időtartam"],
  overview: ["Overview", "Übersicht", "Áttekintés"],
  updates: ["Updates", "Updates", "Frissítések"],
  access: ["Network access", "Netzwerkzugriff", "Hálózati elérés"],
  health: ["System health", "Systemzustand", "Rendszerállapot"],
  processor: ["CPU usage", "CPU-Auslastung", "CPU-terhelés"],
  cores: ["{{count}} cores", "{{count}} Kerne", "{{count}} mag"],
  memory: ["Memory", "Arbeitsspeicher", "Memória"],
  storage: ["Storage", "Speicherplatz", "Tárhely"],
  temperature: ["Temperature", "Temperatur", "Hőmérséklet"],
  uptime: ["Uptime", "Laufzeit", "Üzemidő"],
  offline: [
    "Metrics unavailable",
    "Messwerte nicht verfügbar",
    "A mérési adatok nem érhetők el",
  ],
  load: [
    "Load average (1, 5, 15 min)",
    "Systemlast (1, 5, 15 Min.)",
    "Átlagos terhelés (1, 5, 15 perc)",
  ],
  hubUpdates: ["Hub updates", "Hub-Updates", "Hub frissítése"],
  hubCheck: [
    "Check for Hub updates",
    "Nach Hub-Updates suchen",
    "Hub-frissítések keresése",
  ],
  hubCurrent: ["Up to date", "Aktuell", "Naprakész"],
  hubInstalled: ["Installed", "Installiert", "Telepítve"],
  hubLatest: [
    "Latest compatible release",
    "Neueste kompatible Version",
    "Legújabb kompatibilis verzió",
  ],
  hubChoice: ["Hub version", "Hub-Version", "Hub-verzió"],
  hubNotes: ["Release notes", "Versionshinweise", "Kiadási megjegyzések"],
  hubInstall: [
    "Install {{version}}",
    "{{version}} installieren",
    "{{version}} telepítése",
  ],
  hubUpgrade: [
    "Update to {{version}}",
    "Auf {{version}} aktualisieren",
    "Frissítés erre: {{version}}",
  ],
  hubOlder: [
    "Older version. Back up your workspace before switching.",
    "Ältere Version. Vor dem Wechsel den Arbeitsbereich sichern.",
    "Régebbi verzió. Váltás előtt mentsd a munkamappádat.",
  ],
  confirmOlder: [
    "Switch to {{version}}",
    "Zu {{version}} wechseln",
    "Váltás erre: {{version}}",
  ],
  hubEmpty: [
    "No compatible Linux releases found.",
    "Keine kompatible Linux-Version gefunden.",
    "Nincs kompatibilis Linux-kiadás.",
  ],
  advanced: [
    "Advanced settings",
    "Erweiterte Einstellungen",
    "Speciális beállítások",
  ],
  managerCheck: [
    "Check for updates",
    "Nach Updates suchen",
    "Frissítések keresése",
  ],
  managerUpdate: [
    "Update Manager",
    "Manager aktualisieren",
    "Manager frissítése",
  ],
  current: [
    "Manager is up to date.",
    "Der Manager ist aktuell.",
    "A Manager naprakész.",
  ],
  available: [
    "Manager {{version}} available",
    "Manager {{version}} verfügbar",
    "Elérhető a Manager {{version}}",
  ],
  updateNote: [
    "Save your edits first. The Manager will restart and reconnect. The Hub keeps running.",
    "Änderungen zuerst speichern. Der Manager startet neu und verbindet sich wieder. Der Hub läuft weiter.",
    "Előbb mentsd a módosításaidat. A Manager újraindul, az oldal újracsatlakozik. A Hub tovább fut.",
  ],
  updating: [
    "Updating Manager…",
    "Manager wird aktualisiert…",
    "A Manager frissítése folyamatban…",
  ],
  reconnecting: [
    "Waiting for the Manager to restart…",
    "Warten auf den Neustart des Managers…",
    "Várakozás a Manager újraindulására…",
  ],
  restored: [
    "The new Manager failed to start. The previous version is running.",
    "Der neue Manager konnte nicht starten. Die vorherige Version läuft.",
    "Az új Manager nem indult el. Az előző verzió fut.",
  ],
  managerUnavailable: [
    "GitHub did not respond after retrying. Your Manager is unchanged. Try again later.",
    "GitHub antwortet auch nach einem erneuten Versuch nicht. Der Manager bleibt unverändert. Versuche es später erneut.",
    "A GitHub többszöri próbálkozásra sem elérhető. A Manager változatlan maradt. Próbáld újra később.",
  ],
  managerFailed: [
    "Manager update failed. Check again.",
    "Manager-Update fehlgeschlagen. Erneut prüfen.",
    "A Manager frissítése sikertelen. Keress újra frissítést.",
  ],
  key: [
    "Access key from installer",
    "Zugangsschlüssel vom Installer",
    "Telepítéskor kapott kulcs",
  ],
  login: ["Sign in", "Anmelden", "Belépés"],
  logout: ["Sign out", "Abmelden", "Kilépés"],
  start: ["Start", "Starten", "Indítás"],
  stop: ["Stop", "Stoppen", "Leállítás"],
  restart: ["Restart", "Neustart", "Újraindítás"],
  refresh: ["Refresh", "Aktualisieren", "Frissítés"],
  enabled: ["Start at boot", "Beim Booten starten", "Indulás bekapcsoláskor"],
  running: ["Running", "Läuft", "Fut"],
  stopped: ["Stopped", "Gestoppt", "Áll"],
  missing: [
    "No Hub installed",
    "Kein Hub installiert",
    "Még nincs telepített Hub",
  ],
  config: ["Hub settings", "Hub-Einstellungen", "Hub beállításai"],
  modelScale: ["Model scale", "Maßstab", "Méretarány"],
  station: ["Command station", "Zentrale", "Parancsközpont"],
  host: [
    "Host or IP address",
    "Hostname oder IP-Adresse",
    "Gépnév vagy IP-cím",
  ],
  serial: ["Serial device", "Serielles Gerät", "Soros eszköz"],
  port: ["Port", "Port", "Port"],
  http: ["Hub HTTP port", "Hub HTTP-Port", "Hub HTTP-port"],
  local: ["Local access only", "Nur lokaler Zugriff", "Csak helyi elérés"],
  save: ["Save", "Speichern", "Mentés"],
  apply: [
    "Save and restart",
    "Speichern und neu starten",
    "Mentés és újraindítás",
  ],
  release: [
    "Release tag or DCCExpressHub GitHub URL",
    "Release-Tag oder DCCExpressHub-GitHub-URL",
    "Verziócímke vagy DCCExpressHub GitHub-link",
  ],
  install: [
    "Install or select with these settings",
    "Mit diesen Einstellungen installieren oder auswählen",
    "Telepítés vagy váltás ezekkel a beállításokkal",
  ],
  stopFirst: [
    "Stop all trains and switch track power off before stopping or restarting the Hub. Install only while stopped.",
    "Vor Stopp oder Neustart alle Züge anhalten und Gleisstrom abschalten. Installation nur bei gestopptem Hub.",
    "Leállítás vagy újraindítás előtt állíts le minden vonatot és kapcsold le a sínáramot. Telepítéshez állítsd le a Hubot is.",
  ],
  confirm: [
    "Trains stopped and track power off",
    "Züge stehen und Gleisstrom ist aus",
    "A vonatok állnak és a sínáram ki van kapcsolva",
  ],
  done: ["Done", "Fertig", "Kész"],
  invalid: [
    "Check the fields and release.",
    "Eingaben und Release prüfen.",
    "Ellenőrizd a mezőket és a verziót.",
  ],
  failed: [
    "Operation failed.",
    "Vorgang fehlgeschlagen.",
    "Sikertelen művelet.",
  ],
  journal: ["Manager log", "Manager-Protokoll", "Manager naplója"],
  close: ["Close", "Schließen", "Bezárás"],
  noLog: [
    "No log entries available.",
    "Keine Protokolleinträge verfügbar.",
    "Nincs elérhető naplóbejegyzés.",
  ],
  network: [
    "Cannot reach the Manager.",
    "Manager nicht erreichbar.",
    "A Manager nem érhető el.",
  ],
  unsupported: [
    "Unsupported installation or package",
    "Installation oder Paket nicht unterstützt",
    "Nem támogatott telepítés vagy csomag",
  ],
  checksum: [
    "Missing or incorrect SHA-256",
    "SHA-256 fehlt oder stimmt nicht",
    "Hiányzó vagy hibás SHA-256",
  ],
  open: ["Open Hub", "Hub öffnen", "Hub megnyitása"],
  copyAddress: ["Copy address", "Adresse kopieren", "Cím másolása"],
  copied: ["Copied", "Kopiert", "Kimásolva"],
  manualCopy: [
    "Copy the selected address manually.",
    "Die markierte Adresse bitte manuell kopieren.",
    "Másold ki kézzel a kijelölt címet.",
  ],
  hostIp: ["Server IP address", "IP-Adresse des Servers", "Szerver IP-címe"],
  scan: [
    "Scan with a phone on the same network to open the Hub.",
    "Mit einem Smartphone im selben Netzwerk scannen, um den Hub zu öffnen.",
    "Olvasd be a telefonoddal a Hub megnyitásához. A telefon legyen ugyanazon a hálózaton.",
  ],
  noAddress: [
    "No LAN IPv4 address found.",
    "Keine IPv4-Adresse im LAN gefunden.",
    "Nem található helyi IPv4-cím.",
  ],
  onlyLocal: [
    "The Hub only accepts local connections.",
    "Der Hub akzeptiert nur lokale Verbindungen.",
    "A Hub csak helyi kapcsolatokat fogad.",
  ],
  qr: [
    "QR code for the Hub",
    "QR-Code für den Hub",
    "QR-kód a Hub megnyitásához",
  ],
  system: ["Linux system", "Linux-System", "Linux rendszer"],
  stopHub: [
    "Stop the Hub first.",
    "Zuerst den Hub stoppen.",
    "Előbb állítsd le a Hubot.",
  ],
  linuxReboot: ["Restart Linux", "Linux neu starten", "Linux újraindítása"],
  linuxPoweroff: [
    "Shut down Linux",
    "Linux herunterfahren",
    "Linux leállítása",
  ],
  systemHint: [
    "These actions affect the whole computer and all its services.",
    "Diese Aktionen betreffen den gesamten Rechner und alle Dienste.",
    "A művelet a teljes gépet és az összes szolgáltatást érinti.",
  ],
  rebootAsk: [
    "Restart the computer and disconnect all users?",
    "Rechner neu starten und alle Benutzer trennen?",
    "Újraindítod a gépet? Minden kapcsolat megszakad.",
  ],
  poweroffAsk: [
    "Shut down the computer? You will need to switch it on again locally.",
    "Rechner herunterfahren? Du musst ihn vor Ort wieder einschalten.",
    "Leállítod a gépet? Utána helyben kell visszakapcsolnod.",
  ],
  cancel: ["Cancel", "Abbrechen", "Mégse"],
  rebootSent: [
    "Restart requested. Reload this page when Linux is back online.",
    "Neustart angefordert. Seite neu laden, sobald Linux wieder erreichbar ist.",
    "Újraindítás kérve. Ha a gép újra elérhető, frissítsd az oldalt.",
  ],
  offSent: [
    "Shutdown requested. Wait for the computer to shut down before removing power.",
    "Herunterfahren angefordert. Erst nach vollständigem Herunterfahren vom Strom trennen.",
    "Leállítás kérve. Várd meg a gép teljes leállását, mielőtt áramtalanítod.",
  ],
  rollback: [
    "Restore previous installation",
    "Vorherige Installation wiederherstellen",
    "Előző telepítés visszaállítása",
  ],
};
const languages = ["en", "de", "hu"];
const preferred =
  new URLSearchParams(location.search).get("lang") ||
  localStorage.getItem("lang") ||
  navigator.language.split("-")[0] ||
  "en";
void i18n.use(initReactI18next).init({
  lng: languages.includes(preferred) ? preferred : "en",
  fallbackLng: "en",
  resources: {},
  interpolation: { escapeValue: false },
});
document.documentElement.lang = i18n.language;
i18n.on("languageChanged", (lang) => {
  document.documentElement.lang = lang;
});
languages.forEach((lang, i) =>
  i18n.addResourceBundle(
    lang,
    "manager",
    Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, v[i]])),
  ),
);
type Config = {
  protocol: string;
  modelScale?: string;
  host: string;
  port: string;
  http: string;
  local: boolean;
  workspace: string;
};
type Status = {
  ip: string | null;
  hubUrl: string | null;
  localOnly: boolean;
  config: Config;
  running: boolean;
  enabled: boolean;
  version: string;
  arch: string;
  previous: boolean;
};
type HubRelease = { tag: string; version: string; directory: string };
const protocols = [
  ["tcp", "DCC-EX TCP", "2560"],
  ["serial", "DCC-EX Serial", ""],
  ["yd7010", "LAN · YaMoRC YD7010 · LocoNet TCP + Z21 ⚡", "1234"],
  ["yd7010-serial", "USB · YaMoRC YD7010 · LocoNet", ""],
  ["z21", "LAN · Roco Z21", "21105"],
  ["z21-white", "LAN · Roco z21 White", "21105"],
  ["loconet", "LocoNet TCP", "1234"],
  ["loconet-serial", "LocoNet Serial", ""],
] as const;

function HubAddress({ url }: { url: string }) {
  const { t } = useTranslation("manager");
  const address = React.useRef<HTMLParagraphElement>(null);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (feedback !== "copied") return;
    const timer = window.setTimeout(() => setFeedback(""), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("copied");
    } catch {
      // A LAN page served over HTTP may have no Clipboard API.
      const selection = window.getSelection();
      if (!address.current || !selection) return;
      selection.selectAllChildren(address.current);
      try {
        if (document.execCommand("copy")) {
          selection.removeAllRanges();
          setFeedback("copied");
          return;
        }
      } catch {
        /* Leave the address selected for manual copying. */
      }
      setFeedback("manualCopy");
    }
  }
  return (
    <>
      <Text
        ref={address}
        ff="monospace"
        size="sm"
        style={{ overflowWrap: "anywhere" }}
      >
        {url}
      </Text>
      <Text size="sm">{t("scan")}</Text>
      <Group gap="xs">
        <Button
          component="a"
          target="_blank"
          rel="noopener noreferrer"
          variant="light"
          href={url}
        >
          {t("open")}
        </Button>
        <Button
          variant="light"
          color={feedback === "copied" ? "teal" : "gray"}
          onClick={copy}
        >
          <span aria-live="polite">
            {t(feedback === "copied" ? "copied" : "copyAddress")}
          </span>
        </Button>
      </Group>
      {feedback === "manualCopy" && (
        <Text role="status" size="sm">
          {t("manualCopy")}
        </Text>
      )}
    </>
  );
}

function Manager() {
  const [page, setPage] = useState("overview");
  const { t } = useTranslation("manager");
  const [key, setKey] = useState(sessionStorage.getItem("managerKey") || "");
  const [state, setState] = useState<Status>();
  const [release, setRelease] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [digest, setDigest] = useState("");
  const [releases, setReleases] = useState<HubRelease[]>();
  const [selectedTag, setSelectedTag] = useState("");
  const [downgrade, setDowngrade] = useState<{
    directory: string;
    version: string;
    ref: string;
    upload: boolean;
  }>();
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [latest, setLatest] = useState("");
  const [power, setPower] = useState<"linuxReboot" | "linuxPoweroff">();
  const [sent, setSent] = useState("");
  const [log, setLog] = useState<string>();
  const logBox = React.useRef<HTMLPreElement>(null);
  useEffect(() => {
    const box = logBox.current;
    if (box) {
      box.scrollTop = box.scrollHeight;
      box.scrollIntoView({ block: "nearest" });
    }
  }, [log, error, busy]);
  async function reconnect(target: string) {
    setBusy("reconnecting");
    for (let attempt = 0; attempt < 40; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      try {
        const response = await fetch("/api", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + key.trim(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ action: "managerInfo" }),
          signal: AbortSignal.timeout(2500),
        });
        if (!response.ok) continue;
        const info = await response.json();
        if (info.pending) continue;
        if (info.version === target) location.reload();
        else setError("restored");
        return;
      } catch {
        /* The listener is unavailable briefly during a restart. */
      }
    }
    setError("network");
  }
  async function run(action: string, ref = release.trim(), approved?: string) {
    if (busy) return;
    setDowngrade(undefined);
    if (action === "hubCheck") setReleases(undefined);
    setPower(undefined);
    setBusy(action);
    if (action !== "journal") {
      setError("");
      setDone(false);
      setLog(undefined);
    }
    try {
      const upload = action === "upload" ? file : null;
      if (action === "upload" && !upload) return;
      const response = await fetch(upload ? "/api/upload" : "/api", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key.trim(),
          ...(upload ? {
            "Content-Type": "application/octet-stream",
            "X-Hub-Package": encodeURIComponent(JSON.stringify({
              name: upload.name, sha256: digest.toLowerCase(), config: state?.config, confirm: approved,
            })),
          } : { "Content-Type": "application/json" }),
        },
        body: upload ?? JSON.stringify({
          action,
          target: action === "managerUpdate" ? latest : undefined,
          confirm: action === power ? power : approved,
          release: ref,
          config: state?.config,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.error === "downgrade") {
          setDowngrade({
            directory: result.directory,
            version: result.version,
            ref,
            upload: !!upload,
          });
          return;
        }
        if (response.status === 401) {
          sessionStorage.removeItem("managerKey");
          setState(undefined);
          setLog(undefined);
        }
        if (typeof result.journal === "string") setLog(result.journal);
        setError(result.error === "login" ? "key" : result.error || "failed");
        return;
      }
      sessionStorage.setItem("managerKey", key.trim());
      if (action === "hubCheck") {
        setReleases(result.releases);
        setSelectedTag(result.releases[0]?.tag ?? "");
        return;
      }
      if (action === "managerCheck") {
        setLatest(result.latest);
        return;
      }
      if (action === "managerUpdate") {
        await reconnect(result.target);
        return;
      }
      if (result.requested) {
        setSent(result.requested === "linuxReboot" ? "rebootSent" : "offSent");
        return;
      }
      if (action === "journal") {
        setLog(result.journal);
        return;
      }
      if (upload || action === "status" && !state) {
        setFile(null);
        setDigest("");
      }
      setState(result);
      confirm(false);
      setDone(action !== "status");
    } catch {
      setError("network");
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    if (key) void run("status");
  }, []);
  const c = state?.config;
  const newest = releases?.[0];
  const installedIndex =
    releases?.findIndex((item) => item.directory === state?.version) ?? -1;
  const selectedIndex =
    releases?.findIndex((item) => item.tag === selectedTag) ?? -1;
  const selected = releases?.[selectedIndex];
  const older = installedIndex >= 0 && selectedIndex > installedIndex;
  const edit = (change: Partial<Config>) => {
    if (state) {
      setDone(false);
      setState({ ...state, config: { ...state.config, ...change } });
    }
  };
  const serial = c?.protocol.endsWith("serial");
  const button = (action: string, disabled = false, color = "blue") => (
    <Button
      color={color}
      loading={busy === action}
      disabled={disabled || !!busy}
      onClick={() => void run(action)}
    >
      {t(action === "status" ? (state ? "refresh" : "login") : action)}
    </Button>
  );
  return (
    <Container size={1100} py="xl">
      <Stack gap="lg">
        <Group justify="space-between" gap="sm">
          <Group gap="xs">
            <div className="brand">
              <IconTrain size={26} />
            </div>
            <div>
              <Title order={3}>DCCExpress</Title>
              <Text c="dimmed" size="sm">
                Hub Manager · {version}
              </Text>
            </div>
          </Group>
          <Group gap="xs">
            <Select
              w={110}
              aria-label="Language / Sprache / Nyelv"
              value={i18n.language}
              allowDeselect={false}
              data={[
                { value: "hu", label: "Magyar" },
                { value: "en", label: "English" },
                { value: "de", label: "Deutsch" },
              ]}
              onChange={(lang) => {
                if (lang) {
                  localStorage.setItem("lang", lang);
                  void i18n.changeLanguage(lang);
                }
              }}
            />
            {state && (
              <Button
                variant="subtle"
                aria-label={t("logout")}
                title={t("logout")}
                px="xs"
                disabled={!!busy}
                onClick={() => {
                  sessionStorage.removeItem("managerKey");
                  location.reload();
                }}
              >
                <IconLogout size={21} />
              </Button>
            )}
          </Group>
        </Group>
        {state && !sent && (
          <nav className="sections">
            {(
              [
                ["overview", IconLayoutDashboard],
                ["config", IconSettings],
                ["updates", IconCloudDownload],
                ["system", IconServer],
              ] as const
            ).map(([id, Icon]) => (
              <button
                type="button"
                key={id}
                disabled={!!busy}
                aria-current={page === id ? "page" : undefined}
                onClick={() => {
                  if (page !== id) {
                    setPage(id);
                    setLog(undefined);
                    setError("");
                    setDone(false);
                    confirm(false);
                    setPower(undefined);
                    setDowngrade(undefined);
                  }
                }}
              >
                <Icon size={20} />
                {t(id)}
              </button>
            ))}
          </nav>
        )}
        {error && <Alert color="red">{t(error)}</Alert>}
        {log !== undefined && (
          <Card withBorder>
            <Group justify="space-between">
              <Title order={4}>{t("journal")}</Title>
              <Group gap="xs">
                <Button
                  size="xs"
                  variant="light"
                  disabled={!!busy}
                  onClick={() => void run("journal")}
                >
                  {t("refresh")}
                </Button>
                <Button
                  size="xs"
                  variant="subtle"
                  disabled={!!busy}
                  onClick={() => setLog(undefined)}
                >
                  {t("close")}
                </Button>
              </Group>
            </Group>
            <pre
              ref={logBox}
              aria-label={t("journal")}
              tabIndex={0}
              style={{
                maxHeight: "36vh",
                overflow: "auto",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                fontSize: 13,
                marginBottom: 0,
              }}
            >
              {log || t("noLog")}
            </pre>
          </Card>
        )}
        {done && <Alert color="teal">{t("done")}</Alert>}
        {sent ? (
          <Alert color="orange">{t(sent)}</Alert>
        ) : !state || !c ? (
          <Card withBorder>
            <Stack>
              <PasswordInput
                label={t("key")}
                value={key}
                onChange={(e) => setKey(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void run("status");
                }}
              />
              {button("status", !key)}
            </Stack>
          </Card>
        ) : (
          <fieldset
            disabled={!!busy}
            style={{ padding: 0, border: 0, minWidth: 0, margin: 0 }}
          >
            <Stack>
              {page === "overview" && (
                <>
                  <div className="services">
                    <Card withBorder>
                      <Stack>
                        <Group justify="space-between">
                          <Title order={4}>DCCExpress Hub</Title>
                          <Badge color={state.running ? "teal" : "gray"}>
                            {state.arch} ·{" "}
                            {t(state.running ? "running" : "stopped")}
                          </Badge>
                        </Group>
                        <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                          {state.version || t("missing")}
                        </Text>
                        <Text
                          size="sm"
                          c="dimmed"
                          style={{ overflowWrap: "anywhere" }}
                        >
                          {c.workspace}
                        </Text>
                        <Text size="sm" c="orange">
                          {t("stopFirst")}
                        </Text>
                        {state.version && (
                          <>
                            <Switch
                              checked={confirmed}
                              label={t("confirm")}
                              onChange={(e) => confirm(e.currentTarget.checked)}
                            />
                            <Group>
                              {button("start", state.running, "teal")}
                              {button(
                                "stop",
                                !state.running || !confirmed,
                                "red",
                              )}
                              {button("restart", !confirmed, "orange")}
                              {button("status")}
                            </Group>
                            <Switch
                              label={t("enabled")}
                              checked={state.enabled}
                              onChange={() =>
                                void run(state.enabled ? "disable" : "enable")
                              }
                            />
                          </>
                        )}
                      </Stack>
                    </Card>
                    <Card withBorder>
                      <Group gap="xs" mb="md">
                        <IconWorld
                          size={21}
                          color="var(--mantine-color-blue-5)"
                        />
                        <Title order={4}>{t("access")}</Title>
                      </Group>
                      <Group justify="space-between" gap="lg">
                        <Stack
                          gap="xs"
                          style={{ flex: "1 1 240px", minWidth: 0 }}
                        >
                          <Text size="sm" c="dimmed">
                            {t("hostIp")}
                          </Text>
                          <Text fw={700} size="xl">
                            {state.ip || t("noAddress")}
                          </Text>
                          {state.hubUrl ? (
                            <HubAddress key={state.hubUrl} url={state.hubUrl} />
                          ) : (
                            state.running &&
                            state.localOnly && (
                              <Text size="sm">{t("onlyLocal")}</Text>
                            )
                          )}
                        </Stack>
                        {state.hubUrl && (
                          <QRCodeSVG
                            value={state.hubUrl}
                            level="M"
                            marginSize={4}
                            size={142}
                            role="img"
                            aria-label={t("qr")}
                            style={{ marginInline: "auto" }}
                          />
                        )}
                      </Group>
                    </Card>
                  </div>
                  <Health token={key} />
                </>
              )}
              {page === "config" && (
                <>
                  <Card withBorder>
                    <Stack>
                      <Title order={4}>{t("config")}</Title>
                      <SimpleGrid cols={{ base: 1, sm: 2 }}>
                        <Select
                          label={t("station")}
                          data={protocols.map(([value, label]) => ({
                            value,
                            label,
                          }))}
                          value={c.protocol}
                          allowDeselect={false}
                          onChange={(value) => {
                            const p = protocols.find((row) => row[0] === value);
                            if (p)
                              edit({
                                protocol: p[0],
                                port: p[2],
                                host: Boolean(p[2]) === !serial ? c.host : p[2] ? "127.0.0.1" : "/dev/ttyACM0",
                              });
                          }}
                        />
                        <Select
                          label={t("modelScale")}
                          data={[
                            { value: "H0", label: "H0 (1:87)" },
                            { value: "TT", label: "TT (1:120)" },
                            { value: "N", label: "N (1:160)" },
                          ]}
                          value={c.modelScale ?? "H0"}
                          allowDeselect={false}
                          onChange={value => { if (value) edit({ modelScale: value }); }}
                        />
                        <TextInput
                          label={t(serial ? "serial" : "host")}
                          value={c.host}
                          onChange={(e) =>
                            edit({ host: e.currentTarget.value })
                          }
                        />
                        {!serial && (
                          <TextInput
                            type="number"
                            label={t("port")}
                            value={c.port}
                            onChange={(e) =>
                              edit({ port: e.currentTarget.value })
                            }
                          />
                        )}
                        <TextInput
                          type="number"
                          label={t("http")}
                          value={c.http}
                          onChange={(e) =>
                            edit({ http: e.currentTarget.value })
                          }
                        />
                      </SimpleGrid>
                      <Switch
                        label={t("local")}
                        checked={c.local}
                        onChange={(e) =>
                          edit({ local: e.currentTarget.checked })
                        }
                      />
                      {state.version && (
                        <>
                          {" "}
                          <Text size="sm" c="orange">
                            {t("stopFirst")}
                          </Text>
                          <Switch
                            checked={confirmed}
                            label={t("confirm")}
                            onChange={(e) => confirm(e.currentTarget.checked)}
                          />
                          <Group>
                            {button("save")}
                            {button("apply", !confirmed, "orange")}
                          </Group>
                        </>
                      )}
                    </Stack>
                  </Card>
                </>
              )}
              {page === "updates" && (
                <>
                  <Card withBorder>
                    <Stack>
                      <Group justify="space-between">
                        <Title order={4}>Hub Manager · {version}</Title>
                        {state && !sent && (
                          <Button
                            variant="light"
                            size="xs"
                            disabled={!!busy}
                            loading={busy === "managerCheck"}
                            onClick={() => void run("managerCheck")}
                          >
                            {t("managerCheck")}
                          </Button>
                        )}
                      </Group>
                      {state &&
                        !sent &&
                        (busy === "managerUpdate" || busy === "reconnecting" ? (
                          <Alert>
                            {t(
                              busy === "managerUpdate"
                                ? "updating"
                                : "reconnecting",
                            )}
                          </Alert>
                        ) : (
                          latest &&
                          (latest === version ? (
                            <Alert color="teal">{t("current")}</Alert>
                          ) : (
                            <Card withBorder>
                              <Stack gap="xs">
                                <Group justify="space-between">
                                  <Text fw={700}>
                                    {t("available", { version: latest })}
                                  </Text>
                                  {button("managerUpdate", false, "teal")}
                                </Group>
                                <Text size="sm">{t("updateNote")}</Text>
                              </Stack>
                            </Card>
                          ))
                        ))}
                    </Stack>
                  </Card>
                  <Card withBorder>
                    <Stack>
                      <Group justify="space-between">
                        <Title order={4}>{t("hubUpdates")}</Title>
                        {button("hubCheck")}
                      </Group>
                      {releases && !newest && (
                        <Alert color="orange">{t("hubEmpty")}</Alert>
                      )}
                      {newest && releases && (
                        <>
                          <Group justify="space-between">
                            <Stack gap={2}>
                              <Text size="sm" c="dimmed">
                                {t("hubInstalled")}
                              </Text>
                              <Text fw={600}>
                                {releases[installedIndex]?.version ||
                                  state.version ||
                                  t("missing")}
                              </Text>
                            </Stack>
                            <Stack gap={2}>
                              <Text size="sm" c="dimmed">
                                {t("hubLatest")}
                              </Text>
                              <Group gap="xs">
                                <Text fw={600}>{newest.version}</Text>
                                {installedIndex === 0 && (
                                  <Badge color="teal">{t("hubCurrent")}</Badge>
                                )}
                              </Group>
                            </Stack>
                          </Group>
                          <Select
                            label={t("hubChoice")}
                            allowDeselect={false}
                            value={selectedTag}
                            onChange={(value) => {
                              setSelectedTag(value || "");
                              setDowngrade(undefined);
                              setDone(false);
                            }}
                            data={releases.map((item) => ({
                              value: item.tag,
                              label: item.version + " · " + item.tag,
                            }))}
                          />
                          {selected && (
                            <>
                              {older && !downgrade && (
                                <Alert color="orange">{t("hubOlder")}</Alert>
                              )}
                              <Group>
                                {selected.directory !== state.version &&
                                  !downgrade && (
                                    <Button
                                      color={older ? "orange" : "teal"}
                                      disabled={state.running || !!busy}
                                      onClick={() =>
                                        void run(
                                          "install",
                                          selected.tag,
                                          older
                                            ? selected.directory
                                            : undefined,
                                        )
                                      }
                                    >
                                      {t(
                                        older
                                          ? "confirmOlder"
                                          : state.version
                                            ? "hubUpgrade"
                                            : "hubInstall",
                                        { version: selected.version },
                                      )}
                                    </Button>
                                  )}
                                <Button
                                  variant="light"
                                  component="a"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  href={
                                    "https://github.com/DCCExpress/DCCExpressHub/releases/tag/" +
                                    encodeURIComponent(selected.tag)
                                  }
                                >
                                  {t("hubNotes")}
                                </Button>
                              </Group>
                              {state.running &&
                                selected.directory !== state.version && (
                                  <Text size="sm" c="orange">
                                    {t("stopHub")}
                                  </Text>
                                )}
                            </>
                          )}
                        </>
                      )}
                      <details>
                        <summary style={{ cursor: "pointer" }}>
                          {t("advanced")}
                        </summary>
                        <Stack mt="sm">
                          <TextInput
                            label={t("release")}
                            placeholder={hubVersion.replace(
                              /^.*-alpha\./,
                              "alpha",
                            )}
                            value={release}
                            onChange={(e) => {
                              setRelease(e.currentTarget.value);
                              setDowngrade(undefined);
                            }}
                          />
                          {button(
                            "install",
                            state.running || !release.trim() || !!downgrade,
                          )}
                        </Stack>
                      </details>
                      <Stack gap="xs" pt="sm" style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
                        <Group gap="xs">
                          <IconUpload size={19} />
                          <Text fw={600}>{t("localPackage")}</Text>
                          <Badge variant="light">Linux {state.arch}</Badge>
                        </Group>
                        <Text size="sm" c="dimmed">{t("uploadHint")}</Text>
                        <FileInput
                          aria-label={t("localPackage")}
                          placeholder={`DCCExpressHub-…-linux-${state.arch}.tar.gz`}
                          accept=".tar.gz,.gz"
                          clearable
                          value={file}
                          disabled={!!busy}
                          error={file && (!file.size || file.size > 512 * 1024 ** 2)
                            ? t("uploadSize") : file && !file.name.endsWith(`-linux-${state.arch}.tar.gz`)
                              ? t("uploadPackage") : undefined}
                          onChange={(next) => {
                            setFile(next);
                            setDigest("");
                            setDowngrade(undefined);
                            setDone(false);
                            setError("");
                          }}
                        />
                        {file && <>
                          <TextInput label="SHA-256" autoComplete="off" spellCheck={false}
                            value={digest} disabled={!!busy}
                            onChange={(e) => {
                              setDigest(e.currentTarget.value.trim());
                              setDowngrade(undefined);
                            }}
                            error={digest && !/^[a-f0-9]{64}$/i.test(digest) ? t("checksum") : undefined}
                          />
                          <Group>
                            {button("upload", state.running || !!downgrade || !file.size ||
                              file.size > 512 * 1024 ** 2 || !file.name.endsWith(`-linux-${state.arch}.tar.gz`) ||
                              !/^[a-f0-9]{64}$/i.test(digest))}
                            {state.running && <Text size="sm" c="orange">{t("stopHub")}</Text>}
                          </Group>
                        </>}
                      </Stack>
                      {downgrade && (
                        <Alert color="orange">
                          {t("hubOlder")}
                          <Group mt="xs">
                            <Button
                              variant="default"
                              onClick={() => setDowngrade(undefined)}
                            >
                              {t("cancel")}
                            </Button>
                            <Button
                              color="orange"
                              disabled={state.running || !!busy}
                              onClick={() =>
                                void run(
                                  downgrade.upload ? "upload" : "install",
                                  downgrade.ref,
                                  downgrade.directory,
                                )
                              }
                            >
                              {t("confirmOlder", {
                                version: downgrade.version,
                              })}
                            </Button>
                          </Group>
                        </Alert>
                      )}
                      {state.previous && (
                        <Group>
                          {button("rollback", state.running, "orange")}
                        </Group>
                      )}
                    </Stack>
                  </Card>
                </>
              )}
              {page === "system" && (
                <>
                  <Card withBorder>
                    <Group justify="space-between">
                      <Title order={4}>{t("journal")}</Title>
                      {log === undefined && button("journal", false, "gray")}
                    </Group>
                  </Card>
                  <Card withBorder>
                    <Stack>
                      <Title order={4}>{t("system")}</Title>
                      <Text size="sm" c={state.running ? "orange" : "dimmed"}>
                        {t(state.running ? "stopHub" : "systemHint")}
                      </Text>
                      {power ? (
                        <>
                          <Alert
                            color={power === "linuxReboot" ? "orange" : "red"}
                          >
                            {t(
                              power === "linuxReboot"
                                ? "rebootAsk"
                                : "poweroffAsk",
                            )}
                          </Alert>
                          <Group>
                            <Button
                              variant="default"
                              onClick={() => setPower(undefined)}
                            >
                              {t("cancel")}
                            </Button>
                            {button(
                              power,
                              state.running,
                              power === "linuxReboot" ? "orange" : "red",
                            )}
                          </Group>
                        </>
                      ) : (
                        <Group>
                          <Button
                            disabled={state.running || !!busy}
                            color="orange"
                            variant="light"
                            onClick={() => setPower("linuxReboot")}
                          >
                            {t("linuxReboot")}
                          </Button>
                          <Button
                            disabled={state.running || !!busy}
                            color="red"
                            variant="light"
                            onClick={() => setPower("linuxPoweroff")}
                          >
                            {t("linuxPoweroff")}
                          </Button>
                        </Group>
                      )}
                    </Stack>
                  </Card>
                </>
              )}
            </Stack>
          </fieldset>
        )}
      </Stack>
    </Container>
  );
}
createRoot(document.getElementById("root")!).render(
  <MantineProvider defaultColorScheme="dark">
    <Manager />
  </MantineProvider>,
);
