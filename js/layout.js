/*
 * Audio Metamaterial Calculator — geometric folding.
 *
 * Lays the quarter-wave channels along a segmented Archimedean spiral
 * inside the disc (the "maze" look). Each channel is a consecutive track
 * segment closed by a partition wall, with a square mouth opening through
 * the face plate at the segment start.
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined"
    ? require("./generator.js") : null);

  function spiralTrack(ROut, RIn, pitch, ptsPerTurn) {
    ptsPerTurn = ptsPerTurn || 240;
    const nTurns = (ROut - RIn) / pitch;
    const thetaMax = 2 * Math.PI * nTurns;
    const nPts = Math.max(Math.floor(ptsPerTurn * nTurns), 16);
    const pts = [];
    for (let i = 0; i < nPts; i++) {
      const th = thetaMax * i / (nPts - 1);
      const r = ROut - pitch * th / (2 * Math.PI);
      pts.push([r * Math.cos(th), r * Math.sin(th)]);
    }
    return pts;
  }

  function cumLen(pts) {
    const s = [0];
    for (let i = 1; i < pts.length; i++) {
      s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0],
                                   pts[i][1] - pts[i - 1][1]));
    }
    return s;
  }

  function lerpPoint(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  function subPolyline(pts, s, s0, s1, minEndSegment) {
    let i0 = s.findIndex((v) => v >= s0);
    let i1 = s.findIndex((v) => v >= s1);
    if (i1 < 0) i1 = s.length - 1;
    if (i0 < 1) i0 = 1;
    const p0 = lerpPoint(pts[i0 - 1], pts[i0],
      (s0 - s[i0 - 1]) / (s[i0] - s[i0 - 1]));
    const p1 = lerpPoint(pts[i1 - 1], pts[i1],
      (s1 - s[i1 - 1]) / (s[i1] - s[i1 - 1]));
    const out = [p0];
    for (let i = i0; i < i1; i++) out.push(pts[i]);
    out.push(p1);
    while (out.length > 2 && Math.hypot(out[1][0] - out[0][0], out[1][1] - out[0][1]) < minEndSegment) {
      out.splice(1, 1);
    }
    while (out.length > 2 && Math.hypot(out[out.length - 1][0] - out[out.length - 2][0],
                                        out[out.length - 1][1] - out[out.length - 2][1]) < minEndSegment) {
      out.splice(out.length - 2, 1);
    }
    return out;
  }

  /* Offset a smooth open polyline into a closed slot polygon of width w
   * (flat caps). Valid when the curvature radius >> w/2 (spiral case). */
  function bufferPolyline(pts, w) {
    const h = w / 2;
    const left = [], right = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(i - 1, 0)];
      const b = pts[Math.min(i + 1, pts.length - 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const n = Math.hypot(tx, ty) || 1;
      tx /= n; ty /= n;
      left.push([pts[i][0] - ty * h, pts[i][1] + tx * h]);
      right.push([pts[i][0] + ty * h, pts[i][1] - tx * h]);
    }
    return left.concat(right.reverse());
  }

  /*
   * layoutDisc(design, options) -> {slots, mouths, trackLength, usedLength,
   *                                 placed, warnings}
   * slots: array of closed polygons [[x,y], ...] (channel voids)
   * mouths: array of [x, y] mouth centres (segment starts)
   */
  function layoutDisc(design, options) {
    options = options || {};
    const printer = design.printer || MMC.DEFAULT_PRINTER;
    const hub = options.hubRadius || 6e-3;
    const rim = options.rim || 1.6e-3;
    const w = design.channelWidth;
    const t = printer.wall;
    const pitch = w + t;
    const width = design.faceWidth || design.D;
    const height = design.faceHeight || design.D;
    const shortest = Math.min(width, height);
    const ratio = Math.max(width, height) / shortest;
    const ROut = shortest / 2 - rim - w / 2;
    const RIn = Math.max(hub + w / 2, ratio * pitch);
    if (ROut <= RIn) throw new Error("Face too small or too elongated for the spiral.");

    const pts = spiralTrack(ROut, RIn, pitch).map(([x, y]) =>
      [x * width / shortest, y * height / shortest]);
    const s = cumLen(pts);
    const track = s[s.length - 1];

    const lengths = design.lengths.slice().sort((a, b) => b - a);
    const warnings = [];
    const gap = t + w;
    const needed = lengths.reduce((a, b) => a + b, 0) + Math.max(0, lengths.length - 1) * gap;
    if (needed > track) {
      warnings.push({ code: "trackOverflow", needed: needed, track: track });
    }

    const slots = [], mouths = [];
    let cursor = 0, used = 0;
    for (const L of lengths) {
      if (cursor + L > track) break;
      const sub = subPolyline(pts, s, cursor, cursor + L, w / 2);
      slots.push(bufferPolyline(sub, w));
      mouths.push(sub[0]);
      used += L;
      cursor += L + gap;
    }
    return { design: design, slots: slots, mouths: mouths,
             trackLength: track, usedLength: used,
             placed: slots.length, warnings: warnings };
  }

  MMC.spiralTrack = spiralTrack;
  MMC.layoutDisc = layoutDisc;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = MMC;
  }
})(typeof window !== "undefined" ? window : globalThis);
