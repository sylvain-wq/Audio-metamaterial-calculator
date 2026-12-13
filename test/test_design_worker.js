"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const MMC = require("../js/generator.js");
const js = path.join(__dirname, "..", "js");
const bundled = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "vendor", "design-worker.js"), "utf8"), bundled);
const expectedSource = ["engine.js", "generator.js", "stacked-routing.js", "monolith-optimizer.js", "design-worker.js"]
  .map((file) => fs.readFileSync(path.join(js, file), "utf8")).join("\n");
assert.equal(bundled.MMC_DESIGN_WORKER_SOURCE, expectedSource,
  "Regenerate the bundled worker with npm run vendor:design.");

function runWorker(options, widths, operation, counts) {
  let response;
  const context = vm.createContext({});
  context.self = context;
  context.postMessage = (data) => { response = data; };
  vm.runInContext(bundled.MMC_DESIGN_WORKER_SOURCE, context,
    { filename: "design-worker.js" });
  context.onmessage({ data: { options, widths, operation, counts } });
  return response;
}

for (const options of [
  { f1: 620, f2: 5000, D: 0.1, lossFactor: 1.5, enforcePrinterConstraints: false },
  { f1: 300, f2: 3000, shape: "rectangle", faceWidth: 0.12, faceHeight: 0.15,
    printer: { minChannel: 0.002 }, enforcePrinterConstraints: true },
  { f1: 15000, f2: 20000, D: 0.1, channelWidth: 0.006, N: 4 },
]) {
  const widths = MMC.channelWidths(options);
  const count = Math.min(4, widths.length);
  const candidates = Array.from({ length: count }, (_, i) =>
    runWorker(options, widths.filter((_, index) => index % count === i)));
  assert.ok(candidates.every((candidate) => !candidate.error));
  const best = candidates.map((candidate) => candidate.design).filter(Boolean)
    .reduce((a, b) => !a || b.score > a.score || (b.score === a.score &&
      widths.indexOf(b.channelWidth) < widths.indexOf(a.channelWidth)) ? b : a, null);
  const sequential = MMC.designAbsorber(options);
  assert.equal(JSON.stringify(best), JSON.stringify(sequential));
  const restored = MMC.restoreDesign(best);
  assert.deepEqual(Array.from(restored.absorption([500, 1000])),
    Array.from(sequential.absorption([500, 1000])));
}

const opt = { f1: 620, f2: 5000, D: 0.03, N: 1001 };
assert.equal(runWorker(opt, [0.002]).empty, true);
assert.match(runWorker({ ...opt, lossFactor: 0 }, [0.002]).error, /Invalid acoustic/);
const monolith = runWorker({ f1: 80, f2: 1000, D: 0.256,
  enforcePrinterConstraints: false }, [0.004, 0.006], "monolith", [16, 32, 64]);
assert.equal(monolith.result.feasible, false);
assert.equal(monolith.result.best, null);
assert.equal(monolith.result.bestAttempt.design.channelWidth, 0.006);
assert.ok(monolith.result.bestAttempt.route.channels.length === 64);
console.log("Optimization worker parity and error checks passed.");
