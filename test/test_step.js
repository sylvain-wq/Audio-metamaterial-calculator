"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/step.js");
require("../js/route3d.js");

function area(poly) {
  return Math.abs(poly.reduce((sum, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2);
}

async function main() {
  const { OcctKernel } = await import("occt-wasm");
  const kernel = await OcctKernel.init();
  const design = MMC.designAbsorber({
    f1: 620, f2: 5000, mode: "enclosure", D: 0.12,
    lossFactor: 1.5, N: 35, channelWidth: 0.002,
  });
  const layout = MMC.layoutDisc(design);
  assert.equal(design.nLayers, 1);
  assert.equal(layout.placed, design.lengths.length);
  assert.throws(() => MMC.buildSTEP(kernel, { ...layout, placed: 0 }, "assembly"), /Not all channels/);
  assert.throws(() => MMC.buildSTEP(kernel, {
    ...layout, design: { ...design, nLayers: 2 },
  }, "assembly"), /Multilayer/);
  assert.throws(() => MMC.buildSTEP(kernel, {
    ...layout, design: { ...design, mode: "panel" },
  }, "assembly"), /Only enclosure/);
  assert.throws(() => MMC.buildSTEP(kernel, {
    ...layout, design: { ...design, shape: "square" },
  }, "assembly"), /Non-circular/);
  assert.throws(() => MMC.buildSTEP(kernel, layout, "unknown"), /Unknown/);

  const plate = design.printer.plate;
  const width = design.channelWidth;
  const discArea = 192 * (design.D / 2) ** 2 * Math.sin(2 * Math.PI / 192) / 2;
  const expected = {
    bottom: discArea * plate,
    channels: (discArea - layout.slots.reduce((sum, slot) => sum + area(slot), 0)) * width,
    face: (discArea - layout.mouths.length * width ** 2) * plate,
  };
  expected.assembly = expected.bottom + expected.channels + expected.face;
  for (const part of ["bottom", "channels", "face", "assembly"]) {
    const step = MMC.buildSTEP(kernel, layout, part);
    assert.ok(step.startsWith("ISO-10303-21;"));
    const shape = kernel.importStep(step);
    assert.equal(kernel.getSubShapes(shape, "solid").length, part === "assembly" ? 3 : 1);
    assert.ok(kernel.isValid(shape), `${part} STEP must reimport as valid geometry`);
    const volume = kernel.getVolume(shape);
    assert.ok(Math.abs(volume - expected[part] * 1e9) < 0.01,
      `${part} volume ${volume} differs from contour volume`);
    console.log(`[OK] ${part}: ${step.length} bytes, ${volume.toFixed(2)} mm³`);
    if (part === "assembly" && process.env.MMC_STEP_TEST_OUTPUT) {
      require("node:fs").writeFileSync(process.env.MMC_STEP_TEST_OUTPUT, step);
    }
    kernel.releaseAll();
  }

  for (const shape of ["circle", "rectangle"]) {
    const candidate = {
      mode: "enclosure", shape, faceWidth: 0.03, faceHeight: shape === "circle" ? 0.03 : 0.025,
      channelWidth: 0.002, printer: { wall: 0.001, plate: 0.0012 },
      lengths: [0.025, 0.035, 0.05],
    };
    const route = MMC.routeChannels3D(candidate);
    const layers = MMC.buildExperimentalRoutingSolids(kernel, candidate, route, 3);
    assert.equal(layers.length, 3);
    const totalHeight = route.depth + 2 * route.plate;
    const breaks = [0, totalHeight];
    for (const channel of route.channels) {
      for (const point of channel.points) {
        breaks.push(Math.max(0, Math.min(totalHeight, point[2] - route.width / 2)));
        breaks.push(Math.max(0, Math.min(totalHeight, point[2] + route.width / 2)));
      }
    }
    breaks.sort((a, b) => a - b);
    let voidVolume = 0;
    for (let i = 1; i < breaks.length; i++) {
      const z0 = breaks[i - 1], z1 = breaks[i];
      if (z1 <= z0) continue;
      const rectangles = MMC.sliceRouting3D(route, (z0 + z1) / 2);
      const area = rectangles.reduce((sum, r) =>
        sum + (r.right - r.left) * (r.top - r.bottom), 0);
      voidVolume += area * (z1 - z0);
    }
    const faceArea = shape === "circle" ? Math.PI * candidate.faceWidth ** 2 / 4
      : candidate.faceWidth * candidate.faceHeight;
    const expectedVolume = (faceArea * totalHeight - voidVolume) * 1e9;
    const volume = layers.reduce((sum, layer) => sum + kernel.getVolume(layer.shape), 0);
    assert.ok(Math.abs(volume - expectedVolume) < 0.001,
      `${shape} layer volume ${volume} differs from swept-channel volume ${expectedVolume}`);
    for (let i = 1; i < layers.length; i++) {
      assert.equal(layers[i - 1].z1, layers[i].z0);
    }
    for (const channel of route.channels) {
      for (let i = 1; i < channel.points.length; i++) {
        const a = channel.points[i - 1], b = channel.points[i];
        const midpoint = a.map((v, axis) => (v + b[axis]) / 2);
        const radius = route.width / 10;
        const probe = kernel.makeBoxFromCorners(
          { x: (midpoint[0] - radius) * 1000, y: (midpoint[1] - radius) * 1000,
            z: (midpoint[2] - radius) * 1000 },
          { x: (midpoint[0] + radius) * 1000, y: (midpoint[1] + radius) * 1000,
            z: (midpoint[2] + radius) * 1000 });
        for (const layer of layers) {
          assert.ok(Math.abs(kernel.getVolume(kernel.common(layer.shape, probe))) < 1e-6,
            "channel segment must remain open in all layers");
        }
      }
    }
    const longest = route.channels[route.channels.length - 1];
    const verticalStart = longest.points[1], verticalEnd = longest.points[2];
    let checkedInterfaces = 0;
    for (const layer of layers.slice(1)) {
      const z = layer.z0;
      if (z <= Math.min(verticalStart[2], verticalEnd[2]) + route.width / 2 ||
          z >= Math.max(verticalStart[2], verticalEnd[2]) - route.width / 2) continue;
      checkedInterfaces++;
      const radius = route.width / 10;
      const probe = kernel.makeBoxFromCorners(
        { x: (verticalStart[0] - radius) * 1000, y: (verticalStart[1] - radius) * 1000,
          z: (z - radius) * 1000 },
        { x: (verticalStart[0] + radius) * 1000, y: (verticalStart[1] + radius) * 1000,
          z: (z + radius) * 1000 });
      for (const part of layers) {
        assert.ok(Math.abs(kernel.getVolume(kernel.common(part.shape, probe))) < 1e-6,
          "the channel must remain open across a layer interface");
      }
    }
    assert.ok(checkedInterfaces > 0, "test must exercise a channel crossing a layer interface");
    const closedRadius = Math.min(route.plate, route.width) / 4;
    const closedEnd = kernel.makeBoxFromCorners(
      { x: (verticalStart[0] - closedRadius) * 1000, y: (verticalStart[1] - closedRadius) * 1000,
        z: (route.plate / 2 - closedRadius) * 1000 },
      { x: (verticalStart[0] + closedRadius) * 1000, y: (verticalStart[1] + closedRadius) * 1000,
        z: (route.plate / 2 + closedRadius) * 1000 });
    const closedVolume = layers.reduce((sum, layer) =>
      sum + kernel.getVolume(kernel.common(layer.shape, closedEnd)), 0);
    assert.ok(Math.abs(closedVolume - (closedRadius * 2000) ** 3) < 1e-6,
      "bottom plate must close the channel");
    const step = kernel.exportStep(kernel.makeCompound(layers.map((layer) => layer.shape)));
    const imported = kernel.importStep(step);
    assert.ok(kernel.isValid(imported));
    assert.equal(kernel.getSubShapes(imported, "solid").length, layers.length);
    assert.ok(Math.abs(kernel.getVolume(imported) - expectedVolume) < 0.001);
    console.log(`[OK] experimental ${shape}: ${layers.length} validated solids`);
    kernel.releaseAll();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
