/*
 * Audio Metamaterial Calculator â€” parametric designer.
 *
 * Port of generator.py. Two modes:
 *  - 'duct'  : absorber terminating a duct (KEF-MAT-like). Impedance is
 *              matched to the duct cross-section; the disc diameter only
 *              provides folding room.
 *  - 'panel' : normal-incidence panel (Yang-2017-like). A supercell of N
 *              unique channels tiles the face.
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

  function tunedLengths(f1, f2, n, phiD, dl, w, air) {
    const fn = [], lengths = [];
    for (let i = 0; i < n; i++) {
      let f = f1 * Math.exp(2 * phiD * i / n);
      if (f > f2) f = f2;
      fn.push(f);
      lengths.push(Math.max(MMC.quarterWaveLength(f, dl, air), 3 * w));
    }
    return { fn: fn, lengths: lengths };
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

  /*
   * designAbsorber(options) -> design object
   * options: {f1, f2, mode, D, ductDiameter, ATarget, channelWidth, N,
   *           phiD, lossFactor, printer}
   */
  function designAbsorber(opt) {
    const air = opt.air || AIR;
    const printer = Object.assign({}, DEFAULT_PRINTER, opt.printer || {});
    const mode = opt.mode || "panel";
    const f1 = opt.f1, f2 = opt.f2;
    const D = opt.D || 0.10;
    const ATarget = opt.ATarget || 0.90;
    const phiD = opt.phiD || 0.832;
    const lossFactor = opt.lossFactor || 1.0;
    const warnings = [];

    const discArea = Math.PI * D * D / 4;
    const dMin = MMC.causalMinThicknessFlat(f1, f2, ATarget, 1 / 0.8, air);

    const probe = linspace(f1 * 0.85, Math.min(f2 * 1.15, 12000), 500);
    const band = probe.map((f) => f >= f1 && f <= f2);

    let widths;
    if (opt.channelWidth) {
      widths = [opt.channelWidth];
      if (opt.channelWidth < printer.minChannel) {
        warnings.push({ code: "channelBelowPrintable", w: opt.channelWidth, min: printer.minChannel });
      }
    } else {
      widths = [];
      for (let w = printer.minChannel; w <= 6.01e-3; w += 0.5e-3) {
        widths.push(w);
      }
    }

    let best = null;

    if (mode === "duct") {
      if (!opt.ductDiameter) throw new Error("duct mode requires ductDiameter");
      const SRef = Math.PI * opt.ductDiameter * opt.ductDiameter / 4;
      for (const w of widths) {
        for (const sigma of linspace(0.4, 1.0, 7)) {
          const n = opt.N ? opt.N
            : Math.max(4, Math.round(sigma * SRef / (w * w)));
          const phiTot = n * w * w / SRef;
          if (phiTot > 1.2) continue;
          const rEff = w / Math.sqrt(Math.PI);
          const dl = MMC.endCorrection(rEff, Math.min(phiTot, 1.0));
          const t = tunedLengths(f1, f2, n, phiD, dl, w, air);
          const phiEach = new Array(n).fill(w * w / SRef);
          const alpha = MMC.arrayAbsorption(probe, w, t.lengths, phiEach,
                                            dl, lossFactor, 0, air);
          const score = mean(alpha, band);
          if (!best || score > best.score) {
            best = { score, w, n, phiTot, fn: t.fn, lengths: t.lengths,
                     dl, phiEach };
          }
          if (opt.N) break;
        }
      }
    } else {
      for (const w of widths) {
        const cell = w + printer.wall;
        const phiTot = (w / cell) * (w / cell);
        const n = opt.N || 32;
        const rEff = w / Math.sqrt(Math.PI);
        const dl = MMC.endCorrection(rEff, phiTot);
        const t = tunedLengths(f1, f2, n, phiD, dl, w, air);
        const phiEach = new Array(n).fill(phiTot / n);
        const alpha = MMC.arrayAbsorption(probe, w, t.lengths, phiEach,
                                          dl, lossFactor, 0, air);
        const score = mean(alpha, band);
        if (!best || score > best.score) {
          best = { score, w, n, phiTot, fn: t.fn, lengths: t.lengths,
                   dl, phiEach };
        }
      }
    }

    if (!best) {
      throw new Error("No valid configuration: enlarge the disc, the duct " +
                      "or the frequency band.");
    }
    const w = best.w, cell = w + printer.wall;
    const sumLen = best.lengths.reduce((a, b) => a + b, 0);

    let nLayers, thickness, supercell = null;
    if (mode === "duct") {
      const perLayer = printer.packing * discArea / cell;
      nLayers = Math.max(1, Math.ceil(sumLen / perLayer));
      thickness = nLayers * cell + printer.wall + 2 * printer.plate;
      const maxLen = Math.max.apply(null, best.lengths);
      if (maxLen > perLayer) {
        warnings.push({ code: "longestExceedsLayer", maxLen: maxLen,
                        perLayer: perLayer });
      }
      const dEquiv = sumLen * w * w /
        (Math.PI * opt.ductDiameter * opt.ductDiameter / 4);
      if (dEquiv < dMin && best.score >= ATarget) {
        warnings.push({ code: "belowCausalDuct", dEquiv: dEquiv,
                        dMin: dMin });
      }
    } else {
      const side = Math.ceil(Math.sqrt(best.n));
      supercell = side * cell;
      const volume = sumLen * w * w;
      thickness = volume / (printer.packing * supercell * supercell) +
        2 * printer.plate;
      nLayers = Math.max(1, Math.round(thickness / cell));
      if (discArea / (supercell * supercell) < 1) {
        warnings.push({ code: "faceSmallerSupercell", supercell: supercell });
      }
      if (thickness < dMin && best.score >= ATarget) {
        warnings.push({ code: "belowCausalPanel", thickness: thickness,
                        dMin: dMin });
      }
    }

    if (thickness > printer.maxHeight) {
      warnings.push({ code: "tooTall", thickness: thickness,
                      maxHeight: printer.maxHeight });
    }
    if (D > printer.bed) {
      warnings.push({ code: "tooWide", D: D, bed: printer.bed });
    }
    if (best.score < ATarget) {
      warnings.push({ code: "belowTarget", score: best.score,
                      target: ATarget });
    }

    return {
      mode: mode, D: D, f1: f1, f2: f2,
      ductDiameter: opt.ductDiameter || null,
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
      supercell: supercell,
      score: best.score,
      warnings: warnings,
      printer: printer,
      absorption: function (freqs) {
        return MMC.arrayAbsorption(freqs, this.channelWidth, this.lengths,
                                   this.phiEach, this.endCorrection,
                                   this.lossFactor, 0, air);
      },
    };
  }

  MMC.DEFAULT_PRINTER = DEFAULT_PRINTER;
  MMC.designAbsorber = designAbsorber;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = MMC;
  }
})(typeof window !== "undefined" ? window : globalThis);

