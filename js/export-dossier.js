const PENDING_MARK = "[PENDIENTE";

const SHAPE_LABELS = {
  rectangular: "Rectangular",
  square: "Cuadrada",
  l: "En L",
};

function isPending(value) {
  return typeof value !== "string" || value.trim() === "" || value.includes(PENDING_MARK);
}

export function whatsappDigits(value) {
  if (isPending(value)) return "";
  const digits = value.replace(/\D/g, "");
  return digits.length >= 8 ? digits : "";
}

function formatMetric(value, unit) {
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(2)} ${unit}` : "—";
}

export function buildDossierText(dossier, extras = {}) {
  const plan = dossier.plan || {};
  const metrics = dossier.metrics || {};
  const photos = Array.isArray(dossier.photos) ? dossier.photos : [];
  const lines = [
    "Expediente técnico preliminar — Reformas Integrales A.V.M",
    `Estancia: ${dossier.room || ""}`,
    `Planta: ${SHAPE_LABELS[plan.shape] || plan.shape || ""}`,
    `Perímetro: ${formatMetric(metrics.perimeterM, "m")}`,
    `Superficie útil: ${formatMetric(metrics.areaM2, "m²")}`,
    `Altura: ${formatMetric(metrics.heightM, "m")}`,
    `Puertas: ${Array.isArray(plan.doors) ? plan.doors.length : 0}`,
    `Ventanas: ${Array.isArray(plan.windows) ? plan.windows.length : 0}`,
    `Tomas: ${Array.isArray(plan.outlets) ? plan.outlets.length : 0}`,
    `Fotos .webp: ${photos.length}`,
    "Plano 2D: cenital, a escala, generado con las cotas validadas del cliente.",
  ];

  if (extras.legalDisclaimer) {
    lines.push(extras.legalDisclaimer);
  }

  if (photos.length) {
    lines.push("Las fotos .webp quedan en el dispositivo para adjuntarlas en el chat.");
  }

  return lines.join("\n");
}

export function buildWhatsappHref(whatsappE164, dossier, extras = {}) {
  const digits = whatsappDigits(whatsappE164);
  if (!digits || !dossier) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(buildDossierText(dossier, extras))}`;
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

export function mountDossierExport(container, options = {}) {
  if (!container || !options.dossier) return;

  const href = buildWhatsappHref(options.whatsappE164, options.dossier, {
    legalDisclaimer: options.legalDisclaimer || "",
  });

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
    note.textContent =
      "El número de WhatsApp aún no está publicado. El expediente queda guardado aquí, sin envío.";
    container.append(note);
    return;
  }

  const send = document.createElement("a");
  send.className = "btn btn--accent";
  send.href = href;
  send.target = "_blank";
  send.rel = "noopener noreferrer";
  send.textContent = "Enviar expediente por WhatsApp";
  container.append(send);

  if (typeof options.getPlanSvgMarkup === "function") {
    const download = document.createElement("button");
    download.type = "button";
    download.className = "btn btn--ghost";
    download.textContent = "Descargar plano SVG";
    download.addEventListener("click", () => {
      downloadPlanSvg(options.getPlanSvgMarkup());
    });
    container.append(download);
  }

  const note = document.createElement("p");
  note.className = "muted";
  const photos = Array.isArray(options.dossier.photos) ? options.dossier.photos : [];
  note.textContent = photos.length
    ? "WhatsApp abre con el resumen del expediente. Descarga el plano SVG y adjunta las fotos .webp en el chat."
    : "WhatsApp abre con el resumen del expediente. Descarga el plano SVG para adjuntarlo en el chat.";
  container.append(note);
}
