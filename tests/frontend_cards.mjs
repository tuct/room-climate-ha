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
  "fan.living_room": ["on", { preset_mode: "Quiet", percentage: 50 }],
  "humidifier.living_room": ["on", { mode: "Auto", humidity: 50, level: 3 }],
  "sensor.living_room_air_quality": ["1"],
  "sensor.living_room_temperature": ["21.43", { unit_of_measurement: "°C", sensors: ["a", "b"], min: 20.8, max: 22.1 }],
  "sensor.living_room_humidity": ["44", { unit_of_measurement: "%", sensors: ["c"], min: 44, max: 44 }],
  "sensor.living_room_pm2_5": ["7", { unit_of_measurement: "µg/m³", sensors: ["d"] }],
  "sensor.living_room_aqi": ["29", { category: "good", main_pollutant: "pm25" }],
  "fan.bedroom": ["on", { percentage: 25, percentage_step: 25 }],
};

function card(kind, config, { room = ROOM, states = {} } = {}) {
  const Card = defined.get(`room-climate-${kind}-card`);
  const c = Object.create(Card.prototype);
  const root = { innerHTML: "" };
  Object.defineProperty(c, "shadowRoot", { value: root });
  c._snap = { rooms: [room], purifiers: [{ entity_id: "fan.bedroom", title: "Bedroom purifier" }], humidifiers: [], groups: [] };
  c._hass = { states: {}, areas: { living_room: { name: "Living room" } } };
  for (const [id, [state, attributes = {}]] of Object.entries({ ...STATES, ...states }))
    c._hass.states[id] = { entity_id: id, state, attributes };
  const calls = [];
  c._hass.callService = (domain, service, data) => calls.push([`${domain}.${service}`, data]);
  c._config = config;
  c._render();
  return { c, root, calls };
}

// a control's buttons: [its text or class, what it calls or sends]
const picks = (html) =>
  [...html.matchAll(/<button class="([^"]*)"[^>]*? data-act="(call|ws)" data-(?:calls|msg)="([^"]+)"[^>]*>([^<]*)/g)].map((m) => [
    m[4] || m[1],
    JSON.parse(m[3].replaceAll("&quot;", '"')),
  ]);
// a click on a button, as the browser would send it
const press = (c, dataset) => c._click({ target: { closest: () => ({ dataset }) } });
const SET = (changes) => ({ type: "room_climate/cards/set_room", room_id: "r1", ...changes });
const of = (html, id) => picks(html).filter(([, calls]) => Array.isArray(calls) && calls.at(-1)[2].entity_id === id);

test("the room card: tiles with their range, the room's AQI as a word, a track control per block", () => {
  const { root } = card("room", { area: "living_room" });
  const html = root.innerHTML;
  assert.match(html, /Living room/);
  assert.match(html, /1 purifier · 1 humidifier/);
  // the tiles: the value with its unit under it, the name, min · max
  assert.match(html, /<b>21\.4<\/b><sup>°C<\/sup><\/span><\/span>\s*<span class="t-nl"><span class="t-lbl">Temperature<\/span><\/span><span class="t-range">min 20\.8 · max 22\.1<\/span>/);
  assert.match(html, /<b>44<\/b><sup>%<\/sup>/);
  // PM2.5's dot on fixed cut-offs
  assert.match(html, /<span class="t-lbl">PM2\.5<\/span><i class="dot q0" title="Under 12 µg\/m³"><\/i>/);
  // the room's AQI: its air quality (1) in the calculated AQI's words, never a number
  assert.match(html, /<button class="aqi" data-act="more" data-value="sensor\.living_room_air_quality" title="Room AQI, calculated from the particles"><i class="dot" style="background: #ffff00"><\/i>Moderate<\/button>/);
  assert.doesNotMatch(html, /AQI <b>|29/);
  // the blocks: humidity, then air quality, each with what it is at
  assert.match(html, /<span class="csn trunc">Humidity<\/span><span class="css trunc"><b>44 %<\/b><\/span>/);
  assert.match(html, /<span class="csn trunc">Air quality<\/span><span class="css trunc">PM2\.5 <b>7<\/b> µg\/m³<\/span>/);
  assert.ok(html.indexOf('csn trunc">Humidity') < html.indexOf('csn trunc">Air quality'));
  // the purifiers: the disc is the power; Auto in Quiet, the speed it runs at lit softly
  assert.match(html, /<button class="tk-disc" aria-pressed="true" aria-label="Switch off the purifiers in Living room"/);
  const all = picks(html);
  assert.deepEqual(all.filter(([, m]) => m.aq_profile), [
    ["Quiet", SET({ enabled: true, aq_mode: "quiet", aq_profile: "quiet" })],
    ["Normal", SET({ enabled: true, aq_mode: "normal", aq_profile: "normal" })],
    ["Fast", SET({ enabled: true, aq_mode: "fast", aq_profile: "fast" })],
  ]);
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-act="ws"[^>]*>Quiet</);
  assert.match(html, /<button class="tk-sg soft" aria-pressed="false" aria-label="Speed 2"/);
  // the humidifiers: Auto to its target, − and +; on/off ones: On, lit softly while Auto runs them
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-act="ws"[^>]*>Target 50 %</);
  assert.deepEqual(all.filter(([, m]) => m.hum_target).map(([, m]) => m.hum_target), [49, 51]);
  assert.match(html, /<button class="tk-sg soft" aria-pressed="false" data-act="ws"[^>]*>On</);
  assert.deepEqual(all.filter(([t]) => t.startsWith("tk-disc")).map(([, m]) => m), [SET({ hum_enabled: false }), SET({ enabled: false })]);
});

test("the room card's controls: off, nothing lit; Manual's speeds and mist levels; on/off humidifiers just on", () => {
  let html = card("room", { area: "living_room" }, {
    states: { "fan.living_room": ["off", { preset_mode: "Quiet" }], "humidifier.living_room": ["off", { mode: "Manual", humidity: 50 }] },
  }).root.innerHTML;
  assert.match(html, /<button class="tk-disc off" aria-pressed="false" aria-label="Switch on the purifiers in Living room"/);
  assert.doesNotMatch(html, /tk-sg (on|soft)/);
  // on/off humidifiers only: no mist levels
  assert.doesNotMatch(html, /hum_manual_level/);
  // Manual at a level, the room's Levoit humidifier with its mist levels
  const r = card("room", { area: "living_room" }, {
    states: {
      "fan.living_room": ["on", { preset_mode: "Manual", percentage: 75 }],
      "humidifier.living_room": ["on", { mode: "Manual", humidity: 50, level: 2 }],
    },
  });
  r.c._snap.humidifiers = [{ entity_id: "humidifier.office" }];
  r.c._render();
  html = r.root.innerHTML;
  const levels = picks(html).filter(([, m]) => m.manual_level || m.hum_manual_level);
  assert.deepEqual(
    levels.map(([t, m]) => [t, m.manual_level || m.hum_manual_level]),
    [["1", 1], ["2", 2], ["3", 3], ["4", 4], ["1", 1], ["2", 2], ["3", 3], ["4", 4]],
  );
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" aria-label="Mist level 2"/);
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" aria-label="Speed 3"/);
  // the target picks Auto again; it is not lit in Manual
  assert.ok(picks(html).some(([t, m]) => t === "Target 50 %" && m.hum_mode === "auto" && m.hum_enabled && Object.keys(m).length === 4));
  assert.match(html, /<button class="tk-sg" aria-pressed="false" data-act="ws"[^>]*>Target 50 %</);
});

test("the room card's AQI follows Room AQI from: the AQI index's four words", () => {
  const room = { ...ROOM, aqi_from: "index", entities: { ...ROOM.entities, aqi: "sensor.living_room_aqi_index" } };
  const states = { "sensor.living_room_aqi_index": ["4"], "sensor.living_room_air_quality": ["4"] };
  let html = card("room", { area: "living_room" }, { room, states }).root.innerHTML;
  assert.match(html, /title="Room AQI, from the AQI index"><i class="dot" style="background: var\(--lv-q4\)"><\/i>Poor<\/button>/);
  // without an index value: calculated, Unhealthy for a 4 from before 0.5
  html = card("room", { area: "living_room" }, { room, states: { ...states, "sensor.living_room_aqi_index": ["unavailable"] } }).root.innerHTML;
  assert.match(html, /<i class="dot" style="background: #ff0000"><\/i>Unhealthy<\/button>/);
});


test("the room card, medium: air only, humidity only, or both, each with its control", () => {
  const grid = { columns: 6, rows: 4 };
  const fanOnly = { ...ROOM, entities: { ...ROOM.entities, humidifier: undefined } };
  let html = card("room", { area: "living_room", grid_options: grid }, { room: fanOnly }).root.innerHTML;
  assert.match(html, /<div class="big"><b>7<\/b><span class="muted">PM2\.5 µg\/m³<\/span><\/div>/);
  assert.match(html, /<span class="aqw" title="Room AQI, calculated from the particles"><i class="dot" style="background: #ffff00"><\/i>Moderate<\/span>/);
  assert.match(html, /21\.4 °C · 44 %/);
  assert.match(html, /<div class="clab">Purifier<\/div><div class="tk-ctl" data-act="none">/);
  assert.doesNotMatch(html, /Humidifier/);
  const humOnly = { ...ROOM, entities: { ...ROOM.entities, fan: undefined } };
  html = card("room", { area: "living_room", grid_options: grid }, { room: humOnly }).root.innerHTML;
  assert.match(html, /<div class="big hum"><b>44<\/b><span class="muted">% · target 50<\/span><\/div>/);
  assert.match(html, /<div class="clab">Humidifier<\/div><div class="tk-ctl" data-act="none">/);
  assert.match(html, />Target 50 %</);
  // both: the purifiers first, each with what it is at
  html = card("room", { area: "living_room", grid_options: grid }).root.innerHTML;
  assert.match(html, /<div class="mh"><span class="trunc nm" data-act="more">Living room<\/span><span class="aqw"/);
  assert.match(html, /<div class="clab">Purifier · PM2\.5 7<\/div>[^]*<div class="clab">Humidifier · 44 %<\/div>/);
  assert.equal((html.match(/class="tk-ctl"/g) || []).length, 2);
});

test("the room card, small: the values, the AQI's word and the modes in one row", () => {
  const html = card("room", { area: "living_room", grid_options: { columns: 12, rows: 1 } }).root.innerHTML;
  assert.match(html, /<span class="trunc nm">Living room<\/span><span class="cv">21\.4 °C<\/span><span class="cv">44 %<\/span><span class="aqw"[^>]*><i class="dot" style="background: #ffff00"><\/i>Moderate<\/span><span class="mchip">Auto 50 % · Quiet<\/span>/);
});


test("the room card's show and controls; a pick sends it, a click beside the keys does nothing", async () => {
  const { c, root } = card("room", { area: "living_room", show: ["pm25"], controls: ["humidity"] });
  assert.doesNotMatch(root.innerHTML, /Temperature|class="aqi"|Auto profiles/);
  assert.match(root.innerHTML, /PM2\.5/);
  const sent = [];
  let opened = 0;
  c._hass.callWS = async (msg) => sent.push(msg);
  c._moreInfo = () => opened++;
  await press(c, { act: "ws", msg: JSON.stringify(SET({ hum_enabled: false })) });
  assert.deepEqual(sent, [SET({ hum_enabled: false })]);
  await press(c, { act: "none" });
  assert.equal(sent.length, 1);
  assert.equal(opened, 0);
});

// the office: a thermostat, an A/C unit, a window and presence
const OFFICE = {
  ...ROOM,
  entities: { ...ROOM.entities, heating: "sensor.office_heating", window: "binary_sensor.office_window",
    door: "binary_sensor.office_door", presence: "binary_sensor.office_presence" },
  thermostat: "climate.office_vt",
  ac_units: [{ entity_id: "climate.office_ac", name: "Office AC", target_step: null }],
};
const OFFICE_STATES = {
  "sensor.office_heating": ["heating", { target: 21, current: 20.54, target_low: null, target_high: null, override: false }],
  "binary_sensor.office_window": ["on"],
  "binary_sensor.office_door": ["on"],
  "binary_sensor.office_presence": ["off"],
  "climate.office_ac": ["cool", { hvac_modes: ["off", "cool", "dry", "fan_only"], temperature: 23, current_temperature: 24,
    hvac_action: "cooling", min_temp: 16, max_temp: 23.5, target_temp_step: 0.5 }],
};

test("the room card: heating, the A/C units, an open window, an open door and presence", async () => {
  const { c, root, calls } = card("room", { area: "living_room" }, { room: OFFICE, states: OFFICE_STATES });
  const html = root.innerHTML;
  // heating and A/C first, with the heating's state and target
  assert.match(html, /<span class="csn trunc">Heating \/ AC<\/span><span class="css trunc">Heating · set to 21 °C<\/span>/);
  assert.ok(html.indexOf("Heating / AC") < html.indexOf('csn trunc">Humidity'));
  assert.match(html, /Window open/);
  assert.match(html, /data-value="binary_sensor\.office_door">Door open</);
  assert.match(html, />Empty</);
  assert.match(html, /Office AC<\/span><span class="muted trunc">Cooling · 24 °C now/);
  // its control: the disc (off), Cool − target + up to its 23.5, its other modes
  const ac = of(html, "climate.office_ac");
  assert.deepEqual(ac, [
    ["tk-disc t", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "off" }]]],
    ["−", [["climate", "set_temperature", { entity_id: "climate.office_ac", temperature: 22.5 }]]],
    ["Target 23.0 °C", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "cool" }]]],
    ["+", [["climate", "set_temperature", { entity_id: "climate.office_ac", temperature: 23.5 }]]],
    ["Dry", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "dry" }]]],
    ["Fan only", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "fan_only" }]]],
  ]);
  assert.match(html, /<span class="tk-lab">Cool<\/span>/);
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-act="call"[^>]*>Target 23\.0 °C</);
  await press(c, { act: "call", calls: JSON.stringify(ac[1][1]) });
  assert.deepEqual(calls, [["climate.set_temperature", { entity_id: "climate.office_ac", temperature: 22.5 }]]);
  assert.ok(c._watched().includes("climate.office_ac"));
  assert.ok(c._watched().includes("sensor.office_heating"));
});

test("the room card: heating and the A/C units left out, or off", () => {
  const off = {
    ...OFFICE_STATES,
    "climate.office_ac": ["off", { hvac_modes: ["off", "cool"], temperature: 23 }],
    "binary_sensor.office_window": ["off"],
    "binary_sensor.office_presence": ["on"],
  };
  let { root } = card("room", { area: "living_room" }, { room: OFFICE, states: off });
  assert.doesNotMatch(root.innerHTML, /Window open|tk-sg on" aria-pressed="true" data-act="call"/);
  assert.match(root.innerHTML, />Occupied</);
  assert.match(root.innerHTML, /Office AC<\/span><span class="muted trunc">Off</);
  ({ root } = card("room", { area: "living_room", show: ["temperature"], controls: [] }, { room: OFFICE, states: OFFICE_STATES }));
  assert.doesNotMatch(root.innerHTML, /Heating|Office AC|Window open|Empty/);
  // the A/C units without the heating sensor shown: A/C
  ({ root } = card("room", { area: "living_room", show: ["temperature"], controls: ["ac"] }, { room: { ...OFFICE, thermostat: null }, states: OFFICE_STATES }));
  assert.match(root.innerHTML, /<span class="csn trunc">A\/C<\/span><span class="css trunc">1 unit<\/span>/);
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

test("the list and group cards name a room's air in its AQI's words, as the room card", () => {
  const { c, root } = card("list", { items: "all" });
  c._size = () => ({ rows: 0, columns: 12 });
  c._render();
  // air quality 1, calculated: Moderate, in the US AQI's colour
  assert.match(root.innerHTML, /<span class="dot" style="background: #ffff00"><\/span>PM2\.5 7 µg\/m³ · Moderate/);
  const room = { ...ROOM, members: ROOM.purifiers };
  const g = card("group", { group: "r1" });
  g.c._snap.groups = [room];
  g.c._render();
  assert.match(g.root.innerHTML, /<span class="t-lbl">AQI<\/span><i class="dot" style="background: #ffff00" title="Room AQI, calculated from the particles"><\/i><\/span>\s*<span class="t-nl"><b class="t-word">Moderate<\/b>/);
  assert.doesNotMatch(g.root.innerHTML, /Very good|Bad</);
});


test("the room card sets the main thermostat: Heat − target +, Auto; 17 to 26 °C; off, a pick switches it on", () => {
  const states = {
    ...OFFICE_STATES,
    "climate.office_vt": ["heat", { hvac_modes: ["auto", "heat", "off"], temperature: 17, min_temp: 5, max_temp: 30, target_temp_step: 0.5 }],
  };
  const { c, root } = card("room", { area: "living_room" }, { room: OFFICE, states });
  const html = root.innerHTML;
  assert.deepEqual(of(html, "climate.office_vt"), [
    ["tk-disc t", [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "off" }]]],
    ["Target 17.0 °C", [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "heat" }]]],
    ["+", [["climate", "set_temperature", { entity_id: "climate.office_vt", temperature: 17.5 }]]],
    ["Auto · its schedule", [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "auto" }]]],
  ]);
  assert.match(html, /<span class="tk-lab">Heat<\/span><button class="tk-tb" aria-label="Lower the target temperature" disabled>−<\/button>/);
  assert.match(html, /<button class="tk-sg ton" aria-pressed="true" data-act="call"[^>]*>Target 17\.0 °C</);
  assert.ok(html.indexOf("Target 17.0") < html.indexOf("Office AC"));
  assert.ok(c._watched().includes("climate.office_vt"));
  // at 26 no higher; off: its target still, a change switches it back on in Heat first
  let r = card("room", { area: "living_room" }, { room: OFFICE, states: { ...states, "climate.office_vt": ["heat", { hvac_modes: ["off", "heat"], temperature: 26 }] } });
  assert.match(r.root.innerHTML, /aria-label="Raise the target temperature" disabled>\+/);
  r = card("room", { area: "living_room" }, { room: OFFICE, states: { ...states, "climate.office_vt": ["off", { hvac_modes: ["off", "heat"], temperature: 21 }] } });
  assert.match(r.root.innerHTML, /<button class="tk-disc t off" aria-pressed="false" aria-label="Switch on the heating in Living room"/);
  assert.ok(
    of(r.root.innerHTML, "climate.office_vt").some(
      ([, calls]) => calls.length === 2 && calls[0][2].hvac_mode === "heat" && calls[1][2].temperature === 21.5,
    ),
  );
  r = card("room", { area: "living_room", controls: ["ac", "humidity", "air_quality"] }, { room: OFFICE, states });
  assert.doesNotMatch(r.root.innerHTML, /the heating in/);
});

test("the thermostat on the medium, small and list cards", async () => {
  const states = {
    ...OFFICE_STATES,
    "climate.office_vt": ["heat", { hvac_modes: ["off", "heat", "auto"], temperature: 21, current_temperature: 20.5,
      hvac_action: "heating", friendly_name: "Office VT", min_temp: 5, max_temp: 30 }],
  };
  // medium with heating only: the temperature large, its target, the control
  let { root } = card("room", { area: "living_room", controls: ["heating"], grid_options: { columns: 6, rows: 4 } }, { room: OFFICE, states });
  assert.match(root.innerHTML, /<div class="big temp"><b>21\.4<\/b><span class="muted">°C · target 21 °C<\/span><\/div>/);
  assert.match(root.innerHTML, /<div class="clab">Heating<span class="muted">Heating<\/span><\/div><div class="tk-ctl"/);
  assert.match(root.innerHTML, />Target 21\.0 °C</);
  // medium by default: as before, no heating
  ({ root } = card("room", { area: "living_room", grid_options: { columns: 6, rows: 4 } }, { room: OFFICE, states }));
  assert.doesNotMatch(root.innerHTML, /the heating in/);
  // small: the heating first in its chip
  ({ root } = card("room", { area: "living_room", grid_options: { columns: 12, rows: 1 } }, { room: OFFICE, states }));
  assert.match(root.innerHTML, /<span class="mchip">Heat 21 °C · Auto 50 % · Quiet<\/span>/);
  // the list: the thermostat under its room: its icon the power, Heat − target +, Auto
  const room = { ...OFFICE, entities: { ...OFFICE.entities, fan: "fan.living_room" } };
  const l = card("list", { items: "all" }, { room, states });
  l.c._size = () => ({ rows: 0, columns: 12 });
  l.c._render();
  const html = l.root.innerHTML;
  assert.match(html, /<div class="lrow sub"><div class="line"><button class="tk-disc t" aria-pressed="true" aria-label="Switch off Office VT"[^]*?Office VT<\/div>\s*<div class="trunc air muted">20\.5 °C now · Heating<\/div><\/div><\/div><div class="tk-trks" data-act="none">/);
  const vt = of(html, "climate.office_vt");
  assert.deepEqual(vt.map(([t]) => t), ["tk-disc t", "−", "Target 21.0 °C", "+", "Auto · its schedule"]);
  assert.match(html, /1 of 1 purifier running/);
  await press(l.c, { act: "call", calls: JSON.stringify(vt[3][1]) });
  await press(l.c, { act: "call", calls: JSON.stringify(vt[0][1]) });
  assert.deepEqual(l.calls, [
    ["climate.set_temperature", { entity_id: "climate.office_vt", temperature: 21.5 }],
    ["climate.set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "off" }],
  ]);
});

test("the list card: a room's Auto profiles and speeds; a purifier's modes and speeds; its power and parts as set", () => {
  const states = {
    "fan.bedroom": ["on", { preset_mode: "Auto", preset_modes: ["Manual", "Sleep", "Auto", "Pet"], percentage: 25, percentage_step: 25 }],
  };
  const l = card("list", { items: "all" }, { states });
  l.c._size = () => ({ rows: 0, columns: 12 });
  l.c._render();
  let html = l.root.innerHTML;
  // the room: Auto in Quiet, speed 2 lit softly; its icon the power
  const room = picks(html).filter(([, m]) => m.room_id);
  assert.deepEqual(room.map(([t]) => t), ["tk-disc", "Quiet", "Normal", "Fast", "1", "2", "3", "4"]);
  assert.deepEqual(room[0][1], SET({ enabled: false }));
  assert.deepEqual(room[5][1], SET({ enabled: true, aq_mode: "manual", manual_level: 2 }));
  // the purifier: Auto first, no Manual (its speeds); a speed picks Manual first
  const fan = of(html, "fan.bedroom");
  assert.deepEqual(fan.map(([t]) => t), ["tk-disc", "Auto", "Sleep", "Pet", "1", "2", "3", "4"]);
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-act="call"[^>]*>Auto</);
  assert.match(html, /<button class="tk-sg soft" aria-pressed="false" aria-label="Speed 1"/);
  assert.deepEqual(fan[5][1], [
    ["fan", "set_preset_mode", { entity_id: "fan.bedroom", preset_mode: "Manual" }],
    ["fan", "set_percentage", { entity_id: "fan.bedroom", percentage: 50 }],
  ]);
  // off: nothing lit; a speed switches it on in Manual
  l.c._hass.states["fan.bedroom"] = { entity_id: "fan.bedroom", state: "off", attributes: { preset_mode: "Manual", preset_modes: ["Manual", "Auto"], percentage: 0, percentage_step: 25 } };
  l.c._render();
  html = l.root.innerHTML;
  assert.deepEqual(of(html, "fan.bedroom")[2][1][0], ["fan", "turn_on", { entity_id: "fan.bedroom", preset_mode: "Manual" }]);
  // power only: no tracks; no power: the icon only
  l.c._config = { items: "devices", controls: ["power"] };
  l.c._render();
  assert.doesNotMatch(l.root.innerHTML, /class="tk-trk/);
  assert.match(l.root.innerHTML, /<button class="tk-disc off"/);
  l.c._config = { items: "devices", controls: ["mode", "speed"] };
  l.c._render();
  assert.match(l.root.innerHTML, /<span class="tk-disc off" aria-hidden="true">/);
  assert.doesNotMatch(l.root.innerHTML, /aria-label="Switch/);
});

test("the purifier card: the disc is the power, then its modes and speeds; small: speeds only", () => {
  const states = {
    "fan.bedroom": ["on", { preset_mode: "Manual", preset_modes: ["Manual", "Sleep", "Auto", "Pet"], percentage: 50, percentage_step: 25 }],
  };
  const p = card("purifier", { entity: "fan.bedroom" }, { states });
  p.c._size = () => ({ rows: 4, columns: 12 });
  p.c._render();
  let html = p.root.innerHTML;
  assert.doesNotMatch(html, /class="pwr|preference/);
  assert.match(html, /<div class="status muted">Manual · 2<\/div>/);
  assert.match(html, /<button class="tk-disc" aria-pressed="true" aria-label="Switch off Bedroom purifier"[^>]*data-calls="\[\[&quot;fan&quot;,&quot;turn_off&quot;/);
  const fan = of(html, "fan.bedroom");
  assert.deepEqual(fan.map(([t]) => t), ["tk-disc", "Auto", "Sleep", "Pet", "1", "2", "3", "4"]);
  // Manual: a speed is set at once
  assert.deepEqual(fan[4][1], [["fan", "set_percentage", { entity_id: "fan.bedroom", percentage: 25 }]]);
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" aria-label="Speed 2"/);
  // Auto: lit; the speed it runs at lit softly
  p.c._hass.states["fan.bedroom"].attributes.preset_mode = "Auto";
  p.c._render();
  html = p.root.innerHTML;
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-act="call"[^>]*>Auto</);
  assert.match(html, /<button class="tk-sg soft" aria-pressed="false" aria-label="Speed 2"/);
  // small: its speeds under the name, no modes
  p.c._size = () => ({ rows: 2, columns: 6 });
  p.c._render();
  html = p.root.innerHTML;
  assert.match(html, /aria-label="Speed 1"/);
  assert.doesNotMatch(html, />Sleep</);
});

test("the humidifier card: Auto with its target, its modes, then its mist levels", () => {
  const h = { entity_id: "humidifier.office", title: "Office humidifier", model: "OASISMIST450S", fan: "fan.office_mist" };
  const states = {
    "humidifier.office": ["on", { mode: "Auto", available_modes: ["Manual", "Sleep", "Auto"], humidity: 50, min_humidity: 30, max_humidity: 80 }],
    "fan.office_mist": ["on", { percentage: 33.33, percentage_step: 11.11 }],
  };
  const r = card("humidifier", { entity: "humidifier.office" }, { states });
  r.c._snap.humidifiers = [h];
  r.c._size = () => ({ rows: 4, columns: 12 });
  r.c._render();
  let html = r.root.innerHTML;
  const all = of(html, "humidifier.office").concat(of(html, "fan.office_mist"));
  assert.match(html, /<button class="tk-sg on" aria-pressed="true" data-act="call"[^>]*>Auto · 50 %</);
  assert.match(html, /<button class="tk-sg" aria-pressed="false" data-act="call"[^>]*>Sleep</);
  assert.doesNotMatch(html, />Manual</);
  assert.deepEqual(all.find(([t]) => t === "+")[1], [["humidifier", "set_humidity", { entity_id: "humidifier.office", humidity: 51 }]]);
  // the mist levels: 9, the one Auto runs at lit softly; a level picks Manual first
  const mist = of(html, "fan.office_mist");
  assert.equal(mist.length, 9);
  assert.match(html, /<button class="tk-sg soft" aria-pressed="false" aria-label="Mist 3"/);
  assert.deepEqual(mist[0][1], [
    ["humidifier", "set_mode", { entity_id: "humidifier.office", mode: "Manual" }],
    ["fan", "set_percentage", { entity_id: "fan.office_mist", percentage: 11 }],
  ]);
  // off: − switches it on in Auto first
  r.c._hass.states["humidifier.office"].state = "off";
  r.c._render();
  html = r.root.innerHTML;
  assert.deepEqual(of(html, "humidifier.office").find(([t]) => t === "−")[1], [
    ["humidifier", "turn_on", { entity_id: "humidifier.office" }],
    ["humidifier", "set_mode", { entity_id: "humidifier.office", mode: "Auto" }],
    ["humidifier", "set_humidity", { entity_id: "humidifier.office", humidity: 49 }],
  ]);
});
