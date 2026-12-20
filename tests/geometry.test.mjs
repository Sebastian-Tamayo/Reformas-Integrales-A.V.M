import assert from "node:assert/strict";
import { test } from "node:test";
import { computeMetrics, validateGeometry } from "../js/geometry-validator.js";

const validDoor = { wallId: "south", widthM: "0.80", heightM: "2.03", offsetM: "0.20" };

test("planta rectangular válida calcula superficie y perímetro", () => {
  const plan = {
    shape: "rectangular",
    lengthM: "4,20",
    widthM: "3.10",
    heightM: "2.50",
    doors: [validDoor],
    windows: [],
    outlets: [],
  };
  const result = validateGeometry(plan);
  assert.equal(result.ok, true);
  assert.equal(result.metrics.areaM2, 13.02);
  assert.equal(result.metrics.perimeterM, 14.6);
});

test("rechaza cotas vacías, negativas y fuera de rango", () => {
  const empty = validateGeometry({ shape: "rectangular", doors: [validDoor] });
  assert.equal(empty.ok, false);

  const negative = validateGeometry({
    shape: "rectangular",
    lengthM: "-2",
    widthM: "3",
    heightM: "2.5",
    doors: [validDoor],
  });
  assert.equal(negative.ok, false);

  const tooTall = validateGeometry({
    shape: "square",
    lengthM: "3.5",
    widthM: "3.5",
    heightM: "7",
    doors: [validDoor],
  });
  assert.equal(tooTall.ok, false);
});

test("lado, altura, cuadrada, L corta, sin puerta y huecos juntos fallan", () => {
  assert.equal(
    validateGeometry({
      shape: "rectangular",
      lengthM: "0.5",
      widthM: "3.10",
      heightM: "2.50",
      doors: [validDoor],
    }).ok,
    false,
  );
  assert.equal(
    validateGeometry({
      shape: "rectangular",
      lengthM: "31",
      widthM: "3.10",
      heightM: "2.50",
      doors: [validDoor],
    }).ok,
    false,
  );
  assert.equal(
    validateGeometry({
      shape: "rectangular",
      lengthM: "4.20",
      widthM: "3.10",
      heightM: "1.7",
      doors: [validDoor],
    }).ok,
    false,
  );
  assert.equal(
    validateGeometry({
      shape: "rectangular",
      lengthM: "4.20",
      widthM: "3.10",
      heightM: "6.1",
      doors: [validDoor],
    }).ok,
    false,
  );
  assert.equal(
    validateGeometry({
      shape: "square",
      lengthM: "3.50",
      widthM: "3.40",
      heightM: "2.50",
      doors: [validDoor],
    }).ok,
    false,
  );
  assert.equal(
    validateGeometry({
      shape: "l",
      lengthM: "4.00",
      widthM: "3.00",
      heightM: "2.50",
      cutLengthM: "3.80",
      cutWidthM: "1.00",
      doors: [validDoor],
    }).ok,
    false,
  );
  assert.equal(
    validateGeometry({
      shape: "rectangular",
      lengthM: "4.20",
      widthM: "3.10",
      heightM: "2.50",
      doors: [],
    }).ok,
    false,
  );
  assert.equal(
    validateGeometry({
      shape: "rectangular",
      lengthM: "4.20",
      widthM: "3.10",
      heightM: "2.50",
      doors: [
        validDoor,
        { wallId: "south", widthM: "0.80", heightM: "2.03", offsetM: "0.90" },
      ],
    }).ok,
    false,
  );
});

test("planta en L exige recortes y cierra el perímetro", () => {
  const plan = {
    shape: "l",
    lengthM: "5.40",
    widthM: "4.20",
    heightM: "2.50",
    cutLengthM: "1.80",
    cutWidthM: "1.60",
    doors: [validDoor],
    windows: [],
    outlets: [],
  };
  const result = validateGeometry(plan);
  assert.equal(result.ok, true);
  const metrics = computeMetrics(plan);
  assert.equal(metrics.areaM2, 19.8);
  assert.equal(metrics.perimeterM, 19.2);
});
