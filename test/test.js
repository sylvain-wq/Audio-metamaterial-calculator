/* Validation of the JavaScript port against the Python reference engine.
 * Run: node test/test.js
 */
"use strict";
const path = require("path");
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

console.log("Case B: full MAT-like design (optimizer parity)");
const B = ref.caseB;
const d = MMC.designAbsorber({
  f1: B.params.f1, f2: B.params.f2, mode: "duct",
  D: B.params.D, ductDiameter: B.params.duct_diameter,
  lossFactor: B.params.loss_factor,
});
close("n_channels", d.lengths.length, B.n_channels, 0);
close("channel_width", d.channelWidth, B.channel_width, 1e-9);
close("phi_total", d.phiTotal, B.phi_total, 1e-6);
close("end_correction", d.endCorrection, B.end_correction, 1e-6);
let maxLenErr = 0;
d.lengths.forEach((L, i) => {
  maxLenErr = Math.max(maxLenErr,
    Math.abs(L * 1e3 - B.lengths_mm[i]) / B.lengths_mm[i]);
});
{
  const ok = maxLenErr < 1e-4;
  if (!ok) failures++;
  console.log(`  ${ok ? "[OK]  " : "[FAIL]"} max length rel err = ` +
    `${(maxLenErr * 100).toFixed(6)} % (tol 0.01 %)`);
}
const a3 = d.absorption(B.freqs);
B.alpha.forEach((want, i) =>
  close(`alpha(${B.freqs[i]} Hz)`, a3[i], want, 1e-4));

console.log(failures === 0
  ? "\nAll checks passed."
  : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
