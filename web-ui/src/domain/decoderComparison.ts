type Values = Readonly<Record<number, number | undefined>>;

// History is newest first. A requested CV can be missing from a partial read.
export function latestCv29(items: readonly { createdAt: string; reading: { cvValues: Values } }[]) {
  for (const { createdAt, reading } of items) {
    const value = reading.cvValues[29];
    if (value != null && Number.isInteger(value) && value >= 0 && value <= 255)
      return { value, createdAt, steps: value & 2 ? "28/128" : "14" } as const;
  }
  return null;
}

export function speedStepsMismatch(steps: 14 | 28 | 128 | null, cv: ReturnType<typeof latestCv29>) {
  return steps != null && cv != null && (steps === 14) !== (cv.steps === "14");
}
type Profile = {
  cvValues: Values;
  identity?: { manufacturerId?: number; decoderVersion?: number };
};

// An explicit snapshot is the entire reference, including its gaps.
// Legacy profiles may keep the two identification bytes only in identity.
export function baselineValues(snapshot: Values | undefined, profile: Profile | undefined): Values {
  if (snapshot) return snapshot;
  if (!profile) return {};
  const values = { ...profile.cvValues };
  if (profile.identity?.decoderVersion != null) values[7] ??= profile.identity.decoderVersion;
  if (profile.identity?.manufacturerId != null) values[8] ??= profile.identity.manufacturerId;
  return values;
}

export function cvDifference(value: number | undefined, reference: number | undefined) {
  if (value == null || reference == null || value === reference) return undefined;
  return value > reference ? "higher" : "lower";
}
