import { computeMetrics, listWalls, validateGeometry } from "./geometry-validator.js";
import { MAX_PAYLOAD_BYTES, compressPhotosToWebp, formatBytes } from "./photo-compressor.js";

const PENDING_MARK = "[PENDIENTE";
const STEPS = ["room", "plan", "validate", "photos", "dossier"];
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

function isPending(value) {
  return typeof value !== "string" || value.trim() === "" || value.includes(PENDING_MARK);
}

function whatsappDigits(value) {
  if (isPending(value)) return "";
  const digits = value.replace(/\D/g, "");
  return digits.length >= 8 ? digits : "";
}

function dossierWhatsappText(dossier) {
  const shape = SHAPE_OPTIONS.find((item) => item.id === dossier.plan.shape);
  const lines = [
    "Expediente técnico preliminar — Reformas Integrales A.V.M",
    `Estancia: ${dossier.room}`,
    `Planta: ${shape ? shape.label : dossier.plan.shape}`,
    `Perímetro: ${dossier.metrics.perimeterM.toFixed(2)} m`,
    `Superficie: ${dossier.metrics.areaM2.toFixed(2)} m²`,
    `Altura: ${dossier.metrics.heightM.toFixed(2)} m`,
    `Puertas: ${dossier.plan.doors.length}`,
    `Ventanas: ${dossier.plan.windows.length}`,
    `Tomas: ${dossier.plan.outlets.length}`,
    `Fotos .webp: ${dossier.photos.length}`,
  ];
  return lines.join("\n");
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
    photoError: "",
    compressing: false,
    dossier: null,
  };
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

function renderLog(root, state, options = {}) {
  const log = root.querySelector("[data-chatbot-log]");
  log.replaceChildren();
  const canWhatsapp = Boolean(whatsappDigits(options.whatsappE164));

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
      ? "El expediente queda preparado en este dispositivo. Puedes enviarlo por WhatsApp."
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
  head.append(el("h4", "", titles[kind]));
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
  dims.append(
    field(
      state.shape === "square" ? "Lado (m)" : "Largo (m)",
      numberInput(
        state.lengthM,
        (value) => {
          state.lengthM = value;
          if (state.shape === "square") state.widthM = value;
        },
        rerender,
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
          rerender,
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
        rerender,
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
          rerender,
        ),
      ),
      field(
        "Recorte de ancho (m)",
        numberInput(
          state.cutWidthM,
          (value) => {
            state.cutWidthM = value;
          },
          rerender,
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
        state.photoError = result.error;
      } else {
        state.photos = result.photos.map((photo) => ({
          ...photo,
          url: URL.createObjectURL(photo.blob),
        }));
      }
    } catch (error) {
      state.photoError = error.message || "No se pudieron comprimir las fotos.";
    } finally {
      state.compressing = false;
      rerender();
    }
  });
  panel.append(field("Fotos de la estancia", input));

  if (state.compressing) {
    panel.append(el("p", "muted", "Comprimiendo fotos a .webp…"));
  }
  if (state.photoError) {
    panel.append(el("p", "chatbot-errors", state.photoError));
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

  const actions = el("div", "chatbot-actions");
  actions.append(
    button("Atrás", "btn btn--ghost", () => {
      state.step = "validate";
      rerender();
    }),
  );
  const next = button(state.photos.length ? "Cerrar expediente" : "Continuar sin fotos", "btn btn--accent", () => {
    if (state.compressing || state.photoError) return;
    const total = state.photos.reduce((sum, photo) => sum + photo.bytes, 0);
    if (total >= MAX_PAYLOAD_BYTES) return;
    state.dossier = buildDossier(state);
    state.step = "dossier";
    rerender();
  });
  next.disabled = state.compressing || Boolean(state.photoError);
  actions.append(next);
  panel.append(actions);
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
    el("li", "", `Fotos .webp: ${dossier.photos.length} · ${formatBytes(dossier.photoBytes)}`),
  );
  panel.append(list);

  if (options.legalDisclaimer) {
    panel.append(el("p", "muted", options.legalDisclaimer));
  }

  const digits = whatsappDigits(options.whatsappE164);
  if (!digits) {
    const send = button("Envío por WhatsApp pendiente", "btn btn--accent", () => {});
    send.disabled = true;
    send.setAttribute("aria-disabled", "true");
    panel.append(send);
    panel.append(
      el(
        "p",
        "muted",
        "El número de WhatsApp aún no está publicado. El expediente queda guardado aquí, sin envío.",
      ),
    );
  } else {
    const href = `https://wa.me/${digits}?text=${encodeURIComponent(dossierWhatsappText(dossier))}`;
    const send = el("a", "btn btn--accent", "Enviar expediente por WhatsApp");
    send.href = href;
    send.target = "_blank";
    send.rel = "noopener noreferrer";
    panel.append(send);
    panel.append(
      el(
        "p",
        "muted",
        dossier.photos.length
          ? "WhatsApp abre con el resumen del expediente. Las fotos .webp quedan en este dispositivo para que las adjuntes en el chat."
          : "WhatsApp abre con el resumen del expediente.",
      ),
    );
  }

  panel.append(
    button("Empezar de nuevo", "btn btn--ghost", () => {
      revokePhotos(state.photos);
      Object.assign(state, createState());
      rerender();
    }),
  );
}

export function mountChatbot(options = {}) {
  const host = document.querySelector("[data-chatbot-root], [data-chatbot]");
  if (!host) return;

  const root = host.matches("[data-chatbot-root]") ? host : host.querySelector("[data-chatbot-root]") || host;
  const state = createState();

  function rerender() {
    root.replaceChildren();
    root.classList.add("chatbot");

    const progress = el("p", "chatbot-progress");
    progress.dataset.chatbotProgress = "";
    const log = el("div", "chatbot-log");
    log.dataset.chatbotLog = "";
    const panel = el("div", "chatbot-panel");

    root.append(progress, log, panel);
    renderProgress(root, state);
    renderLog(root, state, options);

    if (state.step === "room") renderRoom(panel, state, rerender);
    if (state.step === "plan") renderPlan(panel, state, rerender);
    if (state.step === "validate") renderValidate(panel, state, rerender);
    if (state.step === "photos") renderPhotos(panel, state, rerender);
    if (state.step === "dossier") renderDossier(panel, state, options, rerender);
  }

  rerender();
}

export { STEPS };
