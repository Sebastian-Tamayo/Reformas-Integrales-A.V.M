import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePublicInstagramUrl } from "../js/insta-embeds.js";
import {
  DOSSIER_WHATSAPP_DIGITS,
  buildDossierText,
  buildWhatsappHref,
} from "../js/export-dossier.js";

const dossier = {
  room: "Cocina",
  plan: {
    shape: "rectangular",
    lengthM: 4.2,
    widthM: 3.1,
    heightM: 2.5,
    doors: [{ wallId: "south", widthM: "0.80" }],
    windows: [],
    outlets: [],
  },
  metrics: { perimeterM: 14.6, areaM2: 13.02, heightM: 2.5 },
  photos: [],
  photoCount: 0,
  clientDetails: "<img src=x onerror=alert(1)>cajones",
};

test("el expediente abre WhatsApp al número del dossier, no al público", () => {
  assert.equal(DOSSIER_WHATSAPP_DIGITS, "34653625848");
  const href = buildWhatsappHref(dossier, {
    legalDisclaimer: "Plano 2D preliminar orientativo generado con datos del cliente — Sujeto a medición láser oficial en obra por Reformas Integrales A.V.M.",
  });
  assert.match(href, /^https:\/\/wa\.me\/34653625848\?text=/);
  assert.equal(href.includes("34689675467"), false);
  const text = decodeURIComponent(href.split("text=")[1]);
  assert.match(text, /Expediente técnico preliminar — Reformas Integrales A.V.M/);
  assert.match(text, /<img src=x onerror=alert\(1\)>cajones/);
  assert.match(text, /PASO FINAL/);
});

test("buildDossierText no interpreta HTML del cliente", () => {
  const text = buildDossierText(dossier);
  assert.equal(text.includes("<img src=x onerror=alert(1)>cajones"), true);
});

test("parsePublicInstagramUrl solo acepta permalinks https de Instagram", () => {
  const parsed = parsePublicInstagramUrl("https://www.instagram.com/reel/DglNoFtNblO/");
  assert.equal(parsed.embedUrl, "https://www.instagram.com/reel/DglNoFtNblO/embed");
  assert.equal(parsePublicInstagramUrl("http://www.instagram.com/p/C_bu8FbiXMI/"), null);
  assert.equal(parsePublicInstagramUrl("https://evil.example/p/C_bu8FbiXMI/"), null);
  assert.equal(parsePublicInstagramUrl("javascript:alert(1)"), null);
  assert.equal(parsePublicInstagramUrl("https://www.instagram.com/p/C_bu8FbiXMI/")?.permalink, "https://www.instagram.com/p/C_bu8FbiXMI/");
  assert.equal(parsePublicInstagramUrl("https://www.instagram.com/stories/foo/"), null);
  assert.equal(parsePublicInstagramUrl("[PENDIENTE_REEL]"), null);
});
