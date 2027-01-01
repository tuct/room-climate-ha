# Sidebar page

**Room Climate** shows up in the sidebar once the integration is set up,
visible to admins only. It has two tabs, *Rooms* and *Devices*
([rooms](rooms.md)), and updates live. It is a plain web component served by the
integration; nothing is loaded from outside Home Assistant. After updating the
integration, reload the browser once to get the new page.

## Controls

The page uses the same controls as the Tessera wall screens, for rooms,
devices and thermostats:

* **The round button** turns it on or off. It is coloured while on and grey
  while off.
* **The mode track** has the modes as keys. Push a key to set that mode.
* **The level track** has the levels or speeds. Push a key to set Manual at
  that level.

The key that is set is filled. In another mode, a light fill shows the level
or speed that runs now. A push on a key also turns it on. Nothing is greyed
out while it is off.

### Rooms

The room cards on the *Rooms* tab and the top of each room page:

| | Mode track | Level track |
|---|---|---|
| A room's purifiers | *Auto* · *Quiet*, *Normal*, *Fast* | 1 to 4 |
| A room's humidifiers | *Auto* · − target + | 1 to 4 (*On* for on/off humidifiers) |
| A room's main thermostat | *Heat* · − target + (17 to 26 °C), *Auto · its schedule* | none |

The room cards show air quality first, then humidity, then heating.

### Devices

The device cards on the *Devices* tab and the top of each device page:

| | Mode track | Level track |
|---|---|---|
| A purifier | its own modes (*Auto*, *Sleep*, *Pet* and so on) | its speeds (1–3, 1–4, *Turbo* as the top) |
| A humidifier | *Auto* · − target +, then its other modes | its mist levels (1–9) |
| A thermostat or A/C unit | *Heat* or *Cool* · − target +, then its other modes | none |

The purifier's Auto preference (*Default*, *Quiet*, *Room size* and so on) is
in the *Automatic* section of its device page.

### Cards

The [dashboard cards](cards.md) use the same tracks. The room card has the
room's controls, as in [Rooms](#rooms). The purifier, humidifier and list
cards have the controls of each device, as in [Devices](#devices). On the
small cards and in the list card, the device icon is the round button. The
purifier's Auto preference is not on the cards.

## Devices tab

Every purifier as a card, for using them. A line on top counts the purifiers
running, off and offline, and names the one with the worst air. Each card has a
small photo of the model (from tuct/levoit; an outline drawing while it loads
or where there is none), an air quality dot, its [controls](#devices) at the bottom,
PM2.5, the AQI (its word and dot, *Very good* to *Poor*, never the number) and
the current CADR, the filter left, and the time left when a timer runs.
*Update* at the top right shows an update that is out (for our firmware it opens Levoit
ESPHome's *Updates & config*, see [Firmware updates](../README.md#firmware-updates)).
Chips under the model show where a device comes from when it is not ours (*VeSync*, *Xiaomi*, or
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

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/overview.png?v=0.7.0" width="720" alt="Devices: purifiers as cards with a row of power, mode and speed, PM2.5, AQI and CADR; below them the humidifiers with power, humidity, target, mist level and mode">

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

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/mappings.png?v=0.7.0" width="720" alt="The Mappings tab: the profiles with their switches and device counts, the mapped devices with their kind, what mapped them, their roles and status, and the devices not mapped with Map by hand and Leave out">

## Device page

On top, what it is doing (*Running*, *Off*, *Offline*) and under it the
[controls](#devices), with PM2.5, the air quality (its word and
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

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/device-page.png?v=0.7.0" width="720" alt="A device page: its status with a row of power, mode and speed, PM2.5, AQI and CADR, the 24 hour history in one chart, and the settings">

### Humidifiers

The Classic 300S, NeoClassic 650S, OasisMist 450S, LV600S and Superior 6000S have a page too: the target,
and what their [humidifier entity](entities.md#humidifier) does not cover. On top: what it does ("Running", "target reached") and its
[controls](#devices): power, the mode, and the mist level (the fan's
speeds, 1–9, or 1–5 on the NeoClassic 650S) in Manual or the target in Auto; humidity, temperature and the running mist level, and
the humidity history. Alerts for a removed or empty tank and a due cleaning.
An empty or removed tank also shows next to the status, on the device's card and
in the line on top of the Devices tab; on the OasisMist 450S it stays there after
the unit has switched itself off.
Then:

| Section | What | Models |
|---|---|---|
| *Auto* (OasisMist 450S) / *Auto* or *Sleep* (Classic 300S, NeoClassic 650S) / *Humidity* (LV600S, Superior 6000S) | target humidity (a running unit goes to that mode first), auto off (in Auto only), humidity mode, auto profile, the Auto preference (NeoClassic 650S; both only while it is on) | as the model has them |
| *Mist* | warm mist (off, 1–3) | OasisMist 450S, LV600S |
| *Drying* | drying now, dry level, auto dry after power off and when the water runs out | Superior 6000S |
| *Timer* | quick picks and the time left; in hours on the Superior 6000S; with the unit on only on the OasisMist 450S, Classic 300S and NeoClassic 650S | all |
| *Night light* | on / off, brightness; colour: the panel's three colours or any other (OasisMist 450S); color temperature, the brightness of the unit's two button steps, and the scenes Wake Up, Sleep Aid and Rhythm with their length (NeoClassic 650S) | OasisMist 450S, NeoClassic 650S |
| *Display & panel* | display, child lock | as the model has them |
| *Water & cleaning* | tank in place, water, the cleaning reminder with its interval, *Cleaning done* | tank and water as the model reports them; the reminder on the OasisMist 450S; the cleaning progress and its reset on the NeoClassic 650S |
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

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/humidifier-page.png?v=0.7.0" width="720" alt="The Classic 300S page: off, with its row of power, Manual and the mist levels 1–9, humidity, temperature and mist level, the 24 hour humidity history, and the settings for auto, timer, display and night light, water and info">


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

The room, purifier, room air quality, humidifier and list cards, their
options and sizes: see [Dashboard cards](cards.md).

[← Back to the README](../README.md)
