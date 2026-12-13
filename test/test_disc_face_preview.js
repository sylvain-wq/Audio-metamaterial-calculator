"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "step-worker.js"), "utf8");
const routing = { width: 0.006, plate: 0.002, layerCount: 3, discCount: 4, totalHeight: 0.028 };
const kernel = {
  rotate: (shape) => ({ ...shape, flipped: true }),
  translate: (shape, x, y, z) => ({ ...shape, z }),
  tessellate: (shape) => ({
    positions: new Float32Array([shape.index, Number(shape.flipped), shape.z]),
    indices: new Uint32Array([0, 0, 0]),
  }),
  releaseAll() {},
};
async function run(operation, index) {
  const messages = [];
  const context = {
    atob: () => "", Uint8Array, Float32Array, Uint32Array,
    MMC_OCCT: { OcctKernel: { init: async () => kernel }, createModule() {} },
    MMC: {
      buildDiscStackPart: (k, d, r, i) => {
        if (!Number.isInteger(i) || i < 0 || i >= r.discCount) throw new Error("Invalid disc");
        return { index: i, flipped: false, z: 0 };
      },
      discStackPins: () => [],
    },
    self: { postMessage: (data) => messages.push(data) },
  };
  vm.runInNewContext(source, context);
  await context.self.onmessage({ data: { operation, routing, design: {}, index, binary: "" } });
  return messages;
}

(async () => {
  const all = await run("disc-stack-preview");
  assert.equal(all.length, routing.discCount + 1);
  for (let i = 0; i < routing.discCount; i++) {
    const single = await run("disc-stack-face-preview", i);
    assert.deepEqual(Array.from(single[0].mesh.positions), Array.from(all[i].mesh.positions));
    assert.equal(single[0].mesh.z1, all[i].mesh.z1);
  }
  assert.match((await run("disc-stack-face-preview", routing.discCount))[0].error, /Invalid disc/);
  console.log("Single-disc preview matches assembled CAD orientations.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
