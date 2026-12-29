import { showNotification } from "@mantine/notifications";
import i18next from "i18next";
import { wsClient } from "./wsClient";
import { closureSnapshot, updateClosures } from "./blockClosures";

export function installBlockClosures() {
  wsClient.on("blockStateChanged", updateClosures);
  wsClient.on("blockClosureResult", ({ closed, error }) => {
    const key = error ? "closureError_" + error : closed ? "closureSaved" : "closureRemoved";
    showNotification({ color: error ? "red" : "teal", message: i18next.t("ui." + key) });
  });
  const active = new Set<number>();
  wsClient.on("sensorChanged", ({ address, on }) => {
    if (!on) { active.delete(address); return; }
    if (active.has(address)) return;
    active.add(address);
    for (const [id, block] of closureSnapshot()) {
      if (block.sensor !== address) continue;
      showNotification({ id: "closure-entry-" + id, color: "red", autoClose: false,
        title: i18next.t("ui.closureEntry", { block: block.name }),
        message: block.reason || i18next.t("ui.closureManual") });
    }
  });
}
