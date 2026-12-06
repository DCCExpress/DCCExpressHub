import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Group, NumberInput, Progress, Select, Stack, Text } from "@mantine/core";
import type { LayoutView } from "../models/editor/core/LayoutView";
import { BlockElement } from "../models/editor/elements/BlockElement";
import { IndustryElement } from "../models/editor/elements/IndustryElement";

type Props = { layout: LayoutView; invalidate: () => void };
type Order = { id: number; source: number; target: number; cargo: string; quantity: number; loco: number; stage: "pending" | "assigned" | "loaded" | "delivered"; loadingBlock: string; unloadingBlock: string; };
type CargoLot = { cargo: string; quantity: number; orderId?: number };
const cargoKey = (value: string) => value.trim().toLowerCase();

type Status = "stopped" | "running" | "paused";

type Session = { status: Status; speed: string; elapsed: number; orders: Order[]; nextOrder: number; inventory: Map<number, CargoLot[]>; cycles: Map<IndustryElement, number> };
const sessions = new WeakMap<LayoutView, Session>();
function getSession(layout: LayoutView): Session {
  let session = sessions.get(layout);
  if (!session) {
    session = { status: "stopped", speed: "60", elapsed: 0, orders: [], nextOrder: 1, inventory: new Map(), cycles: new Map() };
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

function EconomySessionPanel({ layout, invalidate }: Props) {
  const session = getSession(layout);
  const [status, setStatus] = useState<Status>(session.status);
  const [speed, setSpeed] = useState(session.speed);
  const [elapsed, setElapsed] = useState(session.elapsed);
  const [view, setView] = useState("industries");
  const [orders, setOrders] = useState<Order[]>(session.orders);
  const nextOrder = useRef(session.nextOrder);
  const inventory = useRef(session.inventory);
  const [train, setTrain] = useState<string | null>(null);
  const [amount, setAmount] = useState<number | string>(10);
  const [revision, setRevision] = useState(0);
  const elapsedRef = useRef(session.elapsed);
  const cycles = useRef(session.cycles);
  const industries = layout.getAllElements().filter((e): e is IndustryElement => e instanceof IndustryElement);
  const refresh = () => { setRevision(v => v + 1); invalidate(); };
  void revision;

  useEffect(() => {
    session.status = status;
    session.speed = speed;
    session.elapsed = elapsed;
    session.orders = orders;
    session.nextOrder = nextOrder.current;
  }, [session, status, speed, elapsed, orders]);

  useEffect(() => {
    if (status !== "running") return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.min(5, (now - last) / 1000) * Number(speed) / 60;
      last = now;
      elapsedRef.current += delta;
      for (const industry of layout.getAllElements()) {
        if (!(industry instanceof IndustryElement) || !industry.simulationEnabled) continue;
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
  }, [layout, status, speed, invalidate]);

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
  const getIndustry = (id: number) => industries.find(e => e.id === id);
  const occupiedLocos = [...new Set(blocks.map(b => b.locoAddress).filter(a => a > 0))];
  function generateOrders() {
    if (status !== "running") return;
    const next = [...orders];
    for (const target of industries) {
      if (!target.simulationEnabled || !target.inputCargo.trim() || target.inputCapacity <= 0 ||
          target.currentInputStock > target.inputCapacity * 0.4 || !resolveBlock(target.unloadingBlock)) continue;
      if (next.some(o => o.target === target.id && o.stage !== "delivered")) continue;
      for (const source of industries) {
        if (source.id === target.id || !source.simulationEnabled ||
            cargoKey(source.outputCargo) !== cargoKey(target.inputCargo) || !resolveBlock(source.loadingBlock)) continue;
        const reserved = next.filter(o => o.source === source.id && (o.stage === "pending" || o.stage === "assigned"))
          .reduce((sum, o) => sum + o.quantity, 0);
        const quantity = Math.floor(Math.min(source.currentOutputStock - reserved, target.inputCapacity - target.currentInputStock, 40));
        if (quantity <= 0) continue;
        next.push({ id: nextOrder.current++, source: source.id, target: target.id, cargo: source.outputCargo,
          quantity, loco: 0, stage: "pending", loadingBlock: source.loadingBlock, unloadingBlock: target.unloadingBlock });
        break;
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
        source.loadingBlock !== order.loadingBlock || target.unloadingBlock !== order.unloadingBlock ||
        cargoKey(source.outputCargo) !== cargoKey(order.cargo) || cargoKey(target.inputCargo) !== cargoKey(order.cargo) ||
        resolveBlock(order.loadingBlock)?.locoAddress !== order.loco ||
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
        target.unloadingBlock !== order.unloadingBlock || cargoKey(target.inputCargo) !== cargoKey(order.cargo) ||
        resolveBlock(order.unloadingBlock)?.locoAddress !== order.loco ||
        target.inputCapacity - target.currentInputStock < order.quantity) return;
    if (!takeCargo(order.loco, order.cargo, order.quantity, order.id)) return;
    target.addInput(order.quantity);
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
  const address = Number(train ?? 0);
  const trainLots = inventory.current.get(address) ?? [];
  const trainChoices = [...new Set([...occupiedLocos, ...inventory.current.keys(), ...(address > 0 ? [address] : [])])].sort((a,b) => a-b);
  const tonnes = typeof amount === "number" && Number.isFinite(amount) && amount > 0 ? amount : 0;
  const freeStock = (industry: IndustryElement) => Math.max(0, industry.currentOutputStock);
  const freeCargo = (cargo: string) => trainLots.filter(lot => lot.orderId === undefined && cargoKey(lot.cargo) === cargoKey(cargo))
    .reduce((sum, lot) => sum + lot.quantity, 0);
  function transfer(industry: IndustryElement, loading: boolean) {
    if (status !== "running" || !address || !tonnes || !industry.simulationEnabled) return;
    if (resolveBlock(loading ? industry.loadingBlock : industry.unloadingBlock)?.locoAddress !== address) return;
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
      const quantity = Math.min(tonnes, freeCargo(industry.inputCargo), Math.max(0, industry.inputCapacity - industry.currentInputStock));
      if (!industry.inputCargo.trim() || quantity <= 0 || !takeCargo(address, industry.inputCargo, quantity)) return;
      industry.addInput(quantity);
    }
    refresh();
  }
  return <Stack gap="sm" p="xs">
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
          <Text size="xs">{source?.name ?? "Missing industry"} ({order.loadingBlock}) → {target?.name ?? "Missing industry"} ({order.unloadingBlock})</Text>
          {(order.stage === "pending" || order.stage === "assigned") && <Select disabled={status !== "running"} label="Locomotive" value={order.loco ? String(order.loco) : null} clearable data={[...new Set([...occupiedLocos, ...(order.loco ? [order.loco] : [])])].map(a => ({ value: String(a), label: "#" + a }))} onChange={v => assign(order, Number(v ?? 0))} />}
          {order.stage === "assigned" && <Button mt="xs" size="xs" disabled={status !== "running" || resolveBlock(order.loadingBlock)?.locoAddress !== order.loco || !source || source.currentOutputStock < order.quantity} onClick={() => load(order)}>Confirm loading</Button>}
          {order.stage === "loaded" && <><Text size="xs">On locomotive #{order.loco}</Text><Button mt="xs" size="xs" disabled={status !== "running" || resolveBlock(order.unloadingBlock)?.locoAddress !== order.loco || !target || target.inputCapacity - target.currentInputStock < order.quantity} onClick={() => unload(order)}>Confirm unloading</Button></>}
          {(order.stage === "pending" || order.stage === "assigned") && <Button mt="xs" size="xs" variant="subtle" color="red" onClick={() => setOrders(old => old.filter(o => o.id !== order.id))}>Cancel</Button>}
        </Card>;
      })}
    </Stack>}
    {view === "trains" && <Stack gap="xs">
      {status !== "running" && <Text size="xs" c="dimmed">Start the simulation to load or unload cargo.</Text>}
      <Select label="Locomotive" data={trainChoices.map(a => ({ value: String(a), label: "#" + a }))} searchable clearable value={train} onChange={setTrain} />
      {address > 0 && <>
        <Card withBorder p="xs">
          <Text fw={600}>Cargo inventory · #{address}</Text>
          <Text size="xs" c="dimmed">Capacity: Unlimited</Text>
          {trainLots.length === 0 && <Text size="xs">Empty</Text>}
          {trainLots.map((lot, index) => <Group key={index} justify="space-between"><Text size="sm">{lot.cargo}{lot.orderId !== undefined ? " · Order #" + lot.orderId : ""}</Text><Text size="sm">{lot.quantity.toFixed(1)} t</Text></Group>)}
          <Text fw={600} size="sm">Total: {trainLots.reduce((sum, lot) => sum + lot.quantity, 0).toFixed(1)} t</Text>
        </Card>
        <Text size="xs">Current block: {blocks.filter(b => b.locoAddress === address).map(b => b.name).join(", ") || "Not tracked in a block"}</Text>
        <NumberInput label="Maximum transfer quantity (t)" min={0.1} value={amount} onChange={setAmount} />
        {industries.filter(i => i.simulationEnabled && (resolveBlock(i.loadingBlock)?.locoAddress === address || resolveBlock(i.unloadingBlock)?.locoAddress === address)).map(i => <Card key={i.id} withBorder p="xs">
          <Text fw={600} size="sm">{i.name}</Text>
          {i.outputCargo && resolveBlock(i.loadingBlock)?.locoAddress === address && <Stack gap={3} mt="xs"><Text size="xs">Loading block: {i.loadingBlock} · Available: {freeStock(i).toFixed(1)} t</Text><Button size="xs" disabled={status !== "running" || !tonnes || freeStock(i) <= 0} onClick={() => transfer(i, true)}>Load {Math.min(tonnes, freeStock(i)).toFixed(1)} t {i.outputCargo}</Button>{freeStock(i) <= 0 && <Text size="xs" c="dimmed">No output stock yet. Wait for a production cycle.</Text>}</Stack>}
          {i.inputCargo && resolveBlock(i.unloadingBlock)?.locoAddress === address && <Stack gap={3} mt="xs"><Text size="xs">Unloading block: {i.unloadingBlock} · Free storage: {Math.max(0, i.inputCapacity - i.currentInputStock).toFixed(1)} t · Free cargo: {freeCargo(i.inputCargo).toFixed(1)} t</Text><Button size="xs" disabled={status !== "running" || !tonnes || freeCargo(i.inputCargo) <= 0 || i.inputCapacity <= i.currentInputStock} onClick={() => transfer(i, false)}>Unload {Math.min(tonnes, freeCargo(i.inputCargo), Math.max(0, i.inputCapacity - i.currentInputStock)).toFixed(1)} t {i.inputCargo}</Button></Stack>}
        </Card>)}
        {!industries.some(i => i.simulationEnabled && (resolveBlock(i.loadingBlock)?.locoAddress === address || resolveBlock(i.unloadingBlock)?.locoAddress === address)) && <Stack gap={3}><Text size="xs" c="dimmed">Move the locomotive to an enabled industry loading or unloading block.</Text>{industries.map(i => <Text key={i.id} size="xs" c="dimmed">{i.name}: Load {i.loadingBlock || "not configured"} · Unload {i.unloadingBlock || "not configured"}{!i.simulationEnabled ? " · Disabled" : ""}</Text>)}</Stack>}
      </>}
    </Stack>}
    {view === "industries" && industries.map(industry => <Card key={industry.id} withBorder p="xs">
      <Group justify="space-between"><Text fw={600} size="sm">{industry.name}</Text><Badge size="sm">{industry.productionStatus}</Badge></Group>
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
}
