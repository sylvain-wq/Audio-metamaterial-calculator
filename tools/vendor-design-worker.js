"use strict";
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const source = ["engine.js", "generator.js", "stacked-routing.js", "monolith-optimizer.js",
  "disc-stack-spec.js", "disc-stack-routing.js", "design-worker.js"]
  .map((file) => fs.readFileSync(path.join(root, "js", file), "utf8"))
  .join("\n");
fs.writeFileSync(path.join(root, "vendor", "design-worker.js"),
  `globalThis.MMC_DESIGN_WORKER_SOURCE=${JSON.stringify(source)};\n`);
