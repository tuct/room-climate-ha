// Room Climate sidebar panel: the rooms, and every purifier and humidifier with
// its page. Plain web component, no build step; data comes from the
// integration's WebSocket commands (room_climate/*), admins only. Moved from
// Levoit ESPHome's panel, which keeps Add device and the firmware updates.

// The version this code was loaded as (panel.py adds ?v=<version>). A browser
// defines the page element once per session, so after an update the old code
// keeps running until the page is reloaded; the page then says so.
const LOADED_VERSION = (/[?&]v=([^&#]+)/.exec(import.meta.url) || [])[1] || null;
// a version as people read it: without the build's hash (0.3.0-1a2b3c4d5e)
const versionOf = (v) => String(v).replace(/-[0-9a-f]{10}$/, "");
// the page runs an older build: the versions, without their hash
const updatedText = (now, loaded) => {
  const base = versionOf;
  return base(now) === base(loaded)
    ? `Room Climate was updated; this page still runs the earlier build of ${base(loaded)}.`
    : `Room Climate was updated to ${base(now)}; this page still runs ${base(loaded)}.`;
};


const ICONS = {
  // mdi:arrow-up, mdi:arrow-down: a value changing fast
  arrowUp: "M13,20H11V8L5.5,13.5L4.08,12.08L12,4.16L19.92,12.08L18.5,13.5L13,8V20Z",
  arrowDown: "M11,4H13V16L18.5,10.5L19.92,11.92L12,19.84L4.08,11.92L5.5,10.5L11,16V4Z",
  list: "M5,9.5L7.5,14H2.5L5,9.5M3,4H7V8H3V4M5,20A2,2 0 0,0 7,18A2,2 0 0,0 5,16A2,2 0 0,0 3,18A2,2 0 0,0 5,20M9,5V7H21V5H9M9,19H21V17H9V19M9,14H21V12H9V14Z",
  menu: "M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z",
  // mdi:information-outline
  info: "M11,9H13V7H11M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M11,17H13V11H11V17Z",
  refresh:
    "M17.65,6.35C16.2,4.9 14.21,4 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20C15.73,20 18.84,17.45 19.73,14H17.65C16.83,16.33 14.61,18 12,18A6,6 0 0,1 6,12A6,6 0 0,1 12,6C13.66,6 15.14,6.69 16.22,7.78L13,11H20V4L17.65,6.35Z",
  plus: "M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z",
  copy: "M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z",
  purifier:
    "M16,2H8A2,2 0 0,0 6,4V20A2,2 0 0,0 8,22H16A2,2 0 0,0 18,20V4A2,2 0 0,0 16,2M12,4A2,2 0 0,1 14,6A2,2 0 0,1 12,8A2,2 0 0,1 10,6A2,2 0 0,1 12,4M16,20H8V18H16V20M16,16H8V14H16V16M16,12H8V10H16V12Z",
  back: "M20,11V13H8L13.5,18.5L12.08,19.92L4.16,12L12.08,4.08L13.5,5.5L8,11H20Z",
  power:
    "M16.56,5.44L15.11,6.89C16.84,7.94 18,9.83 18,12A6,6 0 0,1 12,18A6,6 0 0,1 6,12C6,9.83 7.16,7.94 8.88,6.88L7.44,5.44C5.36,6.88 4,9.28 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12C20,9.28 18.64,6.88 16.56,5.44M13,3H11V13H13",
  open: "M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z",
  chevron: "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z",
  download: "M5,20H19V18H5M19,9H15V3H9V9H5L12,16L19,9Z",
  home: "M10,20V14H14V20H19V12H22L12,3L2,12H5V20H10Z",
  thermometer: "M15,13V5A3,3 0 0,0 9,5V13A5,5 0 1,0 15,13M12,4A1,1 0 0,1 13,5V8H11V5A1,1 0 0,1 12,4Z",
  water: "M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z",
  group:
    "M20,16V4H8V16H20M22,16A2,2 0 0,1 20,18H8C6.89,18 6,17.1 6,16V4C6,2.89 6.89,2 8,2H20A2,2 0 0,1 22,4V16M16,20V22H4A2,2 0 0,1 2,20V7H4V20H16Z",
  close:
    "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z",
  check: "M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z",
  // mdi:pause, mdi:calendar: the schedule
  pause: "M14,19H18V5H14M6,19H10V5H6V19Z",
  calendar: "M19,19H5V8H19M16,1V3H8V1H6V3H5C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3H18V1M17,12H12V17H17V12Z",
  play: "M8,5.14V19.14L19,12.14L8,5.14Z",
  pencil:
    "M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z",
  delete: "M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z",
  fan: "M12,11A1,1 0 0,0 11,12A1,1 0 0,0 12,13A1,1 0 0,0 13,12A1,1 0 0,0 12,11M12.5,2C17,2 17.11,5.57 14.75,6.75C13.76,7.24 13.32,8.29 13.13,9.22C13.61,9.42 14.03,9.73 14.35,10.13C18.05,8.13 22.03,8.92 22.03,12.5C22.03,17 18.46,17.1 17.28,14.73C16.78,13.74 15.72,13.3 14.79,13.11C14.59,13.59 14.28,14 13.88,14.34C15.87,18.03 15.08,22 11.5,22C7,22 6.91,18.42 9.27,17.24C10.25,16.75 10.69,15.71 10.89,14.79C10.4,14.59 9.97,14.27 9.65,13.87C5.96,15.85 2,15.07 2,11.5C2,7 5.56,6.89 6.74,9.26C7.24,10.25 8.29,10.68 9.22,10.87C9.41,10.39 9.73,9.97 10.14,9.65C8.15,5.96 8.94,2 12.5,2Z",
  memory:
    "M15,9H9V15H15M13,13H11V11H13M21,11V9H19V7A2,2 0 0,0 17,5H15V3H13V5H11V3H9V5H7A2,2 0 0,0 5,7V9H3V11H5V13H3V15H5V17A2,2 0 0,0 7,19H9V21H11V19H13V21H15V19H17A2,2 0 0,0 19,17V15H21V13H19V11M17,17H7V7H17Z",
  filter: "M14,12V19.88C14.04,20.18 13.94,20.5 13.71,20.71C13.32,21.1 12.69,21.1 12.3,20.71L10.29,18.7C10.06,18.47 9.96,18.16 10,17.87V12H9.97L4.21,4.62C3.87,4.19 3.95,3.56 4.38,3.22C4.57,3.08 4.78,3 5,3H19C19.22,3 19.43,3.08 19.62,3.22C20.05,3.56 20.13,4.19 19.79,4.62L14.03,12H14Z",
};

// Small outline drawings per purifier family for the overview (48 x 48, drawn
// in the theme's colours; no product photos). Stroke-only shapes plus a wash.
const DEVICE_SHAPES = {
  // Core 200S-600S: a round column with a top grille
  core: `<rect x="14" y="7" width="20" height="35" rx="8"/><path d="M18 12.5h12M18 16h12M18 19.5h12"/><circle cx="24" cy="31" r="2.2"/>`,
  // Eleva 300X: a squat round body with rings on top
  eleva: `<path d="M11 19v17c0 3.3 5.8 6 13 6s13-2.7 13-6V19"/><ellipse cx="24" cy="19" rx="13" ry="5"/><ellipse cx="24" cy="19" rx="7" ry="2.6"/>`,
  // Vital, Everest Air: a rectangular tower
  tower: `<rect x="13" y="6" width="22" height="37" rx="4"/><path d="M17 11h14M17 14.5h14"/><rect x="18" y="22" width="12" height="14" rx="2"/>`,
  // Sprout: a bell with a base
  sprout: `<path d="M15 39c0-13 3.5-26 9-26s9 13 9 26z"/><path d="M12 42h24"/><circle cx="24" cy="10" r="2"/>`,
  // Humidifiers (Superior 6000S, LV600S, OasisMist 450S, Classic 300S): a block with a drop on top
  humidifier: `<rect x="12" y="15" width="24" height="28" rx="7"/><path d="M24 4.5c3.2 4 4.4 6.4 4.4 8.2a4.4 4.4 0 0 1-8.8 0c0-1.8 1.2-4.2 4.4-8.2z"/><path d="M17 33h14"/>`,
  // Philips: a rounded block with a fan
  philips: `<rect x="11" y="9" width="26" height="34" rx="10"/><circle cx="24" cy="19" r="5"/><path d="M18 34h12"/>`,
  // a thermostat (a radiator valve, a room thermostat): a round dial on a stem
  thermostat: `<circle cx="24" cy="19" r="12"/><circle cx="24" cy="19" r="5"/><path d="M24 7v4M20 31v11h8V31"/>`,
  // an A/C unit: a wall unit with a vent
  ac: `<rect x="5" y="13" width="38" height="17" rx="4"/><path d="M10 25h28M14 35l-2 5M24 35v5M34 35l2 5"/>`,
};
// our shipped profiles (profiles/), by source: the name the page shows
const PROFILE_NAMES = { levoit_vesync: "VeSync", xiaomi: "Xiaomi", bosch_shc: "Bosch", climate: "Climate" };
const profileName = (source) => PROFILE_NAMES[source] || source;
// the Mappings tab: each shipped profile's title and what it maps
const PROFILE_INFO = {
  levoit_esphome: ["Levoit ESPHome", "Levoit units running the tuct/levoit ESPHome component. Always on."],
  levoit_vesync: ["Levoit on VeSync", "Levoit purifiers and humidifiers through Home Assistant's VeSync integration (the cloud)."],
  xiaomi: ["Xiaomi", "Xiaomi, Mi and Smartmi purifiers, Air Fresh units and humidifiers on Xiaomi Home (miio)."],
  bosch_shc: ["Bosch Smart Home", "Bosch Smart Home rooms, each as its room's thermostat."],
  climate: ["Thermostats and A/C", "Any other climate entity: radiator valves, Versatile and Better Thermostat, A/C units."],
};
const profileTitle = (source) => (source === "mapped" ? "By hand" : PROFILE_INFO[source]?.[0] || source);
const MAP_FILTERS = [
  ["all", "All"],
  ["profile", "By profile"],
  ["hand", "By hand"],
  ["attention", "Needs attention"],
];
// where a profile's devices install firmware an integration cannot install
const PROFILE_APPS = { levoit_vesync: "the VeSync app", xiaomi: "the Mi Home app", bosch_shc: "the Bosch Smart Home app" };
// the device options (contract.OPTIONS) as the mapping editor names them
const OPTION_LABELS = {
  top_speed_turbo: "Top speed is Turbo",
  timer_needs_power: "Timer needs power",
  type: "Type",
  room_level: "Controls the whole room",
  target_step: "Target step",
};
// a choice's words in the mapping editor (null: the entity's own)
const OPTION_VALUE_LABELS = { heating: "Heating", ac: "A/C unit" };
const optionValueLabel = (key, value) =>
  value == null ? (key === "target_step" ? "Its own" : "—") : OPTION_VALUE_LABELS[value] || String(value);
// the kinds of devices, as the page names them
const KIND_NAMES = { purifier: "Purifier", humidifier: "Humidifier", thermostat: "Thermostat" };
const kindName = (kind) => KIND_NAMES[kind] || KIND_NAMES.purifier;
const kindTile = (kind) => (kind === "humidifier" ? "humidifier" : kind === "thermostat" ? "thermostat" : null);
// UpdateEntityFeature.INSTALL
const UPDATE_INSTALL = 1;
const byProfile = (source) => !!source && source !== "levoit_esphome" && source !== "mapped";
const deviceShape = (model) => {
  const m = model || "";
  if (m.startsWith("CORE")) return "core";
  if (m === "ELEVA300X") return "eleva";
  if (m.startsWith("VITAL") || m === "EVERESTAIR") return "tower";
  if (m === "SPROUT") return "sprout";
  // "humidifier": a humidifier of no model of ours (mapped)
  if (["SUPERIOR6000S", "LV600S", "OASISMIST450S", "CLASSIC300S", "NEOCLASSIC650S", "humidifier"].includes(m))
    return "humidifier";
  if (m.startsWith("AC0")) return "philips";
  // a thermostat (no model of ours): by its type
  if (m === "thermostat" || m === "ac") return m;
  return "core";
};
// Purifiers, humidifiers and thermostats apart, purifiers first: [heading,
// items] per kind that has any, by the devices' `kind`
const byKind = (items) =>
  [
    ["Air purifiers", items.filter((x) => x.kind !== "humidifier" && x.kind !== "thermostat")],
    ["Humidifiers", items.filter((x) => x.kind === "humidifier")],
    ["Thermostats", items.filter((x) => x.kind === "thermostat")],
  ].filter(([, list]) => list.length);
// a climate entity's modes and what it is doing, in words
const HVAC_MODES = { off: "Off", heat: "Heat", cool: "Cool", heat_cool: "Heat and cool", auto: "Auto", dry: "Dry", fan_only: "Fan only" };
const HVAC_ACTIONS = {
  off: "Off",
  heating: "Heating",
  preheating: "Preheating",
  cooling: "Cooling",
  drying: "Drying",
  fan: "Fan",
  idle: "Idle",
  defrosting: "Defrosting",
};
const hvacMode = (mode) => (mode == null ? "" : HVAC_MODES[mode] || String(mode));
const hvacAction = (action) => (action == null ? "" : HVAC_ACTIONS[action] || String(action));
// a series' swatch, in the legend and the hover: its colour, a line solid or
// dashed as drawn, a strip for a band
const swatchClass = (s) =>
  s.band
    ? `sw band${s.heat ? " heat" : ""}${s.binary ? ` b-${s.binary}` : ""}${s.scale === "epa" ? " epa" : ""}`
    : `sw c-${s.color}${s.axis === "right" || s.dashed === true ? " line" : ""}${
        (s.dashed ?? s.axis === "right") ? " dashed" : " solid"
      }`;
// the room chart's heating strip: what the main thermostat did
const HEAT_BANDS = ["heating", "preheating", "idle", "cooling", "off"];
// a climate entity's attribute over time, from its state history: held from
// one change to the next and read at every step, as the statistics are; nothing
// while it is unavailable (a gap), its hvac action "off" while it is off
const attrHistory = (rows, attr, start, end, step) => {
  const changes = (rows || [])
    .map((row) => {
      // the compressed rows: seconds in lu; else an ISO time
      const at = row.lu != null ? row.lu * 1000 : Date.parse(row.last_updated);
      const state = row.s ?? row.state;
      const a = row.a ?? row.attributes ?? {};
      let v = a[attr];
      if (state === "unavailable" || state === "unknown") v = null;
      else if (attr === "hvac_action" && state === "off") v = "off";
      return [at, v ?? null];
    })
    .filter(([t]) => Number.isFinite(t))
    .sort((x, y) => x[0] - y[0]);
  const points = [];
  let i = -1;
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) {
    while (i + 1 < changes.length && changes[i + 1][0] <= t) i++;
    const v = i >= 0 ? changes[i][1] : null;
    if (v != null && v !== "") points.push([t, v]);
  }
  return points;
};
// a binary sensor's state over time, from its history: "on" for a step with
// any time on in it (a door opened for a minute still shows), else "off";
// nothing while it is unavailable
const binaryHistory = (rows, start, end, step) => {
  const changes = (rows || [])
    .map((row) => {
      const at = row.lu != null ? row.lu * 1000 : Date.parse(row.last_updated ?? row.last_changed);
      const state = row.s ?? row.state;
      return [at, state === "on" || state === "off" ? state : null];
    })
    .filter(([at]) => Number.isFinite(at))
    .sort((x, y) => x[0] - y[0]);
  const points = [];
  let i = -1;
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) {
    while (i + 1 < changes.length && changes[i + 1][0] <= t) i++;
    let v = i >= 0 ? changes[i][1] : null;
    for (let j = i + 1; j < changes.length && changes[j][0] < t + step; j++)
      if (changes[j][1] === "on") v = "on";
      else v ??= changes[j][1];
    if (v != null) points.push([t, v]);
  }
  return points;
};
// the room chart's strips under the temperature: the heating, and when a
// window or door was open and someone was there (the room's binary sensors)
const ROOM_STRIPS = [
  { key: "window", title: "Windows", words: ["Closed", "Open"] },
  { key: "door", title: "Doors", words: ["Closed", "Open"] },
  { key: "presence", title: "Presence", words: ["Empty", "Occupied"] },
];
// a strip's sign in the axis column: which one it is
const STRIP_ICONS = {
  heat: "M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z",
  window: "M6 3h12v17H6zM12 3v17M6 11.5h12M4 20.5h16",
  door: "M6 21V3.5h12V21M3.5 21h17M14.5 12.5h.01",
  presence: "M3 10.5 12 3l9 7.5M5 9v12h14V9M12 13.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.5 21v-1a3.5 3.5 0 0 1 7 0v1",
};
// a thermostat's drawing: an A/C unit or a valve
const thermoShape = (d) => (d?.options?.type === "ac" || d?.type === "ac" ? "ac" : "thermostat");
// whether a climate entity reports what was sent
const acConfirmed = (st, field, value) => {
  const a = st.attributes || {};
  if (field === "power") return (st.state !== "off") === value;
  if (field === "mode") return st.state === value;
  const actual = Number(a[{ target: "temperature", low: "target_temp_low", high: "target_temp_high" }[field]]);
  return Number.isFinite(actual) && Math.abs(actual - value) < 1e-6;
};
// a room's heating (sensor.<room>_heating), in words
const HEAT_WORDS = { heating: "Heating", cooling: "Cooling", idle: "Idle", off: "Off" };
const lowerFirst = (text) => (text ? text[0].toLowerCase() + text.slice(1) : "");
// an A/C's write may go through a cloud: shown as sending until the entity
// reports it, "not confirmed" after this long; a target is sent once the
// clicks stop
const AC_CONFIRM_MS = 2 * 60e3;
const AC_TARGET_DELAY_MS = 700;
// the modes in which an A/C has no target to set
const AC_NO_TARGET = ["off", "dry", "fan_only"];
// a room's main thermostat: its target from 17 to 26 °C (within its own limits)
const THERMO_TARGET_C = [17, 26];
const deviceImage = (model) =>
  `<svg class="dev-img" viewBox="0 0 48 48" aria-hidden="true">${DEVICE_SHAPES[deviceShape(model)]}</svg>`;
// The product photo of tuct/levoit over the drawing: the drawing shows while
// the photo loads, when GitHub cannot be reached, and for a model without one.
// size: "" (the place's own), sm, md, lg or xl
const deviceTile = (model, photoUrl, size = "") =>
  `<span class="dev-tile${photoUrl ? " photo" : ""}${size ? ` ${size}` : ""}">${deviceImage(model)}${
    photoUrl ? `<img src="${esc(photoUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""
  }</span>`;

// "2h 30 min", "45 min", "1h 5 min 10 s" -> seconds; anything else -> 0
const parseDuration = (text) => {
  if (!text) return 0;
  const part = (re) => {
    const m = re.exec(text);
    return m ? Number(m[1]) : 0;
  };
  return part(/(\d+)\s*h/) * 3600 + part(/(\d+)\s*min/) * 60 + part(/(\d+)\s*s\b/);
};

// minutes left on a timer: its text sensor ("1 h 30 min"), or a numeric duration sensor
const timerLeftMinutes = (st) => {
  if (!st) return 0;
  const unit = st.attributes?.unit_of_measurement;
  const value = parseFloat(st.state);
  if (unit === "h") return Number.isFinite(value) ? value * 60 : 0;
  if (unit === "min") return Number.isFinite(value) ? value : 0;
  if (unit === "s") return Number.isFinite(value) ? value / 60 : 0;
  return parseDuration(st.state) / 60;
};

const formatMinutes = (minutes) => {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
};

const formatNumber = (value) =>
  Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);

// Device and group page history: Home Assistant's statistics (the sensors
// have a state_class), 5-minute means up to a day, hourly means beyond.
// tick: the time axis, every so many hours (a time) or days at midnight
// (7 days: on Mondays, as a date)
const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;
const HISTORY_RANGES = {
  half: { label: "12 h", ms: 12 * HOUR_MS, period: "5minute", step: 5 * 60e3, tick: 2 * HOUR_MS },
  day: { label: "24 h", ms: DAY_MS, period: "5minute", step: 5 * 60e3, tick: 6 * HOUR_MS },
  week: { label: "7 days", ms: 7 * DAY_MS, period: "hour", step: HOUR_MS, tick: DAY_MS },
  month: { label: "30 days", ms: 30 * DAY_MS, period: "hour", step: HOUR_MS, tick: 7 * DAY_MS },
};
const HISTORY_REFRESH_MS = 5 * 60e3;
// one small chart each, on a shared time axis: different units, never one axis.
// The air quality (0-4) is drawn as a coloured band under them.
// One chart, as in the design: PM2.5 as an area on the left axis, CADR as a
// dashed line on the right axis, and the air quality level as a band below.
// The Eleva's 0-500 index is shown with the band (its level when the model has
// no 1-4 level sensor; the level 1-4 is air quality 0-3) and in the tooltip.
const HISTORY_SERIES = [
  { key: "sensor.pm25", title: "PM2.5", color: "pm", axis: "left", area: true },
  { key: "sensor.current_cadr", title: "CADR", color: "cadr", axis: "right" },
  // humidifiers
  { key: "sensor.humidity", title: "Humidity", color: "pm", axis: "left", area: true },
];
// a thermostat's page: its temperature and target sensors (a climate entity's
// attributes have no history here), its humidity on the right
const THERMO_HISTORY_SERIES = [
  { key: "sensor.current_temperature", title: "Temperature", color: "pm", axis: "left", area: true },
  { key: "sensor.target_temperature", title: "Target", color: "cadr", axis: "left" },
  { key: "sensor.humidity", title: "Humidity", color: "hum", axis: "right" },
];
// a room's page, two charts (keys of the room's entities). Air quality: its
// combined PM values on the left axis, its CO2 (or, without one, its total
// CADR) on the right, its VOC index on a scale of its own, and its air
// quality as the band. Temperature and humidity: the temperature on the left,
// the humidity on the right, with the humidifiers' target in Auto
// the room's temperature chart: always 15 to 30 °C, its humidity 30 to 80 %
// (each wider for readings beyond)
const TEMP_CHART_C = [15, 30];
const HUM_CHART = [30, 80];
const ROOM_AIR_SERIES = [
  { key: "pm1", title: "PM1", color: "pm1", axis: "left" },
  { key: "pm25", title: "PM2.5", color: "pm", axis: "left", area: true },
  { key: "pm10", title: "PM10", color: "pm10", axis: "left" },
  { key: "voc", title: "VOC", color: "voc", axis: "voc" },
  { key: "co2", title: "CO₂", color: "co2", axis: "right", dashed: false },
  { key: "cadr", title: "CADR", color: "cadr", axis: "right" },
];
const ROOM_CLIMATE_SERIES = [
  { key: "temperature", title: "Temperature", color: "temp", axis: "left", span: 6, range: TEMP_CHART_C },
  { key: "humidity", title: "Humidity", color: "hum", axis: "right", area: true, dashed: false, span: 30, range: HUM_CHART },
];
const HISTORY_GROUPS = [
  ["air", "Air quality"],
  ["climate", "Temperature and humidity"],
];

// a level 0 (very good) to 4 in five words: CO2's bands and the like. The
// room's air quality, 0-3, takes its AQI source's words (AQI_SCALES); the
// room's level, 1-4, is what its purifiers do about it
const AIR_WORDS = ["Very good", "Good", "Moderate", "Bad", "Hazardous"];
const AIR_QUALITIES = [0, 1, 2, 3];
const airWord = (q) => (q == null ? "" : AIR_WORDS[q] || "");
// a purifier's own AQI level, 1 (very good) to 4 (poor), is air quality 0-3
const aqiLevel = (value) => {
  const v = Math.round(Number(value));
  return v >= 1 && v <= 4 ? v - 1 : null;
};
// the Eleva's 0-500 index, in the same four steps (for the dot without a level)
const aqiIndexLevel = (value) => {
  const v = Number(value);
  if (!Number.isFinite(v)) return null;
  return v <= 50 ? 0 : v <= 100 ? 1 : v <= 150 ? 2 : 3;
};
// a purifier's own AQI (its level 1-4, or the Eleva's index) in four words,
// never a number
// an AQI index level (0-3) in the air quality's colours: Poor is the deepest red
const indexQ = (level) => (level >= 3 ? 4 : level);
const INDEX_WORDS = ["Very good", "Good", "Moderate", "Poor"];
const indexWord = (q) => (q == null ? "" : INDEX_WORDS[q] || "");
// an AQI index sensor's level, 0-3: a level 1-4, else a 0-500 index
const indexLevelOf = (value) => {
  const v = Number(value);
  if (!Number.isFinite(v)) return null;
  return Number.isInteger(v) && v >= 1 && v <= 4 ? v - 1 : aqiIndexLevel(v);
};
// plot geometry in viewBox units; the plot stretches to the card's width
// (preserveAspectRatio none), so all text is HTML beside and under it
// Rooms: a new room's settings (as the backend's defaults)
const AIR_TYPES = ["pm1", "pm25", "pm10", "aqi"];
// always in this order: the climate (temperature, humidity, pressure), then
// the air quality (PM, the AQI index, VOC, CO2)
const SENSOR_TYPES = ["temperature", "humidity", "pressure", "pm25", "pm1", "pm10", "aqi", "voc", "co2"];
// on/off sensors: shown only (nothing acts on them yet), never combined
const BINARY_TYPES = ["window", "door", "presence"];
// windows and doors: any contact can be added as either
const CONTACT_TYPES = ["window", "door"];
const ROOM_SENSOR_TYPES = [...SENSOR_TYPES, ...BINARY_TYPES];
// the PM types have thresholds (where moderate, unhealthy for sensitive groups
// and unhealthy air start); a purifier's AQI level is its air quality
const THRESHOLD_TYPES = ["pm1", "pm25", "pm10"];
const ROOM_DEFAULTS = {
  name: "",
  area_id: null,
  enabled: true,
  purifiers: [],
  sensors: [],
  removed_sensors: [],
  combine: Object.fromEntries(SENSOR_TYPES.map((t) => [t, AIR_TYPES.includes(t) ? "max" : "avg"])),
  thresholds: { pm1: [12, 35, 55], pm25: [12, 35, 55], pm10: [55, 155, 255] },
  levels_from: "thresholds",
  aqi_from: "calculated",
  rise: { enabled: true, pm25: 20, window_min: 5 },
  hold_min: 2,
  turn_on: true,
  respect_manual: true,
  manual_pause_min: 30,
  aq_mode: "normal",
  member_speeds: {},
  humidifiers: [],
  hum_enabled: true,
  hum_mode: "auto",
  hum_target: 50,
  hum_steps: [3, 6, 10],
  mist_ranges: {},
  warm_levels: {},
  hum_hold_min: 2,
  hum_turn_on: true,
  hum_respect_manual: true,
  hum_manual_pause_min: 30,
  presence_hold_min: 1,
  window_detect: { enabled: false, temperature: false, co2: false },
  thermostat: null,
  ac_units: [],
};
const ROOM_VIEWS = new Set(["rooms", "room", "roomdetail", "schedule"]);
// the room's level: what its purifiers do, 1 (lowest) to 4 (the profile's top)
const ROOM_LEVELS = [1, 2, 3, 4];
const MAX_LEVEL = 4;
// the parts that scroll on their own, kept where they were across a render
const SCROLLERS = ".sp-list, .menu, .log pre, .tbl-scroll";
// how long such a part is still before the page renders again
const SCROLL_SETTLE_MS = 400;
// humidity levels: how far below the target
const HUM_LEVELS = [1, 2, 3, 4];
const SENSOR_TYPE_INFO = {
  pm1: { label: "PM1", unit: "µg/m³" },
  pm25: { label: "PM2.5", unit: "µg/m³" },
  pm10: { label: "PM10", unit: "µg/m³" },
  aqi: { label: "AQI index", unit: "Levoit 1–4" },
  temperature: { label: "Temperature", unit: "°C" },
  humidity: { label: "Humidity", unit: "%" },
  pressure: { label: "Pressure", unit: "hPa" },
  co2: { label: "CO₂", unit: "ppm" },
  voc: { label: "VOC", unit: "index" },
  window: { label: "Windows", unit: "open or closed" },
  door: { label: "Doors", unit: "open or closed" },
  presence: { label: "Presence", unit: "occupied or empty" },
};
// a sensor type's tile on the room page: its colour and icon (a path, 24 x 24)
const PM_ICON = "M7 8h.01M12 6h.01M17 9h.01M9.5 12.5h.01M14.5 13.5h.01M7 17h.01M12 18h.01M17 17h.01";
const SENSOR_LOOK = {
  pm1: { color: "var(--lv-pm1)", icon: PM_ICON, width: 3.5 },
  pm25: { color: "var(--lv-accent-text)", icon: PM_ICON, width: 3.5 },
  pm10: { color: "var(--lv-pm10)", icon: PM_ICON, width: 3.5 },
  aqi: { color: "var(--lv-accent-text)", icon: "M4.5 17a8.5 8.5 0 1 1 15 0M12 13l4-4" },
  temperature: { color: "var(--lv-temp)", icon: "M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z" },
  humidity: { color: "var(--lv-hum)", icon: "M12 3.5c3 3.6 5.5 6.6 5.5 10a5.5 5.5 0 0 1-11 0c0-3.4 2.5-6.4 5.5-10z" },
  pressure: { color: "var(--secondary-text-color)", icon: "M4.5 17a8.5 8.5 0 1 1 15 0M12 13l4-4" },
  co2: { color: "var(--lv-co2)", icon: "M7 18a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 9a4.5 4.5 0 0 1 0 9z" },
  voc: { color: "var(--lv-voc)", icon: "M4 9c2-2 4-2 6 0s4 2 6 0 3-1.5 4-1.5M4 15c2-2 4-2 6 0s4 2 6 0 3-1.5 4-1.5" },
  window: { color: "var(--secondary-text-color)", icon: "M6 3h12v17H6zM12 3v17M6 11.5h12M4 20.5h16" },
  door: { color: "var(--secondary-text-color)", icon: "M6 21V3.5h12V21M3.5 21h17M14.5 12.5h.01" },
  // someone in the room: a person in a house
  presence: { color: "var(--secondary-text-color)", icon: "M3 10.5 12 3l9 7.5M5 9v12h14V9M12 13.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.5 21v-1a3.5 3.5 0 0 1 7 0v1" },
  // the devices' own readings
  cadr: { color: "var(--lv-accent-text)", icon: "M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7" },
  filter: { color: "var(--secondary-text-color)", icon: "M3 5h18l-7 8v6l-4 2v-8z" },
  tank: { color: "var(--lv-hum)", icon: "M6 4h12v16H6zM6 13h12" },
  target: { color: "var(--lv-hum)", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01" },
  mist: { color: "var(--lv-hum)", icon: "M12 3.5c3 3.6 5.5 6.6 5.5 10a5.5 5.5 0 0 1-11 0c0-3.4 2.5-6.4 5.5-10z" },
  valve: { color: "var(--lv-temp)", icon: "M4.5 17a8.5 8.5 0 1 1 15 0M12 13l4-4" },
};
// a sensor type's icon in its colour
const sensorIcon = (type) => {
  const look = SENSOR_LOOK[type] || SENSOR_LOOK.pm25;
  return `<span class="st-ico" style="--c: ${look.color}"><svg viewBox="0 0 24 24" aria-hidden="true"${
    look.width ? ` style="stroke-width: ${look.width}"` : ""
  }><path d="${look.icon}"></path></svg></span>`;
};
// the device classes of sensors a room can use (as rooms.DEVICE_CLASS_TYPES)
const DEVICE_CLASS_TYPES = {
  pm1: "pm1",
  pm25: "pm25",
  pm10: "pm10",
  temperature: "temperature",
  humidity: "humidity",
  atmospheric_pressure: "pressure",
  pressure: "pressure",
  carbon_dioxide: "co2",
  volatile_organic_compounds: "voc",
  volatile_organic_compounds_parts: "voc",
};
// the device classes of binary sensors a room can use (as rooms.BINARY_CLASS_TYPES):
// a window is a window; a door or any other opening is offered as a door,
// and can be added as a window
const BINARY_CLASS_TYPES = {
  window: "window",
  door: "door",
  opening: "door",
  garage_door: "door",
  occupancy: "presence",
  presence: "presence",
  motion: "presence",
};
// A VOC index has no device class of its own: none (a Levoit purifier's
// TVOC) or "aqi" (Sensirion's). It is VOC by its name, unless that says it
// is a level or an air quality made from it (as rooms_logic.voc_by_name).
const VOC_WORD = /(?:^|[^a-z0-9])t?voc(?:[^a-z0-9]|$)/;
const NOT_VOC_WORD = /(?:^|[^a-z0-9])(?:level|quality|aqi)(?:[^a-z0-9]|$)/;
const vocByName = (st) => {
  const dc = st.attributes.device_class;
  if (dc && dc !== "aqi") return false;
  if (st.attributes.state_class !== "measurement") return false;
  const text = `${st.entity_id} ${st.attributes.friendly_name || ""}`.toLowerCase();
  return VOC_WORD.test(text) && !NOT_VOC_WORD.test(text);
};
// a sensor's room type by its domain and device class (or, for VOC, its name)
const sensorTypeOf = (st) =>
  st.entity_id.startsWith("binary_sensor.")
    ? BINARY_CLASS_TYPES[st.attributes.device_class]
    : st.entity_id.startsWith("sensor.")
      ? DEVICE_CLASS_TYPES[st.attributes.device_class] || (vocByName(st) ? "voc" : undefined)
      : undefined;
const COMBINE_OPTIONS = [
  ["max", "Highest"],
  ["avg", "Average"],
  ["median", "Median"],
  ["min", "Lowest"],
];
const COMBINE_WORDS = { max: "highest", avg: "average", median: "median", min: "lowest" };
// the editor's sensor cards and their Add sensor menus: the types of each
const SENSOR_GROUPS = {
  climate: ["temperature", "humidity", "pressure"],
  air: ["pm25", "pm1", "pm10", "aqi", "voc", "co2"],
  other: ["window", "door", "presence"],
};
// the room's own window detection: whether it is on at all, and per source its
// name among the open windows, its words and its unit
const detects = (wd) => Boolean(wd?.temperature || wd?.co2 || (wd?.enabled && !("temperature" in wd)));
const DETECT_SOURCES = [
  { key: "temperature", name: "detected", label: "Temperature drop", word: "temperature drop", words: "a fall of 1 °C within 5 min", unit: "°C", type: "temperature" },
  { key: "co2", name: "detected_co2", label: "CO₂ drop", word: "CO₂ drop", words: "a fall of 150 ppm within 5 min", unit: "ppm", type: "co2" },
];
const detectOn = (wd, src) => Boolean(wd?.[src.key] ?? wd?.enabled);
// CO2 (ppm), shown only: under 800 very good, 1000 good, 1400 moderate, 2000 poor, else unhealthy
const CO2_BANDS = [
  [800, "Very good", 0],
  [1000, "Good", 1],
  [1400, "Moderate", 2],
  [2000, "Poor", 3],
  [Infinity, "Unhealthy", 4],
];
const co2Band = (ppm) => CO2_BANDS.find(([top]) => ppm < top);
// the room's AQI: calculated from PM2.5 and PM10, or the purifiers' own index
const AQI_FROM = [
  ["calculated", "Calculated"],
  ["index", "AQI index"],
];
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
// air quality: Off (the control switched off), hands off, or Auto in a profile
const AQ_MODES = [
  ["off", "Off"],
  ["manual", "Manual"],
  ["quiet", "Quiet"],
  ["normal", "Normal"],
  ["fast", "Fast"],
];
const AQ_WORDS = { off: "Off", manual: "Manual", quiet: "Quiet", normal: "Normal", fast: "Fast" };
// Auto's profiles (as rooms_logic.AQ_PROFILES)
const AQ_PROFILES = ["quiet", "normal", "fast"];
// a device's Manual where it has no Manual preset (VeSync's): its speeds
const MANUAL_MODE = "__manual__";
// how many speeds below a purifier's highest each profile tops out (as rooms_logic.PROFILE_DROP)
const PROFILE_DROP = { quiet: 2, normal: 1 };
const PROFILE_TOPS = {
  quiet: "Up to two speeds below each purifier's highest, not below Sleep",
  normal: "Up to one speed below each purifier's highest",
  fast: "Up to each purifier's highest",
};
const LEVELS_FROM = [
  ["thresholds", "Own thresholds"],
  ["aqi", "US AQI"],
];
const AQI_THRESHOLDS = { pm25: [9.1, 35.5, 55.5], pm10: [55, 155, 255] };
// the room's AQI (US EPA) in four levels, with the EPA's colours: 0-50, 51-100,
// 101-150 and 151 up (Very unhealthy and Hazardous count as Unhealthy)
const AQI_CATEGORIES = {
  good: { label: "Good", color: "#00e400" },
  moderate: { label: "Moderate", color: "#ffff00" },
  unhealthy_sensitive: { label: "Unhealthy for sensitive groups", color: "#ff7e00" },
  unhealthy: { label: "Unhealthy", color: "#ff0000" },
};
const POLLUTANTS = { pm25: "PM2.5", pm10: "PM10" };
const EPA_LEVELS = ["good", "moderate", "unhealthy_sensitive", "unhealthy"];
const epaLevel = (category) => {
  const i = EPA_LEVELS.indexOf(category === "very_unhealthy" || category === "hazardous" ? "unhealthy" : category);
  return i < 0 ? null : i;
};
// a category as it shows: its word and colour, worse than unhealthy as it
const epaCat = (category) => AQI_CATEGORIES[EPA_LEVELS[epaLevel(category) ?? 0]];
// a room's air quality (0-3) as its AQI source names it: the calculated
// AQI's four levels, or the AQI index's four
const AQI_SCALES = {
  calculated: { words: EPA_LEVELS.map((k) => AQI_CATEGORIES[k].label), colors: EPA_LEVELS.map((k) => AQI_CATEGORIES[k].color) },
  index: { words: INDEX_WORDS, colors: INDEX_WORDS.map((_, i) => `var(--lv-q${indexQ(i)})`) },
};
// a reading's dot (its level 0-4): an AQI index in its own words, a particle
// type in the calculated AQI's, the rest (CO2's band, TVOC) as they are
const levelDot = (type, level, cls = "gd-dot") => {
  if (type !== "aqi" && !["pm1", "pm25", "pm10"].includes(type))
    return `<i class="${cls} q${level}" title="${esc(airWord(level))}"></i>`;
  const scale = AQI_SCALES[type === "aqi" ? "index" : "calculated"];
  const q = Math.min(level, scale.words.length - 1);
  return `<i class="${cls}" style="background: ${scale.colors[q]}" title="${esc(scale.words[q])}"></i>`;
};
// humidity: Off, hands off, or Auto on the room's humidity
const HUM_MODES = [
  ["off", "Off"],
  ["manual", "Manual"],
  ["auto", "Auto"],
];
const HUM_WORDS = { 1: "Low", 2: "Medium", 3: "High", 4: "Max" };
const HUM_TARGET = [30, 70];
const HUM_START = 2; // the humidifiers start this far below the target
const HUM_STEPS = [3, 6, 10];
const HUM_STEPS_MAX = 30;
const DEFAULT_WARM = [0, 1, 2, 3];
// the threshold sliders: 0-500 µg/m³ on a square-root scale, so the low values
// that matter most get most of the width
const TH_MAX = 500;
const thFrac = (v) => Math.sqrt(Math.min(TH_MAX, Math.max(0, v)) / TH_MAX);
const thValue = (u) => Math.round(TH_MAX * u * u);
// a device's steps, slowest first (as rooms_logic.member_ladder)
const memberLadder = (p) => [
  "off",
  ...(p?.sleep ? ["sleep"] : []),
  ...Array.from({ length: Math.max(1, p?.speeds || 4) }, (_, i) => i + 1),
];
// a device's lowest and highest step as the room uses them (as
// rooms_logic._member_steps): Sleep without the preset is speed 1, a speed
// above its fastest is its fastest; a profile tops out `drop` speeds lower,
// never below Sleep (or speed 1 without it); the lowest never above the top
const memberRange = (p, rng, { drop = 0 } = {}) => {
  const ladder = memberLadder(p);
  const top = ladder[ladder.length - 1];
  const t = Math.min(rng?.highest || top, top) - drop;
  const high = t >= 1 ? t : p?.sleep ? "sleep" : 1;
  let low = rng?.lowest ?? 1;
  if (low === "sleep" && !p?.sleep) low = 1;
  if (!ladder.includes(low) || ladder.indexOf(low) > ladder.indexOf(high)) low = high;
  return { ladder, low, high };
};
// a step's speed, doubled: Off 0, Sleep 1 (speed 0.5), speed n 2n
const stepValue = (s) => (s === "off" ? 0 : s === "sleep" ? 1 : 2 * s);
// a humidifier's mist step for a humidity level 1-4 (as rooms_logic.member_step):
// lowest at 1, highest at the last; up to as many steps as levels one per
// level, the rest at the highest. More steps spread evenly by speed, rounded up
const memberStep = (level, p, rng, levels, drop = 0) => {
  if (level <= 0) return null;
  const { ladder, low, high } = memberRange(p, rng, { drop });
  const steps = ladder.slice(ladder.indexOf(low), ladder.indexOf(high) + 1);
  const i = Math.min(Math.max(level, 1), levels) - 1;
  if (steps.length <= levels) return steps[Math.min(i, steps.length - 1)];
  const v0 = stepValue(steps[0]);
  const gaps = levels - 1;
  const target = v0 * gaps + i * (stepValue(steps[steps.length - 1]) - v0);
  return steps.find((s) => stepValue(s) * gaps >= target);
};
// a purifier's step for a room level 1-4 in a profile (as rooms_logic.purifier_step):
// the lowest at level 1, the profile's top at 4 (Fast the highest, Normal one
// speed below, Quiet two below), 2 and 3 spread between as a humidifier's mist
const purifierStep = (level, p, rng, mode) => memberStep(level, p, rng, MAX_LEVEL, PROFILE_DROP[mode] || 0);
// a data-value attribute: true / false, a number, or text
const parseValue = (text) =>
  text === "true" ? true : text === "false" ? false : /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text;

const CHART = { width: 1000, height: 150, top: 6, bottom: 2 };

// a round axis maximum at or above value: 1, 2, 2.5, 5 x 10^n
const niceMax = (value) => {
  if (!(value > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * magnitude >= value) return m * magnitude;
  return 10 * magnitude;
};

// 22.5 -> "22:30" and back (quiet period hours after midnight)
const hoursToTime = (hours) => {
  const total = Math.round(hours * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
const timeToHours = (time) => {
  const [h, m] = time.split(":").map(Number);
  return h + (m || 0) / 60;
};


const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

// a reading as a small tile: its type's icon, the value with its unit under
// it; below, its name with its air quality's dot (`dot`, 0-4) and an optional
// last line (`range`). A word (an AQI) is never a number: it is too wide
// beside the icon, so it takes the bottom line ("Good") and the name goes up
// beside the icon, with the dot ("AQI ●").
const stile = (type, value, unit, label, { dot = null, range = null, title = "", off = false } = {}) => {
  const word = typeof value === "string" && /[a-z]/i.test(value) && value !== "—";
  const dotHtml = dot != null ? levelDot(type, dot) : "";
  const last = range != null ? `<span class="stile-range">${esc(range)}</span>` : "";
  const attrs = `${title ? ` title="${esc(title)}"` : ""}`;
  if (word)
    return `<div class="stile word${off ? " off" : ""}"${attrs}><span class="stile-top">${sensorIcon(type)}<span class="stile-lbl">${esc(
      label,
    )}</span>${dotHtml}</span>
    <span class="stile-nl"><b class="stile-word" title="${esc(value)}">${esc(value)}</b></span>${last}</div>`;
  return `<div class="stile${off ? " off" : ""}"${attrs}><span class="stile-top">${sensorIcon(
    type,
  )}<span class="stile-val"><b>${esc(value)}</b>${unit ? `<sup>${esc(unit)}</sup>` : ""}</span></span>
    <span class="stile-nl"><span class="stile-lbl">${esc(label)}</span>${dotHtml}</span>${last}</div>`;
};
// PM2.5's dot on the room cards: fixed cut-offs (12, 35, 55 µg/m³), not the room's own
const pm25Dot = (v) => (v == null ? null : v < 12 ? 0 : v < 35 ? 1 : v < 55 ? 2 : 3);

// an empty state as Home Assistant's ha-empty-state draws it: a 64 px icon, a heading,
// what to do next and its actions. `heading` and `text` come escaped.
const emptyState = ({ iconName = "", heading, text = "", actions = "", card = true }) =>
  `<div class="${card ? "card " : ""}empty-state">${iconName ? `<div class="es-icon">${icon(iconName)}</div>` : ""}<h2 class="es-h">${heading}</h2>${
    text ? `<p class="es-text">${text}</p>` : ""
  }${actions ? `<div class="es-actions">${actions}</div>` : ""}</div>`;

const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"></path></svg>`;

// a device's top speed is named Turbo (the top_speed_turbo option), unless its
// fan has Turbo as a preset mode of its own (the Everest Air): that shows as a mode
const topTurbo = (device, fan) =>
  Boolean(device?.options?.top_speed_turbo) && !(fan?.attributes?.preset_modes || []).includes("Turbo");

// --- schedules: a room's week, edited on its Schedule page -----------------------

const SCHED_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const SCHED_DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SCHED_DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SCHED_DEF = 7; // the default day, after the seven days in the draft
// a colour per setting (same settings, same colour), across the week
const SCHED_COLORS = ["#5c6bc0", "#009ac7", "#8d6e63", "#8e5bb5", "#2e8b57", "#d84315", "#2a7fb8", "#26a69a"];
const SCHED_OVERRIDE_MIN = [15, 30, 45, 60, 90, 120, 180, 240];
const SCHED_TARGET = [30, 70];
const SCHED_SAVE_MS = 600; // a run of clicks is saved once
const schedTime = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const schedMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const schedDefaultDay = () => [
  { id: "s1", start: 0, end: 360, purifiers: { mode: "auto", profile: "quiet" }, humidifiers: { mode: "auto", target: 45 }, rules: [] },
  { id: "s2", start: 360, end: 1140, purifiers: { mode: "auto", profile: "normal" }, humidifiers: { mode: "auto", target: 45 }, rules: [] },
  { id: "s3", start: 1140, end: 1440, purifiers: { mode: "auto", profile: "quiet" }, humidifiers: { mode: "auto", target: 45 }, rules: [] },
];
// a slot's rules, in order: each names one or more of the room's dimensions
// (a value each; one left out is Any) and sets a group or not. Each group
// takes the first matching rule that sets it, else the slot's settings.
const SCHED_MAX_RULES = 8;
const SCHED_DIMS = {
  window: { label: "Window", values: [["open", "Open"], ["closed", "Closed"]] },
  presence: { label: "Presence", values: [["occupied", "Occupied"], ["empty", "Empty"]] },
};
const schedCopy = (g) => (g ? { ...g } : null);
// a rule's `when` in words: "Occupied + window open", "Window open", "Empty"
const schedRuleWords = (when) => {
  const parts = [];
  if (when.presence) parts.push(cap(when.presence));
  if (when.window) parts.push(`${parts.length ? "window" : "Window"} ${when.window}`);
  return parts.join(" + ");
};
// the room is as `when` needs: an unknown dimension (null) matches nothing that names it
const schedMatches = (when, sensors) => Object.entries(when).every(([key, v]) => sensors?.[key] === v);
// the rule (index) a group takes now, or -1 for the slot's own setting
const schedRuleFor = (rules, group, sensors) => (rules || []).findIndex((x) => x[group] && schedMatches(x.when, sensors));
// an earlier rule that sets the group whenever rule i matches: rule i is never used for it (-1: none)
const schedShadowed = (rules, i, group) =>
  !rules[i][group] ? -1 : rules.slice(0, i).findIndex((x) => x[group] && Object.entries(x.when).every(([key, v]) => rules[i].when[key] === v));
// a schedule as the backend sends it (days by name, HH:MM; a day that follows
// the default day is null) and as edited: days 0-6 and the default day (7),
// in minutes, and `own` (day 0-6 has its own schedule)
const schedSlotsFromApi = (list) =>
  (list || []).map((x) => ({
    id: x.id,
    start: schedMin(x.start),
    end: schedMin(x.end),
    purifiers: { ...x.purifiers },
    humidifiers: { ...x.humidifiers },
    rules: (x.rules || []).map((c) => ({ when: { ...c.when }, purifiers: schedCopy(c.purifiers), humidifiers: schedCopy(c.humidifiers) })),
  }));
const schedFromApi = (s) => {
  const def = s.default ? schedSlotsFromApi(s.default) : schedDefaultDay();
  const own = SCHED_DAYS.map((d) => Array.isArray(s.days?.[d]));
  return {
    enabled: Boolean(s.enabled),
    override: { kind: s.override?.kind || "next_slot", minutes: s.override?.minutes || 60 },
    days: [...SCHED_DAYS.map((d, i) => (own[i] ? schedSlotsFromApi(s.days[d]) : JSON.parse(JSON.stringify(def)))), def],
    own,
  };
};
// the slots and how long a change on the room lasts: on or off is the switch's
// (schedule/enable), so an edit never undoes the switch
const schedSlotsToApi = (day) =>
  day.map((x) => ({
    id: x.id,
    start: schedTime(x.start),
    end: schedTime(x.end),
    purifiers: x.purifiers,
    humidifiers: x.humidifiers,
    rules: x.rules || [],
  }));
const schedToApi = (s) => ({
  override: { ...s.override },
  default: schedSlotsToApi(s.days[SCHED_DEF]),
  days: Object.fromEntries(SCHED_DAYS.map((d, i) => [d, s.own[i] ? schedSlotsToApi(s.days[i]) : null])),
});
// a group's setting in words
const schedWords = (group, g) =>
  !g
    ? "—"
    : g.mode === "off"
      ? "Off"
      : g.mode === "manual"
        ? `Manual · ${g.level}`
        : group === "purifiers"
          ? `Auto · ${cap(g.profile || "normal")}`
          : `Auto · ${g.target} %`;
// same settings, same colour: rules included
const schedKey = (x) => JSON.stringify([x.purifiers, x.humidifiers, x.rules || []]);
const schedCount = (n) => (n ? ` · ${n} rule${n > 1 ? "s" : ""}` : "");
// a button of the schedule: data-action="sc", its op and values
const schedOp = (op, values = {}) =>
  `data-action="sc" data-op="${op}"${Object.entries(values)
    .map(([k, v]) => ` data-${k}="${esc(v)}"`)
    .join("")}`;

class RoomClimatePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._data = null;
    this._error = null;
    this._unsub = null;
    this._subscribing = false;
    this._deferred = false;
    // device page (route /room-climate/device/<name>): which entity is which setting
    this._route = null;
    this._view = "rooms"; // rooms, roomdetail, schedule, room (the editor), overview or device
    this._pageName = null;
    this._page = null; // the open device, from room_climate/devices
    this._pageError = null;
    this._seen = {}; // entity_id -> state object last rendered
    this._infoOpen = true; // the device page's Info section: open until closed
    // device page history: {name, range, start, end, at, data: {entity_id: [[t, v]]}}
    this._history = null;
    this._historyRange = "day";
    this._historyLoading = false;
    this._historyError = null;
    this._hoverT = null; // time under the crosshair
    this._histHidden = new Set(); // history series switched off in the legend
    // rooms (route /room-climate/rooms/...)
    this._rooms = null; // room_climate/rooms/subscribe: {rooms, purifiers, humidifiers, dismissed_areas}
    this._roomsError = null;
    this._roomsUnsub = null;
    this._roomsSubscribing = false;
    this._roomKey = null; // the editor's room id, "new" or "new/<area_id>"
    this._detailId = null; // the room page's room id
    this._schedId = null; // the Schedule page's room id
    // the Schedule page: {roomId, draft, status, sel (day 0-6, or 7: the default day), saving} or {error}
    this._sched = null;
    this._schedTimer = null;
    // a room's schedule action that runs (turning on applies the slot, which takes
    // a moment): room id -> {label, on}
    this._schedBusy = new Map();
    // the editor: {draft, addOpen ("sensor", "onoff"), saving, preview, previewError, previewSeq, suggested}
    this._edit = null;
    // a custom section being edited: {device, id (null: new), title, rows, error, saving}
    this._secEdit = null;
    // mapping by hand: /devices/add lists the devices, /devices/map/<id> maps one
    this._mapId = null;
    this._mapList = null; // {devices} or {error}
    this._map = null; // the editor: {id, loading, error, contract, suggestion, record, device, draft, saving}
    this._previewTimer = null;
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
    // a room's name: kept as it is typed, so Save sees it without a re-render
    this.shadowRoot.addEventListener("input", (ev) => {
      const sec = this._secEdit;
      const t = ev.target;
      if (sec && t?.matches?.("input[data-sec-title]")) sec.title = t.value;
      if (sec && t?.matches?.("input[data-sec-label]")) sec.rows[Number(t.dataset.secLabel)].label = t.value || null;
      if (sec && t?.matches?.("input[data-sec-hint]")) sec.rows[Number(t.dataset.secHint)].hint = t.value || null;
      if (t?.matches?.("input[data-sp-search]") && this._edit) {
        this._edit.sensorQuery = t.value;
        const list = this.shadowRoot.querySelector(".sp-list");
        if (list) list.innerHTML = this._sensorPickerList();
      }
      const field = ev.target?.closest?.('input[data-ed-field="name"]');
      if (field && this._edit?.draft) this._edit.draft.name = field.value;
      // a threshold slider: its number follows while dragging, saved on release
      const th = ev.target?.closest?.("input[data-th]");
      if (th && this._edit?.draft) {
        const [type, i] = th.dataset.th.split(".");
        const v = this._thAt(type, Number(i), Number(th.value) / 1000)[Number(i)];
        const label = th.parentElement?.querySelector(`[data-th-label="${i}"]`);
        if (label) {
          label.textContent = formatNumber(v);
          label.style.left = `calc(10px + (100% - 20px) * ${thFrac(v).toFixed(4)})`;
        }
      }
      // a humidity step slider: the same
      const hs = ev.target?.closest?.("input[data-hs]");
      if (hs && this._edit?.draft) {
        const i = Number(hs.dataset.hs);
        const v = this._humAt(i, Number(hs.value))[i];
        const label = hs.parentElement?.querySelector(`[data-hs-label="${i}"]`);
        if (label) {
          label.textContent = formatNumber(v);
          label.style.left = `calc(10px + (100% - 20px) * ${(v / HUM_STEPS_MAX).toFixed(4)})`;
        }
      }
    });
    // an overview card is a link: Enter or Space opens the device
    this.shadowRoot.addEventListener("keydown", (ev) => {
      // a time field: Enter saves it (by leaving it), Escape keeps the old time
      const dur = ev.target?.closest?.(".dur");
      if (dur && (ev.key === "Enter" || ev.key === "Escape")) {
        ev.preventDefault();
        if (ev.key === "Escape") this._saveDuration(dur, { revert: true });
        ev.target.blur();
        return;
      }
      if (ev.target?.matches?.("input[data-sp-search]") && (ev.key === "Escape" || ev.key === "Enter")) {
        ev.preventDefault();
        const row = this.shadowRoot.querySelector(".sp-list .sp-row");
        const first = row?.classList.contains("contact") ? row.querySelector("button.sug") : row;
        ev.target.blur();
        if (ev.key === "Enter" && first) first.click();
        else if (ev.key === "Escape" && this._edit) {
          this._edit.addOpen = null;
          this._render();
        }
        return;
      }
      const card = ev.target?.closest?.(".dcard");
      if (card && ev.target === card && (ev.key === "Enter" || ev.key === " ")) {
        ev.preventDefault();
        this._navigate(card.dataset.path);
      }
    });
    this.shadowRoot.addEventListener("change", (ev) => this._onChange(ev));
    this.shadowRoot.addEventListener("focusout", (ev) => {
      const dur = ev.target?.closest?.(".dur");
      if (dur) {
        // from the hours to the minutes: a render now would lose what was typed
        if (dur.contains(ev.relatedTarget)) return;
        this._saveDuration(dur);
      }
      if (this._deferred && !this._pressing) {
        this._deferred = false;
        this._render();
      }
    });
    // A click needs press and release on the same element. The page re-renders
    // whenever a shown state changes (a running timer: every second), and a
    // re-render replaces every button: between press and release that loses
    // the click. So hold re-renders from press until just after the click.
    this._pressing = false;
    this.shadowRoot.addEventListener("pointerdown", () => (this._pressing = true), true);
    const release = () =>
      // after the click event, which follows pointerup in the same task
      setTimeout(() => {
        this._pressing = false;
        if (this._deferred) {
          this._deferred = false;
          this._render();
        }
      }, 0);
    this.shadowRoot.addEventListener("pointerup", release, true);
    this.shadowRoot.addEventListener("pointercancel", release, true);
    // Nor while a list of its own (the sensor picker) scrolls: a render would
    // stop a fling half way. Held until it has been still for a moment.
    this._scrolling = null;
    this.shadowRoot.addEventListener(
      "scroll",
      (ev) => {
        if (!ev.target?.matches?.(SCROLLERS)) return;
        clearTimeout(this._scrolling);
        this._scrolling = setTimeout(() => {
          this._scrolling = null;
          if (this._deferred) {
            this._deferred = false;
            this._render();
          }
        }, SCROLL_SETTLE_MS);
      },
      true,
    );
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._unsub && !this._subscribing) this._subscribe();
    if (!this._roomsUnsub && !this._roomsSubscribing) this._subscribeRooms();
    // a mapping page opened before Home Assistant was there: load it now
    if (first && this._view === "mapedit" && !this._map) this._loadMap();
    if (first && this._view === "mappings") this._loadMappings();
    if (first && this._view === "schedule") this._loadSchedule();
    if (
      (this._page || this._view === "roomdetail") &&
      this._history &&
      !this._historyLoading &&
      Date.now() - this._history.at > HISTORY_REFRESH_MS
    )
      this._loadHistory();
    // the device page shows live states: render when one of its entities changed
    if (first || this._pageStatesChanged()) this._render();
  }

  // Routes under the panel: "" the rooms (the start page), "/rooms/<id>" a
  // room's page, "/rooms/<id>/schedule" its schedule, "/rooms/<id>/edit" and "/rooms/new[/<area_id>]" the editor,
  // "/devices" the device overview, "/mappings" the profiles and the mapped
  // and unmapped devices ("/devices/add" before), "/devices/map/<device id>"
  // the mapping editor and "/device/<name>" a
  // device's page. The purifier groups' "/groups/..." are the rooms' now.
  set route(route) {
    this._route = route;
    const parts = (route?.path || "").split("/").filter(Boolean).map(decodeURIComponent);
    let name = null;
    let roomKey = null;
    let detailId = null;
    let schedId = null;
    if (parts[0] === "groups") {
      // an old link or bookmark: the same place under /rooms
      parts[0] = "rooms";
      const path = `${this._base}/${parts.map(encodeURIComponent).join("/")}`;
      if (globalThis.history?.replaceState) history.replaceState(null, "", path);
    }
    let mapId = null;
    if (parts[0] === "device" && parts[1]) {
      name = parts[1];
      this._view = "device";
    } else if (parts[0] === "mappings" || (parts[0] === "devices" && parts[1] === "add")) {
      if (parts[0] === "devices" && globalThis.history?.replaceState) history.replaceState(null, "", this._mappingsPath);
      this._view = "mappings";
    }
    else if (parts[0] === "devices" && parts[1] === "map" && parts[2]) {
      mapId = parts[2];
      this._view = "mapedit";
    } else if (parts[0] === "devices") this._view = "overview";
    else {
      const rest = parts[0] === "rooms" ? parts.slice(1) : [];
      if (rest[0] === "new") roomKey = rest.join("/");
      else if (rest[1] === "edit") roomKey = rest[0];
      else if (rest[1] === "schedule") schedId = rest[0];
      else if (rest[0]) detailId = rest[0];
      this._view = roomKey ? "room" : schedId ? "schedule" : detailId ? "roomdetail" : "rooms";
    }
    if (schedId !== this._schedId) {
      this._schedId = schedId;
      clearTimeout(this._schedTimer);
      this._sched = null;
      if (schedId) this._loadSchedule();
    }
    if (roomKey !== this._roomKey) {
      this._roomKey = roomKey;
      this._edit = null;
    }
    if (mapId !== this._mapId) {
      this._mapId = mapId;
      this._map = null;
      if (mapId) this._loadMap();
    }
    if (this._view === "mappings") this._loadMappings();
    if (detailId !== this._detailId) {
      this._detailId = detailId;
      this._history = null;
      this._historyError = null;
      this._hoverT = null;
    }
    if (name !== this._pageName) {
      this._pageName = name;
      this._page = null;
      this._pageError = null;
      this._seen = {};
      this._history = null;
      this._historyError = null;
      this._hoverT = null;
      this._syncPage();
    }
    this._render();
  }

  get _base() {
    return this._route?.prefix || "/room-climate";
  }

  get _devicesPath() {
    return `${this._base}/devices`;
  }

  get _mappingsPath() {
    return `${this._base}/mappings`;
  }

  // the open device page's device, from the devices subscription; its
  // history is loaded once it is there
  _syncPage() {
    if (!this._pageName || !this._data) {
      this._page = null;
      this._pageError = null;
      return;
    }
    const device = this._device(this._pageName);
    this._page = device || null;
    this._pageError = device ? null : `No device ${this._pageName} found.`;
    if (device && !this._history && !this._historyLoading && this._hass) this._loadHistory();
  }

  // the entities shown live: the open device's, or every device's on the overview
  _watched() {
    const live = (controls, d) =>
      [...Object.values(controls || {}), d?.humidifier, d?.filter, d?.update].filter(Boolean);
    if (this._view === "device") return live(this._page?.controls, this._device(this._pageName));
    if (this._view === "overview") return (this._data?.devices || []).flatMap((d) => live(d.controls, d));
    // a room's devices: purifiers, and humidifiers by their fan
    const devices = (r) => [
      ...r.purifiers,
      ...(r.humidifiers || []).map((h) => this._humidifierInfo(h)?.fan || h),
    ];
    if (this._view === "rooms") return (this._rooms?.rooms || []).flatMap(devices);
    if (this._view === "roomdetail") {
      const r = this._detailRoom();
      if (!r) return [];
      const cadr = r.purifiers.map((m) => this._purifier(m)?.cadr).filter(Boolean);
      const climates = [r.thermostat, ...(r.ac_units || [])].map((id) => id && this._thermoInfo(id)?.climate);
      return [
        ...devices(r),
        ...r.sensors.map((s) => s.entity_id),
        ...Object.values(r.entities || {}),
        ...cadr,
        ...climates.filter(Boolean),
      ];
    }
    if (this._view === "room" && this._edit?.draft && this._rooms)
      return [
        ...devices({ purifiers: this._draftPurifiers(), humidifiers: this._draftHumidifiers() }),
        ...this._draftSensors().map((s) => s.entity_id),
      ];
    return [];
  }

  _pageStatesChanged() {
    if (!this._hass) return false;
    return this._watched().some((entityId) => this._hass.states[entityId] !== this._seen[entityId]);
  }

  _devicePath(name) {
    return `${this._base}/device/${encodeURIComponent(name)}`;
  }

  set narrow(narrow) {
    this._narrow = narrow;
    this._render();
  }

  set panel(panel) {
    this._panel = panel;
  }

  connectedCallback() {
    if (this._hass && !this._unsub && !this._subscribing) this._subscribe();
    if (this._hass && !this._roomsUnsub && !this._roomsSubscribing) this._subscribeRooms();
    this._render();
  }

  disconnectedCallback() {
    if (this._unsub) {
      this._unsub.then((unsub) => unsub()).catch(() => {});
      this._unsub = null;
    }
    if (this._roomsUnsub) {
      this._roomsUnsub.then((unsub) => unsub()).catch(() => {});
      this._roomsUnsub = null;
    }
  }

  async _subscribe() {
    this._subscribing = true;
    try {
      // re-subscribes by itself after a reconnect
      this._unsub = this._hass.connection.subscribeMessage(
        (data) => {
          this._data = data;
          this._error = null;
          // devices changed (one came online, an entity was renamed): the open
          // device page follows
          this._syncPage();
          // a profile turned on or off, a mapping saved: the Mappings tab follows
          if (this._view === "mappings") this._loadMappings(true);
          this._render();
        },
        { type: "room_climate/devices" },
      );
      await this._unsub;
    } catch (err) {
      this._unsub = null;
      this._error = err?.message || String(err);
      this._render();
    } finally {
      this._subscribing = false;
    }
  }

  // --- actions ----------------------------------------------------------------

  _navigate(path) {
    history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  // A confirmation as the design guidelines draw it: the question as the title, what
  // happens, a plain Cancel with the focus, and the verb as the main button (red when
  // `danger`, the default). Escape cancels; a click beside it does nothing. The page
  // holds its renders while it is open (they would replace it), and the focus goes
  // back to the button that opened it.
  _confirm({ title, text, action, danger = true }) {
    const opener = this.shadowRoot.activeElement;
    const dlg = document.createElement("dialog");
    dlg.className = "dlg";
    dlg.setAttribute("role", "alertdialog");
    dlg.setAttribute("aria-labelledby", "dlg-h");
    dlg.setAttribute("aria-describedby", "dlg-text");
    dlg.innerHTML = `<h2 class="dlg-h" id="dlg-h">${esc(title)}</h2>
      <p class="dlg-text" id="dlg-text">${esc(text)}</p>
      <div class="dlg-foot"><button class="dlg-btn" value="cancel">Cancel</button><button class="dlg-btn ${
        danger ? "danger" : "main"
      }" value="ok">${esc(action)}</button></div>`;
    this._dialogOpen = true;
    this.shadowRoot.appendChild(dlg);
    return new Promise((resolve) => {
      const done = (ok) => {
        dlg.close();
        dlg.remove();
        this._dialogOpen = false;
        if (opener?.isConnected) opener.focus();
        resolve(ok);
        if (this._deferred) {
          this._deferred = false;
          this._render();
        }
      };
      dlg.addEventListener("cancel", (ev) => {
        ev.preventDefault();
        done(false);
      });
      for (const b of dlg.querySelectorAll("button")) b.addEventListener("click", () => done(b.value === "ok"));
      dlg.showModal();
      dlg.querySelector('[value="cancel"]').focus();
    });
  }

  _toast(message) {
    this.dispatchEvent(
      new CustomEvent("hass-notification", { detail: { message }, bubbles: true, composed: true }),
    );
  }

  _device(name) {
    return this._data?.devices.find((d) => d.name === name) || null;
  }

  async _onClick(ev) {
    // a click outside the editor's Add menus closes them: anywhere but the
    // open menu or an Add button (the strip around the button is outside too)
    if (this._edit?.addOpen && !ev.target.closest('.add-wrap .menu, [data-action="ed-add-toggle"]')) {
      this._edit.addOpen = null;
      this._render();
    }
    const target = ev.target.closest("[data-action]");
    if (!target) return;
    const { action, path } = target.dataset;
    if (target.tagName === "A") ev.preventDefault();
    switch (action) {
      case "none":
        // between the keys of a control inside an overview card: not the card's link
        break;
      case "room-set":
        await this._setRoom(target.dataset.id, JSON.parse(target.dataset.set));
        break;
      case "sc":
        await this._schedOp(target.dataset);
        break;
      case "thermo-target":
        // a target picked while off: back on in its last mode first
        if (target.dataset.mode) this._acSet(target.dataset.entity, "mode", target.dataset.mode);
        this._acSet(target.dataset.entity, "target", Number(target.dataset.value));
        break;
      case "svc-seq":
        // a row's pick that needs more than one call: switched on, then set
        for (const [domain, service, entity, args] of JSON.parse(target.dataset.calls)) {
          if (!(await this._callService(domain, service, entity, args))) break;
        }
        break;
      case "fold":
        this._fold ||= {};
        this._fold[target.dataset.key] = target.dataset.open !== "true";
        this._render();
        break;
      case "sel-type":
        this._selType = this._selType === target.dataset.type ? null : target.dataset.type;
        this._render();
        break;
      case "toggle-series":
        if (this._histHidden.has(target.dataset.key)) this._histHidden.delete(target.dataset.key);
        else this._histHidden.add(target.dataset.key);
        this._render();
        break;
      case "menu":
        this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
        break;
      case "navigate":
        this._navigate(path);
        break;
      case "reload":
        location.reload();
        break;
      case "retry":
        this._error = null;
        this._render();
        this._subscribe();
        break;
      case "ac-power":
        this._acSet(target.dataset.entity, "power", target.dataset.value === "on");
        break;
      case "ac-mode":
        this._acSet(target.dataset.entity, "mode", target.dataset.value);
        break;
      case "ac-target":
        this._acSet(target.dataset.entity, target.dataset.field, Number(target.dataset.value));
        break;
      case "svc":
        // a device page control: a Home Assistant service on one entity
        if (target.dataset.confirm && !(await this._confirm(JSON.parse(target.dataset.confirm)))) break;
        await this._callService(
          target.dataset.domain,
          target.dataset.service,
          target.dataset.entity,
          JSON.parse(target.dataset.args || "{}"),
        );
        break;
      case "history-range":
        if (target.dataset.range !== this._historyRange) {
          this._historyRange = target.dataset.range;
          this._hoverT = null;
          this._render(); // the old chart stays, dimmed, until the new data is in
          this._loadHistory();
        }
        break;
      case "toggle-info":
        ev.preventDefault(); // the open state is ours, not the <details> element's
        this._infoOpen = !this._infoOpen;
        this._render();
        break;
      case "rooms-retry":
        this._roomsError = null;
        this._render();
        this._subscribeRooms();
        break;
      case "sug-dismiss":
        await this._dismissArea(target.dataset.area);
        break;
      case "ed-set":
        if (this._edit?.draft) this._setDraft(target.dataset.field, parseValue(target.dataset.value));
        break;
      case "ed-aq":
      case "ed-hum": {
        // a mode with Off: Off switches the control off, a mode switches it on
        const d = this._edit?.draft;
        if (!d) break;
        const value = target.dataset.value;
        const [enabled, field] = action === "ed-aq" ? ["enabled", "aq_mode"] : ["hum_enabled", "hum_mode"];
        d[enabled] = value !== "off";
        if (value !== "off") d[field] = value;
        this._schedulePreview();
        this._render();
        break;
      }
      case "ed-add-toggle": {
        // the device menu, the on/off humidifiers, or a sensor card's Add sensor
        const e = this._edit;
        const menu = target.dataset.menu;
        const group = target.dataset.group || "";
        const sameGroup = menu !== "sensor" || (e.sensorGroup || "") === group;
        e.addOpen = e.addOpen === menu && sameGroup ? null : menu;
        e.offer = null;
        if (menu === "sensor") {
          if (!sameGroup) e.sensorType = "";
          e.sensorGroup = group;
        }
        e.focusSearch = e.addOpen === "sensor";
        this._render();
        break;
      }
      case "ed-tab":
        this._edit.tab = target.dataset.tab;
        this._edit.addOpen = null;
        this._render();
        break;
      case "ed-dev-add":
      case "ed-dev-remove": {
        // a device in or out of the room: one main thermostat, the rest lists
        const d = this._edit.draft;
        const { kind, id } = target.dataset;
        const add = action === "ed-dev-add";
        this._edit.addOpen = null;
        if (kind === "thermostat") {
          this._setDraft("thermostat", add ? id : null);
          break;
        }
        const field = { purifier: "purifiers", humidifier: "humidifiers", ac: "ac_units" }[kind];
        const list = (d[field] || []).filter((x) => x !== id);
        this._setDraft(field, add ? [...list, id] : list);
        break;
      }
      case "sp-type":
        this._edit.sensorType = target.dataset.type || "";
        this._render();
        break;
      case "ed-add-onoff": {
        const d = this._edit.draft;
        this._edit.addOpen = null;
        this._setDraft("humidifiers", [...d.humidifiers.filter((h) => h !== target.dataset.entity), target.dataset.entity]);
        break;
      }
      case "ed-add-sensor": {
        const d = this._edit.draft;
        const entity = target.dataset.entity;
        // the picker stays open (its search and scroll too), for the next one,
        // and offers the device's other sensors of the card's types
        d.sensors = [...d.sensors, { entity_id: entity, type: target.dataset.type, source: "manual" }];
        d.removed_sensors = d.removed_sensors.filter((e) => e !== entity);
        this._edit.offer = this._siblingOffer(entity);
        this._setDraft("removed_sensors", d.removed_sensors.filter((e) => e !== entity));
        break;
      }
      case "ed-add-area-binary": {
        // the area's window and presence sensors the room doesn't have yet
        const d = this._edit.draft;
        const have = new Set(this._draftSensors().map((s) => s.entity_id));
        const add = (this._edit.suggested || []).filter(
          (s) => BINARY_TYPES.includes(s.type) && s.picked !== false && !have.has(s.entity_id),
        );
        this._setDraft("sensors", [...d.sensors, ...add.map((s) => ({ entity_id: s.entity_id, type: s.type, source: "manual" }))]);
        break;
      }
      case "ed-restore-sensor":
        this._edit.draft.removed_sensors = this._edit.draft.removed_sensors.filter((e) => e !== target.dataset.entity);
        this._edit.offer = this._siblingOffer(target.dataset.entity);
        this._setDraft("removed_sensors", this._edit.draft.removed_sensors);
        break;
      case "ed-add-offer": {
        // all of the offered ones: a room device's back, the others added
        const d = this._edit.draft;
        const items = this._edit.offer?.items || [];
        const back = new Set(items.filter((x) => x.restore).map((x) => x.entity_id));
        d.sensors = [
          ...d.sensors,
          ...items.filter((x) => !x.restore).map((x) => ({ entity_id: x.entity_id, type: x.type, source: "manual" })),
        ];
        this._edit.offer = null;
        this._setDraft("removed_sensors", d.removed_sensors.filter((e) => !back.has(e)));
        break;
      }
      case "ed-offer-dismiss":
        this._edit.offer = null;
        this._render();
        break;
      case "ed-remove-sensor": {
        const d = this._edit.draft;
        const entity = target.dataset.entity;
        const own = d.sensors.some((x) => x.entity_id === entity && x.source === "manual");
        if (own) this._setDraft("sensors", d.sensors.filter((x) => x.entity_id !== entity));
        else this._setDraft("removed_sensors", [...d.removed_sensors, entity]);
        break;
      }
      case "ed-save":
        await this._saveEdit();
        break;
      case "more-info":
        this.dispatchEvent(
          new CustomEvent("hass-more-info", {
            bubbles: true,
            composed: true,
            detail: { entityId: target.dataset.entity },
          }),
        );
        break;
      case "map-kind":
        this._mapSetKind(target.dataset.kind);
        break;
      case "map-save":
        this._mapSave();
        break;
      case "map-remove":
        this._mapRemove();
        break;
      case "map-copy":
        this._mapCopy();
        break;
      case "map-retry":
        if (this._view === "mappings") {
          this._mapList = null;
          this._loadMappings(true);
        } else {
          this._map = null;
          this._loadMap();
        }
        break;
      case "ignore-device":
        await this._ignoreDevice();
        break;
      case "profile-toggle":
        await this._setProfile(target.dataset.source, target.dataset.value === "on");
        break;
      case "map-filter":
        this._mapFilter = target.dataset.value;
        this._render();
        break;
      case "map-leave":
        await this._leaveOut(target.dataset.device, true);
        break;
      case "map-unleave":
        await this._leaveOut(target.dataset.device, false);
        break;
      case "sec-new":
        this._secEdit = { device: this._page.id, id: null, title: "", rows: [], error: null, saving: false };
        this._render();
        break;
      case "sec-edit": {
        const section = (this._page?.sections || []).find((x) => x.id === target.dataset.id);
        if (section)
          this._secEdit = {
            device: this._page.id,
            id: section.id,
            title: section.title,
            rows: section.rows.map((r) => ({ ...r })),
            error: null,
            saving: false,
          };
        this._render();
        break;
      }
      case "sec-move": {
        const rows = this._secEdit.rows;
        const i = Number(target.dataset.i);
        const j = i + Number(target.dataset.by);
        if (j >= 0 && j < rows.length) [rows[i], rows[j]] = [rows[j], rows[i]];
        this._render();
        break;
      }
      case "sec-remove":
        this._secEdit.rows.splice(Number(target.dataset.i), 1);
        this._render();
        break;
      case "sec-cancel":
        this._secEdit = null;
        this._render();
        break;
      case "sec-save":
        await this._saveSectionEdit();
        break;
      case "sec-delete":
        await this._deleteSection();
        break;
      case "ed-apply":
        await this._applyEdit();
        break;
      case "ed-delete":
        await this._deleteEdit();
        break;
    }
  }

  // --- A/C controls ------------------------------------------------------------
  // Power, mode and the target (a range in heat_cool) of a climate entity. A
  // write shows as sending until the entity reports it, as not confirmed after
  // 2 minutes, or with its error; it is not sent again.

  // what is being sent to an A/C, by field, without what it has confirmed
  _acPendingOf(entityId) {
    const st = this._hass?.states?.[entityId];
    const pending = this._acPending?.[entityId];
    if (!pending) return {};
    const now = Date.now();
    for (const [field, p] of Object.entries(pending)) {
      if (st && !p.error && acConfirmed(st, field, p.value)) delete pending[field];
      else if (now - p.at > AC_CONFIRM_MS) {
        // not confirmed: said once, then gone with the entity's next change
        if (p.error || (p.stale && st !== p.stale)) delete pending[field];
        else if (!p.stale) p.stale = st || true;
      }
    }
    return pending;
  }

  _acSet(entityId, field, value) {
    if (!entityId || !this._hass) return;
    this._acPending ||= {};
    this._acTimers ||= {};
    const pending = (this._acPending[entityId] ||= {});
    const entry = { value, at: Date.now() };
    pending[field] = entry;
    const st = this._hass.states[entityId];
    const a = st?.attributes || {};
    const send = async () => {
      let service;
      let data;
      if (field === "power") service = value ? "turn_on" : "turn_off";
      else if (field === "mode") [service, data] = ["set_hvac_mode", { hvac_mode: value }];
      else if (field === "target") [service, data] = ["set_temperature", { temperature: value }];
      else {
        // a range: both ends, the other one as it is (or as it is being sent)
        const low = field === "low" ? value : pending.low?.value ?? a.target_temp_low;
        const high = field === "high" ? value : pending.high?.value ?? a.target_temp_high;
        [service, data] = ["set_temperature", { target_temp_low: low, target_temp_high: high }];
      }
      try {
        await this._hass.callService("climate", service, { entity_id: entityId, ...(data || {}) });
      } catch (err) {
        if (pending[field] === entry) {
          entry.error = err?.message || String(err);
          this._render();
        }
      }
    };
    const key = `${entityId}|${field}`;
    clearTimeout(this._acTimers[key]);
    if (["target", "low", "high"].includes(field)) this._acTimers[key] = setTimeout(send, AC_TARGET_DELAY_MS);
    else send();
    // look again once it is overdue (unref: Node's tests need not wait for it)
    setTimeout(() => this._render(), AC_CONFIRM_MS + 100)?.unref?.();
    this._render();
  }

  // an A/C's controls: power, its modes, the target or range
  _acControls(entityId, { step } = {}) {
    const st = this._hass?.states?.[entityId];
    if (!st) return "";
    const usable = this._usable(st);
    const a = st.attributes || {};
    const pending = this._acPendingOf(entityId);
    const shown = (field, actual) => {
      const p = pending[field];
      return p && !p.stale && !p.error ? p.value : actual;
    };
    const on = shown("power", st.state !== "off");
    const mode = shown("mode", st.state);
    const dis = usable ? "" : "disabled";
    const power = `<button class="power small${on && usable ? " on" : ""}" aria-label="${on ? "Turn off" : "Turn on"}" title="${
      on ? "Turn off" : "Turn on"
    }" ${dis} data-action="ac-power" data-entity="${esc(entityId)}" data-value="${on ? "off" : "on"}">${icon("power")}</button>`;
    const modes = (a.hvac_modes || [])
      .filter((m) => m !== "off")
      .map(
        (m) =>
          `<button class="seg sm${on && m === mode ? " on" : ""}" ${dis} aria-pressed="${on && m === mode}" data-action="ac-mode" data-entity="${esc(
            entityId,
          )}" data-value="${esc(m)}">${esc(hvacMode(m))}</button>`,
      )
      .join("");
    const unit = this._hass?.config?.unit_system?.temperature || "°C";
    const stepBy = Number(a.target_temp_step) || Number(step) || (unit === "°F" ? 1 : 0.5);
    const min = Number.isFinite(Number(a.min_temp)) ? Number(a.min_temp) : -Infinity;
    const max = Number.isFinite(Number(a.max_temp)) ? Number(a.max_temp) : Infinity;
    const stepper = (field, value, label) => {
      if (value == null || !Number.isFinite(Number(value))) return "";
      const v = Number(value);
      const button = (delta, text, what) => {
        const next = Math.round(Math.min(max, Math.max(min, v + delta)) / stepBy) * stepBy;
        return `<button class="step" aria-label="${what}" ${!usable || next === v ? "disabled" : ""} data-action="ac-target" data-entity="${esc(
          entityId,
        )}" data-field="${field}" data-value="${Number(next.toFixed(2))}">${text}</button>`;
      };
      return `<div class="stepper">${button(-stepBy, "−", `Lower ${label}`)}<span class="val">${esc(
        label === "the target" ? "" : `${cap(label.replace("the ", ""))} `,
      )}${esc(formatNumber(v))} ${esc(unit)}</span>${button(stepBy, "+", `Raise ${label}`)}</div>`;
    };
    let target = "";
    if (on && !AC_NO_TARGET.includes(mode)) {
      if (a.temperature != null) target = stepper("target", shown("target", a.temperature), "the target");
      else if (a.target_temp_low != null && a.target_temp_high != null)
        target = `${stepper("low", shown("low", a.target_temp_low), "the low end")}${stepper(
          "high",
          shown("high", a.target_temp_high),
          "the high end",
        )}`;
    }
    const notes = this._acNotes(pending);
    return `<div class="ac-ctl">${power}${modes ? `<div class="segs" role="group" aria-label="Mode">${modes}</div>` : ""}${target}${notes}</div>`;
  }

  // what is being sent to a climate entity: Sending…, Not confirmed, Not sent
  _acNotes(pending) {
    const notes = Object.values(pending)
      .map((p) =>
        p.error
          ? `<span class="ac-note bad">Not sent: ${esc(p.error)}</span>`
          : p.stale
            ? `<span class="ac-note warn-text">Not confirmed</span>`
            : `<span class="ac-note muted">Sending…</span>`,
      )
      .filter((note, i, all) => all.indexOf(note) === i)
      .join("");
    return notes ? `<div class="ac-notes" role="status">${notes}</div>` : "";
  }

  // true once Home Assistant took it
  async _callService(domain, service, entityId, args) {
    try {
      await this._hass.callService(domain, service, { entity_id: entityId, ...args });
      return true;
    } catch (err) {
      this._toast(`${err.message || err}`);
      return false;
    }
  }

  async _onChange(ev) {
    if (this._view === "mapedit" && this._map?.draft) {
      const t = ev.target;
      if (t.matches?.("select[data-map-role]")) {
        const key = t.dataset.mapRole;
        const roles = { ...this._map.draft.roles };
        // an entity fills one role: taken from where it was
        for (const [k, v] of Object.entries(roles)) if (v === t.value) delete roles[k];
        if (t.value) roles[key] = t.value;
        else delete roles[key];
        this._map.draft.roles = roles;
        t.blur();
        this._render();
        return;
      }
      if (t.matches?.("input[data-map-option]")) {
        this._map.draft.options = { ...this._map.draft.options, [t.dataset.mapOption]: t.checked };
        this._render();
        return;
      }
      if (t.matches?.("select[data-map-choice]")) {
        this._map.draft.options = { ...this._map.draft.options, [t.dataset.mapChoice]: JSON.parse(t.value) };
        t.blur();
        this._render();
        return;
      }
    }
    if (this._secEdit && ev.target?.matches?.("select[data-sec-add]")) {
      const entity = ev.target.value;
      ev.target.blur();
      if (entity) this._secEdit.rows.push({ entity_id: entity, label: null, hint: null });
      this._render();
      return;
    }
    if (this._view === "room" && this._edit?.draft) {
      const t = ev.target;
      const d = this._edit.draft;
      for (const [attr, field] of [
        ["purifier", "purifiers"],
        ["humidifier", "humidifiers"],
      ])
        if (t.matches?.(`input[data-${attr}]`)) {
          const entity = t.dataset[attr];
          t.blur();
          this._setDraft(field, t.checked ? [...d[field], entity] : d[field].filter((m) => m !== entity));
          return;
        }
      // one main thermostat: ticking one replaces the other
      if (t.matches?.("input[data-thermostat]")) {
        t.blur();
        this._setDraft("thermostat", t.checked ? t.dataset.thermostat : null);
        return;
      }
      if (t.matches?.("input[data-ac]")) {
        const id = t.dataset.ac;
        const units = d.ac_units || [];
        t.blur();
        this._setDraft("ac_units", t.checked ? [...units, id] : units.filter((a) => a !== id));
        return;
      }
      // a purifier's speeds or a humidifier's mist: its lowest and highest step
      for (const [lo, hi, field, of] of [
        ["memberLo", "memberHi", "member_speeds", (e) => this._purifier(e)],
        ["mistLo", "mistHi", "mist_ranges", (e) => this._humidifierInfo(e)],
      ])
        if (t.dataset?.[lo] || t.dataset?.[hi]) {
          const entity = t.dataset[lo] || t.dataset[hi];
          const all = { ...(d[field] || {}) };
          const rng = { lowest: 1, highest: null, ...(all[entity] || {}) };
          rng[t.dataset[lo] ? "lowest" : "highest"] = parseValue(t.value);
          const ladder = memberLadder(of(entity));
          if (rng.highest != null && rng.highest >= ladder[ladder.length - 1]) rng.highest = null;
          if (rng.lowest === 1 && rng.highest == null) delete all[entity];
          else all[entity] = rng;
          t.blur();
          this._setDraft(field, all);
          return;
        }
      if (t.matches?.("select[data-warm]")) {
        const entity = t.dataset.warm;
        const warm = [...(d.warm_levels?.[entity] || DEFAULT_WARM)];
        warm[Number(t.dataset.warmLevel)] = Number(t.value);
        t.blur();
        this._setDraft("warm_levels", { ...(d.warm_levels || {}), [entity]: warm });
        return;
      }
      if (t.matches?.("input[data-hs]")) {
        this._setDraft("hum_steps", this._humAt(Number(t.dataset.hs), Number(t.value)));
        return;
      }
      if (t.matches?.("input[data-th]")) {
        const [type, i] = t.dataset.th.split(".");
        this._setDraft(`thresholds.${type}`, this._thAt(type, Number(i), Number(t.value) / 1000));
        return;
      }
      if (t.matches?.("select[data-combine]")) {
        t.blur();
        this._setDraft(`combine.${t.dataset.combine}`, t.value);
        return;
      }
      if (t.matches?.("[data-ed-field]")) {
        const field = t.dataset.edField;
        let value = t.value;
        if (t.type === "number") {
          if (value === "") return;
          value = Number(value);
        } else if (field === "area_id") value = value || null;
        if (t.tagName === "SELECT") t.blur();
        this._setDraft(field, value);
        return;
      }
    }
    const thermoMode = ev.target.closest("select[data-thermo-mode]");
    if (thermoMode) {
      // a thermostat's card: its mode
      thermoMode.blur();
      this._acSet(thermoMode.dataset.thermoMode, "mode", thermoMode.value);
      return;
    }
    const preset = ev.target.closest("select[data-preset]");
    if (preset) {
      // overview card: the mode dropdown
      preset.blur();
      await this._callService("fan", "set_preset_mode", preset.dataset.preset, { preset_mode: preset.value });
      return;
    }
    const light = ev.target.closest("input[data-light]");
    if (light) {
      const value = light.value;
      light.blur(); // let the page render the new value
      const args =
        light.dataset.lightAttr === "rgb_color"
          ? { rgb_color: [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) }
          : { [light.dataset.lightAttr]: Number(value) };
      await this._callService("light", "turn_on", light.dataset.light, args);
      return;
    }
    const timeInput = ev.target.closest("input[data-time]");
    if (timeInput) {
      // a time entity (Vital Pet Pro auto clean): "HH:MM" from the input
      const value = timeInput.value;
      timeInput.blur(); // let the page render the new value
      if (/^\d{2}:\d{2}$/.test(value))
        await this._callService("time", "set_value", timeInput.dataset.time, { time: `${value}:00` });
      return;
    }
    const input = ev.target.closest("input[data-number]");
    if (input) {
      // device page slider or time: set the number entity
      const value = input.type === "time" ? timeToHours(input.value) : Number(input.value);
      input.blur(); // let the page render the new value
      // a humidifier's target: a running unit goes to the mode that follows it
      // first, as the humidifier entity does
      const fan = input.dataset.modeFan ? this._hass?.states?.[input.dataset.modeFan] : null;
      if (fan && fan.state === "on" && fan.attributes.preset_mode !== input.dataset.mode
        && (fan.attributes.preset_modes || []).includes(input.dataset.mode))
        await this._callService("fan", "set_preset_mode", fan.entity_id, { preset_mode: input.dataset.mode });
      await this._callService("number", "set_value", input.dataset.number, { value });
      if (input.dataset.also)
        await this._callService("number", "set_value", input.dataset.also, { value });
      return;
    }
  }

  // --- rendering --------------------------------------------------------------

  _time(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    const lang = this._hass?.locale?.language || this._hass?.language;
    const sameDay = date.toDateString() === new Date().toDateString();
    return sameDay
      ? date.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleString(lang, {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
  }

  // a device's filter life in %, from its filter sensor (null without one)
  _filterLife(d) {
    const st = d?.filter ? this._hass?.states?.[d.filter] : null;
    if (!this._usable(st)) return null;
    const value = parseFloat(st.state);
    return Number.isFinite(value) ? value : null;
  }

  _filter(d) {
    const life = this._filterLife(d);
    if (life == null) return `<span class="muted">—</span>`;
    const value = Math.max(0, Math.min(100, life));
    const level = value < 10 ? "bad" : value < 25 ? "low" : "good";
    return `<span class="filter ${level}"><span class="bar"><span style="width:${value}%"></span></span>${Math.round(
      life,
    )} %</span>`;
  }

  // a device's firmware update: its update entity (Levoit ESPHome's for ours),
  // else its update-available binary sensor
  _updateDue(d) {
    if (d?.update) return this._hass?.states?.[d.update]?.state === "on";
    return this._dstate(d || {}, "binary_sensor.update_available")?.state === "on";
  }

  // loading, an error, or no device at all
  _devicesStatus() {
    if (this._error)
      return `<div class="card empty"><p class="bad">${esc(this._error)}</p>
        <p class="muted">Is Room Climate set up and loaded?</p>
        <button class="btn" data-action="retry">Try again</button></div>`;
    if (!this._data) return `<div class="card empty loading"><span class="spinner"></span> Loading…</div>`;
    if (!this._data.devices.length)
      return emptyState({
        iconName: "purifier",
        heading: "No purifier or humidifier found yet",
        text: "Room Climate finds Levoit units running the tuct/levoit ESPHome component by their model or version sensor, and Levoit units on VeSync. Any other purifier or humidifier can be mapped by hand.",
        actions: `<button class="btn primary" data-action="navigate" data-path="${esc(this._mappingsPath)}">Map a device</button>`,
      });
    return "";
  }

  _render() {
    if (!this.shadowRoot) return;
    // do not pull an open dropdown or a slider being dragged away from under the pointer
    // (or the history chart someone steps through with the arrow keys)
    // and never between pressing and releasing a button (see _pressing)
    const active = this.shadowRoot.activeElement?.tagName;
    if (
      this._dialogOpen ||
      this._pressing ||
      this._scrolling ||
      active === "SELECT" ||
      active === "INPUT" ||
      this.shadowRoot.activeElement?.classList?.contains("hist")
    ) {
      this._deferred = true;
      return;
    }
    const showMenu = this._narrow || this._hass?.dockedSidebar === "always_hidden";
    const version = this._panel?.config?.version;
    const onPage = this._view === "device" && Boolean(this._pageName);
    const onRooms = this._view === "rooms";
    const onEditor = this._view === "room";
    const onDetail = this._view === "roomdetail";
    const onSched = this._view === "schedule";
    const schedRoom = onSched ? (this._rooms?.rooms || []).find((x) => x.id === this._schedId) || null : null;
    const detail = onDetail ? this._detailRoom() : null;
    const pageTitle =
      this._page?.title || this._device(this._pageName)?.title || this._pageName || "";
    const onDevices = this._view === "overview";
    const onMappings = this._view === "mappings";
    const onMap = this._view === "mapedit";
    const attention = this._mapAttention();
    const tabs =
      onPage || onEditor || onDetail || onMap || onSched
        ? ""
        : `<div class="tabs" role="tablist">
          <button class="tab${onRooms ? " on" : ""}" role="tab" aria-selected="${onRooms}" data-action="navigate" data-path="${esc(this._roomsPath())}">Rooms</button>
          <button class="tab${onDevices ? " on" : ""}" role="tab" aria-selected="${onDevices}" data-action="navigate" data-path="${esc(this._devicesPath)}">Devices</button>
          <button class="tab${onMappings ? " on" : ""}" role="tab" aria-selected="${onMappings}" data-action="navigate" data-path="${esc(
            this._mappingsPath,
          )}">Mappings${attention ? ` <span class="tab-badge" title="${attention} need attention">${attention}</span>` : ""}</button>
        </div>`;
    // the view first: the editor makes its draft, which the toolbar shows
    const view = onPage
      ? this._devicePage()
      : onMappings
        ? this._mappingsView()
        : onMap
          ? this._mapEditor()
          : onRooms
          ? this._roomsView()
          : onEditor
            ? this._roomEditor()
            : onDetail
              ? this._roomDetail()
              : onSched
                ? this._schedulePage()
                : this._overview();
    const draft = onEditor ? this._edit?.draft : null;
    const invalid = !draft || !this._draftName() || Boolean(this._thresholdError()) || this._edit.saving;
    const counted = detail || schedRoom;
    const detailCount = counted
      ? [
          counted.purifiers.length ? `${counted.purifiers.length} purifier${counted.purifiers.length > 1 ? "s" : ""}` : "",
          (counted.humidifiers || []).length
            ? `${counted.humidifiers.length} humidifier${counted.humidifiers.length > 1 ? "s" : ""}`
            : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
    const schedOn = schedRoom ? this._schedOn(schedRoom) : false;
    // the theme's light or dark mode: a few colours of our own follow it
    this.toggleAttribute("dark", Boolean(this._hass?.themes?.darkMode));
    const haDevice = onPage && this._page?.id ? `/config/devices/device/${this._page.id}` : null;
    // a list scrolled by hand stays where it was: Home Assistant's updates render often
    const kept = this._keepScroll();
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <div class="toolbar">
        ${
          showMenu
            ? `<button class="icon-btn" data-action="menu" aria-label="Menu">${icon("menu")}</button>`
            : ""
        }${
          onPage
            ? `<button class="icon-btn back" data-action="navigate" data-path="${esc(this._devicesPath)}" aria-label="All devices" title="All devices">${icon("back")}</button>`
            : onMap
              ? `<button class="icon-btn back" data-action="navigate" data-path="${esc(this._mappingsPath)}" aria-label="All mappings" title="All mappings">${icon("back")}</button>`
            : onEditor && draft?.id
              ? `<button class="icon-btn back" data-action="navigate" data-path="${esc(this._roomsPath(encodeURIComponent(draft.id)))}" aria-label="Back to the room" title="Back to the room">${icon("back")}</button>`
              : onSched
                ? `<button class="icon-btn back" data-action="navigate" data-path="${esc(this._roomsPath(encodeURIComponent(this._schedId)))}" aria-label="Back to the room" title="Back to the room">${icon("back")}</button>`
              : onEditor || onDetail
                ? `<button class="icon-btn back" data-action="navigate" data-path="${esc(this._roomsPath())}" aria-label="All rooms" title="All rooms">${icon("back")}</button>`
                : ""
        }
        <div class="title">${
          onPage
            ? esc(pageTitle)
            : onMap
                ? `${esc(this._map?.title || "Device")}<div class="subtitle">Mapping</div>`
                : onEditor
              ? `${esc(this._draftName() || (draft?.id ? "Room" : "New room"))}<div class="subtitle">Room</div>`
              : detail
                ? `${esc(detail.name)}<div class="subtitle">Room${detailCount ? ` · ${esc(detailCount)}` : ""}</div>`
                : onSched
                  ? `Schedule<div class="subtitle">${esc(schedRoom?.name || "Room")}${detailCount ? ` · ${esc(detailCount)}` : ""}</div>`
                  : "Room Climate"
        }</div>
        ${
          onSched && this._sched?.draft
            ? `<label class="sc-en tb-switch">${this._schedBusyHtml(this._schedId) || (schedOn ? "On" : "Off")} <button class="switch${schedOn ? " on" : ""}" role="switch" aria-checked="${schedOn}" aria-label="Schedule on"${
                this._schedBusy?.has(this._schedId) ? " disabled" : ""
              } ${schedOp(
                "enable",
                { room: this._schedId, value: String(!schedOn) },
              )}><span></span></button></label>`
            : ""
        }
        ${
          detail
            ? `<button class="tb-btn" data-action="navigate" data-path="${esc(
                this._roomsPath(`${encodeURIComponent(detail.id)}/edit`),
              )}" title="Edit the room">${icon("pencil")}<span>Edit room</span></button>`
            : ""
        }
        ${
          draft?.id
            ? `<button class="tb-btn" data-action="ed-delete" title="Delete this room">${icon("delete")}<span>Delete room</span></button>`
            : ""
        }${
          draft
            ? `<button class="tb-btn strong" data-action="ed-save" ${invalid ? "disabled" : ""} title="Save the room">${icon(
                "check",
              )}<span>Save</span></button>`
            : ""
        }
        ${onMap ? this._mapToolbar() : ""}
        ${
          haDevice
            ? `<button class="tb-btn" data-action="navigate" data-path="${esc(haDevice)}" title="The Home Assistant device page: every entity">${icon(
                "open",
              )}<span>Device page</span></button>`
            : ""
        }
      </div>
      <div class="content">
        ${
          version && LOADED_VERSION && version !== LOADED_VERSION
            ? `<div class="notice">${esc(updatedText(version, LOADED_VERSION))} <button class="btn primary" data-action="reload">Reload this page</button></div>`
            : ""
        }
        ${tabs}
        ${view}
        <div class="footer muted">Room Climate${version ? ` ${esc(versionOf(version))}` : ""}</div>
      </div>`;
    if (this._hass) {
      this._seen = {};
      for (const entityId of this._watched()) this._seen[entityId] = this._hass.states[entityId];
    }
    this._restoreScroll(kept);
    this._bindHistory();
    if (this._edit?.focusSearch) {
      this._edit.focusSearch = false;
      this.shadowRoot.querySelector?.(".sp-search")?.focus();
    }
  }

  // The scroll positions of the parts that scroll on their own (the sensor
  // picker, a menu, the log, a wide table), to put back after a render of
  // the same view. Matched by class and order.
  _keepScroll() {
    const els = this.shadowRoot.querySelectorAll?.(SCROLLERS) || [];
    return {
      view: this._view,
      list: [...els].map((el) => ({ cls: el.className, top: el.scrollTop, left: el.scrollLeft })),
    };
  }

  _restoreScroll(kept) {
    if (kept.view !== this._view || !kept.list.some((k) => k.top || k.left)) return;
    const els = [...(this.shadowRoot.querySelectorAll?.(SCROLLERS) || [])];
    els.forEach((el, i) => {
      const k = kept.list[i];
      if (!k || k.cls !== el.className) return;
      if (k.top) el.scrollTop = k.top;
      if (k.left) el.scrollLeft = k.left;
    });
  }

  _overview() {
    const devices = this._data?.devices || [];
    const status = this._devicesStatus();
    if (status) return status;
    // air purifiers and humidifiers each under a heading of their own
    const kinds = byKind(devices);
    const cards = kinds
      .map(
        ([heading, list]) =>
          `${kinds.length > 1 ? `<h3 class="ov-kind">${esc(heading)}</h3>` : ""}<div class="overview">${list
            .map((d) => (d.kind === "thermostat" ? this._thermostatCard(d) : this._deviceCard(d)))
            .join("")}</div>`,
      )
      .join("");
    return `${this._overviewSummary(devices)}${cards}${this._addDeviceCard()}`;
  }

  // "2 running · 4 off · 1 offline", and the device with the worst air
  _overviewSummary(devices) {
    let running = 0;
    let off = 0;
    let offline = 0;
    let worst = null;
    const tanks = [];
    for (const d of devices) {
      // its fan, or a mapped humidifier's own humidifier entity
      const fan = this._dfan(d) || this._dstate(d, "humidifier.humidifier");
      if (!fan) continue;
      if (this._isOffline(d, fan)) {
        offline++;
        continue;
      }
      if (fan.state === "on") running++;
      else off++;
      const water = this._water(d);
      if (water)
        tanks.push(
          `<span><span class="low-water">${water}</span>: <a href="${esc(this._devicePath(d.name))}" data-action="navigate" data-path="${esc(
            this._devicePath(d.name),
          )}">${esc(d.title)}</a></span>`,
        );
      const pm = this._dstate(d, "sensor.pm25");
      const value = this._usable(pm) ? parseFloat(pm.state) : NaN;
      if (Number.isFinite(value) && (!worst || value > worst.value)) worst = { d, value, unit: pm.attributes.unit_of_measurement };
    }
    if (!running && !off && !offline) return "";
    const counts = [
      `<b>${running} running</b>`,
      `${off} off`,
      offline ? `<span class="bad">${offline} offline</span>` : "",
    ].filter(Boolean);
    // only worth a mention when the air is not good (above the WHO day limit)
    const air =
      worst && worst.value > 15
        ? `<span>Worst air: <a href="${esc(this._devicePath(worst.d.name))}" data-action="navigate" data-path="${esc(
            this._devicePath(worst.d.name),
          )}">${esc(worst.d.title)}</a> · PM2.5 ${esc(formatNumber(Math.round(worst.value)))}${
            worst.unit ? ` ${esc(worst.unit)}` : ""
          }</span>`
        : "";
    return `<div class="ov-summary">${`<span>${counts.join(" · ")}</span>`}${tanks.join("")}${air}</div>`;
  }

  _isOffline(d, fan) {
    return d.online === false || (fan && !this._usable(fan) && fan.state !== "off");
  }

  // a device's state for a controls key, from the subscription's mapping
  _dstate(d, key) {
    const entityId = d.controls?.[key];
    return entityId ? this._hass?.states?.[entityId] || null : null;
  }

  // "Tank out", "Tank empty" or "": empty also after the unit has switched
  // itself off for it, which the humidifier entity remembers
  _water(d) {
    if (!d) return "";
    if (this._dstate(d, "binary_sensor.tank_removed")?.state === "on") return "Tank out";
    const remembered = d.humidifier && this._hass?.states?.[d.humidifier]?.attributes?.out_of_water === true;
    return remembered || this._dstate(d, "binary_sensor.water_tank_empty")?.state === "on" ? "Tank empty" : "";
  }

  // its fan: a purifier's, or a humidifier's (power, mode and mist level)
  _dfan(d) {
    return this._dstate(d, "fan.fan") || this._dstate(d, "fan.humidifier");
  }

  // A device's card: on the Devices tab, and in its room (`inRoom`) without
  // its readings (the room shows them) and with a humidifier's own target.
  _deviceCard(d, { inRoom = false } = {}) {
    const fan = this._dfan(d);
    // a mapped humidifier with no fan of ours: its humidifier entity
    const hum = fan ? null : this._dstate(d, "humidifier.humidifier");
    const on = (fan || hum)?.state === "on";
    const offline = this._isOffline(d, fan || hum);
    // power, its mode, the mode's options: one row at the card's foot
    const row = fan || hum ? this._devRow(d, (key) => this._dstate(d, key), { name: d.title, offline }) : "";
    const controls = row ? `<div class="dc-controls">${row}</div>` : "";
    const timerLeft =
      timerLeftMinutes(this._dstate(d, "text_sensor.timer_duration_remaining"));
    // the AQI dot: from the 1-4 level (air quality 0-3), else from the Eleva's index
    const levelSt = this._dstate(d, "sensor.aqi");
    const indexSt = this._dstate(d, "sensor.aqi_index");
    const dotLevel = this._usable(levelSt)
      ? aqiLevel(levelSt.state)
      : this._usable(indexSt)
        ? aqiIndexLevel(indexSt.state)
        : null;
    const stat = (key, label, type, dot) => {
      const st = this._dstate(d, key);
      if (!st) return "";
      const ok = this._usable(st) && !offline;
      // the AQI as its word and dot, never a number
      const aqi = type === "aqi";
      const value = !ok ? "—" : aqi ? indexWord(dot) || "—" : formatNumber(Math.round(parseFloat(st.state)));
      const unit = aqi ? "" : st.attributes.unit_of_measurement || "";
      return stile(type, value, unit, label, { dot: ok && aqi ? dot : null, off: !ok });
    };
    const aqiKey = levelSt || d.controls?.["sensor.aqi"] ? "sensor.aqi" : "sensor.aqi_index";
    const stats = [
      stat("sensor.pm25", "PM2.5", "pm25"),
      stat(aqiKey, "AQI", "aqi", dotLevel),
      stat("sensor.current_cadr", "CADR", "cadr"),
      stat("sensor.humidity", "Humidity", "humidity"),
      stat("number.humidity_target", "Target", "target"),
    ];
    // a humidifier entity's own humidity and target, where no sensor or number has them
    const humStat = (attr, label, type) => {
      const value = Number(hum?.attributes?.[attr]);
      return Number.isFinite(value)
        ? stile(type, offline ? "—" : formatNumber(Math.round(value)), "%", label, { off: offline })
        : "";
    };
    if (hum) {
      if (!stats[3]) stats[3] = humStat("current_humidity", "Humidity", "humidity");
      if (!stats[4]) stats[4] = humStat("humidity", "Target", "target");
    }
    const statsHtml = stats.join("");
    // under the name: model and filter; a line below: timer, update, offline and group
    const life = this._filterLife(d);
    const filter =
      life != null && !offline
        ? (() => {
            const value = Math.max(0, Math.min(100, life));
            const lvl = value < 10 ? "bad" : value < 25 ? "low" : "good";
            return `<span class="dc-filter ${lvl}" title="Filter ${Math.round(value)} % left">${icon(
              "filter",
            )}<span class="bar"><span style="width:${value}%"></span></span>${Math.round(value)} %</span>`;
          })()
        : "";
    const water = offline ? "" : this._water(d);
    const flags = [
      water ? `<span class="chip warning">${water}</span>` : "",
      timerLeft > 0 && on && !offline ? `<span class="chip info">Off in ${esc(formatMinutes(timerLeft))}</span>` : "",
      offline ? `<span class="chip bad-chip"><span class="dot-i"></span>Offline</span>` : "",
      d.source === "mapped"
        ? `<span class="chip info" title="Mapped by hand: its entities are picked in Room Climate">Mapped</span>`
        : "",
      byProfile(d.source)
        ? `<span class="chip info" title="Found by the ${esc(profileName(d.source))} profile">${esc(profileName(d.source))}</span>`
        : "",
    ].join("");
    const groupChip = inRoom ? "" : this._roomChip(d);
    // at the top right: a firmware update (Levoit ESPHome builds and installs it: its page)
    const update =
      this._updateDue(d) && !offline
        ? d.source === "levoit_esphome"
          ? `<button class="chip warning chip-btn dc-update" data-action="navigate" data-path="/levoit-esphome/config" title="Open Levoit ESPHome's Updates &amp; config">Update</button>`
          : `<span class="chip warning dc-update" title="A firmware update is available: see its page">Update</span>`
        : "";
    const path = this._devicePath(d.name);
    return `<div class="dcard${on && !offline ? " on" : ""}${offline ? " offline" : ""}" role="link" tabindex="0" data-action="navigate" data-path="${esc(
      path,
    )}" aria-label="${esc(d.title)}: open its page">
      <div class="dc-top">
        ${deviceTile(d.model || (d.kind === "humidifier" ? "humidifier" : null), d.photo_url)}
        <div class="dc-name">
          <div class="name">${esc(d.title)}</div>
          <div class="dc-sub"><span>${esc(
            d.model ||
              (d.source === "levoit_esphome" || d.source === "levoit_vesync"
                ? "Levoit"
                : d.kind === "humidifier"
                  ? "Humidifier"
                  : "Purifier"),
          )}</span>${filter ? `<span aria-hidden="true">·</span>${filter}` : ""}</div>${
            flags || groupChip ? `<div class="dc-flags">${flags}${groupChip}</div>` : ""
          }
        </div>
        ${update}
      </div>
      ${statsHtml && !inRoom ? `<div class="stiles">${statsHtml}</div>` : ""}
      ${controls}
    </div>`;
  }

  // A thermostat as its climate entity and sensor roles say: what it reads,
  // what it is set to and what it is doing. `get`: controls key -> state.
  _thermo(get) {
    const climate = get("climate.climate");
    const a = climate?.attributes || {};
    const num = (v) => {
      const n = typeof v === "number" ? v : parseFloat(v);
      return Number.isFinite(n) ? n : null;
    };
    const sensor = (key) => {
      const st = get(key);
      return this._usable(st) ? num(st.state) : null;
    };
    const text = (key) => {
      const st = get(key);
      return this._usable(st) ? st.state : null;
    };
    const heating = get("binary_sensor.heating");
    const usable = climate ? this._usable(climate) : true;
    return {
      climate,
      usable,
      mode: climate ? (usable ? climate.state : null) : text("sensor.mode"),
      action:
        (usable ? a.hvac_action : null) ??
        text("sensor.hvac_action") ??
        (heating?.state === "on" ? "heating" : heating?.state === "off" ? "idle" : null),
      current: (usable ? num(a.current_temperature) : null) ?? sensor("sensor.current_temperature"),
      target: (usable ? num(a.temperature) : null) ?? sensor("sensor.target_temperature") ?? sensor("number.target_temperature"),
      low: usable ? num(a.target_temp_low) : null,
      high: usable ? num(a.target_temp_high) : null,
      humidity: sensor("sensor.humidity") ?? (usable ? num(a.current_humidity) : null),
      preset: usable && a.preset_mode && a.preset_mode !== "none" ? a.preset_mode : null,
      fan: usable ? a.fan_mode || null : null,
      unit: this._hass?.config?.unit_system?.temperature || "°C",
    };
  }

  // "21 °C", "20–24 °C" or "": the target, or the range in heat and cool
  _thermoTarget(t) {
    const deg = (v) => formatNumber(Math.round(v * 10) / 10);
    if (t.low != null && t.high != null) return `${deg(t.low)}–${deg(t.high)} ${t.unit}`;
    return t.target != null ? `${deg(t.target)} ${t.unit}` : "";
  }

  // what a thermostat is doing, in one word: Offline, Off, Heating, Idle, its mode
  _thermoStatus(t, offline) {
    if (offline) return "Offline";
    if (t.mode === "off") return "Off";
    return hvacAction(t.action) || hvacMode(t.mode) || "On";
  }

  _thermoOffline(d, t) {
    return d.online === false || !t.usable;
  }

  // Devices card of a thermostat. In its room (`inRoom`) without its readings,
  // and with its controls (`extra`): an A/C unit's, or the main thermostat's.
  _thermostatCard(d, { inRoom = false, extra = "" } = {}) {
    const t = this._thermo((key) => this._dstate(d, key));
    const offline = this._thermoOffline(d, t);
    const status = this._thermoStatus(t, offline);
    const active = !offline && ["heating", "preheating", "cooling", "drying"].includes(t.action);
    const stat = (value, label, type, unit) =>
      value == null || value === "" ? "" : stile(type, offline ? "—" : value, unit, label, { off: offline });
    const deg = (v) => (v == null ? null : formatNumber(Math.round(v * 10) / 10));
    const valve = this._dstate(d, "sensor.valve_position");
    const stats = [
      stat(deg(t.current), "Now", "temperature", t.unit),
      stat(this._thermoTarget(t).replace(` ${t.unit}`, ""), "Target", "target", t.unit),
      stat(t.humidity == null ? null : formatNumber(Math.round(t.humidity)), "Humidity", "humidity", "%"),
      this._usable(valve) ? stat(formatNumber(Math.round(parseFloat(valve.state))), "Valve", "valve", "%") : "",
    ].join("");
    const flags = [
      offline ? `<span class="chip bad-chip"><span class="dot-i"></span>Offline</span>` : "",
      !offline && t.mode && t.mode !== "off" ? `<span class="chip info">${esc(hvacMode(t.mode))}</span>` : "",
      this._dstate(d, "binary_sensor.window_open")?.state === "on" ? `<span class="chip warning">Window open</span>` : "",
      byProfile(d.source)
        ? `<span class="chip info" title="Found by the ${esc(profileName(d.source))} profile">${esc(profileName(d.source))}</span>`
        : "",
    ].join("");
    const sub = [d.maker, d.device_model].filter(Boolean).join(" ") || (d.options?.type === "ac" ? "A/C unit" : "Thermostat");
    const to = inRoom && !offline && t.mode !== "off" ? this._thermoTarget(t) : "";
    const path = this._devicePath(d.name);
    return `<div class="dcard thermo${active ? " on" : ""}${offline ? " offline" : ""}" role="link" tabindex="0" data-action="navigate" data-path="${esc(
      path,
    )}" aria-label="${esc(d.title)}: open its page">
      <div class="dc-top">
        ${deviceTile(thermoShape(d), null)}
        <div class="dc-name">
          <div class="name">${esc(d.title)}</div>
          <div class="dc-sub"><span>${esc(sub)}</span><span aria-hidden="true">·</span><span>${esc(status)}${
            to ? ` · to ${esc(to)}` : ""
          }</span></div>
          ${flags ? `<div class="dc-flags">${flags}</div>` : ""}
        </div>
      </div>
      ${stats && !inRoom ? `<div class="stiles">${stats}</div>` : ""}
      ${extra ? `<div class="dc-controls">${extra}</div>` : ""}
    </div>`;
  }

  // --- rooms -------------------------------------------------------------------------
  // Routes: "" (and /rooms) the list, /rooms/<id> a room's page,
  // /rooms/<id>/edit the editor, /rooms/new[/<area_id>] a new room.

  async _subscribeRooms() {
    this._roomsSubscribing = true;
    try {
      this._roomsUnsub = this._hass.connection.subscribeMessage(
        (data) => {
          this._rooms = data;
          this._roomsError = null;
          if (this._view === "room") this._schedulePreview(1000);
          // the Devices cards and device pages show a room's status: render
          // them when that changed, not on every reading
          const sig = JSON.stringify(
            (data.rooms || []).map((r) => [
              r.id,
              r.name,
              r.enabled,
              r.aq_mode,
              r.hum_enabled,
              r.hum_mode,
              r.hum_target,
              r.state?.status,
              r.state?.level,
              r.state?.reason,
              r.state?.humidity?.status,
              r.state?.humidity?.level,
              (r.state?.members || []).map((m) => [m.entity_id, m.in_control, m.paused_until]),
              (r.state?.humidity?.units || []).map((m) => [m.entity_id, m.in_control, m.paused_until]),
            ]),
          );
          const changed = sig !== this._roomsSig;
          this._roomsSig = sig;
          if (ROOM_VIEWS.has(this._view) || changed) this._render();
        },
        { type: "room_climate/rooms/subscribe" },
      );
      await this._roomsUnsub;
    } catch (err) {
      this._roomsUnsub = null;
      this._roomsError = err?.message || String(err);
      this._render();
    } finally {
      this._roomsSubscribing = false;
    }
  }

  _roomsPath(rest = "") {
    return `${this._base}/rooms${rest ? `/${rest}` : ""}`;
  }

  _purifier(entityId) {
    return (this._rooms?.purifiers || []).find((p) => p.entity_id === entityId) || null;
  }

  // a Levoit humidifier by its humidifier entity (null for an on/off unit)
  _humidifierInfo(entityId) {
    return (this._rooms?.humidifiers || []).find((h) => h.entity_id === entityId) || null;
  }

  // a thermostat or A/C unit that can be in a room, by device id
  _thermoInfo(deviceId) {
    return (this._rooms?.thermostats || []).find((t) => t.device_id === deviceId) || null;
  }

  _degrees(value) {
    const unit = this._hass?.config?.unit_system?.temperature || "°C";
    return value == null ? "" : `${formatNumber(Math.round(value * 10) / 10)} ${unit}`;
  }

  // a room's main thermostat or A/C unit in a few words: "Heating · to 21 °C"
  _thermoUnitState(u) {
    if (!u.online) return "Offline";
    if (u.mode === "off") return "Off";
    const target =
      u.target_low != null && u.target_high != null
        ? `${formatNumber(u.target_low)}–${this._degrees(u.target_high)}`
        : this._degrees(u.target);
    return [hvacAction(u.action) || hvacMode(u.mode), target ? `to ${target}` : ""].filter(Boolean).join(" · ");
  }

  // the room's heating in a line: its reading and target, a change by hand, the A/C units
  _heatLine(heat) {
    const main = heat.thermostat;
    const parts = [];
    if (heat.current != null) parts.push(`${this._degrees(heat.current)} now`);
    if (main && heat.state !== "off") {
      const target =
        heat.target_low != null && heat.target_high != null
          ? `${formatNumber(heat.target_low)}–${this._degrees(heat.target_high)}`
          : this._degrees(heat.target);
      if (target) parts.push(`set to ${target}`);
    }
    if (heat.override)
      parts.push(heat.override_until ? `changed by hand until ${this._time(heat.override_until)}` : "changed by hand");
    const acs = heat.ac_units || [];
    if (acs.length)
      parts.push(
        acs.length === 1
          ? `A/C ${lowerFirst(this._thermoUnitState(acs[0]))}`
          : `${acs.filter((u) => u.online && u.mode !== "off").length} of ${acs.length} A/C units on`,
      );
    if (!main && !acs.length) parts.push("Its thermostats are gone");
    return parts.join(" · ");
  }

  // the room's thermostat and A/C units: [title, state, active, device page name]
  _thermoMembers(r) {
    const heat = r.state?.heating;
    const units = heat ? [heat.thermostat, ...(heat.ac_units || [])].filter(Boolean) : [];
    return units.map((u) => [
      u.title,
      this._thermoUnitState(u),
      u.online && ["heating", "preheating", "cooling"].includes(u.action),
      this._thermoInfo(u.device_id)?.name,
      u,
    ]);
  }

  _areaName(areaId) {
    return (areaId && this._hass?.areas?.[areaId]?.name) || "";
  }

  _friendly(entityId) {
    return this._hass?.states?.[entityId]?.attributes?.friendly_name || entityId;
  }

  _offline(entityId) {
    const st = this._hass?.states?.[entityId];
    return !st || st.state === "unavailable" || st.state === "unknown";
  }

  // speed n of a purifier as its panel names it: with the top_speed_turbo
  // option its top speed is Turbo (the Eleva's level 4, the Everest Air's
  // Turbo preset after its 3 speeds)
  _speedLabel(p, n) {
    return p?.top_speed_turbo && n === (p.speeds || 4) ? "Turbo" : String(n);
  }

  // a purifier's step as the editor names it: Off, Sleep or its speed
  _stepLabel(p, step) {
    if (step === "off") return "Off";
    if (step === "sleep") return "Sleep";
    return step == null ? "—" : this._speedLabel(p, step);
  }

  // a humidifier's step: Off, Sleep or Mist n
  _mistLabel(step) {
    if (step === "off") return "Off";
    if (step === "sleep") return "Sleep";
    return step == null ? "—" : `Mist ${step}`;
  }

  // what a purifier does right now: Off, Manual · 3, Auto, Offline
  _memberState(entityId, member) {
    if (this._offline(entityId)) return "Offline";
    if (member?.paused_until) return `Changed by hand · until ${this._time(member.paused_until)}`;
    const st = this._hass.states[entityId];
    if (st.state !== "on") return "Off";
    const preset = st.attributes.preset_mode;
    if ((st.attributes.preset_modes || []).length && preset && preset !== "Manual") return preset;
    const step = Number(st.attributes.percentage_step) || 25;
    const n = Math.round((Number(st.attributes.percentage) || 0) / step);
    return `Manual · ${this._speedLabel(this._purifier(entityId), n)}`;
  }

  // what a humidifier does right now: Off, Mist 3, Auto, On, Tank empty, Offline
  _unitState(entityId, unit) {
    const info = this._humidifierInfo(entityId);
    const fan = info?.fan || entityId;
    if (this._offline(fan)) return "Offline";
    if (unit?.paused_until) return `Changed by hand · until ${this._time(unit.paused_until)}`;
    const d = info ? this._device(info.name) : null;
    const water = this._water(d);
    if (water) return water;
    const st = this._hass.states[fan];
    if (st.state !== "on") return "Off";
    if (!info) return "On";
    const preset = st.attributes.preset_mode;
    if (preset && preset !== "Manual") return preset;
    const step = Number(st.attributes.percentage_step) || 100 / (info.speeds || 9);
    return `Mist ${Math.round((Number(st.attributes.percentage) || 0) / step)}`;
  }

  // the purifiers' speeds as bars, of the one with the most speeds: the speed
  // it runs at for the room's level filled (Sleep the first bar half), the
  // ones its profile never reaches (Normal's highest, Quiet's two highest) light
  _speedBars(purifiers, mode, level, ranges) {
    const p = purifiers
      .map((m) => this._purifier(m))
      .filter(Boolean)
      .sort((a, b) => (b.speeds || 4) - (a.speeds || 4))[0] || { speeds: 4 };
    const rng = ranges?.[p.entity_id] || {};
    const count = Math.max(1, p.speeds || 4);
    const profile = PROFILE_TOPS[mode] ? mode : "fast";
    const range = memberRange(p, rng, { drop: PROFILE_DROP[profile] || 0 });
    const high = typeof range.high === "number" ? range.high : 0;
    const step = mode === "off" || !level ? null : purifierStep(level, p, rng, profile);
    const speed = typeof step === "number" ? step : 0;
    const bars = Array.from(
      { length: count },
      (_, i) =>
        `<i${i < speed ? ' class="f"' : i === 0 && step === "sleep" ? ' class="half"' : i >= high ? ' class="cap"' : ""}></i>`,
    ).join("");
    const now = step == null ? "Not running" : step === "sleep" ? "Sleep" : step === "off" ? "Off" : `Speed ${speed} of ${count}`;
    const top = high < count ? `, ${AQ_WORDS[profile]} up to ${high}` : "";
    return `<span class="lvl" role="img" aria-label="${esc(now + top)}">${bars}</span>`;
  }

  _levelBars(level, max, cls = "f") {
    const bars = Array.from({ length: max }, (_, i) => `<i${i < level ? ` class="${cls}"` : ""}></i>`).join("");
    return `<span class="lvl" role="img" aria-label="${level ? `Level ${level} of ${max}` : "Not running"}">${bars}</span>`;
  }

  // what the backend takes: the config without its state; sensors picked from
  // the devices are picked again there, so only the user's own are sent
  _roomPayload(r) {
    const { state, entities, ...rest } = r;
    return { ...rest, sensors: (rest.sensors || []).filter((s) => s.source === "manual") };
  }

  // change a room's settings: one field, or several as an object
  async _setRoom(id, field, value) {
    const r = (this._rooms?.rooms || []).find((x) => x.id === id);
    if (!r) return;
    const changes = typeof field === "object" ? field : { [field]: value };
    try {
      await this._hass.callWS({ type: "room_climate/rooms/save", room: { ...this._roomPayload(r), ...changes } });
    } catch (err) {
      this._toast(`${r.name}: ${err.message || err}`);
    }
  }

  async _dismissArea(areaId) {
    try {
      await this._hass.callWS({ type: "room_climate/rooms/dismiss", area_id: areaId });
    } catch (err) {
      this._toast(`${err.message || err}`);
    }
  }

  _roomsStatus() {
    if (this._roomsError)
      return `<div class="card empty"><p class="bad">${esc(this._roomsError)}</p>
        <button class="btn" data-action="rooms-retry">Try again</button></div>`;
    if (!this._rooms) return `<div class="card empty loading"><span class="spinner"></span> Loading…</div>`;
    return "";
  }

  _roomsView() {
    const status = this._roomsStatus();
    if (status) return status;
    const { rooms } = this._rooms;
    const head = `<div class="page-head">
        <span class="muted grp-intro">A room is one of your Home Assistant areas. It keeps its air clean and its humidity at the target with the purifiers and humidifiers you give it.</span>
        <span class="spacer"></span>
        <button class="btn primary" data-action="navigate" data-path="${esc(this._roomsPath("new"))}">${icon("plus")}New room</button>
      </div>`;
    const body = rooms.length
      ? `<div class="groups rooms">${rooms.map((r) => this._roomCard(r)).join("")}</div>`
      : emptyState({
          iconName: "home",
          heading: "No rooms yet",
          text: "Create a room for an area with a purifier or humidifier. The room runs them on the sensors of the area.",
          actions: `<button class="btn primary" data-action="navigate" data-path="${esc(this._roomsPath("new"))}">${icon("plus")}New room</button>`,
        });
    return `${head}${body}${this._suggestions()}`;
  }

  // the room a purifier or humidifier is in
  _roomOf(entityId) {
    if (!entityId) return null;
    return (
      (this._rooms?.rooms || []).find(
        (r) => r.purifiers.includes(entityId) || (r.humidifiers || []).includes(entityId),
      ) || null
    );
  }

  // the air control's mode, with Off for the control switched off
  _aqMode(r) {
    return r.enabled ? r.aq_mode : "off";
  }

  _humMode(r) {
    return r.hum_enabled ? r.hum_mode : "off";
  }

  _aqPill(r) {
    const st = r.state || {};
    const mode = this._aqMode(r);
    const level = st.level || 0;
    const [kind, text] =
      mode === "off"
        ? ["paused", "Off · purifiers off"]
        : mode === "manual"
          ? r.manual_level
            ? ["act", `Manual · speed ${r.manual_level}`]
            : ["paused", "Manual · hands off"]
          : st.status === "override"
            ? ["act", `Level ${level} of ${MAX_LEVEL} · set on the fan`]
            : level > 0
              ? ["act", `${AQ_WORDS[mode]} · level ${level} of ${MAX_LEVEL}`]
              : st.status === "no_sensors"
                ? ["warn", "No sensor values"]
                : ["watch", `${AQ_WORDS[mode]} · watching`];
    return `<span class="pill ${kind}"><i></i>${esc(text)}</span>`;
  }

  _aqReason(r) {
    const st = r.state || {};
    const mode = this._aqMode(r);
    if (mode === "off") return "";
    if (mode === "manual")
      return r.manual_level
        ? `All purifiers at level ${r.manual_level}, each on its own speed for it`
        : "Each purifier runs as you set it";
    if ((st.level || 0) > 0) return st.reason || "";
    if (st.status === "no_sensors")
      return r.sensors.some((s) => AIR_TYPES.includes(s.type))
        ? "None of its air sensors has a value right now"
        : "No air sensors: add one in the editor";
    return "Waiting for sensor values · purifiers run on their own";
  }

  _humPill(r) {
    const h = r.state?.humidity || {};
    const mode = this._humMode(r);
    const level = h.level || 0;
    const [kind, text] =
      mode === "off"
        ? ["paused", "Off · humidifiers off"]
        : mode === "manual"
          ? r.hum_manual_level
            ? ["act", `Manual · mist ${r.hum_manual_level}`]
            : ["paused", "Manual · hands off"]
          : level > 0
            ? ["act", `Humidifying · level ${level} of 4`]
            : h.status === "no_sensors"
              ? ["warn", "No humidity value"]
              : ["watch", "Target reached"];
    return `<span class="pill ${kind}"><i></i>${esc(text)}</span>`;
  }

  _humReason(r) {
    const h = r.state?.humidity || {};
    const mode = this._humMode(r);
    if (mode === "off") return "";
    if (mode === "manual")
      return r.hum_manual_level
        ? `All humidifiers at level ${r.hum_manual_level}, each on its own mist for it`
        : "Each humidifier runs as you set it";
    return h.reason || "";
  }

  // Devices card: the room the device is in, tinted while the room runs it
  _roomChip(d) {
    const r = this._roomOf(d.controls?.["fan.fan"]) || this._roomOf(d.humidifier);
    if (!r) return "";
    const isPurifier = r.purifiers.includes(d.controls?.["fan.fan"]);
    const active = isPurifier
      ? r.enabled && (r.state?.level || 0) > 0
      : r.hum_enabled && (r.state?.humidity?.level || 0) > 0;
    const path = this._roomsPath(encodeURIComponent(r.id));
    return `<button class="chip group-chip${active ? " act" : ""}" data-action="navigate" data-path="${esc(
      path,
    )}" title="${esc(`Room ${r.name}${active ? ": in control" : ""}`)}">${icon("home")}${esc(r.name)}</button>`;
  }

  // device page: which room runs this device, and what a change here does
  _roomBanner() {
    const fan = this._page?.controls?.["fan.fan"];
    const unit = this._device(this._pageName)?.humidifier;
    const r = this._roomOf(fan) || this._roomOf(unit);
    if (!r) return "";
    const purifier = r.purifiers.includes(fan);
    const on = purifier ? r.enabled && r.aq_mode !== "manual" : r.hum_enabled && r.hum_mode !== "manual";
    const member = purifier
      ? (r.state?.members || []).find((m) => m.entity_id === fan)
      : (r.state?.humidity?.units || []).find((m) => m.entity_id === unit);
    const respect = purifier ? r.respect_manual : r.hum_respect_manual;
    const pause = purifier ? r.manual_pause_min : r.hum_manual_pause_min;
    const what = purifier ? "purifier" : "humidifier";
    const note = !on
      ? ""
      : member?.paused_until
        ? `Changed by hand: the room leaves this ${what} alone until ${this._time(member.paused_until)}.`
        : respect
          ? `A change here pauses the room for this ${what} for ${pause} minutes.`
          : `The room sets this ${what} again after a change here.`;
    const path = this._roomsPath(encodeURIComponent(r.id));
    return `<div class="card group-banner">
      <span class="gb-icon">${icon("home")}</span>
      <div class="gb-text">
        <div class="gb-title"><span>In the room <b>${esc(r.name)}</b></span>${purifier ? this._aqPill(r) : this._humPill(r)}</div>
        <div class="gb-reason">${esc(purifier ? this._aqReason(r) : this._humReason(r))}</div>
        ${note ? `<div class="hint">${esc(note)}</div>` : ""}
      </div>
      <button class="btn" data-action="navigate" data-path="${esc(path)}">Open room</button>
    </div>`;
  }

  // --- one control row everywhere: power, then the mode, then its options --------
  // `modes`: [{ value, label, hint, attrs }], attrs being the pick's action;
  // `current`: the mode's value; `opts`: the mode's options. Off greys nothing
  // out: picking a mode or an option switches it on, and while it is off no
  // option shows as picked.
  // a room's change, as the row's action
  _roomSet(r, changes) {
    return `data-action="room-set" data-id="${esc(r.id)}" data-set="${esc(JSON.stringify(changes))}"`;
  }

  // Tessera style, on the room's card and page: the icon is the power; Auto's
  // keys (its profiles, its target) pick Auto, a level picks Manual. In Auto
  // the level the room runs at is lit softly.
  _tkCtl(disc, tracks, { dim = false } = {}) {
    return `<div class="tk-ctl${dim ? " dim" : ""}" data-action="none">${disc}<div class="tk-trks">${tracks.join("")}</div></div>`;
  }

  _tkDisc(kind, ico, on, label, attrs) {
    return `<button class="tk-disc${kind ? ` ${kind}` : ""}${on ? "" : " off"}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(
      label,
    )}" ${attrs}>${icon(ico)}</button>`;
  }

  _tkTrack(label, on, buttons, aria, cls = "") {
    return `<div class="tk-trk${cls ? ` ${cls}` : ""}${on ? "" : " off"}" role="group" aria-label="${esc(aria)}">${
      label ? `<span class="tk-lab">${esc(label)}</span>` : ""
    }${buttons}</div>`;
  }

  // a track's key: `lit` on (the pick), ton (a temperature's pick), soft (Auto runs it)
  _tkKey(text, lit, attrs, aria = "") {
    const picked = lit === "on" || lit === "ton";
    return `<button class="tk-sg${lit ? ` ${lit}` : ""}" aria-pressed="${picked}"${aria ? ` aria-label="${esc(aria)}"` : ""} ${attrs}>${esc(
      text,
    )}</button>`;
  }

  // − or + beside a target (`attrs` none at a limit)
  _tkStep(sign, label, attrs) {
    return `<button class="tk-tb" aria-label="${esc(label)}" ${attrs || "disabled"}>${sign}</button>`;
  }

  // the room's purifiers: Auto in a profile, or Manual at a speed 1-4
  _roomAqRow(r) {
    const on = Boolean(r.enabled);
    const manual = r.aq_mode === "manual";
    const level = on && !manual ? r.state?.level || 0 : 0;
    const set = (changes) => this._roomSet(r, { enabled: true, ...changes });
    const profiles = AQ_PROFILES.map((p) =>
      this._tkKey(AQ_WORDS[p], on && !manual && r.aq_mode === p ? "on" : "", set({ aq_mode: p, aq_profile: p })),
    ).join("");
    const speeds = ROOM_LEVELS.map((l) =>
      this._tkKey(
        String(l),
        on && manual && r.manual_level === l ? "on" : level === l ? "soft" : "",
        set({ aq_mode: "manual", manual_level: l }),
        `Speed ${l}`,
      ),
    ).join("");
    return this._tkCtl(
      this._tkDisc("", "purifier", on, `${on ? "Switch off" : "Switch on"} the purifiers in ${r.name}`, this._roomSet(r, { enabled: !on })),
      [this._tkTrack("Auto", on, profiles, `Auto profiles for ${r.name}`), this._tkTrack("", on, speeds, `Speeds for ${r.name}`)],
    );
  }

  // the room's humidifiers: Auto to the target, or Manual at a mist level 1-4
  // (on/off ones: On)
  _roomHumRow(r) {
    const on = Boolean(r.hum_enabled);
    const manual = r.hum_mode === "manual";
    const mist = (r.humidifiers || []).some((h) => this._humidifierInfo(h));
    const level = on && !manual ? r.state?.humidity?.level || 0 : 0;
    const set = (changes) => this._roomSet(r, { hum_enabled: true, ...changes });
    const target = Number(r.hum_target) || 50;
    const to = (delta) => {
      const next = Math.min(HUM_TARGET[1], Math.max(HUM_TARGET[0], target + delta));
      return next === target ? "" : set({ hum_mode: "auto", hum_target: next });
    };
    const auto = `${this._tkStep("−", "Lower the target", to(-1))}${this._tkKey(
      `Target ${target} %`,
      on && !manual ? "on" : "",
      set({ hum_mode: "auto" }),
    )}${this._tkStep("+", "Raise the target", to(1))}`;
    const levels = (mist ? ROOM_LEVELS : [1])
      .map((l) =>
        this._tkKey(
          mist ? String(l) : "On",
          on && manual && (!mist || r.hum_manual_level === l) ? "on" : (mist ? level === l : level > 0) ? "soft" : "",
          set(mist ? { hum_mode: "manual", hum_manual_level: l } : { hum_mode: "manual" }),
          mist ? `Mist level ${l}` : "",
        ),
      )
      .join("");
    return this._tkCtl(
      this._tkDisc("h", "water", on, `${on ? "Switch off" : "Switch on"} the humidifiers in ${r.name}`, this._roomSet(r, { hum_enabled: !on })),
      [
        this._tkTrack("Auto", on, auto, `Auto for ${r.name}`),
        this._tkTrack("", on, levels, `${mist ? "Mist levels" : "Power"} for ${r.name}`),
      ],
    );
  }

  // a thermostat: power (off, or back to its last mode), its modes (Heat, Auto…)
  // and its target. Picking a mode or a target switches it on.
  _thermoRow(entityId, { step, title = "" } = {}) {
    const st = this._hass?.states?.[entityId];
    if (!st) return "";
    const usable = this._usable(st);
    const a = st.attributes || {};
    const pending = this._acPendingOf(entityId);
    const shown = (field, actual) => {
      const p = pending[field];
      return p && !p.stale && !p.error ? p.value : actual;
    };
    const mode = shown("mode", usable ? st.state : null);
    const on = Boolean(mode) && mode !== "off";
    const order = Object.keys(HVAC_MODES);
    const rank = (m) => (order.includes(m) ? order.indexOf(m) : order.length);
    const list = (a.hvac_modes || []).filter((m) => m !== "off").sort((x, y) => rank(x) - rank(y));
    this._lastHvac ||= {};
    if (on && list.includes(mode)) this._lastHvac[entityId] = mode;
    const back = list.includes(this._lastHvac[entityId]) ? this._lastHvac[entityId] : list.includes("heat") ? "heat" : list[0];
    const current = on ? mode : back;
    const ent = `data-entity="${esc(entityId)}"`;
    const power = (a.hvac_modes || []).includes("off")
      ? `data-action="ac-mode" ${ent} data-value="${on ? "off" : esc(back || "")}"`
      : `data-action="ac-power" ${ent} data-value="${on ? "off" : "on"}"`;
    const unit = this._hass?.config?.unit_system?.temperature || "°C";
    this._lastTarget ||= {};
    const actual = Number(a.temperature);
    if (a.temperature != null && Number.isFinite(actual)) this._lastTarget[entityId] = actual;
    const value = Number(shown("target", this._lastTarget[entityId]));
    let tk = null; // the target in words and the next one up or down
    if (Number.isFinite(value) && this._lastTarget[entityId] != null) {
      const stepBy = Number(a.target_temp_step) || Number(step) || (unit === "°F" ? 1 : 0.5);
      const [lo, hi] = unit === "°C" ? THERMO_TARGET_C : [-Infinity, Infinity];
      const min = Math.max(lo, Number.isFinite(Number(a.min_temp)) ? Number(a.min_temp) : -Infinity);
      const max = Math.min(hi, Number.isFinite(Number(a.max_temp)) ? Number(a.max_temp) : Infinity);
      const next = (delta) => Number((Math.round(Math.min(max, Math.max(min, value + delta)) / stepBy) * stepBy).toFixed(2));
      tk = { text: `${value.toFixed(stepBy < 1 ? 1 : 0)} ${unit}`, value, stepBy, next };
    }
    // nothing to set but power: its state in words instead
    if (!list.length && !tk) return "";
    return `${this._thermoTracks({ ent, on, current, back, list, power, tk, title, usable })}${this._acNotes(pending)}`;
  }

  // a thermostat in tracks (Tessera style): Heat (or Cool) − target +, then its
  // other modes (Auto: its own schedule). A target or a mode switches it on.
  _thermoTracks({ ent, on, current, back, list, power, tk, title, usable }) {
    const withTarget = list.filter((m) => ["heat", "cool", "heat_cool"].includes(m));
    const tMode = withTarget.includes(current) ? current : withTarget.includes(back) ? back : withTarget[0];
    const lit = (m) => (!on || current !== m ? "" : ["cool", "dry", "fan_only"].includes(m) ? "on" : "ton");
    const mode = (m) => `data-action="ac-mode" ${ent} data-value="${esc(m)}"`;
    const tracks = [];
    let rest = list;
    if (tk && tMode) {
      const inMode = on && current === tMode;
      const step = (delta, sign, label) => {
        const n = tk.next(delta);
        return this._tkStep(
          sign,
          label,
          n === tk.value ? "" : `data-action="thermo-target" ${ent} data-value="${n}"${inMode ? "" : ` data-mode="${esc(tMode)}"`}`,
        );
      };
      tracks.push(
        this._tkTrack(
          hvacMode(tMode),
          on,
          `${step(-tk.stepBy, "−", "Lower the target temperature")}${this._tkKey(`Target ${tk.text}`, lit(tMode), mode(tMode))}${step(
            tk.stepBy,
            "+",
            "Raise the target temperature",
          )}`,
          `${hvacMode(tMode)} to a target`,
        ),
      );
      rest = list.filter((m) => m !== tMode);
    }
    if (rest.length)
      tracks.push(
        this._tkTrack(
          "",
          on,
          rest.map((m) => this._tkKey(m === "auto" ? "Auto · its schedule" : hvacMode(m), lit(m), mode(m))).join(""),
          `Modes of ${title || "the thermostat"}`,
        ),
      );
    return this._tkCtl(
      this._tkDisc("t", "thermometer", on, `${on ? "Switch off" : "Switch on"} ${title || "the thermostat"}`, power),
      tracks,
      { dim: !usable },
    );
  }

  // a purifier or humidifier, Tessera style: the disc is the power; its own
  // modes as keys (a humidifier's Auto with its target, − and +); a speed (mist
  // level) picks Manual, the speed it runs at in another mode lit softly. The
  // purifier's Auto preference is on its page (Automatic). `get`: controls key -> state.
  _devRow(dev, get, { name, offline = false } = {}) {
    const fan = get("fan.fan") || get("fan.humidifier");
    const hum = fan ? null : get("humidifier.humidifier");
    const ent = fan || hum;
    if (!ent) return "";
    const humid = dev?.kind === "humidifier" || Boolean(get("fan.humidifier")) || Boolean(hum);
    const on = ent.state === "on";
    const a = ent.attributes || {};
    const svc = (domain, service, args) => this._svc(domain, service, ent.entity_id, args);
    // several calls in a row: switched on first where needed
    const seq = (calls) => `data-action="svc-seq" data-calls="${esc(JSON.stringify(calls))}"`;
    const step = Number(a.percentage_step) || 25;
    const count = fan ? Math.max(1, Math.round(100 / step)) : 0;
    const level = fan && on ? Math.round((Number(a.percentage) || 0) / step) : 0;
    const pct = (n) => Math.min(100, Math.floor(n * step)); // 2 of 3 is 66 %: Home Assistant's speed 2
    const own = (fan ? a.preset_modes : a.available_modes) || [];
    const kindOf = (m) =>
      m === MANUAL_MODE || /^(manual|normal)$/i.test(m)
        ? "manual"
        : /auto|humidity/i.test(m)
          ? "auto"
          : /sleep/i.test(m)
            ? "sleep"
            : /pet/i.test(m)
              ? "pet"
              : /turbo/i.test(m)
                ? "turbo"
                : "other";
    // a fan with speeds and no Manual preset (VeSync's): Manual is its speeds
    const list = fan && count > 1 && !own.some((m) => kindOf(m) === "manual") ? [MANUAL_MODE, ...own] : own;
    const presetNow = fan ? a.preset_mode : a.mode;
    // no preset set: its speeds, so Manual
    const current = list.includes(presetNow) ? presetNow : (list.find((m) => kindOf(m) === "manual") ?? null);
    const mode = current ? kindOf(current) : null;
    const id = ent.entity_id;
    const pick = (m) => {
      if (m === MANUAL_MODE) return svc("fan", "set_percentage", { percentage: pct(level || 1) });
      if (fan) return on ? svc("fan", "set_preset_mode", { preset_mode: m }) : svc("fan", "turn_on", { preset_mode: m });
      return on
        ? svc("humidifier", "set_mode", { mode: m })
        : seq([
            ["humidifier", "turn_on", id, {}],
            ["humidifier", "set_mode", id, { mode: m }],
          ]);
    };
    const speeds = fan && count > 1;
    // a speed: Manual at it (its Manual preset first, where it has one)
    const manualPreset = own.find((m) => kindOf(m) === "manual");
    const speedAt = (n) =>
      !manualPreset || (on && mode === "manual")
        ? svc("fan", "set_percentage", { percentage: pct(n) })
        : seq([
            ["fan", on ? "set_preset_mode" : "turn_on", id, { preset_mode: manualPreset }],
            ["fan", "set_percentage", id, { percentage: pct(n) }],
          ]);
    // a humidifier's Auto: its own target, − and + beside it (they pick Auto too)
    const autoMode = list.find((m) => kindOf(m) === "auto");
    let auto = "";
    if (humid && autoMode) {
      const number = get("number.humidity_target");
      const humEnt = hum || get("humidifier.humidifier");
      const [entity, domain, service, field, value, ta] = this._usable(number)
        ? [number.entity_id, "number", "set_value", "value", parseFloat(number.state), number.attributes]
        : [humEnt?.entity_id, "humidifier", "set_humidity", "humidity", Number(humEnt?.attributes?.humidity), humEnt?.attributes || {}];
      if (entity && Number.isFinite(value)) {
        const now = Math.round(value);
        const low = Number(ta.min ?? ta.min_humidity ?? HUM_TARGET[0]);
        const high = Number(ta.max ?? ta.max_humidity ?? HUM_TARGET[1]);
        const toAuto = fan
          ? [["fan", on ? "set_preset_mode" : "turn_on", id, { preset_mode: autoMode }]]
          : [...(on ? [] : [["humidifier", "turn_on", id, {}]]), ["humidifier", "set_mode", id, { mode: autoMode }]];
        const to = (delta) => {
          const next = Math.min(high, Math.max(low, now + delta));
          if (next === now) return "";
          if (on && mode === "auto") return this._svc(domain, service, entity, { [field]: next });
          return seq([...toAuto, [domain, service, entity, { [field]: next }]]);
        };
        auto = `${this._tkStep("−", "Lower the target", to(-1))}${this._tkKey(
          `Auto · ${now} %`,
          on && mode === "auto" ? "on" : "",
          pick(autoMode),
        )}${this._tkStep("+", "Raise the target", to(1))}`;
      }
    }
    // its other modes as keys, Auto first; Manual is its speeds
    const label = (m) => (m === MANUAL_MODE ? "Manual" : m.charAt(0).toUpperCase() + m.slice(1));
    const keys = list
      .filter((m) => !(speeds && kindOf(m) === "manual") && !(auto && m === autoMode))
      .sort((x, y) => (kindOf(y) === "auto") - (kindOf(x) === "auto"))
      .map((m) => this._tkKey(label(m), on && m === current ? "on" : "", pick(m)))
      .join("");
    const tracks = [];
    if (auto || keys) tracks.push(this._tkTrack("", on, `${auto}${keys}`, `Modes of ${name}`, "modes"));
    if (speeds) {
      const turbo = topTurbo(dev, fan);
      const keyOf = (n) => (turbo && n === count ? "Turbo" : String(n));
      tracks.push(
        this._tkTrack(
          "",
          on,
          Array.from({ length: count }, (_, i) => i + 1)
            .map((n) =>
              this._tkKey(
                keyOf(n),
                on && n === level ? (mode === "manual" ? "on" : "soft") : "",
                speedAt(n),
                turbo && n === count ? "Turbo" : `${humid ? "Mist" : "Speed"} ${n}`,
              ),
            )
            .join(""),
          humid ? `Mist levels of ${name}` : `Speeds of ${name}`,
          count > 5 ? "tight" : "",
        ),
      );
    }
    return this._tkCtl(
      this._tkDisc(humid ? "h" : "", humid ? "water" : "purifier", on, `${on ? "Switch off" : "Switch on"} ${name}`, svc(fan ? "fan" : "humidifier", on ? "turn_off" : "turn_on")),
      tracks,
      { dim: offline },
    );
  }

  // a value of the room: 21.4 °C, with its unit from a sensor
  _roomValue(r, type) {
    const v = r.state?.values?.[type];
    if (!v || v.value == null) return null;
    const digits = type === "temperature" ? 1 : 0;
    const round = (x) => formatNumber(Math.round(x * 10 ** digits) / 10 ** digits);
    const unit =
      type === "aqi"
        ? ""
        : this._hass?.states?.[v.sensors[0]]?.attributes?.unit_of_measurement || SENSOR_TYPE_INFO[type].unit;
    const range = v.sensors.length > 1 && v.min != null && v.max != null && v.min !== v.max ? `${round(v.min)}–${round(v.max)}` : "";
    const min = v.min != null ? round(v.min) : "";
    const max = v.max != null ? round(v.max) : "";
    const level = type === "aqi" ? (v.level ?? indexLevelOf(v.value)) : null;
    return { value: type === "aqi" ? indexWord(level) || "—" : round(v.value), unit, range, min, max, v };
  }

  // how long ago: 12 min, 1 h 5 min
  _ago(iso) {
    const ms = Date.now() - Date.parse(iso);
    return Number.isFinite(ms) ? formatMinutes(Math.max(0, ms / 60000)) : "";
  }

  // a room's windows, doors or presence in words, or null while it has no such sensor
  _binaryState(r, type) {
    if (!r.sensors.some((s) => s.type === type) && !(type === "window" && detects(r.window_detect))) return null;
    // the room's own detection is "detected" (or "detected_co2") among its open windows
    const names = (list) =>
      list.map((e) => DETECT_SOURCES.find((x) => x.name === e)?.label || this._friendly(e)).join(", ");
    if (CONTACT_TYPES.includes(type)) {
      const w = r.state?.[type] || {};
      if (w.open == null) return { value: "—", note: "No sensor reports right now", on: false };
      return w.open
        ? { value: "Open", note: `${names(w.sensors)}${w.since ? ` · ${this._ago(w.since)}` : ""}`, on: true, since: w.since }
        : { value: "Closed", note: "All closed", on: false };
    }
    const p = r.state?.presence || {};
    if (p.occupied == null) return { value: "—", note: "No sensor reports right now", on: false };
    if (!p.occupied) return { value: "Empty", note: p.last_seen ? `Last seen ${this._time(p.last_seen)}` : "No one seen", on: false };
    return {
      value: "Occupied",
      note: p.sensors?.length ? names(p.sensors) : `Held until ${this._time(p.held_until)}`,
      on: true,
    };
  }

  // the room's own window detection, a row per source in the windows' list:
  // any one of its temperature (or CO2) sensors falling quickly
  _detectedRow(r) {
    const wd = r.window_detect || {};
    return DETECT_SOURCES.filter((src) => detectOn(wd, src))
      .map((src) => {
        const d = r.state?.window?.detected?.[src.key];
        const value = d?.open == null ? "no value" : d.open ? `Open · −${formatNumber(d.drop)} ${src.unit}` : "Closed";
        return `<div class="st-row${d?.open == null ? " off" : ""}"><span>${esc(src.label)} <span class="hint">${esc(
          `${src.words} on one of its sensors, until it is stable or rises`,
        )}</span></span><span class="tag">Detected</span><b>${esc(value)}</b></div>`;
      })
      .join("");
  }

  // the words for the room's window detection: "temperature drop", "CO₂ drop"
  // or "temperature + CO₂ drop"
  _detectWords(r) {
    const on = DETECT_SOURCES.filter((src) => detectOn(r.window_detect, src));
    return on.length > 1 ? ["temperature + CO₂ drop"] : on.map((src) => src.word);
  }

  // the room card's chips: an open window, an open door, and presence
  _roomFlags(r) {
    const w = this._binaryState(r, "window");
    const dr = this._binaryState(r, "door");
    const p = this._binaryState(r, "presence");
    const open = (x, word) =>
      x?.on ? `<span class="chip warning" title="${esc(x.note)}">${word} open${x.since ? ` · ${esc(this._ago(x.since))}` : ""}</span>` : "";
    const chips = [
      open(w, "Window"),
      open(dr, "Door"),
      p && p.value !== "—"
        ? `<span class="chip${p.on ? " info" : ""}" title="${esc(p.note)}">${esc(p.value)}</span>`
        : "",
    ].filter(Boolean);
    return chips.length ? `<div class="rc-flags">${chips.join("")}</div>` : "";
  }

  // a value changing fast, on the room's page only: an arrow up or down, the
  // change on hover (Rising fast: +0.8 °C in 15 min)
  _trendArrow(r, type) {
    const t = r.state?.values?.[type]?.trend;
    if (!t?.change) return "";
    const up = t.change > 0;
    const unit = type === "pm25" ? "µg/m³" : this._roomValue(r, type)?.unit || SENSOR_TYPE_INFO[type].unit;
    const text = `${up ? "Rising" : "Falling"} fast: ${type === "pm25" ? "PM2.5 " : ""}${up ? "+" : "−"}${formatNumber(
      Math.abs(t.change),
    )} ${unit} in ${t.minutes} min`;
    return `<span class="rt-trend t-${type} ${up ? "up" : "down"}" role="img" aria-label="${esc(text)}" title="${esc(
      text,
    )}">${icon(up ? "arrowUp" : "arrowDown")}</span>`;
  }

  // where the room's AQI comes from (Room AQI from): calculated from its
  // particles or its AQI index; the other one while it has no value of that
  _aqiSourceOf(r) {
    const st = r.state || {};
    const hasIndex = st.values?.aqi?.value != null;
    const hasCalc = ["pm1", "pm25", "pm10"].some((t) => st.values?.[t]?.value != null);
    if (r.aqi_from === "index") return hasIndex || !hasCalc ? "index" : "calculated";
    return hasCalc || !hasIndex ? "calculated" : "index";
  }

  // the room's AQI: its air quality (0-3, what its purifiers run on) in its
  // source's words and colours, everywhere it is shown
  _roomAqi(r) {
    const st = r.state || {};
    const q = st.air_quality;
    if (q == null) return null;
    const source = this._aqiSourceOf(r);
    const scale = AQI_SCALES[source];
    const level = Math.min(q, scale.words.length - 1);
    const n = st.values?.aqi?.sensors?.length || 0;
    const title =
      source === "index"
        ? `From the AQI index${n > 1 ? ` of ${n} sensors` : ""}`
        : "Calculated from the particles";
    return { source, level, word: scale.words[level], color: scale.colors[level], colors: scale.colors, title };
  }

  // the room's AQI as a badge: its dot and word, the rest on hover
  _roomAqiBadge(r) {
    const a = this._roomAqi(r);
    return a ? `<span class="aqi-pill" title="${esc(a.title)}"><i style="background: ${a.color}"></i>${esc(a.word)}</span>` : "";
  }

  // the room's AQI as a dot and its word
  _roomAqiWord(r) {
    const a = this._roomAqi(r);
    return a ? `<i class="gd-dot" style="background: ${a.color}" title="${esc(a.title)}"></i> ${esc(a.word)}` : "";
  }

  _roomCard(r) {
    const st = r.state || {};
    const id = esc(r.id);
    const path = this._roomsPath(encodeURIComponent(r.id));
    const humidifiers = r.humidifiers || [];
    const acCount = (r.ac_units || []).length;
    const counts = [
      r.purifiers.length ? `${r.purifiers.length} purifier${r.purifiers.length > 1 ? "s" : ""}` : "",
      humidifiers.length ? `${humidifiers.length} humidifier${humidifiers.length > 1 ? "s" : ""}` : "",
      r.thermostat ? "a thermostat" : "",
      acCount ? `${acCount} A/C unit${acCount > 1 ? "s" : ""}` : "",
      `${r.sensors.length} sensor${r.sensors.length === 1 ? "" : "s"}`,
    ].filter(Boolean);
    const tiles = ["temperature", "humidity", "pm25", "pressure", "co2", "pm10"]
      .map((t) => [t, this._roomValue(r, t)])
      .filter(([, x]) => x)
      .slice(0, 3)
      .map(([t, x]) =>
        stile(t, x.value, x.unit, SENSOR_TYPE_INFO[t].label, {
          dot: t === "pm25" ? pm25Dot(x.v.value) : null,
          range: x.v.min != null && x.v.max != null && x.v.min !== x.v.max ? `min ${x.min} · max ${x.max}` : "",
        }),
      )
      .join("");
    const air = r.purifiers.length
      ? `<div class="rc-sec rc-line">
          <div class="rc-sh"><span>Air quality</span>${this._roomAqiSegs(r)}</div>
          ${this._roomAqRow(r)}
        </div>`
      : "";
    const humidity = humidifiers.length
      ? `<div class="rc-sec rc-line">
          <div class="rc-sh"><span>Humidity</span></div>
          ${this._roomHumRow(r)}
        </div>`
      : "";
    const heat = st.heating;
    // the main thermostat's mode and target, set here as on the room's page
    const thermo = heat?.thermostat ? this._thermoInfo(heat.thermostat.device_id) : null;
    const heatCtl = thermo?.climate
      ? this._thermoRow(thermo.climate, { step: thermo.target_step, title: heat.thermostat.title })
      : "";
    const heatTitle = heat?.thermostat && (heat?.ac_units || []).length ? "Heating / A/C" : heat?.thermostat ? "Heating" : "A/C";
    const heating = heat
      ? `<div class="rc-sec rc-line">
          <div class="rc-sh"><span>${heatTitle}</span><span class="${heat.state === "heating" || heat.state === "cooling" ? "accent" : "muted"}">${esc(
            HEAT_WORDS[heat.state] || "No reading",
          )}</span></div>
          <div class="rc-why"><span>${esc(this._heatLine(heat))}</span></div>
          ${heatCtl}
        </div>`
      : "";
    const noArea = r.area_id ? "" : `<span class="tag err">No area: pick one in the editor</span>`;
    return `<div class="card gcard">
      <div class="gc-head">
        <span class="rc-icon">${icon("home")}</span>
        <div class="gc-title">
          <a class="gc-name" href="${esc(path)}" data-action="navigate" data-path="${esc(path)}">${esc(r.name)}</a>
          <div class="hint">${esc(counts.join(" · "))}</div>
        </div>
        ${this._roomAqiBadge(r)}
      </div>
      ${noArea}
      ${this._roomFlags(r)}
      ${tiles ? `<div class="stiles">${tiles}</div>` : ""}
      ${air}${humidity}${heating}
      <div class="gc-foot"><button class="btn text" data-action="navigate" data-path="${esc(
        this._roomsPath(`${encodeURIComponent(r.id)}/edit`),
      )}">Edit</button></div>
    </div>`;
  }

  // areas with a purifier or humidifier in no room, and no room of their own
  _suggestions() {
    const dismissed = new Set(this._rooms.dismissed_areas || []);
    const taken = new Set((this._rooms.rooms || []).map((r) => r.area_id).filter(Boolean));
    const byArea = {};
    for (const p of [...(this._rooms.purifiers || []), ...(this._rooms.humidifiers || [])])
      if (p.area_id && !p.room_id && !dismissed.has(p.area_id) && !taken.has(p.area_id))
        (byArea[p.area_id] ||= []).push(p);
    const cards = Object.entries(byArea)
      .map(
        ([area, list]) => `<div class="sug">
          ${icon("home")}
          <div class="sug-text">
            <div class="sug-name">${esc(this._areaName(area) || area)}</div>
            <div class="hint">${esc(
              list.map((p) => p.title + (this._offline(p.fan || p.entity_id) ? " (offline)" : "")).join(" · "),
            )}</div>
          </div>
          <button class="btn text" data-action="sug-dismiss" data-area="${esc(area)}">Dismiss</button>
          <button class="btn" data-action="navigate" data-path="${esc(
            this._roomsPath(`new/${encodeURIComponent(area)}`),
          )}">Create room</button>
        </div>`,
      )
      .join("");
    if (!cards) return "";
    return `<div class="sug-wrap">
      <h2>Suggested from your areas</h2>
      <div class="hint">Areas in Home Assistant with a purifier or humidifier that aren't a room yet.</div>
      ${cards}
    </div>`;
  }

  // --- room page ---------------------------------------------------------------------

  _detailRoom() {
    return (this._rooms?.rooms || []).find((r) => r.id === this._detailId) || null;
  }

  // a sensor's name: the device it belongs to, else its own
  _sensorOwner(entityId) {
    const owner = [...(this._rooms?.purifiers || []), ...(this._rooms?.humidifiers || [])].find((p) =>
      p.sensors.some((s) => s.entity_id === entityId),
    );
    return owner ? owner.title : this._friendly(entityId);
  }

  // the room page's top: a card for the temperature (with the heating), the
  // humidity (with the humidifiers) and the air quality (with the purifiers)
  _roomTop(r) {
    const st = r.state || {};
    const humidifiers = r.humidifiers || [];
    // the value, with its unit and under it an arrow while it changes fast
    const big = (x, trend = "") =>
      `<span class="rt-val"><b>${esc(x ? x.value : "—")}</b>${
        x?.unit || trend ? `<span class="rt-unit">${x?.unit ? `<span>${esc(x.unit)}</span>` : ""}${trend}</span>` : ""
      }</span>`;
    // where a value comes from: 21.9–24 · 2 sensors, or the one sensor's device
    const from = (type) => {
      const v = st.values?.[type];
      if (!v?.sensors?.length) return "No sensor value";
      const n = v.sensors.length;
      return [this._roomValue(r, type)?.range, n > 1 ? `${n} sensors` : this._sensorOwner(v.sensors[0])]
        .filter(Boolean)
        .join(" · ");
    };
    // with controls (`ico` none): their disc is the icon
    const row = (ico, color, title, sub, why = "", end = "") =>
      `<div class="rt-row">${ico ? `<span class="rt-ico c-${color}" aria-hidden="true">${icon(ico)}</span>` : ""}<span class="rt-state"${
        why ? ` title="${esc(why)}"` : ""
      }>${esc(title)}<span class="rt-sub">${sub}</span></span>${end}</div>`;
    const card = (label, value, body, ctl) => `<section class="card rt-card" aria-label="${esc(label)}">
        <h2>${esc(label)}</h2>${value}
        ${body}
        ${ctl ? `<div class="rt-ctl">${ctl}</div>` : ""}
      </section>`;
    const cards = [];

    const temp = this._roomValue(r, "temperature");
    const heat = st.heating;
    const pressure = this._roomValue(r, "pressure");
    const pressureText = pressure
      ? `<span class="muted rt-end">Pressure <b>${esc(pressure.value)}</b> ${esc(pressure.unit)}</span>`
      : "";
    if (temp || heat) {
      const main = heat?.thermostat;
      const acs = heat?.ac_units || [];
      const ctl = [];
      let link = "";
      let hand = "";
      if (main) {
        const info = this._thermoInfo(main.device_id);
        const name = info?.name;
        link = name
          ? `<a href="${esc(this._devicePath(name))}" data-action="navigate" data-path="${esc(this._devicePath(name))}">${esc(main.title)}</a>`
          : esc(main.title);
        const target =
          heat.target_low != null && heat.target_high != null
            ? `${formatNumber(heat.target_low)}–${this._degrees(heat.target_high)}`
            : this._degrees(heat.target);
        hand = heat.override
          ? ` · changed by hand${heat.override_until ? ` until ${esc(this._time(heat.override_until))}` : ""}`
          : "";
        // its mode and target, set here; without a climate entity, in words
        const controls = info?.climate
          ? this._thermoRow(info.climate, { step: info.target_step, title: main.title })
          : "";
        ctl.push(
          controls ||
            (heat.state === "off" || !target
              ? `<span>${link} is off</span>`
              : `<span>Set to <b>${esc(target)}</b> on ${link}${hand}</span>`),
        );
        if (!controls) link = hand = "";
      }
      if (acs.length)
        ctl.push(
          `<span class="muted">${esc(
            acs.length === 1
              ? `A/C ${lowerFirst(this._thermoUnitState(acs[0]))}`
              : `${acs.filter((u) => u.online && u.mode !== "off").length} of ${acs.length} A/C units on`,
          )}</span>`,
        );
      const body = heat
        ? row(
            link ? "" : "thermometer",
            "temp",
            main && acs.length ? "Heating / A/C" : main ? "Heating" : "A/C",
            // with its controls: the thermostat's name, and a change by hand
            `<span>${esc(HEAT_WORDS[heat.state] || "No reading")}${link ? ` · ${link}` : ""}${hand}</span>`,
            this._heatLine(heat),
            pressureText,
          )
        : row("thermometer", "temp", "Sensors", esc(from("temperature")), "", pressureText);
      cards.push(card("Temperature", big(temp, this._trendArrow(r, "temperature")), body, ctl.join("")));
    }

    // air quality before humidity, as on the room's card
    let humCard = "";
    const humidity = this._roomValue(r, "humidity");
    if (humidity || humidifiers.length) {
      const mode = this._humMode(r);
      const body = humidifiers.length
        ? row(
            "",
            "hum",
            humidifiers.length > 1 ? "Humidifiers" : "Humidifier",
            "",
            mode === "off" ? "Humidity control is off · its humidifiers are off" : this._humReason(r),
          )
        : row("water", "hum", "Sensors", esc(from("humidity")));
      const ctl = humidifiers.length ? this._roomHumRow(r) : "";
      humCard = card("Humidity", big(humidity, this._trendArrow(r, "humidity")), body, ctl);
    }

    const quality = st.air_quality;
    if (r.purifiers.length || quality != null) {
      // the room's AQI (Room AQI from): a segment per level of its source,
      // lit up to it, and its word; without one, the air quality (0-3)
      const a = this._roomAqi(r);
      const word = a ? a.word : "No air value";
      const value = `<span class="rt-aq">${this._roomAqiSegs(r)}<span class="rt-word">${this._trendArrow(
        r,
        "pm25",
      )}${a ? `<i class="gd-dot" style="background: ${a.color}"></i>` : ""}${esc(word)}</span></span>${this._aqiSourceLine(r)}`;
      // the room's PM2.5 beside its purifiers, like a sensor tile without its icon
      const pm = this._roomValue(r, "pm25");
      const pmBox = r.sensors.some((x) => x.type === "pm25")
        ? `<span class="rt-pm" title="${esc(`The room's PM2.5 · ${from("pm25")}`)}"><span class="rt-pm-l">PM2.5</span><span class="rt-pm-v"><b>${esc(
            pm ? pm.value : "—",
          )}</b><small>${esc(pm?.unit || SENSOR_TYPE_INFO.pm25.unit)}</small></span></span>`
        : "";
      const mode = this._aqMode(r);
      const body = r.purifiers.length
        ? row(
            "",
            "air",
            r.purifiers.length > 1 ? "Purifiers" : "Purifier",
            "",
            mode === "off" ? "Air control is off · its purifiers are off" : this._aqReason(r),
            pmBox,
          )
        : row("purifier", "air", "Sensors", "No purifier in this room", "", pmBox);
      cards.push(card("Air quality", value, body, r.purifiers.length ? this._roomAqRow(r) : ""));
    }
    if (humCard) cards.push(humCard);
    return cards.length ? `<div class="rt-grid">${cards.join("")}</div>` : "";
  }

  // the room's AQI: a segment per level of its source, lit up to it
  _roomAqiSegs(r) {
    const a = this._roomAqi(r);
    const colors = AQI_SCALES[this._aqiSourceOf(r)].colors;
    const word = a ? a.word : "No air value";
    const segs = colors.map((c, i) => `<i class="${!a || i > a.level ? "dim" : ""}" style="background: ${c}"></i>`).join("");
    return `<span class="rt-segs" role="img" aria-label="${esc(
      a ? `Room AQI ${word}, ${a.level + 1} of ${colors.length}` : word,
    )}" title="${esc(a ? `${a.title} (Room AQI from, in the editor)` : word)}">${segs}</span>`;
  }

  // under the room page's air quality: what rates it
  _aqiSourceLine(r) {
    const a = this._roomAqi(r);
    if (!a) return "";
    return `<span class="rt-src" title="${esc(a.title)} (Room AQI from, in the editor)">Room AQI · ${
      a.source === "index" ? "AQI index" : "calculated"
    }</span>`;
  }

  // a card that folds: Devices and Sensors on the room page
  // open or folded: as last picked, else as it starts
  _isOpen(key, start = true) {
    return this._fold?.[key] ?? start;
  }

  _foldCard(key, title, hint, body, { start = true } = {}) {
    const open = this._isOpen(key, start);
    return `<section class="card gd-card gd-wide" aria-label="${esc(title)}">
      <button class="fold-head" aria-expanded="${open}" data-action="fold" data-key="${esc(key)}" data-open="${open}">
        <h2>${esc(title)}</h2>${hint ? `<span class="hint">${esc(hint)}</span>` : ""}<span class="fold-chev">${icon("chevron")}</span>
      </button>
      ${open ? body : ""}
    </section>`;
  }

  _roomDetail() {
    const status = this._roomsStatus();
    if (status) return status;
    const r = this._detailRoom();
    if (!r)
      return `<div class="card empty"><p>This room no longer exists.</p>
        <button class="btn" data-action="navigate" data-path="${esc(this._roomsPath())}">All rooms</button></div>`;
    if (!this._history && !this._historyLoading && !this._historyError && this._historySeries().length)
      Promise.resolve().then(() => this._loadHistory());
    const st = r.state || {};
    const hum = st.humidity || {};
    const humidifiers = r.humidifiers || [];
    const values = st.values || {};

    const top = this._roomTop(r) || `<div class="card empty"><p class="muted">No sensor values yet</p></div>`;
    const flags = this._roomFlags(r);

    const history = this._historyCard();
    const historyNote = history
      ? `<div class="hint gd-note">The room's combined values, as set per sensor type in the editor; the strips show its air quality, and when it heated, a window or door was open, and someone was there.</div>`
      : "";

    // the devices, by kind, as cards with their controls (as on the Devices tab)
    let online = 0;
    let running = 0;
    const count = (live, on) => {
      if (!this._offline(live)) online += 1;
      if (on) running += 1;
    };
    // without a device of ours (an on/off humidifier, a device not listed yet)
    const plain = ({ entity, name, tile, kind, state, on }) => {
      const offline = this._offline(entity);
      const domain = entity?.split(".")[0];
      const power =
        entity && ["switch", "fan", "humidifier"].includes(domain) && !offline
          ? `<button class="power small${on ? " on" : ""}" aria-label="${on ? "Turn" : "Turn"} ${esc(name)} ${on ? "off" : "on"}" ${this._svc(
              domain,
              on ? "turn_off" : "turn_on",
              entity,
            )}>${icon("power")}</button>`
          : "";
      return `<div class="dcard plain${on && !offline ? " on" : ""}${offline ? " offline" : ""}">
        <div class="dc-top">${tile}<div class="dc-name"><div class="name">${esc(name)}</div>
          <div class="dc-sub"><span>${esc(kind)}</span><span aria-hidden="true">·</span><span>${esc(state)}</span></div></div>${power}</div>
      </div>`;
    };
    const purifierCards = r.purifiers.map((m) => {
      const p = this._purifier(m);
      const on = this._hass?.states?.[m]?.state === "on";
      count(m, on);
      const d = p ? this._device(p.name) : null;
      if (d) return this._deviceCard(d, { inRoom: true });
      const member = (st.members || []).find((x) => x.entity_id === m);
      return plain({
        entity: m,
        name: p?.title || this._friendly(m),
        tile: p ? deviceTile(p.model, p.photo_url) : `<span class="dev-tile">${icon("power")}</span>`,
        kind: `Purifier${p?.model ? ` · ${p.model}` : ""}`,
        state: this._memberState(m, member),
        on,
      });
    });
    const humCards = humidifiers.map((h) => {
      const info = this._humidifierInfo(h);
      const live = info?.fan || h;
      const on = this._hass?.states?.[live]?.state === "on";
      count(live, on);
      const d = info ? this._device(info.name) : null;
      if (d) return this._deviceCard(d, { inRoom: true });
      const unit = (hum.units || []).find((x) => x.entity_id === h);
      return plain({
        entity: h,
        name: info?.title || this._friendly(h),
        tile: info ? deviceTile(info.model, info.photo_url) : `<span class="dev-tile">${icon("power")}</span>`,
        kind: info ? `Humidifier${info.model ? ` · ${info.model}` : ""}` : "On/off humidifier",
        state: this._unitState(h, unit),
        on,
      });
    });
    // the main thermostat and the A/C units; an A/C unit is set here
    const thermoCards = this._thermoMembers(r).map(([name, state, , page, unit]) => {
      const info = this._thermoInfo(unit.device_id);
      const ac = info?.type === "ac";
      const climate = info?.climate;
      const on = unit.online && unit.mode !== "off";
      count(climate, on);
      const extra = !climate
        ? ""
        : ac
          ? this._acControls(climate, { step: info.target_step })
          : `<div class="ac-ctl">${this._thermoRow(climate, { step: info.target_step, title: name })}</div>`;
      const d = page ? this._device(page) : null;
      if (d) return this._thermostatCard(d, { inRoom: true, extra });
      return plain({
        entity: climate,
        name,
        tile: deviceTile(thermoShape(info || {}), null),
        kind: `${ac ? "A/C unit" : "Thermostat"}${climate ? ` · ${climate}` : ""}`,
        state,
        on: false,
      }).replace(/<\/div>\s*$/, `${extra ? `<div class="dc-controls">${extra}</div>` : ""}</div>`);
    });
    const groups = [
      ["purifiers", "Air purifiers", purifierCards],
      ["humidifiers", "Humidifiers", humCards],
      ["heating", "Heating / A/C", thermoCards],
    ].filter(([, , cards]) => cards.length);
    const cadr = st.cadr?.sensors?.length && st.cadr.value != null ? ` · CADR ${formatNumber(Math.round(st.cadr.value))} m³/h` : "";
    const devices = groups.length
      ? this._foldCard(
          "devices",
          "Devices",
          `${online} online · ${running} running${cadr}`,
          groups
            .map(([key, label, cards]) => {
              const open = this._isOpen(`dev-${key}`);
              return `<button class="gd-grp" aria-expanded="${open}" data-action="fold" data-key="dev-${key}" data-open="${open}">${esc(
                label,
              )} <span>${cards.length}</span><span class="fold-chev">${icon("chevron")}</span></button>${
                open ? `<div class="gd-cards">${cards.join("")}</div>` : ""
              }`;
            })
            .join(""),
          { start: false },
        )
      : "";

    // the sensors: a tile per type with the room's value; one opened lists its sensors
    const own = new Set(
      [...r.purifiers, ...humidifiers].flatMap(
        (e) => (this._purifier(e) || this._humidifierInfo(e))?.sensors.map((s) => s.entity_id) || [],
      ),
    );
    // the room's AQI first, as selected (Room AQI from): its AQI index's
    // tile, or the calculated one; the other one not at all
    const aqiSrc = this._aqiSourceOf(r);
    const roomAqi = this._roomAqi(r);
    const detecting = detects(r.window_detect);
    const typeList = ROOM_SENSOR_TYPES.filter(
      (t) =>
        (r.sensors.some((s) => s.type === t) || (t === "window" && detecting)) && !(t === "aqi" && aqiSrc === "calculated"),
    );
    const lookAqi = SENSOR_LOOK.aqi;
    const calcTile =
      aqiSrc === "calculated" && roomAqi
        ? `<div class="st-tile calc" title="${esc(roomAqi.title)}">
          <span class="st-ico" style="--c: ${lookAqi.color}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${lookAqi.icon}"></path></svg></span>
          <span class="st-name"><span class="st-nl"><span class="st-lbl">Room AQI</span><i class="aqi-dot" style="background: ${
            roomAqi.color
          }"></i></span><span class="st-how">Calculated</span><span class="st-range">From the particles</span></span>
          <span class="st-val below word"><b>${esc(roomAqi.word)}</b></span>
        </div>`
        : "";
    const tile = (t) => {
        const v = values[t];
        const x = this._roomValue(r, t);
        const list = r.sensors.filter((s) => s.type === t);
        const binary = BINARY_TYPES.includes(t);
        const b = binary ? this._binaryState(r, t) : null;
        const counted = binary ? list.length : v?.sensors.length || 0;
        const how = binary
          ? [list.length ? `${list.length} sensor${list.length > 1 ? "s" : ""}` : "", ...(t === "window" ? this._detectWords(r) : [])]
              .filter(Boolean)
              .join(" + ")
          : !counted
            ? "No value right now"
            : counted === 1
              ? list.length > 1 ? `1 of ${list.length} has a value` : "Only sensor"
              : `${cap(COMBINE_WORDS[v.how] || "average")} of ${counted}`;
        const digits = t === "temperature" ? 1 : 0;
        const round = (n) => formatNumber(Math.round(n * 10 ** digits) / 10 ** digits);
        const range =
          !binary && t !== "aqi" && counted > 1 && v.min != null
            ? `min ${round(v.min)} · avg ${round(v.avg)} · max ${round(v.max)}`
            : "";
        // the AQI index: the room's AQI, as on top
        const asAqi = t === "aqi" && roomAqi?.source === "index";
        const value = asAqi ? roomAqi.word : b ? b.value : x ? x.value : "—";
        const unit = b || !x || t === "aqi" ? "" : x.unit;
        const dot = asAqi
          ? `<i class="aqi-dot" style="background: ${roomAqi.color}" title="${esc(roomAqi.word)}"></i>`
          : !binary && v?.level != null
            ? levelDot(t, v.level, "aqi-dot")
            : "";
        const sel = this._selType === t;
        const look = SENSOR_LOOK[t] || SENSOR_LOOK.pm25;
        return `<button class="st-tile${sel ? " on" : ""}" aria-expanded="${sel}" data-action="sel-type" data-type="${t}">
          <span class="st-ico" style="--c: ${look.color}"><svg viewBox="0 0 24 24" aria-hidden="true"${
            look.width ? ` style="stroke-width: ${look.width}"` : ""
          }><path d="${look.icon}"></path></svg></span>
          <span class="st-name"><span class="st-nl"><span class="st-lbl">${esc(SENSOR_TYPE_INFO[t].label)}</span>${dot}</span>
            <span class="st-how">${esc(how)}</span><span class="st-range"${range ? ` title="${esc(range)}"` : ""}>${esc(range)}</span></span>
          <span class="st-val below${t === "aqi" || binary ? " word" : ""}"><b>${esc(value)}</b>${unit ? `<sup>${esc(unit)}</sup>` : ""}</span>
        </button>`;
    };
    // a row each: the climate, then the air quality (the Room AQI first),
    // then windows and presence
    const rowOf = (group, first = "") => {
      const list = typeList.filter((t) => SENSOR_GROUPS[group].includes(t));
      const ordered = group === "air" ? [...list.filter((t) => t === "aqi"), ...list.filter((t) => t !== "aqi")] : list;
      const html = first + ordered.map(tile).join("");
      return html ? `<div class="st-grid">${html}</div>` : "";
    };
    const tiles = rowOf("climate") + rowOf("air", calcTile) + rowOf("other");
    const picked = typeList.includes(this._selType) ? this._selType : null;
    const detail = picked
      ? (() => {
          const v = values[picked];
          const binary = BINARY_TYPES.includes(picked);
          const how = binary
            ? picked === "window" && detecting
              ? "Any of them, or a quick drop"
              : "Any of them"
            : `The ${COMBINE_WORDS[v?.how] || "average"} of those with a value`;
          return `<div class="st-detail"><div class="st-dh"><b>${esc(SENSOR_TYPE_INFO[picked].label)}</b><span class="hint">${esc(
            how,
          )}</span></div>${r.sensors
            .filter((s) => s.type === picked)
            .map((s) => {
              const counts = binary ? this._usable(this._hass?.states?.[s.entity_id]) : v?.sensors.includes(s.entity_id);
              // the sensor's name opens it in Home Assistant
              return `<div class="st-row${counts ? "" : " off"}"><span><button class="st-link" data-action="more-info" data-entity="${esc(
                s.entity_id,
              )}" title="Open in Home Assistant"><span class="st-ln">${esc(this._sensorOwner(s.entity_id))}</span> <span class="mono-id">${esc(
                s.entity_id,
              )}</span></button></span><span class="tag">${own.has(s.entity_id) ? "Device" : "Added"}</span><b>${esc(
                counts ? this._sensorValue(s.entity_id, s.type, s.attribute) : "no value",
              )}</b></div>`;
            })
            .join("")}${picked === "window" && detecting ? this._detectedRow(r) : ""}</div>`;
        })()
      : "";
    const sensors = typeList.length
      ? this._foldCard(
          "sensors",
          "Sensors",
          `${typeList.length} type${typeList.length > 1 ? "s" : ""} · ${r.sensors.length} sensor${r.sensors.length > 1 ? "s" : ""}`,
          `${tiles}${detail}`,
          { start: false },
        )
      : "";
    const schedule = this._schedStatusCard(r, { strip: true });
    return `<div class="gd">${flags}${top}${schedule}${history}${historyNote}${devices}${sensors}</div>`;
  }

  // --- schedule ---------------------------------------------------------------------

  // now in Home Assistant's time zone: the day (0 Monday), the minute and the date
  _haNow() {
    const opts = {
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    };
    let parts;
    try {
      parts = new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: this._hass?.config?.time_zone || undefined }).formatToParts(
        new Date(),
      );
    } catch {
      parts = new Intl.DateTimeFormat("en-GB", opts).formatToParts(new Date());
    }
    const get = (type) => parts.find((p) => p.type === type)?.value || "";
    return {
      day: SCHED_DAY_SHORT.indexOf(get("weekday")),
      minute: Number(get("hour")) * 60 + Number(get("minute")),
      date: `${get("year")}-${get("month")}-${get("day")}`,
    };
  }

  // a time the backend sends (local ISO text): HH:MM, with its day when not today
  _schedWhen(iso) {
    if (!iso) return "";
    const date = iso.slice(0, 10);
    if (date === this._haNow().date) return iso.slice(11, 16);
    const day = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
    return `${SCHED_DAY_SHORT[day]} ${iso.slice(11, 16)}`;
  }

  // the schedule on: as it is being turned, else the room's live state, else as loaded
  _schedOn(r) {
    const busy = this._schedBusy?.get(r.id);
    if (busy && busy.on !== undefined) return busy.on;
    const live = r.state?.schedule;
    if (live) return live.state !== "off";
    return Boolean(this._sched?.roomId === r.id && this._sched.draft?.enabled);
  }

  _schedPath(roomId) {
    return this._roomsPath(`${encodeURIComponent(roomId)}/schedule`);
  }

  async _loadSchedule(force = false) {
    const id = this._schedId;
    if (!id || !this._hass || (!force && this._sched?.roomId === id)) return;
    if (!force) this._sched = { roomId: id, loading: true };
    try {
      const res = await this._hass.callWS({ type: "room_climate/schedule/get", room_id: id });
      if (this._schedId !== id) return;
      const draft = schedFromApi(res.schedule);
      // today, where it has its own schedule; else the default day it follows
      const today = Math.max(this._haNow().day, 0);
      const sel = this._sched?.sel ?? (draft.own[today] ? today : SCHED_DEF);
      this._sched = { roomId: id, draft, status: res.status, sel };
    } catch (err) {
      this._sched = { roomId: id, error: err.message || String(err) };
    }
    this._render();
  }

  // an edit: shown now, saved a moment later (one save for a run of clicks)
  _schedChanged() {
    clearTimeout(this._schedTimer);
    this._render();
    this._schedTimer = setTimeout(() => this._saveSchedule(), SCHED_SAVE_MS);
  }

  async _saveSchedule() {
    const sc = this._sched;
    if (!sc?.draft) return;
    if (sc.saving) {
      sc.again = true;
      return;
    }
    sc.saving = true;
    try {
      const res = await this._hass.callWS({
        type: "room_climate/schedule/set",
        room_id: sc.roomId,
        schedule: schedToApi(sc.draft),
      });
      sc.status = res.status;
    } catch (err) {
      sc.saving = false;
      this._toast(`Schedule not saved: ${err.message || err}`);
      await this._loadSchedule(true);
      return;
    }
    sc.saving = false;
    if (sc.again) {
      sc.again = false;
      await this._saveSchedule();
      return;
    }
    this._render();
  }

  // runs `work` for a room's schedule with a spinner; one at a time per room
  async _schedRun(roomId, busy, work) {
    this._schedBusy ??= new Map();
    if (this._schedBusy.has(roomId)) return;
    this._schedBusy.set(roomId, busy);
    this._render();
    try {
      await work();
    } finally {
      this._schedBusy.delete(roomId);
      this._render();
    }
  }

  _schedBusyHtml(roomId) {
    const busy = this._schedBusy?.get(roomId);
    return busy ? `<span class="sc-busy" role="status"><span class="spinner"></span>${esc(busy.label)}</span>` : "";
  }

  _schedEnable(roomId, enabled) {
    return this._schedRun(roomId, { label: enabled ? "Turning on…" : "Turning off…", on: enabled }, () =>
      this._schedEnableNow(roomId, enabled),
    );
  }

  async _schedEnableNow(roomId, enabled) {
    try {
      const res = await this._hass.callWS({ type: "room_climate/schedule/enable", room_id: roomId, enabled });
      if (this._sched?.roomId === roomId && this._sched.draft) {
        this._sched.draft.enabled = res.schedule.enabled;
        this._sched.status = res.status;
      }
    } catch (err) {
      this._toast(`Schedule: ${err.message || err}`);
    }
  }

  _schedService(service, data) {
    const label = service === "schedule_pause" ? "Pausing…" : "Resuming…";
    return this._schedRun(data.room, { label }, async () => {
      try {
        await this._hass.callService("room_climate", service, data);
      } catch (err) {
        this._toast(`Schedule: ${err.message || err}`);
      }
    });
  }

  _schedNewId(day) {
    const ids = new Set(day.map((x) => x.id));
    let n = 1;
    while (ids.has(`s${n}`)) n += 1;
    return `s${n}`;
  }

  // a click on the schedule page or the room's strip (data-action="sc")
  async _schedOp(d) {
    const { op } = d;
    if (op === "enable") return this._schedEnable(d.room, d.value === "true");
    if (op === "pause") return this._schedService("schedule_pause", { room: d.room, until_next_slot: true });
    if (op === "resume")
      return this._schedService("schedule_resume", {
        room: d.room,
        ...(d.group ? { group: d.group } : {}),
        ...(d.devices ? { devices: true } : {}),
      });
    if (op === "reload") return this._loadSchedule(true);
    const sc = this._sched;
    if (!sc?.draft) return;
    const days = sc.draft.days;
    const day = days[sc.sel];
    const k = Number(d.k);
    // a group's setting: the slot's, or one rule's own (`c`)
    const holder = d.c != null && d.c !== "" ? day[k]?.rules?.[Number(d.c)] : day[k];
    // a day that follows the default day has no slots of its own to edit
    const follows = sc.sel !== SCHED_DEF && !sc.draft.own[sc.sel];
    if (follows && !["day", "own", "override", "override-min"].includes(op)) return;
    switch (op) {
      case "day":
        sc.sel = Number(d.day);
        return this._render();
      // a day's own schedule: from the default day's slots; back to the default: they go
      case "own":
        days[sc.sel] = JSON.parse(JSON.stringify(days[SCHED_DEF]));
        sc.draft.own[sc.sel] = true;
        break;
      case "follow":
        if (sc.sel === SCHED_DEF) return;
        sc.draft.own[sc.sel] = false;
        days[sc.sel] = JSON.parse(JSON.stringify(days[SCHED_DEF]));
        break;
      case "override":
        sc.draft.override.kind = d.value;
        break;
      case "override-min": {
        const list = SCHED_OVERRIDE_MIN;
        const at = list.indexOf(sc.draft.override.minutes);
        sc.draft.override.minutes = list[Math.max(0, Math.min(list.length - 1, (at < 0 ? 3 : at) + Number(d.by)))];
        break;
      }
      case "edge": {
        // the time between slot k and the next one: k's end, the next one's start
        const v = day[k].end + Number(d.by);
        if (k + 1 >= day.length || v < day[k].start + 30 || v > day[k + 1].end - 30) return;
        day[k].end = v;
        day[k + 1].start = v;
        break;
      }
      case "add": {
        // the longest slot, cut in half (on the half hour)
        let at = 0;
        day.forEach((x, i) => {
          if (x.end - x.start > day[at].end - day[at].start) at = i;
        });
        const x = day[at];
        if (x.end - x.start < 60) return;
        const middle = x.start + Math.floor((x.end - x.start) / 60) * 30;
        day.splice(at + 1, 0, { ...JSON.parse(JSON.stringify(x)), id: this._schedNewId(day), start: middle });
        x.end = middle;
        break;
      }
      case "remove":
        // its time goes to the slot before it (the first one's to the next)
        if (day.length < 2) return;
        if (k > 0) day[k - 1].end = day[k].end;
        else day[1].start = 0;
        day.splice(k, 1);
        break;
      case "mode": {
        const g = holder[d.group];
        const mode = d.value;
        if (g.mode === mode) return;
        holder[d.group] =
          mode === "off"
            ? { mode }
            : mode === "manual"
              ? { mode, level: 2 }
              : d.group === "purifiers"
                ? { mode, profile: "normal" }
                : { mode, target: 45 };
        break;
      }
      case "level":
        holder[d.group] = { mode: "manual", level: Number(d.value) };
        break;
      case "profile":
        holder.purifiers = { mode: "auto", profile: d.value };
        break;
      case "target": {
        const [low, high] = SCHED_TARGET;
        const t = Math.max(low, Math.min(high, (holder.humidifiers.target || 45) + Number(d.by)));
        holder.humidifiers = { mode: "auto", target: t };
        break;
      }
      // rules: a new one names the room's first dimension and sets the purifiers as the slot does
      case "rule-add": {
        const slot = day[k];
        slot.rules ||= [];
        if (slot.rules.length >= SCHED_MAX_RULES || !SCHED_DIMS[d.dim]) return;
        slot.rules.push({ when: { [d.dim]: SCHED_DIMS[d.dim].values[0][0] }, purifiers: { ...slot.purifiers }, humidifiers: null });
        break;
      }
      case "rule-when": {
        // Any leaves the dimension out; never Any for each: a rule names one at least
        const rule = day[k].rules[Number(d.c)];
        if (d.value === "any") {
          if (!(d.dim in rule.when) || Object.keys(rule.when).length < 2) return;
          delete rule.when[d.dim];
        } else {
          if (rule.when[d.dim] === d.value) return;
          rule.when[d.dim] = d.value;
        }
        break;
      }
      case "rule-move": {
        const rules = day[k].rules;
        const [i, j] = [Number(d.c), Number(d.c) + Number(d.by)];
        if (j < 0 || j >= rules.length) return;
        [rules[i], rules[j]] = [rules[j], rules[i]];
        break;
      }
      case "rule-remove":
        day[k].rules.splice(Number(d.c), 1);
        break;
      case "rule-use": {
        // Not set: the next rule or the slot's; Set: its own, from the slot's
        const rule = day[k].rules[Number(d.c)];
        const own = d.value === "set";
        if (Boolean(rule[d.group]) === own) return;
        rule[d.group] = own ? { ...day[k][d.group] } : null;
        break;
      }
      case "reset":
        days[sc.sel] = schedDefaultDay();
        break;
      default:
        return;
    }
    this._schedChanged();
  }

  // a slot's settings: with rules (or a room that can have them), a card per
  // rule, Add rule, then Otherwise (the slot's settings)
  _schedSlotBody(x, k, { isNow, dims, sensors, groupCtl, ruleGroup }) {
    const rules = x.rules || [];
    const groups = `<div class="sc-groups">${groupCtl(k, "purifiers", x.purifiers)}${groupCtl(k, "humidifiers", x.humidifiers)}</div>`;
    const sensed = dims.window || dims.presence;
    if (!rules.length && !sensed) return groups;
    const GROUP_WORDS = { purifiers: "purifiers", humidifiers: "humidifiers" };
    // each group's rule now (-1: Otherwise), in the slot that is on now
    const from = isNow ? Object.fromEntries(Object.keys(GROUP_WORDS).map((g) => [g, schedRuleFor(rules, g, sensors)])) : {};
    const tagOf = (i) => Object.keys(from).filter((g) => from[g] === i);
    const nowTag = (list) => (list.length ? `<span class="sc-nowtag">active now · ${list.map((g) => GROUP_WORDS[g]).join(" + ")}</span>` : "");
    const dimIcon = (dim) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STRIP_ICONS[dim]}"></path></svg>`;
    const cards = rules
      .map((rule, ci) => {
        const words = schedRuleWords(rule.when);
        const tracks = Object.entries(SCHED_DIMS)
          .filter(([dim]) => dims[dim] || dim in rule.when)
          .map(([dim, { label, values }]) => {
            const current = rule.when[dim] || "any";
            // Any on the only dimension the rule names: shown, but not Any for each
            const only = dim in rule.when && Object.keys(rule.when).length === 1;
            const options = [["any", "Any"], ...values];
            return `<div class="sc-dim"><span class="sc-pl">${dimIcon(dim)}${label}</span><div class="segs" role="group" aria-label="${esc(
              `${label} in rule ${ci + 1}`,
            )}">${options
              .map(
                ([v, text]) =>
                  `<button class="seg sm${v === current ? " on" : ""}" aria-pressed="${v === current}"${
                    v === "any" && only ? ` disabled title="A rule needs a window or presence value"` : ""
                  } ${schedOp("rule-when", {
                    k,
                    c: ci,
                    dim,
                    value: v,
                  })}>${text}</button>`,
              )
              .join("")}</div>${dims[dim] ? "" : `<span class="hint">no sensor in this room</span>`}</div>`;
          })
          .join("");
        const blocked = Object.keys(GROUP_WORDS)
          .map((g) => [g, schedShadowed(rules, ci, g)])
          .filter(([, j]) => j >= 0);
        const warn = blocked.length
          ? `<span class="sc-warn">Never used for the ${blocked.map(([g]) => GROUP_WORDS[g]).join(" and the ")}: rule ${blocked[0][1] + 1} comes first</span>`
          : "";
        const tag = tagOf(ci);
        return `<div class="sc-rule${tag.length ? " now" : ""}">
          <div class="sc-ch"><span class="sc-cn" aria-label="Rule ${ci + 1}">${ci + 1}</span><span>If <b>${esc(words)}</b></span>${nowTag(tag)}
            <span class="sc-end sc-mv"><button class="step" aria-label="Move rule ${ci + 1} up" ${ci === 0 ? "disabled" : ""} ${schedOp("rule-move", {
              k,
              c: ci,
              by: -1,
            })}>${icon("arrowUp")}</button><button class="step" aria-label="Move rule ${ci + 1} down" ${ci === rules.length - 1 ? "disabled" : ""} ${schedOp(
              "rule-move",
              { k, c: ci, by: 1 },
            )}>${icon("arrowDown")}</button><button class="sc-link" aria-label="${esc(`Delete rule ${ci + 1}, ${words}`)}" ${schedOp("rule-remove", {
              k,
              c: ci,
            })}>Delete</button></span></div>
          <div class="sc-dims">${tracks}</div>${warn}
          <div class="sc-groups">${ruleGroup(x, k, ci, "purifiers")}${ruleGroup(x, k, ci, "humidifiers")}</div>
        </div>`;
      })
      .join("");
    const first = Object.keys(SCHED_DIMS).find((dim) => dims[dim]);
    const add =
      first && rules.length < SCHED_MAX_RULES
        ? `<button class="sc-add sc-addc" ${schedOp("rule-add", { k, dim: first })}>${icon("plus")}Add rule</button>`
        : "";
    const rest = rules.length ? tagOf(-1) : [];
    return `${cards}${add}<div class="sc-def${rest.length ? " now" : ""}"><div class="sc-ch"><span class="pill sc-dtag">Otherwise</span><span class="hint">${
      rules.length ? "the slot's settings, for each group no rule sets" : "the slot's settings · add a rule for the window or presence"
    }</span>${nowTag(rest)}</div>${groups}</div>`;
  }

  // devices left alone after a change on the device: [names]
  _schedHeld(r) {
    const st = r.state || {};
    return [
      ...(st.members || []).filter((m) => m.paused_until).map((m) => this._purifier(m.entity_id)?.title || this._friendly(m.entity_id)),
      ...(st.humidity?.units || [])
        .filter((u) => u.paused_until)
        .map((u) => this._humidifierInfo(u.entity_id)?.title || this._friendly(u.entity_id)),
    ];
  }

  // what the schedule does now: a badge, its lines and buttons. On the room
  // page (`strip`) with its switch and a link to the Schedule page.
  _schedStatusCard(r, { strip = false } = {}) {
    const live = r.state?.schedule || (this._sched?.roomId === r.id ? this._sched.status : null) || { state: "off" };
    const room = esc(r.id);
    const groups = [
      ["purifiers", "Purifiers", r.purifiers.length],
      ["humidifiers", "Humidifiers", (r.humidifiers || []).length],
    ].filter(([, , n]) => n);
    const shown = groups.length ? groups : [["purifiers", "Purifiers", 0]];
    const held = this._schedHeld(r);
    let pill;
    let line;
    let rows = [];
    let buttons = "";
    if (live.state === "off") {
      pill = `<span class="pill sc-badge"><i></i>Off</span>`;
      line = "Schedule is off";
      rows = [`<span class="hint">Purifiers and humidifiers stay as you set them</span>`];
    } else if (live.state === "paused") {
      pill = `<span class="pill sc-badge"><i></i>Paused</span>`;
      line = live.paused_until ? `Paused until ${this._schedWhen(live.paused_until)}` : "Paused until you resume";
      rows = [`<span class="hint">The schedule applies nothing. Resume applies the current slot.</span>`];
      buttons = `<button class="btn" ${schedOp("resume", { room: r.id })}>Resume schedule</button>`;
    } else {
      const over = live.state === "overridden";
      pill = over
        ? `<span class="pill sc-badge ovr"><i></i>Set on room</span>`
        : `<span class="pill sc-badge fol"><i></i>Following</span>`;
      line = shown.map(([g, label]) => `${label} ${schedWords(g, live[g]?.setting)}`).join(" · ");
      // a group set on the room: until when, and End now
      rows = shown
        .filter(([g]) => live[g]?.overridden)
        .map(
          ([g, label]) =>
            `<span class="sc-grp"><b>${esc(label)}</b> set on the room · back to the schedule ${
              live[g].override_until ? `at ${esc(this._schedWhen(live[g].override_until))}` : "when you resume"
            } <button class="sc-link" ${schedOp("resume", { room: r.id, group: g })}>End now</button></span>`,
        );
      // a slot with rules: the room now, and each group's rule (or the slot's settings)
      if (live.rules) {
        const sensed = Object.entries(live.sensors || {})
          .filter(([, v]) => v)
          .map(([key, v]) => `<span class="sc-chip">${esc(key === "window" ? `Window ${v}` : cap(v))}</span>`)
          .join("");
        const ruleOf = (g) => live[g]?.rule ?? null;
        const same = shown.every(([g]) => ruleOf(g) === ruleOf(shown[0][0]));
        const words = (n) => (n == null ? "the slot's settings" : `rule ${n}`);
        const which = same
          ? `${shown.map(([, label], i) => (i ? label.toLowerCase() : label)).join(" and ")}: <b>${words(ruleOf(shown[0][0]))}</b>`
          : shown.map(([g, label]) => `${label}: <b>${words(ruleOf(g))}</b>`).join(" · ");
        rows.push(`<span class="sc-grp">${sensed}<span>${which}</span></span>`);
      }
      // the next change: each group as it is set then
      rows.push(
        `<span class="sc-grp hint">${
          live.next_start
            ? `Next: ${esc(
                shown.map(([g, label]) => `${label} ${schedWords(g, live[g]?.next || live[g]?.setting)}`).join(" · "),
              )} at ${esc(this._schedWhen(live.next_start))}`
            : "The same all week"
        }${live.rules ? " · rules follow window and presence" : ""}</span>`,
      );
      buttons = over
        ? `<button class="btn" ${schedOp("resume", { room: r.id })}>Resume schedule</button>`
        : `<button class="btn icon-text" ${schedOp("pause", { room: r.id })} title="Pause until the next slot with other settings">${icon(
            "pause",
          )}Pause</button>`;
    }
    if (held.length)
      rows.push(
        `<span class="sc-grp"><b>${held.length} device${held.length > 1 ? "s" : ""}</b> set on the device: ${esc(held.join(", "))}</span>`,
      );
    if (held.length)
      buttons += `<button class="btn" ${schedOp("resume", { room: r.id, devices: "1" })} title="Set the devices changed by hand again">${
        live.state === "off" ? "Take back devices" : "Resume all"
      }</button>`;
    const busy = this._schedBusy?.has(r.id);
    // while an action runs: its buttons wait
    if (busy) buttons = buttons.replaceAll("<button ", "<button disabled ");
    const on = this._schedOn(r);
    const toggle = strip
      ? `<label class="sc-en">Schedule <button class="switch${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-label="Schedule"${
          busy ? " disabled" : ""
        } ${schedOp(
          "enable",
          { room: r.id, value: String(!on) },
        )}><span></span></button></label><button class="btn icon-text" data-action="navigate" data-path="${esc(
          this._schedPath(r.id),
        )}">${icon("calendar")}Edit schedule</button>`
      : "";
    return `<section class="card sc-strip" aria-label="Schedule" data-room="${room}">
      ${pill}
      <div class="sc-text"><div class="sc-line">${esc(line)}</div>${rows.join("")}</div>
      <div class="sc-actions">${this._schedBusyHtml(r.id)}${buttons}${toggle}</div>
    </section>`;
  }

  _schedulePage() {
    const status = this._roomsStatus();
    if (status) return status;
    const r = (this._rooms?.rooms || []).find((x) => x.id === this._schedId);
    if (!r)
      return `<div class="card empty"><p>This room no longer exists.</p>
        <button class="btn" data-action="navigate" data-path="${esc(this._roomsPath())}">All rooms</button></div>`;
    const sc = this._sched;
    if (!sc || sc.roomId !== r.id || sc.loading) {
      if (!sc || sc.roomId !== r.id) Promise.resolve().then(() => this._loadSchedule());
      return `<div class="card empty"><p class="muted">Loading the schedule…</p></div>`;
    }
    if (sc.error)
      return `<div class="card empty"><p class="bad">${esc(sc.error)}</p>
        <button class="btn" ${schedOp("reload")}>Try again</button></div>`;
    const s = sc.draft;
    const enabled = this._schedOn(r);
    const now = this._haNow();
    // the rows of the week: the default day, then the days with their own schedule
    const rowsOf = [SCHED_DEF, ...[0, 1, 2, 3, 4, 5, 6].filter((i) => s.own[i])];
    const follows = (i) => i !== SCHED_DEF && !s.own[i];
    const dayName = (i) => (i === SCHED_DEF ? "Default day" : SCHED_DAY_NAMES[i]);
    const keys = [];
    for (const i of rowsOf) for (const x of s.days[i]) if (!keys.includes(schedKey(x))) keys.push(schedKey(x));
    const colorOf = (x) => SCHED_COLORS[keys.indexOf(schedKey(x)) % SCHED_COLORS.length];
    const both = (x) => `Purifiers ${schedWords("purifiers", x.purifiers)} · Humidifiers ${schedWords("humidifiers", x.humidifiers)}`;
    const sum = (x) => `${both(x)}${schedCount(x.rules?.length)}`;
    const span = (x) => `${schedTime(x.start)}–${schedTime(x.end)}`;
    // the room's dimensions (by its window and presence sensors), and the room now
    const dims = {
      window: r.sensors.some((x) => x.type === "window") || detects(r.window_detect),
      presence: r.sensors.some((x) => x.type === "presence"),
    };
    const winOpen = r.state?.window?.open;
    const occupied = r.state?.presence?.occupied;
    const sensors = {
      window: winOpen == null ? null : winOpen ? "open" : "closed",
      presence: occupied == null ? null : occupied ? "occupied" : "empty",
    };

    // how long a change on the room holds
    const ov = s.override;
    const ovMin = ov.minutes < 60 ? `${ov.minutes} min` : `${formatNumber(ov.minutes / 60)} h`;
    const overrideCard = `<section class="card sc-card" aria-labelledby="sc-ov-h"><div class="sc-row">
      <div class="sc-grow"><h2 id="sc-ov-h">A change on the room</h2>
        <div class="hint">Set on the room page, a card, the room's fan or an automation. The schedule leaves that group alone, then takes over again.</div></div>
      <div class="segs" role="group" aria-label="A change on the room lasts">${[
        ["next_slot", "Until the next slot"],
        ["minutes", "For a time"],
      ]
        .map(
          ([v, label]) =>
            `<button class="seg sm${ov.kind === v ? " on" : ""}" aria-pressed="${ov.kind === v}" ${schedOp("override", { value: v })}>${label}</button>`,
        )
        .join("")}</div>
      ${
        ov.kind === "minutes"
          ? `<span class="stepper"><button class="step" aria-label="Shorter" ${schedOp("override-min", { by: -1 })}>−</button><span class="val">${esc(
              ovMin,
            )}</span><button class="step" aria-label="Longer" ${schedOp("override-min", { by: 1 })}>+</button></span>`
          : ""
      }
    </div></section>`;

    const defDays = [0, 1, 2, 3, 4, 5, 6].filter((i) => !s.own[i]);
    const ownDays = [0, 1, 2, 3, 4, 5, 6].filter((i) => s.own[i]);
    const dayList = (list) =>
      list.length === 5 && list.join() === "0,1,2,3,4" ? "Mon–Fri" : list.length === 7 ? "every day" : list.map((i) => SCHED_DAY_SHORT[i]).join(", ");
    // the week: a bar for the default day and each day with its own schedule, coloured by settings
    const week = rowsOf
      .map((i) => {
        const day = s.days[i];
        const segs = day
          .map((x) => {
            const len = x.end - x.start;
            const n = x.rules?.length || 0;
            return `<span class="sc-wseg${len < 360 ? " short" : ""}" style="flex: 0 0 ${(len / 14.4).toFixed(3)}%; background: ${colorOf(x)}" title="${esc(
              `${span(x)} · ${sum(x)}`,
            )}">${len >= 120 ? `${schedTime(x.start)}${n ? ` ◆${n}` : ""}` : ""}</span>`;
          })
          .join("");
        const today = i === now.day || (i === SCHED_DEF && !s.own[now.day]);
        const marker = today ? `<span class="sc-now" style="left: ${(now.minute / 14.4).toFixed(2)}%"></span>` : "";
        const sel = i === sc.sel;
        const isDef = i === SCHED_DEF;
        return `<button class="sc-wrow${sel ? " on" : ""}${isDef ? " def" : ""}" aria-pressed="${sel}" aria-label="${esc(
          `${isDef ? "Default day" : `${SCHED_DAY_NAMES[i]}, own schedule`}, ${day.length} slot${day.length > 1 ? "s" : ""}`,
        )}" ${schedOp("day", { day: i })}><span class="sc-wday">${isDef ? "Default" : SCHED_DAY_SHORT[i]}</span><span class="sc-wbar${
          enabled ? "" : " off"
        }">${segs}${marker}</span><span class="sc-wcnt">${isDef ? "" : "own"}</span></button>`;
      })
      .join("");
    const legend = keys
      .map((key, i) => {
        const [p, h, c] = JSON.parse(key);
        return `<span><i style="background: ${SCHED_COLORS[i % SCHED_COLORS.length]}"></i>${esc(
          sum({ purifiers: p, humidifiers: h, rules: c }),
        )}</span>`;
      })
      .join("");
    const weekCard = `<section class="card sc-card" aria-labelledby="sc-wk-h">
      <div class="sc-row"><h2 id="sc-wk-h">Week</h2><span class="hint">Days use the default unless they have their own · same color, same settings</span></div>
      <div class="sc-dtags" role="group" aria-label="Days that use the default"><span class="sc-dlab">Default on</span><div class="sc-dtlist">${
        defDays.length
          ? defDays
              .map(
                (i) =>
                  `<button class="sc-dtg${sc.sel === i ? " on" : ""}" aria-pressed="${sc.sel === i}" aria-label="${SCHED_DAY_NAMES[i]}, uses the default" ${schedOp(
                    "day",
                    { day: i },
                  )}>${SCHED_DAY_SHORT[i]}</button>`,
              )
              .join("")
          : `<span class="hint">no day · every day has its own schedule</span>`
      }</div></div>
      <div class="sc-ticks" aria-hidden="true"><span></span><div><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div><span></span></div>
      ${week}
      <div class="sc-legend">${legend}</div>
    </section>`;

    // the selected day: its slots as cards
    const day = s.days[sc.sel];
    const at = (k, c) => (c == null ? { k } : { k, c });
    const segs = (k, group, op, options, current, label, c) =>
      `<div class="segs" role="group" aria-label="${esc(label)}">${options
        .map(
          ([v, text]) =>
            `<button class="seg sm${v === current ? " on" : ""}" aria-pressed="${v === current}" ${schedOp(op, {
              ...at(k, c),
              group,
              value: v,
            })}>${esc(text)}</button>`,
        )
        .join("")}</div>`;
    const NAMES = { purifiers: "Purifiers", humidifiers: "Humidifiers" };
    const ctlOf = (k, group, g, c) => {
      const label = NAMES[group];
      const mode = segs(k, group, "mode", [["off", "Off"], ["manual", "Manual"], ["auto", "Auto"]], g.mode, `${label} mode`, c);
      const more =
        g.mode === "manual"
          ? segs(k, group, "level", [1, 2, 3, 4].map((n) => [String(n), String(n)]), String(g.level), `${label} level`, c)
          : g.mode === "auto" && group === "purifiers"
            ? segs(k, group, "profile", [["quiet", "Quiet"], ["normal", "Normal"], ["fast", "Fast"]], g.profile, "Purifiers profile", c)
            : g.mode === "auto"
              ? `<span class="stepper"><button class="step" aria-label="Lower the target humidity" ${
                  g.target <= SCHED_TARGET[0] ? "disabled" : ""
                } ${schedOp("target", { ...at(k, c), by: -5 })}>−</button><span class="val">${g.target} %</span><button class="step" aria-label="Raise the target humidity" ${
                  g.target >= SCHED_TARGET[1] ? "disabled" : ""
                } ${schedOp("target", { ...at(k, c), by: 5 })}>+</button></span>`
              : "";
      return `<div class="sc-ctl">${mode}${more}</div>`;
    };
    const groupCtl = (k, group, g) => `<div class="sc-part"><span class="sc-ph">${NAMES[group]}</span>${ctlOf(k, group, g)}</div>`;
    // in a rule: Not set (the next rule, else the slot's setting) or Set (its own)
    const ruleGroup = (x, k, c, group) => {
      const own = x.rules[c][group];
      const choice = `<div class="segs" role="group" aria-label="${esc(`${NAMES[group]} in rule ${c + 1}`)}">${[
        ["default", "Not set"],
        ["set", "Set"],
      ]
        .map(([v, text]) => {
          const on = (v === "set") === Boolean(own);
          return `<button class="seg sm${on ? " on" : ""}" aria-pressed="${on}" ${schedOp("rule-use", { k, c, group, value: v })}>${text}</button>`;
        })
        .join("")}</div>`;
      return `<div class="sc-part"><div class="sc-cg"><span class="sc-ph">${NAMES[group]}</span>${choice}</div>${
        own ? ctlOf(k, group, own, c) : `<span class="hint">Next rule, else the slot: <b>${esc(schedWords(group, x[group]))}</b></span>`
      }</div>`;
    };
    const slots = day
      .map((x, k) => {
        const last = k === day.length - 1;
        const isNow = (sc.sel === now.day || (sc.sel === SCHED_DEF && !s.own[now.day])) && x.start <= now.minute && now.minute < x.end;
        const time = (edge, value, label) =>
          edge < 0 || edge >= day.length - 1
            ? `<b>${schedTime(value)}</b>`
            : `<button class="step" aria-label="${label} 30 minutes earlier" ${schedOp("edge", { k: edge, by: -30 })}>−</button><b>${schedTime(
                value,
              )}</b><button class="step" aria-label="${label} 30 minutes later" ${schedOp("edge", { k: edge, by: 30 })}>+</button>`;
        return `<article class="card sc-slot${day.length > 1 ? " del" : ""}" style="--c: ${colorOf(x)}" aria-label="Slot ${span(x)}">
          <div class="sc-sh">
            <div class="sc-st"><div class="sc-tt"><b>${span(x)}</b>${
              isNow ? `<span class="pill act"><i></i>Now</span>` : ""
            }</div><span class="hint">${esc(sum(x))}</span></div>
            <div class="sc-times"><span>Start</span>${time(k - 1, x.start, "Start")}<span>End</span>${time(last ? -1 : k, x.end, "End")}${
              day.length > 1
                ? `<button class="sc-del" aria-label="Delete the slot ${span(x)}" title="Delete the slot" ${schedOp("remove", { k })}>${icon(
                    "delete",
                  )}</button>`
                : ""
            }</div>
          </div>
          ${this._schedSlotBody(x, k, { isNow, dims, sensors, groupCtl, ruleGroup })}
        </article>`;
      })
      .join("");
    const canAdd = day.some((x) => x.end - x.start >= 60);
    const sel = sc.sel;
    const rulesHint = day.some((x) => x.rules?.length) ? " · ◆N: the slot's rules" : "";
    const sub = follows(sel)
      ? "Uses the default day"
      : sel === SCHED_DEF
        ? `Used by ${defDays.length ? dayList(defDays) : "no day"} · ${day.length} slot${day.length > 1 ? "s" : ""}${rulesHint}`
        : `Own schedule · ${day.length} slot${day.length > 1 ? "s" : ""}${rulesHint}`;
    const tools =
      sel === SCHED_DEF
        ? `<span class="hint">${ownDays.length ? `${esc(dayList(ownDays))} ${ownDays.length > 1 ? "have their" : "has its"} own schedule` : "No day has its own schedule"}</span>
          <button class="btn" ${schedOp("reset")}>Reset slots</button>`
        : follows(sel)
          ? ""
          : `<button class="btn" ${schedOp("follow")}>Back to default</button>`;
    const body = follows(sel)
      ? `<div class="sc-follow"><div class="sc-grow"><b>${SCHED_DAY_NAMES[sel]} follows the default day</b>
          <div class="hint">Changes to the default apply here too. Give this day its own schedule to change only ${SCHED_DAY_NAMES[sel]}.</div></div>
          <button class="btn" ${schedOp("day", { day: SCHED_DEF })}>Edit default</button>
          <button class="btn primary" ${schedOp("own")}>Own schedule for ${SCHED_DAY_SHORT[sel]}</button></div>`
      : `<div class="sc-slots">${slots}</div>
      <button class="sc-add" ${canAdd ? "" : "disabled"} ${schedOp("add")}>${icon("plus")}Add a slot <span class="hint">cuts the longest slot in half</span></button>`;
    const dayCard = `<section class="card sc-card" aria-labelledby="sc-day-h">
      <div class="sc-row"><h2 id="sc-day-h">${dayName(sel)}</h2><span class="hint sc-grow">${esc(sub)}${sc.saving ? " · saving…" : ""}</span>
        ${tools}
      </div>
      ${body}
    </section>`;
    return `<div class="gd sc">${this._schedStatusCard(r)}${overrideCard}${weekCard}${dayCard}</div>`;
  }

  // --- room editor -------------------------------------------------------------------

  // the draft for the route's room, once the rooms are in
  _ensureEdit() {
    if (this._edit || !this._rooms) return;
    const key = this._roomKey || "new";
    let draft;
    if (key === "new" || key.startsWith("new/")) {
      draft = JSON.parse(JSON.stringify(ROOM_DEFAULTS));
      const area = key.slice(4) || null;
      this._edit = { draft, addOpen: null, saving: false, preview: null, previewError: null, previewSeq: 0, suggested: [] };
      if (area) this._pickArea(area);
    } else {
      const r = this._rooms.rooms.find((x) => x.id === key);
      if (!r) {
        this._edit = { missing: true };
        return;
      }
      const { state, entities, ...rest } = r;
      draft = JSON.parse(JSON.stringify(rest));
      this._edit = { draft, addOpen: null, saving: false, preview: null, previewError: null, previewSeq: 0, suggested: [] };
      if (draft.area_id) this._loadSuggest(draft.area_id, false);
    }
    this._schedulePreview(0);
  }

  // a new room's area: its devices in no room are picked at once, its
  // sensors once the backend has suggested them
  _pickArea(area) {
    const d = this._edit.draft;
    d.area_id = area;
    if (d.id) return;
    const free = (list) => list.filter((p) => p.area_id === area && !p.room_id).map((p) => p.entity_id);
    d.purifiers = free(this._rooms.purifiers || []);
    d.humidifiers = free(this._rooms.humidifiers || []);
    d.thermostat = null;
    d.ac_units = [];
    d.sensors = [];
    d.removed_sensors = [];
    this._loadSuggest(area, true);
  }

  // the area's sensors: picked ones (the area's own temperature and humidity)
  // are added to a new room; the rest are offered under Add sensor
  async _loadSuggest(area, pick) {
    const e = this._edit;
    if (!this._hass?.callWS) return;
    try {
      const result = await this._hass.callWS({ type: "room_climate/rooms/suggest", area_id: area });
      if (this._edit !== e || e.draft.area_id !== area) return;
      e.suggested = result.sensors || [];
      if (pick) {
        // the main thermostat (room-level, a wrapper, or the only one) and the A/C units
        e.draft.thermostat = result.thermostat || null;
        e.draft.ac_units = result.ac_units || [];
        const have = new Set(e.draft.sensors.map((s) => s.entity_id));
        for (const s of e.suggested)
          if (s.picked && !have.has(s.entity_id))
            e.draft.sensors.push({ entity_id: s.entity_id, type: s.type, source: "manual" });
        this._schedulePreview(0);
      }
      this._render();
    } catch (err) {
      // no suggestions: the sensors are added by hand
    }
  }

  _setPath(obj, path, value) {
    const keys = path.split(".");
    let at = obj;
    for (const k of keys.slice(0, -1)) at = at[k] ||= {};
    at[keys[keys.length - 1]] = value;
  }

  _setDraft(field, value) {
    const d = this._edit.draft;
    if (field === "area_id") this._pickArea(value || null);
    else this._setPath(d, field, value);
    this._schedulePreview();
    this._render();
  }

  // purifiers that can be saved: not in another room
  _draftPurifiers() {
    const d = this._edit.draft;
    return d.purifiers.filter((m) => {
      const p = this._purifier(m);
      return p && (!p.room_id || p.room_id === d.id);
    });
  }

  // humidifiers that can be saved: Levoit ones in no other room, and on/off units
  _draftHumidifiers() {
    const d = this._edit.draft;
    return (d.humidifiers || []).filter((h) => {
      const info = this._humidifierInfo(h);
      return !info || !info.room_id || info.room_id === d.id;
    });
  }

  // the main thermostat and A/C units that can be saved: in no other room
  _draftThermostat() {
    const d = this._edit.draft;
    const t = d.thermostat ? this._thermoInfo(d.thermostat) : null;
    return t && t.type === "heating" && (!t.room_id || t.room_id === d.id) ? t.device_id : null;
  }

  _draftAcUnits() {
    const d = this._edit.draft;
    return (d.ac_units || []).filter((id) => {
      const t = this._thermoInfo(id);
      return t && t.type === "ac" && (!t.room_id || t.room_id === d.id);
    });
  }

  // the sensors as the backend will pick them: the devices' (minus removed
  // ones), then the user's own
  _draftSensors() {
    const d = this._edit.draft;
    const removed = new Set(d.removed_sensors);
    const out = [];
    const seen = new Set();
    const devices = [
      ...this._draftPurifiers().map((m) => this._purifier(m)),
      ...this._draftHumidifiers().map((h) => this._humidifierInfo(h)),
      ...[this._draftThermostat(), ...this._draftAcUnits()].map((id) => id && this._thermoInfo(id)),
    ].filter(Boolean);
    for (const p of devices)
      for (const s of p.sensors) {
        if (removed.has(s.entity_id) || seen.has(s.entity_id)) continue;
        seen.add(s.entity_id);
        out.push({ ...s, source: "auto", label: p.title });
      }
    for (const s of d.sensors) {
      if (s.source !== "manual" || seen.has(s.entity_id)) continue;
      seen.add(s.entity_id);
      out.push({ ...s, label: this._friendly(s.entity_id) });
    }
    return out;
  }

  _sensorValue(entityId, type, attribute) {
    const st = this._hass?.states?.[entityId];
    if (!this._usable(st)) return "offline";
    // a climate entity's reading: its attribute, in Home Assistant's unit
    if (attribute) {
      const v = Number(st.attributes?.[attribute]);
      return Number.isFinite(v) ? this._degrees(v) : "no value";
    }
    if (type === "window") return st.state === "on" ? "Open" : st.state === "off" ? "Closed" : st.state;
    if (type === "presence") return st.state === "on" ? "Detected" : st.state === "off" ? "Clear" : st.state;
    const v = parseFloat(st.state);
    if (!Number.isFinite(v)) return st.state;
    if (type === "aqi") return indexWord(indexLevelOf(v)) || "—";
    const unit = st.attributes.unit_of_measurement;
    const digits = type === "temperature" ? 1 : 0;
    return `${formatNumber(Math.round(v * 10 ** digits) / 10 ** digits)}${unit ? ` ${unit}` : ""}`;
  }

  _thresholdError() {
    const t = this._edit.draft.thresholds;
    const bad = THRESHOLD_TYPES.find((k) => t[k].some((v, i) => !Number.isFinite(v) || (i && v < t[k][i - 1])));
    if (bad) return `${SENSOR_TYPE_INFO[bad].label}: each air quality must start at or above the one before`;
    const h = this._edit.draft.hum_steps || [];
    return h.some((v, i) => i && v <= h[i - 1]) ? "Humidity: each level must start further below the target" : "";
  }

  // the thresholds of a type with handle i moved to slider position u (0-1),
  // kept between its neighbours
  _thAt(type, i, u) {
    const values = [...this._edit.draft.thresholds[type]];
    const low = i ? values[i - 1] + 1 : 1;
    const high = i < values.length - 1 ? values[i + 1] - 1 : TH_MAX;
    values[i] = Math.max(low, Math.min(high, thValue(u)));
    return values;
  }

  // the humidity steps with handle i moved to v % below the target
  _humAt(i, v) {
    const values = [...(this._edit.draft.hum_steps || HUM_STEPS)];
    const low = i ? values[i - 1] + 1 : Math.ceil(HUM_START) + 1;
    const high = i < values.length - 1 ? values[i + 1] - 1 : HUM_STEPS_MAX;
    values[i] = Math.max(low, Math.min(high, Math.round(v)));
    return values;
  }

  _draftPayload() {
    const d = this._edit.draft;
    return {
      ...d,
      id: d.id || undefined,
      purifiers: this._draftPurifiers(),
      humidifiers: this._draftHumidifiers(),
      thermostat: this._draftThermostat(),
      ac_units: this._draftAcUnits(),
      sensors: d.sensors.filter((s) => s.source === "manual"),
    };
  }

  _schedulePreview(delay = 250) {
    clearTimeout(this._previewTimer);
    this._previewTimer = setTimeout(() => this._loadPreview(), delay);
  }

  async _loadPreview() {
    const e = this._edit;
    if (!e || e.missing || !this._hass || this._view !== "room") return;
    const seq = ++e.previewSeq;
    try {
      const result = await this._hass.callWS({ type: "room_climate/rooms/preview", room: this._draftPayload() });
      if (this._edit !== e || e.previewSeq !== seq) return;
      e.preview = result;
      e.previewError = null;
    } catch (err) {
      if (this._edit !== e || e.previewSeq !== seq) return;
      e.previewError = err?.message || String(err);
    }
    this._render();
  }

  _draftName() {
    const d = this._edit?.draft;
    if (!d) return "";
    return this._areaName(d.area_id) || d.name?.trim() || "";
  }

  async _saveEdit() {
    const e = this._edit;
    if (!e?.draft || e.saving) return;
    if (!this._draftName()) {
      this._toast("Pick the room's area");
      return;
    }
    e.saving = true;
    this._render();
    try {
      const saved = await this._hass.callWS({ type: "room_climate/rooms/save", room: this._draftPayload() });
      this._toast(`${this._draftName()} saved`);
      this._edit = null;
      this._navigate(this._roomsPath(saved?.id ? encodeURIComponent(saved.id) : ""));
    } catch (err) {
      this._toast(`${err.message || err}`);
    } finally {
      e.saving = false;
      this._render();
    }
  }

  // the apply button: the saved room runs its settings now
  async _applyEdit() {
    const d = this._edit?.draft;
    if (!d?.id) return;
    try {
      await this._hass.callWS({ type: "room_climate/rooms/apply", room_id: d.id });
      this._toast(`${this._draftName() || "Room"}: sent to the devices`);
    } catch (err) {
      this._toast(`${err.message || err}`);
    }
  }

  async _deleteEdit() {
    const d = this._edit?.draft;
    if (!d?.id) return;
    const ok = await this._confirm({
      title: "Delete room?",
      text: `${this._draftName()} is deleted. Its devices keep running as they are.`,
      action: "Delete",
    });
    if (!ok) return;
    try {
      await this._hass.callWS({ type: "room_climate/rooms/delete", room_id: d.id });
      this._edit = null;
      this._navigate(this._roomsPath());
    } catch (err) {
      this._toast(`${err.message || err}`);
    }
  }

  _edSwitch(field, label) {
    const on = Boolean(field.split(".").reduce((o, k) => o?.[k], this._edit.draft));
    return `<button class="switch${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-label="${esc(
      label,
    )}" data-action="ed-set" data-field="${field}" data-value="${!on}"><span></span></button>`;
  }

  _edNumber(field, label, { min = 0, step = "1" } = {}) {
    const value = field.split(".").reduce((o, k) => o?.[k], this._edit.draft);
    return `<input class="num" type="number" min="${min}" step="${step}" value="${esc(value)}" data-ed-field="${field}" aria-label="${esc(
      label,
    )}">`;
  }

  // segments that set one field, or a mode with Off (`action` ed-aq / ed-hum)
  _edSegs(field, options, current, label, action = "ed-set") {
    return `<div class="segs" role="group" aria-label="${esc(label)}">${options
      .map(
        ([value, text]) =>
          `<button class="seg${value === current ? " on" : ""}" aria-pressed="${value === current}" data-action="${action}" data-field="${field}" data-value="${value}">${esc(
            text,
          )}</button>`,
      )
      .join("")}</div>`;
  }

  // a device of the room in the editor: its picture, what it is, its area
  // when another, offline, and × to take it out of the room
  _edDevRow(p, { kind, id, sub, tile, entity }) {
    const d = this._edit.draft;
    const tags = [];
    if (p.area_id && p.area_id !== d.area_id) tags.push(["", this._areaName(p.area_id)]);
    const ent = entity || p.fan || p.entity_id;
    if (ent && this._offline(ent)) tags.push(["err", "Offline"]);
    return `<div class="mem dev-row">${tile || deviceTile(p.model, p.photo_url)}
      <span class="mem-text"><span class="mem-name">${esc(p.title)}</span><span class="hint">${esc(sub)}</span></span>
      <span class="tags">${tags
        .filter(([, label]) => label)
        .map(([k, label]) => `<span class="tag ${k}">${esc(label)}</span>`)
        .join("")}</span>
      <button class="icon-btn" data-action="ed-dev-remove" data-kind="${kind}" data-id="${esc(id)}" aria-label="Remove ${esc(
        p.title,
      )} from the room" title="Remove from the room">${icon("close")}</button>
    </div>`;
  }

  // a thermostat in words: main or A/C, what it regulates, its reading
  _thermoSub(t) {
    const reading = t.sensors?.[0];
    const value = reading ? this._sensorValue(reading.entity_id, "temperature", reading.attribute) : "";
    const what =
      t.type === "ac"
        ? "A/C unit"
        : `Main thermostat${t.room_level ? " · the whole room" : t.wrapper ? " · regulates a valve" : ""}`;
    return [what, value && value !== "offline" ? value : ""].filter(Boolean).join(" · ");
  }

  // the room's main thermostat or one of its A/C units, in the editor
  _edThermo(t) {
    return this._edDevRow(t, {
      kind: t.type === "ac" ? "ac" : "thermostat",
      id: t.device_id,
      sub: this._thermoSub(t),
      tile: deviceTile(thermoShape(t), null),
      entity: t.climate,
    });
  }

  _roomEditor() {
    const status = this._roomsStatus();
    if (status) return status;
    this._ensureEdit();
    const e = this._edit;
    if (e.missing)
      return `<div class="card empty"><p>This room no longer exists.</p>
        <button class="btn" data-action="navigate" data-path="${esc(this._roomsPath())}">All rooms</button></div>`;
    const d = e.draft;
    const areaName = this._areaName(d.area_id) || "the room's area";

    // General: the area (a room takes its name from it)
    const roomOf = {};
    for (const r of this._rooms.rooms || []) if (r.area_id && r.id !== d.id) roomOf[r.area_id] = r;
    const areas = Object.values(this._hass?.areas || {}).sort((a, b) => a.name.localeCompare(b.name));
    const areaOptions = `${d.area_id ? "" : `<option value="" selected>Pick an area</option>`}${areas
      .map(
        (a) =>
          `<option value="${esc(a.area_id)}"${a.area_id === d.area_id ? " selected" : ""}${roomOf[a.area_id] ? " disabled" : ""}>${esc(
            a.name,
          )}${roomOf[a.area_id] ? " · a room already" : ""}</option>`,
      )
      .join("")}`;
    const general = `<div class="card section">
      <div class="sec-head"><h2>General</h2></div>
      <div class="ged-fields">
        <label class="field">Room (Home Assistant area)<select class="inp" data-ed-field="area_id">${areaOptions}</select></label>
        ${
          d.area_id
            ? `<label class="field">Name and icon<input class="inp" type="text" value="From the area" disabled></label>`
            : `<label class="field">Name<input class="inp" type="text" data-ed-field="name" value="${esc(d.name)}" placeholder="Living room"></label>`
        }
      </div>
      ${d.area_id ? "" : `<div class="hint pad">A room is one of your areas: pick one and the room takes its name and icon.</div>`}
    </div>`;

    // Devices: the room's by kind, each with × to remove; Add device offers the
    // rest (this area's first), leaving out the ones in another room
    const purifiers = new Set(this._draftPurifiers());
    const humidifiers = new Set(this._draftHumidifiers());
    const thermostat = this._draftThermostat();
    const acUnits = new Set(this._draftAcUnits());
    const sensorWords = (p) =>
      p.sensors.length ? p.sensors.map((s) => SENSOR_TYPE_INFO[s.type]?.label || s.type).join(", ") : "no sensors";
    const otherRoom = (x) => x.room_id && x.room_id !== d.id;
    const groups = { purifier: [], humidifier: [], heat: [] };
    const offers = { area: [], other: [] };
    const offer = (x, kind, id, what, entity) =>
      offers[d.area_id && x.area_id === d.area_id ? "area" : "other"].push({
        kind,
        id,
        title: x.title,
        sub: [
          what,
          x.area_id && x.area_id !== d.area_id ? this._areaName(x.area_id) : "",
          entity && this._offline(entity) ? "offline" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      });
    for (const p of this._rooms.purifiers || []) {
      if (purifiers.has(p.entity_id))
        groups.purifier.push(
          this._edDevRow(p, {
            kind: "purifier",
            id: p.entity_id,
            sub: [p.model, `${p.speeds} speeds`, sensorWords(p)].filter(Boolean).join(" · "),
          }),
        );
      else if (!otherRoom(p)) offer(p, "purifier", p.entity_id, "Purifier", p.entity_id);
    }
    for (const p of this._rooms.humidifiers || []) {
      if (humidifiers.has(p.entity_id))
        groups.humidifier.push(
          this._edDevRow(p, {
            kind: "humidifier",
            id: p.entity_id,
            sub: [p.model, `${p.speeds} mist levels${p.warm ? " · warm mist" : ""}`, sensorWords(p)].filter(Boolean).join(" · "),
          }),
        );
      else if (!otherRoom(p)) offer(p, "humidifier", p.entity_id, "Humidifier", p.fan || p.entity_id);
    }
    // on/off humidifiers: any switch or humidifier entity
    for (const h of [...humidifiers].filter((x) => !this._humidifierInfo(x)))
      groups.humidifier.push(
        this._edDevRow(
          { title: this._friendly(h), entity_id: h },
          { kind: "humidifier", id: h, sub: `On/off humidifier · ${h}`, tile: `<span class="dev-tile">${icon("power")}</span>` },
        ),
      );
    // one main thermostat and A/C units, offered from the area and from no
    // area (a home has many valves)
    for (const t of this._rooms.thermostats || []) {
      const chosen = t.type === "ac" ? acUnits.has(t.device_id) : t.device_id === thermostat;
      if (chosen) groups.heat.push(this._edThermo(t));
      else if (!otherRoom(t) && (!t.area_id || t.area_id === d.area_id))
        offer(
          t,
          t.type === "ac" ? "ac" : "thermostat",
          t.device_id,
          t.type === "ac" ? "A/C unit" : thermostat ? "Thermostat · instead of the main one" : "Thermostat",
          t.climate,
        );
    }
    const known = new Set([
      ...(this._rooms.humidifiers || []).map((h) => h.entity_id),
      ...(this._rooms.humidifiers || []).map((h) => h.fan),
      ...(this._rooms.purifiers || []).map((x) => x.entity_id),
      ...humidifiers,
    ]);
    const plugs =
      e.addOpen === "onoff"
        ? Object.values(this._hass?.states || {})
            .filter((st) => /^(switch|humidifier)\./.test(st.entity_id) && !known.has(st.entity_id))
            .map((st) => ({ entity_id: st.entity_id, label: st.attributes.friendly_name || st.entity_id }))
            .sort((a, b) => a.label.localeCompare(b.label))
            .slice(0, 60)
        : [];
    const plugMenu =
      e.addOpen === "onoff"
        ? `<div class="menu" role="menu"><div class="mh">Switches and humidifiers</div>${
            plugs.length
              ? plugs
                  .map(
                    (x) =>
                      `<button role="menuitem" data-action="ed-add-onoff" data-entity="${esc(x.entity_id)}"><span>${esc(
                        x.label,
                      )}</span><span class="mono-id">${esc(x.entity_id)}</span></button>`,
                  )
                  .join("")
              : `<div class="hint menu-empty">No other switch or humidifier entity</div>`
          }</div>`
        : "";
    const heatCount = (thermostat ? 1 : 0) + acUnits.size;
    const count = purifiers.size + humidifiers.size + heatCount;
    const item = (o) =>
      `<button role="menuitem" data-action="ed-dev-add" data-kind="${o.kind}" data-id="${esc(o.id)}"><span>${esc(
        o.title,
      )}</span><span class="hint">${esc(o.sub)}</span></button>`;
    // an empty room shows the choices at once
    const devMenu = `<div class="menu${count ? "" : " inline"}" role="menu" aria-label="Add a device">${
      offers.area.length ? `<div class="mh">In ${esc(areaName)}</div>${offers.area.map(item).join("")}` : ""
    }${offers.other.length ? `<div class="mh">Other areas</div>${offers.other.map(item).join("")}` : ""}
      <div class="mh">Other devices</div>
      <button role="menuitem" data-action="ed-add-toggle" data-menu="onoff"><span>On/off humidifier</span><span class="hint">Smart plug or switch</span></button>
      <button role="menuitem" disabled><span>Other fans</span><span class="hint">Coming later</span></button>
    </div>`;
    const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const counts = [
      purifiers.size ? plural(purifiers.size, "purifier") : "",
      humidifiers.size ? plural(humidifiers.size, "humidifier") : "",
      heatCount ? plural(heatCount, "thermostat") : "",
    ].filter(Boolean);
    const devices = `<div class="card section">
      <div class="sec-head"><div><h2>Devices</h2><div class="hint">Each device brings its own sensors.</div></div>${
        counts.length ? `<span class="tag sug">${esc(counts.join(" · "))}</span>` : ""
      }</div>
      ${[
        ["purifier", "Air purifiers", "No purifier yet"],
        ["humidifier", "Humidifiers", "No humidifier yet"],
        ["heat", "Heating / A/C", "No thermostat yet"],
      ]
        .map(([k, label, none]) => `<div class="dgh">${label}</div>${groups[k].join("") || `<div class="hint dg-none">${none}</div>`}`)
        .join("")}
      ${count ? "" : `<div class="hint pad dg-start">No devices in this room yet. Pick one to start:</div>`}
      <div class="add-wrap">${
        count
          ? `<button class="btn" data-action="ed-add-toggle" data-menu="device" aria-haspopup="menu" aria-expanded="${
              e.addOpen === "device"
            }">${icon("plus")}Add device</button>`
          : ""
      }${!count || e.addOpen === "device" ? devMenu : ""}${plugMenu}</div>
    </div>`;

    // two tabs: what the room has, and what it does with it
    const tab = e.tab === "config" ? "config" : "setup";
    const tabs = `<div class="tabs ed-tabs" role="tablist" aria-label="Room editor">${[
      ["setup", "Setup", "General, devices, sensors"],
      ["config", "Configuration", "Purifiers, humidifiers, heating"],
    ]
      .map(
        ([k, label, sub]) =>
          `<button class="tab${k === tab ? " on" : ""}" role="tab" aria-selected="${k === tab}" data-action="ed-tab" data-tab="${k}"><span>${label}</span><span class="tab-sub">${sub}</span></button>`,
      )
      .join("")}</div>`;
    const main =
      tab === "config"
        ? `${this._edRoom()}${this._edAir()}${this._edHumidity()}${this._edHeating()}`
        : `${general}${devices}${this._edSensors()}`;
    return `<div class="ged">
      <div class="ged-main">${tabs}${main}</div>
      <aside class="ged-aside" aria-label="Live preview">${this._rightNow()}
        <div class="hint now-note">The preview uses the current readings and updates as you change settings. Nothing is sent to the devices until you save. ▶ runs the saved settings now, also for devices changed by hand.</div>
      </aside>
    </div>`;
  }

  // where the room's AQI comes from: what the room can use, and the one it does
  _aqiSource() {
    const shown = this._draftSensors();
    const calc = shown.some((s) => s.type === "pm25" || s.type === "pm10");
    const index = shown.some((s) => s.type === "aqi");
    const want = this._edit.draft.aqi_from === "index" ? "index" : "calculated";
    const used = want === "index" ? (index ? "index" : "calculated") : calc ? "calculated" : "index";
    return { calc, index, used: calc || index ? used : null };
  }

  // the editor's Room: its AQI's source, a choice where it has both
  _edRoom() {
    const { calc, index, used } = this._aqiSource();
    const control =
      calc && index
        ? this._edSegs("aqi_from", AQI_FROM, used, "Room AQI from")
        : `<span class="tag">${calc ? "Calculated" : index ? "AQI index" : "No AQI"}</span>`;
    const hint =
      calc && index
        ? "Calculated from the particles (US EPA for PM2.5 and PM10), or the AQI index of the room's sensors. It alone rates the room's air, on its page and for the purifiers."
        : calc || index
          ? "The one source this room has."
          : "Needs a PM2.5 or PM10 sensor, or a purifier's AQI index.";
    // open windows from a quick drop: of a temperature sensor, of a CO2 sensor
    const types = new Set(this._draftSensors().map((s) => s.type));
    const detect = DETECT_SOURCES.map((src) =>
      this._setting(
        `Detect open windows: ${src.key === "co2" ? "CO₂" : "temperature"}`,
        types.has(src.type)
          ? `${cap(src.words)} on one of the room's ${src.key === "co2" ? "CO₂" : "temperature"} sensors is an open window, until it is stable or rises again. It counts among the room's Windows.`
          : `Needs a ${src.key === "co2" ? "CO₂" : "temperature"} sensor.`,
        this._edSwitch(`window_detect.${src.key}`, `Detect open windows from ${src.key === "co2" ? "CO₂" : "the temperature"}`),
        !types.has(src.type),
      ),
    ).join("");
    return `<div class="card section"><div class="sec-head"><h2>Room</h2></div>${this._setting(
      "Room AQI from",
      hint,
      control,
    )}${detect}</div>`;
  }

  // the room's own window detection, among the windows' sensors in the editor: a chip per source
  _edDetectedChip() {
    const d = this._edit.draft;
    const saved = (this._rooms?.rooms || []).find((r) => r.id === d.id);
    return DETECT_SOURCES.filter((src) => detectOn(d.window_detect, src))
      .map((src) => {
        const det = saved?.state?.window?.detected?.[src.key];
        const value = det?.open == null ? "—" : det.open ? "Open" : "Closed";
        return `<span class="schip" title="${esc(`${cap(src.words)}: set under Configuration`)}"><span class="sn">${esc(
          src.label,
        )}</span><span class="src">Auto</span><b>${esc(value)}</b></span>`;
      })
      .join("");
  }

  // the editor's Heating / A/C: the room's thermostats, shown or set on its page
  _edHeating() {
    const list = [this._draftThermostat(), ...this._draftAcUnits()]
      .filter(Boolean)
      .map((id) => this._thermoInfo(id))
      .filter(Boolean);
    const rows = list
      .map((t) =>
        this._setting(t.title, this._thermoSub(t), `<span class="tag">${t.type === "ac" ? "Set on the room page" : "Shown on the room page"}</span>`),
      )
      .join("");
    return `<div class="grp"><h2><span class="gi heat">${icon("thermometer")}</span>Heating / A/C</h2></div>
      <div class="card section">
        <div class="sec-head"><div><h2>Thermostats</h2><div class="hint">${
          list.length
            ? "The room's thermostats. Their temperature counts as a room sensor."
            : "No thermostat in this room yet: add one under Setup, Devices."
        }</div></div></div>
        ${rows}
        ${this._setting("Control from this room", "The heating's target and mode, here instead of on the thermostat", `<span class="tag">Coming later</span>`)}
      </div>`;
  }

  // the editor's Sensors: a card for the climate, the air quality, and windows
  // and presence; per type its sensors, how several combine, and the room's value
  _edSensors() {
    const e = this._edit;
    const d = e.draft;
    const shown = this._draftSensors();
    const fromArea = new Set((e.suggested || []).map((s) => s.entity_id));
    const values = { state: { values: Object.fromEntries((e.preview?.types || []).map((t) => [t.type, t])) } };
    const { used: aqiUsed } = this._aqiSource();
    const roomAqiTag = `<span class="tag sug">Room AQI</span>`;
    const row = (t, sub = false) => {
      const list = shown.filter((s) => s.type === t);
      const info = SENSOR_TYPE_INFO[t];
      const auto = t === "window" && detects(d.window_detect);
      const chips = list
        .map(
          (s) => `<span class="schip"><span class="sn">${esc(s.label)}</span>${
            s.source === "manual" && fromArea.has(s.entity_id) ? `<span class="src">Area</span>` : ""
          }<b>${esc(this._sensorValue(s.entity_id, t, s.attribute))}</b>
            <button data-action="ed-remove-sensor" data-entity="${esc(s.entity_id)}" aria-label="Remove ${esc(s.label)} ${esc(
              info.label,
            )}">${icon("close")}</button></span>`,
        )
        .join("") + (t === "window" ? this._edDetectedChip() : "");
      const how = d.combine?.[t] || (AIR_TYPES.includes(t) ? "max" : "avg");
      const combine =
        t === "presence"
          ? `<label class="combine"><span class="hint">Occupied for</span><span class="num-unit">${this._edNumber(
              "presence_hold_min",
              "Minutes the room stays occupied after the last sensor goes off",
            )}<span class="hint">min after</span></span></label>`
          : list.length > 1 && !BINARY_TYPES.includes(t)
            ? `<label class="combine"><span class="hint">Combine</span><select class="inp sm" data-combine="${t}" aria-label="Combine the ${esc(
                info.label,
              )} sensors">${COMBINE_OPTIONS.map(
                ([value, label]) => `<option value="${value}"${value === how ? " selected" : ""}>${label}</option>`,
              ).join("")}</select></label>`
            : "";
      // the room's value: beside its unit for the climate, above it for the
      // air; PM and the AQI index with their air quality, CO2 with its band
      const x = BINARY_TYPES.includes(t) || !list.length ? null : this._roomValue(values, t);
      let now = "";
      // the AQI index while the calculated AQI rates the room: not its value
      if (x && t === "aqi" && aqiUsed === "calculated") now = `<span class="nv below word"><span class="nvv"><b class="hint">Not used</b></span></span>`;
      else if (x) {
        const tv = values.state.values[t];
        let dot = "";
        let unit = x.unit;
        if (AIR_TYPES.includes(t) && tv.level != null)
          dot = levelDot(t, tv.level);
        if (t === "co2") {
          const [, word, q] = co2Band(tv.value);
          dot = `<i class="gd-dot q${q}" title="${esc(word)}"></i>`;
          unit = `${unit} · ${word}`;
        }
        now = `<span class="nv below"><span class="nvv">${dot}<b>${esc(
          x.value,
        )}</b></span>${unit ? `<span class="nu">${esc(unit)}</span>` : ""}</span>`;
      }
      return `<div class="stype${sub ? " ptype" : ""}">${sensorIcon(t)}<div class="stype-label">${esc(info.label)}<div class="hint">${esc(
        info.unit,
      )}</div>${t === "aqi" && aqiUsed === "index" ? roomAqiTag : ""}</div>
        <div class="stype-chips">${chips || (auto ? "" : `<span class="hint">None: this type is not used</span>`)}</div>
        ${combine || now ? `<div class="stype-end">${combine}${now}</div>` : ""}</div>`;
    };
    // the room's AQI from PM2.5 and PM10: its word while it is the one used
    const q = aqiUsed === "calculated" ? e.preview?.air_quality : null;
    const cat = q != null ? { label: AQI_SCALES.calculated.words[q], color: AQI_SCALES.calculated.colors[q] } : null;
    const pmFrom = ["pm25", "pm10"].filter((t) => shown.some((s) => s.type === t)).map((t) => SENSOR_TYPE_INFO[t].label);
    const calcRow = `<div class="stype ptype calc">${sensorIcon("aqi")}<div class="stype-label">Room AQI<div class="hint">calculated</div>${
      aqiUsed === "calculated" ? roomAqiTag : ""
    }</div>
      <div class="stype-chips"><span class="hint">${
        pmFrom.length ? `From ${esc(pmFrom.join(" and "))} (US EPA), over 10 minutes.` : "Needs PM2.5 or PM10."
}${aqiUsed === "calculated" ? " The particles rate the room's air." : ""}</span></div>
      <div class="stype-end"><span class="nv below word"><span class="nvv">${
        cat ? `<i class="gd-dot" style="background: ${cat.color}"></i>` : ""
      }<b>${esc(cat ? cat.label : aqiUsed === "index" ? "Not used" : "—")}</b></span></span></div></div>`;
    const particles = `<div class="stype pgh">${sensorIcon("pm25")}<div><div class="pgh-t">Particles</div><div class="hint">PM2.5 · PM1 · PM10, each type combined on its own</div></div></div>`;
    // the area's window and presence sensors: a room made before them gets
    // them in one click; its doors are offered, to add as a door or a window
    const areaAll = this._sensorPool().area.filter((s) => BINARY_TYPES.includes(s.type));
    const areaBinary = areaAll.filter((s) => s.picked !== false);
    // its doors (not any other opening, such as a device's lid)
    const areaDoors = areaAll.filter(
      (s) => s.picked === false && this._hass?.states?.[s.entity_id]?.attributes?.device_class !== "opening",
    );
    const where = esc(this._areaName(d.area_id) || "the area");
    const binaryHint =
      (areaBinary.length
        ? `<div class="hint pad">In ${where}: ${esc(
            areaBinary.map((s) => this._friendly(s.entity_id)).join(", "),
          )} <button class="btn text" data-action="ed-add-area-binary">Add ${areaBinary.length > 1 ? "them" : "it"}</button></div>`
        : "") +
      (areaDoors.length
        ? `<div class="hint pad">Also in ${where}: ${esc(
            areaDoors.map((s) => this._friendly(s.entity_id)).join(", "),
          )}. Not added by itself: add it under Add sensor, as a door or a window.</div>`
        : "");
    // each card its own Add sensor, of its types (no group: every type, in the first card)
    const open = e.addOpen === "sensor" ? e.sensorGroup || "climate" : null;
    const card = (group, title, hint, rows, extra = "") => `<div class="card section">
      <div class="sec-head"><div><h2>${title}</h2><div class="hint">${hint}</div></div></div>
      ${rows}${extra}
      <div class="add-wrap"><button class="btn" data-action="ed-add-toggle" data-menu="sensor" data-group="${group}" aria-haspopup="menu" aria-expanded="${
        open === group
      }">${icon("plus")}Add sensor</button>${open === group ? this._sensorPicker() : ""}</div>
    </div>`;
    return [
      card(
        "climate",
        "Sensors · Climate",
        "Temperature, humidity and pressure from the devices above and the area. The room's humidity drives humidity Auto.",
        SENSOR_GROUPS.climate.map((t) => row(t)).join(""),
      ),
      card(
        "air",
        "Sensors · Air quality",
        "The Room AQI's source rates the air: the worst particle type, or the AQI index. VOC and CO₂ are shown only.",
        `${particles}${["pm25", "pm1", "pm10"].map((t) => row(t, true)).join("")}${calcRow}${["aqi", "voc", "co2"]
          .map((t) => row(t))
          .join("")}`,
      ),
      card(
        "other",
        "Sensors · Windows, doors and presence",
        "Shown on the room's card and page, each a sensor of the room; nothing acts on them yet. The area's window sensors come in by themselves; add any other contact as a window or a door.",
        SENSOR_GROUPS.other.map((t) => row(t)).join(""),
        binaryHint,
      ),
    ].join("");
  }

  // what Add sensor offers: the devices' sensors removed from the room, the
  // area's, and every other sensor of a type a room knows
  _sensorPool() {
    const e = this._edit;
    const d = e.draft;
    const shownIds = new Set(this._draftSensors().map((s) => s.entity_id));
    const removedIds = new Set(d.removed_sensors);
    const removed = [];
    for (const p of [
      ...this._draftPurifiers().map((m) => this._purifier(m)),
      ...this._draftHumidifiers().map((h) => this._humidifierInfo(h)),
    ].filter(Boolean))
      for (const s of p.sensors) if (removedIds.has(s.entity_id)) removed.push({ ...s, label: p.title });
    const area = (e.suggested || [])
      .filter((s) => !shownIds.has(s.entity_id) && !removedIds.has(s.entity_id))
      .map((s) => ({ ...s, label: this._friendly(s.entity_id) }));
    const taken = new Set([...shownIds, ...removedIds, ...area.map((s) => s.entity_id)]);
    const others = Object.values(this._hass?.states || {})
      .map((st) => ({ st, type: sensorTypeOf(st) }))
      // not a room's own values: a room does not run on another's
      .filter(
        ({ st, type }) =>
          type && !taken.has(st.entity_id) && this._hass?.entities?.[st.entity_id]?.platform !== "room_climate",
      )
      .map(({ st, type }) => ({ entity_id: st.entity_id, type, label: st.attributes.friendly_name || st.entity_id }));
    return { removed, area, others };
  }

  // after adding a device's sensor: its other sensors of the card's types
  // (with a value, not in the room yet), to add in one click
  _siblingOffer(entityId) {
    const devId = this._hass?.entities?.[entityId]?.device_id;
    if (!devId) return null;
    const e = this._edit;
    const inGroup = SENSOR_GROUPS[e.sensorGroup] || ROOM_SENSOR_TYPES;
    const pool = this._sensorPool();
    const removed = new Set(pool.removed.map((x) => x.entity_id));
    const seen = new Set([entityId]);
    const items = [...pool.removed, ...pool.area, ...pool.others].filter((x) => {
      if (seen.has(x.entity_id)) return false;
      seen.add(x.entity_id);
      return (
        inGroup.includes(x.type) &&
        this._hass.entities?.[x.entity_id]?.device_id === devId &&
        this._usable(this._hass.states?.[x.entity_id])
      );
    });
    if (!items.length) return null;
    const dev = this._hass.devices?.[devId];
    return {
      device: dev?.name_by_user || dev?.name || "this device",
      items: items.map((x) => ({ entity_id: x.entity_id, type: x.type, restore: removed.has(x.entity_id) })),
    };
  }

  // an entity's area: its own, else its device's
  _entityArea(entityId) {
    const ent = this._hass?.entities?.[entityId];
    return this._areaName(ent?.area_id || this._hass?.devices?.[ent?.device_id]?.area_id);
  }

  // the Add sensor picker: a search, the types, and the list
  _sensorPicker() {
    const e = this._edit;
    const pool = this._sensorPool();
    const all = [...pool.removed, ...pool.area, ...pool.others];
    const inGroup = SENSOR_GROUPS[e.sensorGroup] || ROOM_SENSOR_TYPES;
    const types = ROOM_SENSOR_TYPES.filter((t) => inGroup.includes(t) && all.some((s) => s.type === t));
    const current = e.sensorType || "";
    const chip = (type, label) =>
      `<button class="sp-type${type === current ? " on" : ""}" aria-pressed="${type === current}" data-action="sp-type" data-type="${type}">${esc(
        label,
      )}</button>`;
    return `<div class="menu picker" role="dialog" aria-label="Add a sensor">
      <div class="sp-top">
        <input class="inp sp-search" type="search" data-sp-search value="${esc(e.sensorQuery || "")}" placeholder="Search by name, entity, area or device" aria-label="Search the sensors" autocomplete="off">
        <div class="sp-types" role="group" aria-label="Type">${chip("", "All")}${types
          .map((t) => chip(t, SENSOR_TYPE_INFO[t].label))
          .join("")}</div>
      </div>
      ${this._offerRow()}
      <div class="sp-list" role="listbox" aria-label="Sensors">${this._sensorPickerList(pool)}</div>
    </div>`;
  }

  // "Also from Mista: PM2.5, PM10, CO2 · Add all 3"
  _offerRow() {
    const o = this._edit.offer;
    if (!o?.items.length) return "";
    const labels = [...new Set(o.items.map((x) => SENSOR_TYPE_INFO[x.type]?.label || x.type))];
    const n = o.items.length;
    return `<div class="sp-offer" role="status"><span class="sp-offer-t">Also from <b>${esc(o.device)}</b>: ${esc(
      labels.join(", "),
    )}</span><button class="btn" data-action="ed-add-offer">${n === 1 ? "Add it" : `Add all ${n}`}</button><button class="icon-btn" data-action="ed-offer-dismiss" aria-label="No, thanks">${icon(
      "close",
    )}</button></div>`;
  }

  // the picker's sensors that match the search and the type: the ones with a
  // value first; each with its value, area and the room it is in
  _sensorPickerList(pool = this._sensorPool()) {
    const e = this._edit;
    const d = e.draft;
    const words = (e.sensorQuery || "").toLowerCase().split(/\s+/).filter(Boolean);
    const type = e.sensorType || "";
    const inRoom = {};
    for (const r of this._rooms?.rooms || [])
      if (r.id !== d.id) for (const x of r.sensors || []) inRoom[x.entity_id] ||= r.name;
    const device = (id) => {
      const dev = this._hass?.devices?.[this._hass?.entities?.[id]?.device_id];
      return dev?.name_by_user || dev?.name || "";
    };
    const inGroup = SENSOR_GROUPS[e.sensorGroup] || ROOM_SENSOR_TYPES;
    const matches = (s) => {
      if (!inGroup.includes(s.type) || (type && s.type !== type)) return false;
      if (!words.length) return true;
      const text = [s.label, s.entity_id, this._entityArea(s.entity_id), device(s.entity_id), SENSOR_TYPE_INFO[s.type]?.label]
        .join(" ")
        .toLowerCase();
      return words.every((w) => text.includes(w));
    };
    const ok = (s) => this._usable(this._hass?.states?.[s.entity_id]);
    const areaName = this._areaName(d.area_id) || "the area";
    // by type; in each the room's devices and its area first, then the ones with a value
    const rank = { device: 0, area: 1, other: 2 };
    const all = [
      ...pool.removed.map((s) => ({ ...s, from: "device" })),
      ...pool.area.map((s) => ({ ...s, from: "area" })),
      ...pool.others.map((s) => ({ ...s, from: "other" })),
    ]
      .filter(matches)
      .sort((a, b) => rank[a.from] - rank[b.from] || Number(ok(b)) - Number(ok(a)) || a.label.localeCompare(b.label));
    const row = (s) => {
      const usable = ok(s);
      const area = this._entityArea(s.entity_id);
      const from =
        s.from === "device"
          ? `<span class="tag sug">From ${esc(s.label)}</span>`
          : s.from === "area"
            ? `<span class="tag sug">In ${esc(areaName)}</span>`
            : area
              ? `<span class="hint">${esc(area)}</span>`
              : "";
      const name = s.from === "device" ? this._friendly(s.entity_id) : s.label;
      // a contact: as a window or a door, its own class first
      if (CONTACT_TYPES.includes(s.type) && s.from !== "device")
        return `<div role="option" class="sp-row contact${usable ? "" : " off"}"><i class="sp-dot${usable ? " on" : ""}" title="${
          usable ? "Has a value" : "Offline"
        }"></i>
        <span class="sp-main"><span class="sp-name">${esc(name)}</span><span class="mono-id">${esc(s.entity_id)}</span></span>
        <span class="sp-meta">${from}${inRoom[s.entity_id] ? `<span class="tag">In ${esc(inRoom[s.entity_id])}</span>` : ""}</span>
        <span class="sp-as">${CONTACT_TYPES.map(
          (as) =>
            `<button class="${as === s.type ? "sug" : ""}" data-action="ed-add-sensor" data-entity="${esc(s.entity_id)}" data-type="${as}" aria-label="Add ${esc(
              name,
            )} as a ${as}">${as === "window" ? "Window" : "Door"}</button>`,
        ).join("")}</span></div>`;
      return `<button role="option" class="sp-row${usable ? "" : " off"}" data-action="${
        s.from === "device" ? "ed-restore-sensor" : "ed-add-sensor"
      }" data-entity="${esc(s.entity_id)}" data-type="${esc(s.type)}"><i class="sp-dot${usable ? " on" : ""}" title="${
        usable ? "Has a value" : "Offline"
      }"></i>
        <span class="sp-main"><span class="sp-name">${esc(name)}</span><span class="mono-id">${esc(s.entity_id)}</span></span>
        <span class="sp-meta">${from}${inRoom[s.entity_id] ? `<span class="tag">In ${esc(inRoom[s.entity_id])}</span>` : ""}</span>
        <b class="sp-val">${esc(usable ? this._sensorValue(s.entity_id, s.type, s.attribute) : "Offline")}</b></button>`;
    };
    // each type shows its first ones; a search narrows it down
    const LIMIT = type || words.length ? 100 : 12;
    const groups = ROOM_SENSOR_TYPES.map((t) => [t, all.filter((s) => s.type === t)]).filter(([, list]) => list.length);
    if (!groups.length)
      return `<div class="hint menu-empty">${
        words.length || type ? "No sensor matches" : "No other sensor of a type a room knows"
      }</div>`;
    return groups
      .map(
        ([t, list]) => `<div class="mh">${esc(SENSOR_TYPE_INFO[t].label)} <span class="mh-n">${list.length}</span></div>${list
          .slice(0, LIMIT)
          .map(row)
          .join("")}${
          list.length > LIMIT
            ? `<button class="sp-more" data-action="sp-type" data-type="${t}">${list.length - LIMIT} more ${esc(
                SENSOR_TYPE_INFO[t].label,
              )} sensors</button>`
            : ""
        }`,
      )
      .join("");
  }

  // the editor's Air purifiers: mode, speeds, when to step in and step down
  _edAir() {
    const e = this._edit;
    const d = e.draft;
    const members = this._draftPurifiers().map((m) => this._purifier(m)).filter(Boolean);
    if (!members.length) return "";
    const mode = d.enabled ? d.aq_mode : "off";
    const handsOff = mode === "off" || mode === "manual";
    const autoOnly = handsOff ? `<span class="tag">Used in Quiet, Normal and Fast</span>` : "";
    const hint =
      mode === "off"
        ? "Off: the purifiers are turned off"
        : mode === "manual"
          ? d.manual_level
            ? `Manual: every purifier at level ${d.manual_level}, up to its highest`
            : "Manual: each purifier runs as you set it"
          : `${AQ_WORDS[mode]}: the sensors pick the level. ${PROFILE_TOPS[mode]}`;
    const head = `<div class="grp">
      <h2><span class="gi">${icon("purifier")}</span>Air purifiers</h2>
      <div class="grp-ctl"><span class="hint">${esc(hint)}</span>${this._edSegs("aq_mode", AQ_MODES, mode, "Air quality mode", "ed-aq")}</div>
    </div>`;

    // Speeds: each purifier's lowest and highest step, and its step per level
    const ranges = d.member_speeds || {};
    const now = mode === "manual" ? d.manual_level || 0 : d.enabled && !handsOff && e.preview ? e.preview.level || 0 : 0;
    const mapRows = members
      .map((p) => {
        const rng = ranges[p.entity_id] || {};
        const { ladder, low, high } = memberRange(p, rng);
        const li = ladder.indexOf(low);
        const hi = ladder.indexOf(high);
        const option = (step, current) =>
          `<option value="${step}"${step === current ? " selected" : ""}>${esc(this._stepLabel(p, step))}</option>`;
        const lows = ladder.filter((_, i) => i < hi || i === li).map((s) => option(s, low));
        const highs = ladder.filter((s, i) => typeof s === "number" && (i > li || i === hi)).map((s) => option(s, high));
        return `<div class="gl"><span class="mem-name">${esc(p.title)}</span><span class="hint">${p.speeds} speeds${
          p.sleep ? " + Sleep" : ""
        }</span></div>
          <div><select class="inp sm" data-member-lo="${esc(p.entity_id)}" aria-label="Lowest step of ${esc(p.title)}">${lows.join("")}</select></div>
          <div><select class="inp sm" data-member-hi="${esc(p.entity_id)}" aria-label="Highest speed of ${esc(p.title)}">${highs.join("")}</select></div>
          ${ROOM_LEVELS.map(
            (l) =>
              `<div class="${l === now ? "cur" : ""}">${
                esc(this._stepLabel(p, purifierStep(l, p, rng, mode)))
              }</div>`,
          ).join("")}`;
      })
      .join("");
    const speeds = `<div class="card section">
      <div class="sec-head"><div><h2>Speeds</h2><div class="hint">The room works in ${MAX_LEVEL} levels; each purifier spreads them over its own speeds</div></div>
        ${now ? `<span class="tag sug">Now: level ${now}</span>` : ""}</div>
      <div class="tbl-scroll"><div class="grid-tbl speeds" style="--cols:${ROOM_LEVELS.length + 2}"><div class="gh gl">Purifier</div><div class="gh">Lowest</div><div class="gh">Highest</div>${ROOM_LEVELS.map(
        (l) => `<div class="gh lvh${l === now ? " cur" : ""}">Level ${l}</div>`,
      ).join("")}${mapRows}</div></div>
      <div class="hint pad">Pick what each purifier runs at on level 1 (Off, Sleep or a speed) and its highest speed. Level 4 is the profile's top: Fast runs up to the highest, Normal one speed below, Quiet two below but not below Sleep; levels 2 and 3 are spread between. Manual runs up to the highest, as Fast. The table shows ${esc(AQ_WORDS[PROFILE_TOPS[mode] ? mode : "fast"])}.</div>
    </div>`;

    // When to step in: the room's thresholds or the AQI's, and the profiles,
    // in the words of the room's AQI source (Room AQI from)
    const aqi = d.levels_from === "aqi";
    const aqiUsed = this._aqiSource().used || "calculated";
    const scale = AQI_SCALES[aqiUsed];
    const calcScale = AQI_SCALES.calculated;
    const thError = this._thresholdError();
    const nowOf = {};
    for (const t of e.preview?.types || []) nowOf[t.type] = t.value;
    const pos = (v) => `calc(10px + (100% - 20px) * ${thFrac(v).toFixed(4)})`;
    const pct = (v) => `${(thFrac(v) * 100).toFixed(2)}%`;
    const ticks = [0, 10, 25, 50, 100, 250, 500].map((v) => `<span class="mt" style="left: ${pos(v)}">${v}</span>`).join("");
    const thRows = THRESHOLD_TYPES.map((t) => {
      const fixed = aqi && AQI_THRESHOLDS[t];
      const th = fixed || d.thresholds[t];
      const label = SENSOR_TYPE_INFO[t].label;
      const edges = [0, ...th.map(pct), "100%"];
      const track = `linear-gradient(90deg, ${AIR_QUALITIES.map((q) => `${calcScale.colors[q]} ${edges[q]} ${edges[q + 1]}`).join(", ")})`;
      const handles = th
        .map(
          (v, i) =>
            `<span class="mv" data-th-label="${i}" style="left: ${pos(v)}">${esc(formatNumber(v))}</span>
            <input type="range" min="0" max="1000" step="1" value="${Math.round(thFrac(v) * 1000)}" data-th="${t}.${i}" ${
              fixed ? "disabled" : ""
            } aria-label="${esc(label)}: ${esc(calcScale.words[i + 1].toLowerCase())} starts at" aria-valuetext="${esc(formatNumber(v))} µg/m³">`,
        )
        .join("");
      const now = nowOf[t] != null ? ` · now ${formatNumber(Math.round(nowOf[t]))}` : "";
      return `<div class="th-row${fixed ? " fixed" : ""}"><div class="stype-label">${esc(label)}<div class="hint">µg/m³${esc(now)}</div></div>
        <div class="ms"><div class="trk" style="background: ${track}"></div>${handles}${ticks}</div></div>`;
    }).join("");
    const legend = scale.words.map((w, q) => `<span class="lg"><i style="background: ${scale.colors[q]}"></i>${esc(w)}</span>`).join("");
    const chip = (q, text) => `<span class="lmap"><i style="background: ${scale.colors[q]}"></i>${esc(text)}</span>`;
    // an AQI index 1-4 (very good to poor)
    const aqiMap = INDEX_WORDS.map((w, i) => chip(Math.min(i, scale.words.length - 1), `${i + 1} → ${w}`)).join("");
    // the air quality's word → the purifiers' level
    const levelMap = scale.words.map((w, q) => chip(q, `${w} → level ${q + 1}`)).join("");
    const profiles = ["quiet", "normal", "fast"]
      .map(
        (p) =>
          `<div class="pf-row${p === mode ? " cur" : ""}"><span class="pf-name">${AQ_WORDS[p]}</span><span class="hint">${esc(PROFILE_TOPS[p])}</span></div>`,
      )
      .join("");
    const stepIn = `<div class="card section">
      <div class="sec-head"><div><h2>Air quality${autoOnly}</h2><div class="hint">${
        aqiUsed === "index"
          ? "The room's AQI index rates its air (Room AQI from); the particles' thresholds count only while it has no value."
          : "What the air is like: a reading at or above a value is that air quality, and the worst particle type is the room's."
      }</div></div></div>
      <div class="lgs">${legend}</div>
      ${this._setting(
        "Air quality from",
        aqi
          ? "The US AQI's categories (EPA 2024), Very unhealthy and Hazardous counting as Unhealthy"
          : "The room's own thresholds, below",
        this._edSegs("levels_from", LEVELS_FROM, d.levels_from || "thresholds", "Air quality from"),
      )}
      ${thRows}
      <div class="th-row"><div class="stype-label">${esc(SENSOR_TYPE_INFO.aqi.label)}<div class="hint">${esc(
        SENSOR_TYPE_INFO.aqi.unit,
      )}</div></div><div class="lmaps">${aqiMap}</div></div>
      <div class="th-row"><div class="stype-label">Levels<div class="hint">air quality → the purifiers' level</div></div><div class="lmaps">${levelMap}</div></div>
      <div class="th-row"><div class="stype-label">Profiles<div class="hint">the purifiers' top speed</div></div><div class="pf-rows">${profiles}</div></div>
      ${thError ? `<div class="err-line">${esc(thError)}</div>` : ""}
      <div class="rise">
        ${this._edSwitch("rise.enabled", "Rising fast rule")}
        <span>Rising fast: count it as the worst air, level ${MAX_LEVEL}, if PM2.5 climbs</span>
        ${this._edNumber("rise.pm25", "PM2.5 rise in µg/m³", { min: 1, step: "any" })}
        <span class="hint">µg/m³ within</span>
        ${this._edNumber("rise.window_min", "Rise window in minutes", { min: 1 })}
        <span class="hint">min</span>
      </div>
    </div>`;

    const clean = `<div class="card section">
      <div class="sec-head"><h2>When the air is clean again${autoOnly}</h2></div>
      ${this._setting(
        "Stay at a level for at least",
        "Then step down one level at a time",
        `<span class="num-unit">${this._edNumber("hold_min", "Minimum minutes per level")}<span class="hint">min</span></span>`,
      )}
      ${this._setting(
        "Turn purifiers on when needed",
        "Otherwise purifiers that are off stay off",
        this._edSwitch("turn_on", "Turn purifiers on when needed"),
      )}
      ${this._setting(
        "Respect manual changes",
        "If someone changes a purifier by hand, leave it alone for",
        `<span class="num-unit">${this._edNumber("manual_pause_min", "Pause minutes after a manual change", {
          min: 1,
        })}<span class="hint">min</span>${this._edSwitch("respect_manual", "Respect manual changes")}</span>`,
      )}
    </div>`;
    return `${head}${speeds}${stepIn}${clean}`;
  }

  // the editor's Humidifiers: mode and target, mist levels, when to step in
  _edHumidity() {
    const e = this._edit;
    const d = e.draft;
    const units = this._draftHumidifiers();
    if (!units.length) return "";
    const mode = d.hum_enabled ? d.hum_mode : "off";
    const handsOff = mode !== "auto";
    const autoOnly = handsOff ? `<span class="tag">Used in Auto only</span>` : "";
    const hint =
      mode === "off"
        ? "Off: the humidifiers are turned off"
        : mode === "manual"
          ? d.hum_manual_level
            ? `Manual: every humidifier at level ${d.hum_manual_level}`
            : "Manual: each humidifier runs as you set it"
          : "Auto: the room's humidity picks the level";
    const head = `<div class="grp h">
      <h2><span class="gi">${icon("water")}</span>Humidifiers</h2>
      <div class="grp-ctl"><span class="hint">${esc(hint)}</span>${this._edSegs(
        "hum_mode",
        HUM_MODES,
        mode,
        "Humidity mode",
        "ed-hum",
      )}</div>
    </div>`;

    // Mist levels: each Levoit humidifier's lowest and highest mist, warm mist per level
    const ph = e.preview?.humidity;
    const now = mode === "manual" ? d.hum_manual_level || 0 : !handsOff && ph ? ph.level || 0 : 0;
    const rows = units
      .map((h) => {
        const p = this._humidifierInfo(h);
        if (!p)
          return `<div class="gl"><span class="mem-name">${esc(this._friendly(h))}</span><span class="hint">On/off</span></div>
            <div class="hint">—</div><div class="hint">—</div>${HUM_LEVELS.map(
              (l) => `<div class="${l === now ? "cur" : ""}">On</div>`,
            ).join("")}`;
        const rng = d.mist_ranges?.[h] || {};
        const { ladder, low, high } = memberRange(p, rng);
        const li = ladder.indexOf(low);
        const hi = ladder.indexOf(high);
        const option = (step, current) =>
          `<option value="${step}"${step === current ? " selected" : ""}>${esc(this._mistLabel(step))}</option>`;
        const lows = ladder.filter((_, i) => i < hi || i === li).map((s) => option(s, low));
        const highs = ladder.filter((s, i) => typeof s === "number" && (i > li || i === hi)).map((s) => option(s, high));
        const main = `<div class="gl"><span class="mem-name">${esc(p.title)}</span><span class="hint">${p.speeds} mist levels${
          p.sleep ? " + Sleep" : ""
        }</span></div>
          <div><select class="inp sm" data-mist-lo="${esc(h)}" aria-label="Lowest mist of ${esc(p.title)}">${lows.join("")}</select></div>
          <div><select class="inp sm" data-mist-hi="${esc(h)}" aria-label="Highest mist of ${esc(p.title)}">${highs.join("")}</select></div>
          ${HUM_LEVELS.map((l) => `<div class="${l === now ? "cur" : ""}">${esc(this._mistLabel(memberStep(l, p, rng, HUM_LEVELS.length)))}</div>`).join("")}`;
        if (!p.warm) return main;
        const warm = d.warm_levels?.[h] || DEFAULT_WARM;
        return `${main}<div class="gl wrow hint">Warm mist</div><div class="wrow"></div><div class="wrow"></div>${HUM_LEVELS.map(
          (l, i) =>
            `<div class="wrow${l === now ? " cur" : ""}"><select class="inp sm" data-warm="${esc(h)}" data-warm-level="${i}" aria-label="Warm mist of ${esc(
              p.title,
            )} at level ${l}">${[0, 1, 2, 3]
              .map((w) => `<option value="${w}"${w === warm[i] ? " selected" : ""}>${w ? `Warm ${w}` : "Off"}</option>`)
              .join("")}</select></div>`,
        ).join("")}`;
      })
      .join("");
    const mist = `<div class="card section">
      <div class="sec-head"><div><h2>Mist levels</h2><div class="hint">The room works in 4 levels; each humidifier spreads them over its own mist levels, in its manual mode</div></div>
        ${now ? `<span class="tag sug">Now: level ${now}</span>` : ""}</div>
      <div class="tbl-scroll"><div class="grid-tbl speeds" style="--cols:6"><div class="gh gl">Humidifier</div><div class="gh">Lowest</div><div class="gh">Highest</div>${HUM_LEVELS.map(
        (l) => `<div class="gh lvh${l === now ? " cur" : ""}">Level ${l}<span>${esc(HUM_WORDS[l])}</span></div>`,
      ).join("")}${rows}</div></div>
      <div class="hint pad">Pick each humidifier's lowest and highest mist; the levels in between are spread across that range. A humidifier with warm mist picks warm mist per level. An on/off humidifier is just on at any level.</div>
    </div>`;

    // When to step in: how far below the target each level starts
    const steps = d.hum_steps || HUM_STEPS;
    const hpos = (v) => `calc(10px + (100% - 20px) * ${(v / HUM_STEPS_MAX).toFixed(4)})`;
    const hpct = (v) => `${((v / HUM_STEPS_MAX) * 100).toFixed(2)}%`;
    const track = `linear-gradient(90deg, var(--lv-h1) 0 ${hpct(steps[0])}, var(--lv-h2) ${hpct(steps[0])} ${hpct(
      steps[1],
    )}, var(--lv-h3) ${hpct(steps[1])} ${hpct(steps[2])}, var(--lv-h4) ${hpct(steps[2])} 100%)`;
    const handles = steps
      .map(
        (v, i) =>
          `<span class="mv" data-hs-label="${i}" style="left: ${hpos(v)}">${esc(formatNumber(v))}</span>
          <input type="range" min="0" max="${HUM_STEPS_MAX}" step="1" value="${esc(v)}" data-hs="${i}" aria-label="Level ${
            i + 2
          } starts this far below the target" aria-valuetext="${esc(formatNumber(v))} % below">`,
      )
      .join("");
    const hticks = [0, 5, 10, 15, 20, 25, 30].map((v) => `<span class="mt" style="left: ${hpos(v)}">${v}</span>`).join("");
    const humidity = ph?.humidity;
    const roomText = humidity == null ? "no value right now" : `now ${formatNumber(Math.round(humidity * 10) / 10)} %`;
    const deficit = ph?.deficit;
    const deficitText = deficit == null ? "—" : `${formatNumber(Math.round(deficit * 10) / 10)}`;
    const maps = [
      `1 · ${formatNumber(HUM_START)}–${formatNumber(steps[0])} % below`,
      `2 · ${formatNumber(steps[0])}–${formatNumber(steps[1])} %`,
      `3 · ${formatNumber(steps[1])}–${formatNumber(steps[2])} %`,
      `4 · ${formatNumber(steps[2])} % or more`,
    ]
      .map((t, i) => `<span class="lmap h${i + 1}">${esc(t)}</span>`)
      .join("");
    const stepIn = `<div class="card section">
      <div class="sec-head"><div><h2>When to step in${autoOnly}</h2><div class="hint">From the room's humidity (${esc(
        roomText,
      )}): the further below the target, the higher the level. The humidifiers start ${esc(
        formatNumber(HUM_START),
      )} % below the target and turn off at it.</div></div></div>
      <div class="th-row"><div class="stype-label">Below target<div class="hint">% · now ${esc(deficitText)}</div></div>
        <div class="ms"><div class="trk" style="background: ${track}"></div>${handles}${hticks}</div></div>
      <div class="th-row"><div class="stype-label">Levels<div class="hint">% below the target</div></div><div class="lmaps">${maps}</div></div>
    </div>`;

    const reached = `<div class="card section">
      <div class="sec-head"><h2>When the target is reached${autoOnly}</h2></div>
      ${this._setting(
        "Stay at a level for at least",
        "Then step down one level at a time; off at the target",
        `<span class="num-unit">${this._edNumber("hum_hold_min", "Minimum minutes per humidity level")}<span class="hint">min</span></span>`,
      )}
      ${this._setting(
        "Turn humidifiers on when needed",
        "Otherwise humidifiers that are off stay off",
        this._edSwitch("hum_turn_on", "Turn humidifiers on when needed"),
      )}
      ${this._setting(
        "Respect manual changes",
        "If someone changes a humidifier by hand, leave it alone for",
        `<span class="num-unit">${this._edNumber("hum_manual_pause_min", "Pause minutes after a manual humidifier change", {
          min: 1,
        })}<span class="hint">min</span>${this._edSwitch("hum_respect_manual", "Respect manual humidifier changes")}</span>`,
      )}
      ${this._setting("Pause while the tank is empty", "A humidifier without water is skipped until it is refilled", `<span class="tag">Always</span>`)}
    </div>`;
    return `${head}${mist}${stepIn}${reached}`;
  }

  // the editor's live preview: what the room would do with these settings now
  _rightNow() {
    const e = this._edit;
    const d = e.draft;
    const p = e.preview;
    if (e.previewError)
      return `<div class="card now"><div class="now-k">Right now</div><div class="now-reason bad">${esc(e.previewError)}</div></div>`;
    if (!p)
      return `<div class="card now"><div class="now-k">Right now</div><div class="now-reason"><span class="spinner"></span> Working it out…</div></div>`;
    const purifiers = this._draftPurifiers();
    const units = this._draftHumidifiers();
    const aqMode = d.enabled ? d.aq_mode : "off";
    const level = aqMode === "off" ? 0 : p.level || 0;
    const usable = p.sensors.some((s) => s.value != null && AIR_TYPES.includes(s.type));
    // the room's AQI, as its source names it
    const aqiScale = AQI_SCALES[this._aqiSource().used || "calculated"];
    const aqiQ = p.air_quality != null ? Math.min(p.air_quality, aqiScale.words.length - 1) : null;
    const roomAqiRow =
      aqiQ != null
        ? `<div class="now-row"><span>Room AQI</span><b><i class="gd-dot" style="background: ${aqiScale.colors[aqiQ]}"></i> ${esc(
            aqiScale.words[aqiQ],
          )}</b></div>`
        : "";
    let air = "";
    if (purifiers.length) {
      const title =
        aqMode === "off"
          ? "Off"
          : aqMode === "manual"
            ? "Manual · hands off"
            : level
              ? `${AQ_WORDS[aqMode]} · level ${level} of ${MAX_LEVEL}`
              : "Not controlling";
      const reason =
        aqMode === "off"
          ? "Air control is off: the purifiers are turned off."
          : aqMode === "manual"
            ? "Each purifier runs as you set it."
            : level
              ? p.reason || ""
              : !p.sensors.some((s) => AIR_TYPES.includes(s.type))
                ? "No air sensors: the room never steps in."
                : usable
                  ? ""
                  : "No sensor has a value right now: the purifiers run on their own.";
      const members = p.members
        .map((m) => {
          const pur = this._purifier(m.entity_id);
          const target = this._offline(m.entity_id)
            ? "Offline · skipped"
            : aqMode === "off"
              ? "Off"
              : level === 0 || m.speed == null
                ? "Left as it is"
                : typeof m.speed === "number"
                  ? `Manual · ${this._speedLabel(pur, m.speed)}`
                  : this._stepLabel(pur, m.speed);
          return `<div class="now-row"><span>${esc(pur?.title || m.entity_id)}</span><b>${esc(target)}</b></div>`;
        })
        .join("");
      air = `<div class="now-title"><span>${esc(title)}</span>${this._speedBars(purifiers, aqMode, level, d.member_speeds)}</div>
        <div class="now-reason">${esc(reason)}</div>
        ${roomAqiRow}
        ${members ? `<div class="now-h">Purifiers</div>${members}` : ""}`;
    }
    let hum = "";
    const ph = p.humidity;
    if (units.length && ph) {
      const humMode = d.hum_enabled ? d.hum_mode : "off";
      const hl = humMode === "auto" ? ph.level || 0 : 0;
      const title =
        humMode === "off" ? "Humidity off" : humMode === "manual" ? "Humidity · hands off" : hl ? `Humidifying · level ${hl}` : "Not humidifying";
      const room = ph.humidity == null ? null : formatNumber(Math.round(ph.humidity * 10) / 10);
      const reason =
        humMode === "off"
          ? "Humidity control is off: the humidifiers are turned off."
          : humMode === "manual"
            ? "Each humidifier runs as you set it."
            : room == null
              ? "No humidity value right now."
              : ph.deficit <= 0
                ? `Room ${room} %: target ${d.hum_target} % reached`
                : hl
                  ? `Room ${room} %, ${formatNumber(Math.round(ph.deficit * 10) / 10)} % below the target ${d.hum_target} %`
                  : `Room ${room} %: starts below ${formatNumber(d.hum_target - HUM_START)} %`;
      const rows = (ph.units || [])
        .map((u) => {
          const info = this._humidifierInfo(u.entity_id);
          const target = this._offline(info?.fan || u.entity_id)
            ? "Offline · skipped"
            : humMode === "off"
              ? "Off"
              : humMode === "manual"
                ? "Left as it is"
                : !info
                  ? u.step
                    ? "On"
                    : "Off"
                  : !hl || u.step == null
                    ? "Off"
                    : `${this._mistLabel(u.step)}${u.warm ? ` · warm ${u.warm}` : ""}`;
          return `<div class="now-row"><span>${esc(info?.title || this._friendly(u.entity_id))}</span><b>${esc(target)}</b></div>`;
        })
        .join("");
      hum = `<div class="now-title${air ? " now-sep" : ""}"><span>${esc(title)}</span>${this._levelBars(hl, 4, "h")}</div>
        <div class="now-reason">${esc(reason)}</div>
        ${rows ? `<div class="now-h">Humidifiers</div>${rows}` : ""}`;
    }
    // one line per sensor type: how its sensors combine, its value; the
    // purifiers' AQI index with the air quality it makes
    const values = { state: { values: Object.fromEntries((p.types || []).map((t) => [t.type, t])) } };
    const aqiFrom = this._aqiSource().used;
    const sensors = [...(p.types || [])]
      .sort((a, b) => ROOM_SENSOR_TYPES.indexOf(a.type) - ROOM_SENSOR_TYPES.indexOf(b.type))
      .map((t) => {
        const n = t.sensors.length;
        const how = n > 1 ? `${COMBINE_WORDS[d.combine?.[t.type] || (AIR_TYPES.includes(t.type) ? "max" : "avg")]} of ${n}` : "1 sensor";
        const x = this._roomValue(values, t.type);
        const value = t.type === "aqi" ? formatNumber(t.value) : x ? `${x.value}${x.unit ? ` ${x.unit}` : ""}` : "—";
        // the AQI index: its word only where it rates the room
        const lvl =
          t.type === "aqi" && t.level != null
            ? ` <span class="hint">→ ${esc(aqiFrom === "index" ? indexWord(t.level).toLowerCase() : "not used")}</span>`
            : "";
        return `<div class="now-row"><span>${esc(SENSOR_TYPE_INFO[t.type]?.label || t.type)} · ${esc(how)}</span><span><b>${esc(
          value,
        )}</b>${lvl}</span></div>`;
      })
      .join("");
    const saved = (this._rooms?.rooms || []).find((r) => r.id === d.id);
    return `<div class="card now">
      <div class="now-head"><div class="now-k">Right now</div>
        <button class="play" data-action="ed-apply" ${saved ? "" : "disabled"} aria-label="Apply the saved settings now" title="${
          saved ? "Apply the saved settings now" : "Save the room first"
        }">${icon("play")}</button></div>
      ${air}${hum}
      ${!air && !hum ? `<div class="now-reason">Pick a purifier or humidifier: the room then runs it.</div>` : ""}
      ${sensors ? `<div class="now-h">Sensors</div>${sensors}` : ""}
    </div>`;
  }

  // --- device page: control helpers -------------------------------------------
  // Each takes a controls key ("select.auto_mode", ...) and renders nothing when
  // the device has no such entity, so a section shows what the model has. A
  // custom section's row passes its entity instead: {entity: "switch.x"}.

  _state(key) {
    const entityId = typeof key === "object" ? key?.entity : this._page?.controls?.[key];
    return entityId ? this._hass?.states?.[entityId] || null : null;
  }

  _pageFan() {
    return this._state("fan.fan") || this._state("fan.humidifier");
  }

  _humidifier() {
    return this._page?.kind === "humidifier";
  }

  _usable(st) {
    return Boolean(st) && st.state !== "unavailable" && st.state !== "unknown";
  }

  _number(key) {
    const st = this._state(key);
    const value = st ? parseFloat(st.state) : NaN;
    return Number.isNaN(value) ? null : value;
  }

  // attributes for a button that calls a service on one entity
  // `ask`: a confirmation first, as _confirm takes it
  _svc(domain, service, entityId, args, ask) {
    return `data-action="svc" data-domain="${domain}" data-service="${service}" data-entity="${esc(
      entityId,
    )}" data-args="${esc(JSON.stringify(args || {}))}"${ask ? ` data-confirm="${esc(JSON.stringify(ask))}"` : ""}`;
  }

  _setting(label, hint, control, dim) {
    return `<div class="setting${dim ? " dim" : ""}">
      <div class="s-label">${esc(label)}${hint ? `<div class="hint">${esc(hint)}</div>` : ""}</div>
      <div class="s-control">${control}</div>
    </div>`;
  }

  _toggle(key, label, hint, { dim = false } = {}) {
    const st = this._state(key);
    if (!st) return "";
    const on = st.state === "on";
    const off = !this._usable(st) || dim;
    return this._setting(
      label,
      hint,
      `<button class="switch${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-label="${esc(
        label,
      )}" ${off ? "disabled" : ""} ${this._svc(
        st.entity_id.split(".")[0],
        on ? "turn_off" : "turn_on",
        st.entity_id,
      )}><span></span></button>`,
      dim,
    );
  }

  // `order`: the options in this order, others after them; `only`: show just these
  _choices(key, label, hint, { dim = false, labels = {}, order = [], only } = {}) {
    const st = this._state(key);
    if (!st) return "";
    const off = !this._usable(st) || dim;
    const rank = (option) => (order.includes(option) ? order.indexOf(option) : order.length);
    const buttons = [...(st.attributes.options || [])]
      .filter((option) => !only || only.includes(option))
      .sort((x, y) => rank(x) - rank(y))
      .map(
        (option) =>
          `<button class="seg${option === st.state ? " on" : ""}" ${off ? "disabled" : ""} ${this._svc(
            "select",
            "select_option",
            st.entity_id,
            { option },
          )}>${esc(labels[option] || option)}</button>`,
      )
      .join("");
    return this._setting(label, hint, `<div class="segs">${buttons}</div>`, dim);
  }

  // `also`: a second number entity set to the same value (see the room size);
  // `preset`: {fan, mode}, a running fan goes to that mode first (a humidifier's target)
  _slider(key, label, hint, { dim = false, unit, also, preset } = {}) {
    const st = this._state(key);
    if (!st) return "";
    const alsoEntity = also ? this._page?.controls?.[also] : null;
    const a = st.attributes;
    const value = parseFloat(st.state);
    const known = !Number.isNaN(value);
    const off = !this._usable(st) || dim;
    const shown = known ? `${formatNumber(value)}${(unit ?? a.unit_of_measurement) ? ` ${unit ?? a.unit_of_measurement}` : ""}` : "—";
    return this._setting(
      label,
      hint,
      `<div class="slider"><input type="range" min="${esc(a.min)}" max="${esc(a.max)}" step="${esc(
        a.step || 1,
      )}" value="${esc(known ? value : a.min)}" data-number="${esc(st.entity_id)}"${
        alsoEntity ? ` data-also="${esc(alsoEntity)}"` : ""
      }${preset ? ` data-mode-fan="${esc(preset.fan)}" data-mode="${esc(preset.mode)}"` : ""} aria-label="${esc(
        label,
      )}" ${off ? "disabled" : ""}><span class="val">${esc(shown)}</span></div>`,
      dim,
    );
  }

  _stepper(key, label, hint, { dim = false, format } = {}) {
    const st = this._state(key);
    if (!st) return "";
    const a = st.attributes;
    const value = parseFloat(st.state);
    const known = !Number.isNaN(value);
    const off = !this._usable(st) || dim || !known;
    const step = Number(a.step) || 1;
    const show = format || ((v) => `${formatNumber(v)}${a.unit_of_measurement ? ` ${a.unit_of_measurement}` : ""}`);
    const button = (delta, text) => {
      const next = Math.min(Number(a.max), Math.max(Number(a.min), value + delta));
      return `<button class="step" aria-label="${delta < 0 ? "Less" : "More"}" ${
        off || next === value ? "disabled" : ""
      } ${this._svc("number", "set_value", st.entity_id, { value: next })}>${text}</button>`;
    };
    return this._setting(
      label,
      hint,
      `<div class="stepper">${button(-step, "−")}<span class="val">${
        known ? esc(show(value)) : "—"
      }</span>${button(step, "+")}</div>`,
      dim,
    );
  }

  // Minutes as hours and minutes: two fields, sent once when the focus leaves
  // both or on Enter (_saveDuration). `name`: what a screen reader calls it
  _duration(key, label, { dim = false, name = label } = {}) {
    const st = this._state(key);
    if (!st) return "";
    const a = st.attributes;
    const value = Math.round(parseFloat(st.state));
    const known = Number.isFinite(value);
    const off = !this._usable(st) || dim;
    const max = Number(a.max) || 0;
    const step = Number(a.step) || 1;
    const field = (part, shown, top, by, unit, word) =>
      `<label><input type="number" inputmode="numeric" min="0" max="${top}" step="${by}" value="${
        known ? shown : ""
      }" data-dur-part="${part}" aria-label="${word}" ${off ? "disabled" : ""}><span aria-hidden="true">${unit}</span></label>`;
    return this._setting(
      label,
      max ? `Up to ${formatMinutes(max)}` : "",
      `<div class="dur" role="group" aria-label="${esc(name)}" data-dur="${esc(st.entity_id)}">${field(
        "h", Math.floor(value / 60), Math.floor(max / 60), 1, "h", "Hours",
      )}${field("m", value % 60, 59, step < 60 ? step : 1, "min", "Minutes")}</div>`,
      dim,
    );
  }

  _showDuration(dur, minutes) {
    dur.querySelector('[data-dur-part="h"]').value = Math.floor(minutes / 60);
    dur.querySelector('[data-dur-part="m"]').value = minutes % 60;
  }

  // A time outside the entity's range goes to the nearest value it takes
  async _saveDuration(dur, { revert = false } = {}) {
    const st = this._hass?.states?.[dur.dataset.dur];
    if (!this._usable(st)) return;
    const current = Math.round(parseFloat(st.state));
    const text = (part) => dur.querySelector(`[data-dur-part="${part}"]`).value;
    const typed = Number(text("h")) * 60 + Number(text("m"));
    if (revert || (text("h") === "" && text("m") === "") || !Number.isFinite(typed)) {
      this._showDuration(dur, current);
      return;
    }
    const a = st.attributes;
    const min = Number(a.min) || 0;
    const max = Number.isFinite(Number(a.max)) ? Number(a.max) : typed;
    const step = Number(a.step) || 1;
    const stepped = min + Math.round((typed - min) / step) * step;
    const value = Math.min(max, Math.max(min, stepped));
    this._showDuration(dur, value);
    if (value === current) return;
    if (!(await this._callService("number", "set_value", st.entity_id, { value }))) this._showDuration(dur, current);
  }

  _readout(key, label, { unit, format } = {}) {
    const st = this._state(key);
    if (!st) return "";
    const value = this._usable(st)
      ? format
        ? format(st.state)
        : `${st.state}${(unit ?? st.attributes.unit_of_measurement) ? ` ${unit ?? st.attributes.unit_of_measurement}` : ""}`
      : "—";
    return this._setting(label, "", `<span class="readout">${esc(value)}</span>`);
  }

  // a reading as a tile: whole numbers (a sensor's "783.0" is 783), with the
  // dot of its air quality (`level`, 0-4); `word`: the level's word in place
  // of the number (an AQI)
  _tile(key, label, type, { level, word = false } = {}) {
    const st = this._state(key);
    if (!st) return "";
    const ok = this._usable(st);
    const number = parseFloat(st.state);
    const value = !ok
      ? "—"
      : word && level != null
        ? indexWord(level)
        : Number.isFinite(number)
          ? formatNumber(Math.round(number))
          : st.state;
    const unit = word ? "" : st.attributes.unit_of_measurement || "";
    return stile(type, value, unit, label, { dot: ok ? (level ?? null) : null, off: !ok });
  }

  // `action`: a button on the right of the heading (the timer's Cancel)
  _section(title, rows, hint, action = "") {
    const body = rows.filter(Boolean).join("");
    if (!body) return "";
    return `<div class="card section">
      <div class="sec-head"><div><h2>${esc(title)}</h2>${hint ? `<div class="hint">${esc(hint)}</div>` : ""}</div>${action}</div>
      ${body}
    </div>`;
  }

  _subhead(text) {
    return `<div class="subhead">${esc(text)}</div>`;
  }

  // --- device page: sections ---------------------------------------------------

  _devicePage() {
    if (this._pageError)
      return `<div class="card empty"><p class="bad">${esc(this._pageError)}</p>
        <button class="btn" data-action="navigate" data-path="${esc(this._devicesPath)}">All devices</button></div>`;
    const page = this._page;
    if (!page) return `<div class="card empty loading"><span class="spinner"></span> Loading…</div>`;
    const haDevice = `/config/devices/device/${page.id}`;
    const haLink = `<button class="btn" data-action="navigate" data-path="${esc(haDevice)}">${icon(
      "open",
    )}<span>Home Assistant device page</span></button>`;
    if (!page.supported)
      return `<div class="card empty">
        <div class="big-icon">${icon("purifier")}</div>
        <p>${page.model ? `The ${esc(page.model)}` : "This device"} has no settings page here yet.</p>
        <p class="muted">Its settings are on the Home Assistant device page.</p>
        ${haLink}
      </div>`;
    if (page.kind === "thermostat") return this._thermostatPage();
    const settings = Object.keys(page.controls).filter((key) => !key.startsWith("text_sensor."));
    if (!settings.length)
      return emptyState({
        heading: "No settings of this device found",
        text: `They are found by entity name, as the tuct/levoit configs name them${
          page.names_from_config ? " or as its config does" : ""
        }. Renamed entities are on the Home Assistant device page.`,
        actions: haLink,
      });
    return `${this._alerts()}
      ${this._profileNotice()}
      ${this._hero()}
      ${this._roomBanner()}
      ${this._historyCard()}
      <div class="sections">
        ${
          this._humidifier()
            ? `${this._targetSection()}
        ${this._mistSection()}
        ${this._drySection()}
        ${this._timerSection()}
        ${this._nightLightSection()}
        ${this._displaySection()}
        ${this._waterSection()}
        ${this._filterSection()}`
            : `${this._autoSection()}
        ${this._sleepSection()}
        ${this._quietSection()}
        ${this._timerSection()}
        ${this._displaySection()}
        ${this._selfCleanSection()}
        ${this._filterSection()}`
        }
        ${this._firmwareSection()}
        ${this._customSections()}
        ${this._infoSection()}
      </div>`;
  }

  // --- thermostat page: shown only ---------------------------------------------
  // What it reads, what it is set to and what it is doing; its controls (power,
  // mode, target) come with the A/C controls. Set it on its Home Assistant page.

  _thermostatPage() {
    const page = this._page;
    const t = this._thermo((key) => this._state(key));
    const offline = this._thermoOffline(page, t);
    return `${this._profileNotice()}
      ${this._thermostatHero(t, offline)}
      ${this._historyCard()}
      <div class="sections">
        ${this._thermostatSection(t, offline)}
        ${this._section("Boost", [
          this._onOff("switch.boost", "Boost"),
          this._readout("sensor.boost_remaining", "Boost left"),
        ])}
        ${this._section("Window", [
          this._readout("binary_sensor.window_open", "Window", { format: (v) => (v === "on" ? "Open" : "Closed") }),
          this._onOff("switch.window_detection", "Window detection"),
        ])}
        ${this._section("Valve", [
          this._readout("sensor.valve_position", "Valve open"),
          this._readout("sensor.battery", "Battery"),
          this._onOff("switch.child_lock", "Child lock"),
        ])}
        ${this._thermostatInfo()}
      </div>`;
  }

  // a switch as On or Off, not to be changed here
  _onOff(key, label) {
    return this._readout(key, label, { format: (v) => (v === "on" ? "On" : "Off") });
  }

  _textRow(label, value) {
    return value == null || value === "" ? "" : this._setting(label, "", `<span class="readout">${esc(value)}</span>`);
  }

  _thermostatHero(t, offline) {
    const page = this._page;
    const ac = page.options?.type === "ac";
    const active = !offline && ["heating", "preheating", "cooling", "drying"].includes(t.action);
    const status = this._thermoStatus(t, offline);
    const target = this._thermoTarget(t);
    const doing = offline
      ? ["Not connected to Home Assistant"]
      : [
          t.mode && t.mode !== "off" && hvacAction(t.action) ? hvacMode(t.mode) : "",
          t.mode !== "off" && target ? `to ${target}` : "",
          t.preset || "",
        ].filter(Boolean);
    const deg = (v) => formatNumber(Math.round(v * 10) / 10);
    const tile = (label, value, unit, type) =>
      value == null ? "" : stile(type, offline ? "—" : value, unit, label, { off: offline });
    const tiles = [
      tile("Temperature", t.current == null ? null : deg(t.current), t.unit, "temperature"),
      tile("Target", target ? target.replace(` ${t.unit}`, "") : null, t.unit, "target"),
      tile("Humidity", t.humidity == null ? null : formatNumber(Math.round(t.humidity)), "%", "humidity"),
      this._tile("sensor.valve_position", "Valve", "valve"),
    ].join("");
    return `<div class="card hero">
      <div class="hero-main">
        <div class="hero-controls">
          ${deviceTile(thermoShape(page), null, "hero-photo")}
          <div class="hero-rows">
            <div class="hero-status"><span class="hs-title${active ? " active" : ""}">${esc(status)}</span>${
              doing.length ? `<span class="hs-sub">${esc(doing.join(" · "))}</span>` : ""
            }</div>
            ${ac && t.climate ? this._acControls(t.climate.entity_id, { step: page.options?.target_step }) : ""}
          </div>
        </div>
        ${tiles ? `<div class="tiles">${tiles}</div>` : ""}
      </div>
    </div>`;
  }

  _thermostatSection(t, offline) {
    const ac = this._page.options?.type === "ac";
    const until = this._state("sensor.override_until");
    const override = this._state("binary_sensor.override");
    const modes = (t.climate?.attributes?.hvac_modes || []).map(hvacMode).join(", ");
    return this._section(
      ac ? "Cooling and heating" : "Heating",
      [
        this._textRow("Mode", offline ? "—" : hvacMode(t.mode)),
        this._textRow("Doing", offline ? "—" : hvacAction(t.action)),
        this._textRow("Target", offline ? "—" : this._thermoTarget(t)),
        this._textRow("Preset", offline ? "" : t.preset),
        this._textRow("Fan", offline ? "" : t.fan),
        this._textRow("Modes", modes),
        this._readout("sensor.mode", "Schedule mode"),
        this._onOff("switch.eco", "Eco"),
        override ? this._readout("binary_sensor.override", "Changed by hand", { format: (v) => (v === "on" ? "Yes" : "No") }) : "",
        this._usable(until) && override?.state !== "off" ? this._textRow("Until", this._time(until.state)) : "",
      ],
      ac ? "" : "Shown here; set it on its Home Assistant page for now.",
    );
  }

  _thermostatInfo() {
    const page = this._page;
    return this._section("Info", [
      this._textRow("Made by", page.maker),
      this._textRow("Model", page.device_model),
      this._textRow("Integration", page.platform),
      this._textRow("Climate entity", page.controls?.["climate.climate"]),
      this._setting(
        "Device",
        "",
        `<button class="btn" data-action="navigate" data-path="${esc(`/config/devices/device/${page.id}`)}">${icon(
          "open",
        )}<span>Home Assistant device page</span></button>`,
      ),
    ]);
  }

  // --- mapping by hand ---------------------------------------------------------
  // /devices/add: the devices of any integration that can be mapped (a fan or a
  // humidifier, no profile maps them); /devices/map/<id>: the editor. It saves
  // the kind, roles and options in the device store; for a device a profile
  // maps, only the roles and options that differ (corrections).

  _addDeviceCard() {
    return `<div class="card add-device">
      <div><b>A purifier, humidifier or heating of another brand?</b>
        <div class="hint">Map its entities by hand: it gets a page, cards and a place in rooms. Thermostats and A/C units with a climate entity are found by themselves.</div></div>
      <button class="btn" data-action="navigate" data-path="${esc(this._mappingsPath)}">${icon("plus")}<span>Map a device</span></button>
    </div>`;
  }

  async _loadMapList() {
    if (!this._hass || this._mapList?.loading || (this._mapList && !this._mapList.error && this._mapList.at > Date.now() - 5000)) return;
    this._mapList = { loading: true };
    try {
      const res = await this._hass.callWS({ type: "room_climate/mapping/devices" });
      this._mapList = { devices: res.devices, at: Date.now() };
    } catch (err) {
      this._mapList = { error: err?.message || String(err) };
    }
    this._render();
  }

  // the Mappings tab: the profiles, the devices on and off its map, and their way in
  async _loadMappings(force = false) {
    if (!this._hass) return;
    if (force || !this._mapList || this._mapList.error) {
      if (force && this._mapList && !this._mapList.loading) this._mapList.at = 0;
      this._loadMapList();
    }
    if (this._profilesLoading) return;
    this._profilesLoading = true;
    try {
      const [profiles, store] = await Promise.all([
        this._hass.callWS({ type: "room_climate/profiles" }),
        this._hass.callWS({ type: "room_climate/device_store/list" }),
      ]);
      this._profiles = profiles.profiles;
      this._storeRecords = store.devices || {};
      this._profilesError = null;
    } catch (err) {
      this._profilesError = err?.message || String(err);
    } finally {
      this._profilesLoading = false;
    }
    this._render();
  }

  // turn a shipped profile on or off: Room Climate reloads, the devices follow
  async _setProfile(source, on) {
    const profile = (this._profiles || []).find((p) => p.source === source);
    if (!profile?.can_disable || this._profileSaving) return;
    this._profileSaving = source;
    profile.enabled = on;
    this._render();
    try {
      await this._hass.callWS({ type: "room_climate/profiles/set", source, enabled: on });
    } catch (err) {
      profile.enabled = !on;
      this._toast(`Not changed: ${err?.message || err}`);
    } finally {
      this._profileSaving = null;
      this._render();
    }
  }

  // leave a device out (no profile maps it, it is not offered to map), or show it again
  async _leaveOut(deviceId, ignored) {
    if (!deviceId) return;
    try {
      const current = await this._hass.callWS({ type: "room_climate/device_store/get", device_id: deviceId });
      await this._hass.callWS({ type: "room_climate/device_store/save", device_id: deviceId, record: { ...current, ignored } });
      this._loadMappings(true);
    } catch (err) {
      this._toast(`Not changed: ${err?.message || err}`);
    }
  }

  // a mapped device's status: OK, or what to look at
  _mapStatus(d) {
    if (d.superseded_by) return ["Old record?", "warning"];
    if (!d.online) return ["Offline", "bad-chip"];
    return ["OK", "success"];
  }

  // how many mapped devices need a look: the Mappings tab's badge
  _mapAttention() {
    return (this._data?.devices || []).filter((d) => this._mapStatus(d)[0] !== "OK").length;
  }

  _mappingsView() {
    const devices = this._data?.devices || [];
    const areas = this._hass?.areas || {};
    const intro = `<p class="hint map-intro">Room Climate turns devices of other integrations into one kind of device. Profiles map the ones it knows without a step from you; anything else you map by hand. A device's Home Assistant entities never change.</p>`;

    // the profiles
    const profiles = this._profiles;
    const profileRows = profiles
      ? profiles
          .map((p) => {
            const [title, text] = PROFILE_INFO[p.source] || [p.source, ""];
            const saving = this._profileSaving === p.source;
            const n = p.devices;
            return `<div class="prow">
              <span class="dev-tile prof${p.enabled ? " on" : ""}" aria-hidden="true">${icon("list")}</span>
              <div class="prow-text">
                <div class="prow-head"><b>${esc(title)}</b>${p.integration ? `<span class="mono muted">${esc(p.integration)}</span>` : ""}<span class="chip${
                  p.enabled ? " success" : " warning"
                }">${p.enabled ? "On" : "Off"}</span></div>
                <div class="hint">${esc(text)}</div>
                ${
                  p.enabled
                    ? ""
                    : `<div class="hint warn-text">Off: its devices are not in Room Climate or their rooms. Turn it on to bring them back as they were.</div>`
                }
              </div>
              <span class="muted prow-count">${p.enabled ? `${n} device${n === 1 ? "" : "s"}` : ""}</span>
              <button class="switch${p.enabled ? " on" : ""}" role="switch" aria-checked="${p.enabled}" aria-label="Use the ${esc(title)} profile" ${
                !p.can_disable || saving ? "disabled" : ""
              } title="${p.can_disable ? "" : "Always on"}" data-action="profile-toggle" data-source="${esc(p.source)}" data-value="${
                p.enabled ? "off" : "on"
              }"><span></span></button>
            </div>`;
          })
          .join("")
      : this._profilesError
        ? `<div class="pad"><p class="bad">${esc(this._profilesError)}</p><button class="btn" data-action="map-retry">Try again</button></div>`
        : `<div class="pad"><span class="spinner"></span> Loading…</div>`;
    const profileCard = `<div class="card section">
      <div class="sec-head"><div><h2>Profiles</h2><div class="hint">They come with Room Climate updates. Turning one off takes its devices out of Room Climate and their rooms; nothing changes in Home Assistant.</div></div></div>
      ${profileRows}
    </div>`;

    // the mapped devices: what Room Climate uses of each, and where it came from
    const records = this._storeRecords || {};
    const rows = devices.map((d) => {
      const record = records[d.id] || {};
      const changes = d.source !== "mapped" ? Object.keys(record.roles || {}).length + Object.keys(record.options || {}).length : 0;
      const [status, statusCls] = this._mapStatus(d);
      return { d, changes, status, statusCls };
    });
    const match = {
      all: () => true,
      profile: (r) => r.d.source !== "mapped",
      hand: (r) => r.d.source === "mapped",
      attention: (r) => r.status !== "OK",
    };
    const filter = match[this._mapFilter] ? this._mapFilter : "all";
    const shown = rows.filter(match[filter]);
    const chips = MAP_FILTERS.map(
      ([key, label]) =>
        `<button class="seg sm${key === filter ? " on" : ""}" aria-pressed="${key === filter}" data-action="map-filter" data-value="${key}">${esc(
          label,
        )} · ${rows.filter(match[key]).length}</button>`,
    ).join("");
    const table = shown.length
      ? shown
          .map(({ d, changes, status, statusCls }) => {
            const roles = Object.keys(d.controls || {}).length;
            const editable = d.source === "mapped" || byProfile(d.source);
            const sub = [d.maker || "", d.device_model || d.model || "", areas[d.area_id]?.name || ""].filter(Boolean).join(" · ");
            const tile =
              d.kind === "thermostat"
                ? deviceTile(thermoShape(d), null)
                : deviceTile(d.model || (d.kind === "humidifier" ? "humidifier" : null), d.photo_url);
            return `<div class="mrow">
              <div class="mrow-dev">${tile}<div class="mem-text"><b class="trunc">${esc(d.title)}${
                this._updateDue(d) ? ` <span class="chip warning">Update</span>` : ""
              }</b><span class="hint trunc">${esc(sub)}</span></div></div>
              <span>${esc(kindName(d.kind))}</span>
              <span><span class="chip${d.source === "mapped" ? "" : " info"}">${esc(profileTitle(d.source))}</span></span>
              <span>${roles} role${roles === 1 ? "" : "s"}${changes ? `<span class="hint accent-text">${changes} changed by you</span>` : ""}</span>
              <span><span class="chip ${statusCls}">${esc(status)}</span></span>
              <span class="mrow-act">${
                editable
                  ? `<button class="btn text" data-action="navigate" data-path="${esc(`${this._devicesPath}/map/${encodeURIComponent(d.id)}`)}">Mapping</button>`
                  : ""
              }<button class="btn text" data-action="navigate" data-path="${esc(this._devicePath(d.name))}">Open</button></span>
            </div>`;
          })
          .join("")
      : devices.length
        ? emptyState({ card: false, heading: "No results found", text: "No device matches this filter. Select <b>All</b> to see every device." })
        : emptyState({ card: false, heading: "No device mapped yet" });
    const mappedCard = `<div class="card section">
      <div class="sec-head"><div><h2>Mapped devices</h2><div class="hint">What Room Climate uses of each device, and where it came from.</div></div>
        <div class="segs" role="group" aria-label="Filter">${chips}</div></div>
      <div class="tbl-scroll"><div class="mtable">
        <div class="mrow mhead"><span>Device</span><span>Kind</span><span>Mapped by</span><span>Roles</span><span>Status</span><span></span></div>
        ${table}
      </div></div>
    </div>`;

    // not mapped: the devices that could be, and the ones left out
    const list = this._mapList;
    let unmapped;
    if (!list || list.loading) unmapped = `<div class="pad"><span class="spinner"></span> Loading…</div>`;
    else if (list.error)
      unmapped = `<div class="pad"><p class="bad">${esc(list.error)}</p><button class="btn" data-action="map-retry">Try again</button></div>`;
    else {
      const others = list.devices.filter((d) => !d.mapped);
      unmapped = others.length
        ? others
            .map(
              (d) => `<div class="prow">
              ${deviceTile(kindTile(d.kind), null)}
              <div class="prow-text">
                <div class="prow-head"><b>${esc(d.title)}</b><span class="chip">${esc(kindName(d.kind))}</span>${
                  d.ignored ? `<span class="chip">Left out</span>` : ""
                }</div>
                <div class="hint">${esc(
                  [d.integration, [d.manufacturer, d.model].filter(Boolean).join(" "), areas[d.area_id]?.name].filter(Boolean).join(" · "),
                )}</div>
              </div>
              <span class="mrow-act">${
                d.ignored
                  ? `<button class="btn text" data-action="map-unleave" data-device="${esc(d.device_id)}">Show it again</button>`
                  : `<button class="btn text" data-action="map-leave" data-device="${esc(d.device_id)}">Leave out</button>
                     <button class="btn" data-action="navigate" data-path="${esc(`${this._devicesPath}/map/${encodeURIComponent(d.device_id)}`)}">Map by hand</button>`
              }</span>
            </div>`,
            )
            .join("")
        : `<div class="pad muted">No other device to map: one with a fan, a humidifier or a temperature it can be set to shows here.</div>`;
    }
    const unmappedCard = `<div class="card section">
      <div class="sec-head"><div><h2>Not mapped</h2><div class="hint">Devices with a fan, a humidifier or a temperature to set that no profile knows, and the ones you left out.</div></div></div>
      ${unmapped}
      <div class="pad hint map-foot">Your brand isn't in a profile yet? Map one device by hand, then use <b>Copy for a profile</b> on its mapping and open an issue: that copy is what a new profile is made from.</div>
    </div>`;
    return `${intro}${profileCard}${mappedCard}${unmappedCard}`;
  }

  async _loadMap(kind) {
    const id = this._mapId;
    if (!id || !this._hass) return;
    this._map = { ...(this._map || {}), id, loading: true, error: null };
    this._render();
    try {
      const device = this._data?.devices.find((d) => d.id === id) || null;
      const profile = byProfile(device?.source) ? device.source : null;
      const [contract, record] = await Promise.all([
        this._mapContract || this._hass.callWS({ type: "room_climate/mapping/contract" }),
        this._hass.callWS({ type: "room_climate/device_store/get", device_id: id }),
      ]);
      this._mapContract = contract;
      const wanted = kind || (profile ? device.kind : record.kind) || undefined;
      const suggestion = await this._hass.callWS({
        type: "room_climate/mapping/suggest",
        device_id: id,
        ...(wanted ? { kind: wanted } : {}),
      });
      const mappable = new Set(contract.roles.filter((r) => r.kinds.includes(suggestion.kind)).map((r) => r.key));
      const only = (roles) => Object.fromEntries(Object.entries(roles || {}).filter(([k]) => mappable.has(k)));
      // a mapping kept as it is; a new one (or a new kind) from the suggestion
      const roles = profile
        ? only(device.controls)
        : record.kind && record.kind === suggestion.kind
          ? only(record.roles)
          : only(suggestion.roles);
      const title = device?.title || suggestion.title || id;
      this._map = {
        id,
        title,
        profile,
        device,
        contract,
        record,
        suggestion,
        draft: { kind: suggestion.kind, roles, options: { ...(profile ? device.options : record.options || {}) } },
        saving: false,
      };
    } catch (err) {
      this._map = { id, title: this._map?.title, error: err?.message || String(err) };
    }
    this._render();
  }

  _mapSetKind(kind) {
    if (!this._map?.draft || this._map.profile || kind === this._map.draft.kind) return;
    this._loadMap(kind);
  }

  // the required sets of the kind: the missing roles of the closest one (none once one is filled)
  _mapMissing() {
    const m = this._map;
    if (!m?.draft) return [];
    const sets = m.contract.required[m.draft.kind] || [];
    const missing = sets.map((set) => set.filter((k) => !m.draft.roles[k]));
    if (missing.some((x) => !x.length)) return [];
    return missing.reduce((a, b) => (b.length < a.length ? b : a), missing[0] || []);
  }

  _mapToolbar() {
    const m = this._map;
    if (!m?.draft) return "";
    const invalid = m.saving || this._mapMissing().length > 0;
    const remove =
      !m.profile && m.record?.kind
        ? `<button class="tb-btn" data-action="map-remove" title="Stop mapping this device">${icon("delete")}<span>Remove</span></button>`
        : "";
    const copy =
      m.device && m.device.source !== "levoit_esphome"
        ? `<button class="tb-btn" data-action="map-copy" title="Copy this mapping as a profile, to share it for its integration">${icon(
            "copy",
          )}<span>Copy for a profile</span></button>`
        : "";
    return `${copy}${remove}<button class="tb-btn strong" data-action="map-save" ${invalid ? "disabled" : ""} title="Save the mapping">${icon(
      "check",
    )}<span>Save</span></button>`;
  }

  _mapEditor() {
    const m = this._map;
    if (!m || m.loading) return `<div class="card empty"><span class="spinner"></span> Loading…</div>`;
    if (m.error)
      return `<div class="card empty"><p class="bad">${esc(m.error)}</p><button class="btn" data-action="map-retry">Try again</button></div>`;
    const d = m.draft;
    const kindRoles = m.contract.roles.filter((r) => r.kinds.includes(d.kind));
    const candidates = m.suggestion.candidates || {};
    const required = new Set((m.contract.required[d.kind] || []).flat());
    const missing = this._mapMissing();
    const entityName = (e) => {
      const known = m.suggestion.entities.find((x) => x.entity_id === e);
      return this._hass?.states?.[e]?.attributes?.friendly_name || known?.name || e;
    };
    const roleRow = (role) => {
      const list = candidates[role.key] || [];
      const value = d.roles[role.key] || "";
      const suggested = m.suggestion.roles[role.key];
      // a profile's own pick cannot be cleared: correct it, or ignore the device
      const none = !m.profile || !m.device?.controls?.[role.key];
      const options = [
        none ? `<option value=""${value ? "" : " selected"}>—</option>` : "",
        ...list.map(
          (e) =>
            `<option value="${esc(e)}"${e === value ? " selected" : ""}>${esc(entityName(e))}${e === suggested ? " (suggested)" : ""}</option>`,
        ),
      ].join("");
      const st = value ? this._hass?.states?.[value] : null;
      const now = st ? `${st.state}${st.attributes?.unit_of_measurement ? ` ${st.attributes.unit_of_measurement}` : ""}` : "";
      return `<div class="setting map-role${required.has(role.key) && missing.includes(role.key) ? " missing" : ""}">
        <div class="s-label">${esc(role.label)}<div class="hint">${esc(role.meaning)}</div></div>
        <div class="s-control">${now ? `<span class="readout">${esc(now)}</span>` : ""}<select class="inp sm" data-map-role="${esc(
          role.key,
        )}" aria-label="${esc(role.label)}">${options}</select></div>
      </div>`;
    };
    // only roles some entity of the device can fill
    const fillable = kindRoles.filter((r) => (candidates[r.key] || []).length);
    const needed = fillable.filter((r) => required.has(r.key));
    const bySection = {};
    for (const r of fillable) if (!required.has(r.key)) (bySection[r.section] ||= []).push(r);
    const sections = Object.keys(m.contract.sections)
      .filter((key) => bySection[key])
      .map(
        (key) =>
          `<div class="card section"><div class="sec-head"><h2>${esc(m.contract.sections[key])}</h2></div>${bySection[key]
            .map(roleRow)
            .join("")}</div>`,
      )
      .join("");
    const kindSeg = m.profile
      ? `<span class="chip">${esc(kindName(d.kind))}</span>`
      : `<div class="segs" role="group" aria-label="Kind">${[
          ["purifier", "Purifier"],
          ["humidifier", "Humidifier"],
          ["thermostat", "Thermostat"],
        ]
          .map(
            ([k, label]) =>
              `<button class="seg${d.kind === k ? " on" : ""}" aria-pressed="${d.kind === k}" data-action="map-kind" data-kind="${k}">${label}</button>`,
          )
          .join("")}</div>`;
    // the kind's options: on / off ones as a tick, the others as a choice
    const flag = (o) => o.values.length === 2 && o.values.every((v) => typeof v === "boolean");
    const options = Object.entries(m.contract.options)
      .filter(([, o]) => o.kinds.includes(d.kind))
      .map(([key, o]) => {
        if (flag(o))
          return `<label class="mem"><input type="checkbox" data-map-option="${esc(key)}" ${d.options[key] ? "checked" : ""}><span class="mem-text"><b>${esc(
            OPTION_LABELS[key] || key,
          )}</b><span class="hint">${esc(o.meaning)}</span></span></label>`;
        const value = key in d.options ? d.options[key] : o.default;
        const choices = o.values
          .map(
            (v) =>
              `<option value="${esc(JSON.stringify(v))}"${v === value ? " selected" : ""}>${esc(optionValueLabel(key, v))}</option>`,
          )
          .join("");
        return `<div class="setting"><div class="s-label">${esc(OPTION_LABELS[key] || key)}<div class="hint">${esc(
          o.meaning,
        )}</div></div><div class="s-control"><select class="inp sm" data-map-choice="${esc(key)}" aria-label="${esc(
          OPTION_LABELS[key] || key,
        )}">${choices}</select></div></div>`;
      })
      .join("");
    const unused = m.suggestion.entities.filter((e) => !Object.values(d.roles).includes(e.entity_id)).length;
    return `${
      m.profile
        ? `<div class="notice">Found by the <b>${esc(profileName(m.profile))}</b> profile. What you change here is kept on top of it: a newer profile still updates the rest.</div>`
        : ""
    }
      <div class="card section">
        <div class="sec-head"><div><h2>What it is</h2><div class="hint">Every role below is a suggestion from the entity's name, device class and unit: check each one.</div></div>${kindSeg}</div>
        ${needed.map(roleRow).join("")}
        ${
          missing.length
            ? `<div class="hint pad bad">Needed: ${esc(missing.map((k) => kindRoles.find((r) => r.key === k)?.label || k).join(", "))}.</div>`
            : ""
        }
        ${
          needed.length
            ? ""
            : `<div class="hint pad bad">This device has no entity for a ${esc(d.kind)}'s required role.</div>`
        }
      </div>
      <div class="sections">${sections}
        <div class="card section"><div class="sec-head"><div><h2>Behavior</h2><div class="hint">How the model behaves, where it matters to the page</div></div></div>${options}</div>
      </div>
      <div class="hint pad">${
        unused
          ? `${unused} entit${unused === 1 ? "y is" : "ies are"} in no role. Once saved, put them on the device's page with Add a section.`
          : "Every entity of this device is in a role."
      }</div>`;
  }

  async _mapSave() {
    const m = this._map;
    if (!m?.draft || m.saving) return;
    m.saving = true;
    this._render();
    try {
      const current = await this._hass.callWS({ type: "room_climate/device_store/get", device_id: m.id });
      let record;
      if (m.profile) {
        // corrections: the roles that differ from what the device has now, and those set before
        const before = current.roles || {};
        const roles = Object.fromEntries(
          Object.entries(m.draft.roles).filter(([k, v]) => k in before || m.device.controls?.[k] !== v),
        );
        const options = Object.fromEntries(
          Object.entries(m.draft.options).filter(([k, v]) => k in (current.options || {}) || m.device.options?.[k] !== v),
        );
        record = { ...current, roles, options };
      } else record = { ...current, kind: m.draft.kind, roles: m.draft.roles, options: m.draft.options, ignored: false };
      await this._hass.callWS({ type: "room_climate/device_store/save", device_id: m.id, record });
      this._toast(`${m.title} saved`);
      this._mapList = null;
      this._afterMap(m.id);
    } catch (err) {
      m.saving = false;
      this._toast(`Not saved: ${err?.message || err}`);
      this._render();
    }
  }

  async _mapRemove() {
    const m = this._map;
    if (!m?.record?.kind) return;
    const ok = await this._confirm({
      title: "Stop mapping this device?",
      text: `${m.title} is no longer mapped. Its entities stay as they are in Home Assistant.`,
      action: "Stop mapping",
    });
    if (!ok) return;
    try {
      const current = await this._hass.callWS({ type: "room_climate/device_store/get", device_id: m.id });
      await this._hass.callWS({
        type: "room_climate/device_store/save",
        device_id: m.id,
        record: { ...current, kind: null, roles: {}, options: {} },
      });
      this._mapList = null;
      this._navigate(this._mappingsPath);
    } catch (err) {
      this._toast(`Not removed: ${err?.message || err}`);
    }
  }

  // to the device's page once the device list has it, else the list
  _afterMap(id) {
    const device = this._data?.devices.find((d) => d.id === id);
    this._navigate(device ? this._devicePath(device.name) : this._devicesPath);
  }

  async _mapCopy() {
    const m = this._map;
    try {
      const { profile } = await this._hass.callWS({ type: "room_climate/mapping/profile", device_id: m.id });
      await navigator.clipboard.writeText(profile);
      this._toast("Copied: paste it into a new profile, or an issue for one");
    } catch (err) {
      this._toast(`Not copied: ${err?.message || err}`);
    }
  }

  // --- device page: custom sections ----------------------------------------------
  // Sections the user adds for entities no role covers, stored per device
  // (room_climate/device_store). A row is one of the device's own entities.

  // an entity's name without the device's in front ("Bedroom Ionizer" → "Ionizer")
  _entityName(entityId) {
    const name =
      this._hass?.states?.[entityId]?.attributes?.friendly_name || this._hass?.entities?.[entityId]?.name || entityId;
    const title = this._page?.title || "";
    return title && name.startsWith(`${title} `) ? name.slice(title.length + 1) : name;
  }

  _customRow(row) {
    const ref = { entity: row.entity_id };
    const st = this._state(ref);
    const label = row.label || this._entityName(row.entity_id);
    const hint = row.hint || "";
    if (!st) return this._setting(label, hint || `${row.entity_id} is gone`, `<span class="readout">—</span>`);
    const a = st.attributes;
    switch (row.entity_id.split(".")[0]) {
      case "switch":
      case "input_boolean":
      case "light":
      case "fan":
        return this._toggle(ref, label, hint);
      case "number": {
        const steps = (Number(a.max) - Number(a.min)) / (Number(a.step) || 1);
        return steps <= 10 ? this._stepper(ref, label, hint) : this._slider(ref, label, hint);
      }
      case "select":
        return this._choices(ref, label, hint);
      case "button":
        return this._setting(
          label,
          hint,
          `<button class="btn" ${this._usable(st) || st.state === "unknown" ? "" : "disabled"} ${this._svc(
            "button",
            "press",
            st.entity_id,
            {},
          )}>Press</button>`,
        );
      case "sensor":
      case "binary_sensor": {
        const value = !this._usable(st)
          ? "—"
          : st.entity_id.startsWith("binary_sensor.")
            ? st.state === "on"
              ? "On"
              : "Off"
            : `${st.state}${a.unit_of_measurement ? ` ${a.unit_of_measurement}` : ""}`;
        return this._setting(label, hint, `<span class="readout">${esc(value)}</span>`);
      }
      default:
        return this._setting(
          label,
          hint,
          `<button class="btn text" data-action="more-info" data-entity="${esc(st.entity_id)}">${esc(st.state)}</button>`,
        );
    }
  }

  // the device's own entities, for the editor's Add list: [{entity_id, name, shown}]
  _deviceEntities() {
    const page = this._page;
    const roles = new Set(Object.values(page?.controls || {}));
    return Object.values(this._hass?.entities || {})
      .filter((e) => e.device_id === page?.id && !e.hidden)
      .map((e) => ({ entity_id: e.entity_id, name: this._entityName(e.entity_id), shown: roles.has(e.entity_id) }))
      .sort((x, y) => x.name.localeCompare(y.name));
  }

  _customSections() {
    const sections = this._page?.sections || [];
    const edit = this._secEdit?.device === this._page?.id ? this._secEdit : null;
    const cards = sections.map((section) =>
      edit && edit.id === section.id
        ? this._sectionEditor(edit)
        : this._section(
            section.title,
            section.rows.map((row) => this._customRow(row)),
            "",
            `<button class="btn text" data-action="sec-edit" data-id="${esc(section.id)}">Edit</button>`,
          ) ||
          // a section whose rows are all gone still shows, to edit it
          `<div class="card section"><div class="sec-head"><div><h2>${esc(section.title)}</h2></div>
            <button class="btn text" data-action="sec-edit" data-id="${esc(section.id)}">Edit</button></div></div>`,
    );
    if (edit && !edit.id) cards.push(this._sectionEditor(edit));
    else if (!edit)
      cards.push(`<div class="card section sec-add">
        <div class="hint">An entity of this device the page doesn't show? Give it a section of its own.</div>
        <button class="btn" data-action="sec-new">${icon("plus")}<span>Add a section</span></button>
      </div>`);
    return cards.join("");
  }

  _sectionEditor(edit) {
    const used = new Set([
      ...(this._page?.sections || []).filter((s) => s.id !== edit.id).flatMap((s) => s.rows.map((r) => r.entity_id)),
      ...edit.rows.map((r) => r.entity_id),
    ]);
    const options = this._deviceEntities()
      .filter((e) => !used.has(e.entity_id))
      .map(
        (e) =>
          `<option value="${esc(e.entity_id)}">${esc(e.name)} · ${esc(e.entity_id)}${e.shown ? " (on the page)" : ""}</option>`,
      )
      .join("");
    const last = edit.rows.length - 1;
    const rows = edit.rows
      .map(
        (row, i) => `<div class="sec-row">
          <div class="sr-name">${esc(this._entityName(row.entity_id))}<code>${esc(row.entity_id)}</code></div>
          <input class="inp sm" type="text" data-sec-label="${i}" value="${esc(row.label || "")}" placeholder="Label: ${esc(
            this._entityName(row.entity_id),
          )}" aria-label="Label">
          <input class="inp sm" type="text" data-sec-hint="${i}" value="${esc(row.hint || "")}" placeholder="Hint (optional)" aria-label="Hint">
          <div class="sr-move">
            <button class="step" data-action="sec-move" data-i="${i}" data-by="-1" aria-label="Up" ${i === 0 ? "disabled" : ""}>↑</button>
            <button class="step" data-action="sec-move" data-i="${i}" data-by="1" aria-label="Down" ${i === last ? "disabled" : ""}>↓</button>
            <button class="step" data-action="sec-remove" data-i="${i}" aria-label="Remove">✕</button>
          </div>
        </div>`,
      )
      .join("");
    return `<div class="card section sec-editor">
      <div class="sec-head"><div><h2>${edit.id ? "Edit section" : "New section"}</h2>
        <div class="hint">Rows show the entity as a switch, slider, choices, button or reading, by its kind.</div></div></div>
      <label class="field sec-title">Title<input class="inp" type="text" data-sec-title value="${esc(edit.title)}" placeholder="Ionizer" maxlength="60"></label>
      ${rows || `<div class="hint">No entities yet.</div>`}
      ${
        options
          ? `<select data-sec-add aria-label="Add an entity"><option value="">Add an entity…</option>${options}</select>`
          : `<div class="hint">Every entity of this device is in a section.</div>`
      }
      ${edit.error ? `<p class="bad">${esc(edit.error)}</p>` : ""}
      <div class="sec-actions">
        ${edit.id ? `<button class="btn text bad" data-action="sec-delete">Delete section</button>` : ""}
        <span class="grow"></span>
        <button class="btn text" data-action="sec-cancel">Cancel</button>
        <button class="btn primary" data-action="sec-save" ${edit.saving ? "disabled" : ""}>Save</button>
      </div>
    </div>`;
  }

  // the sections saved, the rest of the device's record (a mapping) kept as it is
  async _saveSections(sections) {
    const page = this._page;
    const current = await this._hass.callWS({ type: "room_climate/device_store/get", device_id: page.id });
    const result = await this._hass.callWS({
      type: "room_climate/device_store/save",
      device_id: page.id,
      record: { ...current, sections },
    });
    // the devices list follows; show it now
    this._page = { ...page, sections: result.sections };
    return result;
  }

  async _saveSectionEdit() {
    const edit = this._secEdit;
    if (!edit.title.trim()) {
      edit.error = "Give the section a title.";
      this._render();
      return;
    }
    const mine = { title: edit.title, rows: edit.rows, ...(edit.id ? { id: edit.id } : {}) };
    const others = this._page?.sections || [];
    const sections = edit.id ? others.map((s) => (s.id === edit.id ? mine : s)) : [...others, mine];
    edit.saving = true;
    edit.error = null;
    this._render();
    try {
      await this._saveSections(sections);
      this._secEdit = null;
    } catch (err) {
      edit.saving = false;
      edit.error = err.message || `${err}`;
    }
    this._render();
  }

  async _deleteSection() {
    const edit = this._secEdit;
    const ok = await this._confirm({
      title: "Delete section?",
      text: `${edit.title || "The section"} is deleted. Its entities stay as they are.`,
      action: "Delete",
    });
    if (!ok) return;
    try {
      await this._saveSections((this._page?.sections || []).filter((s) => s.id !== edit.id));
      this._secEdit = null;
    } catch (err) {
      edit.error = err.message || `${err}`;
    }
    this._render();
  }

  // a humidifier entity's current humidity, as a tile
  _humidityTile() {
    const hum = this._state("humidifier.humidifier");
    const value = Number(hum?.attributes?.current_humidity);
    if (!hum || !Number.isFinite(value)) return "";
    return stile("humidity", formatNumber(Math.round(value)), "%", "Humidity");
  }

  // a device one of our shipped profiles maps: which, and the way out; and
  // maybe the old record of a unit that runs ESPHome now
  _profileNotice() {
    const page = this._page;
    const edit = page?.id
      ? `<button class="btn text" data-action="navigate" data-path="${esc(
          `${this._devicesPath}/map/${encodeURIComponent(page.id)}`,
        )}">${page.source === "mapped" ? "Edit the mapping" : "Correct the mapping"}</button>`
      : "";
    if (page?.source === "mapped")
      return `<div class="notice">Mapped by hand: its entities are picked in Room Climate. ${edit}</div>`;
    if (!byProfile(page?.source)) return "";
    const twin = page.superseded_by ? this._data?.devices.find((d) => d.id === page.superseded_by) : null;
    const old = twin
      ? `<div class="notice warn">All its entities are unavailable: this may be the old record of <b>${esc(
          twin.title,
        )}</b>, from before it ran ESPHome. If so, delete it on its Home Assistant device page.
          <button class="btn text" data-action="navigate" data-path="/config/devices/device/${esc(page.id)}">Open it</button></div>`
      : "";
    return `${old}<div class="notice">Found by the <b>${esc(profileName(page.source))}</b> profile.
      ${edit}<button class="btn text" data-action="ignore-device">Don't map this device</button></div>`;
  }

  // leave a device to Home Assistant: the profile no longer maps it
  async _ignoreDevice() {
    const page = this._page;
    const ok = await this._confirm({
      title: "Stop showing this device?",
      text: `${page.title} no longer shows in Room Climate. Its entities stay as they are in Home Assistant.`,
      action: "Stop showing",
    });
    if (!ok) return;
    try {
      const current = await this._hass.callWS({ type: "room_climate/device_store/get", device_id: page.id });
      await this._hass.callWS({
        type: "room_climate/device_store/save",
        device_id: page.id,
        record: { ...current, ignored: true },
      });
      this._navigate(this._devicesPath);
    } catch (err) {
      this._toast(`${err.message || err}`);
    }
  }

  _alerts() {
    const alerts = [];
    const noun = this._humidifier() ? "humidifier" : "purifier";
    if (this._state("binary_sensor.cover_open")?.state === "on")
      alerts.push(`The cover is open: the ${noun} stays off until it is closed.`);
    const water = this._water(this._device(this._pageName));
    if (water === "Tank out") alerts.push("The water tank is out.");
    else if (water)
      alerts.push(
        this._pageFan()?.state === "off"
          ? "The water tank is empty and the humidifier is off: refill it, then turn it on again."
          : "The water tank is empty: refill it.",
      );
    if (this._state("binary_sensor.cleaning_due")?.state === "on")
      alerts.push("Time to clean the tank. Press Cleaning done below afterwards.");
    const error = this._state("text_sensor.error_message");
    if (this._usable(error) && !/^ok$/i.test(error.state)) alerts.push(`Error: ${error.state}`);
    if (this._state("binary_sensor.filter_low")?.state === "on")
      alerts.push("The filter is nearly used up: time for a new one.");
    return alerts.map((text) => `<div class="notice warn">${esc(text)}</div>`).join("");
  }

  _hero() {
    const fan = this._pageFan();
    const humid = this._humidifier();
    const levelSt = this._state("sensor.aqi");
    const level = this._usable(levelSt) ? aqiLevel(levelSt.state) : null;
    const tvocLevelSt = this._state("sensor.tvoc_level");
    const tvocLevel = this._usable(tvocLevelSt) ? aqiLevel(tvocLevelSt.state) : null;
    const indexSt = this._state("sensor.aqi_index");
    const indexLevel = this._usable(indexSt) ? aqiIndexLevel(indexSt.state) : null;
    const tiles = [
      this._tile("sensor.pm25", "PM2.5", "pm25"),
      this._tile("sensor.pm1_0", "PM1.0", "pm1"),
      this._tile("sensor.pm10", "PM10", "pm10"),
      // the 1-4 level on every model, as its word and dot; the Eleva also has its 0-500 index
      this._tile("sensor.aqi", "Air quality", "aqi", { level, word: true }),
      this._tile("sensor.aqi_index", "AQI index", "aqi", { level: indexLevel, word: true }),
      // the Vital Pet Pro's TVOC, 1-500 without a unit, with its 1-4 level
      this._tile("sensor.tvoc", "TVOC", "voc", { level: tvocLevel }),
      this._tile("sensor.current_cadr", "CADR now", "cadr"),
      this._tile("sensor.humidity", "Humidity", "humidity"),
      // a mapped humidifier without a humidity sensor: its humidifier entity's
      this._state("sensor.humidity") ? "" : this._humidityTile(),
      this._tile("sensor.temperature", "Temperature", "temperature"),
      this._tile("sensor.mist_level", "Mist now", "mist"),
    ].join("");
    // its status, then power, mode and the mode's options: one row as on its card
    let controls = "";
    const unit = fan || this._state("humidifier.humidifier");
    if (unit) {
      const usable = this._usable(unit);
      const on = unit.state === "on";
      const offline = !usable && unit.state !== "off";
      // beyond the row's mode and speed: "Running · target reached · off in 1 h"
      const timerLeft = timerLeftMinutes(this._state("text_sensor.timer_duration_remaining"));
      const doing = [];
      if (on) {
        if (this._state("binary_sensor.target_reached")?.state === "on") doing.push("target reached");
        if (this._state("switch.self_clean")?.state === "on") doing.push("self clean");
        if (timerLeft > 0) doing.push(`off in ${formatMinutes(timerLeft)}`);
      }
      const status = offline ? "Offline" : on ? "Running" : "Off";
      const water = offline ? "" : this._water(this._device(this._pageName));
      const statusSub = offline ? "Not connected to Home Assistant" : doing.join(" · ");
      const photo = this._device(this._pageName)?.photo_url;
      const row = this._devRow(this._page, (key) => this._state(key), {
        name: this._page?.title || "the device",
        offline,
      });
      controls = `<div class="hero-controls">${photo ? deviceTile(this._page.model, photo, "hero-photo") : ""}
        <div class="hero-rows">
          <div class="hero-status"><span class="hs-title">${esc(status)}</span>${
            water ? `<span class="chip warning">${water}</span>` : ""
          }${statusSub ? `<span class="hs-sub">${esc(statusSub)}</span>` : ""}</div>
          ${row}
        </div>
      </div>`;
    }
    const vent = this._slider("number.vent_angle", "Vent angle", "45° points up, 90° straight ahead");
    return `<div class="card hero">
      <div class="hero-main">
        ${controls}
        ${tiles ? `<div class="tiles">${tiles}</div>` : ""}
      </div>
      ${vent}
    </div>`;
  }

  _autoSection() {
    const mode = this._state("select.auto_mode");
    const roomSize = mode && /room|effic/i.test(mode.state);
    const highFan = this._state("text_sensor.auto_mode_room_size_high_fan");
    const highFanLeft = this._usable(highFan) && parseDuration(highFan.state) > 0;
    return this._section(
      "Automatic",
      [
        this._choices("select.auto_mode", "Auto mode", "How Auto picks the speed. Choosing one switches the fan to Auto"),
        // The preset number is only remembered on the ESP (sent when Room
        // Size is picked); the room size number sends it to the purifier now.
        // Set both, so a change applies at once and survives a mode change.
        roomSize
          ? this._state("number.auto_profile_room_size_input")
            ? this._slider("number.auto_profile_room_size_input", "Room size", "Auto runs for a room this size", {
                also: "number.efficiency_room_size",
              })
            : this._slider("number.efficiency_room_size", "Room size", "Auto runs for a room this size")
          : "",
        highFanLeft ? this._readout("text_sensor.auto_mode_room_size_high_fan", "High speed for another") : "",
        this._toggle("switch.dynamic_manual", "Dynamic manual", "In Manual, the speed goes up when the air gets bad"),
        this._toggle("switch.adaptive_start", "Adaptive start", "Stored on the purifier; VeSync runs it in its cloud"),
      ],
    );
  }

  // Vital 200S: the custom sleep mode runs quick clean, white noise, sleep and the
  // daytime mode, in this order. On
  // Default the purifier ignores these settings. Firmware 1.12 has selects for
  // the fan speeds; older firmware has the level numbers and a daytime fan mode.
  _sleepSection() {
    const profile = this._state("select.sleep_preference");
    if (!profile) return "";
    const dim = profile.state === "Default";
    const level = (v) => `Level ${formatNumber(v)}`;
    const SPEEDS = ["1", "2", "3", "4", "Minimum"]; // in the app's order
    // the new select, unless only the old control works (the firmware was set back)
    const isNew = (key, old) =>
      Boolean(this._state(key)) && (this._usable(this._state(key)) || !this._usable(this._state(old)));
    const stages = [
      ["Quick clean", [
        this._toggle("switch.quick_clean", "Quick clean", "Run fast for a while before sleep", { dim }),
        isNew("select.quick_clean_fan_speed", "number.quick_clean_fan_level")
          ? this._choices("select.quick_clean_fan_speed", "Fan speed", "", { dim, order: SPEEDS })
          : this._stepper("number.quick_clean_fan_level", "Fan speed", "", { dim, format: level }),
        this._duration("number.quick_clean_minutes", "Time", { dim, name: "Quick clean time" }),
      ]],
      ["White noise", [
        this._toggle("switch.white_noise", "White noise", "The sound of the fan, for a set time", { dim }),
        this._choices("select.white_noise_fan_speed", "Fan speed", "", { dim, order: SPEEDS }),
        this._duration("number.white_noise_minutes", "Time", { dim, name: "White noise time" }),
      ]],
      ["Sleep", [
        isNew("select.sleep_fan_speed", "number.sleep_fan_level")
          ? this._choices("select.sleep_fan_speed", "Fan speed", "", { dim, order: ["Auto", ...SPEEDS] })
          : this._stepper("number.sleep_fan_level", "Fan speed", "", { dim, format: (v) => (v >= 5 ? "Auto" : level(v)) }),
        this._duration("number.sleep_minutes", "Time", { dim, name: "Sleep time" }),
      ]],
      ["Daytime", [
        this._toggle("switch.daytime_enabled", "Stay on after sleep", "When this is off, the purifier shuts down after sleep", { dim }),
        ...(isNew("select.daytime_work_mode", "select.daytime_fan_mode")
          ? [this._choices("select.daytime_work_mode", "Mode", "", { dim, order: ["Auto", "1", "2", "3", "4", "Pet"] })]
          : [
              this._choices("select.daytime_fan_mode", "Mode", "", { dim }),
              this._stepper("number.daytime_fan_level", "Fan speed", "", { dim, format: level }),
            ]),
      ]],
    ].filter(([, rows]) => rows.some(Boolean));
    return this._section(
      "Sleep",
      [
        this._choices("select.sleep_preference", "Sleep mode", "Default uses only the lower fan speeds, to keep the room quiet", {
          // the app offers one custom mode; the second shows only while it is set
          only: ["Default", "Custom1", ...(profile.state === "Custom2" ? ["Custom2"] : [])],
          labels: { Custom1: "Custom", Custom2: "Custom 2" },
        }),
        dim ? `<div class="hint pad">Select Custom to change the steps below.</div>` : "",
        ...stages.flatMap(([title, rows], i) => [this._subhead(`${i + 1} · ${title}`), ...rows]),
      ],
    );
  }

  // Eleva 300X: the purifier lowers the fan one level during its quiet period
  _quietSection() {
    if (!this._state("switch.quiet_period") && !this._state("switch.dynamic_sleep")) return "";
    const trigger = this._state("select.quiet_trigger");
    const byTime = trigger?.state === "Timer";
    const active = this._state("binary_sensor.quiet_active")?.state === "on";
    const start = this._state("number.quiet_start");
    const end = this._state("number.quiet_end");
    const time = (st) =>
      st
        ? `<input type="time" step="1800" value="${esc(
            this._usable(st) ? hoursToTime(parseFloat(st.state)) : "",
          )}" data-number="${esc(st.entity_id)}" ${this._usable(st) ? "" : "disabled"}>`
        : "";
    return this._section(
      "Quiet period",
      [
        this._toggle(
          "switch.quiet_period",
          "Quiet period",
          active ? "Active now: the fan runs one level lower" : "Runs the fan one level lower",
        ),
        this._choices("select.quiet_trigger", "Starts", "", { labels: { Light: "When dark", Timer: "At set times" } }),
        byTime && (start || end)
          ? this._setting("From – to", "", `<div class="times">${time(start)}<span>–</span>${time(end)}</div>`)
          : "",
        this._toggle("switch.dynamic_sleep", "Dynamic sleep", "In Sleep, the speed goes up when the air gets bad"),
      ],
    );
  }

  _timerSection() {
    const timer = this._state("number.timer");
    if (!timer) return "";
    const left = timerLeftMinutes(this._state("text_sensor.timer_duration_remaining"));
    const total = parseDuration(this._state("text_sensor.timer_duration_initial")?.state) / 60;

    // the timer number counts minutes, or hours on the Superior 6000S
    const hours = timer.attributes.unit_of_measurement === "h";
    const max = (Number(timer.attributes.max) || (hours ? 12 : 1440)) * (hours ? 60 : 1);
    // "unknown" is a timer never set since the ESP started: the OasisMist 450S
    // and Classic 300S report it only then
    const fan = this._pageFan();
    const lv600s = this._page.model === "LV600S";
    const pending = lv600s && fan?.state === "off" && this._usable(timer) ? Number(timer.state) : 0;
    const queued = Number.isFinite(pending) && pending > 0;
    const running = left > 0 && !queued;
    const ready = this._usable(timer) || (timer.state === "unknown" && this._usable(fan));
    // these count down on the ESP, which clears a timer while the unit is off
    const needsOn = Boolean(this._page.options?.timer_needs_power) && fan?.state === "off";
    const usable = ready && !needsOn;
    const noun = this._humidifier() ? "humidifier" : "purifier";
    // whole minutes (hours) the timer number takes, up to its max
    const presets = (hours ? [60, 120, 240, 480, 720] : [...(lv600s ? [1] : []), 30, 60, 120, 240, 480, 720]).filter((m) => m <= max);
    const set = (minutes, text, cls) =>
      `<button class="${cls}" ${usable ? "" : "disabled"} ${this._svc("number", "set_value", timer.entity_id, {
        value: hours ? minutes / 60 : minutes,
      })}>${esc(text)}</button>`;
    const status = running
      ? `<div class="timer-run">
          <div class="big">${esc(formatMinutes(left))} <span class="muted">left${
            total ? ` of ${esc(formatMinutes(total))}` : ""
          }</span></div>
          ${total ? `<div class="bar"><span style="width:${Math.min(100, Math.round((left / total) * 100))}%"></span></div>` : ""}
        </div>`
      : queued ? `<div class="muted pad">${esc(formatMinutes(pending))} starts when switched on.</div>`
      : `<div class="muted pad">No timer running. ${
          needsOn ? `Turn the ${noun} on to set one.` : `Pick a time to turn the ${noun} off.`
        }</div>`;
    return this._section(
      "Timer",
      [
        status,
        `<div class="opts" role="group" aria-label="${running || queued ? "New timer" : "Turn off in"}">${presets
          .map((m) => set(m, formatMinutes(m), "opt"))
          .join("")}</div>`,
      ],
      "",
      running || queued ? set(0, "Cancel", "btn text") : "",
    );
  }

  _displaySection() {
    const dark = this._state("binary_sensor.dark_detected");
    const lightHint = `Dims the display in the dark${
      dark && this._usable(dark) ? ` (now: ${dark.state === "on" ? "dark" : "light"})` : ""
    }`;
    return this._section("Display & panel", [
      this._toggle("switch.display", "Display", "The panel's lights"),
      this._toggle("switch.light_detect", "Light detect", lightHint),
      this._choices("select.nightlight", "Night light", ""),
      this._toggle("switch.aqi_ring_dim", "Dim the AQI ring", ""),
      this._toggle("switch.mute", "Mute", "No beeps from the panel"),
      this._toggle("switch.child_lock", "Child lock", "The buttons on the purifier do nothing"),
    ]);
  }

  // Vital Pet Pro: the pre-filter self clean, 12 minutes at speed 1. Off pauses
  // it, and so does a change of the fan; on resumes a paused run while the time
  // it had left has not passed, later it starts over. Auto clean starts it, run
  // by the ESP: every day at the set time, or at that time once the filter has
  // been used by the set % since the last clean.
  _selfCleanSection() {
    const clean = this._state("switch.self_clean");
    if (!clean) return "";
    const running = clean.state === "on";
    const paused = !running && this._state("binary_sensor.self_clean_paused")?.state === "on";
    const left = this._number("sensor.self_clean_remaining");
    const hint = running
      ? "Cleaning the pre-filter at speed 1; off pauses it"
      : paused
        ? "Paused; on resumes it"
        : "Cleans the pre-filter for 12 minutes";
    const mode = this._state("select.auto_clean_mode");
    const when = this._state("datetime.auto_clean_time");
    const auto = this._usable(mode) ? mode.state : "Off";
    const autoHint = {
      Schedule: "Every day at the set time",
      Auto: "At the set time, once the filter has been used enough since the last clean",
    }[auto] || "Starts a clean by itself";
    const time = when
      ? `<input type="time" value="${esc(this._usable(when) ? String(when.state).slice(0, 5) : "")}" data-time="${esc(
          when.entity_id,
        )}" ${this._usable(when) ? "" : "disabled"}>`
      : "";
    return this._section("Self clean", [
      this._toggle("switch.self_clean", "Self clean", hint),
      (running || paused) && left > 0
        ? this._readout("sensor.self_clean_remaining", "Time left", {
            format: (v) => formatMinutes(Math.ceil(Number(v) / 60)),
          })
        : "",
      this._choices("select.auto_clean_mode", "Auto clean", autoHint, {
        labels: { Schedule: "Every day", Auto: "By filter use" },
      }),
      auto !== "Off" && when ? this._setting("At", "", time) : "",
      auto === "Auto"
        ? this._stepper("number.auto_clean_after", "Once used", "Of the filter, since the last clean", {
            format: (v) => `${formatNumber(v)} %`,
          })
        : "",
      auto === "Auto"
        ? this._readout("sensor.auto_clean_filter_used", "Used since the last clean", {
            format: (v) => `${formatNumber(Math.round(Number(v) * 10) / 10)} %`,
          })
        : "",
    ]);
  }

  // --- device page: humidifier sections ----------------------------------------
  // Power, mode and the mist level are the fan in the hero; the target, and
  // what the humidifier entity does not cover, below.

  // The mode that runs to the target (as for the humidifier entity): Auto on
  // the OasisMist 450S, Humidity on the LV600S and Superior 6000S, Auto or Sleep
  // on the Classic 300S and NeoClassic 650S. Named after it.
  _targetSection() {
    if (!this._state("number.humidity_target") && this._state("humidifier.humidifier")) return this._entityTarget();
    const fan = this._pageFan();
    const mode = fan?.attributes?.preset_mode;
    const classic = ["CLASSIC300S", "NEOCLASSIC650S"].includes(this._page.model);
    // the NeoClassic 650S refuses a target and an Auto preference while it is off
    const needsOn = this._page.model === "NEOCLASSIC650S" && fan?.state === "off";
    let targetMode = this._page.model === "OASISMIST450S" || classic ? "Auto" : "Humidity";
    if (classic && mode === "Sleep") targetMode = "Sleep";
    const autoOff = mode === "Auto" || (classic && mode === "Sleep");
    const autoOffOnly = classic ? "Only in Auto and Sleep" : "Only in Auto";
    return this._section(targetMode, [
      this._slider(
        "number.humidity_target",
        "Target humidity",
        needsOn
          ? "Turn the humidifier on to set it"
          : mode === targetMode
            ? `${targetMode} mists to this`
            : `Setting it switches a running unit to ${targetMode}`,
        { dim: needsOn, preset: fan ? { fan: fan.entity_id, mode: targetMode } : undefined },
      ),
      // the levoit component sends auto-off in Auto only (Classic 300S: and Sleep)
      this._toggle(
        "switch.auto_off",
        "Auto off",
        autoOff ? "Stop misting at the target, the humidifier stays on" : autoOffOnly,
        { dim: !autoOff },
      ),
      this._choices("select.auto_mode", "Auto preference", "How Auto picks the mist level", { dim: needsOn }),
      this._choices("select.humidity_subtype", "Humidity mode", ""),
      this._choices("select.auto_profile", "Auto profile", ""),
    ]);
  }

  // a humidifier entity's own target: − and + by its own range
  _entityTarget() {
    const hum = this._state("humidifier.humidifier");
    const a = hum.attributes;
    const value = Number(a.humidity);
    const known = Number.isFinite(value);
    const low = Number(a.min_humidity ?? 30);
    const high = Number(a.max_humidity ?? 80);
    const off = !this._usable(hum) || !known;
    const button = (delta, text) => {
      const next = Math.min(high, Math.max(low, value + delta));
      return `<button class="step" aria-label="${delta < 0 ? "Less" : "More"}" ${
        off || next === value ? "disabled" : ""
      } ${this._svc("humidifier", "set_humidity", hum.entity_id, { humidity: next })}>${text}</button>`;
    };
    return this._section("Target", [
      this._setting(
        "Target humidity",
        `${formatNumber(low)}–${formatNumber(high)} %`,
        `<div class="stepper">${button(-1, "−")}<span class="val">${known ? `${esc(formatNumber(value))} %` : "—"}</span>${button(
          1,
          "+",
        )}</div>`,
      ),
      this._toggle("switch.auto_off", "Auto off", "Stop misting at the target"),
    ]);
  }

  _mistSection() {
    return this._section("Mist", [
      this._stepper("number.mist_level", "Mist level", ""),
      this._stepper("number.warm_level", "Warm mist", "Heats the water for a warm mist", {
        format: (v) => (v ? `Level ${formatNumber(v)}` : "Off"),
      }),
    ]);
  }

  // Superior 6000S
  _drySection() {
    const word = (state) => (state === "on" ? "Drying" : "No");
    return this._section("Drying", [
      this._readout("binary_sensor.dry_active", "Now", { format: word }),
      this._choices("select.dry_level", "Dry level", ""),
      this._toggle("switch.auto_dry_power_off", "When switched off", "Dry automatically after power off"),
      this._toggle("switch.auto_dry_water_empty", "When the tank runs empty", "Dry automatically when the water runs out"),
    ]);
  }

  // on / off, brightness, color temperature and color, as far as the light
  // supports them; then the NeoClassic 650S's button steps and scenes
  _nightLightSection() {
    const st = this._state("light.nightlight");
    if (!st) return "";
    const a = st.attributes;
    const on = st.state === "on";
    const off = !this._usable(st);
    const modes = a.supported_color_modes || [];
    const colour = modes.some((m) => ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m));
    const dimmable = colour || modes.some((m) => m !== "onoff");
    const rgb = Array.isArray(a.rgb_color) ? a.rgb_color : null;
    const hex = rgb ? `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}` : "#ffffff";
    const pct = on && a.brightness != null ? Math.max(1, Math.round(a.brightness / 2.55)) : null;
    const rows = [
      this._setting(
        "Night light",
        "",
        `<button class="switch${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-label="Night light" ${
          off ? "disabled" : ""
        } ${this._svc("light", on ? "turn_off" : "turn_on", st.entity_id)}><span></span></button>`,
      ),
    ];
    if (dimmable)
      rows.push(
        this._setting(
          "Brightness",
          "",
          `<div class="slider"><input type="range" min="1" max="100" step="1" value="${esc(pct ?? 100)}" data-light="${esc(
            st.entity_id,
          )}" data-light-attr="brightness_pct" aria-label="Brightness" ${off ? "disabled" : ""}><span class="val">${
            pct === null ? "—" : `${pct} %`
          }</span></div>`,
          !on,
        ),
      );
    if (modes.includes("color_temp")) {
      const low = Number(a.min_color_temp_kelvin) || 2000;
      const high = Number(a.max_color_temp_kelvin) || 6500;
      const kelvin = on && a.color_temp_kelvin != null ? Math.round(a.color_temp_kelvin) : null;
      rows.push(
        this._setting(
          "Color temperature",
          "",
          `<div class="slider"><input type="range" min="${esc(low)}" max="${esc(high)}" step="50" value="${esc(
            kelvin ?? low,
          )}" data-light="${esc(st.entity_id)}" data-light-attr="color_temp_kelvin" aria-label="Color temperature" ${
            off ? "disabled" : ""
          }><span class="val">${kelvin === null ? "—" : `${esc(kelvin)} K`}</span></div>`,
          !on,
        ),
      );
    }
    if (colour) {
      // the colours the panel's light button cycles through (OasisMist 450S)
      const swatches = [
        [206, 112, 204],
        [50, 255, 3],
        [67, 135, 237],
      ]
        .map(
          (c) =>
            `<button class="swatch" style="background:rgb(${c.join(",")})" aria-label="Color ${c.join(" ")}" ${
              off ? "disabled" : ""
            } ${this._svc("light", "turn_on", st.entity_id, { rgb_color: c })}></button>`,
        )
        .join("");
      rows.push(
        this._setting(
          "Color",
          "",
          `<div class="colours">${swatches}<input type="color" value="${esc(hex)}" data-light="${esc(
            st.entity_id,
          )}" data-light-attr="rgb_color" aria-label="Pick a color" ${off ? "disabled" : ""}></div>`,
        ),
      );
    }
    rows.push(
      this._slider("number.nightlight_low", "Button, first step", "Brightness after the first press on the unit"),
      this._slider("number.nightlight_high", "Button, second step", "Brightness after the second press"),
      this._choices(
        "select.scene",
        "Scene",
        "Wake Up brightens the light, Sleep Aid dims it, Rhythm pulses it. The mist goes on as it is",
      ),
      this._slider("number.scene_minutes", "Scene length", "For the next scene. Afterwards, the light goes back to how it was"),
    );
    return this._section("Night light", rows);
  }

  _waterSection() {
    const word = (onText, offText) => (state) => (state === "on" ? onText : offText);
    const done = this._state("button.cleaning_done");
    const reminder = this._state("switch.cleaning_reminder");
    const off = Boolean(reminder) && reminder.state !== "on";
    return this._section("Water & cleaning", [
      this._readout("binary_sensor.tank_removed", "Tank", { format: word("Removed", "In place") }),
      this._readout("binary_sensor.water_tank_empty", "Water", {
        // out of water stays until the refill, see _water
        format: (state) => word("Empty", "OK")(this._water(this._device(this._pageName)) === "Tank empty" ? "on" : state),
      }),
      this._toggle(
        "switch.cleaning_reminder",
        "Cleaning reminder",
        "Due after the interval, if the tank had water when it last ran",
      ),
      this._stepper("number.cleaning_interval", "Every", "", {
        dim: off,
        format: (v) => `${formatNumber(v)} day${v === 1 ? "" : "s"}`,
      }),
      this._readout("binary_sensor.cleaning_due", "Cleaning", { format: word("Due", "Not due") }),
      this._readout("sensor.clean_progress", "Cleaning progress"),
      done
        ? this._setting(
            "Tank cleaned?",
            "Starts the interval again",
            `<button class="btn" ${this._usable(done) || done.state === "unknown" ? "" : "disabled"} ${this._svc(
              "button",
              "press",
              done.entity_id,
              {},
            )}>Cleaning done</button>`,
          )
        : "",
    ]);
  }

  _filterSection() {
    const life = this._number("sensor.filter_life_left");
    const reset = this._state("button.reset_filter_stats");
    const bar =
      life === null
        ? ""
        : `<div class="filter-big${life < 5 ? " bad" : life < 20 ? " low" : ""}">
            <div class="big">${esc(formatNumber(Math.round(life)))}<span class="muted"> % left</span></div>
            <div class="bar"><span style="width:${Math.max(0, Math.min(100, life))}%"></span></div>
          </div>`;
    return this._section(
      "Filter",
      [
        bar,
        this._stepper("number.filter_lifetime_months", "Filter lasts", "Used to work out the %", {
          format: (v) => `${formatNumber(v)} month${v === 1 ? "" : "s"}`,
        }),
        reset
          ? this._setting(
              "New filter fitted?",
              "Starts the filter life at 100 % again",
              `<button class="btn" ${this._usable(reset) || reset.state === "unknown" ? "" : "disabled"} ${this._svc(
                "button",
                "press",
                reset.entity_id,
                {},
                {
                  title: "Reset filter life?",
                  text: "The filter life starts at 100 % again. Do this after you fit a new filter.",
                  action: "Reset",
                },
              )}>Reset</button>`,
            )
          : "",
      ],
      "Worked out on the ESP from the air moved, not measured",
    );
  }

  // --- device page: firmware ---------------------------------------------------
  // The device's update entity (status and action), or its status and action
  // roles; Room Climate never installs itself: update.install or the button,
  // so the integration that offers the update does the work.

  _firmwareSectionShown() {
    const page = this._page;
    return Boolean(page?.update || page?.controls?.["binary_sensor.update_available"] || page?.source === "levoit_esphome");
  }

  _firmwareSection() {
    const page = this._page;
    if (!this._firmwareSectionShown()) return "";
    const ours = page.source === "levoit_esphome";
    // ours: builds, channels and component versions are Levoit ESPHome's
    const levoit = ours
      ? `<button class="btn text" data-action="navigate" data-path="/levoit-esphome/config">Updates &amp; config</button>`
      : "";
    const app = PROFILE_APPS[page.source] || "the maker's app";
    const update = page.update ? this._hass?.states?.[page.update] : null;
    if (page.update) return this._updateEntitySection(update, app, levoit);
    if (ours)
      // a Levoit ESPHome device without Levoit ESPHome's update entity
      return this._section(
        "Firmware",
        [
          this._setting(
            "Updates",
            "Levoit ESPHome builds and installs this firmware. Install it, or update it to 0.14 or later, to see updates here.",
            "",
          ),
        ],
        "",
      );
    // status and action roles
    const due = this._state("binary_sensor.update_available");
    const install = this._state("button.firmware_install");
    const status = !this._usable(due) ? "—" : due.state === "on" ? "Update available" : "Up to date";
    return this._section(
      "Firmware",
      [
        this._setting("Status", "", `<span class="readout${due?.state === "on" ? " warn" : ""}">${esc(status)}</span>`),
        this._readout("sensor.firmware_version", "Installed"),
        this._readout("sensor.firmware_latest", "Latest"),
        due?.state === "on"
          ? install
            ? this._setting(
                "Install the update",
                "The device's integration installs it",
                `<button class="btn" ${this._usable(install) || install.state === "unknown" ? "" : "disabled"} ${this._svc(
                  "button",
                  "press",
                  install.entity_id,
                  {},
                  `Install the firmware update on ${page.title}?`,
                )}>Install</button>`,
              )
            : this._setting("Install the update", `Install it in ${app}`, "")
          : "",
      ],
      "",
    );
  }

  _updateEntitySection(update, app, action) {
    const page = this._page;
    if (!this._usable(update))
      return this._section("Firmware", [this._setting("Status", "", `<span class="readout">—</span>`)], "", action);
    const a = update.attributes || {};
    const due = update.state === "on";
    const busy = a.in_progress === true;
    const canInstall = (Number(a.supported_features) & UPDATE_INSTALL) !== 0;
    const status = busy
      ? `Installing${a.update_percentage != null ? ` · ${formatNumber(Math.round(a.update_percentage))} %` : "…"}`
      : due
        ? "Update available"
        : "Up to date";
    const notes = a.release_url
      ? `<a class="btn text" href="${esc(a.release_url)}" target="_blank" rel="noopener noreferrer">Release notes</a>`
      : "";
    return this._section(
      "Firmware",
      [
        this._setting("Status", "", `<span class="readout${due ? " warn" : ""}">${esc(status)}</span>`),
        a.installed_version != null
          ? this._setting("Installed", "", `<span class="readout">${esc(String(a.installed_version))}</span>`)
          : "",
        // the release notes beside the latest version, the summary below it
        due && a.latest_version != null
          ? this._setting(
              "Latest",
              a.release_summary || "",
              `${notes}<span class="readout">${esc(String(a.latest_version))}</span>`,
            )
          : "",
        due && !busy
          ? canInstall
            ? this._setting(
                "Install the update",
                page.source === "levoit_esphome" ? "Levoit ESPHome builds it and installs it over the air" : "",
                `<button class="btn" ${this._svc(
                  "update",
                  "install",
                  update.entity_id,
                  {},
                  {
                    title: "Install firmware?",
                    text: `${page.title} gets firmware ${a.latest_version ?? ""}. It restarts during the update.`,
                    action: "Install",
                    danger: false,
                  },
                )}>Install</button>`,
              )
            : this._setting("Install the update", `Install it in ${app}`, "")
          : "",
      ],
      "",
      action,
    );
  }

  // --- device page: history chart ----------------------------------------------

  // whose history is shown: the device page's or the room page's
  _historyKey() {
    if (this._view === "roomdetail") return this._detailId ? `room:${this._detailId}` : null;
    return this._pageName ? `device:${this._pageName}` : null;
  }

  // the air quality sensors this device has, one chart each (and the level band)
  _historySeries() {
    if (this._view === "roomdetail") {
      const r = this._detailRoom();
      const entities = r?.entities || {};
      const air = ROOM_AIR_SERIES.filter((s) => entities[s.key]);
      // the VOC index on the left without a PM value there; the right axis is
      // the CO2's, and the CADR's without it (with it, the CADR has a scale of
      // its own, its values in the legend and the hover)
      const pmLeft = air.some((s) => s.axis === "left");
      const series = air.map((s) => ({
        ...s,
        ...(s.axis === "voc" && !pmLeft ? { axis: "left" } : {}),
        ...(s.key === "cadr" && entities.co2 ? { axis: "cadr", dashed: true } : {}),
        group: "air",
        entity: entities[s.key],
      }));
      // the band is the room's AQI from its source (Room AQI from): the
      // calculated AQI or the AQI index; else the air quality (0-3). Never
      // the level the purifiers ran at.
      if (entities.air_quality)
        series.push({
          key: "band",
          title: "Room AQI",
          band: true,
          entity: entities.air_quality,
          quality: true,
          scale: this._aqiSourceOf(r) === "index" ? "index" : "epa",
          group: "air",
        });
      series.push(
        ...ROOM_CLIMATE_SERIES.filter((s) => entities[s.key]).map((s) => ({ ...s, group: "climate", entity: entities[s.key] })),
      );
      // the target as it is now: a target has no history of its own
      if (entities.humidity && (r.humidifiers || []).length && this._humMode(r) === "auto")
        series.push({ key: "target", title: "Target", color: "hum", axis: "right", group: "climate", constant: r.hum_target, unit: "%" });
      // the main thermostat: its target with the temperature, and a strip of
      // whether it heated, from its own history (its attributes have no statistics)
      const climate = this._thermoInfo(r?.thermostat)?.climate;
      if (climate && entities.temperature)
        series.push(
          { key: "heat_target", title: "Heating target", color: "temp", axis: "left", dashed: true, range: TEMP_CHART_C, group: "climate",
            entity: climate, attr: "temperature", data: `${climate}|temperature` },
          { key: "heat_action", title: "Heating", band: true, heat: true, group: "climate", strip: "heat",
            entity: climate, attr: "hvac_action", data: `${climate}|hvac_action` },
        );
      // the windows, doors and presence, each a strip of its own below
      for (const b of ROOM_STRIPS)
        if (entities[b.key])
          series.push({ key: b.key, title: b.title, band: true, binary: b.key, strip: b.key, words: b.words, group: "climate",
            entity: entities[b.key], attr: "state", data: `${entities[b.key]}|state` });
      return series;
    }
    const controls = this._page?.controls || {};
    if (this._page?.kind === "thermostat")
      return THERMO_HISTORY_SERIES.filter((s) => controls[s.key]).map((s) => ({ ...s, entity: controls[s.key] }));
    const series = HISTORY_SERIES.filter((s) => controls[s.key]).map((s) => ({ ...s, entity: controls[s.key] }));
    const level = controls["sensor.aqi"];
    const index = controls["sensor.aqi_index"];
    if (level || index)
      series.push({ key: "band", title: "AQI", band: true, entity: level || index, fromIndex: !level, index: index || null });
    return series;
  }

  // the band's level of a reading: the room's air quality (0-3; a 4 from
  // before 0.5 is unhealthy), a purifier's 1-4 level or its 0-500 index's (0-3)
  _bandLevel(s, value) {
    if (s.heat) return HEAT_BANDS.includes(value) ? value : null;
    if (s.binary) return value === "on" || value === "off" ? value : null;
    if (s.quality) {
      const q = Math.round(Number(value));
      if (!Number.isFinite(q) || q < 0 || q > 4) return null;
      return Math.min(q, 3);
    }
    return s.fromIndex ? aqiIndexLevel(value) : aqiLevel(value);
  }

  // a band level's word: the air quality's, the calculated AQI's or the index's
  _bandWord(s, level) {
    if (level == null) return "";
    if (s.heat) return hvacAction(level);
    if (s.binary) return s.words[level === "on" ? 1 : 0];
    if (s.scale === "epa") return AQI_SCALES.calculated.words[level] || "";
    if (s.quality && s.scale !== "index") return airWord(level);
    return indexWord(level);
  }

  // the ones switched on in the legend
  _shownSeries() {
    return this._historySeries().filter((s) => !this._histHidden.has(s.key));
  }

  // a legend chip: switches its chart on and off, and shows the reading now
  _legendChip(s) {
    const st = this._hass?.states?.[s.entity];
    const ok = this._usable(st);
    let now = "—";
    if (s.constant != null) now = `${formatNumber(s.constant)} ${s.unit || ""}`.trim();
    else if (ok && s.attr) {
      const v = s.attr === "state" ? st.state : st.attributes[s.attr];
      now = s.band ? this._bandWord(s, this._bandLevel(s, v)) || "—" : v == null ? "—" : this._degrees(v);
    } else if (ok && s.band) {
      // its word, never a number
      now = this._bandWord(s, this._bandLevel(s, st.state)) || "—";
    } else if (ok) {
      const unit = st.attributes.unit_of_measurement || "";
      now = `${formatNumber(Math.round(parseFloat(st.state)))}${unit ? ` ${unit}` : ""}`;
    }
    const shown = !this._histHidden.has(s.key);
    const swatch = `<span class="${swatchClass(s)}"></span>`;
    return `<button class="lg${shown ? "" : " off"}" data-action="toggle-series" data-key="${esc(s.key)}" aria-pressed="${shown}" title="${
      shown ? "Hide" : "Show"
    } ${esc(s.title)}">${swatch}<span>${esc(s.title)}</span><b>${esc(now)}</b></button>`;
  }

  async _loadHistory() {
    const series = this._historySeries();
    if (!series.length || !this._hass) return;
    const name = this._historyKey();
    const rangeKey = this._historyRange;
    const range = HISTORY_RANGES[rangeKey];
    const end = Date.now();
    const start = end - range.ms;
    this._historyLoading = true;
    try {
      const statIds = [...new Set(series.filter((s) => !s.attr).flatMap((s) => [s.entity, s.index].filter(Boolean)))];
      const attrs = series.filter((s) => s.attr);
      const [result, states] = await Promise.all([
        this._hass.callWS({
          type: "recorder/statistics_during_period",
          start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(),
          statistic_ids: statIds,
          period: range.period,
          types: ["mean"],
        }),
        attrs.length
          ? this._hass.callWS({
              type: "history/history_during_period",
              start_time: new Date(start).toISOString(),
              end_time: new Date(end).toISOString(),
              entity_ids: [...new Set(attrs.map((s) => s.entity))],
              minimal_response: false,
              no_attributes: false,
              significant_changes_only: false,
            })
          : null,
      ]);
      if (name !== this._historyKey() || rangeKey !== this._historyRange) return;
      const data = {};
      for (const id of statIds)
        data[id] = (result?.[id] || [])
          .map((p) => [typeof p.start === "number" ? p.start : Date.parse(p.start), p.mean])
          .filter(([t, v]) => Number.isFinite(t) && v !== null && v !== undefined);
      for (const s of attrs)
        data[s.data] =
          s.attr === "state"
            ? binaryHistory(states?.[s.entity], start, end, range.step)
            : attrHistory(states?.[s.entity], s.attr, start, end, range.step);
      this._history = { name, range: rangeKey, start, end, at: Date.now(), data };
      this._historyError = null;
    } catch (err) {
      if (name === this._historyKey()) this._historyError = err?.message || String(err);
    } finally {
      this._historyLoading = false;
      this._render();
    }
  }

  _historyCard() {
    const series = this._historySeries();
    if (!series.length) return "";
    const h = this._history;
    const ranges = Object.entries(HISTORY_RANGES)
      .map(
        ([key, r]) =>
          `<button class="seg${key === this._historyRange ? " on" : ""}" data-action="history-range" data-range="${key}">${esc(
            r.label,
          )}</button>`,
      )
      .join("");
    const shown = this._shownSeries();
    let body;
    if (this._historyError && !h)
      body = `<div class="muted pad">History not available: ${esc(this._historyError)}</div>`;
    else if (!h) body = `<div class="muted pad"><span class="spinner"></span> Loading…</div>`;
    else if (series.some((s) => s.group)) body = this._historyGroups(series, shown, h);
    else if (!shown.length) body = `<div class="muted pad">Pick a reading above to see its history.</div>`;
    else {
      const stale = this._historyLoading || h.range !== this._historyRange;
      const band = shown.find((s) => s.band);
      body = `<div class="hist${stale ? " stale" : ""}" tabindex="0" aria-label="Air quality history, ${esc(
        HISTORY_RANGES[h.range].label,
      )}; arrow keys move through the readings">
        ${this._plot(shown.filter((s) => !s.band), h)}
        ${band ? `<div class="hist-row band-row"><div></div>${this._bandStrip(band, h)}<div></div></div>` : ""}
        ${this._timeAxis(h)}
        <div class="hist-tip" hidden></div>
      </div>`;
    }
    const grouped = series.some((s) => s.group);
    if (grouped && !h) {
      // the legends while it loads
      const status = body;
      body = `${this._historyGroups(series, shown, null)}${status}`;
    }
    return `<div class="card history">
      <div class="hist-head">
        <h2>History</h2>
        ${grouped ? "" : `<div class="legend">${series.map((s) => this._legendChip(s)).join("")}</div>`}
        <div class="segs" role="group" aria-label="Range">${ranges}</div>
      </div>
      ${body}
    </div>`;
  }

  // the room page's charts, each with its legend: the air quality, and the
  // temperature and humidity (without the history yet: the legends only)
  _historyGroups(series, shown, h) {
    const sections = HISTORY_GROUPS.filter(([g]) => series.some((s) => s.group === g))
      .map(([g, title]) => {
        const on = shown.filter((s) => s.group === g);
        const bands = on.filter((s) => s.band);
        const lines = on.filter((s) => !s.band);
        let chart = "";
        if (h)
          chart = on.length
            ? `${lines.length ? this._plot(lines, h) : ""}${bands.map((s) => this._bandRow(s, h)).join("")}${this._timeAxis(h)}`
            : `<div class="hist-empty muted">Pick a reading to see its history.</div>`;
        return `<div class="hist-sec" data-group="${g}">
          <div class="hist-sub"><h3>${esc(title)}</h3><div class="legend">${series
            .filter((s) => s.group === g)
            .map((s) => this._legendChip(s))
            .join("")}</div></div>
          ${chart}
        </div>`;
      })
      .join("");
    if (!h) return `<div class="hist-groups">${sections}</div>`;
    const stale = this._historyLoading || h.range !== this._historyRange;
    return `<div class="hist hist-groups${stale ? " stale" : ""}" tabindex="0" aria-label="${esc(
      `History, ${HISTORY_RANGES[h.range].label}`,
    )}; arrow keys move through the readings">${sections}<div class="hist-tip" hidden></div></div>`;
  }

  // a strip below a chart; the temperature's (heating, windows, doors,
  // presence) with a sign of which one it is in the axis column
  _bandRow(s, h) {
    const sign = s.strip
      ? `<span class="strip-sign s-${s.strip}" title="${esc(s.title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${
          STRIP_ICONS[s.strip]
        }"></path></svg></span>`
      : "";
    return `<div class="hist-row band-row"><div class="strip-y">${sign}</div>${this._bandStrip(s, h)}<div></div></div>`;
  }

  // the air quality over time: a strip coloured by it (words in the tooltip)
  _bandStrip(s, h) {
    const points = h.data[s.data || s.entity] || [];
    // one block per run of the same level (adjoining pieces would show seams);
    // a gap of more than two periods (offline) ends a run
    const step = HISTORY_RANGES[h.range].step;
    const runs = [];
    for (const [t, v] of points) {
      const lvl = this._bandLevel(s, v);
      if (lvl == null) continue;
      const run = runs[runs.length - 1];
      if (run && run.lvl === lvl && t - run.end <= step * 2.5) run.end = t + step;
      else runs.push({ lvl, start: t, end: t + step });
    }
    const rects = runs
      .map(({ lvl, start, end }) => {
        const x = this._x(start, h);
        const w = Math.max(0.5, this._x(Math.min(end, h.end), h) - x);
        const cls = s.heat ? `h-${lvl}` : s.binary ? `b-${s.binary}-${lvl}` : s.scale === "epa" ? `e${lvl}` : `q${s.scale === "index" || !s.quality ? indexQ(lvl) : lvl}`;
        return `<rect class="${cls}" x="${x.toFixed(1)}" y="0" width="${w.toFixed(2)}" height="10"></rect>`;
      })
      .join("");
    return `<svg class="hist-band" viewBox="0 0 ${CHART.width} 10" preserveAspectRatio="none" role="img" aria-label="${esc(
      `${s.title}, ${HISTORY_RANGES[h.range].label}`,
    )}">${rects}<line class="xhair" y1="0" y2="10" x1="0" x2="0" visibility="hidden"></line></svg>`;
  }

  _x(t, h) {
    return ((t - h.start) / (h.end - h.start)) * CHART.width;
  }

  // PM2.5 (area, left axis) and CADR (dashed line, right axis) in one chart
  _plot(series, h) {
    const { width, height, top, bottom } = CHART;
    const y = ([lo, hi]) => (v) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
    // a gap of more than two periods (device offline) breaks a line
    const gap = HISTORY_RANGES[h.range].step * 2.5;
    const runsOf = (points) => {
      const runs = [];
      for (const pt of points) {
        const run = runs[runs.length - 1];
        if (run && pt[0] - run[run.length - 1][0] <= gap) run.push(pt);
        else runs.push([pt]);
      }
      return runs;
    };
    const axes = { left: "", right: "" };
    const paths = [];
    let any = false;
    // series on one axis share its scale (a room's PM1, PM2.5 and PM10): from 0,
    // or around the readings for a series with a span (the temperature)
    const seen = {};
    for (const s of series) {
      const values = [...(h.data[s.data || s.entity] || []).map(([, v]) => v), ...(s.constant != null ? [s.constant] : [])];
      if (!values.length) continue;
      const a = (seen[s.axis] ||= { min: Infinity, max: -Infinity, span: 0 });
      a.min = Math.min(a.min, ...values);
      a.max = Math.max(a.max, ...values);
      a.span = Math.max(a.span, s.span || 0);
      if (s.range) a.range = s.range;
    }
    const scales = {};
    // a fixed range: the temperature's in °C (59 to 86 in °F)
    const fahrenheit = this._hass?.config?.unit_system?.temperature === "°F";
    for (const [axis, a] of Object.entries(seen)) {
      if (a.range) {
        const [lo, hi] = fahrenheit && a.range === TEMP_CHART_C ? a.range.map((c) => (c * 9) / 5 + 32) : a.range;
        scales[axis] = [Math.min(lo, Math.floor(a.min)), Math.max(hi, Math.ceil(a.max))];
        continue;
      }
      if (!a.span) {
        scales[axis] = [0, niceMax(a.max)];
        continue;
      }
      const pad = Math.max(0, a.span - (a.max - a.min)) / 2;
      const lo = Math.floor(a.min - pad);
      scales[axis] = [lo, Math.max(lo + 1, Math.ceil(a.max + pad))];
    }
    for (const s of series) {
      const points = h.data[s.data || s.entity] || [];
      const scale = scales[s.axis];
      if (!scale) continue;
      const yOf = y(scale);
      const base = yOf(scale[0]);
      const dashed = s.dashed ?? s.axis === "right";
      if (s.constant != null) {
        paths.push(
          `<path class="line dashed c-${s.color}" d="M0,${yOf(s.constant).toFixed(1)}H${width}"></path>`,
        );
        continue;
      }
      if (!points.length) continue;
      any = true;
      const line = (run) =>
        run.map(([t, v], i) => `${i ? "L" : "M"}${this._x(t, h).toFixed(1)},${yOf(v).toFixed(1)}`).join("");
      const runs = runsOf(points);
      if (s.area)
        paths.push(
          ...runs.map(
            (run) =>
              `<path class="area c-${s.color}" d="${line(run)}L${this._x(run[run.length - 1][0], h).toFixed(1)},${base}L${this._x(run[0][0], h).toFixed(1)},${base}Z"></path>`,
          ),
        );
      // a lone reading (between gaps) is a dot: a zero-length line with round caps
      paths.push(
        ...runs.map((run) =>
          run.length > 1
            ? `<path class="line c-${s.color}${dashed ? " dashed" : ""}" d="${line(run)}"></path>`
            : `<path class="line dot c-${s.color}" d="${line(run)}h0.01"></path>`,
        ),
      );
      if (!(s.axis in axes)) continue;
      axes[s.axis] = [scale[1], (scale[0] + scale[1]) / 2, scale[0]]
        .map(
          (v) =>
            `<span class="ytick c-${s.color}" style="top:${((yOf(v) / height) * 100).toFixed(1)}%">${esc(formatNumber(v))}</span>`,
        )
        .join("");
    }
    if (!any) return `<div class="hist-empty muted">No history yet</div>`;
    const grid = [top, (top + height - bottom) / 2, height - bottom]
      .map((v) => `<line class="grid" x1="0" x2="${width}" y1="${v}" y2="${v}"></line>`)
      .join("");
    const label = series.map((s) => `${s.title}${s.axis === "right" ? " (right axis)" : ""}`).join(" and ");
    // the areas underneath, then PM2.5: they must not cover the other lines
    const order = (path) => (path.startsWith('<path class="area') ? 0 : path.includes("c-pm") ? 1 : 2);
    paths.sort((a, b) => order(a) - order(b));
    // the value under the crosshair: a dot on each line (placed on hover)
    const dots = series
      .filter((s) => s.constant == null && scales[s.axis] && (h.data[s.data || s.entity] || []).length)
      .map(
        (s) =>
          `<span class="hdot" data-key="${esc(s.key)}" data-lo="${scales[s.axis][0]}" data-hi="${scales[s.axis][1]}" style="--c: var(--lv-${esc(
            s.color,
          )})" hidden></span>`,
      )
      .join("");
    return `<div class="hist-row"><div class="hist-y left" aria-hidden="true">${axes.left}</div>
      <div class="hist-pw"><svg class="hist-plot" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${esc(
        `${label}, ${HISTORY_RANGES[h.range].label}`,
      )}">
        ${grid}
        ${paths.join("")}
        <line class="xhair" y1="0" y2="${height}" x1="0" x2="0" visibility="hidden"></line>
      </svg><div class="hdots" aria-hidden="true">${dots}</div></div><div class="hist-y right" aria-hidden="true">${axes.right}</div></div>`;
  }

  // shared time axis under the charts: every few hours, every day at midnight,
  // or every Monday for 30 days
  _timeAxis(h) {
    const lang = this._hass?.locale?.language;
    const { tick } = HISTORY_RANGES[h.range];
    const ticks = [];
    const at = new Date(h.start);
    if (tick < DAY_MS) {
      const hours = tick / HOUR_MS;
      at.setMinutes(0, 0, 0);
      at.setHours(Math.ceil((at.getHours() + 1) / hours) * hours);
      for (let t = at.getTime(); t <= h.end; t += tick)
        ticks.push([t, new Date(t).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })]);
    } else {
      const days = tick / DAY_MS;
      at.setHours(24, 0, 0, 0);
      if (days === 7) at.setDate(at.getDate() + ((8 - at.getDay()) % 7));
      // by the calendar, so a tick stays at midnight across a clock change
      for (; at.getTime() <= h.end; at.setDate(at.getDate() + days))
        ticks.push([
          at.getTime(),
          days === 1
            ? at.toLocaleDateString(lang, { weekday: "short" })
            : at.toLocaleDateString(lang, { day: "numeric", month: "short" }),
        ]);
    }
    return `<div class="hist-row"><div></div><div class="hist-axis" aria-hidden="true">${ticks
      .map(
        ([t, text]) =>
          `<span class="xtick" style="left:${((this._x(t, h) / CHART.width) * 100).toFixed(2)}%">${esc(text)}</span>`,
      )
      .join("")}</div><div></div></div>`;
  }

  // the crosshair and tooltip are drawn into the rendered chart, not re-rendered
  _bindHistory() {
    const hist = this.shadowRoot?.querySelector?.(".hist");
    if (!hist || !this._history) return;
    const timeAt = (clientX) => {
      const rect = hist.querySelector(".hist-plot")?.getBoundingClientRect();
      if (!rect || !rect.width) return null;
      const h = this._history;
      return h.start + ((clientX - rect.left) / rect.width) * (h.end - h.start);
    };
    hist.addEventListener("pointermove", (ev) => {
      // the room's page: the chart under the pointer, its readings only
      this._hoverGroup = ev.target?.closest?.(".hist-sec")?.dataset.group || null;
      this._showHover(timeAt(ev.clientX));
    });
    hist.addEventListener("pointerleave", () => this._showHover(null));
    hist.addEventListener("blur", () => this._showHover(null));
    hist.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      ev.preventDefault();
      const h = this._history;
      const step = HISTORY_RANGES[h.range].step * (ev.key === "ArrowLeft" ? -1 : 1);
      this._showHover(Math.min(h.end, Math.max(h.start, (this._hoverT ?? h.end) + step)));
    });
    if (this._hoverT !== null) this._showHover(this._hoverT);
  }

  _showHover(t) {
    const hist = this.shadowRoot?.querySelector?.(".hist");
    const h = this._history;
    if (!hist || !h) return;
    const tip = hist.querySelector(".hist-tip");
    // the room's page has a chart per group: the hovered one alone (the
    // keyboard, without a pointer, steps through all of them)
    const sec = this._hoverGroup ? hist.querySelector(`.hist-sec[data-group="${this._hoverGroup}"]`) : null;
    const scope = sec || hist;
    hist.querySelectorAll(".xhair").forEach((line) => line.setAttribute("visibility", "hidden"));
    hist.querySelectorAll(".hdot").forEach((dot) => (dot.hidden = true));
    const hairs = scope.querySelectorAll(".xhair");
    if (t === null || t < h.start || t > h.end) {
      this._hoverT = null;
      tip.hidden = true;
      return;
    }
    // snap to the nearest reading of any series
    let snapped = null;
    for (const points of Object.values(h.data))
      for (const [pt] of points) if (snapped === null || Math.abs(pt - t) < Math.abs(snapped - t)) snapped = pt;
    if (snapped === null) return;
    this._hoverT = snapped;
    const x = this._x(snapped, h);
    hairs.forEach((line) => {
      line.setAttribute("x1", x);
      line.setAttribute("x2", x);
      line.setAttribute("visibility", "visible");
    });
    // values lead, names follow; text via textContent
    const lang = this._hass?.locale?.language;
    const when = new Date(snapped);
    tip.textContent = "";
    const time = document.createElement("div");
    time.className = "tip-time";
    const span = HISTORY_RANGES[h.range].ms;
    time.textContent =
      span <= DAY_MS
        ? when.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })
        : span <= 7 * DAY_MS
          ? when.toLocaleString(lang, { weekday: "short", hour: "2-digit", minute: "2-digit" })
          : when.toLocaleString(lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    tip.appendChild(time);
    const tolerance = HISTORY_RANGES[h.range].step / 2;
    const { height, top, bottom } = CHART;
    for (const s of this._shownSeries().filter((x) => !sec || x.group === this._hoverGroup)) {
      const hit = (h.data[s.data || s.entity] || []).find(([pt]) => Math.abs(pt - snapped) <= tolerance);
      // its dot on the line, at the value
      const dot = scope.querySelector(`.hdot[data-key="${s.key}"]`);
      if (dot && hit) {
        const lo = Number(dot.dataset.lo);
        const hi = Number(dot.dataset.hi);
        const y = top + (1 - (hit[1] - lo) / (hi - lo)) * (height - top - bottom);
        dot.style.left = `${((x / CHART.width) * 100).toFixed(2)}%`;
        dot.style.top = `${((y / height) * 100).toFixed(2)}%`;
        dot.hidden = false;
      }
      const unit = s.attr
        ? this._hass?.config?.unit_system?.temperature || "°C"
        : this._hass?.states?.[s.entity]?.attributes?.unit_of_measurement || "";
      const row = document.createElement("div");
      row.className = "tip-row";
      const value = document.createElement("strong");
      if (s.constant != null) value.textContent = `${formatNumber(s.constant)} ${s.unit || ""}`.trim();
      else if (s.band) {
        value.textContent = hit ? this._bandWord(s, this._bandLevel(s, hit[1])) || "—" : "—";
      } else value.textContent = hit ? `${formatNumber(Math.round(hit[1] * 10) / 10)}${unit ? ` ${unit}` : ""}` : "—";
      const label = document.createElement("span");
      label.className = "tip-name";
      const sw = document.createElement("i");
      sw.className = swatchClass(s);
      label.append(sw, document.createTextNode(s.title));
      row.append(value, label);
      tip.appendChild(row);
    }
    tip.hidden = false;
    // beside the hovered chart
    tip.style.top = sec ? `${sec.offsetTop + 28}px` : "";
    // keep the tooltip inside the chart: left of the crosshair past the middle.
    // Positioned in the plot column (an axis of 40px and a gap of 8px each side).
    const share = x / CHART.width;
    tip.style.left = share > 0.5 ? "" : `calc(48px + (100% - 96px) * ${share.toFixed(4)} + 12px)`;
    tip.style.right = share > 0.5 ? `calc(48px + (100% - 96px) * ${(1 - share).toFixed(4)} + 12px)` : "";
  }

  _infoSection() {
    const rows = [
      this._readout("text_sensor.model", "Model"),
      this._readout("text_sensor.esp_version", "Component"),
      this._readout("text_sensor.mcu_version", "MCU firmware"),
      // a version and nothing to update with: no firmware section, a row here
      this._firmwareSectionShown() ? "" : this._readout("sensor.firmware_version", "Firmware"),
      this._readout("text_sensor.error_message", "Status"),
      this._readout("sensor.ambient_light", "Ambient light"),
    ].filter(Boolean);
    if (!rows.length) return "";
    // open state kept here: the page re-renders on every state change
    return `<details class="card section info" ${this._infoOpen ? "open" : ""}>
      <summary class="sec-head" data-action="toggle-info" aria-expanded="${Boolean(this._infoOpen)}">
        <h2>Info</h2>${icon("chevron")}
      </summary>
      ${rows.join("")}
      <div class="hint pad">Settings found by entity name${
        this._page.names_from_config ? ", as named in the device's config" : ", as the tuct/levoit configs name them"
      }.</div>
    </details>`;
  }

  // --- build log ----------------------------------------------------------------

}

const STYLE = `
:host {
  display: block;
  min-height: 100vh;
  background: var(--primary-background-color);
  color: var(--primary-text-color);
  font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif));
  -webkit-font-smoothing: antialiased;
  /* accent text that reads on cards: the theme colour pulled towards the text colour */
  --lv-accent-text: color-mix(in srgb, var(--primary-color) 72%, var(--primary-text-color));
  --lv-track: var(--secondary-background-color, color-mix(in srgb, var(--primary-text-color) 7%, transparent));
  --lv-tile: color-mix(in srgb, var(--primary-text-color) 4%, transparent);
  --lv-pm: var(--primary-color);
  --lv-pm1: #4fb3e8;
  --lv-pm10: #1a4f8b;
  --lv-cadr: #e65100;
  --lv-hum: #0288d1;
  --lv-temp: #d84315;
  --lv-voc: #8e5bb5;
  --lv-co2: #2e8b57;
  /* the strips: a window or door open, someone there */
  --lv-window: #26a69a; --lv-door: #8d6e63; --lv-presence: #5c6bc0;
  /* the heating strip: idle in grey, heating in the temperature's colour */
  --lv-idle: color-mix(in srgb, var(--secondary-text-color) 40%, transparent);
  --lv-h1: #b3e5fc; --lv-h2: #4fc3f7; --lv-h3: #0288d1; --lv-h4: #01579b;
  --lv-log-ok: #2e7d32; --lv-log-warn: #b26a00;
  /* air quality 0-4, very good to hazardous: green, mustard, orange, red, deep red */
  --lv-q0: #2e9e44; --lv-q1: #e2c22a; --lv-q2: #f59a23; --lv-q3: #e2402b; --lv-q4: #b3171a;
  --lv-q0-bg: #e8f5e9; --lv-q0-fg: #1b5e20; --lv-q1-bg: #fbf6dc; --lv-q1-fg: #6b5800;
  --lv-q2-bg: #fff3e0; --lv-q2-fg: #8a4b00; --lv-q3-bg: #fdece8; --lv-q3-fg: #a8321c;
  --lv-q4-bg: #fbe4e4; --lv-q4-fg: #8e1114;
}
:host([dark]) {
  --lv-cadr: #ffa726;
  --lv-temp: #ff8a65;
  --lv-voc: #c7a3e6;
  --lv-co2: #7fd1a1;
  --lv-window: #4db6ac; --lv-door: #bcaaa4; --lv-presence: #9fa8da;
  --lv-log-ok: #81c784; --lv-log-warn: #ffb74d;
  --lv-pm1: #8fd3f7;
  --lv-pm10: #5b8fd6;
  --lv-q3: #ef5a3c; --lv-q4: #d32f2f;
  --lv-q0-bg: #1b3a1e; --lv-q0-fg: #a5d6a7; --lv-q1-bg: #3a3414; --lv-q1-fg: #e8d77a;
  --lv-q2-bg: #3d2a10; --lv-q2-fg: #ffcc80; --lv-q3-bg: #42201a; --lv-q3-fg: #f4a48f;
  --lv-q4-bg: #3d1416; --lv-q4-fg: #ef9a9a;
}
h2 { margin: 0; font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
a { color: var(--primary-color); text-decoration: none; }
a:hover { text-decoration: underline; }
svg { width: 24px; height: 24px; fill: currentColor; flex: none; }
.muted { color: var(--secondary-text-color); }
.bad { color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); }
.warn-text { color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); }
.mono { font-variant-numeric: tabular-nums; }

.toolbar {
  display: flex; align-items: center; gap: var(--ha-space-1, 4px);
  height: var(--header-height, 56px); padding: 0 var(--ha-space-2, 8px) 0 var(--ha-space-4, 16px);
  background: var(--app-header-background-color, var(--primary-color));
  color: var(--app-header-text-color, var(--text-primary-color, #fff));
  border-bottom: var(--app-header-border-bottom, none);
  box-sizing: border-box; position: sticky; top: 0; z-index: 2;
}
.toolbar .title { flex: 1; font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-normal, 400); margin-left: var(--ha-space-2, 8px);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.icon-btn, .tb-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: var(--ha-space-2, 8px);
  background: none; border: none; color: inherit; cursor: pointer; font: inherit;
  border-radius: var(--ha-border-radius-pill, 9999px); height: 40px;
}
.icon-btn { width: 40px; margin-left: -8px; }
.toolbar .icon-btn[data-action="check"] { margin-left: 0; }
.tb-btn { padding: 0 var(--ha-space-3, 12px); font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.icon-btn:hover, .tb-btn:hover { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
.icon-btn:disabled { opacity: 0.6; cursor: default; }

.content { max-width: 1280px; margin: 0 auto; padding: var(--ha-space-4, 16px); box-sizing: border-box; }
.summary { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-1, 4px) 0; margin: 0 var(--ha-space-1, 4px) var(--ha-space-3, 12px); font-size: var(--ha-font-size-m, 14px); }
.summary .dot { margin: 0 var(--ha-space-2, 8px); color: var(--secondary-text-color); }

.card {
  background: var(--ha-card-background, var(--card-background-color, #fff));
  border-radius: var(--ha-card-border-radius, 12px);
  border: 1px solid var(--ha-card-border-color, var(--divider-color, #e0e0e0));
  box-shadow: var(--ha-card-box-shadow, none);
  overflow: hidden;
}
.card-head { padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px); font-size: var(--ha-font-size-m, 14px); color: var(--secondary-text-color);
  border-bottom: 1px solid var(--divider-color); }
.empty { padding: var(--ha-space-8, 32px) var(--ha-space-6, 24px); text-align: center; }
.empty p { margin: var(--ha-space-2, 8px) auto; max-width: 560px; }
.big-icon svg { width: 48px; height: 48px; color: var(--secondary-text-color); }
/* ha-empty-state: an icon, a heading, what to do next, the actions */
.empty-state { display: flex; flex-direction: column; align-items: center; text-align: center; padding: var(--ha-space-8, 32px) var(--ha-space-6, 24px); }
.es-icon svg { width: 64px; height: 64px; color: var(--secondary-text-color); }
.es-h { margin: var(--ha-space-4, 16px) 0 0; font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-medium, 500); line-height: var(--ha-line-height-condensed, 1.2); }
.es-icon + .es-h { margin-top: var(--ha-space-4, 16px); }
.empty-state > .es-h:first-child { margin-top: 0; }
.es-text { margin: var(--ha-space-2, 8px) 0 0; max-width: 500px; color: var(--secondary-text-color); font-size: var(--ha-font-size-m, 14px); line-height: var(--ha-line-height-normal, 1.6); }
.es-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--ha-space-2, 8px); margin-top: var(--ha-space-4, 16px); }
.es-actions .btn { margin-left: 0; display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.es-actions .btn svg { width: 18px; height: 18px; }
/* loading: shown only after 500 ms, so that a quick load does not flash */
.loading { animation: rc-fade-in var(--ha-animation-duration-fast, 150ms) ease-out 500ms both; }
@keyframes rc-fade-in { from { opacity: 0; } }

table { width: 100%; border-collapse: collapse; font-size: var(--ha-font-size-m, 14px); }
th { text-align: left; font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); font-size: var(--ha-font-size-s, 12px);
  padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px); white-space: nowrap; border-bottom: 1px solid var(--divider-color); }
td { padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px); vertical-align: middle; border-bottom: 1px solid var(--divider-color); }
tbody tr:last-child td { border-bottom: none; }
th:first-child, td:first-child { padding-left: var(--ha-space-4, 16px); }
th:last-child, td:last-child { padding-right: var(--ha-space-4, 16px); }
.device .name { font-weight: var(--ha-font-weight-medium, 500); }
.sub { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); margin-top: 2px; max-width: 280px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub.ok { color: var(--ha-color-on-success-normal, var(--success-color, #43a047)); }
.sub.bad { color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); }
td.actions { text-align: right; white-space: nowrap; }

select {
  font: inherit; font-size: var(--ha-font-size-m, 14px); color: var(--primary-text-color);
  background: var(--input-fill-color, var(--secondary-background-color, transparent));
  border: 1px solid var(--divider-color); border-radius: var(--ha-border-radius-md, 8px); padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px);
}
select:disabled { opacity: 0.6; }

.btn {
  font: inherit; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); cursor: pointer;
  border-radius: var(--ha-border-radius-2xl, 20px); padding: var(--ha-space-2, 8px) var(--ha-space-4, 16px); margin-left: var(--ha-space-1, 4px);
  background: none; color: var(--primary-color);
  border: 1px solid var(--divider-color);
}
.btn:hover { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
.btn.primary { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color); }
.btn.primary:hover { filter: brightness(1.08); }
.btn:disabled { opacity: 0.5; cursor: default; filter: none; }
.btn.text { border-color: transparent; color: var(--lv-accent-text); }
.btn.icon-text { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.btn.icon-text svg { width: 18px; height: 18px; }
.card-head b { font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-text-color); }

.chip { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500);
  padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-lg, 12px); white-space: nowrap;
  background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); color: var(--secondary-text-color); }
.chip.success { background: color-mix(in srgb, var(--success-color, #43a047) 15%, transparent); color: var(--ha-color-on-success-normal, var(--success-color, #43a047)); }
.chip.warning { background: color-mix(in srgb, var(--warning-color, #ffa600) 10%, transparent); color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); }
.chip.info { background: color-mix(in srgb, var(--info-color, #039be5) 15%, transparent); color: var(--lv-accent-text); }

.filter { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); white-space: nowrap; }
.filter .bar { width: 48px; height: 6px; border-radius: var(--ha-border-radius-pill, 9999px); background: color-mix(in srgb, var(--primary-text-color) 11%, transparent); overflow: hidden; }
.filter .bar span { display: block; height: 100%; background: var(--success-color, #43a047); }
.filter.low .bar span { background: var(--warning-color, #ffa600); }
.filter.bad .bar span { background: var(--error-color, #db4437); }

.spinner { width: 16px; height: 16px; box-sizing: border-box; border-radius: var(--ha-border-radius-circle, 50%); display: inline-block;
  border: 2px solid currentColor; border-right-color: transparent;
  animation: spin 0.8s linear infinite; vertical-align: middle; }
.spinner.light { width: 18px; height: 18px; }
@keyframes spin { to { transform: rotate(360deg); } }

.footer { font-size: var(--ha-font-size-s, 12px); text-align: center; margin: var(--ha-space-4, 16px) 0 var(--ha-space-2, 8px); }
.notice { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px);
  margin: 0 0 var(--ha-space-3, 12px); padding: var(--ha-space-2, 8px) var(--ha-space-4, 16px); border-radius: var(--ha-border-radius-lg, 12px); font-size: var(--ha-font-size-m, 14px);
  background: color-mix(in srgb, var(--info-color, #039be5) 12%, transparent); color: var(--primary-text-color); }
.notice .btn { margin-left: auto; }
.log { background: var(--ha-card-background, var(--card-background-color, #fff));
  color: var(--primary-text-color); border-radius: var(--ha-border-radius-lg, 12px); width: min(1000px, 100%);
  max-height: 85vh; display: flex; flex-direction: column; overflow: hidden; }
.log pre { margin: 0; padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px); overflow: auto; font-size: var(--ha-font-size-s, 12px); line-height: var(--ha-line-height-normal, 1.6);
  font-family: var(--code-font-family, ui-monospace, Menlo, Consolas, monospace);
  white-space: pre-wrap; word-break: break-word; box-sizing: border-box; }
/* the build's steps: mark, name, what it does or how it ended */
.steps { list-style: none; margin: 0; padding: var(--ha-space-2, 8px) var(--ha-space-4, 16px); border-bottom: 1px solid var(--divider-color);
  display: grid; grid-template-columns: 20px auto minmax(0, 1fr); gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); align-items: center;
  font-size: var(--ha-font-size-m, 14px); }
.steps li { display: contents; }
.steps .st { display: flex; justify-content: center; align-items: center; color: var(--secondary-text-color); }
.steps .st svg { width: 16px; height: 16px; fill: currentColor; }
.steps .queued .sn, .steps .queued .st { color: var(--disabled-text-color, var(--secondary-text-color)); }
.steps .done .st { color: var(--ha-color-on-success-normal, var(--success-color, #43a047)); }
.steps .running .st { color: var(--lv-accent-text); }

/* --- tabs and overview --- */
.tabs { display: flex; gap: var(--ha-space-1, 4px); margin: 0 var(--ha-space-1, 4px) var(--ha-space-4, 16px); border-bottom: 1px solid var(--divider-color); }
.tab { font: inherit; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); cursor: pointer; background: none; border: none;
  padding: var(--ha-space-2, 8px) var(--ha-space-4, 16px); color: var(--secondary-text-color); border-bottom: 2px solid transparent; margin-bottom: -1px;
  display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.tab:hover { color: var(--primary-text-color); }
.tab.on { color: var(--lv-accent-text); border-bottom-color: var(--primary-color); }
.ov-summary { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-5, 20px); margin: 0 var(--ha-space-1, 4px) var(--ha-space-4, 16px);
  font-size: var(--ha-font-size-m, 14px); color: var(--secondary-text-color); }
.ov-summary b { font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-text-color); }
.ov-summary a { color: var(--lv-accent-text); }
.overview { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: var(--ha-space-4, 16px); }
.overview-note { margin: var(--ha-space-4, 16px) var(--ha-space-1, 4px) 0; font-size: var(--ha-font-size-m, 14px); }
.ov-kind { margin: var(--ha-space-6, 24px) var(--ha-space-1, 4px) var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); }
.ov-kind:first-of-type { margin-top: 0; }
.dcard { padding: var(--ha-space-4, 16px); cursor: pointer; transition: border-color var(--ha-animation-duration-fast, 150ms), box-shadow var(--ha-animation-duration-fast, 150ms);
  display: flex; flex-direction: column; gap: var(--ha-space-4, 16px);
  background: var(--ha-card-background, var(--card-background-color, #fff));
  border-radius: var(--ha-card-border-radius, 12px);
  border: 1px solid var(--ha-card-border-color, var(--divider-color, #e0e0e0)); }
.dcard:hover { border-color: var(--primary-color); box-shadow: var(--ha-box-shadow-m, 0 2px 10px rgba(0, 0, 0, 0.08)); }
.dc-top { display: flex; align-items: center; gap: var(--ha-space-3, 12px); }
.dev-tile { width: 44px; height: 44px; border-radius: var(--ha-border-radius-lg, 12px); flex: none; display: inline-flex; align-items: center;
  justify-content: center; background: var(--lv-track); }
.dcard.on .dev-tile { background: color-mix(in srgb, var(--primary-color) 16%, transparent); }
.dcard.offline .dev-tile { opacity: 0.5; }
.dev-img { width: 34px; height: 34px; flex: none; fill: none; stroke: var(--secondary-text-color);
  stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.dcard.on .dev-img { stroke: var(--lv-accent-text); }
.dc-name { flex: 1; min-width: 0; }
.dc-name .name { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dc-sub { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-1, 4px) var(--ha-space-2, 8px); margin-top: var(--ha-space-1, 4px);
  font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.dc-flags { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px); margin-top: var(--ha-space-2, 8px); }
.dc-filter { display: inline-flex; align-items: center; gap: var(--ha-space-1, 4px); white-space: nowrap; font-variant-numeric: tabular-nums;
  color: var(--primary-text-color); }
.dc-filter svg { width: 12px; height: 12px; color: var(--secondary-text-color); }
.dc-filter .bar { width: 28px; height: 4px; border-radius: var(--ha-border-radius-pill, 9999px); background: var(--divider-color); overflow: hidden; }
.dc-filter .bar span { display: block; height: 100%; border-radius: var(--ha-border-radius-sm, 4px); background: var(--success-color, #43a047); }
.dc-filter.low .bar span { background: var(--warning-color, #ffa600); }
.dc-filter.bad .bar span { background: var(--error-color, #db4437); }
.dc-filter.low, .dc-filter.bad { color: var(--lv-q2-fg); }
.chip.bad-chip { background: var(--lv-q3-bg); color: var(--lv-q3-fg); padding: 1px var(--ha-space-2, 8px) 1px var(--ha-space-2, 8px); }
.dot-i { width: 7px; height: 7px; border-radius: var(--ha-border-radius-circle, 50%); background: var(--error-color, #db4437); }
.dc-flags .chip { font-size: var(--ha-font-size-s, 12px); padding: 1px var(--ha-space-2, 8px); }
.low-water { color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); font-weight: var(--ha-font-weight-medium, 500); }
.chip-btn { font: inherit; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); border: none; cursor: pointer; }
.chip-btn:hover { filter: brightness(0.95); }
.power.small { width: 44px; height: 44px; }
.hs-title.active { color: var(--lv-accent-text); }
.power.small svg { width: 22px; height: 22px; }
.dc-controls { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px); margin-top: auto; }
.dc-controls .segs { flex-wrap: nowrap; }
.seg.sm { font-size: var(--ha-font-size-m, 14px); height: 32px; padding: 0 var(--ha-space-2, 8px); min-width: 32px; }
.mode-select { margin-left: auto; height: 36px; min-width: 100px; padding: 0 var(--ha-space-2, 8px) 0 var(--ha-space-4, 16px); border-radius: var(--ha-border-radius-pill, 9999px);
  font-weight: var(--ha-font-weight-medium, 500); font-size: var(--ha-font-size-m, 14px); background: var(--card-background-color, #fff); cursor: pointer; }
.mode-select:hover:not(:disabled) { border-color: var(--primary-color); }
/* a device card's controls: a size below the page's */
.dc-controls .segs { padding: 2px; }
.dc-controls .seg.sm { height: 28px; font-size: var(--ha-font-size-s, 12px); padding: 0 var(--ha-space-2, 8px); min-width: 28px; border-radius: var(--ha-border-radius-pill, 9999px); }
.dc-controls .mode-select { height: 32px; min-width: 92px; padding: 0 var(--ha-space-2, 8px) 0 var(--ha-space-3, 12px); font-size: var(--ha-font-size-s, 12px); border-radius: var(--ha-border-radius-pill, 9999px); }
.dcard .power.small { width: 40px; height: 40px; }
.dcard .power.small svg { width: 20px; height: 20px; }
.dc-update { margin-left: auto; align-self: flex-start; flex: none; }

/* one control row everywhere: power, then the mode, then its options */
.aqi-dot { width: 8px; height: 8px; border-radius: var(--ha-border-radius-circle, 50%); flex: none; }
.aqi-dot.q0 { background: var(--lv-q0); } .aqi-dot.q1 { background: var(--lv-q1); }
.aqi-dot.q2 { background: var(--lv-q2); } .aqi-dot.q3 { background: var(--lv-q3); }
.aqi-dot.q4 { background: var(--lv-q4); }

/* --- device page --- */
.toolbar .back { margin-left: -8px; }
.page-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px); margin: 0 var(--ha-space-1, 4px) var(--ha-space-3, 12px); }
.page-head .spacer { flex: 1; }
.page-head .btn, .empty .btn { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.page-head .btn svg, .empty .btn svg { width: 18px; height: 18px; }
.notice.warn { background: color-mix(in srgb, var(--warning-color, #ffa600) 16%, transparent); }
.hint { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-normal, 400); color: var(--secondary-text-color); margin-top: 2px; }
.hint.pad, .muted.pad { padding: var(--ha-space-1, 4px) var(--ha-space-4, 16px) var(--ha-space-3, 12px); }

.hero { padding: var(--ha-space-5, 20px); margin-bottom: var(--ha-space-4, 16px); }
.hero-main { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-6, 24px) var(--ha-space-8, 32px); }
.hero-controls { display: flex; align-items: center; gap: var(--ha-space-4, 16px); flex: 1 1 420px; min-width: 0; }
.hero-rows { flex: 1; display: flex; flex-direction: column; gap: var(--ha-space-3, 12px); min-width: 0; }
.hero-status { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--ha-space-1, 4px) var(--ha-space-2, 8px); }
.hs-title { font-size: var(--ha-font-size-2xl, 24px); font-weight: var(--ha-font-weight-medium, 500); }
.hs-sub { font-size: var(--ha-font-size-m, 14px); color: var(--secondary-text-color); }
.hero-segs { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-4, 16px); }
.power { width: 72px; height: 72px; border-radius: var(--ha-border-radius-circle, 50%); cursor: pointer; flex: none;
  border: 1.5px solid var(--divider-color); background: none; color: var(--secondary-text-color);
  display: inline-flex; align-items: center; justify-content: center; transition: background var(--ha-animation-duration-fast, 150ms), box-shadow var(--ha-animation-duration-fast, 150ms); }
.power svg { width: 32px; height: 32px; }
.power.on { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color);
  box-shadow: 0 4px 14px color-mix(in srgb, var(--primary-color) 40%, transparent); }
.power.small.on { box-shadow: none; }
.power:disabled { opacity: 0.45; cursor: default; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: var(--ha-space-2, 8px); flex: 1 1 420px; }
.hero .setting { padding: var(--ha-space-4, 16px) 0 0; margin-top: var(--ha-space-4, 16px); border-top: 1px solid var(--divider-color); }

/* segmented buttons: a track with the picked one raised */
.segs { display: inline-flex; flex-wrap: wrap; gap: 2px; padding: var(--ha-space-1, 4px); border-radius: var(--ha-border-radius-2xl, 20px); background: var(--lv-track); }
.seg { font: inherit; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); cursor: pointer; height: 34px; padding: 0 var(--ha-space-3, 12px);
  border-radius: var(--ha-border-radius-pill, 9999px); border: 0; background: none; color: var(--secondary-text-color); min-width: 40px; white-space: nowrap; }
.seg:hover:not(:disabled) { color: var(--primary-text-color); }
.seg.on { background: var(--card-background-color, #fff); color: var(--lv-accent-text);
  box-shadow: inset 0 0 0 1.5px var(--primary-color), 0 1px 2px rgba(0, 0, 0, 0.12); }
.seg:disabled { opacity: 0.45; cursor: default; }
.segs.dim .seg.on { box-shadow: inset 0 0 0 1.5px var(--divider-color); color: var(--secondary-text-color); }
.opts { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); padding: var(--ha-space-1, 4px) var(--ha-space-5, 20px) var(--ha-space-4, 16px); }
.opt { font: inherit; font-size: var(--ha-font-size-m, 14px); cursor: pointer; height: 36px; min-width: 44px; padding: 0 var(--ha-space-3, 12px);
  border-radius: var(--ha-border-radius-pill, 9999px); border: 1px solid var(--divider-color); background: none; color: var(--primary-text-color); }
.opt:hover:not(:disabled) { border-color: var(--primary-color); color: var(--lv-accent-text); }
.opt:disabled { opacity: 0.45; cursor: default; }

.sections { columns: 2 420px; column-gap: var(--ha-space-4, 16px); }
.section { break-inside: avoid; margin-bottom: var(--ha-space-4, 16px); }
.sec-head { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-3, 12px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px) var(--ha-space-2, 8px); }
.sec-head .btn { margin: -8px -8px -8px 0; }
details.section > summary { cursor: pointer; list-style: none; display: flex; align-items: center; justify-content: space-between; }
details.section > summary svg { color: var(--secondary-text-color); transition: transform var(--ha-animation-duration-fast, 150ms); }
details.section[open] > summary svg { transform: rotate(180deg); }
details.section > summary:hover { background: color-mix(in srgb, var(--primary-text-color) 3%, transparent); }
details.section > summary::-webkit-details-marker { display: none; }
details.section > summary { padding-bottom: var(--ha-space-3, 12px); }
details.section[open] > summary { padding-bottom: var(--ha-space-2, 8px); }
.subhead { padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px) 2px; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--secondary-text-color); border-top: 1px solid var(--divider-color); }
.setting { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-4, 16px); padding: var(--ha-space-3, 12px) var(--ha-space-5, 20px);
  border-top: 1px solid var(--divider-color); }
.subhead + .setting { border-top: none; }
.setting.dim .s-label { opacity: 0.55; }
.s-label { font-size: var(--ha-font-size-l, 16px); min-width: 0; }
.s-label .hint { font-size: var(--ha-font-size-m, 14px); }
.s-control { flex: none; max-width: 65%; display: flex; justify-content: flex-end; }
.readout { font-variant-numeric: tabular-nums; color: var(--secondary-text-color); text-align: right; }
.readout.warn { color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); font-weight: var(--ha-font-weight-medium, 500); }
.add-device { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-4, 16px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px); margin-top: var(--ha-space-4, 16px); }
.map-dev .chip { flex: none; }
.map-role .s-control { display: flex; align-items: center; gap: var(--ha-space-3, 12px); }
.map-role select { max-width: 280px; }
.map-role.missing .s-label { color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); }

.map-intro { margin: 0 var(--ha-space-1, 4px) var(--ha-space-4, 16px); max-width: 760px; }
.tab-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 var(--ha-space-1, 4px);
  margin-left: var(--ha-space-1, 4px); border-radius: var(--ha-border-radius-pill, 9999px); font-size: var(--ha-font-size-s, 12px); background: color-mix(in srgb, var(--warning-color, #ffa600) 10%, transparent); color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); }
.prow { display: flex; align-items: center; gap: var(--ha-space-4, 16px); padding: var(--ha-space-3, 12px) var(--ha-space-5, 20px); border-top: 1px solid var(--divider-color); }
.prow-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.prow-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); }
.prow-count { font-size: var(--ha-font-size-m, 14px); white-space: nowrap; }
.dev-tile.prof { color: var(--secondary-text-color); }
.dev-tile.prof.on { color: var(--primary-color); }
.mono { font-family: ui-monospace, "Roboto Mono", monospace; font-size: var(--ha-font-size-s, 12px); }
.mtable { min-width: 980px; }
.mrow { display: grid; grid-template-columns: minmax(240px, 1.6fr) 110px minmax(150px, 1fr) minmax(130px, 1fr) 120px minmax(150px, auto);
  gap: var(--ha-space-3, 12px); align-items: center; padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px); border-top: 1px solid var(--divider-color); font-size: var(--ha-font-size-m, 14px); }
.mrow.mhead { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); padding-top: var(--ha-space-2, 8px); padding-bottom: var(--ha-space-2, 8px); }
.mrow-dev { display: flex; align-items: center; gap: var(--ha-space-3, 12px); min-width: 0; }
.mrow-dev b { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.mrow-act { display: flex; flex-wrap: wrap; gap: var(--ha-space-1, 4px); justify-content: flex-end; }
.accent-text { display: block; color: var(--primary-color); font-size: var(--ha-font-size-s, 12px); }
.map-foot { border-top: 1px solid var(--divider-color); }
.section > .pad { padding: var(--ha-space-3, 12px) var(--ha-space-5, 20px); }
.center { text-align: center; }

.switch { position: relative; width: 46px; height: 26px; border-radius: var(--ha-border-radius-pill, 9999px); cursor: pointer; padding: 0;
  border: none; background: color-mix(in srgb, var(--primary-text-color) 30%, transparent); transition: background var(--ha-animation-duration-fast, 150ms); flex: none; }
.switch span { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: var(--ha-border-radius-circle, 50%);
  background: var(--text-primary-color, #fff); transition: transform var(--ha-animation-duration-fast, 150ms); }
.switch.on { background: var(--primary-color); }
.switch.on span { transform: translateX(20px); }
.switch:disabled { opacity: 0.45; cursor: default; }

.slider { display: flex; align-items: center; gap: var(--ha-space-2, 8px); }
.slider input { width: 160px; accent-color: var(--primary-color); }
.val { font-variant-numeric: tabular-nums; min-width: 64px; text-align: right; font-size: var(--ha-font-size-m, 14px); }
.dur { display: inline-flex; gap: var(--ha-space-3, 12px); }
.dur label { display: inline-flex; align-items: center; gap: var(--ha-space-1, 4px); font-size: var(--ha-font-size-m, 14px); }
.dur input { box-sizing: border-box; width: 64px; height: 40px; padding: 0 var(--ha-space-2, 8px); font: inherit; font-size: var(--ha-font-size-l, 16px); color: var(--primary-text-color);
  background: var(--lv-track); border: 1px solid var(--divider-color); border-radius: var(--ha-border-radius-md, 8px); }
.dur input:disabled { opacity: 0.45; }
.stepper { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.colours { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.colours .swatch { width: 26px; height: 26px; border-radius: var(--ha-border-radius-circle, 50%); border: 2px solid var(--divider-color, color-mix(in srgb, var(--primary-text-color) 16%, transparent)); padding: 0; cursor: pointer; }
.colours .swatch:disabled { opacity: 0.4; cursor: default; }
.colours input[type="color"] { width: 34px; height: 28px; padding: 0; border: none; background: none; cursor: pointer; }
.stepper .val { min-width: 80px; text-align: center; }
.ac-ctl { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); margin: var(--ha-space-2, 8px) 0 var(--ha-space-2, 8px); }
.ac-notes { display: flex; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); }
.step { width: 40px; height: 40px; border-radius: var(--ha-border-radius-circle, 50%); cursor: pointer; font: inherit; font-size: var(--ha-font-size-xl, 20px); line-height: 1;
  border: 1px solid var(--divider-color); background: none; color: var(--primary-text-color); }
.step:hover:not(:disabled) { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
.step:disabled { opacity: 0.4; cursor: default; }
.times { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.times input { font: inherit; font-size: var(--ha-font-size-m, 14px); color: var(--primary-text-color); padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px);
  background: var(--input-fill-color, var(--secondary-background-color, transparent));
  border: 1px solid var(--divider-color); border-radius: var(--ha-border-radius-md, 8px); }

.timer-run, .filter-big { padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-4, 16px); }
.timer-run .big, .filter-big .big { font-size: var(--ha-font-size-4xl, 32px); line-height: var(--ha-line-height-condensed, 1.2); font-weight: var(--ha-font-weight-medium, 500); font-variant-numeric: tabular-nums; }
.timer-run .big .muted, .filter-big .big .muted { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-normal, 400); }
.timer-run .big { font-size: var(--ha-font-size-3xl, 28px); }
.timer-run .bar, .filter-big .bar { height: 8px !important; border-radius: var(--ha-border-radius-sm, 4px) !important; margin-top: var(--ha-space-3, 12px) !important; }
.section .muted.pad { padding: var(--ha-space-1, 4px) var(--ha-space-5, 20px) var(--ha-space-3, 12px); font-size: var(--ha-font-size-m, 14px); }
.section .hint.pad { padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-4, 16px); border-top: 1px solid var(--divider-color); }
.timer-run .bar, .filter-big .bar { height: 6px; border-radius: var(--ha-border-radius-pill, 9999px); margin-top: var(--ha-space-2, 8px); overflow: hidden;
  background: color-mix(in srgb, var(--primary-text-color) 11%, transparent); }
.timer-run .bar span, .filter-big .bar span { display: block; height: 100%; background: var(--primary-color); }
.filter-big .bar span { background: var(--success-color, #43a047); }
.filter-big.low .bar span { background: var(--warning-color, #ffa600); }
.filter-big.bad .bar span { background: var(--error-color, #db4437); }

.history { margin-bottom: var(--ha-space-4, 16px); }
.hist-head { display: flex; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-4, 16px); flex-wrap: wrap; padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px) var(--ha-space-2, 8px); }
.hist-head h2 { margin-right: auto; }
.legend { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); }
.lg { font: inherit; font-size: var(--ha-font-size-m, 14px); display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); height: 34px; padding: 0 var(--ha-space-3, 12px);
  border-radius: var(--ha-border-radius-pill, 9999px); border: 1px solid var(--divider-color); background: none; color: var(--primary-text-color); cursor: pointer; }
.lg b { font-weight: var(--ha-font-weight-medium, 500); font-variant-numeric: tabular-nums; }
.lg:hover { border-color: var(--primary-color); }
.lg.off { opacity: 0.45; }
.lg.off .sw { background: none !important; box-shadow: inset 0 0 0 1.5px var(--secondary-text-color); }
.sw { width: 12px; height: 12px; border-radius: var(--ha-border-radius-sm, 4px); flex: none; }
.sw.c-pm { background: var(--lv-pm); } .sw.c-cadr { background: var(--lv-cadr); }
.sw.band.heat { background: linear-gradient(90deg, var(--lv-temp) 50%, var(--lv-idle) 50%); }
.sw.band { width: 16px; height: 8px; border-radius: var(--ha-border-radius-sm, 4px);
  background: linear-gradient(90deg, var(--lv-q0) 25%, var(--lv-q1) 25% 50%, var(--lv-q2) 50% 75%, var(--lv-q4) 75%); }
.sw.band.epa { background: linear-gradient(90deg, #00e400 25%, #ffff00 25% 50%, #ff7e00 50% 75%, #ff0000 75%); }
.hist-band { display: block; width: 100%; height: 8px; border-radius: var(--ha-border-radius-pill, 9999px); overflow: hidden; background: var(--lv-track); }
.hist-band .q0 { fill: var(--lv-q0); } .hist-band .q1 { fill: var(--lv-q1); }
.hist-band .q2 { fill: var(--lv-q2); } .hist-band .q3 { fill: var(--lv-q3); }
.hist-band .q4 { fill: var(--lv-q4); }
/* the calculated AQI in its four levels, the EPA's colours */
.hist-band .e0 { fill: #00e400; } .hist-band .e1 { fill: #ffff00; } .hist-band .e2 { fill: #ff7e00; }
.hist-band .e3 { fill: #ff0000; }
.hist-band .h-heating, .hist-band .h-preheating { fill: var(--lv-temp); }
.hist-band .h-idle { fill: var(--lv-idle); }
.hist-band .h-cooling { fill: var(--lv-hum); } .hist-band .h-off { fill: transparent; }
.hist-band .b-window-on { fill: var(--lv-window); } .hist-band .b-door-on { fill: var(--lv-door); }
.hist-band .b-presence-on { fill: var(--lv-presence); }
.hist-band [class$="-off"] { fill: transparent; }
.sw.band.b-window { background: var(--lv-window); } .sw.band.b-door { background: var(--lv-door); }
.sw.band.b-presence { background: var(--lv-presence); }
.strip-y { display: flex; justify-content: flex-end; align-items: center; }
.strip-sign { display: flex; }
.strip-sign svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2.2;
  stroke-linecap: round; stroke-linejoin: round; }
.strip-sign.s-heat { color: var(--lv-temp); } .strip-sign.s-window { color: var(--lv-window); }
.strip-sign.s-door { color: var(--lv-door); } .strip-sign.s-presence { color: var(--lv-presence); }
.hist-band .xhair { stroke: var(--primary-text-color); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.hist { position: relative; margin: 0 var(--ha-space-5, 20px) var(--ha-space-4, 16px); transition: opacity var(--ha-animation-duration-normal, 250ms); }
.hist:focus-visible { outline-offset: 4px; border-radius: var(--ha-border-radius-sm, 4px); }
.hist.stale { opacity: 0.5; }
.hist-row { display: grid; grid-template-columns: 40px 1fr 40px; column-gap: var(--ha-space-2, 8px); }
.band-row { margin-top: var(--ha-space-2, 8px); }
.hist-y { position: relative; }
.ytick { position: absolute; right: 8px; transform: translateY(-50%); font-size: var(--ha-font-size-s, 12px);
  color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
.hist-pw { position: relative; min-width: 0; }
.hdots { position: absolute; inset: 0; pointer-events: none; }
.hdot { position: absolute; width: 8px; height: 8px; margin: -8px 0 0 -8px; border-radius: var(--ha-border-radius-circle, 50%);
  background: var(--c, var(--primary-color)); border: 2px solid var(--ha-card-background, var(--card-background-color, #fff));
  box-shadow: 0 0 0 1px var(--c, var(--primary-color)); }
.hdot[hidden] { display: none; }
.hist-plot { display: block; width: 100%; height: 150px; overflow: visible; }
.hist-plot .area.c-pm { fill: var(--lv-pm); fill-opacity: 0.14; }
.hist-plot .line.c-pm { stroke: var(--lv-pm); }
.hist-plot .line.c-cadr { stroke: var(--lv-cadr); }
.hist-plot .line.dashed { stroke-dasharray: 5 3; }
.hist-y.left .ytick { right: 0; }
.hist-y.right .ytick { left: 0; right: auto; }
.ytick.c-pm { color: var(--lv-accent-text); }
.ytick.c-cadr { color: var(--lv-cadr); }
.sw.c-cadr.line { height: 0; border-radius: 0; background: none; border-top: 2px dashed var(--lv-cadr); width: 14px; }
.hist-plot .grid { stroke: var(--divider-color); stroke-width: 1; vector-effect: non-scaling-stroke; }
.hist-plot .area { fill: var(--primary-color); fill-opacity: 0.1; stroke: none; }
.hist-plot .line { fill: none; stroke: var(--primary-color); stroke-width: 2; stroke-linejoin: round;
  stroke-linecap: round; vector-effect: non-scaling-stroke; }
.hist-plot .line.dot { stroke-width: 4; }
.hist-plot .xhair { stroke: var(--secondary-text-color); stroke-width: 1; vector-effect: non-scaling-stroke; }
.hist-empty { margin-left: var(--ha-space-12, 48px); padding: var(--ha-space-2, 8px) 0; font-size: var(--ha-font-size-m, 14px); }
.hist-axis { position: relative; height: 20px; }
.xtick { position: absolute; top: 4px; transform: translateX(-50%); font-size: var(--ha-font-size-s, 12px); white-space: nowrap;
  color: var(--secondary-text-color); }
.hist-tip { position: absolute; top: 28px; z-index: 1; pointer-events: none; min-width: 120px;
  padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-md, 8px); font-size: var(--ha-font-size-s, 12px);
  background: var(--ha-card-background, var(--card-background-color, #fff));
  border: 1px solid var(--divider-color); box-shadow: var(--ha-box-shadow-m, 0 2px 8px rgba(0, 0, 0, 0.18)); }
.tip-time { color: var(--secondary-text-color); margin-bottom: var(--ha-space-1, 4px); }
.tip-row { display: flex; justify-content: space-between; gap: var(--ha-space-3, 12px); line-height: var(--ha-line-height-normal, 1.6); }
.tip-row strong { font-weight: var(--ha-font-weight-bold, 700); font-variant-numeric: tabular-nums; }
.tip-row span { color: var(--secondary-text-color); }

/* purifier groups */
.grp-intro { max-width: 640px; font-size: var(--ha-font-size-m, 14px); }
.page-head .btn.primary svg { width: 18px; height: 18px; }
.groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 400px), 1fr)); gap: var(--ha-space-4, 16px); }
.gcard { padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px) var(--ha-space-3, 12px); display: flex; flex-direction: column; gap: var(--ha-space-3, 12px); }
.gc-head { display: flex; align-items: flex-start; gap: var(--ha-space-3, 12px); }
.gc-title { flex: 1; min-width: 0; }
.gc-name { font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-text-color); }
.gc-status { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px);
  padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px); border-radius: var(--ha-border-radius-lg, 12px); background: var(--lv-track); }
.gc-reason { font-size: var(--ha-font-size-m, 14px); color: var(--secondary-text-color); margin-top: var(--ha-space-2, 8px); }
.pill { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); height: 24px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px);
  font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); white-space: nowrap; background: var(--card-background-color, #fff);
  color: var(--secondary-text-color); }
.pill i { width: 7px; height: 7px; border-radius: var(--ha-border-radius-circle, 50%); background: var(--secondary-text-color); }
.pill.act { background: color-mix(in srgb, var(--primary-color) 14%, var(--card-background-color, #fff)); color: var(--lv-accent-text); }
.pill.act i { background: var(--primary-color); }
.pill.watch i { background: var(--success-color, #43a047); }
.pill.warn { background: var(--lv-q2-bg); color: var(--lv-q2-fg); }
.pill.warn i { background: var(--lv-q2); }
.lvl { display: inline-flex; gap: var(--ha-space-1, 4px); }
.lvl i { width: 22px; height: 8px; border-radius: var(--ha-border-radius-sm, 4px); background: var(--divider-color); }
.lvl i.f { background: var(--primary-color); }
.lvl i.h { background: var(--lv-hum); }
.lvl i.cap { background: color-mix(in srgb, var(--primary-color) 22%, transparent); }
.lvl i.half { background: linear-gradient(90deg, var(--primary-color) 50%, var(--divider-color) 50%); }
/* rooms */
.rc-icon { width: 40px; height: 40px; border-radius: var(--ha-border-radius-lg, 12px); flex: none; display: inline-flex; align-items: center;
  justify-content: center; background: var(--lv-track); color: var(--secondary-text-color); }
.rc-icon svg { width: 22px; height: 22px; fill: currentColor; }
.aqi-pill { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); height: 26px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px);
  font-size: var(--ha-font-size-s, 12px); white-space: nowrap; background: var(--lv-track); }
.aqi-pill i { width: 9px; height: 9px; border-radius: var(--ha-border-radius-circle, 50%); }
.aqi-pill i.q0 { background: var(--lv-q0); } .aqi-pill i.q1 { background: var(--lv-q1); }
.aqi-pill i.q2 { background: var(--lv-q2); } .aqi-pill i.q3 { background: var(--lv-q3); }
.aqi-pill i.q4 { background: var(--lv-q4); }
.stiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ha-space-2, 8px); }
.stile { display: flex; flex-direction: column; gap: var(--ha-space-1, 4px); min-width: 0; padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px); border: 1px solid var(--divider-color);
  border-radius: var(--ha-border-radius-lg, 12px); background: var(--card-background-color); }
.stile-top { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--ha-space-2, 8px); height: 26px; margin-bottom: var(--ha-space-1, 4px); }
.stile .st-ico { width: 26px; height: 26px; }
.stile-val { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; min-width: 0; line-height: 1; white-space: nowrap; }
.stile-val b { font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-bold, 700); font-variant-numeric: tabular-nums; }
.stile.word .stile-top { justify-content: flex-start; align-items: center; }
.stile.word .stile-top .stile-lbl { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); }
.stile-word { min-width: 0; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-bold, 700); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stile-val sup { font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color); line-height: var(--ha-line-height-condensed, 1.2); }
.stile.off .stile-val b { color: var(--disabled-text-color, var(--secondary-text-color)); }
.stile-nl { display: flex; align-items: center; gap: var(--ha-space-1, 4px); min-width: 0; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); }
.stile-lbl { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stile-nl .gd-dot { width: 7px; height: 7px; }
.stile-range { min-height: 12px; font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color); white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.rc-flags { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); }
.rc-flags .chip { padding: 2px var(--ha-space-2, 8px); }
.gcard > .tag { align-self: flex-start; }
.groups.rooms { align-items: start; }
.rc-sec { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); align-items: flex-start; }
.rc-sec.rc-line { padding-top: var(--ha-space-3, 12px); border-top: 1px solid var(--divider-color); }
.rc-sh { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-2, 8px); align-self: stretch;
  font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.rc-sh h2 { margin: 0; }
.rc-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); }
.rc-row .stepper .val { min-width: 96px; }
/* Manual's level: Speed or Mist, 1-4 */
.lvl-pick { display: inline-flex; align-items: center; gap: var(--ha-space-3, 12px); font-size: var(--ha-font-size-m, 14px); }
.lvl-pick .seg { min-width: 36px; }
.rt-ctl .lvl-pick { flex: 1 1 100%; }
.rc-why { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.grp { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ha-space-2, 8px) var(--ha-space-4, 16px); margin: var(--ha-space-6, 24px) 0 var(--ha-space-3, 12px); }
.grp h2 { display: flex; align-items: center; gap: var(--ha-space-2, 8px); margin: 0; font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-medium, 500); }
.grp .gi { width: 30px; height: 30px; border-radius: var(--ha-border-radius-md, 8px); display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--primary-color) 14%, transparent); color: var(--lv-accent-text); }
.grp.h .gi { background: color-mix(in srgb, var(--lv-hum) 16%, transparent); color: var(--lv-hum); }
.grp .gi svg { width: 18px; height: 18px; fill: currentColor; }
.grp-ctl { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); }
.pf-rows { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); padding: var(--ha-space-1, 4px) 0 var(--ha-space-2, 8px); }
.pf-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px); }
.pf-row .pf-name { width: 56px; font-size: var(--ha-font-size-m, 14px); }
.pf-row.cur .pf-name { font-weight: var(--ha-font-weight-medium, 500); color: var(--lv-accent-text); }
.th-row.fixed .ms { opacity: 0.6; }
.lmap.h1 { background: color-mix(in srgb, var(--lv-h1) 35%, transparent); }
.lmap.h2 { background: color-mix(in srgb, var(--lv-h2) 30%, transparent); }
.lmap.h3 { background: color-mix(in srgb, var(--lv-h3) 25%, transparent); }
.lmap.h4 { background: color-mix(in srgb, var(--lv-h4) 25%, transparent); }
.grid-tbl .wrow { padding-top: 0; }
.now-title.now-sep { margin-top: var(--ha-space-4, 16px); padding-top: var(--ha-space-4, 16px); border-top: 1px solid var(--divider-color); }
.gc-mode { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); }
.gc-mode .hint { margin: 0; }
.accent { color: var(--lv-accent-text); font-weight: var(--ha-font-weight-medium, 500); }
.gc-foot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px); }
.gc-foot .btn { margin-left: auto; }
.sug-wrap { margin-top: var(--ha-space-6, 24px); }
.sug-wrap h2 { margin: 0 var(--ha-space-1, 4px); }
.sug-wrap > .hint { margin: 2px var(--ha-space-1, 4px) var(--ha-space-3, 12px); font-size: var(--ha-font-size-m, 14px); }
.sug { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-3, 12px) var(--ha-space-4, 16px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px); margin-bottom: var(--ha-space-3, 12px);
  border: 1px dashed var(--divider-color); border-radius: var(--ha-border-radius-lg, 12px); background: var(--card-background-color, #fff); }
.sug > svg { color: var(--secondary-text-color); }
.sug-text { flex: 1; min-width: 200px; }
.sug-name { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); }
.toolbar .subtitle { font-size: var(--ha-font-size-s, 12px); opacity: 0.8; line-height: var(--ha-line-height-condensed, 1.2); }
.toolbar .title:has(.subtitle) { line-height: var(--ha-line-height-condensed, 1.2); }
.tb-btn.strong { border: 1px solid currentColor; }

.group-chip { font: inherit; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); border: 0; cursor: pointer; }
.group-chip svg { width: 14px; height: 14px; }
.group-chip.act { background: color-mix(in srgb, var(--primary-color) 14%, transparent); color: var(--lv-accent-text); }
.group-chip:hover { filter: brightness(0.95); }
.group-banner { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-3, 12px) var(--ha-space-4, 16px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px); margin-bottom: var(--ha-space-4, 16px); }
.gb-icon { color: var(--lv-accent-text); display: inline-flex; }
.gb-text { flex: 1; min-width: 220px; }
.gb-title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); font-size: var(--ha-font-size-l, 16px); }
.gb-title b { font-weight: var(--ha-font-weight-medium, 500); }
.gb-reason { font-size: var(--ha-font-size-m, 14px); color: var(--secondary-text-color); margin-top: var(--ha-space-1, 4px); }
.group-banner .btn { margin: 0; }
/* group editor */
.ged { display: flex; flex-wrap: wrap; gap: var(--ha-space-4, 16px); align-items: flex-start; }
.ged-main { flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: var(--ha-space-4, 16px); }
.ged-main .section { margin: 0; overflow: visible; }
.ged-aside { flex: 1 1 300px; min-width: 0; position: sticky; top: calc(var(--header-height, 56px) + 16px); }
.now-note { padding: var(--ha-space-2, 8px) var(--ha-space-1, 4px) 0; }
.ged-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--ha-space-4, 16px); padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-4, 16px); }
.field { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.inp { font: inherit; font-size: var(--ha-font-size-l, 16px); height: 40px; padding: 0 var(--ha-space-3, 12px); border-radius: var(--ha-border-radius-md, 8px); box-sizing: border-box;
  border: 1px solid var(--divider-color); background: var(--card-background-color, #fff); color: var(--primary-text-color); }
.num { font: inherit; font-size: var(--ha-font-size-m, 14px); width: 68px; height: 34px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-md, 8px); box-sizing: border-box;
  border: 1px solid var(--divider-color); background: var(--card-background-color, #fff); color: var(--primary-text-color);
  text-align: right; font-variant-numeric: tabular-nums; }
.inp:focus, .num:focus { outline: 2px solid var(--primary-color); outline-offset: -1px; border-color: transparent; }
.num-unit { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.inp.sm { height: 32px; font-size: var(--ha-font-size-m, 14px); padding: 0 var(--ha-space-2, 8px); }
.num-unit .hint { margin: 0; }
.ged-modes { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); justify-content: flex-end; }
.sec-head .tag { margin-left: var(--ha-space-2, 8px); vertical-align: middle; }
.tag { display: inline-flex; align-items: center; height: 20px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px); font-size: var(--ha-font-size-s, 12px);
  font-weight: var(--ha-font-weight-medium, 500); background: var(--lv-track); color: var(--secondary-text-color); white-space: nowrap; }
.tag.sug { background: color-mix(in srgb, var(--primary-color) 14%, transparent); color: var(--lv-accent-text); }
.tag.err { background: var(--lv-q3-bg); color: var(--lv-q3-fg); }
.mem { display: flex; align-items: center; gap: var(--ha-space-4, 16px); padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px); border-top: 1px solid var(--divider-color); cursor: pointer; }
.mem.dis { cursor: default; opacity: 0.55; }
.mem input { width: 20px; height: 20px; margin: 0; accent-color: var(--primary-color); flex: none; }
.mem .dev-tile { width: 36px; height: 36px; border-radius: var(--ha-border-radius-lg, 12px); }
.mem .dev-tile svg { width: 28px; height: 28px; }
.mem-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.mem-name { font-size: var(--ha-font-size-l, 16px); }
.tags { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); justify-content: flex-end; }
.stype { display: flex; align-items: flex-start; gap: var(--ha-space-4, 16px); padding: var(--ha-space-3, 12px) var(--ha-space-5, 20px); border-top: 1px solid var(--divider-color); }
.stype-label { width: 104px; flex: none; padding-top: var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.stype-chips { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); flex: 1; min-width: 0; }
.stype-chips > .hint { padding-top: var(--ha-space-2, 8px); margin: 0; }
.schip { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); height: 36px; padding: 0 var(--ha-space-1, 4px) 0 var(--ha-space-3, 12px); border-radius: var(--ha-border-radius-pill, 9999px);
  border: 1px solid var(--divider-color); font-size: var(--ha-font-size-m, 14px); white-space: nowrap; }
.schip b { font-weight: var(--ha-font-weight-medium, 500); }
.schip button { width: 28px; height: 28px; padding: 0; border-radius: var(--ha-border-radius-circle, 50%); border: 0; background: none; cursor: pointer;
  color: var(--secondary-text-color); display: inline-flex; align-items: center; justify-content: center; }
.schip button svg { width: 16px; height: 16px; }
.schip button:hover { background: var(--lv-track); color: var(--primary-text-color); }
.add-wrap { position: relative; padding: var(--ha-space-3, 12px) var(--ha-space-5, 20px) var(--ha-space-4, 16px); border-top: 1px solid var(--divider-color); }
.add-wrap > .btn { margin: 0; display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.add-wrap > .btn svg { width: 18px; height: 18px; }
.menu { position: absolute; top: 56px; left: 20px; z-index: 3; width: min(380px, calc(100% - 40px)); max-height: 320px;
  overflow: auto; padding: var(--ha-space-2, 8px); box-sizing: border-box; border-radius: var(--ha-border-radius-lg, 12px); background: var(--card-background-color, #fff);
  border: 1px solid var(--divider-color); box-shadow: var(--ha-box-shadow-l, 0 8px 24px rgba(0, 0, 0, 0.16)); }
.menu .mh { padding: var(--ha-space-2, 8px) var(--ha-space-3, 12px) var(--ha-space-1, 4px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color);
  text-transform: uppercase; letter-spacing: 0.04em; }
.menu button { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-3, 12px); min-height: 40px;
  padding: 0 var(--ha-space-3, 12px); border: 0; border-radius: var(--ha-border-radius-md, 8px); background: none; color: var(--primary-text-color); font: inherit;
  font-size: var(--ha-font-size-m, 14px); text-align: left; cursor: pointer; }
.menu button:hover { background: var(--lv-track); }
.menu .hint { margin: 0; }
.mono-id { font-family: ui-monospace, monospace; font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color);
  overflow: hidden; text-overflow: ellipsis; }
.menu-empty { padding: var(--ha-space-2, 8px) var(--ha-space-3, 12px) var(--ha-space-2, 8px); }
/* Add sensor: a search, the types, the sensors with their value */
.menu.picker { width: min(680px, calc(100% - 40px)); max-height: min(520px, 70vh); padding: 0; display: flex;
  flex-direction: column; overflow: hidden; }
.sp-offer { display: flex; align-items: center; gap: var(--ha-space-2, 8px); margin: var(--ha-space-2, 8px) var(--ha-space-2, 8px) 0; padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px) var(--ha-space-2, 8px) var(--ha-space-3, 12px); border-radius: var(--ha-border-radius-lg, 12px);
  background: color-mix(in srgb, var(--primary-color) 9%, transparent); font-size: var(--ha-font-size-m, 14px); }
.sp-offer-t { flex: 1; min-width: 0; }
.menu .sp-offer button { width: auto; min-height: 32px; flex: none; justify-content: center; }
.sp-offer .btn { margin: 0; }
.sp-offer .icon-btn { width: 32px; height: 32px; margin: 0; padding: 0; }
.sp-offer .icon-btn svg { width: 16px; height: 16px; }
.sp-top { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); padding: var(--ha-space-2, 8px); border-bottom: 1px solid var(--divider-color); }
.sp-search { width: 100%; }
.sp-types { display: flex; flex-wrap: wrap; gap: var(--ha-space-1, 4px); }
.menu .sp-type { width: auto; min-height: 28px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-xl, 16px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500);
  color: var(--secondary-text-color); background: var(--lv-track); }
.menu .sp-type.on { color: var(--lv-accent-text); background: none; box-shadow: inset 0 0 0 1.5px var(--primary-color); }
.sp-list { overflow: auto; padding: var(--ha-space-2, 8px); }
.menu .mh { position: sticky; top: -6px; z-index: 1; background: var(--card-background-color, #fff); }
.mh-n { margin-left: var(--ha-space-1, 4px); font-weight: var(--ha-font-weight-normal, 400); }
.menu .sp-more { min-height: 32px; justify-content: flex-start; color: var(--lv-accent-text); font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.menu .sp-row { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto minmax(64px, auto); gap: var(--ha-space-1, 4px) var(--ha-space-3, 12px);
  justify-content: stretch; min-height: 48px; padding: var(--ha-space-2, 8px) var(--ha-space-3, 12px); }
.sp-row.off { opacity: 0.6; }
.sp-dot { width: 8px; height: 8px; border-radius: var(--ha-border-radius-circle, 50%); background: var(--secondary-text-color); }
.sp-dot.on { background: var(--success-color, #43a047); }
.sp-main { display: flex; flex-direction: column; min-width: 0; }
.sp-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--ha-space-1, 4px) var(--ha-space-2, 8px); }
.sp-as { display: flex; gap: var(--ha-space-2, 8px); }
.menu .sp-as button { width: auto; min-height: 28px; height: 28px; padding: 0 var(--ha-space-3, 12px); border-radius: var(--ha-border-radius-pill, 9999px); border: 1px solid var(--divider-color);
  justify-content: center; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); }
.menu .sp-as button.sug { border-color: var(--primary-color); color: var(--lv-accent-text); background: color-mix(in srgb, var(--primary-color) 10%, transparent); }
.st-link { display: inline; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.st-link:hover .st-ln, .st-link:focus-visible .st-ln { color: var(--lv-accent-text); text-decoration: underline; }
.sp-val { font-weight: var(--ha-font-weight-medium, 500); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
@media (max-width: 600px) { .menu .sp-row { grid-template-columns: 8px minmax(0, 1fr) auto; } .sp-meta { display: none; } }
.tbl-scroll { overflow-x: auto; padding-right: var(--ha-space-4, 16px); }
.grid-tbl { display: grid; grid-template-columns: minmax(170px, 1fr) repeat(var(--cols), minmax(64px, auto));
  align-items: stretch; font-size: var(--ha-font-size-m, 14px); min-width: max-content; }
.grid-tbl > div { padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px); border-top: 1px solid var(--divider-color); white-space: nowrap;
  display: flex; align-items: center; justify-content: center; gap: var(--ha-space-1, 4px); font-variant-numeric: tabular-nums; }
.grid-tbl > .gh { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); border-top: 0; }
.grid-tbl > .gl { justify-content: flex-start; flex-wrap: wrap; padding-left: var(--ha-space-5, 20px); }
.grid-tbl .hint { margin: 0; }
.rise { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px);
  border-top: 1px solid var(--divider-color); font-size: var(--ha-font-size-l, 16px); }
.rise .hint { margin: 0; }
.stype .combine { flex: none; display: flex; align-items: center; gap: var(--ha-space-2, 8px); padding-top: 2px; }
.stype .combine .hint { margin: 0; }
.ed-tabs { margin: 0; }
.ed-tabs .tab { flex-direction: column; align-items: flex-start; gap: 2px; padding: var(--ha-space-2, 8px) var(--ha-space-4, 16px) var(--ha-space-3, 12px); font-size: var(--ha-font-size-l, 16px);
  border-bottom-width: 3px; text-align: left; }
.tab-sub { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-normal, 400); color: var(--secondary-text-color); }
.dgh { padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-1, 4px); border-top: 1px solid var(--divider-color); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500);
  color: var(--secondary-text-color); text-transform: uppercase; letter-spacing: 0.04em; }
.dgh + .mem { border-top: 0; }
.dg-none { padding: 2px var(--ha-space-5, 20px) var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); }
.dg-start { border-top: 1px solid var(--divider-color); padding-top: var(--ha-space-3, 12px); }
.mem.dev-row { cursor: default; }
.mem .icon-btn { flex: none; }
.menu.inline { position: static; width: auto; max-width: 440px; max-height: none; box-shadow: none; }
.grp .gi.heat { background: color-mix(in srgb, var(--lv-temp) 16%, transparent); color: var(--lv-temp); }
.stype > .st-ico { margin-top: 2px; }
.stype.ptype { border-top-style: dashed; }
.stype.ptype > .st-ico { visibility: hidden; }
.stype.pgh { align-items: center; padding-bottom: var(--ha-space-2, 8px); }
.pgh-t { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.stype.calc { background: color-mix(in srgb, var(--primary-color) 5%, transparent); }
.stype-label .tag { margin-top: var(--ha-space-2, 8px); }
.stype-chips { flex-direction: column; flex-wrap: nowrap; gap: var(--ha-space-2, 8px); max-width: 420px; }
.stype-chips .schip { display: flex; height: auto; min-height: 34px; gap: var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-md, 8px); }
.schip .sn { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.stype-chips .schip b { margin-left: auto; font-variant-numeric: tabular-nums; }
.schip .src { font-size: var(--ha-font-size-xs, 10px); font-weight: var(--ha-font-weight-medium, 500); color: var(--lv-accent-text); text-transform: uppercase; letter-spacing: 0.04em; }
.stype-end { flex: none; margin-left: auto; display: flex; align-items: center; gap: var(--ha-space-4, 16px); padding-top: 2px; }
.nv { display: inline-flex; align-items: baseline; justify-content: flex-end; gap: var(--ha-space-1, 4px); min-width: 72px; white-space: nowrap; }
.nvv { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.nv b { font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-bold, 700); font-variant-numeric: tabular-nums; }
.nv .nu { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-normal, 400); color: var(--secondary-text-color); }
.nv.below { flex-direction: column; align-items: flex-end; gap: 1px; }
.nv.word b { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); }
.grid-tbl > .cur { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
.grid-tbl > .gh.lvh { flex-direction: column; gap: 0; }
.grid-tbl > .gh.lvh span { font-weight: var(--ha-font-weight-normal, 400); }
.grid-tbl.speeds .gl { flex-direction: column; align-items: flex-start; gap: 2px; }
.grid-tbl.speeds .gl .hint { font-size: var(--ha-font-size-s, 12px); }
.lgs { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px) var(--ha-space-4, 16px); padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-1, 4px); }
.lg { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.lg i { width: 12px; height: 12px; border-radius: var(--ha-border-radius-sm, 4px); }
.lg i.q0 { background: var(--lv-q0); } .lg i.q1 { background: var(--lv-q1); }
.lg i.q2 { background: var(--lv-q2); } .lg i.q3 { background: var(--lv-q3); }
.lg i.q4 { background: var(--lv-q4); }
.th-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-5, 20px); padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-2, 8px);
  border-top: 1px solid var(--divider-color); }
.th-row .stype-label { padding-top: 0; }
.ms { position: relative; height: 62px; flex: 1 1 360px; min-width: 0; }
.ms .trk { position: absolute; left: 10px; right: 10px; top: 28px; height: 8px; border-radius: var(--ha-border-radius-pill, 9999px); }
.ms input { position: absolute; left: 0; top: 21px; width: 100%; height: 22px; margin: 0; padding: 0;
  -webkit-appearance: none; appearance: none; background: transparent; pointer-events: none; }
.ms input::-webkit-slider-runnable-track { background: transparent; height: 22px; }
.ms input::-moz-range-track { background: transparent; }
.ms input::-webkit-slider-thumb { -webkit-appearance: none; pointer-events: auto; width: 20px; height: 20px; margin-top: 1px;
  border-radius: var(--ha-border-radius-circle, 50%); background: var(--card-background-color); border: 2px solid var(--primary-text-color);
  box-shadow: var(--ha-box-shadow-s, 0 1px 3px rgba(0, 0, 0, 0.3)); cursor: grab; }
.ms input::-moz-range-thumb { pointer-events: auto; width: 16px; height: 16px; border-radius: var(--ha-border-radius-circle, 50%);
  background: var(--card-background-color); border: 2px solid var(--primary-text-color); cursor: grab; }
.ms .mv { position: absolute; top: 2px; transform: translateX(-50%); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-bold, 700);
  white-space: nowrap; font-variant-numeric: tabular-nums; }
.ms .mt { position: absolute; top: 46px; transform: translateX(-50%); font-size: var(--ha-font-size-xs, 10px);
  color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
.lmaps { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); padding: var(--ha-space-1, 4px) 0 var(--ha-space-2, 8px); }
.lmap { display: inline-flex; align-items: center; height: 24px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px); background: var(--secondary-background-color);
  font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); white-space: nowrap; }
.lmap i { width: 8px; height: 8px; margin-right: var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-circle, 50%); }
.lmap.q0 { background: var(--lv-q0-bg); color: var(--lv-q0-fg); }
.lmap.q1 { background: var(--lv-q1-bg); color: var(--lv-q1-fg); }
.lmap.q2 { background: var(--lv-q2-bg); color: var(--lv-q2-fg); }
.lmap.q3 { background: var(--lv-q3-bg); color: var(--lv-q3-fg); }
.lmap.q4 { background: var(--lv-q4-bg); color: var(--lv-q4-fg); }
.gd { display: flex; flex-direction: column; gap: var(--ha-space-4, 16px); }
.gd-controls { margin: 0; padding: var(--ha-space-5, 20px); display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-6, 24px) var(--ha-space-8, 32px); }
.gd-main { display: flex; align-items: center; gap: var(--ha-space-4, 16px); flex: 1 1 380px; min-width: 0; }
.gd-power { width: 72px; height: 72px; flex: none; border-radius: var(--ha-border-radius-circle, 50%); border: 1.5px solid var(--divider-color);
  background: transparent; color: var(--secondary-text-color); display: inline-flex; align-items: center;
  justify-content: center; cursor: pointer; padding: 0; }
.gd-power svg { width: 30px; height: 30px; }
.gd-power.on { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
.gd-state { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); min-width: 0; }
.gd-state .hint { margin: 0; }
.gd-title { font-size: var(--ha-font-size-2xl, 24px); font-weight: var(--ha-font-weight-medium, 500); }
.gd-segs { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); margin-top: var(--ha-space-2, 8px); }
.gd-tv { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); margin-top: 2px; }
.gd-tv b { font-size: var(--ha-font-size-2xl, 24px); font-weight: var(--ha-font-weight-medium, 500); }
.gd-tv span { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.gd-dot { width: 8px; height: 8px; border-radius: var(--ha-border-radius-circle, 50%); flex: none; background: var(--divider-color); display: inline-block; }
.gd-dot.q0 { background: var(--lv-q0); } .gd-dot.q1 { background: var(--lv-q1); }
.gd-dot.q2 { background: var(--lv-q2); } .gd-dot.q3 { background: var(--lv-q3); }
.gd-dot.q4 { background: var(--lv-q4); }
.gd-dot.cadr { background: var(--lv-cadr); }
.gd-note { margin: -8px var(--ha-space-1, 4px) 0; }
.gd > .gd-wide { flex: none; }
/* the room page's top: temperature, humidity, air quality */
.rt-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); gap: var(--ha-space-4, 16px); }
.rt-card { position: relative; margin: 0; padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px); display: flex; flex-direction: column; gap: var(--ha-space-4, 16px); min-width: 0; }
.rt-card h2 { font-size: var(--ha-font-size-m, 14px); line-height: 20px; }
.rt-val { position: absolute; top: 14px; right: 20px; display: flex; align-items: flex-start; gap: var(--ha-space-1, 4px); line-height: 1; }
.rt-val b { font-size: var(--ha-font-size-5xl, 40px); font-weight: var(--ha-font-weight-bold, 700); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.rt-unit { display: flex; flex-direction: column; align-items: center; gap: 2px; margin-top: var(--ha-space-1, 4px); }
.rt-unit > span { font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); }
.rt-trend { display: inline-flex; flex: none; }
.rt-trend svg { width: 20px; height: 20px; }
.rt-word .rt-trend svg { width: 16px; height: 16px; }
.rt-trend.t-temperature { color: var(--lv-temp); } .rt-trend.t-humidity { color: var(--lv-hum); }
.rt-trend.t-pm25.up { color: var(--lv-q3); } .rt-trend.t-pm25.down { color: var(--lv-q0); }
.rt-end { margin-left: auto; align-self: flex-start; font-size: var(--ha-font-size-s, 12px); }
.rt-pm { margin-left: auto; align-self: flex-start; display: flex; align-items: flex-start; gap: var(--ha-space-2, 8px); line-height: 1; }
.rt-pm-l { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); padding-top: 2px; }
.rt-pm-v { display: flex; flex-direction: column; align-items: flex-end; gap: var(--ha-space-1, 4px); white-space: nowrap; }
.rt-pm-v b { font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-bold, 700); font-variant-numeric: tabular-nums; }
.rt-pm-v small { font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color); }
.rt-aq { position: absolute; top: 16px; right: 20px; display: flex; flex-direction: column; align-items: flex-end; gap: var(--ha-space-2, 8px); }
.rt-segs { display: flex; gap: var(--ha-space-1, 4px); }
.rt-segs i { width: 18px; height: 6px; border-radius: var(--ha-border-radius-sm, 4px); }
.rt-segs i.q0 { background: var(--lv-q0); } .rt-segs i.q1 { background: var(--lv-q1); }
.rt-segs i.q2 { background: var(--lv-q2); } .rt-segs i.q3 { background: var(--lv-q3); }
.rt-segs i.q4 { background: var(--lv-q4); }
.rt-segs i.dim { opacity: 0.22; }
.rt-src { margin-top: -12px; font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); align-self: flex-start; }
.rt-word { display: flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.rt-row { display: flex; align-items: center; gap: var(--ha-space-3, 12px); min-height: 40px; }
.rt-ico { width: 40px; height: 40px; border-radius: var(--ha-border-radius-lg, 12px); flex: none; display: inline-flex; align-items: center;
  justify-content: center; background: color-mix(in srgb, currentColor 14%, transparent); }
.rt-ico svg { width: 22px; height: 22px; }
.rt-ico.c-temp { color: var(--lv-temp); } .rt-ico.c-hum { color: var(--lv-hum); } .rt-ico.c-air { color: var(--lv-accent-text); }
.rt-state { display: flex; flex-direction: column; gap: var(--ha-space-1, 4px); min-width: 0; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.rt-sub { display: flex; align-items: center; min-height: 12px; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-normal, 400); color: var(--secondary-text-color); }
.rt-sub .lvl i { width: 16px; height: 6px; }
.rt-ctl { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); min-height: 32px; margin-top: auto; font-size: var(--ha-font-size-m, 14px); }
.rt-ctl b { font-weight: var(--ha-font-weight-medium, 500); }
.rt-ctl .muted b { color: var(--primary-text-color); }
.rt-ctl .segs { display: flex; flex: 1 1 auto; flex-wrap: nowrap; }
.rt-ctl .seg { flex: 1; padding: 0 var(--ha-space-2, 8px); }
.rt-ctl .stepper .val { min-width: 80px; }
/* cards that fold, and the devices by kind */
.fold-head { width: 100%; display: flex; align-items: center; gap: var(--ha-space-3, 12px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px) var(--ha-space-3, 12px); border: 0; background: none;
  color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fold-head h2 { margin-right: auto; }
.fold-head .hint { margin: 0; }
.fold-chev { display: inline-flex; color: var(--secondary-text-color); transition: transform var(--ha-animation-duration-normal, 250ms); }
.fold-chev svg { width: 20px; height: 20px; }
.fold-head[aria-expanded="false"] .fold-chev { transform: rotate(-90deg); }
.gd-grp { width: 100%; display: flex; align-items: center; padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-2, 8px); border: 0;
  border-top: 1px solid var(--divider-color); background: none; cursor: pointer; font: inherit; font-size: var(--ha-font-size-s, 12px);
  font-weight: var(--ha-font-weight-medium, 500); text-align: left; color: var(--secondary-text-color); text-transform: uppercase; letter-spacing: 0.04em; }
.gd-grp .fold-chev { margin-left: auto; }
.gd-grp .fold-chev svg { width: 16px; height: 16px; }
.gd-grp[aria-expanded="false"] .fold-chev { transform: rotate(-90deg); }
.gd-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: var(--ha-space-2, 8px);
  padding: var(--ha-space-1, 4px) var(--ha-space-5, 20px) var(--ha-space-4, 16px); }
.dcard.plain { cursor: default; }
.dcard.plain:hover { border-color: var(--divider-color); box-shadow: none; }
.dc-target .step { width: 30px; height: 30px; font-size: var(--ha-font-size-l, 16px); }
.dc-target .val { min-width: 74px; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.st-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: var(--ha-space-2, 8px); padding: 0 var(--ha-space-5, 20px) var(--ha-space-4, 16px); }
.st-grid + .st-grid { margin-top: -8px; }
.st-tile { display: flex; align-items: flex-start; gap: var(--ha-space-2, 8px); min-width: 0; padding: var(--ha-space-2, 8px) var(--ha-space-3, 12px); border: 1px solid var(--divider-color);
  border-radius: var(--ha-border-radius-lg, 12px); background: var(--card-background-color, #fff); color: var(--primary-text-color); font: inherit;
  text-align: left; cursor: pointer; }
.st-tile:hover { border-color: color-mix(in srgb, var(--primary-color) 40%, var(--divider-color)); }
.st-tile.on { border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
.st-ico { width: 28px; height: 28px; border-radius: var(--ha-border-radius-md, 8px); flex: none; display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--c) 14%, transparent); color: var(--c); }
.st-ico svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.st-name { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.st-nl { display: flex; align-items: center; gap: var(--ha-space-2, 8px); min-width: 0; }
.st-lbl { min-width: 0; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); line-height: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.st-how { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.st-range { min-height: 12px; font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color); font-variant-numeric: tabular-nums;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.st-val { display: flex; align-items: flex-start; margin-left: auto; line-height: 1; white-space: nowrap; }
.st-val b { font-size: var(--ha-font-size-2xl, 24px); font-weight: var(--ha-font-weight-bold, 700); letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }
.st-val sup { margin-left: 2px; font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color); line-height: var(--ha-line-height-condensed, 1.2); }
.st-val.below { flex-direction: column; align-items: flex-end; gap: 2px; }
.st-val.below sup { margin-left: 0; font-size: var(--ha-font-size-xs, 10px); }
.st-val.word b { max-width: 120px; font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-bold, 700); line-height: var(--ha-line-height-condensed, 1.2); white-space: normal; text-align: right; }
.info { display: inline-flex; vertical-align: middle; margin-left: var(--ha-space-1, 4px); color: var(--secondary-text-color); cursor: help; }
.info svg { width: 16px; height: 16px; fill: currentColor; }
.st-tile.calc { cursor: default; background: color-mix(in srgb, var(--primary-color) 5%, transparent); }
.st-detail { margin: 0 var(--ha-space-5, 20px) var(--ha-space-4, 16px); border: 1px solid var(--divider-color); border-radius: var(--ha-border-radius-lg, 12px); overflow: hidden; }
.st-dh { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); padding: var(--ha-space-2, 8px) var(--ha-space-3, 12px); background: var(--lv-track); font-size: var(--ha-font-size-m, 14px); }
.st-dh b { font-weight: var(--ha-font-weight-medium, 500); }
.st-dh .hint { margin: 0; }
.st-row { display: flex; align-items: center; gap: var(--ha-space-2, 8px); padding: var(--ha-space-2, 8px) var(--ha-space-3, 12px); border-top: 1px solid var(--divider-color); font-size: var(--ha-font-size-m, 14px); }
.st-row > span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.st-row b { min-width: 70px; text-align: right; font-weight: var(--ha-font-weight-medium, 500); }
.st-row.off { color: var(--secondary-text-color); }
.gd-grp > span:not(.fold-chev) { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 16px; margin-left: var(--ha-space-2, 8px);
  padding: 0 var(--ha-space-1, 4px); border-radius: var(--ha-border-radius-pill, 9999px); background: var(--lv-track); font-size: var(--ha-font-size-xs, 10px); letter-spacing: 0; }
/* the room page's two charts */
.hist-sec + .hist-sec { margin-top: var(--ha-space-3, 12px); padding-top: var(--ha-space-3, 12px); border-top: 1px solid var(--divider-color); }
.hist-sub { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); margin-bottom: var(--ha-space-2, 8px); }
.hist-sub h3 { margin: 0 auto 0 0; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); }
.hist-groups:not(.hist) { margin: 0 var(--ha-space-5, 20px) var(--ha-space-2, 8px); }
.sw.c-temp, .sw.c-voc, .sw.c-co2 { height: 0; border-radius: 0; width: 14px; background: none; border-top: 2px solid; }
.sw.c-temp { border-color: var(--lv-temp); } .sw.c-voc { border-color: var(--lv-voc); } .sw.c-co2 { border-color: var(--lv-co2); }
.tip-name { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); }
.hist-plot .line.c-temp { stroke: var(--lv-temp); } .hist-plot .line.c-voc { stroke: var(--lv-voc); }
.hist-plot .line.c-co2 { stroke: var(--lv-co2); }
.hist-plot .area.c-hum { fill: var(--lv-hum); fill-opacity: 0.08; }
.ytick.c-temp { color: var(--lv-temp); } .ytick.c-co2 { color: var(--lv-co2); } .ytick.c-voc { color: var(--lv-voc); }
.gd .history { margin: 0; }
.gd-cols { display: flex; flex-wrap: wrap; gap: var(--ha-space-4, 16px); align-items: flex-start; }
.gd-card { margin: 0; overflow: hidden; min-width: 0; }
.gd-wide { flex: 999 1 600px; }
.gd-side { flex: 1 1 300px; }
.gd-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--ha-space-3, 12px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px) var(--ha-space-2, 8px); }
.gd-head h2 { margin: 0; font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); }
.gd-head .hint { margin: 2px 0 0; }
.gd-xrow { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-3, 12px); padding: var(--ha-space-3, 12px) var(--ha-space-5, 20px);
  border-top: 1px solid var(--divider-color); }
.sw.c-pm1 { background: var(--lv-pm1); } .sw.c-pm10 { background: var(--lv-pm10); }
.sw.c-hum { height: 0; border-radius: 0; width: 14px; background: none; border-top: 2px dashed var(--lv-hum); }
.hist-plot .line.c-hum { stroke: var(--lv-hum); }
.ytick.c-hum { color: var(--lv-hum); }
.sw.c-pm1, .sw.c-pm10 { height: 0; border-radius: 0; width: 14px; border-top: 2px solid; background: none; }
.sw.c-pm1 { border-color: var(--lv-pm1); } .sw.c-pm10 { border-color: var(--lv-pm10); }
.hist-plot .line.c-pm1 { stroke: var(--lv-pm1); } .hist-plot .line.c-pm10 { stroke: var(--lv-pm10); }
.ytick.c-pm1, .ytick.c-pm10 { color: var(--lv-accent-text); }
.now-head { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-3, 12px); margin: -8px -8px 0 0; }
.play { width: 40px; height: 40px; padding: 0; border-radius: var(--ha-border-radius-circle, 50%); border: 0; background: var(--primary-color);
  color: var(--text-primary-color, #fff); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none; }
.play svg { width: 20px; height: 20px; }
.play:hover:not(:disabled) { filter: brightness(1.08); }
.play:disabled { opacity: 0.4; cursor: not-allowed; }
.err-line { padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-3, 12px); font-size: var(--ha-font-size-m, 14px); color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); }
.now { padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px); }
.now-k { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); text-transform: uppercase; letter-spacing: 0.04em; }
.now-title { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ha-space-3, 12px);
  margin-top: var(--ha-space-2, 8px); font-size: var(--ha-font-size-2xl, 24px); font-weight: var(--ha-font-weight-medium, 500); }
.now-reason { font-size: var(--ha-font-size-m, 14px); color: var(--secondary-text-color); margin-top: var(--ha-space-2, 8px); }
.now-h { margin-top: var(--ha-space-4, 16px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); }
.now-row { display: flex; justify-content: space-between; gap: var(--ha-space-3, 12px); padding: var(--ha-space-2, 8px) 0; border-bottom: 1px solid var(--divider-color); font-size: var(--ha-font-size-m, 14px); }
.now-row > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.now-row b { font-weight: var(--ha-font-weight-medium, 500); white-space: nowrap; }
.now-row > span:last-child { flex: none; white-space: nowrap; }
.now-row .hint { display: inline; margin: 0; }
.ged .sec-head { flex-wrap: wrap; }
.ged .segs { flex-wrap: nowrap; }
@media (max-width: 900px) {
  .ged-aside { position: static; }
}
@media (max-width: 600px) {
  .stype { flex-wrap: wrap; }
  .stype-label { width: auto; padding-top: 0; }
  .mem { padding: var(--ha-space-2, 8px) var(--ha-space-4, 16px); }
  .tags { display: none; }
  .grid-tbl { grid-template-columns: minmax(84px, 1fr) repeat(var(--cols), minmax(48px, auto)); min-width: 0; }
  .grid-tbl > div { padding: var(--ha-space-2, 8px) var(--ha-space-1, 4px); }
  .grid-tbl > .gl { padding-left: var(--ha-space-4, 16px); white-space: normal; }
  .grid-tbl .num { width: 50px; padding: 0 var(--ha-space-1, 4px); }
}

@media (max-width: 600px) {
  .hero-controls { align-items: flex-start; flex-basis: 100%; }
  .power:not(.small) { width: 60px; height: 60px; }
  .tiles { flex-basis: 100%; }
  .hist-head h2 { flex-basis: 100%; }
  .setting { flex-wrap: wrap; }
  .s-control { max-width: 100%; }
  .slider input { width: 120px; }
}

@media (max-width: 1100px) {
  .tb-btn span { display: none; }
  .tb-btn { width: 40px; padding: 0; }
  table, tbody { display: block; }
  thead { display: none; }
  tr { display: grid; grid-template-columns: 1fr 1fr; gap: var(--ha-space-2, 8px) var(--ha-space-4, 16px);
    padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px); border-bottom: 1px solid var(--divider-color); }
  tbody tr:last-child { border-bottom: none; }
  tr.has-update { box-shadow: inset 3px 0 0 var(--warning-color, #ffa600); }
  tr.has-update td:first-child { box-shadow: none; }
  td { display: block; padding: 0 !important; border: none; }
  td[data-label]::before { content: attr(data-label); display: block; font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color); margin-bottom: 1px; }
  td.device { grid-column: 1 / -1; }
  td.device::before { display: none !important; }
  tr.kind-row { display: block; padding: var(--ha-space-2, 8px) var(--ha-space-4, 16px); }
  tr.kind-row td { padding: 0 !important; background: none; }
  td.device .name { font-size: var(--ha-font-size-l, 16px); }
  td.actions { grid-column: 1 / -1; text-align: left; display: flex; gap: var(--ha-space-2, 8px); margin-top: var(--ha-space-1, 4px); }
  td.actions .btn { margin: 0; flex: 1; }
}
@media (max-width: 420px) {
  .content { padding: var(--ha-space-2, 8px); }
  tr { grid-template-columns: 1fr; }
}
@media (max-width: 600px) {
  .wz-label { display: none; }
  .wz-dot { width: 24px; height: 24px; font-size: var(--ha-font-size-s, 12px); }
  .wz-steps li::before { top: 11px; left: calc(-50% + 14px); right: calc(50% + 14px); }
  .wz-now { display: block; text-align: center; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); color: var(--lv-accent-text); margin-top: var(--ha-space-2, 8px); }
}
.inp.err { border-color: var(--error-color, #db4437); }
.inp[readonly] { opacity: 0.7; }
.wz-msg.bad, .hint.bad { color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); }
.dev-tile.photo { position: relative; overflow: hidden; }
.dev-tile.photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.dev-tile.photo .dev-img, .dev-tile.md .dev-img, .dev-tile.lg .dev-img, .dev-tile.xl .dev-img { width: 60%; height: 60%; }
.dev-tile.sm { width: 56px; height: 56px; }
.dev-tile.md { width: 72px; height: 72px; }
.dev-tile.lg { width: 88px; height: 88px; }
.dev-tile.xl { width: 120px; height: 120px; border-radius: var(--ha-border-radius-xl, 16px); }
/* on: a ring in the theme colour, the photo covers the tile's own tint */
.dcard.on .dev-tile.photo { box-shadow: 0 0 0 2px var(--primary-color); }
.dev-tile.hero-photo { width: 72px; height: 72px; border-radius: var(--ha-border-radius-xl, 16px); }
.big-icon.ok svg { color: var(--ha-color-on-success-normal, var(--success-color, #43a047)); }
@media (max-width: 600px) {
  .wz-dl { grid-template-columns: 1fr; gap: 2px 0; }
  .wz-dl dd { margin-bottom: var(--ha-space-2, 8px); }
}
/* custom sections and their editor */
.sec-add { display: flex; align-items: center; justify-content: space-between; gap: var(--ha-space-3, 12px); padding: var(--ha-space-4, 16px) var(--ha-space-5, 20px); border-style: dashed; }
.sec-editor { padding-bottom: var(--ha-space-3, 12px); }
.sec-editor > .sec-title, .sec-editor > select, .sec-editor > .hint, .sec-editor > .bad { margin: var(--ha-space-2, 8px) var(--ha-space-5, 20px); }
.sec-editor > select { display: block; }
.sec-row { display: grid; grid-template-columns: minmax(140px, 1.2fr) 1fr 1.4fr auto; gap: var(--ha-space-2, 8px); align-items: center;
  padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px); border-top: 1px solid var(--divider-color); }
.sr-name { font-size: var(--ha-font-size-m, 14px); display: flex; flex-direction: column; min-width: 0; }
.sr-name code { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; }
.sr-move { display: flex; gap: var(--ha-space-1, 4px); }
.sec-actions { display: flex; align-items: center; gap: var(--ha-space-2, 8px); padding: var(--ha-space-2, 8px) var(--ha-space-5, 20px) var(--ha-space-1, 4px); }
.sec-actions .grow { flex: 1; }
@media (max-width: 700px) {
  .sec-row { grid-template-columns: 1fr auto; }
  .sec-row .inp { grid-column: 1 / -1; }
}
/* a line swatch as its line is drawn: after each colour's own rule */
.sw.sw.solid { border-top-style: solid; }
.sw.sw.dashed { border-top-style: dashed; }
/* the schedule: the room page's strip and the Schedule page */
.tb-switch { margin-right: var(--ha-space-2, 8px); }
/* on the coloured toolbar: a light track */
.toolbar .switch { background: color-mix(in srgb, var(--app-header-text-color, #fff) 30%, transparent); }
.toolbar .switch.on { background: color-mix(in srgb, var(--app-header-text-color, #fff) 90%, transparent); }
.toolbar .switch.on span { background: var(--primary-color); }
.sc-tt { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-1, 4px) var(--ha-space-2, 8px); }
.sc-tt .pill { height: 22px; }
.sc-strip { padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px); display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-4, 16px); }
.sc-text { display: flex; flex-direction: column; gap: var(--ha-space-1, 4px); flex: 1 1 280px; min-width: 0; }
.sc-line { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); }
.sc-grp { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-1, 4px) var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); }
.sc-grp b { font-weight: var(--ha-font-weight-medium, 500); }
.sc-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px); margin-left: auto; }
.sc-actions svg { width: 18px; height: 18px; fill: currentColor; }
.sc-en { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); }
.sc-busy { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); color: var(--secondary-text-color); }
.toolbar .sc-busy { color: inherit; }
.sc-link { border: 0; background: transparent; color: var(--lv-accent-text); font: inherit; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500);
  cursor: pointer; padding: 2px var(--ha-space-1, 4px); text-decoration: underline; }
.sc-card { padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px); display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); }
.sc-card h2 { margin: 0; font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); }
.sc-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-3, 12px); }
.sc-row .hint { margin: 0; }
.sc-row svg { width: 18px; height: 18px; fill: currentColor; }
.sc-grow { flex: 1 1 240px; min-width: 0; }
.sc-ticks, .sc-wrow { display: grid; grid-template-columns: 60px minmax(0, 1fr) 28px; gap: var(--ha-space-2, 8px); align-items: center; }
.sc-ticks { padding: 0 var(--ha-space-2, 8px); }
.sc-ticks > div { display: flex; justify-content: space-between; font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color);
  font-variant-numeric: tabular-nums; }
.sc-wrow { padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-lg, 12px); border: 0; background: transparent; width: 100%; font: inherit;
  color: inherit; text-align: left; cursor: pointer; }
.sc-wrow:hover { background: color-mix(in srgb, var(--primary-text-color) 4%, transparent); }
.sc-wrow.on { background: color-mix(in srgb, var(--primary-color) 10%, transparent); box-shadow: inset 0 0 0 1.5px var(--primary-color); }
.sc-wday { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.sc-wbar { position: relative; display: flex; height: 28px; border-radius: var(--ha-border-radius-md, 8px); overflow: hidden; background: var(--lv-track); }
.sc-wbar.off { opacity: 0.45; }
.sc-wseg { display: flex; align-items: center; padding: 0 var(--ha-space-2, 8px); min-width: 0; overflow: hidden; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500);
  white-space: nowrap; color: var(--text-primary-color, #fff); box-shadow: inset -1px 0 0 rgba(0, 0, 0, 0.22); }
.sc-now { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--error-color, #db4437); }
.sc-wcnt { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); text-align: right; }
.sc-legend { display: flex; flex-wrap: wrap; gap: var(--ha-space-1, 4px) var(--ha-space-4, 16px); font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px) 0; }
.sc-legend i { display: inline-block; width: 10px; height: 10px; border-radius: var(--ha-border-radius-sm, 4px); margin-right: var(--ha-space-2, 8px); vertical-align: -1px; }
.sc-wrow.def { margin-bottom: var(--ha-space-2, 8px); }
.sc-wrow.def .sc-wday { font-weight: var(--ha-font-weight-bold, 700); }
.sc-dtags { display: grid; grid-template-columns: 60px minmax(0, 1fr) 28px; gap: var(--ha-space-2, 8px); align-items: center; padding: 0 var(--ha-space-2, 8px); }
.sc-dlab { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); line-height: var(--ha-line-height-condensed, 1.2); }
.sc-dtlist { display: flex; flex-wrap: wrap; gap: var(--ha-space-1, 4px); }
.sc-dtlist .hint { margin: 0; }
.sc-dtg { height: 28px; flex: 1 1 0; min-width: 44px; max-width: 80px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px); border: 0; cursor: pointer;
  background: var(--lv-track); color: var(--primary-text-color); font: inherit; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); }
.sc-dtg.on { background: var(--primary-color); color: var(--text-primary-color, #fff); }
.sc-follow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-3, 12px); padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px); border-radius: var(--ha-border-radius-lg, 12px); background: var(--lv-track); }
.sc-follow > .sc-grow { flex: 1 1 280px; min-width: 0; }
.sc-follow b { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.sc-follow .hint { margin: var(--ha-space-1, 4px) 0 0; }
.sc-slots { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); }
.sc-slot { padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px); display: flex; flex-direction: column; gap: var(--ha-space-3, 12px); border-left: 4px solid var(--c); }
.sc-sh { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-4, 16px); }
.sc-st { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 220px; }
.sc-st b { font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500); font-variant-numeric: tabular-nums; }
.sc-st .hint { margin: 0; }
.sc-times { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-1, 4px); font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.sc-times b { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-text-color); min-width: 42px; text-align: center;
  font-variant-numeric: tabular-nums; }
.sc-times .step, .sc-ctl .step { width: 30px; height: 30px; font-size: var(--ha-font-size-l, 16px); }
.sc-times > span:not(:first-child) { margin-left: var(--ha-space-2, 8px); }
.sc-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: var(--ha-space-3, 12px) var(--ha-space-7, 28px); }
.sc-part { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); min-width: 0; }
.sc-ph { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.sc-ctl { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px); }
.sc-ctl .stepper .val { min-width: 52px; }
.sc-add { min-height: 48px; display: flex; align-items: center; justify-content: center; gap: var(--ha-space-2, 8px); border: 1px dashed var(--divider-color);
  border-radius: var(--ha-border-radius-lg, 12px); background: transparent; color: var(--lv-accent-text); font: inherit; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); cursor: pointer; }
.sc-add:disabled { opacity: 0.5; cursor: default; }
.sc-add .hint { margin: 0; }
.sc-add svg, .sc-del svg { width: 18px; height: 18px; fill: currentColor; }
.sc-del { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; border-radius: var(--ha-border-radius-circle, 50%); border: 0;
  background: transparent; color: var(--secondary-text-color); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.sc-slot { position: relative; }
.sc-slot.del .sc-sh { padding-right: var(--ha-space-9, 36px); }
.sc-badge { flex: none; align-self: flex-start; margin-top: 1px; background: var(--lv-track); color: var(--secondary-text-color); }
.sc-badge.fol { background: color-mix(in srgb, var(--success-color, #43a047) 15%, transparent); color: var(--ha-color-on-success-normal, var(--success-color, #43a047)); }
.sc-badge.fol i { background: var(--success-color, #43a047); }
.sc-badge.ovr { background: var(--lv-q2-bg); color: var(--lv-q2-fg); }
.sc-badge.ovr i { background: var(--lv-q2); }
/* a narrow week: the start time only on the long slots */
.sc-wbar { container-type: inline-size; }
@container (max-width: 480px) { .sc-wseg.short { font-size: 0; padding: 0; } }
.sc-del:hover { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
.sc-chip { display: inline-flex; align-items: center; height: 22px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px); font-size: var(--ha-font-size-s, 12px);
  background: var(--lv-track); color: var(--secondary-text-color); }
.sc-def, .sc-rule { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px); border-radius: var(--ha-border-radius-lg, 12px);
  border: 1px solid var(--divider-color); }
.sc-def { background: var(--lv-track); border-color: transparent; }
.sc-def.now, .sc-rule.now { box-shadow: inset 0 0 0 1.5px var(--primary-color); }
.sc-ch { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); }
.sc-ch b { font-weight: var(--ha-font-weight-medium, 500); }
.sc-ch .hint { margin: 0; }
.sc-dtag { height: 22px; background: var(--card-background-color, #fff); color: var(--primary-text-color); }
.sc-nowtag { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-color); }
.sc-end { margin-left: auto; }
.sc-cg { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); }
.sc-cg .sc-ph { min-width: 88px; }
.sc-part > .hint { margin: 0; }
.sc-part > .hint b { font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-text-color); }
.sc-addc { min-height: 40px; }
.sc-cn { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: var(--ha-border-radius-circle, 50%); font-size: var(--ha-font-size-s, 12px);
  background: var(--lv-track); color: var(--secondary-text-color); }
.sc-pl { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.sc-pl svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; }
/* the window and presence in one row, in the columns of the groups below */
.sc-dims { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: var(--ha-space-2, 8px) var(--ha-space-7, 28px); }
.sc-dim { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); }
.sc-dim .sc-pl { min-width: 88px; }
.sc-dim .hint { margin: 0; }
.sc-mv { display: inline-flex; align-items: center; gap: var(--ha-space-1, 4px); }
.sc-mv .step svg { width: 16px; height: 16px; }
.sc-warn { align-self: flex-start; font-size: var(--ha-font-size-s, 12px); padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-lg, 12px);
  color: var(--ha-color-on-warning-normal, var(--warning-color, #b26a00)); background: color-mix(in srgb, var(--warning-color, #ffa600) 10%, transparent); }
/* Tessera style (the room's card and page): the disc is the power; the tracks
   pick Auto (its keys) or a level, the level Auto runs at lit softly */
.tk-ctl { display: flex; align-items: flex-start; gap: var(--ha-space-2, 8px); align-self: stretch; flex: 1 1 100%; min-width: 0; }
.tk-ctl.dim { opacity: 0.4; pointer-events: none; }
.tk-disc { width: 44px; height: 44px; border-radius: var(--ha-border-radius-circle, 50%); border: 0; padding: 0; flex: none; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--primary-color) 16%, transparent); color: var(--lv-accent-text); }
.tk-disc svg { width: 22px; height: 22px; fill: currentColor; }
.tk-disc.h { background: color-mix(in srgb, var(--lv-hum) 16%, transparent); color: var(--lv-hum); }
.tk-disc.t { background: color-mix(in srgb, var(--lv-temp) 14%, transparent); color: var(--lv-temp); }
.tk-disc.off { background: var(--lv-track); color: var(--secondary-text-color); }
.tk-trks { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); flex: 1; min-width: 0; }
.tk-trk { display: flex; align-items: center; gap: var(--ha-space-1, 4px); padding: var(--ha-space-1, 4px); border-radius: var(--ha-border-radius-pill, 9999px); background: var(--lv-track);
  flex: 1 1 210px; min-width: 0; box-sizing: border-box; }
.tk-trk.off .tk-sg, .tk-trk.off .tk-lab { opacity: 0.55; }
.tk-lab { flex: none; padding: 0 var(--ha-space-1, 4px) 0 var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); }
.tk-sg { flex: 1; min-width: 0; height: 34px; padding: 0 var(--ha-space-2, 8px); border: 0; border-radius: var(--ha-border-radius-pill, 9999px); background: transparent;
  color: var(--primary-text-color); font: inherit; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); cursor: pointer; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; }
.tk-sg:hover { background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
.tk-sg.soft { background: color-mix(in srgb, var(--primary-color) 26%, transparent); }
.tk-sg.on { background: var(--primary-color); color: var(--text-primary-color, #fff); }
.tk-sg.ton { background: var(--lv-temp); color: var(--text-primary-color, #fff); }
.tk-tb { width: 30px; height: 30px; border-radius: var(--ha-border-radius-circle, 50%); border: 0; padding: 0; flex: none; cursor: pointer;
  background: var(--card-background-color, #fff); box-shadow: var(--ha-box-shadow-s, 0 1px 2px rgba(0, 0, 0, 0.14)); color: var(--primary-text-color);
  font-size: var(--ha-font-size-l, 16px); line-height: 1; }
.tk-tb:disabled { opacity: 0.4; cursor: default; }
.tk-trk.modes { flex: 0 1 auto; }
.tk-trk.modes .tk-sg { flex: 1 0 auto; padding: 0 var(--ha-space-3, 12px); }
.tk-trk.tight .tk-sg { padding: 0 var(--ha-space-1, 4px); }

/* keyboard focus: the design guidelines' ring, on every control */
:where(button, a, input, select, textarea, [tabindex], [role="button"]):focus-visible {
  outline: 2px solid var(--ha-color-focus, var(--primary-color)); outline-offset: 2px; }

/* a confirmation: ha-dialog's look, 320 px wide */
.dlg { width: min(320px, calc(100vw - 32px)); box-sizing: border-box; padding: 0; border: 0;
  border-radius: var(--ha-border-radius-3xl, 24px); background: var(--card-background-color, #fff);
  color: var(--primary-text-color); font-family: inherit;
  box-shadow: var(--ha-box-shadow-l, 0 8px 24px rgba(0, 0, 0, 0.24)); }
.dlg::backdrop { background: rgba(0, 0, 0, 0.32); }
.dlg-h { margin: 0; padding: var(--ha-space-6, 24px) var(--ha-space-6, 24px) 0; font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-medium, 500); line-height: var(--ha-line-height-condensed, 1.2); }
.dlg-text { margin: 0; padding: var(--ha-space-4, 16px) var(--ha-space-6, 24px) var(--ha-space-6, 24px); font-size: var(--ha-font-size-m, 14px); line-height: var(--ha-line-height-normal, 1.6); color: var(--secondary-text-color); }
.dlg-foot { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: var(--ha-space-3, 12px); padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px) var(--ha-space-4, 16px); }
.dlg-btn { height: 40px; padding: 0 var(--ha-space-4, 16px); border-radius: var(--ha-border-radius-pill, 9999px); border: 0; font: inherit; font-size: var(--ha-font-size-m, 14px);
  font-weight: var(--ha-font-weight-medium, 500); cursor: pointer; background: none; color: var(--primary-color); }
.dlg-btn:hover { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
.dlg-btn.danger { background: var(--ha-color-fill-danger-loud-resting, #b3261e); color: var(--ha-color-on-danger-loud, #fff); }
.dlg-btn.main { background: var(--primary-color); color: var(--text-primary-color, #fff); }
.dlg-btn.danger:hover, .dlg-btn.main:hover { filter: brightness(0.92); }

/* reduced motion: no animation and no transition runs */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 1ms !important; animation-iteration-count: 1 !important;
    transition-duration: 1ms !important; scroll-behavior: auto !important; }
}
`;

customElements.get("room-climate-panel") || customElements.define("room-climate-panel", RoomClimatePanel);
