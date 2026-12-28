import { useEffect, useState } from "react";
import { Stack, Text, UnstyledButton } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import AppModal from "./common/AppModal";

export default function HubShare() {
  const { t } = useTranslation();
  const [address, setAddress] = useState("");
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/status", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const { deviceIp, hubHttpPort } = await response.json();
        if (!controller.signal.aborted) {
          setAddress(typeof deviceIp === "string" && /^\d{1,3}(\.\d{1,3}){3}$/.test(deviceIp)
            && !deviceIp.startsWith("127.") && deviceIp !== "0.0.0.0"
            && Number.isInteger(hubHttpPort) && hubHttpPort > 0 && hubHttpPort <= 65535
            ? `${deviceIp}:${hubHttpPort}` : "");
        }
      } catch {
        if (!controller.signal.aborted) setAddress("");
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
    };
  }, []);

  if (!address) return null;
  const url = `http://${address}/`;
  const title = t("homeHub.shareTitle");
  return (
    <>
      <UnstyledButton
        onClick={() => setOpened(true)}
        title={title}
        aria-label={`${title} · ${address}`}
        className="home-share"
        style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}
      >
        <QRCodeSVG value={url} size={99} marginSize={4} aria-hidden />
        <Text component="span" size="xs" fw={600}>{address}</Text>
      </UnstyledButton>
      <AppModal opened={opened} onClose={() => setOpened(false)} title={title} size={380} centered>
        <Stack align="center">
          <QRCodeSVG value={url} size={264} marginSize={4} role="img" aria-label={url}
            style={{ maxWidth: "100%", height: "auto" }} />
          <Text fw={600} style={{ userSelect: "all" }}>{url}</Text>
          <Text ta="center" size="sm">{t("homeHub.shareHint")}</Text>
        </Stack>
      </AppModal>
    </>
  );
}
