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

test("a device's row, Tessera style: the disc is power, its modes as keys, a speed picks Manual", () => {
  const states = (fan, extra = {}) => ({ ...RUNNING, "fan.bedroom": fan, ...extra });
  const row = (fan, extra, device = BEDROOM) => {
    const p = panel([device], states(fan, extra));
    return p._devRow(device, (key) => p._dstate(device, key), { name: "Bedroom purifier" });
  };
  const presets = ["Manual", "Sleep", "Auto", "Pet"];
  const keys = (html) => [...html.matchAll(/class="tk-sg([^"]*)" aria-pressed="(\w+)"[^>]*>([^<]+)</g)].map((m) => [m[3], m[1].trim()]);
  // Manual: speed 2 picked; the modes as keys, Auto first, Manual left out (its speeds)
  let html = row(["on", { preset_mode: "Manual", preset_modes: presets, percentage: 50, percentage_step: 25 }]);
  assert.match(html, /<button class="tk-disc" aria-pressed="true" aria-label="Switch off Bedroom purifier"[^>]*data-domain="fan" data-service="turn_off" data-entity="fan\.bedroom"/);
  assert.deepEqual(keys(html), [["Auto", ""], ["Sleep", ""], ["Pet", ""], ["1", ""], ["2", "on"], ["3", ""], ["4", ""]]);
  assert.match(html, /role="group" aria-label="Modes of Bedroom purifier"/);
  assert.match(html, /data-service="set_preset_mode"[^>]*preset_mode&quot;:&quot;Sleep&quot;/);
  assert.match(html, /class="tk-sg on" aria-pressed="true" aria-label="Speed 2" data-action="svc" data-domain="fan" data-service="set_percentage"/);
  // Sleep: Sleep picked, the speed it runs at lit softly; a speed goes back to Manual first
  html = row(["on", { preset_mode: "Sleep", preset_modes: presets, percentage: 25, percentage_step: 25 }]);
  assert.deepEqual(keys(html), [["Auto", ""], ["Sleep", "on"], ["Pet", ""], ["1", "soft"], ["2", ""], ["3", ""], ["4", ""]]);
  assert.match(html, /aria-label="Speed 3" data-action="svc-seq" data-calls="\[\[&quot;fan&quot;,&quot;set_preset_mode&quot;,&quot;fan\.bedroom&quot;,\{&quot;preset_mode&quot;:&quot;Manual&quot;\}\],\[&quot;fan&quot;,&quot;set_percentage&quot;,&quot;fan\.bedroom&quot;,\{&quot;percentage&quot;:75\}\]\]"/);
  // off: nothing picked or lit, nothing greyed; a mode turns it on in that mode
  html = row(["off", { preset_mode: "Manual", preset_modes: presets, percentage: 0, percentage_step: 25 }]);
  assert.match(html, /<button class="tk-disc off" aria-pressed="false"[^>]*data-service="turn_on"/);
  assert.ok(keys(html).every(([, lit]) => !lit));
  assert.doesNotMatch(html, /disabled/);
  assert.match(html, /<div class="tk-trk modes off"/);
  assert.match(html, /data-service="turn_on"[^>]*preset_mode&quot;:&quot;Sleep&quot;/);
  // the Auto preference is on the device's page (Automatic), not in the row
  const pref = { "select.bedroom_auto": ["Quiet", { options: ["Default", "Quiet", "Room Size"] }] };
  const withPref = { ...BEDROOM, controls: { ...BEDROOM.controls, "select.auto_mode": "select.bedroom_auto" } };
  html = row(["on", { preset_mode: "Auto", preset_modes: presets, percentage: 25, percentage_step: 25 }], pref, withPref);
  assert.doesNotMatch(html, /Room Size/);
  assert.deepEqual(keys(html).slice(0, 3), [["Auto", "on"], ["Sleep", ""], ["Pet", ""]]);
  // no Manual preset (VeSync's): Manual is its speeds; a speed is just the percentage
  html = row(["on", { preset_mode: null, preset_modes: ["auto", "sleep"], percentage: 75, percentage_step: 25 }]);
  assert.deepEqual(keys(html), [["Auto", ""], ["Sleep", ""], ["1", ""], ["2", ""], ["3", "on"], ["4", ""]]);
  assert.match(html, /aria-label="Speed 1" data-action="svc" data-domain="fan" data-service="set_percentage"/);
  // offline: dimmed
  const p = panel([BEDROOM], states(["unavailable", {}]));
  html = p._devRow(BEDROOM, (key) => p._dstate(BEDROOM, key), { name: "x", offline: true });
  assert.match(html, /<div class="tk-ctl dim"/);
});

test("a humidifier's row: Auto with its target, − and +; mist levels 1-9", () => {
  const unit = { ...BEDROOM, kind: "humidifier", controls: { "fan.humidifier": "fan.mist", "number.humidity_target": "number.mist_target" } };
  const row = (state, mode) => {
    const p = panel([unit], {
      "fan.mist": [state, { preset_mode: mode, preset_modes: ["Manual", "Sleep", "Auto"], percentage: 44, percentage_step: 100 / 9 }],
      "number.mist_target": ["45", { min: 30, max: 80 }],
    });
    return p._devRow(unit, (key) => p._dstate(unit, key), { name: "Mist" });
  };
  const manual = row("on", "Manual");
  assert.match(manual, /<button class="tk-disc h" aria-pressed="true"/);
  assert.match(manual, /<div class="tk-trk tight" role="group" aria-label="Mist levels of Mist">/);
  assert.equal((manual.match(/aria-label="Mist \d"/g) || []).length, 9);
  assert.match(manual, /class="tk-sg on" aria-pressed="true" aria-label="Mist 4"/);
  // Manual: Auto's target there, not picked; − picks Auto and sets the target
  assert.match(manual, /class="tk-sg" aria-pressed="false"[^>]*>Auto · 45 %</);
  assert.match(manual, /data-calls="\[\[&quot;fan&quot;,&quot;set_preset_mode&quot;,&quot;fan\.mist&quot;,\{&quot;preset_mode&quot;:&quot;Auto&quot;\}\],\[&quot;number&quot;,&quot;set_value&quot;,&quot;number\.mist_target&quot;,\{&quot;value&quot;:44\}\]\]">−/);
  const auto = row("on", "Auto");
  assert.match(auto, /class="tk-sg on" aria-pressed="true"[^>]*>Auto · 45 %</);
  assert.match(auto, /data-domain="number" data-service="set_value" data-entity="number\.mist_target" data-args="\{&quot;value&quot;:46\}">\+/);
  assert.match(auto, /class="tk-sg soft" aria-pressed="false" aria-label="Mist 4"/);
  // off: the target switches it on in Auto first
  assert.match(row("off", "Auto"), /data-calls="\[\[&quot;fan&quot;,&quot;turn_on&quot;,&quot;fan\.mist&quot;,\{&quot;preset_mode&quot;:&quot;Auto&quot;\}\],\[&quot;number&quot;,&quot;set_value&quot;,&quot;number\.mist_target&quot;,\{&quot;value&quot;:44\}\]\]">−/);
  assert.match(row("on", "Sleep"), /class="tk-sg on" aria-pressed="true"[^>]*>Sleep</);
});

test("svc-seq: the calls in a row, stopped by one that fails", async () => {
  const p = panel([]);
  const calls = [];
  p._toast = () => {};
  p._hass.callService = async (domain, service, data) => {
    calls.push([domain, service, data.entity_id]);
    if (service === "fail") throw new Error("no");
  };
  const run = (list) =>
    p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: { action: "svc-seq", calls: JSON.stringify(list) } } : null) } });
  await run([["fan", "turn_on", "fan.a", {}], ["select", "select_option", "select.a", { option: "Quiet" }]]);
  await run([["fan", "fail", "fan.a", {}], ["select", "select_option", "select.a", {}]]);
  assert.deepEqual(calls, [["fan", "turn_on", "fan.a"], ["select", "select_option", "select.a"], ["fan", "fail", "fan.a"]]);
});

test("no devices: says how they are found, offers no Add device", () => {
  const html = panel([])._overview();
  assert.match(html, /<h2 class="es-h">No purifier or humidifier found yet<\/h2>/);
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
    status: "in_control", aq_mode: "quiet", level: 1, sensor_level: 0, override_until: null,
    reason: "PM2.5 7 µg/m³ (PM 2.5) · Quiet", worst: "sensor.bedroom_pm25",
    worst_type: "pm25", rising: null, sensor_levels: { "sensor.bedroom_pm25": 1 },
    members: [
      { entity_id: "fan.bedroom", speed: 1, in_control: true, paused_until: null },
      { entity_id: "fan.living", speed: null, in_control: false, paused_until: "2026-12-05T12:00:00+00:00" },
    ],
    air_quality: 0, air_quality_sensor: "sensor.bedroom_pm25", air_quality_levels: {},
    values: {
      pm25: { value: 7, level: 0, how: "max", sensors: ["sensor.bedroom_pm25"], min: 7, max: 7, avg: 7 },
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
    humidity: "sensor.living_room_humidity", room_aqi: "sensor.living_room_aqi",
    air_quality: "sensor.living_room_air_quality" },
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

// a control row's room changes, in the order shown: [what it sets, picked]
const roomSets = (html) =>
  [...html.matchAll(/<button class="([^"]*)" aria-pressed="(true|false)"[^>]*data-action="room-set" data-id="r1" data-set="([^"]+)"/g)].map(
    (m) => [JSON.parse(m[3].replaceAll("&quot;", '"')), m[2] === "true"],
  );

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

test("speed bars: the speed it runs, the ones its profile never reaches light", () => {
  const [p] = renderer("/rooms/r1");
  const room = p._rooms.rooms[0];
  let bars = () => p._speedBars(room.purifiers, "normal", 4, room.member_speeds);
  assert.equal(
    bars(),
    '<span class="lvl" role="img" aria-label="Speed 3 of 4, Normal up to 3"><i class="f"></i><i class="f"></i><i class="f"></i><i class="cap"></i></span>',
  );
  bars = () => p._speedBars(room.purifiers, "fast", 3, room.member_speeds);
  assert.equal(
    bars(),
    '<span class="lvl" role="img" aria-label="Speed 3 of 4"><i class="f"></i><i class="f"></i><i class="f"></i><i></i></span>',
  );
  // a highest set for the purifier counts too
  bars = () => p._speedBars(room.purifiers, "fast", 1, { "fan.bedroom": { lowest: 1, highest: 3 } });
  assert.equal(
    bars(),
    '<span class="lvl" role="img" aria-label="Speed 1 of 4, Fast up to 3"><i class="f"></i><i></i><i></i><i class="cap"></i></span>',
  );
});

test("a room's card: its tiles, a control row each, the target, no device list", () => {
  const html = rendered("");
  // the AQI pill: its dot and word, never a number; the room's air quality
  // (what its purifiers run on) in the selected source's words
  assert.match(html, /<span class="aqi-pill" title="Calculated from the particles"><i style="background: #00e400"><\/i>Good<\/span>/);
  assert.doesNotMatch(html, /AQI 29/);
  // three tiles: the value with its unit under it, the name, min · max
  assert.match(html, /<b>21\.4<\/b><sup>°C<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Temperature<\/span><\/span><span class="stile-range">min 20\.8 · max 22\.1<\/span>/);
  assert.equal((html.match(/class="stile"/g) || []).length, 3);
  // Tessera style: the disc is the power; Auto's profiles, Quiet picked
  assert.match(html, /<button class="tk-disc" aria-pressed="true" aria-label="Switch off the purifiers in Living room"[^>]*data-action="room-set" data-id="r1" data-set="\{&quot;enabled&quot;:false\}"/);
  assert.match(html, /<div class="tk-trk" role="group" aria-label="Auto profiles for Living room"><span class="tk-lab">Auto<\/span>/);
  assert.deepEqual(roomSets(html).filter(([s]) => s.aq_profile), [
    [{ enabled: true, aq_mode: "quiet", aq_profile: "quiet" }, true],
    [{ enabled: true, aq_mode: "normal", aq_profile: "normal" }, false],
    [{ enabled: true, aq_mode: "fast", aq_profile: "fast" }, false],
  ]);
  // air quality first, its Room AQI as segments
  assert.match(html, /<span>Air quality<\/span><span class="rt-segs" role="img" aria-label="Room AQI Good, 1 of 4"/);
  assert.ok(html.indexOf("Air quality") < html.indexOf("<span>Humidity</span>"));
  // the speeds: none picked in Auto, the one it runs at lit softly
  const speeds = roomSets(html).filter(([s]) => "manual_level" in s);
  assert.deepEqual(speeds.map(([s, on]) => [s.manual_level, on]), [[1, false], [2, false], [3, false], [4, false]]);
  assert.match(html, /<button class="tk-sg soft" aria-pressed="false" aria-label="Speed 1"/);
  // the modes and the level only: no line of what and why under them
  assert.doesNotMatch(html, /rc-why"><span class="pill/);
  // the humidifiers: Auto to its target, − and + beside it; mist 3 lit softly
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-action="room-set" data-id="r1" data-set="\{&quot;hum_enabled&quot;:true,&quot;hum_mode&quot;:&quot;auto&quot;\}">Target 50 %<\/button>/);
  assert.match(html, /<button class="tk-tb" aria-label="Lower the target" data-action="room-set" data-id="r1" data-set="\{&quot;hum_enabled&quot;:true,&quot;hum_mode&quot;:&quot;auto&quot;,&quot;hum_target&quot;:49\}">−/);
  assert.match(html, /<button class="tk-sg soft" aria-pressed="false" aria-label="Mist level 3"/);
  assert.doesNotMatch(html, /gc-member/);
  assert.match(html, /<div class="gc-foot"><button class="btn text" data-action="navigate" data-path="\/room-climate\/rooms\/r1\/edit">Edit<\/button>/);
});

test("Manual: levels 1-4, one for the room's purifiers or humidifiers; a pick switches it on", async () => {
  const [p, root] = renderer("");
  const room = p._rooms.rooms[0];
  const saved = [];
  p._hass.callWS = async (msg) => saved.push(msg);
  p._rooms.rooms = [{ ...room, aq_mode: "manual", manual_level: 2, hum_mode: "manual", hum_manual_level: null, state: { ...room.state, level: 2 } }];
  p._render();
  let html = root.innerHTML;
  // Manual's levels 1-4 for the purifiers, 2 picked
  const levels = roomSets(html).filter(([s]) => "manual_level" in s);
  assert.deepEqual(levels.map(([s, on]) => [s.manual_level, on]), [[1, false], [2, true], [3, false], [4, false]]);
  assert.deepEqual(levels[0][0], { enabled: true, aq_mode: "manual", manual_level: 1 });
  assert.match(html, /role="group" aria-label="Speeds for Living room"/);
  // the humidifiers' mist levels where Auto has its target; none picked yet: hands off
  const mist = roomSets(html).filter(([s]) => "hum_manual_level" in s);
  assert.deepEqual(mist.map(([s, on]) => [s.hum_manual_level, on]), [[1, false], [2, false], [3, false], [4, false]]);
  // Auto's target not picked in Manual
  assert.match(html, /<button class="tk-sg" aria-pressed="false" [^>]*hum_mode&quot;:&quot;auto&quot;\}">Target 50 %/);
  assert.match(p._aqPill(p._rooms.rooms[0]), /Manual · speed 2/);
  assert.match(p._aqReason(p._rooms.rooms[0]), /All purifiers at level 2/);
  assert.match(p._humPill(p._rooms.rooms[0]), /Manual · hands off/);
  // a pick saves the room with its level, and switches it on
  const set = JSON.stringify(mist[2][0]);
  await p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: { action: "room-set", id: "r1", set } } : null) } });
  assert.equal(saved.at(-1).type, "room_climate/rooms/save");
  assert.equal(saved.at(-1).room.hum_manual_level, 3);
  assert.equal(saved.at(-1).room.hum_enabled, true);
  assert.equal(saved.at(-1).room.manual_level, 2);
  assert.match(p._humPill({ ...p._rooms.rooms[0], hum_manual_level: 3 }), /Manual · mist 3/);
  // while off, nothing shows as picked
  p._rooms.rooms = [{ ...p._rooms.rooms[0], enabled: false }];
  p._render();
  assert.ok(roomSets(root.innerHTML).filter(([s]) => "manual_level" in s).every(([, on]) => !on));
  assert.match(root.innerHTML, /<button class="tk-disc off" aria-pressed="false" aria-label="Switch on the purifiers in Living room"/);
  // on/off humidifiers only: Manual is just On, no mist levels
  p._rooms.rooms = [{ ...p._rooms.rooms[0], humidifiers: ["switch.mist_plug"] }];
  p._render();
  html = root.innerHTML;
  assert.doesNotMatch(html, /hum_manual_level/);
  assert.match(html, /aria-label="Power for Living room"><button class="tk-sg on" aria-pressed="true" data-action="room-set" data-id="r1" data-set="\{&quot;hum_enabled&quot;:true,&quot;hum_mode&quot;:&quot;manual&quot;\}">On<\/button>/);
  assert.ok(roomSets(html).some(([s]) => "manual_level" in s));
});

test("Room AQI from the AQI index: the page's bar, its word, the badge and the history's band follow it", () => {
  const [p] = renderer("/rooms/r1");
  const r = {
    ...ROOM,
    aqi_from: "index",
    entities: { ...ROOM.entities, aqi: "sensor.living_room_aqi_index" },
    state: {
      ...ROOM.state,
      air_quality: 3,
      values: { ...ROOM.state.values, aqi: { value: 4, level: 3, how: "max", sensors: ["sensor.a", "sensor.b"], min: 2, max: 4, avg: 3 } },
    },
  };
  const top = p._roomTop(r);
  // four levels, never a number: Poor
  assert.match(top, /aria-label="Room AQI Poor, 4 of 4" title="From the AQI index of 2 sensors \(Room AQI from, in the editor\)"><i class="" style="background: var\(--lv-q0\)"><\/i>/);
  assert.match(top, /<span class="rt-word"><i class="gd-dot" style="background: var\(--lv-q4\)"><\/i>Poor<\/span>/);
  assert.match(top, />Room AQI · AQI index<\/span>/);
  assert.match(p._roomAqiBadge(r), /<span class="aqi-pill" title="From the AQI index of 2 sensors"><i style="background: var\(--lv-q4\)"><\/i>Poor<\/span>/);
  p._detailRoom = () => r;
  // the history's band: the room's air quality, in the same words
  const band = p._historySeries().find((x) => x.band);
  assert.deepEqual([band.title, band.entity, band.scale], ["Room AQI", ROOM.entities.air_quality, "index"]);
  assert.equal(p._bandWord(band, p._bandLevel(band, "4")), "Poor");
  assert.equal(p._bandWord(band, p._bandLevel(band, "1")), "Good");
  // calculated: the EPA's first four, Unhealthy for worse; a 4 from before 0.5 too
  const calc = { ...ROOM, state: { ...ROOM.state, air_quality: 3 } };
  assert.match(p._roomAqiBadge(calc), /<i style="background: #ff0000"><\/i>Unhealthy<\/span>/);
  p._detailRoom = () => calc;
  const epa = p._historySeries().find((x) => x.band);
  assert.deepEqual([epa.entity, epa.scale], [ROOM.entities.air_quality, "epa"]);
  assert.match(p._legendChip(epa), /<span class="sw band epa"><\/span>/);
  assert.equal(p._bandWord(epa, p._bandLevel(epa, "3")), "Unhealthy");
  assert.equal(p._bandWord(epa, p._bandLevel(epa, "4")), "Unhealthy");
  assert.equal(p._bandWord(epa, p._bandLevel(epa, "2")), "Unhealthy for sensitive groups");
});

test("the room's page: arrows while a value changes fast, the PM2.5 beside the purifiers", () => {
  const [p] = renderer("/rooms/r1");
  const v = ROOM.state.values;
  const still = p._roomTop(ROOM);
  assert.doesNotMatch(still, /rt-trend/);
  // the room's PM2.5, like a tile without its icon
  assert.match(still, /<span class="rt-pm" title="The room&#39;s PM2\.5 · Bedroom purifier"><span class="rt-pm-l">PM2\.5<\/span><span class="rt-pm-v"><b>\d+<\/b><small>µg\/m³<\/small><\/span><\/span><\/div>/);
  const r = {
    ...ROOM,
    state: {
      ...ROOM.state,
      values: {
        ...v,
        temperature: { ...v.temperature, trend: { change: 0.8, minutes: 15 } },
        humidity: { ...v.humidity, trend: { change: -6, minutes: 4 } },
        pm25: { ...v.pm25, trend: { change: 12, minutes: 8 } },
      },
    },
  };
  const top = p._roomTop(r);
  // under the unit, in the value's colour; the PM2.5's before the AQI word
  assert.match(top, /<span>°C<\/span><span class="rt-trend t-temperature up" role="img" aria-label="Rising fast: \+0\.8 °C in 15 min"/);
  assert.match(top, /<span>%<\/span><span class="rt-trend t-humidity down" role="img" aria-label="Falling fast: −6 % in 4 min"/);
  assert.match(top, /<span class="rt-word"><span class="rt-trend t-pm25 up" role="img" aria-label="Rising fast: PM2\.5 \+12 µg\/m³ in 8 min"/);
  // a room without a PM2.5 sensor: no box
  const noPm = { ...ROOM, sensors: ROOM.sensors.filter((x) => x.type !== "pm25") };
  assert.doesNotMatch(p._roomTop(noPm), /rt-pm"/);
});

test("suggested from the areas: a purifier in no room, in an area without a room", () => {
  const html = rendered("");
  assert.match(html, /Suggested from your areas/);
  assert.match(html, /Kitchen purifier/);
  assert.match(html, /data-path="\/room-climate\/rooms\/new\/kitchen"/);
});

test("power switches the control off, a pick switches it on", async () => {
  const [p] = renderer("");
  const sent = [];
  p._hass.callWS = (msg) => {
    sent.push(msg);
    return Promise.resolve({});
  };
  const click = (data) => p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: data } : null) } });
  const set = (changes) => click({ action: "room-set", id: "r1", set: JSON.stringify(changes) });
  await set({ enabled: false });
  await set({ enabled: true, aq_mode: "fast", aq_profile: "fast" });
  await set({ hum_enabled: false });
  await set({ hum_enabled: true, hum_mode: "auto", hum_target: 51 });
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

test("a room's page: temperature, humidity and air quality, history, devices and sensors", () => {
  const [p, root] = renderer("/rooms/r1");
  let html = root.innerHTML;
  // a card each, its value large
  assert.match(html, /<section class="card rt-card" aria-label="Temperature">\s*<h2>Temperature<\/h2><span class="rt-val"><b>21\.4<\/b><span class="rt-unit"><span>°C<\/span><\/span>/);
  assert.match(html, /Sensors<span class="rt-sub">20\.8–22\.1 · 2 sensors<\/span>/);
  assert.match(html, /aria-label="Humidity">\s*<h2>Humidity<\/h2><span class="rt-val"><b>44<\/b><span class="rt-unit"><span>%/);
  // the disc is the icon, the tracks show the level
  assert.match(html, /<div class="rt-row"><span class="rt-state"[^>]*>Humidifiers<span class="rt-sub"><\/span>/);
  assert.match(html, /<button class="tk-disc h" aria-pressed="true" aria-label="Switch off the humidifiers in Living room"/);
  assert.match(html, /data-set="\{&quot;hum_enabled&quot;:true,&quot;hum_mode&quot;:&quot;auto&quot;,&quot;hum_target&quot;:49\}"/);
  // what the air is like, and apart from it what the purifiers do
  // the bar and its word: the room's AQI (calculated here), in its four levels
  assert.match(html, /aria-label="Room AQI Good, 1 of 4" title="Calculated from the particles \(Room AQI from, in the editor\)"><i class="" style="background: #00e400"><\/i><i class="dim" style="background: #ffff00"><\/i><i class="dim" style="background: #ff7e00"><\/i><i class="dim" style="background: #ff0000"><\/i><\/span>/);
  assert.match(html, /<span class="rt-src" title="Calculated from the particles \(Room AQI from, in the editor\)">Room AQI · calculated<\/span>/);
  assert.match(html, /<span class="rt-word"><i class="gd-dot" style="background: #00e400"><\/i>Good<\/span>/);
  assert.match(html, /Purifiers<span class="rt-sub"><\/span>/);
  // temperature, air quality, then humidity
  const cardsAt = ["Temperature", "Air quality", "Humidity"].map((x) => html.indexOf(`<section class="card rt-card" aria-label="${x}">`));
  assert.ok(cardsAt.every((i, k) => i > 0 && (k === 0 || i > cardsAt[k - 1])), String(cardsAt));
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-action="room-set" data-id="r1" data-set="\{&quot;enabled&quot;:true,&quot;aq_mode&quot;:&quot;quiet&quot;,&quot;aq_profile&quot;:&quot;quiet&quot;\}">Quiet</);
  assert.match(html, /data-set="\{&quot;enabled&quot;:true,&quot;aq_mode&quot;:&quot;fast&quot;,&quot;aq_profile&quot;:&quot;fast&quot;\}">Fast</);
  // the history in two charts, each with its readings; the target in Auto
  assert.match(html, /<h3>Air quality<\/h3><div class="legend"><button class="lg" data-action="toggle-series" data-key="pm25"/);
  assert.match(html, /<h3>Temperature and humidity<\/h3>/);
  assert.match(html, /data-key="target"[^>]*><span class="sw c-hum line dashed"><\/span><span>Target<\/span><b>50 %<\/b>/);
  // the devices and the sensors, folded at first
  assert.match(html, /<h2>Devices<\/h2><span class="hint">\d+ online · \d+ running<\/span>/);
  assert.match(html, /aria-expanded="false" data-action="fold" data-key="devices" data-open="false"/);
  assert.match(html, /<h2>Sensors<\/h2><span class="hint">3 types · 3 sensors<\/span>/);
  assert.doesNotMatch(html, /class="gd-grp"|class="st-tile/);
  const click = (dataset) =>
    p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset } : null) } });
  click({ action: "fold", key: "devices", open: "false" });
  click({ action: "fold", key: "sensors", open: "false" });
  html = root.innerHTML;
  // the devices by kind, each a card with its controls (as on the Devices tab)
  assert.match(html, /data-key="dev-purifiers" data-open="true">Air purifiers <span>2<\/span>/);
  assert.match(html, /data-key="dev-humidifiers" data-open="true">Humidifiers <span>2<\/span>/);
  assert.match(html, /<div class="gd-cards"><div class="dcard[^"]*" role="link"[^>]*data-path="\/room-climate\/device\/bedroom-purifier"/);
  assert.doesNotMatch(html, /class="dc-stats"/); // the room shows the readings
  assert.match(html, /class="dcard plain[^"]*">[\s\S]*?On\/off humidifier/);
  // a group folds
  click({ action: "fold", key: "dev-purifiers", open: "true" });
  html = root.innerHTML;
  assert.match(html, /data-key="dev-purifiers" data-open="false">Air purifiers/);
  assert.doesNotMatch(html, /data-path="\/room-climate\/device\/bedroom-purifier"/);
  // a tile per sensor type: the room's value, how it is combined, the spread
  assert.match(html, /<button class="st-tile" aria-expanded="false" data-action="sel-type" data-type="temperature">/);
  assert.match(html, /<span class="st-how">Average of 2<\/span><span class="st-range" title="min 20\.8 · avg 21\.4 · max 22\.1">min 20\.8 · avg 21\.4 · max 22\.1<\/span>/);
  assert.match(html, /<span class="st-val below"><b>21\.4<\/b><sup>°C<\/sup><\/span>/);
  assert.doesNotMatch(html, /class="st-detail"/);
  // a row for the climate (temperature, humidity, pressure), then one for the
  // air quality (the Room AQI first, PM, VOC, CO2)
  const typesIn = (row) => [...row.matchAll(/class="st-tile[^"]*"[^>]*?(?:data-type="(\w+)"|>)/g)].map((m) => m[1] || "room_aqi");
  const order = html.split('<div class="st-grid">').slice(1).map((row) => typesIn(row.split('class="st-detail"')[0]));
  assert.ok(order.length >= 2, `rows: ${JSON.stringify(order)}`);
  const climate = ["temperature", "humidity", "pressure"];
  assert.ok(order[0].length && order[0].every((t) => climate.includes(t)), `climate row: ${order[0]}`);
  assert.deepEqual(order[0], climate.filter((t) => order[0].includes(t)));
  const air = ["room_aqi", "aqi", "pm25", "pm1", "pm10", "voc", "co2"];
  assert.deepEqual(order[1], air.filter((t) => order[1].includes(t)));
  // one opened lists its sensors
  click({ action: "sel-type", type: "temperature" });
  html = root.innerHTML;
  assert.match(html, /class="st-tile on" aria-expanded="true"[^>]*data-type="temperature"/);
  assert.match(html, /<div class="st-detail"><div class="st-dh"><b>Temperature<\/b><span class="hint">The average of those with a value/);
  // each sensor's name opens it in Home Assistant
  assert.match(
    html,
    /class="st-row"><span><button class="st-link" data-action="more-info" data-entity="sensor\.living_temperature" title="Open in Home Assistant"><span class="st-ln">[^<]*<\/span> <span class="mono-id">sensor\.living_temperature<\/span><\/button>/,
  );
  click({ action: "sel-type", type: "temperature" });
  assert.doesNotMatch(root.innerHTML, /class="st-detail"/);
});

test("the editor: devices, sensors, the purifiers' and the humidifiers' settings", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  p._edit.preview = {
    level: 1, sensor_level: 0, air_quality: 0, reason: "PM2.5 7", aqi: { value: 29, category: "good" },
    types: [{ type: "pm25", value: 7, level: 0, sensors: ["sensor.bedroom_pm25"] }],
    sensors: [{ entity_id: "sensor.bedroom_pm25", type: "pm25", source: "auto", value: 7, level: 0 }],
    members: [{ entity_id: "fan.bedroom", speeds: 4, speed: 1 }, { entity_id: "fan.living", speeds: 3, speed: 1 }],
    humidity: { humidity: 44, deficit: 6, level: 3, units: [
      { entity_id: "humidifier.office", step: 7, warm: 2 }, { entity_id: "switch.mist_plug", step: true, warm: null }] },
  };
  p._render();
  let html = root.innerHTML;
  // Setup first: the area, the room's devices by kind with × to remove, its sensors
  assert.match(html, /class="tab on" role="tab" aria-selected="true" data-action="ed-tab" data-tab="setup"><span>Setup<\/span>/);
  assert.match(html, /Name and icon/);
  assert.match(html, /<div class="dgh">Humidifiers<\/div>[\s\S]*?data-action="ed-dev-remove" data-kind="humidifier" data-id="humidifier\.office"/);
  assert.match(html, /data-action="ed-dev-remove" data-kind="humidifier" data-id="switch\.mist_plug"/);
  assert.match(html, /<div class="dgh">Heating \/ A\/C<\/div><div class="hint dg-none">No thermostat yet<\/div>/);
  assert.doesNotMatch(html, /data-action="ed-dev-add"/); // the menu is closed
  assert.match(html, /<h2>Sensors · Climate<\/h2>/);
  assert.match(html, /<h2>Sensors · Air quality<\/h2>/);
  assert.doesNotMatch(html, /Mist levels/); // on Configuration
  // Configuration: what the room does with them
  p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: { action: "ed-tab", tab: "config" } } : null) } });
  html = root.innerHTML;
  assert.match(html, /<h2>Room<\/h2>/);
  assert.match(html, /Air purifiers/);
  assert.match(html, /data-action="ed-aq" data-field="aq_mode" data-value="off"/);
  assert.match(html, /Air quality from/);
  // the air picks the level, the same in every profile; the profile sets the top speed
  // in the words of the room's AQI (calculated here)
  assert.match(html, /<div class="lmaps"><span class="lmap"><i style="background: #00e400"><\/i>Good → level 1<\/span>/);
  assert.match(html, /<span class="lmap"><i style="background: #ff0000"><\/i>Unhealthy → level 4<\/span><\/div>/);
  assert.doesNotMatch(html, /level 5/);
  assert.match(html, /<span class="pf-name">Quiet<\/span><span class="hint">Up to two speeds below each purifier&#39;s highest, not below Sleep<\/span>/);
  // four levels; Quiet: from the lowest up to two speeds below the highest (level 4)
  assert.match(html, /The room works in 4 levels/);
  assert.match(html, /<div class="gh lvh">Level 4<\/div><div class="gl">/);
  assert.match(html, /<div class="cur">1<\/div><div class="">2<\/div><div class="">2<\/div><div class="">2<\/div><div class="gl"><span class="mem-name">Living purifier/);
  assert.match(html, /Now: level 1</);
  // one Room AQI, in its source's words (calculated here)
  assert.match(html, /<div class="now-row"><span>Room AQI<\/span><b><i class="gd-dot" style="background: #00e400"><\/i> Good<\/b>/);
  assert.equal((html.match(/<span>Room AQI<\/span>/g) || []).length, 1);
  assert.doesNotMatch(html, /<span>Air quality<\/span><b>/);
  // the preview: a line per sensor type, how its sensors combine
  assert.match(html, /<span>PM2\.5 · 1 sensor<\/span><span><b>7 µg\/m³<\/b><\/span>/);
  assert.match(html, /Humidifiers/);
  assert.match(html, /Mist levels/);
  assert.match(html, /data-warm="humidifier\.office" data-warm-level="2"/);
  assert.match(html, /data-hs="0"/);
  assert.match(html, /When the target is reached/);
  assert.match(html, /Mist 7 · warm 2/);
});

test("the editor's sensors: a card for the climate and one for the air, each type's value, its own Add sensor", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  const click = (dataset) => p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset } : s.includes(".menu") ? {} : null) } });
  p._hass.states["sensor.co2"] = { entity_id: "sensor.co2", state: "1200", attributes: { device_class: "carbon_dioxide", unit_of_measurement: "ppm", friendly_name: "CO2 sensor" } };
  p._edit.draft.sensors.push({ entity_id: "sensor.co2", type: "co2", source: "manual" });
  p._edit.preview = {
    level: 2, sensor_level: 1, air_quality: 1, reason: "", aqi: { value: 70, category: "moderate" }, sensors: [], members: [],
    types: [
      { type: "pm25", value: 20, level: 1, sensors: ["sensor.bedroom_pm25"] },
      { type: "co2", value: 1200, level: null, sensors: ["sensor.co2"] },
    ],
  };
  p._render();
  let html = root.innerHTML;
  // PM2.5 under Particles: its air quality's dot, the value above its unit
  assert.match(html, /<div class="pgh-t">Particles<\/div>/);
  assert.match(html, /<span class="nv below"><span class="nvv"><i class="gd-dot" style="background: #ffff00" title="Moderate"><\/i><b>20<\/b><\/span><span class="nu">µg\/m³<\/span><\/span>/);
  assert.match(html, /PM10<div class="hint">µg\/m³<\/div><\/div>\s*<div class="stype-chips"><span class="hint">None: this type is not used<\/span>/);
  // CO2 in its band, shown only
  assert.match(html, /<i class="gd-dot q2" title="Moderate"><\/i><b>1200<\/b><\/span><span class="nu">ppm · Moderate<\/span>/);
  // the room's AQI from PM2.5, as its category; the room's AQI here
  assert.match(html, /Room AQI<div class="hint">calculated<\/div><span class="tag sug">Room AQI<\/span>/);
  assert.match(html, /<span class="nv below word"><span class="nvv"><i class="gd-dot" style="background: #ffff00"><\/i><b>Moderate<\/b>/);
  // a card's Add sensor offers its types only
  p._hass.states["sensor.hall_pm10"] = { entity_id: "sensor.hall_pm10", state: "30", attributes: { device_class: "pm10", unit_of_measurement: "µg/m³", friendly_name: "Hall PM10" } };
  click({ action: "ed-add-toggle", menu: "sensor", group: "climate" });
  html = root.innerHTML;
  assert.match(html, /data-menu="sensor" data-group="climate" aria-haspopup="menu" aria-expanded="true"/);
  assert.doesNotMatch(html.split('class="menu picker"')[1], /sensor\.hall_pm10/);
  click({ action: "ed-add-toggle", menu: "sensor", group: "air" });
  html = root.innerHTML;
  assert.match(html, /data-group="air" aria-haspopup="menu" aria-expanded="true"/);
  assert.match(html.split('class="menu picker"')[1], /sensor\.hall_pm10/);
  // Configuration: the room's AQI is calculated, the only source here
  click({ action: "ed-tab", tab: "config" });
  assert.match(root.innerHTML, /Room AQI from<div class="hint">The one source this room has\.<\/div><\/div>\s*<div class="s-control"><span class="tag">Calculated<\/span>/);
});

test("the editor's devices: added and removed with a click; an empty room shows its choices", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  p._schedulePreview = () => {};
  const click = (dataset) => p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset } : s.includes(".menu") ? {} : null) } });
  click({ action: "ed-add-toggle", menu: "device" });
  let html = root.innerHTML;
  // the area's first, then the others; one in another room is left out
  assert.match(html, /<div class="mh">Other areas<\/div><button role="menuitem" data-action="ed-dev-add" data-kind="purifier" data-id="fan\.kitchen"><span>Kitchen purifier<\/span><span class="hint">Purifier · Kitchen · offline<\/span>/);
  assert.match(html, /data-menu="onoff"><span>On\/off humidifier<\/span>/);
  assert.match(html, /<button role="menuitem" disabled><span>Other fans<\/span><span class="hint">Coming later<\/span>/);
  click({ action: "ed-dev-add", kind: "purifier", id: "fan.kitchen" });
  assert.deepEqual(p._edit.draft.purifiers, ["fan.bedroom", "fan.living", "fan.kitchen"]);
  for (const id of ["fan.bedroom", "fan.living", "fan.kitchen"]) click({ action: "ed-dev-remove", kind: "purifier", id });
  for (const id of [...p._edit.draft.humidifiers]) click({ action: "ed-dev-remove", kind: "humidifier", id });
  html = root.innerHTML;
  assert.match(html, /No devices in this room yet\. Pick one to start:/);
  assert.match(html, /<div class="menu inline" role="menu" aria-label="Add a device">/);
  assert.doesNotMatch(html, /data-menu="device"/); // no Add device button: the choices are there
});

test("a new room in an area: its free devices, and the area's name", () => {
  const [p] = renderer("/rooms/new/kitchen");
  assert.deepEqual(p._edit.draft.purifiers, ["fan.kitchen"]);
  assert.deepEqual(p._edit.draft.humidifiers, []);
  assert.equal(p._draftName(), "Kitchen");
  assert.equal(p._draftPayload().id, undefined);
});

// Windows and presence: shown on the room's card and page, picked in the editor
function withWindows(path) {
  const [p, root] = renderer(path);
  const room = p._rooms.rooms[0];
  p._rooms.rooms = [{
    ...room,
    sensors: [
      ...room.sensors,
      { entity_id: "binary_sensor.terrace_door", type: "door", source: "manual" },
      { entity_id: "binary_sensor.living_motion", type: "presence", source: "manual" },
    ],
    presence_hold_min: 10,
    state: {
      ...room.state,
      window: { open: false, sensors: [], since: null },
      door: { open: true, sensors: ["binary_sensor.terrace_door"], since: new Date(Date.now() - 12 * 60000).toISOString() },
      presence: { occupied: true, sensors: [], last_seen: "2026-12-06T12:00:00+00:00", held_until: "2026-12-06T12:10:00+00:00" },
    },
  }];
  p._hass.states["binary_sensor.terrace_door"] = { entity_id: "binary_sensor.terrace_door", state: "on", attributes: { device_class: "door", friendly_name: "Terrace door" } };
  p._hass.states["binary_sensor.living_motion"] = { entity_id: "binary_sensor.living_motion", state: "off", attributes: { device_class: "motion", friendly_name: "Living motion" } };
  p._edit = null;
  p._render();
  return [p, root];
}

test("doors and presence: chips on the room's card", () => {
  const html = withWindows("")[1].innerHTML;
  assert.match(html, /class="chip warning" title="Terrace door · 12 min">Door open · 12 min</);
  assert.doesNotMatch(html, /Window open/);
  assert.match(html, /class="chip info"[^>]*>Occupied</);
});

test("doors and presence: chips and sensors on the room's page", () => {
  const [p, root] = withWindows("/rooms/r1");
  p._fold = { sensors: true };
  p._render();
  const html = root.innerHTML;
  assert.match(html, /<div class="gd"><div class="rc-flags"><span class="chip warning"[^>]*>Door open · 12 min</);
  assert.match(html, /class="chip info"[^>]*>Occupied</);
  assert.match(html, /Held until/);
  assert.match(html, /data-type="door">[\s\S]*?<span class="st-lbl">Doors<\/span>[\s\S]*?<span class="st-val below word"><b>Open<\/b>/);
  assert.doesNotMatch(html, /data-type="window"/);
  // the tile: the room's presence (held); opened, its sensor's own state
  assert.match(html, /data-type="presence">[\s\S]*?<b>Occupied<\/b>/);
  p._selType = "presence";
  p._render();
  assert.match(root.innerHTML, /binary_sensor\.living_motion[\s\S]*?<b>Clear<\/b>/);
});

test("windows, doors and presence in the editor: their rows, the hold, the area's windows in one click, its doors offered", async () => {
  const [p, root] = withWindows("/rooms/r1/edit");
  p._edit.suggested = [
    { entity_id: "binary_sensor.living_window", type: "window", picked: true },
    { entity_id: "binary_sensor.balcony_door", type: "door", picked: false },
    { entity_id: "binary_sensor.purifier_lid", type: "door", picked: false },
  ];
  p._hass.states["binary_sensor.purifier_lid"] = { entity_id: "binary_sensor.purifier_lid", state: "off", attributes: { device_class: "opening", friendly_name: "Purifier lid" } };
  p._hass.states["binary_sensor.living_window"] = { entity_id: "binary_sensor.living_window", state: "off", attributes: { device_class: "window", friendly_name: "Living window" } };
  p._hass.states["binary_sensor.balcony_door"] = { entity_id: "binary_sensor.balcony_door", state: "off", attributes: { device_class: "door", friendly_name: "Balcony door" } };
  p._render();
  let html = root.innerHTML;
  assert.match(html, /Sensors · Windows, doors and presence/);
  assert.match(html, /Windows<div class="hint">open or closed/);
  assert.match(html, /Doors<div class="hint">open or closed/);
  assert.match(html, /data-ed-field="presence_hold_min"/);
  assert.doesNotMatch(html, /data-combine="window"/);
  assert.match(html, /In Living room: Living window <button class="btn text" data-action="ed-add-area-binary">Add it</);
  // its doors, not another opening (a device's lid): that one is in Add sensor only
  assert.match(html, /Also in Living room: Balcony door\. Not added by itself: add it under Add sensor, as a door or a window\./);
  p._schedulePreview = () => {};
  await p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: { action: "ed-add-area-binary" } } : null) } });
  // the window only, not the door
  assert.deepEqual(
    p._edit.draft.sensors.filter((s) => s.type === "window").map((s) => s.entity_id),
    ["binary_sensor.living_window"],
  );
  html = root.innerHTML;
  assert.doesNotMatch(html, /ed-add-area-binary/);
  // the Add sensor menu offers binary sensors of a room's classes, not others;
  // a contact as a window or a door, its own class first
  p._hass.states["binary_sensor.hall_motion"] = { entity_id: "binary_sensor.hall_motion", state: "off", attributes: { device_class: "occupancy", friendly_name: "Hall presence" } };
  p._hass.states["binary_sensor.hall_contact"] = { entity_id: "binary_sensor.hall_contact", state: "on", attributes: { device_class: "opening", friendly_name: "Hall contact" } };
  p._hass.states["binary_sensor.smoke"] = { entity_id: "binary_sensor.smoke", state: "off", attributes: { device_class: "smoke", friendly_name: "Smoke" } };
  p._edit.addOpen = "sensor";
  p._edit.sensorGroup = "other";
  p._render();
  html = root.innerHTML;
  assert.match(html, /data-entity="binary_sensor\.hall_motion" data-type="presence">[\s\S]*?<span class="sp-name">Hall presence</);
  assert.doesNotMatch(html, /binary_sensor\.smoke/);
  assert.match(
    html,
    /<div role="option" class="sp-row contact"><i[^>]*><\/i>\s*<span class="sp-main"><span class="sp-name">Hall contact<\/span>[\s\S]*?<span class="sp-as"><button class="" data-action="ed-add-sensor" data-entity="binary_sensor\.hall_contact" data-type="window"[^>]*>Window<\/button><button class="sug" data-action="ed-add-sensor" data-entity="binary_sensor\.hall_contact" data-type="door"[^>]*>Door<\/button>/,
  );
  // the area's door, offered among them
  assert.match(html, /data-entity="binary_sensor\.balcony_door" data-type="window"[^>]*>Window<\/button><button class="sug"/);
  // added as a window
  p._edit.draft.sensors.push({ entity_id: "binary_sensor.hall_contact", type: "window", source: "manual" });
  assert.deepEqual(
    p._draftSensors().filter((s) => s.type === "window").map((s) => s.entity_id),
    ["binary_sensor.living_window", "binary_sensor.hall_contact"],
  );
});

test("Add sensor: by type, searched by name, area or device, with its value", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  const st = (id, state, attributes) => (p._hass.states[id] = { entity_id: id, state, attributes });
  st("sensor.kitchen_pm25", "12", { device_class: "pm25", unit_of_measurement: "µg/m³", friendly_name: "Kitchen PM2.5" });
  st("sensor.attic_temp", "unavailable", { device_class: "temperature", friendly_name: "Attic temperature" });
  st("sensor.bath_temp", "22.5", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Bath temperature" });
  st("sensor.bath_power", "5", { device_class: "power", friendly_name: "Bath power" });
  st("sensor.bath_room_temperature", "22.4", { device_class: "temperature", friendly_name: "Bath Temperature" });
  p._hass.entities = {
    "sensor.kitchen_pm25": { device_id: "k1" },
    "sensor.bath_temp": { area_id: "kitchen" },
    "sensor.bath_room_temperature": { platform: "room_climate" },
  };
  p._hass.devices = { k1: { area_id: "kitchen", name: "Air sensor" } };
  p._rooms.rooms.push({ id: "r2", name: "Bath", sensors: [{ entity_id: "sensor.bath_temp", type: "temperature" }] });
  p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: { action: "ed-add-toggle", menu: "sensor" } } : null) } });
  let html = root.innerHTML;
  assert.match(html, /data-sp-search value=""/);
  // a heading per type; the ones with a value first
  assert.match(html, /<div class="mh">PM2\.5 <span class="mh-n">1<\/span><\/div><button role="option" class="sp-row" data-action="ed-add-sensor" data-entity="sensor\.kitchen_pm25"/);
  assert.match(html, /<div class="mh">Temperature <span class="mh-n">2<\/span><\/div>[\s\S]*?sensor\.bath_temp[\s\S]*?class="sp-row off"[^>]*data-entity="sensor\.attic_temp"/);
  assert.match(html, /<b class="sp-val">12 µg\/m³<\/b>/);
  assert.match(html, /<b class="sp-val">Offline<\/b>/);
  // its area (its own or its device's), and the room it is in already
  assert.match(html, /sensor\.kitchen_pm25<\/span><\/span>\s*<span class="sp-meta"><span class="hint">Kitchen<\/span>/);
  assert.match(html, /<span class="tag">In Bath<\/span>/);
  assert.doesNotMatch(html, /sensor\.bath_power/);
  assert.doesNotMatch(html, /sensor\.bath_room_temperature/); // a room's own value
  // the search: by its device's name, by area
  p._edit.sensorQuery = "air sensor";
  html = p._sensorPickerList();
  assert.match(html, /sensor\.kitchen_pm25/);
  assert.doesNotMatch(html, /sensor\.bath_temp/);
  p._edit.sensorQuery = "kitchen temp";
  html = p._sensorPickerList();
  assert.match(html, /sensor\.bath_temp/);
  assert.doesNotMatch(html, /sensor\.kitchen_pm25|sensor\.attic_temp/);
  p._edit.sensorQuery = "nothing like it";
  assert.match(p._sensorPickerList(), /No sensor matches/);
  // a type only
  p._edit.sensorQuery = "";
  // inside the picker: it stays open
  p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: { action: "sp-type", type: "temperature" } } : {}) } });
  html = root.innerHTML;
  assert.match(html, /class="sp-type on" aria-pressed="true" data-action="sp-type" data-type="temperature"/);
  assert.doesNotMatch(html.split('class="sp-list"')[1], /sensor\.kitchen_pm25/);
  // adding keeps it open, for the next one: the added one leaves the list
  const add = (entity, type) =>
    p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset: { action: "ed-add-sensor", entity, type } } : {}) } });
  add("sensor.bath_temp", "temperature");
  add("sensor.attic_temp", "temperature");
  assert.equal(p._edit.addOpen, "sensor");
  assert.deepEqual(p._edit.draft.sensors.slice(-2).map((x) => x.entity_id), ["sensor.bath_temp", "sensor.attic_temp"]);
  html = root.innerHTML;
  assert.match(html, /class="menu picker"/);
  assert.doesNotMatch(html.split('class="sp-list"')[1], /sensor\.bath_temp|sensor\.attic_temp/);
});

test("Add sensor: a click beside its button, in the strip around it, closes the menu", () => {
  const [p] = renderer("/rooms/r1/edit");
  // what the click is in: the button, the open menu, or just the add strip
  const click = (inside, dataset = null) =>
    p._onClick({
      target: {
        closest: (s) =>
          s === "[data-action]"
            ? dataset && { tagName: "BUTTON", dataset }
            : s === '.add-wrap .menu, [data-action="ed-add-toggle"]'
              ? inside
              : null,
      },
    });
  click({}, { action: "ed-add-toggle", menu: "sensor", group: "climate" });
  assert.equal(p._edit.addOpen, "sensor");
  click({}, { action: "sp-type", type: "temperature" }); // in the menu
  assert.equal(p._edit.addOpen, "sensor");
  click(null); // the strip beside the button
  assert.equal(p._edit.addOpen, null);
});

test("Add sensor: a device's sensor added, its other ones of the card's types are offered", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  const st = (id, state, attributes) => (p._hass.states[id] = { entity_id: id, state, attributes });
  st("sensor.mista_pm1", "3", { device_class: "pm1", unit_of_measurement: "µg/m³", friendly_name: "Mista PM1" });
  st("sensor.mista_pm10", "9", { device_class: "pm10", unit_of_measurement: "µg/m³", friendly_name: "Mista PM10" });
  st("sensor.mista_co2", "640", { device_class: "carbon_dioxide", unit_of_measurement: "ppm", friendly_name: "Mista CO2" });
  st("sensor.mista_pm4", "unavailable", { device_class: "pm25", friendly_name: "Mista PM2.5" });
  st("sensor.mista_temp", "21", { device_class: "temperature", unit_of_measurement: "°C", friendly_name: "Mista temperature" });
  p._hass.entities = Object.fromEntries(
    ["sensor.mista_pm1", "sensor.mista_pm10", "sensor.mista_co2", "sensor.mista_pm4", "sensor.mista_temp"].map((id) => [id, { device_id: "m1" }]),
  );
  p._hass.devices = { m1: { name: "Mista wall" } };
  const click = (dataset) => p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset } : {}) } });
  click({ action: "ed-add-toggle", menu: "sensor", group: "air" });
  click({ action: "ed-add-sensor", entity: "sensor.mista_pm1", type: "pm1" });
  // the air ones with a value: not its temperature (the climate card's), not the offline one
  assert.deepEqual(p._edit.offer.items.map((x) => x.entity_id), ["sensor.mista_pm10", "sensor.mista_co2"]);
  assert.match(root.innerHTML, /<div class="sp-offer" role="status"><span class="sp-offer-t">Also from <b>Mista wall<\/b>: PM10, CO₂<\/span><button class="btn" data-action="ed-add-offer">Add all 2<\/button>/);
  click({ action: "ed-add-offer" });
  assert.deepEqual(p._edit.draft.sensors.slice(-3).map((x) => x.entity_id), ["sensor.mista_pm1", "sensor.mista_pm10", "sensor.mista_co2"]);
  assert.equal(p._edit.offer, null);
  assert.equal(p._edit.addOpen, "sensor");
  // in the climate card: its temperature, nothing more to offer
  click({ action: "ed-add-toggle", menu: "sensor", group: "climate" });
  click({ action: "ed-add-sensor", entity: "sensor.mista_temp", type: "temperature" });
  assert.equal(p._edit.offer, null);
  assert.doesNotMatch(root.innerHTML, /class="sp-offer"/);
});

test("a list scrolled by hand stays where it was across a render", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  const at = (className, scrollTop) => ({ className, scrollTop, scrollLeft: 0 });
  const els = [at("sp-list", 240)];
  root.querySelectorAll = () => els;
  const kept = p._keepScroll();
  // Home Assistant's update renders the page again: a new list, at the top
  els[0] = at("sp-list", 0);
  p._restoreScroll(kept);
  assert.equal(els[0].scrollTop, 240);
  // another part in its place, or another view: from the top
  els[0] = at("menu", 0);
  p._restoreScroll(kept);
  assert.equal(els[0].scrollTop, 0);
  els[0] = at("sp-list", 0);
  p._view = "roomdetail";
  p._restoreScroll(kept);
  assert.equal(els[0].scrollTop, 0);
});

test("render puts the picker's scroll back", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  const fresh = { className: "sp-list", scrollTop: 0, scrollLeft: 0 };
  let current = { className: "sp-list", scrollTop: 180, scrollLeft: 0 };
  root.querySelectorAll = () => [current];
  let html = root.innerHTML;
  Object.defineProperty(root, "innerHTML", {
    get: () => html,
    set: (v) => {
      html = v;
      current = fresh;
    },
  });
  p._render();
  assert.equal(fresh.scrollTop, 180);
});

test("no render while a list scrolls", () => {
  const [p, root] = renderer("/rooms/r1/edit");
  root.innerHTML = "";
  p._scrolling = 1;
  p._render();
  assert.equal(root.innerHTML, "");
  assert.equal(p._deferred, true);
});

test("Add sensor: a VOC index without a VOC device class, by its name", () => {
  const [p] = renderer("/rooms/r1/edit");
  const st = (id, attributes, state = "90") =>
    (p._hass.states[id] = { entity_id: id, state, attributes: { state_class: "measurement", ...attributes } });
  st("sensor.desk_voc_index", { device_class: "aqi", friendly_name: "Desk VOC index" });
  st("sensor.office_purifier_tvoc", { friendly_name: "Office purifier TVOC" });
  st("sensor.office_purifier_tvoc_level", { friendly_name: "Office purifier TVOC level" }, "2");
  st("sensor.desk_aqi_voc", { device_class: "aqi", friendly_name: "Desk AQI VOC" }, "1");
  st("sensor.desk_air_quality_voc", { friendly_name: "Desk air quality VOC", state_class: undefined }, "GOOD");
  st("sensor.desk_aqi", { device_class: "aqi", friendly_name: "Desk AQI" }, "40");
  p._edit.addOpen = "sensor";
  p._edit.sensorType = "voc";
  const html = p._sensorPickerList();
  assert.match(html, /<div class="mh">VOC <span class="mh-n">2<\/span>/);
  assert.match(html, /sensor\.desk_voc_index/);
  assert.match(html, /sensor\.office_purifier_tvoc"/);
  assert.doesNotMatch(html, /tvoc_level|desk_aqi_voc|air_quality_voc|sensor\.desk_aqi"/);
});

function withDetection(path, detect = { enabled: true, temperature: true, co2: false }) {
  const [p, root] = renderer(path);
  const since = new Date(Date.now() - 4 * 60000).toISOString();
  const room = p._rooms.rooms[0];
  p._rooms.rooms = [{
    ...room,
    window_detect: detect,
    state: {
      ...room.state,
      window: {
        open: true,
        sensors: [detect.co2 && !detect.temperature ? "detected_co2" : "detected"],
        since,
        detected: {
          temperature: detect.temperature ? { open: true, since, drop: 1.4 } : null,
          co2: detect.co2 ? { open: !detect.temperature, since, drop: 180 } : null,
        },
      },
    },
  }];
  p._edit = null;
  p._render();
  return [p, root];
}

test("open windows detected from a quick drop of the temperature: the room's windows, its tile and the editor's options", () => {
  // no window sensor: the detection alone is the room's window
  assert.match(withDetection("")[1].innerHTML, /class="chip warning" title="Temperature drop · 4 min">Window open · 4 min</);
  let [p, root] = withDetection("/rooms/r1");
  p._fold = { sensors: true };
  p._selType = "window";
  p._render();
  let html = root.innerHTML;
  assert.match(html, /data-type="window">[\s\S]*?temperature drop[\s\S]*?<b>Open<\/b>/);
  assert.match(html, /Any of them, or a quick drop/);
  assert.match(html, /Temperature drop <span class="hint">a fall of 1 °C within 5 min on one of its sensors, until it is stable or rises<\/span><\/span><span class="tag">Detected<\/span><b>Open · −1\.4 °C<\/b>/);
  assert.doesNotMatch(html, /CO₂ drop/);
  // Setup: the detected window among the windows' sensors, while it is on
  [p, root] = withDetection("/rooms/r1/edit");
  html = root.innerHTML;
  assert.match(html, /<span class="sn">Temperature drop<\/span><span class="src">Auto<\/span><b>Open<\/b>/);
  assert.doesNotMatch(html, /data-field="window_detect\./); // the options are under Configuration
  p._setDraft("window_detect.temperature", false);
  assert.doesNotMatch(root.innerHTML, /<span class="sn">Temperature drop/);
  // Configuration: an option per source; CO2 needs a CO2 sensor
  p._edit.tab = "config";
  p._render();
  html = root.innerHTML;
  assert.match(html, /Detect open windows: temperature<div class="hint">A fall of 1 °C within 5 min on one of the room&#39;s temperature sensors is an open window, until it is stable or rises again/);
  assert.match(html, /data-action="ed-set" data-field="window_detect\.temperature" data-value="true"/);
  assert.match(html, /<div class="setting dim">\s*<div class="s-label">Detect open windows: CO₂<div class="hint">Needs a CO₂ sensor\./);
  assert.doesNotMatch(html, /Keep a detected window open|window_detect\.(drop|window_min|max_min|keep_min)/);
});

test("open windows detected from a quick drop of the CO2", () => {
  assert.match(withDetection("", { enabled: true, temperature: false, co2: true })[1].innerHTML, /title="CO₂ drop · 4 min">Window open · 4 min</);
  const [p, root] = withDetection("/rooms/r1", { enabled: true, temperature: false, co2: true });
  p._fold = { sensors: true };
  p._selType = "window";
  p._render();
  const html = root.innerHTML;
  assert.match(html, /data-type="window">[\s\S]*?CO₂ drop[\s\S]*?<b>Open<\/b>/);
  assert.match(html, /CO₂ drop <span class="hint">a fall of 150 ppm within 5 min on one of its sensors[^<]*<\/span><\/span><span class="tag">Detected<\/span><b>Open · −180 ppm<\/b>/);
  assert.doesNotMatch(html, /Temperature drop </);
});

test("the footer names the version without the build's hash", () => {
  const [p, root] = renderer("/rooms");
  p._panel = { config: { version: "0.3.1-0aff913517" } };
  p._render();
  assert.match(root.innerHTML, /<div class="footer muted">Room Climate 0\.3\.1<\/div>/);
});

test("a room's chart: a strip each for its windows, doors and presence, under the temperature", () => {
  const p = panel([], {
    "binary_sensor.r_windows": ["on"],
    "binary_sensor.r_doors": ["off"],
    "binary_sensor.r_presence": ["on"],
  });
  p._view = "roomdetail";
  p._detailId = "r1";
  const room = {
    id: "r1", sensors: [], humidifiers: [],
    entities: { temperature: "sensor.r_temperature", window: "binary_sensor.r_windows", door: "binary_sensor.r_doors", presence: "binary_sensor.r_presence" },
  };
  p._detailRoom = () => room;
  p._thermoInfo = () => null;
  const series = p._historySeries();
  const strips = series.filter((s) => s.binary);
  assert.deepEqual(strips.map((s) => [s.key, s.title, s.group, s.data]), [
    ["window", "Windows", "climate", "binary_sensor.r_windows|state"],
    ["door", "Doors", "climate", "binary_sensor.r_doors|state"],
    ["presence", "Presence", "climate", "binary_sensor.r_presence|state"],
  ]);
  // the legend: its state now, in words
  assert.match(p._legendChip(strips[0]), /<span class="sw band b-window"><\/span><span>Windows<\/span><b>Open<\/b>/);
  assert.match(p._legendChip(strips[1]), /<span>Doors<\/span><b>Closed<\/b>/);
  assert.match(p._legendChip(strips[2]), /<span>Presence<\/span><b>Occupied<\/b>/);
  // one strip each, open runs coloured, with its sign
  const start = 0;
  const step = 5 * 60e3;
  const h = {
    range: "day", start, end: start + 24 * 3600e3,
    data: {
      "sensor.r_temperature": [[0, 21], [step, 20]],
      "binary_sensor.r_windows|state": [[0, "off"], [step, "on"], [2 * step, "on"], [3 * step, "off"]],
      "binary_sensor.r_doors|state": [[0, "off"]],
      "binary_sensor.r_presence|state": [[0, "on"]],
    },
  };
  p._history = h;
  p._historyRange = "day";
  const html = p._historyGroups(series, series, h);
  const climate = html.split('data-group="climate"')[1];
  assert.equal((climate.match(/class="hist-band"/g) || []).length, 3);
  assert.match(climate, /<span class="strip-sign s-window" title="Windows">/);
  assert.match(climate, /<span class="strip-sign s-presence" title="Presence">/);
  assert.match(climate, /<rect class="b-window-on" x="[\d.]+" y="0" width="[\d.]+" height="10"><\/rect>/);
  assert.equal((climate.match(/class="b-window-on"/g) || []).length, 1); // one run
  assert.equal(p._bandWord(strips[2], "off"), "Empty");
});

test("no rooms: an empty state with a heading, the next step and New room", () => {
  const html = panel([])._roomsView();
  assert.match(html, /<div class="card empty-state"><div class="es-icon">/);
  assert.match(html, /<h2 class="es-h">No rooms yet<\/h2>/);
  assert.match(html, /<p class="es-text">Create a room for an area with a purifier or humidifier\./);
  assert.match(html, /<div class="es-actions"><button class="btn primary" data-action="navigate" data-path="\/room-climate\/rooms\/new">/);
});

test("loading: shown after a moment, so that a quick load does not flash", () => {
  const p = panel([]);
  p._data = null;
  assert.match(p._devicesStatus(), /<div class="card empty loading"><span class="spinner"><\/span> Loading…<\/div>/);
  p._rooms = null;
  assert.match(p._roomsStatus(), /class="card empty loading"/);
});

// a page of its own for the confirmation: the dialog, its two buttons and their listeners
function fakePage(p) {
  const made = [];
  const opener = { isConnected: true, focused: 0, focus() { this.focused++; } };
  p.shadowRoot = { activeElement: opener, appendChild() {} };
  globalThis.document = {
    createElement() {
      const on = {};
      const button = (value) => ({ value, on: {}, focused: 0, addEventListener(t, f) { this.on[t] = f; }, focus() { this.focused++; } });
      const buttons = [button("cancel"), button("ok")];
      const dlg = {
        attrs: {}, open: false, removed: false, on, buttons,
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(t, f) { on[t] = f; },
        querySelectorAll: () => buttons,
        querySelector: (s) => (s.includes("cancel") ? buttons[0] : buttons[1]),
        showModal() { this.open = true; },
        close() { this.open = false; },
        remove() { this.removed = true; },
      };
      made.push(dlg);
      return dlg;
    },
  };
  return { made, opener };
}

test("a confirmation: the question, what happens, a plain Cancel with the focus and the verb", async () => {
  const p = panel([]);
  const { made, opener } = fakePage(p);
  let renders = 0;
  p._render = () => renders++;
  const asked = p._confirm({ title: "Delete room?", text: "Bed <1> is deleted.", action: "Delete" });
  const [dlg] = made;
  assert.equal(dlg.attrs.role, "alertdialog");
  assert.equal(dlg.open, true);
  assert.equal(dlg.buttons[0].focused, 1);
  assert.match(dlg.innerHTML, /<h2 class="dlg-h" id="dlg-h">Delete room\?<\/h2>/);
  assert.match(dlg.innerHTML, /Bed &lt;1&gt; is deleted\./);
  assert.match(dlg.innerHTML, /<button class="dlg-btn" value="cancel">Cancel<\/button><button class="dlg-btn danger" value="ok">Delete<\/button>/);
  // renders wait while it is open: they would replace it
  assert.equal(p._dialogOpen, true);
  p._deferred = true;
  dlg.buttons[1].on.click();
  assert.equal(await asked, true);
  assert.equal(dlg.removed, true);
  assert.equal(p._dialogOpen, false);
  assert.equal(opener.focused, 1);
  assert.equal(renders, 1);
  delete globalThis.document;
});

test("a confirmation: Escape cancels; one that deletes nothing has no red button", async () => {
  const p = panel([]);
  const { made } = fakePage(p);
  p._render = () => {};
  const asked = p._confirm({ title: "Install firmware?", text: "Den gets 1.10.0.", action: "Install", danger: false });
  const [dlg] = made;
  assert.match(dlg.innerHTML, /<button class="dlg-btn main" value="ok">Install<\/button>/);
  let prevented = false;
  dlg.on.cancel({ preventDefault: () => (prevented = true) });
  assert.equal(await asked, false);
  assert.equal(prevented, true);
  delete globalThis.document;
});

test("a service button that asks first carries its confirmation", () => {
  const attrs = panel([])._svc("button", "press", "button.reset", {}, { title: "Reset filter life?", text: "It starts at 100 %.", action: "Reset" });
  const ask = attrs.match(/data-confirm="([^"]*)"/)[1].replaceAll("&quot;", '"');
  assert.deepEqual(JSON.parse(ask), { title: "Reset filter life?", text: "It starts at 100 %.", action: "Reset" });
});
