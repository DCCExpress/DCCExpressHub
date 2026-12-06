import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Group, Progress, Select, Stack, Text } from "@mantine/core";
import type { LayoutView } from "../models/editor/core/LayoutView";
import { BlockElement } from "../models/editor/elements/BlockElement";
import { IndustryElement } from "../models/editor/elements/IndustryElement";

type Props = { layout: LayoutView; invalidate: () => void };
type Order = { id: number; source: number; target: number; cargo: string; quantity: number; loco: number; stage: "pending" | "assigned" | "loaded" | "delivered"; loadingBlock: string; unloadingBlock: string; };
const cargoKey = (value: string) => value.trim().toLowerCase();

type Status = "stopped" | "running" | "paused";

export default function EconomyPanel({ layout, invalidate }: Props) {
  const [status, setStatus] = useState<Status>("stopped");
  const [speed, setSpeed] = useState("60");
  const [elapsed, setElapsed] = useState(0);
  const [view, setView] = useState("industries");
  const [orders, setOrders] = useState<Order[]>([]);
  const nextOrder = useRef(1);
  const [revision, setRevision] = useState(0);
  const elapsedRef = useRef(0);
  const cycles = useRef(new Map<IndustryElement, number>());
  const industries = layout.getAllElements().filter((e): e is IndustryElement => e instanceof IndustryElement);
  const refresh = () => { setRevision(v => v + 1); invalidate(); };
  void revision;

  useEffect(() => {
    setStatus("stopped");
    elapsedRef.current = 0;
    setElapsed(0);
    cycles.current.clear();
    setOrders([]);
    nextOrder.current = 1;
  }, [layout]);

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
    if (order.stage !== "pending" && order.stage !== "assigned") return;
    if (address && orders.some(o => o.id !== order.id && o.loco === address && o.stage !== "delivered")) return;
    setOrders(old => old.map(o => o.id === order.id ? { ...o, loco: address, stage: address ? "assigned" : "pending" } : o));
  }
  function load(order: Order) {
    const source = getIndustry(order.source);
    const target = getIndustry(order.target);
    if (order.stage !== "assigned" || !source || !target || !source.simulationEnabled || !target.simulationEnabled ||
        source.loadingBlock !== order.loadingBlock || target.unloadingBlock !== order.unloadingBlock ||
        cargoKey(source.outputCargo) !== cargoKey(order.cargo) || cargoKey(target.inputCargo) !== cargoKey(order.cargo) ||
        resolveBlock(order.loadingBlock)?.locoAddress !== order.loco ||
        source.currentOutputStock < order.quantity) return;
    source.removeOutput(order.quantity);
    setOrders(old => old.map(o => o.id === order.id ? { ...o, stage: "loaded" } : o));
    refresh();
  }
  function unload(order: Order) {
    const target = getIndustry(order.target);
    if (order.stage !== "loaded" || !target || !target.simulationEnabled ||
        target.unloadingBlock !== order.unloadingBlock || cargoKey(target.inputCargo) !== cargoKey(order.cargo) ||
        resolveBlock(order.unloadingBlock)?.locoAddress !== order.loco ||
        target.inputCapacity - target.currentInputStock < order.quantity) return;
    target.addInput(order.quantity);
    setOrders(old => old.map(o => o.id === order.id ? { ...o, stage: "delivered" } : o));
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
    <Group grow><Button variant={view === "industries" ? "filled" : "light"} onClick={() => setView("industries")}>Industries</Button><Button variant={view === "orders" ? "filled" : "light"} onClick={() => setView("orders")}>Orders ({orders.filter(o => o.stage !== "delivered").length})</Button></Group>
    {view === "orders" && <Stack gap="xs">
      <Button variant="light" onClick={generateOrders}>Generate orders</Button>
      {orders.length === 0 && <Text size="xs" c="dimmed">No orders. A consumer below 40% stock needs a matching producer with stock and configured loading/unloading blocks.</Text>}
      {orders.map(order => {
        const source = getIndustry(order.source);
        const target = getIndustry(order.target);
        return <Card key={order.id} withBorder p="xs">
          <Group justify="space-between"><Text fw={600} size="sm">#{order.id} · {order.cargo} · {order.quantity} t</Text><Badge>{order.stage}</Badge></Group>
          <Text size="xs">{source?.name ?? "Missing industry"} ({order.loadingBlock}) → {target?.name ?? "Missing industry"} ({order.unloadingBlock})</Text>
          {(order.stage === "pending" || order.stage === "assigned") && <Select label="Locomotive" value={order.loco ? String(order.loco) : null} clearable data={[...new Set([...occupiedLocos, ...(order.loco ? [order.loco] : [])])].filter(a => !orders.some(o => o.id !== order.id && o.loco === a && o.stage !== "delivered")).map(a => ({ value: String(a), label: "#" + a }))} onChange={v => assign(order, Number(v ?? 0))} />}
          {order.stage === "assigned" && <Button mt="xs" size="xs" disabled={resolveBlock(order.loadingBlock)?.locoAddress !== order.loco || !source || source.currentOutputStock < order.quantity} onClick={() => load(order)}>Confirm loading</Button>}
          {order.stage === "loaded" && <><Text size="xs">On locomotive #{order.loco}</Text><Button mt="xs" size="xs" disabled={resolveBlock(order.unloadingBlock)?.locoAddress !== order.loco || !target || target.inputCapacity - target.currentInputStock < order.quantity} onClick={() => unload(order)}>Confirm unloading</Button></>}
          {(order.stage === "pending" || order.stage === "assigned") && <Button mt="xs" size="xs" variant="subtle" color="red" onClick={() => setOrders(old => old.filter(o => o.id !== order.id))}>Cancel</Button>}
        </Card>;
      })}
    </Stack>}
    {view === "industries" && industries.map(industry => <Card key={industry.id} withBorder p="xs">
      <Group justify="space-between"><Text fw={600} size="sm">{industry.name}</Text><Badge size="sm">{industry.productionStatus}</Badge></Group>
      {industry.inputCargo && <Stack gap={3}>
        <Text size="xs">IN · {industry.inputCargo}: {industry.currentInputStock.toFixed(1)} / {industry.inputCapacity} t</Text>
        <Progress value={industry.inputCapacity > 0 ? 100 * industry.currentInputStock / industry.inputCapacity : 0} />
        <Button size="compact-xs" variant="light" onClick={() => { industry.addInput(10); refresh(); }}>+10 t</Button>
      </Stack>}
      {industry.outputCargo && <Stack gap={3} mt="xs">
        <Text size="xs">OUT · {industry.outputCargo}: {industry.currentOutputStock.toFixed(1)} / {industry.outputCapacity} t</Text>
        <Progress value={industry.outputCapacity > 0 ? 100 * industry.currentOutputStock / industry.outputCapacity : 0} />
        <Button size="compact-xs" variant="light" onClick={() => { industry.removeOutput(10); refresh(); }}>−10 t</Button>
      </Stack>}
      <Text size="xs" mt="xs">Idle cost: {industry.productionLoss.toFixed(2)}</Text>
    </Card>)}
  </Stack>;
}
