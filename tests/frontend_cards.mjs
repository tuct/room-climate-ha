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

test("the room card: tiles with their range, the room's AQI as a word, the control blocks and the target", () => {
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
  // the blocks: humidifiers, then purifiers, each with its level bars and status
  assert.ok(html.indexOf("Humidifier<span") < html.indexOf("Purifier<span"));
  assert.match(html, /<span class="ctl-n">Purifier<span class="lv" aria-hidden="true"><i class="f"><\/i><i class="f"><\/i><i class=""><\/i>/);
  assert.match(html, /<span class="ctl-s trunc">Quiet · level 2<\/span>/);
  assert.match(html, /class="on" aria-pressed="true" data-act="aq" data-value="Quiet"/);
  assert.match(html, /<span class="ctl-s trunc">Auto · level 3<\/span>/);
  assert.match(html, /class="on" aria-pressed="true" data-act="hum" data-value="Auto"/);
  assert.match(html, /data-act="target" data-value="49"/);
  assert.match(html, /<span>50 %<\/span>/);
});

test("the room card's status: off, manual as set, at target; the target in Auto only", () => {
  let html = card("room", { area: "living_room" }, {
    states: { "fan.living_room": ["off", {}], "humidifier.living_room": ["on", { mode: "Manual", humidity: 50 }] },
  }).root.innerHTML;
  assert.match(html, /<span class="ctl-s trunc">Off<\/span>/);
  assert.match(html, /<span class="ctl-s trunc">Manual · as set<\/span>/);
  assert.doesNotMatch(html, /data-act="target"/);
  html = card("room", { area: "living_room" }, {
    states: { "fan.living_room": ["on", { preset_mode: "Manual" }], "humidifier.living_room": ["on", { mode: "Auto", humidity: 50, level: 0 }] },
  }).root.innerHTML;
  assert.match(html, /<span class="ctl-s trunc">Manual · as set<\/span>/);
  assert.match(html, /<span class="ctl-s trunc">Auto · at target<\/span>/);
  // Manual at a level: the speed and the mist picked for the room
  html = card("room", { area: "living_room" }, {
    states: {
      "fan.living_room": ["on", { preset_mode: "Manual", percentage: 75 }],
      "humidifier.living_room": ["on", { mode: "Manual", humidity: 50, level: 2 }],
    },
  }).root.innerHTML;
  assert.match(html, /<span class="ctl-s trunc">Manual · speed 3<\/span>/);
  assert.match(html, /<span class="ctl-s trunc">Manual · mist 2<\/span>/);
  assert.match(html, /<span class="ctl-n">Purifier<span class="lv" aria-hidden="true"><i class="f"><\/i><i class="f"><\/i><i class="f"><\/i><i class=""><\/i><\/span>/);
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

test("the room card, medium: air only, humidity only, or both with two smaller switches", () => {
  const grid = { columns: 6, rows: 4 };
  const fanOnly = { ...ROOM, entities: { ...ROOM.entities, humidifier: undefined } };
  let html = card("room", { area: "living_room", grid_options: grid }, { room: fanOnly }).root.innerHTML;
  assert.match(html, /<div class="big"><b>7<\/b><span class="muted">PM2\.5 µg\/m³<\/span><\/div>/);
  assert.match(html, /<span class="aqw" title="Room AQI, calculated from the particles"><i class="dot" style="background: #ffff00"><\/i>Moderate<\/span>/);
  assert.match(html, /21\.4 °C · 44 %/);
  assert.match(html, /<span class="ctl-n">Purifier<\/span><span class="ctl-s trunc">Quiet · level 2<\/span>/);
  assert.match(html, /aria-label="Manual" >Man\.<\/button>/);
  assert.doesNotMatch(html, /Humidifier/);
  const humOnly = { ...ROOM, entities: { ...ROOM.entities, fan: undefined } };
  html = card("room", { area: "living_room", grid_options: grid }, { room: humOnly }).root.innerHTML;
  assert.match(html, /<div class="big hum"><b>44<\/b><span class="muted">% · target 50<\/span><\/div>/);
  assert.match(html, /<span class="ctl-n">Humidifier<\/span><span class="ctl-s trunc">Auto · level 3<\/span>/);
  assert.match(html, /<div class="center"><div class="tgt">/);
  html = card("room", { area: "living_room", grid_options: grid }).root.innerHTML;
  assert.match(html, /<div class="mh"><span class="trunc nm" data-act="more">Living room<\/span><span class="aqw"/);
  assert.match(html, /21\.4 °C · 44 % · PM2\.5 7 µg\/m³/);
  assert.equal((html.match(/class="seg sm"/g) || []).length, 2);
  assert.match(html, /Auto · level 3<\/span><\/span><div class="tgt"><button class="pwr sm xs"/);
});

test("the room card, small: the values, the AQI's word and the modes in one row", () => {
  const html = card("room", { area: "living_room", grid_options: { columns: 12, rows: 1 } }).root.innerHTML;
  assert.match(html, /<span class="trunc nm">Living room<\/span><span class="cv">21\.4 °C<\/span><span class="cv">44 %<\/span><span class="aqw"[^>]*><i class="dot" style="background: #ffff00"><\/i>Moderate<\/span><span class="mchip">Auto 50 % · Quiet<\/span>/);
});

test("the room card's show and controls, and its services", () => {
  const { c, root, calls } = card("room", { area: "living_room", show: ["pm25"], controls: ["humidity"] });
  assert.doesNotMatch(root.innerHTML, /Temperature|class="aqi"|data-act="aq"/);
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

test("the room card: heating, the A/C units, an open window, an open door and presence", () => {
  const { c, root, calls } = card("room", { area: "living_room" }, { room: OFFICE, states: OFFICE_STATES });
  const html = root.innerHTML;
  // heating and A/C first, with the thermostat's state and target
  assert.match(html, /<span class="ctl-n">Heating \/ AC<\/span><span class="ctl-s trunc">Heating · set to 21 °C<\/span>/);
  assert.ok(html.indexOf("Heating / AC") < html.indexOf("Humidifier<span"));
  assert.match(html, /Window open/);
  assert.match(html, /data-value="binary_sensor\.office_door">Door open</);
  assert.match(html, />Empty</);
  assert.match(html, /Office AC<\/span><span class="muted trunc">Cooling · 24 °C now/);
  assert.match(html, /aria-pressed="true" data-act="ac-mode" data-entity="climate\.office_ac" data-value="cool"/);
  assert.match(html, /<span>23 °C<\/span>/);
  // the max is 23.5: one step up, then no further
  assert.match(html, /data-act="ac-target" data-entity="climate\.office_ac" data-value="23\.5"/);
  assert.doesNotMatch(html, /data-act="ac-mode"[^>]*data-value="off"/); // off is the power button

  const click = (act, value, entity) => c._onClick({ target: { closest: () => ({ dataset: { act, value, entity } }) } });
  click("ac-power", "off", "climate.office_ac");
  click("ac-mode", "dry", "climate.office_ac");
  click("ac-target", "22.5", "climate.office_ac");
  click("ac-power", "off", "climate.not_ours"); // the card controls its room's units only
  assert.deepEqual(calls, [
    ["climate.turn_off", { entity_id: "climate.office_ac" }],
    ["climate.set_hvac_mode", { entity_id: "climate.office_ac", hvac_mode: "dry" }],
    ["climate.set_temperature", { entity_id: "climate.office_ac", temperature: 22.5 }],
  ]);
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

test("the room card sets the main thermostat: its mode, Off first, its target from 17 to 26 °C", () => {
  const states = {
    ...OFFICE_STATES,
    "climate.office_vt": ["heat", { hvac_modes: ["auto", "heat", "off"], temperature: 17, min_temp: 5, max_temp: 30, target_temp_step: 0.5 }],
  };
  const { c, root, calls } = card("room", { area: "living_room" }, { room: OFFICE, states });
  const html = root.innerHTML;
  // in the heating block, before the A/C units: Off, Heat, Auto and the target
  assert.match(html, /<div class="seg" role="group" aria-label="Heating mode for Living room"><button class="" aria-pressed="false" data-act="th-mode" data-value="off" >Off<\/button><button class="on" aria-pressed="true" data-act="th-mode" data-value="heat" >Heat<\/button><button class="" aria-pressed="false" data-act="th-mode" data-value="auto" >Auto<\/button><\/div>/);
  assert.match(html, /aria-label="Lower the target" data-act="th-target" data-value="17" disabled>/);
  assert.match(html, /<span>17 °C<\/span><button class="pwr sm" aria-label="Raise the target" data-act="th-target" data-value="17\.5" >/);
  assert.ok(html.indexOf('data-act="th-mode"') < html.indexOf("Office AC"));
  assert.ok(c._watched().includes("climate.office_vt"));
  const click = (act, value) => c._onClick({ target: { closest: () => ({ dataset: { act, value } }) } });
  click("th-mode", "auto");
  click("th-target", "17.5");
  assert.deepEqual(calls, [
    ["climate.set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "auto" }],
    ["climate.set_temperature", { entity_id: "climate.office_vt", temperature: 17.5 }],
  ]);
  // at 26 no higher; off: no target; not among its controls: none
  let r = card("room", { area: "living_room" }, { room: OFFICE, states: { ...states, "climate.office_vt": ["heat", { hvac_modes: ["off", "heat"], temperature: 26 }] } });
  assert.match(r.root.innerHTML, /aria-label="Raise the target" data-act="th-target" data-value="26" disabled>/);
  r = card("room", { area: "living_room" }, { room: OFFICE, states: { ...states, "climate.office_vt": ["off", { hvac_modes: ["off", "heat"], temperature: 21 }] } });
  assert.doesNotMatch(r.root.innerHTML, /data-act="th-target"/);
  r = card("room", { area: "living_room", controls: ["ac", "humidity", "air_quality"] }, { room: OFFICE, states });
  assert.doesNotMatch(r.root.innerHTML, /data-act="th-mode"/);
});

test("the thermostat on the medium, small and list cards", () => {
  const states = {
    ...OFFICE_STATES,
    "climate.office_vt": ["heat", { hvac_modes: ["off", "heat", "auto"], temperature: 21, current_temperature: 20.5,
      hvac_action: "heating", friendly_name: "Office VT", min_temp: 5, max_temp: 30 }],
  };
  // medium with heating only: the temperature large, its target, the modes over the stepper
  let { root } = card("room", { area: "living_room", controls: ["heating"], grid_options: { columns: 6, rows: 4 } }, { room: OFFICE, states });
  assert.match(root.innerHTML, /<div class="big temp"><b>21\.4<\/b><span class="muted">°C · target 21 °C<\/span><\/div>/);
  assert.match(root.innerHTML, /<span class="ctl-n">Heating<\/span><span class="ctl-s trunc">Heating<\/span>/);
  assert.match(root.innerHTML, /data-act="th-mode" data-value="heat"[^]*<div class="center"><div class="tgt">/);
  // medium by default: as before, no heating
  ({ root } = card("room", { area: "living_room", grid_options: { columns: 6, rows: 4 } }, { room: OFFICE, states }));
  assert.doesNotMatch(root.innerHTML, /th-mode/);
  // small: the heating first in its chip
  ({ root } = card("room", { area: "living_room", grid_options: { columns: 12, rows: 1 } }, { room: OFFICE, states }));
  assert.match(root.innerHTML, /<span class="mchip">Heat 21 °C · Auto 50 % · Quiet<\/span>/);
  // the list: the thermostat under its room, its mode and target as dropdowns
  const room = { ...OFFICE, entities: { ...OFFICE.entities, fan: "fan.living_room" } };
  const l = card("list", { items: "all" }, { room, states });
  l.c._size = () => ({ rows: 0, columns: 12 });
  l.c._render();
  const html = l.root.innerHTML;
  assert.match(html, /<div class="lrow sub"><span class="icn xs on"[^]*?Office VT<\/div>\s*<div class="trunc air muted">20\.5 °C now · Heating<\/div>/);
  assert.match(html, /<option value="heat" selected>Heat<\/option>/);
  assert.match(html, /<option value="21" selected>21 °C<\/option>/);
  assert.match(html, /<option value="17">17 °C<\/option>[^]*<option value="26">26 °C<\/option><\/select>/);
  assert.match(html, /1 of 1 purifier running/);
  const change = (act, value) => l.c._onChange({ target: { closest: () => ({ value, dataset: { act, id: "climate.office_vt" }, blur() {} }) } });
  change("mode", "off");
  change("speed", "21.5");
  l.c._onClick({ target: { closest: () => ({ dataset: { act: "power", id: "climate.office_vt" } }) } });
  assert.deepEqual(l.calls, [
    ["climate.set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "off" }],
    ["climate.set_temperature", { entity_id: "climate.office_vt", temperature: 21.5 }],
    ["climate.turn_off", { entity_id: "climate.office_vt" }],
  ]);
});
