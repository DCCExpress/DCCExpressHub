import { useTranslation } from "react-i18next";
import i18next from "i18next";
import { Button } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";

import { wsApi } from "../../services/wsApi";

type LocoEmergencyButtonProps = {
  compact?: boolean;
  emergencyStop: boolean;
  onToggle: () => void;
};

export default function LocoEmergencyButton({
  compact = false,
  emergencyStop,
  onToggle,
}: LocoEmergencyButtonProps) {
  useTranslation();
  const handleClick = () => {
    if (emergencyStop) {
      // The backend DCC-EX wrapper treats the same emergencyStop command as
      // a safe toggle while paused: ESTOPALL first, then ESTOP_RESUME.
      wsApi.emergencyStop();
      return;
    }

    onToggle();
  };

  return (
    <Button
      size={compact ? "compact-sm" : "lg"}
      mih={compact ? 36 : undefined}
      fullWidth={!compact}
      color={emergencyStop || compact ? "red" : "gray"}
      variant={compact && !emergencyStop ? "light" : "filled"}
      className={emergencyStop ? "blinkBadge" : ""}
      leftSection={
        <IconAlertTriangle size={14} />
      }
      onClick={handleClick}
    >
      {emergencyStop ? i18next.t("ui.resume") : i18next.t(compact ? "ui.estop" : "ui.emergency")}
    </Button>
  );
}
