import { Badge, Paper, UnstyledButton } from "@mantine/core";
import { IconGripVertical } from "@tabler/icons-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useMovementTranslation } from "./movementI18n";
import "./EventSteps.css";

type Drag = { from: number; to: number; pointer: number; y: number; x: number };

export default function EventSteps({ children, onMove, readOnly }: {
  readOnly: boolean;
  children: ReactNode[];
  onMove: (from: number, to: number) => void;
}) {
  const mt = useMovementTranslation();
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [marker, setMarker] = useState<{ from: number; to: number } | null>(null);

  function cancel() {
    drag.current = null;
    setMarker(null);
  }

  function locate(d: Drag) {
    const root = grid.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const rows = root.querySelectorAll<HTMLElement>(".event-step-row");
    const to = d.x < rect.left || d.x > rect.right || d.y < rect.top - 16 || d.y > rect.bottom + 16
      ? -1 : Array.from(rows).findIndex(row => row.getBoundingClientRect().bottom + 5 >= d.y);
    if (to !== d.to) {
      d.to = to;
      setMarker({ from: d.from, to });
    }
  }

  const dragging = marker !== null;
  useEffect(() => {
    if (!dragging) return;
    const viewport = grid.current?.closest<HTMLElement>(".mantine-ScrollArea-viewport");
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    window.addEventListener("keydown", escape, true);
    const timer = window.setInterval(() => {
      const d = drag.current;
      if (!d || !viewport) return;
      const rect = viewport.getBoundingClientRect();
      const delta = d.y < rect.top + 32 ? -12 : d.y > rect.bottom - 32 ? 12 : 0;
      if (delta) {
        viewport.scrollTop += delta;
        locate(d);
      }
    }, 24);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("keydown", escape, true);
    };
  }, [dragging]);

  function track(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    d.x = e.clientX;
    d.y = e.clientY;
    locate(d);
    return d;
  }

  if (!children.length) return null;
  return <div ref={grid} className="event-steps">
    {children.map((child, index) => {
      const label = mt("evtDrag", { step: index + 1 });
      const number = <Badge size="sm" color="blue" variant="light" miw={21} px={5}>{index + 1}</Badge>;
      return <Paper key={index} withBorder radius="md" p="xs" className="event-step-row"
        data-source={marker?.from === index || undefined}
        data-insert={marker?.to === index && marker.from !== index ? (marker.from < index ? "after" : "before") : undefined}>
        {readOnly ? number : <UnstyledButton className="event-step-handle" aria-label={label} title={label}
          style={{ cursor: dragging ? "grabbing" : "grab", touchAction: "none" }}
          onPointerDown={e => {
            if (children.length < 2 || !e.isPrimary || e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { from: index, to: index, pointer: e.pointerId, x: e.clientX, y: e.clientY };
            setMarker({ from: index, to: index });
          }}
          onPointerMove={track}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
          onPointerUp={e => {
            const d = track(e);
            cancel();
            if (d && d.to >= 0 && d.to !== d.from) onMove(d.from, d.to);
          }}
          onKeyDown={e => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            const to = index + (e.key === "ArrowUp" ? -1 : 1);
            if (to < 0 || to >= children.length) return;
            onMove(index, to);
            grid.current?.querySelectorAll<HTMLButtonElement>(".event-step-handle")[to]?.focus();
          }}>
          <IconGripVertical size={18}/>
          {number}
        </UnstyledButton>}
        {child}
      </Paper>;
    })}
  </div>;
}
