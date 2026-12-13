/*
 * Audio Metamaterial Calculator â€” parametric designer.
 *
 * The absorber is exposed to the air inside a loudspeaker enclosure.
 * Its acoustic score is an ideal normal-incidence panel approximation, not
 * a prediction of the coupled enclosure and driver.
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined"
    ? require("./engine.js") : null);
  const AIR = MMC.AIR;

  const DEFAULT_PRINTER = {
    minChannel: 2.0e-3,   // smallest printable channel width [m]
    wall: 0.8e-3,         // wall thickness (2 x 0.4 mm nozzle passes) [m]
    plate: 1.2e-3,        // top/bottom plate thickness [m]
    bed: 0.22,            // print bed side [m]
    maxHeight: 0.25,      // max print height [m]
    packing: 0.6,         // serpentine layer fill efficiency
  };
  const UNCONSTRAINED_MIN_WIDTH = 1e-3;
  const MAX_CHANNELS = 1000;

  function channelFootprints(shape, width, height, w, wall, columns, limit = Infinity) {
    const pitch = w + wall;
    const footprintWidth = (columns - 1) * pitch + w;
    const rim = 0.0016;
    const cells = [];
    for (let y = -height / 2 + rim + w / 2;
         y <= height / 2 - rim - w / 2 + 1e-12; y += pitch) {
      for (let x = -width / 2 + rim + footprintWidth / 2;
           x <= width / 2 - rim - footprintWidth / 2 + 1e-12; x += columns * pitch) {
        if (shape === "circle" &&
            Math.hypot(Math.abs(x) + footprintWidth / 2, Math.abs(y) + w / 2) > width / 2 - rim) continue;
        cells.push({ x, y });
        if (cells.length >= limit) return cells;
      }
    }
    return cells;
  }

  function tunedLengths(f1, f2, n, phiD, dl, w, air) {
    const fn = [], lengths = [], requested = [];
    for (let i = 0; i < n; i++) {
      let f = f1 * Math.exp(2 * phiD * i / n);
      if (f > f2) f = f2;
      requested.push(f);
      const nominal = MMC.quarterWaveLength(f, dl, air);
      const length = Math.max(nominal, 3 * w);
      fn.push(nominal < length ? air.c0 / (4 * (length + dl)) : f);
      lengths.push(length);
    }
    return { fn: fn, lengths: lengths, requested: requested };
  }

  function peakBands(peaks) {
    if (!Array.isArray(peaks) || peaks.length < 1 || peaks.length > 10 ||
        peaks.some((p) => !p || !Number.isFinite(p.frequency) || p.frequency < 50 || p.frequency > 20000 ||
          !Number.isFinite(p.q) || p.q < 0.5 || p.q > 50)) {
      throw new Error("Specify 1 to 10 peaks between 50 and 20000 Hz with Q between 0.5 and 50.");
    }
    return peaks.map((p) => {
      const half = 1 / (2 * p.q), ratio = Math.sqrt(1 + half * half);
      return { frequency: p.frequency, q: p.q, bandwidth: p.frequency / p.q,
        low: Math.max(50, p.frequency * (ratio - half)),
        high: Math.min(20000, p.frequency * (ratio + half)) };
    });
  }

  function tunedPeakLengths(bands, n, dl, w, air) {
    const requested = [];
    for (let i = 0; i < bands.length; i++) {
      const count = Math.floor(n / bands.length) + (i < n % bands.length ? 1 : 0);
      for (let j = 0; j < count; j++) {
        requested.push(count === 1 ? bands[i].frequency :
          bands[i].low * Math.pow(bands[i].high / bands[i].low, j / (count - 1)));
      }
    }
    requested.sort((a, b) => a - b);
    const lengths = requested.map((f) => Math.max(MMC.quarterWaveLength(f, dl, air), 3 * w));
    const fn = lengths.map((length) => air.c0 / (4 * (length + dl)));
    return { fn, lengths, requested };
  }

  function evaluateTargetPeaks(peaks, absorption) {
    const bands = peakBands(peaks);
    const samples = [];
    for (const band of bands) {
      samples.push(band.frequency);
      for (let i = 0; i < 7; i++) {
        samples.push(band.low * Math.pow(band.high / band.low, i / 6));
      }
    }
    const values = absorption(samples);
    const results = bands.map((band, i) => ({
      ...band, centerAbsorption: values[i * 8],
      meanAbsorption: Array.from(values.slice(i * 8 + 1, i * 8 + 8)).reduce((a, b) => a + b, 0) / 7,
    }));
    return { results, score: Math.min(...results.map((result) => result.meanAbsorption)) };
  }

  function linspace(a, b, n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(a + (b - a) * i / (n - 1));
    return out;
  }

  function mean(arr, mask) {
    let s = 0, c = 0;
    for (let i = 0; i < arr.length; i++) {
      if (!mask || mask[i]) { s += arr[i]; c++; }
    }
    return c ? s / c : 0;
  }

  function channelWidths(opt) {
    if (opt.channelWidth) return [opt.channelWidth];
    const minWidth = opt.enforcePrinterConstraints !== false
      ? Object.assign({}, DEFAULT_PRINTER, opt.printer || {}).minChannel
      : UNCONSTRAINED_MIN_WIDTH;
    if (!Number.isFinite(minWidth) || minWidth <= 0) {
      throw new Error("Invalid printer dimensions or packing efficiency.");
    }
    const widths = [];
    for (let w = minWidth; w <= 6.01e-3; w += 0.5e-3) widths.push(w);
    return widths;
  }

  function restoreDesign(design, air = AIR) {
    design.absorption = function (freqs) {
      return MMC.arrayAbsorption(freqs, this.channelWidth, this.lengths,
        this.phiEach, this.endCorrection, this.lossFactor, 0, air);
    };
    return design;
  }

  /*
   * designAbsorber(options) -> design object
   * options: {f1, f2, mode, shape, D, faceWidth, faceHeight, ATarget, channelWidth, N,
   *           phiD, lossFactor, printer, enforcePrinterConstraints}
   */
  function designAbsorber(opt, candidateWidths) {
    const air = opt.air || AIR;
    const printer = Object.assign({}, DEFAULT_PRINTER, opt.printer || {});
    const enforcePrinterConstraints = opt.enforcePrinterConstraints !== false;
    const mode = opt.mode || "enclosure";
    if (mode !== "enclosure") throw new Error("Only enclosure absorbers are supported.");
    const bands = opt.peaks === undefined ? null : peakBands(opt.peaks);
    const f1 = bands ? Math.min(...bands.map((band) => band.low)) : opt.f1;
    const f2 = bands ? Math.max(...bands.map((band) => band.high)) : opt.f2;
    if (![f1, f2, printer.wall, printer.plate].every(Number.isFinite) ||
        f1 <= 0 || f2 <= f1 || f2 > 20000 || printer.wall <= 0 || printer.plate <= 0 ||
        (opt.channelWidth !== undefined &&
          (!Number.isFinite(opt.channelWidth) || opt.channelWidth < 0))) {
      throw new Error("Invalid frequencies or channel dimensions.");
    }
    if (![printer.minChannel, printer.packing, printer.bed, printer.maxHeight]
          .every((value) => Number.isFinite(value) && value > 0) || printer.packing > 1) {
      throw new Error("Invalid printer dimensions or packing efficiency.");
    }
    const shape = opt.shape || "circle";
    if (!["circle", "square", "rectangle"].includes(shape)) {
      throw new Error("Unsupported face shape.");
    }
    const diameter = opt.D === undefined ? 0.10 : opt.D;
    const width = shape === "circle" ? diameter : opt.faceWidth;
    const height = shape === "rectangle" ? opt.faceHeight : width;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new Error("Face dimensions must be positive finite numbers.");
    }
    const D = Math.max(width, height);
    const ATarget = opt.ATarget === undefined ? 0.90 : opt.ATarget;
    const phiD = opt.phiD === undefined ? 0.832 : opt.phiD;
    const lossFactor = opt.lossFactor === undefined ? 1.0 : opt.lossFactor;
    if (!Number.isFinite(ATarget) || ATarget <= 0 || ATarget >= 1 ||
        !Number.isFinite(phiD) || phiD <= 0 ||
        !Number.isFinite(lossFactor) || lossFactor <= 0) {
      throw new Error("Invalid acoustic parameters.");
    }
    const warnings = [];

    const faceArea = shape === "circle" ? Math.PI * D * D / 4 : width * height;
    const dMin = bands ? null : MMC.causalMinThicknessFlat(f1, f2, ATarget, 1 / 0.8, air);

    const probe = linspace(f1 * 0.85, Math.min(f2 * 1.15, 20000), 500);
    const band = probe.map((f) => f >= f1 && f <= f2);

    const widths = candidateWidths === undefined ? channelWidths(opt) : candidateWidths;
    if (opt.channelWidth) {
      if (enforcePrinterConstraints && opt.channelWidth < printer.minChannel) {
        warnings.push({ code: "channelBelowPrintable", w: opt.channelWidth, min: printer.minChannel });
      }
    }

    let best = null;
    for (const w of widths) {
      const capacity = channelFootprints(shape, width, height, w, printer.wall, 1, MAX_CHANNELS).length;
      const counts = opt.N === undefined
        ? Array.from(new Set([0.25, 0.5, 0.75, 1].map((fraction) =>
          Math.max(4, Math.round(capacity * fraction)))))
        : [opt.N];
      for (const n of counts) {
        if (!Number.isInteger(n) || n < 1 || n > capacity || (bands && n < bands.length)) continue;
        const phiTot = n * w * w / faceArea;
        const rEff = w / Math.sqrt(Math.PI);
        const dl = MMC.endCorrection(rEff, phiTot);
        const t = bands ? tunedPeakLengths(bands, n, dl, w, air) :
          tunedLengths(f1, f2, n, phiD, dl, w, air);
        const phiEach = new Array(n).fill(w * w / faceArea);
        const absorption = (freqs) => MMC.arrayAbsorption(freqs, w, t.lengths, phiEach, dl, lossFactor, 0, air);
        const peakEvaluation = bands ? evaluateTargetPeaks(opt.peaks, absorption) : null;
        const score = bands ? peakEvaluation.score : mean(absorption(probe), band);
        if (!best || score > best.score) {
          best = { score, w, n, phiTot, fn: t.fn, lengths: t.lengths,
                   dl, phiEach, requested: t.requested, peakEvaluation };
        }
      }
    }

    if (!best) throw new Error("No channel configuration fits the absorber face.");
    const w = best.w, cell = w + printer.wall;
    const sumLen = best.lengths.reduce((a, b) => a + b, 0);

    if (f2 > 12000) warnings.push({ code: "highFrequencyModel" });
    const channelCutoff = air.c0 / (2 * w);
    if (f2 >= channelCutoff) warnings.push({ code: "channelModeCutoff", cutoff: channelCutoff });
    const limitedTunings = best.fn.filter((f, i) => {
      const requested = best.requested[i];
      return f < requested * (1 - 1e-10);
    }).length;
    if (limitedTunings) warnings.push({ code: "lengthClamped", count: limitedTunings });

    let nLayers, thickness;
    {
      const perLayer = printer.packing * faceArea / cell;
      nLayers = Math.max(1, Math.ceil(sumLen / perLayer));
      thickness = nLayers * cell + printer.wall + 2 * printer.plate;
      const maxLen = Math.max.apply(null, best.lengths);
      if (maxLen > perLayer) {
        warnings.push({ code: "longestExceedsLayer", maxLen: maxLen,
                        perLayer: perLayer });
      }
      if (dMin !== null && thickness < dMin && best.score >= ATarget) {
        warnings.push({ code: "belowCausalPanel", thickness: thickness,
                        dMin: dMin });
      }
    }

    if (enforcePrinterConstraints && thickness > printer.maxHeight) {
      warnings.push({ code: "tooTall", thickness: thickness,
                      maxHeight: printer.maxHeight });
    }
    if (enforcePrinterConstraints && D > printer.bed) {
      warnings.push({ code: "tooWide", D: D, bed: printer.bed });
    }
    if (best.score < ATarget && !bands) {
      warnings.push({ code: "belowTarget", score: best.score,
                      target: ATarget });
    }

    return restoreDesign({
      mode: mode, shape: shape, D: D, faceWidth: width, faceHeight: height, f1: f1, f2: f2,
      channelWidth: w,
      frequencies: best.fn,
      lengths: best.lengths,
      phiEach: best.phiEach,
      endCorrection: best.dl,
      lossFactor: lossFactor,
      phiTotal: best.phiTot,
      dMinCausal: dMin,
      nLayers: nLayers,
      thickness: thickness,
      score: best.score,
      peaks: bands ? opt.peaks.map((p) => ({ frequency: p.frequency, q: p.q })) : undefined,
      peakResults: bands ? best.peakEvaluation.results : undefined,
      warnings: warnings,
      printer: printer,
    }, air);
  }

  MMC.DEFAULT_PRINTER = DEFAULT_PRINTER;
  MMC.channelFootprints = channelFootprints;
  MMC.channelWidths = channelWidths;
  MMC.peakBands = peakBands;
  MMC.evaluateTargetPeaks = evaluateTargetPeaks;
  MMC.restoreDesign = restoreDesign;
  MMC.designAbsorber = designAbsorber;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = MMC;
  }
})(typeof window !== "undefined" ? window : globalThis);

