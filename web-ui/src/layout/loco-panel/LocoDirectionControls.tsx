import { Button, Group } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  IconPlayerStop,
  IconPlayerTrackNext,
  IconPlayerTrackPrev,
} from "@tabler/icons-react";
import type {
  Direction,
} from "@domain/types";

type LocoDirectionControlsProps = {
  speed: number;
  direction: Direction;
  disabled?: boolean;
  directionLocked?: boolean;
  onForward: () => void;
  onReverse: () => void;
  onStop: () => void;
};

export default function LocoDirectionControls({
  speed,
  direction,
  disabled = false,
  directionLocked = false,
  onForward,
  onReverse,
  onStop,
}: LocoDirectionControlsProps) {
  const { t } = useTranslation();

  return (
    <Group grow gap={4} w="100%">
      <Button
        size="md"
        variant={
          direction === "reverse"
            ? "filled"
            : "light"
        }
        disabled={disabled || directionLocked}
        leftSection={
          <IconPlayerTrackPrev size={14} />
        }
        onClick={onReverse}
      >
        {t("loco.direction.reverse")}
      </Button>

      <Button
        size="md"
        variant={speed > 0 ? "light" : "filled"}
        color="yellow"
        disabled={disabled}
        leftSection={
          <IconPlayerStop size={14} />
        }
        onClick={onStop}
      >
        {t("loco.direction.stop")}
      </Button>

      <Button
        size="md"
        variant={
          direction === "forward"
            ? "filled"
            : "light"
        }
        disabled={disabled || directionLocked}
        rightSection={
          <IconPlayerTrackNext size={14} />
        }
        onClick={onForward}
      >
        {t("loco.direction.forward")}
      </Button>
    </Group>
  );
}
