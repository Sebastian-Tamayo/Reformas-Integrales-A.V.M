import { mountBeforeAfter } from "./before-after.js";
import { mountInstaEmbeds } from "./insta-embeds.js";
import { mountChatbot } from "./chatbot.js";

const CONFIG_URL = new URL("../data/site-config.json", import.meta.url);

const PENDING_MARK = "[PENDIENTE";

function isPending(value) {
  return typeof value !== "string" || value.trim() === "" || value.includes(PENDING_MARK);
}

function pendingLabel() {
  return "Pendiente";
}

function setText(selector, value) {
  document.querySelectorAll(selector).forEach((node) => {
    node.textContent = value;
  });
}

function setPendingOrText(selector, value) {
  document.querySelectorAll(selector).forEach((node) => {
    node.replaceChildren();
    if (isPending(value)) {
      const badge = document.createElement("span");
      badge.className = "pending";
      badge.textContent = pendingLabel();
      node.append(badge);
      return;
    }
    node.textContent = value;
  });
}

function applyPalette(palette = {}) {
  const root = document.documentElement;
  const map = {
    primary: "--color-primary",
    accent: "--color-accent",
    surface: "--color-surface",
    ink: "--color-ink",
  };

  Object.entries(map).forEach(([key, cssVar]) => {
    const value = palette[key];
    if (typeof value === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim())) {
      root.style.setProperty(cssVar, value.trim());
    }
  });
}

function renderServices(services) {
  const list = document.querySelector("[data-services]");
  if (!list) return;

  list.replaceChildren();
  const items = Array.isArray(services) ? services.filter((item) => typeof item === "string") : [];

  if (items.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "Servicios pendientes de publicación.";
    list.append(empty);
    return;
  }

  items.forEach((service) => {
    const item = document.createElement("li");
    item.textContent = service;
    list.append(item);
  });
}

function showConfigError(message) {
  const banner = document.querySelector("[data-config-status]");
  if (!banner) return;
  banner.hidden = false;
  banner.textContent = message;
}

function paint(config) {
  const brand = config.brand || {};
  const socials = config.socials || {};

  applyPalette(brand.palette);
  setText("[data-brand-name]", brand.name || "Reformas Integrales A.V.M");
  setPendingOrText("[data-brand-owner]", brand.owner);
  setPendingOrText("[data-brand-region]", brand.region);
  setPendingOrText("[data-phone]", brand.phoneDisplay);
  setPendingOrText("[data-whatsapp]", brand.whatsappE164);
  setPendingOrText("[data-instagram]", socials.instagramProfile);
  setText("[data-legal-disclaimer]", config.legalDisclaimerPlano || "");
  renderServices(config.services);
  mountBeforeAfter(config.portfolioBeforeAfter);
  mountInstaEmbeds(socials.featuredReels);
  mountChatbot({
    whatsappE164: brand.whatsappE164,
    legalDisclaimer: config.legalDisclaimerPlano || "",
  });

  if (brand.name) {
    document.title = brand.name;
  }
}

async function init() {
  try {
    const response = await fetch(CONFIG_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`No se pudo leer site-config.json (${response.status})`);
    }
    const config = await response.json();
    paint(config);
  } catch (error) {
    showConfigError("No se pudo cargar la configuración del sitio. Los datos de contacto siguen pendientes.");
    setPendingOrText("[data-brand-region]", "[PENDIENTE_ZONA_ASTURIAS]");
    setPendingOrText("[data-phone]", "[PENDIENTE_TELEFONO]");
    setPendingOrText("[data-whatsapp]", "[PENDIENTE_WHATSAPP]");
    setPendingOrText("[data-instagram]", "[PENDIENTE_URL_INSTAGRAM]");
    mountChatbot({ whatsappE164: "[PENDIENTE_WHATSAPP]", legalDisclaimer: "" });
    console.error(error);
  }
}

init();
