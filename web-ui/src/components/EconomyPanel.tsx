import { createPortal } from "react-dom";
import AppModal from "./common/AppModal";
import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Group, NumberInput, Progress, Select, Stack, Tabs, Text } from "@mantine/core";
import type { LayoutView } from "../models/editor/core/LayoutView";
import { BlockElement } from "../models/editor/elements/BlockElement";
import { IndustryElement } from "../models/editor/elements/IndustryElement";

type Props = { layout: LayoutView; invalidate: () => void; host: HTMLDivElement | null; industryId: number | null; onCloseIndustry: () => void };
type Order = { id: number; source: number; target: number; cargo: string; quantity: number; loco: number; stage: "pending" | "assigned" | "loaded" | "delivered"; loadingBlock: string; unloadingBlock: string; };
type CargoLot = { cargo: string; quantity: number; orderId?: number };
const cargoKey = (value: string) => value.trim().toLowerCase();

type Status = "stopped" | "running" | "paused";

type IndustrySnapshot = { id: number; preset: string; inputCargo: string; outputCargo: string; input: number; output: number; loss: number; status: string; pending: number; cityGoods?: number; satisfaction?: number };
type EconomySnapshot = { version: 1; status: Status; speed: string; elapsed: number; nextOrder: number; industries: IndustrySnapshot[]; inventory: [number, CargoLot[]][]; orders: Order[] };
let saveQueue = Promise.resolve();
function writeSnapshot(snapshot: EconomySnapshot): Promise<void> {
  const body = JSON.stringify(snapshot);
  const operation = saveQueue.catch(() => undefined).then(async () => {
    const response = await fetch("/api/economy-state", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (!response.ok) throw new Error("Economy save failed: " + response.status);
  });
  saveQueue = operation;
  return operation;
}

type Session = { hydrated: boolean; status: Status; speed: string; elapsed: number; orders: Order[]; nextOrder: number; inventory: Map<number, CargoLot[]>; cycles: Map<IndustryElement, number> };
const sessions = new WeakMap<LayoutView, Session>();
function getSession(layout: LayoutView): Session {
  let session = sessions.get(layout);
  if (!session) {
    session = { hydrated: false, status: "stopped", speed: "60", elapsed: 0, orders: [], nextOrder: 1, inventory: new Map(), cycles: new Map() };
    sessions.set(layout, session);
  }
  return session;
}

let nextSessionKey = 1;
const sessionKeys = new WeakMap<LayoutView, number>();
export default function EconomyPanel(props: Props) {
  let key = sessionKeys.get(props.layout);
  if (key === undefined) { key = nextSessionKey++; sessionKeys.set(props.layout, key); }
  return <EconomySessionPanel key={key} {...props} />;
}

function EconomySessionPanel({ layout, invalidate, host, industryId, onCloseIndustry }: Props) {
  const session = getSession(layout);
  const [ready, setReady] = useState(session.hydrated);
  const [saveMessage, setSaveMessage] = useState("");
  const [status, setStatus] = useState<Status>(session.status);
  const [speed, setSpeed] = useState(session.speed);
  const [elapsed, setElapsed] = useState(session.elapsed);
  const [view, setView] = useState("industries");
  const [orders, setOrders] = useState<Order[]>(session.orders);
  const nextOrder = useRef(session.nextOrder);
  const inventory = useRef(session.inventory);
  const [train, setTrain] = useState<string | null>(null);
  const [amount, setAmount] = useState<number | string>(10);
  const [dialogTrain, setDialogTrain] = useState<string | null>(null);
  const [dialogTab, setDialogTab] = useState<"loading" | "unloading" | "details">("loading");
  const [revision, setRevision] = useState(0);
  const elapsedRef = useRef(session.elapsed);
  const cycles = useRef(session.cycles);
  const industries = layout.getAllElements().filter((e): e is IndustryElement => e instanceof IndustryElement && !e.profile);
  const refresh = () => { setRevision(v => v + 1); invalidate(); };
  useEffect(() => {
    if (session.hydrated) return;
    let active = true;
    void (async () => {
      try {
        await saveQueue.catch(() => undefined);
        const response = await fetch("/api/economy-state", { cache: "no-store" });
        if (!response.ok) throw new Error("Economy restore failed: " + response.status);
        const saved = await response.json() as EconomySnapshot | null;
        if (!active) return;
        if (saved !== null) {
          if (saved.version !== 1 || !Array.isArray(saved.industries) || !Array.isArray(saved.inventory) || !Array.isArray(saved.orders)) throw new Error("Invalid saved economy state");
          for (const industry of layout.getAllElements()) {
            if (!(industry instanceof IndustryElement)) continue;
            const item = saved.industries.find(i => i.id === industry.id && i.preset === industry.preset && i.inputCargo === industry.inputCargo && i.outputCargo === industry.outputCargo);
            if (!item || ![item.input, item.output, item.loss, item.pending].every(Number.isFinite)) continue;
            industry.restoreProduction(item.input, item.output, item.loss, item.status);
            if (industry.isCity && typeof item.cityGoods === "number" && Number.isFinite(item.cityGoods) && typeof item.satisfaction === "number" && Number.isFinite(item.satisfaction)) industry.restoreCity(item.cityGoods, item.satisfaction);
            cycles.current.set(industry, Math.max(0, item.pending));
          }
          inventory.current.clear();
          for (const [address, lots] of saved.inventory) {
            if (Number.isInteger(address) && address > 0 && Array.isArray(lots)) inventory.current.set(address, lots.filter(l => typeof l.cargo === "string" && Number.isFinite(l.quantity) && l.quantity > 0));
          }
          setOrders(saved.orders);
          nextOrder.current = Math.max(1, saved.nextOrder, ...saved.orders.map(o => o.id + 1));
          elapsedRef.current = Math.max(0, saved.elapsed);
          setElapsed(elapsedRef.current);
          setSpeed(["1","5","10","30","60","120"].includes(saved.speed) ? saved.speed : "60");
          // Never resume unattended production after a restart.
          setStatus(saved.status === "stopped" ? "stopped" : "paused");
        }
        session.hydrated = true;
        setReady(true);
        invalidate();
        setSaveMessage(saved ? "Saved economy restored" : "New economy session");
      } catch (error) {
        if (active) setSaveMessage(String(error));
      }
    })();
    return () => { active = false; };
  }, [session, layout, invalidate]);

  const lastSaved = useRef("");
  const lastWriteAt = useRef(0);
  useEffect(() => {
    if (!ready) return;
    const snapshot: EconomySnapshot = {
      version: 1, status, speed, elapsed, nextOrder: nextOrder.current,
      industries: layout.getAllElements().filter((e): e is IndustryElement => e instanceof IndustryElement && !e.profile).map(e => ({
        id: e.id, preset: e.preset, inputCargo: e.inputCargo, outputCargo: e.outputCargo,
        input: e.currentInputStock, output: e.currentOutputStock, loss: e.productionLoss, status: e.productionStatus,
        pending: cycles.current.get(e) ?? 0, cityGoods: e.currentCityGoods, satisfaction: e.citySatisfaction,
      })),
      inventory: [...inventory.current.entries()], orders,
    };
    const body = JSON.stringify(snapshot);
    if (body === lastSaved.current) return;
    const delay = Math.max(0, 1000 - (Date.now() - lastWriteAt.current));
    const timer = window.setTimeout(() => {
      lastWriteAt.current = Date.now();
      lastSaved.current = body;
      void writeSnapshot(snapshot).then(() => setSaveMessage("Economy saved")).catch(error => {
        lastSaved.current = "";
        setSaveMessage(String(error));
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [ready, status, speed, elapsed, orders, revision, layout]);

  useEffect(() => {
    session.status = status;
    session.speed = speed;
    session.elapsed = elapsed;
    session.orders = orders;
    session.nextOrder = nextOrder.current;
  }, [session, status, speed, elapsed, orders]);

  useEffect(() => {
    if (!ready || status !== "running") return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.min(5, (now - last) / 1000) * Number(speed) / 60;
      last = now;
      elapsedRef.current += delta;
      for (const industry of layout.getAllElements()) {
        if (!(industry instanceof IndustryElement) || industry.profile || !industry.simulationEnabled) continue;
        const cycle = Math.max(1, industry.cycleMinutes);
        let pending = (cycles.current.get(industry) ?? 0) + delta;
        while (pending >= cycle) {
          industry.advanceProductionCycle();
          pending -= cycle;
        }
        cycles.current.set(industry, pending);
      }
      setElapsed(elapsedRef.current);
      setRevision(v => v + 1);
      invalidate();
    }, 500);
    return () => window.clearInterval(timer);
  }, [layout, status, speed, invalidate, ready]);

  function reset() {
    setStatus("stopped");
    elapsedRef.current = 0;
    setElapsed(0);
    cycles.current.clear();
    setOrders([]);
    inventory.current.clear();
    nextOrder.current = 1;
    for (const industry of industries) industry.resetProduction();
    refresh();
  }

  const blocks = layout.getAllElements().filter((e): e is BlockElement => e instanceof BlockElement);
  const resolveBlock = (name: string) => {
    if (!name.trim()) return undefined;
    const matches = blocks.filter(b => b.name === name);
    return matches.length === 1 ? matches[0] : undefined;
  };
  const validBlocks = (names: string[]) => names.filter(name => resolveBlock(name) !== undefined);
  const atBlock = (names: string[], address: number) => address > 0 && names.some(name => resolveBlock(name)?.locoAddress === address);
  const getIndustry = (id: number) => industries.find(e => e.id === id);
  const occupiedLocos = [...new Set(blocks.map(b => b.locoAddress).filter(a => a > 0))];
  function generateOrders() {
    if (status !== "running") return;
    const next = [...orders];
    for (const target of industries) {
      if (!target.simulationEnabled || validBlocks(target.unloadingBlocks).length === 0) continue;
      for (const cargo of target.acceptedCargo) {
      const capacity = target.inputCapacityFor(cargo);
      const stock = target.inputStockFor(cargo);
      if (capacity <= 0 || stock > capacity * 0.4) continue;
      if (next.some(o => o.target === target.id && cargoKey(o.cargo) === cargoKey(cargo) && o.stage !== "delivered")) continue;
      for (const source of industries) {
        if (source.id === target.id || !source.simulationEnabled ||
            cargoKey(source.outputCargo) !== cargoKey(cargo) || validBlocks(source.loadingBlocks).length === 0) continue;
        const reserved = next.filter(o => o.source === source.id && (o.stage === "pending" || o.stage === "assigned"))
          .reduce((sum, o) => sum + o.quantity, 0);
        const quantity = Math.floor(Math.min(source.currentOutputStock - reserved, capacity - stock, 40));
        if (quantity <= 0) continue;
        next.push({ id: nextOrder.current++, source: source.id, target: target.id, cargo: source.outputCargo,
          quantity, loco: 0, stage: "pending", loadingBlock: validBlocks(source.loadingBlocks)[0] ?? "", unloadingBlock: validBlocks(target.unloadingBlocks)[0] ?? "" });
        break;
      }
      }
    }
    setOrders(next);
  }
  useEffect(() => {
    if (status === "running") generateOrders();
  }, [elapsed, status]);

  function assign(order: Order, address: number) {
    if (status !== "running") return;
    if (order.stage !== "pending" && order.stage !== "assigned") return;
    setOrders(old => old.map(o => o.id === order.id ? { ...o, loco: address, stage: address ? "assigned" : "pending" } : o));
  }
  function load(order: Order) {
    if (status !== "running") return;
    const source = getIndustry(order.source);
    const target = getIndustry(order.target);
    if (order.stage !== "assigned" || !source || !target || !source.simulationEnabled || !target.simulationEnabled ||
        cargoKey(source.outputCargo) !== cargoKey(order.cargo) || !target.acceptsCargo(order.cargo) ||
        !atBlock(source.loadingBlocks, order.loco) ||
        source.currentOutputStock < order.quantity) return;
    source.removeOutput(order.quantity);
    putCargo(order.loco, { cargo: order.cargo, quantity: order.quantity, orderId: order.id });
    setOrders(old => old.map(o => o.id === order.id ? { ...o, stage: "loaded" } : o));
    refresh();
  }
  function unload(order: Order) {
    if (status !== "running") return;
    const target = getIndustry(order.target);
    if (order.stage !== "loaded" || !target || !target.simulationEnabled ||
        !target.acceptsCargo(order.cargo) ||
        !atBlock(target.unloadingBlocks, order.loco) ||
        target.inputCapacityFor(order.cargo) - target.inputStockFor(order.cargo) < order.quantity) return;
    if (!takeCargo(order.loco, order.cargo, order.quantity, order.id)) return;
    target.receiveCargo(order.cargo, order.quantity);
    setOrders(old => old.map(o => o.id === order.id ? { ...o, stage: "delivered" } : o));
    refresh();
  }
  function putCargo(address: number, lot: CargoLot) {
    const lots = inventory.current.get(address) ?? [];
    inventory.current.set(address, [...lots, lot]);
  }
  function takeCargo(address: number, cargo: string, quantity: number, orderId?: number): boolean {
    const lots = inventory.current.get(address) ?? [];
    const matches = (lot: CargoLot) => cargoKey(lot.cargo) === cargoKey(cargo) && lot.orderId === orderId;
    if (lots.filter(matches).reduce((sum, lot) => sum + lot.quantity, 0) < quantity) return false;
    let remaining = quantity;
    const updated = lots.map(lot => {
      if (!matches(lot) || remaining <= 0) return lot;
      const taken = Math.min(remaining, lot.quantity);
      remaining -= taken;
      return { ...lot, quantity: lot.quantity - taken };
    }).filter(lot => lot.quantity > 0);
    if (updated.length) inventory.current.set(address, updated); else inventory.current.delete(address);
    return true;
  }
  const dialogIndustry = industryId === null ? undefined : getIndustry(industryId);
  const dialogChoices = dialogIndustry ? occupiedLocos.filter(a => atBlock(dialogTab === "loading" ? dialogIndustry.loadingBlocks : dialogIndustry.unloadingBlocks, a)) : [];
  const selectedDialogTrain = dialogTrain && dialogChoices.includes(Number(dialogTrain)) ? dialogTrain : dialogChoices.length === 1 ? String(dialogChoices[0]) : null;
  const address = Number((dialogIndustry ? selectedDialogTrain : train) ?? 0);
  const trainLots = inventory.current.get(address) ?? [];
  const cargoGroups = new Map<string, { cargo: string; quantity: number; count: number; orderId?: number }>();
  for (const lot of trainLots) {
    const key = JSON.stringify([cargoKey(lot.cargo), lot.quantity, lot.orderId ?? null]);
    const existing = cargoGroups.get(key);
    if (existing) existing.count++;
    else cargoGroups.set(key, { ...lot, count: 1 });
  }
  const formatTonnes = (value: number) => Number(value.toFixed(3)).toString();
  const trainChoices = [...new Set([...occupiedLocos, ...inventory.current.keys(), ...(address > 0 ? [address] : [])])].sort((a,b) => a-b);
  const tonnes = typeof amount === "number" && Number.isFinite(amount) && amount > 0 ? amount : 0;
  const freeStock = (industry: IndustryElement) => Math.max(0, industry.currentOutputStock);
  const freeCargo = (cargo: string) => trainLots.filter(lot => lot.orderId === undefined && cargoKey(lot.cargo) === cargoKey(cargo))
    .reduce((sum, lot) => sum + lot.quantity, 0);
  function transfer(industry: IndustryElement, loading: boolean, cargo = industry.inputCargo) {
    if (status !== "running" || !address || !tonnes || !industry.simulationEnabled) return;
    if (!atBlock(loading ? industry.loadingBlocks : industry.unloadingBlocks, address)) return;
    if (loading) {
      if (!industry.outputCargo.trim() || freeStock(industry) <= 0) return;
      const quantity = Math.min(tonnes, freeStock(industry));
      industry.removeOutput(quantity);
      putCargo(address, { cargo: industry.outputCargo, quantity });
      // Optional orders must not reserve stock against free-play loading.
      // Drop uncollected orders that can no longer be fulfilled; the next tick can regenerate them.
      setOrders(old => {
        let remaining = industry.currentOutputStock;
        return old.filter(o => {
          if (o.source !== industry.id || (o.stage !== "pending" && o.stage !== "assigned")) return true;
          if (o.quantity > remaining) return false;
          remaining -= o.quantity;
          return true;
        });
      });
    } else {
      const quantity = Math.min(tonnes, freeCargo(cargo), Math.max(0, industry.inputCapacityFor(cargo) - industry.inputStockFor(cargo)));
      if (!industry.acceptsCargo(cargo) || quantity <= 0 || !takeCargo(address, cargo, quantity)) return;
      industry.receiveCargo(cargo, quantity);
    }
    refresh();
  }
  const trainContent = <Stack gap="xs">
      {status !== "running" && <Text size="xs" c="dimmed">Start the simulation to load or unload cargo.</Text>}
      <Select label="Locomotive" data={(dialogIndustry ? dialogChoices : trainChoices).map(a => ({ value: String(a), label: "#" + a }))} searchable clearable value={dialogIndustry ? selectedDialogTrain : train} onChange={dialogIndustry ? setDialogTrain : setTrain} />
      {address > 0 && <>
        <Card withBorder p="xs">
          <Text fw={600}>Cargo inventory · #{address}</Text>
          <Text size="xs" c="dimmed">Capacity: Unlimited</Text>
          {trainLots.length === 0 && <Text size="xs">Empty</Text>}
          <Group gap="xs" wrap="wrap">
            {[...cargoGroups.entries()].map(([key, group]) => (
              <Badge key={key} size="lg" radius="sm" variant="light" color={group.orderId === undefined ? "blue" : "teal"}
                title={group.cargo + ": " + formatTonnes(group.quantity * group.count) + " t" + (group.orderId === undefined ? "" : " · Order #" + group.orderId)}>
                {group.cargo} {group.count} × {formatTonnes(group.quantity)} t{group.orderId !== undefined ? " · #" + group.orderId : ""}
              </Badge>
            ))}
          </Group>
          <Text fw={600} size="sm">Total: {trainLots.reduce((sum, lot) => sum + lot.quantity, 0).toFixed(1)} t</Text>
        </Card>
        <Text size="xs">Current block: {blocks.filter(b => b.locoAddress === address).map(b => b.name).join(", ") || "Not tracked in a block"}</Text>
        <NumberInput label="Maximum transfer quantity (t)" min={0.1} value={amount} onChange={setAmount} />
        {industries.filter(i => (!dialogIndustry || i.id === dialogIndustry.id) && i.simulationEnabled && (atBlock(i.loadingBlocks, address) || atBlock(i.unloadingBlocks, address))).map(i => <Card key={i.id} withBorder p="xs">
          <Text fw={600} size="sm">{i.name}</Text>
          {(!dialogIndustry || dialogTab === "loading") && i.outputCargo && atBlock(i.loadingBlocks, address) && <Stack gap={3} mt="xs"><Text size="xs">Loading block: {i.loadingBlocks.join(", ")} · Available: {freeStock(i).toFixed(1)} t</Text><Button size="xs" disabled={status !== "running" || !tonnes || freeStock(i) <= 0} onClick={() => transfer(i, true)}>Load {Math.min(tonnes, freeStock(i)).toFixed(1)} t {i.outputCargo}</Button>{freeStock(i) <= 0 && <Text size="xs" c="dimmed">No output stock yet. Wait for a production cycle.</Text>}</Stack>}
          {(!dialogIndustry || dialogTab === "unloading") && atBlock(i.unloadingBlocks, address) && i.acceptedCargo.map(cargo => {
            const storage = Math.max(0, i.inputCapacityFor(cargo) - i.inputStockFor(cargo));
            const available = freeCargo(cargo);
            const quantity = Math.min(tonnes, available, storage);
            const deliveries = orders.filter(o => o.stage === "loaded" && o.loco === address && o.target === i.id && cargoKey(o.cargo) === cargoKey(cargo));
            return <Stack key={cargo} gap={3} mt="xs">
              <Text fw={500} size="sm">{cargo}</Text>
              <Text size="xs">Unloading block: {i.unloadingBlocks.join(", ")} · Free storage: {storage.toFixed(1)} t · Free cargo: {available.toFixed(1)} t</Text>
              <Button size="xs" disabled={status !== "running" || quantity <= 0} onClick={() => transfer(i, false, cargo)}>Unload {quantity.toFixed(1)} t {cargo}</Button>
              {deliveries.map(order => {
                const loaded = trainLots.filter(lot => lot.orderId === order.id && cargoKey(lot.cargo) === cargoKey(cargo)).reduce((sum, lot) => sum + lot.quantity, 0);
                return <Stack key={order.id} gap={3}>
                  <Button size="xs" color="teal" disabled={status !== "running" || storage < order.quantity || loaded < order.quantity} onClick={() => unload(order)}>Deliver order #{order.id} · {order.quantity} t {cargo}</Button>
                  {storage < order.quantity && <Text size="xs" c="dimmed">Order needs {order.quantity} t free storage.</Text>}
                  {loaded < order.quantity && <Text size="xs" c="dimmed">Order cargo missing from locomotive inventory.</Text>}
                </Stack>;
              })}
              {storage <= 0 && <Text size="xs" c="dimmed">Storage full.</Text>}
              {available <= 0 && deliveries.length === 0 && <Text size="xs" c="dimmed">No free {cargo} cargo on this locomotive. Cargo assigned to another destination must be delivered there.</Text>}
            </Stack>;
          })}
        </Card>)}
        {!industries.some(i => (!dialogIndustry || i.id === dialogIndustry.id) && i.simulationEnabled && (atBlock(i.loadingBlocks, address) || atBlock(i.unloadingBlocks, address))) && <Stack gap={3}><Text size="xs" c="dimmed">Move the locomotive to an enabled industry loading or unloading block.</Text>{industries.map(i => <Text key={i.id} size="xs" c="dimmed">{i.name}: Load {i.loadingBlocks.join(", ") || "not configured"} · Unload {i.unloadingBlocks.join(", ") || "not configured"}{!i.simulationEnabled ? " · Disabled" : ""}</Text>)}</Stack>}
      </>}
    </Stack>;
  const loadingContent = <Stack p="xs"><Text size="sm">{saveMessage || "Restoring economy state..."}</Text><Button size="xs" onClick={() => window.location.reload()}>Reload</Button></Stack>;
  const panel = !ready ? loadingContent : <Stack gap="sm" p="xs">
    <Group justify="space-between"><Text fw={600}>Economy Simulation</Text><Badge>{status}</Badge></Group>
    <Text size="xl" fw={600} ta="center">{Math.floor(elapsed / 60)}h {String(Math.floor(elapsed % 60)).padStart(2, "0")}m</Text>
    <Select label="Simulation speed" value={speed} onChange={v => { if (v) setSpeed(v); }}
      data={["1", "5", "10", "30", "60", "120"].map(v => ({ value: v, label: v + "×" }))} />
    <Group grow>
      <Button size="xs" disabled={status === "running"} onClick={() => setStatus("running")}>Start</Button>
      <Button size="xs" disabled={status !== "running"} onClick={() => setStatus("paused")}>Pause</Button>
      <Button size="xs" variant="light" onClick={() => setStatus("stopped")}>Stop</Button>
      <Button size="xs" variant="light" onClick={reset}>Reset</Button>
    </Group>
    <Text size="xs" c="dimmed">{saveMessage}</Text>
    <Text size="xs" c="dimmed">Local simulation preview · {industries.length} industries</Text>
    <Group grow><Button variant={view === "industries" ? "filled" : "light"} onClick={() => setView("industries")}>Industries</Button><Button variant={view === "orders" ? "filled" : "light"} onClick={() => setView("orders")}>Orders ({orders.filter(o => o.stage !== "delivered").length})</Button><Button variant={view === "trains" ? "filled" : "light"} onClick={() => setView("trains")}>Trains</Button></Group>
    {view === "orders" && <Stack gap="xs">
      <Button variant="light" disabled={status !== "running"} onClick={generateOrders}>Generate orders</Button>
      {orders.length === 0 && <Text size="xs" c="dimmed">No orders. A consumer below 40% stock needs a matching producer with stock and configured loading/unloading blocks.</Text>}
      {orders.map(order => {
        const source = getIndustry(order.source);
        const target = getIndustry(order.target);
        return <Card key={order.id} withBorder p="xs">
          <Group justify="space-between"><Text fw={600} size="sm">#{order.id} · {order.cargo} · {order.quantity} t</Text><Badge>{order.stage}</Badge></Group>
          <Text size="xs">{source?.name ?? "Missing industry"} ({source?.loadingBlocks.join(", ") || order.loadingBlock}) → {target?.name ?? "Missing industry"} ({target?.unloadingBlocks.join(", ") || order.unloadingBlock})</Text>
          {(order.stage === "pending" || order.stage === "assigned") && <Select disabled={status !== "running"} label="Locomotive" value={order.loco ? String(order.loco) : null} clearable data={[...new Set([...occupiedLocos, ...(order.loco ? [order.loco] : [])])].map(a => ({ value: String(a), label: "#" + a }))} onChange={v => assign(order, Number(v ?? 0))} />}
          {order.stage === "assigned" && <Button mt="xs" size="xs" disabled={status !== "running" || !source || !atBlock(source.loadingBlocks, order.loco) || source.currentOutputStock < order.quantity} onClick={() => load(order)}>Confirm loading</Button>}
          {order.stage === "loaded" && <><Text size="xs">On locomotive #{order.loco}</Text><Button mt="xs" size="xs" disabled={status !== "running" || !target || !atBlock(target.unloadingBlocks, order.loco) || target.inputCapacityFor(order.cargo) - target.inputStockFor(order.cargo) < order.quantity} onClick={() => unload(order)}>Confirm unloading</Button></>}
          {(order.stage === "pending" || order.stage === "assigned") && <Button mt="xs" size="xs" variant="subtle" color="red" onClick={() => setOrders(old => old.filter(o => o.id !== order.id))}>Cancel</Button>}
        </Card>;
      })}
    </Stack>}
    {view === "trains" && trainContent}
    {view === "industries" && industries.map(industry => <Card key={industry.id} withBorder p="xs">
      <Group justify="space-between"><Text fw={600} size="sm">{industry.name}</Text><Badge size="sm">{industry.productionStatus}</Badge></Group>
      {industry.isCity && <Stack gap={3}>
        <Text fw={600} size="sm">Happiness: {industry.citySatisfaction.toFixed(0)}%</Text>
        <Progress color={industry.citySatisfaction < 40 ? "red" : industry.citySatisfaction < 70 ? "yellow" : "green"} value={industry.citySatisfaction} />
        <Text size="xs">Goods: {industry.currentCityGoods.toFixed(1)} / {industry.cityGoodsCapacity} t</Text>
        <Progress value={industry.cityGoodsCapacity > 0 ? 100 * industry.currentCityGoods / industry.cityGoodsCapacity : 0} />
      </Stack>}
      {industry.inputCargo && <Stack gap={3}>
        <Text size="xs">IN · {industry.inputCargo}: {industry.currentInputStock.toFixed(1)} / {industry.inputCapacity} t</Text>
        <Progress value={industry.inputCapacity > 0 ? 100 * industry.currentInputStock / industry.inputCapacity : 0} />
        <Button size="compact-xs" variant="light" disabled={status !== "running"} onClick={() => { if (status === "running") { industry.addInput(10); refresh(); } }}>Test: add 10 t to industry</Button>
      </Stack>}
      {industry.outputCargo && <Stack gap={3} mt="xs">
        <Text size="xs">OUT · {industry.outputCargo}: {industry.currentOutputStock.toFixed(1)} / {industry.outputCapacity} t</Text>
        <Progress value={industry.outputCapacity > 0 ? 100 * industry.currentOutputStock / industry.outputCapacity : 0} />
        <Button size="compact-xs" variant="light" disabled={status !== "running"} onClick={() => { if (status === "running") { industry.removeOutput(Math.min(10, freeStock(industry))); refresh(); } }}>Test: remove 10 t from industry</Button>
      </Stack>}
      <Text size="xs" mt="xs">Idle cost: {industry.productionLoss.toFixed(2)}</Text>
    </Card>)}
  </Stack>;
  return <>
    {host && createPortal(panel, host)}
    <AppModal opened={!!dialogIndustry} onClose={() => { setDialogTrain(null); setDialogTab("loading"); onCloseIndustry(); }} title={dialogIndustry?.name ?? "Industry"} size="lg" draggable>
      {!ready ? loadingContent : dialogIndustry && <Tabs value={dialogTab} onChange={value => {
        if (value === "loading" || value === "unloading" || value === "details") {
          setDialogTab(value);
          setDialogTrain(null);
        }
      }} keepMounted={false}>
        <Tabs.List grow>
          <Tabs.Tab value="loading">Loading</Tabs.Tab>
          <Tabs.Tab value="unloading">Unloading</Tabs.Tab>
          <Tabs.Tab value="details">Details</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="loading" pt="sm">
          <Stack gap="sm">
            <Text size="sm">Loading blocks: {dialogIndustry.loadingBlocks.join(", ") || "Not configured"}</Text>
            {dialogIndustry.outputCargo ? <>
              <Text fw={600}>{dialogIndustry.outputCargo}: {dialogIndustry.currentOutputStock.toFixed(1)} / {dialogIndustry.outputCapacity} t available</Text>
              <Progress value={dialogIndustry.outputCapacity > 0 ? 100 * dialogIndustry.currentOutputStock / dialogIndustry.outputCapacity : 0} />
              {!dialogIndustry.simulationEnabled ? <Text size="sm" c="dimmed">Industry simulation disabled.</Text> : !dialogChoices.length ? <Text size="sm" c="dimmed">No locomotive in a loading block.</Text> : trainContent}
            </> : <Text size="sm" c="dimmed">This industry does not produce cargo for loading.</Text>}
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="unloading" pt="sm">
          <Stack gap="sm">
            <Text size="sm">Unloading blocks: {dialogIndustry.unloadingBlocks.join(", ") || "Not configured"}</Text>
            {dialogIndustry.acceptedCargo.map(cargo => <Stack key={cargo} gap={3}>
              <Text size="sm">{cargo}: {dialogIndustry.inputStockFor(cargo).toFixed(1)} / {dialogIndustry.inputCapacityFor(cargo)} t</Text>
              <Progress value={dialogIndustry.inputCapacityFor(cargo) > 0 ? 100 * dialogIndustry.inputStockFor(cargo) / dialogIndustry.inputCapacityFor(cargo) : 0} />
            </Stack>)}
            {!dialogIndustry.acceptedCargo.length ? <Text size="sm" c="dimmed">This industry does not accept cargo.</Text> : !dialogIndustry.simulationEnabled ? <Text size="sm" c="dimmed">Industry simulation disabled.</Text> : !dialogChoices.length ? <Text size="sm" c="dimmed">No locomotive in an unloading block.</Text> : trainContent}
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="details" pt="sm">
          <Stack gap="sm">
            <Group justify="space-between"><Text fw={600}>Industry status</Text><Badge>{dialogIndustry.simulationEnabled ? dialogIndustry.productionStatus : "Disabled"}</Badge></Group>
            <Text size="sm">Simulation: {status}</Text>
            <Text size="sm">Cycle time: {dialogIndustry.cycleMinutes} min</Text>
            {dialogIndustry.isCity && <Card withBorder p="sm"><Text fw={600}>Citizen happiness: {dialogIndustry.citySatisfaction.toFixed(0)}%</Text><Progress mt="xs" color={dialogIndustry.citySatisfaction < 40 ? "red" : dialogIndustry.citySatisfaction < 70 ? "yellow" : "green"} value={dialogIndustry.citySatisfaction} /></Card>}
            <Text fw={600}>Required materials</Text>
            {!dialogIndustry.acceptedCargo.length && <Text size="sm" c="dimmed">No input materials required.</Text>}
            {dialogIndustry.acceptedCargo.map(cargo => {
              const need = dialogIndustry.isCity && cargoKey(cargo) === "goods" ? dialogIndustry.cityGoodsQuantity : dialogIndustry.inputQuantity;
              const stock = dialogIndustry.inputStockFor(cargo);
              const capacity = dialogIndustry.inputCapacityFor(cargo);
              return <Card key={cargo} withBorder p="sm">
                <Group justify="space-between"><Text fw={600}>{cargo}</Text><Badge color={stock < need ? "red" : "green"}>{stock < need ? "Shortage" : "Available"}</Badge></Group>
                <Text size="sm">Consumption: {need} t / cycle</Text>
                <Text size="sm">Stock: {stock.toFixed(1)} / {capacity} t</Text>
                <Progress mt="xs" value={capacity > 0 ? 100 * stock / capacity : 0} color={stock < need ? "red" : "green"} />
                <Text size="xs" mt="xs" c="dimmed">Free storage: {Math.max(0, capacity - stock).toFixed(1)} t{need > 0 ? " · Supply for " + Math.floor(stock / need) + " full cycles" : ""}</Text>
              </Card>;
            })}
            <Text fw={600}>Production</Text>
            {dialogIndustry.outputCargo ? <Card withBorder p="sm">
              <Text fw={600}>{dialogIndustry.outputCargo}</Text>
              <Text size="sm">Production: {dialogIndustry.outputQuantity} t / cycle</Text>
              <Text size="sm">Stock: {dialogIndustry.currentOutputStock.toFixed(1)} / {dialogIndustry.outputCapacity} t</Text>
              <Progress mt="xs" value={dialogIndustry.outputCapacity > 0 ? 100 * dialogIndustry.currentOutputStock / dialogIndustry.outputCapacity : 0} />
            </Card> : <Text size="sm" c="dimmed">Consumer only — no output cargo.</Text>}
            <Text size="sm">Loading blocks: {dialogIndustry.loadingBlocks.join(", ") || "Not configured"}</Text>
            <Text size="sm">Unloading blocks: {dialogIndustry.unloadingBlocks.join(", ") || "Not configured"}</Text>
            <Text size="sm">Accumulated idle cost: {dialogIndustry.productionLoss.toFixed(2)}</Text>
          </Stack>
        </Tabs.Panel>
      </Tabs>}
    </AppModal>
  </>;
}
