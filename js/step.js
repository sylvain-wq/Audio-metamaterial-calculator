(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined"
    ? require("./export-validation.js") : null);

  function area(points) {
    return points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2;
  }

  function wire(kernel, points, z, ccw) {
    if ((area(points) > 0) !== ccw) points = points.slice().reverse();
    const edges = points.map((p, i) => {
      const q = points[(i + 1) % points.length];
      return kernel.makeLineEdge({ x: p[0] * 1000, y: p[1] * 1000, z },
                                 { x: q[0] * 1000, y: q[1] * 1000, z });
    });
    return kernel.makeWire(edges);
  }

  function buildSTEP(kernel, layout, part) {
    MMC.validateExportLayout(layout);
    if (!["assembly", "bottom", "channels", "face"].includes(part)) {
      throw new Error("Unknown STEP part selection.");
    }
    const design = layout.design;
    const plate = design.printer.plate * 1000;
    const width = design.channelWidth * 1000;
    const radius = design.D / 2;
    const outline = Array.from({ length: 192 }, (_, i) => {
      const angle = 2 * Math.PI * i / 192;
      return [radius * Math.cos(angle), radius * Math.sin(angle)];
    });
    const half = design.channelWidth / 2;
    const mouths = layout.mouths.map(([x, y]) => [
      [x - half, y - half], [x + half, y - half],
      [x + half, y + half], [x - half, y + half],
    ]);

    function solid(holes, z, height) {
      const outer = wire(kernel, outline, z, true);
      let face = kernel.makeFace(outer);
      if (holes.length) {
        face = kernel.addHolesInFace(face, holes.map((h) => wire(kernel, h, z, false)));
      }
      const result = kernel.extrude(face, 0, 0, height);
      if (!kernel.isValid(result) || !kernel.isSolid(result)) {
        throw new Error("The generated STEP solid is invalid.");
      }
      return result;
    }

    const shapes = [];
    if (part === "assembly" || part === "bottom") shapes.push(solid([], 0, plate));
    if (part === "assembly" || part === "channels") shapes.push(solid(layout.slots, plate, width));
    if (part === "assembly" || part === "face") shapes.push(solid(mouths, plate + width, plate));
    return kernel.exportStep(shapes.length === 1 ? shapes[0] : kernel.makeCompound(shapes));
  }

  function buildExperimentalRoutingSolids(kernel, design, routing, layerCount) {
    if (design.mode !== "enclosure" || !["circle", "square", "rectangle"].includes(design.shape)) {
      throw new Error("Unsupported geometry for experimental routing solids.");
    }
    if (!Number.isInteger(layerCount) || layerCount < 1 ||
        ![design.faceWidth, design.faceHeight, routing.width, routing.depth, routing.plate]
          .every((value) => Number.isFinite(value) && value > 0) ||
        !Array.isArray(routing.channels) || routing.channels.length === 0) {
      throw new Error("Invalid dimensions or layer count for experimental routing solids.");
    }

    const height = routing.depth + 2 * routing.plate;
    const half = routing.width / 2;
    const tools = [];
    for (const channel of routing.channels) {
      if (!Array.isArray(channel.points) || channel.points.length < 2) {
        throw new Error("Invalid channel path for experimental routing solids.");
      }
      for (let i = 1; i < channel.points.length; i++) {
        const a = channel.points[i - 1], b = channel.points[i];
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== 3 || b.length !== 3 ||
            !a.every(Number.isFinite) || !b.every(Number.isFinite) ||
            a.filter((value, axis) => Math.abs(value - b[axis]) > 1e-12).length !== 1) {
          throw new Error("Channel segments must be finite and axis-aligned.");
        }
        const min = a.map((value, axis) => Math.min(value, b[axis]) - half);
        const max = a.map((value, axis) => Math.max(value, b[axis]) + half);
        tools.push({ min, max });
      }
    }

    const layers = [];
    for (let i = 0; i < layerCount; i++) {
      const z0 = height * i / layerCount;
      const z1 = height * (i + 1) / layerCount;
      const base = design.shape === "circle"
        ? kernel.translate(kernel.makeCylinder(design.faceWidth * 500, (z1 - z0) * 1000), 0, 0, z0 * 1000)
        : kernel.makeBoxFromCorners(
          { x: -design.faceWidth * 500, y: -design.faceHeight * 500, z: z0 * 1000 },
          { x: design.faceWidth * 500, y: design.faceHeight * 500, z: z1 * 1000 });
      const cutters = tools.filter((tool) => tool.min[2] < z1 && tool.max[2] > z0)
        .map((tool) => kernel.makeBoxFromCorners(
          { x: tool.min[0] * 1000, y: tool.min[1] * 1000, z: tool.min[2] * 1000 },
          { x: tool.max[0] * 1000, y: tool.max[1] * 1000, z: tool.max[2] * 1000 }));
      const shape = cutters.length ? kernel.cutAll(base, cutters) : base;
      if (!kernel.isValid(shape) || kernel.getSubShapes(shape, "solid").length !== 1) {
        throw new Error(`Experimental routing layer ${i + 1} is not a valid single solid.`);
      }
      layers.push({ shape, z0, z1 });
    }
    return layers;
  }

  MMC.buildSTEP = buildSTEP;
  MMC.buildExperimentalRoutingSolids = buildExperimentalRoutingSolids;
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
