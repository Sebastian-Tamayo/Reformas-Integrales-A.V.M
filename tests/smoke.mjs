const BASE = (process.env.SMOKE_BASE_URL || "https://reformas-integrales-avm.vercel.app").replace(/\/$/, "");
const REQUIRE_RELEASE = process.env.SMOKE_REQUIRE_RELEASE === "1";
const PUBLIC_WA = "34689675467";
const DOSSIER_WA = "34689675467";

const failures = [];

function fail(message) {
  failures.push(message);
}

async function get(path) {
  const response = await fetch(`${BASE}${path}`, { redirect: "manual" });
  const body = await response.text();
  return { response, body, headers: response.headers };
}

function header(headers, name) {
  return headers.get(name) || "";
}

function assertHeader(headers, name, pattern, path) {
  const value = header(headers, name);
  if (!pattern.test(value)) {
    fail(`${path}: ${name} inesperada (${value || "vacía"})`);
  }
}

function assertSecurityHeaders(headers, path, { hsts }) {
  assertHeader(headers, "x-content-type-options", /^nosniff$/i, path);
  assertHeader(headers, "x-frame-options", /^SAMEORIGIN$/i, path);
  assertHeader(headers, "referrer-policy", /strict-origin-when-cross-origin/i, path);
  assertHeader(headers, "permissions-policy", /camera=\(self\)/i, path);
  assertHeader(headers, "permissions-policy", /microphone=\(\)/i, path);
  assertHeader(headers, "content-security-policy", /frame-ancestors 'self'/, path);
  if (REQUIRE_RELEASE) {
    assertHeader(headers, "content-security-policy", /default-src 'self'/, path);
    assertHeader(headers, "content-security-policy", /object-src 'none'/, path);
    assertHeader(headers, "content-security-policy", /https:\/\/www\.instagram\.com/, path);
  }
  if (hsts) {
    assertHeader(headers, "strict-transport-security", /max-age=/i, path);
  }
}

const home = await get("/");
if (home.response.status !== 200) fail(`/: status ${home.response.status}`);
assertSecurityHeaders(home.headers, "/", { hsts: BASE.startsWith("https://") });
if (!home.body.includes(`wa.me/${PUBLIC_WA}`)) fail("/: falta WhatsApp público");
if (!home.body.includes("689 67 54 67")) fail("/: falta teléfono publicado");
if (!home.body.includes("albeirovillamizarmarquez@gmail.com")) fail("/: falta email publicado");
if (home.body.includes("Créalo") || home.body.includes("652 391 831")) fail("/: aparecen datos de otro proyecto");
if (REQUIRE_RELEASE) {
  if (!home.body.includes('property="og:locale" content="es_ES"')) fail("/: falta og:locale");
  if (!home.body.includes('property="og:site_name" content="Reformas Integrales A.V.M"')) fail("/: falta og:site_name");
  if (!home.body.includes('id="privacy-dialog"')) fail("/: falta diálogo de privacidad");
  if (!home.body.includes('data-phone><a href="tel:+34689675467">689 67 54 67')) {
    fail("/: el pie no deja el teléfono usable sin JS");
  }
}

const robots = await get("/robots.txt");
if (robots.response.status !== 200) fail(`/robots.txt: status ${robots.response.status}`);
assertSecurityHeaders(robots.headers, "/robots.txt", { hsts: BASE.startsWith("https://") });
if (!robots.body.includes("Sitemap: https://reformas-integrales-avm.vercel.app/sitemap.xml")) {
  fail("/robots.txt: sitemap ausente");
}

const sitemap = await get("/sitemap.xml");
if (sitemap.response.status !== 200) fail(`/sitemap.xml: status ${sitemap.response.status}`);
assertSecurityHeaders(sitemap.headers, "/sitemap.xml", { hsts: BASE.startsWith("https://") });
if (!sitemap.body.includes("<loc>https://reformas-integrales-avm.vercel.app/</loc>")) {
  fail("/sitemap.xml: falta la URL canónica");
}

const assets = ["/assets/portada.webp", "/assets/logo.webp", "/data/site-config.json"];
if (REQUIRE_RELEASE) {
  assets.push(
    "/assets/reel-dglnoftnblo.webp",
    "/assets/post-cbu8fbixmi.webp",
    "/assets/post-cbu8fbixmi-02.webp",
    "/assets/post-cbu8fbixmi-03.webp",
    "/assets/post-cbu8fbixmi-04.webp",
    "/assets/post-cbu8fbixmi-05.webp",
    "/assets/post-cbu8fbixmi-06.webp",
    "/assets/post-cbu8fbixmi-07.webp",
    "/assets/post-cbu8fbixmi-08.webp",
    "/assets/post-cbu8fbixmi-09.webp",
    "/assets/post-cbu8fbixmi-10.webp",
    "/assets/guia-rapida-uso.jpg",
    "/guia-uso.html",
  );
  if (!home.body.includes("Ver guía de uso")) fail("/: falta el enlace Ver guía de uso");
  if (home.body.includes("guia-rapida-uso")) fail("/: la guía no debe incrustarse en la home");
}
for (const asset of assets) {
  const item = await get(asset);
  if (item.response.status !== 200) fail(`${asset}: status ${item.response.status}`);
}

const dossierJs = await get("/js/export-dossier.js");
if (dossierJs.response.status !== 200) fail("/js/export-dossier.js: status distinto de 200");
if (!dossierJs.body.includes(DOSSIER_WA)) fail("el dossier no usa 34689675467");
if (dossierJs.body.includes("34653625848")) fail("el dossier sigue usando 34653625848");

const missing = await get("/ruta-inexistente-avm");
if (missing.response.status !== 404) fail(`404: status ${missing.response.status}`);
assertSecurityHeaders(missing.headers, "/ruta-inexistente-avm", { hsts: BASE.startsWith("https://") });

const api = await get("/api/");
if (api.response.status !== 404) fail(`/api/: status ${api.response.status}, se esperaba 404`);

if (failures.length) {
  console.error(`Smoke falló contra ${BASE}`);
  failures.forEach((item) => console.error(`- ${item}`));
  process.exit(1);
}

console.log(`Smoke OK contra ${BASE}${REQUIRE_RELEASE ? " (contrato de esta rama)" : " (producción actual)"}`);
