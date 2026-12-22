import { mountBeforeAfter } from "./before-after.js";
import { mountInstaEmbeds } from "./insta-embeds.js";
import { mountChatbot } from "./chatbot.js";
import { mountPlano2d, serializePlanSvg } from "./plano2d-svg.js";
import { setDossierWhatsapp } from "./export-dossier.js";

const CONFIG_URL = new URL("../data/site-config.json", import.meta.url);

const PENDING_MARK = "[PENDIENTE";

const SPACE_PROFILES = {
  cocina: {
    tab: "Cocina",
    duration: "Duración orientativa habitual: 3 a 4 semanas (según alcance)",
    summary:
      "Renovación completa de instalaciones y acabados para ganar almacenaje, iluminación de trabajo y durabilidad diaria.",
    trades: [
      "Fontanería y desagües",
      "Electricidad reforzada",
      "Alicatado y solado",
      "Pladur / falso techo",
      "Carpintería e iluminación",
    ],
    checks: [
      "Sección de línea eléctrica para inducción/horno",
      "Ubicación exacta de tomas de agua y salida de humos",
      "Plomo de paredes y escuadras para mobiliario",
    ],
    cta: "Simular mi Cocina en el Planificador 2D →",
    room: "Cocina",
  },
  bano: {
    tab: "Baño",
    duration: "Duración orientativa habitual: 2 a 3 semanas (según alcance)",
    summary:
      "Cambio de bañera por plato de ducha a ras, renovación integral de tuberías, impermeabilización y porcelánico de cualquier formato.",
    trades: [
      "Fontanería sanitaria",
      "Impermeabilización",
      "Alicatado gran formato / Microcemento",
      "Electricidad IP44",
      "Sanitarios y mampara",
    ],
    checks: [
      "Pendiente real y altura de bote sifónico / bajante",
      "Aislamiento antihumedad en zona húmeda",
      "Cotas de paso y apertura sin colisiones",
    ],
    cta: "Simular mi Baño en el Planificador 2D →",
    room: "Baño",
  },
  vivienda: {
    tab: "Vivienda Integral",
    duration: "Duración orientativa: definida por fases tras medición láser",
    summary:
      "Redistribución completa de tabiquería, renovación de redes de agua y luz, alisado de paredes (adiós gotelé), suelos continuos y carpintería.",
    trades: [
      "Demolición y albañilería",
      "Fontanería completa",
      "Cuadro y red eléctrica",
      "Pladur y aislamiento",
      "Quitar gotelé, pintura y suelos",
    ],
    checks: [
      "Identificación de muros de carga vs. tabiquería",
      "Estado del cuadro eléctrico general y acometidas",
      "Planificación de acopios y protección de zonas comunes",
    ],
    cta: "Iniciar Reforma Integral en Planificador 2D →",
    room: "Reforma integral",
  },
  local: {
    tab: "Local Comercial",
    duration: "Duración orientativa: ajustada a fecha objetivo de apertura",
    summary:
      "Adecuación ágil de locales en Asturias con coordinación cerrada de oficios para cumplir plazos de apertura sin tiempos muertos.",
    trades: [
      "Albañilería y pladur",
      "Instalación eléctrica e iluminación",
      "Fontanería y aseos",
      "Microcemento / pavimentos resistentes",
      "Fachada y pintura",
    ],
    checks: [
      "Alturas libres para falso techo e instalaciones",
      "Accesibilidad, pasos y ventilación",
      "Potencia eléctrica y zonificación de cargas",
    ],
    cta: "Simular mi Local en Planificador 2D →",
    room: "Local",
  },
};

const ROOM_BUTTON_BY_GO = {
  Cocina: "Cocina",
  Baño: "Baño",
  Local: "Local",
  "Reforma integral": "",
};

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
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "service-chip";
    chip.dataset.service = service;
    chip.textContent = service;
    item.append(chip);
    list.append(item);
  });
}

function showConfigError(message) {
  const banner = document.querySelector("[data-config-status]");
  if (!banner) return;
  banner.hidden = false;
  banner.textContent = message;
}

function staticLegalDisclaimer() {
  const node = document.querySelector("[data-legal-disclaimer]");
  return node && node.textContent ? node.textContent.trim() : "";
}

function resolveLegalDisclaimer(value) {
  if (typeof value === "string" && value.trim() && !value.includes(PENDING_MARK)) {
    return value.trim();
  }
  return staticLegalDisclaimer();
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
  const legalDisclaimer = resolveLegalDisclaimer(config.legalDisclaimerPlano);
  setText("[data-legal-disclaimer]", legalDisclaimer);
  renderServices(config.services);
  mountBeforeAfter(config.portfolioBeforeAfter);
  mountInstaEmbeds(socials.featuredReels);
  const visor = mountPlano2d({
    legalDisclaimer,
  });
  const dossierWhatsapp = isPending(brand.whatsappE164) ? publishedWhatsapp() : brand.whatsappE164;
  setDossierWhatsapp(dossierWhatsapp);
  mountChatbot({
    whatsappE164: dossierWhatsapp,
    legalDisclaimer,
    getPlanSvgMarkup: () => {
      const svg = visor && visor.getSvg();
      return svg ? serializePlanSvg(svg) : "";
    },
  });

  if (brand.name) {
    const region = !isPending(brand.region) ? brand.region.trim() : "Asturias";
    document.title = `${brand.name} — Reformas en ${region}`;
  }
}

function publishedWhatsapp() {
  const link = document.querySelector('a[href*="wa.me/"]');
  const href = link ? link.getAttribute("href") || "" : "";
  const match = href.match(/wa\.me\/(\d{8,15})/);
  return match ? `+${match[1]}` : "";
}

function bindNav() {
  const toggle = document.querySelector("[data-nav-toggle]");
  const nav = document.querySelector("[data-nav]");
  if (!toggle || !nav) return;

  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
    nav.classList.toggle("is-open", open);
  };

  toggle.addEventListener("click", () => {
    setOpen(toggle.getAttribute("aria-expanded") !== "true");
  });
  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setOpen(false));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setOpen(false);
  });
}

function bindPrivacyDialog() {
  const dialog = document.querySelector("#privacy-dialog");
  if (!dialog) return;
  document.addEventListener("click", (event) => {
    const opener = event.target.closest("[data-open-privacy]");
    if (opener) {
      event.preventDefault();
      if (typeof dialog.showModal === "function") dialog.showModal();
      return;
    }
    if (event.target.closest("[data-close-privacy]")) dialog.close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function fillSpacePanel(panel, profile) {
  panel.replaceChildren();

  const copy = document.createElement("div");
  copy.className = "space-panel__copy";

  const duration = document.createElement("p");
  duration.className = "space-panel__duration";
  duration.textContent = profile.duration;

  const summary = document.createElement("p");
  summary.textContent = profile.summary;

  const tradesTitle = document.createElement("h3");
  tradesTitle.textContent = "Gremios incluidos";

  const chips = document.createElement("ul");
  chips.className = "space-chips";
  profile.trades.forEach((trade) => {
    const item = document.createElement("li");
    item.textContent = trade;
    chips.append(item);
  });

  copy.append(duration, summary, tradesTitle, chips);

  const inspect = document.createElement("div");
  inspect.className = "space-panel__inspect";

  const checksTitle = document.createElement("h3");
  checksTitle.textContent = "Inspección láser en obra";

  const checks = document.createElement("ul");
  checks.className = "space-checks";
  profile.checks.forEach((check) => {
    const item = document.createElement("li");
    item.textContent = check;
    checks.append(item);
  });

  const cta = document.createElement("button");
  cta.type = "button";
  cta.className = "btn btn--accent";
  cta.dataset.goRoom = profile.room;
  cta.textContent = profile.cta;

  inspect.append(checksTitle, checks, cta);
  panel.append(copy, inspect);
}

function preselectPlannerRoom(roomName) {
  const label = ROOM_BUTTON_BY_GO[roomName];
  if (!label) return;

  const progress = document.querySelector("[data-chatbot-progress]");
  if (!progress || !progress.textContent.includes("1. Estancia")) return;

  const choices = document.querySelectorAll(".chatbot-choice");
  const match = Array.from(choices).find((node) => node.textContent.trim() === label);
  if (match) match.click();
}

function goToPlanner(roomName) {
  const target =
    document.getElementById("planificador-2d") ||
    document.getElementById("herramientas") ||
    document.getElementById("chatbot");
  if (target) {
    target.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  }
  preselectPlannerRoom(roomName);
}

function mountSpaces() {
  const tablist = document.querySelector(".space-tabs");
  const panel = document.querySelector("[data-space-panel]");
  if (!tablist || !panel) return;

  const tabs = Array.from(tablist.querySelectorAll("[data-space-tab]"));

  function activate(id) {
    const profile = SPACE_PROFILES[id];
    if (!profile) return;

    tabs.forEach((tab) => {
      const selected = tab.dataset.spaceTab === id;
      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
    });

    const activeTab = tabs.find((tab) => tab.dataset.spaceTab === id);
    if (activeTab) panel.setAttribute("aria-labelledby", activeTab.id);

    const reduce = prefersReducedMotion();
    if (!reduce) panel.classList.add("is-switching");

    window.setTimeout(() => {
      fillSpacePanel(panel, profile);
      panel.classList.remove("is-switching");
    }, reduce ? 0 : 160);
  }

  tablist.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-space-tab]");
    if (!tab) return;
    activate(tab.dataset.spaceTab);
  });

  tablist.addEventListener("keydown", (event) => {
    const current = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    if (current < 0) return;
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    if (next === current) return;
    event.preventDefault();
    tabs[next].focus();
    activate(tabs[next].dataset.spaceTab);
  });

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-go-room]");
    if (trigger) {
      goToPlanner(trigger.dataset.goRoom);
      return;
    }
    const service = event.target.closest("[data-service]");
    if (!service) return;
    goToPlanner("");
  });

  fillSpacePanel(panel, SPACE_PROFILES.cocina);
}

function mountReveal() {
  const nodes = document.querySelectorAll(".reveal-on-scroll");
  if (nodes.length === 0) return;

  if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
    nodes.forEach((node) => node.classList.add("is-visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.16, rootMargin: "0px 0px -8% 0px" },
  );

  nodes.forEach((node) => observer.observe(node));
}

async function init() {
  bindNav();
  bindPrivacyDialog();
  mountSpaces();
  mountReveal();
  try {
    const response = await fetch(CONFIG_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`No se pudo leer site-config.json (${response.status})`);
    }
    const config = await response.json();
    paint(config);
  } catch (error) {
    showConfigError("No se pudo cargar la configuración del sitio. Los datos de contacto publicados siguen visibles.");
    const legalDisclaimer = staticLegalDisclaimer();
    const visor = mountPlano2d({ legalDisclaimer });
    const fallbackWhatsapp = publishedWhatsapp();
    setDossierWhatsapp(fallbackWhatsapp);
    mountChatbot({
      whatsappE164: fallbackWhatsapp,
      legalDisclaimer,
      getPlanSvgMarkup: () => {
        const svg = visor && visor.getSvg();
        return svg ? serializePlanSvg(svg) : "";
      },
    });
    console.error(error);
  }
}

init();
