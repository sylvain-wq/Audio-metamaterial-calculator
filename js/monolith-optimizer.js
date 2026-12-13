/*
 * Bounded research search for a shallow monolithic absorber.
 * The acoustic model and routing remain experimental.
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined"
    ? require("./stacked-routing.js") : null);

  const COUNTS = [1, 2, 4, 8, 16, 32, 64, 128, 256];

  function earlier(a, b) {
    return a.design.channelWidth < b.design.channelWidth ||
      (a.design.channelWidth === b.design.channelWidth &&
        a.design.lengths.length < b.design.lengths.length);
  }

  function monolithWidths(options) {
    if (options.channelWidth) return [options.channelWidth];
    const min = options.enforcePrinterConstraints !== false
      ? Object.assign({}, MMC.DEFAULT_PRINTER, options.printer || {}).minChannel : 0;
    return [0.004, 0.006, 0.008].filter((width) => width >= min);
  }

  function mergeMonolithResults(results, target) {
    let best = null, bestAttempt = null, tested = 0, unroutable = 0;
    for (const result of results) {
      tested += result.tested;
      unroutable += result.unroutable;
      const candidate = result.best;
      if (candidate && (!best || candidate.route.totalHeight < best.route.totalHeight ||
          (candidate.route.totalHeight === best.route.totalHeight &&
            (candidate.design.score > best.design.score ||
              (candidate.design.score === best.design.score && earlier(candidate, best)))))) best = candidate;
      const attempt = result.bestAttempt;
      if (attempt && (!bestAttempt || attempt.design.score > bestAttempt.design.score ||
          (attempt.design.score === bestAttempt.design.score && earlier(attempt, bestAttempt)))) bestAttempt = attempt;
    }
    return { feasible: best !== null, best, bestAttempt, target, tested, unroutable };
  }

  function optimizeMonolith(options, widths, counts) {
    const target = options.ATarget === undefined ? 0.9 : options.ATarget;
    if (!Number.isFinite(target) || target <= 0 || target >= 1 ||
        !Array.isArray(widths) || !widths.length ||
        !widths.every((w) => Number.isFinite(w) && w > 0) ||
        !Array.isArray(counts) || !counts.length ||
        !counts.every((n) => Number.isInteger(n) && n > 0 && n <= 1000)) {
      throw new Error("Invalid monolithic optimization candidates or target.");
    }

    let best = null, bestAttempt = null, unroutable = 0;
    for (const width of widths) {
      for (const count of counts) {
        let design, route;
        try {
          design = MMC.designAbsorber({ ...options, channelWidth: width, N: count });
          if (design.lengths.some((length) => length <= design.printer.plate + width / 2)) {
            unroutable++;
            continue;
          }
          route = MMC.routeStackedChannels3D(design);
        } catch (error) {
          if (error.message !== "No channel configuration fits the absorber face." &&
              error.message !== "Not enough face area for isolated folded channels.") throw error;
          unroutable++;
          continue;
        }
        const candidate = { design, route };
        if (!bestAttempt || design.score > bestAttempt.design.score ||
            (design.score === bestAttempt.design.score && earlier(candidate, bestAttempt))) bestAttempt = candidate;
        if (design.score >= target && (!best || route.totalHeight < best.route.totalHeight ||
            (route.totalHeight === best.route.totalHeight && (design.score > best.design.score ||
              (design.score === best.design.score && earlier(candidate, best)))))) {
          best = candidate;
        }
      }
    }
    return { feasible: best !== null, best, bestAttempt, target,
      tested: widths.length * counts.length, unroutable };
  }

  MMC.optimizeMonolith = optimizeMonolith;
  MMC.monolithWidths = monolithWidths;
  MMC.MONOLITH_COUNTS = COUNTS;
  MMC.mergeMonolithResults = mergeMonolithResults;
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
