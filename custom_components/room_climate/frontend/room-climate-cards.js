// Room Climate dashboard cards. Loaded on every Home Assistant page by the
// integration (no resource to add): custom:room-climate-purifier-card,
// custom:room-climate-room-card, custom:room-climate-group-card,
// custom:room-climate-humidifier-card and custom:room-climate-list-card. Moved from Levoit ESPHome: they also answer
// to its names (custom:levoit-purifier-card and so on), so dashboards made
// with those keep working.
//
// The cards read entity states and call fan and humidifier services only.
// Which entities belong to a purifier (PM2.5, AQI, CADR, filter, its room),
// a room (its fan, humidifier and sensors, its devices) and a humidifier (its
// fan, target, mist and tank) comes once from room_climate/cards, which any
// user may call.

const DOC_URL = "https://github.com/tuct/room-climate-ha/blob/main/docs/cards.md";

const ICONS = {
  purifier:
    "M16,2H8A2,2 0 0,0 6,4V20A2,2 0 0,0 8,22H16A2,2 0 0,0 18,20V4A2,2 0 0,0 16,2M12,4A2,2 0 0,1 14,6A2,2 0 0,1 12,8A2,2 0 0,1 10,6A2,2 0 0,1 12,4M16,20H8V18H16V20M16,16H8V14H16V16M16,12H8V10H16V12Z",
  power:
    "M16.56,5.44L15.11,6.89C16.84,7.94 18,9.83 18,12A6,6 0 0,1 12,18A6,6 0 0,1 6,12C6,9.83 7.16,7.94 8.88,6.88L7.44,5.44C5.36,6.88 4,9.28 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12C20,9.28 18.64,6.88 16.56,5.44M13,3H11V13H13",
  group:
    "M20,16V4H8V16H20M22,16A2,2 0 0,1 20,18H8C6.89,18 6,17.1 6,16V4C6,2.89 6.89,2 8,2H20A2,2 0 0,1 22,4V16M16,20V22H4A2,2 0 0,1 2,20V7H4V20H16Z",
  filter:
    "M14,12V19.88C14.04,20.18 13.94,20.5 13.71,20.71C13.32,21.1 12.69,21.1 12.3,20.71L10.29,18.7C10.06,18.47 9.96,18.16 10,17.87V12H9.97L4.21,4.62C3.87,4.19 3.95,3.56 4.38,3.22C4.57,3.08 4.78,3 5,3H19C19.22,3 19.43,3.08 19.62,3.22C20.05,3.56 20.13,4.19 19.79,4.62L14.03,12H14Z",
  chevron: "M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z",
  home: "M10,20V14H14V20H19V12H22L12,3L2,12H5V20H10Z",
  // mdi:thermometer
  thermometer: "M15 13V5A3 3 0 0 0 9 5V13A5 5 0 1 0 15 13M12 4A1 1 0 0 1 13 5V8H11V5A1 1 0 0 1 12 4Z",
  // a humidifier: its body with a drop and a slot cut out (evenodd)
  humidifier:
    "M7,3H17A3,3 0 0,1 20,6V18A3,3 0 0,1 17,21H7A3,3 0 0,1 4,18V6A3,3 0 0,1 7,3M12,6C10.5,8 9,9.8 9,11.5A3,3 0 0,0 15,11.5C15,9.8 13.5,8 12,6M8,16V18H16V16H8Z",
  drop: "M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z",
  minus: "M19,13H5V11H19V13Z",
  plus: "M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z",
};
const EVENODD = new Set(["humidifier"]);
const icon = (name, cls = "") =>
  `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"${
    EVENODD.has(name) ? ' fill-rule="evenodd"' : ""
  }></path></svg>`;

// a purifier's product photo (tuct/levoit), over its icon
const photoImg = (url) => (url ? `<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "");
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

const usable = (st) => Boolean(st) && st.state !== "unavailable" && st.state !== "unknown";
const numberOf = (st) => {
  if (!usable(st)) return null;
  const v = parseFloat(st.state);
  return Number.isFinite(v) ? v : null;
};
const whole = (v) => (v == null ? "—" : String(Math.round(v)));
// a room's air quality, 0-3 (a 4 from before 0.5 is unhealthy too)
const qualityOf = (v) => {
  const n = Math.round(Number(v));
  return v != null && n >= 0 && n <= 4 ? Math.min(n, 3) : null;
};
// a purifier's own AQI (its level 1-4, or an index 0-500) in four words,
// never a number
// an AQI index level (0-3) in the air quality's colours: Poor is the deepest red
const indexQ = (level) => (level >= 3 ? 4 : level);
const INDEX_WORDS = ["Very good", "Good", "Moderate", "Poor"];
const indexWord = (q) => (q == null ? "" : INDEX_WORDS[q] || "");
const indexLevelOf = (v) => {
  const n = Number(v);
  if (v == null || !Number.isFinite(n)) return null;
  if (Number.isInteger(n) && n >= 1 && n <= 4) return n - 1;
  return n <= 50 ? 0 : n <= 100 ? 1 : n <= 150 ? 2 : 3;
};
// the calculated AQI (US EPA) in four levels, the EPA's colours: Very
// unhealthy and Hazardous count as Unhealthy
const EPA = [
  ["good", "Good", "#00e400"],
  ["moderate", "Moderate", "#ffff00"],
  ["unhealthy_sensitive", "Unhealthy for sensitive groups", "#ff7e00"],
  ["unhealthy", "Unhealthy", "#ff0000"],
];
const epaOf = (category, value) => {
  const key = category === "very_unhealthy" || category === "hazardous" ? "unhealthy" : category;
  const found = EPA.find(([k]) => k === key);
  if (found) return found;
  const v = Number(value);
  return Number.isFinite(v) ? EPA[v <= 50 ? 0 : v <= 100 ? 1 : v <= 150 ? 2 : 3] : null;
};
// a room's air quality (0-3, what its purifiers run on) as its AQI source
// (Room AQI from) names it: the calculated AQI's four levels, or the AQI
// index's four
const AQI_SCALES = {
  calculated: { words: EPA.map(([, w]) => w), colors: EPA.map(([, , c]) => c) },
  index: { words: INDEX_WORDS, colors: INDEX_WORDS.map((_, i) => `var(--lv-q${indexQ(i)})`) },
};
// a room's AQI: its air quality in the words and colour of its source (its
// AQI index where it has a value and the room picks it, else calculated);
// never a number. null without a value.
const roomAqi = (hass, r) => {
  const e = r?.entities || {};
  const q = qualityOf(numberOf(hass.states[e.air_quality]));
  if (q == null) return null;
  const has = (key) => Boolean(e[key]) && numberOf(hass.states[e[key]]) != null;
  const index = has("aqi");
  const calc = ["pm1", "pm25", "pm10"].some(has);
  const source = r.aqi_from === "index" ? (index || !calc ? "index" : "calculated") : calc || !index ? "calculated" : "index";
  const scale = AQI_SCALES[source];
  const level = Math.min(q, scale.words.length - 1);
  return {
    word: scale.words[level],
    color: scale.colors[level],
    title: source === "index" ? "Room AQI, from the AQI index" : "Room AQI, calculated from the particles",
  };
};
// PM2.5's dot on the room cards: fixed cut-offs (12, 35, 55 µg/m³)
const pm25Dot = (v) => (v == null ? null : v < 12 ? 0 : v < 35 ? 1 : v < 55 ? 2 : 3);

// a reading as a small tile (as on the page): the type's tinted icon, the
// value with its unit under it; below, the name with its dot and a last line.
// A word (an AQI) takes the bottom line, the name goes up with its dot.
const TILE_ICONS = {
  temperature: ["M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z", "var(--lv-temp)"],
  humidity: ["M12 3.5c3 3.6 5.5 6.6 5.5 10a5.5 5.5 0 0 1-11 0c0-3.4 2.5-6.4 5.5-10z", "var(--lv-hum)"],
  target: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01", "var(--lv-hum)"],
  pm25: ["M7 8h.01M12 6h.01M17 9h.01M9.5 12.5h.01M14.5 13.5h.01M7 17h.01M12 18h.01M17 17h.01", "var(--lv-accent)", 3.5],
  aqi: ["M4.5 17a8.5 8.5 0 1 1 15 0M12 13l4-4", "var(--lv-accent)"],
  cadr: ["M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7", "var(--lv-accent)"],
  mist: ["M12 3.5c3 3.6 5.5 6.6 5.5 10a5.5 5.5 0 0 1-11 0c0-3.4 2.5-6.4 5.5-10z", "var(--lv-hum)"],
  purifier: ["M10 2.5h4a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3v-13a3 3 0 0 1 3-3zM10 6.5h4M10 9h4M12 15.5h.01", "var(--lv-accent)"],
};
const tileIcon = (type) => {
  const [path, color, width] = TILE_ICONS[type] || TILE_ICONS.aqi;
  return `<span class="t-ico" style="--c: ${color}"><svg viewBox="0 0 24 24" aria-hidden="true"${
    width ? ` style="stroke-width: ${width}"` : ""
  }><path d="${path}"></path></svg></span>`;
};
// `dot`: an air quality class (q0-q4) or a colour; `more`: the entity it opens
const stile = (type, value, unit, label, { dot = null, dotTitle = "", range = null, more = "" } = {}) => {
  const word = typeof value === "string" && /[a-z]/i.test(value) && value !== "—";
  const dotHtml =
    dot == null
      ? ""
      : `<i class="dot${typeof dot === "number" ? ` q${dot}` : ""}"${typeof dot === "string" ? ` style="background: ${dot}"` : ""}${
          dotTitle ? ` title="${esc(dotTitle)}"` : ""
        }></i>`;
  const last = range != null ? `<span class="t-range">${esc(range)}</span>` : "";
  const attrs = more ? ` data-act="more" data-value="${esc(more)}"` : "";
  if (word)
    return `<div class="tile word"${attrs}><span class="t-top">${tileIcon(type)}<span class="t-lbl">${esc(label)}</span>${dotHtml}</span>
      <span class="t-nl"><b class="t-word">${esc(value)}</b></span>${last}</div>`;
  return `<div class="tile"${attrs}><span class="t-top">${tileIcon(type)}<span class="t-val"><b>${esc(value)}</b>${
    unit ? `<sup>${esc(unit)}</sup>` : ""
  }</span></span>
    <span class="t-nl"><span class="t-lbl">${esc(label)}</span>${dotHtml}</span>${last}</div>`;
};

// room_climate/cards: which entities make up each purifier and group. One
// request for all cards on a page, again after a minute.
let snapshot = null;
// the last answer, for the card editors' pickers (they get no hass)
let lastSnapshot = null;
const loadSnapshot = (hass, force = false) => {
  if (!force && snapshot && snapshot.connection === hass.connection && Date.now() - snapshot.at < 60e3)
    return snapshot.promise;
  const promise = hass.callWS({ type: "room_climate/cards" });
  snapshot = { connection: hass.connection, at: Date.now(), promise };
  promise.then(
    (data) => {
      lastSnapshot = data;
    },
    () => {
      if (snapshot?.promise === promise) snapshot = null;
    },
  );
  return promise;
};

// An entity picker for one kind of device: once the cards have loaded, only
// those entities; before that, every entity of the domain and integration.
const pickerFor = (kind, domain, integration) => {
  const ids = lastSnapshot?.[kind]?.map((d) => d.entity_id);
  return ids?.length ? { entity: { include_entities: ids } } : { entity: { domain, integration } };
};

// A purifier's fan as the cards show it. Turbo is a speed, also where the
// device reports it as a mode (Everest Air); with the top_speed_turbo option
// (the Eleva) its top speed is Turbo.
const fanView = (st, topTurbo) => {
  const a = st?.attributes || {};
  const presets = a.preset_modes || [];
  const step = Number(a.percentage_step) || 25;
  const count = Math.max(1, Math.round(100 / step));
  const speeds = Array.from({ length: count }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
  const turboMode = presets.includes("Turbo");
  if (turboMode) speeds.push({ value: "turbo", label: "Turbo" });
  else if (topTurbo) speeds[count - 1].label = "Turbo";
  const modes = presets.filter((p) => p !== "Turbo");
  const offline = !usable(st);
  const on = st?.state === "on";
  const preset = a.preset_mode;
  // Manual (or Turbo, its top speed): the speed buttons show what it runs at
  const manual = on && (!modes.length || !preset || preset === "Manual" || preset === "Turbo");
  const speed = !on
    ? null
    : preset === "Turbo"
      ? "turbo"
      : Math.round((Number(a.percentage) || 0) / step) || null;
  const speedLabel = speeds.find((s) => s.value === speed)?.label || "";
  const mode = preset === "Turbo" ? "Manual" : preset || "";
  const state = offline
    ? "Unavailable"
    : !on
      ? "Off"
      : manual
        ? `Manual${speedLabel ? ` · ${speedLabel}` : ""}`
        : preset || "On";
  return { count, speeds, modes, offline, on, manual, speed, speedLabel, mode, state };
};

// --- one control row everywhere: power, then the mode, then its options ------------
// As on the panel's pages. `modes`: [{ value, label, hint, attrs }], attrs being
// the pick's action; `current`: the mode's value; `opts`: the mode's options.
// Off greys nothing out: a pick switches it on, and while it is off no option
// shows as picked. The mode's menu is open for one row of a card (`open`).
const MANUAL_MODE = "__manual__";
const modeKind = (m) =>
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
const MODE_HINTS = {
  manual: "pick a speed",
  auto: "device's own",
  sleep: "quiet, dark",
  pet: "pet hair, odours",
  turbo: "top speed",
};
const MODE_NOTES = { sleep: "Lowest speed, display off", pet: "Stronger on pet hair and odours", turbo: "Top speed" };
const HVAC_HINTS = {
  heat: "to the target",
  cool: "to the target",
  heat_cool: "within a range",
  auto: "its own schedule",
  dry: "dries the air",
  fan_only: "air only",
};
const modeLabel = (m) => (m === MANUAL_MODE ? "Manual" : m.charAt(0).toUpperCase() + m.slice(1));
// a pick's action: Home Assistant services in a row ([domain, service, data]),
// or a command of Room Climate's
const callAttrs = (...calls) => `data-act="call" data-calls="${esc(JSON.stringify(calls))}"`;
const wsAttrs = (msg) => `data-act="ws" data-msg="${esc(JSON.stringify(msg))}"`;

const ctlRow = ({ key, open = false, on, name, power, modes = [], current = null, opts = "", disabled = false }) => {
  const dis = disabled ? " disabled" : "";
  const cur = modes.find((m) => m.value === current);
  const shown = open && !disabled;
  const menu = shown
    ? `<div class="ddm" role="listbox" aria-label="${esc(`Mode of ${name}`)}">${modes
        .map(
          (m) =>
            `<button class="${m.value === current ? "cur" : ""}" role="option" aria-selected="${m.value === current}" ${m.attrs}><span>${esc(
              m.label,
            )}</span>${m.hint ? `<span class="hint">${esc(m.hint)}</span>` : ""}</button>`,
        )
        .join("")}</div>`
    : "";
  const dd = modes.length
    ? `<div class="dd"><button class="ddb${shown ? " open" : ""}" aria-haspopup="listbox" aria-expanded="${shown}" aria-label="${esc(
        `Mode of ${name}: ${cur?.label || "none"}`,
      )}" data-act="dd" data-key="${esc(key)}"${dis}><span>${esc(cur?.label || "Mode")}</span>${icon("chevron")}</button>${menu}</div>`
    : "";
  return `<div class="gctl"><button class="gpwr${on ? " on" : ""}" aria-pressed="${Boolean(on)}" aria-label="${esc(
    `Power of ${name}`,
  )}" title="${on ? "Turn off" : "Turn on"}"${dis} ${power}>${icon("power")}</button>${dd}${
    opts && !disabled ? `<div class="gopts">${opts}</div>` : ""
  }</div>`;
};

const ctlSeg = (items, label) =>
  `<div class="pseg" role="group" aria-label="${esc(label)}">${items
    .map(
      (x) =>
        `<button class="${x.on ? "on" : ""}" aria-pressed="${Boolean(x.on)}"${x.aria ? ` aria-label="${esc(x.aria)}"` : ""} ${x.attrs}>${esc(
          x.label,
        )}</button>`,
    )
    .join("")}</div>`;

// − 21.0 °C + and the target's icon (`down`/`up`: the actions, none at a limit)
const ctlTarget = (text, down, up, kind) => {
  const what = kind === "temp" ? "Target temperature" : "Target humidity";
  return `<span class="gtarget"><button class="gstep" aria-label="Lower the target" ${down || "disabled"}>−</button><span class="gval">${esc(
    text,
  )}</span><button class="gstep" aria-label="Raise the target" ${up || "disabled"}>+</button><svg class="tgi c-${kind}" viewBox="0 0 24 24" role="img" aria-label="${what}"><title>${what}</title><circle cx="12" cy="12" r="8"></circle><circle cx="12" cy="12" r="4"></circle><circle class="dot" cx="12" cy="12" r="0.8"></circle></svg></span>`;
};

const ctlNote = (text) => `<span class="gnote">${esc(text)}</span>`;

// a purifier's row: its own modes (Manual where it has none: its speeds), then
// Manual's speeds, Auto's preference (`pref`: its select entity) or a note
const fanRow = (hass, entity, { key, open, name, topTurbo, pref, speeds = true, modes: showModes = true }) => {
  const st = hass.states[entity];
  const a = st?.attributes || {};
  const v = fanView(st, topTurbo);
  const list = v.count > 1 && !v.modes.some((m) => modeKind(m) === "manual") ? [MANUAL_MODE, ...v.modes] : v.modes;
  const manualMode = list.find((m) => modeKind(m) === "manual");
  // Turbo (a preset on the Everest Air) is its top speed: Manual
  const preset = a.preset_mode === "Turbo" ? manualMode : a.preset_mode;
  const current = list.includes(preset) ? preset : (manualMode ?? null);
  const kind = current ? modeKind(current) : null;
  const pct = (n) => Math.floor((n * 100) / v.count);
  const pick = (m) =>
    m === MANUAL_MODE
      ? callAttrs(["fan", "set_percentage", { entity_id: entity, percentage: pct(Number(v.speed) || 1) }])
      : callAttrs(["fan", v.on ? "set_preset_mode" : "turn_on", { entity_id: entity, preset_mode: m }]);
  let opts = "";
  if (kind === "manual" && speeds && v.count > 1)
    opts = ctlSeg(
      v.speeds.map((s) => ({
        label: s.label,
        on: v.on && v.manual && s.value === v.speed,
        aria: s.label === "Turbo" ? "Turbo" : `Speed ${s.label}`,
        attrs:
          s.value === "turbo"
            ? callAttrs(["fan", "set_preset_mode", { entity_id: entity, preset_mode: "Turbo" }])
            : callAttrs(["fan", "set_percentage", { entity_id: entity, percentage: pct(s.value) }]),
      })),
      `Speed of ${name}`,
    );
  else if (kind === "auto" && speeds) {
    const p = pref ? hass.states[pref] : null;
    if (p && (p.attributes.options || []).length)
      opts = ctlSeg(
        p.attributes.options.map((o) => ({
          label: o,
          on: v.on && p.state === o,
          attrs: callAttrs(
            ["select", "select_option", { entity_id: pref, option: o }],
            ...(v.on ? [] : [["fan", "turn_on", { entity_id: entity, preset_mode: current }]]),
          ),
        })),
        `Auto preference of ${name}`,
      );
  } else if (MODE_NOTES[kind]) opts = ctlNote(MODE_NOTES[kind]);
  return ctlRow({
    key,
    open,
    on: v.on,
    name,
    power: callAttrs(["fan", v.on ? "turn_off" : "turn_on", { entity_id: entity }]),
    modes: showModes ? list.map((m) => ({ value: m, label: modeLabel(m), hint: MODE_HINTS[modeKind(m)] || "", attrs: pick(m) })) : [],
    current,
    opts,
    disabled: v.offline,
  });
};

// a climate entity's row: power (off, or back to its last mode), its modes
// without Off, its target. Picking a mode or a target switches it on.
// `last`: the card's memory of each one's last mode and target; `clamp`: the
// main thermostat's 17-26 °C.
const climateRow = (hass, entity, { key, open, name, step, clamp = false, last = {} }) => {
  const st = hass.states[entity];
  if (!st) return "";
  const ok = usable(st);
  const a = st.attributes || {};
  const on = ok && st.state !== "off";
  const list = hvacOrder(a.hvac_modes).filter((m) => m !== "off");
  const mem = (last[entity] ||= {});
  if (on && list.includes(st.state)) mem.mode = st.state;
  const back = list.includes(mem.mode) ? mem.mode : list.includes("heat") ? "heat" : list[0];
  const mode = on ? st.state : back;
  const unit = hass.config?.unit_system?.temperature || "°C";
  if (a.temperature != null && Number.isFinite(Number(a.temperature))) mem.target = Number(a.temperature);
  const toMode = (m) => ["climate", "set_hvac_mode", { entity_id: entity, hvac_mode: m }];
  let opts = "";
  if (AC_NO_TARGET.includes(mode)) opts = "";
  else if (on && a.temperature == null && a.target_temp_low != null && a.target_temp_high != null)
    opts = `<span class="gval">${esc(`${Math.round(a.target_temp_low * 10) / 10}–${degrees(a.target_temp_high, unit)}`)}</span>`;
  else if (mem.target != null) {
    const v = mem.target;
    const stepBy = Number(a.target_temp_step) || Number(step) || (unit === "°F" ? 1 : 0.5);
    const [lo, hi] = clamp && unit === "°C" ? THERMO_TARGET_C : [-Infinity, Infinity];
    const min = Math.max(lo, Number.isFinite(Number(a.min_temp)) ? Number(a.min_temp) : -Infinity);
    const max = Math.min(hi, Number.isFinite(Number(a.max_temp)) ? Number(a.max_temp) : Infinity);
    const to = (delta) => {
      const next = Number((Math.round(Math.min(max, Math.max(min, v + delta)) / stepBy) * stepBy).toFixed(2));
      if (next === v) return "";
      const set = ["climate", "set_temperature", { entity_id: entity, temperature: next }];
      return on ? callAttrs(set) : callAttrs(toMode(back), set);
    };
    opts = ctlTarget(`${v.toFixed(stepBy < 1 ? 1 : 0)} ${unit}`, to(-stepBy), to(stepBy), "temp");
  }
  const offable = (a.hvac_modes || []).includes("off");
  return ctlRow({
    key,
    open,
    on,
    name,
    power: offable
      ? callAttrs(toMode(on ? "off" : back))
      : callAttrs(["climate", on ? "turn_off" : "turn_on", { entity_id: entity }]),
    modes: list.map((m) => ({ value: m, label: HVAC_MODES[m] || m, hint: HVAC_HINTS[m] || "", attrs: callAttrs(toMode(m)) })),
    current: mode,
    opts,
    disabled: !ok,
  });
};

const BASE_STYLE = `
:host { display: block; height: 100%; }
/* a row's mode menu open: over the cards below */
:host([dd-open]) { position: relative; z-index: 6; }
:host([dd-open]) ha-card { overflow: visible; }
ha-card { height: 100%; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column;
  --lv-q0: #2e9e44; --lv-q1: #e2c22a; --lv-q2: #f59a23; --lv-q3: #e2402b; --lv-q4: #b3171a;
  --lv-track: var(--secondary-background-color, rgba(127, 127, 127, 0.12));
  --lv-temp: #d84315; --lv-hum: #0288d1;
  --lv-accent: color-mix(in srgb, var(--primary-color) 72%, var(--primary-text-color)); }
.i { width: 20px; height: 20px; fill: currentColor; flex: none; }
.trunc { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.muted { color: var(--secondary-text-color); }
.icn { width: 40px; height: 40px; border-radius: 50%; border: 0; padding: 0; flex: none; display: inline-flex;
  align-items: center; justify-content: center; background: var(--lv-track); color: var(--secondary-text-color);
  cursor: pointer; }
.icn.on { background: color-mix(in srgb, var(--primary-color) 18%, transparent); color: var(--primary-color); }
/* the product photo over the icon (which shows while it loads, or without one); on: a ring */
.icn.photo { position: relative; overflow: hidden; }
.icn.photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.icn.photo.on { box-shadow: 0 0 0 2px var(--primary-color); }
.icn.offline { opacity: 0.5; }
.icn.sm { width: 36px; height: 36px; } .icn.xs { width: 32px; height: 32px; } .icn.xs .i { width: 16px; height: 16px; }
.pwr { width: 40px; height: 40px; border-radius: 50%; border: 1.5px solid var(--divider-color); background: transparent;
  color: var(--secondary-text-color); display: inline-flex; align-items: center; justify-content: center; padding: 0;
  cursor: pointer; flex: none; }
.pwr.on { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
.pwr:disabled, .icn:disabled { opacity: 0.45; cursor: not-allowed; }
.seg { display: flex; gap: 2px; padding: 2px; border-radius: 12px; background: var(--lv-track); min-width: 0; }
.seg button { flex: 1; height: 36px; min-width: 32px; padding: 0 6px; border: 0; border-radius: 10px; background: transparent;
  color: var(--secondary-text-color); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; }
.seg button.on { background: var(--card-background-color, #fff); color: var(--primary-color);
  box-shadow: inset 0 0 0 1.5px var(--primary-color); }
.seg.dim button.on { box-shadow: inset 0 0 0 1.5px var(--divider-color); color: var(--secondary-text-color); }
.seg button:disabled { opacity: 0.45; cursor: not-allowed; }
.sel { position: relative; display: inline-flex; flex: none; }
.sel select { appearance: none; -webkit-appearance: none; height: 40px; padding: 0 30px 0 12px; border-radius: 12px;
  border: 1px solid var(--divider-color); background: var(--card-background-color, #fff); color: var(--primary-text-color);
  font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
.sel select:disabled { opacity: 0.45; cursor: not-allowed; }
.sel .i { position: absolute; right: 8px; top: 10px; pointer-events: none; color: var(--secondary-text-color); }
.stat { background: var(--lv-track); border-radius: 10px; padding: 8px 10px; min-width: 0; }
.stat b { display: flex; align-items: center; gap: 6px; font-size: 20px; font-weight: 500; }
.stat span { font-size: 11px; color: var(--secondary-text-color); }
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; display: inline-block; background: var(--divider-color); }
.dot.q0 { background: var(--lv-q0); } .dot.q1 { background: var(--lv-q1); }
.dot.q2 { background: var(--lv-q2); } .dot.q3 { background: var(--lv-q3); }
.dot.q4 { background: var(--lv-q4); }
.chip { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 7px; border-radius: 9px; font-size: 11px;
  font-weight: 500; white-space: nowrap; background: color-mix(in srgb, var(--primary-color) 14%, transparent);
  color: var(--primary-color); }
.chip .i { width: 11px; height: 11px; }
.off-pill { display: inline-flex; align-items: center; gap: 5px; height: 18px; padding: 0 8px; border-radius: 9px; font-size: 11px;
  font-weight: 500; background: color-mix(in srgb, var(--error-color, #db4437) 14%, transparent);
  color: var(--error-color, #db4437); flex: none; }
.fbar { display: inline-block; width: 24px; height: 4px; border-radius: 2px; background: var(--divider-color); overflow: hidden; }
.fbar span { display: block; height: 100%; background: var(--success-color, #43a047); }
.fbar.low span { background: var(--warning-color, #ffa600); } .fbar.bad span { background: var(--error-color, #db4437); }
.low-text { color: var(--warning-color, #ffa600); } .bad-text { color: var(--error-color, #db4437); }
.msg { padding: 16px; color: var(--secondary-text-color); font-size: 14px; }
.tiles { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 8px; }
.tile { display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 8px 10px; border: 1px solid var(--divider-color);
  border-radius: 10px; background: var(--card-background-color, #fff); box-sizing: border-box; }
.tile[data-act] { cursor: pointer; }
.t-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; height: 26px; margin-bottom: 3px; }
.t-ico { width: 26px; height: 26px; border-radius: 7px; flex: none; display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--c) 14%, transparent); color: var(--c); }
.t-ico svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.t-val { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; min-width: 0; line-height: 1; white-space: nowrap; }
.t-val b { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.t-val sup { font-size: 9px; color: var(--secondary-text-color); line-height: 1.2; }
.t-nl { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 12px; font-weight: 500; }
.t-lbl { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t-nl .dot { width: 7px; height: 7px; }
.t-range { min-height: 12px; font-size: 10px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.tile.word .t-top { justify-content: flex-start; align-items: center; }
.t-word { min-width: 0; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* the control row: power, the mode, its options */
.gctl { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
.gpwr { width: 28px; height: 28px; padding: 0; border-radius: 50%; flex: none; cursor: pointer; display: inline-flex;
  align-items: center; justify-content: center; border: 1.5px solid var(--divider-color); background: transparent;
  color: var(--secondary-text-color); }
.gpwr .i { width: 16px; height: 16px; }
.gpwr.on { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
.gpwr:disabled, .ddb:disabled { opacity: 0.45; cursor: not-allowed; }
.dd { position: relative; display: inline-flex; flex: none; }
.ddb { display: inline-flex; align-items: center; justify-content: space-between; gap: 2px; height: 28px; min-width: 72px;
  padding: 0 4px 0 10px; border-radius: 14px; border: 1px solid var(--divider-color); box-sizing: border-box;
  background: var(--card-background-color, #fff); color: var(--primary-text-color); font: inherit; font-size: 12px;
  font-weight: 500; cursor: pointer; white-space: nowrap; }
.ddb .i { width: 14px; height: 14px; color: var(--secondary-text-color); }
.ddb.open { border-color: var(--primary-color); box-shadow: 0 0 0 1px var(--primary-color); }
.ddm { position: absolute; top: calc(100% + 6px); left: 0; z-index: 20; min-width: 170px; padding: 6px; display: flex;
  flex-direction: column; gap: 2px; border-radius: 12px; border: 1px solid var(--divider-color);
  background: var(--card-background-color, #fff); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16); }
.ddm button { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 34px;
  padding: 0 10px; border: 0; border-radius: 8px; background: transparent; color: var(--primary-text-color); font: inherit;
  font-size: 13px; text-align: left; cursor: pointer; white-space: nowrap; }
.ddm button:hover { background: var(--lv-track); }
.ddm button.cur { color: var(--lv-accent); font-weight: 500; background: color-mix(in srgb, var(--primary-color) 10%, transparent); }
.ddm .hint { font-size: 11px; font-weight: 400; color: var(--secondary-text-color); }
.gopts { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 28px; }
.pseg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 999px; background: var(--lv-track); flex: none; }
.pseg button { height: 24px; min-width: 24px; padding: 0 7px; border: 0; border-radius: 999px; background: transparent;
  color: var(--secondary-text-color); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap; }
.pseg button.on { background: var(--card-background-color, #fff); color: var(--lv-accent); box-shadow: inset 0 0 0 1.5px var(--primary-color); }
.gtarget { display: inline-flex; align-items: center; gap: 4px; }
.gstep { width: 28px; height: 28px; padding: 0; border-radius: 50%; border: 1px solid var(--divider-color); flex: none;
  background: var(--card-background-color, #fff); color: var(--primary-text-color); font: inherit; font-size: 15px; cursor: pointer; }
.gstep:disabled { opacity: 0.4; cursor: not-allowed; }
.gval { font-size: 13px; font-weight: 500; min-width: 40px; text-align: center; white-space: nowrap; }
.tgi { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; }
.tgi .dot { fill: currentColor; }
.tgi.c-hum { color: var(--lv-hum); } .tgi.c-temp { color: var(--lv-temp); }
.gnote { font-size: 12px; color: var(--secondary-text-color); }
`;

class RoomClimateCardBase extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._snap = null;
    this._key = "";
    this.shadowRoot.addEventListener("click", (ev) => this._click(ev));
    this.shadowRoot.addEventListener("change", (ev) => this._onChange(ev));
    // a click outside the card closes its mode menu
    this._outside = (ev) => {
      if (this._dd && !ev.composedPath().includes(this)) this._setDd(null);
    };
  }

  connectedCallback() {
    window.addEventListener("click", this._outside);
  }

  disconnectedCallback() {
    window.removeEventListener("click", this._outside);
  }

  // the control rows' mode menu (one open at a time), and their picks; the
  // rest is the card's own
  async _click(ev) {
    const dd = ev.target.closest("[data-act='dd']");
    if (dd) {
      if (!dd.disabled) this._setDd(this._dd === dd.dataset.key ? null : dd.dataset.key);
      return;
    }
    if (this._dd) this._setDd(null);
    const el = ev.target.closest("[data-act]");
    if (el && !el.disabled && el.dataset.act === "call") {
      for (const [domain, service, data] of JSON.parse(el.dataset.calls)) {
        try {
          await this._call(domain, service, data);
        } catch {
          break;
        }
      }
      return;
    }
    if (el && !el.disabled && el.dataset.act === "ws") {
      this._hass.callWS(JSON.parse(el.dataset.msg)).catch(() => {});
      return;
    }
    this._onClick(ev);
  }

  _setDd(key) {
    this._dd = key;
    this.toggleAttribute?.("dd-open", Boolean(key));
    this._render();
  }

  setConfig(config) {
    if (!config) throw new Error("Invalid configuration");
    this._config = config;
    this._key = "";
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._snap && !this._loading) this._load();
    // render only when a state the card shows has changed
    const key = this._watched()
      .map((id) => {
        const st = hass.states[id];
        return st ? `${st.state}@${st.last_updated}` : "-";
      })
      .join("|");
    if (key !== this._key) {
      this._key = key;
      this._render();
    }
  }

  async _load(force = false) {
    this._loading = true;
    try {
      this._snap = await loadSnapshot(this._hass, force);
      this._error = null;
    } catch (err) {
      this._error = err?.message || String(err);
    } finally {
      this._loading = false;
      this._key = "";
      this._render();
    }
  }

  // the size in the sections view: its grid columns (of 12) and rows
  _size(defaultRows) {
    const g = this._config?.grid_options || {};
    const rows = Number(g.rows) || defaultRows;
    const columns = g.columns === "full" ? 12 : Number(g.columns) || 12;
    return { rows, columns };
  }

  _call(domain, service, data) {
    return this._hass.callService(domain, service, data);
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }));
  }

  _watched() {
    return [];
  }

  _onClick() {}

  _onChange() {}
}

// --- the purifier card --------------------------------------------------------------

const PURIFIER_SHOW = ["pm25", "aqi", "cadr", "filter", "group"];
const PURIFIER_CONTROLS = ["speed", "mode"];

class RoomClimatePurifierCard extends RoomClimateCardBase {
  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: pickerFor("purifiers", "fan", "esphome") },
        { name: "name", selector: { text: {} } },
        {
          name: "show",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "pm25", label: "PM2.5" },
                { value: "aqi", label: "AQI" },
                { value: "cadr", label: "CADR" },
                { value: "filter", label: "Filter" },
                { value: "group", label: "Room" },
              ],
            },
          },
        },
        {
          name: "controls",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "speed", label: "Speed" },
                { value: "mode", label: "Mode" },
              ],
            },
          },
        },
      ],
      computeLabel: (s) => ({ entity: "Purifier (its fan)", name: "Name", show: "Show", controls: "Controls" })[s.name],
      computeHelper: (s) =>
        s.name === "entity" ? "The fan of a Levoit purifier with the tuct/levoit component" : undefined,
    };
  }

  static getStubConfig(hass) {
    // a purifier the cards know, else an ESPHome fan that is no humidifier's
    const humidifierFans = new Set((lastSnapshot?.humidifiers || []).map((h) => h.fan));
    const fans = lastSnapshot?.purifiers?.length
      ? lastSnapshot.purifiers.map((p) => p.entity_id)
      : Object.keys(hass?.states || {}).filter(
          (id) => id.startsWith("fan.") && hass.entities?.[id]?.platform === "esphome" && !humidifierFans.has(id),
        );
    // the lists written out: the editor shows a missing key as nothing ticked
    return { entity: fans[0] || "", show: [...PURIFIER_SHOW], controls: [...PURIFIER_CONTROLS] };
  }

  getCardSize() {
    const { rows } = this._size(4);
    return rows <= 1 ? 1 : rows <= 3 ? 2 : 5;
  }

  getGridOptions() {
    return { columns: 12, rows: 4, min_columns: 3, min_rows: 1 };
  }

  get _purifier() {
    return (this._snap?.purifiers || []).find((p) => p.entity_id === this._config?.entity) || null;
  }

  _watched() {
    const p = this._purifier;
    return [this._config?.entity, p?.pm25, p?.aqi, p?.cadr, p?.filter].filter(Boolean);
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const entity = this._config.entity;
    const view = fanView(this._hass.states[entity], this._purifier?.options?.top_speed_turbo);
    const act = el.dataset.act;
    if (act === "more") this._moreInfo(entity);
    else if (act === "power") this._call("fan", view.on ? "turn_off" : "turn_on", { entity_id: entity });
    else if (act === "speed") {
      const value = el.dataset.value;
      if (value === "turbo") this._call("fan", "set_preset_mode", { entity_id: entity, preset_mode: "Turbo" });
      // the lowest percentage of that speed: 33 / 66 / 100 for 3 speeds
      else
        this._call("fan", "set_percentage", {
          entity_id: entity,
          percentage: Math.floor((Number(value) * 100) / view.count),
        });
    } else if (act === "mode") this._call("fan", "set_preset_mode", { entity_id: entity, preset_mode: el.dataset.value });
  }

  _onChange(ev) {
    const sel = ev.target.closest("select[data-act='mode']");
    if (!sel) return;
    sel.blur();
    this._call("fan", "set_preset_mode", { entity_id: this._config.entity, preset_mode: sel.value });
  }

  _render() {
    if (!this._config) return;
    const hass = this._hass;
    const entity = this._config.entity;
    const st = hass?.states?.[entity];
    let body;
    if (!hass) body = "";
    else if (!entity || !st) body = `<div class="msg">${esc(entity ? `${entity} not found` : "Pick a purifier")}</div>`;
    else body = this._body(st);
    this.shadowRoot.innerHTML = `<style>${BASE_STYLE}${CARD_STYLE}</style><ha-card>${body}</ha-card>`;
  }

  _body(st) {
    const c = this._config;
    const p = this._purifier;
    const hass = this._hass;
    const show = new Set(c.show || PURIFIER_SHOW);
    const controls = new Set(c.controls || PURIFIER_CONTROLS);
    const v = fanView(st, p?.options?.top_speed_turbo);
    const name = c.name || p?.title || st.attributes.friendly_name || c.entity;
    const pm = show.has("pm25") && p?.pm25 ? numberOf(hass.states[p.pm25]) : null;
    const aqi = show.has("aqi") && p?.aqi ? indexLevelOf(numberOf(hass.states[p.aqi])) : null;
    const cadr = show.has("cadr") && p?.cadr ? numberOf(hass.states[p.cadr]) : null;
    const filter = show.has("filter") && p?.filter ? numberOf(hass.states[p.filter]) : null;
    const group = show.has("group") && p?.group_id ? (this._snap?.groups || []).find((g) => g.id === p.group_id) : null;
    const dis = v.offline ? "disabled" : "";
    const { rows, columns } = this._size(4);
    const layout = rows <= 1 ? "compact" : rows <= 3 ? "small" : columns >= 9 ? "large" : "medium";

    const iconBtn = (cls, act, label) =>
      `<button class="icn ${cls}${p?.photo_url ? " photo" : ""}${v.offline ? " offline" : v.on ? " on" : ""}" data-act="${act}" aria-label="${esc(label)}" ${
        act === "power" ? dis : ""
      }>${icon("purifier")}${photoImg(p?.photo_url)}</button>`;
    const speedSeg = () =>
      controls.has("speed")
        ? `<div class="seg${v.manual ? "" : " dim"}" role="group" aria-label="Speed">${v.speeds
            .map((s) => {
              const cur = v.on && s.value === v.speed;
              return `<button class="${cur ? "on" : ""}" aria-pressed="${cur}" data-act="speed" data-value="${s.value}" ${dis}>${esc(
                s.label,
              )}</button>`;
            })
            .join("")}</div>`
        : "";
    const filterLevel = filter == null ? "" : filter < 10 ? "bad" : filter < 25 ? "low" : "";
    const filterBar =
      filter == null
        ? ""
        : `<span class="filt" role="img" aria-label="Filter ${whole(filter)} % left">${icon("filter")}<span class="fbar ${filterLevel}"><span style="width:${Math.max(
            0,
            Math.min(100, filter),
          )}%"></span></span>${whole(filter)} %</span>`;
    const groupChip = group ? `<span class="chip">${icon("group")}${esc(group.name)}</span>` : "";
    const offlinePill = v.offline ? `<span class="off-pill"><span class="dot"></span>Offline</span>` : "";
    // power, then the mode, then its options (medium and large)
    const row = () =>
      fanRow(hass, c.entity, {
        key: "dev",
        open: this._dd === "dev",
        name,
        topTurbo: p?.options?.top_speed_turbo,
        pref: p?.auto_mode,
        speeds: controls.has("speed"),
        modes: controls.has("mode"),
      });

    if (layout === "compact") {
      const narrow = columns <= 3;
      const parts = narrow
        ? [pm != null ? whole(pm) : null, v.on ? v.speedLabel || v.mode : v.state].filter(Boolean)
        : [v.state, pm != null ? `${whole(pm)} µg/m³` : null].filter(Boolean);
      return `<div class="compact${narrow ? " narrow" : ""}" data-act="more" role="button" tabindex="0" aria-label="${esc(name)}">
        ${iconBtn(narrow ? "xs" : "sm", "power", `Power ${name}`)}
        <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st${v.offline ? " bad-text" : ""}">${esc(
          v.offline ? "Offline" : parts.join(" · "),
        )}</div></div>
      </div>`;
    }
    if (layout === "small")
      return `<div class="small">
        <div class="head">${iconBtn("", "power", `Power ${name}`)}
          <div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
            [v.state, pm != null ? `${whole(pm)} µg/m³` : null].filter(Boolean).join(" · "),
          )}</div></div>${offlinePill}</div>
        ${speedSeg()}
      </div>`;
    if (layout === "medium") {
      const facts = [
        cadr != null ? `<span>CADR <b>${whole(cadr)}</b> m³/h</span>` : "",
        filter != null ? `<span>Filter <b class="${filterLevel ? `${filterLevel}-text` : ""}">${whole(filter)} %</b></span>` : "",
        groupChip,
      ].join("");
      return `<div class="medium">
        <div class="head">${iconBtn("", "more", `Open ${name}`)}
          <div class="who"><div class="trunc nm">${esc(name)}</div>${
            v.offline ? "" : `<div class="trunc muted st">${esc(v.on ? "On" : "Off")}</div>`
          }</div>
          ${offlinePill}</div>
        ${
          pm != null || aqi != null
            ? `<div class="big">${pm != null ? `<b>${whole(pm)}</b><span class="muted">PM2.5 µg/m³</span>` : ""}${
                aqi != null ? `<span class="lvl"><span class="dot q${indexQ(aqi)}"></span><span class="muted">${esc(indexWord(aqi))}</span></span>` : ""
              }</div>`
            : ""
        }
        ${facts.trim() ? `<div class="facts">${facts}</div>` : ""}
        <div class="ctl">${row()}</div>
      </div>`;
    }
    // large
    const stats = [
      pm != null ? stile("pm25", whole(pm), "µg/m³", "PM2.5", { more: p.pm25 }) : "",
      aqi != null ? stile("aqi", indexWord(aqi), "", "AQI", { dot: aqi, more: p.aqi }) : "",
      cadr != null ? stile("cadr", whole(cadr), "m³/h", "CADR", { more: p.cadr }) : "",
    ].filter(Boolean);
    // the mode and speed are the row's: here what else it is
    const status = [groupChip, filterBar].filter(Boolean).join(`<span aria-hidden="true">·</span>`);
    return `<div class="large">
      <div class="head">${iconBtn("", "more", `Open ${name}`)}
        <div class="who"><div class="trunc nm lg">${esc(name)}</div>${status ? `<div class="status muted">${status}</div>` : ""}</div>
        ${offlinePill}</div>
      ${stats.length ? `<div class="tiles" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
      <div class="ctl">${row()}</div>
    </div>`;
  }
}

// the layouts, shared by the purifier and the group card
const CARD_STYLE = `
.large, .medium, .small { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; }
.large { padding: 14px 16px; gap: 12px; }
.medium { padding: 12px; gap: 10px; }
.small { padding: 10px; gap: 8px; }
.head { display: flex; align-items: center; gap: 12px; min-width: 0; }
.medium .head, .small .head { gap: 10px; }
.who { flex: 1; min-width: 0; cursor: pointer; }
.nm { font-size: 14px; font-weight: 500; }
.nm.lg { font-size: 16px; }
.st { font-size: 12px; margin-top: 1px; }
.status { display: flex; align-items: center; gap: 6px; margin-top: 3px; font-size: 12px; flex-wrap: wrap; }
.filt { display: inline-flex; align-items: center; gap: 4px; }
.filt .i { width: 11px; height: 11px; }
.stats { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 8px; }
.big { display: flex; align-items: baseline; gap: 6px; padding: 2px 2px 0; }
.big b { font-size: 34px; font-weight: 500; line-height: 1; }
.big span { font-size: 12px; }
.big .lvl { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; align-self: center; }
.facts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 12px; color: var(--secondary-text-color); padding: 0 2px; }
.facts b { font-weight: 500; color: var(--primary-text-color); }
.facts b.low-text { color: var(--warning-color, #ffa600); } .facts b.bad-text { color: var(--error-color, #db4437); }
.ctl { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }
.ctl.row { flex-direction: row; align-items: center; }
.ctl.row .seg { flex: 1; }
.small .seg { margin-top: auto; }
.compact { height: 100%; box-sizing: border-box; padding: 0 10px; display: flex; align-items: center; gap: 10px; cursor: pointer; }
.compact.narrow { padding: 0 8px; gap: 8px; }
.compact.narrow .nm { font-size: 13px; }
`;

// --- the group card ----------------------------------------------------------------

const GROUP_SHOW = ["pm25", "aqi", "cadr", "members"];
const GROUP_CONTROLS = ["mode", "level"];
const GROUP_LEVELS = [1, 2, 3, 4];
const LEVEL_PCT = 100 / GROUP_LEVELS.length;
const COMBINE_SHORT = { max: "highest", avg: "avg", median: "median", min: "lowest" };

// the fans of Room Climate's purifier groups (the integration's own fans)
const groupFans = (hass) =>
  Object.keys(hass?.states || {}).filter(
    (id) => id.startsWith("fan.") && hass.entities?.[id]?.platform === "room_climate",
  );

// A room's air quality as the cards show it, from its fan (on = in control;
// Manual (a level picked, or hands off) or Auto in Quiet, Normal or Fast;
// 4 levels as 25 % steps) and its air quality sensor (0-3).
const ROOM_MODES = ["Quiet", "Normal", "Fast", "Manual"];
const groupView = (hass, group) => {
  const e = group?.entities || {};
  const st = hass.states[e.fan];
  const a = st?.attributes || {};
  const offline = !usable(st);
  const on = st?.state === "on";
  const mode = a.preset_mode || "Normal";
  // the room's speed: its level after the mode (the Level sensor is the level asked for)
  const level = on ? Math.round((Number(a.percentage) || 0) / LEVEL_PCT) : 0;
  const quality = qualityOf(numberOf(hass.states[e.air_quality]));
  const state = offline
    ? "Unavailable"
    : !on
      ? "Off"
      : level
        ? `${mode} · speed ${level}`
        : mode === "Manual"
          ? "Manual"
          : `${mode} · no sensor value`;
  return { offline, on, mode, auto: mode !== "Manual", level, quality, state };
};

// a combined value sensor of a group: its value, how and of how many sensors
const valueOf = (hass, id) => {
  const st = id ? hass.states[id] : null;
  const a = st?.attributes || {};
  return { value: numberOf(st), how: COMBINE_SHORT[a.combine] || a.combine || "", count: (a.sensors || []).length };
};

// what a member purifier runs at, for the group card's chips
const stepOf = (v) => (v.offline ? "Offline" : !v.on ? "Off" : v.manual ? v.speedLabel || "On" : v.mode);

class RoomClimateGroupCard extends RoomClimateCardBase {
  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { domain: "fan", integration: "room_climate" } } },
        { name: "name", selector: { text: {} } },
        {
          name: "show",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "pm25", label: "PM2.5" },
                { value: "aqi", label: "AQI index" },
                { value: "cadr", label: "CADR" },
                { value: "members", label: "Purifiers" },
              ],
            },
          },
        },
        {
          name: "controls",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "mode", label: "Auto / Manual" },
                { value: "level", label: "Level" },
              ],
            },
          },
        },
      ],
      computeLabel: (s) => ({ entity: "Group (its fan)", name: "Name", show: "Show", controls: "Controls" })[s.name],
      computeHelper: (s) => (s.name === "entity" ? "The fan of a Room Climate purifier group" : undefined),
    };
  }

  static getStubConfig(hass) {
    return { entity: groupFans(hass)[0] || "", show: [...GROUP_SHOW], controls: [...GROUP_CONTROLS] };
  }

  getCardSize() {
    const { rows } = this._size(5);
    return rows <= 1 ? 1 : rows <= 3 ? 2 : rows <= 4 ? 5 : 6;
  }

  getGridOptions() {
    return { columns: 12, rows: 5, min_columns: 3, min_rows: 1 };
  }

  // by its fan (the editor's entity), or by the group's id
  get _group() {
    const c = this._config || {};
    return (
      (this._snap?.groups || []).find(
        (g) => (c.group && g.id === c.group) || (c.entity && g.entities?.fan === c.entity),
      ) || null
    );
  }

  _watched() {
    const g = this._group;
    const e = g?.entities || {};
    return [this._config?.entity, e.fan, e.level, e.air_quality, e.pm1, e.pm25, e.pm10, e.aqi, e.cadr, ...(g?.members || [])].filter(
      Boolean,
    );
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const fan = this._group?.entities?.fan;
    if (!fan) return;
    const { act, value } = el.dataset;
    if (act === "more") this._moreInfo(fan);
    else if (act === "member") this._moreInfo(value);
    else if (act === "power")
      this._call("fan", groupView(this._hass, this._group).on ? "turn_off" : "turn_on", { entity_id: fan });
    else if (act === "mode") this._call("fan", "set_preset_mode", { entity_id: fan, preset_mode: value });
    // a level runs for one hold time: 20 % per level
    else if (act === "level") this._call("fan", "set_percentage", { entity_id: fan, percentage: Number(value) * LEVEL_PCT });
  }

  _render() {
    if (!this._config) return;
    const hass = this._hass;
    const c = this._config;
    const g = this._group;
    let body = "";
    if (!hass) body = "";
    else if (!c.entity && !c.group) body = `<div class="msg">Pick a group</div>`;
    else if (this._error && !this._snap) body = `<div class="msg">${esc(this._error)}</div>`;
    else if (this._snap && !g) {
      // a group made after the page loaded: ask once more
      if (!this._retried && !this._loading) {
        this._retried = true;
        this._load(true);
      }
      body = `<div class="msg">${esc(`${c.entity || c.group} is not a Room Climate purifier group`)}</div>`;
    } else if (g) body = this._body(g);
    this.shadowRoot.innerHTML = `<style>${BASE_STYLE}${CARD_STYLE}${GROUP_STYLE}</style><ha-card>${body}</ha-card>`;
  }

  _body(g) {
    const hass = this._hass;
    const c = this._config;
    const show = new Set((c.show || GROUP_SHOW).map((s) => (s === "aqi_index" ? "aqi" : s)));
    const controls = new Set(c.controls || GROUP_CONTROLS);
    const v = groupView(hass, g);
    const e = g.entities || {};
    const name = c.name || g.name;
    const pm = show.has("pm25") && e.pm25 ? valueOf(hass, e.pm25) : null;
    // the room's AQI, as its source names it
    const a = roomAqi(hass, g);
    const aqi = show.has("aqi") ? a : null;
    const cadr = show.has("cadr") && e.cadr ? numberOf(hass.states[e.cadr]) : null;
    const purifiers = this._snap?.purifiers || [];
    const members = (g.members || []).map((id) => {
      const p = purifiers.find((x) => x.entity_id === id);
      const mv = fanView(hass.states[id], p?.options?.top_speed_turbo);
      return {
        id,
        name: p?.title || hass.states[id]?.attributes?.friendly_name || id,
        step: stepOf(mv),
        cls: mv.offline ? "err" : mv.on ? "run" : "",
        offline: mv.offline,
      };
    });
    const offlineCount = members.filter((m) => m.offline).length;
    // the controls need the group on: its power button (or icon) turns it on
    const dis = v.offline || !v.on ? "disabled" : "";
    const { rows, columns } = this._size(5);
    const layout = rows <= 1 ? "compact" : rows <= 3 ? "small" : columns >= 9 ? "large" : "medium";
    const word = a?.word || "";
    // the air first, then what the purifiers do about it
    const status = v.offline ? "Unavailable" : !v.on ? "Off · purifiers off" : [word, v.state].filter(Boolean).join(" · ");
    const short = !v.on ? v.state : [v.mode, v.level ? `L${v.level}` : null].filter(Boolean).join(" · ");
    const pmText = pm?.value != null ? `${whole(pm.value)} µg/m³` : null;

    const iconCls = `icn${v.offline ? " offline" : v.on ? " on" : ""}`;
    const power = `<button class="pwr${v.on ? " on" : ""}" data-act="power" aria-pressed="${v.on}" aria-label="Group control" ${
      v.offline ? "disabled" : ""
    }>${icon("power")}</button>`;
    const offlinePill = v.offline ? `<span class="off-pill"><span class="dot"></span>Offline</span>` : "";
    const seg = (label, cls, items) =>
      `<div class="seg${cls}" role="group" aria-label="${label}">${items
        .map(
          (it) =>
            `<button class="${it.on ? "on" : ""}" aria-pressed="${it.on}"${it.aria ? ` aria-label="${it.aria}"` : ""} data-act="${
              it.act
            }" data-value="${esc(it.value)}" ${dis}>${esc(it.label)}</button>`,
        )
        .join("")}</div>`;
    const modeItems = ROOM_MODES.map((m) => ({ act: "mode", value: m, label: m, on: v.on && v.mode === m }));
    const levelItems = GROUP_LEVELS.map((n) => ({
      act: "level",
      value: n,
      label: String(n),
      aria: `Level ${n}`,
      on: v.on && v.level === n,
    }));
    // in Auto the level row shows the room's speed (its level after the mode), dimmed
    const modeSeg = controls.has("mode") ? seg("Mode", " modes", modeItems) : "";
    const levelSeg = controls.has("level") ? seg("Level", v.auto ? " dim" : "", levelItems) : "";

    if (layout === "compact") {
      const narrow = columns <= 3;
      const text = v.offline ? "Offline" : [short, !narrow && v.on ? pmText : null].filter(Boolean).join(" · ");
      return `<div class="compact${narrow ? " narrow" : ""}" data-act="more" role="button" tabindex="0" aria-label="${esc(name)}">
        <span class="${iconCls} ${narrow ? "xs" : "sm"}" aria-hidden="true">${icon("group")}</span>
        <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st${v.offline ? " bad-text" : ""}">${esc(
          text,
        )}</div></div>
      </div>`;
    }
    if (layout === "small") {
      // Auto (Normal) and the levels in one row: a level runs for one hold time
      const one = [
        ...(controls.has("mode") ? [{ act: "mode", value: "Normal", label: "Auto", on: v.on && v.auto }] : []),
        ...(controls.has("level") ? levelItems.map((it) => ({ ...it, on: v.on && !v.auto && v.level === it.value })) : []),
      ];
      return `<div class="small">
        <div class="head"><button class="${iconCls}" data-act="power" aria-pressed="${v.on}" aria-label="Group control ${esc(
          name,
        )}" ${v.offline ? "disabled" : ""}>${icon("group")}</button>
          <div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
            v.offline ? "Unavailable" : [short, v.on ? pmText : null].filter(Boolean).join(" · "),
          )}</div></div>${offlinePill}</div>
        ${one.length ? seg("Mode and level", "", one) : ""}
      </div>`;
    }
    if (layout === "medium") {
      const facts = [
        `${members.length} purifier${members.length === 1 ? "" : "s"}`,
        offlineCount ? `${offlineCount} offline` : "",
        cadr != null ? `CADR <b>${whole(cadr)}</b> m³/h` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `<div class="medium">
        <div class="head"><span class="${iconCls}" aria-hidden="true">${icon("group")}</span>
          <div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
            // the air quality word is next to the PM2.5 below
            v.on ? v.state : status,
          )}</div></div>
          ${offlinePill || power}</div>
        ${
          pm?.value != null || a
            ? `<div class="big">${
                pm?.value != null
                  ? `<b>${whole(pm.value)}</b><span class="muted">PM2.5${pm.count > 1 ? ` · ${esc(pm.how)}` : ""}</span>`
                  : ""
              }${
                a
                  ? `<span class="lvl"><span class="dot" style="background: ${a.color}"></span><span class="muted">${esc(word)}</span></span>`
                  : ""
              }</div>`
            : ""
        }
        ${show.has("members") || cadr != null ? `<div class="facts"><span>${facts}</span></div>` : ""}
        <div class="ctl">${modeSeg}${levelSeg}</div>
      </div>`;
    }
    // large
    const stats = [
      pm?.value != null
        ? stile("pm25", whole(pm.value), "µg/m³", "PM2.5", { range: pm.count > 1 ? `${pm.how} of ${pm.count}` : null, more: e.pm25 })
        : "",
      aqi ? stile("aqi", aqi.word, "", "AQI", { dot: aqi.color, dotTitle: aqi.title, more: e.air_quality }) : "",
      cadr != null ? stile("cadr", whole(cadr), "m³/h", "CADR", { range: "total", more: e.cadr }) : "",
    ].filter(Boolean);
    const bars = GROUP_LEVELS.map((n) => `<i class="${v.on && n <= v.level ? "f" : ""}"></i>`).join("");
    const chips = show.has("members")
      ? members
          .map(
            (m) =>
              `<button class="mchip" data-act="member" data-value="${esc(m.id)}"><span class="dot ${m.cls}"></span><span class="trunc">${esc(
                m.name,
              )}</span><b>${esc(m.step)}</b></button>`,
          )
          .join("")
      : "";
    return `<div class="large">
      <div class="head"><span class="${iconCls}" aria-hidden="true">${icon("group")}</span>
        <div class="who" data-act="more"><div class="trunc nm lg">${esc(name)}</div>
          <div class="status muted"><span>${esc(status)}</span>${
            v.on ? `<span class="lv" role="img" aria-label="Speed ${v.level} of ${GROUP_LEVELS.length}">${bars}</span>` : ""
          }</div></div>
        ${offlinePill || power}</div>
      ${stats.length ? `<div class="tiles" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
      ${chips ? `<div class="mchips">${chips}</div>` : ""}
      <div class="ctl row">${modeSeg}${levelSeg}</div>
    </div>`;
  }
}

const GROUP_STYLE = `
.lv { display: inline-flex; gap: 3px; }
.lv i { width: 14px; height: 6px; border-radius: 2px; background: var(--divider-color); }
.lv i.f { background: var(--primary-color); }
.mchips { display: flex; flex-wrap: wrap; gap: 6px; min-height: 0; overflow: hidden; }
.mchip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 4px 10px; border: 0; border-radius: 10px;
  background: var(--lv-track); color: var(--primary-text-color); font: inherit; font-size: 12px; cursor: pointer; }
.mchip b { font-weight: 500; }
.dot.run { background: var(--success-color, #43a047); } .dot.err { background: var(--error-color, #db4437); }
.ctl.row .seg.modes { flex: none; }
.seg.modes button { padding: 0 14px; }
`;

// --- the room card -----------------------------------------------------------------

const ROOM_SHOW = ["temperature", "humidity", "pm25", "aqi", "heating", "window", "door", "presence"];
const ROOM_CONTROLS = ["heating", "ac", "humidity", "air_quality"];
// the room's values: entity key, label, unit (else the sensor's), decimals
const ROOM_VALUES = {
  temperature: { label: "Temperature", digits: 1 },
  humidity: { label: "Humidity", unit: "%", digits: 0 },
  pm25: { label: "PM2.5", unit: "µg/m³", digits: 0 },
};
const HUM_TARGET = [30, 70];
// the room's heating sensor, and its A/C units' modes
const HEAT_WORDS = { heating: "Heating", cooling: "Cooling", idle: "Idle", off: "Off" };
const HVAC_MODES = { off: "Off", heat: "Heat", cool: "Cool", heat_cool: "Heat and cool", auto: "Auto", dry: "Dry", fan_only: "Fan only" };
const HVAC_ACTIONS = { heating: "Heating", cooling: "Cooling", drying: "Drying", fan: "Fan", idle: "Idle", defrosting: "Defrosting" };
const AC_NO_TARGET = ["off", "dry", "fan_only"];
// 21.5, not 21.50: one decimal at most
// the main thermostat's target: 17 to 26 °C (within its own limits), as on the room's page
const THERMO_TARGET_C = [17, 26];
// its modes: Off first, then Heat before Auto
const hvacOrder = (modes) => {
  const order = Object.keys(HVAC_MODES);
  const rank = (m) => (order.includes(m) ? order.indexOf(m) : order.length);
  return [...(modes || [])].sort((x, y) => rank(x) - rank(y));
};
const degrees = (v, unit) => (v == null || !Number.isFinite(Number(v)) ? "" : `${Math.round(Number(v) * 10) / 10} ${unit}`);

class RoomClimateRoomCard extends RoomClimateCardBase {
  static getConfigForm() {
    return {
      schema: [
        { name: "area", required: true, selector: { area: {} } },
        { name: "name", selector: { text: {} } },
        {
          name: "show",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "temperature", label: "Temperature" },
                { value: "humidity", label: "Humidity" },
                { value: "pm25", label: "PM2.5" },
                { value: "aqi", label: "AQI" },
                { value: "heating", label: "Heating" },
                { value: "window", label: "Open window" },
                { value: "door", label: "Open door" },
                { value: "presence", label: "Presence" },
              ],
            },
          },
        },
        {
          name: "controls",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "heating", label: "Heating: the main thermostat's mode and target" },
                { value: "ac", label: "A/C units: power, mode and target" },
                { value: "humidity", label: "Humidity mode and target" },
                { value: "air_quality", label: "Air quality mode" },
              ],
            },
          },
        },
      ],
      computeLabel: (s) => ({ area: "Room (its area)", name: "Name", show: "Show", controls: "Controls" })[s.name],
      computeHelper: (s) => (s.name === "area" ? "An area with a Room Climate room" : undefined),
    };
  }

  static getStubConfig() {
    const room = (lastSnapshot?.rooms || []).find((r) => r.area_id);
    return { area: room?.area_id || "", show: [...ROOM_SHOW], controls: [...ROOM_CONTROLS] };
  }

  getCardSize() {
    const { rows } = this._size(5);
    return rows <= 1 ? 1 : rows;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 3, min_rows: 1 };
  }

  // by its area (the editor's), or by the room's id
  get _room() {
    const c = this._config || {};
    return (
      (this._snap?.rooms || []).find((r) => (c.room && r.id === c.room) || (c.area && r.area_id === c.area)) || null
    );
  }

  _watched() {
    const r = this._room;
    const e = r?.entities || {};
    return [
      e.fan,
      e.humidifier,
      e.level,
      e.air_quality,
      e.temperature,
      e.humidity,
      e.pm25,
      e.pm1,
      e.pm10,
      e.aqi,
      e.room_aqi,
      e.pressure,
      e.heating,
      e.window,
      e.door,
      e.presence,
      r?.thermostat,
      ...(r?.ac_units || []).map((u) => u.entity_id),
    ].filter(Boolean);
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const e = this._room?.entities || {};
    const { act, value } = el.dataset;
    if (act === "more") this._moreInfo(value || e.fan || e.humidifier || e.temperature);
  }

  _render() {
    if (!this._config) return;
    const c = this._config;
    const r = this._room;
    let body = "";
    if (!this._hass) body = "";
    else if (!c.area && !c.room) body = `<div class="msg">Pick a room's area</div>`;
    else if (this._error && !this._snap) body = `<div class="msg">${esc(this._error)}</div>`;
    else if (this._snap && !r) {
      // a room made after the page loaded: ask once more
      if (!this._retried && !this._loading) {
        this._retried = true;
        this._load(true);
      }
      body = `<div class="msg">${esc(`${this._hass.areas?.[c.area]?.name || c.area || c.room} has no Room Climate room`)}</div>`;
    } else if (r) body = this._body(r);
    this.shadowRoot.innerHTML = `<style>${BASE_STYLE}${CARD_STYLE}${GROUP_STYLE}${ROOM_STYLE}</style><ha-card>${body}</ha-card>`;
  }

  // a value tile: 21.4 °C, Temperature, its min–max
  _value(key) {
    const st = this._hass.states[this._room.entities?.[key]];
    const v = numberOf(st);
    if (v == null) return null;
    const info = ROOM_VALUES[key];
    const round = (x) => (Math.round(x * 10 ** info.digits) / 10 ** info.digits).toFixed(info.digits);
    const a = st.attributes;
    const range = (a.sensors || []).length > 1 && a.min != null && a.max != null && a.min !== a.max ? `min ${round(a.min)} · max ${round(a.max)}` : "";
    return { key, value: round(v), unit: info.unit || a.unit_of_measurement || "", label: info.label, range };
  }

  // the room's AQI: its air quality in its source's words and colour, never a number
  _aqi(r) {
    return roomAqi(this._hass, r);
  }

  _body(r) {
    const hass = this._hass;
    const c = this._config;
    const e = r.entities || {};
    const show = new Set(c.show || ROOM_SHOW);
    const controls = new Set(c.controls || ROOM_CONTROLS);
    const name = c.name || r.name;
    const values = Object.fromEntries(
      ["temperature", "humidity", "pm25"]
        .filter((k) => show.has(k) && e[k])
        .map((k) => [k, this._value(k)])
        .filter(([, v]) => v),
    );
    const a = show.has("aqi") ? this._aqi(r) : null;
    const aqiDot = a ? `<i class="dot" style="background: ${a.color}"></i>` : "";
    const aqiWord = a ? `<span class="aqw" title="${esc(a.title)}">${aqiDot}${esc(a.word)}</span>` : "";

    // air quality: the room's fan
    const fan = e.fan ? hass.states[e.fan] : null;
    const aqOn = fan?.state === "on";
    const aqMode = aqOn ? fan.attributes.preset_mode || "Normal" : "off";
    const level = aqOn ? Math.round((Number(fan.attributes.percentage) || 0) / LEVEL_PCT) : 0;
    // humidity: the room's humidifier
    const hum = e.humidifier ? hass.states[e.humidifier] : null;
    const humOn = hum?.state === "on";
    const humMode = humOn ? hum.attributes.mode || "Auto" : "off";
    const humLevel = humOn ? Number(hum.attributes.level) || 0 : 0;
    const target = Number(hum?.attributes?.humidity);
    const air = controls.has("air_quality") && fan;
    const humidity = controls.has("humidity") && hum;

    const bars = (n, cls, max = 4) =>
      `<span class="lv" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? cls : ""}"></i>`).join("")}</span>`;
    // the rows: power, then Manual or Auto, then the level, profile or target;
    // the room's own settings (Room Climate's command), as on the room's page
    const ws = (changes) => wsAttrs({ type: "room_climate/cards/set_room", room_id: r.id, ...changes });
    const mist = (r.humidifiers || []).some((h) => (this._snap?.humidifiers || []).some((x) => x.entity_id === h));
    const aqRow = () => {
      const preset = fan.attributes.preset_mode;
      const manual = preset === "Manual";
      const set = (changes) => ws({ enabled: true, ...changes });
      return ctlRow({
        key: "aq",
        open: this._dd === "aq",
        on: aqOn,
        name: `the purifiers in ${name}`,
        power: ws({ enabled: !aqOn }),
        modes: [
          { value: "manual", label: "Manual", hint: "speed 1–4", attrs: set({ aq_mode: "manual" }) },
          { value: "auto", label: "Auto", hint: "by air quality", attrs: set({ aq_mode: "auto" }) },
        ],
        current: manual ? "manual" : "auto",
        opts: manual
          ? ctlSeg(
              GROUP_LEVELS.map((l) => ({
                label: String(l),
                on: aqOn && level === l,
                aria: `Level ${l}`,
                attrs: set({ aq_mode: "manual", manual_level: l }),
              })),
              `Purifier level for ${name}`,
            )
          : ctlSeg(
              ["Quiet", "Normal", "Fast"].map((p) => ({
                label: p,
                on: aqOn && preset === p,
                attrs: set({ aq_mode: p.toLowerCase(), aq_profile: p.toLowerCase() }),
              })),
              `Auto profile for ${name}`,
            ),
        disabled: !usable(fan),
      });
    };
    const humRow = () => {
      const manual = hum.attributes.mode === "Manual";
      const set = (changes) => ws({ hum_enabled: true, ...changes });
      let opts = "";
      if (manual && mist)
        opts = ctlSeg(
          GROUP_LEVELS.map((l) => ({
            label: String(l),
            on: humOn && humLevel === l,
            aria: `Mist level ${l}`,
            attrs: set({ hum_mode: "manual", hum_manual_level: l }),
          })),
          `Mist level for ${name}`,
        );
      else if (!manual && Number.isFinite(target)) {
        const to = (delta) => {
          const next = Math.min(HUM_TARGET[1], Math.max(HUM_TARGET[0], target + delta));
          return next === target ? "" : set({ hum_mode: "auto", hum_target: next });
        };
        opts = ctlTarget(`${target} %`, to(-1), to(1), "hum");
      }
      return ctlRow({
        key: "hum",
        open: this._dd === "hum",
        on: humOn,
        name: `the humidifiers in ${name}`,
        power: ws({ hum_enabled: !humOn }),
        modes: [
          { value: "manual", label: "Manual", hint: mist ? "mist 1–4" : "on / off", attrs: set({ hum_mode: "manual" }) },
          { value: "auto", label: "Auto", hint: "to the target", attrs: set({ hum_mode: "auto" }) },
        ],
        current: manual ? "manual" : "auto",
        opts,
        disabled: !usable(hum),
      });
    };
    // the main thermostat: Heat or Auto and its target, 17 to 26 °C
    const thermoRow = () =>
      climateRow(hass, r.thermostat, { key: "th", open: this._dd === "th", name: `the heating in ${name}`, clamp: true, last: (this._last ||= {}) });
    // a control's header: its tinted icon, its name with its level bars, its status
    const ctlHead = (type, title, lv, status, end = "") =>
      `<div class="ctlh">${tileIcon(type)}<span class="ctl-t"><span class="ctl-n">${esc(title)}${lv}</span>${
        status ? `<span class="ctl-s trunc">${esc(status)}</span>` : ""
      }</span>${end}</div>`;
    const plural = (list, one, many) => ((list || []).length > 1 ? many : one);
    const { rows, columns } = this._size(0);
    const unit = hass.config?.unit_system?.temperature || "°C";
    const heatSt = show.has("heating") && e.heating ? hass.states[e.heating] : null;
    // the main thermostat, with the heating control
    const thermo = controls.has("heating") && r.thermostat ? hass.states[r.thermostat] : null;
    const thermoOk = usable(thermo);
    const thermoTarget = thermoOk && thermo.state !== "off" ? Number(thermo.attributes?.temperature) : NaN;
    const valueText = (k) => (values[k] ? `${values[k].value} ${values[k].unit}`.trim() : null);

    // small (one row): the name, the values, the AQI and the modes
    if (rows === 1) {
      const modes = [
        thermoOk && thermo.state !== "off"
          ? `${HVAC_MODES[thermo.state] || thermo.state}${Number.isFinite(thermoTarget) ? ` ${degrees(thermoTarget, unit)}` : ""}`
          : null,
        humidity && humOn ? (humMode === "Auto" && Number.isFinite(target) ? `Auto ${target} %` : humMode) : null,
        air && aqOn ? aqMode : null,
      ].filter(Boolean);
      return `<div class="compact" data-act="more" role="button" tabindex="0" aria-label="${esc(name)}">
        <span class="trunc nm">${esc(name)}</span>${["temperature", "humidity"]
          .map((k) => (values[k] ? `<span class="cv">${esc(valueText(k))}</span>` : ""))
          .join("")}${aqiWord}${modes.length ? `<span class="mchip">${esc(modes.join(" · "))}</span>` : ""}
      </div>`;
    }

    // medium (6 columns or fewer): air only, humidity only, both, or heating only
    if (columns <= 6 && thermo && !air && !humidity) {
      const t = values.temperature;
      const status =
        (thermoOk && (HVAC_ACTIONS[thermo.attributes?.hvac_action] || HVAC_MODES[thermo.state])) || (thermoOk ? thermo.state : "Offline");
      return `<div class="mid">
        <div class="mh"><span class="trunc nm" data-act="more">${esc(name)}</span>${aqiWord}</div>
        ${t ? `<div class="big temp"><b>${esc(t.value)}</b><span class="muted">${esc(
          `${t.unit}${Number.isFinite(thermoTarget) ? ` · target ${degrees(thermoTarget, unit)}` : ""}`,
        )}</span></div>` : ""}
        <div class="muted sm-line">${esc(valueText("humidity") || "")}</div>
        <div class="grow"></div>
        ${ctlHead("temperature", "Heating", "", status)}${thermoRow()}
      </div>`;
    }
    // medium (6 columns or fewer): air only, humidity only, or both
    if (columns <= 6) {
      const both = Boolean(air && humidity);
      const line = (keys) =>
        keys
          .map((k) => (k === "pm25" && values.pm25 ? `PM2.5 ${valueText(k)}` : valueText(k)))
          .filter(Boolean)
          .join(" · ");
      if (both)
        return `<div class="mid">
          <div class="mh"><span class="trunc nm" data-act="more">${esc(name)}</span>${aqiWord}</div>
          <div class="muted sm-line">${esc(line(["temperature", "humidity", "pm25"]))}</div>
          <div class="grow"></div>
          ${ctlHead("humidity", plural(r.humidifiers, "Humidifier", "Humidifiers"), "", "")}${humRow()}
          ${ctlHead("purifier", plural(r.purifiers, "Purifier", "Purifiers"), "", "")}${aqRow()}
        </div>`;
      const big = air ? values.pm25 : values.humidity;
      const bigText = air
        ? "PM2.5 µg/m³"
        : `%${humMode === "Auto" && Number.isFinite(target) ? ` · target ${target}` : ""}`;
      return `<div class="mid">
        <span class="trunc nm" data-act="more">${esc(name)}</span>
        ${big ? `<div class="big${air ? "" : " hum"}"><b>${esc(big.value)}</b><span class="muted">${esc(bigText)}</span></div>` : ""}
        ${aqiWord ? `<div>${aqiWord}</div>` : ""}
        <div class="muted sm-line">${esc(line(air ? ["temperature", "humidity"] : ["temperature"]))}</div>
        <div class="grow"></div>
        ${humidity ? `${ctlHead("humidity", plural(r.humidifiers, "Humidifier", "Humidifiers"), "", "")}${humRow()}` : ""}
        ${air ? `${ctlHead("purifier", plural(r.purifiers, "Purifier", "Purifiers"), "", "")}${aqRow()}` : ""}
      </div>`;
    }

    // large: the values as tiles, then heating / A/C, humidifiers and purifiers
    const tiles = Object.values(values).length
      ? `<div class="tiles" style="--n:${Object.values(values).length}">${Object.values(values)
          .map((v) => {
            const pm = v.key === "pm25" ? pm25Dot(Number(v.value)) : null;
            return stile(v.key, v.value, v.unit, v.label, {
              range: v.range,
              dot: pm,
              dotTitle: pm != null ? ["Under 12 µg/m³", "12 to 35 µg/m³", "35 to 55 µg/m³", "55 µg/m³ or more"][pm] : "",
              more: e[v.key],
            });
          })
          .join("")}</div>`
      : "";
    const acs = controls.has("ac") ? r.ac_units || [] : [];
    const heatName = r.thermostat && acs.length ? "Heating / AC" : acs.length && !heatSt ? "A/C" : "Heating";
    const heatCtl = thermo ? thermoRow() : "";
    const heatStatus = heatSt
      ? this._heatStatus(heatSt, unit)
      : acs.length
        ? `${acs.length} unit${acs.length > 1 ? "s" : ""}`
        : thermo && usable(thermo)
          ? HVAC_ACTIONS[thermo.attributes?.hvac_action] || HVAC_MODES[thermo.state] || thermo.state
          : "Offline";
    const heating =
      heatSt || acs.length || heatCtl
        ? `<div class="cblk">${ctlHead("temperature", heatName, "", heatStatus)}${heatCtl}${acs
            .map((u) => this._acRow(u, unit))
            .join("")}</div>`
        : "";
    const humBlock = humidity
      ? `<div class="cblk">${ctlHead("humidity", plural(r.humidifiers, "Humidifier", "Humidifiers"), bars(humLevel, "h"), "")}${humRow()}</div>`
      : "";
    const airBlock = air
      ? `<div class="cblk">${ctlHead("purifier", plural(r.purifiers, "Purifier", "Purifiers"), bars(level, "f", GROUP_LEVELS.length), "")}${aqRow()}</div>`
      : "";
    const count = [
      r.purifiers?.length ? `${r.purifiers.length} purifier${r.purifiers.length > 1 ? "s" : ""}` : "",
      r.humidifiers?.length ? `${r.humidifiers.length} humidifier${r.humidifiers.length > 1 ? "s" : ""}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const pill = a
      ? `<button class="aqi" data-act="more" data-value="${esc(e.air_quality)}" title="${esc(a.title)}">${aqiDot}${esc(a.word)}</button>`
      : "";
    return `<div class="large room">
      <div class="head"><span class="icn${aqOn || humOn ? " on" : ""}" aria-hidden="true">${icon("home")}</span>
        <div class="who" data-act="more"><div class="trunc nm lg">${esc(name)}</div>${
          count ? `<div class="trunc muted sub">${esc(count)}</div>` : ""
        }${this._flags(show)}</div>${pill}</div>
      ${tiles}${heating}${humBlock}${airBlock}
    </div>`;
  }

  // the heating's status: heating, cooling, idle or off, and its target
  _heatStatus(st, unit) {
    const a = st.attributes || {};
    if (!usable(st)) return "No reading";
    const parts = [HEAT_WORDS[st.state] || st.state];
    if (st.state !== "off") {
      const target =
        a.target_low != null && a.target_high != null
          ? `${Math.round(a.target_low * 10) / 10}–${degrees(a.target_high, unit)}`
          : degrees(a.target, unit);
      if (target) parts.push(`set to ${target}`);
    }
    if (a.override) parts.push("changed by hand");
    return parts.join(" · ");
  }

  // an open window, an open door and presence, as chips under the room's name
  _flags(show) {
    const e = this._room.entities || {};
    const win = show.has("window") && e.window ? this._hass.states[e.window] : null;
    const door = show.has("door") && e.door ? this._hass.states[e.door] : null;
    const presence = show.has("presence") && e.presence ? this._hass.states[e.presence] : null;
    const chips = [
      win?.state === "on" ? `<button class="flag warn" data-act="more" data-value="${esc(e.window)}">Window open</button>` : "",
      door?.state === "on" ? `<button class="flag warn" data-act="more" data-value="${esc(e.door)}">Door open</button>` : "",
      ["on", "off"].includes(presence?.state)
        ? `<button class="flag${presence.state === "on" ? " on" : ""}" data-act="more" data-value="${esc(e.presence)}">${
            presence.state === "on" ? "Occupied" : "Empty"
          }</button>`
        : "",
    ].filter(Boolean);
    return chips.length ? `<div class="flags">${chips.join("")}</div>` : "";
  }

  // an A/C unit: its name and state, then power, its modes and the target
  _acRow(unit, tempUnit) {
    const st = this._hass.states[unit.entity_id];
    if (!st) return "";
    const ok = usable(st);
    const a = st.attributes || {};
    const on = ok && st.state !== "off";
    const state = !ok
      ? "Offline"
      : !on
        ? "Off"
        : [HVAC_ACTIONS[a.hvac_action] || HVAC_MODES[st.state] || st.state, a.current_temperature != null ? `${degrees(a.current_temperature, tempUnit)} now` : ""]
            .filter(Boolean)
            .join(" · ");
    const key = `ac:${unit.entity_id}`;
    return `<div class="rsec">
      <div class="rsh"><span class="trunc" data-act="more" data-value="${esc(unit.entity_id)}">${esc(unit.name)}</span><span class="muted trunc">${esc(
        state,
      )}</span></div>
      ${climateRow(this._hass, unit.entity_id, { key, open: this._dd === key, name: unit.name, step: unit.target_step, last: (this._last ||= {}) })}
    </div>`;
  }
}

const ROOM_STYLE = `
.room { height: auto; }
.sub { font-size: 12px; margin-top: 2px; }
.aqw { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; white-space: nowrap; min-width: 0; }
.cblk { display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--divider-color); }
.cblk .rsec { padding-left: 36px; }
.ctlh { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ctlh .t-ico { width: 28px; height: 28px; }
.ctlh .t-ico svg { width: 16px; height: 16px; }
.ctl-t { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.ctl-n { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; }
.ctl-s { font-size: 11px; color: var(--secondary-text-color); }
.mid { display: flex; flex-direction: column; gap: 8px; height: 100%; padding: 12px; box-sizing: border-box; }
.mid .nm { font-size: 14px; font-weight: 500; }
.mh { display: flex; align-items: center; gap: 8px; } .mh .nm { flex: 1; }
.mid .grow { flex: 1; min-height: 0; }
.mid .seg button { padding: 0 4px; }
.seg.sm button { height: 30px; }
.big { display: flex; align-items: baseline; gap: 6px; }
.big b { font-size: 34px; font-weight: 500; line-height: 1; }
.big.hum b { color: var(--lv-hum); }
.big.temp b { color: var(--lv-temp); }
.big span, .sm-line { font-size: 12px; }
.center { display: flex; justify-content: center; }
.pwr.xs { width: 28px; height: 28px; } .pwr.xs .i { width: 14px; height: 14px; }
.compact .cv { font-size: 13px; white-space: nowrap; }
.compact .nm { flex: 1; }
.compact .aqw { font-size: 13px; font-weight: 400; }
.mchip { font-size: 12px; padding: 3px 8px; border-radius: 10px; background: var(--lv-track); color: var(--secondary-text-color); white-space: nowrap; }
.aqi { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 0; border-radius: 13px;
  background: var(--lv-track); color: var(--primary-text-color); font: inherit; font-size: 12px; white-space: nowrap; cursor: pointer; flex: none; }
.aqi i { width: 9px; height: 9px; border-radius: 50%; }
.aqi b { font-weight: 500; }
.stat { cursor: pointer; }
.stat b small { font-size: 12px; font-weight: 400; color: var(--secondary-text-color); margin-left: 3px; }
.stat span { display: block; }
.rsec { display: flex; flex-direction: column; gap: 8px; }
.rsh { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; }
.rsh .muted { flex: 1; font-weight: 400; font-size: 12px; }
.lv i.h { background: #0288d1; }
.rrow { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.rrow .seg { flex: 1 1 200px; }
.tgt { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500; }
.tgt span { min-width: 44px; text-align: center; }
.pwr.sm { width: 36px; height: 36px; }
.pwr.sm .i { width: 16px; height: 16px; }
.flags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
.flag { height: 20px; padding: 0 8px; border: 0; border-radius: 10px; background: var(--lv-track); color: var(--secondary-text-color);
  font: inherit; font-size: 11px; cursor: pointer; }
.flag.on { color: var(--primary-text-color); }
.flag.warn { color: var(--warning-color, #ffa600); background: color-mix(in srgb, var(--warning-color, #ffa600) 16%, transparent); }
.rsh[data-act] { cursor: pointer; }
.heat.heating { color: var(--state-climate-heat-color, #ff8100); }
.heat.cooling { color: var(--state-climate-cool-color, #2b9af9); }
`;

// --- the humidifier card ------------------------------------------------------------

const HUMIDIFIER_SHOW = ["humidity", "temperature", "mist", "water"];
const HUMIDIFIER_CONTROLS = ["target", "mode", "mist"];
const isOn = (hass, id) => Boolean(id) && hass.states[id]?.state === "on";

// A humidifier as the cards show it: its humidifier entity (power, mode,
// target, humidity) and its fan (the mist level). The target's mode runs to
// the target: Auto on the OasisMist 450S, Auto or Sleep on the Classic 300S,
// Humidity on the LV600S and Superior.
const humView = (hass, h, entityId) => {
  const st = hass.states[entityId];
  const a = st?.attributes || {};
  const offline = !usable(st);
  const on = st?.state === "on";
  const modes = a.available_modes || [];
  const mode = a.mode || "";
  const classic = h?.model === "CLASSIC300S";
  let targetMode = h?.model === "OASISMIST450S" || classic ? "Auto" : "Humidity";
  if (classic && mode === "Sleep") targetMode = "Sleep";
  const fan = h?.fan ? hass.states[h.fan] : null;
  const fa = fan?.attributes || {};
  const step = Number(fa.percentage_step) || 100 / 9;
  const count = fan ? Math.max(1, Math.round(100 / step)) : 0;
  const level = on && fan?.state === "on" ? Math.round((Number(fa.percentage) || 0) / step) || null : null;
  const targetSt = h?.target ? hass.states[h.target] : null;
  const target = Number.isFinite(Number(a.humidity)) && a.humidity != null ? Number(a.humidity) : numberOf(targetSt);
  const current =
    Number.isFinite(Number(a.current_humidity)) && a.current_humidity != null
      ? Number(a.current_humidity)
      : numberOf(h?.humidity ? hass.states[h.humidity] : null);
  const min = Number(a.min_humidity) || Number(targetSt?.attributes?.min) || 30;
  const max = Number(a.max_humidity) || Number(targetSt?.attributes?.max) || 80;
  const tstep = Number(targetSt?.attributes?.step) || 1;
  const manual = on && (!mode || mode === "Manual");
  const toTarget = on && mode === targetMode;
  const reached = isOn(hass, h?.target_reached);
  const alert = isOn(hass, h?.tank_removed)
    ? "Tank out"
    : isOn(hass, h?.tank_empty) || a.out_of_water === true // it has switched itself off
      ? "Tank empty"
      : isOn(hass, h?.cleaning_due)
        ? "Cleaning due"
        : "";
  const state = offline
    ? "Unavailable"
    : !on
      ? "Off"
      : [
          mode || "On",
          manual && level ? `Mist ${level}` : null,
          toTarget && target != null ? `to ${whole(target)} %` : null,
          reached ? "target reached" : a.action === "drying" ? "drying" : null,
        ]
          .filter(Boolean)
          .join(" · ");
  return { offline, on, modes, mode, targetMode, count, level, target, current, min, max, tstep, manual, alert, state };
};

class RoomClimateHumidifierCard extends RoomClimateCardBase {
  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: pickerFor("humidifiers", "humidifier", "room_climate") },
        { name: "name", selector: { text: {} } },
        {
          name: "show",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "humidity", label: "Humidity" },
                { value: "temperature", label: "Temperature" },
                { value: "mist", label: "Mist now" },
                { value: "water", label: "Tank and cleaning" },
              ],
            },
          },
        },
        {
          name: "controls",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "target", label: "Target humidity" },
                { value: "mode", label: "Mode" },
                { value: "mist", label: "Mist level" },
              ],
            },
          },
        },
      ],
      computeLabel: (s) => ({ entity: "Humidifier", name: "Name", show: "Show", controls: "Controls" })[s.name],
      computeHelper: (s) =>
        s.name === "entity" ? "The humidifier entity of a Levoit humidifier with the tuct/levoit component" : undefined,
    };
  }

  static getStubConfig(hass) {
    const ids = lastSnapshot?.humidifiers?.length
      ? lastSnapshot.humidifiers.map((h) => h.entity_id)
      : Object.keys(hass?.states || {}).filter(
          (id) => id.startsWith("humidifier.") && hass.entities?.[id]?.platform === "room_climate",
        );
    return { entity: ids[0] || "", show: [...HUMIDIFIER_SHOW], controls: [...HUMIDIFIER_CONTROLS] };
  }

  getCardSize() {
    const { rows } = this._size(4);
    return rows <= 1 ? 1 : rows <= 3 ? 2 : 5;
  }

  getGridOptions() {
    return { columns: 12, rows: 4, min_columns: 3, min_rows: 1 };
  }

  get _humidifier() {
    return (this._snap?.humidifiers || []).find((h) => h.entity_id === this._config?.entity) || null;
  }

  _watched() {
    const h = this._humidifier;
    return [
      this._config?.entity,
      h?.fan,
      h?.target,
      h?.temperature,
      h?.mist_level,
      h?.target_reached,
      h?.tank_empty,
      h?.tank_removed,
      h?.cleaning_due,
    ].filter(Boolean);
  }

  _view() {
    return humView(this._hass, this._humidifier, this._config.entity);
  }

  _setTarget(value) {
    const v = this._view();
    const humidity = Math.max(v.min, Math.min(v.max, Math.round(Number(value))));
    // the humidifier entity switches a running unit to the target's mode first
    this._call("humidifier", "set_humidity", { entity_id: this._config.entity, humidity });
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const entity = this._config.entity;
    const v = this._view();
    const act = el.dataset.act;
    if (act === "more") this._moreInfo(entity);
    else if (act === "power") this._call("humidifier", v.on ? "turn_off" : "turn_on", { entity_id: entity });
    else if (act === "mode") this._call("humidifier", "set_mode", { entity_id: entity, mode: el.dataset.value });
    else if (act === "mist" && this._humidifier?.fan)
      // the lowest percentage of that level, as for a purifier's speed
      this._call("fan", "set_percentage", {
        entity_id: this._humidifier.fan,
        percentage: Math.floor((Number(el.dataset.value) * 100) / v.count),
      });
    else if (act === "down" || act === "up") {
      // to the next multiple of 5 (or of the target's step, if larger)
      const s = Math.max(5, v.tstep);
      const t = v.target ?? v.min;
      this._setTarget(act === "up" ? Math.floor(t / s) * s + s : Math.ceil(t / s) * s - s);
    }
  }

  _onChange(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el) return;
    el.blur();
    if (el.dataset.act === "target") this._setTarget(el.value);
    else if (el.dataset.act === "mode" && el.value)
      this._call("humidifier", "set_mode", { entity_id: this._config.entity, mode: el.value });
  }

  _render() {
    if (!this._config) return;
    const hass = this._hass;
    const entity = this._config.entity;
    const st = hass?.states?.[entity];
    let body;
    if (!hass) body = "";
    else if (!entity || !st) body = `<div class="msg">${esc(entity ? `${entity} not found` : "Pick a humidifier")}</div>`;
    else body = this._body(st);
    this.shadowRoot.innerHTML = `<style>${BASE_STYLE}${CARD_STYLE}${HUMIDIFIER_STYLE}</style><ha-card>${body}</ha-card>`;
    // the slider's number follows it while it is dragged
    const range = this.shadowRoot.querySelector("input[data-act='target']");
    const out = this.shadowRoot.querySelector(".tval");
    if (range && out) range.addEventListener("input", () => (out.textContent = `${range.value} %`));
  }

  _body(st) {
    const c = this._config;
    const h = this._humidifier;
    const hass = this._hass;
    const show = new Set(c.show || HUMIDIFIER_SHOW);
    const controls = new Set(c.controls || HUMIDIFIER_CONTROLS);
    const v = humView(hass, h, c.entity);
    const name = c.name || h?.title || st.attributes.friendly_name || c.entity;
    const current = show.has("humidity") ? v.current : null;
    const temp = show.has("temperature") && h?.temperature ? hass.states[h.temperature] : null;
    const tempText = usable(temp) ? `${whole(numberOf(temp))} ${temp.attributes.unit_of_measurement || "°C"}` : null;
    const mistNow = show.has("mist") && h?.mist_level ? numberOf(hass.states[h.mist_level]) : null;
    const alert = show.has("water") ? v.alert : "";
    const dis = v.offline ? "disabled" : "";
    const { rows, columns } = this._size(4);
    const layout = rows <= 1 ? "compact" : rows <= 3 ? "small" : columns >= 9 ? "large" : "medium";

    const iconBtn = (cls, act, label) =>
      `<button class="icn ${cls}${h?.photo_url ? " photo" : ""}${v.offline ? " offline" : v.on ? " on" : ""}" data-act="${act}" aria-label="${esc(label)}" ${
        act === "power" ? dis : ""
      }>${icon("humidifier")}${photoImg(h?.photo_url)}</button>`;
    const power = `<button class="pwr${v.on ? " on" : ""}" data-act="power" aria-pressed="${v.on}" aria-label="Power" ${dis}>${icon(
      "power",
    )}</button>`;
    const offlinePill = v.offline ? `<span class="off-pill"><span class="dot"></span>Offline</span>` : "";
    const alertPill = alert ? `<span class="warn-pill">${icon("drop")}${esc(alert)}</span>` : "";
    const hasTarget = controls.has("target") && v.target != null;
    const slider = () =>
      hasTarget
        ? `<div class="target"><span class="muted">Target</span><input type="range" data-act="target" min="${v.min}" max="${
            v.max
          }" step="${v.tstep}" value="${whole(v.target)}" aria-label="Target humidity" ${dis}><b class="tval">${whole(v.target)} %</b></div>`
        : "";
    const stepper = () =>
      hasTarget
        ? `<div class="stepper"><button class="icn xs" data-act="down" aria-label="Lower target" ${dis}>${icon(
            "minus",
          )}</button><span><b>${whole(v.target)} %</b><span class="muted"> target</span></span><button class="icn xs" data-act="up" aria-label="Raise target" ${dis}>${icon(
            "plus",
          )}</button></div>`
        : "";
    // the mist levels look pressed in Manual only; in the other modes they show the level, dimmed
    const mistSeg = () =>
      controls.has("mist") && v.count
        ? `<div class="seg mist${v.manual ? "" : " dim"}" role="group" aria-label="Mist level">${Array.from(
            { length: v.count },
            (_, i) => i + 1,
          )
            .map((n) => {
              const cur = v.on && n === v.level;
              return `<button class="${cur ? "on" : ""}" aria-pressed="${cur}" aria-label="Mist ${n}" data-act="mist" data-value="${n}" ${dis}>${n}</button>`;
            })
            .join("")}</div>`
        : "";
    const modeSeg = () =>
      controls.has("mode") && v.modes.length
        ? `<div class="seg" role="group" aria-label="Mode">${v.modes
            .map((m) => {
              const cur = v.on && m === v.mode;
              return `<button class="${cur ? "on" : ""}" aria-pressed="${cur}" data-act="mode" data-value="${esc(m)}" ${dis}>${esc(
                m,
              )}</button>`;
            })
            .join("")}</div>`
        : "";
    const modeSelect = () =>
      controls.has("mode") && v.modes.length
        ? `<span class="sel"><select data-act="mode" aria-label="Mode" ${dis}>${[...(v.on ? [] : [""]), ...v.modes]
            .map((m) => `<option value="${esc(m)}"${m === (v.on ? v.mode : "") ? " selected" : ""}>${esc(m || "Off")}</option>`)
            .join("")}</select>${icon("chevron")}</span>`
        : "";

    if (layout === "compact") {
      const narrow = columns <= 3;
      const parts = narrow
        ? [current != null ? `${whole(current)} %` : null, alert || (v.on ? v.mode : v.state)]
        : [alert || v.state, current != null ? `${whole(current)} %` : null];
      return `<div class="compact${narrow ? " narrow" : ""}" data-act="more" role="button" tabindex="0" aria-label="${esc(name)}">
        ${iconBtn(narrow ? "xs" : "sm", "power", `Power ${name}`)}
        <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st${
          v.offline || alert ? " bad-text" : ""
        }">${esc(v.offline ? "Offline" : parts.filter(Boolean).join(" · "))}</div></div>
      </div>`;
    }
    if (layout === "small")
      return `<div class="small">
        <div class="head">${iconBtn("", "power", `Power ${name}`)}
          <div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
            [v.state, current != null ? `${whole(current)} %` : null].filter(Boolean).join(" · "),
          )}</div></div>${offlinePill || alertPill}</div>
        ${hasTarget ? stepper() : mistSeg()}
      </div>`;
    const facts = [
      tempText ? `<span>Temperature <b>${esc(tempText)}</b></span>` : "",
      mistNow != null ? `<span>Mist now <b>${whole(mistNow)}</b></span>` : "",
      alertPill,
    ].join("");
    if (layout === "medium")
      return `<div class="medium">
        <div class="head">${iconBtn("", "more", `Open ${name}`)}
          <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(v.state)}</div></div>
          ${offlinePill || power}</div>
        ${
          current != null
            ? `<div class="big"><b>${whole(current)}</b><span class="muted">% humidity</span>${
                v.target != null ? `<span class="lvl muted">target ${whole(v.target)} %</span>` : ""
              }</div>`
            : ""
        }
        ${facts.trim() ? `<div class="facts">${facts}</div>` : ""}
        <div class="ctl">${slider()}${modeSeg()}</div>
      </div>`;
    // large
    const tempValue = usable(temp) ? numberOf(temp) : null;
    const stats = [
      current != null ? stile("humidity", whole(current), "%", "Humidity", { more: h?.humidity || "" }) : "",
      v.target != null ? stile("target", whole(v.target), "%", "Target") : "",
      tempValue != null
        ? stile("temperature", String(Math.round(tempValue * 10) / 10), temp.attributes.unit_of_measurement || "°C", "Temperature", {
            more: h.temperature,
          })
        : "",
      mistNow != null ? stile("mist", whole(mistNow), "", "Mist now", { more: h.mist_level }) : "",
    ].filter(Boolean);
    const status = [esc(v.state), alertPill].filter(Boolean).join(`<span aria-hidden="true">·</span>`);
    return `<div class="large">
      <div class="head">${iconBtn("", "more", `Open ${name}`)}
        <div class="who"><div class="trunc nm lg">${esc(name)}</div><div class="status muted">${status}</div></div>
        ${offlinePill || power}</div>
      ${stats.length ? `<div class="tiles" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
      ${slider()}
      <div class="ctl row">${mistSeg()}${modeSelect()}</div>
    </div>`;
  }
}

const HUMIDIFIER_STYLE = `
.warn-pill { display: inline-flex; align-items: center; gap: 4px; height: 18px; padding: 0 8px; border-radius: 9px; font-size: 11px;
  font-weight: 500; flex: none; background: color-mix(in srgb, var(--warning-color, #ffa600) 16%, transparent);
  color: var(--warning-color, #ffa600); }
.warn-pill .i { width: 11px; height: 11px; }
.seg.mist button { min-width: 0; padding: 0 2px; }
.target { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.target input { flex: 1; min-width: 0; accent-color: var(--primary-color); }
.target b { font-weight: 500; min-width: 42px; text-align: right; }
.stepper { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; font-size: 13px; }
.stepper b { font-size: 16px; font-weight: 500; }
`;

// --- the list card -----------------------------------------------------------------

const LIST_CONTROLS = ["mode", "speed", "power"];

class RoomClimateListCard extends RoomClimateCardBase {
  static getConfigForm() {
    return {
      schema: [
        { name: "title", selector: { text: {} } },
        {
          name: "items",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "all", label: "Rooms, purifiers and humidifiers" },
                { value: "purifiers", label: "Rooms and purifiers" },
                { value: "rooms", label: "Rooms" },
                { value: "devices", label: "Purifiers" },
                { value: "humidifiers", label: "Humidifiers" },
              ],
            },
          },
        },
        { name: "nest_members", selector: { boolean: {} } },
        {
          name: "controls",
          selector: {
            select: {
              multiple: true,
              mode: "list",
              options: [
                { value: "mode", label: "Mode" },
                { value: "speed", label: "Speed / level" },
                { value: "power", label: "Power" },
              ],
            },
          },
        },
      ],
      computeLabel: (s) =>
        ({ title: "Title", items: "Show", nest_members: "Purifiers under their room", controls: "Controls" })[s.name],
      computeHelper: (s) =>
        s.name === "items"
          ? "In YAML also a list of room ids, purifier fans and humidifier entities, in that order"
          : undefined,
    };
  }

  static getStubConfig() {
    return { title: "Room Climate", items: "all", controls: [...LIST_CONTROLS] };
  }

  getCardSize() {
    return 1 + this._rows().length;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6, min_rows: 2 };
  }

  // rooms with a purifier (their purifiers under them) and purifiers, each
  // once, then the humidifiers (their own section)
  _rows() {
    const snap = this._snap;
    if (!snap) return [];
    const c = this._config || {};
    const items = c.items || "all";
    const nest = c.nest_members !== false;
    const purifiers = snap.purifiers || [];
    const humidifiers = snap.humidifiers || [];
    const groups = (snap.rooms || []).filter((r) => r.entities?.fan).map((r) => ({ ...r, members: r.purifiers }));
    const rows = [];
    const humRows = [];
    const seen = new Set();
    const addPurifier = (p, sub) => {
      if (!p || seen.has(p.entity_id)) return;
      seen.add(p.entity_id);
      rows.push({ p, sub });
    };
    const addGroup = (g) => {
      if (seen.has(`group:${g.id}`)) return;
      seen.add(`group:${g.id}`);
      rows.push({ g });
      if (nest && g.thermostat) rows.push({ t: g.thermostat, sub: true });
      if (nest) for (const m of g.members || []) addPurifier(purifiers.find((p) => p.entity_id === m), true);
    };
    const addHumidifier = (h) => {
      if (!h || seen.has(h.entity_id)) return;
      seen.add(h.entity_id);
      humRows.push({ h });
    };
    if (Array.isArray(items))
      for (const id of items) {
        const g = groups.find((x) => x.id === id || x.entities.fan === id);
        if (g) addGroup(g);
        else if (id.startsWith("humidifier.")) addHumidifier(humidifiers.find((h) => h.entity_id === id));
        else addPurifier(purifiers.find((p) => p.entity_id === id), false);
      }
    else {
      if (["all", "purifiers", "rooms", "groups"].includes(items)) groups.forEach(addGroup);
      if (items === "all" || items === "purifiers" || items === "devices") for (const p of purifiers) addPurifier(p, false);
      if (items === "all" || items === "humidifiers") humidifiers.forEach(addHumidifier);
    }
    return [...rows, ...humRows];
  }

  _watched() {
    return this._rows()
      .flatMap((r) =>
        r.g
          ? [r.g.entities.fan, r.g.entities.air_quality, r.g.entities.pm1, r.g.entities.pm25, r.g.entities.pm10, r.g.entities.aqi]
          : r.t
            ? [r.t]
            : r.h
              ? [r.h.entity_id, r.h.fan, r.h.target_reached, r.h.tank_empty, r.h.tank_removed, r.h.cleaning_due]
              : [r.p.entity_id, r.p.pm25, r.p.aqi],
      )
      .filter(Boolean);
  }

  // one row: power, then its mode, then the mode's option (or a note). A room:
  // Manual or Auto, then its level or profile; a purifier: its own modes, then
  // its speed or Auto preference; a humidifier: its modes, then its mist or
  // target; a thermostat: its modes without Off, then its target. Each with
  // its actions (`power`, `setMode`, `setOpt`), as the rows call them.
  _view(r) {
    const hass = this._hass;
    const call = async (...calls) => {
      for (const [domain, service, data] of calls) {
        try {
          await this._call(domain, service, data);
        } catch {
          return;
        }
      }
    };
    if (r.t) {
      const st = hass.states[r.t];
      const a = st?.attributes || {};
      const ok = usable(st);
      const on = ok && st.state !== "off";
      const unit = hass.config?.unit_system?.temperature || "°C";
      const modes = hvacOrder(a.hvac_modes).filter((m) => m !== "off");
      const mem = ((this._last ||= {})[r.t] ||= {});
      if (on && modes.includes(st.state)) mem.mode = st.state;
      const back = modes.includes(mem.mode) ? mem.mode : modes.includes("heat") ? "heat" : modes[0];
      const target = Number(a.temperature);
      const stepBy = Number(a.target_temp_step) || (unit === "°F" ? 1 : 0.5);
      const [lo, hi] = unit === "°C" ? THERMO_TARGET_C : [Number(a.min_temp) || 45, Number(a.max_temp) || 95];
      const min = Math.max(lo, Number.isFinite(Number(a.min_temp)) ? Number(a.min_temp) : lo);
      const max = Math.min(hi, Number.isFinite(Number(a.max_temp)) ? Number(a.max_temp) : hi);
      const targets = [];
      for (let t = Math.ceil(min / stepBy) * stepBy; t <= max + 1e-9; t += stepBy)
        targets.push({ value: String(Number(t.toFixed(2))), label: degrees(t, unit) });
      // a target outside the range (a frost or eco setting): still shown
      const current = on && Number.isFinite(target) ? String(Number(target.toFixed(2))) : "";
      if (current && !targets.some((o) => o.value === current)) targets.push({ value: current, label: degrees(target, unit) });
      const action = HVAC_ACTIONS[a.hvac_action];
      const toMode = (m) => ["climate", "set_hvac_mode", { entity_id: r.t, hvac_mode: m }];
      return {
        id: r.t,
        thermo: true,
        sub: r.sub,
        name: a.friendly_name || r.t,
        offline: !ok,
        on,
        air: [a.current_temperature != null ? `${degrees(a.current_temperature, unit)} now` : null, action || null]
          .filter(Boolean)
          .join(" · "),
        modes: modes.map((m) => ({ value: m, label: HVAC_MODES[m] || m })),
        mode: on ? st.state : back,
        opt: { label: "Target", options: targets, value: current },
        power: () => call(toMode(on ? "off" : back)),
        setMode: (m) => call(toMode(m)),
        // a target picked while off: back on in its last mode first
        setOpt: (t) => call(...(on ? [] : [toMode(back)]), ["climate", "set_temperature", { entity_id: r.t, temperature: Number(t) }]),
      };
    }
    if (r.h) {
      const v = humView(hass, r.h, r.h.entity_id);
      const id = r.h.entity_id;
      const st = hass.states[id];
      const a = st?.attributes || {};
      const kind = v.mode ? modeKind(v.mode) : "manual";
      const turnOn = v.on ? [] : [["humidifier", "turn_on", { entity_id: id }]];
      let opt = null;
      let setOpt = () => {};
      if (v.mode === v.targetMode && v.target != null) {
        const targets = [];
        for (let t = v.min; t <= v.max; t += v.tstep) targets.push({ value: String(t), label: `${t} %` });
        opt = { label: "Target", options: targets, value: v.on ? String(whole(v.target)) : "" };
        setOpt = (t) => call(...turnOn, ["humidifier", "set_humidity", { entity_id: id, humidity: Number(t) }]);
      } else if (kind === "manual" && v.count) {
        opt = {
          label: "Mist",
          options: Array.from({ length: v.count }, (_, i) => ({ value: String(i + 1), label: `Mist ${i + 1}` })),
          value: v.on && v.level ? String(v.level) : "",
        };
        setOpt = (n) =>
          call(["fan", "set_percentage", { entity_id: r.h.fan, percentage: Math.floor((Number(n) * 100) / v.count) }]);
      } else if (kind === "sleep") opt = { note: "Quiet mist, display off" };
      return {
        id,
        humidifier: true,
        photo: r.h.photo_url || null,
        name: r.h.title,
        offline: v.offline,
        on: v.on,
        alert: v.alert,
        air: [
          v.current != null ? `Humidity ${whole(v.current)} %` : null,
          v.on && v.mode === v.targetMode && v.target != null ? `to ${whole(v.target)} %` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        modes: v.modes.map((m) => ({ value: m, label: modeLabel(m) })),
        mode: a.mode || "",
        opt,
        power: () => call(["humidifier", v.on ? "turn_off" : "turn_on", { entity_id: id }]),
        setMode: (m) => call(...turnOn, ["humidifier", "set_mode", { entity_id: id, mode: m }]),
        setOpt,
      };
    }
    if (r.g) {
      const v = groupView(hass, r.g);
      const pmId = r.g.entities.pm25;
      const manual = v.mode === "Manual";
      const ws = (changes) =>
        this._hass.callWS({ type: "room_climate/cards/set_room", room_id: r.g.id, ...changes }).catch(() => {});
      return {
        id: r.g.entities.fan,
        group: true,
        name: r.g.name,
        offline: v.offline,
        on: v.on,
        aqi: roomAqi(hass, r.g),
        pm: pmId ? numberOf(hass.states[pmId]) : null,
        hasPm: Boolean(pmId),
        modes: [
          { value: "manual", label: "Manual" },
          { value: "auto", label: "Auto" },
        ],
        mode: manual ? "manual" : "auto",
        opt: manual
          ? {
              label: "Level",
              options: GROUP_LEVELS.map((n) => ({ value: String(n), label: `Level ${n}` })),
              value: v.on && v.level ? String(v.level) : "",
            }
          : {
              label: "Profile",
              options: ["Quiet", "Normal", "Fast"].map((p) => ({ value: p.toLowerCase(), label: p })),
              value: v.on ? v.mode.toLowerCase() : "",
            },
        power: () => ws({ enabled: !v.on }),
        setMode: (m) => ws({ enabled: true, aq_mode: m }),
        setOpt: (o) =>
          manual ? ws({ enabled: true, aq_mode: "manual", manual_level: Number(o) }) : ws({ enabled: true, aq_mode: o, aq_profile: o }),
      };
    }
    const p = r.p;
    const st = hass.states[p.entity_id];
    const v = fanView(st, p.options?.top_speed_turbo);
    const list = v.count > 1 && !v.modes.some((m) => modeKind(m) === "manual") ? [MANUAL_MODE, ...v.modes] : v.modes;
    const manualMode = list.find((m) => modeKind(m) === "manual");
    const preset = st?.attributes?.preset_mode === "Turbo" ? manualMode : st?.attributes?.preset_mode;
    const mode = list.includes(preset) ? preset : (manualMode ?? "");
    const kind = mode ? modeKind(mode) : null;
    const pct = (n) => Math.floor((Number(n) * 100) / v.count);
    const id = p.entity_id;
    let opt = null;
    let setOpt = () => {};
    if (kind === "manual") {
      opt = {
        label: "Speed",
        options: v.speeds.map((s) => ({ value: String(s.value), label: s.label === "Turbo" ? "Turbo" : `Speed ${s.label}` })),
        value: v.on && v.manual && v.speed ? String(v.speed) : "",
      };
      setOpt = (s) =>
        s === "turbo"
          ? call(["fan", "set_preset_mode", { entity_id: id, preset_mode: "Turbo" }])
          : call(["fan", "set_percentage", { entity_id: id, percentage: pct(s) }]);
    } else if (kind === "auto" && p.auto_mode && hass.states[p.auto_mode]) {
      const pref = hass.states[p.auto_mode];
      opt = {
        label: "Auto",
        options: (pref.attributes.options || []).map((o) => ({ value: o, label: o })),
        value: v.on ? pref.state : "",
      };
      setOpt = (o) =>
        call(
          ["select", "select_option", { entity_id: p.auto_mode, option: o }],
          ...(v.on ? [] : [["fan", "turn_on", { entity_id: id, preset_mode: mode }]]),
        );
    } else if (MODE_NOTES[kind]) opt = { note: MODE_NOTES[kind] };
    return {
      id,
      group: false,
      photo: p.photo_url || null,
      sub: r.sub,
      name: p.title,
      offline: v.offline,
      on: v.on,
      quality: p.aqi ? indexLevelOf(numberOf(hass.states[p.aqi])) : null,
      pm: p.pm25 ? numberOf(hass.states[p.pm25]) : null,
      hasPm: Boolean(p.pm25),
      modes: list.map((m) => ({ value: m, label: modeLabel(m) })),
      mode,
      opt,
      power: () => call(["fan", v.on ? "turn_off" : "turn_on", { entity_id: id }]),
      setMode: (m) =>
        m === MANUAL_MODE
          ? call(["fan", "set_percentage", { entity_id: id, percentage: pct(Number(v.speed) || 1) }])
          : call(["fan", v.on ? "set_preset_mode" : "turn_on", { entity_id: id, preset_mode: m }]),
      setOpt,
    };
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const { act, id } = el.dataset;
    if (act === "more") this._moreInfo(id);
    else if (act === "power") this._views?.[id]?.power();
  }

  _onChange(ev) {
    const sel = ev.target.closest("select[data-act]");
    if (!sel || !sel.value) return;
    sel.blur();
    const v = this._views?.[sel.dataset.id];
    if (!v) return;
    if (sel.dataset.act === "mode") v.setMode(sel.value);
    else v.setOpt(sel.value);
  }

  _render() {
    if (!this._config) return;
    let body = "";
    if (!this._hass) body = "";
    else if (this._error && !this._snap) body = `<div class="msg">${esc(this._error)}</div>`;
    else if (this._snap) body = this._body();
    this.shadowRoot.innerHTML = `<style>${BASE_STYLE}${CARD_STYLE}${LIST_STYLE}</style><ha-card>${body}</ha-card>`;
  }

  _body() {
    const c = this._config;
    const controls = new Set(c.controls || LIST_CONTROLS);
    const views = this._rows().map((r) => this._view(r));
    const { columns } = this._size(0);
    const narrow = columns <= 6;
    const purifiers = views.filter((v) => !v.group && !v.humidifier && !v.thermo);
    const humidifiers = views.filter((v) => v.humidifier);
    const groups = views.filter((v) => v.group).length;
    const count = (list, noun) =>
      list.length
        ? `${list.filter((v) => v.on).length} of ${list.length} ${noun}${list.length === 1 ? "" : "s"} running`
        : "";
    const offline = [...purifiers, ...humidifiers].filter((v) => v.offline).length;
    const summary =
      [count(purifiers, "purifier"), count(humidifiers, "humidifier"), offline ? `${offline} offline` : ""]
        .filter(Boolean)
        .join(" · ") || `${groups} room${groups === 1 ? "" : "s"}`;
    const title = c.title ?? "Room Climate";
    const head = `<div class="lhead">${title ? `<div class="trunc nm lg">${esc(title)}</div>` : ""}<div class="trunc muted st">${esc(
      summary,
    )}</div></div>`;
    if (!views.length) return `<div class="list">${head}<div class="msg">No purifiers or humidifiers</div></div>`;

    this._views = Object.fromEntries(views.map((v) => [v.id, v]));
    // a mode or an option: nothing picked shows as —
    const select = (v, act, label, options, value, width) =>
      `<span class="sel sm" style="${width}"><select data-act="${act}" data-id="${esc(v.id)}" aria-label="${esc(
        `${label} for ${v.name}`,
      )}" ${v.offline ? "disabled" : ""}>${[...(value ? [] : [{ value: "", label: "—" }]), ...options]
        .map((o) => `<option value="${esc(o.value)}"${o.value === value ? " selected" : ""}>${esc(o.label)}</option>`)
        .join("")}</select>${icon("chevron")}</span>`;
    const row = (v) => {
      // a room's AQI in its source's words; a purifier's own AQI in the index's four
      const aq = v.aqi || (v.quality != null ? { word: indexWord(v.quality), color: `var(--lv-q${indexQ(v.quality)})` } : null);
      const air = v.offline
        ? "Unavailable"
        : v.thermo
          ? v.air || "No reading"
          : v.humidifier
            ? v.alert || v.air || "No humidity sensor"
          : v.pm != null
            ? `PM2.5 ${whole(v.pm)} µg/m³${aq ? ` · ${aq.word}` : ""}`
            : aq
              ? aq.word
              : v.hasPm
                ? "PM2.5 —"
                : "No air sensor";
      const who = `<span class="icn xs${v.photo ? " photo" : ""}${v.offline ? " offline" : v.on ? " on" : ""}" aria-hidden="true">${icon(
        v.group ? "home" : v.thermo ? "thermometer" : v.humidifier ? "humidifier" : "purifier",
      )}${photoImg(v.photo)}</span>
        <div class="who" data-act="more" data-id="${esc(v.id)}"><div class="trunc nm${v.group ? " grp" : ""}">${esc(v.name)}</div>
          <div class="trunc air${v.offline ? " bad-text" : v.alert ? " low-text" : " muted"}">${
            v.thermo ? "" : v.humidifier ? icon("drop", "air-i") : `<span class="dot"${aq ? ` style="background: ${aq.color}"` : ""}></span>`
          }${esc(air)}</div></div>`;
      // power, then the mode, then its option; an empty slot keeps the columns
      const wMode = narrow ? "width:84px" : "width:78px";
      const wOpt = narrow ? "flex:1;min-width:0" : "width:86px";
      const power = controls.has("power")
        ? `<button class="gpwr${v.on ? " on" : ""}" data-act="power" data-id="${esc(v.id)}" aria-pressed="${v.on}" aria-label="${esc(
            `Power of ${v.name}`,
          )}" ${v.offline ? "disabled" : ""}>${icon("power")}</button>`
        : "";
      const mode = !controls.has("mode")
        ? ""
        : v.modes.length
          ? select(v, "mode", "Mode", v.modes, v.mode, wMode)
          : `<span class="slot" style="${wMode}"></span>`;
      const opt = !controls.has("speed")
        ? ""
        : v.opt?.note
          ? `<span class="lnote trunc" style="${wOpt}" title="${esc(v.opt.note)}">${esc(v.opt.note)}</span>`
          : v.opt
            ? select(v, "opt", v.opt.label, v.opt.options, v.opt.value, wOpt)
            : `<span class="slot" style="${wOpt}"></span>`;
      if (narrow)
        return `<div class="nrow${v.sub ? " sub" : ""}"><div class="line">${who}</div>${
          power || mode || opt ? `<div class="line ctl2">${power}${mode}${opt}</div>` : ""
        }</div>`;
      return `<div class="lrow${v.sub ? " sub" : ""}">${who}${power}${mode}${opt}</div>`;
    };
    // purifiers (and groups) and humidifiers in sections of their own, when there are both
    const rest = views.filter((v) => !v.humidifier);
    const both = rest.length && humidifiers.length;
    const section = (label, list) =>
      list.length ? `${both ? `<div class="lsec muted">${label}</div>` : ""}${list.map(row).join("")}` : "";
    return `<div class="list${narrow ? " narrow" : ""}">${head}<div class="rows">${section("Air purifiers", rest)}${section(
      "Humidifiers",
      humidifiers,
    )}</div></div>`;
  }
}

const LIST_STYLE = `
.list { height: 100%; box-sizing: border-box; padding: 14px 16px; display: flex; flex-direction: column; }
.list.narrow { padding: 12px; }
.lhead { padding-bottom: 10px; }
.list.narrow .lhead { padding-bottom: 8px; }
.list.narrow .nm.lg { font-size: 15px; }
.lhead .st { margin-top: 2px; }
.rows { min-height: 0; overflow-y: auto; }
.lrow { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--divider-color); }
.lrow.sub { padding-left: 22px; }
.nrow { display: flex; flex-direction: column; gap: 8px; padding: 10px 0; border-top: 1px solid var(--divider-color); }
.nrow.sub { padding-left: 14px; }
.line { display: flex; align-items: center; gap: 10px; min-width: 0; }
.line.ctl2 { gap: 6px; }
.nm.grp { font-weight: 500; }
.lrow .nm:not(.grp), .nrow .nm:not(.grp) { font-weight: 400; }
.air { display: flex; align-items: center; gap: 5px; font-size: 12px; }
.air .air-i { width: 11px; height: 11px; color: var(--primary-color); }
.air.low-text .air-i { color: inherit; }
.lsec { padding: 12px 0 4px; font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.04em; }
.lsec:first-child { padding-top: 0; }
.slot { flex: none; }
.lnote { flex: none; font-size: 12px; color: var(--secondary-text-color); }
.pwr.sm { width: 36px; height: 36px; }
.pwr.sm .i { width: 16px; height: 16px; }
.sel.sm select { height: 28px; width: 100%; padding: 0 20px 0 8px; border-radius: 8px; font-size: 12px; }
.sel.sm .i { width: 14px; height: 14px; right: 5px; top: 7px; }
`;

// Room Climate's names, and Levoit ESPHome's for the dashboards made with
// those (a class can be defined once only: each alias is a subclass). The
// card picker offers Room Climate's.
const CARDS = [
  ["purifier", RoomClimatePurifierCard],
  ["room", RoomClimateRoomCard],
  ["group", RoomClimateGroupCard],
  ["humidifier", RoomClimateHumidifierCard],
  ["list", RoomClimateListCard],
];
for (const [kind, Card] of CARDS) {
  const name = `room-climate-${kind}-card`;
  customElements.get(name) || customElements.define(name, Card);
  // Levoit ESPHome had no room card
  if (kind === "room") continue;
  const alias = `levoit-${kind}-card`;
  customElements.get(alias) || customElements.define(alias, class extends Card {});
}

window.customCards = window.customCards || [];
for (const card of [
  {
    type: "room-climate-purifier-card",
    name: "Purifier",
    description: "A purifier: power, PM2.5, AQI, CADR, filter, speed and mode. From 12 × 4 down to 3 × 1.",
  },
  {
    type: "room-climate-room-card",
    name: "Room",
    description: "A room: temperature, humidity, PM2.5, its AQI, the air quality mode and the humidity mode and target.",
  },
  {
    type: "room-climate-group-card",
    name: "Room air quality",
    description: "A room's purifiers: its air, CADR, purifiers, mode and level. From 12 × 5 down to 3 × 1.",
  },
  {
    type: "room-climate-humidifier-card",
    name: "Humidifier",
    description:
      "A humidifier: power, humidity, target, temperature, tank, mode and mist level. From 12 × 4 down to 3 × 1.",
  },
  {
    type: "room-climate-list-card",
    name: "Room Climate list",
    description: "Rooms, purifiers and humidifiers in rows, each with mode, speed, level or mist, and power.",
  },
])
  if (!window.customCards.some((c) => c.type === card.type))
    window.customCards.push({ ...card, preview: true, documentationURL: DOC_URL });
