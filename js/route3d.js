/*
 * Experimental, isolated 3D channel centreline routing.
 * The paths are not solids and must not be used directly for fabrication.
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined"
    ? require("./generator.js") : null);

  function routeChannels3D(design) {
    if (design.mode !== "enclosure") {
      throw new Error("3D channel routing requires an enclosure absorber.");
    }
    const w = design.channelWidth;
    const wall = design.printer.wall;
    const plate = design.printer.plate;
    if (![w, wall, plate, design.faceWidth, design.faceHeight].every(Number.isFinite) ||
        w <= 0 || wall <= 0 || plate <= 0 ||
        !design.lengths.length || !design.lengths.every((v) => Number.isFinite(v) && v > plate + w / 2)) {
      throw new Error("Invalid dimensions or channel lengths for 3D routing.");
    }
    const pitch = w + wall;
    const width = design.faceWidth, height = design.faceHeight;
    const maxLength = Math.max(...design.lengths);
    let columns, footprintWidth, cells;
    for (columns = 4; columns >= 1; columns--) {
      footprintWidth = (columns - 1) * pitch + w;
      cells = MMC.channelFootprints(design.shape, width, height, w, wall, columns);
      if (cells.length >= design.lengths.length) break;
    }
    if (columns === 0) {
      throw new Error("Not enough face area for isolated 3D channels.");
    }
    const depth = Math.max(2 * w + pitch,
      w + (maxLength - plate - w / 2 - (columns - 1) * pitch) / columns);
    const low = plate + w / 2;
    const high = plate + depth - w / 2;
    const mouthZ = plate + depth + plate;
    const channels = design.lengths.map((target, index) => {
      const { x, y } = cells[Math.floor((index + 0.5) * cells.length / design.lengths.length)];
      const x0 = x - (columns - 1) * pitch / 2;
      const points = [[x0, y, mouthZ], [x0, y, high]];
      let remaining = target - (mouthZ - high);
      let z = high;
      for (let column = 0; remaining > 1e-12 && column < columns; column++) {
        const bound = column % 2 === 0 ? low : high;
        const span = Math.abs(z - bound);
        const direction = column % 2 === 0 ? -1 : 1;
        if (remaining <= span + 1e-12) {
          z += direction * remaining;
          points.push([x0 + column * pitch, y, z]);
          remaining = 0;
          break;
        }
        if (column === columns - 1) break;
        const vertical = remaining < span + pitch ? remaining - pitch : span;
        if (vertical < 0) throw new Error("Channel cannot make a valid layer turn.");
        if (vertical > 1e-12) {
          z += direction * vertical;
          points.push([x0 + column * pitch, y, z]);
        }
        remaining -= vertical;
        points.push([x0 + (column + 1) * pitch, y, z]);
        remaining -= pitch;
      }
      if (remaining > 1e-9) throw new Error("Channel exceeds the available routing depth.");
      return { points, length: target, footprint: { x, y, width: footprintWidth, height: w } };
    });

    return { channels, columns, depth, width: w, wall, plate };
  }

  // Cross-section of the square, axis-aligned swept paths; this is not a solid model.
  function sliceRouting3D(routing, z) {
    if (!Number.isFinite(z) || z < 0 || z > routing.depth + 2 * routing.plate) {
      throw new Error("Invalid 3D routing slice height.");
    }
    const half = routing.width / 2;
    const rectangles = [];
    for (const channel of routing.channels) {
      const intervals = [];
      for (let i = 1; i < channel.points.length; i++) {
        const a = channel.points[i - 1], b = channel.points[i];
        if (z < Math.min(a[2], b[2]) - half || z > Math.max(a[2], b[2]) + half) continue;
        intervals.push([Math.min(a[0], b[0]) - half, Math.max(a[0], b[0]) + half]);
      }
      intervals.sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const interval of intervals) {
        const previous = merged[merged.length - 1];
        if (previous && interval[0] <= previous[1] + 1e-12) {
          previous[1] = Math.max(previous[1], interval[1]);
        } else {
          merged.push(interval.slice());
        }
      }
      for (const [left, right] of merged) {
        rectangles.push({ left, right, bottom: channel.points[0][1] - half,
                          top: channel.points[0][1] + half });
      }
    }
    return rectangles;
  }

  MMC.routeChannels3D = routeChannels3D;
  MMC.sliceRouting3D = sliceRouting3D;
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
