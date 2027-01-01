import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

const number = (state, min, max, unit) => ({ state, attributes: { min, max, step: 1, unit_of_measurement: unit } });

function page(state, preset, model = "NEOCLASSIC650S") {
  const panel = Object.create(Panel.prototype);
  const states = {
    "fan.humidifier": { state, attributes: { preset_mode: preset, preset_modes: ["Manual", "Sleep", "Auto"] } },
    "number.humidity_target": number("50", 20, 90, "%"),
    "select.auto_mode": { state: "Smart", attributes: { options: ["Smart", "Turbo", "Moderate", "Gentle"] } },
    "light.nightlight": {
      state: "on",
      attributes: {
        supported_color_modes: ["color_temp"],
        brightness: 128,
        color_temp_kelvin: 3000,
        min_color_temp_kelvin: 1700,
        max_color_temp_kelvin: 5500,
      },
    },
    "number.nightlight_low": number("20", 1, 100, "%"),
    "number.nightlight_high": number("100", 1, 100, "%"),
    "select.scene": { state: "Off", attributes: { options: ["Off", "Wake Up", "Sleep Aid", "Rhythm"] } },
    "number.scene_minutes": number("15", 1, 240, "min"),
  };
  for (const [id, st] of Object.entries(states)) st.entity_id = id;
  panel._page = { model, kind: "humidifier", options: {}, controls: Object.fromEntries(Object.keys(states).map((id) => [id, id])) };
  panel._hass = { states };
  return panel;
}

test("target and Auto preference are locked while it is off", () => {
  const html = page("off", "Auto")._targetSection();
  assert.match(html, /Turn the humidifier on to set it/);
  assert.match(html, /<input type="range"[^>]*disabled/);
  assert.match(html, /<button class="seg on" disabled[^>]*>Smart/);
  assert.doesNotMatch(page("off", "Auto", "CLASSIC300S")._targetSection(), /<input type="range"[^>]*disabled/);
});

test("Sleep keeps its mode, Manual goes to Auto", () => {
  assert.match(page("on", "Sleep")._targetSection(), /data-mode="Sleep"/);
  const manual = page("on", "Manual")._targetSection();
  assert.match(manual, /data-mode="Auto"/);
  assert.doesNotMatch(manual, /disabled/);
});

test("the night light: color temperature, button steps and scenes, no color", () => {
  const html = page("on", "Auto")._nightLightSection();
  assert.match(html, /min="1700" max="5500" step="50" value="3000"[^>]*data-light-attr="color_temp_kelvin"/);
  assert.match(html, /3000 K/);
  assert.match(html, /data-number="number.nightlight_low"/);
  assert.match(html, /data-number="number.nightlight_high"/);
  assert.match(html, />Sleep Aid</);
  assert.match(html, /data-number="number.scene_minutes"/);
  assert.doesNotMatch(html, /type="color"/);
});

test("an RGB night light has no color temperature or scenes", () => {
  const panel = page("on", "Auto", "OASISMIST450S");
  panel._hass.states["light.nightlight"].attributes = { supported_color_modes: ["rgb"], rgb_color: [50, 255, 3], brightness: 255 };
  for (const key of ["number.nightlight_low", "number.nightlight_high", "select.scene", "number.scene_minutes"])
    delete panel._page.controls[key];
  const html = panel._nightLightSection();
  assert.match(html, /type="color"/);
  assert.doesNotMatch(html, /Color temperature|Scene|Button/);
});
