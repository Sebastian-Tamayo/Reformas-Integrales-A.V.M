import assert from "node:assert/strict";
import { test } from "node:test";

function memoryStorage(seed = {}) {
  const data = { ...seed };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

test("restoreState recorta textos manipulados y vuelve a validar", async () => {
  globalThis.localStorage = memoryStorage({
    "riavm-expediente-v1": JSON.stringify({
      step: "dossier",
      roomId: "cocina",
      shape: "rectangular",
      lengthM: "4.20",
      widthM: "3.10",
      heightM: "2.50",
      doors: [{ wallId: "south", widthM: "0.80", heightM: "2.03", offsetM: "0.20" }],
      windows: [],
      outlets: [],
      clientDetails: `${"x".repeat(900)}<script>`,
      removeItems: [`quitar-${"y".repeat(200)}`],
      installItems: ["poner"],
      scopeWanted: true,
      photoCount: 1,
    }),
  });

  const { restoreState } = await import("../js/chatbot.js");
  const state = restoreState();
  assert.equal(state.clientDetails.length, 800);
  assert.equal(state.removeItems[0].length, 120);
  assert.equal(state.step, "photos");
  assert.equal(state.photosNeedReattach, true);
});

test("JSON basura vuelve al estado inicial", async () => {
  globalThis.localStorage = memoryStorage({
    "riavm-expediente-v1": "{no-json",
  });
  const { restoreState } = await import(`../js/chatbot.js?basura=${Date.now()}`);
  const state = restoreState();
  assert.equal(state.step, "room");
  assert.equal(state.roomId, "");
});
