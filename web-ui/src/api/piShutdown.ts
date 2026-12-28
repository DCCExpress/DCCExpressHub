export async function requestPiShutdown(power: "keep" | "off") {
  const response = await fetch("/api/system/pi-shutdown", {
    method: "POST",
    mode: "same-origin",
    redirect: "error",
    headers: { "X-Hub-Track-Power": power },
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (response.status === 202 && result.ok === true) return "accepted";
  switch (result.error) {
    case "powerOrSave": return "powerOrSave";
    case "save": return "save";
    case "host": return "host";
    case "denied": return "denied";
    case "pending": return "pending";
    default: return "failed";
  }
}
