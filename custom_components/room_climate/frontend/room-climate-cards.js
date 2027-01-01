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
  home: "M10,20V14H14V20H19V12H22L12,3L2,12H5V20H10Z",
  // mdi:thermometer
  thermometer: "M15 13V5A3 3 0 0 0 9 5V13A5 5 0 1 0 15 13M12 4A1 1 0 0 1 13 5V8H11V5A1 1 0 0 1 12 4Z",
  // a humidifier: its body with a drop and a slot cut out (evenodd)
  humidifier:
    "M7,3H17A3,3 0 0,1 20,6V18A3,3 0 0,1 17,21H7A3,3 0 0,1 4,18V6A3,3 0 0,1 7,3M12,6C10.5,8 9,9.8 9,11.5A3,3 0 0,0 15,11.5C15,9.8 13.5,8 12,6M8,16V18H16V16H8Z",
  drop: "M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z",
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

// --- the controls, Tessera style (as on the panel's pages) -------------------------
// The disc is the power. Tracks hold keys: a mode, a speed, a target with − and
// +. The pick is lit (`on`, `ton` for a temperature); the speed another mode
// runs at is lit softly (`soft`). A pick while off switches it on.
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
const modeLabel = (m) => (m === MANUAL_MODE ? "Manual" : m.charAt(0).toUpperCase() + m.slice(1));
// a pick's action: Home Assistant services in a row ([domain, service, data]),
// or a command of Room Climate's
const callAttrs = (...calls) => `data-act="call" data-calls="${esc(JSON.stringify(calls))}"`;
const wsAttrs = (msg) => `data-act="ws" data-msg="${esc(JSON.stringify(msg))}"`;

// the power disc; `attrs` null: an icon only (the card shows no power)
const tkDisc = (kind, ico, on, label, attrs) => {
  const cls = `tk-disc${kind ? ` ${kind}` : ""}${on ? "" : " off"}`;
  return attrs == null
    ? `<span class="${cls}" aria-hidden="true">${icon(ico)}</span>`
    : `<button class="${cls}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(label)}" ${attrs}>${icon(ico)}</button>`;
};
const tkTrack = (label, on, buttons, aria, cls = "") =>
  `<div class="tk-trk${cls ? ` ${cls}` : ""}${on ? "" : " off"}" role="group" aria-label="${esc(aria)}">${
    label ? `<span class="tk-lab">${esc(label)}</span>` : ""
  }${buttons}</div>`;
const tkKey = (text, lit, attrs, aria = "") =>
  `<button class="tk-sg${lit ? ` ${lit}` : ""}" aria-pressed="${lit === "on" || lit === "ton"}"${
    aria ? ` aria-label="${esc(aria)}"` : ""
  } ${attrs}>${esc(text)}</button>`;
// − or + beside a target (`attrs` none at a limit)
const tkStep = (sign, label, attrs) => `<button class="tk-tb" aria-label="${esc(label)}" ${attrs || "disabled"}>${sign}</button>`;
// a control: { disc, parts: [{ kind: "mode" | "speed", html }], dim }, the
// parts a card shows (`modes`, `speeds`) beside the disc
const tkParts = (ctl, { modes = true, speeds = true } = {}) =>
  (ctl?.parts || [])
    .filter((p) => p.html && (p.kind === "mode" ? modes : speeds))
    .map((p) => p.html)
    .join("");
const tkCtl = (ctl, show) => {
  if (!ctl) return "";
  const tracks = tkParts(ctl, show);
  return `<div class="tk-ctl${ctl.dim ? " dim" : ""}" data-act="none">${ctl.disc}${tracks ? `<div class="tk-trks">${tracks}</div>` : ""}</div>`;
};
// tracks without their disc (the card's icon is the power)
const tkTracks = (ctl, show) => {
  const tracks = tkParts(ctl, show);
  return tracks ? `<div class="tk-trks${ctl.dim ? " dim" : ""}" data-act="none">${tracks}</div>` : "";
};

// A purifier: its own modes as keys (Auto first), then its speeds. A speed
// picks Manual (its Manual preset first, where it has one); the speed it runs
// at in another mode is lit softly. Turbo is its top speed.
const fanCtl = (hass, entity, { name, topTurbo, power = true }) => {
  const st = hass.states[entity];
  const a = st?.attributes || {};
  const v = fanView(st, topTurbo);
  const on = v.on;
  const pct = (n) => Math.floor((Number(n) * 100) / v.count);
  const list = v.count > 1 && !v.modes.some((m) => modeKind(m) === "manual") ? [MANUAL_MODE, ...v.modes] : v.modes;
  const manualPreset = v.modes.find((m) => modeKind(m) === "manual");
  const preset = a.preset_mode === "Turbo" ? (manualPreset ?? MANUAL_MODE) : a.preset_mode;
  const current = list.includes(preset) ? preset : (list.find((m) => modeKind(m) === "manual") ?? null);
  const speeds = v.speeds.length > 1;
  const set = (data) => ({ entity_id: entity, ...data });
  const pick = (m) =>
    m === MANUAL_MODE
      ? callAttrs(["fan", "set_percentage", set({ percentage: pct(Number(v.speed) || 1) })])
      : callAttrs(["fan", on ? "set_preset_mode" : "turn_on", set({ preset_mode: m })]);
  const speedAt = (s) =>
    s.value === "turbo"
      ? callAttrs(["fan", on ? "set_preset_mode" : "turn_on", set({ preset_mode: "Turbo" })])
      : !manualPreset || v.manual
        ? callAttrs(["fan", "set_percentage", set({ percentage: pct(s.value) })])
        : callAttrs(
            ["fan", on ? "set_preset_mode" : "turn_on", set({ preset_mode: manualPreset })],
            ["fan", "set_percentage", set({ percentage: pct(s.value) })],
          );
  const keys = list
    .filter((m) => !(speeds && modeKind(m) === "manual"))
    .sort((x, y) => (modeKind(y) === "auto") - (modeKind(x) === "auto"))
    .map((m) => tkKey(modeLabel(m), on && m === current ? "on" : "", pick(m)))
    .join("");
  const speedKeys = v.speeds
    .map((s) =>
      tkKey(
        s.label,
        on && s.value === v.speed ? (v.manual ? "on" : "soft") : "",
        speedAt(s),
        s.label === "Turbo" ? "Turbo" : `Speed ${s.label}`,
      ),
    )
    .join("");
  return {
    on,
    dim: v.offline,
    disc: tkDisc("", "purifier", on, `${on ? "Switch off" : "Switch on"} ${name}`, power ? callAttrs(["fan", on ? "turn_off" : "turn_on", set({})]) : null),
    parts: [
      { kind: "mode", html: keys ? tkTrack("", on, keys, `Modes of ${name}`, "modes") : "" },
      { kind: "speed", html: speeds ? tkTrack("", on, speedKeys, `Speeds of ${name}`, v.speeds.length > 5 ? "tight" : "") : "" },
    ],
  };
};

// A humidifier: its Auto (or Humidity) with its target, − and + beside it
// (they pick it too), its other modes, then its mist levels. A mist level picks
// Manual; the level it runs at in another mode is lit softly.
const humCtl = (hass, h, entity, { name, power = true }) => {
  const v = humView(hass, h, entity);
  const on = v.on;
  const set = (data) => ({ entity_id: entity, ...data });
  const turnOn = on ? [] : [["humidifier", "turn_on", set({})]];
  const autoMode = v.modes.find((m) => modeKind(m) === "auto");
  const manualMode = v.modes.find((m) => modeKind(m) === "manual");
  const mist = v.count > 0 && h?.fan;
  const pick = (m) => callAttrs(...turnOn, ["humidifier", "set_mode", set({ mode: m })]);
  let auto = "";
  if (autoMode && v.target != null) {
    const now = Math.round(v.target);
    const inAuto = on && v.mode === autoMode;
    const to = (delta) => {
      const next = Math.min(v.max, Math.max(v.min, now + delta * v.tstep));
      if (next === now) return "";
      const target = ["humidifier", "set_humidity", set({ humidity: next })];
      return inAuto ? callAttrs(target) : callAttrs(...turnOn, ["humidifier", "set_mode", set({ mode: autoMode })], target);
    };
    auto = `${tkStep("−", "Lower the target", to(-1))}${tkKey(`${modeLabel(autoMode)} · ${now} %`, inAuto ? "on" : "", pick(autoMode))}${tkStep(
      "+",
      "Raise the target",
      to(1),
    )}`;
  }
  const keys = v.modes
    .filter((m) => !(auto && m === autoMode) && !(mist && m === manualMode))
    .map((m) => tkKey(modeLabel(m), on && m === v.mode ? "on" : "", pick(m)))
    .join("");
  const levelAt = (n) => {
    const level = ["fan", "set_percentage", { entity_id: h.fan, percentage: Math.floor((n * 100) / v.count) }];
    return v.manual || !manualMode ? callAttrs(...turnOn, level) : callAttrs(...turnOn, ["humidifier", "set_mode", set({ mode: manualMode })], level);
  };
  const levels = mist
    ? Array.from({ length: v.count }, (_, i) => i + 1)
        .map((n) => tkKey(String(n), on && n === v.level ? (v.manual ? "on" : "soft") : "", levelAt(n), `Mist ${n}`))
        .join("")
    : "";
  return {
    on,
    dim: v.offline,
    disc: tkDisc("h", "drop", on, `${on ? "Switch off" : "Switch on"} ${name}`, power ? callAttrs(["humidifier", on ? "turn_off" : "turn_on", set({})]) : null),
    parts: [
      { kind: "mode", html: auto || keys ? tkTrack("", on, `${auto}${keys}`, `Modes of ${name}`, "modes") : "" },
      { kind: "speed", html: levels ? tkTrack("", on, levels, `Mist levels of ${name}`, v.count > 5 ? "tight" : "") : "" },
    ],
  };
};

// A climate entity: Heat (or Cool) − target +, then its other modes (Auto: its
// own schedule). A target or a mode switches it on; the disc goes off, or back
// to its last mode. `last`: the card's memory of each one's last mode and
// target; `clamp`: the main thermostat's 17-26 °C.
const climateCtl = (hass, entity, { name, step, clamp = false, last = {}, power = true }) => {
  const st = hass.states[entity];
  if (!st) return null;
  const ok = usable(st);
  const a = st.attributes || {};
  const on = ok && st.state !== "off";
  const list = hvacOrder(a.hvac_modes).filter((m) => m !== "off");
  const mem = (last[entity] ||= {});
  if (on && list.includes(st.state)) mem.mode = st.state;
  const back = list.includes(mem.mode) ? mem.mode : list.includes("heat") ? "heat" : list[0];
  const current = on ? st.state : back;
  const unit = hass.config?.unit_system?.temperature || "°C";
  if (a.temperature != null && Number.isFinite(Number(a.temperature))) mem.target = Number(a.temperature);
  const toMode = (m) => ["climate", "set_hvac_mode", { entity_id: entity, hvac_mode: m }];
  const lit = (m) => (!on || current !== m ? "" : ["cool", "dry", "fan_only"].includes(m) ? "on" : "ton");
  const word = (m) => HVAC_MODES[m] || m;
  const withTarget = list.filter((m) => ["heat", "cool", "heat_cool"].includes(m));
  const tMode = withTarget.includes(current) ? current : withTarget.includes(back) ? back : withTarget[0];
  let target = "";
  if (tMode && on && current === tMode && a.temperature == null && a.target_temp_low != null && a.target_temp_high != null)
    target = tkTrack(
      word(tMode),
      on,
      tkKey(`${Math.round(a.target_temp_low * 10) / 10}–${degrees(a.target_temp_high, unit)}`, lit(tMode), callAttrs(toMode(tMode))),
      `${word(tMode)} within a range`,
      "fit",
    );
  else if (tMode && mem.target != null) {
    const v = mem.target;
    const stepBy = Number(a.target_temp_step) || Number(step) || (unit === "°F" ? 1 : 0.5);
    const [lo, hi] = clamp && unit === "°C" ? THERMO_TARGET_C : [-Infinity, Infinity];
    const min = Math.max(lo, Number.isFinite(Number(a.min_temp)) ? Number(a.min_temp) : -Infinity);
    const max = Math.min(hi, Number.isFinite(Number(a.max_temp)) ? Number(a.max_temp) : Infinity);
    const inMode = on && current === tMode;
    const to = (delta) => {
      const next = Number((Math.round(Math.min(max, Math.max(min, v + delta)) / stepBy) * stepBy).toFixed(2));
      if (next === v) return "";
      const set = ["climate", "set_temperature", { entity_id: entity, temperature: next }];
      return inMode ? callAttrs(set) : callAttrs(toMode(tMode), set);
    };
    target = tkTrack(
      word(tMode),
      on,
      `${tkStep("−", "Lower the target temperature", to(-stepBy))}${tkKey(
        `Target ${v.toFixed(stepBy < 1 ? 1 : 0)} ${unit}`,
        lit(tMode),
        callAttrs(toMode(tMode)),
      )}${tkStep("+", "Raise the target temperature", to(stepBy))}`,
      `${word(tMode)} to a target`,
      "fit",
    );
  }
  const rest = target ? list.filter((m) => m !== tMode) : list;
  const keys = rest.map((m) => tkKey(m === "auto" ? "Auto · its schedule" : word(m), lit(m), callAttrs(toMode(m)))).join("");
  const offable = (a.hvac_modes || []).includes("off");
  const powerAttrs = offable
    ? callAttrs(toMode(on ? "off" : back))
    : callAttrs(["climate", on ? "turn_off" : "turn_on", { entity_id: entity }]);
  return {
    on,
    dim: !ok,
    disc: tkDisc("t", "thermometer", on, `${on ? "Switch off" : "Switch on"} ${name}`, power ? powerAttrs : null),
    parts: [
      { kind: "speed", html: target },
      { kind: "mode", html: keys ? tkTrack("", on, keys, `Modes of ${name}`, "modes") : "" },
    ],
  };
};

// A room's purifiers: Auto in a profile, or Manual at a speed 1-4; the speed
// Auto runs at lit softly. `act`: { power, profile(p), speed(l) }, the picks.
const aqCtl = ({ name, on, preset, level, dim, act, ico = "purifier" }) => {
  const manual = preset === "Manual";
  const profiles = ["Quiet", "Normal", "Fast"].map((p) => tkKey(p, on && preset === p ? "on" : "", act.profile(p))).join("");
  const speeds = [1, 2, 3, 4]
    .map((l) => tkKey(String(l), on && level === l ? (manual ? "on" : "soft") : "", act.speed(l), `Speed ${l}`))
    .join("");
  return {
    on,
    dim,
    disc: tkDisc("", ico, on, `${on ? "Switch off" : "Switch on"} the purifiers in ${name}`, act.power),
    parts: [
      { kind: "mode", html: tkTrack("Auto", on, profiles, `Auto profiles for ${name}`, "fit") },
      { kind: "speed", html: tkTrack("", on, speeds, `Speeds for ${name}`) },
    ],
  };
};
// the same for a room, by Room Climate's command (as on the room's page)
const roomAqCtl = (hass, r, name, { ico, power = true } = {}) => {
  const fan = hass.states[r.entities?.fan];
  const on = fan?.state === "on";
  const ws = (changes) => wsAttrs({ type: "room_climate/cards/set_room", room_id: r.id, ...changes });
  return aqCtl({
    name,
    on,
    preset: fan?.attributes?.preset_mode,
    level: on ? Math.round((Number(fan.attributes.percentage) || 0) / 25) : 0,
    dim: !usable(fan),
    ico,
    act: {
      power: power ? ws({ enabled: !on }) : null,
      profile: (p) => ws({ enabled: true, aq_mode: p.toLowerCase(), aq_profile: p.toLowerCase() }),
      speed: (l) => ws({ enabled: true, aq_mode: "manual", manual_level: l }),
    },
  });
};

// A room's humidifiers: Auto to the target (− and +), or Manual at a mist
// level 1-4 (on/off ones: On); the level Auto runs at lit softly.
const roomHumCtl = (hass, r, name, mist) => {
  const hum = hass.states[r.entities?.humidifier];
  const a = hum?.attributes || {};
  const on = hum?.state === "on";
  const manual = a.mode === "Manual";
  const level = on ? Number(a.level) || 0 : 0;
  const target = Number(a.humidity);
  const ws = (changes) => wsAttrs({ type: "room_climate/cards/set_room", room_id: r.id, ...changes });
  const set = (changes) => ws({ hum_enabled: true, ...changes });
  let auto = "";
  if (Number.isFinite(target)) {
    const to = (delta) => {
      const next = Math.min(HUM_TARGET[1], Math.max(HUM_TARGET[0], target + delta));
      return next === target ? "" : set({ hum_mode: "auto", hum_target: next });
    };
    auto = `${tkStep("−", "Lower the target", to(-1))}${tkKey(`Target ${target} %`, on && !manual ? "on" : "", set({ hum_mode: "auto" }))}${tkStep(
      "+",
      "Raise the target",
      to(1),
    )}`;
  }
  const levels = (mist ? [1, 2, 3, 4] : [1])
    .map((l) =>
      tkKey(
        mist ? String(l) : "On",
        on && manual && (!mist || level === l) ? "on" : on && (mist ? level === l : level > 0) ? "soft" : "",
        set(mist ? { hum_mode: "manual", hum_manual_level: l } : { hum_mode: "manual" }),
        mist ? `Mist level ${l}` : "",
      ),
    )
    .join("");
  return {
    on,
    dim: !usable(hum),
    disc: tkDisc("h", "drop", on, `${on ? "Switch off" : "Switch on"} the humidifiers in ${name}`, ws({ hum_enabled: !on })),
    parts: [
      { kind: "mode", html: auto ? tkTrack("Auto", on, auto, `Auto for ${name}`, "fit") : "" },
      { kind: "speed", html: tkTrack("", on, levels, `${mist ? "Mist levels" : "Power"} for ${name}`) },
    ],
  };
};

const BASE_STYLE = `
:host { display: block; height: 100%; }
ha-card { height: 100%; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column;
  --lv-q0: #2e9e44; --lv-q1: #e2c22a; --lv-q2: #f59a23; --lv-q3: #e2402b; --lv-q4: #b3171a;
  --lv-track: var(--secondary-background-color, color-mix(in srgb, var(--primary-text-color) 7%, transparent));
  --lv-temp: #d84315; --lv-hum: #0288d1;
  --lv-accent: color-mix(in srgb, var(--primary-color) 72%, var(--primary-text-color)); }
.i { width: 20px; height: 20px; fill: currentColor; flex: none; }
.trunc { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.muted { color: var(--secondary-text-color); }
/* keyboard focus: the design guidelines' ring, on every control */
:where(button, a, input, select, [tabindex], [role="button"]):focus-visible {
  outline: 2px solid var(--ha-color-focus, var(--primary-color)); outline-offset: 2px; }
.icn { width: 40px; height: 40px; border-radius: var(--ha-border-radius-circle, 50%); border: 0; padding: 0; flex: none; display: inline-flex;
  align-items: center; justify-content: center; background: var(--lv-track); color: var(--secondary-text-color);
  cursor: pointer; }
.icn.on { background: color-mix(in srgb, var(--primary-color) 18%, transparent); color: var(--primary-color); }
/* the product photo over the icon (which shows while it loads, or without one); on: a ring */
.icn.photo { position: relative; overflow: hidden; }
.icn.photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.icn.photo.on { box-shadow: 0 0 0 2px var(--primary-color); }
.icn.offline { opacity: 0.5; }
.icn.sm { width: 36px; height: 36px; } .icn.xs { width: 32px; height: 32px; } .icn.xs .i { width: 16px; height: 16px; }
.stat { background: var(--lv-track); border-radius: var(--ha-border-radius-lg, 12px); padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px); min-width: 0; }
.stat b { display: flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-medium, 500); }
.stat span { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.dot { width: 8px; height: 8px; border-radius: var(--ha-border-radius-circle, 50%); flex: none; display: inline-block; background: var(--divider-color); }
.dot.q0 { background: var(--lv-q0); } .dot.q1 { background: var(--lv-q1); }
.dot.q2 { background: var(--lv-q2); } .dot.q3 { background: var(--lv-q3); }
.dot.q4 { background: var(--lv-q4); }
.chip { display: inline-flex; align-items: center; gap: var(--ha-space-1, 4px); height: 18px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px); font-size: var(--ha-font-size-s, 12px);
  font-weight: var(--ha-font-weight-medium, 500); white-space: nowrap; background: color-mix(in srgb, var(--primary-color) 14%, transparent);
  color: var(--primary-color); }
.chip .i { width: 11px; height: 11px; }
.off-pill { display: inline-flex; align-items: center; gap: var(--ha-space-1, 4px); height: 18px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px); font-size: var(--ha-font-size-s, 12px);
  font-weight: var(--ha-font-weight-medium, 500); background: color-mix(in srgb, var(--error-color, #db4437) 14%, transparent);
  color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); flex: none; }
.fbar { display: inline-block; width: 24px; height: 4px; border-radius: var(--ha-border-radius-pill, 9999px); background: var(--divider-color); overflow: hidden; }
.fbar span { display: block; height: 100%; background: var(--success-color, #43a047); }
.fbar.low span { background: var(--warning-color, #ffa600); } .fbar.bad span { background: var(--error-color, #db4437); }
.low-text { color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); } .bad-text { color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); }
.msg { padding: var(--ha-space-4, 16px); color: var(--secondary-text-color); font-size: var(--ha-font-size-m, 14px); }
.tiles { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: var(--ha-space-2, 8px); }
.tile { display: flex; flex-direction: column; gap: var(--ha-space-1, 4px); min-width: 0; padding: var(--ha-space-2, 8px) var(--ha-space-2, 8px); border: 1px solid var(--divider-color);
  border-radius: var(--ha-border-radius-lg, 12px); background: var(--card-background-color, #fff); box-sizing: border-box; }
.tile[data-act] { cursor: pointer; }
.t-top { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--ha-space-2, 8px); height: 26px; margin-bottom: var(--ha-space-1, 4px); }
.t-ico { width: 26px; height: 26px; border-radius: var(--ha-border-radius-md, 8px); flex: none; display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--c) 14%, transparent); color: var(--c); }
.t-ico svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.t-val { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; min-width: 0; line-height: 1; white-space: nowrap; }
.t-val b { font-size: var(--ha-font-size-xl, 20px); font-weight: var(--ha-font-weight-bold, 700); font-variant-numeric: tabular-nums; }
.t-val sup { font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color); line-height: var(--ha-line-height-condensed, 1.2); }
.t-nl { display: flex; align-items: center; gap: var(--ha-space-1, 4px); min-width: 0; font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); }
.t-lbl { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t-nl .dot { width: 7px; height: 7px; }
.t-range { min-height: 12px; font-size: var(--ha-font-size-xs, 10px); color: var(--secondary-text-color); white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.tile.word .t-top { justify-content: flex-start; align-items: center; }
.t-word { min-width: 0; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-bold, 700); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* the controls, Tessera style: the disc is the power; tracks of keys */
.tk-ctl { display: flex; align-items: flex-start; gap: var(--ha-space-2, 8px); min-width: 0; }
.tk-ctl.dim, .tk-trks.dim { opacity: 0.4; pointer-events: none; }
.tk-disc { width: 44px; height: 44px; border-radius: var(--ha-border-radius-circle, 50%); border: 0; padding: 0; flex: none; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--primary-color) 16%, transparent); color: var(--lv-accent); }
span.tk-disc { cursor: default; }
.tk-disc .i { width: 22px; height: 22px; }
.tk-disc.h { background: color-mix(in srgb, var(--lv-hum) 16%, transparent); color: var(--lv-hum); }
.tk-disc.t { background: color-mix(in srgb, var(--lv-temp) 14%, transparent); color: var(--lv-temp); }
.tk-disc.off { background: var(--lv-track); color: var(--secondary-text-color); }
.tk-trks { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); flex: 1; min-width: 0; }
.tk-trk { display: flex; align-items: center; gap: var(--ha-space-1, 4px); padding: var(--ha-space-1, 4px); border-radius: var(--ha-border-radius-pill, 9999px); background: var(--lv-track);
  flex: 1 1 190px; min-width: 0; box-sizing: border-box; }
.tk-trk.off .tk-sg, .tk-trk.off .tk-lab { opacity: 0.55; }
.tk-lab { flex: none; padding: 0 var(--ha-space-1, 4px) 0 var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); color: var(--secondary-text-color); }
.tk-sg { flex: 1 1 auto; min-width: 0; height: 34px; padding: 0 var(--ha-space-2, 8px); border: 0; border-radius: var(--ha-border-radius-pill, 9999px); background: transparent;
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
.tk-trk.modes { flex: 0 1 auto; min-width: auto; }
.tk-trk.fit { flex: 1 1 auto; min-width: auto; }
.tk-trk.modes .tk-sg, .tk-trk.fit .tk-sg { flex: 1 0 auto; }
.tk-trk.modes .tk-sg { padding: 0 var(--ha-space-3, 12px); }
.tk-trk.tight { gap: 0; }
.tk-trk.tight .tk-sg { padding: 0 var(--ha-space-1, 4px); }
/* small cards and lists: smaller keys */
.tk-sm .tk-disc { width: 36px; height: 36px; } .tk-sm .tk-disc .i { width: 18px; height: 18px; }
.tk-sm .tk-trks { gap: var(--ha-space-2, 8px); }
.tk-sm .tk-trk { padding: 2px; flex-basis: 150px; }
.tk-sm .tk-trk.modes { flex-basis: auto; }
.tk-sm .tk-sg { height: 28px; font-size: var(--ha-font-size-s, 12px); }
.tk-sm .tk-trk.modes .tk-sg { padding: 0 var(--ha-space-2, 8px); }
.tk-sm .tk-trk.fit { gap: 2px; }
.tk-sm .tk-trk.fit .tk-sg { padding: 0 var(--ha-space-1, 4px); }
.tk-sm .tk-trk.tight .tk-sg { padding: 0 2px; }
.tk-sm .tk-tb { width: 24px; height: 24px; font-size: var(--ha-font-size-l, 16px); }
.tk-sm .tk-lab { font-size: var(--ha-font-size-s, 12px); padding: 0 2px 0 var(--ha-space-1, 4px); }
`;

class RoomClimateCardBase extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._snap = null;
    this._key = "";
    this.shadowRoot.addEventListener("click", (ev) => this._click(ev));
  }

  // the controls' picks (services in a row, or Room Climate's command); a
  // click beside them does nothing; the rest is the card's own
  async _click(ev) {
    const el = ev.target.closest("[data-act]");
    if (el?.dataset.act === "none") return;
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
    // the disc is the power, then its modes and speeds
    const ctl = fanCtl(hass, c.entity, { name, topTurbo: p?.options?.top_speed_turbo });
    const parts = { modes: controls.has("mode"), speeds: controls.has("speed") };

    const iconBtn = (cls, act, label) =>
      `<button class="icn ${cls}${p?.photo_url ? " photo" : ""}${v.offline ? " offline" : v.on ? " on" : ""}" data-act="${act}" aria-label="${esc(label)}" ${
        act === "power" ? dis : ""
      }>${icon("purifier")}${photoImg(p?.photo_url)}</button>`;
    const filterLevel = filter == null ? "" : filter < 10 ? "bad" : filter < 25 ? "low" : "";
    const filterBar =
      filter == null
        ? ""
        : `<span class="filt" role="img" aria-label="Filter ${whole(filter)} % left">${icon("filter")}<span class="fbar ${filterLevel}"><span style="width:${Math.max(
            0,
            Math.min(100, filter),
          )}%"></span></span>${whole(filter)} %</span>`;
    const groupChip = group ? `<span class="chip">${icon("home")}${esc(group.name)}</span>` : "";
    const offlinePill = v.offline ? `<span class="off-pill"><span class="dot"></span>Offline</span>` : "";
    const state = v.offline ? "" : v.state;

    if (layout === "compact") {
      const narrow = columns <= 3;
      const bits = narrow
        ? [pm != null ? whole(pm) : null, v.on ? v.speedLabel || v.mode : v.state].filter(Boolean)
        : [v.state, pm != null ? `${whole(pm)} µg/m³` : null].filter(Boolean);
      return `<div class="compact${narrow ? " narrow" : ""}" data-act="more" role="button" tabindex="0" aria-label="${esc(name)}">
        ${iconBtn(narrow ? "xs" : "sm", "power", `Power ${name}`)}
        <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st${v.offline ? " bad-text" : ""}">${esc(
          v.offline ? "Offline" : bits.join(" · "),
        )}</div></div>
      </div>`;
    }
    // small: the icon is the power; its speeds under it
    if (layout === "small")
      return `<div class="small tk-sm">
        <div class="head">${iconBtn("", "power", `Power ${name}`)}
          <div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
            v.offline ? "Unavailable" : [v.state, pm != null ? `${whole(pm)} µg/m³` : null].filter(Boolean).join(" · "),
          )}</div></div>${offlinePill}</div>
        <div class="ctl">${tkTracks(ctl, { modes: false, speeds: parts.speeds })}</div>
      </div>`;
    const head = (lg, status) => `<div class="head"><div class="who" data-act="more"><div class="trunc nm${lg ? " lg" : ""}">${esc(name)}</div>${
      status ? `<div class="status muted">${status}</div>` : ""
    }</div>${offlinePill}</div>`;
    if (layout === "medium") {
      const facts = [
        cadr != null ? `<span>CADR <b>${whole(cadr)}</b> m³/h</span>` : "",
        filter != null ? `<span>Filter <b class="${filterLevel ? `${filterLevel}-text` : ""}">${whole(filter)} %</b></span>` : "",
        groupChip,
      ].join("");
      return `<div class="medium">
        ${head(false, esc(state))}
        ${
          pm != null || aqi != null
            ? `<div class="big">${pm != null ? `<b>${whole(pm)}</b><span class="muted">PM2.5 µg/m³</span>` : ""}${
                aqi != null ? `<span class="lvl"><span class="dot q${indexQ(aqi)}"></span><span class="muted">${esc(indexWord(aqi))}</span></span>` : ""
              }</div>`
            : ""
        }
        ${facts.trim() ? `<div class="facts">${facts}</div>` : ""}
        <div class="ctl">${tkCtl(ctl, parts)}</div>
      </div>`;
    }
    // large
    const stats = [
      pm != null ? stile("pm25", whole(pm), "µg/m³", "PM2.5", { more: p.pm25 }) : "",
      aqi != null ? stile("aqi", indexWord(aqi), "", "AQI", { dot: aqi, more: p.aqi }) : "",
      cadr != null ? stile("cadr", whole(cadr), "m³/h", "CADR", { more: p.cadr }) : "",
    ].filter(Boolean);
    const status = [state ? esc(state) : "", groupChip, filterBar].filter(Boolean).join(`<span aria-hidden="true">·</span>`);
    return `<div class="large">
      ${head(true, status)}
      ${stats.length ? `<div class="tiles" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
      <div class="ctl">${tkCtl(ctl, parts)}</div>
    </div>`;
  }
}

// the layouts, shared by the purifier and the group card
const CARD_STYLE = `
.large, .medium, .small { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; }
.large { padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px); gap: var(--ha-space-3, 12px); }
.medium { padding: var(--ha-space-3, 12px); gap: var(--ha-space-2, 8px); }
.small { padding: var(--ha-space-2, 8px); gap: var(--ha-space-2, 8px); }
.head { display: flex; align-items: center; gap: var(--ha-space-3, 12px); min-width: 0; }
.medium .head, .small .head { gap: var(--ha-space-2, 8px); }
.who { flex: 1; min-width: 0; cursor: pointer; }
.nm { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.nm.lg { font-size: var(--ha-font-size-l, 16px); }
.st { font-size: var(--ha-font-size-s, 12px); margin-top: 1px; }
.status { display: flex; align-items: center; gap: var(--ha-space-2, 8px); margin-top: var(--ha-space-1, 4px); font-size: var(--ha-font-size-s, 12px); flex-wrap: wrap; }
.filt { display: inline-flex; align-items: center; gap: var(--ha-space-1, 4px); }
.filt .i { width: 11px; height: 11px; }
.stats { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: var(--ha-space-2, 8px); }
.big { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); padding: 2px 2px 0; }
.big b { font-size: var(--ha-font-size-4xl, 32px); font-weight: var(--ha-font-weight-medium, 500); line-height: 1; }
.big span { font-size: var(--ha-font-size-s, 12px); }
.big .lvl { margin-left: auto; display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); align-self: center; }
.facts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ha-space-2, 8px) var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); padding: 0 2px; }
.facts b { font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-text-color); }
.facts b.low-text { color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); } .facts b.bad-text { color: var(--ha-color-on-danger-normal, var(--error-color, #db4437)); }
.ctl { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); margin-top: auto; }
.small .ctl { margin-top: auto; }
.compact { height: 100%; box-sizing: border-box; padding: 0 var(--ha-space-2, 8px); display: flex; align-items: center; gap: var(--ha-space-2, 8px); cursor: pointer; }
.compact.narrow { padding: 0 var(--ha-space-2, 8px); gap: var(--ha-space-2, 8px); }
.compact.narrow .nm { font-size: var(--ha-font-size-m, 14px); }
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
    const { rows, columns } = this._size(5);
    const layout = rows <= 1 ? "compact" : rows <= 3 ? "small" : columns >= 9 ? "large" : "medium";
    const word = a?.word || "";
    // the air first, then what the purifiers do about it
    const status = v.offline ? "Unavailable" : !v.on ? "Off · purifiers off" : [word, v.state].filter(Boolean).join(" · ");
    const short = !v.on ? v.state : [v.mode, v.level ? `L${v.level}` : null].filter(Boolean).join(" · ");
    const pmText = pm?.value != null ? `${whole(pm.value)} µg/m³` : null;
    const iconCls = `icn${v.offline ? " offline" : v.on ? " on" : ""}`;
    const offlinePill = v.offline ? `<span class="off-pill"><span class="dot"></span>Offline</span>` : "";
    // the group's fan: a profile picks Auto, a level Manual (for one hold time)
    const fan = e.fan;
    const ctl = aqCtl({
      name,
      on: v.on,
      preset: v.on ? v.mode : "",
      level: v.level,
      dim: v.offline,
      ico: "group",
      act: {
        power: callAttrs(["fan", v.on ? "turn_off" : "turn_on", { entity_id: fan }]),
        profile: (p) => callAttrs(["fan", v.on ? "set_preset_mode" : "turn_on", { entity_id: fan, preset_mode: p }]),
        speed: (l) => callAttrs(["fan", "set_percentage", { entity_id: fan, percentage: l * LEVEL_PCT }]),
      },
    });
    const parts = { modes: controls.has("mode"), speeds: controls.has("level") };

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
    if (layout === "small")
      return `<div class="small tk-sm">
        <div class="head"><button class="${iconCls}" data-act="power" aria-pressed="${v.on}" aria-label="Group control ${esc(
          name,
        )}" ${v.offline ? "disabled" : ""}>${icon("group")}</button>
          <div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
            v.offline ? "Unavailable" : [short, v.on ? pmText : null].filter(Boolean).join(" · "),
          )}</div></div>${offlinePill}</div>
        <div class="ctl">${tkTracks(ctl, { modes: false, speeds: parts.speeds })}</div>
      </div>`;
    if (layout === "medium") {
      const facts = [
        `${members.length} purifier${members.length === 1 ? "" : "s"}`,
        offlineCount ? `${offlineCount} offline` : "",
        cadr != null ? `CADR <b>${whole(cadr)}</b> m³/h` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `<div class="medium">
        <div class="head"><div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
          // the air quality word is next to the PM2.5 below
          v.on ? v.state : status,
        )}</div></div>
          ${offlinePill}</div>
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
        <div class="ctl">${tkCtl(ctl, parts)}</div>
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
      <div class="head"><div class="who" data-act="more"><div class="trunc nm lg">${esc(name)}</div>
          <div class="status muted"><span>${esc(status)}</span></div></div>
        ${offlinePill}</div>
      ${stats.length ? `<div class="tiles" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
      ${chips ? `<div class="mchips">${chips}</div>` : ""}
      <div class="ctl">${tkCtl(ctl, parts)}</div>
    </div>`;
  }
}

const GROUP_STYLE = `
.mchips { display: flex; flex-wrap: wrap; gap: var(--ha-space-2, 8px); min-height: 0; overflow: hidden; }
.mchip { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); max-width: 100%; padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px); border: 0; border-radius: var(--ha-border-radius-lg, 12px);
  background: var(--lv-track); color: var(--primary-text-color); font: inherit; font-size: var(--ha-font-size-s, 12px); cursor: pointer; }
.mchip b { font-weight: var(--ha-font-weight-medium, 500); }
.dot.run { background: var(--success-color, #43a047); } .dot.err { background: var(--error-color, #db4437); }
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

    // air quality: the room's fan; humidity: the room's humidifier
    const fan = e.fan ? hass.states[e.fan] : null;
    const aqOn = fan?.state === "on";
    const aqMode = aqOn ? fan.attributes.preset_mode || "Normal" : "off";
    const hum = e.humidifier ? hass.states[e.humidifier] : null;
    const humOn = hum?.state === "on";
    const humMode = humOn ? hum.attributes.mode || "Auto" : "off";
    const target = Number(hum?.attributes?.humidity);
    const air = controls.has("air_quality") && fan;
    const humidity = controls.has("humidity") && hum;
    // the room's own settings (Room Climate's command), as on the room's page
    const mist = (r.humidifiers || []).some((h) => (this._snap?.humidifiers || []).some((x) => x.entity_id === h));
    const aqCtlOf = () => tkCtl(roomAqCtl(hass, r, name));
    const humCtlOf = () => tkCtl(roomHumCtl(hass, r, name, mist));
    // the main thermostat: Heat or Auto and its target, 17 to 26 °C
    const thermoCtl = () =>
      tkCtl(climateCtl(hass, r.thermostat, { name: `the heating in ${name}`, clamp: true, last: (this._last ||= {}) }));
    // a block's line: its name, and what it is at on the right
    const line = (title, right = "") =>
      `<div class="csh"><span class="csn trunc">${esc(title)}</span>${right ? `<span class="css trunc">${right}</span>` : ""}</div>`;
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

    // medium (6 columns or fewer): heating only
    if (columns <= 6 && thermo && !air && !humidity) {
      const t = values.temperature;
      const status =
        (thermoOk && (HVAC_ACTIONS[thermo.attributes?.hvac_action] || HVAC_MODES[thermo.state])) || (thermoOk ? thermo.state : "Offline");
      return `<div class="mid tk-sm">
        <div class="mh"><span class="trunc nm" data-act="more">${esc(name)}</span>${aqiWord}</div>
        ${t ? `<div class="big temp"><b>${esc(t.value)}</b><span class="muted">${esc(
          `${t.unit}${Number.isFinite(thermoTarget) ? ` · target ${degrees(thermoTarget, unit)}` : ""}`,
        )}</span></div>` : ""}
        <div class="muted sm-line">${esc(valueText("humidity") || "")}</div>
        <div class="grow"></div>
        <div class="clab">Heating<span class="muted">${esc(status)}</span></div>${thermoCtl()}
      </div>`;
    }
    // medium (6 columns or fewer): air only, humidity only, or both
    if (columns <= 6) {
      const both = Boolean(air && humidity);
      const pmNow = values.pm25 ? ` · PM2.5 ${values.pm25.value}` : "";
      const humNow = values.humidity ? ` · ${values.humidity.value} %` : "";
      const aqLabel = (more) => `<div class="clab">${esc(plural(r.purifiers, "Purifier", "Purifiers") + more)}</div>`;
      const humLabel = (more) => `<div class="clab">${esc(plural(r.humidifiers, "Humidifier", "Humidifiers") + more)}</div>`;
      if (both)
        return `<div class="mid tk-sm">
          <div class="mh"><span class="trunc nm" data-act="more">${esc(name)}</span>${aqiWord}</div>
          ${aqLabel(pmNow)}${aqCtlOf()}
          ${humLabel(humNow)}${humCtlOf()}
        </div>`;
      const lineOf = (keys) =>
        keys
          .map((k) => valueText(k))
          .filter(Boolean)
          .join(" · ");
      const big = air ? values.pm25 : values.humidity;
      const bigText = air
        ? "PM2.5 µg/m³"
        : `%${humMode === "Auto" && Number.isFinite(target) ? ` · target ${target}` : ""}`;
      return `<div class="mid tk-sm">
        <span class="trunc nm" data-act="more">${esc(name)}</span>
        ${big ? `<div class="big${air ? "" : " hum"}"><b>${esc(big.value)}</b><span class="muted">${esc(bigText)}</span></div>` : ""}
        ${aqiWord ? `<div>${aqiWord}</div>` : ""}
        <div class="muted sm-line">${esc(lineOf(air ? ["temperature", "humidity"] : ["temperature"]))}</div>
        <div class="grow"></div>
        ${humidity ? `${humLabel("")}${humCtlOf()}` : ""}
        ${air ? `${aqLabel("")}${aqCtlOf()}` : ""}
      </div>`;
    }

    // large: the values as tiles, then heating / A/C, humidity and air quality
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
    const heatCtl = thermo ? thermoCtl() : "";
    const heatStatus = heatSt
      ? this._heatStatus(heatSt, unit)
      : acs.length
        ? `${acs.length} unit${acs.length > 1 ? "s" : ""}`
        : thermo && usable(thermo)
          ? [
              HVAC_ACTIONS[thermo.attributes?.hvac_action] || HVAC_MODES[thermo.state] || thermo.state,
              thermo.attributes?.current_temperature != null ? `${degrees(thermo.attributes.current_temperature, unit)} now` : "",
            ]
              .filter(Boolean)
              .join(" · ")
          : "Offline";
    const heating =
      heatSt || acs.length || heatCtl
        ? `<div class="cblk">${line(heatName, esc(heatStatus))}${heatCtl}${acs.map((u) => this._acRow(u, unit)).join("")}</div>`
        : "";
    const humBlock = humidity
      ? `<div class="cblk">${line("Humidity", values.humidity ? `<b>${esc(valueText("humidity"))}</b>` : "")}${humCtlOf()}</div>`
      : "";
    const airBlock = air
      ? `<div class="cblk">${line("Air quality", values.pm25 ? `PM2.5 <b>${esc(values.pm25.value)}</b> ${esc(values.pm25.unit)}` : "")}${aqCtlOf()}</div>`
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
    return `<div class="rsec">
      <div class="rsh"><span class="trunc" data-act="more" data-value="${esc(unit.entity_id)}">${esc(unit.name)}</span><span class="muted trunc">${esc(
        state,
      )}</span></div>
      ${tkCtl(climateCtl(this._hass, unit.entity_id, { name: unit.name, step: unit.target_step, last: (this._last ||= {}) }))}
    </div>`;
  }
}

const ROOM_STYLE = `
.room { height: auto; }
.sub { font-size: var(--ha-font-size-s, 12px); margin-top: 2px; }
.aqw { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); white-space: nowrap; min-width: 0; }
.cblk { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); padding-top: var(--ha-space-3, 12px); border-top: 1px solid var(--divider-color); }
.cblk .rsec { padding-left: var(--ha-space-14, 56px); }
.csh { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); min-width: 0; }
.csn { flex: 1; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.css { font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
.css b { font-weight: var(--ha-font-weight-bold, 700); color: var(--primary-text-color); }
.clab { display: flex; align-items: baseline; flex-direction: column; font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.clab .muted { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-normal, 400); }
.mid { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); height: 100%; padding: var(--ha-space-3, 12px); box-sizing: border-box; }
.mid .nm { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.mh { display: flex; align-items: center; gap: var(--ha-space-2, 8px); } .mh .nm { flex: 1; }
.mid .grow { flex: 1; min-height: 0; }
.big { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); }
.big b { font-size: var(--ha-font-size-4xl, 32px); font-weight: var(--ha-font-weight-medium, 500); line-height: 1; }
.big.hum b { color: var(--lv-hum); }
.big.temp b { color: var(--lv-temp); }
.big span, .sm-line { font-size: var(--ha-font-size-s, 12px); }
.center { display: flex; justify-content: center; }
.compact .cv { font-size: var(--ha-font-size-m, 14px); white-space: nowrap; }
.compact .nm { flex: 1; }
.compact .aqw { font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-normal, 400); }
.mchip { font-size: var(--ha-font-size-s, 12px); padding: var(--ha-space-1, 4px) var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-lg, 12px); background: var(--lv-track); color: var(--secondary-text-color); white-space: nowrap; }
.aqi { display: inline-flex; align-items: center; gap: var(--ha-space-2, 8px); height: 26px; padding: 0 var(--ha-space-2, 8px); border: 0; border-radius: var(--ha-border-radius-pill, 9999px);
  background: var(--lv-track); color: var(--primary-text-color); font: inherit; font-size: var(--ha-font-size-s, 12px); white-space: nowrap; cursor: pointer; flex: none; }
.aqi i { width: 9px; height: 9px; border-radius: var(--ha-border-radius-circle, 50%); }
.aqi b { font-weight: var(--ha-font-weight-medium, 500); }
.stat { cursor: pointer; }
.stat b small { font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-normal, 400); color: var(--secondary-text-color); margin-left: var(--ha-space-1, 4px); }
.stat span { display: block; }
.rsec { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); }
.rsh { display: flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500); }
.rsh .muted { flex: 1; font-weight: var(--ha-font-weight-normal, 400); font-size: var(--ha-font-size-s, 12px); }
.flags { display: flex; flex-wrap: wrap; gap: var(--ha-space-1, 4px); margin-top: 2px; }
.flag { height: 20px; padding: 0 var(--ha-space-2, 8px); border: 0; border-radius: var(--ha-border-radius-pill, 9999px); background: var(--lv-track); color: var(--secondary-text-color);
  font: inherit; font-size: var(--ha-font-size-s, 12px); cursor: pointer; }
.flag.on { color: var(--primary-text-color); }
.flag.warn { color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); background: color-mix(in srgb, var(--warning-color, #ffa600) 10%, transparent); }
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
// the target: Auto on the OasisMist 450S, Auto or Sleep on the Classic 300S and
// NeoClassic 650S, Humidity on the LV600S and Superior.
const humView = (hass, h, entityId) => {
  const st = hass.states[entityId];
  const a = st?.attributes || {};
  const offline = !usable(st);
  const on = st?.state === "on";
  const modes = a.available_modes || [];
  const mode = a.mode || "";
  const classic = ["CLASSIC300S", "NEOCLASSIC650S"].includes(h?.model);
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

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const entity = this._config.entity;
    const act = el.dataset.act;
    if (act === "more") this._moreInfo(entity);
    else if (act === "power") this._call("humidifier", this._view().on ? "turn_off" : "turn_on", { entity_id: entity });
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
    // the disc is the power, then its modes (Auto with its target) and mist levels
    const ctl = humCtl(hass, h, c.entity, { name });
    // the target is Auto's: without it, its modes without the target
    const parts = { modes: controls.has("mode") || controls.has("target"), speeds: controls.has("mist") };

    const iconBtn = (cls, act, label) =>
      `<button class="icn ${cls}${h?.photo_url ? " photo" : ""}${v.offline ? " offline" : v.on ? " on" : ""}" data-act="${act}" aria-label="${esc(label)}" ${
        act === "power" ? dis : ""
      }>${icon("humidifier")}${photoImg(h?.photo_url)}</button>`;
    const offlinePill = v.offline ? `<span class="off-pill"><span class="dot"></span>Offline</span>` : "";
    const alertPill = alert ? `<span class="warn-pill">${icon("drop")}${esc(alert)}</span>` : "";

    if (layout === "compact") {
      const narrow = columns <= 3;
      const bits = narrow
        ? [current != null ? `${whole(current)} %` : null, alert || (v.on ? v.mode : v.state)]
        : [alert || v.state, current != null ? `${whole(current)} %` : null];
      return `<div class="compact${narrow ? " narrow" : ""}" data-act="more" role="button" tabindex="0" aria-label="${esc(name)}">
        ${iconBtn(narrow ? "xs" : "sm", "power", `Power ${name}`)}
        <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st${
          v.offline || alert ? " bad-text" : ""
        }">${esc(v.offline ? "Offline" : bits.filter(Boolean).join(" · "))}</div></div>
      </div>`;
    }
    // small: the icon is the power; Auto with its target under it (else its mist levels)
    if (layout === "small") {
      const autoFirst = controls.has("target") && v.target != null;
      return `<div class="small tk-sm">
        <div class="head">${iconBtn("", "power", `Power ${name}`)}
          <div class="who" data-act="more"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(
            [v.state, current != null ? `${whole(current)} %` : null].filter(Boolean).join(" · "),
          )}</div></div>${offlinePill || alertPill}</div>
        <div class="ctl">${tkTracks(ctl, autoFirst ? { modes: true, speeds: false } : { modes: false, speeds: parts.speeds })}</div>
      </div>`;
    }
    const head = (lg, status) => `<div class="head"><div class="who" data-act="more"><div class="trunc nm${lg ? " lg" : ""}">${esc(name)}</div>${
      status ? `<div class="status muted">${status}</div>` : ""
    }</div>${offlinePill}</div>`;
    const facts = [
      tempText ? `<span>Temperature <b>${esc(tempText)}</b></span>` : "",
      mistNow != null ? `<span>Mist now <b>${whole(mistNow)}</b></span>` : "",
      alertPill,
    ].join("");
    if (layout === "medium")
      return `<div class="medium">
        ${head(false, esc(v.offline ? "" : v.state))}
        ${
          current != null
            ? `<div class="big"><b>${whole(current)}</b><span class="muted">% humidity</span>${
                v.target != null ? `<span class="lvl muted">target ${whole(v.target)} %</span>` : ""
              }</div>`
            : ""
        }
        ${facts.trim() ? `<div class="facts">${facts}</div>` : ""}
        <div class="ctl">${tkCtl(ctl, parts)}</div>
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
    const status = [v.offline ? "" : esc(v.state), alertPill].filter(Boolean).join(`<span aria-hidden="true">·</span>`);
    return `<div class="large">
      ${head(true, status)}
      ${stats.length ? `<div class="tiles" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
      <div class="ctl">${tkCtl(ctl, parts)}</div>
    </div>`;
  }
}

const HUMIDIFIER_STYLE = `
.warn-pill { display: inline-flex; align-items: center; gap: var(--ha-space-1, 4px); height: 18px; padding: 0 var(--ha-space-2, 8px); border-radius: var(--ha-border-radius-pill, 9999px); font-size: var(--ha-font-size-s, 12px);
  font-weight: var(--ha-font-weight-medium, 500); flex: none; background: color-mix(in srgb, var(--warning-color, #ffa600) 10%, transparent);
  color: var(--ha-color-on-warning-normal, var(--warning-color, #ffa600)); }
.warn-pill .i { width: 11px; height: 11px; }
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

  // one row: its icon (the power), its name and air, then its tracks. A room:
  // Auto's profiles, then its speeds; a purifier: its modes, then its speeds; a
  // humidifier: Auto with its target and its modes, then its mist levels; a
  // thermostat: Heat with its target, then its other modes.
  _view(r) {
    const hass = this._hass;
    const power = new Set(this._config?.controls || LIST_CONTROLS).has("power");
    if (r.t) {
      const st = hass.states[r.t];
      const a = st?.attributes || {};
      const unit = hass.config?.unit_system?.temperature || "°C";
      const name = a.friendly_name || r.t;
      const ctl = climateCtl(hass, r.t, { name, clamp: true, last: (this._last ||= {}), power });
      return {
        id: r.t,
        thermo: true,
        sub: r.sub,
        name,
        offline: !usable(st),
        on: Boolean(ctl?.on),
        air: [a.current_temperature != null ? `${degrees(a.current_temperature, unit)} now` : null, HVAC_ACTIONS[a.hvac_action] || null]
          .filter(Boolean)
          .join(" · "),
        ctl,
      };
    }
    if (r.h) {
      const v = humView(hass, r.h, r.h.entity_id);
      return {
        id: r.h.entity_id,
        humidifier: true,
        name: r.h.title,
        offline: v.offline,
        on: v.on,
        alert: v.alert,
        air: [
          v.current != null ? `Humidity ${whole(v.current)} %` : null,
          v.on && v.mode === v.targetMode && v.target != null ? `target ${whole(v.target)} %` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        ctl: humCtl(hass, r.h, r.h.entity_id, { name: r.h.title, power }),
      };
    }
    if (r.g) {
      const v = groupView(hass, r.g);
      const pmId = r.g.entities.pm25;
      return {
        id: r.g.entities.fan,
        group: true,
        name: r.g.name,
        offline: v.offline,
        on: v.on,
        aqi: roomAqi(hass, r.g),
        pm: pmId ? numberOf(hass.states[pmId]) : null,
        hasPm: Boolean(pmId),
        ctl: roomAqCtl(hass, r.g, r.g.name, { ico: "home", power }),
      };
    }
    const p = r.p;
    const st = hass.states[p.entity_id];
    const v = fanView(st, p.options?.top_speed_turbo);
    return {
      id: p.entity_id,
      group: false,
      sub: r.sub,
      name: p.title,
      offline: v.offline,
      on: v.on,
      quality: p.aqi ? indexLevelOf(numberOf(hass.states[p.aqi])) : null,
      pm: p.pm25 ? numberOf(hass.states[p.pm25]) : null,
      hasPm: Boolean(p.pm25),
      ctl: fanCtl(hass, p.entity_id, { name: p.title, topTurbo: p.options?.top_speed_turbo, power }),
    };
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    if (el.dataset.act === "more") this._moreInfo(el.dataset.id);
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

    const parts = { modes: controls.has("mode"), speeds: controls.has("speed") };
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
      const dot =
        v.thermo || v.humidifier
          ? ""
          : `<span class="dot"${v.offline ? ' style="background: var(--error-color, #db4437)"' : aq ? ` style="background: ${aq.color}"` : ""}></span>`;
      const who = `<div class="who" data-act="more" data-id="${esc(v.id)}"><div class="trunc nm${v.group ? " grp" : ""}">${esc(v.name)}</div>
          <div class="trunc air${v.offline ? " bad-text" : v.alert ? " low-text" : " muted"}">${dot}${esc(air)}</div></div>`;
      const disc = v.ctl?.disc || "";
      return `<div class="lrow${v.sub ? " sub" : ""}${v.ctl?.dim ? " off" : ""}"><div class="line">${disc}${who}</div>${tkTracks(v.ctl, parts)}</div>`;
    };
    // purifiers (and rooms) and humidifiers in sections of their own, when there are both
    const rest = views.filter((v) => !v.humidifier);
    const both = rest.length && humidifiers.length;
    const section = (label, list) =>
      list.length ? `${both ? `<div class="lsec muted">${label}</div>` : ""}${list.map(row).join("")}` : "";
    return `<div class="list tk-sm${narrow ? " narrow" : ""}">${head}<div class="rows">${section("Air purifiers", rest)}${section(
      "Humidifiers",
      humidifiers,
    )}</div></div>`;
  }
}

const LIST_STYLE = `
.list { height: 100%; box-sizing: border-box; padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px); display: flex; flex-direction: column; }
.list.narrow { padding: var(--ha-space-3, 12px); }
.lhead { padding-bottom: var(--ha-space-2, 8px); }
.list.narrow .lhead { padding-bottom: var(--ha-space-2, 8px); }
.list.narrow .nm.lg { font-size: var(--ha-font-size-l, 16px); }
.lhead .st { margin-top: 2px; }
.rows { min-height: 0; overflow-y: auto; }
.lrow { display: flex; flex-direction: column; gap: var(--ha-space-2, 8px); padding: var(--ha-space-2, 8px) 0; border-top: 1px solid var(--divider-color); }
.lrow.sub { padding-left: var(--ha-space-6, 24px); }
.list.narrow .lrow.sub { padding-left: var(--ha-space-3, 12px); }
.line { display: flex; align-items: center; gap: var(--ha-space-2, 8px); min-width: 0; }
.lrow.off .line .tk-disc { opacity: 0.45; }
/* the tracks under the name (narrow: under the icon) */
.lrow > .tk-trks { margin-left: var(--ha-space-12, 48px); }
.list.narrow .lrow > .tk-trks { margin-left: 0; }
.nm.grp { font-weight: var(--ha-font-weight-medium, 500); }
.lrow .nm:not(.grp) { font-weight: var(--ha-font-weight-normal, 400); }
.air { display: flex; align-items: center; gap: var(--ha-space-1, 4px); font-size: var(--ha-font-size-s, 12px); }
.lsec { padding: var(--ha-space-3, 12px) 0 var(--ha-space-1, 4px); font-size: var(--ha-font-size-s, 12px); font-weight: var(--ha-font-weight-medium, 500); text-transform: uppercase; letter-spacing: 0.04em; }
.lsec:first-child { padding-top: 0; }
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
