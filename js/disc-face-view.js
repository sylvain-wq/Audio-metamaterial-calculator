/* Orthographic views of the actual assembled disc CAD mesh. */
(function (global) {
  "use strict";
  let renderer, scene, camera, light, mesh;

  function init(canvas) {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(canvas.width, canvas.height, false);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0e0d);
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    light = new THREE.DirectionalLight(0xffffff, 0.7);
    scene.add(light);
    scene.add(light.target);
  }

  function clear() {
    if (!renderer) return;
    if (mesh) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh = null;
    }
    renderer.clear();
  }

  function show(canvas, solid, diameter, face) {
    init(canvas);
    clear();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(solid.positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(solid.indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    const depth = bounds.max.z - bounds.min.z;
    const colors = new Float32Array(solid.positions.length);
    for (let i = 0; i < solid.positions.length; i += 3) {
      const z = solid.positions[i + 2];
      const fraction = depth ? (face === "front" ? z - bounds.min.z : bounds.max.z - z) / depth : 0;
      colors[i] = colors[i + 1] = colors[i + 2] = 1 - 0.55 * fraction;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    mesh = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial({
      color: 0x8fc638, side: THREE.DoubleSide, shininess: 12, vertexColors: true,
    }));
    scene.add(mesh);

    const centerZ = (bounds.min.z + bounds.max.z) / 2;
    const distance = Math.max(diameter * 1000, bounds.max.z - bounds.min.z) * 2;
    const half = diameter * 1000 * 0.57;
    camera.left = -half;
    camera.right = half;
    camera.top = half;
    camera.bottom = -half;
    camera.near = 0.1;
    camera.far = distance * 3;
    const direction = face === "front" ? -1 : 1;
    camera.up.set(0, 1, 0);
    camera.position.set(0, 0, centerZ + direction * distance);
    camera.lookAt(0, 0, centerZ);
    camera.updateProjectionMatrix();
    light.position.copy(camera.position);
    light.target.position.set(0, 0, centerZ);
    renderer.render(scene, camera);
  }

  const MMC = global.MMC || (global.MMC = {});
  MMC.discFaceView = { show, clear };
})(typeof window !== "undefined" ? window : globalThis);
