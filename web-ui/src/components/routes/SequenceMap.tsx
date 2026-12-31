import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Group, Tooltip } from "@mantine/core";
import { IconAlertTriangleFilled, IconFocus2, IconMinus, IconPlus } from "@tabler/icons-react";
import { blockSensorWarnings, type TurnoutAddressWarning } from "@/services/layoutIntegrity";
import { useTranslation } from "react-i18next";
import { useShowLayoutWarnings } from "@/context/EditorSettingsContext";
import { useMovementTranslation } from "@/components/movement/movementI18n";
import { ELEMENT_TYPES } from "@/domain/layout/elementTypes";
import type { LayoutView } from "@/models/editor/core/LayoutView";
import { BlockElement } from "@/models/editor/elements/BlockElement";
import { TrackStraightElement } from "@/models/editor/elements/TrackStraightElement";
import { getFreshClientRouteGraphResult, type PersistedRouteTableEntry as Route } from "@/services/clientRouteGraphCache";
import { RouteRevision } from "./RouteIssue";
import { createSequenceMapTrace, sequenceMapCopy } from "./sequenceMapTrace";

type Camera = { x: number; y: number; scale: number };
type Visit = { blockId: number; returning: boolean };
type Props = {
  layout: LayoutView;
  blockName: (id: number) => string;
  visits: Visit[];
  current: number | undefined;
  selected: number;
  choices: Map<number, Route[]>;
  routes: Route[];
  surveyColors?: Map<Route, string>;
  warnings: TurnoutAddressWarning[];
  preview: Route | undefined;
  reversePreview: boolean;
  invalid: Set<number>;
  pick: (id: number) => void;
  inspect: (index: number) => void;
  hover: (route?: Route) => void;
};

function makeMap(layout: LayoutView) {
  // Keep drawing state local. The map has no live layout controls or commands.
  const copy = sequenceMapCopy(layout);
  const blocks = copy.blocks.elements.filter((b): b is BlockElement => b instanceof BlockElement);
  const rails = copy.track.elements
    .filter(t => t.type !== ELEMENT_TYPES.CLOCK)
    .map(t => t.type === ELEMENT_TYPES.TRACK_DIRECTION
      ? Object.assign(new TrackStraightElement(t.x, t.y), { rotation: t.rotation }) : t)
    .sort((a, b) => Number(a.type === ELEMENT_TYPES.TRACK_BRIDGE) - Number(b.type === ELEMENT_TYPES.TRACK_BRIDGE));
  const bounds = [...rails, ...blocks].map(t => t.getBounds());
  const grid = copy.gridSize;
  const left = Math.min(...bounds.map(b => b.x)), top = Math.min(...bounds.map(b => b.y));
  const right = Math.max(...bounds.map(b => b.x + b.width)), bottom = Math.max(...bounds.map(b => b.y + b.height));
  const trace = createSequenceMapTrace(copy, getFreshClientRouteGraphResult(layout)?.graph);
  const paths = new WeakMap<Route, { x: number; y: number }[]>();
  function points(route: Route) {
    let path = paths.get(route);
    if (!path) {
      path = trace(route)
        .map(({ rail }) => ({ x: rail.x + 0.5, y: rail.y + 0.5 }));
      paths.set(route, path);
    }
    return path;
  }
  return { blocks, rails, grid, left, top, right, bottom, points };
}

export default function SequenceMap({ layout, blockName, visits, current, selected,
  choices, routes, warnings, preview, reversePreview, invalid, pick, inspect, hover, surveyColors }: Props) {
  const mt = useMovementTranslation();
  const revision = useContext(RouteRevision);
  const map = useMemo(() => makeMap(layout), [layout, revision]);
  const { i18n } = useTranslation();
  const showWarnings = useShowLayoutWarnings();
  const blockWarnings = useMemo(() => new Map(blockSensorWarnings(layout.getAllElements())
    .map(w => [w.element.id, w.message])), [layout, revision, i18n.resolvedLanguage]);
  const missingPaths = [...new Set(preview ? [...routes, preview] : routes)]
    .filter(route => !map.points(route).length);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [view, setView] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const control = useRef<(factor: number) => void>(() => {});
  useLayoutEffect(() => {
    const el = canvas.current!;
    const container = el.parentElement!;
    let fit = 1;
    const reset = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h || !map.blocks.length) return;
      const ratio = Math.min(3, window.devicePixelRatio || 1);
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
      fit = Math.max(0.1, Math.min(64, (w - 58) / (map.right - map.left), (h - 78) / (map.bottom - map.top)));
      setView({ x: (w - fit * (map.left + map.right)) / 2,
        y: (h - fit * (map.top + map.bottom)) / 2, scale: fit });
    };
    const zoom = (factor: number, x = el.clientWidth / 2, y = el.clientHeight / 2) => {
      if (!factor) return reset();
      setView(v => {
        const scale = Math.max(fit / 2, Math.min(150, v.scale * factor));
        return { x: x - (x - v.x) * scale / v.scale, y: y - (y - v.y) * scale / v.scale, scale };
      });
    };
    control.current = zoom;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - rect.left, e.clientY - rect.top);
    };
    const observer = new ResizeObserver(reset);
    observer.observe(el);
    reset();
    container.addEventListener("wheel", wheel, { passive: false });
    return () => { observer.disconnect(); container.removeEventListener("wheel", wheel); };
  }, [map]);

  useLayoutEffect(() => {
    const el = canvas.current!;
    const context = el.getContext("2d");
    if (!context || !el.clientWidth) return;
    const ctx = context;
    const ratio = el.width / el.clientWidth;
    const { x, y, scale } = view;
    ctx.resetTransform();
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.setTransform(scale * ratio / map.grid, 0, 0, scale * ratio / map.grid, x * ratio, y * ratio);
    const options = { gridSize: map.grid, locos: [], darkMode: true, showTurnoutAddress: false,
      showSection: false, showOccupancySensorAddress: false, showSignalAddress: false, showSensorAddress: false };
    for (const rail of map.rails) rail.draw(ctx, options);
    ctx.setTransform(ratio, 0, 0, ratio, x * ratio, y * ratio);
    ctx.lineJoin = ctx.lineCap = "round";
    function paint(route: Route, color: string, reverse = false) {
      const path = reverse ? [...map.points(route)].reverse() : map.points(route);
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = Math.max(3, Math.min(7, scale * 0.17));
      ctx.beginPath();
      for (const p of path) ctx.lineTo(p.x * scale, p.y * scale);
      ctx.stroke();
      for (let i = 2; i < path.length - 1; i += Math.max(3, Math.ceil(86 / scale))) {
        const a = path[i - 1]!, b = path[i]!;
        if (a.x === b.x && a.y === b.y) continue;
        ctx.save();
        ctx.translate(b.x * scale, b.y * scale);
        ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
        ctx.beginPath();
        ctx.moveTo(6, 0); ctx.lineTo(-5, -6); ctx.lineTo(-5, 6);
        ctx.fill();
        ctx.restore();
      }
    }
    for (const route of routes) paint(route, surveyColors?.get(route) ?? "#399aff");
    if (preview) paint(preview, "#69f7a2", reversePreview);
  }, [map, view, routes, preview, reversePreview, surveyColors]);

  const tool = (label: string, factor: number, icon: React.ReactNode) =>
    <Tooltip label={mt(label)}><ActionIcon aria-label={mt(label)} color="dark" variant="filled"
      onClick={() => control.current(factor)}>{icon}</ActionIcon></Tooltip>;
  return <div style={{ position: "relative", height: "100%", overflow: "hidden", borderRadius: 8,
    background: "#1c2026", isolation: "isolate" }} role="group" aria-label={mt(surveyColors ? "mapTab" : "sequenceMapTitle")}>
    <canvas ref={canvas} style={{ display: "block", width: "100%", height: "100%", touchAction: "none", cursor: "grab" }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX - view.x, y: e.clientY - view.y };
        e.currentTarget.style.cursor = "grabbing";
      }}
      onPointerMove={e => {
        if (drag.current?.id !== e.pointerId) return;
        setView({ scale: view.scale, x: e.clientX - drag.current.x, y: e.clientY - drag.current.y });
      }}
      onLostPointerCapture={e => { drag.current = null; e.currentTarget.style.cursor = "grab"; }}/>
    {showWarnings && warnings.map(warning => <Tooltip key={warning.id} label={warning.message} multiline maw={300}>
      <IconAlertTriangleFilled size={18} color="#ffd43b" aria-label={warning.message}
        style={{ position: "absolute", transform: "translate(-50%, -50%)", filter: "drop-shadow(0 1px 2px black)",
          left: view.x + (warning.x + 0.5) * view.scale, top: view.y + (warning.y + 0.5) * view.scale }}/>
    </Tooltip>)}
    {!!missingPaths.length && <div role="alert" style={{ position: "absolute", zIndex: 3, bottom: 8, left: 8,
      right: 8, maxHeight: "24%", overflow: "auto", padding: 6, borderRadius: 6, fontSize: 13,
      background: "#52250b", color: "#ffe8a3" }}>
      {missingPaths.map((route, i) => <div key={i}>
        {mt("sequenceMapTraceMissing", { path: route.blockPath.map(b => blockName(b.id)).join(" → ") })}
      </div>)}
    </div>}
    {map.blocks.map(block => {
      const id = block.id, b = block.getBounds();
      const targets = choices.get(id);
      const numbers = visits.flatMap((v, i) => v.blockId === id ? [i] : []);
      const name = blockName(id);
      const sensorWarning = showWarnings ? blockWarnings.get(id) : undefined;
      const vertical = b.height > b.width;
      const thickness = Math.max(11, Math.min(38, view.scale - (view.scale < 16 ? 1 : 2)));
      const length = Math.max(36, Math.min(150, Math.max(b.width, b.height) * view.scale - 4));
      const color = invalid.has(id) ? "#ff7575" : targets ? "#54e99a" : current === id ? "#ffad52" : "#828d9d";
      return <div key={id} style={{ position: "absolute",
        left: view.x + (b.x + b.width / 2) * view.scale, top: view.y + (b.y + b.height / 2) * view.scale,
        transform: "translate(-50%, -50%)", zIndex: numbers.includes(selected) ? 2 : 1 }}>
        <button type="button" disabled={!targets} aria-label={name} title={sensorWarning ?? name}
          aria-description={sensorWarning}
          onClick={() => pick(id)} onPointerEnter={() => hover(targets?.length === 1 && current !== undefined ? targets[0] : undefined)}
          onPointerLeave={() => hover()}
          style={{ display: "flex", alignItems: "center", justifyContent: "center",
            borderRadius: 5, border: (thickness < 21 ? "1px" : "2px") + " solid " + color,
            cursor: targets ? "pointer" : "default", background: current === id ? "#a4480e" : numbers.length ? "#165490" : "#20252c",
            color: targets || numbers.length ? "white" : "#adb5bd", fontWeight: 700,
            fontSize: Math.max(9, Math.min(13, thickness - 4)), lineHeight: 1, padding: 0,
            width: vertical ? thickness : length, height: vertical ? length : thickness }}>
          <span style={{ maxInlineSize: length - 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            writingMode: vertical ? "vertical-rl" : undefined, transform: vertical ? "rotate(180deg)" : undefined }}>{name}</span>
        </button>
        {sensorWarning && <IconAlertTriangleFilled color="#ffd43b" size={15} aria-hidden
          style={{ position: "absolute", right: -5, top: -5, filter: "drop-shadow(0 1px 2px black)", pointerEvents: "none" }}/>}
        {!!numbers.length && <div style={{ display: "flex", gap: 2, position: "absolute",
          ...(vertical ? { [block.y > (map.top + map.bottom) / 2 ? "bottom" : "top"]: "100%",
            left: "50%", transform: "translateX(-50%)", flexDirection: "column" }
            : { top: "50%", [block.x > (map.left + map.right) / 2 ? "right" : "left"]: "100%",
              transform: "translateY(-50%)" }) }} title={numbers.map(i => i + 1).join(", ")}>
          {numbers.slice(0, 3).map(i => <button key={i} type="button" onClick={() => inspect(i)}
            aria-label={mt("sequenceMapVisit", { number: i + 1, block: name })}
            style={{ cursor: "pointer", borderRadius: 12, padding: "1px 5px", minWidth: 20, font: "bold 12px system-ui",
              color: "white", background: visits[i]?.returning ? "#7541ba" : "#14599f",
              border: i === selected ? "1px solid white" : "1px solid #222" }}>{i + 1}</button>)}
          {numbers.length > 3 && <button type="button" onClick={() => inspect(numbers.at(-1)!)}
            style={{ color: "white", background: "#364252", border: 0, borderRadius: 10, cursor: "pointer" }}>+{numbers.length - 3}</button>}
        </div>}
      </div>;
    })}
    <Group gap={4} style={{ position: "absolute", left: 8, top: 8, zIndex: 3 }}>
      {tool("sequenceZoomOut", 0.75, <IconMinus size={16}/>)}
      {tool("sequenceZoomIn", 1 / 0.75, <IconPlus size={16}/>)}
      {tool("sequenceFit", 0, <IconFocus2 size={16}/>)}
    </Group>
  </div>;
}
