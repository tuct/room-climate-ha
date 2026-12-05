// The panel on Room Climate's data: room_climate/devices, no Add device, no builds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

const BEDROOM = {
  id: "dev1",
  kind: "purifier",
  name: "bedroom-purifier",
  title: "Bedroom purifier",
  model: "CORE300S",
  online: true,
  controls: { "fan.fan": "fan.bedroom", "sensor.pm25": "sensor.bedroom_pm25" },
  names_from_config: false,
  supported: true,
  filter: "sensor.bedroom_filter",
  humidifier: null,
  update: "update.bedroom_firmware",
  photo_url: "https://raw.githubusercontent.com/tuct/levoit/main/docs/images/devices/levoit-core300s.jpg",
};

function panel(devices, states = {}) {
  const p = Object.create(Panel.prototype);
  p._data = { devices };
  p._groups = { groups: [], purifiers: [], dismissed_areas: [] };
  p._route = { prefix: "/room-climate", path: "" };
  p._hass = { states: {} };
  for (const [entityId, [state, attributes = {}]] of Object.entries(states))
    p._hass.states[entityId] = { entity_id: entityId, state, attributes };
  p._histHidden = new Set();
  return p;
}

const RUNNING = {
  "fan.bedroom": ["on", { percentage: 50, percentage_step: 25, preset_modes: ["Manual", "Auto"] }],
  "sensor.bedroom_pm25": ["7", { unit_of_measurement: "µg/m³" }],
  "sensor.bedroom_filter": ["62.4", { unit_of_measurement: "%" }],
};

test("a device card: its photo, live filter and page link", () => {
  const html = panel([BEDROOM], { ...RUNNING, "update.bedroom_firmware": ["off"] })._overview();
  assert.match(html, /Bedroom purifier/);
  assert.match(html, /levoit-core300s\.jpg/);
  assert.match(html, /Filter 62 % left/);
  assert.match(html, /data-path="\/room-climate\/device\/bedroom-purifier"/);
  assert.doesNotMatch(html, />Update</);
});

test("an update from Levoit ESPHome's update entity links to its Updates page", () => {
  const html = panel([BEDROOM], { ...RUNNING, "update.bedroom_firmware": ["on"] })._overview();
  assert.match(html, /data-path="\/levoit-esphome\/config"[^>]*>Update</);
});

test("no devices: says how they are found, offers no Add device", () => {
  const html = panel([])._overview();
  assert.match(html, /No purifier or humidifier found yet/);
  assert.doesNotMatch(html, /Add device/);
});

test("the device page comes from the devices list, and follows it", () => {
  const p = panel([BEDROOM], RUNNING);
  p._loadHistory = () => {};
  p._pageName = "bedroom-purifier";
  p._syncPage();
  assert.equal(p._page, BEDROOM);
  assert.equal(p._pageError, null);
  p._data = { devices: [] };
  p._syncPage();
  assert.equal(p._page, null);
  assert.match(p._pageError, /bedroom-purifier/);
});

test("routes: overview, a device, the groups; old routes are the overview", () => {
  const p = panel([BEDROOM], RUNNING);
  p._loadHistory = () => {};
  const go = (path) => {
    p.route = { prefix: "/room-climate", path };
    return p._view;
  };
  assert.equal(go(""), "overview");
  assert.equal(go("/device/bedroom-purifier"), "device");
  assert.equal(p._page, BEDROOM);
  assert.equal(go("/groups"), "groups");
  assert.equal(go("/groups/g1"), "groupdetail");
  assert.equal(go("/groups/g1/edit"), "group");
  assert.equal(go("/config"), "overview");
  assert.equal(go("/add"), "overview");
});

test("only Room Climate's commands", () => {
  const source = readFileSync(
    new URL("../custom_components/room_climate/frontend/room-climate-panel.js", import.meta.url),
    "utf8",
  );
  const types = [...source.matchAll(/type: "([a-z_]+\/[a-z_/]+)"/g)].map((m) => m[1]);
  assert.ok(types.length > 0);
  for (const type of types) assert.match(type, /^(room_climate\/|history\/|recorder\/)/, type);
});

// Every view rendered whole, as the browser would: no exception, the right page.
const GROUP = {
  id: "g1", name: "Living room", area_id: null, enabled: true,
  members: ["fan.bedroom", "fan.living"],
  sensors: [{ entity_id: "sensor.bedroom_pm25", type: "pm25", source: "auto" }],
  removed_sensors: [], combine: { pm1: "max", pm25: "max", pm10: "max", aqi: "max" },
  thresholds: { pm1: [12, 35, 55], pm25: [12, 35, 55], pm10: [55, 155, 255] },
  rise: { enabled: true, pm25: 20, window_min: 5 }, hold_min: 2, turn_on: true,
  respect_manual: true, manual_pause_min: 30, mode: "auto", manual_level: 1, member_speeds: {},
  state: {
    status: "in_control", level: 1, reason: "PM2.5 7 µg/m³ (PM 2.5)", worst: "sensor.bedroom_pm25",
    worst_type: "pm25", rising: null, sensor_levels: { "sensor.bedroom_pm25": 1 },
    members: [
      { entity_id: "fan.bedroom", speed: 1, in_control: true, paused_until: null },
      { entity_id: "fan.living", speed: null, in_control: false, paused_until: "2026-12-05T12:00:00+00:00" },
    ],
    air_quality: 1, air_quality_sensor: "sensor.bedroom_pm25", air_quality_levels: {},
    values: { pm25: { value: 7, level: 1, how: "max", sensors: ["sensor.bedroom_pm25"] } },
    cadr: { value: null, sensors: [] },
  },
  entities: { fan: "fan.living_room", level: "sensor.living_room_level", pm25: "sensor.living_room_pm2_5" },
};
const PURIFIERS = [
  { entity_id: "fan.bedroom", name: "bedroom-purifier", title: "Bedroom purifier", model: "CORE300S",
    photo_url: BEDROOM.photo_url, device_id: "dev1", area_id: null, speeds: 4, sleep: true,
    sensors: [{ entity_id: "sensor.bedroom_pm25", type: "pm25" }], cadr: null, group_id: "g1" },
  { entity_id: "fan.living", name: "living-purifier", title: "Living purifier", model: null,
    photo_url: null, device_id: "dev2", area_id: null, speeds: 3, sleep: false,
    sensors: [], cadr: null, group_id: "g1" },
];
const HUMIDIFIER = {
  ...BEDROOM, id: "dev3", kind: "humidifier", name: "office-humidifier", title: "Office humidifier",
  model: "OASISMIST450S", filter: null, update: null, humidifier: "humidifier.office",
  controls: { "fan.humidifier": "fan.office", "number.humidity_target": "number.office_target",
    "sensor.humidity": "sensor.office_humidity", "binary_sensor.water_tank_empty": "binary_sensor.office_tank" },
};

function rendered(path) {
  const p = panel([BEDROOM, HUMIDIFIER], {
    ...RUNNING,
    "fan.living": ["off", { percentage: 0, percentage_step: 100 / 3 }],
    "fan.office": ["on", { preset_mode: "Auto", preset_modes: ["Manual", "Auto"], percentage: 33, percentage_step: 100 / 3 }],
    "number.office_target": ["50", { min: 40, max: 80, step: 1 }],
    "sensor.office_humidity": ["44", { unit_of_measurement: "%" }],
    "binary_sensor.office_tank": ["off"],
    "humidifier.office": ["on", { out_of_water: false }],
    "update.bedroom_firmware": ["on"],
  });
  p._groups = { groups: [GROUP], purifiers: PURIFIERS, dismissed_areas: [] };
  p._hass.areas = {};
  p._hass.callWS = () => new Promise(() => {}); // no answers: only what renders at once
  p._historyRange = "day";
  p._seen = {};
  p.toggleAttribute = () => {};
  const root = { innerHTML: "", activeElement: null, querySelector: () => null, querySelectorAll: () => [] };
  Object.defineProperty(p, "shadowRoot", { value: root });
  p._loadHistory = () => {};
  p.route = { prefix: "/room-climate", path };
  return root.innerHTML;
}

test("every view renders", () => {
  const overview = rendered("");
  assert.match(overview, /Bedroom purifier/);
  assert.match(overview, /Office humidifier/);
  assert.match(overview, />Purifier groups</);
  assert.doesNotMatch(overview, /Updates &amp; config<\/button>|Add device|Device Builder/);

  const purifier = rendered("/device/bedroom-purifier");
  assert.match(purifier, /class="title">Bedroom purifier/);
  assert.match(purifier, /\/config\/devices\/device\/dev1/);
  assert.match(purifier, /Living room/); // its group's banner

  const humidifier = rendered("/device/office-humidifier");
  assert.match(humidifier, /class="title">Office humidifier/);
  assert.match(humidifier, /number\.office_target/);

  assert.match(rendered("/groups"), /Living room/);
  assert.match(rendered("/groups/g1"), /Purifier group · 2 purifiers/);
  assert.match(rendered("/groups/g1/edit"), /data-action="ed-save"/);
  assert.match(rendered("/groups/new"), /New group/);
  assert.match(rendered("/device/gone"), /No device gone found/);
});
