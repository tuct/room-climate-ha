// The dashboard cards: Room Climate's names, and Levoit ESPHome's for old dashboards.
import assert from "node:assert/strict";
import { test } from "node:test";

const defined = new Map();
globalThis.HTMLElement = class {};
globalThis.customElements = {
  get: (name) => defined.get(name),
  define: (name, cls) => {
    if (defined.has(name)) throw new Error(`${name} defined twice`);
    if ([...defined.values()].includes(cls)) throw new Error(`${name}: class used twice`);
    defined.set(name, cls);
  },
};
globalThis.window = globalThis;
await import("../custom_components/room_climate/frontend/room-climate-cards.js");

const KINDS = ["purifier", "group", "humidifier", "list"];

test("every card under Room Climate's name and Levoit ESPHome's", () => {
  for (const kind of KINDS) {
    const card = defined.get(`room-climate-${kind}-card`);
    const alias = defined.get(`levoit-${kind}-card`);
    assert.ok(card, kind);
    assert.ok(alias, `levoit-${kind}-card`);
    assert.ok(alias.prototype instanceof card, `${kind}: the alias is the same card`);
  }
});

test("the card picker offers Room Climate's names only", () => {
  assert.deepEqual(
    window.customCards.map((c) => c.type),
    KINDS.map((kind) => `room-climate-${kind}-card`),
  );
});

test("a second load (Levoit ESPHome's file first, or a reload) defines nothing twice", async () => {
  await import("../custom_components/room_climate/frontend/room-climate-cards.js?again");
  assert.equal(window.customCards.length, KINDS.length);
});
