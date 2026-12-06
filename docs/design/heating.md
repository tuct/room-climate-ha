# Design: thermostats, windows and presence

Status: draft for Room Climate 0.3.0. Builds on [devices](devices.md) (the
contract, profiles and mapping by hand) and [rooms](rooms.md). Ideas and
questions go to the
[discussion](https://github.com/tuct/levoit-esphome-ha/discussions/87).

## Why

A room shows its temperature, but not what the heating or the A/C is
doing about it. Windows and presence are not in a room at all.

- **Heating is already scheduled,** by the boiler, the heat pump or the
  thermostats themselves. Room Climate doesn't need a second schedule.
- **What's missing is the view:** is it heating, to what, and why is the
  room cold?
- **And a manual override,** as on the thermostat: set 22 °C, and the system
  keeps it for a while, then goes back to its schedule.
- **Adding a thermostat should be as easy as adding a purifier:** the
  common ones work without a step, the rest are mapped in a few clicks.
- **Some heating systems can only be read** from Home Assistant, or only
  give sensors. A room has to be useful with those too.
- **Windows and presence** belong to the room as well. This step adds them
  as sensors to show. What they do (pause the purifiers, Quiet while
  someone is in) comes later.

## Decided

- **A thermostat is a third kind of device,** next to purifier and
  humidifier. It gets the same treatment: the device list, a device page,
  profiles, mapping by hand, and a place in a room.
- **Every `climate` entity works out of the box.** A generic profile maps
  it with no step by the user. That covers radiator valves, room
  thermostats, heating circuits and A/C units of any integration that has
  a `climate` entity.
- **Profiles add what an entity doesn't say,** per integration:
  - whether an override is running;
  - the way back to the schedule;
  - the device's extras: boost, eco, valve position, window detection.
- **The first profile is `bosch_shc`,** because we can test it on a real
  system. Others follow one at a time, each with a fixture from a real
  device, as in [Profiles](devices.md#profiles).
- **Mapping by hand** covers systems without a `climate` entity: a target
  and a temperature as sensors or numbers, a heating-on binary sensor.
- **Room Climate never schedules or regulates temperature.** It shows what
  the heating and the A/C do, and sets a target only when a person asks.
- **Reading always works, writing only where possible.** The override is
  offered only when something takes the target. Otherwise the same view
  shows, marked *read only*.
- **The override is one action: set the target.** How long it holds is up
  to the system, as on its own thermostat. Where Room Climate knows the way
  back to the schedule, it also offers a duration and *Back to schedule*.
- **A/C is a thermostat too,** with cooling shown like heating.
- **Windows and presence are new sensor types** in a room, with one binary
  sensor each. Nothing acts on them yet.

## The thermostat kind

### Roles

Added to [the contract](devices.md#the-contract):

| Role | Domain | Required | Meaning |
|---|---|---|---|
| `climate.climate` | `climate` | one of the two ways | mode, action, target, its own reading, presets |
| `sensor.current_temperature` | `sensor` (temperature) | with a target, the other way | the thermostat's own reading |
| `sensor.target_temperature` or `number.target_temperature` | `sensor`, `number` | with a reading, the other way | the target; a `number` makes it writable |
| `binary_sensor.heating` | `binary_sensor` | no | on while it heats (calls for heat) |
| `sensor.hvac_action` | `sensor` | no | `heating`, `cooling`, `idle` or `off`, for systems without a `climate` entity |
| `select.mode` or `sensor.mode` | `select`, `sensor` | no | the system's own modes (schedule, manual, …); a `select` makes it writable |
| `binary_sensor.override` | `binary_sensor` | no | on while a manual target overrides the schedule |
| `sensor.override_until` | `sensor` (timestamp) | no | when the system goes back to its schedule |
| `sensor.valve_position` | `sensor` (%) | no | how far the valve is open |
| `sensor.humidity` | `sensor` (humidity) | no | the thermostat's own humidity reading |
| `sensor.battery` | `sensor` (battery) | no | |

**Required:** `climate.climate`; or `sensor.current_temperature` and a
target role.

### Features

| Feature | Main role | Other roles |
|---|---|---|
| Boost | a `boost` preset, or `switch.boost` | `sensor.boost_remaining` |
| Eco | an `eco` preset, or `switch.eco` | |
| Window detection | `binary_sensor.window_open` (the device's own) | `switch.window_detection` |
| Child lock | `switch.child_lock` | |

### Options

Per device, from the profile, and changeable on the device page:

| Option | Values | Means |
|---|---|---|
| `back_to_schedule` | `auto_mode`, `preset:<name>`, `select:<option>`, `none` | how to end an override: `hvac_mode` auto, a preset, an option of `select.mode`, or no known way |
| `override_keeps_mode` | yes / no | a new target keeps the thermostat in its schedule mode, and the system ends the override itself |
| `target_step` | 0.1, 0.5, 1 | the step of − and + (default: the entity's own, else 0.5) |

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
- **Options, from the entity:**
  - `back_to_schedule`: `auto_mode` when its `hvac_modes` has both `auto`
    and `heat` or `cool`, else `none`;
  - `override_keeps_mode`: no, as that is unknown.

**`bosch_shc`,** as the core integration documents it, to be confirmed
against a fixture from a real system:
- **Match:** the room climate control and the heating circuit. A room
  climate control is one Bosch room, which matches a Home Assistant area.
- **Roles:**
  - `climate.climate`;
  - *Call for heat* as `binary_sensor.heating`;
  - *Schedule override active* as `binary_sensor.override`;
  - the valve position of each of its radiator thermostats;
  - Boost and Eco from its presets.
- **Options:**
  - `back_to_schedule`: `auto_mode`, since Auto follows the schedule in the
    Bosch app;
  - `override_keeps_mode`: to be checked on the fixture: does a target set
    in Auto stay in Auto until the next switching point?
- **Not used:** Heat, Off and Cool are left to the user and the Bosch app.

## Mapping by hand

For a device without a `climate` entity, such as a heating circuit read
through a gateway: pick the device and the kind *Thermostat*, and confirm
the suggested roles. Roles are suggested as in
[mapping by hand](devices.md):

- a temperature sensor as `sensor.current_temperature`;
- a `number` or `sensor` with a temperature unit and "target", "setpoint"
  or "set" in its name as the target;
- a `heat` or `running` binary sensor as `binary_sensor.heating`;
- a `select` with schedule-like options as `select.mode`.

Without a `number` or `climate` for the target, the device is read only.

## What a thermostat gets

- **The device list:** a card with its state (heating, cooling, idle or
  off), its reading and target, and *read only* where it applies.
- **A device page:**
  - its state, mode and reading on top;
  - the override (see below);
  - its features: boost, eco, window detection, child lock;
  - its valve position and battery;
  - the history: its reading and target as lines, heating and cooling as a
    band.
- **No dashboard card of its own:** Home Assistant's thermostat card works
  on its `climate` entity, and the room card shows it within the room.
- **Rooms:** an area's thermostats are suggested for its room, like its
  purifiers and humidifiers.

## The override

- **Set:**
  - On the device page, or the room's page or card: − and + around the
    target, then *Set*.
  - It calls `climate.set_temperature`, or `number.set_value` for a mapped
    target, without a mode.
  - In a room, it goes to every writable thermostat. With a range
    (`heat_cool`), it moves both ends by the same amount.
- **How long:**
  - **By default, the system decides.** Most scheduled thermostats keep a
    manual target until their next switching point. The page shows
    *Set to 22 °C*, *Override* while `binary_sensor.override` is on, and
    *until 18:00* where `sensor.override_until` says so.
  - **For 1 h, 3 h or until midnight,** offered only where
    `back_to_schedule` is known. When the time is up, Room Climate takes
    that way back, unless someone changed the target since.
- ***Back to schedule*** shows wherever `back_to_schedule` is known.
- **Nothing else is changed:** no mode (except for the way back), and no
  presets. A/C power and fan stay as they are.
- **Writes may go through a cloud:**
  - the page shows *Setting 22 °C…* until the entity reports it;
  - after 2 minutes without that, it shows *not confirmed* and leaves it;
  - a failed call shows its error;
  - no retries.
- **Read only:** the target shows without − and +, and the device page
  says why (no target role, or the entity doesn't take a target).

## In a room

- **The room is *heating*** while any of its thermostats heats, *cooling*
  while any cools, else *idle* or *off*.
- **The room's temperature stays its own,** from its temperature sensors.
  The thermostats' readings show next to it: a valve on the radiator often
  reads warmer than the room.
- **History:** the room's chart gets the target as a line, and heating and
  cooling as a band, like the air level's.
- **`sensor.<room>_heating`:** `heating`, `cooling`, `idle` or `off`, with
  attributes `target`, `current`, `override`, `override_until`,
  `read_only` and each thermostat's state.
- **No `climate` entity for the room:** each thermostat has its own, and
  the room only shows them and sets their target.

## Windows and presence

Two new sensor types in a room, next to temperature, humidity and the rest:

| Type | Takes `binary_sensor` with device_class | The room's value |
|---|---|---|
| `window` | `window`, `door`, `opening`, `garage_door` | open while any of them is open |
| `presence` | `occupancy`, `presence`, `motion` | occupied while any is on, and for `presence_hold_min` (10 min) after motion stops |

- **Suggested:** the area's sensors of these classes, picked already
  (`auto`), and removable like the others. A Magic Areas presence sensor is
  an `occupancy` sensor like any other.
- **Shown:**
  - on the room's card and page: *Window open · 12 min* (which window, and
    since when), *Occupied* or *Empty*;
  - in the room list: a chip each.
- **Entities:**
  - `binary_sensor.<room>_window` (device class `window`), with attributes
    `open` (the open sensors) and `since`;
  - `binary_sensor.<room>_presence` (device class `occupancy`), with
    attributes `sensors` and `last_seen`.
  - These are ready for Home Assistant automations now, and for the room's
    own rules later.
- **Not used yet:** no purifier, humidifier or thermostat changes because
  of them.

## Saved

- **Devices:** thermostats are devices like the others, in the device
  store, with their kind, roles and options.
- **A room** (see [A room](rooms.md#a-room)) adds:

| | Saved | Notes |
|---|---|---|
| Thermostats | `thermostats` | device ids of kind thermostat |
| Override | `override` | the running one: target, set at, until, by whom; kept over a restart |
| Presence hold | `presence_hold_min` | 10 by default |

The window and presence sensors go into `sensors`, with their types.

## Panel

- **Devices tab:** thermostats get a section of their own, after the
  humidifiers.
- **Rooms tab:**
  - a heating tile on each room card, with the room's state (a flame while
    heating, a snowflake while cooling), the target and the reading;
  - chips for an open window and for presence.
- **A room's page:**
  - its thermostats, with the override for all of them;
  - the history with the target line and the heating band;
  - the window and presence sensors in the sensor list.
- **Room editor:**
  - **Devices:** the area's thermostats to pick from, with the others.
  - **Sensors:** *Windows & doors* and *Presence*, with the area's picked
    already, and the hold time.
- **Room card (`room-climate-room-card`):** `heating`, `window` and
  `presence` in `show`, and `override` in `controls`.

## Later: using the sensors

All of it builds on the two binary sensors and on the thermostats above:
- **Window open:**
  - pause the purifiers and humidifiers;
  - set writable thermostats to off or eco, and back when it's closed,
    where the thermostat doesn't do that itself.
- **Presence:**
  - Quiet while someone is in, Normal or Fast while the room is empty;
  - an override that ends when the room is empty.
- **Schedules** for air and humidity (see [Later](rooms.md#later)).

## Open questions

1. **Doubles:**
   - a Versatile or Better Thermostat wraps a radiator valve, and both are
     `climate` entities. Should the generic profile skip the wrapped one?
   - the same for a Bosch room climate control and its valves on Zigbee.
2. **Room temperature:** should a thermostat's reading count as one of
   the room's temperature sensors (removable), or stay apart?
3. **A/C:** is setting the target enough, or does the override need power
   and mode too (an A/C is rarely scheduled)?
4. **Durations:** are 1 h, 3 h and until midnight the right choices?
5. **Heating circuits:** a circuit heats several rooms. Can it be in more
   than one room, shown but not overridden from there?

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
   - suggestions;
   - `sensor.<room>_heating`;
   - the tile, the room's page and the history.
6. **The override:** set, confirmation, the way back with its durations,
   and *read only*.
7. **The `bosch_shc` profile,** with a fixture from a real system.
8. **Thermostats in mapping by hand.**
9. The room card's new keys, the docs, and Room Climate 0.3.0.
