"use strict";

const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

let scene, camera, plane;
class Scene {
  constructor() { scene = this; this.children = []; }
  add(object) { this.children.push(object); }
  remove(object) { this.children = this.children.filter((child) => child !== object); }
}
class Group {
  constructor() { this.children = []; }
  add(object) { this.children.push(object); }
  traverse(callback) { callback(this); this.children.forEach(callback); }
}
class Mesh {
  constructor(geometry, material) {
    this.geometry = geometry;
    this.material = material;
    this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.userData = {};
  }
}
class Geometry {
  setAttribute(name, value) { this[name] = value; }
  setIndex() {}
  computeVertexNormals() {}
  rotateX() {}
  dispose() {}
}
class Material {
  constructor(options) { this.clippingPlanes = options.clippingPlanes; }
  dispose() {}
}
class Light { constructor() { this.position = { set() {} }; } }
class Vector {
  constructor() { this.set(0, 0, 0); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; }
}
class Camera {
  constructor() { camera = this; this.position = new Vector(); this.up = new Vector(); }
  updateProjectionMatrix() {}
}
class Renderer { setPixelRatio() {} setSize() {} render() {} }
class Controls { constructor() { this.target = new Vector(); } update() {} }
class Plane { constructor() { plane = this; this.constant = 0; } }

const context = {
  MMC: require("../js/route3d.js"),
  earcut: require("../vendor/earcut.min.js"),
  THREE: {
    Scene, Group, Mesh, LineSegments: Mesh, BufferGeometry: Geometry, CylinderGeometry: Geometry,
    MeshPhongMaterial: Material, LineBasicMaterial: Material,
    AmbientLight: Light, DirectionalLight: Light, PerspectiveCamera: Camera,
    WebGLRenderer: Renderer, OrbitControls: Controls, Plane,
    Color: class {}, Vector3: class {},
    BufferAttribute: class { constructor(array) { this.array = array; } },
  },
  requestAnimationFrame() {},
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "viewer3d.js"), "utf8"), context);
const viewer = context.MMC.viewer3d;
viewer.init({ clientWidth: 400 });
const solids = Array.from({ length: 3 }, () => ({ tris: [[[0, 0, 0], [1, 0, 0], [0, 1, 0.01]]] }));
viewer.setPart(solids, 0.1);
assert.ok(plane.constant > 10.03, "full view must not clip the offset top face");
assert.ok(camera.near > 0.1, "camera depth precision scales with the part");
let group = scene.children.find((child) => child instanceof Group);
assert.deepEqual(group.children.map((mesh) => mesh.visible), [true, true, true]);
viewer.setLayerVisibility(2, false);
assert.equal(group.children[2].visible, false);
viewer.setCut(0.5);
assert.equal(group.children[2].visible, false);
const assembled = group.children.map((mesh) => mesh.position.z);
const cut = group.children[0].material.clippingPlanes[0].constant;
viewer.setSeparation(1);
assert.equal(group.children[0].position.z, assembled[0]);
assert.equal(group.children[1].position.z - assembled[1], 60);
assert.equal(group.children[2].position.z - assembled[2], 120);
assert.equal(group.children[2].material.clippingPlanes[0].constant - cut, 120);
viewer.setPart(solids, 0.1);
group = scene.children.find((child) => child instanceof Group);
assert.equal(group.children[2].visible, false);
assert.equal(group.children[2].position.z - assembled[2], 120);
viewer.setSeparation(0);
assert.deepEqual(group.children.map((mesh) => mesh.position.z), assembled);
viewer.setLayerVisibility(2, true);
assert.equal(group.children[2].visible, true);
viewer.clearPart();
assert.equal(scene.children.some((child) => child instanceof Group), false);
viewer.setRoutingPreview({
  depth: 0.02, plate: 0.001, width: 0.001,
  channels: [{ points: [[0, 0, 0.022], [0, 0, 0.002], [0.003, 0, 0.002]] }],
}, 0.1, 0.1, true);
group = scene.children.find((child) => child instanceof Group);
const slice = scene.children.find((child) => child instanceof Mesh);
assert.equal(group.children.length, 1);
viewer.setCut(0.5);
assert.equal(slice.visible, true, "partial cuts display the candidate section");
viewer.setLayerVisibility(0, false);
assert.equal(group.children[0].visible, true);
viewer.setLayerVisibility(1, false);
assert.equal(group.children[0].visible, false);
viewer.setLayerVisibility(1, true);
viewer.setCut(1);
assert.equal(slice.visible, false, "full view hides the candidate section");
assert.ok(group.children[0].material.clippingPlanes[0].constant > 22);
viewer.clearPart();
assert.equal(scene.children.includes(slice), false);
const folded = {
  totalHeight: 0.02,
  channels: [
    { points: [[0, 0, 0.02], [0, 0, 0.015], [0.005, 0, 0.015]] },
    { points: [[0.01, 0, 0.02], [0.01, 0, 0.015], [0.015, 0, 0.015]] },
  ],
};
viewer.setMonolithPreview(folded, 0.1, 0.1, true, false);
group = scene.children.find((child) => child instanceof Group);
const allPositions = group.children[0].geometry.position.array.length;
viewer.setCut(0.5);
assert.ok(Math.abs(group.children[0].material.clippingPlanes[0].constant - 10) < 1e-8);
viewer.setMonolithPreview(folded, 0.1, 0.1, true, true);
group = scene.children.find((child) => child instanceof Group);
assert.ok(group.children[0].geometry.position.array.length < allPositions,
  "single-channel view must hide the other paths");
viewer.clearPart();
viewer.setLayerVisibility(0, false);
const cadSolids = Array.from({ length: 3 }, (_, i) => ({
  positions: new Float32Array([0, 0, i, 1, 0, i, 0, 1, i]),
  indices: new Uint32Array([0, 1, 2]), z1: (i + 1) * 0.01,
}));
viewer.setPart(cadSolids, 0.1, true);
group = scene.children.find((child) => child instanceof Group);
assert.deepEqual(group.children.map((mesh) => mesh.visible), [true, true, true]);
viewer.setSeparation(1);
assert.ok(group.children[1].position.z > group.children[0].position.z);
viewer.clearPart();

viewer.setSeparation(0);
const discs = Array.from({ length: 40 }, (_, i) => ({
  positions: new Float32Array([0, 0, i * 8, 1, 0, i * 8, 0, 1, (i + 1) * 8]),
  indices: new Uint32Array([0, 1, 2]), z1: (i + 1) * 0.008,
}));
viewer.setPart(discs, 0.22, true, true);
group = scene.children.find((child) => child instanceof Group);
assert.equal(group.children.length, 40);
assert.ok(group.children.every((mesh) => mesh.visible && mesh.position.z === 0),
  "assembled discs use their original CAD positions without extra gaps");
const initialTarget = camera.position.z;
viewer.setSeparation(1);
assert.ok(Math.abs(group.children[1].position.z - 286) < 1e-8);
assert.ok(Math.abs(group.children[39].position.z - 39 * 286) < 1e-8);
assert.ok(camera.position.z > initialTarget);
assert.ok(camera.far > 320 + 39 * 286, "camera accommodates the complete exploded stack");
viewer.setCut(0.5);
assert.ok(Math.abs(group.children[39].material.clippingPlanes[0].constant - (160 + 39 * 286)) < 1e-8);
viewer.setSeparation(0);
assert.ok(group.children.every((mesh) => mesh.position.z === 0));
viewer.clearPart();

viewer.setPart(discs.slice(0, 3), 0.22, true, true, [[1, 2], [3, 4], [5, 6]]);
const pinGroup = scene.children.filter((child) => child instanceof Group)[1];
assert.equal(pinGroup.children.length, 6, "three alignment pins are shown at each interface");
assert.equal(pinGroup.children[3].position.z, 16);
viewer.setSeparation(1);
assert.ok(Math.abs(pinGroup.children[3].position.z - (16 + 286)) < 1e-8,
  "pins follow the lower disc in the exploded view");
viewer.clearPart();
assert.ok(!scene.children.includes(pinGroup), "changing the preview removes the pins");

const THREE = require(path.join(__dirname, "..", "vendor", "three.min.js"));
const documentEvents = {};
const canvasEvents = {};
const document = {
  addEventListener(type, handler) { documentEvents[type] = handler; },
  removeEventListener(type) { delete documentEvents[type]; },
};
const canvas = {
  clientWidth: 400, clientHeight: 280, ownerDocument: document,
  addEventListener(type, handler) { canvasEvents[type] = handler; },
  removeEventListener() {},
  focus() {},
};
const realContext = { THREE, document, requestAnimationFrame() {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "vendor", "OrbitControls.js"), "utf8"), realContext);
const OrbitControls = THREE.OrbitControls;
let orbit;
THREE.OrbitControls = class extends OrbitControls {
  constructor(camera, element) {
    super(camera, element);
    orbit = this;
  }
};
THREE.WebGLRenderer = Renderer;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "viewer3d.js"), "utf8"), realContext);
realContext.MMC.viewer3d.init(canvas);
realContext.MMC.viewer3d.setPart(solids, 0.1);
const event = (x, y) => ({
  pointerType: "mouse", button: 0, clientX: x, clientY: y, preventDefault() {},
});
const initial = orbit.object.position.clone();
canvasEvents.pointerdown(event(100, 100));
documentEvents.pointermove(event(150, 100));
const horizontal = orbit.object.position.clone();
assert.ok(Math.abs(horizontal.z - initial.z) < 1e-8, "horizontal drag keeps the same height");
assert.ok(horizontal.distanceTo(initial) > 0.1, "horizontal drag orbits the disc");
documentEvents.pointermove(event(150, 150));
assert.ok(Math.abs(orbit.object.position.z - horizontal.z) > 0.1, "vertical drag changes the viewing height");
documentEvents.pointerup(event(150, 150));
for (let i = 0; i < 200; i++) orbit.update();

realContext.MMC.viewer3d.setPart(discs, 0.22, true, true);
function projectedDiscs(gap) {
  orbit.object.updateMatrixWorld();
  return discs.map((_, i) => {
    const points = [];
    for (let j = 0; j < 32; j++) {
      const angle = j * 2 * Math.PI / 32;
      for (const z of [i * 8 + i * gap, (i + 1) * 8 + i * gap]) {
        points.push(new THREE.Vector3(110 * Math.cos(angle), 110 * Math.sin(angle), z)
          .project(orbit.object));
      }
    }
    return {
      minY: Math.min(...points.map((p) => p.y)),
      maxY: Math.max(...points.map((p) => p.y)),
      maxX: Math.max(...points.map((p) => Math.abs(p.x))),
    };
  });
}
let projected = projectedDiscs(0);
assert.ok(projected.every((p) => p.minY >= -1 && p.maxY <= 1 && p.maxX <= 1),
  "assembled stack fits the camera viewport");
realContext.MMC.viewer3d.setSeparation(1);
projected = projectedDiscs(286);
assert.ok(projected.every((p) => p.minY >= -1 && p.maxY <= 1 && p.maxX <= 1),
  "exploded stack fits the camera viewport");
for (let i = 1; i < projected.length; i++) {
  assert.ok(projected[i].minY > projected[i - 1].maxY,
    `exploded discs ${i} and ${i + 1} must be individually visible from the default camera angle: ${projected[i].minY} > ${projected[i - 1].maxY}`);
}
console.log("3D layer visibility and orbit checks passed.");
