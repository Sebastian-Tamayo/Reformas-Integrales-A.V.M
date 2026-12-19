const CONFIG_URL = new URL("../data/site-config.json", import.meta.url);

const PENDING_MARK = "[PENDIENTE";

function isPending(value) {
  return typeof value !== "string" || value.trim() === "" || value.includes(PENDING_MARK);
}

function pendingLabel(value) {
  if (typeof value === "string" && value.includes(PENDING_MARK)) {
    return `Pendiente ${value}`;
  }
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
      badge.textContent = pendingLabel(value);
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

function isLocalWebp(path) {
  return typeof path === "string" && path.endsWith(".webp") && !/^https?:/i.test(path);
}

function makeImage(src, alt) {
  const img = document.createElement("img");
  img.src = src;
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

function renderPortfolio(pairs) {
  const root = document.querySelector("[data-portfolio]");
  if (!root) return;

  const items = Array.isArray(pairs) ? pairs : [];
  if (items.length === 0) return;

  root.replaceChildren();

  items.forEach((pair, index) => {
    const article = document.createElement("article");
    article.className = "before-after__pair card";

    const beforePane = document.createElement("div");
    beforePane.className = "before-after__pane";
    const afterPane = document.createElement("div");
    afterPane.className = "before-after__pane";

    const beforeSrc = pair && (pair.before || pair.antes);
    const afterSrc = pair && (pair.after || pair.despues);
    const title = (pair && (pair.title || pair.titulo)) || `Comparativa ${index + 1}`;

    if (isLocalWebp(beforeSrc)) {
      beforePane.append(makeImage(beforeSrc, `${title}: antes`));
    } else {
      beforePane.textContent = "Antes — imagen pendiente";
    }

    if (isLocalWebp(afterSrc)) {
      afterPane.append(makeImage(afterSrc, `${title}: después`));
    } else {
      afterPane.textContent = "Después — imagen pendiente";
    }

    article.append(beforePane, afterPane);
    root.append(article);
  });
}

function renderReels(reels) {
  const root = document.querySelector("[data-reels]");
  if (!root) return;

  const items = Array.isArray(reels) ? reels : [];
  if (items.length === 0) return;

  root.replaceChildren();

  items.forEach((reel, index) => {
    const card = document.createElement("article");
    card.className = "card reel-card";
    card.dataset.reelIndex = String(index);

    const title = document.createElement("h3");
    title.textContent = (reel && (reel.title || reel.titulo)) || `Reel ${index + 1}`;

    const note = document.createElement("p");
    note.className = "muted";
    const url = reel && (reel.url || reel.href || reel.permalink);
    if (isPending(url)) {
      const badge = document.createElement("span");
      badge.className = "pending";
      badge.textContent = pendingLabel(url);
      note.append("URL del reel: ", badge);
    } else {
      note.textContent = "Hueco de embed. El reproductor se cargará en una fase posterior.";
      card.dataset.reelUrl = url;
    }

    card.append(title, note);
    root.append(card);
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
  renderPortfolio(config.portfolioBeforeAfter);
  renderReels(socials.featuredReels);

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
    console.error(error);
  }
}

init();
