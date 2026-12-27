import { manufacturers } from "./decoderManufacturers";

export type CvBytes = Readonly<Record<number, number | undefined>>;
export const identificationCvs = [8, 7, 65, 250];
const identityKeys = [...identificationCvs, 839];
const ZIMO = 145;
const msManual = "https://www.zimo.at/web2010/documents/MS-MN-Decoders_EN.pdf";
const mxReference =
  "https://www.zimo.at/web2010/documents/cvliste_5.2021_EN.pdf";

// ZIMO MS/MN manual p.8, MX CV list p.26. CV250 identifies a family,
// not the connector, OEM project, or individual serial number.
const zimoTypes: Readonly<Record<number, string>> = {
  1: "MS500",
  2: "MS480",
  3: "MS490",
  4: "MS440",
  5: "MS580",
  6: "MS450",
  7: "MS990",
  8: "MS590",
  9: "MS950",
  10: "MS560",
  11: "MS001",
  12: "MS491",
  13: "MS581",
  14: "MS540",
  15: "MS591",
  16: "MS481",
  17: "MS501",
  18: "MS920",
  119: "MN140",
  120: "MN250",
  121: "MN150",
  122: "MN160",
  123: "MN340",
  124: "MN170",
  125: "MN300",
  126: "MN330",
  127: "MN180",
  130: "MX630",
  192: "MX622",
  197: "MX617",
  199: "MX600",
  201: "MX620",
  202: "MX62",
  203: "MX63",
  204: "MX64",
  205: "MX64H",
  206: "MX64D",
  207: "MX680",
  208: "MX690",
  209: "MX69",
  210: "MX640",
  211: "MX630",
  212: "MX632",
  213: "MX631",
  214: "MX642",
  215: "MX643",
  216: "MX647",
  217: "MX646",
  218: "MX630",
  219: "MX631",
  220: "MX632",
  221: "MX645",
  222: "MX644",
  223: "MX621",
  224: "MX695",
  225: "MX648",
  226: "MX685",
  227: "MX695",
  228: "MX681",
  229: "MX695N",
  230: "MX696",
  231: "MX696N",
  232: "MX686",
  233: "MX622",
  234: "MX623",
  235: "MX687",
  236: "MX621",
  243: "MX618",
  245: "MX697",
  246: "MX658N18",
  250: "MX699",
  253: "MX649",
};

function byte(value: number | undefined) {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 255
    ? value
    : undefined;
}

// Merge independent single reads, discarding stale fields on decoder or firmware changes.
export function mergeIdentity(previous: CvBytes, next: CvBytes): CvBytes {
  const changed = (cv: number) =>
    byte(next[cv]) !== undefined &&
    previous[cv] !== undefined &&
    next[cv] !== previous[cv];
  const values: Record<number, number> = {};
  const vendorChanged = changed(8);
  const modelChanged = changed(250) && (next[8] ?? previous[8]) === ZIMO;
  for (const cv of identityKeys) {
    const stale =
      vendorChanged ||
      (modelChanged && cv !== 8) ||
      (changed(7) && (cv === 65 || cv === 839)) ||
      (changed(65) && cv === 839);
    const value = byte(next[cv]) ?? (stale ? undefined : byte(previous[cv]));
    if (value !== undefined) values[cv] = value;
  }
  return values;
}

// Keep freshly received values separate from cached ones, even for an
// interrupted scan. Invalidate outdated bytes using the pre-scan identity.
export function updateLive(
  previous: Record<number, number>,
  before: CvBytes,
  received: Record<number, number>,
  cv: number,
) {
  const next = { ...previous, [cv]: received[cv]! };
  if (!identityKeys.includes(cv)) return next;
  if (cv === 8 && before[8] !== undefined && before[8] !== received[8])
    return { ...received };
  const valid = mergeIdentity(before, received);
  for (const id of identityKeys) {
    if (valid[id] === undefined) delete next[id];
  }
  return next;
}

export function identifyDecoder(bytes: CvBytes) {
  const manufacturerId = byte(bytes[8]);
  const manufacturer =
    manufacturerId === undefined ? undefined : manufacturers[manufacturerId];
  const zimo = manufacturerId === ZIMO;
  const typeCode = zimo ? byte(bytes[250]) : undefined;
  const model = typeCode === undefined ? undefined : zimoTypes[typeCode];
  const msMn = !!model && /^M[SN]/.test(model);
  const major = byte(bytes[7]);
  const minor = zimo ? byte(bytes[65]) : undefined;
  const supportsPatch =
    msMn &&
    major !== undefined &&
    minor !== undefined &&
    (major > 5 || (major === 5 && minor >= 19));
  const patch = supportsPatch ? byte(bytes[839]) : undefined;
  const firmware =
    major === undefined
      ? undefined
      : [
          major,
          minor === undefined ? undefined : String(minor).padStart(2, "0"),
          patch,
        ]
          .filter((v) => v !== undefined)
          .join(".");
  const manual = msMn ? msManual : zimo ? mxReference : undefined;
  return {
    manufacturerId,
    manufacturer,
    zimo,
    model,
    typeCode,
    msMn,
    firmware,
    supportsPatch,
    manual,
  };
}

export type DecoderIdentity = ReturnType<typeof identifyDecoder>;

export function savedDecoderBytes(
  address: number,
  profile: CvBytes,
  history: readonly {
    createdAt: string;
    reading: { address: number; cvValues: CvBytes };
  }[],
  readAt?: string,
) {
  let bytes = mergeIdentity({}, profile);
  const profileTime = Date.parse(readAt ?? "");
  for (let i = history.length - 1; i >= 0; i--) {
    const { reading, createdAt } = history[i]!;
    if (Date.parse(createdAt) < profileTime) continue;
    if (reading.address === address)
      bytes = mergeIdentity(bytes, reading.cvValues);
  }
  return bytes;
}

export function writeContext(decoder: DecoderIdentity) {
  return {
    decoderManufacturerId: decoder.manufacturerId ?? -1,
    decoderTypeCode: decoder.typeCode ?? -1,
    decoderPatchCv: decoder.supportsPatch,
  };
}

export function protectedCv(cv: number, decoder: DecoderIdentity) {
  if (cv === 7) return "version";
  if (cv === 8) return "manufacturer";
  if (!decoder.zimo) return undefined;
  if (cv === 65) return "subversion";
  if (cv === 250) return "type";
  if (cv >= 251 && cv <= 253) return "serial";
  if (decoder.msMn && (cv === 248 || cv === 249)) return "bootloader";
  if (decoder.supportsPatch && cv === 839) return "patch";
  return undefined;
}
