// An A/C's controls: power, mode, the target or range; sending, not confirmed, errors.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

const ENTITY = "climate.bedroom";
const COOL = {
  hvac_modes: ["off", "cool", "heat", "heat_cool", "dry", "fan_only"],
  temperature: 23,
  current_temperature: 25,
  min_temp: 16,
  max_temp: 30,
  target_temp_step: 1,
};

function panel(state = "cool", attributes = COOL) {
  const p = Object.create(Panel.prototype);
  p._data = { devices: [] };
  p._route = { prefix: "/room-climate", path: "" };
  p.calls = [];
  p._hass = {
    states: { [ENTITY]: { entity_id: ENTITY, state, attributes } },
    config: { unit_system: { temperature: "°C" } },
    callService: async (domain, service, data) => {
      p.calls.push([domain, service, data]);
    },
  };
  p._render = () => {};
  return p;
}

const tick = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("power, the modes but off, and the target with its step", () => {
  const html = panel()._acControls(ENTITY);
  assert.match(html, /class="power small on"[^>]*data-action="ac-power" data-entity="climate\.bedroom" data-value="off"/);
  assert.match(html, /aria-pressed="true" data-action="ac-mode" data-entity="climate\.bedroom" data-value="cool">Cool</);
  assert.match(html, /data-value="heat_cool">Heat and cool</);
  assert.doesNotMatch(html, /data-value="off">Off</);
  assert.match(html, /data-field="target" data-value="22">−/);
  assert.match(html, /<span class="val">23 °C<\/span>/);
  assert.match(html, /data-field="target" data-value="24">\+/);
});

test("no target in dry or fan only, or while off; a range in heat and cool", () => {
  assert.doesNotMatch(panel("dry")._acControls(ENTITY), /ac-target/);
  assert.doesNotMatch(panel("off")._acControls(ENTITY), /ac-target/);
  assert.match(panel("off")._acControls(ENTITY), /data-value="on"/);
  const range = { ...COOL, temperature: null, target_temp_low: 20, target_temp_high: 25 };
  const html = panel("heat_cool", range)._acControls(ENTITY);
  assert.match(html, /Low end 20 °C/);
  assert.match(html, /High end 25 °C/);
  assert.match(html, /data-field="low" data-value="21"/);
});

test("the target's bounds and the device's own step", () => {
  const html = panel("cool", { ...COOL, temperature: 30, target_temp_step: undefined })._acControls(ENTITY, { step: 0.5 });
  assert.match(html, /data-field="target" data-value="29.5">−/);
  assert.match(html, /disabled data-action="ac-target" data-entity="climate\.bedroom" data-field="target" data-value="30">\+/);
});

test("a mode is sent at once, shown as sending, then confirmed", async () => {
  const p = panel();
  p._acSet(ENTITY, "mode", "heat");
  assert.deepEqual(p.calls, [["climate", "set_hvac_mode", { entity_id: ENTITY, hvac_mode: "heat" }]]);
  let html = p._acControls(ENTITY);
  assert.match(html, /aria-pressed="true" data-action="ac-mode" data-entity="climate\.bedroom" data-value="heat"/);
  assert.match(html, /Sending…/);
  p._hass.states[ENTITY] = { entity_id: ENTITY, state: "heat", attributes: COOL };
  html = p._acControls(ENTITY);
  assert.doesNotMatch(html, /Sending…/);
  assert.deepEqual(p._acPending[ENTITY], {});
});

test("the target is sent once the clicks stop", async () => {
  const p = panel();
  p._acSet(ENTITY, "target", 24);
  p._acSet(ENTITY, "target", 25);
  assert.equal(p.calls.length, 0);
  assert.match(p._acControls(ENTITY), /25 °C/);
  await tick(800);
  assert.deepEqual(p.calls, [["climate", "set_temperature", { entity_id: ENTITY, temperature: 25 }]]);
});

test("a range sends both ends", async () => {
  const range = { ...COOL, temperature: null, target_temp_low: 20, target_temp_high: 25 };
  const p = panel("heat_cool", range);
  p._acSet(ENTITY, "high", 26);
  await tick(800);
  assert.deepEqual(p.calls, [
    ["climate", "set_temperature", { entity_id: ENTITY, target_temp_low: 20, target_temp_high: 26 }],
  ]);
});

test("not confirmed after 2 minutes: the entity's own value, and a note", () => {
  const p = panel();
  p._acSet(ENTITY, "power", false);
  p._acPending[ENTITY].power.at -= 3 * 60e3;
  const html = p._acControls(ENTITY);
  assert.match(html, /Not confirmed/);
  assert.match(html, /class="power small on"/); // still on, as the entity says
  // gone with its next change
  p._hass.states[ENTITY] = { ...p._hass.states[ENTITY], attributes: { ...COOL, current_temperature: 24 } };
  assert.doesNotMatch(p._acControls(ENTITY), /Not confirmed/);
});

test("a failed call shows its error, and is not sent again", async () => {
  const p = panel();
  p._hass.callService = async (...args) => {
    p.calls.push(args);
    throw new Error("Cloud unreachable");
  };
  p._acSet(ENTITY, "power", false);
  await tick(0);
  const html = p._acControls(ENTITY);
  assert.match(html, /Not sent: Cloud unreachable/);
  assert.match(html, /class="power small on"/);
  assert.equal(p.calls.length, 1);
});

test("an A/C's device page has its controls; a heating thermostat's none", () => {
  const p = panel();
  p._acControls = () => "<ac-controls>";
  const ac = {
    id: "t3", kind: "thermostat", source: "climate", name: "bedroom-ac", title: "Bedroom AC", online: true,
    controls: { "climate.climate": ENTITY }, supported: true, options: { type: "ac" },
  };
  p._page = ac;
  p._data = { devices: [ac] };
  assert.match(p._devicePage(), /<ac-controls>/);
  p._page = { ...ac, options: { type: "heating" } };
  assert.doesNotMatch(p._devicePage(), /<ac-controls>/);
});
