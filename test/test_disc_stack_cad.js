"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/disc-stack-cad.js");

async function main() {
  const layouts = [
    MMC.discStackPins(0.03),
    MMC.discStackPins(0.03, 0.03, "square"),
    MMC.discStackPins(0.04, 0.03, "rectangle"),
  ];
  const permutations = [[0, 1, 2], [0, 2, 1], [1, 0, 2],
    [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const layout of layouts) {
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
    for (const [shape, width, height] of [
      ["circle", 30, 30], ["circle", 300, 300],
      ["square", 30, 30], ["square", 300, 300], ["square", 609.6, 609.6],
      ["rectangle", 30, 609.6], ["rectangle", 300, 150], ["rectangle", 609.6, 30],
    ]) {
      const pins = MMC.discStackPins(width / 1000, height / 1000, shape);
      const x = width / 2 - 4.5, y = height / 2 - 4.5;
      const perimeter = shape === "circle" ? Math.PI * width : 2 * (width + height);
      const positions = pins.map(([px, py]) => {
        if (shape === "circle") {
          assert.ok(Math.abs(Math.hypot(px, py) - x) < 1e-8);
          return ((Math.atan2(py, px) + 2 * Math.PI) % (2 * Math.PI)) * width / 2;
        }
        if (Math.abs(py + y) < 1e-8) return (px + x) * width / (2 * x);
        if (Math.abs(px - x) < 1e-8) return width + (py + y) * height / (2 * y);
        if (Math.abs(py - y) < 1e-8) return width + height + (x - px) * width / (2 * x);
        assert.ok(Math.abs(px + x) < 1e-8);
        return 2 * width + height + (y - py) * height / (2 * y);
      }).sort((a, b) => a - b);
      for (let i = 0; i < positions.length; i++) {
        const gap = (i + 1 < positions.length ? positions[i + 1] : positions[0] + perimeter) - positions[i];
        assert.ok(gap <= 100 + 1e-8, `${shape} ${width}x${height}: perimeter gap ${gap} mm`);
      }
      // Best-fit rigid transformations independently check every cyclic alignment.
      const n = pins.length;
      const centroid = pins.reduce(([sx, sy], [px, py]) => [sx + px / n, sy + py / n], [0, 0]);
      for (const reflected of [false, true]) {
        for (let shift = 0; shift < n; shift++) {
          if (!reflected && !shift) continue;
          const map = (i) => (shift + (reflected ? n - i : i)) % n;
          let a = 0, b = 0;
          for (let i = 0; i < n; i++) {
            const sx = pins[i][0] - centroid[0], sy = (pins[i][1] - centroid[1]) * (reflected ? -1 : 1);
            const tx = pins[map(i)][0] - centroid[0], ty = pins[map(i)][1] - centroid[1];
            a += sx * tx + sy * ty;
            b += sx * ty - sy * tx;
          }
          const angle = Math.atan2(b, a), c = Math.cos(angle), s = Math.sin(angle);
          const rms = Math.sqrt(pins.reduce((sum, pin, i) => {
            const sx = pin[0] - centroid[0], sy = (pin[1] - centroid[1]) * (reflected ? -1 : 1);
            const tx = pins[map(i)][0] - centroid[0], ty = pins[map(i)][1] - centroid[1];
            return sum + (sx * c - sy * s - tx) ** 2 + (sx * s + sy * c - ty) ** 2;
          }, 0) / n);
          assert.ok(rms > 0.2, `${shape} ${width}x${height}: ambiguous rotated or reflected fit`);
        }
      }
    }
  }
  const { OcctKernel } = await import("occt-wasm");
  const kernel = await OcctKernel.init();
  try {
    for (const shape of ["circle", "square", "rectangle"]) {
    const cases = shape === "circle" ? [[0.14, true], [0.12, false]] :
      shape === "square" ? [[0.27, true], [0.22, false]] : [[0.2, true], [0.16, false]];
    for (const [longest, hasCap] of cases) {
    const design = {
      mode: "enclosure", shape, faceWidth: 0.08, faceHeight: shape === "rectangle" ? 0.06 : 0.08, channelWidth: 0.004,
      printer: { wall: 0.0016, plate: 0.002 }, lengths: [longest - 0.01, longest],
    };
    const route = MMC.routeDiscStack(design);
    assert.ok(route.layerCount >= 4);
    assert.equal(route.discCount > route.layerCount, hasCap);
    const shapes = Array.from({ length: route.discCount }, (_, i) =>
      MMC.buildDiscStackPart(kernel, design, route, i));
    for (const [index, shape] of shapes.entries()) {
      assert.ok(kernel.isValid(shape));
      if (design.shape !== "circle") {
        const bounds = kernel.getBoundingBox(shape);
        assert.ok(bounds.xmax - bounds.xmin <= design.faceWidth * 1000 + 0.001,
          "raised marks must fit inside the requested plate width");
        assert.ok(bounds.ymax - bounds.ymin <= design.faceHeight * 1000 + 0.001,
          "raised marks must fit inside the requested plate height");
      }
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
    const pins = MMC.discStackPins(design.faceWidth, design.faceHeight, design.shape);
    for (const [x, y] of pins) {
      for (let i = 1; i < assembly.length; i++) {
        const z = i * step * 1000;
        const pin = kernel.translate(kernel.makeCylinder(1.5, 4), x, y, z - 2);
        for (const part of assembly) {
          assert.ok(Math.abs(kernel.getVolume(kernel.common(part, pin))) < 1e-5,
            "4 mm alignment pins must fit both sockets at each interface");
        }
        if (x === pins[0][0] && y === pins[0][1]) {
          for (const offset of [-0.09, 0.09]) {
            const shifted = kernel.translate(kernel.makeCylinder(1.5, 4), x, y, z - 2 + offset);
            for (const part of [assembly[i - 1], assembly[i]]) {
              assert.ok(Math.abs(kernel.getVolume(kernel.common(part, shifted))) < 1e-5,
                "the nominal 0.2 mm axial play must remain available");
            }
          }
          for (const offset of [-0.11, 0.11]) {
            const shifted = kernel.translate(kernel.makeCylinder(1.5, 4), x, y, z - 2 + offset);
            const stop = offset < 0 ? assembly[i - 1] : assembly[i];
            assert.ok(kernel.getVolume(kernel.common(stop, shifted)) > 0.001,
              "both socket bottoms must prevent excessive pin insertion");
          }
        }
        for (let i = 0; i < assembly.length; i++) {
          const z = i < route.layerCount ? (i + 0.5) * step * 1000 :
            (route.pathHeight + route.capThickness / 2) * 1000;
          const r = design.faceWidth * 500 + 0.12;
          const mark = shape === "circle"
            ? probe(r * Math.cos(-Math.PI / 4), r * Math.sin(-Math.PI / 4), z)
            : probe(design.faceWidth * 500 - 0.12, 0, z);
          assert.ok(kernel.getVolume(kernel.common(assembly[i], mark)) > 0,
            "each assembled disc has a raised alignment arrow at the same angle");
        }
      }
      assert.ok(kernel.getVolume(kernel.common(assembly[0], probe(x, y, 0.3))) > 0,
        "front alignment sockets must be blind");
      assert.ok(kernel.getVolume(kernel.common(assembly[assembly.length - 1],
        probe(x, y, route.totalHeight * 1000 - 0.3))) > 0,
      "rear alignment sockets must be blind");
      for (let i = 1; i < assembly.length - 1; i++) {
        assert.ok(kernel.getVolume(kernel.common(assembly[i], probe(x, y, (i + 0.5) * step * 1000))) > 0.06,
          "opposed interior sockets must retain a solid separating web");
      }
    }
    for (const channel of route.channels) {
      const [x, y] = channel.points[channel.points.length - 1];
      assert.ok(kernel.getVolume(kernel.common(assembly[assembly.length - 1],
        probe(x * 1000, y * 1000, route.totalHeight * 1000 - 0.3))) > 0,
      "the rear face must close every channel with or without a separate cap");
    }
    assert.throws(() => MMC.buildDiscStackPart(kernel, design, route, route.discCount), /selection/);
    console.log(`${shape} stack CAD (${hasCap ? "with cap" : "closed last plate"}): ${assembly.length} solids and channel continuity checks passed.`);
    kernel.releaseAll();
    }
    }
    const boundaryDesign = {
      mode: "enclosure", shape: "square", faceWidth: 0.08, faceHeight: 0.08, channelWidth: 0.0028,
      printer: { wall: 0.0016, plate: 0.002 }, lengths: [0.16],
    };
    const boundaryRoute = MMC.routeDiscStack(boundaryDesign);
    const boundaryPart = MMC.buildDiscStackPart(kernel, boundaryDesign, boundaryRoute, 1);
    const [bx, assembledY] = MMC.discStackPins(0.08, 0.08, "square")[0];
    const by = -assembledY;
    function socketProbe(z) {
      return kernel.makeBoxFromCorners({ x: bx - 0.2, y: by - 0.2, z: z - 0.2 },
        { x: bx + 0.2, y: by + 0.2, z: z + 0.2 });
    }
    const webProbe = kernel.makeBoxFromCorners({ x: bx - 0.2, y: by - 0.2, z: 2.1 },
      { x: bx + 0.2, y: by + 0.2, z: 2.7 });
    assert.ok(kernel.getVolume(kernel.common(boundaryPart, webProbe)) > 0.0959,
      "the minimum 4.8 mm interior plate retains its 0.6 mm web");
    for (const z of [0.3, 4.5]) {
      assert.ok(Math.abs(kernel.getVolume(kernel.common(boundaryPart, socketProbe(z)))) < 1e-6,
        "both socket entrances must remain open at the minimum thickness");
    }
    assert.throws(() => MMC.buildDiscStackPart(kernel, boundaryDesign,
      { ...boundaryRoute, width: 0.002799 }, 1), /too thin for blind alignment sockets/);
    kernel.releaseAll();
    const pairDesign = { ...boundaryDesign, channelWidth: 0.002, lengths: [0.04] };
    const pairRoute = MMC.routeDiscStack(pairDesign);
    assert.equal(pairRoute.discCount, 2);
    for (let i = 0; i < pairRoute.discCount; i++) {
      assert.ok(kernel.isValid(MMC.buildDiscStackPart(kernel, pairDesign, pairRoute, i)),
        "end-only plates can be thinner than 4.8 mm");
    }
    assert.throws(() => MMC.buildDiscStackPart(kernel, pairDesign,
      { ...pairRoute, capThickness: 0.00269 }, 1), /too thin for blind alignment sockets/);
    kernel.releaseAll();
    for (const shape of ["square", "rectangle"]) {
      const design = {
        mode: "enclosure", shape, faceWidth: 0.6096,
        faceHeight: shape === "square" ? 0.6096 : 0.1, channelWidth: 0.006,
        printer: { wall: 0.0016, plate: 0.002 }, lengths: [0.2],
      };
      const route = MMC.routeDiscStack(design);
      const part = MMC.buildDiscStackPart(kernel, design, route, 0);
      const bounds = kernel.getBoundingBox(part);
      assert.ok(kernel.isValid(part));
      assert.ok(bounds.xmax - bounds.xmin <= 609.601, "24-inch width includes raised marks");
      assert.ok(bounds.ymax - bounds.ymin <= design.faceHeight * 1000 + 0.001);
      kernel.releaseAll();
    }
  } finally {
    kernel.releaseAll();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
