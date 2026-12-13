(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined" ? require("./layout.js") : null);

  function mouthCollisions(layout) {
    const width = layout.design.channelWidth, half = width / 2;
    const bounds = layout.slots.map((slot) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of slot) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      return { minX, minY, maxX, maxY };
    });

    function overlapArea(slot, x, y) {
      let points = slot;
      for (const [axis, limit, sign] of [
        [0, x - half, 1], [0, x + half, -1],
        [1, y - half, 1], [1, y + half, -1],
      ]) {
        const out = [];
        for (let i = 0; i < points.length; i++) {
          const a = points[i], b = points[(i + 1) % points.length];
          const da = sign * (a[axis] - limit), db = sign * (b[axis] - limit);
          if (da >= 0) out.push(a);
          if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
            const t = da / (da - db);
            out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
          }
        }
        points = out;
        if (!points.length) return 0;
      }
      let area = 0;
      for (let i = 0; i < points.length; i++) {
        const p = points[i], q = points[(i + 1) % points.length];
        area += p[0] * q[1] - q[0] * p[1];
      }
      return Math.abs(area) / 2;
    }

    for (let i = 0; i < layout.mouths.length; i++) {
      const [x, y] = layout.mouths[i];
      for (let j = 0; j < i; j++) {
        const other = layout.mouths[j];
        if (Math.abs(x - other[0]) < width && Math.abs(y - other[1]) < width) return true;
      }
      for (let j = 0; j < layout.slots.length; j++) {
        if (i === j) continue;
        const b = bounds[j];
        if (x + half <= b.minX || x - half >= b.maxX ||
            y + half <= b.minY || y - half >= b.maxY) continue;
        if (overlapArea(layout.slots[j], x, y) > width * width * 1e-10) return true;
      }
    }
    return false;
  }

  function validateExportLayout(layout) {
    if (layout.design.mode !== "enclosure") {
      throw new Error("Only enclosure absorber geometry can be exported.");
    }
    if (layout.design.shape && layout.design.shape !== "circle") {
      throw new Error("Non-circular geometry is experimental; export is unavailable.");
    }
    if (layout.design.nLayers > 1) {
      throw new Error("Multilayer routing is not implemented; export is unavailable.");
    }
    if (layout.placed < layout.design.lengths.length) {
      throw new Error("Not all channels fit in the layout; export is unavailable.");
    }
    if (mouthCollisions(layout)) {
      throw new Error("A mouth intersects another channel; export is unavailable.");
    }
  }

  MMC.mouthCollisions = mouthCollisions;
  MMC.validateExportLayout = validateExportLayout;
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
