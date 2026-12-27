import { Button, FocusTrap, Group, Paper, Portal, Text } from "@mantine/core";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import type { ScreenshotRect } from "@/services/screenshot";

type Props = {
  onSelect: (rect: ScreenshotRect) => void;
  onCancel: () => void;
  onEmergencyStop: () => void;
};

export default function ScreenshotSelection({ onSelect, onCancel, onEmergencyStop }: Props) {
  const { t } = useTranslation();
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const [rect, setRect] = useState<ScreenshotRect | null>(null);

  useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("resize", onCancel);
    window.addEventListener("blur", onCancel);
    return () => {
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("resize", onCancel);
      window.removeEventListener("blur", onCancel);
    };
  }, [onCancel]);

  function area(event: PointerEvent<HTMLDivElement>) {
    const origin = start.current;
    if (origin?.id !== event.pointerId) return null;
    const x = Math.max(0, Math.min(window.innerWidth, event.clientX));
    const y = Math.max(0, Math.min(window.innerHeight, event.clientY));
    return {
      x: Math.min(origin.x, x), y: Math.min(origin.y, y),
      width: Math.abs(x - origin.x), height: Math.abs(y - origin.y),
    };
  }

  return (
    <Portal>
      <div data-screenshot-exclude style={{ position: "fixed", inset: 0, zIndex: 500,
        cursor: "crosshair", touchAction: "none", userSelect: "none", overflow: "hidden",
        background: rect ? "transparent" : "rgba(0, 0, 0, 0.32)" }}
        onContextMenu={event => { event.preventDefault(); onCancel(); }}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary || start.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        }}
        onPointerMove={event => {
          const next = area(event);
          if (next) setRect(next);
        }}
        onPointerUp={event => {
          const next = area(event);
          if (!next) return;
          start.current = null;
          if (next.width >= 3 && next.height >= 3) onSelect(next);
          else setRect(null);
        }}
        onLostPointerCapture={event => {
          if (start.current?.id === event.pointerId) onCancel();
        }}
      >
        {rect && <div style={{ position: "absolute", left: rect.x, top: rect.y,
          width: rect.width, height: rect.height, pointerEvents: "none",
          outline: "2px solid var(--mantine-color-cyan-4)", boxShadow: "0 0 0 100vmax rgba(0, 0, 0, 0.48)" }}>
          <Text size="xs" fw={600} bg="dark.8" c="white" px={6} py={2}
            style={{ position: "absolute", top: rect.y >= 32 ? -28 : 4, whiteSpace: "nowrap",
              left: Math.min(0, window.innerWidth - rect.x - 104), borderRadius: 4 }}>
            {Math.round(rect.width)} × {Math.round(rect.height)}
          </Text>
        </div>}
        <Paper withBorder shadow="md" px="sm" py={6} radius="md"
          style={{ position: "absolute", left: "50%", top: 12, transform: "translateX(-50%)",
            width: "max-content", maxWidth: "96vw", pointerEvents: "none" }}>
          <Group gap="xs" justify="center">
            <Text size="sm" fw={500} role="status">{t("ui.screenshotDrag")}</Text>
            <FocusTrap>
              <Group gap="xs" style={{ pointerEvents: "auto" }} onPointerDown={event => event.stopPropagation()}>
                <Button size="compact-sm" variant="default" data-autofocus onClick={onCancel}>{t("ui.cancel")}</Button>
                <Button size="compact-sm" color="red" onClick={() => { onEmergencyStop(); onCancel(); }}>
                  {t("ui.estop")}
                </Button>
              </Group>
            </FocusTrap>
          </Group>
        </Paper>
      </div>
    </Portal>
  );
}
