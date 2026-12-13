/* Layout + STL smoke test against Python layout results.
 * Run: node test/test_layout.js
 */
"use strict";
const path = require("path");
const MMC = require(path.join(__dirname, "..", "js", "stl.js"));

let failures = 0;
function check(label, cond, detail) {
  if (!cond) failures++;
  console.log(`  ${cond ? "[OK]  " : "[FAIL]"} ${label}${detail ? " — " + detail : ""}`);
}

const d = MMC.designAbsorber({
  f1: 620, f2: 5000, mode: "duct", D: 0.1, ductDiameter: 0.014,
  lossFactor: 1.5,
});
const lay = MMC.layoutDisc(d);

// Python reference: 35/35 channels, track 247 cm, used 242 cm.
check("all channels placed", lay.placed === d.lengths.length,
  `${lay.placed}/${d.lengths.length}`);
check("track length ~247 cm",
  Math.abs(lay.trackLength - 2.47) < 0.05,
  (lay.trackLength * 100).toFixed(1) + " cm");
check("used length ~242 cm",
  Math.abs(lay.usedLength - 2.42) < 0.03,
  (lay.usedLength * 100).toFixed(1) + " cm");

// Slot area ~ length x width (within a few % for the curved path)
const sumLen = d.lengths.reduce((a, b) => a + b, 0);
let areaSum = 0;
for (const slot of lay.slots) {
  let a = 0;
  for (let i = 0; i < slot.length; i++) {
    const p = slot[i], q = slot[(i + 1) % slot.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  areaSum += Math.abs(a / 2);
}
const expected = sumLen * d.channelWidth;
check("slot area matches length × width",
  Math.abs(areaSum - expected) / expected < 0.02,
  `rel err ${(Math.abs(areaSum - expected) / expected * 100).toFixed(2)} %`);

const stl = MMC.buildSTL(lay);
const nTri = new DataView(stl).getUint32(80, true);
check("STL triangle count sane", nTri > 10000 && nTri < 2e6,
  nTri + " triangles");
check("STL buffer size consistent", stl.byteLength === 84 + nTri * 50,
  (stl.byteLength / 1e6).toFixed(1) + " MB");

// Write the STL to disk for manual inspection/printing.
require("fs").writeFileSync(
  path.join(__dirname, "sample-absorber.stl"), Buffer.from(stl));
console.log("  sample written: test/sample-absorber.stl");

console.log(failures === 0 ? "\nAll checks passed."
  : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
