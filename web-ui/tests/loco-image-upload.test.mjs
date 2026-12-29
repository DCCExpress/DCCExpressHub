import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(
  import.meta.dirname,
  ".."
);

function read(relativePath) {
  return fs.readFileSync(
    path.join(
      ROOT,
      relativePath
    ),
    "utf8"
  );
}

test("same-name locomotive selections stay separate and backup restores retain their paths", async t => {
  const { outputText } = ts.transpileModule(read("src/api/imageApi.ts"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  });
  const { uploadLocoImage, importLocoImages } = await import(
    "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
  );
  const files = new Map();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/upload?path=%2Fimages");
    const file = options.body.get("file");
    files.set("images/" + file.name, await file.text());
    return new Response(null, { status: 200 });
  });
  const pick = color => uploadLocoImage(new File([color], "szergej.png", { type: "image/png" }));
  const first = await pick("orange");
  const second = await pick("red");
  assert.notEqual(first, second);
  assert.match(first, /^images\/loco-[a-f0-9]+\.png$/);
  assert.equal(files.get(first), "orange");
  assert.equal(files.get(second), "red");
  await importLocoImages(["szergej.png", first.slice(7)].map(name => ({
    name, dataBase64: btoa("restored"), contentType: "image/png"
  })));
  assert.equal(files.get("images/szergej.png"), "restored");
  assert.equal(files.get(first), "restored");
  assert.equal(files.get(second), "red");
});

test(
  "loco image upload targets the images directory",
  () => {
    const source =
      read(
        "src/api/imageApi.ts"
      );

    assert.match(
      source,
      /const LOCO_IMAGE_DIRECTORY = "\/images"/
    );

    assert.match(
      source,
      /\/upload\?path=\$\{encodeURIComponent\([\s\S]*?LOCO_IMAGE_DIRECTORY/
    );

    assert.doesNotMatch(
      source,
      /fetch\(\s*"\/upload"\s*,/
    );
  }
);

test(
  "loco image listing uses the same directory constant",
  () => {
    const source =
      read(
        "src/api/imageApi.ts"
      );

    assert.match(
      source,
      /\/list\?path=\$\{encodeURIComponent\([\s\S]*?LOCO_IMAGE_DIRECTORY/
    );
  }
);
