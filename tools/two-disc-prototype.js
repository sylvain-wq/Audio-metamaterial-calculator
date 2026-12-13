"use strict";

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

// Coordinates in mm, viewed from the open side of disc A after assembly.
const paths = [
  [[-38, -27], [-10, -27], [-10, -18], [-38, -18], [-38, -9], [-10, -9], [-10, 0], [0, 0]],
  [[0, 0], [10, 0], [10, 9], [38, 9], [38, 18], [10, 18], [10, 27], [38, 27]],
];
const pins = [[-47, 0], [0, -48], [44, 17]];

function box(kernel, x1, y1, z1, x2, y2, z2) {
  return kernel.makeBoxFromCorners({ x: x1, y: y1, z: z1 }, { x: x2, y: y2, z: z2 });
}

function groove(kernel, points) {
  return points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i];
    return box(kernel, Math.min(x, px) - 2, Math.min(y, py) - 2, 2,
      Math.max(x, px) + 2, Math.max(y, py) + 2, 6.1);
  });
}

function cylinder(kernel, x, y, z, radius, height) {
  return kernel.translate(kernel.makeCylinder(radius, height), x, y, z);
}

function build(kernel) {
  const firstTools = groove(kernel, paths[0]);
  firstTools.push(box(kernel, -40, -29, -0.1, -36, -25, 2.1));
  const firstBase = kernel.cutAll(kernel.makeCylinder(55, 6), firstTools);
  const first = kernel.fuseAll([firstBase, ...pins.map(([x, y]) =>
    cylinder(kernel, x, y, 5.8, 1.5, 3.2))]);

  // The second disc is printed flat and flipped around the X axis at assembly.
  const secondPath = paths[1].map(([x, y]) => [x, -y]);
  const secondTools = groove(kernel, secondPath);
  secondTools.push(...pins.map(([x, y]) => cylinder(kernel, x, -y, 2.6, 1.7, 3.5)));
  const second = kernel.cutAll(kernel.makeCylinder(55, 6), secondTools);
  return [first, second];
}

function validate(kernel, first, second) {
  for (const shape of [first, second]) {
    assert.ok(kernel.isValid(shape), "Invalid disc");
    assert.equal(kernel.getSubShapes(shape, "solid").length, 1, "Disc must be one solid");
  }
  const flipped = kernel.rotate(second, {
    point: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 },
  }, Math.PI);
  const assembledSecond = kernel.translate(flipped, 0, 0, 12);
  assert.ok(Math.abs(kernel.getVolume(kernel.common(first, assembledSecond))) < 1e-5,
    "Discs and centering pins must not overlap");

  const parts = [first, assembledSecond];
  function voidProbe(x, y, z) {
    const probe = box(kernel, x - 0.4, y - 0.4, z - 0.4, x + 0.4, y + 0.4, z + 0.4);
    for (const part of parts) {
      assert.ok(Math.abs(kernel.getVolume(kernel.common(part, probe))) < 1e-6,
        `Blocked channel at ${x}, ${y}, ${z}`);
    }
  }
  paths.forEach((points, level) => {
    const z = level === 0 ? 4 : 8;
    for (let i = 0; i < points.length; i++) {
      voidProbe(points[i][0], points[i][1], z);
      if (i) voidProbe((points[i - 1][0] + points[i][0]) / 2,
        (points[i - 1][1] + points[i][1]) / 2, z);
    }
  });
  voidProbe(0, 0, 6);
  voidProbe(-38, -27, 1);
  const endCap = box(kernel, 37.5, 26.5, 10.5, 38.5, 27.5, 11.5);
  assert.ok(Math.abs(kernel.getVolume(kernel.common(assembledSecond, endCap)) - 1) < 1e-6,
    "The far end must remain closed");

  // Outside the single shared 4 x 4 mm transition, no groove on one side
  // may face a groove on the other side at the glued interface.
  const a = kernel.fuseAll(groove(kernel, paths[0]));
  const b = kernel.fuseAll(groove(kernel, paths[1]));
  const overlap = kernel.common(a, b);
  assert.ok(Math.abs(kernel.getVolume(overlap) - 16 * 4.1) < 1e-4,
    "The two channel levels must meet only at their intended transition");
  return assembledSecond;
}

async function main() {
  const { OcctKernel } = await import("occt-wasm");
  const kernel = await OcctKernel.init();
  try {
    const [first, second] = build(kernel);
    const assembledSecond = validate(kernel, first, second);
    const output = path.join(__dirname, "..", "prototypes", "deux-disques-350hz");
    fs.mkdirSync(output, { recursive: true });
    for (const [name, shape] of [["disque-a", first], ["disque-b", second]]) {
      fs.writeFileSync(path.join(output, `${name}.stl`), kernel.exportStl(shape, 0.05));
      fs.writeFileSync(path.join(output, `${name}.step`), kernel.exportStep(shape));
      const imported = kernel.importStep(fs.readFileSync(path.join(output, `${name}.step`), "utf8"));
      assert.ok(kernel.isValid(imported), `${name}: STEP reimport invalid`);
      assert.equal(kernel.getSubShapes(imported, "solid").length, 1);
    }
    fs.writeFileSync(path.join(output, "assemblage.step"),
      kernel.exportStep(kernel.makeCompound([first, assembledSecond])));
    console.log("Two printable-orientation discs, STEP assembly and geometry checks generated:", output);
  } finally {
    kernel.releaseAll();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
