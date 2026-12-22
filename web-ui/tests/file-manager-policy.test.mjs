import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const app = fs.readFileSync(path.join(repo, "web-ui/src/App.tsx"), "utf8");

test("file names open entries and separate open icon is gone", () => {
  assert.doesNotMatch(app, /IconExternalLink/);
  assert.match(app, /const openEntry =/);
  assert.match(app, /onClick=\{\(\) => openEntry\(file\)\}/);
});

test("file manager uses backend deleteAllowed policy", () => {
  assert.match(app, /deleteAllowed\?: boolean/);
  assert.match(app, /file\.deleteAllowed === false/);
  assert.match(app, /deleteCandidate/);
});

test(".NET protects assets and state while exposing the config policy separately", () => {
  const storage = fs.readFileSync(path.join(repo, "desktop/DCCExpressHub.Net/Web/HubFileStorage.cs"), "utf8");
  const policy = storage.slice(storage.indexOf("public bool IsProtected"), storage.indexOf("public bool IsManagedConfig"));
  assert.match(storage, /deleteAllowed =\s*!IsProtected/);
  for (const name of ["assets/", "index.html", "state/"]) assert.ok(policy.includes(JSON.stringify(name)), name);
  assert.doesNotMatch(policy, /"config\//);
});
