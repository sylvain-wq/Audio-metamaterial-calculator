(function (global) {
  "use strict";
  const MMC = global.MMC || (global.MMC = {});
  MMC.DISC_PIN_MM = Object.freeze({
    diameter: 3,
    length: 4,
    socketDiameter: 3.4,
    socketDepth: 2.1,
    minWeb: 0.6,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = MMC;
})(typeof window !== "undefined" ? window : globalThis);
