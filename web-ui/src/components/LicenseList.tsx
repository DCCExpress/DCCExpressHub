import { Accordion, Anchor, Box, Stack, Text } from "@mantine/core";
import license from "../../../LICENSE?raw";
import notices from "../../../THIRD_PARTY_NOTICES.md?raw";

// Keep the release notices and offline license viewer on the same source.
const sections = [
  { title: "DCCExpressHub · GNU GPL v3.0", body: license },
  ...notices
    .replace(/\r\n/g, "\n")
    .split(/^#{2,3} /m)
    .slice(1)
    .map((section) => {
      const [heading, ...lines] = section.trim().split("\n");
      return {
        title: (heading ?? "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"),
        body: lines
          .join("\n")
          .replace(/^~~~~(text)?$/gm, "")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .trim(),
      };
    }),
];

export default function LicenseList() {
  return (
    <Stack gap="sm">
      <Anchor
        size="sm"
        href="https://github.com/DCCExpress/DCCExpressHub/blob/main/THIRD_PARTY_NOTICES.md"
        target="_blank"
        rel="noopener noreferrer"
      >
        THIRD_PARTY_NOTICES.md ↗
      </Anchor>
      <Accordion variant="contained">
        {sections.map(({ title, body }) => (
          <Accordion.Item key={title} value={title}>
            <Accordion.Control>
              <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                {title}
              </Text>
            </Accordion.Control>
            <Accordion.Panel>
              <Box
                component="pre"
                fz="xs"
                style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
              >
                {body}
              </Box>
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </Stack>
  );
}
