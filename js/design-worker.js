"use strict";

self.onmessage = ({ data }) => {
  try {
    if (data.operation === "monolith") {
      const result = MMC.optimizeMonolith(data.options, data.widths, data.counts);
      for (const candidate of [result.best, result.bestAttempt]) {
        if (candidate) delete candidate.design.absorption;
      }
      self.postMessage({ result });
      return;
    }
    const design = MMC.designAbsorber(data.options, data.widths);
    const { absorption, ...serializable } = design;
    self.postMessage({ design: serializable });
  } catch (error) {
    if (error.message === "No channel configuration fits the absorber face.") {
      self.postMessage({ empty: true });
    } else {
      self.postMessage({ error: error.message });
    }
  }
};
