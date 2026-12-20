import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_SOURCE_FILE_BYTES,
  compressPhotosToWebp,
} from "../js/photo-compressor.js";

test("lista vacía no comprime nada", async () => {
  const result = await compressPhotosToWebp([]);
  assert.equal(result.ok, true);
  assert.equal(result.photos.length, 0);
});

test("ignora ficheros que no son image/*", async () => {
  const result = await compressPhotosToWebp([{ type: "application/pdf", size: 1200, name: "nota.pdf" }]);
  assert.equal(result.ok, true);
  assert.equal(result.photos.length, 0);
});

test("rechaza una foto por encima del tope previo sin decodificar", async () => {
  const result = await compressPhotosToWebp([
    { type: "image/jpeg", size: MAX_SOURCE_FILE_BYTES + 1, name: "enorme.jpg" },
  ]);
  assert.equal(result.ok, false);
  assert.match(result.error, /12 MB/);
  assert.equal(result.photos.length, 0);
});
