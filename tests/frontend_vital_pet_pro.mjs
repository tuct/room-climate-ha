import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

// a Vital Pet Pro page: controls key -> state
function petPro(states, model = "VITALPETPRO") {
  const panel = Object.create(Panel.prototype);
  const controls = {};
  const hass = { states: {} };
  for (const [key, [state, attributes = {}]] of Object.entries(states)) {
    const entityId = key.replace(/^text_sensor\./, "sensor.");
    controls[key] = entityId;
    hass.states[entityId] = { entity_id: entityId, state, attributes };
  }
  panel._page = { model, controls, options: { timer_needs_power: model === "VITALPETPRO" } };
  panel._hass = hass;
  return panel;
}

test("the timer needs the purifier on: the ESP clears it while off", () => {
  const off = petPro({ "fan.fan": ["off"], "number.timer": ["0", { unit_of_measurement: "min" }] })._timerSection();
  assert.match(off, /Turn the purifier on to set one/);
  assert.match(off, /<button class="opt" disabled/);
  const on = petPro({ "fan.fan": ["on"], "number.timer": ["0", { unit_of_measurement: "min" }] })._timerSection();
  assert.match(on, /Pick a time to turn the purifier off/);
  assert.doesNotMatch(on, /<button class="opt" disabled/);
});

test("other purifiers set a timer while off, as before", () => {
  const core = petPro({ "fan.fan": ["off"], "number.timer": ["0", { unit_of_measurement: "min" }] }, "CORE300S");
  assert.doesNotMatch(core._timerSection(), /disabled/);
});

test("self clean: start, running with its time left, paused", () => {
  const idle = petPro({ "switch.self_clean": ["off"], "sensor.self_clean_remaining": ["0", { unit_of_measurement: "s" }] });
  const idleHtml = idle._selfCleanSection();
  assert.match(idleHtml, /Self clean/);
  assert.match(idleHtml, /Cleans the pre-filter for 12 minutes/);
  assert.doesNotMatch(idleHtml, /Time left/);

  const running = petPro({
    "switch.self_clean": ["on"],
    "sensor.self_clean_remaining": ["541", { unit_of_measurement: "s" }],
  })._selfCleanSection();
  assert.match(running, /off pauses it/);
  assert.match(running, /10 min/);

  const paused = petPro({
    "switch.self_clean": ["off"],
    "binary_sensor.self_clean_paused": ["on"],
    "sensor.self_clean_remaining": ["300", { unit_of_measurement: "s" }],
  })._selfCleanSection();
  assert.match(paused, /Paused; on resumes it/);
  assert.match(paused, /5 min/);
});

test("no self clean switch, no section", () => {
  assert.equal(petPro({ "switch.display": ["on"] }, "VITAL200S")._selfCleanSection(), "");
});

test("TVOC shows with its level's dot; the AQI as its word and dot, never a number", () => {
  const hero = petPro({
    "sensor.pm25": ["3", { unit_of_measurement: "µg/m³" }],
    "sensor.aqi": ["4"],
    "sensor.tvoc": ["120"],
    "sensor.tvoc_level": ["2"],
  })._hero();
  assert.match(hero, /<b>3<\/b><sup>µg\/m³<\/sup>/);
  assert.match(hero, /<div class="stile word"><span class="stile-top">.*?<span class="stile-lbl">Air quality<\/span><i class="gd-dot" style="background: var\(--lv-q4\)" title="Poor"><\/i><\/span>\s*<span class="stile-nl"><b class="stile-word" title="Poor">Poor<\/b>/s);
  assert.match(hero, /<b>120<\/b><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">TVOC<\/span><i class="gd-dot q1" title="Good">/);
});

// auto clean, run by the ESP: the mode, its time, and in Auto the % and the use so far
function autoClean(mode) {
  return petPro({
    "switch.self_clean": ["off"],
    "select.auto_clean_mode": [mode, { options: ["Off", "Schedule", "Auto"] }],
    "datetime.auto_clean_time": ["21:30:00"],
    "number.auto_clean_after": ["10", { min: 5, max: 50, step: 5, unit_of_measurement: "%" }],
    "sensor.auto_clean_filter_used": ["3.46", { unit_of_measurement: "%" }],
  })._selfCleanSection();
}

test("auto clean off: the choice only", () => {
  const html = autoClean("Off");
  assert.match(html, /Auto clean/);
  assert.match(html, />Every day</);
  assert.match(html, />By filter use</);
  assert.match(html, /Starts a clean by itself/);
  assert.doesNotMatch(html, /type="time"/);
  assert.doesNotMatch(html, /Once used/);
});

test("auto clean every day: the time, no %", () => {
  const html = autoClean("Schedule");
  assert.match(html, /Every day at the set time/);
  assert.match(html, /<input type="time" value="21:30" data-time="datetime.auto_clean_time" >/);
  assert.doesNotMatch(html, /Once used/);
});

test("auto clean by filter use: the time, the % and the use since the last clean", () => {
  const html = autoClean("Auto");
  assert.match(html, /type="time" value="21:30"/);
  assert.match(html, /Once used/);
  assert.match(html, /10 %/);
  assert.match(html, /Used since the last clean/);
  assert.match(html, /3\.5 %/);
});

test("no auto clean entities, the section as before", () => {
  const html = petPro({ "switch.self_clean": ["off"] })._selfCleanSection();
  assert.doesNotMatch(html, /Auto clean/);
});
