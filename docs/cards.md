# Dashboard cards

Five cards for any Home Assistant dashboard, for every user (not only
admins):

| Card | Type | For |
|---|---|---|
| **Room** | `custom:room-climate-room-card` | a room: its values, heating and A/C, humidifiers and purifiers |
| **Purifier** | `custom:room-climate-purifier-card` | one purifier |
| **Room air quality** | `custom:room-climate-group-card` | a room's purifiers together |
| **Humidifier** | `custom:room-climate-humidifier-card` | one humidifier |
| **Room Climate list** | `custom:room-climate-list-card` | a row per room, purifier and humidifier |

## Adding a card

The integration loads the cards on every page: there is no resource to add.
In the dashboard editor, *Add card* lists them under their names above. Each
card's picker offers only its own kind (rooms, purifiers or humidifiers), and
a new card starts with every value and control on: untick what you don't
want, or edit the YAML.

After updating the integration, reload the browser once to get the new cards.

## Sizes

In a sections view, each card follows the size you give it (*Layout* in the
card editor, or `grid_options` in YAML). A card in a masonry view, or without
`grid_options`, is large.

| Card | Large | Medium | Small | Compact |
|---|---|---|---|---|
| Room | 12 columns | 6 columns or fewer | 1 row | |
| Purifier | 12 × 4 | 6 × 4 | 6 × 2 | 6 × 1 or 3 × 1 |
| Room air quality | 12 × 5 | 6 × 4 | 6 × 2 | 6 × 1 or 3 × 1 |
| Humidifier | 12 × 4 | 6 × 4 | 6 × 2 | 6 × 1 or 3 × 1 |
| List | 12 columns | 6 columns: the controls on a second line | | |

```yaml
grid_options:
  columns: 6    # 12 = large, 6 = medium / small, 3 = compact
  rows: 4
```

## How the cards name the air

A room's air is its **Room AQI**: one word with its dot, never a number, in
the words of the room's *Room AQI from* (see
[Room AQI](rooms.md#devices-and-sensors)):

- **Calculated from the particles** (US EPA): *Good*, *Moderate*, *Unhealthy
  for sensitive groups*, *Unhealthy* (worse counts as Unhealthy).
- **The AQI index** of its purifiers: *Very good*, *Good*, *Moderate*,
  *Poor*.

The room card, the room air quality card and the list card all show that one
word for a room. A purifier on its own card shows its own AQI index the same
way. Every value is a small tile: the type's icon, the value with its unit,
the name with its dot. PM2.5 gets its dot from fixed cut-offs (12, 35 and
55 µg/m³).

A room's purifiers run at a **level**, from 1 to 4: the room's air quality
plus one, or the level picked in Manual. The cards show it as bars and as
"level 3" ("Manual · speed 2", "Manual · mist 3"), never with air words.

## Room card

```yaml
type: custom:room-climate-room-card
area: living_room   # the room's area (or room: <its id>)
show: [temperature, humidity, pm25, aqi, heating, window, door, presence]   # no key: all
controls: [heating, ac, humidity, air_quality]                        # no key: all
```

| Option | Values | |
|---|---|---|
| `area` | an area id | the room by its area (the card editor picks it) |
| `room` | a room id | instead of `area` |
| `show` | `temperature`, `humidity`, `pm25`, `aqi`, `heating`, `window`, `door`, `presence` | the values and chips shown |
| `controls` | `heating`, `ac`, `humidity`, `air_quality` | the blocks with controls; `heating`: the main thermostat's mode and target (17 to 26 °C) |

**Large** (12 columns):

- **On top:** the room's name and icon, what it has ("4 purifiers · 1
  humidifier"), *Window open*, *Door open* and *Occupied* or *Empty* as chips, and the
  Room AQI as a pill. Each opens its sensor's dialog.
- **Tiles** for temperature and humidity (with their min and max) and PM2.5.
- **A block each,** in this order: *Heating / AC*, *Humidity*, *Air
  quality*. Each has its name, its value on the right, and its
  [controls](pages.md#cards): the round button, then the tracks.
  - *Heating / AC:* what the heating does and its target ("Idle · set to
    21.5 °C"), from the room's `sensor.<room>_heating`. With `heating`, the
    main thermostat: *Heat* with − target + (17 to 26 °C), and *Auto · its
    schedule*. With `ac`, each A/C unit of the room with its state and its
    controls.
  - *Humidity:* the room's humidity. *Auto* with − target +, then the mist
    levels 1–4 (*On* for on/off humidifiers).
  - *Air quality:* the room's PM2.5. *Auto* with *Quiet*, *Normal* and
    *Fast*, then the speeds 1–4.

**Medium** (6 columns or fewer): air only (PM2.5 large), humidity only (the
humidity large, with its target), or both: the controls each, under its own
header (*Purifier · PM2.5 6*, then *Humidifier · 46 %*). Or heating only,
with `controls: [heating]`: the temperature large with the thermostat's target
and its controls. `controls` picks which. The tracks go on a second line
where the card is narrow.

**Small** (1 row): the name, temperature, humidity, the Room AQI and the
modes ("Heat 21 °C · Auto 45 % · Quiet"). A click opens the room's fan.

A room without purifiers, humidifiers, a thermostat or A/C unit leaves that
block out; one without a window, door or presence sensor leaves the chip
out. An open window detected from the temperature or the CO₂ (see
[Windows, doors and presence](rooms.md#windows-doors-and-presence)) counts
as *Window open* too.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-room.png?v=0.6.0" width="720" alt="The room card: large with the Room AQI, three tiles and the heating, humidifier and purifier blocks, each with its row; medium with air only, humidity only, both and heating only; small in one row with the values, the AQI and the modes">

## Purifier card

```yaml
type: custom:room-climate-purifier-card
entity: fan.bedroom_purifier_fan   # the purifier's fan
show: [pm25, aqi, cadr, filter, group]   # no key: all
controls: [speed, mode]                  # no key: both
grid_options:
  columns: 12
  rows: 4
```

| Option | Values | |
|---|---|---|
| `entity` | a purifier's `fan` entity | |
| `show` | `pm25`, `aqi`, `cadr`, `filter`, `group` | `group`: the chip of the room it is in |
| `controls` | `speed`, `mode` | |

- **Large** (12 × 4): the state ("Manual · 2"), the room and the filter on
  top, PM2.5, AQI and CADR as tiles, and the [controls](pages.md#cards): the
  round button, its own modes, then its speeds.
- **Medium** (6 × 4): PM2.5 large, CADR and the filter, and the controls.
- **Small** (6 × 2): the speeds.
- **Compact** (6 × 1 or 3 × 1): the state only.

The name opens the fan's dialog. On the small and compact cards, the icon
turns it on and off. Turbo shows as the top speed (the Everest Air's Turbo
mode, the Eleva's level 4). In Sleep, Auto or Pet, a light fill shows the
speed that runs now. A push on a speed sets Manual at that speed. The Auto
preference is on the device page. A change here is
a change by hand: a room that runs the purifier leaves it alone for 30
minutes.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-purifier.png?v=0.6.0" width="720" alt="The purifier card in its sizes: large with PM2.5, AQI, CADR and a row of power, mode and speeds; medium with PM2.5 large and the row; small with the speeds; compact with the state only">

## Room air quality card

A room's purifiers as one: the card for a room that only cleans the air.

```yaml
type: custom:room-climate-group-card
entity: fan.living_room   # the room's fan (or group: <its id>)
show: [pm25, aqi, cadr, members]   # no key: all
controls: [mode, level]            # no key: both
grid_options:
  columns: 12
  rows: 5
```

| Option | Values | |
|---|---|---|
| `entity` | a room's `fan` entity | |
| `show` | `pm25`, `aqi`, `cadr`, `members` | `members`: a chip per purifier |
| `controls` | `mode`, `level` | |

- **Large** (12 × 5): the Room AQI and the mode on top; PM2.5 (and how it
  is combined, "median of 3"), the Room AQI and the total CADR as tiles; a
  chip per purifier with what it runs at; the round button, *Auto* with
  *Quiet*, *Normal* and *Fast*, then the levels 1–4.
- **Medium** (6 × 4): PM2.5 large with the Room AQI, the purifiers and the
  CADR, and the same controls.
- **Small** (6 × 2): the levels.
- **Compact** (6 × 1 or 3 × 1): "Fast · L5".

The round button (on small cards the icon) turns the room's purifiers on
and off. A level switches the room to Manual at that level.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-group.png?v=0.5.0" width="720" alt="The room air quality card in its sizes: large with the level bars, PM2.5, the Room AQI, CADR, its purifiers, the modes and the levels; medium; small with Auto and the levels in one row; compact">

## Humidifier card

```yaml
type: custom:room-climate-humidifier-card
entity: humidifier.bedroom   # the humidifier entity
show: [humidity, temperature, mist, water]   # no key: all
controls: [target, mode, mist]               # no key: all
grid_options:
  columns: 12
  rows: 4
```

| Option | Values | |
|---|---|---|
| `entity` | a `humidifier` entity | Room Climate's own, or any mapped one |
| `show` | `humidity`, `temperature`, `mist`, `water` | `water`: the tank warnings |
| `controls` | `target`, `mode`, `mist` | |

- **Large** (12 × 4): the status ("Auto · to 55 % · target reached"), tiles
  for the humidity, target, temperature and current mist level, and the
  [controls](pages.md#cards): the round button, *Auto* with − target +, its
  other modes, then the mist levels.
- **Medium** (6 × 4): the humidity large with the target, temperature and
  mist, and the controls.
- **Small** (6 × 2): *Auto* with − target + (1 % steps).
- **Compact** (6 × 1 or 3 × 1): the state and the humidity.

*Tank out*, *Tank empty* and *Cleaning due* show as a warning. − and + set
the target. In another mode, they first set the mode that follows the target
(Auto on the OasisMist 450S, Humidity on the LV600S and Superior 6000S). The
mist levels set the fan. In another mode, a light fill shows the level that
runs now. A push on a level sets Manual at that level.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-humidifier.png?v=0.3.2" width="720" alt="The humidifier card in its sizes: large with humidity, target, temperature, mist level, target slider, mist levels and mode; medium with humidity, target slider and mode; small with the target; compact with the state only">

## List card

```yaml
type: custom:room-climate-list-card
title: Room Climate
items: all            # see below
nest_members: true    # the purifiers under their room
controls: [mode, speed, power]
grid_options:
  columns: 12         # 6 = narrow: the tracks under the icon
  rows: auto
```

| Option | Values | |
|---|---|---|
| `title` | text | the card's title |
| `items` | `all` | rooms, purifiers and humidifiers |
| | `purifiers` | rooms with purifiers, and the purifiers |
| | `rooms` | rooms with purifiers only |
| | `devices` | the purifiers only |
| | `humidifiers` | the humidifiers only |
| | a list | room ids, room fans, purifier fans and humidifiers, in your order |
| `nest_members` | `true` (default), `false` | a room's main thermostat and purifiers under it |
| `controls` | `mode`, `speed`, `power` | |

A row per room, purifier and humidifier:

In each row, the icon is the round button (with `power`). The tracks are
under the name (on a narrow card, under the icon). `mode` shows the mode
tracks, `speed` the tracks with the speeds, levels or target:

- **A room:** its PM2.5 and Room AQI; *Auto* with *Quiet*, *Normal* and
  *Fast*, then the speeds 1–4.
- **Its main thermostat,** under the room: the temperature and what it does
  (*Heating*, *Idle*); *Heat* with − target + (17 to 26 °C), and *Auto · its
  schedule*.
- **A purifier:** PM2.5 and its own AQI; its own modes, then its speeds.
- **A humidifier:** the humidity and target (or its tank warning); *Auto*
  with − target +, its other modes, then its mist levels.

While off, the option shows *—*; picking one turns it on. With both kinds,
purifiers (and their rooms) and humidifiers each get a section. The name
opens the dialog.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-list.png?v=0.6.0" width="720" alt="The list card: a room with its purifier under it, then the other purifiers, each with PM2.5 and a row of power, mode, and speed, level or profile, then the humidifiers with humidity and the same row; narrow at 6 columns, with the controls on a second line">

## An example dashboard

A sections view with a room card per room, and the devices under them:

```yaml
views:
  - title: Climate
    type: sections
    sections:
      - cards:
          - type: custom:room-climate-room-card
            area: bedroom
          - type: custom:room-climate-room-card
            area: living_room
            grid_options: { columns: 6 }
            controls: [air_quality]
          - type: custom:room-climate-room-card
            area: kids_room
            grid_options: { columns: 6 }
            controls: [humidity]
      - cards:
          - type: custom:room-climate-list-card
            items: devices
          - type: custom:room-climate-humidifier-card
            entity: humidifier.bedroom
            grid_options: { columns: 6, rows: 2 }
```

## Old card names

Dashboards made with Levoit ESPHome keep working: `custom:levoit-purifier-card`,
`custom:levoit-group-card`, `custom:levoit-humidifier-card` and
`custom:levoit-list-card` are the same cards under their old names, with the
same options. The card picker offers only the new names.

## When a card doesn't show

- **"Custom element doesn't exist":** reload the browser, or reset the
  companion app's frontend cache. The cards come with the integration, so it
  has to be set up and running.
- **"… has no Room Climate room":** the area has no room (yet), or the card
  names an area that changed. Make the room on the *Rooms* tab, or pick the
  area again in the card editor.
- **"… not found":** the entity id changed. Pick the device again.
- **A room card without blocks:** the room has no purifiers, humidifiers,
  thermostat or A/C unit yet. Add them in the room's editor (see
  [Rooms](rooms.md)).

[← Back to the README](../README.md)
