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
      {displayedOrientation !== undefined && (
        <svg viewBox="0 0 100 30" aria-label={displayedOrientation ? "Reversed orientation" : "Normal orientation"}
          style={{ position: "absolute", width: "65%", height: "65%", pointerEvents: "none", opacity: 0.65 }}>
          <path d="M12 11 H67 V4 L88 15 L67 26 V19 H12 Z"
            transform={displayedOrientation ? "translate(100 0) scale(-1 1)" : ""}
            fill="white" stroke="#333" strokeWidth="1.5" />
        </svg>
      )}
    </Card>
  );
}
