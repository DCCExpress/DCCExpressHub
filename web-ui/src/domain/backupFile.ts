// Android providers can report ZIPs as octet-stream or x-zip-compressed.
// Let Android pick any document and check the file before uploading it.
export function backupAccept(userAgent: string) {
  return /android/i.test(userAgent) ? undefined : ".zip,application/zip,.json,application/json";
}

export async function isWorkspaceZip(file: Blob) {
  const bytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
}

export async function backupKind(file: Blob & { name: string }) {
  if (await isWorkspaceZip(file)) return "zip";
  if (/\.json$/i.test(file.name) || file.type === "application/json") return "json";
  return null;
}
