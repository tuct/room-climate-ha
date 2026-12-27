// A room's thermostat and A/C units: the card, the room's page, the editor. Shown only.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

const VT = {
  device_id: "t1", name: "office-vt", title: "Office VT", area_id: "office", type: "heating",
  room_level: false, wrapper: true, climate: "climate.office_vt",
  sensors: [{ entity_id: "climate.office_vt", type: "temperature", source: "auto", attribute: "current_temperature" }],
  room_id: "r1",
};
const VALVE = { ...VT, device_id: "t2", name: "office-valve", title: "Office valve", wrapper: false,
  climate: "climate.office_valve", sensors: [], room_id: null };
const HALL_VALVE = { ...VALVE, device_id: "t4", title: "Hall valve", area_id: "hall" };
const AC = { ...VT, device_id: "t3", name: "office-ac", title: "Office AC", type: "ac", wrapper: false,
  climate: "climate.office_ac", sensors: [], room_id: "r1" };

const HEATING = {
  state: "heating", target: 21, target_low: null, target_high: null, current: 20.5,
  override: true, override_until: null,
  thermostat: { device_id: "t1", title: "Office VT", type: "heating", online: true, mode: "heat",
    action: "heating", current: 20.5, target: 21, target_low: null, target_high: null },
  ac_units: [{ device_id: "t3", title: "Office AC", type: "ac", online: true, mode: "cool", action: "idle",
    current: 24, target: 23, target_low: null, target_high: null }],
};
const ROOM = {
  id: "r1", name: "Office", area_id: "office", enabled: true, purifiers: [], humidifiers: [],
  thermostat: "t1", ac_units: ["t3"], sensors: [VT.sensors[0]], removed_sensors: [],
  state: { values: {}, heating: HEATING, window: { open: null }, presence: { occupied: null } },
  entities: { heating: "sensor.office_heating" },
};

function panel(rooms = [ROOM]) {
  const p = Object.create(Panel.prototype);
  p._data = { devices: [] };
  p._rooms = { rooms, purifiers: [], humidifiers: [], thermostats: [VT, VALVE, HALL_VALVE, AC], dismissed_areas: [] };
  p._route = { prefix: "/room-climate", path: "" };
  p._hass = {
    states: {
      "climate.office_vt": { entity_id: "climate.office_vt", state: "heat", attributes: { current_temperature: 20.5 } },
      "climate.office_valve": { entity_id: "climate.office_valve", state: "unavailable", attributes: {} },
      "climate.office_ac": { entity_id: "climate.office_ac", state: "cool", attributes: { current_temperature: 24 } },
    },
    config: { unit_system: { temperature: "°C" } },
    areas: { office: { area_id: "office", name: "Office" }, hall: { area_id: "hall", name: "Hall" } },
  };
  p._histHidden = new Set();
  return p;
}

test("a room's card: its heating", () => {
  const html = panel()._roomCard(ROOM);
  assert.match(html, /a thermostat · 1 A\/C unit/);
  assert.match(html, /<span>Heating \/ A\/C<\/span><span class="accent">Heating<\/span>/);
  assert.match(html, /20\.5 °C now · set to 21 °C · changed by hand · A\/C idle · to 23 °C/);
});

test("a room's page: the heating in the temperature card, the A/C units' controls", () => {
  const p = panel();
  p._detailRoom = () => ROOM;
  p._history = { name: "x" };
  p._fold = { devices: true };
  const html = p._roomDetail();
  assert.match(html, /<h2>Temperature<\/h2>/);
  assert.match(html, /Heating \/ A\/C<span class="rt-sub"><span>Heating<\/span><\/span>/);
  assert.match(html, /Set to <b>21 °C<\/b> on <a href="\/room-climate\/device\/office-vt"[^>]*>Office VT<\/a> · changed by hand/);
  assert.match(html, /A\/C idle · to 23 °C/);
  assert.match(html, /data-key="dev-heating" data-open="true">Heating \/ A\/C <span>2<\/span>/);
  assert.match(html, /Thermostat · climate\.office_vt/);
  // the A/C unit's controls, the main thermostat's none
  assert.match(html, /data-action="ac-power" data-entity="climate\.office_ac"/);
  assert.doesNotMatch(html, /data-entity="climate\.office_vt"/);
});

test("the room's heating, in words", () => {
  const p = panel();
  const off = { ...HEATING, state: "off", override: null, ac_units: [] };
  assert.equal(p._heatLine(off), "20.5 °C now");
  const range = { ...HEATING, override: false, target_low: 20, target_high: 24, ac_units: [] };
  assert.equal(p._heatLine(range), "20.5 °C now · set to 20–24 °C");
  assert.equal(p._thermoUnitState({ online: false }), "Offline");
  const two = { ...HEATING, override: null, ac_units: [HEATING.ac_units[0], { ...HEATING.ac_units[0], mode: "off" }] };
  assert.match(p._heatLine(two), /1 of 2 A\/C units on/);
});

test("the editor: the room's thermostat and A/C units as device rows, the area's to add", () => {
  const p = panel();
  p._edit = { draft: { ...ROOM, area_id: "office" } };
  const vt = p._edThermo(VT);
  assert.match(vt, /data-action="ed-dev-remove" data-kind="thermostat" data-id="t1"/);
  assert.match(vt, /Main thermostat · regulates a valve · 20\.5 °C/);
  assert.match(p._edThermo(VALVE), /Offline/);
  assert.match(p._edThermo(AC), /data-kind="ac" data-id="t3"/);
  assert.match(p._edThermo(AC), /A\/C unit/);
  assert.match(p._edThermo(HALL_VALVE), /<span class="tag ">Hall<\/span>/); // another area
  // the editor: chosen ones in their group; the area's valve to add, not the hall's
  p._edit = { draft: JSON.parse(JSON.stringify(ROOM)), addOpen: null, suggested: [] };
  const html = p._roomEditor();
  assert.match(html, /<div class="dgh">Heating \/ A\/C<\/div><div class="mem dev-row">/);
  assert.match(html, /<span class="tag sug">2 thermostats<\/span>/);
  p._edit.addOpen = "device";
  const open = p._roomEditor();
  assert.match(open, /<div class="mh">In Office<\/div><button role="menuitem" data-action="ed-dev-add" data-kind="thermostat" data-id="t2"><span>Office valve<\/span><span class="hint">Thermostat · instead of the main one · offline<\/span>/);
  assert.doesNotMatch(open, /data-id="t4"/);
  // Configuration: shown on the room page, its control later
  p._edit.tab = "config";
  const config = p._roomEditor();
  assert.match(config, /Heating \/ A\/C<\/h2>/);
  assert.match(config, /Office VT<div class="hint">Main thermostat · regulates a valve · 20\.5 °C<\/div><\/div>\s*<div class="s-control"><span class="tag">Shown on the room page<\/span>/);
  assert.match(config, /Office AC[\s\S]*?Set on the room page/);
  assert.match(config, /Control from this room[\s\S]*?Coming later/);
});

test("the editor saves the main thermostat and A/C units, and brings their readings", () => {
  const p = panel();
  p._edit = { draft: { ...ROOM, sensors: [], area_id: "office" } };
  const payload = p._draftPayload();
  assert.equal(payload.thermostat, "t1");
  assert.deepEqual(payload.ac_units, ["t3"]);
  const sensors = p._draftSensors();
  assert.deepEqual(
    sensors.map((s) => [s.entity_id, s.attribute, s.label]),
    [["climate.office_vt", "current_temperature", "Office VT"]],
  );
  // an A/C unit as the main thermostat, or a heating one as an A/C unit, is left out
  p._edit.draft = { ...ROOM, thermostat: "t3", ac_units: ["t1"] };
  assert.equal(p._draftPayload().thermostat, null);
  assert.deepEqual(p._draftPayload().ac_units, []);
});

test("a climate entity's reading as a sensor value", () => {
  const p = panel();
  assert.equal(p._sensorValue("climate.office_vt", "temperature", "current_temperature"), "20.5 °C");
  assert.equal(p._sensorValue("climate.office_valve", "temperature", "current_temperature"), "offline");
});

test("the main thermostat set on the room's page: its mode, Off first, and its target from 17 to 26 °C", () => {
  const p = panel();
  p._hass.states["climate.office_vt"] = {
    entity_id: "climate.office_vt",
    state: "heat",
    attributes: { hvac_modes: ["heat", "auto", "off"], temperature: 21, min_temp: 5, max_temp: 30, target_temp_step: 0.5 },
  };
  p._detailRoom = () => ROOM;
  p._history = { name: "x" };
  p._fold = { devices: true };
  const html = p._roomDetail();
  // on top, Tessera style: the disc is the power (Off), Heat − target +, Auto its schedule
  assert.match(html, /<div class="rt-row"><span class="rt-state"[^>]*>Heating \/ A\/C<span class="rt-sub"><span>Heating · <a href="\/room-climate\/device\/office-vt"[^>]*>Office VT<\/a> · changed by hand<\/span><\/span>/);
  assert.match(html, /<div class="rt-ctl"><div class="tk-ctl" data-action="none"><button class="tk-disc t" aria-pressed="true" aria-label="Switch off Office VT" title="Switch off Office VT" data-action="ac-mode" data-entity="climate\.office_vt" data-value="off">/);
  assert.match(html, /aria-label="Heat to a target"><span class="tk-lab">Heat<\/span><button class="tk-tb" aria-label="Lower the target temperature" data-action="thermo-target" data-entity="climate\.office_vt" data-value="20\.5">−<\/button><button class="tk-sg ton" aria-pressed="true" data-action="ac-mode" data-entity="climate\.office_vt" data-value="heat">Target 21\.0 °C<\/button>/);
  assert.match(html, /<button class="tk-sg" aria-pressed="false" data-action="ac-mode" data-entity="climate\.office_vt" data-value="auto">Auto · its schedule<\/button>/);
  assert.doesNotMatch(html, /Set to <b>21 °C<\/b>/);
  // its device card: the same controls
  assert.match(html, /<div class="ac-ctl"><div class="tk-ctl" data-action="none"><button class="tk-disc t" aria-pressed="true"/);
  // the modes, Off left out (the disc): Heat to the target, Auto its own schedule
  const row = p._thermoRow("climate.office_vt", { title: "Office VT" });
  assert.deepEqual([...row.matchAll(/data-action="ac-mode" data-entity="climate\.office_vt" data-value="(\w+)">([^<]+)</g)].map((m) => m.slice(1)), [
    ["heat", "Target 21.0 °C"],
    ["auto", "Auto · its schedule"],
  ]);
});

test("the thermostat's target stays within 17 and 26 °C; off, its last one switches it on", () => {
  const p = panel();
  const at = (temperature, state = "heat") => {
    p._hass.states["climate.office_vt"] = {
      entity_id: "climate.office_vt",
      state,
      attributes: { hvac_modes: ["off", "heat"], temperature, min_temp: 5, max_temp: 30 },
    };
    return p._thermoRow("climate.office_vt");
  };
  assert.match(at(17), /aria-label="Lower the target temperature" disabled>/);
  assert.match(at(26), /aria-label="Raise the target temperature" disabled>/);
  // a frost or eco target below 17: + goes to 17
  assert.match(at(8), /aria-label="Raise the target temperature" data-action="thermo-target"[^>]*data-value="17">/);
  // off: nothing greyed out; its last target, and a pick switches it back on in Heat
  at(21);
  const off = at(null, "off");
  assert.match(off, /<button class="tk-disc t off" aria-pressed="false"[^>]*data-action="ac-mode" data-entity="climate\.office_vt" data-value="heat">/);
  assert.match(off, /data-action="thermo-target" data-entity="climate\.office_vt" data-value="20\.5" data-mode="heat">−<\/button><button class="tk-sg" aria-pressed="false"[^>]*>Target 21\.0 °C</);
  // a mode picked: shown at once, sent as its hvac mode
  const calls = [];
  p._hass.callService = async (...args) => calls.push(args);
  at(21);
  p._acSet("climate.office_vt", "mode", "off");
  assert.deepEqual(calls, [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "off" }]]);
  assert.match(p._thermoRow("climate.office_vt"), /<button class="tk-disc t off" aria-pressed="false"/);
  // a target picked while off: its mode first, then the target
  calls.length = 0;
  const click = (dataset) =>
    p._onClick({ target: { closest: (s) => (s === "[data-action]" ? { tagName: "BUTTON", dataset } : null) } });
  click({ action: "thermo-target", entity: "climate.office_vt", value: "21.5", mode: "heat" });
  assert.deepEqual(calls, [["climate", "set_hvac_mode", { entity_id: "climate.office_vt", hvac_mode: "heat" }]]);
  assert.equal(p._acPending["climate.office_vt"].target.value, 21.5);
  for (const t of Object.values(p._acTimers)) clearTimeout(t);
});

test("the room's card in the list: heating, humidity, air quality, the thermostat set there too", () => {
  const p = panel();
  p._hass.states["climate.office_vt"] = {
    entity_id: "climate.office_vt",
    state: "heat",
    attributes: { hvac_modes: ["off", "heat"], temperature: 21 },
  };
  const html = p._roomCard(ROOM);
  assert.match(html, /<div class="tk-ctl" data-action="none"><button class="tk-disc t" aria-pressed="true" aria-label="Switch off Office VT"/);
  assert.match(html, /data-action="thermo-target" data-entity="climate\.office_vt" data-value="21\.5"/);
});

test("the room's temperature chart: the main thermostat's target, and a strip of when it heated", async () => {
  const p = panel();
  const room = { ...ROOM, entities: { ...ROOM.entities, temperature: "sensor.office_temperature" } };
  p._view = "roomdetail";
  p._detailId = "r1";
  p._detailRoom = () => room;
  p._historyRange = "half";
  p._render = () => {};
  const series = p._historySeries();
  assert.deepEqual(
    series.filter((s) => s.attr).map((s) => [s.key, s.entity, s.attr, Boolean(s.band)]),
    [
      ["heat_target", "climate.office_vt", "temperature", false],
      ["heat_action", "climate.office_vt", "hvac_action", true],
    ],
  );
  const now = Date.now();
  const calls = [];
  p._hass.callWS = async (msg) => {
    calls.push(msg);
    if (msg.type === "recorder/statistics_during_period") return {};
    // the compressed rows: heating to 21, idle, offline, then off
    return {
      "climate.office_vt": [
        { s: "heat", a: { temperature: 21, hvac_action: "heating" }, lu: (now - 11 * 3600e3) / 1000 },
        { s: "heat", a: { temperature: 21, hvac_action: "idle" }, lu: (now - 6 * 3600e3) / 1000 },
        { s: "unavailable", a: {}, lu: (now - 4 * 3600e3) / 1000 },
        { s: "off", a: { temperature: null, hvac_action: null }, lu: (now - 2 * 3600e3) / 1000 },
      ],
    };
  };
  await p._loadHistory();
  assert.deepEqual(calls.map((c) => c.type), ["recorder/statistics_during_period", "history/history_during_period"]);
  assert.deepEqual(calls[0].statistic_ids, ["sensor.office_temperature"]);
  assert.deepEqual(calls[1].entity_ids, ["climate.office_vt"]);
  const target = p._history.data["climate.office_vt|temperature"];
  const action = p._history.data["climate.office_vt|hvac_action"];
  // held at every step (5 min) while known: 7 hours of 21 °C, nothing offline or off
  assert.equal(target.length, 7 * 12);
  assert.ok(target.every(([, v]) => v === 21));
  assert.deepEqual([...new Set(action.map(([, v]) => v))], ["heating", "idle", "off"]);
  // drawn: the target as a dashed line, the strip in its colours, the legend in words
  p._hass.states["climate.office_vt"].attributes = { temperature: 21, hvac_action: "idle" };
  const html = p._historyGroups(series, series, p._history);
  assert.match(html, /<path class="line c-temp dashed"/);
  assert.match(html, /<rect class="h-heating"/);
  assert.match(html, /<rect class="h-idle"/);
  // hovered: the chart's own readings, a dot on each line at its value
  assert.match(html, /<div class="hist-sec" data-group="climate">/);
  // the temperature from 15 to 30 °C
  assert.match(html, /data-key="heat_target" data-lo="15" data-hi="30"/);
  assert.match(html, /<span class="hdot" data-key="heat_target" data-lo="\d+" data-hi="\d+" style="--c: var\(--lv-temp\)" hidden><\/span>/);
  assert.match(html, /<span class="sw band heat"><\/span><span>Heating<\/span><b>Idle<\/b>/);
  assert.match(p._legendChip(series.find((s) => s.key === "heat_target")), /21 °C/);
});
