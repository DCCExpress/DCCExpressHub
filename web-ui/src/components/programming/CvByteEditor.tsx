import { Badge, Group } from "@mantine/core";
import "./CvByteEditor.css";

export function BitEditor({
  value,
  onChange,
  disabled = false,
}: {
  value: number | null;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="cv-bits">
      {Array.from({ length: 8 }, (_, index) => {
        const bit = 7 - index;
        const mask = 1 << bit;
        const active = value !== null && (value & mask) !== 0;
        return (
          <button
            key={bit}
            type="button"
            className="cv-bit"
            aria-label={`Bit ${bit}`}
            aria-pressed={value === null ? undefined : active}
            disabled={disabled || value === null}
            onClick={() => {
              if (value !== null && !disabled) onChange(value ^ mask);
            }}
          >
            <span>b{bit}</span>
            <strong>{value === null ? "—" : active ? "1" : "0"}</strong>
          </button>
        );
      })}
    </div>
  );
}

export function CvValueFormats({ value }: { value: number }) {
  const normalized = Number.isFinite(value)
    ? Math.max(0, Math.min(255, Math.trunc(value)))
    : 0;

  const hex = `0x${normalized.toString(16).toUpperCase().padStart(2, "0")}`;

  const binary = normalized.toString(2).padStart(8, "0");

  return (
    <Group gap="xs" wrap="wrap">
      <Badge variant="outline">DEC {normalized}</Badge>
      <Badge variant="outline">HEX {hex}</Badge>
      <Badge variant="outline" ff="monospace">
        BIN {binary}
      </Badge>
    </Group>
  );
}
