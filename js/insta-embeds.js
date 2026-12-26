const PENDING_MARK = "[PENDIENTE";
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);
const PERMALINK_RE = /^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)\/?$/;
const POSTER_RE = /^assets\/[A-Za-z0-9._-]+\.webp$/;
const MEDIA_HOST_RE = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;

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
      code,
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

function safePoster(value) {
  const poster = typeof value === "string" ? value.trim() : "";
  return POSTER_RE.test(poster) ? poster : "";
}

function reelPoster(reel) {
  if (!reel || typeof reel !== "object") return "";
  return safePoster(reel.poster);
}

export function reelPosters(reel) {
  if (!reel || typeof reel !== "object") return [];
  const listed = Array.isArray(reel.posters) ? reel.posters.map(safePoster).filter(Boolean) : [];
  if (listed.length) return listed;
  const poster = reelPoster(reel);
  return poster ? [poster] : [];
}

function safeMediaUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    if (!MEDIA_HOST_RE.test(url.hostname)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function instagramLink(permalink) {
  const link = document.createElement("a");
  link.className = "reel-card__link";
  link.href = permalink;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Ver en Instagram";
  return link;
}

function posterImage(src, title) {
  const image = document.createElement("img");
  image.className = "reel-poster";
  image.src = src;
  image.alt = title;
  image.loading = "lazy";
  image.decoding = "async";
  return image;
}

function carouselButton(direction) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `reel-carousel-btn reel-carousel-btn--${direction}`;
  button.setAttribute("aria-label", direction === "prev" ? "Foto anterior" : "Foto siguiente");
  return button;
}

function showCarouselSlide(card, index) {
  const posters = card._carouselPosters;
  if (!Array.isArray(posters) || posters.length < 2) return;
  const nextIndex = Math.max(0, Math.min(posters.length - 1, index));
  const image = card.querySelector(".reel-poster");
  const prev = card.querySelector(".reel-carousel-btn--prev");
  const next = card.querySelector(".reel-carousel-btn--next");
  const status = card.querySelector(".reel-carousel-status");
  const title = card.dataset.embedTitle || "Instagram";
  if (!image) return;

  card.dataset.carouselIndex = String(nextIndex);
  image.src = posters[nextIndex];
  image.alt = `${title}, foto ${nextIndex + 1} de ${posters.length}`;
  if (prev) prev.hidden = nextIndex === 0;
  if (next) next.hidden = nextIndex === posters.length - 1;
  if (status) status.textContent = `${nextIndex + 1} / ${posters.length}`;
}

function mountCarousel(card, stage, posters, title) {
  card._carouselPosters = posters;
  card.dataset.carousel = "true";
  card.dataset.carouselIndex = "0";
  stage.append(posterImage(posters[0], `${title}, foto 1 de ${posters.length}`));

  const prev = carouselButton("prev");
  const next = carouselButton("next");
  prev.hidden = true;
  prev.addEventListener("click", () => {
    showCarouselSlide(card, Number(card.dataset.carouselIndex || "0") - 1);
  });
  next.addEventListener("click", () => {
    showCarouselSlide(card, Number(card.dataset.carouselIndex || "0") + 1);
  });

  const status = document.createElement("p");
  status.className = "reel-carousel-status";
  status.setAttribute("aria-live", "polite");
  status.textContent = `1 / ${posters.length}`;

  stage.append(prev, next, status);
  stage.tabIndex = 0;
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-roledescription", "carrusel");
  stage.setAttribute("aria-label", `${title}: ${posters.length} fotos`);
  stage.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showCarouselSlide(card, Number(card.dataset.carouselIndex || "0") - 1);
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      showCarouselSlide(card, Number(card.dataset.carouselIndex || "0") + 1);
    }
  });
}

async function loadPublishedMedia(kind, code) {
  const endpoint = new URL("/api/instagram-media", window.location.origin);
  endpoint.searchParams.set("kind", kind);
  endpoint.searchParams.set("code", code);
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) return null;
  const data = await response.json();
  if (!data || data.ok !== true) return null;
  return {
    isVideo: Boolean(data.isVideo && data.videoUrl),
    videoUrl: safeMediaUrl(data.videoUrl),
  };
}

async function ensureVideoUrl(card) {
  if (card.dataset.videoUrl) return card.dataset.videoUrl;
  const media = await loadPublishedMedia(card.dataset.mediaKind, card.dataset.mediaCode);
  if (!media || !media.videoUrl) return "";
  card.dataset.videoUrl = media.videoUrl;
  return media.videoUrl;
}

function startPublishedVideo(card, videoUrl) {
  const poster = card.dataset.poster;
  const title = card.dataset.embedTitle || "Instagram";
  const permalink = card.dataset.permalink;
  if (!videoUrl || !permalink) return false;

  const video = document.createElement("video");
  video.className = "reel-video";
  video.src = videoUrl;
  video.poster = poster || "";
  video.controls = true;
  video.playsInline = true;
  video.preload = "auto";
  video.referrerPolicy = "no-referrer";
  video.setAttribute("playsinline", "");
  video.setAttribute("controlslist", "nodownload");
  video.title = title;

  const stage = card.querySelector(".reel-stage");
  if (!stage) return false;
  stage.replaceChildren(video);
  card.dataset.playing = "true";
  const playAttempt = video.play();
  if (playAttempt && typeof playAttempt.catch === "function") {
    playAttempt.catch(() => {});
  }
  return true;
}

async function playPublishedVideo(card) {
  if (card.dataset.playing === "true" || card.dataset.loading === "true") return;
  if (card.dataset.videoUrl) {
    startPublishedVideo(card, card.dataset.videoUrl);
    return;
  }

  card.dataset.loading = "true";
  const play = card.querySelector(".reel-play");
  if (play) play.disabled = true;
  const videoUrl = await ensureVideoUrl(card);
  card.dataset.loading = "false";
  if (!startPublishedVideo(card, videoUrl) && play) play.disabled = false;
}

function mountPosterCard(card) {
  const title = card.dataset.embedTitle || "Instagram";
  const permalink = card.dataset.permalink;
  const poster = card.dataset.poster;
  const kind = card.dataset.mediaKind;
  const posters = Array.isArray(card._carouselPosters) ? card._carouselPosters : [];
  if (!permalink) return;

  const stage = document.createElement("div");
  stage.className = "reel-stage";

  if (posters.length > 1) {
    mountCarousel(card, stage, posters, title);
  } else if (poster) {
    stage.append(posterImage(poster, title));
  }

  if (kind === "reel" || kind === "tv") {
    const play = document.createElement("button");
    play.type = "button";
    play.className = "reel-play";
    play.setAttribute("aria-label", `Reproducir ${title}`);
    play.addEventListener("click", () => {
      playPublishedVideo(card);
    });
    stage.append(play);
  }

  card.replaceChildren(stage, instagramLink(permalink));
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
  card.dataset.mediaKind = parsed.kind;
  card.dataset.mediaCode = parsed.code;
  const posters = reelPosters(reel);
  if (posters.length > 1) card._carouselPosters = posters;
  const poster = posters[0] || reelPoster(reel);
  if (poster) card.dataset.poster = poster;
  mountPosterCard(card);

  loadPublishedMedia(parsed.kind, parsed.code)
    .then((media) => {
      if (!media || !media.videoUrl) return;
      card.dataset.videoUrl = media.videoUrl;
      if (parsed.kind === "p" && !card.querySelector(".reel-play")) {
        const play = document.createElement("button");
        play.type = "button";
        play.className = "reel-play";
        play.setAttribute("aria-label", `Reproducir ${card.dataset.embedTitle || "vídeo"}`);
        play.addEventListener("click", () => {
          playPublishedVideo(card);
        });
        card.querySelector(".reel-stage")?.append(play);
      }
    })
    .catch(() => {});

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
}
