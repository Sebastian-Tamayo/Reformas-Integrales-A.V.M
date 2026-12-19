const SHAPES = new Set(["rectangular", "square", "l"]);
const EPS = 0.02;
const MIN_SIDE_M = 0.6;
const MAX_SIDE_M = 30;
const MIN_HEIGHT_M = 1.8;
const MAX_HEIGHT_M = 6;
const MIN_REMAINING_M = 0.4;
const MIN_DOOR_WIDTH_M = 0.6;
const MAX_DOOR_WIDTH_M = 2.4;
const MIN_DOOR_HEIGHT_M = 1.8;
const MIN_WINDOW_WIDTH_M = 0.3;
const MAX_WINDOW_WIDTH_M = 4;
const MIN_WINDOW_HEIGHT_M = 0.3;
const MIN_OUTLET_HEIGHT_M = 0.1;
const OPENING_GAP_M = 0.05;

function toNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return NaN;
  return Number(normalized);
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function isFiniteNumber(value) {
  return Number.isFinite(value);
}

function inRange(value, min, max) {
  return isFiniteNumber(value) && value + EPS >= min && value - EPS <= max;
}

function almostEqual(a, b) {
  return Math.abs(a - b) <= EPS;
}

function wallMap(plan) {
  const shape = plan.shape;
  const lengthM = toNumber(plan.lengthM);
  const widthM = toNumber(plan.widthM);

  if (shape === "rectangular" || shape === "square") {
    return [
      { id: "south", label: "Pared sur", lengthM },
      { id: "east", label: "Pared este", lengthM: widthM },
      { id: "north", label: "Pared norte", lengthM },
      { id: "west", label: "Pared oeste", lengthM: widthM },
    ];
  }

  if (shape === "l") {
    const cutLengthM = toNumber(plan.cutLengthM);
    const cutWidthM = toNumber(plan.cutWidthM);
    return [
      { id: "south", label: "Pared sur", lengthM },
      { id: "east", label: "Pared este", lengthM: widthM - cutWidthM },
      { id: "innerH", label: "Rincón horizontal", lengthM: cutLengthM },
      { id: "innerV", label: "Rincón vertical", lengthM: cutWidthM },
      { id: "north", label: "Pared norte", lengthM: lengthM - cutLengthM },
      { id: "west", label: "Pared oeste", lengthM: widthM },
    ];
  }

  return [];
}

export function listWalls(plan) {
  return wallMap(plan || {}).filter((wall) => isFiniteNumber(wall.lengthM) && wall.lengthM > 0);
}

export function computeMetrics(plan) {
  const lengthM = toNumber(plan.lengthM);
  const widthM = toNumber(plan.widthM);
  const heightM = toNumber(plan.heightM);
  const walls = listWalls(plan);
  const perimeterM = walls.reduce((sum, wall) => sum + wall.lengthM, 0);

  let areaM2 = NaN;
  if (plan.shape === "rectangular" || plan.shape === "square") {
    areaM2 = lengthM * widthM;
  } else if (plan.shape === "l") {
    areaM2 = lengthM * widthM - toNumber(plan.cutLengthM) * toNumber(plan.cutWidthM);
  }

  return {
    lengthM: round2(lengthM),
    widthM: round2(widthM),
    heightM: round2(heightM),
    perimeterM: round2(perimeterM),
    areaM2: round2(areaM2),
    walls: walls.map((wall) => ({ ...wall, lengthM: round2(wall.lengthM) })),
  };
}

function pushError(errors, message) {
  if (!errors.includes(message)) errors.push(message);
}

function validateDimension(errors, value, label, min, max) {
  const number = toNumber(value);
  if (!isFiniteNumber(number)) {
    pushError(errors, `Indica ${label} en metros.`);
    return NaN;
  }
  if (!inRange(number, min, max)) {
    pushError(errors, `${label} debe estar entre ${min} m y ${max} m.`);
  }
  return number;
}

function openingSpan(item) {
  return {
    start: toNumber(item.offsetM),
    end: toNumber(item.offsetM) + toNumber(item.widthM),
  };
}

function validateOpenings(errors, items, wallsById, kind, roomHeightM) {
  const spansByWall = new Map();

  items.forEach((item, index) => {
    const n = index + 1;
    const wall = wallsById.get(item.wallId);
    const widthM = toNumber(item.widthM);
    const heightM = toNumber(item.heightM);
    const offsetM = toNumber(item.offsetM);
    const label = kind === "door" ? `La puerta ${n}` : `La ventana ${n}`;

    if (!wall) {
      pushError(errors, `${label} debe asignarse a una pared de la planta.`);
      return;
    }

    if (kind === "door") {
      if (!inRange(widthM, MIN_DOOR_WIDTH_M, MAX_DOOR_WIDTH_M)) {
        pushError(errors, `${label} necesita un ancho entre ${MIN_DOOR_WIDTH_M} m y ${MAX_DOOR_WIDTH_M} m.`);
      }
      if (!inRange(heightM, MIN_DOOR_HEIGHT_M, roomHeightM - 0.05)) {
        pushError(errors, `${label} necesita una altura entre ${MIN_DOOR_HEIGHT_M} m y la altura libre de la estancia.`);
      }
    } else {
      const sillM = toNumber(item.sillM);
      if (!inRange(widthM, MIN_WINDOW_WIDTH_M, MAX_WINDOW_WIDTH_M)) {
        pushError(errors, `${label} necesita un ancho entre ${MIN_WINDOW_WIDTH_M} m y ${MAX_WINDOW_WIDTH_M} m.`);
      }
      if (!inRange(heightM, MIN_WINDOW_HEIGHT_M, roomHeightM)) {
        pushError(errors, `${label} necesita una altura de hueco válida.`);
      }
      if (!isFiniteNumber(sillM) || sillM < 0) {
        pushError(errors, `${label} necesita la altura del alféizar.`);
      } else if (isFiniteNumber(heightM) && sillM + heightM - EPS > roomHeightM) {
        pushError(errors, `${label} supera la altura de la estancia.`);
      }
    }

    if (!isFiniteNumber(offsetM) || offsetM < 0) {
      pushError(errors, `${label} necesita la distancia desde el inicio de la pared.`);
      return;
    }

    if (isFiniteNumber(widthM) && offsetM + widthM - EPS > wall.lengthM) {
      pushError(errors, `${label} no cabe en ${wall.label.toLowerCase()} (${round2(wall.lengthM)} m).`);
      return;
    }

    if (!spansByWall.has(wall.id)) spansByWall.set(wall.id, []);
    spansByWall.get(wall.id).push({ label, ...openingSpan(item) });
  });

  return spansByWall;
}

function validateOverlaps(errors, doorSpans, windowSpans) {
  const wallIds = new Set([...doorSpans.keys(), ...windowSpans.keys()]);
  wallIds.forEach((wallId) => {
    const spans = [...(doorSpans.get(wallId) || []), ...(windowSpans.get(wallId) || [])].sort(
      (a, b) => a.start - b.start,
    );
    for (let i = 1; i < spans.length; i += 1) {
      if (spans[i].start + EPS < spans[i - 1].end + OPENING_GAP_M) {
        pushError(errors, `${spans[i - 1].label} y ${spans[i].label} se solapan o quedan demasiado juntas.`);
      }
    }
  });
}

function validateOutlets(errors, outlets, wallsById, roomHeightM) {
  outlets.forEach((item, index) => {
    const n = index + 1;
    const wall = wallsById.get(item.wallId);
    const offsetM = toNumber(item.offsetM);
    const heightM = toNumber(item.heightM);

    if (!wall) {
      pushError(errors, `La toma ${n} debe asignarse a una pared de la planta.`);
      return;
    }
    if (!isFiniteNumber(offsetM) || offsetM < 0 || offsetM - EPS > wall.lengthM) {
      pushError(errors, `La toma ${n} debe quedar dentro de ${wall.label.toLowerCase()}.`);
    }
    if (!inRange(heightM, MIN_OUTLET_HEIGHT_M, roomHeightM - 0.1)) {
      pushError(errors, `La toma ${n} necesita una altura entre ${MIN_OUTLET_HEIGHT_M} m y la altura de la estancia.`);
    }
  });
}

export function validateGeometry(plan = {}) {
  const errors = [];
  const shape = plan.shape;

  if (!SHAPES.has(shape)) {
    pushError(errors, "Elige una planta rectangular, cuadrada o en L.");
    return { ok: false, errors, metrics: null };
  }

  const lengthM = validateDimension(errors, plan.lengthM, "el largo", MIN_SIDE_M, MAX_SIDE_M);
  const widthM = validateDimension(errors, plan.widthM, "el ancho", MIN_SIDE_M, MAX_SIDE_M);
  const heightM = validateDimension(errors, plan.heightM, "la altura", MIN_HEIGHT_M, MAX_HEIGHT_M);

  if (shape === "square" && isFiniteNumber(lengthM) && isFiniteNumber(widthM) && !almostEqual(lengthM, widthM)) {
    pushError(errors, "En una planta cuadrada el largo y el ancho deben coincidir.");
  }

  if (shape === "l") {
    const cutLengthM = validateDimension(errors, plan.cutLengthM, "el recorte de largo", MIN_SIDE_M, MAX_SIDE_M);
    const cutWidthM = validateDimension(errors, plan.cutWidthM, "el recorte de ancho", MIN_SIDE_M, MAX_SIDE_M);
    if (isFiniteNumber(lengthM) && isFiniteNumber(cutLengthM) && lengthM - cutLengthM < MIN_REMAINING_M) {
      pushError(errors, "El recorte de largo debe dejar al menos 0,40 m de pared norte.");
    }
    if (isFiniteNumber(widthM) && isFiniteNumber(cutWidthM) && widthM - cutWidthM < MIN_REMAINING_M) {
      pushError(errors, "El recorte de ancho debe dejar al menos 0,40 m de pared este.");
    }
  }

  const walls = listWalls({ ...plan, lengthM, widthM });
  const wallsById = new Map(walls.map((wall) => [wall.id, wall]));
  const doors = Array.isArray(plan.doors) ? plan.doors : [];
  const windows = Array.isArray(plan.windows) ? plan.windows : [];
  const outlets = Array.isArray(plan.outlets) ? plan.outlets : [];

  if (doors.length === 0) {
    pushError(errors, "Añade al menos una puerta con su pared y sus cotas.");
  }

  const doorSpans = validateOpenings(errors, doors, wallsById, "door", heightM);
  const windowSpans = validateOpenings(errors, windows, wallsById, "window", heightM);
  validateOverlaps(errors, doorSpans, windowSpans);
  validateOutlets(errors, outlets, wallsById, heightM);

  const metrics = errors.length === 0 ? computeMetrics({ ...plan, lengthM, widthM, heightM }) : computeMetrics(plan);

  if (metrics && isFiniteNumber(metrics.perimeterM)) {
    const expected =
      shape === "l"
        ? 2 * (toNumber(plan.lengthM) + toNumber(plan.widthM))
        : 2 * (toNumber(plan.lengthM) + toNumber(plan.widthM));
    if (isFiniteNumber(expected) && !almostEqual(metrics.perimeterM, expected)) {
      pushError(errors, "El perímetro no cierra con las cotas indicadas.");
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    metrics,
  };
}
