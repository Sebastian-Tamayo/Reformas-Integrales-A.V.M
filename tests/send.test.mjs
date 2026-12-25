import assert from "node:assert/strict";
import { test } from "node:test";
import { dossierSendDecision } from "../js/security.js";
import { buildDossierText, buildWhatsappHref } from "../js/export-dossier.js";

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
  photoCount: 0,
};

test("sin consentimiento no se abre WhatsApp", () => {
  const decision = dossierSendDecision({ consent: false, fingerprint: "a" });
  assert.equal(decision.ok, false);
  assert.equal(decision.reason, "consent");
});

test("honeypot relleno no se abre WhatsApp", () => {
  const decision = dossierSendDecision({
    consent: true,
    honeypot: "https://spam.example",
    fingerprint: "a",
  });
  assert.equal(decision.ok, false);
  assert.equal(decision.reason, "honeypot");
});

test("el mismo expediente no se reabre dentro de 120 s", () => {
  const now = 1_000_000;
  const decision = dossierSendDecision({
    consent: true,
    fingerprint: "mismo",
    lastSend: { fingerprint: "mismo", at: now - 30_000 },
    now,
  });
  assert.equal(decision.ok, false);
  assert.equal(decision.reason, "debounce");
});

test("con consentimiento y sin trampa se puede abrir el WhatsApp del expediente", () => {
  const decision = dossierSendDecision({ consent: true, fingerprint: "nuevo" });
  assert.equal(decision.ok, true);
  const href = buildWhatsappHref(dossier, {
    legalDisclaimer: "Plano 2D preliminar orientativo generado con datos del cliente — Sujeto a medición láser oficial en obra por Reformas Integrales A.V.M.",
  });
  assert.match(href, /^https:\/\/wa\.me\/34689675467\?text=/);
  const text = buildDossierText(dossier, {
    legalDisclaimer: "Plano 2D preliminar orientativo generado con datos del cliente — Sujeto a medición láser oficial en obra por Reformas Integrales A.V.M.",
  });
  assert.match(text, /medición láser oficial/);
  assert.match(text, /PASO FINAL/);
});
