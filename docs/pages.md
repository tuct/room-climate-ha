# Sidebar page and dashboard cards

**Room Climate** shows up in the sidebar once the integration is set up,
visible to admins only. It has two tabs, *Rooms* and *Devices*
([rooms](rooms.md)), and updates live. It is a plain web component served by the
integration; nothing is loaded from outside Home Assistant. After updating the
integration, reload the browser once to get the new page.

## Devices tab

Every purifier as a card, for using them. A line on top counts the purifiers
running, off and offline, and names the one with the worst air. Each card has a
small photo of the model (from tuct/levoit; an outline drawing while it loads
or where there is none), an air quality dot, power, the mode and the speed,
PM2.5, the AQI (its word and dot, *Very good* to *Poor*, never the number) and
the current CADR, the filter left, and the time left when a timer runs. Chips under
the model show an update that is out (for our firmware it opens Levoit
ESPHome's *Updates & config*, see [Firmware updates](../README.md#firmware-updates)),
where a device comes from when it is not ours (*VeSync*, *Xiaomi*, or
*Mapped* by hand, see [Other devices](mapping.md)) and the purifier's group (tinted while
the group runs it). Offline cards keep their controls, greyed out. Click a
card for the device's page. With purifiers and humidifiers, each kind has a
section of its own: *Air purifiers* first, then *Humidifiers*, then
*Thermostats*.

A thermostat's card (any `climate` entity, see [Thermostats](mapping.md#thermostats-and-ac-units))
shows what it is doing (*Heating*, *Cooling*, *Idle*, *Off* or *Offline*), its
reading, its target (or its range in heat and cool), its humidity and valve
position where it has them, and chips for its mode and an open window. It is
shown only: set it on its Home Assistant page for now.

Under the cards, *Map a device* opens the Mappings tab. A device mapped by
hand or found by a profile has a notice on its page: *Edit the mapping*, or
*Correct the mapping* and *Don't map this device*.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/overview.png?v=0.2.0" width="720" alt="Devices: purifiers as cards with power, mode and speed, PM2.5, AQI and CADR; below them the humidifiers with power, humidity, target, mist level and mode">

## Mappings tab

How Room Climate knows each device, in three parts:

* **Profiles:** each shipped profile (Levoit ESPHome, Levoit on VeSync,
  Xiaomi, Bosch Smart Home, Thermostats and A/C) with what it maps and how
  many devices it maps now. The switch turns it off or on, as the
  integration's options do; Room Climate reloads and its devices leave or
  come back, with their rooms. Levoit ESPHome's is always on.
* **Mapped devices:** every device with its kind, what mapped it (a profile
  or *By hand*), its roles and how many of them you changed, and its status
  (*OK*, *Offline*, or *Old record?* for a flashed unit's old record).
  Filter by *By profile*, *By hand* or *Needs attention*; the tab's badge
  counts those. *Mapping* opens the mapping editor, *Open* the device page.
* **Not mapped:** devices with a fan, a humidifier or a temperature to set
  that no profile knows: *Map by hand*, or *Leave out*. The ones left out
  (here, or with *Don't map this device*) have *Show it again*.

See [Other devices](mapping.md).

## Device page

On top, power, mode and speed with PM2.5, the air quality (its word and
dot) and CADR (the Eleva 300X also its AQI index, as a word; the Vital Pet
Pro its TVOC, 1–500 without a unit, with its level's dot). Every reading is
a small tile, here and on the cards: the type's icon, the value with its
unit under it, the name with its dot. Below, the **history** of the last 12 hours, 24
hours, 7 days or 30 days from Home Assistant's statistics, in one chart: PM2.5 as an area
(left axis), CADR as a dashed line (right axis) and the air quality level as a
coloured band under it; the legend chips switch each one on and off. A
purifier in a group shows a banner with the group's status and what a change
here does.

Then the settings, grouped instead of one long list: *Automatic* (auto mode,
room size only when it applies), *Sleep* (the Vital 200S custom profile: quick
clean, sleep, then daytime mode), *Quiet period* (Eleva 300X, start and end as
times), *Timer* (quick picks and the time left; on the Vital Pet Pro only
while it is on, as its ESP runs the timer and clears it at power off),
*Display & panel*, *Self clean* (Vital Pet Pro: start or pause the pre-filter
clean, and its time left; auto clean off, every day at a set time, or at that
time once a set % of the filter is used since the last clean, with that use so
far), *Filter* (life %, lifetime, reset), *Firmware* (see below) and *Info*. For
the Core 200S / 300S / 400S / 600S, Vital 100S / 200S, Vital Pet Pro, Everest
Air and Eleva 300X, and the humidifiers (below);
other models link to Home Assistant's device page. It needs no Device Builder config: the settings are
found by their entity names, as the tuct/levoit configs name them, or as the
device's Device Builder config does when Levoit ESPHome is installed and has
read it.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/device-page.png?v=0.2.0" width="720" alt="A device page: power, mode and speed, PM2.5, AQI and CADR, the 24 hour history in one chart, and the settings">

### Humidifiers

The Classic 300S, OasisMist 450S, LV600S and Superior 6000S have a page too: the target,
and what their [humidifier entity](entities.md#humidifier) does not cover. On top: power, the
mode and the mist level (the fan's speeds, 1–9 on the OasisMist 450S), what it does ("Auto · to 55
%", "target reached"), humidity, temperature and the running mist level, and
the humidity history. Alerts for a removed or empty tank and a due cleaning.
An empty or removed tank also shows next to the status, on the device's card and
in the line on top of the Devices tab; on the OasisMist 450S it stays there after
the unit has switched itself off.
Then:

| Section | What | Models |
|---|---|---|
| *Auto* (OasisMist 450S) / *Auto* or *Sleep* (Classic 300S) / *Humidity* (LV600S, Superior 6000S) | target humidity (a running unit goes to that mode first), auto off (in Auto only), humidity mode, auto profile | as the model has them |
| *Mist* | warm mist (off, 1–3) | OasisMist 450S, LV600S |
| *Drying* | drying now, dry level, auto dry after power off and when the water runs out | Superior 6000S |
| *Timer* | quick picks and the time left; in hours on the Superior 6000S; with the unit on only on the OasisMist 450S and Classic 300S | all |
| *Night light* | on / off, brightness, colour: the panel's three colours or any other | OasisMist 450S |
| *Display & panel* | display, child lock | as the model has them |
| *Water & cleaning* | tank in place, water, the cleaning reminder with its interval, *Cleaning done* | tank and water as the model reports them; the reminder on the OasisMist 450S |
| *Filter* | life %, lifetime, reset | Superior 6000S |

The night light stays a Home Assistant light entity; the page only calls it.

### Thermostats

A heating thermostat's page is shown only, for now; an A/C unit's has its
controls. On top: what it is doing, its mode, target and preset, with its
reading, target, humidity and valve position.

**An A/C unit's controls,** on its page and in its room's heating card:
power, its modes (cool, heat, heat and cool, dry, fan only, auto, as it has
them), and its target with − and + (in its own step, between its lowest and
highest), or the low and high end of its range in heat and cool. Dry and fan
only have no target. A change may go through the maker's cloud: it shows as
*Sending…* until the unit reports it, as *Not confirmed* after 2 minutes, or
with its error (*Not sent: …*); it is not sent again. Several clicks on − or +
are sent as one. Fan and swing stay as the unit or its remote sets them. Below, the history of its temperature and target sensors and its
humidity, where it has them (a `climate` entity's own reading has no history
here). Then:

| Section | What |
|---|---|
| *Heating* / *Cooling and heating* (an A/C unit) | mode, what it is doing, target, preset, fan, its modes; a schedule mode, Eco, *Changed by hand* and until when, where it has them |
| *Boost* | boost and the time left |
| *Window* | window open, window detection |
| *Valve* | valve position, battery, child lock |
| *Info* | maker, model, integration, the climate entity, a link to its Home Assistant page |

### Firmware

Every device with an update entity gets a *Firmware* section: up to date or
an update available, the installed and the latest version with its release
notes, and *Install*, or the progress while it installs. Room Climate never
installs itself: *Install* calls `update.install` on the device's update
entity, so its integration does the work.

- **tuct/levoit firmware:** Levoit ESPHome's update entity. It builds the
  update in the ESPHome Device Builder and installs it over the air; the
  section links to its *Updates & config*. Without Levoit ESPHome the
  section says where updates come from.
- **VeSync:** its update entity only reports, so the section says to install
  the update in the VeSync app.
- **A device mapped by hand** without an update entity: an update-available
  binary sensor and an install button do the same. A device that reports only
  its version shows it under *Info*.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/humidifier-page.png?v=0.2.0" width="720" alt="The Classic 300S page: running in Auto to 60 % at mist 3, with humidity, temperature and mist level, the 24 hour humidity history, and the settings for auto, timer, display and night light, water and info">


### Custom sections

An entity of the device the page doesn't show, for example an ionizer switch
or a sensor you added to its ESPHome config, can get a section of its own:
*Add a section* at the end of the page, a title, and the device's entities
in the order you like, each with an optional label and hint. A row shows the
entity by its kind: a switch, a slider or − / + for a number, choices for a
select, *Press* for a button, the reading of a sensor, or the state, which
opens Home Assistant's dialog. *Edit* on a section changes or deletes it.
Sections are stored per device and go when the device is deleted.

## Dashboard cards

Cards for any Home Assistant dashboard, for every user (not only admins). The
integration loads them on every page: no resource to add. In the dashboard
editor, *Add card* lists them as **Room**, **Purifier**, **Room air
quality**, **Humidifier** and **Room Climate list**. Each card's picker offers
only its own kind: rooms, purifiers or humidifiers.

### Room card

```yaml
type: custom:room-climate-room-card
area: living_room   # the room's area (or room: <its id>)
show: [temperature, humidity, pm25, aqi, heating, window, presence]   # no key: all
controls: [air_quality, humidity, ac]      # default: all three
```

The card follows its size in a sections view:

- **Large** (12 columns): the Room AQI as a pill (its word and dot, in the
  words of the room's source, see [Room AQI](rooms.md#devices-and-sensors);
  never a number), the values as tiles (temperature and humidity with their
  min and max, PM2.5 with a dot on fixed cut-offs, 12, 35 and 55 µg/m³),
  then a block each, in this order: *Heating / AC*, *Humidifiers* and
  *Purifiers*. Each block has its icon, its name with the level as bars, a
  status line and its controls: Off, Manual and Auto for the humidity (the
  target with − and + in Auto only), Off, Manual, Quiet, Normal and Fast for
  the air.
- **Medium** (6 columns): air only (PM2.5 large), humidity only (the
  humidity large, with the target), or both, with two smaller switches, each
  under its own header (*Purifier*, *Humidifier*). `controls` picks which.
- **Small** (1 row): the name, temperature, humidity, the Room AQI's word
  and the modes ("Quiet · Auto 45 %").

The status lines: *Off*, *Manual · as set*, *Quiet · level 2* for the
purifiers; *Off*, *Manual · as set*, *Auto · level 3* or *Auto · at target*
for the humidifiers. A room without purifiers or humidifiers leaves that
block out.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-room.png?v=0.2.0" width="720" alt="The room card: large with the Room AQI, three tiles and the humidifier and purifier blocks; medium with air only, humidity only and both; small in one row with the values, the AQI and the modes">

- **heating:** the *Heating / AC* block's status: heating, cooling, idle or
  off and the target, from the room's `sensor.<room>_heating`.
- **window, presence:** chips under the name: *Window open* while one is,
  *Occupied* or *Empty*. Each opens its sensor's dialog.
- **ac:** in the *Heating / AC* block, each A/C unit of the room with its
  state, a power button, its modes and the target with − and +. The card
  controls the room's own A/C units only.

A room without a thermostat, A/C unit, window or presence sensor leaves
those out.

### Purifier card

```yaml
type: custom:room-climate-purifier-card
entity: fan.bedroom_purifier_fan   # the purifier's fan
show: [pm25, aqi, cadr, filter, group]   # no key: all; a new card lists them
controls: [speed, mode]                  # default: both
grid_options:
  columns: 12   # 6 = medium / small, 3 = compact
  rows: 4       # 4 = large / medium, 2 = small, 1 = compact
```

The card follows its size in a sections view: **large** (12 × 4) with PM2.5,
AQI and CADR, the speeds and a mode list; **medium** (6 × 4) with PM2.5 large,
CADR, filter, speeds and modes; **small** (6 × 2) with the speeds; **compact**
(6 × 1 or 3 × 1) with the state only. The icon or the name opens the fan's
dialog; on the small and compact cards the icon turns it on and off. Turbo
shows as the top speed (the Everest Air's Turbo mode, the Eleva's level 4).
In Sleep, Auto or Pet the speeds are dimmed and show what it runs at; picking
one switches to Manual.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-purifier.png?v=0.2.0" width="720" alt="The purifier card in its sizes: large with PM2.5, AQI, CADR, speeds and mode; small with the speeds; medium with PM2.5 large, the speeds and the modes; compact with the state only">

### Room air quality card

```yaml
type: custom:room-climate-group-card
entity: fan.living_room   # the room's fan (or group: <its id>)
show: [pm25, aqi, cadr, members]   # no key: all; a new card lists them
controls: [mode, level]            # default: both
grid_options:
  columns: 12   # 6 = medium / small, 3 = compact
  rows: 5       # 4 = medium, 2 = small, 1 = compact
```

**Large** (12 × 5): the status with the level as 4 bars, PM2.5 (and how it is
combined, "avg of 4"), the Room AQI's word, the total CADR, a chip per purifier with
what it runs at, Auto / Manual and the levels. **Medium** (6 × 4): PM2.5 large
with the Room AQI, the purifiers and CADR, Auto / Manual and the levels.
**Small** (6 × 2): Auto and the levels in one row. **Compact** (6 × 1 or
3 × 1): "Auto · L4 · 360 µg/m³". The power button (on small cards the icon) is
the group's control: off turns its purifiers off and greys out the controls.
A level switches the group to Manual at that level. The AQI is the room's,
in the words of its source, as on the room card.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-group.png?v=0.2.0" width="720" alt="The room air quality card in its sizes: large with the level bars, PM2.5, the Room AQI, CADR, its purifiers, Auto or Manual and the levels; medium; small with Auto and the levels in one row; compact">

### Humidifier card

```yaml
type: custom:room-climate-humidifier-card
entity: humidifier.bedroom   # the humidifier entity (OasisMist 450S, LV600S, Superior 6000S)
show: [humidity, temperature, mist, water]   # no key: all; a new card lists them
controls: [target, mode, mist]               # default: all
grid_options:
  columns: 12   # 6 = medium / small, 3 = compact
  rows: 4       # 4 = large / medium, 2 = small, 1 = compact
```

**Large** (12 × 4): the status ("Auto · to 55 % · target reached"), tiles for
the humidity, target, temperature and current mist level, a target slider, the
mist levels and a mode list. **Medium** (6 × 4): the humidity large with the
target, temperature and mist, the slider and the modes. **Small** (6 × 2): the
target with − and + (5 % steps). **Compact** (6 × 1 or 3 × 1): the state and
the humidity. *Tank out*, *Tank empty* and *Cleaning due* show as a warning.

The card calls the humidifier entity, so a new target switches a running unit
to the mode that follows it first, as the entity does (Auto on the OasisMist
450S, Humidity on the LV600S and Superior 6000S). The mist levels set the fan:
in Manual they show the level, in the other modes they are dimmed, and picking
one switches to Manual.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-humidifier.png?v=0.2.0" width="720" alt="The humidifier card in its sizes: large with humidity, target, temperature, mist level, target slider, mist levels and mode; medium with humidity, target slider and mode; small with the target; compact with the state only">

### List card

```yaml
type: custom:room-climate-list-card
title: Room Climate
items: all            # purifiers (rooms and purifiers) / rooms / devices /
                      # humidifiers / a list of room ids, fans and humidifiers
nest_members: true    # the purifiers under their room
controls: [mode, speed, power]
grid_options:
  columns: 12         # 6 = narrow: the controls on a second line
  rows: auto
```

A row per group, purifier and humidifier: a purifier's PM2.5 and air quality,
a humidifier's humidity and target (or its tank warning), the mode and the
speed (for a group the level, for a humidifier the mist level) as lists, and
power. With both kinds, purifiers (and their groups) and humidifiers each get
a section. The name opens the dialog.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-list.png?v=0.2.0" width="720" alt="The list card: a room with its purifier under it, then the other purifiers, each with PM2.5, mode, speed or level and power, then the humidifiers with humidity, target, mode, mist level and power; narrow at 6 columns, the rooms only, with the lists on a second line">

### Old card names

Dashboards made with Levoit ESPHome keep working: `custom:levoit-purifier-card`,
`custom:levoit-group-card`, `custom:levoit-humidifier-card` and
`custom:levoit-list-card` are the same cards under their old names, with the
same options. The card picker offers only the new names.

[← Back to the README](../README.md)
