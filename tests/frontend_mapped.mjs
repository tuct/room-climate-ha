// A mapped humidifier's page: its own humidifier entity and mist number, no fan of ours.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

function page(humState, humAttributes, mist = "3") {
  const p = Object.create(Panel.prototype);
  p._page = {
    id: "d",
    name: "office-mist",
    kind: "humidifier",
    source: "mapped",
    model: null,
    options: {},
    controls: { "humidifier.humidifier": "humidifier.office", "number.mist_level": "number.office_mist" },
  };
  p._pageName = "office-mist";
  p._data = { devices: [p._page] };
  p._hass = {
    states: {
      "humidifier.office": { entity_id: "humidifier.office", state: humState, attributes: humAttributes },
      "number.office_mist": { entity_id: "number.office_mist", state: mist, attributes: { min: 1, max: 9, step: 1 } },
    },
  };
  return p;
}

const ON = { humidity: 55, current_humidity: 44, min_humidity: 30, max_humidity: 80, mode: "auto", available_modes: ["manual", "auto"] };

test("the hero: power, modes and what it does, from the humidifier entity", () => {
  const p = page("on", ON);
  const html = p._hero();
  // the disc is power; Auto picked with its target, − and +; Manual a key (no speeds)
  assert.match(html, /class="tk-disc h" aria-pressed="true"[^>]*data-domain="humidifier" data-service="turn_off" data-entity="humidifier.office"/);
  assert.match(html, /class="tk-sg on" aria-pressed="true"[^>]*data-service="set_mode"[^>]*mode&quot;:&quot;auto&quot;[^>]*>Auto · 55 %</);
  assert.match(html, /data-service="set_humidity"[^>]*humidity&quot;:56[^>]*>\+/);
  assert.match(html, /class="tk-sg" aria-pressed="false"[^>]*mode&quot;:&quot;manual&quot;[^>]*>Manual</);
  assert.match(html, /Running<\/span>\s*<\/div>/);
  assert.match(html, /<b>44<\/b><sup>%<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Humidity</);
  const off = page("off", { ...ON })._hero();
  assert.match(off, /data-service="turn_on"/);
  assert.match(page("unavailable", {})._hero(), /Offline/);
});

test("the target and the mist level", () => {
  const p = page("on", ON);
  const target = p._targetSection();
  assert.match(target, /<h2>Target<\/h2>/);
  assert.match(target, /data-service="set_humidity" data-entity="humidifier.office" data-args="\{&quot;humidity&quot;:54\}"/);
  assert.match(target, /55 %/);
  assert.match(target, /30–80 %/);
  const mist = p._mistSection();
  assert.match(mist, /Mist level/);
  assert.match(mist, /data-entity="number.office_mist" data-args="\{&quot;value&quot;:4\}"/);
});

test("a mapped device's card says so", () => {
  const p = page("on", ON);
  assert.match(p._deviceCard({ ...p._page, title: "Office mist", online: true }), /class="chip info"[^>]*>Mapped</);
});

test("a mapped humidifier's card: power, humidity and target from its entity", () => {
  const p = page("on", ON);
  const html = p._deviceCard({ ...p._page, title: "Office mist", online: true });
  assert.match(html, /data-domain="humidifier" data-service="turn_off" data-entity="humidifier.office"/);
  assert.match(html, /<b>44<\/b><sup>%<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Humidity</);
  assert.match(html, /<b>55<\/b><sup>%<\/sup><\/span><\/span>\s*<span class="stile-nl"><span class="stile-lbl">Target</);
  assert.match(html, /<span>Humidifier<\/span>/);
});
