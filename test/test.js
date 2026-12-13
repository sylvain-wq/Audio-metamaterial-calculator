/* Validation of the JavaScript port against the Python reference engine.
 * Run: node test/test.js
 */
"use strict";
const path = require("path");
const assert = require("node:assert/strict");
const MMC = require(path.join(__dirname, "..", "js", "generator.js"));
const ref = require(path.join(__dirname, "reference.json"));

let failures = 0;
function close(label, got, want, tol) {
  const err = Math.abs(got - want) / Math.max(Math.abs(want), 1e-12);
  const ok = err <= tol;
  if (!ok) failures++;
  console.log(`  ${ok ? "[OK]  " : "[FAIL]"} ${label}: js=${got.toFixed(6)} ` +
    `py=${want.toFixed(6)} (rel err ${(err * 100).toFixed(4)} %)`);
  return ok;
}

console.log("Case A: fixed array, loss 1.0, no screen");
const A = ref.caseA;
const a1 = MMC.arrayAbsorption(A.freqs, A.w, A.lengths, A.phi_each, A.dl, 1.0, 0);
A.alpha_loss1.forEach((want, i) =>
  close(`alpha(${A.freqs[i]} Hz)`, a1[i], want, 1e-4));

console.log("Case A: loss 1.5, screen 0.2");
const a2 = MMC.arrayAbsorption(A.freqs, A.w, A.lengths, A.phi_each, A.dl, 1.5, 0.2);
A.alpha_loss15_screen02.forEach((want, i) =>
  close(`alpha(${A.freqs[i]} Hz)`, a2[i], want, 1e-4));

const highFreqs = [12000, 16000, 20000];
const highReference = [0.5523216532255733, 0.36195832854455867, 0.5476212146191402];
const highResponse = MMC.arrayAbsorption(highFreqs, A.w, A.lengths, A.phi_each, A.dl, 1.5, 0.2);
highReference.forEach((want, i) =>
  close(`alpha(${highFreqs[i]} Hz)`, highResponse[i], want, 1e-4));

console.log("Case B: reference acoustic array");
const B = ref.caseB;
const a3 = MMC.arrayAbsorption(B.freqs, B.channel_width, B.lengths_mm.map((v) => v / 1000),
  Array(B.n_channels).fill(B.phi_total / B.n_channels), B.end_correction, B.params.loss_factor, 0);
B.alpha.forEach((want, i) =>
  close(`alpha(${B.freqs[i]} Hz)`, a3[i], want, 1e-4));

const base = {
  f1: 620, f2: 5000, mode: "enclosure", D: 0.1,
  lossFactor: 1.5, printer: { minChannel: 0.002, bed: 0.05, maxHeight: 0.001 },
};
const unrestricted = MMC.designAbsorber({ ...base, enforcePrinterConstraints: false });
assert.ok(!unrestricted.warnings.some((w) => ["channelBelowPrintable", "tooWide", "tooTall"].includes(w.code)));
const restricted = MMC.designAbsorber({ ...base, enforcePrinterConstraints: true });
assert.ok(unrestricted.score >= restricted.score - 1e-12);
assert.ok(restricted.channelWidth >= base.printer.minChannel);
assert.ok(restricted.warnings.some((w) => w.code === "tooWide"));
assert.ok(restricted.warnings.some((w) => w.code === "tooTall"));
const fixed = MMC.designAbsorber({ ...base, channelWidth: 0.001, enforcePrinterConstraints: false });
assert.ok(!fixed.warnings.some((w) => w.code === "channelBelowPrintable"));
assert.ok(MMC.designAbsorber({ ...base, channelWidth: 0.001, enforcePrinterConstraints: true })
  .warnings.some((w) => w.code === "channelBelowPrintable"));
assert.throws(() => MMC.designAbsorber({ ...base, mode: "duct" }), /Only enclosure/);
assert.throws(() => MMC.designAbsorber({ ...base, channelWidth: -0.01 }), /Invalid frequencies/);
assert.throws(() => MMC.designAbsorber({ ...base, N: 1001 }), /No channel configuration/);
assert.throws(() => MMC.designAbsorber({ ...base, printer: { minChannel: 0 } }), /Invalid printer/);
assert.throws(() => MMC.designAbsorber({ ...base, printer: { packing: 0 } }), /Invalid printer/);
assert.throws(() => MMC.designAbsorber({ ...base, lossFactor: 0 }), /Invalid acoustic/);
assert.throws(() => MMC.designAbsorber({ ...base, f2: 20001 }), /Invalid frequencies/);

for (const shape of ["circle", "square", "rectangle"]) {
  const big = MMC.designAbsorber({ ...base, shape, D: 0.6096, faceWidth: 0.6096,
    faceHeight: 0.6096, channelWidth: 0.006, N: 32, enforcePrinterConstraints: false });
  const area = shape === "circle" ? Math.PI * 0.6096 ** 2 / 4 : 0.6096 ** 2;
  assert.ok(Math.abs(big.phiTotal - 32 * 0.006 ** 2 / area) < 1e-12);
  assert.equal(big.lengths.length, 32);
  assert.ok(big.phiTotal <= 1);
}

const highBand = MMC.designAbsorber({
  f1: 15000, f2: 20000, mode: "enclosure", D: 0.1,
  channelWidth: 0.006, N: 4, lossFactor: 1.5,
});
const highProbe = Array.from({ length: 500 }, (_, i) => 12750 + (20000 - 12750) * i / 499);
const highAlpha = highBand.absorption(highProbe);
const inBand = highProbe.map((f, i) => f >= 15000 ? highAlpha[i] : null).filter((v) => v !== null);
const expectedScore = inBand.reduce((a, b) => a + b, 0) / inBand.length;
assert.ok(Number.isFinite(highBand.score) && Math.abs(highBand.score - expectedScore) < 1e-10);
assert.ok(highBand.warnings.some((w) => w.code === "highFrequencyModel"));
assert.ok(highBand.warnings.some((w) => w.code === "lengthClamped"));
assert.ok(highBand.frequencies.every((f) => f < 15000));
const wide = MMC.designAbsorber({
  f1: 10000, f2: 20000, mode: "enclosure", D: 0.1, channelWidth: 0.01,
});
assert.ok(wide.warnings.some((w) => w.code === "channelModeCutoff"));

console.log(failures === 0
  ? "\nAll checks passed."
  : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
