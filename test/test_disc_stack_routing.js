"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/disc-stack-routing.js");

const design = {
  mode: "enclosure", shape: "circle", faceWidth: 0.22, channelWidth: 0.006,
  printer: { wall: 0.0016, plate: 0.002 },
  lengths: [0.25, 0.45, 0.8, 1.05],
};
const route = MMC.routeDiscStack(design);
assert.equal(route.channels.length, design.lengths.length);
assert.ok(route.layerCount > 2);
assert.equal(route.pathHeight, route.layerCount * (design.printer.plate + design.channelWidth));
assert.equal(route.discCount, route.layerCount + 1);
assert.equal(route.totalHeight, route.pathHeight + route.capThickness);
for (let i = 0; i < route.channels.length; i++) {
  const channel = route.channels[i];
  const measured = channel.points.slice(1).reduce((sum, p, j) =>
    sum + Math.hypot(...p.map((v, axis) => v - channel.points[j][axis])), 0);
  assert.ok(Math.abs(measured - channel.length) < 1e-10);
  assert.ok(channel.length <= design.lengths[i] + 1e-10);
  assert.ok(design.lengths[i] - channel.length <= design.channelWidth + 2 * design.printer.plate + 1e-10);
  assert.ok(channel.points.every((p) => Math.hypot(p[0], p[1]) <= design.faceWidth / 2 - route.rim));
  assert.ok(channel.points.every((p) => p[2] >= 0 && p[2] <= route.totalHeight));
  for (let j = 0; j < i; j++) {
    const a = channel.footprint, b = route.channels[j].footprint;
    const pitch = design.channelWidth + design.printer.wall;
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    assert.ok(dx >= 2 * pitch - 1e-10 || dy >= a.span + pitch - 1e-10,
      "channel footprints must be separated by a wall");
  }
}
assert.throws(() => MMC.routeDiscStack({ ...design, shape: "square" }), /circular/);
assert.throws(() => MMC.routeDiscStack({ ...design, faceWidth: 0.02 }), /Not enough face area/);
assert.throws(() => MMC.routeDiscStack({ ...design, lengths: [NaN] }), /Invalid/);
const options = {
  mode: "enclosure", shape: "circle", D: 0.22, f1: 80, f2: 500,
  lossFactor: 1.5, printer: { wall: 0.0016, plate: 0.002, bed: 0.305 },
  enforcePrinterConstraints: true, maxStackDepth: 0.3556,
};
const result = MMC.optimizeDiscStack(options, [0.006], [16, 32, 64, 128]);
assert.ok(result.bestAttempt);
assert.ok(result.bestAttempt.route.totalHeight <= options.maxStackDepth);
assert.deepEqual(result.bestAttempt.design.lengths,
  result.bestAttempt.route.channels.map((channel) => channel.length));
assert.ok(result.bestAttempt.design.score < result.target);
assert.ok(MMC.optimizeDiscStack({ ...options, maxStackDepth: 0.001 }, [0.006], [16]).tooDeep > 0);
const manualOptions = { ...options, maxStackDepth: 0,
  printer: { ...options.printer, minChannel: 0.0022 } };
const manualCounts = [1, 2, 4, 8];
const widths = MMC.feasibleDiscStackWidths(manualOptions, manualCounts);
assert.ok(widths.length > 0);
assert.equal(widths[0], 0.0025);
assert.ok(widths.every((width) =>
  MMC.optimizeDiscStack(manualOptions, [width], manualCounts).bestAttempt));
assert.deepEqual(MMC.feasibleDiscStackWidths({ ...manualOptions, maxStackDepth: 0.001 }, manualCounts), []);
assert.deepEqual(MMC.feasibleDiscStackWidths({ ...manualOptions,
  printer: { ...manualOptions.printer, bed: manualOptions.D } }, manualCounts), []);
const thinDiscs = MMC.feasibleDiscStackWidths({ ...manualOptions,
  printer: { ...manualOptions.printer, minChannel: 0.0008, plate: 0.0006 } }, manualCounts);
assert.ok(thinDiscs.every((width) => width + 0.0006 >= 0.004 - 1e-12));
const unconstrained = MMC.feasibleDiscStackWidths({ ...manualOptions,
  enforcePrinterConstraints: false, printer: undefined }, manualCounts);
assert.equal(unconstrained[0], 0.003);
const highFrequencyWidths = MMC.feasibleDiscStackWidths({ ...manualOptions, f1: 15000, f2: 20000,
  printer: { ...manualOptions.printer, minChannel: 0.002, plate: 0.004 } }, manualCounts);
assert.ok(!highFrequencyWidths.includes(0.002));
console.log(`Disc stack: ${route.channels.length} paths, ${route.layerCount} discs, ${(route.totalHeight * 1000).toFixed(1)} mm.`);
