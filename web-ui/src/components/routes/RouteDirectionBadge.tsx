import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";

export default function RouteDirectionBadge({ direction }: {
  direction: "forward" | "reverse" | "unknown";
}) {
  const { t } = useTranslation();
  const color = direction === "forward" ? "blue" : direction === "reverse" ? "orange" : "gray";
  return <Badge variant="light" color={color}>{t(`ui.${direction}`)}</Badge>;
}
