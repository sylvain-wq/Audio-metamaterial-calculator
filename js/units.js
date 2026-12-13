(function (global) {
  "use strict";
  const MM_PER_INCH = 25.4;

  function createLengthFields(inputs) {
    let unit = "mm";
    const fields = {};
    for (const [id, input] of Object.entries(inputs)) {
      fields[id] = {
        input, min: input.min, max: input.max, step: input.step,
        displayed: null, mm: null,
      };
    }

    function readMm(id) {
      const field = fields[id], text = field.input.value;
      if (text === "") return 0;
      if (text === field.displayed) return field.mm;
      field.mm = Number(text) * (unit === "mm" ? 1 : MM_PER_INCH);
      field.displayed = text;
      return field.mm;
    }

    function setUnit(next) {
      if (next !== "mm" && next !== "in") throw new Error("Unsupported length unit.");
      if (next === unit) return;
      const values = {};
      for (const [id, field] of Object.entries(fields)) {
        values[id] = {
          mm: field.input.value === "" ? null : readMm(id),
          valid: field.input.validity.valid,
        };
      }
      unit = next;
      const scale = unit === "mm" ? 1 : MM_PER_INCH;
      for (const [id, field] of Object.entries(fields)) {
        const { input, min, max, step } = field;
        input.min = min === "" ? "" : String(Number(min) / scale);
        input.max = max === "" ? "" : String(Number(max) / scale);
        input.step = unit === "mm" ? step : "any";
        const value = values[id].mm;
        if (value === null) {
          input.value = "";
          field.displayed = null;
          field.mm = null;
          continue;
        }
        let display = Number((value / scale).toFixed(8));
        if ((min === "" || value >= Number(min)) && (max === "" || value <= Number(max))) {
          if (min !== "") display = Math.max(Number(input.min), display);
          if (max !== "") display = Math.min(Number(input.max), display);
        }
        input.value = String(display);
        if (unit === "mm" && values[id].valid && input.validity.stepMismatch) {
          input.step = "any";
        }
        field.displayed = input.value;
        field.mm = value;
      }
    }
    return { readMm, setUnit };
  }

  global.MMCUnits = { createLengthFields };
  if (typeof module !== "undefined" && module.exports) module.exports = global.MMCUnits;
})(typeof window !== "undefined" ? window : globalThis);
