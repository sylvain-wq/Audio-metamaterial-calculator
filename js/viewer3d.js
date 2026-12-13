/*
 * Audio Metamaterial Calculator — 3D viewer (three.js).
 *
 * Shows the printable part with orbit controls and a cutaway slider:
 * a clipping plane sweeps down through the construction layers (face
 * plate -> channel maze -> bottom plate) so you can look inside.
 */
(function (global) {
  "use strict";

  let renderer = null, scene = null, camera = null, controls = null;
  let partGroup = null, clipPlane = null, totalHeight = 1;
  let canvasEl = null, animating = false;

  const LAYER_COLORS = [0x4a5568, 0x8fc638, 0x5a6672];

  function ensureRenderer(canvas) {
    if (renderer) return;
    canvasEl = canvas;
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(global.devicePixelRatio || 1);
    renderer.localClippingEnabled = true;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d0b);

    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
    controls = new THREE.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 0.8);
    key.position.set(1, 1.2, 1.6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xcfe8a0, 0.3);
    fill.position.set(-1.2, -0.6, 0.8);
    scene.add(fill);

    clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1);
    animate();
  }

  function resize() {
    if (!renderer || !canvasEl) return;
    const width = canvasEl.clientWidth || canvasEl.width;
    const height = Math.max(Math.round(width * 0.72), 280);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function animate() {
    if (!animating) {
      animating = true;
      const loop = () => {
        requestAnimationFrame(loop);
        if (!renderer) return;
        controls.update();
        renderer.render(scene, camera);
      };
      loop();
    }
  }

  function geometryFromTris(tris, scale) {
    const positions = new Float32Array(tris.length * 9);
    let o = 0;
    for (const t of tris) {
      for (const p of t) {
        positions[o] = p[0] * scale;
        positions[o + 1] = p[1] * scale;
        positions[o + 2] = p[2] * scale;
        o += 3;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }

  /* Load the solids produced by MMC.buildSolids (metres -> mm). */
  function setPart(solids, diameterM) {
    if (partGroup) {
      scene.remove(partGroup);
      partGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    partGroup = new THREE.Group();
    let zMax = 0;
    solids.forEach((solid, i) => {
      for (const t of solid.tris) {
        for (const p of t) zMax = Math.max(zMax, p[2]);
      }
      const mat = new THREE.MeshPhongMaterial({
        color: LAYER_COLORS[i % LAYER_COLORS.length],
        side: THREE.DoubleSide,
        clippingPlanes: [clipPlane],
        shininess: 28,
      });
      const mesh = new THREE.Mesh(geometryFromTris(solid.tris, 1000), mat);
      // Tiny visual z-nudge to avoid z-fighting between coplanar solids.
      mesh.position.z = (i - 1) * 0.03;
      partGroup.add(mesh);
    });
    totalHeight = zMax * 1000;
    scene.add(partGroup);

    const R = (diameterM * 1000) / 2;
    camera.position.set(R * 1.6, -R * 1.9, R * 1.9);
    camera.up.set(0, 0, 1);
    controls.target.set(0, 0, totalHeight / 2);
    controls.update();
    setCut(1.0);
  }

  /* fraction 1 = whole part, 0 = bottom only. */
  function setCut(fraction) {
    if (!clipPlane) return;
    clipPlane.constant = Math.max(totalHeight * fraction, 0.02);
  }

  const MMC = global.MMC || (global.MMC = {});
  MMC.viewer3d = {
    init: function (canvas) { ensureRenderer(canvas); resize(); },
    setPart: setPart,
    setCut: setCut,
    resize: resize,
  };
  if (typeof global.addEventListener === "function") {
    global.addEventListener("resize", resize);
  }
})(typeof window !== "undefined" ? window : globalThis);
