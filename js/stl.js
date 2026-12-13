/*
 * Audio Metamaterial Calculator — binary STL export.
 *
 * Builds the printable part as three stacked watertight solids:
 *   1. bottom plate (full disc),
 *   2. channel layer (disc minus the spiral slots),
 *   3. face plate (disc minus the square mouth holes).
 * Slicers merge coplanar touching solids automatically.
 *
 * Triangulation of polygons-with-holes uses earcut (MIT, vendored).
 */
(function (global) {
  "use strict";
  const MMC = global.MMC || (typeof require !== "undefined"
    ? require("./export-validation.js") : null);
  const earcutFn = global.earcut || (typeof require !== "undefined"
    ? require("../vendor/earcut.min.js") : null);

  function signedArea(poly) {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      a += x1 * y2 - x2 * y1;
    }
    return a / 2;
  }

  function ensureOrientation(poly, ccw) {
    const a = signedArea(poly);
    if ((ccw && a < 0) || (!ccw && a > 0)) return poly.slice().reverse();
    return poly;
  }

  function circlePolygon(R, n) {
    n = n || 192;
    const out = [];
    for (let i = 0; i < n; i++) {
      const th = 2 * Math.PI * i / n;
      out.push([R * Math.cos(th), R * Math.sin(th)]);
    }
    return out;
  }

  function squarePolygon(cx, cy, side) {
    const h = side / 2;
    return [[cx - h, cy - h], [cx + h, cy - h],
            [cx + h, cy + h], [cx - h, cy + h]];
  }

  function facePolygon(design) {
    if (!design.shape || design.shape === "circle") return circlePolygon(design.D / 2);
    const x = design.faceWidth / 2, y = design.faceHeight / 2;
    return [[-x, -y], [x, -y], [x, y], [-x, y]];
  }

  /* Extrude a polygon with holes from z0 to z1. Appends triangles
   * [[x,y,z] x3] to tris. Outer must be CCW, holes CW. */
  function extrude(outer, holes, z0, z1, tris) {
    outer = ensureOrientation(outer, true);
    holes = holes.map((h) => ensureOrientation(h, false));

    const flat = [];
    const holeIdx = [];
    for (const p of outer) { flat.push(p[0], p[1]); }
    for (const h of holes) {
      holeIdx.push(flat.length / 2);
      for (const p of h) { flat.push(p[0], p[1]); }
    }
    const idx = earcutFn(flat, holeIdx.length ? holeIdx : null);
    const v = (i, z) => [flat[2 * i], flat[2 * i + 1], z];

    for (let i = 0; i < idx.length; i += 3) {
      // top face (normal +z) and bottom face (normal -z)
      tris.push([v(idx[i], z1), v(idx[i + 1], z1), v(idx[i + 2], z1)]);
      tris.push([v(idx[i], z0), v(idx[i + 2], z0), v(idx[i + 1], z0)]);
    }
    // side walls
    const contours = [outer].concat(holes);
    for (const c of contours) {
      for (let i = 0; i < c.length; i++) {
        const p = c[i], q = c[(i + 1) % c.length];
        tris.push([[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1]]);
        tris.push([[p[0], p[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]]);
      }
    }
  }

  /* Build the three construction solids separately (for the 3D viewer).
   * Returns [{name, tris}] with tris in metres. */
  function buildSolids(layout) {
    const design = layout.design;
    const printer = design.printer || MMC.DEFAULT_PRINTER;
    const w = design.channelWidth;
    const disc = facePolygon(design);

    let z = 0;
    const bottom = [];
    extrude(disc, [], z, z + printer.plate, bottom);
    z += printer.plate;
    const channels = [];
    extrude(disc, layout.slots, z, z + w, channels);
    z += w;
    const mouths = layout.mouths.map((m) => squarePolygon(m[0], m[1], w));
    const face = [];
    extrude(disc, mouths, z, z + printer.plate, face);
    return [
      { name: "bottom plate", tris: bottom },
      { name: "channel layer", tris: channels },
      { name: "face plate", tris: face },
    ];
  }

  /* Build the full part. Returns an ArrayBuffer with binary STL (mm). */
  function buildSTL(layout) {
    MMC.validateExportLayout(layout);
    const tris = [];
    for (const solid of buildSolids(layout)) {
      tris.push.apply(tris, solid.tris);
    }
    return writeBinarySTL(tris, 1000);                      // m -> mm
  }

  function writeBinarySTL(tris, scale) {
    const n = tris.length;
    const buf = new ArrayBuffer(84 + n * 50);
    const dv = new DataView(buf);
    const header = "Audio Metamaterial Calculator";
    for (let i = 0; i < header.length; i++) {
      dv.setUint8(i, header.charCodeAt(i));
    }
    dv.setUint32(80, n, true);
    let o = 84;
    for (const t of tris) {
      const ux = t[1][0] - t[0][0], uy = t[1][1] - t[0][1],
        uz = t[1][2] - t[0][2];
      const vx = t[2][0] - t[0][0], vy = t[2][1] - t[0][1],
        vz = t[2][2] - t[0][2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const nn = Math.hypot(nx, ny, nz) || 1;
      dv.setFloat32(o, nx / nn, true);
      dv.setFloat32(o + 4, ny / nn, true);
      dv.setFloat32(o + 8, nz / nn, true);
      o += 12;
      for (const p of t) {
        dv.setFloat32(o, p[0] * scale, true);
        dv.setFloat32(o + 4, p[1] * scale, true);
        dv.setFloat32(o + 8, p[2] * scale, true);
        o += 12;
      }
      dv.setUint16(o, 0, true);
      o += 2;
    }
    return buf;
  }

  MMC.buildSolids = buildSolids;
  MMC.buildSTL = buildSTL;
  MMC.writeBinarySTL = writeBinarySTL;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = MMC;
  }
})(typeof window !== "undefined" ? window : globalThis);
