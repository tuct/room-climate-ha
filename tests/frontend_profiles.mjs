// A device a shipped profile maps: the notice, the way out, an old record of a flashed unit.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");
// a confirmation dialog needs a page: say yes
Panel.prototype._confirm = async () => true;

function panel(page, others = []) {
  const p = Object.create(Panel.prototype);
  p._page = page;
  p._data = { devices: [page, ...others] };
  p._route = { prefix: "/room-climate", path: "" };
  p._hass = { states: {}, calls: [] };
  return p;
}

const DEN = { id: "d1", title: "Den purifier", source: "levoit_vesync", superseded_by: null, controls: {} };
const OURS = { id: "d2", title: "Den (ESPHome)", source: "levoit_esphome", controls: {} };

test("a profile's device says which, and offers the way out", () => {
  const html = panel(DEN)._profileNotice();
  assert.match(html, /Found by the <b>VeSync<\/b> profile/);
  assert.match(html, /data-action="ignore-device"/);
  assert.doesNotMatch(html, /old record/);
  assert.equal(panel({ ...DEN, source: "levoit_esphome" })._profileNotice(), "");
  // mapped by hand: its own notice, to edit the mapping
  assert.match(panel({ ...DEN, source: "mapped" })._profileNotice(), /Mapped by hand/);
});

test("an old record asks, and links to its Home Assistant page", () => {
  const html = panel({ ...DEN, superseded_by: "d2" }, [OURS])._profileNotice();
  assert.match(html, /old record of <b>Den \(ESPHome\)<\/b>/);
  assert.match(html, /data-path="\/config\/devices\/device\/d1"/);
});

test("Don't map this device keeps the rest of its record", async () => {
  const p = panel(DEN);
  p._hass.callWS = async (msg) => {
    p._hass.calls.push(msg);
    return msg.type === "room_climate/device_store/get" ? { roles: { "sensor.pm25": "sensor.x" }, sections: [] } : {};
  };
  let went = null;
  p._navigate = (path) => (went = path);
  await p._ignoreDevice();
  const save = p._hass.calls.find((c) => c.type === "room_climate/device_store/save");
  assert.deepEqual(save.record, { roles: { "sensor.pm25": "sensor.x" }, sections: [], ignored: true });
  assert.equal(went, "/room-climate/devices");
});

test("a profile's device card names its profile", () => {
  const p = panel(DEN);
  p._updateDue = () => false;
  p._water = () => "";
  p._roomChip = () => "";
  p._devicePath = (name) => `/room-climate/devices/${name}`;
  const card = (d) => p._deviceCard({ name: "den", kind: "purifier", online: true, model: "CORE300S", ...d });
  assert.match(card(DEN), /<span class="chip info" title="Found by the VeSync profile">VeSync<\/span>/);
  assert.doesNotMatch(card(OURS), /Found by the/);
  assert.doesNotMatch(card({ ...DEN, source: "mapped" }), /Found by the/);
});
