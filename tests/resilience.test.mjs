import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function read(rel) {
  return readFile(join(root, rel), "utf8");
}

test("el HTML deja contacto, disclaimer y redes sin JavaScript", async () => {
  const html = await read("index.html");
  assert.match(html, /tel:\+34689675467/);
  assert.match(html, /wa\.me\/34689675467/);
  assert.match(html, /albeirovillamizarmarquez@gmail.com/);
  assert.match(html, /data-phone><a href="tel:\+34689675467">689 67 54 67/);
  assert.match(html, /data-whatsapp><a href="https:\/\/wa\.me\/34689675467"/);
  assert.match(html, /data-legal-disclaimer>/);
  assert.match(html, /<noscript>/);
  assert.match(html, /instagram.com\/reformas_integrales_a.v.m/);
  assert.equal(html.includes("34653625848"), false);
});

test("si falla la config el asistente sigue y el aviso es usable", async () => {
  const app = await read("js/app.js");
  assert.match(app, /fetchJsonWithTimeout/);
  assert.match(app, /showConfigError/);
  assert.match(app, /mountChatbot/);
  assert.match(app, /Se mantienen los datos de contacto publicados/);
  assert.equal(app.includes("[PENDIENTE_WHATSAPP]"), false);
});

test("restoreState sobrevive a localStorage bloqueado", async () => {
  globalThis.localStorage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
    removeItem() {
      throw new Error("blocked");
    },
  };
  const { restoreState } = await import(`../js/chatbot.js?blocked=${Date.now()}`);
  const state = restoreState();
  assert.equal(state.step, "room");
  assert.equal(state.roomId, "");
});

test("el workflow de CI ejecuta arnés y smoke de cabeceras", async () => {
  const workflow = await read(".github/workflows/ci.yml");
  assert.match(workflow, /node tests\/run\.mjs/);
  assert.match(workflow, /node tests\/ci-smoke\.mjs/);
  assert.equal(/keepalive|supabase|secrets\./i.test(workflow), false);
});
