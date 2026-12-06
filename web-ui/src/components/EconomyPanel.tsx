import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Group, Progress, Select, Stack, Text } from "@mantine/core";
import type { LayoutView } from "../models/editor/core/LayoutView";
import { IndustryElement } from "../models/editor/elements/IndustryElement";

type Props = { layout: LayoutView; invalidate: () => void };
type Status = "stopped" | "running" | "paused";

export default function EconomyPanel({ layout, invalidate }: Props) {
  const [status, setStatus] = useState<Status>("stopped");
  const [speed, setSpeed] = useState("60");
  const [elapsed, setElapsed] = useState(0);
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
    for (const industry of industries) industry.resetProduction();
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
    {industries.map(industry => <Card key={industry.id} withBorder p="xs">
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
