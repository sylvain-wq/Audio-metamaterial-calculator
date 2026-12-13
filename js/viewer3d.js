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
  let partGroup = null, pinGroup = null, totalHeight = 1;
  let routingSlice = null;
  let canvasEl = null, animating = false;
  let cutFraction = 1, separation = 0, separationDistance = 0;
  let discStack = false, frameExtent = 1;

  const LAYER_COLORS = [0x4a5568, 0x8fc638, 0x5a6672];
  const layerVisibility = [true, true, true];

  function ensureRenderer(canvas) {
    if (renderer) return;
    canvasEl = canvas;
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(global.devicePixelRatio || 1);
    renderer.localClippingEnabled = true;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d0b);

    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
    camera.up.set(0, 0, 1);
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

  function clearPart() {
    if (pinGroup) {
      scene.remove(pinGroup);
      pinGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      pinGroup = null;
    }
    if (routingSlice) {
      scene.remove(routingSlice.mesh);
      routingSlice.mesh.geometry.dispose();
      routingSlice.mesh.material.dispose();
      routingSlice = null;
    }
    if (partGroup) {
      scene.remove(partGroup);
      partGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      partGroup = null;
    }
  }

  /* Load the solids produced by MMC.buildSolids (metres -> mm). */
  function setPart(solids, diameterM, allVisible, isDiscStack = false, pinPositions = null) {
    clearPart();
    discStack = isDiscStack;
    partGroup = new THREE.Group();
    let zMax = 0;
    solids.forEach((solid, i) => {
      const zOffset = discStack ? 0 : (i - 1) * 0.03;
      let geometry;
      if (solid.positions) {
        zMax = Math.max(zMax, solid.z1 * 1000 + zOffset);
        geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(solid.positions, 3));
        geometry.setIndex(new THREE.BufferAttribute(solid.indices, 1));
        geometry.computeVertexNormals();
      } else {
        for (const t of solid.tris) {
          for (const p of t) zMax = Math.max(zMax, p[2] * 1000 + zOffset);
        }
        geometry = geometryFromTris(solid.tris, 1000);
      }
      const mat = new THREE.MeshPhongMaterial({
        color: LAYER_COLORS[i % LAYER_COLORS.length],
        side: THREE.DoubleSide,
        clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 1)],
        shininess: 28,
      });
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.visible = allVisible || layerVisibility[i];
      // Tiny visual z-nudge to avoid z-fighting between coplanar solids.
      mesh.position.z = zOffset;
      partGroup.add(mesh);
    });
    totalHeight = zMax;
    scene.add(partGroup);
    if (discStack && pinPositions) {
      pinGroup = new THREE.Group();
      for (let i = 0; i < solids.length - 1; i++) {
        for (const [x, y] of pinPositions) {
          const geometry = new THREE.CylinderGeometry(1.5, 1.5, 4, 24);
          geometry.rotateX(Math.PI / 2);
          const material = new THREE.MeshPhongMaterial({
            color: 0xffc857,
            clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 1)],
          });
          const pin = new THREE.Mesh(geometry, material);
          pin.position.set(x, y, solids[i].z1 * 1000);
          pin.userData.interfaceIndex = i;
          pin.userData.baseZ = solids[i].z1 * 1000;
          pinGroup.add(pin);
        }
      }
      scene.add(pinGroup);
    }

    const R = (discStack ? Math.max(diameterM * 1000, totalHeight) : diameterM * 1000) / 2;
    frameExtent = Math.max(diameterM * 1000, totalHeight);
    separationDistance = discStack ? diameterM * 1300 : R * 1.2;
    camera.near = Math.max(0.1, R / 10);
    camera.far = Math.max(2000, (frameExtent + (solids.length - 1) * separationDistance) * 10);
    camera.updateProjectionMatrix();
    if (discStack) {
      camera.position.set(R * 2.56, -R * 3.04, totalHeight / 2 + R * 3.04);
    } else {
      camera.position.set(R * 1.6, -R * 1.9, R * 1.9);
    }
    controls.target.set(0, 0, totalHeight / 2);
    reframeSeparation(0, separation);
    updateLayers();
  }

  function setRoutingPreview(routing, faceWidth, faceHeight, circular) {
    clearPart();
    discStack = false;
    partGroup = new THREE.Group();
    const positions = [];
    function segment(a, b) {
      for (const point of [a, b]) positions.push(point[0] * 1000, point[1] * 1000, point[2] * 1000);
    }
    for (const channel of routing.channels) {
      for (let i = 1; i < channel.points.length; i++) segment(channel.points[i - 1], channel.points[i]);
    }
    const outline = circular
      ? Array.from({ length: 96 }, (_, i) => {
        const angle = 2 * Math.PI * i / 96;
        return [faceWidth * Math.cos(angle) / 2, faceHeight * Math.sin(angle) / 2];
      })
      : [[-faceWidth / 2, -faceHeight / 2], [faceWidth / 2, -faceHeight / 2],
         [faceWidth / 2, faceHeight / 2], [-faceWidth / 2, faceHeight / 2]];
    for (const z of [routing.plate, routing.plate + routing.depth]) {
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i], b = outline[(i + 1) % outline.length];
        segment([a[0], a[1], z], [b[0], b[1], z]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    const material = new THREE.LineBasicMaterial({
      color: 0x8fc638,
      clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 1)],
    });
    const mesh = new THREE.LineSegments(geometry, material);
    mesh.visible = layerVisibility[1];
    partGroup.add(mesh);
    totalHeight = (routing.depth + 2 * routing.plate) * 1000;
    scene.add(partGroup);
    const sliceMaterial = new THREE.MeshPhongMaterial({
      color: 0x536e31, side: THREE.DoubleSide, shininess: 10,
    });
    const sliceMesh = new THREE.Mesh(new THREE.BufferGeometry(), sliceMaterial);
    sliceMesh.visible = false;
    scene.add(sliceMesh);
    routingSlice = { routing, outline, mesh: sliceMesh };
    const R = Math.hypot(faceWidth, faceHeight, routing.depth) * 500;
    separationDistance = R * 1.2;
    camera.near = Math.max(0.1, R / 10);
    camera.far = Math.max(2000, R * 20);
    camera.updateProjectionMatrix();
    camera.position.set(R * 1.6, -R * 1.9, R * 1.9);
    controls.target.set(0, 0, totalHeight / 2);
    updateLayers();
  }

  function setMonolithPreview(routing, faceWidth, faceHeight, circular, singleChannel) {
    clearPart();
    discStack = false;
    partGroup = new THREE.Group();
    const positions = [], colors = [];
    function segment(a, b, color) {
      for (const point of [a, b]) {
        positions.push(point[0] * 1000, point[1] * 1000, point[2] * 1000);
        colors.push(...color);
      }
    }
    const channels = singleChannel ? routing.channels.slice(0, 1) : routing.channels;
    for (const channel of channels) {
      for (let i = 1; i < channel.points.length; i++) {
        segment(channel.points[i - 1], channel.points[i], [0.65, 0.81, 0.18]);
      }
    }
    const outline = circular
      ? Array.from({ length: 96 }, (_, i) => {
        const angle = 2 * Math.PI * i / 96;
        return [faceWidth * Math.cos(angle) / 2, faceHeight * Math.sin(angle) / 2];
      })
      : [[-faceWidth / 2, -faceHeight / 2], [faceWidth / 2, -faceHeight / 2],
         [faceWidth / 2, faceHeight / 2], [-faceWidth / 2, faceHeight / 2]];
    const outlineColor = [0.65, 0.7, 0.68];
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      for (const z of [0, routing.totalHeight]) {
        segment([a[0], a[1], z], [b[0], b[1], z], outlineColor);
      }
      if (i % (circular ? 12 : 1) === 0) {
        segment([a[0], a[1], 0], [a[0], a[1], routing.totalHeight], outlineColor);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colors), 3));
    const material = new THREE.LineBasicMaterial({
      vertexColors: true, clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 1)],
    });
    partGroup.add(new THREE.LineSegments(geometry, material));
    totalHeight = routing.totalHeight * 1000;
    scene.add(partGroup);
    const R = Math.hypot(faceWidth, faceHeight, routing.totalHeight) * 500;
    separation = 0;
    separationDistance = R * 1.2;
    camera.near = Math.max(0.1, R / 10);
    camera.far = Math.max(2000, R * 20);
    camera.updateProjectionMatrix();
    camera.position.set(R * 1.6, -R * 1.9, totalHeight / 2 + R * 1.9);
    controls.target.set(0, 0, totalHeight / 2);
    updateLayers();
  }

  function reframeSeparation(previous, next) {
    const target = controls.target;
    const position = camera.position;
    const shift = (partGroup.children.length - 1) * separationDistance * (next - previous) / 2;
    const scale = discStack
      ? (frameExtent + (partGroup.children.length - 1) * separationDistance * next) /
        (frameExtent + (partGroup.children.length - 1) * separationDistance * previous)
      : (1 + next * 0.9) / (1 + previous * 0.9);
    target.z += shift;
    position.z += shift;
    position.x = target.x + (position.x - target.x) * scale;
    position.y = target.y + (position.y - target.y) * scale;
    position.z = target.z + (position.z - target.z) * scale;
    controls.update();
  }

  function updateLayers() {
    if (!partGroup) return;
    const cut = cutFraction >= 1 ? totalHeight + 0.01 : Math.max(totalHeight * cutFraction, 0.02);
    partGroup.children.forEach((mesh, i) => {
      const offset = i * separationDistance * separation;
      mesh.position.z = (discStack ? 0 : (i - 1) * 0.03) + offset;
      mesh.material.clippingPlanes[0].constant = cut + offset;
    });
    if (pinGroup) {
      pinGroup.children.forEach((pin) => {
        const offset = pin.userData.interfaceIndex * separationDistance * separation;
        pin.position.z = pin.userData.baseZ + offset;
        pin.material.clippingPlanes[0].constant = cut + offset;
      });
    }
  }

  /* fraction 1 = whole part, 0 = bottom only. */
  function setCut(fraction) {
    cutFraction = Math.max(0, Math.min(1, fraction));
    updateLayers();
    if (routingSlice) updateRoutingSlice();
  }

  function updateRoutingSlice() {
    const { routing, outline, mesh } = routingSlice;
    mesh.visible = cutFraction < 1;
    if (!mesh.visible) return;
    const z = Math.max(totalHeight * cutFraction, 0.02) / 1000;
    const flat = outline.flat();
    const holes = [];
    for (const rect of MMC.sliceRouting3D(routing, z)) {
      holes.push(flat.length / 2);
      flat.push(rect.left, rect.bottom, rect.right, rect.bottom,
                rect.right, rect.top, rect.left, rect.top);
    }
    const indices = global.earcut(flat, holes);
    const positions = new Float32Array(indices.length * 3);
    indices.forEach((index, i) => {
      positions[3 * i] = flat[2 * index] * 1000;
      positions[3 * i + 1] = flat[2 * index + 1] * 1000;
      positions[3 * i + 2] = z * 1000;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  }

  function setSeparation(fraction) {
    const next = Math.max(0, Math.min(1, fraction));
    if (partGroup) reframeSeparation(separation, next);
    separation = next;
    updateLayers();
  }

  function setLayerVisibility(index, visible) {
    layerVisibility[index] = visible;
    if (partGroup && partGroup.children.length === 1) {
      if (index === 1) partGroup.children[0].visible = visible;
      return;
    }
    if (partGroup && partGroup.children[index]) {
      partGroup.children[index].visible = visible;
    }
  }

  const MMC = global.MMC || (global.MMC = {});
  MMC.viewer3d = {
    init: function (canvas) { ensureRenderer(canvas); resize(); },
    setPart: setPart,
    setRoutingPreview: setRoutingPreview,
    setMonolithPreview: setMonolithPreview,
    setCut: setCut,
    setSeparation: setSeparation,
    setLayerVisibility: setLayerVisibility,
    clearPart: clearPart,
    resize: resize,
  };
  if (typeof global.addEventListener === "function") {
    global.addEventListener("resize", resize);
  }
})(typeof window !== "undefined" ? window : globalThis);
