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
- **0.5.0: four levels, and Manual at a level.**
  - The calculated Room AQI in the US AQI's first four categories, in the
    EPA's colours: *Very unhealthy* and *Hazardous* count as *Unhealthy*.
    The air quality is 0 to 3, the room's level 1 to 4; a room's fourth
    threshold (hazardous) is dropped.
  - Level 1 runs each purifier's lowest, level 4 the profile's top: Fast
    the highest, Normal one speed below, Quiet two below but not below
    Sleep (it no longer starts at Sleep).
  - Manual runs the room's purifiers (*Speed*) or humidifiers (*Mist*) at a
    level picked for the room, on the Rooms tab and the room's page; without
    one it is hands off as before.
- **0.6.0: one control row everywhere.**
  - Every room, device and thermostat is set the same way, on the pages and
    the cards: power, then the mode, then its options (see
    [Controls](pages.md#controls)). A room is *Manual* with a level or
    *Auto* with Quiet, Normal or Fast; a device has its own modes with its
    speeds, its auto preference or a note; a thermostat *Heat* or *Auto*
    with its target.
  - Nothing greys out while off: picking a mode, level, profile or target
    turns it on. The status lines the row already says are gone.
  - The Devices tab's cards have the row at the bottom and *Update* at the
    top right; a device page has it under its status, in place of the big
    power button and the mode and speed rows.
  - The room card, the purifier card and the list card use the row, and set
    a room's levels, profile and target from any user's dashboard. A room
    remembers its Auto profile while in Manual or off.
- **0.6.1:** the mode dropdowns on the sidebar page open in full: the cards
  cut their menus off. Near the bottom of the window a menu opens upwards.
- **0.6.2:** Levoit ESPHome's purifier groups come through its
  `purifier_groups` service (Levoit ESPHome 0.15.0), instead of Room Climate
  reading Levoit ESPHome's storage. With an older Levoit ESPHome the first
  start waits: its groups become rooms once it is updated.
- **0.6.3:** each room with a humidifier gets a *Mist level* number:
  setting it to 1–4 runs the room's humidifiers in Manual at that level, 0
  leaves Manual hands off. It shows the level they run at, also in Auto. For
  wall screens and automations, which have no other way to set it.
- **0.6.4:** the speed of a room's fan is the room's speed: the level after
  the mode (Quiet at level 4 runs at speed 2). The purifiers follow this
  speed on their own speeds. The **Level** sensor stays the level that the
  air quality asks for. The **AQI index** sensor is disabled by default; a
  room that has it keeps it until you disable it.
- **0.6.5:** a new mode or speed for a room takes back the devices that
  were changed by hand at once, and turns on the ones turned off by hand.
  The room's fan and humidifier list their devices (`purifiers`,
  `humidifiers`) and the ones with a problem: `offline`, and `filter_low`
  for the purifiers. For the humidifiers, `no_tank` lists the ones with the
  tank out and `no_water` the ones with the tank in and empty. A humidifier
  with its tank out and no water is in `no_tank` only.
- **0.6.6:** the room's fan and humidifier tell what each of their devices
  does, for wall screens that cannot read the devices' own entities:
  `names`, `modes`, `speeds` and `filters` (filter life left) for the
  purifiers, `names`, `modes` and `levels` (mist) for the humidifiers, one
  entry per device. They are not kept in the history. The room's sensors
  and its windows, doors and presence tell how many sensors they have
  (`count`).
- **0.7.0: schedules.** Each room has a weekly schedule that sets its
  purifiers and humidifiers per time slot, off until you turn on its
  **Schedule** switch. A slot start takes back the devices changed by hand.
  A change on the room holds its group until the next slot with other
  settings, or for some minutes. The **Schedule** sensor shows what the
  schedule does, for each group, with its overrides; the actions
  `room_climate.schedule_pause` and `room_climate.schedule_resume` pause it
  and end overrides. The room's fan and humidifier tell until when each
  device changed by hand is left alone (`held_until`). In the panel, the
  room page has a **Schedule** card with its switch, pause and resume. The
  **Schedule** page shows the week as coloured bars and edits each day's
  slots and sets how long a change on the room lasts. Each day uses the
  default day or has its own schedule. A slot can have up to eight rules,
  in order: other settings while a window is open or the room is empty. For each group, the first rule that
  matches and sets it wins, else the slot's settings. The schedule follows
  the windows and the presence during the slot; a change on the room wins
  over the rules until it ends.
  See [Rooms](rooms.md#schedule). The panel's controls take the
  Tessera style, on the room cards and pages, the device cards and pages and
  the thermostats: a round button for power, a mode track and a level track,
  with the level that runs in another mode lit softly. The room cards show
  air quality first, and so does the room page after the temperature. The
  dashboard cards take the same tracks: the room card has a block each for
  *Heating / AC*, *Humidity* and *Air quality*, and the list card has the
  device icon as its round button. The humidifier card has − and + for its
  target, not a slider. See [Controls](pages.md#controls).
- **0.7.1: the Home Assistant design guidelines.** The panel follows the
  [design guidelines](https://contributors.home-assistant.io/design/) of
  Home Assistant:
  - A dialog asks before you delete a room or a section, stop mapping or
    showing a device, reset a filter or install firmware. The dialog asks
    the question, says what happens and puts the focus on **Cancel**.
  - All controls show a focus ring when you use the keyboard.
  - With reduced motion set on your device, nothing moves.
  - *Loading…* shows only when loading takes more than half a second.
  - An empty page says what is missing and what to do next.
  - The text uses American English, and the page is at most 1280 px wide.
  - The panel and the cards use the sizes, spacing, corners and colors of
    Home Assistant. Your theme changes them.
  - Warning, error and success text has more contrast and meets WCAG AA in
    light and dark themes.
- **0.8.0: the sleep mode of the Vital 200S, and the NeoClassic 650S.** This
  release includes 0.7.1, which has no release of its own. Both need firmware
  1.12.0 of [tuct/levoit](https://github.com/tuct/levoit). The device page of
  the Vital 200S has the sleep settings of the VeSync app:
  - The stages are *Quick clean*, *White noise*, *Sleep* and *Daytime*, in
    this order. White noise is the sound of the fan.
  - The fan speed can be *Minimum*.
  - You set each time in hours and minutes.
  - Older firmware keeps its fan level controls.

  The Levoit NeoClassic 650S humidifier gets a humidifier entity, a device page
  and the cards, and a room can control it. Its page has the Auto preference,
  the night light with its scenes, and the cleaning progress.
- **0.8.1:** a fan without a name (`name: None` in the ESPHome config) is the
  main fan of its device. Before, the humidifier entity of such a device was
  not available.

Moving from Levoit ESPHome: see
[Coming from Levoit ESPHome](../README.md#coming-from-levoit-esphome).
