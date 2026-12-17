import { useEffect, useState } from "react";
import { Alert, Button, Group, Stack, Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { wsClient } from "../../services/wsClient";
import { blockLengthSummary, parseBlockLengthError } from "../../domain/precisionBlockLength";
import AppModal from "../common/AppModal";
import {
  subscribeMovementStartRejections,
  type MovementStartRejection,
} from "../../services/movementEngine";

/**
 * The server is authoritative for start-time sensor checks. Show its
 * rejection reason regardless of which UI started the Movement.
 */
export default function MovementStartErrorDialog() {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<(MovementStartRejection & { runtime?: boolean })[]>([]);
  const failure = queue[0];
  const dismiss = () => setQueue(current => current.slice(1));

  useEffect(() => {
    const enqueue = (item: MovementStartRejection & { runtime?: boolean }) =>
      setQueue(current => current.some(f => f.message === item.message && f.movementName === item.movementName)
        ? current : [...current, item]);
    const off = subscribeMovementStartRejections(enqueue);
    const offMovement = wsClient.on("movementStateChanged", state => {
      if (state.status === "error" && state.error?.startsWith("precision_"))
        enqueue({ movementName: state.movementName, message: state.error, runtime: true });
    });
    let seen = new Set<string>();
    const offTimetable = wsClient.on("timetableStateChanged", state => {
      const errors = state.activeRuns.filter(run => run.status === "error" && run.targetType !== "script");
      for (const run of errors) {
        if (!seen.has(run.id) && run.message?.startsWith("Precision braking"))
          enqueue({ movementName: run.targetName, message: run.message });
      }
      seen = new Set(errors.map(run => run.id));
    });
    return () => { off(); offMovement(); offTimetable(); };
  }, []);

  const message = failure?.message ?? "";
  const lengthError = parseBlockLengthError(message);
  const lengths = lengthError && blockLengthSummary(lengthError);
  const precision = /^(Precision braking|precision_)/i.test(message);
  const reason = /: ([a-z_]+) \(/.exec(message)?.[1];
  const explanation = reason && precision
    ? t("precisionAuto." + reason, { defaultValue: reason })
    : message.startsWith("precision_") ? t("precisionAuto." + message, { defaultValue: message }) : null;

  return (
    <AppModal
      opened={!!failure}
      onClose={dismiss}
      title={failure?.runtime ? t("precisionAuto.interrupted") : t("precisionAuto.blocked", { defaultValue: "Movement start blocked" })}
      centered
      draggable
      closeOnClickOutside={false}
      size="md"
      zIndex={4000}
    >
      {failure && (
        <Stack gap="md">
          <Alert color="red" title={precision ? t("precisionAuto.title") : t("precisionAuto.validation")} icon={<IconAlertTriangle size={20} />}>
            {explanation && explanation !== message && <Text fw={600} mb="xs">{explanation}</Text>}
            <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {lengths ? <>{lengthError?.context}<br/><strong>{lengths.required}</strong><br/>{lengths.current}</> : failure.message}
            </Text>
          </Alert>
          <Text size="sm" fw={600}>{failure.movementName}</Text>
          <Text size="sm" c="dimmed">
            {precision ? t("precisionAuto.checkHint") : t("precisionAuto.retryHint")}
          </Text>
          <Group justify="flex-end">
            <Button color="red" onClick={dismiss}>OK</Button>
          </Group>
        </Stack>
      )}
    </AppModal>
  );
}
