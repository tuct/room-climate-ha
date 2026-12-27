// A room's schedule: the strip on the room's page and the Schedule page with its week.
import assert from "node:assert/strict";
import { test } from "node:test";

let Panel;
globalThis.HTMLElement = class {};
globalThis.customElements = { get: () => null, define: (_name, value) => { Panel = value; } };
await import("../custom_components/room_climate/frontend/room-climate-panel.js");

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY = [
  { id: "s1", start: "00:00", end: "06:00", purifiers: { mode: "auto", profile: "quiet" }, humidifiers: { mode: "auto", target: 45 } },
  { id: "s2", start: "06:00", end: "19:00", purifiers: { mode: "auto", profile: "normal" }, humidifiers: { mode: "auto", target: 45 } },
  { id: "s3", start: "19:00", end: "24:00", purifiers: { mode: "auto", profile: "quiet" }, humidifiers: { mode: "auto", target: 45 } },
];
const SCHEDULE = {
  enabled: true,
  override: { kind: "next_slot", minutes: 60 },
  days: Object.fromEntries(DAYS.map((d) => [d, DAY])),
};
const FOLLOWING = {
  state: "following", day: "mon", slot_id: "s2", slot_end: "2026-12-21T19:00:00+01:00",
  next_start: "2026-12-21T19:00:00+01:00", paused_until: null,
  purifiers: { setting: { mode: "auto", profile: "normal" }, next: { mode: "auto", profile: "quiet" },
    next_start: "2026-12-21T19:00:00+01:00", overridden: false, override_until: null },
  humidifiers: { setting: { mode: "auto", target: 45 }, next: null, next_start: null, overridden: false, override_until: null },
};
const ROOM = {
  id: "r1", name: "Office", area_id: "office", enabled: true,
  purifiers: ["fan.office"], humidifiers: ["humidifier.office"], sensors: [], removed_sensors: [],
  state: {
    values: {}, window: { open: null }, presence: { occupied: null },
    members: [{ entity_id: "fan.office", speed: 2, in_control: true, paused_until: null }],
    humidity: { units: [{ entity_id: "humidifier.office", step: 1, in_control: true, paused_until: null }] },
    schedule: FOLLOWING,
  },
  entities: {},
};

function panel(room = ROOM) {
  const p = Object.create(Panel.prototype);
  p._data = { devices: [] };
  p._rooms = {
    rooms: [room],
    purifiers: [{ entity_id: "fan.office", title: "Office purifier", sensors: [] }],
    humidifiers: [{ entity_id: "humidifier.office", title: "Office humidifier", sensors: [] }],
    thermostats: [], dismissed_areas: [],
  };
  p._route = { prefix: "/room-climate", path: "rooms/r1/schedule" };
  p._hass = { states: {}, config: { time_zone: "Europe/Vienna", unit_system: { temperature: "°C" } }, areas: {} };
  p._schedId = "r1";
  p._view = "schedule";
  p._renders = 0;
  p._render = () => { p._renders += 1; };
  p._saved = 0;
  p._schedChanged = () => { p._saved += 1; };
  p._haNow = () => ({ day: 0, minute: 600, date: "2026-12-21" });
  return p;
}

// the panel with its schedule loaded, as schedule/get answers
async function loaded(schedule = SCHEDULE, status = FOLLOWING) {
  const p = panel();
  const calls = [];
  p._hass.callWS = async (msg) => {
    calls.push(msg);
    return { room_id: "r1", schedule, status };
  };
  await p._loadSchedule();
  p.calls = calls;
  return p;
}

const day = (p, i = 0) => p._sched.draft.days[i].map((x) => [x.start, x.end]);

test("the schedule loads: the days by number, the times in minutes", async () => {
  const p = await loaded();
  assert.deepEqual(p.calls[0], { type: "room_climate/schedule/get", room_id: "r1" });
  assert.equal(p._sched.sel, 0);
  assert.deepEqual(day(p), [[0, 360], [360, 1140], [1140, 1440]]);
  assert.equal(p._sched.draft.enabled, true);
});

test("the Schedule page: the status, the week, the day and its slots", async () => {
  const p = await loaded();
  const html = p._schedulePage();
  assert.match(html, /<span class="pill sc-badge fol"><i><\/i>Following<\/span>/);
  assert.match(html, /Purifiers Auto · Normal · Humidifiers Auto · 45 %/);
  assert.match(html, /Next: Purifiers Auto · Quiet · Humidifiers Auto · 45 % at 19:00/);
  // every day has its own schedule here: the default day's row, then each day's
  assert.equal((html.match(/class="sc-wrow/g) || []).length, 8);
  assert.match(html, /class="sc-wrow def" aria-pressed="false" aria-label="Default day, 3 slots"/);
  assert.match(html, /class="sc-wrow on" aria-pressed="true" aria-label="Monday, own schedule, 3 slots"/);
  assert.match(html, /no day · every day has its own schedule/);
  // the now marker: Monday 10:00
  assert.match(html, /<span class="sc-now" style="left: 41\.67%"><\/span>/);
  assert.equal((html.match(/class="sc-now"/g) || []).length, 1);
  assert.match(html, /<h2 id="sc-day-h">Monday<\/h2>/);
  assert.equal((html.match(/<article class="card sc-slot del"/g) || []).length, 3);
  assert.match(html, /<b>06:00–19:00<\/b><span class="pill act"><i><\/i>Now<\/span>/);
  // the first slot starts at 00:00, the last ends at 24:00: no buttons for those
  assert.match(html, /<span>Start<\/span><b>00:00<\/b>/);
  assert.match(html, /<span>End<\/span><b>24:00<\/b>/);
  // two colours: quiet and normal
  assert.equal((html.match(/<span><i style="background:/g) || []).length, 2);
  assert.doesNotMatch(html, /sc-copy/);
});

test("the Schedule page's toolbar: back to the room, the room's name, the switch", async () => {
  const p = await loaded();
  let out = "";
  const root = {
    activeElement: null,
    querySelector: () => null,
    querySelectorAll: () => [],
    set innerHTML(v) { out = v; },
    get innerHTML() { return out; },
  };
  Object.defineProperty(p, "shadowRoot", { value: root });
  p.toggleAttribute = () => {};
  p.setAttribute = () => {};
  p._render = Panel.prototype._render;
  p._render();
  assert.match(out, /data-path="\/room-climate\/rooms\/r1" aria-label="Back to the room"/);
  assert.match(out, /Schedule<div class="subtitle">Office · 1 purifier · 1 humidifier<\/div>/);
  assert.match(out, /role="switch" aria-checked="true" aria-label="Schedule on"/);
});

test("a slot's end: 30 minutes at a time, never shorter than 30 minutes", async () => {
  const p = await loaded();
  await p._schedOp({ op: "edge", k: "0", by: "30" });
  assert.deepEqual(day(p), [[0, 390], [390, 1140], [1140, 1440]]);
  await p._schedOp({ op: "edge", k: "1", by: "-30" });
  assert.deepEqual(day(p), [[0, 390], [390, 1110], [1110, 1440]]);
  for (let i = 0; i < 20; i += 1) await p._schedOp({ op: "edge", k: "0", by: "-30" });
  assert.deepEqual(day(p)[0], [0, 30]);
  assert.equal(p._saved, 14);
  // the other days stay as they are
  assert.deepEqual(day(p, 1), [[0, 360], [360, 1140], [1140, 1440]]);
});

test("a slot added: the longest one cut in half, its settings copied", async () => {
  const p = await loaded();
  await p._schedOp({ op: "add" });
  assert.deepEqual(day(p), [[0, 360], [360, 750], [750, 1140], [1140, 1440]]);
  const added = p._sched.draft.days[0][2];
  assert.equal(added.id, "s4");
  assert.deepEqual(added.purifiers, { mode: "auto", profile: "normal" });
  added.purifiers.profile = "fast";
  assert.equal(p._sched.draft.days[0][1].purifiers.profile, "normal");
});

test("a slot deleted: its time goes to the slot before, the first one's to the next", async () => {
  const p = await loaded();
  await p._schedOp({ op: "remove", k: "1" });
  assert.deepEqual(day(p), [[0, 1140], [1140, 1440]]);
  await p._schedOp({ op: "remove", k: "0" });
  assert.deepEqual(day(p), [[0, 1440]]);
  await p._schedOp({ op: "remove", k: "0" });
  assert.deepEqual(day(p), [[0, 1440]]);
  assert.doesNotMatch(p._schedulePage(), /Delete the slot/);
});

test("a slot's settings: mode, level, profile, the target from 30 to 70 %", async () => {
  const p = await loaded();
  const slot = () => p._sched.draft.days[0][1];
  await p._schedOp({ op: "mode", k: "1", group: "purifiers", value: "manual" });
  assert.deepEqual(slot().purifiers, { mode: "manual", level: 2 });
  await p._schedOp({ op: "level", k: "1", group: "purifiers", value: "4" });
  assert.deepEqual(slot().purifiers, { mode: "manual", level: 4 });
  await p._schedOp({ op: "mode", k: "1", group: "purifiers", value: "auto" });
  await p._schedOp({ op: "profile", k: "1", group: "purifiers", value: "fast" });
  assert.deepEqual(slot().purifiers, { mode: "auto", profile: "fast" });
  await p._schedOp({ op: "mode", k: "1", group: "humidifiers", value: "off" });
  assert.deepEqual(slot().humidifiers, { mode: "off" });
  await p._schedOp({ op: "mode", k: "1", group: "humidifiers", value: "auto" });
  for (let i = 0; i < 6; i += 1) await p._schedOp({ op: "target", k: "1", by: "5" });
  assert.deepEqual(slot().humidifiers, { mode: "auto", target: 70 });
  for (let i = 0; i < 10; i += 1) await p._schedOp({ op: "target", k: "1", by: "-5" });
  assert.deepEqual(slot().humidifiers, { mode: "auto", target: 30 });
  const html = p._schedulePage();
  assert.match(html, /aria-label="Lower the target humidity" disabled/);
  assert.match(html, /Purifiers Auto · Fast · Humidifiers Auto · 30 %/);
});

// every day follows the default day
const DEFAULTED = { enabled: true, override: { kind: "next_slot", minutes: 60 }, default: DAY, days: Object.fromEntries(DAYS.map((d) => [d, null])) };

test("the default day: every day follows it, today's row is the default's", async () => {
  const p = await loaded(DEFAULTED);
  assert.equal(p._sched.sel, 7);
  assert.deepEqual(p._sched.draft.own, [false, false, false, false, false, false, false]);
  const html = p._schedulePage();
  assert.equal((html.match(/class="sc-wrow/g) || []).length, 1);
  assert.match(html, /class="sc-wrow on def" aria-pressed="true" aria-label="Default day, 3 slots"/);
  assert.equal((html.match(/class="sc-now"/g) || []).length, 1);
  // Default on: a chip for each day
  assert.equal((html.match(/class="sc-dtg/g) || []).length, 7);
  assert.match(html, /<h2 id="sc-day-h">Default day<\/h2><span class="hint sc-grow">Used by every day · 3 slots<\/span>/);
  assert.match(html, /No day has its own schedule<\/span>\s*<button class="btn" data-action="sc" data-op="reset">Reset slots<\/button>/);
  assert.equal((html.match(/<article class="card sc-slot/g) || []).length, 3);
  // the default's slot that runs now
  assert.match(html, /<b>06:00–19:00<\/b><span class="pill act"><i><\/i>Now<\/span>/);
});

test("the default day: a day that follows it has no slots; Edit default", async () => {
  const p = await loaded(DEFAULTED);
  await p._schedOp({ op: "day", day: "0" });
  const html = p._schedulePage();
  assert.match(html, /<button class="sc-dtg on" aria-pressed="true" aria-label="Monday, uses the default"/);
  assert.match(html, /<h2 id="sc-day-h">Monday<\/h2><span class="hint sc-grow">Uses the default day<\/span>/);
  assert.match(html, /<b>Monday follows the default day<\/b>/);
  assert.match(html, /data-op="day" data-day="7">Edit default<\/button>/);
  assert.match(html, /<button class="btn primary" data-action="sc" data-op="own">Own schedule for Mon<\/button>/);
  assert.doesNotMatch(html, /sc-slot|Add a slot/);
  // no edits on it
  await p._schedOp({ op: "edge", k: "0", by: "30" });
  await p._schedOp({ op: "remove", k: "0" });
  assert.equal(p._saved, 0);
  await p._schedOp({ op: "day", day: "7" });
  assert.equal(p._sched.sel, 7);
});

test("the default day: own schedule from it, back to default, saved", async () => {
  const p = await loaded(DEFAULTED);
  await p._schedOp({ op: "day", day: "5" });
  await p._schedOp({ op: "own" });
  assert.equal(p._saved, 1);
  assert.equal(p._sched.draft.own[5], true);
  // a copy: the default stays as it is
  await p._schedOp({ op: "remove", k: "1" });
  assert.deepEqual(day(p, 5), [[0, 1140], [1140, 1440]]);
  assert.deepEqual(day(p, 7), [[0, 360], [360, 1140], [1140, 1440]]);
  let html = p._schedulePage();
  assert.match(html, /aria-label="Saturday, own schedule, 2 slots"/);
  assert.match(html, /<span class="sc-wday">Sat<\/span>.*?<span class="sc-wcnt">own<\/span>/);
  assert.equal((html.match(/class="sc-dtg/g) || []).length, 6);
  assert.match(html, /<h2 id="sc-day-h">Saturday<\/h2><span class="hint sc-grow">Own schedule · 2 slots<\/span>/);
  assert.match(html, /data-op="follow">Back to default<\/button>/);
  // the default day names the day with its own schedule
  await p._schedOp({ op: "day", day: "7" });
  html = p._schedulePage();
  assert.match(html, /Used by Mon, Tue, Wed, Thu, Fri, Sun · 3 slots/);
  assert.match(html, /Sat has its own schedule/);
  // saved: the default day, Saturday's own slots, the others null
  await p._saveSchedule();
  const set = p.calls.at(-1).schedule;
  assert.deepEqual(set.default, DAY.map((x) => ({ ...x, rules: [] })));
  assert.equal(set.days.mon, null);
  assert.deepEqual(set.days.sat.map((x) => [x.start, x.end]), [["00:00", "19:00"], ["19:00", "24:00"]]);
  // back to the default
  await p._schedOp({ op: "day", day: "5" });
  await p._schedOp({ op: "follow" });
  assert.equal(p._sched.draft.own[5], false);
  assert.match(p._schedulePage(), /<b>Saturday follows the default day<\/b>/);
  await p._saveSchedule();
  assert.equal(p.calls.at(-1).schedule.days.sat, null);
});

test("a day reset to the default slots", async () => {
  const p = await loaded();
  await p._schedOp({ op: "day", day: "5" });
  await p._schedOp({ op: "remove", k: "0" });
  await p._schedOp({ op: "reset" });
  assert.deepEqual(day(p, 5), [[0, 360], [360, 1140], [1140, 1440]]);
  assert.match(p._schedulePage(), /<h2 id="sc-day-h">Saturday<\/h2>/);
});

test("a change on the room: until the next slot, or for a time in steps", async () => {
  const p = await loaded();
  await p._schedOp({ op: "override", value: "minutes" });
  assert.match(p._schedulePage(), /<span class="val">1 h<\/span>/);
  await p._schedOp({ op: "override-min", by: "-1" });
  assert.match(p._schedulePage(), /<span class="val">45 min<\/span>/);
  for (let i = 0; i < 9; i += 1) await p._schedOp({ op: "override-min", by: "1" });
  assert.equal(p._sched.draft.override.minutes, 240);
  await p._schedOp({ op: "override-min", by: "-3" });
  assert.match(p._schedulePage(), /<span class="val">1\.5 h<\/span>/);
});

test("the schedule saved: days by name, times as HH:MM", async () => {
  const p = await loaded();
  await p._schedOp({ op: "edge", k: "0", by: "30" });
  await p._saveSchedule();
  const set = p.calls.at(-1);
  assert.equal(set.type, "room_climate/schedule/set");
  assert.deepEqual(set.schedule.days.mon.map((x) => [x.id, x.start, x.end]), [
    ["s1", "00:00", "06:30"], ["s2", "06:30", "19:00"], ["s3", "19:00", "24:00"],
  ]);
  assert.deepEqual(set.schedule.days.tue, DAY.map((x) => ({ ...x, rules: [] })));
  assert.deepEqual(set.schedule.override, { kind: "next_slot", minutes: 60 });
  // on or off is the switch's: an edit never sends it
  assert.equal("enabled" in set.schedule, false);
});

// a room with a window sensor and a presence sensor: window closed, someone there
const SENSED = {
  ...ROOM,
  sensors: [
    { entity_id: "binary_sensor.office_window", type: "window" },
    { entity_id: "binary_sensor.office_motion", type: "presence" },
  ],
  state: { ...ROOM.state, window: { open: false }, presence: { occupied: true } },
};
const FAST = { mode: "auto", profile: "fast" };
const OFF = { mode: "off" };
// in order: both, the window alone, someone there
const RULES = [
  { when: { window: "open", presence: "occupied" }, purifiers: { mode: "manual", level: 1 }, humidifiers: null },
  { when: { window: "open" }, purifiers: null, humidifiers: OFF },
  { when: { presence: "occupied" }, purifiers: FAST, humidifiers: null },
];
const withRules = (rules) => ({
  ...SCHEDULE,
  days: { ...SCHEDULE.days, mon: DAY.map((x) => (x.id === "s2" ? { ...x, rules } : x)) },
});
async function sensed(schedule = SCHEDULE, room = SENSED) {
  const p = await loaded(schedule);
  p._rooms.rooms = [room];
  return p;
}
const slot2 = (html) => html.slice(html.indexOf('aria-label="Slot 06:00–19:00"'), html.indexOf('aria-label="Slot 19:00–24:00"'));
const rulesOf = (p) => p._sched.draft.days[0][1].rules;

test("rules: none and no sensors, the slot as before", async () => {
  const p = await loaded();
  const html = p._schedulePage();
  assert.doesNotMatch(html, /sc-def|Add rule|◆/);
});

test("rules: a room with sensors, Add rule, then Otherwise", async () => {
  const p = await sensed();
  const html = slot2(p._schedulePage());
  assert.match(html, /data-op="rule-add" data-k="1" data-dim="window">.*Add rule<\/button><div class="sc-def">/);
  assert.match(html, /<span class="pill sc-dtag">Otherwise<\/span><span class="hint">the slot's settings · add a rule/);
});

test("rules: Add rule names the first dimension, the purifiers as the slot, the humidifiers not set", async () => {
  const p = await sensed();
  await p._schedOp({ op: "rule-add", k: "1", dim: "window" });
  assert.deepEqual(rulesOf(p), [{ when: { window: "open" }, purifiers: { mode: "auto", profile: "normal" }, humidifiers: null }]);
  // a presence sensor only: presence
  const room = { ...SENSED, sensors: [SENSED.sensors[1]] };
  const q = await sensed(SCHEDULE, room);
  assert.match(slot2(q._schedulePage()), /data-op="rule-add" data-k="1" data-dim="presence"/);
});

test("rules: at most 8, Add rule gone then", async () => {
  const p = await sensed(withRules(Array.from({ length: 8 }, () => ({ when: { window: "open" }, purifiers: null, humidifiers: null }))));
  assert.doesNotMatch(slot2(p._schedulePage()), /Add rule/);
  await p._schedOp({ op: "rule-add", k: "1", dim: "window" });
  assert.equal(rulesOf(p).length, 8);
  assert.equal(p._saved, 0);
});

test("rules: a card each, in order, If …, the dimension tracks", async () => {
  const p = await sensed(withRules(RULES));
  const page = p._schedulePage();
  const html = slot2(page);
  assert.deepEqual([...html.matchAll(/If <b>([^<]+)<\/b>/g)].map((m) => m[1]), ["Occupied + window open", "Window open", "Occupied"]);
  // rule 2 names the window only: presence is Any, and Any is offered
  const rule2 = html.slice(html.indexOf("If <b>Window open"), html.indexOf("If <b>Occupied</b>"));
  assert.match(rule2, /aria-pressed="true" data-action="sc" data-op="rule-when" data-k="1" data-c="1" data-dim="presence" data-value="any">Any/);
  // the window is the only one it names: its Any is shown, but disabled
  assert.match(rule2, /aria-pressed="false" disabled title="A rule needs a window or presence value" data-action="sc" data-op="rule-when" data-k="1" data-c="1" data-dim="window" data-value="any">Any/);
  // rule 1 names both: Any open on each
  const rule1 = html.slice(html.indexOf("If <b>Occupied + window open"), html.indexOf("If <b>Window open"));
  assert.doesNotMatch(rule1, /disabled title=/);
  assert.match(rule2, /aria-pressed="true" data-action="sc" data-op="rule-when" data-k="1" data-c="1" data-dim="window" data-value="open">Open/);
  // the week and the slot: ◆3, 3 rules
  assert.match(page, />06:00 ◆3<\/span>/);
  assert.match(html, /Humidifiers Auto · 45 % · 3 rules/);
  assert.match(page, /◆N: the slot&#39;s rules/);
});

test("rules: active now, per group; the rest on Otherwise", async () => {
  // window closed, occupied: rule 3 for the purifiers, the humidifiers on Otherwise
  const p = await sensed(withRules(RULES));
  let html = slot2(p._schedulePage());
  assert.match(html, /If <b>Occupied<\/b><\/span><span class="sc-nowtag">active now · purifiers<\/span>/);
  assert.match(html, /Otherwise<\/span><span class="hint">[^<]+<\/span><span class="sc-nowtag">active now · humidifiers<\/span>/);
  assert.equal((html.match(/<div class="sc-rule now">/g) || []).length, 1);
  // window open, occupied: rule 1 for the purifiers, rule 2 for the humidifiers
  const room = { ...SENSED, state: { ...SENSED.state, window: { open: true } } };
  const q = await sensed(withRules(RULES), room);
  html = slot2(q._schedulePage());
  assert.match(html, /If <b>Occupied \+ window open<\/b><\/span><span class="sc-nowtag">active now · purifiers<\/span>/);
  assert.match(html, /If <b>Window open<\/b><\/span><span class="sc-nowtag">active now · humidifiers<\/span>/);
  assert.match(html, /<div class="sc-def">/);
  // unknown sensors: no rule
  const none = { ...SENSED, state: { ...SENSED.state, window: { open: null }, presence: { occupied: null } } };
  const r = await sensed(withRules(RULES), none);
  assert.match(slot2(r._schedulePage()), /active now · purifiers \+ humidifiers/);
});

test("rules: the dimension tracks; Any leaves it out, the last one stays", async () => {
  const p = await sensed(withRules([{ ...RULES[0] }].map((x) => ({ ...x, when: { ...x.when } }))));
  await p._schedOp({ op: "rule-when", k: "1", c: "0", dim: "window", value: "any" });
  assert.deepEqual(rulesOf(p)[0].when, { presence: "occupied" });
  await p._schedOp({ op: "rule-when", k: "1", c: "0", dim: "presence", value: "any" });
  assert.deepEqual(rulesOf(p)[0].when, { presence: "occupied" });
  await p._schedOp({ op: "rule-when", k: "1", c: "0", dim: "presence", value: "empty" });
  await p._schedOp({ op: "rule-when", k: "1", c: "0", dim: "window", value: "closed" });
  assert.deepEqual(rulesOf(p)[0].when, { presence: "empty", window: "closed" });
  assert.equal(p._saved, 3);
});

test("rules: a dimension the room has no sensor for", async () => {
  const room = { ...SENSED, sensors: [SENSED.sensors[1]] };
  const p = await sensed(withRules(RULES), room);
  const html = slot2(p._schedulePage());
  // rule 3 names presence only: no window track; rule 1 names the window: its track, with a hint
  const rule3 = html.slice(html.indexOf("If <b>Occupied</b>"));
  assert.doesNotMatch(rule3, /data-dim="window"/);
  assert.match(html, /data-dim="window" data-value="closed">Closed<\/button><\/div><span class="hint">no sensor in this room<\/span>/);
});

test("rules: moved up and down, never past the ends", async () => {
  const p = await sensed(withRules(RULES.map((x) => ({ ...x }))));
  const order = () => rulesOf(p).map((x) => JSON.stringify(x.when));
  const before = order();
  await p._schedOp({ op: "rule-move", k: "1", c: "0", by: "-1" });
  assert.deepEqual(order(), before);
  await p._schedOp({ op: "rule-move", k: "1", c: "2", by: "-1" });
  assert.deepEqual(order(), [before[0], before[2], before[1]]);
  await p._schedOp({ op: "rule-move", k: "1", c: "2", by: "1" });
  assert.equal(p._saved, 1);
  const html = slot2(p._schedulePage());
  assert.match(html, /aria-label="Move rule 1 up" disabled/);
  assert.match(html, /aria-label="Move rule 3 down" disabled/);
});

test("rules: never used, when an earlier rule covers it for that group", async () => {
  const rules = [
    { when: { window: "open" }, purifiers: null, humidifiers: OFF },
    { when: { window: "open", presence: "occupied" }, purifiers: FAST, humidifiers: { mode: "auto", target: 60 } },
  ];
  const p = await sensed(withRules(rules));
  const html = slot2(p._schedulePage());
  assert.match(html, /<span class="sc-warn">Never used for the humidifiers: rule 1 comes first<\/span>/);
  assert.equal((html.match(/sc-warn/g) || []).length, 1);
  // the other order: no warning
  const q = await sensed(withRules([rules[1], rules[0]]));
  assert.doesNotMatch(slot2(q._schedulePage()), /sc-warn/);
});

test("rules: Not set or Set for each group; edits change the rule only", async () => {
  const p = await sensed(withRules([{ ...RULES[2] }]));
  const rule = () => rulesOf(p)[0];
  let html = slot2(p._schedulePage());
  assert.match(html, /aria-pressed="true" data-action="sc" data-op="profile" data-k="1" data-c="0" data-group="purifiers" data-value="fast"/);
  assert.match(html, /Next rule, else the slot: <b>Auto · 45 %<\/b>/);
  await p._schedOp({ op: "rule-use", k: "1", c: "0", group: "humidifiers", value: "set" });
  assert.deepEqual(rule().humidifiers, { mode: "auto", target: 45 });
  await p._schedOp({ op: "target", k: "1", c: "0", by: "5" });
  assert.deepEqual(rule().humidifiers, { mode: "auto", target: 50 });
  await p._schedOp({ op: "mode", k: "1", c: "0", group: "purifiers", value: "manual" });
  await p._schedOp({ op: "level", k: "1", c: "0", group: "purifiers", value: "3" });
  assert.deepEqual(rule().purifiers, { mode: "manual", level: 3 });
  // the slot's own settings stay
  assert.deepEqual(p._sched.draft.days[0][1].humidifiers, { mode: "auto", target: 45 });
  assert.deepEqual(p._sched.draft.days[0][1].purifiers, { mode: "auto", profile: "normal" });
  await p._schedOp({ op: "rule-use", k: "1", c: "0", group: "purifiers", value: "default" });
  assert.equal(rule().purifiers, null);
  html = slot2(p._schedulePage());
  assert.match(html, /Next rule, else the slot: <b>Auto · Normal<\/b>/);
  await p._schedOp({ op: "rule-remove", k: "1", c: "0" });
  assert.deepEqual(rulesOf(p), []);
  assert.equal(p._saved, 6);
});

test("rules: saved and loaded with the slot, in order; old conditions are not", async () => {
  const p = await sensed(withRules(RULES));
  await p._saveSchedule();
  assert.deepEqual(p.calls.at(-1).schedule.days.mon[1].rules, RULES);
  assert.deepEqual(p.calls.at(-1).schedule.days.mon[0].rules, []);
  const old = { ...SCHEDULE, days: { ...SCHEDULE.days, mon: DAY.map((x) => ({ ...x, conditions: [{ when: { window: "open" } }] })) } };
  const q = await sensed(old);
  assert.deepEqual(q._sched.draft.days[0][1].rules, []);
});

test("rules on the strip: the room's window and presence, each group's rule", () => {
  const groupRules = (purifiers, humidifiers) => ({
    ...FOLLOWING,
    rules: 3,
    sensors: { window: "closed", presence: "occupied" },
    purifiers: { ...FOLLOWING.purifiers, rule: purifiers },
    humidifiers: { ...FOLLOWING.humidifiers, rule: humidifiers },
  });
  const card = (live) => {
    const p = panel({ ...SENSED, state: { ...SENSED.state, schedule: live } });
    return p._schedStatusCard(p._rooms.rooms[0], { strip: true });
  };
  let html = card(groupRules(3, null));
  assert.match(html, /<span class="sc-chip">Window closed<\/span><span class="sc-chip">Occupied<\/span><span>Purifiers: <b>rule 3<\/b> · Humidifiers: <b>the slot's settings<\/b><\/span>/);
  assert.match(html, /at 19:00 · rules follow window and presence/);
  html = card(groupRules(1, 1));
  assert.match(html, /<span>Purifiers and humidifiers: <b>rule 1<\/b><\/span>/);
  // no rules in the slot: no row
  const plain = panel();
  assert.doesNotMatch(plain._schedStatusCard(ROOM, { strip: true }), /sc-chip|rules follow/);
});

test("the schedule not saved: a message, the saved schedule again", async () => {
  const p = await loaded();
  const toasts = [];
  p._toast = (m) => toasts.push(m);
  p._hass.callWS = async (msg) => {
    if (msg.type === "room_climate/schedule/set") throw new Error("slots must cover the day");
    return { room_id: "r1", schedule: SCHEDULE, status: FOLLOWING };
  };
  await p._schedOp({ op: "remove", k: "0" });
  await p._saveSchedule();
  assert.deepEqual(toasts, ["Schedule not saved: slots must cover the day"]);
  assert.deepEqual(day(p), [[0, 360], [360, 1140], [1140, 1440]]);
});

test("the switch: schedule/enable for the room", async () => {
  const p = await loaded();
  const off = { ...SCHEDULE, enabled: false };
  p._hass.callWS = async (msg) => {
    p.calls.push(msg);
    return { room_id: "r1", schedule: off, status: { state: "off" } };
  };
  await p._schedOp({ op: "enable", room: "r1", value: "false" });
  assert.deepEqual(p.calls.at(-1), { type: "room_climate/schedule/enable", room_id: "r1", enabled: false });
  assert.equal(p._sched.draft.enabled, false);
  // the room's live state: still on until the rooms' update comes
  assert.doesNotMatch(p._schedulePage(), /class="sc-wbar off"/);
  p._rooms.rooms[0] = { ...ROOM, state: { ...ROOM.state, schedule: { state: "off" } } };
  assert.match(p._schedulePage(), /class="sc-wbar off"/);
});

test("pause and resume: the room's actions", async () => {
  const p = panel();
  const calls = [];
  p._hass.callService = async (...args) => calls.push(args);
  await p._schedOp({ op: "pause", room: "r1" });
  await p._schedOp({ op: "resume", room: "r1" });
  await p._schedOp({ op: "resume", room: "r1", group: "humidifiers" });
  await p._schedOp({ op: "resume", room: "r1", devices: "1" });
  assert.deepEqual(calls, [
    ["room_climate", "schedule_pause", { room: "r1", until_next_slot: true }],
    ["room_climate", "schedule_resume", { room: "r1" }],
    ["room_climate", "schedule_resume", { room: "r1", group: "humidifiers" }],
    ["room_climate", "schedule_resume", { room: "r1", devices: true }],
  ]);
});

test("the room's strip: off, with the switch and the link to the Schedule page", () => {
  const room = { ...ROOM, state: { ...ROOM.state, schedule: { state: "off" } } };
  const html = panel(room)._schedStatusCard(room, { strip: true });
  assert.match(html, /<span class="pill sc-badge"><i><\/i>Off<\/span>/);
  assert.match(html, /Schedule is off/);
  assert.match(html, /Purifiers and humidifiers stay as you set them/);
  assert.match(html, /role="switch" aria-checked="false"[^>]*data-op="enable" data-room="r1" data-value="true"/);
  assert.match(html, /data-path="\/room-climate\/rooms\/r1\/schedule"/);
  assert.doesNotMatch(html, /Pause|Resume/);
});

test("the room's strip: following, with pause", () => {
  const html = panel()._schedStatusCard(ROOM, { strip: true });
  assert.match(html, /Following/);
  assert.match(html, /role="switch" aria-checked="true"/);
  assert.match(html, /data-op="pause" data-room="r1"/);
});

test("the room's strip: a group set on the room, and devices set on the device", () => {
  const schedule = {
    ...FOLLOWING, state: "overridden",
    purifiers: { ...FOLLOWING.purifiers, setting: { mode: "manual", level: 3 }, overridden: true,
      override_until: "2026-12-21T19:00:00+01:00" },
  };
  const room = {
    ...ROOM,
    state: { ...ROOM.state, schedule,
      humidity: { units: [{ entity_id: "humidifier.office", paused_until: "2026-12-21T10:25:00+01:00" }] } },
  };
  const html = panel(room)._schedStatusCard(room, { strip: true });
  assert.match(html, /<span class="pill sc-badge ovr"><i><\/i>Set on room<\/span>/);
  assert.match(html, /Purifiers Manual · 3 · Humidifiers Auto · 45 %/);
  assert.match(html, /<b>Purifiers<\/b> set on the room · back to the schedule at 19:00/);
  assert.match(html, /data-op="resume" data-room="r1" data-group="purifiers">End now/);
  assert.match(html, /<b>1 device<\/b> set on the device: Office humidifier/);
  assert.match(html, />Resume schedule</);
  assert.match(html, /data-devices="1"[^>]*>Resume all</);
});

test("the room's strip: paused, a time on another day with its day", () => {
  const room = {
    ...ROOM,
    state: { ...ROOM.state, schedule: { state: "paused", paused_until: "2026-12-22T06:00:00+01:00" } },
  };
  const html = panel(room)._schedStatusCard(room, { strip: true });
  assert.match(html, /<span class="pill sc-badge"><i><\/i>Paused<\/span>/);
  assert.match(html, /Paused until Tue 06:00/);
  assert.match(html, />Resume schedule</);
});

test("the room's page: the schedule strip above the history", () => {
  const p = panel();
  p._view = "roomdetail";
  p._detailRoom = () => ROOM;
  p._history = { name: "x" };
  p._fold = {};
  const html = p._roomDetail();
  assert.match(html, /<section class="card sc-strip" aria-label="Schedule"/);
  const strip = html.indexOf("sc-strip");
  const devices = html.indexOf(">Devices<"); // no history without sensors: the devices come after it
  assert.ok(devices > 0 && strip < devices, `strip ${strip}, devices ${devices}`);
});

test("the route: /rooms/<id>/schedule, the schedule loaded", async () => {
  const p = panel();
  p._schedId = null;
  p._view = "rooms";
  p._syncPage = () => {};
  p._loadMappings = () => {};
  const calls = [];
  p._hass.callWS = async (msg) => {
    calls.push(msg);
    return { room_id: "r1", schedule: SCHEDULE, status: FOLLOWING };
  };
  p.route = { prefix: "/room-climate", path: "/rooms/r1/schedule" };
  assert.equal(p._view, "schedule");
  assert.equal(p._schedId, "r1");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls, [{ type: "room_climate/schedule/get", room_id: "r1" }]);
  assert.ok(p._sched.draft);
  p.route = { prefix: "/room-climate", path: "/rooms/r1" };
  assert.equal(p._view, "roomdetail");
  assert.equal(p._sched, null);
});

test("turning on takes a moment: a spinner, the switch as asked and the buttons wait", async () => {
  const room = { ...ROOM, state: { ...ROOM.state, schedule: { state: "off" } } };
  const p = panel(room);
  let answer;
  p._hass.callWS = (msg) =>
    new Promise((resolve) => {
      answer = () => resolve({ room_id: "r1", schedule: { ...SCHEDULE, enabled: msg.enabled }, status: FOLLOWING });
    });
  const done = p._schedOp({ op: "enable", room: "r1", value: "true" });
  let html = p._schedStatusCard(room, { strip: true });
  assert.match(html, /<span class="sc-busy" role="status"><span class="spinner"><\/span>Turning on…<\/span>/);
  assert.match(html, /role="switch" aria-checked="true" aria-label="Schedule" disabled/);
  // a second click while it runs: nothing
  await p._schedOp({ op: "enable", room: "r1", value: "false" });
  answer();
  await done;
  html = p._schedStatusCard(room, { strip: true });
  assert.doesNotMatch(html, /sc-busy/);
  assert.doesNotMatch(html, /disabled/);
});

test("pause takes a moment: its buttons wait", async () => {
  const p = panel();
  let answer;
  p._hass.callService = () => new Promise((resolve) => { answer = resolve; });
  const done = p._schedOp({ op: "pause", room: "r1" });
  const html = p._schedStatusCard(ROOM, { strip: true });
  assert.match(html, /Pausing…/);
  assert.match(html, /<button disabled class="btn icon-text" data-action="sc" data-op="pause"/);
  answer();
  await done;
  assert.doesNotMatch(p._schedStatusCard(ROOM, { strip: true }), /Pausing…/);
});
