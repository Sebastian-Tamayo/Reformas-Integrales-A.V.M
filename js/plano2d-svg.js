import { computeMetrics, listWalls, validateGeometry } from "./geometry-validator.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const WALL_T_M = 0.12;
const MARGIN_M = 0.92;
const DIM_OFFSET_M = 0.42;
const PLAN_UPDATE = "riav:plan-update";
const PLAN_CLEAR = "riav:plan-clear";

function toNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return NaN;
  return Number(normalized);
}

function formatM(value) {
  return `${toNumber(value).toFixed(2)} m`;
}

function formatM2(value) {
  return `${toNumber(value).toFixed(2)} m²`;
}

function svgEl(name, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== undefined && value !== null) node.setAttribute(key, String(value));
  });
  if (text) node.textContent = text;
  return node;
}

function wallFrames(plan) {
  const lengthM = toNumber(plan.lengthM);
  const widthM = toNumber(plan.widthM);
  const frames = {
    south: { origin: [0, 0], dir: [1, 0], inward: [0, 1], lengthM },
    east: { origin: [lengthM, 0], dir: [0, 1], inward: [-1, 0], lengthM: widthM },
    north: { origin: [lengthM, widthM], dir: [-1, 0], inward: [0, -1], lengthM },
    west: { origin: [0, widthM], dir: [0, -1], inward: [1, 0], lengthM: widthM },
  };

  if (plan.shape === "l") {
    const cutLengthM = toNumber(plan.cutLengthM);
    const cutWidthM = toNumber(plan.cutWidthM);
    frames.east.lengthM = widthM - cutWidthM;
    frames.east.origin = [lengthM, 0];
    frames.innerH = {
      origin: [lengthM, widthM - cutWidthM],
      dir: [-1, 0],
      inward: [0, -1],
      lengthM: cutLengthM,
    };
    frames.innerV = {
      origin: [lengthM - cutLengthM, widthM - cutWidthM],
      dir: [0, 1],
      inward: [-1, 0],
      lengthM: cutWidthM,
    };
    frames.north = {
      origin: [lengthM - cutLengthM, widthM],
      dir: [-1, 0],
      inward: [0, -1],
      lengthM: lengthM - cutLengthM,
    };
  }

  return frames;
}

function roomPolygon(plan) {
  const lengthM = toNumber(plan.lengthM);
  const widthM = toNumber(plan.widthM);
  if (plan.shape === "l") {
    const cutLengthM = toNumber(plan.cutLengthM);
    const cutWidthM = toNumber(plan.cutWidthM);
    return [
      [0, 0],
      [lengthM, 0],
      [lengthM, widthM - cutWidthM],
      [lengthM - cutLengthM, widthM - cutWidthM],
      [lengthM - cutLengthM, widthM],
      [0, widthM],
    ];
  }
  return [
    [0, 0],
    [lengthM, 0],
    [lengthM, widthM],
    [0, widthM],
  ];
}

function pointOnWall(frame, distanceM) {
  return [
    frame.origin[0] + frame.dir[0] * distanceM,
    frame.origin[1] + frame.dir[1] * distanceM,
  ];
}

function add(a, b, scale = 1) {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale];
}

function createProjector(plan) {
  const lengthM = toNumber(plan.lengthM);
  const widthM = toNumber(plan.widthM);
  const pad = MARGIN_M;
  const cartoucheH = 1.55;
  const viewW = lengthM + pad * 2;
  const viewH = widthM + pad * 2 + cartoucheH;
  const originX = pad;
  const originY = pad + widthM;

  function xy(point) {
    return [originX + point[0], originY - point[1]];
  }

  return { viewW, viewH, cartoucheH, pad, xy, lengthM, widthM };
}

function polygonPoints(projector, points) {
  return points.map((point) => projector.xy(point).join(",")).join(" ");
}

function wallQuad(frame, startM, endM, halfT) {
  const a = pointOnWall(frame, startM);
  const b = pointOnWall(frame, endM);
  const outward = [-frame.inward[0], -frame.inward[1]];
  return [
    add(a, frame.inward, -halfT),
    add(b, frame.inward, -halfT),
    add(b, outward, -halfT),
    add(a, outward, -halfT),
  ];
}

function openingsOnWall(plan, wallId) {
  const doors = (Array.isArray(plan.doors) ? plan.doors : [])
    .filter((item) => item.wallId === wallId)
    .map((item) => ({
      kind: "door",
      start: toNumber(item.offsetM),
      end: toNumber(item.offsetM) + toNumber(item.widthM),
      widthM: toNumber(item.widthM),
    }));
  const windows = (Array.isArray(plan.windows) ? plan.windows : [])
    .filter((item) => item.wallId === wallId)
    .map((item) => ({
      kind: "window",
      start: toNumber(item.offsetM),
      end: toNumber(item.offsetM) + toNumber(item.widthM),
      widthM: toNumber(item.widthM),
    }));
  return [...doors, ...windows]
    .filter((item) => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start)
    .sort((a, b) => a.start - b.start);
}

function wallSegments(lengthM, openings) {
  const cuts = openings
    .map((item) => [Math.max(0, item.start), Math.min(lengthM, item.end)])
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  const segments = [];
  let cursor = 0;
  cuts.forEach(([start, end]) => {
    if (start > cursor) segments.push([cursor, start]);
    cursor = Math.max(cursor, end);
  });
  if (cursor < lengthM) segments.push([cursor, lengthM]);
  return segments;
}

function drawWalls(group, projector, plan, frames) {
  const halfT = WALL_T_M / 2;
  Object.entries(frames).forEach(([wallId, frame]) => {
    const openings = openingsOnWall(plan, wallId);
    wallSegments(frame.lengthM, openings).forEach(([start, end]) => {
      group.append(
        svgEl("polygon", {
          points: polygonPoints(projector, wallQuad(frame, start, end, halfT)),
          fill: "#1E293B",
        }),
      );
    });
  });
}

function drawDoor(group, projector, frame, opening) {
  const hinge = pointOnWall(frame, opening.start);
  const latch = pointOnWall(frame, opening.end);
  const openTip = add(hinge, frame.inward, opening.widthM);
  const [hx, hy] = projector.xy(hinge);
  const [lx, ly] = projector.xy(latch);
  const [ox, oy] = projector.xy(openTip);
  const radius = Math.hypot(lx - hx, ly - hy);

  group.append(
    svgEl("line", {
      x1: hx,
      y1: hy,
      x2: ox,
      y2: oy,
      stroke: "#D97706",
      "stroke-width": 0.055,
      "stroke-linecap": "round",
    }),
  );

  const cross = (lx - hx) * (oy - hy) - (ly - hy) * (ox - hx);
  const sweep = cross > 0 ? 1 : 0;
  group.append(
    svgEl("path", {
      d: `M ${lx} ${ly} A ${radius} ${radius} 0 0 ${sweep} ${ox} ${oy}`,
      fill: "none",
      stroke: "#D97706",
      "stroke-width": 0.03,
      "stroke-dasharray": "0.08 0.06",
    }),
  );
}

function drawWindow(group, projector, frame, opening) {
  const halfT = WALL_T_M / 2;
  const a = pointOnWall(frame, opening.start);
  const b = pointOnWall(frame, opening.end);
  const outerA = add(a, frame.inward, -halfT);
  const outerB = add(b, frame.inward, -halfT);
  const innerA = add(a, frame.inward, halfT);
  const innerB = add(b, frame.inward, halfT);
  const midOutA = add(a, frame.inward, -halfT * 0.28);
  const midOutB = add(b, frame.inward, -halfT * 0.28);
  const midInA = add(a, frame.inward, halfT * 0.28);
  const midInB = add(b, frame.inward, halfT * 0.28);

  const line = (p, q, width) => {
    const [x1, y1] = projector.xy(p);
    const [x2, y2] = projector.xy(q);
    group.append(
      svgEl("line", {
        x1,
        y1,
        x2,
        y2,
        stroke: "#0F172A",
        "stroke-width": width,
      }),
    );
  };

  line(outerA, outerB, 0.028);
  line(innerA, innerB, 0.028);
  line(midOutA, midOutB, 0.016);
  line(midInA, midInB, 0.016);
}

function drawOutlet(group, projector, frame, outlet) {
  const offsetM = toNumber(outlet.offsetM);
  if (!Number.isFinite(offsetM)) return;
  const onWall = pointOnWall(frame, offsetM);
  const inside = add(onWall, frame.inward, WALL_T_M / 2 + 0.12);
  const [cx, cy] = projector.xy(inside);
  group.append(
    svgEl("circle", {
      cx,
      cy,
      r: 0.09,
      fill: "#fff",
      stroke: "#D97706",
      "stroke-width": 0.028,
    }),
  );
  group.append(
    svgEl("circle", {
      cx,
      cy,
      r: 0.028,
      fill: "#D97706",
    }),
  );
}

function drawOpenings(group, projector, plan, frames) {
  Object.entries(frames).forEach(([wallId, frame]) => {
    openingsOnWall(plan, wallId).forEach((opening) => {
      if (opening.kind === "door") drawDoor(group, projector, frame, opening);
      if (opening.kind === "window") drawWindow(group, projector, frame, opening);
    });
  });

  (Array.isArray(plan.outlets) ? plan.outlets : []).forEach((outlet) => {
    const frame = frames[outlet.wallId];
    if (frame) drawOutlet(group, projector, frame, outlet);
  });
}

function dimLine(group, projector, from, to, label, outward) {
  const a = add(from, outward, DIM_OFFSET_M);
  const b = add(to, outward, DIM_OFFSET_M);
  const [x1, y1] = projector.xy(a);
  const [x2, y2] = projector.xy(b);
  const tick = 0.08;
  const tx = -(y2 - y1);
  const ty = x2 - x1;
  const len = Math.hypot(tx, ty) || 1;
  const ux = (tx / len) * tick;
  const uy = (ty / len) * tick;

  group.append(
    svgEl("line", {
      x1,
      y1,
      x2,
      y2,
      stroke: "#334155",
      "stroke-width": 0.018,
    }),
  );
  [
    [x1, y1],
    [x2, y2],
  ].forEach(([x, y]) => {
    group.append(
      svgEl("line", {
        x1: x - ux,
        y1: y - uy,
        x2: x + ux,
        y2: y + uy,
        stroke: "#334155",
        "stroke-width": 0.018,
      }),
    );
  });

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const vertical = Math.abs(x2 - x1) < Math.abs(y2 - y1);
  const text = svgEl(
    "text",
    {
      x: vertical ? mx - 0.12 : mx,
      y: vertical ? my : my - 0.08,
      fill: "#0F172A",
      "font-size": 0.18,
      "font-family": "Segoe UI, system-ui, sans-serif",
      "text-anchor": vertical ? "end" : "middle",
      "dominant-baseline": vertical ? "middle" : "auto",
    },
    label,
  );
  if (vertical) {
    text.setAttribute("transform", `rotate(-90 ${mx - 0.12} ${my})`);
    text.setAttribute("text-anchor", "middle");
  }
  group.append(text);
}

function drawDimensions(group, projector, plan, frames) {
  const walls = listWalls(plan);
  walls.forEach((wall) => {
    const frame = frames[wall.id];
    if (!frame) return;
    const start = pointOnWall(frame, 0);
    const end = pointOnWall(frame, frame.lengthM);
    const outward = [-frame.inward[0], -frame.inward[1]];
    dimLine(group, projector, start, end, formatM(wall.lengthM), outward);
  });
}

function drawNorth(group, projector) {
  const x = projector.pad * 0.38;
  const y = projector.pad * 0.42;
  group.append(
    svgEl("polygon", {
      points: `${x},${y - 0.22} ${x - 0.08},${y + 0.1} ${x + 0.08},${y + 0.1}`,
      fill: "#1E293B",
    }),
  );
  group.append(
    svgEl(
      "text",
      {
        x,
        y: y + 0.28,
        fill: "#1E293B",
        "font-size": 0.16,
        "font-family": "Segoe UI, system-ui, sans-serif",
        "text-anchor": "middle",
        "font-weight": 700,
      },
      "N",
    ),
  );
}

function wrapText(text, maxChars) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  words.forEach((word) => {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  });
  if (current) lines.push(current);
  return lines;
}

function drawCartouche(group, projector, payload) {
  const y = projector.pad + projector.widthM + 0.55;
  const x = 0.18;
  const width = projector.viewW - 0.36;
  const height = projector.cartoucheH - 0.18;
  group.append(
    svgEl("rect", {
      x,
      y,
      width,
      height,
      fill: "#F8FAFC",
      stroke: "#1E293B",
      "stroke-width": 0.025,
    }),
  );

  const title = payload.room
    ? `Plano 2D preliminar · ${payload.room}`
    : "Plano 2D preliminar";
  group.append(
    svgEl(
      "text",
      {
        x: x + 0.12,
        y: y + 0.26,
        fill: "#1E293B",
        "font-size": 0.18,
        "font-family": "Segoe UI, system-ui, sans-serif",
        "font-weight": 700,
      },
      title,
    ),
  );
  group.append(
    svgEl(
      "text",
      {
        x: x + 0.12,
        y: y + 0.48,
        fill: "#0F172A",
        "font-size": 0.15,
        "font-family": "Segoe UI, system-ui, sans-serif",
      },
      `Superficie útil ${formatM2(payload.metrics.areaM2)} · Perímetro ${formatM(payload.metrics.perimeterM)} · Altura ${formatM(payload.metrics.heightM)}`,
    ),
  );

  const disclaimer = payload.legalDisclaimer || "";
  wrapText(disclaimer, Math.max(42, Math.floor(width / 0.085))).forEach((line, index) => {
    group.append(
      svgEl(
        "text",
        {
          x: x + 0.12,
          y: y + 0.74 + index * 0.2,
          fill: "#334155",
          "font-size": 0.13,
          "font-family": "Segoe UI, system-ui, sans-serif",
        },
        line,
      ),
    );
  });
}

function areaAnchor(plan) {
  const lengthM = toNumber(plan.lengthM);
  const widthM = toNumber(plan.widthM);
  if (plan.shape === "l") {
    return [lengthM * 0.38, widthM * 0.38];
  }
  return [lengthM / 2, widthM / 2];
}

export function buildPlanSvg(payload = {}) {
  const plan = payload.plan || {};
  const validation = payload.metrics
    ? { ok: true, metrics: payload.metrics }
    : validateGeometry(plan);
  const metrics = validation.metrics || computeMetrics(plan);
  const projector = createProjector(plan);
  const frames = wallFrames(plan);
  const svg = svgEl("svg", {
    xmlns: SVG_NS,
    viewBox: `0 0 ${projector.viewW} ${projector.viewH}`,
    role: "img",
    "aria-label": `Plano 2D cenital de ${payload.room || "la estancia"}`,
    class: "plano2d-svg",
  });

  svg.append(
    svgEl("rect", {
      x: 0,
      y: 0,
      width: projector.viewW,
      height: projector.viewH,
      fill: "#ffffff",
    }),
  );

  const drawing = svgEl("g", { "data-plano-drawing": "" });
  drawing.append(
    svgEl("polygon", {
      points: polygonPoints(projector, roomPolygon(plan)),
      fill: "#F8FAFC",
      stroke: "none",
    }),
  );
  drawWalls(drawing, projector, plan, frames);
  drawOpenings(drawing, projector, plan, frames);
  drawDimensions(drawing, projector, plan, frames);
  drawNorth(drawing, projector);

  const [ax, ay] = projector.xy(areaAnchor(plan));
  drawing.append(
    svgEl(
      "text",
      {
        x: ax,
        y: ay,
        fill: "#1E293B",
        "font-size": 0.22,
        "font-family": "Segoe UI, system-ui, sans-serif",
        "font-weight": 700,
        "text-anchor": "middle",
      },
      formatM2(metrics.areaM2),
    ),
  );
  drawing.append(
    svgEl(
      "text",
      {
        x: ax,
        y: ay + 0.26,
        fill: "#475569",
        "font-size": 0.14,
        "font-family": "Segoe UI, system-ui, sans-serif",
        "text-anchor": "middle",
      },
      "útiles",
    ),
  );

  svg.append(drawing);
  drawCartouche(svg, projector, {
    room: payload.room,
    metrics,
    legalDisclaimer: payload.legalDisclaimer,
  });
  return svg;
}

function emptyState() {
  const slot = document.createElement("div");
  slot.className = "slot";
  const label = document.createElement("p");
  label.className = "slot__label";
  label.textContent =
    "Completa el chatbot con cotas validadas para ver el plano 2D orientativo, sujeto a medición láser en obra.";
  slot.append(label);
  return slot;
}

function legend() {
  const list = document.createElement("ul");
  list.className = "plano2d-legend";
  [
    "Muros a escala, vista cenital",
    "Cotas en metros",
    "Puerta con abatimiento",
    "Ventana",
    "Toma",
  ].forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    list.append(li);
  });
  return list;
}

export function serializePlanSvg(svg) {
  const clone = svg.cloneNode(true);
  clone.setAttribute("xmlns", SVG_NS);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${clone.outerHTML}`;
}

export function mountPlano2d(options = {}) {
  const host =
    document.querySelector("[data-visor-root]") ||
    document.querySelector("#visor-2d") ||
    document.querySelector("[data-visor-2d]");
  if (!host) return null;

  const state = {
    payload: null,
    svg: null,
  };

  function render() {
    host.replaceChildren();
    host.classList.add("visor-2d");

    if (!state.payload) {
      host.append(emptyState());
      return;
    }

    const svg = buildPlanSvg({
      ...state.payload,
      legalDisclaimer: options.legalDisclaimer || state.payload.legalDisclaimer || "",
    });
    state.svg = svg;
    host.append(svg, legend());

    const note = document.createElement("p");
    note.className = "muted plano2d-note";
    note.textContent =
      "El origen de cada pared recorre el perímetro desde la esquina suroeste: sur hacia el este, este hacia el norte, norte hacia el oeste y oeste hacia el sur.";
    host.append(note);

    if (typeof options.onReady === "function") options.onReady(state);
  }

  document.addEventListener(PLAN_UPDATE, (event) => {
    const detail = event.detail || {};
    if (!detail.plan || !detail.metrics) return;
    state.payload = detail;
    render();
  });

  document.addEventListener(PLAN_CLEAR, () => {
    state.payload = null;
    state.svg = null;
    render();
  });

  render();
  return {
    getSvg: () => state.svg,
    getPayload: () => state.payload,
  };
}

export { PLAN_UPDATE, PLAN_CLEAR };
