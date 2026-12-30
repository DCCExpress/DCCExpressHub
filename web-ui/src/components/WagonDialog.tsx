import { useEffect, useRef, useState } from "react";
import {
  ActionIcon, Badge, Button, Card, Divider, FileButton, Group, Loader, Menu, NumberInput,
  ScrollArea, SegmentedControl, SimpleGrid, Stack, Table, Tabs, Text, TextInput,
  UnstyledButton,
} from "@mantine/core";
import { IconArrowUpRight, IconBox, IconChartBar, IconCopy, IconPhoto, IconPlus, IconTrash, IconUsers } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { getAllLocos } from "@/api/domainApi";
import { uploadLocoImage } from "@/api/imageApi";
import { getWagons, getWagonCounters, saveWagons } from "@/api/wagonApi";
import { generateId } from "@/helpers";
import type { Loco } from "@domain/types";
import {
  codeIssue, nextWagonCode, tillig01500, wagonAssignments, wagonDuration, wagonLabel, wagonTemplates,
  type Wagon, type WagonReading, type WagonTemplate,
} from "@domain/wagons";
import VehicleNotesEditor from "./VehicleNotesEditor";
import VehicleImage from "./VehicleImage";
import AppModal from "./common/AppModal";
import AppConfirmDialog from "./common/AppConfirmDialog";
import CollapsiblePanelCard from "./common/CollapsiblePanelCard";
import "./WagonDialog.css";

const kinds = ["passenger", "freight"] as const;

function WagonImage({ wagon, large = false }: { wagon: Wagon; large?: boolean }) {
  const Placeholder = wagon.kind === "freight" ? IconBox : IconUsers;
  return <div className={large ? "wagon-image wagon-preview" : "wagon-image"}>
    {wagon.image ? <VehicleImage src={wagon.image} alt={wagon.name} /> : <Placeholder size={large ? 42 : 20} opacity={0.55} />}
  </div>;
}

export default function WagonDialog({ onClose, onOpenConsist }: { onClose: () => void; onOpenConsist: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [items, setItems] = useState<Wagon[]>([]);
  const [revision, setRevision] = useState("");
  const [locos, setLocos] = useState<Loco[]>([]);
  const [readings, setReadings] = useState<Map<string, WagonReading> | null>(null);
  const [selected, select] = useState("");
  const [expandGroup, setExpandGroup] = useState<{ kind: Wagon["kind"]; collapsed: false; revision: number }>();
  const listViewport = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState("general");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"save" | "image" | null>(null);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<"delete" | "close" | null>(null);
  const [autoCodes, setAutoCodes] = useState<Set<string>>(new Set());
  const [dirty, setDirty] = useState(false);
  const current = items.find(w => w.id === selected);
  const owners = wagonAssignments(locos);
  const owner = owners.get(selected);

  useEffect(() => {
    let closed = false;
    Promise.all([getWagons(), getAllLocos()]).then(([catalog, engines]) => {
      if (closed) return;
      setRevision(catalog.revision);
      setItems(catalog.items);
      select(catalog.items[0]?.id ?? "");
      setLocos(engines);
    }).catch(() => { if (!closed) setMessage("loadFailed"); })
      .finally(() => { if (!closed) setLoading(false); });
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const totals = await getWagonCounters();
        if (!closed) setReadings(new Map(totals.map(r => [r.id, r])));
      } catch {
        if (!closed) setReadings(null);
      }
      if (!closed) timer = setTimeout(refresh, 2000);
    }
    void refresh();
    return () => { closed = true; clearTimeout(timer); };
  }, []);

  // Keep the selection visible without moving the editor or the surrounding dialog.
  const scrollToSelection = () => {
    const viewport = listViewport.current;
    const row = viewport?.querySelector('.wagon-row[aria-pressed="true"]');
    if (!viewport || !row) return;
    const bounds = viewport.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (!item.height) return;
    if (item.top < bounds.top) viewport.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) viewport.scrollTop += item.bottom - bounds.bottom;
  };
  useEffect(scrollToSelection, [expandGroup]);
  const changed = () => { setDirty(true); setMessage(""); };
  const update = (patch: Partial<Wagon>, id = selected) => {
    changed();
    setItems(rows => rows.map(w => w.id === id ? { ...w, ...patch } : w));
  };
  const reveal = (kind: Wagon["kind"]) =>
    setExpandGroup(prev => ({ kind, collapsed: false, revision: (prev?.revision ?? 0) + 1 }));
  const choose = (wagon?: Wagon) => {
    select(wagon?.id ?? "");
    setTab("general");
    if (wagon) reveal(wagon.kind);
  };
  const add = (...templates: WagonTemplate[]) => {
    const rows = [...items];
    const automatic = new Set(autoCodes);
    if (!templates.length) templates.push({ name: "", article: "", kind: "passenger", lengthMm: null, image: "", notes: "" });
    for (const template of templates) {
      const id = generateId();
      rows.push({ ...template, id, code: nextWagonCode(rows, template.kind) });
      automatic.add(id);
    }
    changed();
    setAutoCodes(automatic);
    setItems(rows);
    choose(rows[items.length]);
  };
  const changeKind = (kind: Wagon["kind"]) => {
    if (!current) return;
    reveal(kind);
    update(autoCodes.has(current.id) ? { kind, code: nextWagonCode(items, kind) } : { kind });
  };
  const remove = () => {
    if (owner) return;
    const rest = items.filter(w => w.id !== selected);
    changed();
    setItems(rest);
    choose(rest[0]);
    setConfirm(null);
  };
  async function upload(file: File | null) {
    if (!file) return;
    setBusy("image");
    try { update({ image: await uploadLocoImage(file) }, selected); }
    catch { setMessage("uploadFailed"); }
    finally { setBusy(null); }
  }
  async function save() {
    const badCode = items.find(w => codeIssue(items, w));
    if (badCode) {
      choose(badCode);
      setMessage(codeIssue(items, badCode)!);
      return;
    }
    const invalid = items.find(w => !w.name.trim() ||
      (w.lengthMm !== null && (!Number.isInteger(w.lengthMm) || w.lengthMm < 1 || w.lengthMm > 10000)));
    if (invalid) {
      choose(invalid);
      setMessage("invalid");
      return;
    }
    setBusy("save");
    try {
      const rows = items.map(w => ({ ...w, code: w.code.trim(), name: w.name.trim(), article: w.article.trim() }));
      setRevision(await saveWagons({ revision, items: rows }));
      setItems(rows);
      setDirty(false);
      setAutoCodes(new Set());
      setMessage("saved");
    } catch (e) {
      const reason = e instanceof Error ? e.message : "";
      setMessage(["stale", "coupled", "invalid"].includes(reason) ? reason : "saveFailed");
    } finally { setBusy(null); }
  }
  const close = () => {
    if (!busy && !confirm) dirty ? setConfirm("close") : onClose();
  };
  const km = (value: number) => value.toLocaleString(i18n.language, { maximumFractionDigits: 3, minimumFractionDigits: 2 }) + " km";
  const distance = (id: string) => readings ? km(readings.get(id)?.totalKm ?? 0) : "—";
  const duration = (id: string) => readings ? wagonDuration(readings.get(id)?.totalHours ?? 0) : "—";
  const total = (metric: "totalHours" | "totalKm") => items.reduce((v, w) => v + (readings?.get(w.id)?.[metric] ?? 0), 0);
  const disabled = !!busy || message === "loadFailed" || loading;
  const label = (w: Wagon) => wagonLabel({ ...w, name: w.name || t("wagon.new") });
  const length = (w: Wagon) => w.lengthMm == null ? t("wagon.unmeasured") : w.lengthMm + " mm";
  const issue = current && codeIssue(items, current);
  const setLabel = "Tillig 01500 · " + t("wagon.freightSet");
  const addButton = <Menu position="bottom-start" withinPortal>
    <Menu.Target><Button size="xs" disabled={disabled} leftSection={<IconPlus size={15} />}>{t("wagon.add")}</Button></Menu.Target>
    <Menu.Dropdown>
      <Menu.Item onClick={() => add()}>{t("wagon.new")}</Menu.Item>
      <Menu.Label>{t("wagon.templates")}</Menu.Label>
      {wagonTemplates.map(w => <Menu.Item key={w.article} onClick={() => add(w)}>
        <Text size="sm" fw={600}>{w.article} · {w.lengthMm} mm</Text>
        <Text size="xs" c="dimmed">{w.name}</Text>
      </Menu.Item>)}
      <Menu.Item onClick={() => add(...tillig01500)}>
        <Text size="sm" fw={600}>{setLabel}</Text>
        <Text size="xs" c="dimmed">2 × Hbis-tt + 1 × Sgmmns</Text>
      </Menu.Item>
    </Menu.Dropdown>
  </Menu>;

  return <>
    <AppModal opened onClose={close} title={t("wagon.title")} size="min(1180px, 96vw)" centered draggable
      closeOnEscape={!confirm && !notesExpanded} trapFocus={!confirm && !notesExpanded}
      styles={{ body: { height: "min(690px, calc(100dvh - 112px))", display: "flex", flexDirection: "column", gap: 12 } }}>
      <div className="wagon-workspace">
        <Card withBorder p="sm" className="wagon-list">
          <Group justify="space-between" mb="sm">
            <Text fw={600}>{t("wagon.fleet")} · {items.length}</Text>{addButton}
          </Group>
          <ScrollArea viewportRef={listViewport} type="auto" style={{ flex: 1 }} offsetScrollbars="present">
            {loading ? <Loader size="sm" /> : !items.length && <Text size="sm" c="dimmed">{t("wagon.empty")}</Text>}
            {kinds.map(kind => {
              const rows = items.filter(w => w.kind === kind);
              if (!rows.length) return null;
              const KindIcon = kind === "freight" ? IconBox : IconUsers;
              return <div key={kind} className="wagon-group" onTransitionEnd={event => {
                if (event.propertyName === "height" && expandGroup?.kind === kind) scrollToSelection();
              }}>
                <CollapsiblePanelCard clickableHeader cardPadding={0} bodyGap={5}
                  headerClassName="wagon-group-header" bodyClassName="wagon-group-body"
                  collapsedStorageKey={`dcc-express-wagons-${kind}-collapsed`}
                  {...(expandGroup?.kind === kind ? { collapseCommand: expandGroup } : {})}
                  expandTooltip={t("ui.flowExpandCategory")} collapseTooltip={t("ui.flowCollapseCategory")}
                  title={<Group gap={6} wrap="nowrap">
                    <KindIcon size={16} aria-hidden />
                    <Text size="sm" fw={700}>{t("wagon.groups." + kind)}</Text>
                    <Badge size="sm" variant="light">{rows.length}</Badge>
                  </Group>}>
                  {rows.map(w => <UnstyledButton key={w.id} className="wagon-row" aria-pressed={selected === w.id}
                    onClick={() => choose(w)}>
                    <WagonImage wagon={w} />
                    <div style={{ minWidth: 0 }}>
                      <Group gap={5} wrap="nowrap" justify="space-between">
                        <Text fw={600} size="sm" truncate title={label(w)}>{w.name || t("wagon.new")}</Text>
                        <Badge size="sm" tt="none" variant="light" title={w.code} style={{ flexShrink: 0, maxWidth: "55%" }}>{w.code}</Badge>
                      </Group>
                      <Text size="xs" c="dimmed" truncate>{[length(w), owners.get(w.id)?.name || t("wagon.detached")].filter(Boolean).join(" · ")}</Text>
                    </div>
                  </UnstyledButton>)}
                </CollapsiblePanelCard>
              </div>;
            })}
          </ScrollArea>
          <Divider my="sm" />
          <Group justify="space-between">
            <Button size="xs" variant="light" leftSection={<IconCopy size={15} />} disabled={!current || disabled}
              onClick={() => current && add(current)}>{t("wagon.copy")}</Button>
            <Button size="xs" color="red" variant="light" disabled={!current || !!owner || disabled}
              leftSection={<IconTrash size={15} />} onClick={() => setConfirm("delete")}>{t("wagon.delete")}</Button>
          </Group>
        </Card>
        <Card withBorder p="md" className="wagon-main">
          <Tabs value={tab} onChange={v => setTab(v ?? "general")} style={{ minHeight: 0, display: "flex", flexDirection: "column", flex: 1 }}>
            <Tabs.List>
              <Tabs.Tab value="general">{t("locodialog.tabs.general")}</Tabs.Tab>
              <Tabs.Tab ml="auto" value="statistics" leftSection={<IconChartBar size={16}/>}>{t("locodialog.tabs.statistics")}</Tabs.Tab>
            </Tabs.List>
            <ScrollArea type="auto" offsetScrollbars="present" style={{ flex: 1, minHeight: 0 }}>
              <Tabs.Panel value="general" pt="md">
                {current ? <Stack gap="sm" key={selected}>
                  <Group wrap="nowrap" gap="xs">
                    <Text truncate fw={700} title={label(current)}>{current.name || t("wagon.new")}</Text>
                    <Badge tt="none" variant="light" style={{ flexShrink: 0 }}>{current.code}</Badge>
                    {owner ? <Button ml="auto" size="compact-xs" variant="light" disabled={disabled || dirty}
                      title={dirty ? t("wagon.saveFirst") : t("locodialog.extended_params")}
                      rightSection={<IconArrowUpRight size={14} />} onClick={() => onOpenConsist(owner.id)}>
                      <Text component="span" inherit truncate>{owner.name} #{owner.address} · {t("wagon.position", { number: (owner.wagonIds?.indexOf(selected) ?? -1) + 1 })}</Text>
                    </Button> : <Badge ml="auto" style={{ flexShrink: 0 }} color="teal" variant="light">{t("wagon.detached")}</Badge>}
                  </Group>
                  <div className="wagon-picture">
                    <WagonImage wagon={current} large />
                    <Group gap={4}>
                      <FileButton onChange={file => void upload(file)} accept="image/png,image/jpeg,image/webp">
                        {props => <ActionIcon {...props} variant="light" aria-label={t("wagon.picture")} title={t("wagon.picture")}
                          loading={busy === "image"} disabled={disabled}><IconPhoto size={17} /></ActionIcon>}
                      </FileButton>
                      {current.image && <ActionIcon variant="light" color="red" aria-label={t("wagon.clearImage")}
                        title={t("wagon.clearImage")} disabled={disabled} onClick={() => update({ image: "" })}><IconTrash size={16}/></ActionIcon>}
                    </Group>
                  </div>
                  <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                    <TextInput label={t("wagon.name")} value={current.name} required maxLength={160} disabled={disabled}
                      onChange={e => update({ name: e.currentTarget.value })} />
                    <TextInput label={t("wagon.code")} value={current.code} required maxLength={24} disabled={disabled}
                      error={!!issue} onChange={e => {
                        const id = current.id;
                        setAutoCodes(prev => { const next = new Set(prev); next.delete(id); return next; });
                        update({ code: e.currentTarget.value });
                      }} />
                    <TextInput label={t("wagon.article")} value={current.article} maxLength={120} disabled={disabled}
                      onChange={e => update({ article: e.currentTarget.value })} />
                  </SimpleGrid>
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                    <Stack gap={4}>
                      <Text size="sm" fw={500}>{t("wagon.kind")}</Text>
                      <SegmentedControl fullWidth disabled={disabled} value={current.kind} data={kinds.map(value => ({ value, label: t("wagon." + value) }))}
                        onChange={kind => changeKind(kind as Wagon["kind"])} />
                    </Stack>
                    <NumberInput label={t("wagon.length")} placeholder={t("wagon.unmeasured")} suffix=" mm" value={current.lengthMm ?? ""}
                      disabled={disabled} readOnly={!!owner} hideControls={!!owner} allowDecimal={false} min={1} max={10000} onChange={n => update({ lengthMm: n === "" ? null : Number(n) })} />
                  </SimpleGrid>
                  <div>
                    <VehicleNotesEditor wagon title={label(current)} value={current.notes} onChange={notes => update({ notes })}
                      t={t} notesExpanded={notesExpanded} setNotesExpanded={setNotesExpanded} disabled={disabled} />
                  </div>
                  <Group className="wagon-totals" gap="xl">
                    <div><Text size="xs" c="dimmed">{t("wagon.distance")}</Text><Text fw={700}>{distance(selected)}</Text></div>
                    <div><Text size="xs" c="dimmed">{t("wagon.hours")}</Text><Text fw={700}>{duration(selected)}</Text></div>
                  </Group>
                  <Text size="xs" c="dimmed">{t(owner && dirty ? "wagon.saveFirst" : owner ? "wagon.coupled" : current.lengthMm == null ? "wagon.measure" : "wagon.hint")}</Text>
                </Stack> : !loading && <Stack align="center" justify="center" mih={260}>
                  <IconBox size={42} opacity={0.5} />
                  <Text fw={600}>{t("wagon.start")}</Text>
                  {wagonTemplates.map(w => <Button key={w.article} variant="light" disabled={disabled}
                    leftSection={<img src={w.image} width={90} alt="" />} onClick={() => add(w)}>{w.article} · {w.lengthMm} mm</Button>)}
                  <Button variant="light" disabled={disabled} onClick={() => add(...tillig01500)}
                    leftSection={<Group gap={2} wrap="nowrap">{tillig01500.map((w, index) =>
                      <img key={index} src={w.image} width={30} alt="" />)}</Group>}>{setLabel}</Button>
                </Stack>}
              </Tabs.Panel>
              <Tabs.Panel value="statistics" pt="md">
                <Stack>
                  <SimpleGrid cols={{ base: 2, sm: 3 }}>
                    {[[t("wagon.lengthSum"), items.some(w => w.lengthMm == null) ? "—" : items.reduce((sum,w) => sum + (w.lengthMm ?? 0), 0) + " mm"],
                      [t("wagon.distance"), readings ? km(total("totalKm")) : "—"],
                      [t("wagon.hours"), readings ? wagonDuration(total("totalHours")) : "—"]].map(([key, value]) =>
                        <Card withBorder key={key} p="sm"><Text size="xs" c="dimmed">{key}</Text><Text size="lg" fw={700}>{value}</Text></Card>)}
                  </SimpleGrid>
                  <Text size="sm" c="dimmed">{t("wagon.countInfo")}</Text>
                  <Table highlightOnHover>
                    <Table.Thead><Table.Tr>{["name","lengthShort","distance","hours"].map(k =>
                      <Table.Th key={k}>{t("wagon." + k)}</Table.Th>)}</Table.Tr></Table.Thead>
                    <Table.Tbody>{items.map(w => <Table.Tr key={w.id}>
                      <Table.Td><UnstyledButton onClick={() => choose(w)}>
                        <Text size="sm" fw={600} c="blue">{label(w)}</Text>
                        <Text size="xs" c="dimmed">{w.article} · {t("wagon." + w.kind)}</Text>
                      </UnstyledButton></Table.Td>
                      <Table.Td>{length(w)}</Table.Td><Table.Td>{distance(w.id)}</Table.Td><Table.Td>{duration(w.id)}</Table.Td>
                    </Table.Tr>)}</Table.Tbody>
                  </Table>
                </Stack>
              </Tabs.Panel>
            </ScrollArea>
          </Tabs>
        </Card>
      </div>
      <Divider />
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm" role="status" c={message === "saved" ? "teal" : "red"}>{issue ? t("wagon." + issue) : message ? t("wagon." + message) : !loading && !readings ? t("wagon.statsMissing") : ""}</Text>
        <Group wrap="nowrap" style={{ flexShrink: 0 }}>
          <Button disabled={!dirty || disabled || !!issue} loading={busy === "save"} onClick={() => void save()}>{t("locodialog.save")}</Button>
          <Button variant="light" onClick={close} disabled={!!busy}>{t("locodialog.close")}</Button>
        </Group>
      </Group>
    </AppModal>
    <AppConfirmDialog opened={!!confirm} onCancel={() => setConfirm(null)}
      title={t(confirm === "delete" ? "wagon.delete" : "wagon.discard")}
      message={confirm === "delete" ? t("wagon.confirmDelete", { name: current && label(current) }) : t("wagon.confirmClose")}
      onConfirm={confirm === "delete" ? remove : onClose} />
  </>;
}
