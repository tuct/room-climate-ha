# Rooms

A room is one of your Home Assistant areas, with its name and icon. It runs
the purifiers and humidifiers you give it on the room's own sensors. Rooms run
in the integration, so they keep working with the page closed and after a
restart. They replace the purifier groups of 0.1.0.

## Devices and sensors

* **Devices:** the purifiers and humidifiers of the area are offered; you pick
  the ones the room runs. That is every purifier on the device list: ours, the
  ones a profile found (VeSync) and the ones mapped by hand, with their
  sensors. A humidifier can also be any `switch` or `humidifier` entity, for
  example a smart plug: it is switched on and off.
* **Sensors:** each device brings its own, the area's temperature and
  humidity sensors are suggested, and you can add any other: PM1, PM2.5,
  PM10, AQI, temperature, humidity, pressure, CO₂ or VOC. Only sensors with a
  value count. Several sensors of one type are combined into one value: the
  highest, average, median or lowest.
* **Windows and presence:** the area's window, door and presence sensors are
  picked for a new room; a room made before gets them in one click in the
  editor. See [Windows and presence](#windows-and-presence).
* **Suggestions:** areas with a purifier or humidifier that aren't a room yet
  are suggested on the Rooms tab.

## Air quality

*Off* turns the room's purifiers off. *Manual* is hands off: each purifier runs
as you set it. *Quiet*, *Normal* and *Fast* follow the air:

* **The level:** 1 (very good) to 4 (poor). Each PM type gives a level, on the
  room's thresholds or on the US AQI (set in the editor); the purifiers' AQI
  1–4 counts as it is. The worst type sets the room's level. It goes up at
  once and down one step per hold time (2 minutes); a fast rise in PM2.5 jumps
  straight to level 4.
* **The profile:** Quiet runs one level lower (at least 1, a fast rise up to
  3), Fast one higher (at most 4), Normal as it is.
* **Each purifier its own range:** a lowest and a highest step (Off, Sleep or
  a speed). Level 1 runs at the lowest, level 4 at the highest, levels 2 and 3
  in between. A purifier with a Sleep preset can use it as its lowest step,
  and a Turbo preset counts as its top speed, whatever their case (VeSync
  names them `sleep` and `turbo`).
* **No sensor value:** the room lets go, and each purifier keeps running as it
  is.

## Humidity

*Off* turns the room's humidifiers off. *Manual* is hands off. *Auto* runs them
on the room's humidity, in their manual mode:

* They start 2 % below the target and turn off at it.
* The further below the target, the higher the level: from 3 %, 6 % and 10 %
  below (set in the editor) levels 2, 3 and 4. Each humidifier spreads the
  levels over its mist range, and the warm mist too where it has one.
* It goes down one level per hold time (2 minutes).

## Windows and presence

A room shows whether a window is open and whether someone is in. Nothing in
the room acts on them yet, but automations can use the room's two binary
sensors.

* **Windows & doors:** binary sensors with the device class `window`, `door`,
  `opening` or `garage_door`. The room's window is open while any of them is.
* **Presence:** binary sensors with the device class `occupancy`, `presence`
  or `motion`. The room is occupied while any of them is on, and for 10
  minutes after the last one goes off (set in the editor, 0 to 240), since
  motion sensors go off between movements.
* **Shown:** a chip on the room's card (*Window open · 12 min*, *Occupied* or
  *Empty*), a tile each on the room's page, and each sensor in its list.

## By hand

A device you change yourself is left alone for 30 minutes (set in the
editor), then the room takes it back.

## The page and the editor

A room's page has both modes, its AQI, a tile per value with its min and max,
the history over 12 hours to 30 days, its devices and its sensors with which
of them count right now. *Edit room* opens the editor: the area, the devices,
the sensors and how they combine, the air quality and humidity settings, and
what the room would do right now.

## Entities

Each room is a device in its area, for dashboards, voice and automations:

| Entity | What it shows / does |
|--------|----------------------|
| **The room** (fan) | Air quality: on / off is the control, the presets are Manual, Quiet, Normal and Fast, the speed shows the level. Setting a speed runs every purifier at that level for one hold time |
| **The room** (humidifier) | Humidity: on / off is the control, the modes are Manual and Auto, the target is the room's target, the humidity the room's |
| **Control** (switch) | Off: the room leaves its purifiers alone |
| **Level** (sensor) | 1–4, the level the room runs at, with the reason; 0 while it lets go |
| **Air quality** (sensor) | 1–4, the worst sensor type; also in Manual or with the room off |
| **Active** (binary sensor) | On while the room runs its purifiers |
| **Window** (binary sensor) | On while any of its window and door sensors is open, with `open` (which ones) and `since`. Only with such a sensor |
| **Presence** (binary sensor) | On while someone is in, and for the hold time after, with `sensors` (the ones on), `last_seen` and `held_until`. Only with such a sensor |
| **AQI** (sensor) | The room's US AQI over 10 minutes |
| **PM1**, **PM2.5**, **PM10**, **AQI index**, **Temperature**, **Humidity**, **Pressure**, **CO₂**, **VOC** (sensors) | The room's combined value of each type it has a sensor of, with `min`, `max`, `avg` and its sensors. Added and removed as you change its sensors |
| **CADR** (sensor) | The total CADR of its purifiers, m³/h |

## From groups

Room Climate 0.2.0 turns each purifier group into a room, keeping its
entity ids and history: Auto becomes *Normal*, Manual becomes hands off. A
group without an area, or a second group in the same area, asks for an area
in the editor. Groups that came from Levoit ESPHome came over the same way in
0.1.0.

[← Back to the README](../README.md)
