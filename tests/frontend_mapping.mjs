// Mapping by hand in the panel: the device list's way in, the devices to map, the editor and what it saves.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
globalThis.history = { replaceState() {} };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");
// a confirmation dialog needs a page: say yes
Panel.prototype._confirm = async () => true;

const CONTRACT = {
  roles: [
    { key: "fan.fan", label: "Fan", domain: "fan", kinds: ["purifier", "humidifier"], section: "hero", meaning: "The fan." },
    { key: "humidifier.humidifier", label: "Humidifier", domain: "humidifier", kinds: ["humidifier"], section: "hero", meaning: "A humidifier." },
    { key: "sensor.pm25", label: "PM 2.5", domain: "sensor", kinds: ["purifier"], section: "hero", meaning: "PM2.5." },
    { key: "sensor.temperature", label: "Temperature", domain: "sensor", kinds: ["purifier", "humidifier"], section: "hero", meaning: "Temperature." },
    { key: "switch.child_lock", label: "Child Lock", domain: "switch", kinds: ["purifier", "humidifier"], section: "display", meaning: "Child lock." },
  ],
  required: { purifier: [["fan.fan"]], humidifier: [["humidifier.humidifier"]] },
  features: [],
  options: {
    top_speed_turbo: { kinds: ["purifier", "humidifier"], meaning: "Turbo.", values: [false, true], default: false },
    timer_needs_power: { kinds: ["purifier", "humidifier"], meaning: "Timer.", values: [false, true], default: false },
    room_level: { kinds: ["thermostat"], meaning: "A room.", values: [false, true], default: false },
  },
  sections: { hero: "Top", display: "Display and panel" },
};
const SUGGEST = {
  device_id: "x1",
  title: "Den Xiaomi",
  kind: "purifier",
  roles: { "fan.fan": "fan.den", "sensor.pm25": "sensor.den_pm25" },
  candidates: {
    "fan.fan": ["fan.den"],
    "sensor.pm25": ["sensor.den_pm25", "sensor.den_temp"],
    "sensor.temperature": ["sensor.den_temp", "sensor.den_pm25"],
    "switch.child_lock": ["switch.den_lock"],
  },
  entities: [
    { entity_id: "fan.den", domain: "fan", name: "Den" },
    { entity_id: "sensor.den_pm25", domain: "sensor", name: "PM2.5" },
    { entity_id: "sensor.den_temp", domain: "sensor", name: "Temperature" },
    { entity_id: "switch.den_lock", domain: "switch", name: "Child lock" },
  ],
};

function panel(devices = [], record = {}) {
  const p = Object.create(Panel.prototype);
  p._data = { devices };
  p._route = { prefix: "/room-climate", path: "" };
  p._render = () => {};
  p.calls = [];
  p.went = null;
  p._navigate = (path) => (p.went = path);
  p._toast = (text) => (p.toast = text);
  p._hass = {
    states: {},
    callWS: async (msg) => {
      p.calls.push(msg);
      if (msg.type === "room_climate/mapping/contract") return CONTRACT;
      if (msg.type === "room_climate/device_store/get") return { sections: [{ id: "s1", title: "X", rows: [] }], kind: null, roles: {}, options: {}, ignored: false, ...record };
      if (msg.type === "room_climate/mapping/suggest") return { ...SUGGEST, kind: msg.kind || SUGGEST.kind };
      if (msg.type === "room_climate/mapping/devices")
        return { devices: [{ device_id: "x1", title: "Den Xiaomi", integration: "xiaomi_miio", kind: "purifier", mapped: false }] };
      return {};
    },
  };
  return p;
}

const route = (p, path) => {
  p._route = { prefix: "/room-climate", path };
  // the route setter, as Home Assistant calls it
  Object.getOwnPropertyDescriptor(Panel.prototype, "route").set.call(p, { prefix: "/room-climate", path });
};

test("the device list offers Map a device: the Mappings tab", () => {
  const p = panel();
  assert.match(p._addDeviceCard(), /data-path="\/room-climate\/mappings"/);
});

test("the devices to map, each to its editor; an old link to /devices/add lands on Mappings", async () => {
  const p = panel();
  route(p, "/devices/add");
  assert.equal(p._view, "mappings");
  await new Promise((r) => setTimeout(r, 0));
  const html = p._mappingsView();
  assert.match(html, /Not mapped/);
  assert.match(html, /data-path="\/room-climate\/devices\/map\/x1">Map by hand/);
  assert.match(html, /data-action="map-leave" data-device="x1"/);
  assert.match(html, /xiaomi_miio/);
});

test("the editor starts from the suggestion; required roles first", async () => {
  const p = panel();
  route(p, "/devices/map/x1");
  assert.equal(p._view, "mapedit");
  await p._loadMap();
  assert.equal(p._map.title, "Den Xiaomi");
  assert.deepEqual(p._map.draft.roles, { "fan.fan": "fan.den", "sensor.pm25": "sensor.den_pm25" });
  const html = p._mapEditor();
  assert.match(html, /<option value="fan\.den" selected>Den \(suggested\)<\/option>/);
  assert.match(html, /<h2>Display and panel<\/h2>/);
  assert.doesNotMatch(html, /Humidifier<\/div>/); // a humidifier's role: not for a purifier
  // the purifier's options, not a thermostat's
  assert.match(html, /data-map-option="top_speed_turbo"/);
  assert.doesNotMatch(html, /data-map-option="room_level"/);
  assert.deepEqual(p._mapMissing(), []);
  assert.doesNotMatch(p._mapToolbar(), /data-action="map-save" disabled/);
  assert.doesNotMatch(p._mapToolbar(), /map-copy/); // not mapped yet: nothing to copy
});

test("an entity fills one role; a missing required role blocks Save", async () => {
  const p = panel();
  route(p, "/devices/map/x1");
  await p._loadMap();
  p._view = "mapedit";
  const select = (key, value) => ({
    value,
    dataset: { mapRole: key },
    blur() {},
    matches: (q) => q === "select[data-map-role]",
  });
  // the PM2.5 sensor as the temperature: it leaves PM2.5
  await p._onChange({ target: select("sensor.temperature", "sensor.den_pm25") });
  assert.deepEqual(p._map.draft.roles, { "fan.fan": "fan.den", "sensor.temperature": "sensor.den_pm25" });
  await p._onChange({ target: select("fan.fan", "") });
  assert.deepEqual(p._mapMissing(), ["fan.fan"]);
  assert.match(p._mapToolbar(), /data-action="map-save" disabled/);
  assert.match(p._mapEditor(), /Needed: Fan/);
});

test("the kind changes: suggestions for that kind", async () => {
  const p = panel();
  route(p, "/devices/map/x1");
  await p._loadMap();
  p._mapSetKind("humidifier");
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(p.calls.filter((c) => c.type === "room_climate/mapping/suggest").pop().kind, "humidifier");
  assert.equal(p._map.draft.kind, "humidifier");
  assert.deepEqual(p._mapMissing(), ["humidifier.humidifier"]);
});

test("Save keeps the sections and maps the device", async () => {
  const p = panel([{ id: "x1", name: "den-xiaomi", title: "Den Xiaomi", source: "mapped", kind: "purifier", controls: {} }]);
  route(p, "/devices/map/x1");
  await p._loadMap();
  p._map.draft.options = { top_speed_turbo: true };
  await p._mapSave();
  const save = p.calls.find((c) => c.type === "room_climate/device_store/save");
  assert.deepEqual(save.record, {
    sections: [{ id: "s1", title: "X", rows: [] }],
    kind: "purifier",
    roles: { "fan.fan": "fan.den", "sensor.pm25": "sensor.den_pm25" },
    options: { top_speed_turbo: true },
    ignored: false,
  });
  assert.equal(p.went, "/room-climate/device/den-xiaomi");
});

test("a profile's device: corrections only, its kind fixed", async () => {
  const device = {
    id: "x1",
    name: "den",
    title: "Den",
    source: "levoit_vesync",
    kind: "purifier",
    controls: { "fan.fan": "fan.den", "sensor.pm25": "sensor.den_pm25" },
    options: { top_speed_turbo: false, timer_needs_power: false },
  };
  const p = panel([device]);
  route(p, "/devices/map/x1");
  await p._loadMap();
  assert.equal(p._map.profile, "levoit_vesync");
  let html = p._mapEditor();
  assert.match(html, /Found by the <b>VeSync<\/b> profile/);
  assert.doesNotMatch(html, /data-action="map-kind"/);
  // its own pick cannot be cleared, an unfilled role can
  assert.doesNotMatch(html, /data-map-role="sensor\.pm25"[^>]*><option value="">/);
  assert.match(html, /data-map-role="switch\.child_lock"[^>]*><option value="" selected>/);
  p._map.draft.roles = { ...p._map.draft.roles, "sensor.pm25": "sensor.den_temp", "switch.child_lock": "switch.den_lock" };
  await p._mapSave();
  const save = p.calls.find((c) => c.type === "room_climate/device_store/save");
  assert.deepEqual(save.record.roles, { "sensor.pm25": "sensor.den_temp", "switch.child_lock": "switch.den_lock" });
  assert.deepEqual(save.record.options, {});
  assert.equal(save.record.kind, null);
  assert.doesNotMatch(p._mapToolbar(), /map-remove/);
});

test("Remove the mapping: kind and roles go, the sections stay", async () => {
  const p = panel([], { kind: "purifier", roles: { "fan.fan": "fan.den" } });
  route(p, "/devices/map/x1");
  await p._loadMap();
  assert.match(p._mapToolbar(), /data-action="map-remove"/);
  await p._mapRemove();
  const save = p.calls.find((c) => c.type === "room_climate/device_store/save");
  assert.deepEqual(save.record, {
    sections: [{ id: "s1", title: "X", rows: [] }],
    kind: null,
    roles: {},
    options: {},
    ignored: false,
  });
  assert.equal(p.went, "/room-climate/mappings");
});

test("Copy for a profile puts the snippet on the clipboard", async () => {
  const p = panel([{ id: "x1", name: "den", title: "Den", source: "mapped", kind: "purifier", controls: {} }]);
  route(p, "/devices/map/x1");
  await p._loadMap();
  assert.match(p._mapToolbar(), /data-action="map-copy"/);
  let copied = null;
  Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async (t) => (copied = t) } }, configurable: true });
  const callWS = p._hass.callWS;
  p._hass.callWS = async (msg) => (msg.type === "room_climate/mapping/profile" ? { profile: "ProfileSpec(...)" } : callWS(msg));
  await p._mapCopy();
  assert.equal(copied, "ProfileSpec(...)");
});

test("a mapped device's page links to its editor", () => {
  const p = panel();
  p._page = { id: "x1", source: "mapped", controls: {} };
  assert.match(p._profileNotice(), /Mapped by hand[\s\S]*data-path="\/room-climate\/devices\/map\/x1">Edit the mapping/);
  p._page = { id: "x1", source: "levoit_vesync", controls: {} };
  assert.match(p._profileNotice(), /Correct the mapping/);
  p._page = { id: "x1", source: "levoit_esphome", controls: {} };
  assert.equal(p._profileNotice(), "");
});

const THERMO_CONTRACT = {
  ...CONTRACT,
  roles: [
    ...CONTRACT.roles,
    { key: "sensor.current_temperature", label: "Current Temperature", domain: "sensor", kinds: ["thermostat"], section: "heating", meaning: "Its reading." },
    { key: "number.target_temperature", label: "Target Temperature", domain: "number", kinds: ["thermostat"], section: "heating", meaning: "Its target." },
  ],
  required: { ...CONTRACT.required, thermostat: [["climate.climate"], ["sensor.current_temperature", "number.target_temperature"]] },
  options: {
    ...CONTRACT.options,
    type: { kinds: ["thermostat"], meaning: "Heating or A/C.", values: ["heating", "ac"], default: "heating" },
    target_step: { kinds: ["thermostat"], meaning: "Its step.", values: [null, 0.1, 0.5, 1], default: null },
  },
  sections: { ...CONTRACT.sections, heating: "Heating" },
};

function thermoPanel(devices = []) {
  const p = panel(devices);
  const call = p._hass.callWS;
  p._hass.callWS = async (msg) => {
    if (msg.type === "room_climate/mapping/contract") return THERMO_CONTRACT;
    if (msg.type === "room_climate/mapping/suggest" && msg.kind === "thermostat") {
      p.calls.push(msg);
      return {
        device_id: "x1", title: "Heating circuit", kind: "thermostat",
        roles: { "sensor.current_temperature": "sensor.hc_flow", "number.target_temperature": "number.hc_set" },
        candidates: { "sensor.current_temperature": ["sensor.hc_flow"], "number.target_temperature": ["number.hc_set"] },
        entities: [
          { entity_id: "sensor.hc_flow", domain: "sensor", name: "Room temperature" },
          { entity_id: "number.hc_set", domain: "number", name: "Setpoint" },
        ],
      };
    }
    return call(msg);
  };
  return p;
}

test("a thermostat by hand: the kind, its roles, its options as choices", async () => {
  const p = thermoPanel();
  route(p, "/devices/map/x1");
  await p._loadMap();
  assert.match(p._mapEditor(), /data-action="map-kind" data-kind="thermostat">Thermostat</);
  p._mapSetKind("thermostat");
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(p._map.draft.kind, "thermostat");
  assert.deepEqual(p._mapMissing(), []);
  const html = p._mapEditor();
  assert.match(html, /data-map-role="number\.target_temperature"/);
  assert.match(html, /data-map-option="room_level"/);
  assert.match(html, /data-map-choice="type"[^>]*><option value="&quot;heating&quot;" selected>Heating<\/option><option value="&quot;ac&quot;">A\/C unit/);
  assert.match(html, /data-map-choice="target_step"[^>]*><option value="null" selected>Its own<\/option><option value="0.1">0.1/);
  // a choice is kept as its value
  const select = { matches: (q) => q === "select[data-map-choice]", dataset: { mapChoice: "target_step" }, value: "0.5", blur() {} };
  p._view = "mapedit";
  await p._onChange({ target: select });
  assert.equal(p._map.draft.options.target_step, 0.5);
  await p._mapSave();
  const save = p.calls.find((c) => c.type === "room_climate/device_store/save");
  assert.equal(save.record.kind, "thermostat");
  assert.deepEqual(save.record.roles, { "sensor.current_temperature": "sensor.hc_flow", "number.target_temperature": "number.hc_set" });
  assert.equal(save.record.options.target_step, 0.5);
});

test("the devices to map name a thermostat", async () => {
  const p = panel();
  p._mapList = { devices: [{ device_id: "x2", title: "Heating circuit", kind: "thermostat", mapped: false }], at: Date.now() };
  assert.match(p._mappingsView(), /<span class="chip">Thermostat<\/span>/);
});
