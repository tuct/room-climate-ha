# Rooms

A room is one of your Home Assistant areas, with its name and icon. It runs
the purifiers and humidifiers you give it on the room's own sensors. Rooms run
in the integration, so they keep working with the page closed and after a
restart. They replace the purifier groups of 0.1.0.

## Devices and sensors

* **Devices:** the purifiers and humidifiers of the area are offered; you pick
  the ones the room runs. That is every purifier on the device list: ours, the
  ones a profile found (VeSync) and the ones mapped by hand, with their
  sensors. *Add device* lists the area's first, then those of other areas
  (not the ones in another room). A humidifier can also be any `switch` or
  `humidifier` entity, for example a smart plug: it is switched on and off.
* **Sensors:** each device brings its own, the area's temperature and
  humidity sensors are suggested, and you can add any other: PM1, PM2.5,
  PM10, AQI, temperature, humidity, pressure, CO₂ or VOC. *Add sensor* lists
  them by type, with their value, area and the room they are in already; search
  by name, entity, area or device, or pick a type. A VOC index usually has no
  VOC device class (none, or AQI on Sensirion's): it is found by `voc` or
  `tvoc` in its name, unless that says it is a level or an air quality. A
  purifier's TVOC is its VOC. Only sensors with a value count. Several
  sensors of one type are combined into one value: the highest, average,
  median or lowest. CO₂ is shown with its band (very good below 800 ppm,
  good to 999, moderate to 1399, poor to 1999, unhealthy from 2000) and VOC
  with its value only; neither changes the air quality yet.
* **Room AQI:** what rates the room's air. *Room AQI from* (in the editor)
  picks it where the room has both: calculated from its particles
  (*Calculated*) or the AQI index of its sensors; without a value of it, the
  other one. It is the room's air quality, and it shows the same everywhere
  (the room's card and page, its history, the editor and the dashboard
  cards): a word with its dot, never a number. Calculated, the US AQI's
  first four, in the EPA's colours: *Good* (0–50), *Moderate* (51–100),
  *Unhealthy for sensitive groups* (101–150) and *Unhealthy* (151 and up;
  *Very unhealthy* and *Hazardous* count as it). The AQI index, its four:
  *Very good*, *Good*, *Moderate* and *Poor*. The purifiers run on it too.
* **Heating and A/C:** the room's main thermostat and its A/C units, shown
  only. See [Heating](#heating).
* **Windows, doors and presence:** the area's window and presence sensors
  are picked for a new room; a room made before gets them in one click in
  the editor. Its door sensors are offered, to add as a door or a window.
  See [Windows, doors and presence](#windows-doors-and-presence).
* **Suggestions:** areas with a purifier or humidifier that aren't a room yet
  are suggested on the Rooms tab.

## Air quality

Power turns the room's purifiers on and off. *Manual* runs them at the
level you pick for the room, 1 to 4: one level for all of them, each on its
own speed for it, up to its highest (as *Fast*). Without a level picked,
Manual is hands off: each purifier runs as you set it. *Auto* follows the
air, in the profile you pick: *Quiet*, *Normal* or *Fast*. The room keeps
the profile while it is in Manual or off. On the room's card and page, its
controls are the round button and two tracks (refer to
[Controls](pages.md#rooms)):

* **The air quality:** what the air is like, and nothing else, 0 to 3, named
  as the [Room AQI](#devices-and-sensors) is. Each PM type gives one, on the
  room's thresholds or on the US AQI (set in the editor); a purifier's own
  AQI 1–4 (very good to poor) counts as 0–3. The worst type is the room's air
  quality, of the room's AQI source only: the particles (PM2.5 and PM10 on
  the US AQI) or the AQI index. It is the same in every mode, and with the room off.
* **The level:** what the purifiers do about it, 1 to 4: the air quality
  plus one, the same in every profile. It goes up at once
  and down one step per hold time (2 minutes); a fast rise in PM2.5 runs
  level 4.
* **Each purifier its own range:** a lowest step (Off, Sleep or a speed) and
  a highest speed. Level 1 runs at the lowest; level 4 at the profile's top:
  *Fast* the highest, *Normal* one speed below, *Quiet* two below (never
  below Sleep). Levels 2 and 3 are spread evenly between. A Core600S (Sleep
  and 4 speeds, from speed 1) runs:

  | Level | 1 | 2 | 3 | 4 |
  |---|---|---|---|---|
  | Quiet | 1 | 2 | 2 | 2 |
  | Normal | 1 | 2 | 3 | 3 |
  | Fast | 1 | 2 | 3 | 4 |

  and a Core300S (Sleep and 3 speeds):

  | Level | 1 | 2 | 3 | 4 |
  |---|---|---|---|---|
  | Quiet | 1 | 1 | 1 | 1 |
  | Normal | 1 | 2 | 2 | 2 |
  | Fast | 1 | 2 | 3 | 3 |

  The editor's *Speeds* table shows each purifier's step per level. A
  purifier with a Sleep preset can use it as its lowest step in every
  profile, and a Turbo preset counts as its top speed, whatever their case
  (VeSync names them `sleep` and `turbo`).
* **No sensor value:** the room lets go, and each purifier keeps running as it
  is.

## Humidity

Power turns the room's humidifiers on and off. *Manual* runs them at the
level you pick, 1 to 4, each over its own mist
levels as in the editor's *Mist levels*; an on/off humidifier is on at any
level, and the room shows no levels when all of its humidifiers are
on/off ones. Without a level picked, Manual is hands off. *Auto* runs them
on the room's humidity, to the target set with − and +, in their manual mode:

* They start 2 % below the target and turn off at it.
* The further below the target, the higher the level: from 3 %, 6 % and 10 %
  below (set in the editor) levels 2, 3 and 4. Each humidifier spreads the
  levels over its mist range, and the warm mist too where it has one.
* It goes down one level per hold time (2 minutes).

## Windows, doors and presence

A room shows whether a window or a door is open and whether someone is in.
The rules of the schedule use the windows and the presence. Refer to
[Rules](#rules). Automations can use the room's three binary
sensors: *Windows*, *Doors* and *Presence*.

* **Windows:** the room's windows are open while any of them is, or while
  it detects an open window (below). The area's sensors with the device
  class `window` come in by themselves.
* **Doors:** open while any of them is. An area's `door`, `garage_door` or
  `opening` sensor is not added by itself: *Add sensor* offers it, and any
  other contact, with *Window* and *Door*, its own class first. A door to
  the balcony can count as a window.
* **Presence:** binary sensors with the device class `occupancy`, `presence`
  or `motion`. The room is occupied while any of them is on. *Occupied for
  … min after* keeps it occupied after the last one goes off (1 by default,
  0 to 240): a few minutes suit motion sensors, which go off between
  movements.
* **Detect open windows:** two options of the room (in the editor, under
  *Configuration*), off by default, with nothing else to set:
  * **from the temperature:** a quick fall of one of the room's temperature
    sensors (1 °C within 5 minutes) is an open window. It stays open while
    that sensor keeps falling, and closes once it rises again (0.3 °C from
    its lowest) or is stable (not 0.1 °C lower for 5 minutes); a new quick
    fall opens it again.
  * **from CO₂:** the same from one of its CO₂ sensors: 150 ppm within 5
    minutes, closed once 50 ppm above its lowest or not 20 ppm lower for 5
    minutes. Needs a CO₂ sensor.

  Each sensor counts on its own: the one by the window sees the drop, which
  the room's value (an average with sensors further away) can halve. The
  room's *Windows* counts a detected window as one of its windows
  (`detected` or `detected_co2` in `open`), also without a window sensor;
  the editor's *Setup* lists it with the window sensors, and the room's
  page with how far the value fell.
* **Shown:** a chip on the room's card (*Window open · 12 min*, *Door open*,
  *Occupied* or *Empty*), the same chips on the room's page, and each
  sensor in its list; a sensor's name there opens it in Home Assistant.

## Heating

A room shows its heating: its main thermostat and its A/C units (any
`climate` entity, see [Thermostats](mapping.md#thermostats-and-ac-units)).
The room's page sets its A/C units (power, mode and target, see
[the A/C's controls](pages.md#thermostats)) and its main thermostat (its mode
and target, from 17 to 26 °C).

* **Main thermostat:** one heating thermostat. For a new room the area's is
  picked: the one that controls the whole room, else a Versatile or Better
  Thermostat (it regulates a valve), else the area's only one. With several
  valves you pick one; the others are not part of the room.
* **A/C units:** the area's are picked for a new room; any number.
* **Its state:** *Heating* while a thermostat heats, *Cooling* while an A/C
  unit cools, else *Idle*, or *Off* while all of them are off. With the main
  thermostat's reading and target, and *changed by hand* where it says so.
* **Temperature:** their readings join the room's temperature sensors (a
  climate entity's `current_temperature`), and can be removed like any other.
* **Shown and set:** a heating line on the room's card, with the main
  thermostat's mode and target to set (the card's controls go air quality,
  humidity, heating). On its page the
  temperature card shows the state and sets the main thermostat: the round
  button turns it off or on, *Heat* sets its target from 17 to 26 °C in its
  own steps (within its own limits, if they are narrower), and its other
  modes are keys beside it, such as *Auto · its schedule*. Refer to
  [Controls](pages.md#rooms). Its card under *Devices* sets the same,
  with the same controls. A change shows at once, *Sending…* until the
  thermostat reports it.

## By hand

The room leaves a device that you change yourself alone for 30 minutes (set in the
editor). Then the room takes the device back.

A new mode or speed for the room takes the device back immediately:

* **Purifiers:** a new mode, a new level in Manual, or a speed set on the room's fan.
* **Humidifiers:** a new mode, a new mist level or a new target.

The room also turns on a device that you turned off yourself.

## Schedule

Each room has a weekly schedule, Monday to Sunday. The schedule sets the
room's purifiers and humidifiers at fixed times. The schedule is off until
you turn it on.

Each day has one or more slots. The slots cover 00:00 to 24:00 with no gap.
Each slot starts and ends on the hour or the half hour, and lasts 30 minutes
or more. A slot sets each group of the room:

| Group | Off | Manual | Auto |
|-------|-----|--------|------|
| Purifiers | All off | Level 1–4 | Quiet, Normal or Fast |
| Humidifiers | All off | Mist level 1–4 | Target 30–70 % |

A new schedule has three slots on each day:

| Slot | Purifiers | Humidifiers |
|------|-----------|-------------|
| 00:00–06:00 | Auto · Quiet | Auto · 45 % |
| 06:00–19:00 | Auto · Normal | Auto · 45 % |
| 19:00–24:00 | Auto · Quiet | Auto · 45 % |

To turn on the schedule:

1. Open the room's page in the **Room Climate** panel.
2. Find the **Schedule** card above the history.
3. Turn on the **Schedule** switch.

The room applies the current slot immediately. The room's device in Home
Assistant has the same **Schedule** switch.

### The Schedule card on the room page

The **Schedule** card shows what the schedule does now:

| Badge | Meaning |
|-------|---------|
| Following | The room has the settings of the current slot. |
| Set on room | You changed a group of the room. The card shows when the schedule takes over again. |
| Paused | The schedule applies nothing until you resume it. |
| Off | The room keeps its settings. |

The card also shows the next change for each group. It shows the devices
that you changed yourself, which the room leaves alone for some minutes.

Use the buttons on the card:

* **Pause**: pauses the schedule until the next slot with other settings.
* **Resume schedule**: ends a pause or a change on the room. The room applies
  the current slot immediately.
* **End now**: ends the change on one group only.
* **Resume all**: also takes back the devices that you changed yourself.
* **Edit schedule**: opens the Schedule page.

### The Schedule page

The Schedule page has these parts:

* **Status**: the same as the Schedule card on the room page. In a slot with
  rules, the status also shows the window, the presence and the rule that
  each group uses now. For example: *Purifiers: rule 3 · Humidifiers: the
  slot's settings*.
* **A change on the room**: how long a change on the room lasts. Refer to
  [A change on the room](#a-change-on-the-room).
* **Week**: the days that use the default day (**Default on**), a bar for
  the default day and a bar for each day with its own schedule. Slots with
  the same settings have the same colour. A red line shows the time now.
* **The day**: the slots of the selected day, one card for each slot.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/schedule.png?v=0.7.0" width="720" alt="The Schedule page of a bedroom: the status with the window, the presence and the rule in use, how long a change on the room lasts, the week with the default day, and the slot of the default day with a rule for when the room is occupied, then the slot's own settings">

Each day uses the default day, or has its own schedule. A change to the
default day applies to all days that use it. A new schedule has no day with
its own schedule.

The switch at the top of the page turns the schedule on or off. The page
saves each change immediately.

To change the default day or a day with its own schedule:

1. Select the bar of the day in the **Week** card.
2. Push **−** or **+** adjacent to **Start** or **End** to move a slot
   boundary by 30 minutes.
3. Select **Off**, **Manual** or **Auto** for each group of a slot.
4. For **Manual**, select the level 1–4.
5. For **Auto**, select **Quiet**, **Normal** or **Fast** for the
   purifiers, or set the target humidity for the humidifiers.

To add a slot, push **Add a slot**. The page cuts the longest slot of the day
in half. The new slot has the same settings.

To delete a slot, push the delete button on the slot. The slot before it gets
its time. The first slot gives its time to the next slot.

To give a day its own schedule:

1. Select the day in **Default on**.
2. Push **Own schedule for** and the day.

The day starts with the slots of the default day. Then you can change them.

To make a day use the default day again:

1. Select the bar of the day in the **Week** card.
2. Push **Back to default**.

The day loses its own slots. **Reset slots** gives the default day the three
default slots again.

### Rules

A slot can have other settings while a window is open or while the room is
empty. These are the rules of the slot. A slot has a maximum of eight rules.

Each rule has two parts:

* **If**: a value for one or more dimensions. The dimensions are *Window*
  (open or closed) and *Presence* (occupied or empty). A dimension that the
  rule does not name is *Any*.
* **Settings**: for each group, *Not set* or *Set*. *Set* gives the group
  its own settings.

The order of the rules is important. For each group, the schedule uses the
first rule that matches and sets that group. When no rule sets a group, the
group uses the settings of the slot (*Otherwise*). Two rules can match at
the same time.

Example, for the purifiers:

| Rule | If | Purifiers |
|---|---|---|
| 1 | Occupied + window open | Manual 1 |
| 2 | Window open | Off |
| 3 | Occupied | Auto · Fast |
| Otherwise | | Auto · Normal |

| Window | Presence | The purifiers use |
|---|---|---|
| Open | Occupied | Rule 1: Manual 1 |
| Open | Empty | Rule 2: Off |
| Closed | Occupied | Rule 3: Auto · Fast |
| Closed | Empty | Otherwise: Auto · Normal |

Each group has its own result. For example, rule 1 can set only the
purifiers and rule 2 only the humidifiers. When the window is open and the
room is occupied, the purifiers use rule 1 and the humidifiers use rule 2.

The Schedule page shows **Add rule** on each slot when the room has a
window sensor, detects open windows, or has a presence sensor. The doors do
not count.

To add a rule:

1. Push **Add rule** on the slot.
2. For each dimension, select **Any** or a value.
3. For the purifiers, select **Not set** or **Set**.
4. For **Set**, select the settings of the purifiers.
5. Do steps 3 and 4 again for the humidifiers.

A new rule names the window (or the presence, when the room has no window
sensor). Its purifiers start from the settings of the slot. Each dimension
has **Any**, but a rule cannot have **Any** for all dimensions. That is the
same as *Otherwise*. Thus **Any** is not available on the only dimension
that a rule names.

To change the order, push the up arrow or the down arrow on the rule. To
delete a rule, push **Delete** on the rule.

The slot card shows *active now* and the group on each rule that a group
uses now. *Otherwise* shows the groups that use the settings of the slot.
A rule that can never apply to a group shows *Never used*: an earlier rule
always matches first. The week shows ◆ and the number of rules on each
slot that has rules.

The schedule watches the windows and the presence during the slot:

* When the room changes, the schedule applies the settings of the rules
  that match, or the settings of the slot. It sends only the groups that
  change.
* A change on the room wins over the rules. The group stays as you set it
  until the next slot with other settings or rules, or for the set time.
  The window and the presence do not end the change. After the change, the
  schedule applies the rule that matches then.
* A sensor that is unavailable matches no rule that names it. For example,
  a rule for *Occupied* does not match when the presence is not known.
* *Occupied for … min after* also applies. The room changes to *Empty* only
  after that time.

### What the schedule does

* At the start of a slot, the schedule sets the room as the room page does.
  The room then sets its devices.
* The schedule sends nothing when a slot has the same settings as the slot
  before it. This is also true at midnight.
* A new slot takes back each device that you changed yourself.
* Home Assistant uses its own time zone. When the clocks go forward, a slot
  in the hour that the clocks skip starts at the new time.
* A restart does not apply a slot again. A change that you made before the
  restart stays.

### A change on the room

You can change a group of the room yourself while the schedule runs. For
example, use the room page, a card, the room's fan or an automation. The
schedule then leaves that group alone:

* **Until the next slot** (default): until a slot with other settings or
  rules for that group starts. The window and the presence do not end it.
* **For some minutes**: for 15 to 240 minutes (default 60). Then the
  schedule applies the current slot again.

The other group continues to follow the schedule.

### Pause and resume

Use these actions in automations, scripts or wall screens:

* `room_climate.schedule_pause`: pauses the schedule. Give `duration` in
  minutes, or `until_next_slot: true`. Without them, the pause lasts until
  you resume. During a pause, the schedule applies nothing and your changes
  are not overrides.
* `room_climate.schedule_resume`: ends a pause or a change on the room, and
  applies the current slot immediately. Give `group: purifiers` or
  `group: humidifiers` for one group only. Give `devices: true` to also take
  back the devices that you changed yourself. `devices: true` also works
  when the schedule is off.

For `room`, give the entity id of one of the room's entities, for example
`sensor.living_room_schedule`. The room's id and its area's id also work.

```yaml
action: room_climate.schedule_resume
data:
  room: sensor.living_room_schedule
  group: purifiers
```

## The page and the editor

On the *Rooms* tab each room is a card: its Room AQI (the dot and word),
three tiles (temperature, humidity, and PM2.5 or pressure, with min and
max), a block each for air quality, humidity and heating with their control
row, and *Edit*. PM2.5's dot there uses fixed cut-offs, 12,
35 and 55 µg/m³.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/rooms.png?v=0.7.0" width="720" alt="The Rooms tab: a card per room with its Room AQI as a word, three tiles for temperature, humidity and PM2.5, and a row each for the air quality, humidity and heating">

A room's page starts with three cards, each with its value large:

* **Temperature:** with the heating's state and the pressure, where the
  room has them, and the main thermostat's row: power, *Heat* or *Auto*
  (its own schedule), and the target.
* **Humidity:** with the humidifiers' level and their row.
* **Air quality:** the Room AQI's word on its four segments, what rates it (*Room AQI · calculated* or *AQI
  index*), the purifiers' level and their row, and beside them the room's
  PM2.5 if it has a PM2.5 sensor.

Each card ends in one control row, from its left edge.

While a value changes fast, an arrow up or down shows it, and hovering it gives
the change (*Rising fast: +0.8 °C in 15 min*): under the unit for the
temperature (0.5 °C within 15 minutes) and the humidity (5 % within 15
minutes), and before the AQI's word for PM2.5 (a quarter of its value and at
least 5 µg/m³ within 10 minutes; red rising, green falling). It goes once the
change is more than those minutes ago.

Below the three cards is the **Schedule** card. It shows what the schedule
does now, and has the **Schedule** switch and **Edit schedule**. Refer to
[The Schedule card on the room page](#the-schedule-card-on-the-room-page).

Then the history over 12 hours to 30 days in two charts: the air quality (PM,
VOC, CO₂, the purifiers' CADR and the air quality as a strip) and the
temperature and humidity (with the humidifiers' target in Auto). With a main
thermostat, the temperature chart also shows its target as a dashed line and
a strip of what it did: heating, idle or off. Below it, a strip each for the
room's windows, doors and presence: when one was open, when someone was
there (a door open for a minute still shows, as one step of the chart). A
sign beside each strip says which it is. Its scales stay at 15 to
30 °C and 30 to 80 %, wider only for a reading beyond. Each reading switches
on and off in its legend; hovering a chart shows its readings at that time,
with a dot on each line.

Last, folded at first:

* **Devices:** by kind, each as a card as on the Devices tab, with its
  control row. A/C units and the main thermostat have theirs.
* **Sensors:** a tile per type with the room's value, how it is combined and
  the spread (min, average, max), always in the same order: a row for the
  climate (temperature, humidity, pressure), then one for the air quality
  (the Room AQI, PM2.5, PM1, PM10, VOC, CO₂), then windows and presence.
  The Room AQI is the calculated one or the AQI index; the other one is not
  shown. A tile opens the list of its sensors, with which of them count
  right now.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/room-page.png?v=0.7.0" width="720" alt="A room's page: temperature, humidity and the Room AQI with the purifiers' level and each card's row of power, mode and options, the Schedule card, the history in two charts, the room's devices and its sensors as tiles">

*Edit room* opens the editor, with what the room would do right now beside
it on both tabs:

* **Setup:** the name and area, the devices (purifiers, humidifiers,
  thermostats; added from a menu, removed with ×) and the sensors in two
  cards, climate and air quality, each with its own *Add sensor*. Each type
  lists its sensors with their area and value, how they combine and the
  room's value. Windows, doors and presence have their own card; with
  open windows detected, *Temperature drop* or *CO₂ drop* is among the
  windows.
<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/room-editor.png?v=0.7.0" width="720" alt="The room editor's Setup: the area, the devices, the sensors in three cards, with what the room would do right now beside it">

* **Configuration:** the room's AQI source and *Detect open windows*
  (temperature, CO₂), the purifiers' profile settings
  and levels, the humidifiers' levels and warm mist, and the heating. The
  humidity target is set on the room's page, in Auto.

## Entities

Each room is a device in its area, for dashboards, voice and automations:

| Entity | What it shows / does |
|--------|----------------------|
| **The room** (fan) | Air quality: on / off is the control, the presets are Manual, Quiet, Normal and Fast. The speed (4 speeds) is the room's speed: the level after the mode (Fast 1, 2, 3, 4; Normal 1, 2, 3, 3; Quiet 1, 2, 2, 2). The purifiers follow it on their own speeds. Setting a speed runs every purifier at that level for one hold time; in Manual it is Manual's level. `purifiers` lists its purifiers; `offline` and `filter_low` list the purifiers with that problem (empty when all is well). `names`, `modes` (`offline`, `off`, or the purifier's own mode in lower case: `auto`, `manual`, `sleep`), `speeds` (its own speed, 0 while off) and `filters` (its filter life left in %, -1 without a filter sensor) and `held_until` (until when the room leaves a purifier alone after you changed it yourself, a local ISO time, empty while the room sets it) have one entry per purifier, in the order of `purifiers`, for wall screens. They are not kept in the history |
| **The room** (humidifier) | Humidity: on / off is the control, the modes are Manual and Auto, the target is the room's target, the humidity the room's. `humidifiers` lists its humidifiers; `offline`, `no_tank` (the tank is out) and `no_water` (the tank is in and empty) list the humidifiers with that problem, each humidifier in one list at most (empty when all is well). `names`, `modes` (as for the purifiers) and `levels` (its own mist level, 0 while off or without one) and `held_until` (as for the purifiers) have one entry per humidifier, in the order of `humidifiers`. They are not kept in the history |
| **Schedule** (switch) | On: the room follows its weekly schedule. Turned on, the room applies the current slot immediately. Off: the room keeps its settings |
| **Schedule** (sensor) | *off*, *following*, *overridden* (a change on the room holds a group) or *paused*. For each group (`purifiers`, `humidifiers`): its setting now and next as one word (`off`, `manual_2`, `quiet`, `normal`, `fast`, `auto_45`), `..._next_start`, `..._override` and `..._override_until`. Also `slot_end`, `next_start` (the next slot with other settings) and `paused_until`. The settings include the rules of the slot. The times are local ISO text: characters 11–16 are the time (HH:MM) |
| **Mist level** (number) | 0–4: setting 1–4 runs the room's humidifiers in Manual at that level (and turns the humidity control on), 0 leaves Manual hands off. Shows the level they run at, in Auto too, with `manual`. Only with a humidifier |
| **Control** (switch) | Off: the room leaves its purifiers alone |
| **Level** (sensor) | 1–4, the level that the air quality asks for, with the reason; 0 while it lets go. The room's speed is this level after the mode |
| **Air quality** (sensor) | 0–3, the worst sensor type of the room's AQI source, with its word in `quality` (*Good* to *Unhealthy* calculated, *Very good* to *Poor* from the AQI index); also in Manual or with the room off |
| **Active** (binary sensor) | On while the room runs its purifiers |
| **Windows** (binary sensor) | On while any of its window sensors is open, or an open window is detected, with `open` (which ones: `detected` and `detected_co2` for the room's own detection), `since` and `count` (how many window sensors). Only with such a sensor or the detection |
| **Doors** (binary sensor) | On while any of its door sensors is open, with `open`, `since` and `count`. Only with such a sensor |
| **Presence** (binary sensor) | On while someone is in, and for the hold time after, with `sensors` (the ones on), `count` (how many it has), `last_seen` and `held_until`. Only with such a sensor |
| **AQI** (sensor) | The room's US AQI over 10 minutes, the number (the page and cards show the Room AQI's word) |
| **PM1**, **PM2.5**, **PM10**, **AQI index**, **Temperature**, **Humidity**, **Pressure**, **CO₂**, **VOC** (sensors) | The room's combined value of each type it has a sensor of, with `min`, `max`, `avg`, its sensors and their `count`. Added and removed as you change its sensors. **AQI index** is disabled by default: turn it on in its settings when you need it |
| **CADR** (sensor) | The total CADR of its purifiers, m³/h, with its sensors and their `count` |
| **Heating** (sensor) | *heating*, *cooling*, *idle* or *off*, with the main thermostat's `target` (or `target_low` and `target_high`), `current`, `override` and `override_until`, and each of `ac_units` with its mode and target. Only with a thermostat or an A/C unit |

## From groups

Room Climate 0.1.1 turns each purifier group into a room, keeping its
entity ids and history: Auto becomes *Normal*, Manual becomes hands off. A
group without an area, or a second group in the same area, asks for an area
in the editor. Groups that came from Levoit ESPHome came over the same way in
0.1.0.

[← Back to the README](../README.md)
