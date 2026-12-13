"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const fflate = require("fflate");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "step-worker.js"), "utf8");
const bundled = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "vendor", "occt-worker.js"), "utf8"), bundled);
assert.ok(bundled.MMC_STEP_WORKER_SOURCE.includes(source), "Regenerate the CAD worker with npm run vendor:cad.");
assert.ok(bundled.MMC_STEP_WORKER_SOURCE.includes(
  fs.readFileSync(path.join(__dirname, "..", "node_modules", "fflate", "umd", "index.js"), "utf8")),
  "The bundled CAD worker must include the ZIP library.");
const routing = { width: 0.006, plate: 0.002, layerCount: 3, discCount: 4, totalHeight: 0.028 };
const pinSpec = require("../js/disc-stack-spec.js").DISC_PIN_MM;
const design = { faceWidth: 0.08, faceHeight: 0.06, shape: "rectangle" };
let released = 0;
const kernel = {
  rotate: (shape) => ({ ...shape, flipped: true }),
  translate: (shape, x, y, z) => ({ ...shape, z }),
  tessellate: (shape) => ({
    positions: new Float32Array([shape.index, Number(shape.flipped), shape.z]),
    indices: new Uint32Array([0, 0, 0]),
  }),
  makeCylinder: (radius, height) => ({ radius, height }),
  isValid: () => true,
  isSolid: () => true,
  exportStep: (shape) => `ISO-10303-21;\n${shape.radius ? `PIN-${shape.radius}-${shape.height}` :
    `PLATE-${shape.index}`}\nEND-ISO-10303-21;`,
  releaseAll() { released++; },
};
async function run(operation, index, activeRouting = routing, activeDesign = design) {
  const messages = [];
  const context = {
    atob: () => "", Uint8Array, Float32Array, Uint32Array, Blob, TextEncoder, fflate,
    MMC_OCCT: { OcctKernel: { init: async () => kernel }, createModule() {} },
    MMC: {
      DISC_PIN_MM: pinSpec,
      buildDiscStackPart: (k, d, r, i) => {
        if (!Number.isInteger(i) || i < 0 || i >= r.discCount) throw new Error("Invalid disc");
        return { index: i, flipped: false, z: 0 };
      },
      discStackPins: (width, height, shape) => {
        assert.equal(width, activeDesign.faceWidth);
        assert.equal(height, activeDesign.faceHeight);
        assert.equal(shape, activeDesign.shape);
        return Array(width > 0.1 ? 4 : 3).fill([0, 0]);
      },
    },
    self: { postMessage: (data) => messages.push(data) },
  };
  vm.runInNewContext(source, context);
  await context.self.onmessage({ data: { operation, routing: activeRouting, design: activeDesign, index, binary: "" } });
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
  const noCap = { ...routing, layerCount: 4, discCount: 4, totalHeight: 0.032 };
  const last = (await run("disc-stack-face-preview", 3, noCap))[0].mesh;
  assert.deepEqual(Array.from(last.positions), [3, 1, 32]);
  assert.equal(last.z1, noCap.totalHeight);
  released = 0;
  const zipMessages = await run("disc-stack-step-zip", null);
  assert.deepEqual(zipMessages.slice(0, -1).map((message) => message.progress), [1, 2, 3, 4, 5]);
  assert.ok(zipMessages.slice(0, -1).every((message) => message.total === 5));
  assert.equal(released, 5);
  const files = fflate.unzipSync(new Uint8Array(await zipMessages.at(-1).zip.arrayBuffer()));
  assert.deepEqual(Object.keys(files), ["plaque-001.step", "plaque-002.step",
    "plaque-003.step", "plaque-004.step", "pion-9-to-be-printed.step"]);
  for (let i = 0; i < 4; i++) {
    assert.match(fflate.strFromU8(files[`plaque-00${i + 1}.step`]), new RegExp(`PLATE-${i}`));
  }
  assert.match(fflate.strFromU8(files["pion-9-to-be-printed.step"]), /PIN-1.5-4/);
  const larger = await run("disc-stack-step-zip", null, { ...routing, discCount: 5 },
    { ...design, faceWidth: 0.12 });
  const largerFiles = fflate.unzipSync(new Uint8Array(await larger.at(-1).zip.arrayBuffer()));
  assert.ok(largerFiles["pion-16-to-be-printed.step"], "pin quantity must include every joint");
  const originalExport = kernel.exportStep;
  kernel.exportStep = (shape) => shape.index === 1 ? "" : originalExport(shape);
  released = 0;
  const failure = await run("disc-stack-step-zip", null);
  kernel.exportStep = originalExport;
  assert.equal(failure[0].progress, 1);
  assert.match(failure[1].error, /plaque-002.step:.*invalid STEP/);
  assert.ok(!failure.some((message) => message.zip));
  assert.equal(released, 2);
  assert.match((await run("disc-stack-step-zip", null, { ...routing, discCount: 0 }))[0].error,
    /Invalid number of plates/);
  console.log("Disc preview and STEP ZIP worker checks passed.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
