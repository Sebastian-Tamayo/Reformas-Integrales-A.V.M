const PENDING_MARK = "[PENDIENTE";
const SEND_WINDOW_MS = 120000;
const SEND_STORAGE_KEY = "riavm-last-wa-send";

let dossierWhatsappDigits = "";

const SHAPE_LABELS = {
  rectangular: "Rectangular",
  square: "Cuadrada",
  l: "En L",
};

const WALL_LABELS = {
  south: "Pared sur",
  east: "Pared este",
  north: "Pared norte",
  west: "Pared oeste",
  innerH: "Rincón horizontal",
  innerV: "Rincón vertical",
};

function isPending(value) {
  return typeof value !== "string" || value.trim() === "" || value.includes(PENDING_MARK);
}

export function setDossierWhatsapp(e164) {
  dossierWhatsappDigits = "";
  if (isPending(e164)) return "";
  const digits = String(e164).replace(/\D/g, "");
  if (digits.length >= 8) dossierWhatsappDigits = digits;
  return dossierWhatsappDigits;
}

export function getDossierWhatsappDigits() {
  return dossierWhatsappDigits;
}

function formatMetric(value, unit) {
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(2)} ${unit}` : "—";
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : "—";
}

function wallLabel(wallId) {
  return WALL_LABELS[wallId] || wallId || "";
}

function formatCotas(plan) {
  if (plan.shape === "l") {
    return `lados ${formatNumber(plan.lengthM)} m × ${formatNumber(plan.widthM)} m, recorte ${formatNumber(plan.cutLengthM)} m × ${formatNumber(plan.cutWidthM)} m`;
  }
  return `${formatNumber(plan.lengthM)} x ${formatNumber(plan.widthM)} m`;
}

function appendOpenings(lines, title, items, withWidth) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return;
  lines.push(`${title}:`);
  list.forEach((item) => {
    const wall = wallLabel(item.wallId);
    if (withWidth) {
      const width = formatMetric(String(item.widthM || "").replace(",", "."), "m");
      lines.push(`- ${width}${wall ? ` · ${wall}` : ""}`);
      return;
    }
    lines.push(`- ${wall || "sin pared"}`);
  });
}

function listText(items) {
  return (Array.isArray(items) ? items : []).map((item) => String(item).trim()).filter(Boolean).join(", ");
}

export function buildDossierText(dossier, extras = {}) {
  const plan = dossier.plan || {};
  const metrics = dossier.metrics || {};
  const photos = Array.isArray(dossier.photos) ? dossier.photos : [];
  const photoCount = Number.isFinite(Number(dossier.photoCount))
    ? Number(dossier.photoCount)
    : photos.length;
  const removeItems = listText(dossier.removeItems);
  const installItems = listText(dossier.installItems);
  const clientDetails = String(dossier.clientDetails || "").trim();
  const room = dossier.room || "";

  const lines = [
    "Expediente técnico preliminar — Reformas Integrales A.V.M",
    `Estancia: ${room}`,
    `Planta: ${SHAPE_LABELS[plan.shape] || plan.shape || ""}`,
    `Cotas introducidas: ${formatCotas(plan)}`,
    `Altura: ${formatMetric(plan.heightM || metrics.heightM, "m")}`,
    `Perímetro: ${formatMetric(metrics.perimeterM, "m")}`,
    `Superficie útil: ${formatMetric(metrics.areaM2, "m²")}`,
  ];

  appendOpenings(lines, "Puertas", plan.doors, true);
  appendOpenings(lines, "Ventanas", plan.windows, true);
  appendOpenings(lines, "Tomas", plan.outlets, false);

  lines.push(`Fotos validadas en la web: ${photoCount} foto(s) del estado actual.`);

  if (removeItems && installItems) {
    lines.push(
      "MODIFICACIONES SOLICITADAS (VISTA ORIENTATIVA):",
      `- Quitar: ${removeItems}`,
      `- Poner: ${installItems}`,
      "--- PROMPT IA (USO EQUIPO A.V.M) ---",
      `Edita la foto real adjunta de ${room} aplicando una reforma realista en España. Conserva la perspectiva original de cámara, las proporciones del cuarto y la posición exacta de paredes, techo, puertas, ventanas y tomas/bajantes. Elimina: ${removeItems}. Instala en su lugar: ${installItems}. Acabados de obra realistas, luz natural coherente y aspecto fotográfico orientativo.`,
    );
  }

  if (clientDetails) {
    lines.push(`Especifica tus detalles: ${clientDetails}`);
  }

  if (extras.legalDisclaimer) {
    lines.push(extras.legalDisclaimer);
  }

  lines.push(
    "⚠️ PASO FINAL: Envía este mensaje y adjunta aquí mismo en el chat (icono 📎 o +) la FOTO REAL de tu estancia desde tu galería.",
  );

  return lines.join("\n");
}

export function buildWhatsappHref(dossier, extras = {}) {
  if (!dossier || !dossierWhatsappDigits) return "";
  return `https://wa.me/${dossierWhatsappDigits}?text=${encodeURIComponent(buildDossierText(dossier, extras))}`;
}

export function downloadPlanSvg(svgMarkup, filename = "plano-2d-preliminar.svg") {
  if (!svgMarkup) return false;
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

function photoAlertCopy(dossier) {
  const wantsAfter = Boolean(
    dossier &&
      dossier.scopeWanted &&
      listText(dossier.removeItems) &&
      listText(dossier.installItems),
  );
  if (wantsAfter) {
    return "Tus medidas y los cambios que quieres hacer ya van escritos en el mensaje. Como WhatsApp no permite auto-adjuntar archivos desde una web, al abrirse el chat envía el mensaje y pulsa 📎 (o +) para adjuntar la imagen real de tu estancia desde tu galería.";
  }
  return "Tus medidas ya van escritas en el mensaje. Como WhatsApp no permite auto-adjuntar archivos desde una web, al abrirse el chat envía el mensaje y pulsa 📎 (o +) para enviar la imagen real del estado actual junto con tus medidas.";
}

function dossierFingerprint(dossier) {
  try {
    return JSON.stringify({
      room: dossier.room || "",
      plan: dossier.plan || {},
      photoCount: dossier.photoCount || 0,
      removeItems: dossier.removeItems || [],
      installItems: dossier.installItems || [],
      clientDetails: dossier.clientDetails || "",
    });
  } catch {
    return "";
  }
}

function readLastSend() {
  try {
    const raw = sessionStorage.getItem(SEND_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeLastSend(entry) {
  try {
    sessionStorage.setItem(SEND_STORAGE_KEY, JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

function recentlySent(fingerprint) {
  if (!fingerprint) return false;
  const last = readLastSend();
  if (!last || last.fingerprint !== fingerprint) return false;
  return Date.now() - Number(last.at || 0) <= SEND_WINDOW_MS;
}

function setSendStatus(node, message) {
  if (!node) return;
  node.hidden = !message;
  node.textContent = message || "";
}

export function mountDossierExport(container, options = {}) {
  if (!container || !options.dossier) return;

  if (typeof options.whatsappE164 === "string") {
    setDossierWhatsapp(options.whatsappE164);
  }

  const href = buildWhatsappHref(options.dossier, {
    legalDisclaimer: options.legalDisclaimer || "",
  });

  const status = document.createElement("p");
  status.className = "chatbot-ok";
  status.dataset.sendStatus = "";
  status.setAttribute("aria-live", "polite");
  status.hidden = true;

  if (!href) {
    const send = document.createElement("button");
    send.type = "button";
    send.className = "btn btn--accent";
    send.textContent = "Envío por WhatsApp pendiente";
    send.disabled = true;
    send.setAttribute("aria-disabled", "true");
    container.append(send);
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "El expediente queda guardado aquí, sin envío.";
    container.append(note);
    return;
  }

  const alert = document.createElement("aside");
  alert.className = "wa-photo-alert";
  const title = document.createElement("p");
  title.className = "wa-photo-alert__title";
  title.textContent = "Importante al abrir WhatsApp: adjunta tu foto real";
  const body = document.createElement("p");
  body.className = "wa-photo-alert__text";
  body.textContent = photoAlertCopy(options.dossier);
  alert.append(title, body);
  container.append(alert);

  const hpWrap = document.createElement("div");
  hpWrap.className = "hp-field";
  hpWrap.setAttribute("aria-hidden", "true");
  const hpLabel = document.createElement("label");
  hpLabel.setAttribute("for", "riavm-hp-field");
  hpLabel.textContent = "Sitio web";
  const honeypot = document.createElement("input");
  honeypot.type = "text";
  honeypot.name = "website_url";
  honeypot.id = "riavm-hp-field";
  honeypot.tabIndex = -1;
  honeypot.autocomplete = "off";
  honeypot.setAttribute("aria-hidden", "true");
  hpWrap.append(hpLabel, honeypot);
  container.append(hpWrap);

  const consentWrap = document.createElement("label");
  consentWrap.className = "consent-check";
  const consent = document.createElement("input");
  consent.type = "checkbox";
  consent.name = "consentimiento_rgpd";
  consent.required = true;
  const consentText = document.createElement("span");
  consentText.append(
    "Acepto el uso de las medidas, fotos y detalles de esta estancia solo para estudiar el expediente preliminar y responder a esta solicitud. ",
  );
  const privacyBtn = document.createElement("button");
  privacyBtn.type = "button";
  privacyBtn.className = "privacy-inline";
  privacyBtn.dataset.openPrivacy = "";
  privacyBtn.textContent = "Privacidad y protección de datos";
  consentText.append(privacyBtn);
  consentWrap.append(consent, consentText);
  container.append(consentWrap);

  const send = document.createElement("button");
  send.type = "button";
  send.className = "btn btn--accent";
  send.dataset.sendWhatsapp = "";
  send.textContent = "Enviar datos por WhatsApp (y adjuntar foto real)";
  send.addEventListener("click", () => {
    if (honeypot.value.trim()) {
      setSendStatus(status, "No se ha abierto WhatsApp.");
      return;
    }
    if (!consent.checked) {
      setSendStatus(status, "Marca el consentimiento de privacidad para enviar el expediente.");
      consent.focus();
      return;
    }
    if (!options.dossier.metrics || !options.dossier.plan || !options.dossier.plan.shape) {
      setSendStatus(status, "Valida las cotas antes de enviar el expediente.");
      return;
    }
    const fingerprint = dossierFingerprint(options.dossier);
    if (recentlySent(fingerprint)) {
      setSendStatus(
        status,
        "Este expediente ya se abrió en WhatsApp hace un momento. El envío queda guardado en este dispositivo.",
      );
      return;
    }
    const nextHref = buildWhatsappHref(options.dossier, {
      legalDisclaimer: options.legalDisclaimer || "",
    });
    if (!nextHref) {
      setSendStatus(status, "El WhatsApp de expedientes aún no está publicado.");
      return;
    }
    window.open(nextHref, "_blank", "noopener,noreferrer");
    writeLastSend({ fingerprint, at: Date.now() });
    setSendStatus(
      status,
      "Se abrió WhatsApp. Envía el mensaje y adjunta la foto real de la estancia.",
    );
  });
  container.append(send, status);

  if (typeof options.getPlanSvgMarkup === "function") {
    const download = document.createElement("button");
    download.type = "button";
    download.className = "btn btn--ghost";
    download.textContent = "Descargar Plano 2D";
    download.addEventListener("click", () => {
      downloadPlanSvg(options.getPlanSvgMarkup());
    });
    container.append(download);
  }
}
