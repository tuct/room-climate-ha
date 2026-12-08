# Design: thermostats, A/C, windows and presence

Status: in Room Climate 0.2.0. Builds on [devices](devices.md) (the
contract, profiles and mapping by hand) and [rooms](rooms.md). Ideas and
questions go to the
[discussion](https://github.com/tuct/levoit-esphome-ha/discussions/87).

## Why

A room shows its temperature, but not what the heating or the A/C is
doing about it. Windows and presence are not in a room at all.

- **Heating is already scheduled,** by the boiler, the heat pump or the
  thermostats themselves. Room Climate doesn't need a second schedule; it
  needs to show what the heating does.
- **A/C is usually switched by hand:** power, mode and the target.
- **Adding a thermostat should be as easy as adding a purifier:** the
  common ones work without a step, the rest are mapped in a few clicks.
- **Some heating systems can only be read** from Home Assistant, or only
  give sensors. Showing them has to work anyway.
- **Windows and presence** belong to the room as well. This step adds them
  as sensors to show. What they do (pause the purifiers, Quiet while
  someone is in) comes later.

## Decided

- **A thermostat is a third kind of device,** next to purifier and
  humidifier. It gets the same treatment: the device list, a device page,
  profiles, mapping by hand, and a place in a room. A/C units are
  thermostats too.
- **Every `climate` entity works out of the box.** A generic profile maps
  it with no step by the user. That covers radiator valves, room
  thermostats, heating circuits and A/C units of any integration that has
  a `climate` entity.
- **Profiles add what an entity doesn't say,** per integration:
  - whether it is a room-level thermostat;
  - whether an override is running;
  - the device's extras: boost, eco, valve position, window detection.
- **The first profile is `bosch_shc`,** because we can test it on a real
  system. Others follow one at a time, each with a fixture from a real
  device, as in [Profiles](devices.md#profiles).
- **Mapping by hand** covers systems without a `climate` entity: a target
  and a temperature as sensors or numbers, a heating-on binary sensor.
- **Heating is shown, not set.** Room Climate shows what the heating does
  and never schedules, regulates or overrides it. Setting a target by
  hand is [later](#later).
- **A room has one heating thermostat,** its main one: a room-level
  thermostat where the system has one (a Bosch room climate control, a
  wall thermostat), else one of the room's radiator valves. Its state is
  the room's heating. A heating circuit, which heats several rooms, is not
  a room's main thermostat for now.
- **Doubles are allowed, the wrapper is preferred.** A Versatile or Better
  Thermostat and the radiator valve it wraps are both devices, each with
  its page. Where a room picks one, the wrapper is suggested, since it is
  the one that regulates. The same goes for a Bosch room climate control
  and its valves on Zigbee: the room climate control is suggested.
- **A/C is controlled:** power, mode, and the target in Auto, Cool and
  Heat.
- **A thermostat's reading is a room temperature sensor,** brought along
  like a purifier's PM2.5: picked already, and removable.
- **Windows and presence are new sensor types** in a room, with one binary
  sensor each. Nothing acts on them yet.

## The thermostat kind

### Roles

Added to [the contract](devices.md#the-contract):

| Role | Domain | Required | Meaning |
|---|---|---|---|
| `climate.climate` | `climate` | one of the two ways | mode, action, target, its own reading, presets |
| `sensor.current_temperature` | `sensor` (temperature) | with a target, the other way | the thermostat's own reading |
| `sensor.target_temperature` or `number.target_temperature` | `sensor`, `number` | with a reading, the other way | the target |
| `binary_sensor.heating` | `binary_sensor` | no | on while it heats (calls for heat) |
| `sensor.hvac_action` | `sensor` | no | `heating`, `cooling`, `idle` or `off`, for systems without a `climate` entity |
| `sensor.mode` | `sensor` | no | the system's own mode (schedule, manual, …) |
| `binary_sensor.override` | `binary_sensor` | no | on while a manual target overrides the schedule |
| `sensor.override_until` | `sensor` (timestamp) | no | when the system goes back to its schedule |
| `sensor.valve_position` | `sensor` (%) | no | how far the valve is open; one per device for now, a room-level thermostat's several valves come with its profile |
| `sensor.humidity` | `sensor` (humidity) | no | the thermostat's own humidity reading |
| `sensor.battery` | `sensor` (battery) | no | |

**Required:** `climate.climate`; or `sensor.current_temperature` and a
target role.

Roles, features and options are in [the contract](../contract.md) since PR 3.
The device store takes no thermostat yet: mapping one by hand comes with
PR 8.

### Features

| Feature | Main role | Other roles |
|---|---|---|
| Boost | a `boost` preset, or `switch.boost` | `sensor.boost_remaining` |
| Eco | an `eco` preset, or `switch.eco` | |
| Window detection | `binary_sensor.window_open` (the device's own) | `switch.window_detection` |
| Child lock | `switch.child_lock` | |

Shown on the device page. Boost and Eco stay as the device or its app sets
them.

### Options

Per device, from the profile, and changeable on the device page:

| Option | Values | Means |
|---|---|---|
| `type` | `heating`, `ac` | how a room uses it; `ac` when its `hvac_modes` has `cool`, `dry` or `fan_only`, or it has fan modes; else `heating` |
| `room_level` | yes / no | it stands for a whole room (a Bosch room climate control, a wall thermostat), not one radiator |
| `target_step` | 0.1, 0.5, 1 | the step of the A/C's − and + (default: the entity's own, else 0.5) |

## Profiles

| Profile | Integration | When |
|---|---|---|
| `climate` | any, for a `climate` entity no other profile maps | first: out of the box |
| `bosch_shc` | `bosch_shc` (HA core): room climate control and heating circuit | second: tested on a real system |
| more, one at a time | Zigbee radiator valves (ZHA, Zigbee2MQTT), tado, Homematic IP, Netatmo, Versatile and Better Thermostat | each when a fixture from a real device comes with it |

**`climate` (generic):**
- **Match:** every `climate` entity, except Room Climate's own and those a
  more specific profile maps.
- **Roles:**
  - `climate.climate`;
  - from the same device, by device_class: battery, humidity, a `window`
    binary sensor (as `binary_sensor.window_open`).
- **Options, from the entity:** `type` from its modes; `room_level` no.
- **Wrappers:** an entity of `versatile_thermostat` or `better_thermostat`
  counts as a wrapper, so a room suggests it before a valve.

**`bosch_shc`,** as a real system shows it (a controller with five rooms,
radiator thermostats II, room thermostats II and window contacts):
- **Match:** the room climate controls (model `ROOM_CLIMATE_CONTROL`), one
  device per Bosch room with heating, named as the room, with one `climate`
  entity: modes auto, heat and off, presets none and boost, its
  `hvac_action`, reading and target.
- **Roles:** `climate.climate`. Heating comes from its `hvac_action`, boost
  from its preset. The integration has no *call for heat* or *schedule
  override* entities on that system.
- **Options:** `type` heating (Bosch cooling is floor cooling, not an A/C);
  `room_level` yes.
- **Not mapped:** the radiator and room thermostats. They are devices of
  their own (temperature, valve position `valvetappet`, battery, humidity,
  child lock) without a climate entity or a target, and nothing in Home
  Assistant says which room they belong to, so their valve positions can't
  be the room's roles. No heating circuit on that system.

## Mapping by hand

For a device without a `climate` entity, such as a heating circuit read
through a gateway: pick the device and the kind *Thermostat*, and confirm
the suggested roles. Roles are suggested as in
[mapping by hand](devices.md):

- a temperature sensor as `sensor.current_temperature`;
- a `number` or `sensor` with a temperature unit and "target", "setpoint"
  or "set" in its name as the target;
- a `heat` or `running` binary sensor as `binary_sensor.heating`;
- a mode-like `sensor` as `sensor.mode`.

## What a thermostat gets

- **The device list:** a section *Thermostats* after the humidifiers, a
  card each with its state (heating, cooling, idle or off), its reading
  and target.
- **A device page:**
  - its state, mode and reading on top;
  - the target, and *Override until 18:00* while `binary_sensor.override`
    or `sensor.override_until` says so;
  - its features: boost, eco, window detection, child lock;
  - its valve positions and battery;
  - the history: its reading and target as lines, heating and cooling as a
    band;
  - for an A/C, its [controls](#ac).
- **No dashboard card of its own:** Home Assistant's thermostat card works
  on its `climate` entity, and the room card shows it within the room.

### A/C

On the A/C's device page, and in its room:
- **Power:** `climate.turn_on` and `climate.turn_off`.
- **Mode:** the A/C's own `hvac_modes` (cool, heat, dry, fan, auto,
  heat_cool), with `climate.set_hvac_mode`.
- **Target:** − and + in `auto`, `cool` and `heat`, and as a range in
  `heat_cool` where the A/C has one, with `climate.set_temperature`. In
  `dry` and `fan_only` there is no target to set.
- **Writes may go through a cloud:**
  - the page shows the new value as *sending…* until the entity reports
    it;
  - after 2 minutes without that, it shows *not confirmed* and leaves it;
  - a failed call shows its error;
  - no retries.
- **Fan and swing** stay as the A/C or its remote sets them.

## In a room

- **Heating:** the room's main thermostat (`thermostat`), one device of
  type `heating`:
  - **Suggested:** the area's room-level thermostat; else a wrapper (a
    Versatile or Better Thermostat) in the area; else the area's only
    heating thermostat; else the user picks one of the area's valves.
    Heating circuits are not offered.
  - **Its state is the room's heating:** *heating*, *idle* or *off*, its
    target, and *override* where it shows one.
  - **The other valves in the area** are not part of the room. A
    room-level thermostat often brings their valve positions as its own
    roles.
- **A/C:** none, one or more A/C units (`ac_units`), suggested from the
  area. The room shows each with its power, mode and target, and the
  controls above.
- **The room's state** (`sensor.<room>_heating`): *heating* while the main
  thermostat heats, *cooling* while an A/C cools, else *idle* or *off*.
  Attributes: `target`, `current`, `override`, `override_until`, and each
  A/C's power, mode and target.
- **Temperature:** the main thermostat's reading, and each A/C's, join the
  room's temperature sensors (`auto`, removable), and count in its combined
  temperature like any other. For a `climate` entity that is its
  `current_temperature` attribute, so a room sensor can now be an
  attribute, not only an entity.
- **History:** later (see [Later](#later)). The room's chart is drawn from
  statistics, on axes that start at 0, and its two axes are taken (PM, and
  humidity or CADR).
- **No `climate` entity for the room:** the thermostats have their own,
  and the room shows them.

## Windows and presence

Two new sensor types in a room, next to temperature, humidity and the rest:

| Type | Takes `binary_sensor` with device_class | The room's value |
|---|---|---|
| `window` | `window`, `door`, `opening`, `garage_door` | open while any of them is open |
| `presence` | `occupancy`, `presence`, `motion` | occupied while any is on, and for `presence_hold_min` (0 min by default) after motion stops |

- **Suggested:** the area's sensors of these classes, picked already for a
  new room, and removable like the others. A room made before gets them in
  one click in the editor (*In Living room: … Add them*). A Magic Areas
  presence sensor is an `occupancy` sensor like any other.
- **The hold** starts when the room sees the last presence sensor go off,
  not at a sensor's own last change, so a restart doesn't make every room
  occupied for 10 minutes. 0 turns it off; at most 240.
- **Shown:**
  - on the room's card: a chip for an open window (*Window open · 12 min*)
    and for presence (*Occupied* or *Empty*);
  - on the room's page: a tile each (which window and since when; which
    sensor, or *Held until 12:10*, or *Last seen 12:00*), and each sensor in
    the sensor list.
- **Entities:**
  - `binary_sensor.<room>_window` (device class `window`), with attributes
    `open` (the open sensors) and `since`;
  - `binary_sensor.<room>_presence` (device class `occupancy`), with
    attributes `sensors` (the ones on now), `last_seen` (when the last one
    went off) and `held_until`.
  - These are ready for Home Assistant automations now, and for the room's
    own rules later.
- **Not used yet:** no purifier, humidifier, thermostat or A/C changes
  because of them.

## Saved

- **Devices:** thermostats are devices like the others, in the device
  store, with their kind, roles and options.
- **A room** (see [A room](rooms.md#a-room)) adds:

| | Saved | Notes |
|---|---|---|
| Heating | `thermostat` | one device id of type `heating`, or none |
| A/C | `ac_units` | device ids of type `ac` |
| Presence hold | `presence_hold_min` | 0 by default |

The window and presence sensors, and the thermostats' readings, go into
`sensors` with their types. A sensor from an attribute saves `attribute`
next to its entity id.

## Panel

- **Devices tab:** thermostats get a section of their own, after the
  humidifiers.
- **Rooms tab:**
  - a heating tile on each room card, with the room's state (a flame while
    heating, a snowflake while cooling), the target and the reading;
  - chips for an open window and for presence.
- **A room's page:**
  - its main thermostat, shown;
  - its A/C units, with power, mode and target;
  - the history with the target line and the heating band;
  - the window and presence sensors, and the thermostats' readings, in the
    sensor list.
- **Room editor:**
  - **Devices:** *Heating* (one, the room-level one picked already) and
    *A/C* (the area's picked already), next to purifiers and humidifiers.
  - **Sensors:** *Windows & doors* and *Presence*, with the area's picked
    already, and the hold time.
- **Room card (`room-climate-room-card`):** `heating`, `ac`, `window` and
  `presence` in `show`, and `ac` in `controls`.

## Later

- **The heating in the room's history:** the target as a line, heating and
  cooling as a band. It needs a chart of its own (temperatures don't start
  at 0) and a numeric statistic for the band.
- **Setting the heating's target by hand,** as on the thermostat:
  - set 22 °C, and the system keeps it until its next switching point;
  - where the way back to the schedule is known (`hvac_mode` auto, a
    preset), a duration and *Back to schedule*;
  - read-only systems keep the view without it.
- **Using the sensors:**
  - **Window open:** pause the purifiers and humidifiers, turn the A/C off,
    and set writable thermostats to off or eco where they don't do that
    themselves.
  - **Presence:** Quiet while someone is in, Normal or Fast while the room
    is empty.
- **A heating circuit as the main thermostat of several rooms.**
- **Schedules** for air and humidity (see [Later](rooms.md#later)).

## PRs, in order

Thermostats build on the device PRs in [devices.md](devices.md#prs-in-order):
- the contract (1);
- the device store (3);
- mapped devices in the list (6);
- the profile engine (8);
- mapping by hand (12, 13).

1. This document.
2. **Windows and presence:**
   - the two sensor types and their suggestions;
   - the room's binary sensors;
   - the chips and the editor's sensors step.
   - Needs nothing else, so it can come first.
3. **The thermostat kind in the contract:** roles, features, options.
4. **The `climate` profile:**
   - thermostats in the device list;
   - their device page, shown only.
5. **Thermostats in a room:**
   - the main thermostat and the A/C units, with suggestions;
   - readings as room temperature sensors (attribute sensors);
   - `sensor.<room>_heating`;
   - the tile and the room's page (the history went to [Later](#later)).
6. **A/C controls:** power, mode and the target, with the
   confirmation, on the device page and in the room.
7. **The `bosch_shc` profile,** with a fixture from a real system.
8. **Thermostats in mapping by hand.**
9. The room card's new keys, the docs, and Room Climate 0.2.0.
