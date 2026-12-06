# Design: rooms

Status: decided, being built for Room Climate 0.2.0. Ideas and questions go
to the [discussion](https://github.com/tuct/levoit-esphome-ha/discussions/87).

## Why

A room's climate is checked and changed in one place: is the air clean, is
it too dry, how warm is it, and what are the devices doing about it. Today
Room Climate has devices and purifier groups. A group is close to a room's
air quality, but it knows nothing about humidity or temperature, and it
needs two purifiers.

A room puts it together:

- **Air quality:** Manual, or Auto in Quiet, Normal or Fast.
- **Humidity:** Manual, or Auto with a target.
- **Temperature:** shown, for now.

## Decided

- **A room is a Home Assistant area,** one room per area. Its name and icon
  are the area's. Room Climate doesn't keep a list of rooms of its own.
- **Rooms replace purifier groups.** A group's air-quality rules (levels,
  thresholds, hold, rising fast, speed ranges) become the room's Auto.
  Every group becomes a room, with the same entity ids and history.
- **Manual means hands off.** The room stops controlling, and each device
  runs as it is set on its own page or card.
- **Humidity Auto regulates on the room's humidity.** The room compares
  its own humidity (its sensors, combined) with the target and runs each
  humidifier in its manual mode: on or off, and at which mist level. The
  units' own auto modes are not used, so a humidifier that can only be
  switched on and off works too.
- **Devices:** the purifiers and humidifiers in the area are suggested, and
  the user picks which ones the room uses. A device brings its own sensors
  along (PM2.5, humidity, temperature), and each of them can be removed.
- **Sensors:** temperature, humidity, pressure, PM1, PM2.5, PM10, the
  Levoit AQI, CO2 and VOC. Per type, the room shows min, max and average
  of the sensors that have a value right now, and uses the one picked
  (highest by default for air quality, average for the rest).

## A room

| | Saved | Notes |
|---|---|---|
| Area | `area_id` | unique across rooms |
| Purifiers | `purifiers` | fan entity ids; none, one or more |
| Humidifiers | `humidifiers` | none, one or more: a Room Climate humidifier, or any on/off entity (`switch`, `humidifier`) |
| Sensors | `sensors` | entity id, type, and whether a device brought it (`auto`) or the user added it (`manual`) |
| Combine | `combine` | per type: max, min, average or median |
| Air quality | `aq_mode` | `manual`, `quiet`, `normal`, `fast` |
| Humidity | `hum_mode`, `hum_target` | `manual` or `auto`; target in % |
| Humidity rules | `hum_hysteresis`, `hum_steps`, `mist_range` | when to start, how far below the target each mist level starts, and per humidifier its lowest and highest mist level |
| Air rules | as groups today | thresholds, hold, rising fast, speed range per purifier, turn on, respect manual changes |

The air-quality level comes from PM1, PM2.5, PM10 and the Levoit AQI, as in
groups. The other types are shown only.

### Quiet, Normal, Fast

The sensors give a level from 1 (very good air) to 4 (poor), as in groups.
The profile moves it before each purifier picks its speed from its range:

| Level from the sensors | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| Quiet | 1 | 1 | 2 | 3 |
| Normal | 1 | 2 | 3 | 4 |
| Fast | 2 | 3 | 4 | 4 |

Rising fast (PM2.5 climbing quickly) jumps to 4, or to 3 in Quiet.
Thresholds and speed ranges stay one set per room, so the three profiles
need no settings of their own.

### Humidity

In Auto the room regulates by itself, on the room's humidity: its
humidity sensors combined (average by default). The units' own auto and
humidity modes are not used: the sensor next to a unit's mist reads higher
than the room.

How far the room is below the target gives a level, like the air quality's:

| Below the target | reached | under 3 % | 3–6 % | 6–10 % | 10 % or more |
|---|---|---|---|---|---|
| Level | 0 (off) | 1 | 2 | 3 | 4 |

- **Starting and stopping:** the humidifiers start once the room is
  `hum_hysteresis` (default 2 %) below the target, and stop when it reaches
  the target. In between they keep what they do, so they don't switch on
  and off every minute.
- **Going down:** as with air quality, the level goes up at once and down
  one step per hold time.
- **Each humidifier, at the level:**
  - a Levoit humidifier runs in its Manual mode, at a mist level between
    its lowest and highest for the room (level 1 its lowest, level 4 its
    highest), like a purifier's speed range;
  - a unit that can only be switched on and off (a `switch`, or another
    `humidifier` entity) is on at any level above 0;
  - level 0 turns it off.
- **No humidity value** (every sensor unavailable): the room lets go and
  leaves the humidifiers as they are, as groups do without air sensors.
- **A person changes a unit** (power, mode or mist level): the room leaves
  that unit alone for the pause time, as groups do with purifiers.
- **Out of water** or tank removed: the room skips the unit until it is
  back.

The room calls the units' services itself, with its own context, as groups
do for purifiers, so it can tell its own changes from a person's.

## Entities

A room has one device in its area. Its entities keep the groups' ids:

| Entity | While the room has | Does |
|---|---|---|
| `fan.<room>` | a purifier | on/off is the air control; presets Manual, Quiet, Normal, Fast; the percentage shows the level |
| `switch.<room>_control`, `binary_sensor.<room>_active`, `sensor.<room>_level`, `sensor.<room>_air_quality` | a purifier | as for groups |
| `humidifier.<room>` | a humidifier | on/off is the humidity control; modes Manual and Auto; the room's target; the room's humidity |
| `sensor.<room>_<type>` | a sensor of that type | the combined value; attributes `min`, `max`, `avg`, `sensors`, `active` |

Setting the fan's percentage, as old group cards and automations do, keeps
working: it runs Manual at that level for one hold time.

Turning the air or humidity control off turns the room's purifiers or
humidifiers off, as switching a group off does today.

## Moving groups over

On the first start of 0.2.0:
- the stored groups (`room_climate.groups`) become rooms
  (`room_climate.rooms`); the old file stays as it is;
- Auto becomes Normal, and Manual becomes Manual: hands off now, where it
  used to hold one level;
- the entities' unique ids change from `group_<id>_<key>` to
  `room_<id>_<key>`, and the device's identifier from `group_<id>` to
  `room_<id>`. Their entity ids and history stay;
- a group without an area, or a second one in the same area, keeps running
  as a room without an area, and the panel asks for one.

The panel's `/groups` links go to `/rooms`, and the group card keeps
working on the room's fan.

## Panel

**Rooms** is the first tab, next to Devices.

- **The rooms:** a card per room, with:
  - tiles for temperature, humidity and PM2.5, with their min and max;
  - air quality: Off, Manual, Quiet, Normal, Fast, plus the level and why;
  - humidity: Off, Manual, Auto with the target;
  - its devices, with their power and whether they are online.
- **Suggested from your areas:** areas with a purifier or humidifier and no
  room yet.
- **A room's page:**
  - the controls and tiles;
  - 12 hours of temperature, humidity and PM2.5;
  - its devices;
  - its sensors, with min, max and average, and which of them count now.
- **The editor:**
  1. the area;
  2. the area's devices to pick from, each with the sensors it brings;
  3. sensors: the devices' own, the area's (its assigned temperature and
     humidity sensors picked already), and any other;
  4. air quality: speeds, thresholds and hold, under Advanced;
  5. humidity: the target, when to start, and each humidifier's mist
     range.

A dashboard card, `room-climate-room-card`, shows one room's tiles and both
controls.

## Later

- **Schedules:** a timetable per room, with a setting per time (Off,
  Manual, Quiet, Normal, Fast, and the humidity target).
- **Presence:** for example "someone is in: Quiet, else Fast", from an
  occupancy sensor of the area, or from Magic Areas where it is installed.
- **Temperature control:** heating and A/C, windows.

These only call the room's entities. Until they exist, Home Assistant
automations can do the same with `fan.set_preset_mode` and
`humidifier.set_humidity`.

## PRs, in order

1. This document.
2. Rooms: the model, storage, the move from groups with the same entity
   ids, Quiet/Normal/Fast, the new sensor types, and the websocket
   commands (`room_climate/rooms/*`; `groups/*` stay one release).
3. Humidity: Auto on the room's humidity (levels, start and stop, mist
   ranges, on/off units), and the room's humidifier entity.
4. The panel: the Rooms tab, a room's page, the editor and suggestions.
5. The room card, the list card, the docs, and Room Climate 0.2.0.
