# Other devices: profiles and mapping by hand

Room Climate is not only for Levoit units on the tuct/levoit firmware. Any
purifier or humidifier in Home Assistant can join, in one of two ways:

* **a profile** finds it by itself, for an integration Room Climate knows:
  Levoit on VeSync and Xiaomi so far, and any thermostat or A/C unit;
* **mapping by hand:** you tell Room Climate which of the device's entities
  is its fan, its PM2.5 sensor, its filter and so on.

Either way the device becomes one of Room Climate's devices. The
**Mappings** tab shows which way each one came in (see
[Mappings tab](pages.md#mappings-tab)):

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/mappings.png?v=0.3.1" width="720" alt="The Mappings tab: the profiles with their switches and device counts, the mapped devices with their kind, what mapped them, their roles and status, and the devices not mapped with Map by hand and Leave out">

## What a mapped device gets

* **A page** with the sections its entities fill: power, speeds and modes,
  the readings, the timer, display and child lock, filter, water, night
  light, firmware. Sections for what no role covers can be added on the page
  (*Add a section*).
* **Its card** on the device list and the dashboard cards, with a chip that
  says where it comes from (*VeSync*, *Xiaomi*, *Mapped*).
* **A place in rooms:** a mapped purifier is run at the room's level like
  any other, with its own speeds, and Sleep and Turbo presets when it has
  them. A mapped humidifier joins the room's humidity control.
* **Firmware updates,** when its integration has an update entity: the
  *Update* chip and the page's *Firmware* section (see
  [Firmware](pages.md#firmware)).

What stays with Levoit units on our firmware: the photo of the model, the
settings that configure the tuct/levoit firmware (auto mode internals, sleep
profile, quiet period) and the builds and channels of Levoit ESPHome.

Room Climate adds no entities for a mapped device. Its page and cards call
the integration's own entities, as you would from a dashboard.

## Profiles

A profile is a mapping that ships with Room Climate, for one integration and
the models it knows. It matches entities by what survives a rename (their
translation key, unique id or device class), never by the entity id or the
name you see. Every device of a model it knows is mapped as soon as it shows
up in Home Assistant.

### Levoit on VeSync

For Levoit units in Home Assistant's
[VeSync](https://www.home-assistant.io/integrations/vesync/) integration (the
cloud). Profile `levoit_vesync`.

* **Models:** Core 200S, 300S, 400S, 600S, Vital 100S, 200S, Everest Air,
  Sprout Air, Vital Pet Pro and Eleva 300X (with their photos), LV-PUR131S,
  Vital Pet and Eleva 500X; the humidifiers Classic 300S, LV600S, OasisMist
  450S, Superior 6000S (with their photos), Classic 200S, Dual 200S,
  OasisMist 600S and 1000S, and the Sprout Humidifier.
* **What it maps:** the fan or the humidifier entity, PM2.5, PM1, PM10, TVOC,
  temperature and humidity, filter life and its reset, display, child lock,
  light detection, night light, mist level and warm mist, the water alerts,
  auto off, drying after power off, and the firmware update entity.
* **Not yet:** VeSync's air quality sensor (it reports words, not the 1–4
  level) and its auto mode preference.
* **Firmware:** VeSync's update entity reports a new version but cannot
  install it: the page says to install it in the VeSync app.

**After flashing a unit to ESPHome**, its VeSync record stays in Home
Assistant, unavailable for good. VeSync knows no MAC address, so Room Climate
cannot tell for sure that it is the same unit: the old record keeps its card,
and its page says it may be the old record of the ESPHome unit and links to
its Home Assistant device page, to delete it there.

### Xiaomi

For Xiaomi (Mi, Smartmi) units in Home Assistant's
[Xiaomi Home](https://www.home-assistant.io/integrations/xiaomi_miio/)
(miio) integration. Profile `xiaomi`.

* **Models:** its air purifiers (Air Purifier 2, 2S, 2H, 3, 3C, 3H, 4, 4 Lite,
  4 Pro, Pro, Pro H, MA, SA, V and ZA series), the Air Fresh units, and its
  humidifiers (Smartmi Evaporative Humidifier and 2, the CA1, CB1 and
  Deerma humidifiers). Its pedestal fans are not purifiers and stay out.
* **What it maps:** the fan or the humidifier entity, PM2.5, PM10,
  temperature, humidity, light, filter life (the dust filter on the Air
  Fresh) and its reset, the off timer, display (the LED), child lock and the
  empty tank alert.
* **Not mapped:** the buzzer switch (on means it beeps: the opposite of
  mute), the water tank sensor (on while the tank is in: the opposite of
  *tank out*) and TVOC in µg/m³.

Newer Xiaomi models that are only in the custom
[Xiaomi MIoT](https://github.com/al-one/hass-xiaomi-miot) integration are
mapped by hand.

### Bosch Smart Home

For the rooms of a Bosch Smart Home Controller in Home Assistant's
[Bosch SHC](https://www.home-assistant.io/integrations/bosch_shc/)
integration. Profile `bosch_shc`. Each Bosch room with heating (its *room
climate control*) is a thermostat that controls the whole room, so a Room
Climate room in the same area takes it as its main thermostat. Heating
comes from what the room reports, boost from its preset. The radiator and
room thermostats are left out: nothing says which room they are in.

### Thermostats and A/C units

Every `climate` entity on a device is a thermostat, out of the box: radiator
valves, room thermostats, heating circuits and A/C units of any integration.
Profile `climate`. It runs last, so a device a profile or you mapped as a
purifier or humidifier stays one.

* one thermostat per device, its first `climate` entity; Room Climate's own
  are left out;
* from the same device, by device class: its battery, its humidity and its
  own window detection (a `window` binary sensor);
* **type:** *A/C* when its modes have cool, dry or fan only, or it has fan
  modes; else *heating*;
* a Versatile Thermostat or Better Thermostat entity is known as a wrapper
  of a valve, for rooms to prefer it.

They are listed under *Thermostats* with a page of their own, shown only for
now. *Correct the mapping* on its page sets what the entity doesn't say
(its valve position, its battery, whether it controls the whole room, its
target step); *Don't map this device* leaves one out.

### Turning a profile off, or one device

* **A whole profile:** its switch on the **Mappings** tab, or Room
  Climate's integration options (*Settings → Devices & services → Room
  Climate → Configure*), which list the profiles ticked while they are on.
  Turn one off and its devices leave Room Climate; map them by hand instead
  if you like.
* **One device:** *Don't map this device* on its page. It leaves Room
  Climate and shows under *Not mapped* on the Mappings tab, with *Show it
  again*; it can still be mapped by hand.

### Correcting a profile

When a profile picked the wrong entity for something, or missed one, open
the device's page and *Correct the mapping*. Change the role there and save.
Only what you changed is kept, on top of the profile: when a newer Room
Climate improves the profile, the roles you did not touch follow it. A role
the profile filled can be changed but not emptied; to leave a device
alone, use *Don't map this device*.

## Mapping by hand

For a purifier or humidifier no profile knows, and for a thermostat without
a `climate` entity, such as a heating circuit read through a gateway: a
device with a `number` in °C or °F (a temperature it can be set to) is
offered as a *Thermostat*. It needs its reading and a target (or a climate
entity). Suggested: a temperature sensor as its reading (a room's, not a
flow or outdoor one), a number named *target*, *setpoint* or *set* as its
target, a *heat* or *running* binary sensor as heating, a mode-like sensor
as its mode. Its options are choices: heating or A/C, whether it controls
the whole room, and its target step.

1. **Mappings → Not mapped** (or *Map a device* under the device list). It
   lists the devices that can be mapped: those with a fan, a humidifier or a
   temperature to set that no profile maps. Devices you mapped already are
   in *Mapped devices* above it, *By hand*.
2. **Pick the device.** The editor opens with Room Climate's suggestions.
3. **Purifier or humidifier.** Room Climate guesses it (a humidifier entity,
   or a fan named like mist, makes a humidifier); change it if needed, which
   brings new suggestions.
4. **What it is:** the required role.
   * A purifier needs its fan.
   * A humidifier needs a humidifier entity, or a fan with a target humidity
     number.
   *Save* stays off until it is there.
5. **The other roles,** grouped by the section of the page they fill. Each
   one lists the device's entities that could fill it, the best first, with
   the suggestion marked *(suggested)* and the entity's state next to it, so
   you can tell whether it is the right one. Pick `—` for none. An entity
   fills one role: picking it for another moves it.
6. **Behaviour:** *Top speed is Turbo* (its highest speed is called Turbo)
   and *Timer needs power* (a timer can only be set while it is on), for the
   page to show the device right.
7. **Save.** The device's page opens.

<img src="https://raw.githubusercontent.com/tuct/room-climate-ha/main/images/mapping-editor.png?v=0.3.1" width="720" alt="The mapping editor: the device's kind, its required role, and the other roles grouped by page section, each with the device's entities to pick from, the suggestion marked and each entity's state">

**Suggestions** come from what each entity says about itself: its device
class (pm25, temperature, humidity, update …), its unit (filter life must be
in %) and words in its name (*child lock*, *display*, *filter*, *mist* …).
They are only suggestions: check each one. A *buzzer* switch is never
suggested as *mute*, as it means the opposite.

**Later:** *Edit the mapping* on the device's page opens the editor again.
*Remove* there stops mapping the device; its custom sections stay.

Entities in no role can go on the device's page as custom sections: *Add a
section* at the end of the page.

### Copy for a profile

Mapped a device that others have too? *Copy for a profile* in the editor
copies the mapping as a profile, in the format Room Climate's profiles are
written in, matched by what survives a rename. Paste it into an
[issue](https://github.com/tuct/room-climate-ha/issues) or a pull request, and
the next release can map that model for everyone.

## Roles

Every role a device can have, its domain and which page section uses it, is
in the [contract](contract.md). Roles marked *no* under *Mappable* configure
the tuct/levoit firmware and are not offered for mapping.

[← Back to the README](../README.md)
