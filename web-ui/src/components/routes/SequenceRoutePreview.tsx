import { useLayoutEffect, useRef } from "react";
import { ActionIcon, Group, Text, Tooltip } from "@mantine/core";
import { IconFocus2, IconMinus, IconPlus } from "@tabler/icons-react";
import { LayoutView } from "@/models/editor/core/LayoutView";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import type { PersistedRouteTableEntry } from "@/services/clientRouteGraphCache";

export default function SequenceRoutePreview({ layout, selected }: {
  layout: LayoutView;
  selected: PersistedRouteTableEntry;
}) {
  const mt = useMovementTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const control = useRef<(factor: number) => void>(() => {});
  useLayoutEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    // A private copy keeps navigation and route highlights off the live layout.
    const preview = LayoutView.fromJSON(JSON.parse(JSON.stringify(layout)));
    preview.buttons.visible = false;
    const tracks = preview.getTrackElements();
    if (!tracks.length) return;
    preview.setPlannedRoutes(selected.blockPath.slice(1).map((block, i) => ({
      fromBlockId: selected.blockPath[i]!.id,
      toBlockId: block.id,
      turnoutStates: selected.turnoutStates,
    })));
    const gridSize = preview.gridSize;
    const ids = new Set(selected.blockPath.map(b => b.id));
    const active = tracks.filter(t => t.plannedConnectionIndices.length || ids.has(t.id));
    const blocks = active.filter(t => ids.has(t.id));
    const bounds = (active.some(t => t.plannedConnectionIndices.length) ? active : tracks).map(t => t.getBounds());
    const left = Math.min(...bounds.map(b => b.x)) * gridSize;
    const top = Math.min(...bounds.map(b => b.y)) * gridSize;
    const right = Math.max(...bounds.map(b => b.x + b.width)) * gridSize;
    const bottom = Math.max(...bounds.map(b => b.y + b.height)) * gridSize;
    let x = 0, y = 0, scale = 1, fit = 1, frame = 0;
    const draw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        ctx.resetTransform();
        ctx.clearRect(0, 0, el.width, el.height);
        const ratio = el.width / el.clientWidth;
        ctx.setTransform(scale * ratio, 0, 0, scale * ratio, x * ratio, y * ratio);
        ctx.fillStyle = "rgba(49, 225, 146, 0.21)";
        for (const t of active) {
          const b = t.getBounds();
          ctx.fillRect(b.x * gridSize, b.y * gridSize, b.width * gridSize, b.height * gridSize);
        }
        preview.draw(ctx, {
          gridSize, locos: [], darkMode: true, showBlockNames: true, showBuildings: false,
          showLabels: false, showEconomyCards: false, showSensorAddress: false,
          showSignalAddress: false, showTurnoutAddress: true, showOccupancySensorAddress: false,
        });
        // Keep route labels legible at the overview scale, including vertical blocks.
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.font = "bold 13px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const block of blocks) {
          const b = block.getBounds();
          const cx = x + (b.x + b.width / 2) * gridSize * scale;
          const cy = y + (b.y + b.height / 2) * gridSize * scale;
          const label = block.name || "#" + block.id;
          const w = Math.min(145, ctx.measureText(label).width + 16);
          ctx.fillStyle = block.id === selected.fromBlockId ? "#1864ab" :
            block.id === selected.toBlockId ? "#087f5b" : "#374151";
          ctx.beginPath();
          ctx.roundRect(cx - w / 2, cy - 10, w, 20, 5);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.fillText(label, cx, cy, w - 12);
        }
      });
    };
    const reset = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
      fit = scale = Math.min(1.6, (w - 40) / (right - left), (h - 40) / (bottom - top));
      x = (w - scale * (left + right)) / 2;
      y = (h - scale * (top + bottom)) / 2;
      draw();
    };
    const zoom = (factor: number, cx = el.clientWidth / 2, cy = el.clientHeight / 2) => {
      if (!factor) return reset();
      const next = Math.max(fit / 3, Math.min(5, scale * factor));
      x = cx - (cx - x) * next / scale;
      y = cy - (cy - y) * next / scale;
      scale = next;
      draw();
    };
    control.current = zoom;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.offsetX, event.offsetY);
    };
    let drag: { id: number; dx: number; dy: number } | undefined;
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, dx: e.clientX - x, dy: e.clientY - y };
      el.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      x = e.clientX - drag.dx;
      y = e.clientY - drag.dy;
      draw();
    };
    const end = () => { drag = undefined; el.style.cursor = "grab"; };
    const observer = new ResizeObserver(reset);
    observer.observe(el);
    reset();
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", end);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("lostpointercapture", end);
    };
  }, [layout, selected]);

  const button = (key: string, factor: number, icon: React.ReactNode) =>
    <Tooltip label={mt(key)}><ActionIcon aria-label={mt(key)} variant="light"
      onClick={() => control.current(factor)}>{icon}</ActionIcon></Tooltip>;
  return <>
    <Group justify="space-between" gap="xs">
      <Text size="xs" style={{ flex: 1, maxHeight: 52, overflowY: "auto" }}>
        {selected.turnoutStates.map(state =>
          `#${state.address} ${mt(state.closed ? "sequenceClosed" : "sequenceThrown")}`).join(" · ")}
      </Text>
      <Group gap={5} wrap="nowrap">
        {button("sequenceZoomOut", 0.75, <IconMinus size={17}/>)}
        {button("sequenceZoomIn", 1 / 0.75, <IconPlus size={17}/>)}
        {button("sequenceFit", 0, <IconFocus2 size={17}/>)}
      </Group>
    </Group>
    <canvas ref={canvas} aria-label={mt("sequencePathPreview")}
      style={{ display: "block", width: "100%", height: "clamp(200px, 62dvh, 760px)",
        background: "#272a2e", borderRadius: 8, cursor: "grab", touchAction: "none" }} />
  </>;
}
