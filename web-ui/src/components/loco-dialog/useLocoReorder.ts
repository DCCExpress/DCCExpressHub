import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { Loco } from "@domain/types";
import { dropIndex, rowOffset } from "./locoOrder";

type Drag = {
  id: string;
  pointer: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  from: number;
  rows: { top: number; height: number }[];
};

export function useLocoReorder(
  locos: Loco[], disabled: boolean, move: (id: string, to: number) => void,
  onDraggingChange: (dragging: boolean) => void,
) {
  const viewport = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const [preview, setPreview] = useState<{ drag: Drag; to: number } | null>(null);

  function cancel() {
    drag.current = null;
    setPreview(null);
  }

  function start(e: PointerEvent<HTMLDivElement>, from: number) {
    if (!e.isPrimary || e.button !== 0 || drag.current) return;
    moved.current = false;
    if (disabled || locos.length < 2 || !list.current) return;
    const target = e.target as HTMLElement;
    if (target.closest(".mantine-Checkbox-root")) return;
    if (e.pointerType !== "mouse" && !target.closest(".loco-grip")) return;
    const top = list.current.getBoundingClientRect().top;
    const rows = Array.from(list.current.children, child => {
      const rect = child.getBoundingClientRect();
      return { top: rect.top - top, height: rect.height };
    });
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: locos[from]!.id, pointer: e.pointerId, startX: e.clientX, startY: e.clientY,
      x: e.clientX, y: e.clientY, from, rows };
  }

  function placeGhost(d: Drag) {
    if (ghost.current) {
      ghost.current.style.left = Math.max(0, Math.min(d.x + 14, window.innerWidth - ghost.current.offsetWidth)) + "px";
      ghost.current.style.top = Math.max(0, Math.min(d.y - 26, window.innerHeight - ghost.current.offsetHeight)) + "px";
    }
  }

  useLayoutEffect(() => {
    if (preview) placeGhost(preview.drag);
  }, [preview]);

  function locate(d: Drag) {
    placeGhost(d);
    const bounds = viewport.current!.getBoundingClientRect();
    const inside = d.x >= bounds.left - 10 && d.x <= bounds.right + 10 &&
      d.y >= bounds.top - 20 && d.y <= bounds.bottom + 20;
    const to = inside ? dropIndex(d.rows, d.from, d.y - list.current!.getBoundingClientRect().top) : -1;
    setPreview(current => current?.to === to && current.drag === d ? current : { drag: d, to });
    return to;
  }

  function track(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!moved.current && Math.hypot(d.x - d.startX, d.y - d.startY) < 5) return;
    moved.current = true;
    return locate(d);
  }

  const dragging = !!preview;
  useEffect(() => {
    if (!dragging) return;
    onDraggingChange(true);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    };
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
    const timer = window.setInterval(() => {
      const d = drag.current;
      const view = viewport.current;
      if (!d || !view) return;
      const rect = view.getBoundingClientRect();
      if (d.x < rect.left || d.x > rect.right || d.y < rect.top - 20 || d.y > rect.bottom + 20) return;
      const edge = Math.min(42, rect.height / 4);
      const delta = d.y < rect.top + edge ? -10 : d.y > rect.bottom - edge ? 10 : 0;
      if (delta) view.scrollTop += delta;
    }, 20);
    return () => {
      onDraggingChange(false);
      window.clearInterval(timer);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
    };
  }, [dragging, onDraggingChange]);

  useEffect(cancel, [locos, disabled]);

  function row(index: number) {
    const shift = preview && preview.to >= 0
      ? rowOffset(preview.drag.rows, preview.drag.from, preview.to, index) : 0;
    return {
      gap: preview?.drag.from === index && preview.to >= 0,
      transform: shift ? `translateY(${shift}px)` : undefined,
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => start(e, index),
      onPointerMove: track,
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        if (!d || e.pointerId !== d.pointer) return;
        const to = track(e);
        cancel();
        if (!disabled && to !== undefined && to >= 0 && to !== d.from) move(d.id, to);
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    };
  }

  function keyboardMove(index: number, delta: number) {
    const to = index + delta;
    if (disabled || drag.current || !locos[to]) return;
    move(locos[index]!.id, to);
    requestAnimationFrame(() => {
      const handle = list.current?.children[to]?.querySelector<HTMLButtonElement>(".loco-grip");
      handle?.focus({ preventScroll: true });
      handle?.closest(".loco-row")?.scrollIntoView({ block: "nearest" });
    });
  }

  return { viewport, list, ghost, preview, moved, row, keyboardMove,
    onScroll: () => { if (drag.current && moved.current) locate(drag.current); } };
}
