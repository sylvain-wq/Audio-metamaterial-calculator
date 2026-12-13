"use strict";

self.onmessage = async (event) => {
  try {
    const raw = atob(event.data.binary);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const kernel = await MMC_OCCT.OcctKernel.init({
      wasm: bytes,
      createModule: (options) => MMC_OCCT.createModule({
        ...options,
        locateFile: () => "occt-wasm.wasm",
      }),
    });
    if (event.data.operation === "disc-stack-stl") {
      const part = MMC.buildDiscStackPart(kernel, event.data.design, event.data.routing, event.data.index);
      const stl = kernel.exportStl(part, 0.05);
      self.postMessage({ stl }, [stl.buffer]);
      return;
    }
    if (event.data.operation === "disc-stack-preview" ||
        event.data.operation === "disc-stack-face-preview") {
      const { design, routing } = event.data;
      const height = routing.width + routing.plate;
      function buildPreview(index) {
        let part = MMC.buildDiscStackPart(kernel, design, routing, index);
        const cap = index === routing.layerCount;
        if (cap || index % 2) {
          part = kernel.rotate(part, {
            point: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 },
          }, Math.PI);
          part = kernel.translate(part, 0, 0, (cap ? routing.totalHeight : (index + 1) * height) * 1000);
        } else {
          part = kernel.translate(part, 0, 0, index * height * 1000);
        }
        const mesh = kernel.tessellate(part);
        if (!mesh.positions.length || !mesh.indices.length) {
          throw new Error(`Disc ${index + 1} tessellation returned an empty mesh.`);
        }
        return { positions: mesh.positions, indices: mesh.indices,
          z1: cap ? routing.totalHeight : (index + 1) * height };
      }
      if (event.data.operation === "disc-stack-face-preview") {
        const mesh = buildPreview(event.data.index);
        self.postMessage({ mesh }, [mesh.positions.buffer, mesh.indices.buffer]);
        return;
      }
      for (let index = 0; index < routing.discCount; index++) {
        const mesh = buildPreview(index);
        self.postMessage({
          index, mesh,
        }, [mesh.positions.buffer, mesh.indices.buffer]);
        kernel.releaseAll();
      }
      self.postMessage({ complete: true, pins: MMC.discStackPins(design.faceWidth) });
      return;
    }
    if (event.data.operation === "routing-preview") {
      const layers = MMC.buildExperimentalRoutingSolids(
        kernel, event.data.design, event.data.routing, event.data.layerCount);
      const meshes = layers.map((layer) => {
        const mesh = kernel.tessellate(layer.shape);
        if (!mesh.positions.length || !mesh.indices.length) {
          throw new Error("CAD section tessellation returned an empty mesh.");
        }
        return { positions: mesh.positions, indices: mesh.indices, z1: layer.z1 };
      });
      self.postMessage({ meshes }, meshes.flatMap((mesh) =>
        [mesh.positions.buffer, mesh.indices.buffer]));
      return;
    }
    const step = MMC.buildSTEP(kernel, event.data.layout, event.data.part);
    self.postMessage({ step });
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
