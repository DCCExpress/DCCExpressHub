import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Accordion,
  Anchor,
  Box,
  Divider,
  Group,
  Loader,
  Stack,
  Text,
} from "@mantine/core";
import {
  IconBrandGithub,
  IconExternalLink,
  IconHeartFilled,
} from "@tabler/icons-react";
import AppModal from "./common/AppModal";
import credits from "./credits.json";

const Licenses = lazy(() => import("./LicenseList"));
const repo = "https://github.com/DCCExpress/DCCExpressHub";
const labels = {
  hu: {
    credits: "Források és köszönet",
    licenses: "Licencek",
    made: "Modellvasutasoknak, szeretettel",
    community: "Ötletek, javítások és visszajelzések",
  },
  en: {
    credits: "Credits & acknowledgements",
    licenses: "Licenses",
    made: "Made with love for model railways",
    community: "Share ideas, corrections and feedback",
  },
  de: {
    credits: "Quellen und Dank",
    licenses: "Lizenzen",
    made: "Mit Liebe für Modellbahnen entwickelt",
    community: "Ideen, Korrekturen und Feedback teilen",
  },
};
const external = { target: "_blank", rel: "noopener noreferrer" };

export default function CreditsFooter({ version }: { version: string }) {
  const { i18n } = useTranslation();
  const lang =
    i18n.resolvedLanguage === "hu" || i18n.resolvedLanguage === "de"
      ? i18n.resolvedLanguage
      : "en";
  const l = labels[lang];
  const [page, setPage] = useState<"credits" | "licenses" | null>(null);
  return (
    <Box component="footer" pb="lg">
      <Divider mb="sm" />
      <Group justify="space-between" gap="xs">
        <Group gap={6}>
          <Text size="xs" fw={600}>
            DCCExpressHub · v{version}
          </Text>
          <IconHeartFilled
            size={13}
            color="var(--mantine-color-red-5)"
            aria-hidden
          />
          <Text size="xs" c="dimmed">
            {l.made}
          </Text>
        </Group>
        <Group gap="md">
          <Anchor
            component="button"
            type="button"
            size="sm"
            onClick={() => setPage("credits")}
          >
            {l.credits}
          </Anchor>
          <Anchor
            component="button"
            type="button"
            size="sm"
            onClick={() => setPage("licenses")}
          >
            {l.licenses}
          </Anchor>
          <Anchor size="sm" href={repo} {...external}>
            <Group gap={4}>
              <IconBrandGithub size={16} />
              GitHub
            </Group>
          </Anchor>
        </Group>
      </Group>
      <AppModal
        opened={page !== null}
        onClose={() => setPage(null)}
        title={page ? l[page] : ""}
        centered
        draggable
        size="min(760px, 94vw)"
        styles={{
          body: {
            height: "min(640px, calc(100dvh - 130px))",
            overflowY: "auto",
            scrollbarGutter: "stable",
          },
        }}
      >
        {page === "credits" && (
          <Stack gap="md">
            <Text size="sm">{credits.intro[lang]}</Text>
            <Accordion
              variant="separated"
              radius="md"
              defaultValue={credits.groups[0]?.title.en ?? null}
            >
              {credits.groups.map(({ title, note, links }) => (
                <Accordion.Item key={title.en} value={title.en}>
                  <Accordion.Control>{title[lang]}</Accordion.Control>
                  <Accordion.Panel>
                    <Stack gap="xs">
                      {note && <Text size="sm">{note[lang]}</Text>}
                      {links.map(({ name, url, description }) => (
                        <Box key={url}>
                          <Anchor href={url} {...external} size="sm" fw={600}>
                            {name} <IconExternalLink size={12} />
                          </Anchor>
                          {description && (
                            <Text size="xs" c="dimmed">
                              {description[lang]}
                            </Text>
                          )}
                        </Box>
                      ))}
                    </Stack>
                  </Accordion.Panel>
                </Accordion.Item>
              ))}
            </Accordion>
            <Group justify="space-between">
              <Anchor size="sm" href={repo + "/issues"} {...external}>
                {l.community}
              </Anchor>
              <Anchor
                component="button"
                type="button"
                size="sm"
                onClick={() => setPage("licenses")}
              >
                {l.licenses}
              </Anchor>
            </Group>
          </Stack>
        )}
        {page === "licenses" && (
          <Suspense fallback={<Loader size="sm" />}>
            <Licenses />
          </Suspense>
        )}
      </AppModal>
    </Box>
  );
}
