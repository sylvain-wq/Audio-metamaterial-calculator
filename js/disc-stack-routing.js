/*
 * Experimental routing for pairs of face-to-face, separately printed discs.
 * The output describes centrelines only; it is not an exportable solid.
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined" ? require("./generator.js") : null);
  if (typeof require !== "undefined") require("./disc-stack-spec.js");
  const PIN = MMC.DISC_PIN_MM;
  const RIM = 0.008;
  const MAX_DISCS = 512;

  function cellsForHeight(shape, faceWidth, faceHeight, width, wall, span) {
    const halfWidth = faceWidth / 2 - RIM, halfHeight = faceHeight / 2 - RIM;
    const pitch = width + wall;
    const cells = [];
    for (let y = -halfHeight + width / 2; y + span + width / 2 <= halfHeight + 1e-12;
         y += span + width + wall) {
      for (let x = -halfWidth + width / 2; x + pitch + width / 2 <= halfWidth + 1e-12;
           x += 2 * pitch) {
        const xmax = Math.max(Math.abs(x - width / 2), Math.abs(x + pitch + width / 2));
        const ymax = Math.max(Math.abs(y - width / 2), Math.abs(y + span + width / 2));
        if (shape !== "circle" || Math.hypot(xmax, ymax) <= halfWidth) cells.push({ x, y, span });
      }
    }
    return cells.sort((a, b) =>
      Math.hypot(a.x + pitch / 2, a.y + span / 2) -
      Math.hypot(b.x + pitch / 2, b.y + span / 2));
  }

  function routeDiscStack(design) {
    if (design.mode !== "enclosure" || !["circle", "square", "rectangle"].includes(design.shape)) {
      throw new Error("Disc-stack routing requires an enclosure absorber with a supported face.");
    }
    const faceWidth = design.faceWidth;
    const faceHeight = design.shape === "rectangle" ? design.faceHeight : faceWidth;
    const width = design.channelWidth;
    const wall = design.printer && design.printer.wall;
    const plate = design.printer && design.printer.plate;
    if (![faceWidth, faceHeight, width, wall, plate].every((v) => Number.isFinite(v) && v > 0) ||
        !Array.isArray(design.lengths) || design.lengths.length === 0 ||
        !design.lengths.every((v) => Number.isFinite(v) && v > plate + width)) {
      throw new Error("Invalid disc-stack dimensions or channel lengths.");
    }
    const pitch = width + wall;
    let cells = null;
    for (let steps = 1; steps <= 64; steps++) {
      const candidate = cellsForHeight(design.shape, faceWidth, faceHeight, width, wall, steps * pitch);
      if (candidate.length >= design.lengths.length) cells = candidate.slice(0, design.lengths.length);
    }
    if (!cells) throw new Error("Not enough face area for isolated disc-stack channels.");

    const step = plate + width;
    if (step < 0.004) {
      throw new Error("Disc thickness must be at least 4 mm for the alignment pins.");
    }
    const channels = design.lengths.map((target, index) => {
      const cell = cells[index];
      let x = cell.x, y = cell.y, depth = 0;
      const points = [[x, y, depth]];
      let remaining = target;
      let layer = 0;
      function advance(nx, ny, nz) {
        const distance = Math.hypot(nx - x, ny - y, nz - depth);
        if (distance < 1e-14 || remaining <= 1e-14) return;
        const fraction = Math.min(1, remaining / distance);
        x += (nx - x) * fraction;
        y += (ny - y) * fraction;
        depth += (nz - depth) * fraction;
        remaining -= distance * fraction;
        points.push([x, y, depth]);
      }
      advance(x, y, plate + width / 2);
      while (remaining > 1e-12) {
        if (layer >= MAX_DISCS) throw new Error("Disc-stack routing exceeds the disc limit.");
        const z = layer % 2 === 0
          ? layer * step + plate + width / 2
          : layer * step + width / 2;
        if (layer % 2 === 0) {
          advance(x, cell.y + cell.span, z);
          advance(Math.abs(x - cell.x) < pitch / 2 ? cell.x + pitch : cell.x, y, z);
        } else {
          advance(x, cell.y, z);
        }
        if (remaining <= 1e-12) break;
        const nextZ = (layer + 1) * step + ((layer + 1) % 2 === 0 ? plate : 0) + width / 2;
        const transition = nextZ - depth;
        // A dead end is kept inside the current groove, never inside a plate.
        if (remaining <= transition + 1e-12) break;
        advance(x, y, nextZ);
        layer++;
      }
      return { points, length: target - remaining, footprint: cell, lastLayer: layer };
    });
    const layerCount = 1 + Math.max(...channels.map((channel) => channel.lastLayer));
    const pathHeight = layerCount * step;
    for (const channel of channels) {
      channel.points = channel.points.map(([x, y, depth]) => [x, y, pathHeight - depth]);
    }
    // An even number of channel layers ends with a flipped plate whose base closes the rear.
    const capThickness = layerCount % 2 ? Math.max(plate, 0.004) : 0;
    const discCount = layerCount + (capThickness > 0 ? 1 : 0);
    if (discCount > 2 && step + 1e-12 < (2 * PIN.socketDepth + PIN.minWeb) / 1000) {
      throw new Error("Interior discs are too thin for blind alignment sockets.");
    }
    return { channels, layerCount, discCount, pathHeight,
      capThickness, totalHeight: pathHeight + capThickness, width, wall, plate, rim: RIM };
  }

  function optimizeDiscStack(options, widths, counts) {
    const target = options.ATarget === undefined ? 0.9 : options.ATarget;
    const maxDepth = options.maxStackDepth === undefined ? 0 : options.maxStackDepth;
    if (!Number.isFinite(maxDepth) || maxDepth < 0 ||
        !Number.isFinite(target) || target <= 0 || target >= 1 ||
        !Array.isArray(widths) || !widths.length || !Array.isArray(counts) || !counts.length) {
      throw new Error("Invalid disc-stack optimization parameters.");
    }
    let best = null, bestAttempt = null, unroutable = 0, tooDeep = 0;
    for (const width of widths) {
      for (const count of counts) {
        let design, route;
        try {
          design = MMC.designAbsorber({ ...options, channelWidth: width, N: count });
          if (design.lengths.some((length) => length <= design.printer.plate + width)) {
            unroutable++;
            continue;
          }
          route = routeDiscStack(design);
        } catch (error) {
          if (error.message !== "No channel configuration fits the absorber face." &&
              error.message !== "Not enough face area for isolated disc-stack channels." &&
              error.message !== "Disc-stack routing exceeds the disc limit." &&
              error.message !== "Interior discs are too thin for blind alignment sockets." &&
              error.message !== "Disc thickness must be at least 4 mm for the alignment pins.") throw error;
          unroutable++;
          continue;
        }
        if (maxDepth && route.totalHeight > maxDepth + 1e-12) {
          tooDeep++;
          continue;
        }
        design.lengths = route.channels.map((channel) => channel.length);
        design.frequencies = design.lengths.map((length) =>
          (options.air || MMC.AIR).c0 / (4 * (length + design.endCorrection)));
        if (design.peaks) {
          const evaluation = MMC.evaluateTargetPeaks(design.peaks, design.absorption.bind(design));
          design.score = evaluation.score;
          design.peakResults = evaluation.results;
        } else {
          const probe = Array.from({ length: 500 }, (_, i) =>
            design.f1 * 0.85 + (Math.min(design.f2 * 1.15, 20000) - design.f1 * 0.85) * i / 499);
          const values = design.absorption(probe);
          const band = values.filter((_, i) => probe[i] >= design.f1 && probe[i] <= design.f2);
          design.score = band.reduce((sum, value) => sum + value, 0) / band.length;
        }
        design.warnings = design.warnings.filter((warning) => ![
          "longestExceedsLayer", "belowCausalPanel", "tooTall", "belowTarget",
        ].includes(warning.code));
        if (design.score < target) design.warnings.push({
          code: design.peaks ? "peakBelowTarget" : "belowTarget", score: design.score, target,
        });
        const candidate = { design, route };
        if (!bestAttempt || design.score > bestAttempt.design.score) bestAttempt = candidate;
        if (design.score >= target && (!best || route.totalHeight < best.route.totalHeight ||
            (route.totalHeight === best.route.totalHeight && design.score > best.design.score))) best = candidate;
      }
    }
    return { feasible: Boolean(best), best, bestAttempt, target,
      tested: widths.length * counts.length, unroutable, tooDeep };
  }

  function feasibleDiscStackWidths(options, counts) {
    const constrained = options.enforcePrinterConstraints !== false;
    const printer = Object.assign({}, MMC.DEFAULT_PRINTER, options.printer || {});
    const faceWidth = (options.shape || "circle") === "circle" ? options.D : options.faceWidth;
    const faceHeight = options.shape === "rectangle" ? options.faceHeight : faceWidth;
    const markAllowance = (options.shape || "circle") === "circle" ? 0.0008 : 0;
    if (constrained && (faceWidth + markAllowance > printer.bed + 1e-12 ||
        faceHeight > printer.bed + 1e-12)) return [];
    const minWidth = constrained ? Math.max(0.001, printer.minChannel) : 0.001;
    const widths = [];
    for (let halfMillimetres = 2; halfMillimetres <= 16; halfMillimetres++) {
      const width = halfMillimetres * 0.0005;
      if (width + 1e-12 < minWidth || width + printer.plate < 0.004 - 1e-12) continue;
      const result = optimizeDiscStack(options, [width], counts);
      if (result.best || result.bestAttempt) widths.push(width);
    }
    return widths;
  }

  MMC.routeDiscStack = routeDiscStack;
  MMC.optimizeDiscStack = optimizeDiscStack;
  MMC.feasibleDiscStackWidths = feasibleDiscStackWidths;
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
