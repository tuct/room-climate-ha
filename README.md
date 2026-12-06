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

The plan is in [docs/design/devices.md](docs/design/devices.md). Ideas and
questions go to the
[discussion](https://github.com/tuct/levoit-esphome-ha/discussions/87).

## Sidebar page

**Room Climate** in the sidebar (admins only) has two tabs:

- **Devices:** every purifier and humidifier as a card, with its photo, power,
  mode and speed, PM2.5 or humidity, and the filter left. A card opens the
  device's page: power, mode and speed on top, the history over 12 hours to
  30 days, and all its settings grouped.
- **Purifier groups:** the groups, each with its level and the reason for it, its sensors and
  its purifiers; a page and an editor per group.

Firmware updates and *Add device* stay in
[Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha). When a unit has
an update, its card links there.

## Dashboard cards

Four cards for any dashboard and every user, not only admins. They load by
themselves, with no resource to add. In the dashboard editor, *Add card*
lists them as **Purifier**, **Purifier group**, **Humidifier** and
**Room Climate list**.

```yaml
type: custom:room-climate-purifier-card
entity: fan.bedroom_purifier_fan   # the purifier's fan
show: [pm25, aqi, cadr, filter, group]   # no key: all
controls: [speed, mode]
```

```yaml
type: custom:room-climate-group-card
entity: fan.living_room   # the group's fan
show: [pm25, aqi, cadr, members]
controls: [mode, level]
```

```yaml
type: custom:room-climate-humidifier-card
entity: humidifier.bedroom   # the humidifier entity
show: [humidity, temperature, mist, water]
controls: [target, mode, mist]
```

```yaml
type: custom:room-climate-list-card
title: Room Climate
items: all            # purifiers / groups / devices / humidifiers /
                      # a list of group ids, fans and humidifiers
nest_members: true    # the purifiers under their group
controls: [mode, speed, power]
```

Each card follows its size in a sections view: large (12 columns), medium and
small (6), compact (3 columns or 1 row).

**Dashboards from Levoit ESPHome keep working.** The old names
`custom:levoit-purifier-card`, `custom:levoit-group-card`,
`custom:levoit-humidifier-card` and `custom:levoit-list-card` are the same
cards under another name. Nothing needs to change, but new cards get the
`room-climate-` names.

## Coming from Levoit ESPHome

Update Levoit ESPHome to **0.14 or later** first. Older versions run the
purifier groups and humidifiers themselves, and Room Climate won't start next
to them: the setup stops and a repair issue says to update.

From 0.14, Levoit ESPHome hands over as soon as Room Climate is set up:

- **Purifier groups:** their settings, entities and devices move to Room
  Climate, keeping their entity ids, areas and names.
- **Humidifier entities** move with their entity ids. They get a Room
  Climate device in the same area, under the same name.
- **History, automations and dashboards** keep working, the old
  `levoit-*-card` cards included.
- **Levoit ESPHome keeps the rest:** *Add device*, the Device Builder and
  firmware updates.

## Install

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
