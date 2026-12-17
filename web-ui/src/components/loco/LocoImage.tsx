import { useShowOrientation } from "../../context/EditorSettingsContext";
import { useTranslation } from "react-i18next";
import i18next from "i18next";
import { Card } from "@mantine/core";
import { useEffect, useState } from "react";
import { wsClient } from "../../services/wsClient";
import { IconTrain } from "@tabler/icons-react";
import { useLocoImageMirrored } from "../../hooks/useLocoImageMirrored";

type LocoImageProps = {
  locoId?: string;
  locoAddress?: number;
  orientationOverride?: boolean;
  image?: string | undefined;
  name?: string | undefined;
  width?: number;
  height?: number;
  clickable?: boolean;
  onClick?: (() => void) | undefined;
};

export default function LocoImage({
  locoId = "",
  locoAddress,
  orientationOverride,
  image,
  name,
  width = 120,
  height = 90,
  clickable = false,
  onClick,
}: LocoImageProps) {
  useTranslation();
  const mirrored = useLocoImageMirrored(locoId);
  const [orientation, setOrientation] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    setOrientation(locoAddress ? wsClient.getLatestLocoState(locoAddress)?.orientationReversed : undefined);
    if (!locoAddress) return;
    return wsClient.on("locoState", data => {
      if (data.loco.address === locoAddress) setOrientation(data.loco.orientationReversed);
    });
  }, [locoAddress]);

  const showOrientation = useShowOrientation();
  const displayedOrientation = orientationOverride ?? orientation;
  return (
    <Card
      
      radius="sm"
      p={0}
      style={{
        height,
        position: "relative",
        maxWidth: width,
        width: "auto",
        overflow: "hidden",
        cursor: clickable ? "pointer" : "default",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }} onClick={onClick}
    >
      {image ? (
        <img
          src={image}
          alt={name || i18next.t("ui.locomotive")}
          style={{
            height: "100%",
            width: "auto",
            maxWidth: "100%",
            objectFit: "contain",
            display: "block",
            transform: mirrored ? "scaleX(-1)" : undefined,
          }}
        />
      ) : (
        <IconTrain size={Math.min(width, height) * 0.35} />
      )}
      {(showOrientation || orientationOverride !== undefined) && displayedOrientation !== undefined && (
        <span aria-label={displayedOrientation ? "A-end: reversed" : "A-end: normal"}
          style={{
            position: "absolute",
            bottom: 0,
            ...(displayedOrientation ? { left: "2%" } : { right: "2%" }),
            width: Math.min(20, height * 0.4),
            height: Math.min(20, height * 0.4),
            display: "grid",
            placeItems: "center",
            background: "rgba(0, 0, 0, 0.55)",
            color: "#fff",
            borderRadius: 2,
            fontSize: Math.min(13, height * 0.27),
            fontWeight: 700,
            lineHeight: 1,
            pointerEvents: "none",
          }}>A</span>
      )}
    </Card>
  );
}
