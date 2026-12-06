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
  source: "levoit_esphome",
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
  p._rooms = { rooms: [], purifiers: [], humidifiers: [], dismissed_areas: [] };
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

test("routes: the rooms first, the devices, a device; old routes are the rooms", () => {
  const p = panel([BEDROOM], RUNNING);
  p._loadHistory = () => {};
  const go = (path) => {
    p.route = { prefix: "/room-climate", path };
    return p._view;
  };
  assert.equal(go(""), "rooms");
  assert.equal(go("/devices"), "overview");
  assert.equal(go("/device/bedroom-purifier"), "device");
  assert.equal(p._page, BEDROOM);
  assert.equal(go("/rooms"), "rooms");
  assert.equal(go("/rooms/r1"), "roomdetail");
  assert.equal(p._detailId, "r1");
  assert.equal(go("/rooms/r1/edit"), "room");
  assert.equal(go("/rooms/new/kitchen"), "room");
  assert.equal(p._roomKey, "new/kitchen");
  // the purifier groups' routes are the rooms'
  assert.equal(go("/groups"), "rooms");
  assert.equal(go("/groups/r1"), "roomdetail");
  assert.equal(go("/groups/r1/edit"), "room");
  assert.equal(go("/config"), "rooms");
  assert.equal(go("/add"), "rooms");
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
const ROOM = {
  id: "r1", name: "Living room", area_id: "living_room", enabled: true,
  purifiers: ["fan.bedroom", "fan.living"],
  sensors: [
    { entity_id: "sensor.bedroom_pm25", type: "pm25", source: "auto" },
    { entity_id: "sensor.office_humidity", type: "humidity", source: "auto" },
    { entity_id: "sensor.living_temperature", type: "temperature", source: "manual" },
  ],
  removed_sensors: [],
  combine: { pm1: "max", pm25: "max", pm10: "max", aqi: "max", temperature: "avg", humidity: "avg" },
  thresholds: { pm1: [12, 35, 55], pm25: [12, 35, 55], pm10: [55, 155, 255] }, levels_from: "thresholds",
  rise: { enabled: true, pm25: 20, window_min: 5 }, hold_min: 2, turn_on: true,
  respect_manual: true, manual_pause_min: 30, aq_mode: "quiet", member_speeds: {},
  humidifiers: ["humidifier.office", "switch.mist_plug"], hum_enabled: true, hum_mode: "auto", hum_target: 50,
  hum_steps: [3, 6, 10], mist_ranges: {}, warm_levels: {}, hum_hold_min: 2, hum_turn_on: true,
  hum_respect_manual: true, hum_manual_pause_min: 30,
  state: {
    status: "in_control", aq_mode: "quiet", level: 1, sensor_level: 2, override_until: null,
    reason: "PM2.5 7 µg/m³ (PM 2.5) · Quiet", worst: "sensor.bedroom_pm25",
    worst_type: "pm25", rising: null, sensor_levels: { "sensor.bedroom_pm25": 1 },
    members: [
      { entity_id: "fan.bedroom", speed: 1, in_control: true, paused_until: null },
      { entity_id: "fan.living", speed: null, in_control: false, paused_until: "2026-12-05T12:00:00+00:00" },
    ],
    air_quality: 1, air_quality_sensor: "sensor.bedroom_pm25", air_quality_levels: {},
    values: {
      pm25: { value: 7, level: 1, how: "max", sensors: ["sensor.bedroom_pm25"], min: 7, max: 7, avg: 7 },
      humidity: { value: 44, level: null, how: "avg", sensors: ["sensor.office_humidity"], min: 44, max: 44, avg: 44 },
      temperature: { value: 21.43, level: null, how: "avg", sensors: ["sensor.living_temperature", "sensor.office_temperature"], min: 20.8, max: 22.1, avg: 21.43 },
    },
    cadr: { value: null, sensors: [] },
    aqi: { value: 29, category: "good", main_pollutant: "pm25", pm25_aqi: 29, pm10_aqi: null },
    humidity: {
      status: "in_control", mode: "auto", target: 50, humidity: 44, level: 3,
      reason: "Room 44 %, 6 % below the target 50 %",
      units: [
        { entity_id: "humidifier.office", step: 7, in_control: true, paused_until: null },
        { entity_id: "switch.mist_plug", step: true, in_control: true, paused_until: null },
      ],
    },
  },
  entities: { fan: "fan.living_room", level: "sensor.living_room_level", pm25: "sensor.living_room_pm2_5",
    humidity: "sensor.living_room_humidity", room_aqi: "sensor.living_room_aqi" },
};
const PURIFIERS = [
  { entity_id: "fan.bedroom", name: "bedroom-purifier", title: "Bedroom purifier", model: "CORE300S",
    photo_url: BEDROOM.photo_url, device_id: "dev1", area_id: "living_room", speeds: 4, sleep: true,
    sensors: [{ entity_id: "sensor.bedroom_pm25", type: "pm25" }], cadr: null, room_id: "r1" },
  { entity_id: "fan.living", name: "living-purifier", title: "Living purifier", model: null,
    photo_url: null, device_id: "dev2", area_id: null, speeds: 3, sleep: false,
    sensors: [], cadr: null, room_id: "r1" },
  { entity_id: "fan.kitchen", name: "kitchen-purifier", title: "Kitchen purifier", model: "CORE200S",
    photo_url: null, device_id: "dev4", area_id: "kitchen", speeds: 3, sleep: true,
    sensors: [], cadr: null, room_id: null },
];
const HUMIDIFIERS = [
  { entity_id: "humidifier.office", name: "office-humidifier", title: "Office humidifier", model: "OASISMIST450S",
    photo_url: null, device_id: "dev3", area_id: "living_room", fan: "fan.office", speeds: 9, sleep: true,
    warm: true, sensors: [{ entity_id: "sensor.office_humidity", type: "humidity" }], room_id: "r1" },
];
const HUMIDIFIER = {
  ...BEDROOM, id: "dev3", kind: "humidifier", name: "office-humidifier", title: "Office humidifier",
  model: "OASISMIST450S", filter: null, update: null, humidifier: "humidifier.office",
  controls: { "fan.humidifier": "fan.office", "number.humidity_target": "number.office_target",
    "sensor.humidity": "sensor.office_humidity", "binary_sensor.water_tank_empty": "binary_sensor.office_tank" },
};

const AREAS = {
  living_room: { area_id: "living_room", name: "Living room" },
  kitchen: { area_id: "kitchen", name: "Kitchen" },
};

function renderer(path) {
  const p = panel([BEDROOM, HUMIDIFIER], {
    ...RUNNING,
    "fan.living": ["off", { percentage: 0, percentage_step: 100 / 3 }],
    "fan.office": ["on", { preset_mode: "Manual", preset_modes: ["Manual", "Sleep", "Auto"], percentage: 78, percentage_step: 100 / 9 }],
    "number.office_target": ["50", { min: 40, max: 80, step: 1 }],
    "sensor.office_humidity": ["44", { unit_of_measurement: "%" }],
    "sensor.living_temperature": ["21.4", { unit_of_measurement: "°C", device_class: "temperature" }],
    "binary_sensor.office_tank": ["off"],
    "humidifier.office": ["on", { out_of_water: false }],
    "switch.mist_plug": ["on", { friendly_name: "Mist plug" }],
    "update.bedroom_firmware": ["on"],
  });
  p._rooms = { rooms: [ROOM], purifiers: PURIFIERS, humidifiers: HUMIDIFIERS, dismissed_areas: [] };
  p._hass.areas = AREAS;
  p._hass.callWS = () => new Promise(() => {}); // no answers: only what renders at once
  p._historyRange = "day";
  p._seen = {};
  p.toggleAttribute = () => {};
  const root = { innerHTML: "", activeElement: null, querySelector: () => null, querySelectorAll: () => [] };
  Object.defineProperty(p, "shadowRoot", { value: root });
  p._loadHistory = () => {};
  p.route = { prefix: "/room-climate", path };
  return [p, root];
}

function rendered(path) {
  return renderer(path)[1].innerHTML;
}

test("every view renders", () => {
  const rooms = rendered("");
  assert.match(rooms, />Rooms</);
  assert.match(rooms, /Living room/);
  assert.doesNotMatch(rooms, /Purifier groups/);

  const overview = rendered("/devices");
  assert.match(overview, /Bedroom purifier/);
  assert.match(overview, /Office humidifier/);
  assert.match(overview, />Devices</);
  assert.doesNotMatch(overview, /Updates &amp; config<\/button>|Add device|Device Builder/);

  const purifier = rendered("/device/bedroom-purifier");
  assert.match(purifier, /class="title">Bedroom purifier/);
  assert.match(purifier, /\/config\/devices\/device\/dev1/);
  assert.match(purifier, /In the room <b>Living room<\/b>/);
  assert.match(purifier, /data-path="\/room-climate\/devices"/); // back to all devices

  const humidifier = rendered("/device/office-humidifier");
  assert.match(humidifier, /class="title">Office humidifier/);
  assert.match(humidifier, /number\.office_target/);
  assert.match(humidifier, /In the room <b>Living room<\/b>/);

  assert.match(rendered("/rooms/r1"), /Room · 2 purifiers · 2 humidifiers/);
  assert.match(rendered("/rooms/r1/edit"), /data-action="ed-save"/);
  assert.match(rendered("/rooms/new"), /New room/);
  assert.match(rendered("/device/gone"), /No device gone found/);
});

test("a room's card: values, both modes with Off, the target, its devices", () => {
  const html = rendered("");
  assert.match(html, /AQI <b>29<\/b> · Good/);
  assert.match(html, /21\.4<\/b><span>°C/);
  assert.match(html, /Temperature<\/div><div class="rc-tl">20\.8–22\.1/);
  for (const mode of ["off", "manual", "quiet", "normal", "fast"])
    assert.match(html, new RegExp(`data-action="room-aq" data-id="r1" data-value="${mode}"`));
  assert.match(html, /class="seg sm on" aria-pressed="true" data-action="room-aq" data-id="r1" data-value="quiet"/);
  assert.match(html, /Quiet · level 1 of 4/);
  assert.match(html, /data-action="room-hum" data-id="r1" data-value="auto"/);
  assert.match(html, /Target 50 %/);
  assert.match(html, /data-action="room-target" data-id="r1" data-value="49"/);
  assert.match(html, /Humidifying · level 3 of 4/);
  assert.match(html, /Office humidifier<\/a><span class="accent">Mist 7/);
  assert.match(html, /Mist plug<\/span><span class="accent">On/);
});

test("suggested from the areas: a purifier in no room, in an area without a room", () => {
  const html = rendered("");
  assert.match(html, /Suggested from your areas/);
  assert.match(html, /Kitchen purifier/);
  assert.match(html, /data-path="\/room-climate\/rooms\/new\/kitchen"/);
});

test("Off switches the control off, a mode switches it on", async () => {
  const [p] = renderer("");
  const sent = [];
  p._hass.callWS = (msg) => {
    sent.push(msg);
    return Promise.resolve({});
  };
  const click = (data) => p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: data } : null) } });
  await click({ action: "room-aq", id: "r1", value: "off" });
  await click({ action: "room-aq", id: "r1", value: "fast" });
  await click({ action: "room-hum", id: "r1", value: "off" });
  await click({ action: "room-target", id: "r1", value: "51" });
  assert.deepEqual(
    sent.map((m) => [m.type, m.room.enabled, m.room.aq_mode, m.room.hum_enabled, m.room.hum_target]),
    [
      ["room_climate/rooms/save", false, "quiet", true, 50],
      ["room_climate/rooms/save", true, "fast", true, 50],
      ["room_climate/rooms/save", true, "quiet", false, 50],
      ["room_climate/rooms/save", true, "quiet", true, 51],
    ],
  );
  // the room's state and entities are not sent; only sensors added by hand
  assert.equal(sent[0].room.state, undefined);
  assert.deepEqual(sent[0].room.sensors.map((s) => s.entity_id), ["sensor.living_temperature"]);
});

test("a room's page: modes, AQI, values with their range, devices and sensors", () => {
  const html = rendered("/rooms/r1");
  assert.match(html, /Quiet · Level 1 · Very good/);
  assert.match(html, /Room AQI · mostly PM2\.5/);
  assert.match(html, /min 20\.8 · max 22\.1/);
  assert.match(html, /Average of 2/);
  assert.match(html, /On\/off humidifier/);
  assert.match(html, /Changed by hand · until/);
  assert.match(html, /<h2>Sensors<\/h2>/);
  assert.match(html, /sensor\.living_temperature/);
});

test("the editor: devices, sensors, the purifiers' and the humidifiers' settings", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  p._edit.preview = {
    level: 1, sensor_level: 2, reason: "PM2.5 7", aqi: { value: 29, category: "good" },
    types: [{ type: "pm25", value: 7, level: 1, sensors: ["sensor.bedroom_pm25"] }],
    sensors: [{ entity_id: "sensor.bedroom_pm25", type: "pm25", source: "auto", value: 7, level: 1 }],
    members: [{ entity_id: "fan.bedroom", speeds: 4, speed: 1 }, { entity_id: "fan.living", speeds: 3, speed: 1 }],
    humidity: { humidity: 44, deficit: 6, level: 3, units: [
      { entity_id: "humidifier.office", step: 7, warm: 2 }, { entity_id: "switch.mist_plug", step: true, warm: null }] },
  };
  p._render();
  const html = root.innerHTML;
  assert.match(html, /Name and icon/);
  assert.match(html, /data-purifier="fan\.kitchen"/);
  assert.match(html, /data-humidifier="humidifier\.office" checked/);
  assert.match(html, /data-humidifier="switch\.mist_plug" checked/);
  assert.match(html, /Air purifiers/);
  assert.match(html, /data-action="ed-aq" data-field="aq_mode" data-value="off"/);
  assert.match(html, /Levels from/);
  assert.match(html, /Quiet · Fast/);
  assert.match(html, /Humidifiers/);
  assert.match(html, /Mist levels/);
  assert.match(html, /data-warm="humidifier\.office" data-warm-level="2"/);
  assert.match(html, /data-hs="0"/);
  assert.match(html, /When the target is reached/);
  assert.match(html, /Mist 7 · warm 2/);
  assert.match(html, /Room AQI<\/span><b>29 · Good/);
});

test("a new room in an area: its free devices, and the area's name", () => {
  const [p] = renderer("/rooms/new/kitchen");
  assert.deepEqual(p._edit.draft.purifiers, ["fan.kitchen"]);
  assert.deepEqual(p._edit.draft.humidifiers, []);
  assert.equal(p._draftName(), "Kitchen");
  assert.equal(p._draftPayload().id, undefined);
});
