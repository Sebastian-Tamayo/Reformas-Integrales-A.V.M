import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function read(rel) {
  return readFile(join(root, rel), "utf8");
}

test("no hay innerHTML, eval ni secretos en el frontend", async () => {
  const files = (await readdir(join(root, "js"))).filter((name) => name.endsWith(".js"));
  for (const name of files) {
    const source = await read(`js/${name}`);
    assert.equal(source.includes("innerHTML"), false, `${name} usa innerHTML`);
    assert.equal(source.includes("insertAdjacentHTML"), false, `${name} usa insertAdjacentHTML`);
    assert.equal(source.includes("document.write"), false, `${name} usa document.write`);
    assert.equal(/\beval\s*\(/.test(source), false, `${name} usa eval`);
    assert.equal(/service_role|SUPABASE_|anonKey|api[_-]?key/i.test(source), false, `${name} parece tener un secreto`);
  }
});

test("vercel.json publica cabeceras de seguridad", async () => {
  const vercel = JSON.parse(await read("vercel.json"));
  const headers = Object.fromEntries(
    vercel.headers[0].headers.map((item) => [item.key, item.value]),
  );
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.match(headers["Permissions-Policy"], /microphone=\(\)/);
  assert.match(headers["Content-Security-Policy"], /default-src 'self'/);
  assert.match(headers["Content-Security-Policy"], /frame-ancestors 'self'/);
  assert.match(headers["Content-Security-Policy"], /object-src 'none'/);
  assert.match(headers["Content-Security-Policy"], /https:\/\/www\.instagram\.com/);
});

test("contacto público, dossier y config no inventan datos", async () => {
  const html = await read("index.html");
  const config = JSON.parse(await read("data/site-config.json"));
  const dossier = await read("js/export-dossier.js");

  assert.equal(config.brand.phoneDisplay, "689 67 54 67");
  assert.equal(config.brand.whatsappE164, "+34689675467");
  assert.equal(config.brand.email, "albeirovillamizarmarquez@gmail.com");
  assert.equal(JSON.stringify(config).includes("[PENDIENTE"), false);
  assert.match(html, /wa\.me\/34689675467/);
  assert.match(html, /tel:\+34689675467/);
  assert.match(dossier, /34689675467/);
  assert.equal(dossier.includes("34653625848"), false);
  assert.match(html, /data-open-privacy/);
  assert.match(html, /id="privacy-dialog"/);
  assert.match(html, /lang="es"/);
  assert.match(html, /href="#contenido"/);
  assert.match(html, /data-brand-owner>Albeiro/);
  assert.match(html, /data-phone><a href="tel:\+34689675467">689 67 54 67/);
  assert.match(html, /og:locale" content="es_ES"/);
  assert.match(html, /og:site_name" content="Reformas Integrales A.V.M"/);
  assert.match(html, /facebook.com\/profile.php\?id=61565026135822/);
  assert.match(html, /data-nav-toggle/);
  assert.match(html, /aria-controls="nav-principal"/);
  assert.match(html, /role="status"/);
  assert.match(html, /<noscript>/);
  assert.equal(html.includes("Créalo"), false);
  assert.equal(html.includes("Alexander Olaya"), false);
  assert.equal(html.includes("652 391 831"), false);
});

test("el asistente anuncia pasos y el envío exige consentimiento", async () => {
  const chatbot = await read("js/chatbot.js");
  const dossier = await read("js/export-dossier.js");
  assert.match(chatbot, /aria-live/);
  assert.match(chatbot, /assertive/);
  assert.match(dossier, /consentimiento_expediente/);
  assert.match(dossier, /website_url/);
  assert.match(dossier, /dossierSendDecision/);
});

test("los enlaces https de index.html con pestaña nueva llevan noopener", async () => {
  const html = await read("index.html");
  const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
  for (const tag of anchors) {
    if (!/target="_blank"/.test(tag)) continue;
    assert.match(tag, /rel="[^"]*noopener/);
    assert.match(tag, /rel="[^"]*noreferrer/);
  }
  assert.match(html, /href="guia-uso\.html" target="_blank" rel="noopener noreferrer"/);
});

test("la guía de uso se abre desde el planificador sin incrustar la imagen en la home", async () => {
  const html = await read("index.html");
  const guide = await read("guia-uso.html");
  const image = await readFile(join(root, "assets/guia-rapida-uso.jpg"));

  assert.match(html, /href="guia-uso\.html"[^>]*>Ver guía de uso</);
  assert.match(html, /id="herramientas"/);
  assert.equal(html.includes("guia-rapida-uso"), false);
  assert.equal(html.includes("assets/guia-rapida-uso"), false);
  assert.match(guide, /src="assets\/guia-rapida-uso\.jpg"/);
  assert.match(guide, /alt="Guía rápida de uso de Reformas Integrales A\.V\.M\./);
  assert.match(guide, /width="1752"/);
  assert.match(guide, /height="2336"/);
  assert.equal(image.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), true);
  assert.equal(image.length > 100000, true);
});

test("la primera publicación de Instagram publica las 10 fotos del carrusel", async () => {
  const config = JSON.parse(await read("data/site-config.json"));
  const first = config.socials.featuredReels[0];
  assert.equal(first.url, "https://www.instagram.com/p/C_bu8FbiXMI/");
  assert.equal(first.poster, "assets/post-cbu8fbixmi.webp");
  assert.equal(Array.isArray(first.posters), true);
  assert.equal(first.posters.length, 10);
  assert.equal(first.posters[0], first.poster);
  for (const poster of first.posters) {
    assert.match(poster, /^assets\/post-cbu8fbixmi(?:-\d{2})?\.webp$/);
    const bytes = await readFile(join(root, poster));
    assert.equal(bytes.subarray(0, 4).equals(Buffer.from("RIFF")), true, poster);
    assert.equal(bytes.subarray(8, 12).equals(Buffer.from("WEBP")), true, poster);
  }
  const embeds = await read("js/insta-embeds.js");
  assert.match(embeds, /Foto siguiente/);
  assert.match(embeds, /Foto anterior/);
  assert.match(embeds, /reel-carousel-btn--next/);
});

test("no hay package.json y la API solo resuelve medios publicados", async () => {
  await assert.rejects(() => read("package.json"));
  const apiFiles = await readdir(join(root, "api"));
  assert.deepEqual(apiFiles, ["instagram-media.js"]);
  const api = await read("api/instagram-media.js");
  assert.match(api, /www\.instagram\.com/);
  assert.equal(api.includes("innerHTML"), false);
});
