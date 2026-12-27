import { useTranslation } from "react-i18next";
import { decoderCvHelp } from "./DecoderInfo";
import type { DecoderIdentity } from "../../domain/decoderIdentity";
import i18next from "i18next";
import {
  Alert,
  Badge,
  Card,
  Checkbox,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import {
  IconBook2,
  IconInfoCircle,
} from "@tabler/icons-react";
import {
  useEffect,
  useState,
} from "react";

type CvBitDefinition = {
  bit: number;
  name: string;
  off?: string;
  on?: string;
  reserved?: boolean;
};

type CvDefinition = {
  name: string;
  description?: string;
  warning?: string;
  readOnlyValue?: boolean;
  default?: number;
  range?: {
    min?: number;
    max?: number;
  };
  related?: number[];
  bits?: CvBitDefinition[];
};

type CvHelpDocument = {
  schemaVersion: number;
  dataset?: string;
  language?: string;
  source?: {
    name?: string;
    revision?: string;
    url?: string;
  };
  notes?: string[];
  cvs: Record<string, CvDefinition>;
};

type Props = {
  decoder?: DecoderIdentity;
  cv: number;
  value: number;
  onChange?: (value: number) => void;
};

/** Prefer an exact CV definition; ranges cover NMRA-reserved and vendor-specific areas. */
function findCvDefinition(cvs: Record<string, CvDefinition>, cv: number): CvDefinition | undefined {
  const exact = cvs[String(cv)];
  if (exact) return exact;
  for (const [key, entry] of Object.entries(cvs)) {
    const match = /^(\d+)-(\d+)$/.exec(key);
    if (match && cv >= Number(match[1]) && cv <= Number(match[2])) return entry;
  }
  return undefined;
}

let cachedDocument: CvHelpDocument | null = null;
let pendingDocument: Promise<CvHelpDocument> | null = null;

async function loadCvHelp(): Promise<CvHelpDocument> {
  if (cachedDocument) {
    return cachedDocument;
  }

  if (!pendingDocument) {
    pendingDocument = fetch(
      "/help/cv-help.json",
      {
        cache: "no-store",
      },
    )
      .then(async response => {
        if (!response.ok) {
          throw new Error(
            i18next.t("ui.cvHelpCouldNotBeLoadedHttp", { value1: response.status }),
          );
        }

        const document = await response.json() as CvHelpDocument;

        if (
          !document ||
          document.schemaVersion !== 1 ||
          !document.cvs ||
          typeof document.cvs !== "object"
        ) {
          throw new Error(i18next.t("ui.invalidCvHelpDatabase"));
        }

        cachedDocument = document;
        return document;
      })
      .finally(() => {
        pendingDocument = null;
      });
  }

  return pendingDocument;
}

export function CvHelpPanel({
  decoder,
  cv,
  value,
  onChange,
}: Props) {
  useTranslation();
  const [document, setDocument] =
    useState<CvHelpDocument | null>(cachedDocument);
  const [error, setError] =
    useState("");

  useEffect(() => {
    let active = true;

    void loadCvHelp()
      .then(
        loaded => {
          if (active) {
            setDocument(loaded);
            setError("");
          }
        },
        cause => {
          if (active) {
            setError(
              cause instanceof Error
                ? cause.message
                : String(cause),
            );
          }
        },
      );

    return () => {
      active = false;
    };
  }, []);

  if (!Number.isFinite(cv) || cv < 1) {
    return null;
  }

  const specific = decoder && decoderCvHelp(cv, decoder);
  if (!specific && error) {
    return (
      <Alert
        color="orange"
        icon={<IconInfoCircle size={18} />}
      >
        {error}
      </Alert>
    );
  }

  if (!specific && !document) {
    return (
      <Group gap="xs">
        <Loader size="xs" />
        <Text size="sm" c="dimmed"> {i18next.t("ui.loadingCvHelp")} </Text>
      </Group>
    );
  }

  const definition: CvDefinition | undefined = specific ?? (document && findCvDefinition(document.cvs, cv)) ?? undefined;
  const normalizedValue =
    Number.isFinite(value)
      ? Math.max(0, Math.min(255, Math.trunc(value)))
      : 0;

  if (!definition) {
    return (
      <Alert
        color="gray"
        variant="light"
        icon={<IconBook2 size={18} />}
        title={`CV${cv}`}
      > {i18next.t("ui.noStandardNmraHelpEntryIsStoredForThisCv")} </Alert>
    );
  }

  const bits = [...(definition.bits ?? [])]
    .sort((left, right) => right.bit - left.bit);

  return (
    <Card
      withBorder
      radius={5}
      p="md"
      bg="var(--mantine-color-default-hover)"
    >
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start">
          <div>
            <Group gap="xs">
              <IconBook2 size={18} />
              <Text fw={700}>
                CV{cv} — {definition.name}
              </Text>
              {definition.readOnlyValue && (
                <Badge size="sm" variant="light" color="blue"> {i18next.t(specific ? "decoder.protected" : "ui.normallyReadOnly")} </Badge>
              )}
            </Group>

            {definition.description && (
              <Text size="sm" c={specific ? "var(--mantine-color-text)" : "dimmed"} mt={3}>
                {definition.description}
              </Text>
            )}
          </div>

        </Group>

        {definition.warning && (
          <Alert color="orange" variant="light">
            {definition.warning}
          </Alert>
        )}

        {bits.length > 0 && (
          <Stack gap={6}>
            <div>
              <Text size="sm" fw={700}> {i18next.t("ui.bitMeaningsForTheCurrentValue")} </Text>
              {onChange && (
                <Text size="xs" c="dimmed"> {i18next.t("ui.changeABitHereToUpdateTheCvValueThe")} </Text>
              )}
            </div>

            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xs">
              {bits.map(bit => {
                const enabled =
                  (normalizedValue & (1 << bit.bit)) !== 0;
                const meaning = bit.reserved
                  ? "Reserved"
                  : enabled
                    ? bit.on ?? "On"
                    : bit.off ?? "Off";

                return (
                  <Card
                    key={bit.bit}
                    withBorder
                    radius={5}
                    p="xs"
                  >
                    <Group
                      justify="space-between"
                      align="flex-start"
                      wrap="nowrap"
                    >
                      <div>
                        <Text size="sm" fw={650}>
                          b{bit.bit} · {bit.name}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {meaning}
                        </Text>
                      </div>

                      <Checkbox
                        aria-label={i18next.t("ui.setCvBit", { value1: cv, value2: bit.bit })}
                        checked={enabled}
                        disabled={bit.reserved || !onChange}
                        onChange={event => {
                          if (!onChange || bit.reserved) {
                            return;
                          }

                          const nextValue = event.currentTarget.checked
                            ? normalizedValue | (1 << bit.bit)
                            : normalizedValue & ~(1 << bit.bit);

                          onChange(nextValue & 0xff);
                        }}
                      />
                    </Group>
                  </Card>
                );
              })}
            </SimpleGrid>
          </Stack>
        )}

        <Group gap="xs">
          {typeof definition.default === "number" && (
            <Text size="xs" c="dimmed"> {i18next.t("ui.default")} {definition.default}
            </Text>
          )}

          {definition.range && (
            <Text size="xs" c="dimmed"> {i18next.t("ui.range")} {definition.range.min ?? "?"}–{definition.range.max ?? "?"}
            </Text>
          )}

          {definition.related && definition.related.length > 0 && (
            <Text size="xs" c="dimmed"> {i18next.t("ui.related")} {definition.related.map(item => `CV${item}`).join(", ")}
            </Text>
          )}
        </Group>
      </Stack>
    </Card>
  );
}
