"use strict";
const assert = require("node:assert/strict");
const { createLengthFields } = require("../js/units.js");

function input(value, min, max, step) {
  return {
    value, min, max, step,
    get validity() {
      const n = Number(this.value);
      const mismatch = this.value !== "" && this.step !== "any" &&
        Math.abs((n - Number(this.min)) / Number(this.step) -
          Math.round((n - Number(this.min)) / Number(this.step))) > 1e-8;
      return {
        stepMismatch: mismatch,
        valid: this.value === "" ||
          (n >= Number(this.min) && (this.max === "" || n <= Number(this.max)) && !mismatch),
      };
    },
  };
}

const fields = {
  diameter: input("100", "30", "400", "any"),
  wall: input("0.8", "0.4", "2", "0.1"),
  minimum: input("30", "30", "400", "any"),
  maximum: input("400", "30", "400", "any"),
  empty: input("", "30", "400", "any"),
  duct: input("256", "5", "", "any"),
};
const units = createLengthFields(fields);
units.setUnit("in");
assert.equal(fields.diameter.value, "3.93700787");
assert.ok(fields.minimum.validity.valid && fields.maximum.validity.valid);
assert.equal(fields.empty.value, "");
assert.equal(fields.duct.max, "");
assert.ok(fields.duct.validity.valid);
assert.equal(units.readMm("duct"), 256);
assert.equal(units.readMm("diameter"), 100);
for (let i = 0; i < 10; i++) {
  units.setUnit("mm");
  units.setUnit("in");
}
assert.equal(units.readMm("diameter"), 100);
fields.wall.value = "0.125";
assert.equal(units.readMm("wall"), 3.175);
units.setUnit("mm");
assert.equal(fields.diameter.value, "100");
assert.equal(fields.duct.value, "256");
assert.equal(fields.duct.max, "");
assert.equal(fields.wall.value, "3.175");
assert.equal(fields.wall.validity.valid, false, "out-of-range values remain invalid");
fields.wall.value = "1.1";
units.setUnit("in");
fields.wall.value = "0.05";
units.setUnit("mm");
assert.equal(fields.wall.value, "1.27");
assert.ok(fields.wall.validity.valid, "a valid inch value remains valid in mm");
assert.equal(units.readMm("wall"), 1.27);
assert.throws(() => units.setUnit("feet"), /Unsupported/);
console.log("Length unit conversion checks passed.");
