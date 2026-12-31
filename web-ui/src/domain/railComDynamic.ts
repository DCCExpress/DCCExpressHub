// LocoNet MultiSense App:Dyn. Short reports use the block field for data.
// Keep this display-only telemetry independent from occupancy and throttle.
export function railComDynamic(raw: string, locoMode: boolean, includeUnknown = false) {
  const match = /^LocoNet RX: (D0[0-9A-F]{10}|E009[0-9A-F]{14})$/i.exec(raw);
  if (!match) return;
  const bytes = match[1]!.match(/../g)!.map(h => parseInt(h, 16));
  const short = bytes.length === 6;
  if ((bytes[short ? 1 : 2]! & 0x60) !== 0x40 ||
      bytes.slice(1, -1).some(b => b > 127) || bytes.reduce((a,b) => a ^ b) !== 255) return;
  const hi = bytes[short ? 3 : 4]!;
  const lo = bytes[short ? 4 : 5]!;
  let address = hi === 125 ? lo : hi * 128 + lo;
  if (short && locoMode && hi !== 125) address &= 4095;
  if (!address || address > 10239) return;
  const field = bytes[short ? 1 : 6]!;
  const index = (field >> 1) & (short ? 15 : 31);
  const data = (field & 1) * 128 + bytes[short ? 2 : 7]!;
  if (index <= 1) return { address, key: "rcSpeed", value: data + 256 * index, unit: "km/h" };
  if (index === 2) return { address, key: data >= 128 ? "rcStep" : "rcLoad", value: data & 127, unit: "" };
  if (index === 7) return data <= 100 ? { address, key: "rcErrors", value: data, unit: "%" } : undefined;
  if (index === 26) return { address, key: "rcTemp", value: data - 50, unit: "°C" };
  if (includeUnknown) return { address, key: "DYN " + index, value: data, unit: "" };
}
