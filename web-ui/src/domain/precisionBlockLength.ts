import i18next from "i18next";

export function blockLengthSummary({trainMm, marginMm, blockMm, block, role}: {
  block: string; role?: string | undefined;
  trainMm: number; marginMm: number; blockMm: number;
}) {
  const minimum = Math.ceil(trainMm + marginMm);
  const required = i18next.t("precisionAuto.minimum", { minimum, trainMm, marginMm });
  const current = blockMm < 0 ? i18next.t("precisionAuto.block_size")
    : i18next.t(blockMm <= 1 ? "precisionAuto.unsetLength" : "precisionAuto.currentLength", { blockMm });
  const label = role ? i18next.t("precisionAuto." + role, { block }) : block;
  return { required, current: label + " — " + current };
}

// Movement errors travel as plain text, with either decimal separator.
export function parseBlockLengthError(message: string) {
  const match = /^Precision braking: (.+): (block_size|too_short) \(([\d.,]+) \+ ([\d.,]+) \/ (-?[\d.,]+) mm\)$/.exec(message);
  if (!match) return null;
  const [trainMm, marginMm, blockMm] = match.slice(3).map(n => Number(n.replace(",", ".")));
  if (trainMm == null || marginMm == null || blockMm == null ||
      ![trainMm, marginMm, blockMm].every(Number.isFinite)) return null;
  const context = match[1] ?? "";
  const parts = /^(.+ #\d+) \/ (.+) \/ ((?:forward|reverse) DCC \d+)(?: \[(source|via|destination)\])?$/.exec(context);
  const role = parts?.[4];
  return { context: role ? parts?.[1] + " · " + parts?.[3] : context,
    block: parts?.[2] ?? context, role, trainMm, marginMm, blockMm };
}
