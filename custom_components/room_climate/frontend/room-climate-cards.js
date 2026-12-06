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

const DOC_URL = "https://github.com/tuct/room-climate-ha#dashboard-cards";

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

// the air quality, 0 (very good) to 4 (hazardous): what the air is like, and
// nothing else (a room's level, 1-5, is what its purifiers do about it)
const AIR_WORDS = ["Very good", "Good", "Moderate", "Bad", "Hazardous"];
const airWord = (q) => (q == null ? "" : AIR_WORDS[q] || "");
const usable = (st) => Boolean(st) && st.state !== "unavailable" && st.state !== "unknown";
const numberOf = (st) => {
  if (!usable(st)) return null;
  const v = parseFloat(st.state);
  return Number.isFinite(v) ? v : null;
};
const whole = (v) => (v == null ? "—" : String(Math.round(v)));
// a purifier's AQI level, 1 (very good) to 4 (poor), as air quality 0-3
const levelOf = (v) => {
  const n = Math.round(Number(v));
  return v != null && n >= 1 && n <= 4 ? n - 1 : null;
};
// a room's air quality, 0-4
const qualityOf = (v) => {
  const n = Math.round(Number(v));
  return v != null && n >= 0 && n <= 4 ? n : null;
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

const BASE_STYLE = `
:host { display: block; height: 100%; }
ha-card { height: 100%; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column;
  --lv-q0: #43a047; --lv-q1: #c0ca33; --lv-q2: #ffa000; --lv-q3: #c62828; --lv-q4: #7b1fa2;
  --lv-track: var(--secondary-background-color, rgba(127, 127, 127, 0.12)); }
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
`;

class RoomClimateCardBase extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._snap = null;
    this._key = "";
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
    this.shadowRoot.addEventListener("change", (ev) => this._onChange(ev));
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
    const aqi = show.has("aqi") && p?.aqi ? levelOf(numberOf(hass.states[p.aqi])) : null;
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
    const power = `<button class="pwr${v.on ? " on" : ""}" data-act="power" aria-pressed="${v.on}" aria-label="Power" ${dis}>${icon(
      "power",
    )}</button>`;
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
          <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(v.state)}</div></div>
          ${offlinePill || power}</div>
        ${
          pm != null || aqi != null
            ? `<div class="big">${pm != null ? `<b>${whole(pm)}</b><span class="muted">PM2.5 µg/m³</span>` : ""}${
                aqi != null ? `<span class="lvl"><span class="dot q${aqi}"></span><span class="muted">${esc(airWord(aqi))}</span></span>` : ""
              }</div>`
            : ""
        }
        ${facts.trim() ? `<div class="facts">${facts}</div>` : ""}
        <div class="ctl">${speedSeg()}${modeSeg()}</div>
      </div>`;
    }
    // large
    const stats = [
      pm != null ? `<div class="stat"><b>${whole(pm)}</b><span>PM2.5 µg/m³</span></div>` : "",
      aqi != null ? `<div class="stat"><b>${aqi + 1} <span class="dot q${aqi}"></span></b><span>AQI · ${esc(airWord(aqi))}</span></div>` : "",
      cadr != null ? `<div class="stat"><b>${whole(cadr)}</b><span>CADR m³/h</span></div>` : "",
    ].filter(Boolean);
    const status = [esc(v.state), groupChip, filterBar].filter(Boolean).join(`<span aria-hidden="true">·</span>`);
    return `<div class="large">
      <div class="head">${iconBtn("", "more", `Open ${name}`)}
        <div class="who"><div class="trunc nm lg">${esc(name)}</div><div class="status muted">${status}</div></div>
        ${offlinePill || power}</div>
      ${stats.length ? `<div class="stats" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
      <div class="ctl row">${speedSeg()}${modeSelect()}</div>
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
const GROUP_LEVELS = [1, 2, 3, 4, 5];
const LEVEL_PCT = 100 / GROUP_LEVELS.length;
const COMBINE_SHORT = { max: "highest", avg: "avg", median: "median", min: "lowest" };

// the fans of Room Climate's purifier groups (the integration's own fans)
const groupFans = (hass) =>
  Object.keys(hass?.states || {}).filter(
    (id) => id.startsWith("fan.") && hass.entities?.[id]?.platform === "room_climate",
  );

// A room's air quality as the cards show it, from its fan (on = in control;
// Manual (hands off) or Auto in Quiet, Normal or Fast; 5 levels as 20 % steps)
// and its air quality sensor (0-4).
const ROOM_MODES = ["Quiet", "Normal", "Fast", "Manual"];
const groupView = (hass, group) => {
  const e = group?.entities || {};
  const st = hass.states[e.fan];
  const a = st?.attributes || {};
  const offline = !usable(st);
  const on = st?.state === "on";
  const mode = a.preset_mode || "Normal";
  const level = on ? Math.round((Number(a.percentage) || 0) / LEVEL_PCT) : 0;
  const quality = qualityOf(numberOf(hass.states[e.air_quality]));
  const state = offline
    ? "Unavailable"
    : !on
      ? "Off"
      : level
        ? `${mode} · level ${level}`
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
    return [this._config?.entity, e.fan, e.level, e.air_quality, e.pm25, e.aqi, e.cadr, ...(g?.members || [])].filter(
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
    // the purifiers' AQI index combined, else the group's own air quality (its thresholds)
    const aqiIndex = show.has("aqi") && e.aqi ? levelOf(numberOf(hass.states[e.aqi])) : null;
    const aqi = aqiIndex ?? (show.has("aqi") ? v.quality : null);
    const aqiName = aqiIndex != null ? "AQI index" : "Air quality";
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
    const word = airWord(v.quality);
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
    // in Auto the level row shows the sensors' level, dimmed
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
          pm?.value != null || v.quality != null
            ? `<div class="big">${
                pm?.value != null
                  ? `<b>${whole(pm.value)}</b><span class="muted">PM2.5${pm.count > 1 ? ` · ${esc(pm.how)}` : ""}</span>`
                  : ""
              }${
                v.quality != null
                  ? `<span class="lvl"><span class="dot q${v.quality}"></span><span class="muted">${esc(word)}</span></span>`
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
        ? `<div class="stat"><b>${whole(pm.value)}</b><span>PM2.5${pm.count > 1 ? ` · ${esc(pm.how)} of ${pm.count}` : " µg/m³"}</span></div>`
        : "",
      aqi != null
        ? `<div class="stat"><b>${aqiIndex != null ? aqi + 1 : aqi} <span class="dot q${aqi}"></span></b><span>${aqiName} · ${esc(
            airWord(aqi),
          )}</span></div>`
        : "",
      cadr != null ? `<div class="stat"><b>${whole(cadr)}</b><span>CADR m³/h · total</span></div>` : "",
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
            v.on ? `<span class="lv" role="img" aria-label="Level ${v.level} of ${GROUP_LEVELS.length}">${bars}</span>` : ""
          }</div></div>
        ${offlinePill || power}</div>
      ${stats.length ? `<div class="stats" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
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

const ROOM_SHOW = ["temperature", "humidity", "pm25", "aqi", "heating", "window", "presence"];
const ROOM_CONTROLS = ["air_quality", "humidity", "ac"];
// the room's values: entity key, label, unit (else the sensor's), decimals
const ROOM_VALUES = {
  temperature: { label: "Temperature", digits: 1 },
  humidity: { label: "Humidity", unit: "%", digits: 0 },
  pm25: { label: "PM2.5", unit: "µg/m³", digits: 0 },
};
const AQ_SEGS = [
  ["off", "Off"],
  ["Manual", "Manual"],
  ["Quiet", "Quiet"],
  ["Normal", "Normal"],
  ["Fast", "Fast"],
];
const HUM_SEGS = [
  ["off", "Off"],
  ["Manual", "Manual"],
  ["Auto", "Auto"],
];
// the room's AQI (US EPA) categories
const AQI_CATEGORIES = {
  good: ["Good", "#00e400"],
  moderate: ["Moderate", "#ffff00"],
  unhealthy_sensitive: ["Unhealthy for sensitive groups", "#ff7e00"],
  unhealthy: ["Unhealthy", "#ff0000"],
  very_unhealthy: ["Very unhealthy", "#8f3f97"],
  hazardous: ["Hazardous", "#7e0023"],
};
const HUM_TARGET = [30, 70];
// the room's heating sensor, and its A/C units' modes
const HEAT_WORDS = { heating: "Heating", cooling: "Cooling", idle: "Idle", off: "Off" };
const HVAC_MODES = { off: "Off", heat: "Heat", cool: "Cool", heat_cool: "Heat and cool", auto: "Auto", dry: "Dry", fan_only: "Fan only" };
const HVAC_ACTIONS = { heating: "Heating", cooling: "Cooling", drying: "Drying", fan: "Fan", idle: "Idle", defrosting: "Defrosting" };
const AC_NO_TARGET = ["off", "dry", "fan_only"];
// 21.5, not 21.50: one decimal at most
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
                { value: "air_quality", label: "Air quality mode" },
                { value: "humidity", label: "Humidity mode and target" },
                { value: "ac", label: "A/C units: power, mode and target" },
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
      e.room_aqi,
      e.pressure,
      e.heating,
      e.window,
      e.presence,
      ...(r?.ac_units || []).map((u) => u.entity_id),
    ].filter(Boolean);
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const e = this._room?.entities || {};
    const { act, value } = el.dataset;
    if (act === "more") this._moreInfo(value || e.fan || e.humidifier || e.temperature);
    else if (act === "aq" && e.fan)
      value === "off"
        ? this._call("fan", "turn_off", { entity_id: e.fan })
        : this._call("fan", "set_preset_mode", { entity_id: e.fan, preset_mode: value });
    else if (act === "hum" && e.humidifier)
      value === "off"
        ? this._call("humidifier", "turn_off", { entity_id: e.humidifier })
        : this._call("humidifier", "set_mode", { entity_id: e.humidifier, mode: value });
    else if (act === "target" && e.humidifier)
      this._call("humidifier", "set_humidity", { entity_id: e.humidifier, humidity: Number(value) });
    else if (act.startsWith("ac-") && this._acUnit(el.dataset.entity)) {
      const entity_id = el.dataset.entity;
      if (act === "ac-power") this._call("climate", value === "off" ? "turn_off" : "turn_on", { entity_id });
      else if (act === "ac-mode") this._call("climate", "set_hvac_mode", { entity_id, hvac_mode: value });
      else if (act === "ac-target") this._call("climate", "set_temperature", { entity_id, temperature: Number(value) });
    }
  }

  // one of the room's A/C units, by its climate entity: the card controls no other
  _acUnit(entityId) {
    return (this._room?.ac_units || []).find((u) => u.entity_id === entityId) || null;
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
    const range = (a.sensors || []).length > 1 && a.min != null && a.max != null && a.min !== a.max ? `${round(a.min)}–${round(a.max)}` : "";
    return { key, value: round(v), unit: info.unit || a.unit_of_measurement || "", label: info.label, range };
  }

  _body(r) {
    const hass = this._hass;
    const c = this._config;
    const e = r.entities || {};
    const show = new Set(c.show || ROOM_SHOW);
    const controls = new Set(c.controls || ROOM_CONTROLS);
    const name = c.name || r.name;
    const values = ["temperature", "humidity", "pm25"].filter((k) => show.has(k) && e[k]).map((k) => this._value(k)).filter(Boolean);
    const aqiSt = show.has("aqi") && e.room_aqi ? hass.states[e.room_aqi] : null;
    const aqiValue = numberOf(aqiSt);
    const [aqiWord, aqiColor] = AQI_CATEGORIES[aqiSt?.attributes?.category] || AQI_CATEGORIES.good;
    const aqi =
      aqiValue != null
        ? `<button class="aqi" data-act="more" data-value="${esc(e.room_aqi)}" title="Room AQI, 10-minute average"><i style="background: ${aqiColor}"></i>AQI <b>${Math.round(
            aqiValue,
          )}</b> · ${esc(aqiWord)}</button>`
        : "";

    // air quality: the room's fan
    const fan = e.fan ? hass.states[e.fan] : null;
    const aqOn = fan?.state === "on";
    const aqMode = aqOn ? fan.attributes.preset_mode || "Normal" : "off";
    const level = aqOn ? Math.round((Number(fan.attributes.percentage) || 0) / LEVEL_PCT) : 0;
    const quality = qualityOf(numberOf(hass.states[e.air_quality]));
    // humidity: the room's humidifier
    const hum = e.humidifier ? hass.states[e.humidifier] : null;
    const humOn = hum?.state === "on";
    const humMode = humOn ? hum.attributes.mode || "Auto" : "off";
    const humLevel = humOn ? Number(hum.attributes.level) || 0 : 0;
    const target = Number(hum?.attributes?.humidity);

    const bars = (n, cls, max = 4) =>
      `<span class="lv">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? cls : ""}"></i>`).join("")}</span>`;
    const seg = (act, items, current, offline, label) =>
      `<div class="seg" role="group" aria-label="${esc(label)}">${items
        .map(
          ([value, text]) =>
            `<button class="${value === current ? "on" : ""}" aria-pressed="${value === current}" data-act="${act}" data-value="${value}" ${
              offline ? "disabled" : ""
            }>${text}</button>`,
        )
        .join("")}</div>`;
    const { rows } = this._size(0);
    const unit = hass.config?.unit_system?.temperature || "°C";
    const heatSt = show.has("heating") && e.heating ? hass.states[e.heating] : null;
    const heatOn = ["heating", "cooling"].includes(heatSt?.state);

    if (rows === 1) {
      const text = [
        ...values.map((v) => `${v.value} ${v.unit}`.trim()),
        aqOn && level ? `${aqMode} · L${level}` : null,
        heatOn ? HEAT_WORDS[heatSt.state] : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return `<div class="compact" data-act="more" role="button" tabindex="0" aria-label="${esc(name)}">
        <span class="icn sm${aqOn || humOn ? " on" : ""}" aria-hidden="true">${icon("home")}</span>
        <div class="who"><div class="trunc nm">${esc(name)}</div><div class="trunc muted st">${esc(text)}</div></div>
      </div>`;
    }

    const tiles = values.length
      ? `<div class="stats" style="--n:${values.length}">${values
          .map(
            (v) =>
              `<div class="stat" data-act="more" data-value="${esc(e[v.key])}"><b>${esc(v.value)}<small>${esc(v.unit)}</small></b><span class="trunc">${esc(
                v.label,
              )}${v.range ? ` · ${esc(v.range)}` : ""}</span></div>`,
          )
          .join("")}</div>`
      : "";
    const air =
      controls.has("air_quality") && fan
        ? `<div class="rsec">
            <div class="rsh"><span>Air quality${
              quality != null ? ` · <span class="dot q${quality}"></span> ${esc(AIR_WORDS[quality])}` : ""
            }</span><span class="muted">${esc(
              !aqOn ? "Off" : aqMode === "Manual" ? "Hands off" : level ? `Level ${level} of ${GROUP_LEVELS.length}` : "Watching",
            )}</span>${bars(level, "f", GROUP_LEVELS.length)}</div>
            ${seg("aq", AQ_SEGS, aqMode, !usable(fan), `Air quality mode for ${name}`)}
          </div>`
        : "";
    const step = (delta, text, label) => {
      const next = Math.min(HUM_TARGET[1], Math.max(HUM_TARGET[0], target + delta));
      return `<button class="pwr sm" aria-label="${label}" data-act="target" data-value="${next}" ${
        next === target || !Number.isFinite(target) ? "disabled" : ""
      }>${icon(text)}</button>`;
    };
    const humidity =
      controls.has("humidity") && hum
        ? `<div class="rsec">
            <div class="rsh"><span>Humidity</span><span class="muted">${esc(
              !humOn ? "Off" : humMode === "Manual" ? "Hands off" : humLevel ? `Humidifying · level ${humLevel}` : "Target reached",
            )}</span>${bars(humLevel, "h")}</div>
            <div class="rrow">${seg("hum", HUM_SEGS, humMode, !usable(hum), `Humidity mode for ${name}`)}${
              humMode === "Auto"
                ? `<div class="tgt">${step(-1, "minus", "Lower the target")}<span>${Number.isFinite(target) ? `${target} %` : "—"}</span>${step(
                    1,
                    "plus",
                    "Raise the target",
                  )}</div>`
                : ""
            }</div>
          </div>`
        : "";
    const heating = heatSt ? this._heating(heatSt, r, unit) : "";
    const acs = controls.has("ac") ? (r.ac_units || []).map((u) => this._acRow(u, unit)).join("") : "";
    return `<div class="large room">
      <div class="head"><span class="icn${aqOn || humOn ? " on" : ""}" aria-hidden="true">${icon("home")}</span>
        <div class="who" data-act="more"><div class="trunc nm lg">${esc(name)}</div>${this._flags(show)}</div>${aqi}</div>
      ${tiles}${air}${humidity}${heating}${acs}
    </div>`;
  }

  // an open window and presence, as chips under the room's name
  _flags(show) {
    const e = this._room.entities || {};
    const win = show.has("window") && e.window ? this._hass.states[e.window] : null;
    const presence = show.has("presence") && e.presence ? this._hass.states[e.presence] : null;
    const chips = [
      win?.state === "on" ? `<button class="flag warn" data-act="more" data-value="${esc(e.window)}">Window open</button>` : "",
      ["on", "off"].includes(presence?.state)
        ? `<button class="flag${presence.state === "on" ? " on" : ""}" data-act="more" data-value="${esc(e.presence)}">${
            presence.state === "on" ? "Occupied" : "Empty"
          }</button>`
        : "",
    ].filter(Boolean);
    return chips.length ? `<div class="flags">${chips.join("")}</div>` : "";
  }

  // the room's heating: heating, cooling, idle or off; its reading and target
  _heating(st, r, unit) {
    const a = st.attributes || {};
    const parts = [];
    if (a.current != null) parts.push(`${degrees(a.current, unit)} now`);
    if (st.state !== "off") {
      const target =
        a.target_low != null && a.target_high != null
          ? `${Math.round(a.target_low * 10) / 10}–${degrees(a.target_high, unit)}`
          : degrees(a.target, unit);
      if (target) parts.push(`set to ${target}`);
    }
    if (a.override) parts.push("changed by hand");
    const word = usable(st) ? HEAT_WORDS[st.state] || st.state : "No reading";
    return `<div class="rsec">
      <div class="rsh" data-act="more" data-value="${esc(r.thermostat || this._room.entities.heating)}" role="button" tabindex="0">
        <span>Heating</span><span class="muted trunc"><span class="heat ${esc(st.state)}">${esc(word)}</span>${esc(
          parts.map((p) => ` · ${p}`).join(""),
        )}</span>
      </div>
    </div>`;
  }

  // an A/C unit: its name and state, power, its modes and the target
  _acRow(unit, tempUnit) {
    const st = this._hass.states[unit.entity_id];
    if (!st) return "";
    const ok = usable(st);
    const a = st.attributes || {};
    const on = ok && st.state !== "off";
    const dis = ok ? "" : "disabled";
    const data = `data-entity="${esc(unit.entity_id)}"`;
    const state = !ok ? "Offline" : !on ? "Off" : [HVAC_ACTIONS[a.hvac_action] || HVAC_MODES[st.state] || st.state, a.current_temperature != null ? `${degrees(a.current_temperature, tempUnit)} now` : ""].filter(Boolean).join(" · ");
    const power = `<button class="pwr sm${on ? " on" : ""}" aria-label="${on ? "Turn off" : "Turn on"} ${esc(unit.name)}" data-act="ac-power" ${data} data-value="${
      on ? "off" : "on"
    }" ${dis}>${icon("power")}</button>`;
    const modes = (a.hvac_modes || []).filter((m) => m !== "off");
    const seg = modes.length
      ? `<div class="seg" role="group" aria-label="Mode of ${esc(unit.name)}">${modes
          .map(
            (m) =>
              `<button class="${on && m === st.state ? "on" : ""}" aria-pressed="${on && m === st.state}" data-act="ac-mode" ${data} data-value="${esc(
                m,
              )}" ${dis}>${esc(HVAC_MODES[m] || m)}</button>`,
          )
          .join("")}</div>`
      : "";
    let target = "";
    if (on && !AC_NO_TARGET.includes(st.state)) {
      const v = Number(a.temperature);
      if (a.temperature != null && Number.isFinite(v)) {
        const stepBy = Number(a.target_temp_step) || Number(unit.target_step) || (tempUnit === "°F" ? 1 : 0.5);
        const min = Number.isFinite(Number(a.min_temp)) ? Number(a.min_temp) : -Infinity;
        const max = Number.isFinite(Number(a.max_temp)) ? Number(a.max_temp) : Infinity;
        const step = (delta, text, label) => {
          const next = Number((Math.round(Math.min(max, Math.max(min, v + delta)) / stepBy) * stepBy).toFixed(2));
          return `<button class="pwr sm" aria-label="${label}" data-act="ac-target" ${data} data-value="${next}" ${
            next === v ? "disabled" : ""
          }>${icon(text)}</button>`;
        };
        target = `<div class="tgt">${step(-stepBy, "minus", "Lower the target")}<span>${esc(degrees(v, tempUnit))}</span>${step(
          stepBy,
          "plus",
          "Raise the target",
        )}</div>`;
      } else if (a.target_temp_low != null && a.target_temp_high != null)
        target = `<span class="muted">${esc(`${Math.round(a.target_temp_low * 10) / 10}–${degrees(a.target_temp_high, tempUnit)}`)}</span>`;
    }
    return `<div class="rsec">
      <div class="rsh"><span class="trunc" data-act="more" data-value="${esc(unit.entity_id)}">${esc(unit.name)}</span><span class="muted trunc">${esc(
        state,
      )}</span>${power}</div>
      ${seg || target ? `<div class="rrow">${seg}${target}</div>` : ""}
    </div>`;
  }
}

const ROOM_STYLE = `
.room { height: auto; }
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
    const stats = [
      current != null ? `<div class="stat"><b>${whole(current)} %</b><span>Humidity</span></div>` : "",
      v.target != null ? `<div class="stat"><b>${whole(v.target)} %</b><span>Target</span></div>` : "",
      tempText ? `<div class="stat"><b>${esc(tempText)}</b><span>Temperature</span></div>` : "",
      mistNow != null ? `<div class="stat"><b>${whole(mistNow)}</b><span>Mist now</span></div>` : "",
    ].filter(Boolean);
    const status = [esc(v.state), alertPill].filter(Boolean).join(`<span aria-hidden="true">·</span>`);
    return `<div class="large">
      <div class="head">${iconBtn("", "more", `Open ${name}`)}
        <div class="who"><div class="trunc nm lg">${esc(name)}</div><div class="status muted">${status}</div></div>
        ${offlinePill || power}</div>
      ${stats.length ? `<div class="stats" style="--n:${stats.length}">${stats.join("")}</div>` : ""}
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
          ? [r.g.entities.fan, r.g.entities.air_quality, r.g.entities.pm25]
          : r.h
            ? [r.h.entity_id, r.h.fan, r.h.target_reached, r.h.tank_empty, r.h.tank_removed, r.h.cleaning_due]
            : [r.p.entity_id, r.p.pm25, r.p.aqi],
      )
      .filter(Boolean);
  }

  // one row: a group (Auto / Manual, levels), a purifier (its modes, speeds) or
  // a humidifier (its modes, mist levels)
  _view(r) {
    const hass = this._hass;
    if (r.h) {
      const v = humView(hass, r.h, r.h.entity_id);
      return {
        id: r.h.entity_id,
        fan: r.h.fan,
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
        modes: v.modes,
        mode: v.on ? v.mode : "",
        speeds: Array.from({ length: v.count }, (_, i) => ({ value: String(i + 1), label: `Mist ${i + 1}` })),
        speed: v.on && v.level ? String(v.level) : "",
        speedName: "Mist",
        count: v.count,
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
        quality: v.quality,
        pm: pmId ? numberOf(hass.states[pmId]) : null,
        hasPm: Boolean(pmId),
        modes: ROOM_MODES,
        mode: v.on ? v.mode : "",
        speeds: GROUP_LEVELS.map((n) => ({ value: String(n), label: `Level ${n}` })),
        speed: v.on && v.level ? String(v.level) : "",
        speedName: "Level",
        count: 4,
      };
    }
    const p = r.p;
    const v = fanView(hass.states[p.entity_id], p.options?.top_speed_turbo);
    return {
      id: p.entity_id,
      group: false,
      photo: p.photo_url || null,
      sub: r.sub,
      name: p.title,
      offline: v.offline,
      on: v.on,
      quality: p.aqi ? levelOf(numberOf(hass.states[p.aqi])) : null,
      pm: p.pm25 ? numberOf(hass.states[p.pm25]) : null,
      hasPm: Boolean(p.pm25),
      modes: v.modes,
      mode: v.on ? v.mode : "",
      speeds: v.speeds.map((s) => ({ value: String(s.value), label: s.label === "Turbo" ? "Turbo" : `Speed ${s.label}` })),
      speed: v.on && v.speed ? String(v.speed) : "",
      speedName: "Speed",
      count: v.count,
    };
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    const { act, id } = el.dataset;
    const domain = id?.startsWith("humidifier.") ? "humidifier" : "fan";
    if (act === "more") this._moreInfo(id);
    else if (act === "power")
      this._call(domain, this._hass.states[id]?.state === "on" ? "turn_off" : "turn_on", { entity_id: id });
  }

  _onChange(ev) {
    const sel = ev.target.closest("select[data-act]");
    if (!sel || !sel.value) return;
    sel.blur();
    const { act, id, count, fan } = sel.dataset;
    if (id.startsWith("humidifier.")) {
      // a humidifier: its modes on the humidifier entity, the mist level on its fan
      if (act === "mode") this._call("humidifier", "set_mode", { entity_id: id, mode: sel.value });
      else if (act === "speed" && fan)
        this._call("fan", "set_percentage", {
          entity_id: fan,
          percentage: Math.floor((Number(sel.value) * 100) / Number(count)),
        });
    } else if (act === "mode") this._call("fan", "set_preset_mode", { entity_id: id, preset_mode: sel.value });
    else if (act === "speed") {
      if (sel.value === "turbo") this._call("fan", "set_preset_mode", { entity_id: id, preset_mode: "Turbo" });
      // the lowest percentage of that speed or level
      else
        this._call("fan", "set_percentage", {
          entity_id: id,
          percentage: Math.floor((Number(sel.value) * 100) / Number(count)),
        });
    }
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
    const purifiers = views.filter((v) => !v.group && !v.humidifier);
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

    const select = (v, act, label, options, value, width) =>
      `<span class="sel sm"${width ? ` style="${width}"` : ""}><select data-act="${act}" data-id="${esc(v.id)}"${
        v.fan ? ` data-fan="${esc(v.fan)}"` : ""
      } data-count="${v.count}" aria-label="${esc(`${label} for ${v.name}`)}" ${v.offline ? "disabled" : ""}>${[
        ...(value ? [] : [{ value: "", label: v.on || act === "speed" ? "—" : "Off" }]),
        ...options,
      ]
        .map((o) => `<option value="${esc(o.value)}"${o.value === value ? " selected" : ""}>${esc(o.label)}</option>`)
        .join("")}</select>${icon("chevron")}</span>`;
    const row = (v) => {
      const air = v.offline
        ? "Unavailable"
        : v.humidifier
          ? v.alert || v.air || "No humidity sensor"
          : v.pm != null
            ? `PM2.5 ${whole(v.pm)} µg/m³${v.quality != null ? ` · ${airWord(v.quality)}` : ""}`
            : v.quality != null
              ? airWord(v.quality)
              : v.hasPm
                ? "PM2.5 —"
                : "No air sensor";
      const who = `<span class="icn xs${v.photo ? " photo" : ""}${v.offline ? " offline" : v.on ? " on" : ""}" aria-hidden="true">${icon(
        v.group ? "home" : v.humidifier ? "humidifier" : "purifier",
      )}${photoImg(v.photo)}</span>
        <div class="who" data-act="more" data-id="${esc(v.id)}"><div class="trunc nm${v.group ? " grp" : ""}">${esc(v.name)}</div>
          <div class="trunc air${v.offline ? " bad-text" : v.alert ? " low-text" : " muted"}">${
            v.humidifier ? icon("drop", "air-i") : `<span class="dot${v.quality != null ? ` q${v.quality}` : ""}"></span>`
          }${esc(air)}</div></div>`;
      // no modes (offline, or a purifier without any): an empty slot keeps the columns
      const mode = !controls.has("mode")
        ? ""
        : v.modes.length
          ? select(v, "mode", "Mode", v.modes.map((m) => ({ value: m, label: m })), v.mode, narrow ? "width:84px" : "width:78px")
          : `<span class="slot" style="${narrow ? "width:84px" : "width:78px"}"></span>`;
      const speed = controls.has("speed")
        ? select(v, "speed", v.speedName, v.speeds, v.speed, narrow ? "flex:1;min-width:0" : "width:86px")
        : "";
      const power = controls.has("power")
        ? `<button class="pwr sm${v.on ? " on" : ""}" data-act="power" data-id="${esc(v.id)}" aria-pressed="${v.on}" aria-label="${esc(
            `Power ${v.name}`,
          )}" ${v.offline ? "disabled" : ""}>${icon("power")}</button>`
        : "";
      if (narrow)
        return `<div class="nrow${v.sub ? " sub" : ""}"><div class="line">${who}${power}</div>${
          mode || speed ? `<div class="line ctl2">${mode}${speed}</div>` : ""
        }</div>`;
      return `<div class="lrow${v.sub ? " sub" : ""}">${who}${mode}${speed}${power}</div>`;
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
