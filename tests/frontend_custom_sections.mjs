// Custom sections on the device page: rows by the entity's kind, the editor, saving.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");
// a confirmation dialog needs a page: say yes
Panel.prototype._confirm = async () => true;

const STATES = {
  "fan.bedroom": ["on", { friendly_name: "Bedroom purifier Fan" }],
  "switch.bedroom_ion": ["on", { friendly_name: "Bedroom purifier Ionizer" }],
  "number.bedroom_uv_hours": ["4", { min: 0, max: 8, step: 1, unit_of_measurement: "h", friendly_name: "UV hours" }],
  "number.bedroom_brightness": ["40", { min: 0, max: 100, step: 1, friendly_name: "Brightness" }],
  "select.bedroom_clean": ["Daily", { options: ["Off", "Daily", "Weekly"], friendly_name: "Auto clean" }],
  "button.bedroom_clean_now": ["unknown", { friendly_name: "Clean now" }],
  "sensor.bedroom_uptime": ["12.5", { unit_of_measurement: "h", friendly_name: "Uptime" }],
  "binary_sensor.bedroom_lid": ["on", { friendly_name: "Lid" }],
  "time.bedroom_clean_at": ["03:00:00", { friendly_name: "Clean at" }],
  "switch.kitchen_plug": ["off", { friendly_name: "Kitchen plug" }],
};

const ENTITIES = {
  "fan.bedroom": { entity_id: "fan.bedroom", device_id: "dev1" },
  "switch.bedroom_ion": { entity_id: "switch.bedroom_ion", device_id: "dev1" },
  "number.bedroom_uv_hours": { entity_id: "number.bedroom_uv_hours", device_id: "dev1" },
  "sensor.bedroom_uptime": { entity_id: "sensor.bedroom_uptime", device_id: "dev1" },
  "sensor.bedroom_secret": { entity_id: "sensor.bedroom_secret", device_id: "dev1", hidden: true },
  "switch.kitchen_plug": { entity_id: "switch.kitchen_plug", device_id: "dev2" },
};

function panel(sections = []) {
  const p = Object.create(Panel.prototype);
  p._hass = { states: {}, entities: ENTITIES, calls: [] };
  for (const [entityId, [state, attributes]] of Object.entries(STATES))
    p._hass.states[entityId] = { entity_id: entityId, state, attributes };
  // the stored record: a mapping the sections' save must keep
  const stored = { kind: "purifier", roles: { "fan.fan": "fan.bedroom" }, options: {}, sections };
  p._hass.callWS = async (msg) => {
    if (msg.type === "room_climate/device_store/get") return stored;
    p._hass.calls.push(msg);
    return { sections: msg.record.sections.map((s, i) => ({ id: s.id || `new${i}`, ...s })) };
  };
  p._page = {
    id: "dev1",
    title: "Bedroom purifier",
    controls: { "fan.fan": "fan.bedroom" },
    sections,
  };
  p._secEdit = null;
  p._render = () => {};
  return p;
}

async function click(p, action, data = {}) {
  const target = { tagName: "BUTTON", dataset: { action, ...data } };
  target.closest = (sel) => (sel === "[data-action]" ? target : null);
  await p._onClick({ target });
}

const ALL = {
  id: "s1",
  title: "Extras",
  rows: [
    { entity_id: "switch.bedroom_ion", label: null, hint: "At night only" },
    { entity_id: "number.bedroom_uv_hours", label: null, hint: null },
    { entity_id: "number.bedroom_brightness", label: "Light", hint: null },
    { entity_id: "select.bedroom_clean", label: null, hint: null },
    { entity_id: "button.bedroom_clean_now", label: null, hint: null },
    { entity_id: "sensor.bedroom_uptime", label: null, hint: null },
    { entity_id: "binary_sensor.bedroom_lid", label: null, hint: null },
    { entity_id: "time.bedroom_clean_at", label: null, hint: null },
    { entity_id: "switch.bedroom_gone", label: "Old", hint: null },
  ],
};

test("a row by the entity's kind", () => {
  const html = panel([ALL])._customSections();
  assert.match(html, /<h2>Extras<\/h2>/);
  assert.match(html, /data-action="sec-edit" data-id="s1"/);
  // the switch: its name without the device's, its hint, and turn_off
  assert.match(html, />Ionizer<div class="hint">At night only<\/div>/);
  assert.match(html, /data-domain="switch" data-service="turn_off" data-entity="switch.bedroom_ion"/);
  // a number with few steps: a stepper; with many: a slider
  assert.match(html, /class="stepper">.*data-entity="number.bedroom_uv_hours"/s);
  assert.match(html, /type="range"[^>]*data-number="number.bedroom_brightness"/);
  assert.match(html, />Light</);
  assert.match(html, /data-service="select_option" data-entity="select.bedroom_clean"[^>]*>Weekly</);
  assert.match(html, /data-service="press" data-entity="button.bedroom_clean_now"[^>]*>Press</);
  assert.match(html, /class="readout">12\.5 h</);
  assert.match(html, /class="readout">On</);
  assert.match(html, /data-action="more-info" data-entity="time.bedroom_clean_at">03:00:00</);
  assert.match(html, />Old<div class="hint">switch.bedroom_gone is gone<\/div>/);
  // offered once there is no editor open
  assert.match(html, /data-action="sec-new"/);
});

test("the editor offers the device's own entities, not used ones", async () => {
  const p = panel([{ id: "s1", title: "Extras", rows: [{ entity_id: "switch.bedroom_ion" }] }]);
  await click(p, "sec-new");
  const html = p._customSections();
  assert.match(html, /<h2>New section<\/h2>/);
  assert.doesNotMatch(html, /data-action="sec-new"/);
  const options = [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(options.sort(), ["fan.bedroom", "number.bedroom_uv_hours", "sensor.bedroom_uptime"]);
  assert.match(html, /Fan · fan.bedroom \(on the page\)/);
});

test("a new section: no title, then saved", async () => {
  const p = panel();
  await click(p, "sec-new");
  await p._onChange({ target: { matches: (sel) => sel === "select[data-sec-add]", value: "switch.bedroom_ion", blur() {} } });
  await p._onChange({ target: { matches: (sel) => sel === "select[data-sec-add]", value: "sensor.bedroom_uptime", blur() {} } });
  assert.equal(p._secEdit.rows.length, 2);
  await click(p, "sec-save");
  assert.equal(p._hass.calls.length, 0);
  assert.match(p._secEdit.error, /title/);

  p._secEdit.title = "Ionizer";
  await click(p, "sec-move", { i: "1", by: "-1" });
  await click(p, "sec-save");
  assert.equal(p._secEdit, null);
  const [call] = p._hass.calls;
  assert.equal(call.type, "room_climate/device_store/save");
  assert.equal(call.device_id, "dev1");
  assert.deepEqual(call.record.roles, { "fan.fan": "fan.bedroom" }); // the mapping kept
  assert.equal(call.record.kind, "purifier");
  assert.deepEqual(
    call.record.sections[0].rows.map((r) => r.entity_id),
    ["sensor.bedroom_uptime", "switch.bedroom_ion"],
  );
  assert.equal(p._page.sections[0].title, "Ionizer");
});

test("editing keeps the other sections; deleting drops one", async () => {
  const other = { id: "s2", title: "Other", rows: [{ entity_id: "sensor.bedroom_uptime", label: null, hint: null }] };
  const p = panel([{ id: "s1", title: "Extras", rows: [{ entity_id: "switch.bedroom_ion", label: null, hint: null }] }, other]);
  await click(p, "sec-edit", { id: "s1" });
  assert.match(p._customSections(), /<h2>Edit section<\/h2>/);
  p._secEdit.title = "Ionizer";
  await click(p, "sec-remove", { i: "0" });
  await click(p, "sec-save");
  assert.deepEqual(p._hass.calls[0].record.sections, [{ id: "s1", title: "Ionizer", rows: [] }, other]);

  await click(p, "sec-edit", { id: "s2" });
  await click(p, "sec-delete");
  assert.deepEqual(p._hass.calls[1].record.sections.map((s) => s.id), ["s1"]);
  assert.equal(p._secEdit, null);
});

test("Cancel leaves it as it was", async () => {
  const p = panel();
  await click(p, "sec-new");
  await click(p, "sec-cancel");
  assert.equal(p._secEdit, null);
  assert.equal(p._hass.calls.length, 0);
});
