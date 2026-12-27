import { createHash } from "node:crypto";
import { build } from "vite";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL(".", import.meta.url));
const src = path.resolve(root, "../../hub-manager");
const out = path.resolve(root, "../../dist/manager");
await mkdir(out, { recursive: true });
await build({
  root,
  configFile: false,
  esbuild: { jsx: "automatic" },
  build: {
    outDir: path.join(out, "assets"),
    emptyOutDir: true,
    rollupOptions: {
      output: { entryFileNames: "app.js", assetFileNames: "app[extname]" },
    },
  },
});
const project = path.resolve(src, "..");
const { version } = JSON.parse(
  await readFile(path.join(src, "version.json"), "utf8"),
);
if (!/^\d+\.\d+\.\d+$/.test(version))
  throw new Error("Invalid Manager version");
const commands = [];
for (const [dir, files] of [
  [src, ["supervisor.py", "version.json", "manager.py", "updates.py"]],
  [project, ["LICENSE", "THIRD_PARTY_NOTICES.md"]],
  [path.join(out, "assets"), ["index.html", "app.js", "app.css"]],
])
  for (const file of files) {
    const data = (await readFile(path.join(dir, file), "utf8")).replaceAll(
      "\r\n",
      "\n",
    );
    commands.push(
      "base64 -d <<'DATA' | gzip -dc > " + file + ".new",
      gzipSync(data)
        .toString("base64")
        .match(/.{1,76}/g)
        .join("\n"),
      "DATA",
      "mv -f " + file + ".new " + file,
    );
  }
const shell = (await readFile(path.join(src, "install.sh"), "utf8"))
  .replaceAll("\r", "")
  .replace("# TEMPLATE", "# DCCExpress Hub Manager " + version + "\nbundled=1")
  .replace("# EMBED", () => commands.join("\n"));
await writeFile(path.join(out, "install-manager.sh"), shell);
await writeFile(path.join(project, "install-manager.sh"), shell);

await writeFile(
  path.join(src, "manifest.json"),
  JSON.stringify(
    {
      version,
      format: 1,
      sha256: createHash("sha256").update(shell).digest("hex"),
    },
    null,
    2,
  ) + "\n",
);
