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
