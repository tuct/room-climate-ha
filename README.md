<div align="center">

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/custom_components/room_climate/brand/icon@2x.png" width="112" alt="Room Climate icon">

# Room Climate

Purifiers and humidifiers of any brand in Home Assistant as one kind of
device, and **rooms** that run them together: clean air and the right
humidity per room, at a glance. Each device has a page with everything it can
do, and there are dashboard cards for rooms and devices. A room shows its
heating, A/C, windows and presence too.

**Status: 0.3.0, rooms as designed: one Room AQI, new pages and cards.** Levoit units running the
[tuct/levoit](https://github.com/tuct/levoit) ESPHome component, Levoit
units on VeSync and Xiaomi units are found by themselves; any other
purifier or humidifier can be mapped by hand. They get a page each,
dashboard cards, and a place in rooms, which run them on the room's
sensors. Thermostats and A/C units (any `climate` entity, Bosch Smart Home
rooms) get a page and a place in a room: the heating is shown, the A/C can
be controlled.

## Where it comes from

The device pages, cards and groups were built in
[Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha), for Levoit units
running the [tuct/levoit](https://github.com/tuct/levoit) ESPHome component.
They move here, so they work for every brand, and Levoit ESPHome keeps what
only it does: putting Levoit units on ESPHome and updating them.

- **0.1.0** is the move itself: the same pages, cards and groups, for the
  same Levoit devices. Existing groups, entities and dashboard cards come
  along with their entity ids and history.
- **0.1.1: rooms.** One per Home Assistant area: its air quality (Manual,
  or Auto in Quiet, Normal or Fast), its humidity (Manual, or Auto with a
  target) and its temperature in one place. Rooms replace the purifier
  groups, keeping their entity ids. See [Rooms](docs/rooms.md).
- **0.2.0: any purifier or humidifier, thermostats and A/C.**
  - Profiles map known devices without a step by you (Levoit on VeSync,
    Xiaomi); any other purifier or humidifier is mapped by hand, from
    suggestions. Every device gets firmware updates on its page, and custom
    sections. See [Other devices](docs/mapping.md).
  - Every thermostat and A/C unit gets a page (any `climate` entity, Bosch
    Smart Home rooms); a room shows what its heating does and controls its
    A/C units (power, mode, target). Windows and presence show on the room.
    See [Rooms](docs/rooms.md#heating).
  - Air quality from 0 (very good) to 4 (hazardous); Quiet, Normal and Fast
    turn it into a level from 1 to 5.
- **0.3.0: rooms as designed.**
  - One Room AQI, calculated from the particles or from the AQI index, shown
    as a word everywhere and what the purifiers run on. Quiet, Normal and
    Fast cap each purifier's top speed.
  - A room's page with temperature, humidity and air quality on top, its
    devices as cards and its sensors as tiles; the editor in two tabs, with
    a sensor picker by type (VOC too).
  - Room cards in three sizes, with a block each for heating, humidifiers
    and purifiers. Open windows detected from a quick drop of the
    temperature. A Mappings tab for profiles and mapped devices.

[![HACS custom repository](https://img.shields.io/badge/HACS-custom-41BDF5)](#installation)
[![Home Assistant 2026.11 or newer](https://img.shields.io/badge/Home%20Assistant-%E2%89%A5%202026.11-18BCF2?logo=homeassistant&logoColor=white)](#requirements)
[![Release](https://img.shields.io/github/v/release/tuct/room-climate-ha?label=release&color=0E8F8A)](https://github.com/tuct/room-climate-ha/releases/latest)
[![License](https://img.shields.io/github/license/tuct/room-climate-ha?color=6B7A83)](./LICENSE)

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/P4P721ETB5)

[Features](#features) · [Coming from Levoit ESPHome](#coming-from-levoit-esphome) · [Installation](#installation) · [Requirements](#requirements) · [Supported devices](#supported-devices) · [Documentation](#documentation)

</div>

Home Assistant gives a purifier a `fan` entity and a humidifier a
`humidifier` entity, and puts everything else (filter, timer, tank, PM
sensors, display) next to them as loose entities. Room Climate puts them back
together:

- **[Rooms](#rooms):** one per Home Assistant area. Its purifiers and humidifiers run on the room's own sensors: Quiet, Normal or Fast for the air, a target for the humidity.
- **[Sidebar page](#your-devices-at-a-glance):** your rooms, and every purifier and humidifier as a card, with its controls and readings.
- **[A page per device](#a-page-per-device):** all its settings, grouped, and the history of its air quality or humidity.
- **[Dashboard cards](#dashboard-cards):** for rooms, purifiers, humidifiers, and a list of them all.
- **[Humidifier entities](#humidifiers-as-humidifiers):** target humidity and modes for Home Assistant's own humidifier card, voice assistants and HomeKit.
- **[Firmware updates](#firmware-updates):** an update that is out shows on the device, wherever it comes from.

Everything runs inside Home Assistant and works without a cloud. The
integration uses GitHub only for the device photos.

**Levoit first, every brand next.** Today Room Climate finds Levoit units
running the [tuct/levoit](https://github.com/tuct/levoit) ESPHome firmware by
itself, Levoit units on Home Assistant's VeSync integration and Xiaomi
purifiers and humidifiers on its Xiaomi Home (miio) integration too. Any other
purifier or humidifier can be mapped by hand.

## Features

### Rooms

A room is one of your Home Assistant areas, with its name and icon. You pick
the purifiers and humidifiers it runs; each brings its own sensors, and you
can add any other: PM1, PM2.5, PM10, temperature, humidity, pressure, CO₂ or
VOC. Rooms run inside the integration, so they keep working with the page
closed and after a restart.

- **One Room AQI:** what rates the room's air is your pick: its AQI
  calculated from the particles (US EPA), or the AQI index of its
  purifiers. The room shows it everywhere as one word with its dot, never a
  number: *Good* to *Very unhealthy*, or *Very good* to *Poor*.
- **Air quality:** the purifiers run on that AQI, a level from 1 (the best
  air) to 5, each over its own speeds. *Quiet*, *Normal* and *Fast* set how
  fast: Fast up to a purifier's highest speed, Normal up to one below, Quiet
  up to two below and from Sleep. A fast rise in PM2.5 runs level 5.
- **Heating and A/C:** the room's main thermostat (a Bosch room, a
  Versatile or Better Thermostat, a valve) and its A/C units. The room
  shows whether it heats or cools, the reading and the target; the A/C
  units can be turned on and off, and their mode and target set. The
  heating is shown only for now.
- **Windows and presence:** an open window and whether someone is in, from
  the area's sensors, and an open window from a quick drop of the room's
  temperature (an option, with its own sensor). Shown only for now.
- **Humidity:** *Auto* runs the humidifiers on the room's humidity. They
  start 2 % below the target and turn off at it; the further below, the
  higher the mist. A humidifier on a smart plug is switched on and off.
- **Manual is hands off:** each device runs as you set it. **Off is off:** it
  turns the room's purifiers or humidifiers off.
- **Hands off when you take over.** Change a device by hand and the room
  leaves it alone for 30 minutes.
- **The room's values:** temperature, humidity and PM2.5 with their min and
  max, and the room's US AQI.
- **One device per room,** with a fan for the air, a humidifier for the
  humidity and a sensor per value, for dashboards, voice and automations.
- **Areas with a purifier or humidifier** are suggested as rooms.

[More](docs/rooms.md)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/room-page.png?v=0.2.0" width="720" alt="A room's page: temperature, humidity and the Room AQI with the purifiers' level and modes, the history in two charts, the room's devices and its sensors as tiles">

### Your devices at a glance

**Room Climate** in the sidebar opens on your **rooms**: a card per room with
its Room AQI, its temperature, humidity and PM2.5 as tiles, the two modes and
its heating.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/rooms.png?v=0.2.0" width="720" alt="The Rooms tab: a card per room with its Room AQI as a word, three tiles for temperature, humidity and PM2.5, the air quality and humidity modes, and the heating">

The **Devices** tab has every purifier and humidifier as a card:
power, mode and speed, PM2.5, AQI and CADR or the humidity and target, an air
quality dot, and the filter and timer left. A line on top counts the devices
running, off and offline, and names the one with the worst air.
[More](docs/pages.md#devices-tab)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/overview.png?v=0.2.0" width="720" alt="The sidebar page: purifiers as cards, each with power, mode and speed, PM2.5, AQI and CADR; below them the humidifiers, each with power, humidity, target, mist level and mode">

### A page per device

Power, mode and speed with PM2.5, AQI and CADR on top, the air quality history
over 12 hours to 30 days in one chart, and all the settings grouped:
automatic, sleep, timer, display, filter, self clean. The humidifiers get one
too: mist level, warm mist, drying, the night light with its colour, timer,
tank and cleaning reminder. [More](docs/pages.md#device-page)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/device-page.png?v=0.2.0" width="720" alt="A purifier's page: power, mode and speed, PM2.5, AQI and CADR, the 24 hour history and the settings">

### Dashboard cards

Five cards for any dashboard and every user, not only admins. They load by
themselves, with no resource to add. In the dashboard editor, *Add card* lists
them as **Room**, **Purifier**, **Room air quality**, **Humidifier** and
**Room Climate list**. Each follows its size in a sections view: large (12 columns), medium
and small (6), compact (3 columns or 1 row).
[More](docs/pages.md#dashboard-cards)

**Room card:** a room's Room AQI, its temperature, humidity and PM2.5 as
tiles, an open window and presence, then a block each for its heating and
A/C units, its humidifiers (with the target in Auto) and its purifiers: each
with its level and what it does ("Quiet · level 2", "Auto · at target").
At 6 columns a medium card (air, humidity, or both), at 1 row a one-line
tile.

```yaml
type: custom:room-climate-room-card
area: living_room   # the room's area
show: [temperature, humidity, pm25, aqi, heating, window, presence]   # no key: all
controls: [air_quality, humidity, ac]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-room.png?v=0.2.0" width="720" alt="The room card: large with the Room AQI, three tiles and the humidifier and purifier blocks; medium with air only, humidity only and both; small in one row with the values, the AQI and the modes">

**Purifier card:** one purifier, with PM2.5, AQI and CADR, the speeds and the modes.

```yaml
type: custom:room-climate-purifier-card
entity: fan.bedroom_purifier_fan   # the purifier's fan
show: [pm25, aqi, cadr, filter, group]   # no key: all
controls: [speed, mode]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-purifier.png?v=0.2.0" width="720" alt="The purifier card in its sizes: large with PM2.5, AQI, CADR, speeds and mode; medium; small with the speeds; compact with the state only">

**Room air quality card:** a room's purifiers, with its level, its combined PM2.5 and Room AQI, the total CADR and a chip per purifier.

```yaml
type: custom:room-climate-group-card
entity: fan.living_room   # the room's fan
show: [pm25, aqi, cadr, members]
controls: [mode, level]
```

**Humidifier card:** humidity, target with a slider, temperature, tank warnings, the mist levels and the modes.

```yaml
type: custom:room-climate-humidifier-card
entity: humidifier.bedroom   # the humidifier entity
show: [humidity, temperature, mist, water]
controls: [target, mode, mist]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-humidifier.png?v=0.2.0" width="720" alt="The humidifier card in its sizes: large with humidity, target, temperature, mist level, target slider, mist levels and mode; medium with humidity, target slider and mode; small with the target; compact with the state only">

**List card:** a row per room, purifier and humidifier, the purifiers under their room.

```yaml
type: custom:room-climate-list-card
title: Room Climate
items: all            # purifiers / rooms / devices / humidifiers /
                      # a list of room ids, fans and humidifiers
nest_members: true    # the purifiers under their room
controls: [mode, speed, power]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-list.png?v=0.2.0" width="720" alt="The list card: a room with its purifier under it, then the other purifiers, each with PM2.5, mode, speed or level and power, then the humidifiers with humidity, target, mode, mist level and power">

### Humidifiers as humidifiers

ESPHome has no humidifier entity. The Levoit humidifiers (Classic 300S,
OasisMist 450S, LV600S, Superior 6000S) get a Home Assistant **humidifier**
entity: on / off, target and current humidity, the modes, and whether it is
humidifying. A new target switches a running unit to the mode that follows it
(Auto or Humidity), as the app does.
[More](docs/entities.md#humidifier)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/humidifier-page.png?v=0.2.0" width="720" alt="The Classic 300S page: running in Auto to 60 % at mist 3, with humidity, temperature and mist level, the 24 hour humidity history, and the settings for auto, timer, display and night light, water and info">

### Firmware updates

A device with an update out shows an *Update* chip on its card, and its page a
*Firmware* section with the versions, the release notes and *Install*. Room
Climate never installs firmware itself: *Install* calls the device's update
entity. For the tuct/levoit firmware,
[Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha) builds the update
in your ESPHome Device Builder and installs it over the air, and the chip
opens its *Updates & config*. VeSync's update entity only reports: the page
says to install the update in the VeSync app.

## Coming from Levoit ESPHome

The sidebar page, the device pages, the dashboard cards, the purifier groups
and the humidifier entities were built in
[Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha). They live here
now, so they can work for every brand. Levoit ESPHome keeps what only it does:
putting Levoit units on ESPHome with *Add device*, and keeping their firmware
up to date.

**Update Levoit ESPHome to 0.14 or later first.** Older versions run the
purifier groups and humidifiers themselves, and Room Climate won't start next
to them: its setup stops and a repair issue says to update.

From 0.14, Levoit ESPHome hands over as soon as Room Climate is set up, and
takes over again if Room Climate is deleted or disabled:

- **Purifier groups become rooms.** Room Climate's first start reads their
  settings (sensors, thresholds, hold time, each purifier's steps). Their
  entities and devices move over, keeping their entity ids, areas and names.
  Auto becomes *Normal*, Manual becomes hands off. A group without an area,
  or a second group in the same area, asks for an area in the editor.
- **Humidifier entities** move with their entity ids. They get a Room
  Climate device in the same area, under the same name.
- **History, automations and dashboards** keep working, the
  `custom:levoit-purifier-card`, `custom:levoit-group-card`,
  `custom:levoit-humidifier-card` and `custom:levoit-list-card` cards
  included: they are the same cards under their old names. New cards get the
  `room-climate-` names.
- **Levoit ESPHome keeps the rest:** *Add device*, the Device Builder and
  firmware updates. Its device for each unit stays, with the firmware
  entities, and its sidebar page keeps *Updates & config*.

## Installation

[![Open your Home Assistant instance and open this repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=tuct&repository=room-climate-ha&category=integration)

1. **Using Levoit ESPHome?** Update it to 0.14 or later first.
2. **Add the repository.** It is not in the default Marketplace catalog yet.
   Use the button above, or go to **Settings → Marketplace → ⋮ → Custom
   repositories**, enter `https://github.com/tuct/room-climate-ha` and pick
   type *Integration* (needs a one-time GitHub sign-in).
3. **Install** *Room Climate* and restart Home Assistant.
4. **Add the integration** under **Settings → Devices & services**, or here:

   [![Add the Room Climate integration](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=room_climate)

*Room Climate* shows up in the sidebar for admins. The dashboard cards are
there for every user.

## Requirements

* Home Assistant 2026.11 or newer
* With [Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha) installed:
  0.14 or later (see [Coming from Levoit ESPHome](#coming-from-levoit-esphome))
* Today: Levoit units running the [tuct/levoit](https://github.com/tuct/levoit)
  ESPHome component, set up in Home Assistant's ESPHome integration. Room
  Climate finds them by their `model` text sensor (`type: model`, tuct/levoit
  after 1.7.0) or by the entities the tuct/levoit configs name
* For firmware updates: [Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha)
  and the ESPHome Device Builder add-on

## Supported devices

| Model | Device page | Cards and rooms | Humidifier entity |
|---|---|---|---|
| Levoit Core 200S / 300S / 400S / 600S | ✓ | ✓ | |
| Levoit Vital 100S / 200S | ✓ | ✓ | |
| Levoit Vital Pet Pro | ✓ | ✓ | |
| Levoit Everest Air | ✓ | ✓ | |
| Levoit Eleva 300X | ✓ | ✓ | |
| Levoit Classic 300S | ✓ | humidifier and list card | ✓ |
| Levoit OasisMist 450S | ✓ | humidifier and list card | ✓ |
| Levoit LV600S | ✓ | humidifier and list card | ✓ |
| Levoit Superior 6000S | ✓ | humidifier and list card | ✓ |
| Levoit Sprout | not yet: links to Home Assistant's device page | ✓ | |
| Philips 600 / 900 series | not yet | not yet | |

All of them running the [tuct/levoit](https://github.com/tuct/levoit)
firmware. How to get a unit onto it:
[Levoit ESPHome's *Add device*](https://github.com/tuct/levoit-esphome-ha#add-a-new-purifier).

**Levoit on VeSync.** Levoit purifiers and humidifiers in Home Assistant's
[VeSync](https://www.home-assistant.io/integrations/vesync/) integration
(the cloud) are found by themselves too, by the `levoit_vesync` profile:
the models above, plus the LV-PUR131S, Vital Pet, Eleva 500X, Classic 200S,
Dual 200S, OasisMist 600S and 1000S and the Sprout Humidifier. Their page
shows what VeSync offers: power, speeds and modes, PM, filter, display,
child lock, night light, and for humidifiers the target, the mist level,
warm mist, the water alerts and drying. They join cards and rooms like the
others.

**Xiaomi.** Xiaomi (Mi, Smartmi) purifiers, Air Fresh units and humidifiers
in Home Assistant's [Xiaomi Home](https://www.home-assistant.io/integrations/xiaomi_miio/)
(miio) integration are found by the `xiaomi` profile: power, speeds and
modes, PM2.5 and PM10, temperature, filter life, display, child lock and the
timer, and for humidifiers the target, humidity and the water alert. Newer
models that are only in the custom Xiaomi MIoT integration can be mapped by
hand.

**Any other device** with a fan or humidifier entity: the **Mappings** tab
maps it by hand, from suggestions you confirm.

The Mappings tab lists the profiles with their devices: turn one off there
(or in the integration's options). A single device can be left out on its
page (*Don't map this device*), and a role a profile got wrong corrected
there too (*Correct the mapping*).

## What's next

- **More profiles,** one integration at a time: your mapping's *Copy for a
  profile* is a good start for one.
- **Rooms:** schedules (a setting per time of day), then rules on the
  sensors: pause the room on an open window, Quiet while someone is in;
  setting the heating's target from the room.

The plan is in [docs/design/devices.md](docs/design/devices.md). Ideas and
questions go to the
[discussion](https://github.com/tuct/levoit-esphome-ha/discussions/87).

## Documentation

- [Rooms](docs/rooms.md): modes, levels, sensors, the editor and the entities
- [Sidebar page and dashboard cards](docs/pages.md)
- [Other devices](docs/mapping.md): profiles (VeSync, Xiaomi) and mapping by hand
- [Entities](docs/entities.md): the humidifier entity
- [Contract](docs/contract.md): every role a device can have
- [Development](docs/development.md)
- Design: [devices](docs/design/devices.md), [rooms](docs/design/rooms.md)
