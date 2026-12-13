"use strict";
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const source = path.join(root, "node_modules", "occt-wasm");
const dest = path.join(root, "vendor");

async function main() {
  await esbuild.build({
    entryPoints: [path.join(root, "tools", "occt-entry.mjs")],
    bundle: true,
    format: "iife",
    globalName: "MMC_OCCT",
    platform: "browser",
    external: ["node:module"],
    target: "esnext",
    minify: true,
    write: false,
  }).then((result) => {
    const worker = [
      result.outputFiles[0].text,
      fs.readFileSync(path.join(root, "node_modules", "fflate", "umd", "index.js"), "utf8"),
      "self.MMC={};",
      fs.readFileSync(path.join(root, "js", "export-validation.js"), "utf8"),
      fs.readFileSync(path.join(root, "js", "step.js"), "utf8"),
      fs.readFileSync(path.join(root, "js", "disc-stack-spec.js"), "utf8"),
      fs.readFileSync(path.join(root, "js", "disc-stack-cad.js"), "utf8"),
      fs.readFileSync(path.join(root, "js", "step-worker.js"), "utf8"),
    ].join("\n");
    fs.writeFileSync(path.join(dest, "occt-worker.js"),
      `globalThis.MMC_STEP_WORKER_SOURCE=${JSON.stringify(worker)};\n`);
  });
  const wasm = fs.readFileSync(path.join(source, "dist", "occt-wasm.wasm"));
  fs.writeFileSync(path.join(dest, "occt-binary.js"),
    `globalThis.MMC_OCCT_BASE64="${wasm.toString("base64")}";\n`);
  for (const name of ["LICENSE-MIT", "LICENSE-APACHE", "LICENSE_LGPL_21.txt",
    "OCCT_LGPL_EXCEPTION.txt", "LICENSE_RAPIDJSON.txt", "SOURCE.txt"]) {
    fs.copyFileSync(path.join(source, name), path.join(dest, `occt-${name}`));
  }
  fs.copyFileSync(path.join(root, "node_modules", "fflate", "LICENSE"),
    path.join(dest, "fflate-LICENSE.txt"));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
