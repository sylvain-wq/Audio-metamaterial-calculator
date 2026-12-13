"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/step.js");
require("../js/stacked-routing.js");

async function main() {
  const { OcctKernel } = await import("occt-wasm");
  const kernel = await OcctKernel.init();
  const design = {
    mode: "enclosure", shape: "square", faceWidth: 0.025, faceHeight: 0.025,
    channelWidth: 0.002, printer: { wall: 0.001, plate: 0.0012 },
    lengths: [0.07, 0.09],
  };
  const route = MMC.routeStackedChannels3D(design);
  assert.ok(route.layerCount > 1);
  const [solid] = MMC.buildExperimentalRoutingSolids(kernel, design, route, 1);
  assert.ok(kernel.isValid(solid.shape));
  assert.equal(kernel.getSubShapes(solid.shape, "solid").length, 1);
  assert.ok(kernel.getVolume(solid.shape) < design.faceWidth * design.faceHeight * route.totalHeight * 1e9);

  function probe(point, half) {
    return kernel.makeBoxFromCorners(
      { x: (point[0] - half) * 1000, y: (point[1] - half) * 1000, z: (point[2] - half) * 1000 },
      { x: (point[0] + half) * 1000, y: (point[1] + half) * 1000, z: (point[2] + half) * 1000 });
  }
  const radius = route.width / 10;
  for (const channel of route.channels) {
    for (let i = 1; i < channel.points.length; i++) {
      const a = channel.points[i - 1], b = channel.points[i];
      const middle = a.map((v, axis) => (v + b[axis]) / 2);
      assert.ok(Math.abs(kernel.getVolume(kernel.common(solid.shape, probe(middle, radius)))) < 1e-6,
        "every channel segment must remain open");
      if (i < channel.points.length - 1) {
        assert.ok(Math.abs(kernel.getVolume(kernel.common(solid.shape, probe(b, radius)))) < 1e-6,
          "every bend and level transition must remain open");
      }
    }
    const end = channel.points[channel.points.length - 1];
    const bottomProbe = probe([end[0], end[1], route.plate / 2], route.plate / 4);
    assert.ok(Math.abs(kernel.getVolume(kernel.common(solid.shape, bottomProbe)) -
      (route.plate * 500) ** 3) < 1e-6, "the bottom must remain closed");
  }
  const step = kernel.exportStep(solid.shape);
  const imported = kernel.importStep(step);
  assert.ok(kernel.isValid(imported));
  assert.equal(kernel.getSubShapes(imported, "solid").length, 1);
  kernel.releaseAll();
  console.log("Experimental monolithic solid and channel continuity checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
