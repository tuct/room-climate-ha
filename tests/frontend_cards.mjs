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

const KINDS = ["purifier", "room", "group", "humidifier", "list"];
const OLD_KINDS = ["purifier", "group", "humidifier", "list"]; // Levoit ESPHome's cards

test("every card under Room Climate's name and Levoit ESPHome's", () => {
  assert.ok(defined.get("room-climate-room-card"));
  assert.equal(defined.get("levoit-room-card"), undefined);
  for (const kind of OLD_KINDS) {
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

// a card on fake states, rendered as the browser would
const ROOM = {
  id: "r1", name: "Living room", area_id: "living_room", purifiers: ["fan.bedroom"], humidifiers: ["humidifier.office"],
  entities: { fan: "fan.living_room", humidifier: "humidifier.living_room", air_quality: "sensor.living_room_air_quality",
    temperature: "sensor.living_room_temperature", humidity: "sensor.living_room_humidity",
    pm25: "sensor.living_room_pm2_5", room_aqi: "sensor.living_room_aqi" },
};
const STATES = {
  "fan.living_room": ["on", { preset_mode: "Quiet", percentage: 40 }],
  "humidifier.living_room": ["on", { mode: "Auto", humidity: 50, level: 3 }],
  "sensor.living_room_air_quality": ["1"],
  "sensor.living_room_temperature": ["21.43", { unit_of_measurement: "°C", sensors: ["a", "b"], min: 20.8, max: 22.1 }],
  "sensor.living_room_humidity": ["44", { unit_of_measurement: "%", sensors: ["c"], min: 44, max: 44 }],
  "sensor.living_room_pm2_5": ["7", { unit_of_measurement: "µg/m³", sensors: ["d"] }],
  "sensor.living_room_aqi": ["29", { category: "good", main_pollutant: "pm25" }],
  "fan.bedroom": ["on", { percentage: 25, percentage_step: 25 }],
};

function card(kind, config) {
  const Card = defined.get(`room-climate-${kind}-card`);
  const c = Object.create(Card.prototype);
  const root = { innerHTML: "" };
  Object.defineProperty(c, "shadowRoot", { value: root });
  c._snap = { rooms: [ROOM], purifiers: [{ entity_id: "fan.bedroom", title: "Bedroom purifier" }], humidifiers: [], groups: [] };
  c._hass = { states: {}, areas: { living_room: { name: "Living room" } } };
  for (const [id, [state, attributes = {}]] of Object.entries(STATES))
    c._hass.states[id] = { entity_id: id, state, attributes };
  const calls = [];
  c._hass.callService = (domain, service, data) => calls.push([`${domain}.${service}`, data]);
  c._config = config;
  c._render();
  return { c, root, calls };
}

test("the room card: values with their range, the AQI, both modes and the target", () => {
  const { root } = card("room", { area: "living_room" });
  const html = root.innerHTML;
  assert.match(html, /Living room/);
  assert.match(html, /21\.4<small>°C<\/small><\/b><span class="trunc">Temperature · 20\.8–22\.1/);
  assert.match(html, /44<small>%<\/small><\/b><span class="trunc">Humidity<\/span>/);
  assert.match(html, /AQI <b>29<\/b> · Good/);
  // the air quality, then the level the purifiers run at: never one word for both
  assert.match(html, /Air quality · <span class="dot q1"><\/span> Good/);
  assert.match(html, /Level 2 of 5/);
  assert.doesNotMatch(html, /Level 2 · Good/);
  assert.match(html, /class="on" aria-pressed="true" data-act="aq" data-value="Quiet"/);
  assert.match(html, /Humidifying · level 3/);
  assert.match(html, /class="on" aria-pressed="true" data-act="hum" data-value="Auto"/);
  assert.match(html, /data-act="target" data-value="49"/);
  assert.match(html, /<span>50 %<\/span>/);
});

test("the room card's show and controls, and its services", () => {
  const { c, root, calls } = card("room", { area: "living_room", show: ["pm25"], controls: ["humidity"] });
  assert.doesNotMatch(root.innerHTML, /Temperature|AQI <b>|data-act="aq"/);
  assert.match(root.innerHTML, /PM2\.5/);
  const click = (act, value) => c._onClick({ target: { closest: () => ({ dataset: { act, value } }) } });
  click("hum", "off");
  click("hum", "Manual");
  click("target", "51");
  click("aq", "off");
  click("aq", "Fast");
  assert.deepEqual(calls, [
    ["humidifier.turn_off", { entity_id: "humidifier.living_room" }],
    ["humidifier.set_mode", { entity_id: "humidifier.living_room", mode: "Manual" }],
    ["humidifier.set_humidity", { entity_id: "humidifier.living_room", humidity: 51 }],
    ["fan.turn_off", { entity_id: "fan.living_room" }],
    ["fan.set_preset_mode", { entity_id: "fan.living_room", preset_mode: "Fast" }],
  ]);
});

test("the room card: an area without a room says so", () => {
  const { root } = card("room", { area: "garage" });
  assert.match(root.innerHTML, /garage has no Room Climate room/);
});

test("the list card lists rooms, their purifiers under them", () => {
  const { c, root } = card("list", { items: "all" });
  c._size = () => ({ rows: 0, columns: 12 });
  c._render();
  assert.match(root.innerHTML, /Living room/);
  assert.match(root.innerHTML, /lrow sub[^]*Bedroom purifier/);
});
