import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePublicInstagramUrl, reelPosters } from "../js/insta-embeds.js";
import { parseInstagramEmbedHtml } from "../api/instagram-media.js";
import {
  DOSSIER_WHATSAPP_DIGITS,
  buildAiPhotoPrompt,
  buildDossierText,
  buildWhatsappHref,
} from "../js/export-dossier.js";

const dossier = {
  room: "Cocina",
  plan: {
    shape: "rectangular",
    lengthM: 4.2,
    widthM: 3.1,
    heightM: 2.5,
    doors: [{ wallId: "south", widthM: "0.80" }],
    windows: [],
    outlets: [],
  },
  metrics: { perimeterM: 14.6, areaM2: 13.02, heightM: 2.5 },
  photos: [],
  photoCount: 0,
  clientDetails: "<img src=x onerror=alert(1)>cajones",
};

test("el expediente abre WhatsApp al número de Albeiro", () => {
  assert.equal(DOSSIER_WHATSAPP_DIGITS, "34689675467");
  const href = buildWhatsappHref(dossier, {
    legalDisclaimer: "Plano 2D preliminar orientativo generado con datos del cliente — Sujeto a medición láser oficial en obra por Reformas Integrales A.V.M.",
  });
  assert.match(href, /^https:\/\/wa\.me\/34689675467\?text=/);
  assert.equal(href.includes("34653625848"), false);
  const text = decodeURIComponent(href.split("text=")[1]);
  assert.match(text, /Expediente técnico preliminar — Reformas Integrales A.V.M/);
  assert.match(text, /<img src=x onerror=alert\(1\)>cajones/);
  assert.match(text, /PASO FINAL/);
});

test("buildDossierText no interpreta HTML del cliente", () => {
  const text = buildDossierText(dossier);
  assert.equal(text.includes("<img src=x onerror=alert(1)>cajones"), true);
});

test("el prompt de IA pide editar la foto real con solo lo escrito por el cliente", () => {
  const scoped = {
    ...dossier,
    removeItems: ["Muebles antiguos", "Azulejo pared"],
    installItems: ["Mobiliario blanco / madera", "Paredes lisas"],
    clientDetails: "Encimera clara y fregadero bajo la ventana",
  };
  const prompt = buildAiPhotoPrompt(
    scoped.room,
    "Muebles antiguos, Azulejo pared",
    "Mobiliario blanco / madera, Paredes lisas",
    scoped.clientDetails,
  );
  const text = buildDossierText(scoped);

  assert.match(prompt, /Edita la foto real adjunta de esta Cocina/);
  assert.match(prompt, /No generes otra estancia ni otra imagen/);
  assert.match(prompt, /Conserva el encuadre, la perspectiva de cámara, la luz y las proporciones/);
  assert.match(prompt, /Deja igual todo lo que el cliente no pidió cambiar/);
  assert.match(prompt, /Quitar: Muebles antiguos, Azulejo pared/);
  assert.match(prompt, /Poner: Mobiliario blanco \/ madera, Paredes lisas/);
  assert.match(prompt, /Detalles: Encimera clara y fregadero bajo la ventana/);
  assert.match(prompt, /No inventes materiales, marcas, colores, muebles ni acabados/);
  assert.match(prompt, /vista orientativa/);
  assert.match(prompt, /No es un presupuesto ni una medición/);
  assert.equal(prompt.includes("reforma realista en España"), false);
  assert.equal(prompt.includes("Acabados de obra realistas"), false);

  assert.match(text, /--- PROMPT IA \(USO EQUIPO A\.V\.M\) ---/);
  assert.match(text, /--- FIN PROMPT IA ---/);
  assert.equal(text.includes(prompt), true);
  assert.equal(DOSSIER_WHATSAPP_DIGITS, "34689675467");
});

test("el prompt de IA no inventa detalles si el cliente no los escribió", () => {
  const text = buildDossierText({
    ...dossier,
    clientDetails: "",
    removeItems: ["Gotelé"],
    installItems: ["Paredes lisas blanco cálido"],
  });
  assert.match(text, /Detalles: El cliente no añadió detalles extra\. No inventes acabados\./);
  assert.equal(text.includes("Especifica tus detalles:"), false);
});

test("parsePublicInstagramUrl solo acepta permalinks https de Instagram", () => {
  const parsed = parsePublicInstagramUrl("https://www.instagram.com/reel/DglNoFtNblO/");
  assert.equal(parsed.embedUrl, "https://www.instagram.com/reel/DglNoFtNblO/embed");
  assert.equal(parsed.code, "DglNoFtNblO");
  assert.equal(parsePublicInstagramUrl("http://www.instagram.com/p/C_bu8FbiXMI/"), null);
  assert.equal(parsePublicInstagramUrl("https://evil.example/p/C_bu8FbiXMI/"), null);
  assert.equal(parsePublicInstagramUrl("javascript:alert(1)"), null);
  assert.equal(parsePublicInstagramUrl("https://www.instagram.com/p/C_bu8FbiXMI/")?.permalink, "https://www.instagram.com/p/C_bu8FbiXMI/");
  assert.equal(parsePublicInstagramUrl("https://www.instagram.com/stories/foo/"), null);
  assert.equal(parsePublicInstagramUrl("[PENDIENTE_REEL]"), null);
});

test("reelPosters acepta el carrusel local y rechaza rutas ajenas", () => {
  assert.deepEqual(
    reelPosters({
      poster: "assets/post-cbu8fbixmi.webp",
      posters: [
        "assets/post-cbu8fbixmi.webp",
        "assets/post-cbu8fbixmi-02.webp",
        "https://evil.example/x.webp",
        "../secret.webp",
      ],
    }),
    ["assets/post-cbu8fbixmi.webp", "assets/post-cbu8fbixmi-02.webp"],
  );
  assert.deepEqual(reelPosters({ poster: "assets/reel-dglnoftnblo.webp" }), [
    "assets/reel-dglnoftnblo.webp",
  ]);
});

test("parseInstagramEmbedHtml saca el vídeo y la portada publicados", () => {
  const html =
    '<html><script>"contextJSON":"{\\"gql_data\\":{\\"shortcode_media\\":{\\"is_video\\":true,\\"video_url\\":\\"https://scontent-iad3-2.cdninstagram.com/o1/v/t2/video.mp4\\",\\"display_url\\":\\"https://scontent-iad6-1.cdninstagram.com/v/t51/poster.jpg\\"}}}"</script></html>';
  const media = parseInstagramEmbedHtml(html);
  assert.equal(media.isVideo, true);
  assert.match(media.videoUrl, /^https:\/\/scontent-iad3-2\.cdninstagram\.com\//);
  assert.match(media.posterUrl, /^https:\/\/scontent-iad6-1\.cdninstagram\.com\//);
  assert.equal(parseInstagramEmbedHtml("<html></html>"), null);
});
