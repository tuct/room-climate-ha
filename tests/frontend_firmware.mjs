// The firmware update feature: the device page's Firmware section and the device list's Update badge.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

function panel(page, states = {}) {
  const p = Object.create(Panel.prototype);
  p._page = page;
  p._data = { devices: [page] };
  p._route = { prefix: "/room-climate", path: "" };
  p._hass = { states };
  return p;
}

const st = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes });

// HA's VeSync: an update entity that only reports
const VESYNC = { id: "v1", name: "bedroom", title: "Bedroom", source: "levoit_vesync", update: "update.bedroom", controls: {} };
const vesyncUpdate = (state, extra = {}) =>
  st("update.bedroom", state, { installed_version: "2.0.11", latest_version: "2.0.14", supported_features: 0, ...extra });

// ours: Levoit ESPHome's update entity, with Install and progress
const OURS = { id: "e1", name: "den", title: "Den", source: "levoit_esphome", update: "update.den_firmware", controls: {} };
const oursUpdate = (state, extra = {}) =>
  st("update.den_firmware", state, {
    installed_version: "1.9.0",
    latest_version: "1.10.0",
    supported_features: 5,
    release_url: "https://github.com/tuct/levoit/releases/tag/1.10.0",
    ...extra,
  });

test("VeSync: an update it cannot install says where to", () => {
  const html = panel(VESYNC, { "update.bedroom": vesyncUpdate("on") })._firmwareSection();
  assert.match(html, /<h2>Firmware<\/h2>/);
  assert.match(html, /readout warn">Update available/);
  assert.match(html, />2\.0\.11</);
  assert.match(html, />2\.0\.14</);
  assert.match(html, /Install it in the VeSync app/);
  assert.doesNotMatch(html, /data-service="install"/);
  assert.doesNotMatch(html, /Updates &amp; config/);
});

test("up to date: the installed version only", () => {
  const html = panel(VESYNC, { "update.bedroom": vesyncUpdate("off", { latest_version: "2.0.11" }) })._firmwareSection();
  assert.match(html, /readout">Up to date/);
  assert.match(html, /Installed/);
  assert.doesNotMatch(html, /Latest/);
  assert.doesNotMatch(html, /Install the update/);
});

test("ours: Install through update.install, release notes, Levoit ESPHome's page", () => {
  const html = panel(OURS, { "update.den_firmware": oursUpdate("on") })._firmwareSection();
  assert.match(html, /data-action="svc" data-domain="update" data-service="install" data-entity="update\.den_firmware"/);
  assert.match(html, /data-confirm="[^"]*Install firmware\?[^"]*Den gets firmware 1\.10\.0/);
  assert.match(html, /href="https:\/\/github\.com\/tuct\/levoit\/releases\/tag\/1\.10\.0" target="_blank"/);
  assert.match(html, /data-path="\/levoit-esphome\/config">Updates &amp; config/);
  assert.match(html, /builds it and installs it over the air/);
});

test("installing: the progress, no second Install", () => {
  const html = panel(OURS, {
    "update.den_firmware": oursUpdate("on", { in_progress: true, update_percentage: 42 }),
  })._firmwareSection();
  assert.match(html, /Installing · 42 %/);
  assert.doesNotMatch(html, /data-service="install"/);
});

test("ours without Levoit ESPHome: where updates come from", () => {
  const html = panel({ ...OURS, update: null })._firmwareSection();
  assert.match(html, /Levoit ESPHome builds and installs this firmware/);
});

test("status and action roles: the button, else the maker's app", () => {
  const page = {
    id: "m1",
    title: "Hall",
    source: "mapped",
    update: null,
    controls: {
      "binary_sensor.update_available": "binary_sensor.hall_update",
      "sensor.firmware_version": "sensor.hall_fw",
      "button.firmware_install": "button.hall_update",
    },
  };
  const states = {
    "binary_sensor.hall_update": st("binary_sensor.hall_update", "on"),
    "sensor.hall_fw": st("sensor.hall_fw", "1.2.3"),
    "button.hall_update": st("button.hall_update", "unknown"),
  };
  let html = panel(page, states)._firmwareSection();
  assert.match(html, /readout warn">Update available/);
  assert.match(html, />1\.2\.3</);
  assert.match(html, /data-domain="button" data-service="press" data-entity="button\.hall_update"/);

  const noButton = { ...page, controls: { ...page.controls, "button.firmware_install": undefined } };
  html = panel(noButton, states)._firmwareSection();
  assert.match(html, /Install it in the maker&#39;s app|Install it in the maker's app/);
  assert.doesNotMatch(html, /data-service="press"/);

  states["binary_sensor.hall_update"] = st("binary_sensor.hall_update", "off");
  html = panel(page, states)._firmwareSection();
  assert.match(html, /readout">Up to date/);
  assert.doesNotMatch(html, /Install the update/);
});

test("a version and nothing to update with: a row in Info, no section", () => {
  const page = { id: "m2", title: "Study", source: "mapped", update: null, controls: { "sensor.firmware_version": "sensor.fw" } };
  const p = panel(page, { "sensor.fw": st("sensor.fw", "3.1") });
  assert.equal(p._firmwareSection(), "");
  assert.match(p._infoSection(), /Firmware[\s\S]*>3\.1</);
});

test("the device list's Update badge, for every source", () => {
  const p = panel(VESYNC, { "update.bedroom": vesyncUpdate("on"), "update.den_firmware": oursUpdate("on") });
  p._water = () => "";
  p._roomChip = () => "";
  p._devicePath = (name) => `/room-climate/devices/${name}`;
  const card = (d) => p._deviceCard({ kind: "purifier", online: true, model: "CORE300S", ...d });
  assert.match(card(VESYNC), /<span class="chip warning dc-update" title="A firmware update is available: see its page">Update<\/span>/);
  assert.match(card(OURS), /data-path="\/levoit-esphome\/config" title="Open Levoit ESPHome's Updates &amp; config">Update/);
  p._hass.states["update.bedroom"] = vesyncUpdate("off");
  assert.doesNotMatch(card(VESYNC), />Update</);
  // a binary sensor says so, without an update entity
  const mapped = {
    ...VESYNC,
    source: "mapped",
    update: null,
    controls: { "binary_sensor.update_available": "binary_sensor.x" },
  };
  p._hass.states["binary_sensor.x"] = st("binary_sensor.x", "on");
  assert.ok(p._updateDue(mapped));
  assert.match(card(mapped), />Update<\/span>/);
});
