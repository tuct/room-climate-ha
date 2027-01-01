import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

// a Vital 200S page: controls key -> state
function vital(states) {
  const panel = Object.create(Panel.prototype);
  const controls = {};
  const hass = { states: {}, calls: [], callService: async (...call) => { hass.calls.push(call); } };
  for (const [key, [state, attributes = {}]] of Object.entries(states)) {
    controls[key] = key;
    hass.states[key] = { entity_id: key, state, attributes };
  }
  panel._page = { model: "VITAL200S", controls };
  panel._hass = hass;
  return panel;
}

const PROFILE = ["Custom1", { options: ["Default", "Custom1", "Custom2"] }];
// firmware 1.12
const NEW = {
  "select.sleep_preference": PROFILE,
  "switch.quick_clean": ["on"],
  "number.quick_clean_minutes": ["4", { min: 1, max: 239, step: 1 }],
  "select.quick_clean_fan_speed": ["4", { options: ["Minimum", "1", "2", "3", "4"] }],
  "switch.white_noise": ["off"],
  "number.white_noise_minutes": ["30", { min: 1, max: 239, step: 1 }],
  "select.white_noise_fan_speed": ["Minimum", { options: ["Minimum", "1", "2", "3", "4"] }],
  "number.sleep_minutes": ["481", { min: 0, max: 719, step: 1 }],
  "select.sleep_fan_speed": ["Auto", { options: ["Minimum", "1", "2", "3", "4", "Auto"] }],
  "switch.daytime_enabled": ["on"],
  "select.daytime_work_mode": ["Auto", { options: ["Auto", "1", "2", "3", "4", "Pet"] }],
};
const OLD = {
  "select.sleep_preference": PROFILE,
  "switch.quick_clean": ["on"],
  "number.quick_clean_minutes": ["10", { min: 5, max: 60, step: 5 }],
  "number.quick_clean_fan_level": ["3", { min: 1, max: 4, step: 1 }],
  "number.sleep_minutes": ["480", { min: 0, max: 720, step: 30 }],
  "number.sleep_fan_level": ["5", { min: 1, max: 5, step: 1 }],
  "switch.daytime_enabled": ["on"],
  "select.daytime_fan_mode": ["Manual", { options: ["Manual", "Auto", "Pet"] }],
  "number.daytime_fan_level": ["2", { min: 1, max: 4, step: 1 }],
};

const stages = (html) => [...html.matchAll(/\d · ([A-Z][a-z ]+)/g)].map((m) => m[0]);
// the options of one select, in the order shown; a * on the one that is set
const options = (html, entity) =>
  [...html.matchAll(/<button class="seg( on)?"[^>]*data-entity="([^"]+)"[^>]*>([^<]+)</g)]
    .filter((m) => m[2] === entity)
    .map((m) => m[3] + (m[1] ? "*" : ""));

// the time control's two fields, as the page has them
function fields(entity, h, m) {
  const inputs = { h: { value: h }, m: { value: m } };
  return {
    dataset: { dur: entity },
    inputs,
    querySelector: (selector) => inputs[/"(.)"/.exec(selector)[1]],
  };
}

test("the new firmware: the stages and the options in the app's order", () => {
  const html = vital(NEW)._sleepSection();
  assert.deepEqual(stages(html), ["1 · Quick clean", "2 · White noise", "3 · Sleep", "4 · Daytime"]);
  assert.deepEqual(options(html, "select.quick_clean_fan_speed"), ["1", "2", "3", "4*", "Minimum"]);
  assert.deepEqual(options(html, "select.white_noise_fan_speed"), ["1", "2", "3", "4", "Minimum*"]);
  assert.deepEqual(options(html, "select.sleep_fan_speed"), ["Auto*", "1", "2", "3", "4", "Minimum"]);
  assert.deepEqual(options(html, "select.daytime_work_mode"), ["Auto*", "1", "2", "3", "4", "Pet"]);
  assert.match(html, /&quot;option&quot;:&quot;Minimum&quot;/);
  assert.match(html, /the purifier shuts down after sleep/);
  assert.match(html, /value="8" data-dur-part="h" aria-label="Hours"/);
  assert.match(html, /value="1" data-dur-part="m" aria-label="Minutes"/);
  assert.match(html, /Up to 11 h 59 min/);
});

test("older firmware keeps its level numbers and its daytime fan mode", () => {
  const html = vital(OLD)._sleepSection();
  assert.deepEqual(stages(html), ["1 · Quick clean", "2 · Sleep", "3 · Daytime"]);
  for (const key of ["number.quick_clean_fan_level", "number.sleep_fan_level", "number.daytime_fan_level"])
    assert.ok(html.includes(`data-entity="${key}"`), key);
  assert.deepEqual(options(html, "select.daytime_fan_mode"), ["Manual*", "Auto", "Pet"]);
});

test("after an update the old entities stay behind, unavailable: the new ones show", () => {
  const gone = Object.fromEntries(Object.entries(OLD).filter(([k]) => !(k in NEW)).map(([k, [, a]]) => [k, ["unavailable", a]]));
  const html = vital({ ...gone, ...NEW })._sleepSection();
  assert.doesNotMatch(html, /fan_level|daytime_fan_mode/);
  // and back on the older firmware, the old ones
  const lost = Object.fromEntries(Object.entries(NEW).filter(([k]) => !(k in OLD)).map(([k, [, a]]) => [k, ["unavailable", a]]));
  const back = vital({ ...lost, ...OLD })._sleepSection();
  assert.match(back, /number\.sleep_fan_level/);
  assert.doesNotMatch(back, /sleep_fan_speed|quick_clean_fan_speed|daytime_work_mode/);
});

test("on Default every setting below is disabled", () => {
  const html = vital({ ...NEW, "select.sleep_preference": ["Default", PROFILE[1]] })._sleepSection();
  assert.match(html, /to change the steps below/);
  const below = html.slice(html.indexOf("1 · "));
  const all = below.match(/<(button|input)\b[^>]*>/g);
  assert.ok(all.length > 15);
  for (const control of all) assert.match(control, / disabled[ >]/);
});

test("Custom 2 shows only while it is set", () => {
  const shown = (state) => options(vital({ ...NEW, "select.sleep_preference": [state, PROFILE[1]] })._sleepSection(), "select.sleep_preference");
  assert.deepEqual(shown("Custom1"), ["Default", "Custom*"]);
  assert.deepEqual(shown("Custom2"), ["Default", "Custom", "Custom 2*"]);
});

test("a time is sent once, in minutes, in the entity's range and steps", async () => {
  const save = async (states, entity, h, m, opts) => {
    const panel = vital(states);
    const dur = fields(entity, h, m);
    await panel._saveDuration(dur, opts);
    return [panel._hass.calls.map((c) => c[2].value), `${dur.inputs.h.value}:${dur.inputs.m.value}`];
  };
  const sleep = "number.sleep_minutes";
  assert.deepEqual(await save(NEW, sleep, "7", "30"), [[450], "7:30"]);
  assert.deepEqual(await save(NEW, sleep, "", "45"), [[45], "0:45"]);
  assert.deepEqual(await save(NEW, sleep, "8", "1"), [[], "8:1"]); // no change
  assert.deepEqual(await save(NEW, sleep, "", ""), [[], "8:1"]); // emptied: the old time
  assert.deepEqual(await save(NEW, sleep, "20", "0"), [[719], "11:59"]);
  assert.deepEqual(await save(NEW, "number.quick_clean_minutes", "0", "0"), [[1], "0:1"]);
  assert.deepEqual(await save(OLD, "number.quick_clean_minutes", "0", "13"), [[15], "0:15"]);
  assert.deepEqual(await save(NEW, sleep, "3", "0", { revert: true }), [[], "8:1"]); // Escape
});
