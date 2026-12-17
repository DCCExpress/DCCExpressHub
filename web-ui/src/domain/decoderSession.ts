export type CvAction = "readCv" | "writeCv" | "pomReadCv" | "pomWriteCv";
export type CvRequest = (
  action: CvAction,
  args: { cv: number; address?: number; value?: number },
) => Promise<{ ok: boolean; value?: number | null; message?: string | null }>;

export async function decoderSession(
  address: number,
  pom: boolean,
  send: CvRequest,
  noReply: string,
  mismatch: (actual: number) => string,
) {
  if (!Number.isInteger(address) || address < 1 || address > 10239)
    throw Error("Invalid DCC address");
  const read = async (cv: number) => {
    if (!Number.isInteger(cv) || cv < 1 || cv > 1024) throw Error("Invalid CV");
    const result = await send(
      pom ? "pomReadCv" : "readCv",
      pom ? { address, cv } : { cv },
    );
    const v = result.value;
    if (
      !result.ok ||
      typeof v !== "number" ||
      !Number.isInteger(v) ||
      v < 0 ||
      v > 255
    )
      throw Error(
        "CV" + cv + " · " + (result.ok ? noReply : result.message || noReply),
      );
    return v;
  };
  if (!pom) {
    const config = await read(29);
    let actual: number;
    if (config & 32) {
      const high = await read(17);
      if (high < 192 || high > 231) throw Error("CV17 · " + noReply);
      actual = ((high & 63) << 8) | (await read(18));
    } else {
      actual = await read(1);
      if (actual > 127) throw Error("CV1 · " + noReply);
    }
    if (actual !== address) throw Error(mismatch(actual));
  }
  return {
    read,
    async write(cv: number, value: number) {
      if (
        !Number.isInteger(cv) ||
        cv < 1 ||
        cv > 1024 ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 255
      )
        throw Error("Invalid CV or value");
      const result = await send(
        pom ? "pomWriteCv" : "writeCv",
        pom ? { address, cv, value } : { cv, value },
      );
      if (!result.ok) throw Error(result.message || noReply);
    },
  };
}

export function cvRange(from: number | string, to: number | string) {
  if (
    typeof from !== "number" ||
    typeof to !== "number" ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 1 ||
    to > 1024 ||
    from > to
  )
    return [];
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

// Keep only bytes received in this pass. A stop takes effect between requests.
export async function readCvSeries(
  cvs: number[],
  read: (cv: number) => Promise<number>,
  progress: (cv: number, index: number) => void,
  received: (cv: number, value: number) => void,
) {
  for (const [index, cv] of cvs.entries()) {
    progress(cv, index);
    received(cv, await read(cv));
  }
}
