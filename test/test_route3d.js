"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/route3d.js");

for (const shape of ["circle", "square", "rectangle"]) {
  const design = MMC.designAbsorber({
    f1: 620, f2: 5000, mode: "enclosure", shape, D: 0.1,
    faceWidth: 0.1, faceHeight: 0.15,
    lossFactor: 1.5, enforcePrinterConstraints: false,
  });
  const route = MMC.routeChannels3D(design);
  assert.equal(route.channels.length, design.lengths.length);
  for (const [i, channel] of route.channels.entries()) {
    assert.ok(Math.abs(channel.length - design.lengths[i]) < 1e-12);
    let length = 0;
    for (let j = 1; j < channel.points.length; j++) {
      const a = channel.points[j - 1], b = channel.points[j];
      const delta = b.map((value, k) => Math.abs(value - a[k]));
      assert.equal(delta.filter((value) => value > 1e-12).length, 1, "segments must be axis-aligned");
      length += delta.reduce((sum, value) => sum + value, 0);
    }
    assert.ok(Math.abs(length - channel.length) < 1e-9, "each centreline must retain its target length");
    const f = channel.footprint;
    for (const [x, y, z] of channel.points) {
      assert.ok(Math.abs(x - f.x) + route.width / 2 <= f.width / 2 + 1e-12);
      assert.ok(Math.abs(y - f.y) + route.width / 2 <= f.height / 2 + 1e-12);
      assert.ok(z >= route.plate + route.width / 2 - 1e-12);
      assert.ok(z <= route.depth + 2 * route.plate + 1e-12);
    }
    if (shape === "circle") {
      assert.ok(Math.hypot(Math.abs(f.x) + f.width / 2, Math.abs(f.y) + f.height / 2)
        <= design.D / 2 - 0.0016 + 1e-12);
    } else {
      assert.ok(Math.abs(f.x) + f.width / 2 <= design.faceWidth / 2 - 0.0016 + 1e-12);
      assert.ok(Math.abs(f.y) + f.height / 2 <= design.faceHeight / 2 - 0.0016 + 1e-12);
    }
    for (const other of route.channels.slice(0, i)) {
      const g = other.footprint;
      const dx = Math.abs(f.x - g.x) - (f.width + g.width) / 2;
      const dy = Math.abs(f.y - g.y) - (f.height + g.height) / 2;
      assert.ok(dx >= design.printer.wall - 1e-12 || dy >= design.printer.wall - 1e-12,
        "different channels must have isolated footprints");
    }
  }
  for (const fraction of [0.1, 0.5, 0.9]) {
    const rectangles = MMC.sliceRouting3D(route, fraction * (route.depth + 2 * route.plate));
    for (const [i, a] of rectangles.entries()) {
      for (const b of rectangles.slice(0, i)) {
        assert.ok(a.right <= b.left + 1e-12 || b.right <= a.left + 1e-12 ||
          a.top <= b.bottom + 1e-12 || b.top <= a.bottom + 1e-12,
        "slice holes must not overlap");
      }
    }
  }
}

const small = MMC.designAbsorber({
  f1: 620, f2: 5000, mode: "enclosure", D: 0.03,
  lossFactor: 1.5, enforcePrinterConstraints: false,
});
assert.throws(() => MMC.routeChannels3D({ ...small, faceWidth: 0.003, faceHeight: 0.003 }),
  /Not enough face area/);
assert.throws(() => MMC.routeChannels3D({ ...small, mode: "panel" }), /requires an enclosure/);
for (const [count, columns] of [[20, 4], [30, 3], [50, 2], [100, 1]]) {
  const design = {
    mode: "enclosure", shape: "square", faceWidth: 0.05, faceHeight: 0.05,
    channelWidth: 0.003, printer: { wall: 0.001, plate: 0.0012 },
    lengths: Array.from({ length: count }, (_, i) => 0.03 + i * 0.0007),
  };
  const route = MMC.routeChannels3D(design);
  assert.equal(route.columns, columns);
  for (const [i, channel] of route.channels.entries()) {
    const measured = channel.points.slice(1).reduce((sum, p, j) => {
      const q = channel.points[j];
      return sum + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    }, 0);
    assert.ok(Math.abs(measured - design.lengths[i]) < 1e-9);
    for (const other of route.channels.slice(0, i)) {
      const a = channel.footprint, b = other.footprint;
      const dx = Math.abs(a.x - b.x) - (a.width + b.width) / 2;
      const dy = Math.abs(a.y - b.y) - (a.height + b.height) / 2;
      assert.ok(dx >= design.printer.wall - 1e-12 || dy >= design.printer.wall - 1e-12);
    }
  }
}
const sample = {
  width: 2, plate: 1, depth: 12,
  channels: [{ points: [[0, 0, 14], [0, 0, 11], [0, 0, 3], [3, 0, 3],
                        [3, 0, 11], [6, 0, 11], [6, 0, 7]] }],
};
assert.deepEqual(MMC.sliceRouting3D(sample, 0), []);
assert.deepEqual(MMC.sliceRouting3D(sample, 3),
  [{ left: -1, right: 4, bottom: -1, top: 1 }]);
assert.deepEqual(MMC.sliceRouting3D(sample, 5), [
  { left: -1, right: 1, bottom: -1, top: 1 },
  { left: 2, right: 4, bottom: -1, top: 1 },
]);
assert.deepEqual(MMC.sliceRouting3D(sample, 11), [
  { left: -1, right: 1, bottom: -1, top: 1 },
  { left: 2, right: 7, bottom: -1, top: 1 },
]);
assert.deepEqual(MMC.sliceRouting3D(sample, 14),
  [{ left: -1, right: 1, bottom: -1, top: 1 }]);
assert.throws(() => MMC.sliceRouting3D(sample, -1), /slice height/);
assert.throws(() => MMC.sliceRouting3D(sample, 15), /slice height/);
console.log("Experimental 3D routing checks passed.");
