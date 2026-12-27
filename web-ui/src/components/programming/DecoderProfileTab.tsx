import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert, Badge, Button, Card, Group, NumberInput, Progress, ScrollArea,
  Stack, Table, Text, TextInput, Title,
} from "@mantine/core";
import { wsApi } from "../../services/wsApi";
import { identifyDecoder, identificationCvs } from "../../domain/decoderIdentity";
import { DecoderInfo, decoderCvHelp } from "./DecoderInfo";
import { useTranslation } from "react-i18next";

type CvInfo = {
  name: string;
  description?: string;
  bits?: Array<{ bit: number; name: string; off?: string; on?: string; reserved?: boolean }>;
};
type Help = { cvs: Record<string, CvInfo> };
type Result = { value?: number; error?: string };
type ExportRow = { cv: number; value: number; name: string; description: string };
const MAX_CV = 1024;
const CURVE_CVS = Array.from({ length: 28 }, (_, i) => 67 + i);
// Keep the default scan bounded: expanding the CV help database must not silently
// add dozens of additional slow service-track reads on the YD7010.
const COMMON_SCAN_CVS = [...new Set([1,2,3,4,5,6,7,8,15,16,17,18,19,21,22,28,29,31,32,65,66,95,105,106,...CURVE_CVS])].sort((a,b) => a-b);
const numberFormat = (value: number) => ({
  decimal: String(value),
  hex: "0x" + value.toString(16).toUpperCase().padStart(2, "0"),
  binary: value.toString(2).padStart(8, "0"),
});
function cvInfo(cv: number, cvs: Record<string, CvInfo>): CvInfo | undefined {
  const exact = cvs[String(cv)];
  if (exact) return exact;
  for (const [key, entry] of Object.entries(cvs)) {
    const match = /^(\d+)-(\d+)$/.exec(key);
    if (match && cv >= Number(match[1]) && cv <= Number(match[2])) return entry;
  }
  return undefined;
}
function meaning(cv: number, info?: CvInfo): string {
  if (cv >= 67 && cv <= 94) return `Extended speed table point ${cv - 66}`;
  return info?.name ?? "No verified generic definition — check decoder model";
}

function CvCurve({ values }: { values: Record<number, Result> }) {
  const points = CURVE_CVS.map((cv, i) => ({
    cv, x: 36 + i * 21.3,
    value: values[cv]?.value,
  }));
  const present = points.filter((p): p is typeof p & { value: number } =>
    typeof p.value === "number");
  const segments: Array<Array<typeof present[number]>> = [];
  for (const point of present) {
    const last = segments[segments.length - 1];
    if (!last || last[last.length - 1]!.cv !== point.cv - 1) segments.push([point]);
    else last.push(point);
  }
  return <Card withBorder>
    <Stack gap="xs">
      <Group justify="space-between">
        <Title order={5}>Extended speed table · CV67–94</Title>
        <Group gap="xs">
          <Badge color={values[29]?.value === undefined ? "gray" : (values[29].value! & 0x10) !== 0 ? "green" : "orange"}>
            {values[29]?.value === undefined ? "UNKNOWN · read CV29" : (values[29].value! & 0x10) !== 0 ? "IN USE" : "NOT IN USE"}
          </Badge>
          <Badge variant="outline">{present.length}/28 read</Badge>
        </Group>
      </Group>
      <svg viewBox="0 0 660 260" role="img" aria-label="Extended decoder speed-table CV67 to CV94">
        {[0,64,128,192,255].map(v =>
          <g key={v}>
            <line x1="36" y1={221-v*0.75} x2="616" y2={221-v*0.75}
              stroke="currentColor" opacity=".14"/>
            <text x="6" y={225-v*0.75} fontSize="11" fill="currentColor">{v}</text>
          </g>)}
        {segments.filter(part => part.length >= 2).map((part, i) =>
          <polyline key={i} points={part.map(p => `${p.x},${221-p.value*0.75}`).join(" ")}
            stroke="#228be6" strokeWidth="2.5" fill="none"/>)}
        {present.map(p => <g key={p.cv}>
          <circle cx={p.x} cy={221-p.value*0.75} r="3.5" fill="#228be6">
            <title>{`CV${p.cv}: ${p.value}`}</title>
          </circle>
        </g>)}
        <text x="36" y="248" fill="currentColor" fontSize="12">CV67</text>
        <text x="565" y="248" fill="currentColor" fontSize="12">CV94</text>
      </svg>
      <Text size="xs" c="dimmed">
        Only successfully read points are drawn; unread values are gaps, not zeros.
        CV29 bit 4 selects whether this table is active. Values are decoder parameters,
        not measured millimeters per second.
      </Text>
    </Stack>
  </Card>;
}

export default function DecoderProfileTab({ disconnected }: { disconnected: boolean }) {
  const { t } = useTranslation();
  const [help, setHelp] = useState<Help>({ cvs: {} });
  const [results, setResults] = useState<Record<number, Result>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [activeCv, setActiveCv] = useState<number | null>(null);
  const [fileName, setFileName] = useState("dcc-decoder-profile");
  const [locoAddress, setLocoAddress] = useState<number | string>("");
  const [addressRead, setAddressRead] = useState<number | null>(null);
  const [addressError, setAddressError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [error, setError] = useState("");
  const [customStart, setCustomStart] = useState<number | string>(1);
  const [customEnd, setCustomEnd] = useState<number | string>(127);
  const cancel = useRef(false);
  useEffect(() => {
    void fetch("/help/cv-help.json", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("CV reference unavailable");
        return response.json() as Promise<Help>;
      }).then(setHelp).catch(() => setError("CV descriptions could not be loaded."));
  }, []);
  const readAddress = async (): Promise<number | null> => {
    // Never display a previous address while a fresh read is pending.
    setAddressRead(null);
    setLocoAddress("");
    setAddressError("");
    try {
      // The backend provides an address read for supported programming stations.
      // This is authoritative; CV1 may contain an unused short address.
      const response = await wsApi.programmingRequest(
        `cv-profile-address-${Date.now()}`, "readAddress", {}, 30000
      );
      const address = response.value;
      if (!response.ok || typeof address !== "number" ||
          !Number.isInteger(address) || address < 1 || address > 10239)
        throw new Error(response.message ?? "No valid decoder address reply");
      setLocoAddress(address);
      setAddressRead(address);
      return address;
    } catch (e) {
      setAddressRead(null);
      setAddressError(`NOK — ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  };
  const read = async (cvs: number[]) => {
    if (busy || disconnected || cvs.length === 0) return;
    cancel.current = false;
    setBusy(true);
    setError("");
    setResults({});
    setSavedMessage("");
    setProgress({ done: 0, total: cvs.length });
    setAddressRead(null);
    setLocoAddress("");
    try {
      // A profile scan must not silently perform an additional multi-CV
      // address read (CV29 then CV1/CV17/CV18) before the selected CVs.
      // That preliminary transaction can leave the service-track programmer
      // busy and is unrelated to the selected scan. Address verification
      // remains available explicitly through the separate button.
      let consecutiveNoDecoder = 0;
      // Revisit isolated decoder-ACK errors after the first pass, when the
      // programmer has had time to recover. Never retry invalid values,
      // disconnects, or generic transport timeouts.
      const failedAckCvs: number[] = [];
      for (let i=0; i<cvs.length; i++) {
        if (cancel.current) break;
        // YD7010 service-track reads may need additional settling between
        // successive decoder ACK cycles. Do not slow single CV reads.
        if (i > 0) {
          await new Promise<void>(resolve => setTimeout(resolve, 500));
          if (cancel.current) break;
        }
        const cv = cvs[i]!;
        setActiveCv(cv);
        let item: Result = { error: "CV read did not complete." };
        // Native LocoNet already retried inside the programming gate. Only
        // use the legacy retry path for stations without structured diagnostics.
        let managedFailure = false;
        let noDecoder = false;
        for (let attempt = 1; attempt <= 2; attempt++) {
          if (cancel.current) break;
          try {
            const response = await wsApi.programmingRequest(
              `cv-profile-${cv}-${Date.now()}-${i}-${attempt}`,
              "readCv", { cv }, 30000
            );
            managedFailure = !!response.serviceRead;
            noDecoder = response.serviceRead?.reason === "noDecoder";
            item = response.ok && typeof response.value === "number" &&
              Number.isInteger(response.value) && response.value >= 0 &&
              response.value <= 255
              ? { value: response.value }
              : { error: [
                  response.message ?? "No valid decoder acknowledgement",
                  response.raw ? `LocoNet RX: ${response.raw}` : "",
                ].filter(Boolean).join(" · ") };
          } catch (e) {
            item = { error: e instanceof Error ? e.message : String(e) };
          }
          if (managedFailure) break;
          noDecoder = !!item.error && /NO DECODER|No decoder detected/i.test(item.error);
          if (!noDecoder || attempt === 2) break;
          // Let the programmer and decoder recover before one read-only retry.
          await new Promise<void>(resolve => setTimeout(resolve, 1500));
        }
        setResults(prev => ({ ...prev, [cv]: item }));
        setProgress({ done: i + 1, total: cvs.length });
        if (noDecoder && !managedFailure)
          failedAckCvs.push(cv);
        if (noDecoder)
          consecutiveNoDecoder += 1;
        else
          consecutiveNoDecoder = 0;
        if (consecutiveNoDecoder >= 5) {
          setError(t("locoEditor.cvProgProfileStopped") + " " + t("locoEditor.cvProgContact"));
          break;
        }
      }
      // JMRI-style per-CV recovery: after completing the first sweep,
      // revisit only intermittent decoder-ACK failures. A successful retry
      // replaces NOK; a failed retry remains NOK with the original cause.
      if (!cancel.current && consecutiveNoDecoder < 5 && failedAckCvs.length) {
        await new Promise<void>(resolve => setTimeout(resolve, 1500));
        for (const cv of failedAckCvs) {
          if (cancel.current) break;
          setActiveCv(cv);
          try {
            const response = await wsApi.programmingRequest(
              `cv-profile-recheck-${cv}-${Date.now()}`,
              "readCv", { cv }, 30000
            );
            const valid = response.ok && typeof response.value === "number" &&
              Number.isInteger(response.value) && response.value >= 0 &&
              response.value <= 255;
            if (valid) {
              setResults(prev => ({ ...prev, [cv]: { value: response.value! } }));
            }
          } catch {
            // Preserve the first-pass NOK explanation rather than inventing a value.
          }
          await new Promise<void>(resolve => setTimeout(resolve, 500));
        }
      }
    } finally {
      setActiveCv(null);
      setBusy(false);
    }
  };
  const rows = useMemo(() => Object.entries(results)
    .map(([cv, result]) => ({ cv: Number(cv), result }))
    .sort((a,b) => a.cv-b.cv), [results]);
  const successful = rows.filter(row => row.result.value !== undefined);
  const cv29 = results[29]?.value;
  // The actual DCC address belongs to the decoder CVs, not to a
  // manually entered default. CV29 bit 5 selects short vs extended.
  const decodedAddress = cv29 === undefined ? null
    : (cv29 & 0x20) !== 0
      ? (results[17]?.value !== undefined && results[18]?.value !== undefined
        ? ((results[17].value! & 0x3f) << 8) | results[18].value!
        : null)
      : results[1]?.value ?? null;
  const decoder = identifyDecoder(Object.fromEntries(successful.map(({cv,result}) => [cv,result.value])));
  const definition = (cv: number): CvInfo | undefined =>
    decoderCvHelp(cv, decoder) ?? cvInfo(cv, help.cvs);
  const identifier = {
    manufacturerId: results[8]?.value ?? null,
    decoderVersion: results[7]?.value ?? null,
    userId1: results[105]?.value ?? null,
    userId2: results[106]?.value ?? null,
    addressFromCv: decodedAddress,
    addressFromDccEx: addressRead,
    verifiedUnique: false,
  };
  const currentProfile = () => ({
    schemaVersion: 1,
    type: "dcc-decoder-cv-profile",
    address: Number(locoAddress),
    readMode: "service-programming-track",
    readAt: new Date().toISOString(),
    identity: identifier,
    cvValues: Object.fromEntries(successful.map(({cv,result}) => [String(cv),result.value!])),
    failed: rows.filter(row => row.result.error).map(row => ({cv:row.cv,error:row.result.error})),
  });
  const saveToHub = async () => {
    const address = Number(locoAddress);
    if (addressRead === null || address !== addressRead) {
      setError("Read the actual decoder address before saving. Manual/unverified addresses are not allowed."); return;
    }
    if (!Number.isInteger(address) || address < 1 || address > 10239) {
      setError("Enter a valid locomotive address."); return;
    }
    if (!successful.length) { setError("Nothing has been read successfully."); return; }
    try {
      const response = await fetch("/api/decoder-profiles", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify(currentProfile()),
      });
      if (!response.ok) throw new Error(`Profile save failed (HTTP ${response.status})`);
      setSavedMessage(`Saved to Hub: config/profiles/loco-${address}.json`);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const exportProfile = () => {
    if (addressRead === null || Number(locoAddress) !== addressRead) {
      setError("Read the decoder address before exporting."); return;
    }
    if (!successful.length) { setError("Nothing has been read successfully."); return; }
    const safeName = fileName.trim().replace(/[\\/:*?"<>|]/g, "_");
    if (!safeName) { setError("Enter an export filename."); return; }
    const data: ExportRow[] = successful.map(({cv,result}) => ({
      cv, value: result.value!, name: meaning(cv, definition(cv)),
      description: definition(cv)?.description ?? "",
    }));
    const json = JSON.stringify({
      schemaVersion: 1, type: "dcc-decoder-cv-profile", exportedAt: new Date().toISOString(),
      readMode: "service-programming-track", requested: rows.length,
      cvRange: { min: rows[0]?.cv ?? 1, max: rows[rows.length-1]?.cv ?? MAX_CV },
      identity: { ...identifier, manufacturer:decoder.manufacturer, model:decoder.model, firmware:decoder.firmware }, address: Number(locoAddress),
      values: data, failed: rows.filter(row => row.result.error)
        .map(row => ({ cv: row.cv, error: row.result.error })),
    }, null, 2);
    const url = URL.createObjectURL(new Blob([json], {type: "application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = safeName.endsWith(".json") ? safeName : safeName + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setError("");
  };
  return <Stack gap="md">
    <Alert color="orange">
      <Text size="sm" fw={600}>{t("locoEditor.cvProgContact")}</Text>
      Service-mode read only: use an isolated PROG track with one decoder.
      A complete CV1–1024 scan can take a long time, and unsupported CVs may fail.
      Reading does not modify decoder settings. Names in this table follow the approved NMRA multifunction-decoder specification; manufacturer-specific meanings require a matching decoder definition (as in JMRI DecoderPro).
    </Alert>
    <Card withBorder>
      <Stack gap="sm">
        <Title order={4}>Decoder Profile · CV scan</Title>
        <Group>
          <Button variant="light" title={t("decoder.identifyHelp")} disabled={busy || disconnected} onClick={() => void read(identificationCvs)}>{t("decoder.identify")}</Button>
          <Button disabled={busy || disconnected} onClick={() => void read(COMMON_SCAN_CVS)}>Read common CVs</Button>
          <Button disabled={busy || disconnected} variant="light"
            onClick={() => void read(Array.from({ length: 256 }, (_,i) => i+1))}>CV1–256</Button>
          <Button disabled={busy || disconnected} variant="light"
            onClick={() => void read(Array.from({ length: 768 }, (_,i) => i+257))}>CV257–1024</Button>
          <Button disabled={busy || disconnected} color="blue"
            onClick={() => void read(Array.from({ length: MAX_CV }, (_,i) => i+1))}>
            Read all CV1–1024
          </Button>
        </Group>
        <Group align="end">
          <NumberInput label="From CV" value={customStart} min={1} max={MAX_CV}
            onChange={setCustomStart} w={130} disabled={busy}/>
          <NumberInput label="To CV" value={customEnd} min={1} max={MAX_CV}
            onChange={setCustomEnd} w={130} disabled={busy}/>
          <Button variant="outline" disabled={busy || disconnected ||
            !Number.isInteger(Number(customStart)) || !Number.isInteger(Number(customEnd)) ||
            Number(customStart) < 1 || Number(customEnd) > MAX_CV ||
            Number(customStart) > Number(customEnd)}
            onClick={() => void read(Array.from({length: Number(customEnd)-Number(customStart)+1},
              (_,i) => Number(customStart)+i))}>Read range</Button>
          {busy && <Button color="red" variant="light"
            onClick={() => { cancel.current = true; }}>Stop after current CV</Button>}
        </Group>
        {progress.total > 0 && <>
          <Progress value={100*progress.done/progress.total}/>
          <Text size="sm">Read {progress.done}/{progress.total}
            {activeCv !== null ? ` · CV${activeCv}` : ""}
            {busy ? " · Running" : " · Finished/stopped"}
          </Text>
        </>}
        <Text size="sm">Successfully read: {successful.length} · Failed: {rows.length-successful.length}
          · CV29 speed curve: {cv29 === undefined ? "unknown" :
            (cv29 & 0x10) ? "extended CV67–94 enabled" : "three-point CV2/5/6"}
        </Text>
      </Stack>
    </Card>
    <CvCurve values={results}/>
    <Card withBorder>
      <Stack gap="xs">
        <Title order={5}>Acceleration and braking CV settings</Title>
        <Group>
          {[3,4].map(cv => <Badge key={cv} size="lg" variant="light">
            CV{cv}: {results[cv]?.value === undefined ? "not read" : results[cv]?.value}
            {cv === 3 ? " acceleration" : " braking"}
          </Badge>)}
        </Group>
        <Text size="sm">CV3 — Acceleration delay: a larger value means slower acceleration (more inertia), not stronger acceleration.</Text>
        <Text size="sm">CV4 — Braking delay: a larger value means slower deceleration and generally longer stopping distance. A smaller value usually shortens it.</Text>
        <Text size="xs" c="dimmed">These are decoder momentum settings, not measured acceleration or braking distances. A physical brake-distance curve cannot be reconstructed from CV4 alone. Manufacturer-specific constant-distance settings may also apply.</Text>
      </Stack>
    </Card>
    <Card withBorder>
      <Stack gap="sm">
        <Title order={5}>Decoder identification and Hub storage</Title>
        <DecoderInfo decoder={decoder}/>
        <Text size="sm">CV105/106 · {identifier.userId1 ?? "?"}/{identifier.userId2 ?? "?"}</Text>
        <Group>
          <Button variant="light" disabled={busy || disconnected}
            onClick={() => void readAddress()}>Read decoder address</Button>
          <Badge color={addressRead === null ? "gray" : "green"}>
            {addressRead === null ? "Address not verified" : `Decoder address: ${addressRead}`}
          </Badge>
        </Group>
        {addressError && <Alert color="red">{addressError}</Alert>}
        <Text size="sm">CV-derived address (diagnostic): {decodedAddress ?? "incomplete"}.
          {addressRead !== null && decodedAddress !== null && addressRead !== decodedAddress
            ? " WARNING: CV-derived address disagrees with the command station address read." : ""}
        </Text>
        <Text size="xs" c="dimmed">No universal unique decoder serial number is defined by these CVs. Address and manufacturer/version are clues, not proof that the same physical decoder is present. Read CV1/17/18/29/7/8/105/106 to include available identification.</Text>
        <Group align="end">
          <NumberInput label="Locomotive DCC address (verified)" min={1} max={10239} value={locoAddress} readOnly w={190}/>
          <Button onClick={() => void saveToHub()} disabled={!successful.length || addressRead === null || Number(locoAddress) !== addressRead}>Save to Hub profiles</Button>
        </Group>
        {savedMessage && <Text size="sm" c="green">{savedMessage}</Text>}
        <Title order={5}>Export decoder profile</Title>
        <Group align="end">
          <TextInput label="Export filename" value={fileName} onChange={e => setFileName(e.currentTarget.value)}
            style={{ flex: 1 }} placeholder="my-locomotive-decoder"/>
          <Button onClick={exportProfile} disabled={!successful.length || addressRead === null}>Export JSON</Button>
        </Group>
        <Text size="xs" c="dimmed">The export contains CV numbers, decoded names, values, and failed read addresses. No decoder values are written.</Text>
      </Stack>
    </Card>
    {error && <Alert color="red">{error}</Alert>}
    <Card withBorder>
      <Title order={5} mb="sm">CV values and bit definitions</Title>
      <ScrollArea h={500} type="auto">
        <Table striped highlightOnHover verticalSpacing="xs">
          <Table.Thead><Table.Tr>
            <Table.Th>CV</Table.Th><Table.Th>Meaning</Table.Th>
            <Table.Th>DEC</Table.Th><Table.Th>HEX</Table.Th><Table.Th>BIN</Table.Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {rows.map(({cv,result}) => {
              const info = definition(cv);
              const value = result.value;
              const format = value !== undefined ? numberFormat(value) : null;
              return <Table.Tr key={cv}>
                <Table.Td>CV{cv}</Table.Td>
                <Table.Td>
                  <Text fw={500} size="sm">{meaning(cv,info)}</Text>
                  {info?.description && <Text size="xs" c="dimmed">{info.description}</Text>}
                  {value !== undefined && info?.bits?.length ? <Stack gap={1} mt={4}>
                    {info.bits.map(bit => <Text key={bit.bit} size="xs">
                      b{bit.bit} = {(value >> bit.bit) & 1} · {bit.name}
                      {bit.reserved ? " (reserved)" : " · " +
                        (((value >> bit.bit) & 1) ? bit.on ?? "ON" : bit.off ?? "OFF")}
                    </Text>)}
                  </Stack> : null}
                  {result.error && <Text size="xs" c="red"><strong>NOK</strong> — {result.error}</Text>}
                </Table.Td>
                <Table.Td>{format?.decimal ?? (result.error ? "NOK" : "—")}</Table.Td>
                <Table.Td ff="monospace">{format?.hex ?? (result.error ? "NOK" : "—")}</Table.Td>
                <Table.Td ff="monospace">{format?.binary ?? (result.error ? "NOK" : "—")}</Table.Td>
              </Table.Tr>;
            })}
          </Table.Tbody>
        </Table>
        {!rows.length && <Text p="sm" c="dimmed">No CVs read yet.</Text>}
      </ScrollArea>
    </Card>
  </Stack>;
}
