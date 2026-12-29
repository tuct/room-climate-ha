// The Mappings tab: the profiles on and off, the mapped devices with a filter, the ones not mapped.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
globalThis.history = { replaceState() {} };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");
// a confirmation dialog needs a page: say yes
Panel.prototype._confirm = async () => true;

const PROFILES = [
  { source: "levoit_esphome", integration: "esphome", enabled: true, can_disable: false, devices: 1 },
  { source: "levoit_vesync", integration: "vesync", enabled: true, can_disable: true, devices: 1 },
  { source: "xiaomi", integration: "xiaomi_miio", enabled: false, can_disable: true, devices: 0 },
  { source: "bosch_shc", integration: "bosch_shc", enabled: true, can_disable: true, devices: 0 },
  { source: "climate", integration: null, enabled: true, can_disable: true, devices: 0 },
];
const DEVICES = [
  { id: "e1", name: "bedroom", title: "Bedroom purifier", source: "levoit_esphome", kind: "purifier", model: "CORE300S", online: true, controls: { "fan.fan": "fan.b", "sensor.pm25": "sensor.b" } },
  { id: "v1", name: "office", title: "Office purifier", source: "levoit_vesync", kind: "purifier", model: "CORE300S", online: false, controls: { "fan.fan": "fan.o" } },
  { id: "m1", name: "den", title: "Den humidifier", source: "mapped", kind: "humidifier", model: "humidifier", online: true, controls: { "humidifier.humidifier": "humidifier.den" } },
];
const MAP_LIST = [
  { device_id: "m1", title: "Den humidifier", kind: "humidifier", mapped: true, ignored: false },
  { device_id: "x1", title: "Garage fan", integration: "tuya", kind: "purifier", mapped: false, ignored: false },
  { device_id: "x2", title: "Kids fan", integration: "dyson_local", kind: "purifier", mapped: false, ignored: true },
];

function panel() {
  const p = Object.create(Panel.prototype);
  p._data = { devices: DEVICES };
  p._route = { prefix: "/room-climate", path: "" };
  p._render = () => {};
  p._toast = (text) => (p.toast = text);
  p.calls = [];
  p._hass = {
    states: {},
    areas: {},
    callWS: async (msg) => {
      p.calls.push(msg);
      if (msg.type === "room_climate/profiles") return { profiles: PROFILES.map((x) => ({ ...x })) };
      if (msg.type === "room_climate/device_store/list") return { devices: { v1: { roles: { "sensor.pm25": "sensor.o_pm" }, options: {} } } };
      if (msg.type === "room_climate/mapping/devices") return { devices: MAP_LIST };
      if (msg.type === "room_climate/device_store/get") return { sections: [], kind: null, roles: {}, options: {}, ignored: false };
      return {};
    },
  };
  return p;
}

const route = (p, path) => Object.getOwnPropertyDescriptor(Panel.prototype, "route").set.call(p, { prefix: "/room-climate", path });
const settle = () => new Promise((r) => setTimeout(r, 0));

test("the Mappings tab: profiles with their devices, Levoit ESPHome always on", async () => {
  const p = panel();
  route(p, "/mappings");
  assert.equal(p._view, "mappings");
  await settle();
  const html = p._mappingsView();
  assert.match(html, /<b>Levoit on VeSync<\/b><span class="mono muted">vesync<\/span><span class="chip success">On<\/span>/);
  assert.match(html, /1 device<\/span>/);
  assert.match(html, /aria-label="Use the Levoit ESPHome profile" disabled/);
  assert.match(html, /<b>Xiaomi<\/b>.*<span class="chip warning">Off<\/span>/s);
  assert.match(html, /Off: its devices are not in Room Climate/);
  assert.match(html, /data-action="profile-toggle" data-source="xiaomi" data-value="on"/);
});

test("turning a profile off asks Room Climate; Levoit ESPHome's can't be", async () => {
  const p = panel();
  route(p, "/mappings");
  await settle();
  await p._setProfile("levoit_vesync", false);
  assert.deepEqual(p.calls.at(-1), { type: "room_climate/profiles/set", source: "levoit_vesync", enabled: false });
  assert.equal(p._profiles.find((x) => x.source === "levoit_vesync").enabled, false);
  const before = p.calls.length;
  await p._setProfile("levoit_esphome", false);
  assert.equal(p.calls.length, before);
});

test("the mapped devices: by profile or by hand, changes, status, and a filter", async () => {
  const p = panel();
  route(p, "/mappings");
  await settle();
  let html = p._mappingsView();
  assert.match(html, /<span class="chip info">Levoit on VeSync<\/span>/);
  assert.match(html, /<span class="chip">By hand<\/span>/);
  assert.match(html, /1 role<span class="hint accent-text">1 changed by you<\/span>/);
  assert.match(html, /<span class="chip bad-chip">Offline<\/span>/);
  // Levoit ESPHome's devices have no mapping to change; the others do
  assert.doesNotMatch(html, /devices\/map\/e1/);
  assert.match(html, /devices\/map\/v1">Mapping/);
  assert.match(html, /Needs attention · 1/);
  assert.equal(p._mapAttention(), 1);
  p._mapFilter = "hand";
  html = p._mappingsView();
  assert.match(html, /Den humidifier/);
  assert.doesNotMatch(html, /Office purifier/);
});

test("not mapped: leave one out, show one again", async () => {
  const p = panel();
  route(p, "/mappings");
  await settle();
  const html = p._mappingsView();
  assert.match(html, /Garage fan/);
  assert.match(html, /<span class="chip">Left out<\/span>/);
  assert.match(html, /data-action="map-unleave" data-device="x2">Show it again/);
  assert.doesNotMatch(html.split("Not mapped")[1], /Den humidifier/); // mapped by hand: in the table above
  await p._leaveOut("x1", true);
  const save = p.calls.find((c) => c.type === "room_climate/device_store/save");
  assert.equal(save.device_id, "x1");
  assert.equal(save.record.ignored, true);
});
