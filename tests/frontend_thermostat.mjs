// Thermostats in the device list and on their page, shown only.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

const VALVE = {
  id: "t1",
  kind: "thermostat",
  source: "climate",
  name: "office-valve",
  title: "Office valve",
  model: null,
  online: true,
  controls: {
    "climate.climate": "climate.office",
    "sensor.battery": "sensor.office_battery",
    "binary_sensor.window_open": "binary_sensor.office_window",
    "sensor.valve_position": "sensor.office_valve",
  },
  supported: true,
  options: { type: "heating", room_level: false, target_step: null },
  platform: "zha",
  maker: "Acme",
  device_model: "TRV 1",
};
const AC = {
  ...VALVE,
  id: "t2",
  name: "bedroom-ac",
  title: "Bedroom AC",
  controls: { "climate.climate": "climate.bedroom" },
  options: { ...VALVE.options, type: "ac" },
  platform: "daikin",
  maker: null,
  device_model: null,
};
const PURIFIER = {
  id: "p1",
  kind: "purifier",
  source: "levoit_esphome",
  name: "den",
  title: "Den purifier",
  model: "CORE300S",
  online: true,
  controls: { "fan.fan": "fan.den" },
  supported: true,
};

const STATES = {
  "climate.office": [
    "heat",
    { hvac_modes: ["off", "heat"], hvac_action: "heating", current_temperature: 19.5, temperature: 21, preset_mode: "comfort" },
  ],
  "sensor.office_battery": ["80", { unit_of_measurement: "%" }],
  "binary_sensor.office_window": ["off"],
  "sensor.office_valve": ["42", { unit_of_measurement: "%" }],
  "climate.bedroom": [
    "heat_cool",
    { hvac_modes: ["off", "cool", "heat_cool"], hvac_action: "idle", current_temperature: 24, target_temp_low: 20, target_temp_high: 25, fan_mode: "auto" },
  ],
  "fan.den": ["off", { percentage: 0 }],
};

function panel(devices, states = STATES) {
  const p = Object.create(Panel.prototype);
  p._data = { devices };
  p._rooms = { rooms: [], purifiers: [], humidifiers: [], dismissed_areas: [] };
  p._route = { prefix: "/room-climate", path: "" };
  p._hass = { states: {}, config: { unit_system: { temperature: "°C" } } };
  for (const [entityId, [state, attributes = {}]] of Object.entries(states))
    p._hass.states[entityId] = { entity_id: entityId, state, attributes };
  p._histHidden = new Set();
  return p;
}

test("thermostats have a heading of their own, after the purifiers", () => {
  const html = panel([VALVE, PURIFIER, AC])._overview();
  const purifiers = html.indexOf("Air purifiers");
  const thermostats = html.indexOf("Thermostats");
  assert.ok(purifiers >= 0 && thermostats > purifiers);
  // a thermostat is no purifier: its card comes after the heading
  assert.ok(html.indexOf("Office valve") > thermostats);
  assert.ok(html.indexOf("Den purifier") < thermostats);
});

test("a thermostat's card: what it reads, its target, what it is doing", () => {
  const p = panel([VALVE]);
  const html = p._thermostatCard(VALVE);
  assert.match(html, /Office valve/);
  assert.match(html, /Acme TRV 1/);
  assert.match(html, /Heating/);
  assert.match(html, /<b>19\.5<\/b><sup>°C<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Now</);
  assert.match(html, /<b>21<\/b><sup>°C<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Target</);
  assert.match(html, /<b>42<\/b><sup>%<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Valve</);
  assert.match(html, /title="Found by the Climate profile">Climate</);
  assert.match(html, /data-path="\/room-climate\/device\/office-valve"/);
  assert.match(html, /class="dcard thermo on"/);
  // no power button, no speed: shown only
  assert.doesNotMatch(html, /data-action="svc"/);
});

test("an A/C unit's card: its range in heat and cool, its drawing", () => {
  const html = panel([AC])._thermostatCard(AC);
  assert.match(html, /A\/C unit/);
  assert.match(html, /<b>20–25<\/b><sup>°C<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Target</);
  assert.match(html, /Idle/);
  assert.match(html, /<rect x="5" y="13" width="38"/);
});

test("an offline thermostat says so", () => {
  const states = { ...STATES, "climate.office": ["unavailable", {}] };
  const html = panel([VALVE], states)._thermostatCard(VALVE);
  assert.match(html, /Offline/);
  assert.match(html, /class="dcard thermo offline"/);
});

test("an open window shows on the card", () => {
  const states = { ...STATES, "binary_sensor.office_window": ["on"] };
  assert.match(panel([VALVE], states)._thermostatCard(VALVE), /Window open/);
});

test("a thermostat's page: hero, heating, valve and info; nothing to set", () => {
  const p = panel([VALVE]);
  p._page = VALVE;
  const html = p._devicePage();
  assert.match(html, /<span class="hs-title active">Heating<\/span>/);
  assert.match(html, /Heat · to 21 °C · comfort/);
  assert.match(html, /<h2>Heating<\/h2>/);
  assert.match(html, /Valve open/);
  assert.match(html, /Battery/);
  assert.match(html, /<h2>Info<\/h2>/);
  assert.match(html, /climate\.office/);
  assert.match(html, /data-path="\/config\/devices\/device\/t1"/);
  // the climate profile's notice, with its corrections
  assert.match(html, /Found by the <b>Climate<\/b> profile/);
  assert.match(html, /data-path="\/room-climate\/devices\/map\/t1">Correct the mapping/);
  assert.doesNotMatch(html, /data-action="svc"/);
  // no purifier sections
  assert.doesNotMatch(html, /Automatic|Sleep|Filter/);
});

test("an A/C unit's page: cooling and heating, its fan", () => {
  const p = panel([AC]);
  p._page = AC;
  const html = p._devicePage();
  assert.match(html, /<h2>Cooling and heating<\/h2>/);
  assert.match(html, /Heat and cool/);
  assert.match(html, /20–25 °C/);
  assert.match(html, /<span class="readout">auto<\/span>/);
});

test("a thermostat's history: its sensors only", () => {
  const p = panel([VALVE]);
  p._view = "device";
  p._page = VALVE;
  assert.deepEqual(p._historySeries(), []);
  p._page = { ...VALVE, controls: { ...VALVE.controls, "sensor.current_temperature": "sensor.t", "sensor.humidity": "sensor.h" } };
  assert.deepEqual(
    p._historySeries().map((s) => [s.key, s.entity, s.axis]),
    [
      ["sensor.current_temperature", "sensor.t", "left"],
      ["sensor.humidity", "sensor.h", "right"],
    ],
  );
});
