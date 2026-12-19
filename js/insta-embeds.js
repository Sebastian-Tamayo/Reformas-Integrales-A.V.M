const PENDING_MARK = "[PENDIENTE";
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);
const PERMALINK_RE = /^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)\/?$/;

let embedObserver = null;

function isPending(value) {
  return typeof value !== "string" || value.trim() === "" || value.includes(PENDING_MARK);
}

export function parsePublicInstagramUrl(value) {
  if (isPending(value)) return null;

  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return null;
    if (!INSTAGRAM_HOSTS.has(url.hostname)) return null;

    const match = url.pathname.match(PERMALINK_RE);
    if (!match) return null;

    const kind = match[1] === "reels" ? "reel" : match[1];
    const code = match[2];
    return {
      kind,
      permalink: `https://www.instagram.com/${kind}/${code}/`,
      embedUrl: `https://www.instagram.com/${kind}/${code}/embed`,
    };
  } catch {
    return null;
  }
}

function mediaKindLabel(kind) {
  return kind === "p" ? "Publicación" : "Reel";
}

function reelTitle(reel, index, kind) {
  if (typeof reel !== "string") {
    const title = reel && (reel.title || reel.titulo);
    if (typeof title === "string" && title.trim()) return title.trim();
  }
  return `${mediaKindLabel(kind)} ${index + 1}`;
}

function reelUrl(reel) {
  if (typeof reel === "string") return reel;
  if (!reel || typeof reel !== "object") return "";
  return reel.url || reel.href || reel.permalink || "";
}

function ensureObserver() {
  if (embedObserver || typeof IntersectionObserver !== "function") return embedObserver;

  embedObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const facade = entry.target;
        facade.classList.add("reel-facade--ready");
        facade.disabled = false;
        embedObserver.unobserve(facade);
      });
    },
    { rootMargin: "160px 0px", threshold: 0.2 },
  );

  return embedObserver;
}

function activateFacade(card, parsed, title) {
  const frame = document.createElement("iframe");
  frame.className = "reel-embed";
  frame.src = parsed.embedUrl;
  frame.title = title;
  frame.loading = "lazy";
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.allow = "encrypted-media; picture-in-picture; fullscreen";
  frame.setAttribute("allowfullscreen", "");

  const link = document.createElement("a");
  link.className = "reel-card__link";
  link.href = parsed.permalink;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Ver en Instagram";

  card.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = title;
  card.append(heading, frame, link);
}

function buildFacadeCard(reel, index) {
  const parsed = parsePublicInstagramUrl(reelUrl(reel));
  if (!parsed) return null;

  const title = reelTitle(reel, index, parsed.kind);
  const isPost = parsed.kind === "p";
  const card = document.createElement("article");
  card.className = "card reel-card";
  card.dataset.reelIndex = String(index);

  const heading = document.createElement("h3");
  heading.textContent = title;

  const facade = document.createElement("button");
  facade.className = "reel-facade";
  facade.type = "button";
  facade.disabled = true;
  facade.dataset.reelFacade = "";
  facade.setAttribute("aria-label", isPost ? `Ver ${title}` : `Reproducir ${title}`);

  const play = document.createElement("span");
  play.className = "reel-facade__play";
  play.setAttribute("aria-hidden", "true");

  const label = document.createElement("span");
  label.className = "reel-facade__label";
  label.textContent = isPost ? "Ver publicación" : "Reproducir Reel";

  facade.append(play, label);
  facade.addEventListener("click", () => {
    if (!facade.classList.contains("reel-facade--ready")) return;
    activateFacade(card, parsed, title);
  });

  card.append(heading, facade);

  const observer = ensureObserver();
  if (observer) {
    observer.observe(facade);
  } else {
    facade.classList.add("reel-facade--ready");
    facade.disabled = false;
  }

  return card;
}

export function mountInstaEmbeds(reels) {
  const root = document.querySelector("[data-reels-embeds], [data-reels]");
  if (!root) return;

  const items = Array.isArray(reels) ? reels : [];
  const cards = items
    .map((reel, index) => buildFacadeCard(reel, index))
    .filter(Boolean);

  if (cards.length === 0) return;

  root.replaceChildren(...cards);
}
