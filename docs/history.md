# Where it comes from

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
  groups, keeping their entity ids. See [Rooms](rooms.md).
- **0.2.0: any purifier or humidifier, thermostats and A/C.**
  - Profiles map known devices without a step by you (Levoit on VeSync,
    Xiaomi); any other purifier or humidifier is mapped by hand, from
    suggestions. Every device gets firmware updates on its page, and custom
    sections. See [Other devices](mapping.md).
  - Every thermostat and A/C unit gets a page (any `climate` entity, Bosch
    Smart Home rooms); a room shows what its heating does and controls its
    A/C units (power, mode, target). Windows and presence show on the room.
    See [Rooms](rooms.md#heating).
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
  - The main thermostat's mode and target set from the room (17 to 26 °C),
    and arrows on the room's values when they change fast.
- **0.3.1:** the release of all of 0.3 (0.3.0 got none), with the heating
  in the room's temperature chart, the AQI from green to red, and *Add
  sensor* and *Add device* closing on a click beside their button.
- **0.3.2:** the thermostat on the medium, small and list cards; the README
  opens with a room's page, and explains profiles and mappings.
- **0.4.0: windows, doors and presence.** Windows and doors apart, each a
  binary sensor of the room; only the area's window sensors come in by
  themselves, and any contact can be added as a window or a door. Open
  windows detected from a quick drop of the temperature or of the CO₂, each
  an option, on each sensor alone (the room's average missed them). The
  *Window detected* sensor is gone: the detection counts among the room's
  *Windows*. A sensor's name in the room's lists opens it in Home Assistant.
- **0.4.1:** the room's windows, doors and presence as strips under the
  temperature chart, beside its heating: when a window was open, and the
  temperature fell.

Moving from Levoit ESPHome: see
[Coming from Levoit ESPHome](../README.md#coming-from-levoit-esphome).
