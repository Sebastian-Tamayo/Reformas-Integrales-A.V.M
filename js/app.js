import { mountBeforeAfter } from "./before-after.js";
import { mountInstaEmbeds } from "./insta-embeds.js";
import { mountChatbot } from "./chatbot.js";
import { mountPlano2d, serializePlanSvg } from "./plano2d-svg.js";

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

function appendPending(node) {
  const badge = document.createElement("span");
  badge.className = "pending";
  badge.textContent = pendingLabel();
  node.append(badge);
}

function setPendingOrText(selector, value) {
  document.querySelectorAll(selector).forEach((node) => {
    node.replaceChildren();
    if (isPending(value)) {
      appendPending(node);
      return;
    }
    node.textContent = value;
  });
}

function setPendingOrLink(selector, value, href, label) {
  document.querySelectorAll(selector).forEach((node) => {
    node.replaceChildren();
    if (isPending(value) || !href) {
      appendPending(node);
      return;
    }
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label || value;
    if (/^https:/i.test(href)) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    node.append(link);
  });
}

function telHref(phoneDisplay, whatsappE164) {
  if (!isPending(whatsappE164)) {
    const digits = whatsappE164.replace(/[^\d+]/g, "");
    if (/^\+[1-9]\d{7,14}$/.test(digits)) return `tel:${digits}`;
  }
  if (isPending(phoneDisplay)) return "";
  const digits = phoneDisplay.replace(/\D/g, "");
  return digits ? `tel:${digits}` : "";
}

function whatsappHref(whatsappE164) {
  if (isPending(whatsappE164)) return "";
  const digits = whatsappE164.replace(/\D/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : "";
}

function emailHref(email) {
  if (isPending(email) || !email.includes("@")) return "";
  return `mailto:${email.trim()}`;
}

function socialHref(value, hosts) {
  if (isPending(value)) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return "";
    if (!hosts.has(url.hostname)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function socialLabel(value, fallback) {
  try {
    const url = new URL(String(value).trim());
    const path = url.pathname.replace(/\/+$/, "");
    if (url.hostname.includes("instagram.com")) {
      const handle = path.replace(/^\//, "");
      return handle ? `@${handle}` : fallback;
    }
    if (url.hostname.includes("tiktok.com")) {
      const handle = path.replace(/^\//, "");
      return handle || fallback;
    }
    return fallback;
  } catch {
    return fallback;
  }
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
  const phoneLabel = isPending(brand.phoneDisplay) ? brand.phoneDisplay : brand.phoneDisplay.trim();
  const whatsappLabel = isPending(brand.phoneDisplay)
    ? brand.whatsappE164
    : brand.phoneDisplay.trim();

  applyPalette(brand.palette);
  setText("[data-brand-name]", brand.name || "Reformas Integrales A.V.M");
  setPendingOrText("[data-brand-owner]", brand.owner);
  setPendingOrText("[data-brand-region]", brand.region);
  setPendingOrLink("[data-phone]", brand.phoneDisplay, telHref(brand.phoneDisplay, brand.whatsappE164), phoneLabel);
  setPendingOrLink("[data-whatsapp]", brand.whatsappE164, whatsappHref(brand.whatsappE164), whatsappLabel);
  setPendingOrLink("[data-email]", brand.email, emailHref(brand.email), isPending(brand.email) ? "" : brand.email.trim());
  setPendingOrLink(
    "[data-instagram]",
    socials.instagramProfile,
    socialHref(socials.instagramProfile, new Set(["instagram.com", "www.instagram.com"])),
    socialLabel(socials.instagramProfile, "Instagram"),
  );
  setPendingOrLink(
    "[data-facebook]",
    socials.facebook,
    socialHref(socials.facebook, new Set(["facebook.com", "www.facebook.com"])),
    "Facebook",
  );
  setPendingOrLink(
    "[data-tiktok]",
    socials.tiktok,
    socialHref(socials.tiktok, new Set(["tiktok.com", "www.tiktok.com"])),
    socialLabel(socials.tiktok, "TikTok"),
  );
  setText("[data-legal-disclaimer]", config.legalDisclaimerPlano || "");
  renderServices(config.services);
  mountBeforeAfter(config.portfolioBeforeAfter);
  mountInstaEmbeds(socials.featuredReels);
  const visor = mountPlano2d({
    legalDisclaimer: config.legalDisclaimerPlano || "",
  });
  mountChatbot({
    whatsappE164: brand.whatsappE164,
    legalDisclaimer: config.legalDisclaimerPlano || "",
    getPlanSvgMarkup: () => {
      const svg = visor && visor.getSvg();
      return svg ? serializePlanSvg(svg) : "";
    },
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
    setPendingOrText("[data-email]", "[PENDIENTE_EMAIL]");
    setPendingOrText("[data-instagram]", "[PENDIENTE_URL_INSTAGRAM]");
    setPendingOrText("[data-facebook]", "[PENDIENTE_URL_FACEBOOK]");
    setPendingOrText("[data-tiktok]", "[PENDIENTE_URL_TIKTOK]");
    const visor = mountPlano2d({ legalDisclaimer: "" });
    mountChatbot({
      whatsappE164: "[PENDIENTE_WHATSAPP]",
      legalDisclaimer: "",
      getPlanSvgMarkup: () => {
        const svg = visor && visor.getSvg();
        return svg ? serializePlanSvg(svg) : "";
      },
    });
    console.error(error);
  }
}

init();
