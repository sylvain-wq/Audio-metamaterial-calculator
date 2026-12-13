"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const THREE = require("../vendor/three.min.js");
let rendered;
THREE.WebGLRenderer = class {
  setSize() {}
  clear() {}
  render(scene, camera) { rendered = { scene, camera }; }
};
const context = { THREE };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "disc-face-view.js"), "utf8"), context);
const canvas = { width: 560, height: 560 };
const solid = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 1]),
  indices: new Uint32Array([0, 1, 2]),
};
const view = context.MMC.discFaceView;
view.show(canvas, solid, 0.1, "front");
let mesh = rendered.scene.children.find((child) => child.isMesh);
assert.ok(rendered.camera.position.z < 0, "front faces the assembly inlet");
let colors = mesh.geometry.getAttribute("color").array;
assert.ok(colors[0] > colors[6], "recesses are darker when viewed from the front");
view.show(canvas, solid, 0.1, "back");
mesh = rendered.scene.children.find((child) => child.isMesh);
assert.ok(rendered.camera.position.z > 1, "back faces the assembly rear");
colors = mesh.geometry.getAttribute("color").array;
assert.ok(colors[0] < colors[6], "recesses are darker when viewed from the back");
view.clear();
assert.ok(!rendered.scene.children.some((child) => child.isMesh));
console.log("Disc face directions and depth shading passed.");
