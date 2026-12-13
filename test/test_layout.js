/* Layout + STL smoke test against Python layout results.
 * Run: node test/test_layout.js
 */
"use strict";
const path = require("path");
const MMC = require(path.join(__dirname, "..", "js", "stl.js"));
const assert = require("node:assert/strict");

let failures = 0;
function check(label, cond, detail) {
  if (!cond) failures++;
  console.log(`  ${cond ? "[OK]  " : "[FAIL]"} ${label}${detail ? " — " + detail : ""}`);
}

function hasCrossing(poly) {
  const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) -
    (b[1] - a[1]) * (p[0] - a[0]);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    for (let j = i + 2; j < poly.length; j++) {
      if (i === 0 && j === poly.length - 1) continue;
      const c = poly[j], d = poly[(j + 1) % poly.length];
      if (cross(a, b, c) * cross(a, b, d) < 0 &&
          cross(c, d, a) * cross(c, d, b) < 0) return true;
    }
  }
  return false;
}

const d = MMC.designAbsorber({
  f1: 620, f2: 5000, mode: "enclosure", D: 0.1,
  lossFactor: 1.5, N: 35, channelWidth: 0.002,
});
const lay = MMC.layoutDisc(d);

// The original reference placed 35 channels but their square mouths overlapped.
check("incomplete layout is reported when mouth clearance consumes space",
  lay.placed < d.lengths.length && lay.warnings.some((w) => w.code === "trackOverflow"),
  `${lay.placed}/${d.lengths.length}`);
check("track length ~247 cm",
  Math.abs(lay.trackLength - 2.47) < 0.05,
  (lay.trackLength * 100).toFixed(1) + " cm");

// Slot area ~ length x width (within a few % for the curved path)
const sumLen = d.lengths.slice().sort((a, b) => b - a)
  .slice(0, lay.placed).reduce((a, b) => a + b, 0);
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

assert.ok(d.nLayers > 1);
assert.throws(() => MMC.buildSTL(lay), /Multilayer routing/);
const singleLayerDesign = MMC.designAbsorber({
  f1: 620, f2: 5000, mode: "enclosure", D: 0.12,
  lossFactor: 1.5, N: 35, channelWidth: 0.002,
});
const singleLayerLayout = MMC.layoutDisc(singleLayerDesign);
assert.equal(singleLayerDesign.nLayers, 1);
assert.equal(singleLayerLayout.placed, singleLayerDesign.lengths.length);
assert.equal(MMC.mouthCollisions(singleLayerLayout), false);
const collisionLayout = {
  design: { ...singleLayerDesign, channelWidth: 0.002, lengths: [0.01, 0.01] },
  placed: 2,
  slots: [
    [[0, 0], [0.01, 0], [0.01, 0.002], [0, 0.002]],
    [[0, 0.01], [0.01, 0.01], [0.01, 0.012], [0, 0.012]],
  ],
  mouths: [[0.001, 0.001], [0.005, 0.001]],
};
assert.ok(MMC.mouthCollisions(collisionLayout), "mouth must not intersect another channel");
assert.throws(() => MMC.buildSTL(collisionLayout), /mouth intersects/);
assert.ok(MMC.mouthCollisions({
  ...collisionLayout, mouths: [[0.001, 0.001], [0.0015, 0.001]],
}), "mouth openings must not overlap");
assert.throws(() => MMC.buildSTL({ ...singleLayerLayout, placed: 0 }), /Not all channels fit/);
assert.throws(() => MMC.buildSTL({
  ...singleLayerLayout, design: { ...singleLayerDesign, mode: "panel" },
}), /Only enclosure/);
for (const shape of ["square", "rectangle"]) {
  const shapedDesign = MMC.designAbsorber({
    f1: 620, f2: 5000, mode: "enclosure", shape, faceWidth: 0.1, faceHeight: 0.15,
    lossFactor: 1.5, N: 35, channelWidth: 0.002,
  });
  assert.equal(shapedDesign.faceWidth, 0.1);
  assert.equal(shapedDesign.faceHeight, shape === "square" ? 0.1 : 0.15);
  const shapedLayout = MMC.layoutDisc(shapedDesign);
  assert.ok(shapedLayout.slots.every((slot) => !hasCrossing(slot)),
    `${shape} channel contours must not cross themselves`);
  const bottom = MMC.buildSolids(shapedLayout)[0].tris.flat();
  assert.ok(Math.abs(Math.max(...bottom.map((p) => p[0])) - 0.05) < 1e-12);
  assert.ok(Math.abs(Math.max(...bottom.map((p) => p[1])) - shapedDesign.faceHeight / 2) < 1e-12);
  for (const point of shapedLayout.slots.flat()) {
    assert.ok(Math.abs(point[0]) < shapedDesign.faceWidth / 2);
    assert.ok(Math.abs(point[1]) < shapedDesign.faceHeight / 2);
  }
  assert.throws(() => MMC.buildSTL(shapedLayout), /Non-circular geometry/);
}
assert.throws(() => MMC.designAbsorber({ f1: 620, f2: 5000, shape: "rectangle", faceWidth: 0, faceHeight: 0.1 }),
  /Face dimensions/);
assert.throws(() => MMC.designAbsorber({ f1: 620, f2: 5000, shape: "triangle" }), /Unsupported face shape/);
const elongated = MMC.designAbsorber({
  f1: 620, f2: 5000, mode: "enclosure", shape: "rectangle", faceWidth: 0.03,
  faceHeight: 0.4, N: 35, channelWidth: 0.002,
});
assert.throws(() => MMC.layoutDisc(elongated), /too small or too elongated/);
const stl = MMC.buildSTL(singleLayerLayout);
const nTri = new DataView(stl).getUint32(80, true);
check("STL triangle count sane", nTri > 10000 && nTri < 2e6,
  nTri + " triangles");
check("STL buffer size consistent", stl.byteLength === 84 + nTri * 50,
  (stl.byteLength / 1e6).toFixed(1) + " MB");

console.log(failures === 0 ? "\nAll checks passed."
  : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
