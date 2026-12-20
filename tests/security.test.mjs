import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import {
  fetchJsonWithTimeout,
  readStorageJson,
  removeStorageKey,
  safeHttpsUrl,
  safeMailto,
  safeTelHref,
  safeWhatsAppHref,
  sanitizePlainText,
  writeStorageJson,
} from "../js/security.js";

test("sanitizePlainText quita controles y recorta", () => {
  assert.equal(sanitizePlainText("hola\u0000<script>", 20), "hola<script>");
  assert.equal(sanitizePlainText("abcdef", 3), "abc");
  assert.equal(sanitizePlainText(null), "");
});

test("safeMailto acepta el email publicado y rechaza esquemas raros", () => {
  assert.equal(safeMailto("albeirovillamizarmarquez@gmail.com"), "mailto:albeirovillamizarmarquez@gmail.com");
  assert.equal(safeMailto("javascript:alert(1)"), "");
  assert.equal(safeMailto("no-es-email"), "");
});

test("safeWhatsAppHref y safeTelHref usan solo dígitos", () => {
  assert.equal(safeWhatsAppHref("+34689675467"), "https://wa.me/34689675467");
  assert.equal(safeWhatsAppHref("+34653625848", "hola"), "https://wa.me/34653625848?text=hola");
  assert.equal(safeTelHref("+34689675467"), "tel:+34689675467");
  assert.equal(safeWhatsAppHref("javascript:alert(1)"), "");
  assert.equal(safeWhatsAppHref("123"), "");
});

test("safeHttpsUrl exige https y hosts permitidos", () => {
  const hosts = new Set(["instagram.com", "www.instagram.com"]);
  assert.equal(
    safeHttpsUrl("https://www.instagram.com/reformas_integrales_a.v.m/", hosts),
    "https://www.instagram.com/reformas_integrales_a.v.m/",
  );
  assert.equal(safeHttpsUrl("http://www.instagram.com/reformas_integrales_a.v.m/", hosts), "");
  assert.equal(safeHttpsUrl("https://evil.example/phish", hosts), "");
  assert.equal(safeHttpsUrl("javascript:alert(1)", hosts), "");
});

test("el almacenamiento bloqueado no rompe lectura ni escritura", () => {
  const blocked = {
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
  assert.equal(readStorageJson(blocked, "k", { ok: true }).ok, true);
  assert.equal(writeStorageJson(blocked, "k", { a: 1 }), false);
  assert.equal(removeStorageKey(blocked, "k"), false);
});

test("fetchJsonWithTimeout aborta si la red no responde", async () => {
  const server = createServer(() => {});
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await assert.rejects(
      () => fetchJsonWithTimeout(`http://127.0.0.1:${port}/config.json`, { timeoutMs: 80 }),
      /Tiempo de espera agotado/,
    );
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test("fetchJsonWithTimeout rechaza JSON que no es objeto", async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("[1,2,3]");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await assert.rejects(
      () => fetchJsonWithTimeout(`http://127.0.0.1:${port}/config.json`, { timeoutMs: 1000 }),
      /no es válida/,
    );
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});
