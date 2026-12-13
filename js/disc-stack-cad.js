/*
 * Experimental CAD builder for the disc-stack centrelines.
 * The exported pieces must still be sliced, assembled and measured.
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined" ? require("./disc-stack-routing.js") : null);

  function discStackPins(faceWidth) {
    const r = faceWidth * 500 - 4.5;
    return [0.2, 1.4, 3.2].map((angle) => [r * Math.cos(angle), r * Math.sin(angle)]);
  }

  function addRimMark(kernel, body, radius, height, index, flip) {
    const digits = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd",
      "afgecd", "abc", "abcdefg", "abfgcd"];
    const markHeight = Math.min(5, height - 0.8);
    const stroke = Math.max(0.45, markHeight * 0.14);
    const digitWidth = markHeight * 0.52;
    const bottom = (height - markHeight) / 2;
    const pieces = [body];
    function boxOnRim(center, y, z, tangentialWidth, zHeight, inner, outer) {
      const shape = kernel.makeBoxFromCorners(
        { x: inner, y: y - tangentialWidth / 2, z: z - zHeight / 2 },
        { x: outer, y: y + tangentialWidth / 2, z: z + zHeight / 2 });
      let mark = kernel.rotate(shape, {
        point: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 },
      }, -Math.PI / 4 + center / radius);
      if (flip) {
        mark = kernel.rotate(mark, {
          point: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 },
        }, Math.PI);
        mark = kernel.translate(mark, 0, 0, height);
      }
      pieces.push(mark);
    }
    function base(center, width) {
      boxOnRim(center, 0, height / 2, width, markHeight + 0.2, radius - 0.3, radius + 0.12);
    }
    function bar(center, y, z, width, zHeight) {
      boxOnRim(center, y, z, width, zHeight, radius + 0.06, radius + 0.4);
    }
    // Arrow points from the front towards the back; its stem is the alignment line.
    base(0, 3.8 * stroke);
    bar(0, 0, bottom + markHeight / 2, stroke, markHeight);
    bar(0, -1.2 * stroke, bottom + markHeight - 1.5 * stroke, stroke, stroke);
    bar(0, 1.2 * stroke, bottom + markHeight - 1.5 * stroke, stroke, stroke);
    const segments = {
      a: [0, 1, 1, 0], b: [0.5, 0.75, 0, 0.5], c: [0.5, 0.25, 0, 0.5],
      d: [0, 0, 1, 0], e: [-0.5, 0.25, 0, 0.5],
      f: [-0.5, 0.75, 0, 0.5], g: [0, 0.5, 1, 0],
    };
    String(index + 1).split("").forEach((character, i) => {
      const center = 3 * stroke + digitWidth / 2 + i * (digitWidth + 2 * stroke);
      base(center, digitWidth + 1.4 * stroke);
      for (const segment of digits[Number(character)]) {
        const [x, z, w, h] = segments[segment];
        bar(center, x * digitWidth, bottom + z * (markHeight - stroke) + stroke / 2,
          w ? digitWidth - stroke * 0.3 : stroke, h ? markHeight / 2 - stroke * 1.9 : stroke);
      }
    });
    return kernel.fuseAll(pieces);
  }

  function buildDiscStackPart(kernel, design, route, index) {
    if (design.shape !== "circle" || !Number.isInteger(index) ||
        index < 0 || index >= route.discCount) {
      throw new Error("Invalid disc-stack part selection.");
    }
    const scale = 1000, width = route.width * scale, plate = route.plate * scale;
    const cap = index === route.layerCount;
    const flip = cap || index % 2 === 1;
    const height = cap ? route.capThickness * scale : width + plate;
    const radius = design.faceWidth * scale / 2;
    const tools = [];
    function box(x0, y0, z0, x1, y1, z1) {
      return kernel.makeBoxFromCorners({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z1 });
    }
    const tolerance = 0.02;
    const sign = flip ? -1 : 1;
    const center = index * (route.width + route.plate) +
      (index % 2 ? 0 : route.plate) + route.width / 2;
    function square(x, y, z0, z1) {
      x *= scale;
      y *= scale * sign;
      tools.push(box(x - width / 2, y - width / 2, z0,
        x + width / 2, y + width / 2, z1));
    }
    for (const channel of cap ? [] : route.channels) {
      if (index === 0) square(channel.points[0][0], channel.points[0][1], -tolerance, plate + tolerance);
      for (let i = 1; i < channel.points.length; i++) {
        const a = channel.points[i - 1], b = channel.points[i];
        const da = route.pathHeight - a[2], db = route.pathHeight - b[2];
        if (Math.abs(da - center) < 1e-10 && Math.abs(db - center) < 1e-10) {
          const x0 = Math.min(a[0], b[0]) * scale - width / 2;
          const x1 = Math.max(a[0], b[0]) * scale + width / 2;
          const y0 = Math.min(a[1] * sign, b[1] * sign) * scale - width / 2;
          const y1 = Math.max(a[1] * sign, b[1] * sign) * scale + width / 2;
          tools.push(box(x0, y0, plate, x1, y1, height + tolerance));
        }
        // A transition across two base plates needs a matching hole in both.
        if (Math.abs(a[0] - b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12 &&
            db > da && db - da > route.width + 1e-10 &&
            (Math.abs(da - center) < 1e-10 || Math.abs(db - center) < 1e-10)) {
          square(a[0], a[1], -tolerance, plate + tolerance);
        }
      }
    }
    // The front and rear surfaces keep 0.6 mm under their blind pin sockets.
    for (const [x, assembledY] of discStackPins(design.faceWidth)) {
      const y = sign * assembledY;
      const z0 = index === 0 || cap ? 0.6 : -tolerance;
      tools.push(kernel.translate(kernel.makeCylinder(1.7, height + tolerance - z0), x, y, z0));
    }
    const marked = addRimMark(kernel, kernel.makeCylinder(radius, height), radius, height, index, flip);
    const shape = kernel.cutAll(marked, tools);
    if (!kernel.isValid(shape) || kernel.getSubShapes(shape, "solid").length !== 1) {
      throw new Error(`Disc ${index + 1} is not a valid single solid.`);
    }
    return shape;
  }

  MMC.buildDiscStackPart = buildDiscStackPart;
  MMC.discStackPins = discStackPins;
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
