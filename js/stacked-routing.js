/*
 * Experimental folded channel centrelines for a monolithic absorber.
 * Each channel has its own face footprint and alternates direction by level.
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined"
    ? require("./generator.js") : null);
  const RIM = 0.0016;
  const MAX_GRID = 16;

  function footprints(design, cols, rows, limit) {
    const w = design.channelWidth;
    const pitch = w + design.printer.wall;
    const tileWidth = (cols - 1) * pitch + w;
    const tileHeight = (rows - 1) * pitch + w;
    const width = design.faceWidth, height = design.faceHeight;
    const cells = [];
    for (let y = -height / 2 + RIM + tileHeight / 2;
         y <= height / 2 - RIM - tileHeight / 2 + 1e-12; y += rows * pitch) {
      for (let x = -width / 2 + RIM + tileWidth / 2;
           x <= width / 2 - RIM - tileWidth / 2 + 1e-12; x += cols * pitch) {
        if (design.shape === "circle" &&
            Math.hypot(Math.abs(x) + tileWidth / 2, Math.abs(y) + tileHeight / 2) >
              width / 2 - RIM) continue;
        cells.push({ x, y, width: tileWidth, height: tileHeight });
        if (cells.length === limit) return cells;
      }
    }
    return cells;
  }

  function routeStackedChannels3D(design) {
    if (design.mode !== "enclosure" ||
        !["circle", "square", "rectangle"].includes(design.shape)) {
      throw new Error("Unsupported stacked absorber shape or mode.");
    }
    const w = design.channelWidth, wall = design.printer.wall, plate = design.printer.plate;
    if (![w, wall, plate, design.faceWidth, design.faceHeight]
          .every((value) => Number.isFinite(value) && value > 0) ||
        !Array.isArray(design.lengths) || !design.lengths.length ||
        !design.lengths.every((value) => Number.isFinite(value) && value > plate + w / 2)) {
      throw new Error("Invalid stacked channel dimensions or lengths.");
    }

    let best = null;
    for (let rows = 2; rows <= MAX_GRID; rows++) {
      for (let cols = 2; cols <= MAX_GRID; cols++) {
        if (best && rows * cols <= best.rows * best.cols) continue;
        const cells = footprints(design, cols, rows, design.lengths.length);
        if (cells.length === design.lengths.length) best = { rows, cols, cells };
      }
    }
    if (!best) throw new Error("Not enough face area for isolated folded channels.");

    const pitch = w + wall;
    const layerRun = (best.rows * best.cols - 1) * pitch;
    const step = w + plate;
    const entrance = plate + w / 2;
    const longest = Math.max(...design.lengths);
    const layerCount = Math.max(1, Math.ceil((longest - entrance + step) / (layerRun + step)));
    const totalHeight = plate + layerCount * step;
    const channels = design.lengths.map((target, index) => {
      const cell = best.cells[index];
      const x0 = cell.x - (best.cols - 1) * pitch / 2;
      const y0 = cell.y - (best.rows - 1) * pitch / 2;
      const grid = [];
      for (let row = 0; row < best.rows; row++) {
        for (let col = 0; col < best.cols; col++) {
          const x = row % 2 ? best.cols - 1 - col : col;
          grid.push([x0 + x * pitch, y0 + row * pitch]);
        }
      }
      const points = [[grid[0][0], grid[0][1], totalHeight]];
      let remaining = target;
      function advance(end) {
        if (remaining <= 1e-12) return;
        const from = points[points.length - 1];
        const distance = Math.hypot(end[0] - from[0], end[1] - from[1], end[2] - from[2]);
        if (distance <= 1e-12) return;
        const fraction = Math.min(1, remaining / distance);
        points.push(from.map((value, axis) => value + (end[axis] - value) * fraction));
        remaining -= distance * fraction;
      }
      advance([grid[0][0], grid[0][1], totalHeight - entrance]);
      for (let layer = 0; layer < layerCount && remaining > 1e-12; layer++) {
        const order = layer % 2 ? grid.slice().reverse() : grid;
        const z = totalHeight - entrance - layer * step;
        for (let i = 1; i < order.length && remaining > 1e-12; i++) {
          advance([order[i][0], order[i][1], z]);
        }
        if (layer + 1 < layerCount && remaining > 1e-12) {
          const last = order[order.length - 1];
          advance([last[0], last[1], z - step]);
        }
      }
      if (remaining > 1e-9) throw new Error("Stacked channel exceeds its routing depth.");
      return { points, length: target, footprint: cell };
    });

    return { channels, rows: best.rows, columns: best.cols, layerCount, totalHeight,
      depth: totalHeight - 2 * plate, width: w, wall, plate };
  }

  MMC.routeStackedChannels3D = routeStackedChannels3D;
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
