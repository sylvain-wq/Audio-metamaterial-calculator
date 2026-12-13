"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/disc-stack-cad.js");

async function main() {
  const layout = MMC.discStackPins(0.03);
  const permutations = [[0, 1, 2], [0, 2, 1], [1, 0, 2],
    [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const reflected of [false, true]) {
    for (const order of permutations) {
      if (!reflected && order.every((value, i) => value === i)) continue;
      let minimumError = Infinity;
      for (let angle = 0; angle < 2 * Math.PI; angle += 0.0005) {
        const c = Math.cos(angle), s = Math.sin(angle);
        const error = Math.max(...order.map((j, i) => {
          const [x, y0] = layout[j], y = reflected ? -y0 : y0;
          return Math.hypot(x * c - y * s - layout[i][0], x * s + y * c - layout[i][1]);
        }));
        minimumError = Math.min(minimumError, error);
      }
      assert.ok(minimumError > 0.4,
        "no rotated or reflected pin layout can fit within the nominal clearance");
    }
  }
  const { OcctKernel } = await import("occt-wasm");
  const kernel = await OcctKernel.init();
  try {
    const design = {
      mode: "enclosure", shape: "circle", faceWidth: 0.08, channelWidth: 0.004,
      printer: { wall: 0.0016, plate: 0.002 }, lengths: [0.22, 0.27],
    };
    const route = MMC.routeDiscStack(design);
    assert.ok(route.layerCount >= 4);
    const shapes = Array.from({ length: route.discCount }, (_, i) =>
      MMC.buildDiscStackPart(kernel, design, route, i));
    for (const [index, shape] of shapes.entries()) {
      assert.ok(kernel.isValid(shape));
      const imported = kernel.importStep(kernel.exportStep(shape));
      assert.ok(kernel.isValid(imported), `Disc ${index + 1} must survive a STEP round-trip`);
      assert.equal(kernel.getSubShapes(imported, "solid").length, 1);
    }
    const step = route.width + route.plate;
    const assembly = shapes.map((shape, i) => {
      if (i % 2 === 0 && i !== route.layerCount) return kernel.translate(shape, 0, 0, i * step * 1000);
      const rotated = kernel.rotate(shape, {
        point: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 },
      }, Math.PI);
      return kernel.translate(rotated, 0, 0,
        (i === route.layerCount ? route.totalHeight : (i + 1) * step) * 1000);
    });
    function probe(x, y, z) {
      const p = 0.2;
      return kernel.makeBoxFromCorners({ x: x - p, y: y - p, z: z - p },
        { x: x + p, y: y + p, z: z + p });
    }
    for (const i of [0, 1, shapes.length - 1]) {
      const stl = Buffer.from(kernel.exportStl(shapes[i], 0.05));
      const triangles = stl.readUInt32LE(80);
      assert.equal(stl.length, 84 + 50 * triangles);
      const edges = new Map();
      for (let t = 0; t < triangles; t++) {
        const vertices = Array.from({ length: 3 }, (_, v) =>
          Array.from({ length: 3 }, (_, axis) =>
            Math.round(stl.readFloatLE(84 + 50 * t + 12 + 12 * v + 4 * axis) * 10000)).join(","));
        for (let v = 0; v < 3; v++) {
          const key = [vertices[v], vertices[(v + 1) % 3]].sort().join("|");
          edges.set(key, (edges.get(key) || 0) + 1);
        }
      }
      const badEdges = [...edges].filter(([, count]) => count !== 2);
      assert.equal(badEdges.length, 0,
        `Disc ${i + 1} STL must have a closed manifold surface: ${JSON.stringify(badEdges.slice(0, 3))}`);
    }
    for (let i = 0; i < assembly.length - 1; i++) {
      assert.ok(Math.abs(kernel.getVolume(kernel.common(assembly[i], assembly[i + 1]))) < 1e-5,
        "Adjacent discs must not overlap");
    }
    for (const channel of route.channels) {
      for (let i = 1; i < channel.points.length; i++) {
        const a = channel.points[i - 1], b = channel.points[i];
        const samples = [0.5];
        for (let boundary = 1; boundary < route.layerCount; boundary++) {
          const z = route.pathHeight - boundary * step;
          if (z > Math.min(a[2], b[2]) + 0.00021 && z < Math.max(a[2], b[2]) - 0.00021) {
            samples.push((z - a[2]) / (b[2] - a[2]));
          }
        }
        for (const t of samples) {
          const x = (a[0] + (b[0] - a[0]) * t) * 1000;
          const y = (a[1] + (b[1] - a[1]) * t) * 1000;
          const z = (route.pathHeight - (a[2] + (b[2] - a[2]) * t)) * 1000;
          const sample = probe(x, y, z);
          for (const part of assembly) {
            assert.ok(Math.abs(kernel.getVolume(kernel.common(part, sample))) < 1e-6,
              "The routed channel must be open through every part and interface");
          }
        }
      }
    }
    for (const [x, y] of MMC.discStackPins(design.faceWidth)) {
      for (let i = 1; i < assembly.length; i++) {
        const z = i * step * 1000;
        const pin = kernel.translate(kernel.makeCylinder(1.5, 4), x, y, z - 2);
        for (const part of assembly) {
          assert.ok(Math.abs(kernel.getVolume(kernel.common(part, pin))) < 1e-5,
            "4 mm alignment pins must fit both sockets at each interface");
        }
        for (let i = 0; i < assembly.length; i++) {
          const z = i < route.layerCount ? (i + 0.5) * step * 1000 :
            (route.pathHeight + route.capThickness / 2) * 1000;
          const r = design.faceWidth * 500 + 0.12;
          const mark = probe(r * Math.cos(-Math.PI / 4), r * Math.sin(-Math.PI / 4), z);
          assert.ok(kernel.getVolume(kernel.common(assembly[i], mark)) > 0,
            "each assembled disc has a raised alignment arrow at the same angle");
        }
      }
      assert.ok(kernel.getVolume(kernel.common(assembly[0], probe(x, y, 0.3))) > 0,
        "front alignment sockets must be blind");
      assert.ok(kernel.getVolume(kernel.common(assembly[assembly.length - 1],
        probe(x, y, route.totalHeight * 1000 - 0.3))) > 0,
      "rear cap must be closed at its outer face");
    }
    assert.throws(() => MMC.buildDiscStackPart(kernel, design, route, route.discCount), /selection/);
    console.log(`Disc-stack CAD: ${assembly.length} solids and channel continuity checks passed.`);
  } finally {
    kernel.releaseAll();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
