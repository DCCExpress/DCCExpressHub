type Values = Readonly<Record<number, number | undefined>>;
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
