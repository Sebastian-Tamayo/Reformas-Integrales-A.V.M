const PENDING_MARK = "[PENDIENTE";

function isPending(value) {
  return typeof value !== "string" || value.trim() === "" || value.includes(PENDING_MARK);
}

function isLocalWebp(path) {
  if (typeof path !== "string") return false;
  const value = path.trim();
  if (!value || isPending(value)) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return false;
  if (value.startsWith("//") || value.includes("..")) return false;
  return value.toLowerCase().endsWith(".webp");
}

function makeImage(src, alt) {
  const img = document.createElement("img");
  img.src = src;
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  img.draggable = false;
  return img;
}

function pairSources(pair) {
  if (!pair || typeof pair !== "object") return null;
  const before = pair.before || pair.antes;
  const after = pair.after || pair.despues;
  if (!isLocalWebp(before) || !isLocalWebp(after)) return null;
  return { before: before.trim(), after: after.trim() };
}

function pairTitle(pair, index) {
  const title = pair && (pair.title || pair.titulo);
  return typeof title === "string" && title.trim() ? title.trim() : `Comparativa ${index + 1}`;
}

function setPosition(stage, range, value) {
  const next = Math.min(100, Math.max(0, Number(value)));
  range.value = String(next);
  stage.style.setProperty("--ba-pos", `${next}%`);
  range.setAttribute("aria-valuenow", String(Math.round(next)));
  range.setAttribute("aria-valuetext", `${Math.round(next)}% antes`);
}

function bindSlider(stage, range) {
  const applyFromClientX = (clientX) => {
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = ((clientX - rect.left) / rect.width) * 100;
    setPosition(stage, range, ratio);
  };

  range.addEventListener("input", () => {
    setPosition(stage, range, range.value);
  });

  stage.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    applyFromClientX(event.clientX);
  });

  stage.addEventListener("pointermove", (event) => {
    if (!stage.hasPointerCapture(event.pointerId)) return;
    applyFromClientX(event.clientX);
  });

  setPosition(stage, range, range.value || 50);
}

function buildSlider(pair, index) {
  const sources = pairSources(pair);
  if (!sources) return null;

  const title = pairTitle(pair, index);
  const article = document.createElement("article");
  article.className = "ba-slider card";

  const heading = document.createElement("h3");
  heading.textContent = title;

  const stage = document.createElement("div");
  stage.className = "ba-slider__stage";

  const afterImg = makeImage(sources.after, `${title}: después`);
  afterImg.className = "ba-slider__image ba-slider__image--after";

  const beforeClip = document.createElement("div");
  beforeClip.className = "ba-slider__before";
  const beforeImg = makeImage(sources.before, `${title}: antes`);
  beforeImg.className = "ba-slider__image ba-slider__image--before";
  beforeClip.append(beforeImg);

  const handle = document.createElement("div");
  handle.className = "ba-slider__handle";
  handle.setAttribute("aria-hidden", "true");

  const beforeLabel = document.createElement("span");
  beforeLabel.className = "ba-slider__label ba-slider__label--before";
  beforeLabel.textContent = "Antes";

  const afterLabel = document.createElement("span");
  afterLabel.className = "ba-slider__label ba-slider__label--after";
  afterLabel.textContent = "Después";

  const range = document.createElement("input");
  range.className = "ba-slider__range";
  range.type = "range";
  range.min = "0";
  range.max = "100";
  range.step = "1";
  range.value = "50";
  range.setAttribute("aria-label", `Comparar antes y después: ${title}`);
  range.setAttribute("aria-valuemin", "0");
  range.setAttribute("aria-valuemax", "100");

  stage.append(afterImg, beforeClip, handle, beforeLabel, afterLabel, range);
  article.append(heading, stage);
  bindSlider(stage, range);
  return article;
}

function setPortfolioVisible(visible) {
  const section = document.getElementById("antes-despues");
  const navLink = document.getElementById("nav-antes-despues");
  if (section) section.hidden = !visible;
  if (navLink) navLink.hidden = !visible;
}

export function mountBeforeAfter(pairs) {
  const root = document.querySelector("[data-before-after], [data-portfolio]");
  if (!root) return;

  const items = Array.isArray(pairs) ? pairs : [];
  const sliders = items
    .map((pair, index) => buildSlider(pair, index))
    .filter(Boolean);

  if (sliders.length === 0) {
    setPortfolioVisible(false);
    root.replaceChildren();
    return;
  }

  setPortfolioVisible(true);
  root.replaceChildren(...sliders);
}
