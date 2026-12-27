import { Anchor, Badge, Group, Text } from "@mantine/core";
import { IconExternalLink } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import i18n from "i18next";
import { useEffect, useRef, useState } from "react";
import {
  identifyDecoder,
  mergeIdentity,
  protectedCv,
  type CvBytes,
  type DecoderIdentity,
} from "../../domain/decoderIdentity";

export function decoderCvHelp(cv: number, decoder: DecoderIdentity) {
  const key = protectedCv(cv, decoder);
  if (!key) return undefined;
  const detail =
    key === "manufacturer"
      ? decoder.manufacturer
      : key === "type"
        ? decoder.model
        : key === "subversion" || key === "version"
          ? decoder.firmware
          : undefined;
  return {
    name: i18n.t("decoder." + key),
    description:
      i18n.t("decoder." + key + "Help") + (detail ? " · " + detail : ""),
    readOnlyValue: true,
  };
}

export function DecoderInfo({
  decoder,
  cached = false,
}: {
  decoder: DecoderIdentity;
  cached?: boolean;
}) {
  const { t } = useTranslation();
  const { manufacturerId, manufacturer, firmware, typeCode, model, manual } =
    decoder;
  const vendor =
    manufacturer ??
    t(
      manufacturerId === 13
        ? "decoder.diy"
        : manufacturerId === 238
          ? "decoder.extended"
          : "decoder.unknown",
    );
  return (
    <Group gap="xs">
      {cached && (
        <Badge variant="outline" color="gray">
          {t("decoder.saved")}
        </Badge>
      )}
      <Text size="sm" fw={600}>
        {manufacturerId === undefined
          ? t("decoder.readVendor")
          : vendor + " (" + manufacturerId + ")"}
      </Text>
      {decoder.zimo && (
        <Badge variant="light" color={model ? "teal" : "gray"}>
          {model ??
            (typeCode === undefined
              ? t("decoder.readType")
              : "CV250 = " + typeCode)}
        </Badge>
      )}
      {firmware && (
        <Text size="sm">
          {decoder.zimo && firmware.includes(".") ? t("decoder.firmware") : "CV7"} {firmware}
        </Text>
      )}
      {manual && (
        <Anchor
          href={manual}
          target="_blank"
          rel="noopener noreferrer"
          size="sm"
        >
          {t("decoder.manual")}{" "}
          <IconExternalLink size={14} style={{ verticalAlign: "middle" }} />
        </Anchor>
      )}
    </Group>
  );
}

// Single-CV tools must never apply a PoM decoder's CV definitions to the
// service track or a different address. Ignore replies from a previous target.
export function useDecoderTarget(target: string, disconnected: boolean) {
  const [session, setSession] = useState<{ target: string; values: CvBytes }>({
    target,
    values: {},
  });
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setSession({ target, values: {} });
  }, [target, disconnected]);
  const epoch = generation.current;
  const active = session.target === target && !disconnected;
  return {
    decoder: identifyDecoder(active ? session.values : {}),
    receive(cv: number, value: number) {
      if (active && epoch === generation.current)
        setSession((old) => ({
          target,
          values: mergeIdentity(old.values, { [cv]: value }),
        }));
    },
  };
}
