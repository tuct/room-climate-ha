# Entities

Room Climate adds entities only where Home Assistant lacks one: a
**humidifier** entity per Levoit humidifier, and per
[room](rooms.md#entities) a fan, a humidifier and its sensors. Everything else
the page and the cards show comes from the device's own ESPHome entities,
which Room Climate only calls. Devices of other integrations, found by a
profile or mapped by hand, get no entity either: they have their own fan or
humidifier entity (see [Other devices](mapping.md)).

## Humidifier

ESPHome has no humidifier entity, so a humidifier's ESPHome device shows a
fan, a target humidity number and a humidity sensor. For the Levoit
humidifiers the integration adds a **humidifier** entity (named like the
device) that puts them together, for Home Assistant's humidifier card, voice
assistants and HomeKit. It only calls the ESPHome entities' own services.

| Humidifier | From the ESPHome entity |
|---|---|
| On / off | the fan |
| Target humidity, its range | the target number (*Target Humidity*; *Humidity Target* on the Superior 6000S, *Target Humidity Preset* on the LV600S) |
| Current humidity | *Humidity* |
| Mode, available modes | the fan's presets: Manual / Auto (OasisMist 450S), Manual / Sleep / Auto (Classic 300S, NeoClassic 650S), Manual / Sleep / Humidity (LV600S), the Superior 6000S's presets |
| Action | off, *drying* while *Drying* is on (Superior 6000S), *humidifying* or *idle* from *Humidifying* |

A new target switches a running humidifier to the mode that follows it first,
as the app does: **Auto** on the OasisMist 450S, **Humidity** on the Superior
6000S and the LV600S. The Classic 300S and NeoClassic 650S stay in Auto or
Sleep and go to Auto from Manual. A humidifier that is off only gets the new target, so
moving the slider does not start it; the Classic 300S's component refuses a
target while off, and the number goes back. The NeoClassic 650S's does too;
there the entity says so with an error.

The OasisMist 450S reports an empty tank for about 9 seconds, then switches
itself off and stops reporting it. The humidifier entity keeps it in its
`out_of_water` attribute, also over a restart of Home Assistant, until the tank
is taken out or the unit mists again. The sidebar page and the cards show
*Tank empty* from it.

The entities are found by their names, as on the device page: the names in
the device's Device Builder config when Levoit ESPHome is installed and
has read it, else the names the
[tuct/levoit](https://github.com/tuct/levoit) configs use.

[← Back to the README](../README.md)
