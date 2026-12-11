// Device options instead of model checks: top_speed_turbo names the top speed Turbo.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

function hero(options, fanAttributes) {
  const p = Object.create(Panel.prototype);
  p._ddOpen = "dev:fan.unit"; // its modes, in the open dropdown
  p._page = { id: "d", name: "unit", model: "ANY", options, controls: { "fan.fan": "fan.unit" } };
  p._pageName = "unit";
  p._data = { devices: [p._page] };
  p._hass = { states: { "fan.unit": { entity_id: "fan.unit", state: "on", attributes: fanAttributes } } };
  return p._hero();
}

test("the top speed is Turbo with the option, whatever the model", () => {
  const four = { percentage: 50, percentage_step: 25, preset_modes: ["Manual", "Auto"] };
  assert.match(hero({ top_speed_turbo: true }, four), /aria-label="Turbo"[^>]*percentage&quot;:100}">Turbo</);
  assert.doesNotMatch(hero({ top_speed_turbo: false }, four), />Turbo</);
  assert.doesNotMatch(hero({}, four), />Turbo</);
});

test("a fan with a Turbo preset (Everest Air) keeps it as a mode", () => {
  const everest = { percentage: 33, percentage_step: 100 / 3, preset_modes: ["Manual", "Auto", "Turbo"] };
  const html = hero({ top_speed_turbo: true }, everest);
  assert.match(html, /aria-label="Speed 3"[^>]*>3</);
  assert.match(html, /data-args="\{&quot;preset_mode&quot;:&quot;Turbo&quot;\}"><span>Turbo<\/span><span class="hint">top speed</);
});

test("the room editor names the purifier's top step Turbo with the option", () => {
  const p = Object.create(Panel.prototype);
  assert.equal(p._speedLabel({ top_speed_turbo: true, speeds: 4 }, 4), "Turbo");
  assert.equal(p._speedLabel({ top_speed_turbo: true, speeds: 4 }, 3), "3");
  assert.equal(p._speedLabel({ top_speed_turbo: false, speeds: 4 }, 4), "4");
});
