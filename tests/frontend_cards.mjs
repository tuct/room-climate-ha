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

// a control row's buttons: [its text or class, what it calls or sends]
const picks = (html) =>
  [...html.matchAll(/<button class="([^"]*)"[^>]*? data-act="(call|ws)" data-(?:calls|msg)="([^"]+)"[^>]*>(?:<span>)?([^<]*)/g)].map((m) => [
    m[4] || m[1],
    JSON.parse(m[3].replaceAll("&quot;", '"')),
  ]);
// a click on a row's button, as the browser would send it
const press = (c, dataset) =>
  c._click({ target: { closest: (s) => (s === "[data-act='dd']" ? (dataset.act === "dd" ? { dataset } : null) : { dataset }) } });
const SET = (changes) => ({ type: "room_climate/cards/set_room", room_id: "r1", ...changes });

test("the room card: tiles with their range, the room's AQI as a word, a control row per block", () => {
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
  // the blocks: humidifiers, then purifiers, each with its level bars; no status line, the row says it
  assert.ok(html.indexOf("Humidifier<span") < html.indexOf("Purifier<span"));
  assert.match(html, /<span class="ctl-n">Purifier<span class="lv" aria-hidden="true"><i class="f"><\/i><i class="f"><\/i><i class=""><\/i>/);
  assert.doesNotMatch(html, /class="ctl-s/);
  // the purifiers: on, Auto, Quiet picked
  assert.match(html, /<button class="gpwr on" aria-pressed="true" aria-label="Power of the purifiers in Living room"/);
  assert.match(html, /aria-label="Mode of the purifiers in Living room: Auto" data-act="dd" data-key="aq"><span>Auto<\/span>/);
  const all = picks(html);
  assert.deepEqual(all.filter(([, m]) => m.aq_profile), [
    ["Quiet", SET({ enabled: true, aq_mode: "quiet", aq_profile: "quiet" })],
    ["Normal", SET({ enabled: true, aq_mode: "normal", aq_profile: "normal" })],
    ["Fast", SET({ enabled: true, aq_mode: "fast", aq_profile: "fast" })],
  ]);
  assert.match(html, /<button class="on" aria-pressed="true" data-act="ws"[^>]*>Quiet</);
  // the humidifiers: Auto and its target, with the target's icon
  assert.match(html, /data-key="hum"><span>Auto<\/span>/);
  assert.match(html, /<span class="gval">50 %<\/span><button class="gstep" aria-label="Raise the target" data-act="ws"/);
  assert.match(html, /<svg class="tgi c-hum"[^>]*aria-label="Target humidity">/);
  assert.deepEqual(all.filter(([, m]) => m.hum_target).map(([, m]) => m.hum_target), [49, 51]);
  assert.deepEqual(all.filter(([t]) => t.startsWith("gpwr")).map(([, m]) => m), [SET({ hum_enabled: false }), SET({ enabled: false })]);
});

test("the room card's rows: off, nothing picked; Manual's levels; on/off humidifiers just on", () => {
  let html = card("room", { area: "living_room" }, {
    states: { "fan.living_room": ["off", { preset_mode: "Quiet" }], "humidifier.living_room": ["off", { mode: "Manual", humidity: 50 }] },
  }).root.innerHTML;
  assert.match(html, /<button class="gpwr" aria-pressed="false" aria-label="Power of the purifiers in Living room"/);
  assert.doesNotMatch(html, /class="on"/);
  // on/off humidifiers only: Manual has no levels, no target outside Auto
  assert.doesNotMatch(html, /hum_manual_level|class="gval/);
  // Manual at a level, the room's Levoit humidifier with its mist levels
  const r = card("room", { area: "living_room" }, {
    states: {
      "fan.living_room": ["on", { preset_mode: "Manual", percentage: 75 }],
      "humidifier.living_room": ["on", { mode: "Manual", humidity: 50, level: 2 }],
    },
  });
  r.c._snap.humidifiers = [{ entity_id: "humidifier.office" }];
  r.c._dd = "hum";
  r.c._render();
  html = r.root.innerHTML;
  const levels = picks(html).filter(([, m]) => m.manual_level || m.hum_manual_level);
  assert.deepEqual(
    levels.map(([t, m]) => [t, m.manual_level || m.hum_manual_level]),
    [["1", 1], ["2", 2], ["3", 3], ["4", 4], ["1", 1], ["2", 2], ["3", 3], ["4", 4]],
  );
  assert.match(html, /<button class="on" aria-pressed="true" aria-label="Mist level 2"/);
  assert.match(html, /<button class="on" aria-pressed="true" aria-label="Level 3"/);
  assert.match(html, /<span class="ctl-n">Purifier<span class="lv" aria-hidden="true"><i class="f"><\/i><i class="f"><\/i><i class="f"><\/i><i class=""><\/i><\/span>/);
  // its menu: Manual and Auto with what each does; Auto goes back to the room's profile
  assert.match(html, /<button class="cur" role="option" aria-selected="true" data-act="ws"[^>]*><span>Manual<\/span><span class="hint">mist 1–4<\/span>/);
  assert.ok(picks(html).some(([, m]) => m.hum_mode === "auto" && m.hum_enabled && Object.keys(m).length === 4));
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

test("the room card, medium: air only, humidity only, or both, each with its row", () => {
  const grid = { columns: 6, rows: 4 };
  const fanOnly = { ...ROOM, entities: { ...ROOM.entities, humidifier: undefined } };
  let html = card("room", { area: "living_room", grid_options: grid }, { room: fanOnly }).root.innerHTML;
  assert.match(html, /<div class="big"><b>7<\/b><span class="muted">PM2\.5 µg\/m³<\/span><\/div>/);
  assert.match(html, /<span class="aqw" title="Room AQI, calculated from the particles"><i class="dot" style="background: #ffff00"><\/i>Moderate<\/span>/);
  assert.match(html, /21\.4 °C · 44 %/);
  assert.match(html, /<span class="ctl-n">Purifier<\/span><\/span><\/div><div class="gctl">/);
  assert.doesNotMatch(html, /Humidifier/);
  const humOnly = { ...ROOM, entities: { ...ROOM.entities, fan: undefined } };
  html = card("room", { area: "living_room", grid_options: grid }, { room: humOnly }).root.innerHTML;
  assert.match(html, /<div class="big hum"><b>44<\/b><span class="muted">% · target 50<\/span><\/div>/);
  assert.match(html, /<span class="ctl-n">Humidifier<\/span><\/span><\/div><div class="gctl">/);
  assert.match(html, /<span class="gval">50 %<\/span>/);
  html = card("room", { area: "living_room", grid_options: grid }).root.innerHTML;
  assert.match(html, /<div class="mh"><span class="trunc nm" data-act="more">Living room<\/span><span class="aqw"/);
  assert.match(html, /21\.4 °C · 44 % · PM2\.5 7 µg\/m³/);
  assert.equal((html.match(/class="gctl"/g) || []).length, 2);
});

test("the room card, small: the values, the AQI's word and the modes in one row", () => {
  const html = card("room", { area: "living_room", grid_options: { columns: 12, rows: 1 } }).root.innerHTML;
  assert.match(html, /<span class="trunc nm">Living room<\/span><span class="cv">21\.4 °C<\/span><span class="cv">44 %<\/span><span class="aqw"[^>]*><i class="dot" style="background: #ffff00"><\/i>Moderate<\/span><span class="mchip">Auto 50 % · Quiet<\/span>/);
});

test("the room card's show and controls; a pick sends it, the mode's menu opens and closes", async () => {
  const { c, root } = card("room", { area: "living_room", show: ["pm25"], controls: ["humidity"] });
  assert.doesNotMatch(root.innerHTML, /Temperature|class="aqi"|data-key="aq"/);
  assert.match(root.innerHTML, /PM2\.5/);
  const sent = [];
  c._hass.callWS = async (msg) => sent.push(msg);
  await press(c, { act: "ws", msg: JSON.stringify(SET({ hum_enabled: false })) });
  assert.deepEqual(sent, [SET({ hum_enabled: false })]);
  // the menu: one open at a time, closed by any click
  await press(c, { act: "dd", key: "hum" });
  assert.match(root.innerHTML, /class="ddb open"[^]*class="ddm" role="listbox"/);
  await press(c, { act: "noop" });
  assert.doesNotMatch(root.innerHTML, /class="ddm"/);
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
  c._dd = "ac:climate.office_ac";
  c._render();
  const html = root.innerHTML;
  // heating and A/C first, with the thermostat's state and target
  assert.match(html, /<span class="ctl-n">Heating \/ AC<\/span><span class="ctl-s trunc">Heating · set to 21 °C<\/span>/);
  assert.ok(html.indexOf("Heating / AC") < html.indexOf("Humidifier<span"));
  assert.match(html, /Window open/);
  assert.match(html, /data-value="binary_sensor\.office_door">Door open</);
  assert.match(html, />Empty</);
  assert.match(html, /Office AC<\/span><span class="muted trunc">Cooling · 24 °C now/);
  // its row: power (Off), its modes without Off, the target up to its 23.5
  const ac = picks(html).filter(([, calls]) => Array.isArray(calls) && calls[0][2].entity_id === "climate.office_ac");
  assert.deepEqual(ac, [
    ["gpwr on", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "off" }]]],
    ["Cool", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "cool" }]]],
    ["Dry", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "dry" }]]],
    ["Fan only", [["climate", "set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "fan_only" }]]],
    ["−", [["climate", "set_temperature", { entity_id: "climate.office_ac", temperature: 22.5 }]]],
    ["+", [["climate", "set_temperature", { entity_id: "climate.office_ac", temperature: 23.5 }]]],
  ]);
  assert.match(html, /<span>Dry<\/span><span class="hint">dries the air<\/span>/);
  assert.match(html, /<span class="gval">23\.0 °C<\/span>/);
  await press(c, { act: "call", calls: JSON.stringify(ac[4][1]) });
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
  assert.doesNotMatch(root.innerHTML, /Window open|data-act="ac-target"/);
  assert.match(root.innerHTML, />Occupied</);
  assert.match(root.innerHTML, /Office AC<\/span><span class="muted trunc">Off</);
  ({ root } = card("room", { area: "living_room", show: ["temperature"], controls: [] }, { room: OFFICE, states: OFFICE_STATES }));
  assert.doesNotMatch(root.innerHTML, /Heating|Office AC|Window open|Empty/);
  // the A/C units without the heating sensor shown: A/C
  ({ root } = card("room", { area: "living_room", show: ["temperature"], controls: ["ac"] }, { room: { ...OFFICE, thermostat: null }, states: OFFICE_STATES }));
  assert.match(root.innerHTML, /<span class="ctl-n">A\/C<\/span><span class="ctl-s trunc">1 unit<\/span>/);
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

test("the room card sets the main thermostat: Heat or Auto, its target from 17 to 26 °C; off, a pick switches it on", () => {
  const states = {
    ...OFFICE_STATES,
    "climate.office_vt": ["heat", { hvac_modes: ["auto", "heat", "off"], temperature: 17, min_temp: 5, max_temp: 30, target_temp_step: 0.5 }],
  };
  const { c, root } = card("room", { area: "living_room" }, { room: OFFICE, states });
  c._dd = "th";
  c._render();
  const html = root.innerHTML;
  const vt = picks(html).filter(([, calls]) => Array.isArray(calls) && calls.at(-1)[2].entity_id === "climate.office_vt");
  assert.deepEqual(vt, [
    ["gpwr on", [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "off" }]]],
    ["Heat", [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "heat" }]]],
    ["Auto", [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "auto" }]]],
    ["+", [["climate", "set_temperature", { entity_id: "climate.office_vt", temperature: 17.5 }]]],
  ]);
  assert.match(html, /<span>Heat<\/span><span class="hint">to the target<\/span>[^]*<span>Auto<\/span><span class="hint">its own schedule<\/span>/);
  assert.match(html, /aria-label="Lower the target" disabled>−<\/button><span class="gval">17\.0 °C<\/span>/);
  assert.match(html, /<svg class="tgi c-temp"/);
  assert.ok(html.indexOf('data-key="th"') < html.indexOf("Office AC"));
  assert.ok(c._watched().includes("climate.office_vt"));
  // at 26 no higher; off: its target still, a change switches it back on in Heat first
  let r = card("room", { area: "living_room" }, { room: OFFICE, states: { ...states, "climate.office_vt": ["heat", { hvac_modes: ["off", "heat"], temperature: 26 }] } });
  assert.match(r.root.innerHTML, /<span class="gval">26\.0 °C<\/span><button class="gstep" aria-label="Raise the target" disabled>/);
  r = card("room", { area: "living_room" }, { room: OFFICE, states: { ...states, "climate.office_vt": ["off", { hvac_modes: ["off", "heat"], temperature: 21 }] } });
  assert.match(r.root.innerHTML, /<button class="gpwr" aria-pressed="false" aria-label="Power of the heating in Living room"/);
  assert.ok(
    picks(r.root.innerHTML).some(
      ([, calls]) => Array.isArray(calls) && calls.length === 2 && calls[0][2].hvac_mode === "heat" && calls[1][2].temperature === 21.5,
    ),
  );
  r = card("room", { area: "living_room", controls: ["ac", "humidity", "air_quality"] }, { room: OFFICE, states });
  assert.doesNotMatch(r.root.innerHTML, /data-key="th"/);
});

test("the thermostat on the medium, small and list cards", async () => {
  const states = {
    ...OFFICE_STATES,
    "climate.office_vt": ["heat", { hvac_modes: ["off", "heat", "auto"], temperature: 21, current_temperature: 20.5,
      hvac_action: "heating", friendly_name: "Office VT", min_temp: 5, max_temp: 30 }],
  };
  // medium with heating only: the temperature large, its target, the row
  let { root } = card("room", { area: "living_room", controls: ["heating"], grid_options: { columns: 6, rows: 4 } }, { room: OFFICE, states });
  assert.match(root.innerHTML, /<div class="big temp"><b>21\.4<\/b><span class="muted">°C · target 21 °C<\/span><\/div>/);
  assert.match(root.innerHTML, /<span class="ctl-n">Heating<\/span><span class="ctl-s trunc">Heating<\/span>/);
  assert.match(root.innerHTML, /data-key="th"><span>Heat<\/span>[^]*<span class="gval">21\.0 °C<\/span>/);
  // medium by default: as before, no heating
  ({ root } = card("room", { area: "living_room", grid_options: { columns: 6, rows: 4 } }, { room: OFFICE, states }));
  assert.doesNotMatch(root.innerHTML, /data-key="th"/);
  // small: the heating first in its chip
  ({ root } = card("room", { area: "living_room", grid_options: { columns: 12, rows: 1 } }, { room: OFFICE, states }));
  assert.match(root.innerHTML, /<span class="mchip">Heat 21 °C · Auto 50 % · Quiet<\/span>/);
  // the list: the thermostat under its room: power, then Heat or Auto, then its target
  const room = { ...OFFICE, entities: { ...OFFICE.entities, fan: "fan.living_room" } };
  const l = card("list", { items: "all" }, { room, states });
  l.c._size = () => ({ rows: 0, columns: 12 });
  l.c._render();
  const html = l.root.innerHTML;
  assert.match(html, /<div class="lrow sub"><span class="icn xs on"[^]*?Office VT<\/div>\s*<div class="trunc air muted">20\.5 °C now · Heating<\/div><\/div><button class="gpwr on" data-act="power" data-id="climate\.office_vt"/);
  assert.match(html, /aria-label="Mode for Office VT" ><option value="heat" selected>Heat<\/option><option value="auto">Auto<\/option><\/select>/);
  assert.match(html, /<option value="21" selected>21 °C<\/option>/);
  assert.match(html, /<option value="17">17 °C<\/option>[^]*<option value="26">26 °C<\/option><\/select>/);
  assert.match(html, /1 of 1 purifier running/);
  const change = (act, value) => l.c._onChange({ target: { closest: () => ({ value, dataset: { act, id: "climate.office_vt" }, blur() {} }) } });
  change("mode", "auto");
  await change("opt", "21.5");
  await l.c._onClick({ target: { closest: () => ({ dataset: { act: "power", id: "climate.office_vt" } }) } });
  assert.deepEqual(l.calls, [
    ["climate.set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "auto" }],
    ["climate.set_temperature", { entity_id: "climate.office_vt", temperature: 21.5 }],
    ["climate.set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "off" }],
  ]);
});

test("the list card: a room's Manual or Auto with its level or profile; a purifier's modes, speed, preference or note", async () => {
  const states = {
    "fan.bedroom": ["on", { preset_mode: "Auto", preset_modes: ["Manual", "Sleep", "Auto", "Pet"], percentage: 25, percentage_step: 25 }],
    "select.bedroom_auto": ["Quiet", { options: ["Default", "Quiet", "Room Size"] }],
  };
  const l = card("list", { items: "all" }, { states });
  l.c._snap.purifiers[0].auto_mode = "select.bedroom_auto";
  l.c._size = () => ({ rows: 0, columns: 12 });
  l.c._render();
  let html = l.root.innerHTML;
  // the room: Auto, its profile Quiet
  assert.match(html, /aria-label="Mode for Living room" ><option value="manual">Manual<\/option><option value="auto" selected>Auto<\/option>/);
  assert.match(html, /aria-label="Profile for Living room" ><option value="quiet" selected>Quiet<\/option>/);
  // the purifier: its modes, Auto's preference
  assert.match(html, /aria-label="Mode for Bedroom purifier" ><option value="Manual">Manual<\/option><option value="Sleep">Sleep<\/option><option value="Auto" selected>Auto<\/option><option value="Pet">Pet<\/option>/);
  assert.match(html, /aria-label="Auto for Bedroom purifier" ><option value="Default">Default<\/option><option value="Quiet" selected>Quiet<\/option>/);
  const sent = [];
  l.c._hass.callWS = async (msg) => sent.push(msg);
  const change = (id, act, value) => l.c._onChange({ target: { closest: () => ({ value, dataset: { act, id }, blur() {} }) } });
  await change("fan.living_room", "mode", "manual");
  await change("fan.living_room", "opt", "fast");
  await change("fan.bedroom", "opt", "Default");
  assert.deepEqual(sent, [SET({ enabled: true, aq_mode: "manual" }), SET({ enabled: true, aq_mode: "fast", aq_profile: "fast" })]);
  assert.deepEqual(l.calls, [["select.select_option", { entity_id: "select.bedroom_auto", option: "Default" }]]);
  // Pet: a note; off: no speed picked, a speed switches it on
  l.c._hass.states["fan.bedroom"].attributes.preset_mode = "Pet";
  l.c._render();
  assert.match(l.root.innerHTML, /<span class="lnote trunc" style="width:86px" title="Stronger on pet hair and odours">/);
  l.c._hass.states["fan.bedroom"] = { entity_id: "fan.bedroom", state: "off", attributes: { preset_mode: "Manual", preset_modes: ["Manual", "Auto"], percentage: 0, percentage_step: 25 } };
  l.c._render();
  html = l.root.innerHTML;
  assert.match(html, /aria-label="Speed for Bedroom purifier" ><option value="" selected>—<\/option><option value="1">Speed 1<\/option>/);
});

test("the purifier card: power, then its modes, then speeds, its preference or a note; no power in the header", () => {
  const states = {
    "fan.bedroom": ["on", { preset_mode: "Manual", preset_modes: ["Manual", "Sleep", "Auto", "Pet"], percentage: 50, percentage_step: 25 }],
    "select.bedroom_auto": ["Quiet", { options: ["Default", "Quiet", "Room Size"] }],
  };
  const p = card("purifier", { entity: "fan.bedroom" }, { states });
  p.c._snap.purifiers[0].auto_mode = "select.bedroom_auto";
  p.c._size = () => ({ rows: 4, columns: 12 });
  p.c._dd = "dev";
  p.c._render();
  let html = p.root.innerHTML;
  assert.doesNotMatch(html, /class="pwr/);
  assert.match(html, /<button class="gpwr on"[^>]*data-calls="\[\[&quot;fan&quot;,&quot;turn_off&quot;/);
  assert.match(html, /<span>Sleep<\/span><span class="hint">quiet, dark<\/span>/);
  assert.match(html, /<span>Pet<\/span><span class="hint">pet hair, odours<\/span>/);
  assert.deepEqual(
    picks(html).filter(([, c]) => c[0][1] === "set_percentage").map(([t]) => t),
    ["1", "2", "3", "4"],
  );
  assert.match(html, /<button class="on" aria-pressed="true" aria-label="Speed 2"/);
  // Auto: its preference; Pet: a note
  p.c._hass.states["fan.bedroom"].attributes.preset_mode = "Auto";
  p.c._render();
  html = p.root.innerHTML;
  assert.match(html, /aria-label="Auto preference of Bedroom purifier"/);
  assert.match(html, /<button class="on" aria-pressed="true" data-act="call"[^>]*>Quiet</);
  p.c._hass.states["fan.bedroom"].attributes.preset_mode = "Pet";
  p.c._render();
  assert.match(p.root.innerHTML, /<span class="gnote">Stronger on pet hair and odours<\/span>/);
});
