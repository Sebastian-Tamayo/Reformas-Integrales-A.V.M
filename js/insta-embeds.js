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

function mountEmbed(card) {
  if (card.dataset.embedMounted === "true") return;

  const embedUrl = card.dataset.embedUrl;
  const permalink = card.dataset.permalink;
  const title = card.dataset.embedTitle || "Instagram";
  if (!embedUrl || !permalink) return;

  const frame = document.createElement("iframe");
  frame.className = "reel-embed";
  frame.src = embedUrl;
  frame.title = title;
  frame.loading = "lazy";
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.allow = "encrypted-media; picture-in-picture; fullscreen; autoplay";
  frame.setAttribute("allowfullscreen", "");

  const link = document.createElement("a");
  link.className = "reel-card__link";
  link.href = permalink;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Ver en Instagram";

  card.replaceChildren(frame, link);
  card.dataset.embedMounted = "true";
}

function mountCards(cards) {
  cards.forEach((card) => {
    mountEmbed(card);
    if (embedObserver) embedObserver.unobserve(card);
  });
}

function ensureObserver(cards) {
  if (embedObserver || typeof IntersectionObserver !== "function") return embedObserver;

  embedObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      mountCards(cards);
      embedObserver.disconnect();
    },
    { rootMargin: "240px 0px", threshold: 0.01 },
  );

  return embedObserver;
}

function buildEmbedCard(reel, index) {
  const parsed = parsePublicInstagramUrl(reelUrl(reel));
  if (!parsed) return null;

  const card = document.createElement("article");
  card.className = "card reel-card";
  card.dataset.reelIndex = String(index);
  card.dataset.embedUrl = parsed.embedUrl;
  card.dataset.permalink = parsed.permalink;
  card.dataset.embedTitle = reelTitle(reel, index, parsed.kind);
  return card;
}

export function mountInstaEmbeds(reels) {
  const root = document.querySelector("[data-reels-embeds], [data-reels]");
  if (!root) return;

  const items = Array.isArray(reels) ? reels : [];
  const cards = items
    .map((reel, index) => buildEmbedCard(reel, index))
    .filter(Boolean);

  if (cards.length === 0) return;

  root.replaceChildren(...cards);

  const section = document.getElementById("reels") || root;
  const observer = ensureObserver(cards);
  if (!observer) {
    mountCards(cards);
    return;
  }

  observer.observe(section);
  const rect = section.getBoundingClientRect();
  if (rect.bottom >= -240 && rect.top <= window.innerHeight + 240) {
    mountCards(cards);
    observer.disconnect();
  }
}
