"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/stacked-routing.js");

function design(D) {
  return MMC.designAbsorber({ f1: 80, f2: 1000, D, mode: "enclosure",
    channelWidth: 0.006, N: 64, lossFactor: 1.5, enforcePrinterConstraints: false });
}

for (const d of [design(0.256), design(0.4)]) {
  const route = MMC.routeStackedChannels3D(d);
  assert.equal(route.channels.length, d.lengths.length);
  assert.ok(route.layerCount > 1);
  assert.ok(route.rows >= 2 && route.columns >= 2);
  for (const [i, channel] of route.channels.entries()) {
    let measured = 0;
    const directions = new Set();
    for (let j = 1; j < channel.points.length; j++) {
      const a = channel.points[j - 1], b = channel.points[j];
      const delta = b.map((v, k) => Math.abs(v - a[k]));
      assert.equal(delta.filter((v) => v > 1e-10).length, 1);
      measured += delta.reduce((sum, v) => sum + v, 0);
      directions.add(delta.findIndex((v) => v > 1e-10));
    }
    assert.ok(Math.abs(measured - d.lengths[i]) < 1e-9);
    assert.deepEqual([...directions].sort(), [0, 1, 2]);
    const f = channel.footprint;
    assert.equal(channel.points[0][2], route.totalHeight);
    for (const [x, y, z] of channel.points) {
      assert.ok(Math.abs(x - f.x) + route.width / 2 <= f.width / 2 + 1e-10);
      assert.ok(Math.abs(y - f.y) + route.width / 2 <= f.height / 2 + 1e-10);
      assert.ok(z >= route.plate + route.width / 2 - 1e-10 && z <= route.totalHeight + 1e-10);
    }
    assert.ok(Math.hypot(Math.abs(f.x) + f.width / 2, Math.abs(f.y) + f.height / 2)
      <= d.D / 2 - 0.0016 + 1e-10);
    for (const other of route.channels.slice(0, i)) {
      const g = other.footprint;
      const dx = Math.abs(f.x - g.x) - (f.width + g.width) / 2;
      const dy = Math.abs(f.y - g.y) - (f.height + g.height) / 2;
      assert.ok(dx >= route.wall - 1e-10 || dy >= route.wall - 1e-10);
    }
  }
  console.log(`D=${d.D * 1000} mm: ${route.layerCount} layers, ` +
    `${(route.totalHeight * 1000).toFixed(1)} mm, ${route.rows}x${route.columns} cells, ` +
    `ideal alpha=${d.score.toFixed(3)}`);
}

const small = design(0.256);
const large = design(0.4);
assert.ok(MMC.routeStackedChannels3D(large).totalHeight <
  MMC.routeStackedChannels3D(small).totalHeight);
assert.throws(() => MMC.routeStackedChannels3D({ ...small, faceWidth: 0.01, faceHeight: 0.01 }),
  /Not enough face area/);
assert.throws(() => MMC.routeStackedChannels3D({
  ...small, lengths: Array(1000).fill(0.5),
}), /Not enough face area/);

for (const shape of ["square", "rectangle"]) {
  const shaped = MMC.designAbsorber({ f1: 300, f2: 1000, mode: "enclosure", shape,
    faceWidth: 0.1, faceHeight: 0.16, channelWidth: 0.003, N: 12 });
  const route = MMC.routeStackedChannels3D(shaped);
  assert.equal(route.channels.length, 12);
  assert.ok(route.channels.every((channel) => {
    const f = channel.footprint;
    return Math.abs(f.x) + f.width / 2 <= shaped.faceWidth / 2 - 0.0016 + 1e-10 &&
      Math.abs(f.y) + f.height / 2 <= shaped.faceHeight / 2 - 0.0016 + 1e-10;
  }));
}
console.log("Experimental stacked routing checks passed.");
