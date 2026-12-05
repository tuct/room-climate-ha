# Room Climate

Purifiers and humidifiers of any brand in Home Assistant as one kind of
device: a device page with everything the unit can do, dashboard cards, and
groups that run a room's devices together. Rooms, windows, heating and A/C
come later.

**Status: just started.** This version only sets up the integration. Nothing
to see yet.

## Where it comes from

The device pages, cards and groups were built in
[Levoit ESPHome](https://github.com/tuct/levoit-esphome-ha), for Levoit units
running the [tuct/levoit](https://github.com/tuct/levoit) ESPHome component.
They move here, so they work for every brand, and Levoit ESPHome keeps what
only it does: putting Levoit units on ESPHome and updating them.

- **0.1.0** is the move itself: the same pages, cards and groups, for the
  same Levoit devices. Existing groups, entities and dashboard cards come
  along with their entity ids and history.
- **After that:**
  - **profiles,** which map known devices without a step by the user: Levoit
    on VeSync first, then Xiaomi;
  - **mapping by hand** for any other purifier or humidifier;
  - **custom sections** on the device page.

The plan is in [docs/design/devices.md](docs/design/devices.md). Ideas and
questions go to the
[discussion](https://github.com/tuct/levoit-esphome-ha/discussions/87).

## Install

Not yet: wait for 0.1.0.
