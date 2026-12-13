"use strict";
const assert = require("node:assert/strict");
const MMC = require("../js/monolith-optimizer.js");

const options = { f1: 80, f2: 1000, mode: "enclosure", D: 0.256,
  lossFactor: 1.5, enforcePrinterConstraints: false };
const widths = [0.004, 0.006], counts = [16, 32, 64];
const result = MMC.optimizeMonolith({ ...options, ATarget: 0.075 }, widths, counts);
assert.equal(result.feasible, true);
assert.equal(result.tested, 6);
assert.equal(result.unroutable, 0);
assert.ok(result.best.design.score >= result.target);
assert.equal(result.best.design.channelWidth, 0.004);
assert.equal(result.best.design.lengths.length, 64);
assert.ok(Math.abs(result.best.route.totalHeight - 0.048) < 1e-10);

const infeasible = MMC.optimizeMonolith({ ...options, ATarget: 0.9 }, widths, counts);
assert.equal(infeasible.feasible, false);
assert.equal(infeasible.best, null);
assert.ok(infeasible.bestAttempt.design.score < 0.9);
assert.equal(infeasible.bestAttempt.design.lengths.length, 64);
assert.equal(infeasible.bestAttempt.design.channelWidth, 0.006);
const noRoom = MMC.optimizeMonolith(options, [0.006], [1000]);
assert.equal(noRoom.feasible, false);
assert.equal(noRoom.bestAttempt, null);
assert.equal(noRoom.unroutable, 1);
assert.throws(() => MMC.optimizeMonolith(options, [0], [1]), /Invalid/);
const tieA = { design: { channelWidth: 0.006, lengths: [1], score: 0.5 }, route: { totalHeight: 0.1 } };
const tieB = { design: { channelWidth: 0.004, lengths: [1, 2], score: 0.5 }, route: { totalHeight: 0.1 } };
const merged = MMC.mergeMonolithResults([
  { best: tieA, bestAttempt: tieA, tested: 1, unroutable: 0 },
  { best: tieB, bestAttempt: tieB, tested: 1, unroutable: 0 },
], 0.4);
assert.equal(merged.best, tieB);
assert.equal(merged.bestAttempt, tieB);
console.log("Bounded monolithic depth optimization checks passed.");
