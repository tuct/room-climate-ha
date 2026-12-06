<div align="center">

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/custom_components/room_climate/brand/icon@2x.png" width="112" alt="Room Climate icon">

# Room Climate

Purifiers and humidifiers of any brand in Home Assistant as one kind of
device: a device page with everything the unit can do, dashboard cards, and
groups that run a room's devices together. Rooms, windows, heating and A/C
come later.

**Status: 0.1.0, the move.** Levoit units running the
[tuct/levoit](https://github.com/tuct/levoit) ESPHome component are found
by themselves. They get a page each, dashboard cards, a humidifier entity for
the humidifiers, and purifier groups. Other brands come next.

## Where it comes from

The device pages, cards and groups were built in
[Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha), for Levoit units
running the [tuct/levoit](https://github.com/tuct/levoit) ESPHome component.
They move here, so they work for every brand, and Levoit ESPHome keeps what
only it does: putting Levoit units on ESPHome and updating them.

- **0.1.0** is the move itself: the same pages, cards and groups, for the
  same Levoit devices. Existing groups, entities and dashboard cards come
  along with their entity ids and history.
- **0.2.0: rooms.** One per Home Assistant area: its air quality (Manual,
  or Auto in Quiet, Normal or Fast), its humidity (Manual, or Auto with a
  target) and its temperature in one place. Rooms replace the purifier
  groups. See [docs/design/rooms.md](docs/design/rooms.md).
- **After that:**
  - **profiles,** which map known devices without a step by the user: Levoit
    on VeSync first, then Xiaomi;
  - **mapping by hand** for any other purifier or humidifier;
  - **custom sections** on the device page.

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

- **[Sidebar page](#your-devices-at-a-glance):** every purifier and humidifier as a card, with its controls and readings.
- **[A page per device](#a-page-per-device):** all its settings, grouped, and the history of its air quality or humidity.
- **[Dashboard cards](#dashboard-cards):** for purifiers, groups, humidifiers, and a list of them all.
- **[Purifier groups](#purifier-groups):** a room's purifiers run as one, following your air sensors.
- **[Humidifier entities](#humidifiers-as-humidifiers):** target humidity and modes for Home Assistant's own humidifier card, voice assistants and HomeKit.
- **[Firmware updates](#firmware-updates):** an update that is out shows on the device, wherever it comes from.

Everything runs inside Home Assistant and works without a cloud. The
integration uses GitHub only for the device photos.

**Levoit first, every brand next.** Today Room Climate finds Levoit units
running the [tuct/levoit](https://github.com/tuct/levoit) ESPHome firmware by
itself. Levoit units on VeSync, Xiaomi and mapping any other device by hand
come next: see [What's next](#whats-next).

## Features

### Your devices at a glance

**Room Climate** in the sidebar has every purifier and humidifier as a card:
power, mode and speed, PM2.5, AQI and CADR or the humidity and target, an air
quality dot, and the filter and timer left. A line on top counts the devices
running, off and offline, and names the one with the worst air.
[More](docs/pages.md#devices-tab)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/overview.png?v=0.1.0" width="720" alt="The sidebar page: purifiers as cards, each with power, mode and speed, PM2.5, AQI and CADR; below them the humidifiers, each with power, humidity, target, mist level and mode">

### A page per device

Power, mode and speed with PM2.5, AQI and CADR on top, the air quality history
over 12 hours to 30 days in one chart, and all the settings grouped:
automatic, sleep, timer, display, filter, self clean. The humidifiers get one
too: mist level, warm mist, drying, the night light with its colour, timer,
tank and cleaning reminder. [More](docs/pages.md#device-page)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/device-page.png?v=0.1.0" width="720" alt="A purifier's page: power, mode and speed, PM2.5, AQI and CADR, the 24 hour history and the settings">

### Dashboard cards

Four cards for any dashboard and every user, not only admins. They load by
themselves, with no resource to add. In the dashboard editor, *Add card* lists
them as **Purifier**, **Purifier group**, **Humidifier** and **Room Climate
list**. Each follows its size in a sections view: large (12 columns), medium
and small (6), compact (3 columns or 1 row).
[More](docs/pages.md#dashboard-cards)

**Purifier card:** one purifier, with PM2.5, AQI and CADR, the speeds and the modes.

```yaml
type: custom:room-climate-purifier-card
entity: fan.bedroom_purifier_fan   # the purifier's fan
show: [pm25, aqi, cadr, filter, group]   # no key: all
controls: [speed, mode]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-purifier.png?v=0.1.0" width="720" alt="The purifier card in its sizes: large with PM2.5, AQI, CADR, speeds and mode; medium; small with the speeds; compact with the state only">

**Group card:** a group with its level, its combined PM2.5 and AQI, the total CADR and a chip per purifier.

```yaml
type: custom:room-climate-group-card
entity: fan.living_room   # the group's fan
show: [pm25, aqi, cadr, members]
controls: [mode, level]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-group.png?v=0.1.0" width="720" alt="The group card in its sizes: large with the level bars, PM2.5, AQI index, CADR, its purifiers, Auto or Manual and the levels; medium; small with Auto and the levels in one row; compact">

**Humidifier card:** humidity, target with a slider, temperature, tank warnings, the mist levels and the modes.

```yaml
type: custom:room-climate-humidifier-card
entity: humidifier.bedroom   # the humidifier entity
show: [humidity, temperature, mist, water]
controls: [target, mode, mist]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-humidifier.png?v=0.1.0" width="720" alt="The humidifier card in its sizes: large with humidity, target, temperature, mist level, target slider, mist levels and mode; medium with humidity, target slider and mode; small with the target; compact with the state only">

**List card:** a row per group, purifier and humidifier, the purifiers under their group.

```yaml
type: custom:room-climate-list-card
title: Room Climate
items: all            # purifiers / groups / devices / humidifiers /
                      # a list of group ids, fans and humidifiers
nest_members: true    # the purifiers under their group
controls: [mode, speed, power]
```

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/cards-list.png?v=0.1.0" width="720" alt="The list card: a group with its two purifiers under it, then the other purifiers, each with PM2.5, mode, speed or level and power, then the humidifiers with humidity, target, mode, mist level and power">

### Purifier groups

Run two or more purifiers as one, for example everything in a room. Groups
run inside the integration, so they keep working with the page closed and
after a restart.

- **Auto from your air sensors.** PM1, PM2.5, PM10 and the purifiers' AQI
  give a level from 1 (very good) to 4 (poor), and the worst one counts. The
  level goes up at once and comes down one step at a time. A fast rise in
  PM2.5 jumps straight to 4.
- **Each purifier its own range.** Set a lowest and a highest step per
  purifier (Off, Sleep or a speed), and the levels are spread between them.
- **Hands off when you take over.** Change a purifier by hand and the group
  leaves it alone for 30 minutes. With no sensor value, it lets go entirely.
- **Manual** runs one level on every purifier in the group.
- **Off is off.** Turning the group off turns its purifiers off.
- **One fan entity per group**, for dashboards, voice and automations, with
  sensors for the level, the air quality, the combined PM values and the
  total CADR.
- **Rooms with two or more purifiers** are suggested as groups.

[More](docs/groups.md)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/groups.png?v=0.1.0" width="720" alt="Purifier groups: each group with its level, reason, sensors and purifiers">

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/group-page.png?v=0.1.0" width="720" alt="A group's page: power, Auto or Manual and level 1 to 4, tiles for PM2.5, AQI index and CADR, the history with the level as a band, and its purifiers">

### Humidifiers as humidifiers

ESPHome has no humidifier entity. The Levoit humidifiers (Classic 300S,
OasisMist 450S, LV600S, Superior 6000S) get a Home Assistant **humidifier**
entity: on / off, target and current humidity, the modes, and whether it is
humidifying. A new target switches a running unit to the mode that follows it
(Auto or Humidity), as the app does.
[More](docs/entities.md#humidifier)

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/humidifier-page.png?v=0.1.0" width="720" alt="The Classic 300S page: running in Auto to 60 % at mist 3, with humidity, temperature and mist level, the 24 hour humidity history, and the settings for auto, timer, display and night light, water and info">

### Firmware updates

A device with an update out shows an *Update* chip on its card. Room Climate
never installs firmware itself: for the tuct/levoit firmware,
[Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha) builds the update
in your ESPHome Device Builder and installs it over the air, and the chip
opens its *Updates & config*.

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

- **Purifier groups:** Room Climate's first start reads their settings
  (sensors, thresholds, hold time, each purifier's steps). Their entities and
  devices move over, keeping their entity ids, areas and names.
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

| Model | Device page | Cards and groups | Humidifier entity |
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

## What's next

- **Profiles,** which map known devices without a step by the user: Levoit on
  VeSync first, then Xiaomi.
- **Mapping by hand** for any other purifier or humidifier.
- **Custom sections** on the device page, for entities no role covers.
- **Humidifier groups, rooms** as Home Assistant areas, and rules across
  devices: windows, heating, A/C.

The plan is in [docs/design/devices.md](docs/design/devices.md). Ideas and
questions go to the
[discussion](https://github.com/tuct/levoit-esphome-ha/discussions/87).

## Documentation

[![Open your Home Assistant instance and open this repository in the Marketplace](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=tuct&repository=room-climate-ha&category=integration)

Needs Home Assistant 2026.11 or newer. If Levoit ESPHome is installed, it
needs to be 0.14 or newer.

1. **Add the repository.** It is not in the default Marketplace catalog yet.
   Use the button above, or go to **Settings → Marketplace → ⋮ → Custom
   repositories**, enter `https://github.com/tuct/room-climate-ha` and pick
   type *Integration*.
2. **Install** *Room Climate* and restart Home Assistant.
3. **Add the integration** under **Settings → Devices & services**, or here:

   [![Add the Room Climate integration](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=room_climate)

   *Room Climate* shows up in the sidebar.
