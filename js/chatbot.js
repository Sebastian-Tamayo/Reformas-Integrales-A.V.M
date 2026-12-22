import { computeMetrics, listWalls, validateGeometry } from "./geometry-validator.js";
import { MAX_PAYLOAD_BYTES, compressPhotosToWebp, formatBytes } from "./photo-compressor.js";
import { PLAN_CLEAR, PLAN_UPDATE } from "./plano2d-svg.js";
import { DOSSIER_WHATSAPP_E164, mountDossierExport } from "./export-dossier.js";
import { readStorageJson, removeStorageKey, sanitizePlainText, writeStorageJson } from "./security.js";

const STEPS = ["room", "plan", "validate", "photos", "dossier"];
const STORAGE_KEY = "riavm-expediente-v1";
const PHOTO_RESTORE_MSG =
  "Las fotos no se conservan al recargar la página. Vuelve a adjuntar las fotos de la estancia para continuar.";
const ROOM_OPTIONS = [
  { id: "cocina", label: "Cocina" },
  { id: "bano", label: "Baño" },
  { id: "salon", label: "Salón" },
  { id: "dormitorio", label: "Dormitorio" },
  { id: "local", label: "Local" },
  { id: "otra", label: "Otra estancia" },
];
const SHAPE_OPTIONS = [
  { id: "rectangular", label: "Rectangular" },
  { id: "square", label: "Cuadrada" },
  { id: "l", label: "En L" },
];

function notifyPlan(state, options) {
  if (!state.validation || !state.validation.ok || !state.validation.metrics) {
    document.dispatchEvent(new CustomEvent(PLAN_CLEAR));
    return;
  }
  document.dispatchEvent(
    new CustomEvent(PLAN_UPDATE, {
      detail: {
        room: roomLabel(state),
        plan: currentPlan(state),
        metrics: state.validation.metrics,
        legalDisclaimer: options.legalDisclaimer || "",
      },
    }),
  );
}

function emptyOpening(kind) {
  if (kind === "door") {
    return { wallId: "south", widthM: "0.80", heightM: "2.03", offsetM: "0.20" };
  }
  if (kind === "window") {
    return { wallId: "north", widthM: "1.20", heightM: "1.10", offsetM: "0.40", sillM: "0.90" };
  }
  return { wallId: "east", offsetM: "0.30", heightM: "0.30" };
}

function createState() {
  return {
    step: "room",
    roomId: "",
    roomCustom: "",
    shape: "",
    lengthM: "",
    widthM: "",
    heightM: "2.50",
    cutLengthM: "",
    cutWidthM: "",
    doors: [emptyOpening("door")],
    windows: [],
    outlets: [],
    validation: null,
    photos: [],
    photoCount: 0,
    photosNeedReattach: false,
    photoError: "",
    compressing: false,
    scopeWanted: false,
    removeItems: [],
    installItems: [],
    removeOther: "",
    installOther: "",
    scopeError: "",
    clientDetails: "",
    dossier: null,
  };
}

const SCOPE_CATALOG = {
  bano: {
    remove: ["Bañera", "Bidé", "Azulejos antiguos", "Mueble lavabo viejo", "Suelo actual"],
    install: [
      "Plato de ducha a ras y mampara",
      "Porcelánico gran formato",
      "Mueble suspendido madera",
      "Microcemento",
      "Grifería negra / empotrada",
    ],
  },
  cocina: {
    remove: ["Muebles antiguos", "Azulejo pared", "Encimera actual", "Suelo antiguo", "Falso techo"],
    install: [
      "Mobiliario blanco / madera",
      "Encimera piedra clara",
      "Suelo porcelánico continuo",
      "Iluminación LED bajo mueble",
      "Paredes lisas",
    ],
  },
  resto: {
    remove: [
      "Gotelé",
      "Suelo antiguo",
      "Carpintería / puertas viejas",
      "Tabique divisorio",
      "Iluminación antigua",
    ],
    install: [
      "Paredes lisas blanco cálido",
      "Suelo laminado roble / vinílico",
      "Puertas lacadas blancas",
      "Microcemento",
      "Focos LED empotrados",
    ],
  },
};

function scopeCatalog(state) {
  if (state.roomId === "bano") return SCOPE_CATALOG.bano;
  if (state.roomId === "cocina") return SCOPE_CATALOG.cocina;
  return SCOPE_CATALOG.resto;
}

function collectScopeItems(selected, other) {
  const items = Array.isArray(selected) ? selected.filter((item) => String(item).trim()) : [];
  const extra = String(other || "").trim();
  if (extra) items.push(extra);
  return items;
}

function clearScope(state) {
  state.scopeWanted = false;
  state.removeItems = [];
  state.installItems = [];
  state.removeOther = "";
  state.installOther = "";
  state.scopeError = "";
}

function toggleScopeItem(list, label) {
  const index = list.indexOf(label);
  if (index >= 0) list.splice(index, 1);
  else list.push(label);
}

function roomLabel(state) {
  if (state.roomId === "otra") return state.roomCustom.trim();
  const match = ROOM_OPTIONS.find((item) => item.id === state.roomId);
  return match ? match.label : "";
}

function currentPlan(state) {
  return {
    shape: state.shape,
    lengthM: state.lengthM,
    widthM: state.shape === "square" ? state.lengthM : state.widthM,
    heightM: state.heightM,
    cutLengthM: state.cutLengthM,
    cutWidthM: state.cutWidthM,
    doors: state.doors,
    windows: state.windows,
    outlets: state.outlets,
  };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function field(labelText, input) {
  const wrap = el("label", "chatbot-field");
  wrap.append(el("span", "chatbot-field__label", labelText), input);
  return wrap;
}

function numberInput(value, onInput, onCommit) {
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.autocomplete = "off";
  input.value = value;
  input.addEventListener("input", () => onInput(input.value));
  if (onCommit) input.addEventListener("change", onCommit);
  return input;
}

function selectInput(options, value, onChange) {
  const select = document.createElement("select");
  options.forEach((option) => {
    const node = document.createElement("option");
    node.value = option.id;
    node.textContent = option.label;
    select.append(node);
  });
  select.value = value;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function button(label, className, onClick) {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function revokePhotos(photos) {
  photos.forEach((photo) => {
    if (photo.url) URL.revokeObjectURL(photo.url);
  });
}

function asString(value, fallback = "", maxLen = 800) {
  return typeof value === "string" ? sanitizePlainText(value, maxLen) : fallback;
}

function asStringList(value) {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === "string").map((item) => sanitizePlainText(item, 120))
    : [];
}

function asOpenings(value, kind) {
  if (!Array.isArray(value)) return kind === "door" ? [emptyOpening("door")] : [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const opening = emptyOpening(kind);
      Object.keys(opening).forEach((key) => {
        if (typeof item[key] === "string") opening[key] = sanitizePlainText(item[key], 12);
      });
      return opening;
    });
}

function persistableDossier(dossier) {
  if (!dossier || typeof dossier !== "object") return null;
  const photos = Array.isArray(dossier.photos)
    ? dossier.photos.map((photo) => ({
        name: asString(photo && photo.name),
        bytes: Number(photo && photo.bytes) || 0,
        type: "image/webp",
        width: Number(photo && photo.width) || 0,
        height: Number(photo && photo.height) || 0,
      }))
    : [];
  return {
    room: asString(dossier.room),
    plan: dossier.plan && typeof dossier.plan === "object" ? dossier.plan : {},
    metrics: dossier.metrics && typeof dossier.metrics === "object" ? dossier.metrics : null,
    photos,
    photoBytes: Number(dossier.photoBytes) || 0,
    photoCount: Number(dossier.photoCount) || photos.length,
    scopeWanted: Boolean(dossier.scopeWanted),
    removeItems: asStringList(dossier.removeItems),
    installItems: asStringList(dossier.installItems),
    clientDetails: asString(dossier.clientDetails),
    whatsapp: { status: "pending" },
    createdAt: asString(dossier.createdAt),
  };
}

function persistState(state) {
  try {
    const payload = {
      step: STEPS.includes(state.step) ? state.step : "room",
      roomId: asString(state.roomId),
      roomCustom: asString(state.roomCustom, "", 40),
      shape: asString(state.shape),
      lengthM: asString(state.lengthM),
      widthM: asString(state.widthM),
      heightM: asString(state.heightM, "2.50"),
      cutLengthM: asString(state.cutLengthM),
      cutWidthM: asString(state.cutWidthM),
      doors: state.doors,
      windows: state.windows,
      outlets: state.outlets,
      photoCount: Number(state.photoCount) || state.photos.length || 0,
      photosNeedReattach: Boolean(state.photosNeedReattach),
      scopeWanted: Boolean(state.scopeWanted),
      removeItems: asStringList(state.removeItems),
      installItems: asStringList(state.installItems),
      removeOther: asString(state.removeOther, "", 120),
      installOther: asString(state.installOther, "", 120),
      clientDetails: asString(state.clientDetails, "", 800),
      dossier: persistableDossier(state.dossier),
    };
    writeStorageJson(localStorage, STORAGE_KEY, payload);
  } catch {
    /* quota or private mode: keep the in-memory expediente */
  }
}

function clearPersistedState() {
  removeStorageKey(localStorage, STORAGE_KEY);
}

function restoreState() {
  const state = createState();
  try {
    const saved = readStorageJson(localStorage, STORAGE_KEY, null);
    if (!saved || typeof saved !== "object") return state;

    const roomIds = new Set(ROOM_OPTIONS.map((item) => item.id));
    const shapes = new Set(SHAPE_OPTIONS.map((item) => item.id));
    state.roomId = roomIds.has(saved.roomId) ? saved.roomId : "";
    state.roomCustom = asString(saved.roomCustom, "", 40);
    state.shape = shapes.has(saved.shape) ? saved.shape : "";
    state.lengthM = asString(saved.lengthM);
    state.widthM = asString(saved.widthM);
    state.heightM = asString(saved.heightM, "2.50");
    state.cutLengthM = asString(saved.cutLengthM);
    state.cutWidthM = asString(saved.cutWidthM);
    state.doors = asOpenings(saved.doors, "door");
    if (state.doors.length === 0) state.doors = [emptyOpening("door")];
    state.windows = asOpenings(saved.windows, "window");
    state.outlets = asOpenings(saved.outlets, "outlet");
    state.scopeWanted = Boolean(saved.scopeWanted);
    state.removeItems = asStringList(saved.removeItems);
    state.installItems = asStringList(saved.installItems);
    state.removeOther = asString(saved.removeOther, "", 120);
    state.installOther = asString(saved.installOther, "", 120);
    state.clientDetails = asString(saved.clientDetails, "", 800);
    state.photoCount = Number(saved.photoCount) > 0 ? Number(saved.photoCount) : 0;
    state.photos = [];
    state.photosNeedReattach = state.photoCount > 0 || Boolean(saved.photosNeedReattach);

    const savedStep = STEPS.includes(saved.step) ? saved.step : "room";
    state.step = savedStep;

    if (!state.roomId || (state.roomId === "otra" && !state.roomCustom.trim())) {
      state.step = "room";
      return state;
    }
    if (state.step !== "room" && !state.shape) {
      state.step = "plan";
      return state;
    }

    if (state.step === "validate" || state.step === "photos" || state.step === "dossier") {
      state.validation = validateGeometry(currentPlan(state));
      if (!state.validation.ok) {
        state.step = "validate";
        state.dossier = null;
        return state;
      }
    }

    if (state.photosNeedReattach && (state.step === "photos" || state.step === "dossier")) {
      state.step = "photos";
      state.dossier = null;
      if (state.scopeWanted) {
        state.scopeError = "Para la vista orientativa hace falta al menos 1 foto.";
      }
      return state;
    }

    if (state.step === "dossier") {
      const restored = persistableDossier(saved.dossier);
      state.dossier =
        restored && restored.metrics && restored.plan && restored.plan.shape
          ? restored
          : buildDossier(state);
    }
  } catch {
    return createState();
  }
  return state;
}

const WALLS_BY_SHAPE = {
  rectangular: [
    { id: "south", label: "Pared sur" },
    { id: "east", label: "Pared este" },
    { id: "north", label: "Pared norte" },
    { id: "west", label: "Pared oeste" },
  ],
  square: [
    { id: "south", label: "Pared sur" },
    { id: "east", label: "Pared este" },
    { id: "north", label: "Pared norte" },
    { id: "west", label: "Pared oeste" },
  ],
  l: [
    { id: "south", label: "Pared sur" },
    { id: "east", label: "Pared este" },
    { id: "innerH", label: "Rincón horizontal" },
    { id: "innerV", label: "Rincón vertical" },
    { id: "north", label: "Pared norte" },
    { id: "west", label: "Pared oeste" },
  ],
};

function wallOptions(state) {
  const measured = new Map(listWalls(currentPlan(state)).map((wall) => [wall.id, wall.lengthM]));
  return (WALLS_BY_SHAPE[state.shape] || []).map((wall) => {
    const lengthM = measured.get(wall.id);
    return {
      id: wall.id,
      label: Number.isFinite(lengthM) ? `${wall.label} (${lengthM.toFixed(2)} m)` : wall.label,
    };
  });
}

function refreshOpeningWalls(panel, state) {
  const walls = wallOptions(state);
  const options = walls.length ? walls : [{ id: "", label: "Indica primero las cotas" }];
  panel.querySelectorAll(".chatbot-opening select").forEach((select) => {
    const current = select.value;
    select.replaceChildren();
    options.forEach((option) => {
      const node = document.createElement("option");
      node.value = option.id;
      node.textContent = option.label;
      select.append(node);
    });
    if (options.some((option) => option.id === current)) select.value = current;
  });
  persistState(state);
}

function renderLog(root, state, options = {}) {
  const log = root.querySelector("[data-chatbot-log]");
  log.replaceChildren();
  const canWhatsapp = Boolean(
    typeof DOSSIER_WHATSAPP_E164 === "string" &&
      DOSSIER_WHATSAPP_E164.replace(/\D/g, "").length >= 8,
  );

  const messages = {
    room: "Vamos a preparar un expediente técnico preliminar. ¿Qué estancia quieres reformar?",
    plan: `Estancia: ${roomLabel(state)}. Indica la forma de la planta, las cotas, las puertas, las ventanas y las tomas.`,
    validate:
      state.validation && state.validation.ok
        ? "Las cotas y los huecos encajan con el perímetro."
        : "Revisa las cotas y los huecos antes de continuar.",
    photos:
      "Puedes adjuntar fotos de la estancia. Se comprimen a .webp y el conjunto debe quedar por debajo de 1,5 MB.",
    dossier: canWhatsapp
      ? "El expediente y el plano 2D quedan preparados. Puedes enviarlos por WhatsApp."
      : "El expediente queda preparado en este dispositivo. El envío por WhatsApp está pendiente.",
  };

  log.append(el("p", "chatbot-bubble", messages[state.step] || messages.room));
}

function renderProgress(root, state) {
  const progress = root.querySelector("[data-chatbot-progress]");
  const labels = {
    room: "1. Estancia",
    plan: "2. Planta y cotas",
    validate: "3. Validación",
    photos: "4. Fotos",
    dossier: "Expediente",
  };
  progress.textContent = labels[state.step] || "";
}

function renderRoom(panel, state, rerender) {
  const grid = el("div", "chatbot-choice-grid");
  ROOM_OPTIONS.forEach((option) => {
    const choice = button(option.label, "chatbot-choice", () => {
      if (state.roomId !== option.id) {
        state.removeItems = [];
        state.installItems = [];
      }
      state.roomId = option.id;
      rerender();
    });
    if (state.roomId === option.id) choice.classList.add("is-selected");
    grid.append(choice);
  });
  panel.append(grid);

  if (state.roomId === "otra") {
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 40;
    input.value = state.roomCustom;
    input.placeholder = "Nombre de la estancia";
    input.addEventListener("input", () => {
      state.roomCustom = input.value;
      const next = panel.querySelector("[data-chatbot-next]");
      if (next) next.disabled = !state.roomCustom.trim();
    });
    panel.append(field("Nombre de la estancia", input));
  }

  const next = button("Continuar", "btn btn--accent", () => {
    if (!state.roomId) return;
    if (state.roomId === "otra" && !state.roomCustom.trim()) return;
    state.step = "plan";
    rerender();
  });
  next.disabled = !state.roomId || (state.roomId === "otra" && !state.roomCustom.trim());
  next.dataset.chatbotNext = "";
  panel.append(next);
}

function renderOpeningList(panel, state, kind, rerender) {
  const titles = { door: "Puertas", window: "Ventanas", outlet: "Tomas" };
  const items = kind === "door" ? state.doors : kind === "window" ? state.windows : state.outlets;
  const walls = wallOptions(state);
  const block = el("div", "chatbot-openings");
  const head = el("div", "chatbot-openings__head");
  head.append(el("h3", "", titles[kind]));
  head.append(
    button("Añadir", "btn btn--ghost chatbot-mini", () => {
      items.push(emptyOpening(kind));
      rerender();
    }),
  );
  block.append(head);

  if (items.length === 0) {
    block.append(el("p", "muted", kind === "door" ? "Añade al menos una puerta." : "Ninguna por ahora."));
  }

  items.forEach((item, index) => {
    const card = el("div", "chatbot-opening");
    const wallSelect = selectInput(
      walls.length ? walls : [{ id: "", label: "Indica primero las cotas" }],
      item.wallId,
      (value) => {
        item.wallId = value;
      },
    );
    card.append(field("Pared", wallSelect));

    if (kind !== "outlet") {
      card.append(
        field(
          "Ancho (m)",
          numberInput(item.widthM, (value) => {
            item.widthM = value;
          }),
        ),
        field(
          "Alto (m)",
          numberInput(item.heightM, (value) => {
            item.heightM = value;
          }),
        ),
      );
    }

    card.append(
      field(
        "Desde el inicio (m)",
        numberInput(item.offsetM, (value) => {
          item.offsetM = value;
        }),
      ),
    );

    if (kind === "window") {
      card.append(
        field(
          "Alféizar (m)",
          numberInput(item.sillM, (value) => {
            item.sillM = value;
          }),
        ),
      );
    }

    if (kind === "outlet") {
      card.append(
        field(
          "Altura (m)",
          numberInput(item.heightM, (value) => {
            item.heightM = value;
          }),
        ),
      );
    }

    card.append(
      button("Quitar", "btn btn--ghost chatbot-mini", () => {
        items.splice(index, 1);
        rerender();
      }),
    );
    block.append(card);
  });

  panel.append(block);
}

function renderPlan(panel, state, rerender) {
  const shapes = el("div", "chatbot-choice-grid");
  SHAPE_OPTIONS.forEach((option) => {
    const choice = button(option.label, "chatbot-choice", () => {
      state.shape = option.id;
      if (option.id === "square") state.widthM = state.lengthM;
      rerender();
    });
    if (state.shape === option.id) choice.classList.add("is-selected");
    shapes.append(choice);
  });
  panel.append(shapes);

  if (!state.shape) return;

  const dims = el("div", "chatbot-dims");
  const commitDims = () => refreshOpeningWalls(panel, state);
  dims.append(
    field(
      state.shape === "square" ? "Lado (m)" : "Largo (m)",
      numberInput(
        state.lengthM,
        (value) => {
          state.lengthM = value;
          if (state.shape === "square") state.widthM = value;
        },
        commitDims,
      ),
    ),
  );
  if (state.shape !== "square") {
    dims.append(
      field(
        "Ancho (m)",
        numberInput(
          state.widthM,
          (value) => {
            state.widthM = value;
          },
          commitDims,
        ),
      ),
    );
  }
  dims.append(
    field(
      "Altura (m)",
      numberInput(
        state.heightM,
        (value) => {
          state.heightM = value;
        },
        commitDims,
      ),
    ),
  );
  if (state.shape === "l") {
    dims.append(
      field(
        "Recorte de largo (m)",
        numberInput(
          state.cutLengthM,
          (value) => {
            state.cutLengthM = value;
          },
          commitDims,
        ),
      ),
      field(
        "Recorte de ancho (m)",
        numberInput(
          state.cutWidthM,
          (value) => {
            state.cutWidthM = value;
          },
          commitDims,
        ),
      ),
    );
    panel.append(
      el(
        "p",
        "muted",
        "La L se mide sobre el rectángulo exterior. El recorte queda en la esquina noreste.",
      ),
    );
  }
  panel.append(dims);

  renderOpeningList(panel, state, "door", rerender);
  renderOpeningList(panel, state, "window", rerender);
  renderOpeningList(panel, state, "outlet", rerender);

  const actions = el("div", "chatbot-actions");
  actions.append(
    button("Atrás", "btn btn--ghost", () => {
      state.step = "room";
      rerender();
    }),
    button("Validar cotas", "btn btn--accent", () => {
      state.validation = validateGeometry(currentPlan(state));
      state.step = "validate";
      rerender();
    }),
  );
  panel.append(actions);
}

function renderValidate(panel, state, rerender) {
  const result = state.validation || validateGeometry(currentPlan(state));
  state.validation = result;
  const metrics = result.metrics || computeMetrics(currentPlan(state));

  if (metrics && Number.isFinite(metrics.perimeterM)) {
    const summary = el("ul", "chatbot-metrics");
    summary.append(
      el("li", "", `Perímetro: ${metrics.perimeterM.toFixed(2)} m`),
      el("li", "", `Superficie: ${metrics.areaM2.toFixed(2)} m²`),
      el("li", "", `Altura: ${metrics.heightM.toFixed(2)} m`),
    );
    panel.append(summary);
  }

  if (!result.ok) {
    const list = el("ul", "chatbot-errors");
    list.setAttribute("aria-live", "assertive");
    result.errors.forEach((error) => list.append(el("li", "", error)));
    panel.append(list);
  } else {
    panel.append(el("p", "chatbot-ok", "Perímetro y huecos validados. Puedes adjuntar fotos de la estancia."));
  }

  const actions = el("div", "chatbot-actions");
  actions.append(
    button("Corregir datos", "btn btn--ghost", () => {
      state.step = "plan";
      rerender();
    }),
  );
  const next = button("Continuar con fotos", "btn btn--accent", () => {
    if (!state.validation.ok) return;
    state.step = "photos";
    rerender();
  });
  next.disabled = !result.ok;
  actions.append(next);
  panel.append(actions);
}

function renderPhotos(panel, state, rerender) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.addEventListener("change", async () => {
    if (!input.files || input.files.length === 0) return;
    state.compressing = true;
    state.photoError = "";
    rerender();
    try {
      const result = await compressPhotosToWebp(input.files, { maxTotalBytes: MAX_PAYLOAD_BYTES });
      revokePhotos(state.photos);
      if (!result.ok) {
        state.photos = [];
        state.photoCount = 0;
        state.photoError = result.error;
      } else {
        state.photos = result.photos.map((photo) => ({
          ...photo,
          url: URL.createObjectURL(photo.blob),
        }));
        state.photoCount = state.photos.length;
        state.photosNeedReattach = false;
        if (state.scopeWanted && state.photoCount > 0 && state.scopeError.includes("foto")) {
          state.scopeError = "";
        }
      }
    } catch (error) {
      state.photoError = error.message || "No se pudieron comprimir las fotos.";
    } finally {
      state.compressing = false;
      rerender();
    }
  });
  panel.append(field("Fotos de la estancia", input));
  panel.append(
    el(
      "p",
      "muted",
      "Las fotos se quedan en este navegador. No se suben a ningún servidor de esta web.",
    ),
  );

  if (state.compressing) {
    panel.append(el("p", "muted", "Comprimiendo fotos a .webp…"));
  }
  if (state.photosNeedReattach && state.photos.length === 0) {
    const restoreNote = el("p", "chatbot-errors", PHOTO_RESTORE_MSG);
    restoreNote.setAttribute("aria-live", "assertive");
    panel.append(restoreNote);
  } else if (state.photoError) {
    const photoError = el("p", "chatbot-errors", state.photoError);
    photoError.setAttribute("aria-live", "assertive");
    panel.append(photoError);
  }

  if (state.photos.length > 0) {
    const total = state.photos.reduce((sum, photo) => sum + photo.bytes, 0);
    panel.append(el("p", "chatbot-ok", `Total comprimido: ${formatBytes(total)} de 1,50 MB.`));
    const gallery = el("div", "chatbot-photos");
    state.photos.forEach((photo) => {
      const figure = el("figure", "chatbot-photo");
      const img = document.createElement("img");
      img.src = photo.url;
      img.alt = photo.name;
      img.loading = "lazy";
      img.decoding = "async";
      figure.append(img, el("figcaption", "", `${photo.name} · ${formatBytes(photo.bytes)}`));
      gallery.append(figure);
    });
    panel.append(gallery);
  }

  renderScope(panel, state, rerender);
  panel.append(clientDetailsField(state));

  const actions = el("div", "chatbot-actions");
  actions.append(
    button("Atrás", "btn btn--ghost", () => {
      state.step = "validate";
      rerender();
    }),
  );
  const needsPhoto = state.scopeWanted && state.photos.length < 1;
  const nextLabel = state.scopeWanted
    ? needsPhoto
      ? "Adjunta al menos 1 foto"
      : "Cerrar expediente"
    : state.photos.length
      ? "Cerrar expediente"
      : "Continuar sin fotos";
  const next = button(nextLabel, "btn btn--accent", () => {
    if (state.compressing || state.photoError) return;
    const total = state.photos.reduce((sum, photo) => sum + photo.bytes, 0);
    if (total >= MAX_PAYLOAD_BYTES) return;
    state.photoCount = state.photos.length;
    state.photosNeedReattach = false;
    if (state.scopeWanted) {
      if (state.photoCount < 1) {
        state.scopeError = "Para la vista orientativa hace falta al menos 1 foto.";
        rerender();
        return;
      }
      const removeItems = collectScopeItems(state.removeItems, state.removeOther);
      const installItems = collectScopeItems(state.installItems, state.installOther);
      if (removeItems.length === 0 || installItems.length === 0) {
        state.scopeError = "Indica al menos un elemento a quitar y uno a poner.";
        rerender();
        return;
      }
    } else {
      clearScope(state);
    }
    state.scopeError = "";
    state.dossier = buildDossier(state);
    state.step = "dossier";
    rerender();
  });
  next.disabled = state.compressing || Boolean(state.photoError) || needsPhoto;
  actions.append(next);
  panel.append(actions);
}

function renderScope(panel, state, rerender) {
  const wrap = el("div", "scope-toggle");
  wrap.append(
    el(
      "p",
      "scope-toggle__question",
      "¿Quieres recibir por WhatsApp una imagen orientativa de cómo quedaría la reforma sobre tu foto?",
    ),
  );
  const choices = el("div", "scope-toggle__choices");
  const noBtn = button("No, solo plano 2D y medidas", "scope-toggle__option", () => {
    clearScope(state);
    rerender();
  });
  const yesBtn = button("Sí, indicar qué quitar y qué poner", "scope-toggle__option", () => {
    state.scopeWanted = true;
    state.scopeError =
      state.photos.length < 1 ? "Para la vista orientativa hace falta al menos 1 foto." : "";
    rerender();
  });
  noBtn.setAttribute("aria-pressed", state.scopeWanted ? "false" : "true");
  yesBtn.setAttribute("aria-pressed", state.scopeWanted ? "true" : "false");
  if (!state.scopeWanted) noBtn.classList.add("is-selected");
  else yesBtn.classList.add("is-selected");
  choices.append(noBtn, yesBtn);
  wrap.append(choices);
  panel.append(wrap);

  if (!state.scopeWanted) return;

  if (state.scopeError) {
    const scopeError = el("p", "chatbot-errors", state.scopeError);
    scopeError.setAttribute("aria-live", "assertive");
    panel.append(scopeError);
  }

  const catalog = scopeCatalog(state);
  panel.append(renderScopeGroup("1. ¿Qué quieres quitar o demoler?", catalog.remove, state.removeItems, rerender));
  panel.append(
    scopeOtherField("Otros elementos a quitar", state.removeOther, (value) => {
      state.removeOther = value;
    }),
  );
  panel.append(
    renderScopeGroup("2. ¿Qué quieres poner en su lugar?", catalog.install, state.installItems, rerender),
  );
  panel.append(
    scopeOtherField("Otros acabados a instalar", state.installOther, (value) => {
      state.installOther = value;
    }),
  );
}

function renderScopeGroup(title, labels, selected, rerender) {
  const group = el("div", "scope-group");
  group.append(el("h3", "scope-group__title", title));
  const chips = el("div", "scope-group__chips");
  labels.forEach((label) => {
    const chip = button(label, "scope-chip", () => {
      toggleScopeItem(selected, label);
      rerender();
    });
    const active = selected.includes(label);
    chip.setAttribute("aria-pressed", active ? "true" : "false");
    if (active) chip.classList.add("is-active");
    chips.append(chip);
  });
  group.append(chips);
  return group;
}

function scopeOtherField(labelText, value, onInput) {
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 120;
  input.value = value;
  input.autocomplete = "off";
  input.addEventListener("input", () => onInput(input.value));
  return field(labelText, input);
}

function clientDetailsField(state) {
  const input = document.createElement("textarea");
  input.rows = 4;
  input.maxLength = 800;
  input.value = state.clientDetails;
  input.autocomplete = "off";
  input.spellcheck = true;
  input.placeholder = "Cajones, acabados o lo que quieras contarnos";
  input.setAttribute("aria-required", "false");
  input.addEventListener("input", () => {
    state.clientDetails = input.value;
  });
  const wrap = field("Especifica tus detalles", input);
  const note = el("span", "chatbot-field__hint", "Opcional.");
  wrap.append(note);
  return wrap;
}

function buildDossier(state) {
  const plan = currentPlan(state);
  const validation = validateGeometry(plan);
  return {
    room: roomLabel(state),
    plan: {
      shape: plan.shape,
      lengthM: Number(String(plan.lengthM).replace(",", ".")),
      widthM: Number(String(plan.widthM).replace(",", ".")),
      heightM: Number(String(plan.heightM).replace(",", ".")),
      cutLengthM: plan.shape === "l" ? Number(String(plan.cutLengthM).replace(",", ".")) : null,
      cutWidthM: plan.shape === "l" ? Number(String(plan.cutWidthM).replace(",", ".")) : null,
      doors: plan.doors,
      windows: plan.windows,
      outlets: plan.outlets,
    },
    metrics: validation.metrics,
    photos: state.photos.map((photo) => ({
      name: photo.name,
      bytes: photo.bytes,
      type: "image/webp",
      width: photo.width,
      height: photo.height,
    })),
    photoBytes: state.photos.reduce((sum, photo) => sum + photo.bytes, 0),
    photoCount: state.photoCount || state.photos.length,
    scopeWanted: Boolean(state.scopeWanted),
    removeItems: state.scopeWanted ? collectScopeItems(state.removeItems, state.removeOther) : [],
    installItems: state.scopeWanted ? collectScopeItems(state.installItems, state.installOther) : [],
    clientDetails: sanitizePlainText(state.clientDetails, 800).trim(),
    whatsapp: { status: "pending" },
    createdAt: new Date().toISOString(),
  };
}

function renderDossier(panel, state, options, rerender) {
  const dossier = state.dossier;
  panel.append(el("p", "chatbot-ok", "Expediente preliminar preparado en este dispositivo."));

  const list = el("ul", "chatbot-metrics");
  list.append(
    el("li", "", `Estancia: ${dossier.room}`),
    el("li", "", `Planta: ${SHAPE_OPTIONS.find((item) => item.id === dossier.plan.shape).label}`),
    el("li", "", `Perímetro: ${dossier.metrics.perimeterM.toFixed(2)} m`),
    el("li", "", `Superficie: ${dossier.metrics.areaM2.toFixed(2)} m²`),
    el("li", "", `Puertas: ${dossier.plan.doors.length}`),
    el("li", "", `Ventanas: ${dossier.plan.windows.length}`),
    el("li", "", `Tomas: ${dossier.plan.outlets.length}`),
    el("li", "", `Fotos validadas en la web: ${dossier.photoCount || 0} foto(s) del estado actual.`),
  );
  if (dossier.scopeWanted && dossier.removeItems.length && dossier.installItems.length) {
    list.append(
      el("li", "", `Quitar: ${dossier.removeItems.join(", ")}`),
      el("li", "", `Poner: ${dossier.installItems.join(", ")}`),
    );
  }
  if (dossier.clientDetails) {
    list.append(el("li", "", `Especifica tus detalles: ${dossier.clientDetails}`));
  }
  panel.append(list);

  if (options.legalDisclaimer) {
    panel.append(el("p", "muted", options.legalDisclaimer));
  }

  mountDossierExport(panel, {
    dossier,
    legalDisclaimer: options.legalDisclaimer || "",
    getPlanSvgMarkup: options.getPlanSvgMarkup,
  });

  panel.append(
    button("Empezar de nuevo", "btn btn--ghost", () => {
      revokePhotos(state.photos);
      Object.assign(state, createState());
      clearPersistedState();
      document.dispatchEvent(new CustomEvent(PLAN_CLEAR));
      rerender();
    }),
  );
}

export function mountChatbot(options = {}) {
  const host = document.querySelector("[data-chatbot-root], [data-chatbot]");
  if (!host) return;

  const root = host.matches("[data-chatbot-root]") ? host : host.querySelector("[data-chatbot-root]") || host;
  const state = restoreState();

  function rerender() {
    persistState(state);
    root.replaceChildren();
    root.classList.add("chatbot");

    const progress = el("p", "chatbot-progress");
    progress.dataset.chatbotProgress = "";
    progress.setAttribute("aria-live", "polite");
    const log = el("div", "chatbot-log");
    log.dataset.chatbotLog = "";
    log.setAttribute("aria-live", "polite");
    const panel = el("div", "chatbot-panel");
    panel.setAttribute("aria-live", "polite");

    root.append(progress, log, panel);
    renderProgress(root, state);
    renderLog(root, state, options);

    if (state.step === "room") renderRoom(panel, state, rerender);
    if (state.step === "plan") renderPlan(panel, state, rerender);
    if (state.step === "validate") renderValidate(panel, state, rerender);
    if (state.step === "photos") renderPhotos(panel, state, rerender);
    if (state.step === "dossier") renderDossier(panel, state, options, rerender);

    if (state.step === "validate" || state.step === "photos" || state.step === "dossier") {
      notifyPlan(state, options);
    } else {
      document.dispatchEvent(new CustomEvent(PLAN_CLEAR));
    }
  }

  const saveNow = () => persistState(state);
  root.addEventListener("input", saveNow);
  root.addEventListener("change", saveNow);
  window.addEventListener("pagehide", saveNow);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveNow();
  });

  rerender();

  if (state.roomId || state.step !== "room") {
    const restored = el("p", "muted", "Se restauró el expediente guardado en este navegador.");
    restored.setAttribute("aria-live", "polite");
    root.prepend(restored);
  }
}

export { STEPS, restoreState };
