import { Button, Group, Stack, Text } from "@mantine/core";
import { IconBoltOff, IconServerOff } from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { requestPiShutdown } from "@/api/piShutdown";
import AppModal from "./common/AppModal";

type Message = "confirm" | "unknown" | Awaited<ReturnType<typeof requestPiShutdown>>;

export default function PiShutdownControl() {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState<"keep" | "off" | null>(null);
  const [message, setMessage] = useState<Message>("confirm");
  const requested = message === "accepted" || message === "pending";

  async function shutdown(power: "keep" | "off") {
    if (busy || requested) return;
    setBusy(power);
    try {
      setMessage(await requestPiShutdown(power));
    } catch {
      // The OS may close the connection before the HTTP response arrives.
      setMessage("unknown");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Button
        size="xs" variant="light" color="red" leftSection={<IconServerOff size={16} />}
        onClick={() => {
          if (!requested) setMessage("confirm");
          setOpened(true);
        }}
      >
        {t("homeHub.piShutdown.button")}
      </Button>
      <AppModal
        opened={opened}
        onClose={() => { if (!busy) setOpened(false); }}
        title={t("homeHub.piShutdown.title")}
        centered size={460}
        closeOnClickOutside={!busy}
        closeOnEscape={!busy}
        closeButtonProps={{ disabled: !!busy }}
      >
        <Stack gap="xs">
          <Text size="sm" h="6em" style={{ overflowY: "auto" }} role="status"
            c={message === "confirm" || requested ? "inherit" : "red"}>
            {t(`homeHub.piShutdown.${message}`)}
          </Text>
          <Button color="red" leftSection={<IconBoltOff size={18} />}
            loading={busy === "off"} disabled={!!busy || requested}
            onClick={() => void shutdown("off")}>
            {t("homeHub.piShutdown.off")}
          </Button>
          <Button variant="light" color="orange" leftSection={<IconServerOff size={18} />}
            loading={busy === "keep"} disabled={!!busy || requested}
            onClick={() => void shutdown("keep")}>
            {t("homeHub.piShutdown.keep")}
          </Button>
          <Group justify="flex-end">
            <Button data-autofocus variant="default" disabled={!!busy} onClick={() => setOpened(false)}>
              {t(requested ? "ui.close" : "ui.cancel")}
            </Button>
          </Group>
        </Stack>
      </AppModal>
    </>
  );
}
