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
assert.equal(route.discCount, route.layerCount + (route.layerCount % 2));
assert.equal(route.totalHeight, route.pathHeight + route.capThickness);
for (const [length, expectedLayers] of [[0.04, 1], [0.08, 2], [0.16, 3], [0.2, 4]]) {
  const routed = MMC.routeDiscStack({ ...design, shape: "square", faceWidth: 0.08,
    channelWidth: 0.004, lengths: [length] });
  assert.equal(routed.layerCount, expectedLayers);
  assert.equal(routed.discCount, expectedLayers + (expectedLayers % 2));
  assert.equal(routed.capThickness, expectedLayers % 2 ? 0.004 : 0);
  assert.ok(Math.abs(routed.totalHeight - (expectedLayers * 0.006 + routed.capThickness)) < 1e-12);
}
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
assert.throws(() => MMC.routeDiscStack({ ...design, shape: "triangle" }), /supported face/);
assert.throws(() => MMC.routeDiscStack({ ...design, faceWidth: 0.02 }), /Not enough face area/);
assert.throws(() => MMC.routeDiscStack({ ...design, lengths: [NaN] }), /Invalid/);
const socketBoundary = { ...design, shape: "square", faceWidth: 0.08, channelWidth: 0.0028 };
assert.ok(MMC.routeDiscStack({ ...socketBoundary, lengths: [0.16] }).discCount > 2);
assert.throws(() => MMC.routeDiscStack({ ...socketBoundary, channelWidth: 0.002799,
  lengths: [0.16] }), /Interior discs are too thin/);
assert.equal(MMC.routeDiscStack({ ...socketBoundary, channelWidth: 0.0025,
  lengths: [0.04] }).discCount, 2, "a two-part stack has no opposed interior sockets");
for (const shape of ["square", "rectangle"]) {
  const rectangular = { ...design, shape, faceWidth: 0.12,
    faceHeight: shape === "square" ? 0.12 : 0.08 };
  const rectangularRoute = MMC.routeDiscStack(rectangular);
  assert.equal(rectangularRoute.channels.length, rectangular.lengths.length);
  for (const channel of rectangularRoute.channels) {
    for (const [x, y] of channel.points) {
      assert.ok(Math.abs(x) + rectangular.channelWidth / 2 <= rectangular.faceWidth / 2 - rectangularRoute.rim + 1e-12);
      assert.ok(Math.abs(y) + rectangular.channelWidth / 2 <= rectangular.faceHeight / 2 - rectangularRoute.rim + 1e-12);
    }
  }
}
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
const squareExample = { mode: "enclosure", shape: "square", faceWidth: 0.3, faceHeight: 0.3,
  f1: 800, f2: 1600, lossFactor: 1.5, maxStackDepth: 0.048,
  printer: { wall: 0.0016, plate: 0.002, bed: 0.305 } };
const squareResult = MMC.optimizeDiscStack(squareExample, [0.006], [256]).bestAttempt;
assert.ok(squareResult);
assert.equal(squareResult.route.layerCount, 6);
assert.equal(squareResult.route.discCount, 6);
assert.ok(Math.abs(squareResult.route.totalHeight - 0.048) < 1e-12);
assert.equal(MMC.optimizeDiscStack({ ...squareExample, maxStackDepth: 0.0479 }, [0.006], [256]).bestAttempt, null);
const manualOptions = { ...options, maxStackDepth: 0,
  printer: { ...options.printer, minChannel: 0.0022 } };
const manualCounts = [1, 2, 4, 8];
const widths = MMC.feasibleDiscStackWidths(manualOptions, manualCounts);
assert.ok(widths.length > 0);
assert.equal(widths[0], 0.003);
assert.equal(MMC.optimizeDiscStack(manualOptions, [0.0025], manualCounts).bestAttempt, null);
assert.ok(widths.every((width) =>
  MMC.optimizeDiscStack(manualOptions, [width], manualCounts).bestAttempt));
assert.deepEqual(MMC.feasibleDiscStackWidths({ ...manualOptions, maxStackDepth: 0.001 }, manualCounts), []);
assert.deepEqual(MMC.feasibleDiscStackWidths({ ...manualOptions,
  printer: { ...manualOptions.printer, bed: manualOptions.D } }, manualCounts), []);
assert.deepEqual(MMC.feasibleDiscStackWidths({ ...manualOptions, shape: "rectangle",
  faceWidth: 0.1, faceHeight: 0.2, printer: { ...manualOptions.printer, bed: 0.15 } }, manualCounts), []);
assert.ok(MMC.feasibleDiscStackWidths({ ...manualOptions, shape: "rectangle",
  faceWidth: 0.1, faceHeight: 0.08, printer: { ...manualOptions.printer, bed: 0.1 } }, manualCounts).length);
const thinDiscs = MMC.feasibleDiscStackWidths({ ...manualOptions,
  printer: { ...manualOptions.printer, minChannel: 0.0008, plate: 0.0006 } }, manualCounts);
assert.ok(thinDiscs.every((width) => width + 0.0006 >= 0.004 - 1e-12));
const unconstrained = MMC.feasibleDiscStackWidths({ ...manualOptions,
  enforcePrinterConstraints: false, printer: undefined }, manualCounts);
assert.equal(unconstrained[0], 0.004);
const highFrequencyWidths = MMC.feasibleDiscStackWidths({ ...manualOptions, f1: 15000, f2: 20000,
  printer: { ...manualOptions.printer, minChannel: 0.002, plate: 0.004 } }, manualCounts);
assert.ok(!highFrequencyWidths.includes(0.002));

const targets = [{ frequency: 180, q: 4 }, { frequency: 600, q: 4 }];
const peakOptions = { ...options, maxStackDepth: 0, peaks: targets };
for (const invalid of [[], Array(11).fill(targets[0]), [{ frequency: 49, q: 4 }],
  [{ frequency: 600, q: 0.49 }], [{ frequency: 600, q: 51 }]]) {
  assert.throws(() => MMC.designAbsorber({ ...options, peaks: invalid }), /1 to 10 peaks/);
}
const bands = MMC.peakBands(targets);
assert.ok(Math.abs((bands[0].high - bands[0].low) - 45) < 1e-10);
assert.ok(Math.abs(Math.sqrt(bands[0].high * bands[0].low) - 180) < 1e-10);
assert.equal(MMC.peakBands([{ frequency: 50, q: 0.5 }])[0].low, 50);
assert.equal(MMC.peakBands([{ frequency: 20000, q: 0.5 }])[0].high, 20000);
let sampled = [];
const constant = MMC.evaluateTargetPeaks(targets, (freqs) => {
  sampled = freqs;
  return freqs.map(() => 0.6);
});
assert.ok(Math.abs(constant.score - 0.6) < 1e-12);
assert.ok(sampled.slice(0, 8).every((f) => f >= bands[0].low && f <= bands[0].high));
assert.ok(sampled.slice(8).every((f) => f >= bands[1].low && f <= bands[1].high));
const selective = MMC.evaluateTargetPeaks(targets, (freqs) => freqs.map((f) => f < 300 ? 0.2 : 0.9));
assert.ok(Math.abs(selective.score - 0.2) < 1e-12, "the weaker target must determine the score");
assert.throws(() => MMC.designAbsorber({ ...peakOptions, channelWidth: 0.006, N: 1 }), /No channel configuration/);
const singlePeak = MMC.designAbsorber({ ...peakOptions, peaks: [targets[0]], channelWidth: 0.006, N: 1 });
assert.equal(singlePeak.lengths.length, 1);
const narrow = MMC.designAbsorber({ ...peakOptions, channelWidth: 0.006, N: 16 });
const broad = MMC.designAbsorber({ ...peakOptions, peaks: targets.map((p) => ({ ...p, q: 1 })),
  channelWidth: 0.006, N: 16 });
assert.notDeepEqual(narrow.lengths, broad.lengths, "Q must affect the physical channel tunings");
const routedPeak = MMC.optimizeDiscStack(peakOptions, [0.006], [16, 32, 64]).bestAttempt;
assert.ok(routedPeak);
assert.deepEqual(routedPeak.design.lengths, routedPeak.route.channels.map((channel) => channel.length));
const measuredPeak = MMC.evaluateTargetPeaks(targets, routedPeak.design.absorption.bind(routedPeak.design));
assert.equal(routedPeak.design.score, measuredPeak.score);
assert.deepEqual(routedPeak.design.peakResults, measuredPeak.results);
const idealPeak = MMC.designAbsorber({ ...peakOptions, channelWidth: 0.006, N: routedPeak.design.lengths.length });
assert.notEqual(routedPeak.design.score, idealPeak.score, "score must use routed, not ideal, lengths");
assert.equal(MMC.optimizeDiscStack({ ...peakOptions, maxStackDepth: 0.001 }, [0.006], [16]).bestAttempt, null);
const tenPeaks = Array.from({ length: 10 }, (_, i) => ({ frequency: 200 + i * 100, q: 4 }));
const tenResult = MMC.optimizeDiscStack({ ...peakOptions, peaks: tenPeaks }, [0.006], [8, 16]);
assert.ok(tenResult.bestAttempt && tenResult.bestAttempt.design.peakResults.length === 10);
assert.equal(tenResult.unroutable, 1, "there must be at least one channel per requested peak");
console.log(`Disc stack: ${route.channels.length} paths, ${route.layerCount} discs, ${(route.totalHeight * 1000).toFixed(1)} mm.`);
