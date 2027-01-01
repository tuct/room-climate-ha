# Design: our purifier and humidifier, and mapping any device onto them

Status: built, in Room Climate 0.2.0. Discussed in
[#87](https://github.com/tuct/levoit-esphome-ha/discussions/87), written in
[levoit-esphome-ha#122](https://github.com/tuct/levoit-esphome-ha/pull/122).

## Why

Discussion #87 is about room climate: groups, rooms, windows, heating, A/C.
All of it needs one thing first: a clear idea of what "a purifier" and "a
humidifier" are in this integration, and a way for any device, not only a
Levoit running ESPHome, to become one.

- **Home Assistant's entities are thin.** A purifier is a `fan` entity
  (power, speed, preset modes). A humidifier is a `humidifier` entity
  (power, target, current humidity, mode, action).
- **A real purifier has more:** filter life, a timer, the display, child
  lock, PM sensors, CADR. A real humidifier has tank empty or removed, mist
  level, warm mist, temperature. In HA these are loose entities on a device.
- **This integration already builds the richer object for Levoit devices,**
  automatically: one purifier or humidifier with a device page, cards,
  history and groups.
- **Goal:** adding any other purifier or humidifier (another brand, a Levoit
  on VeSync) should be as easy as possible, by mapping its fan, sensors,
  switches and so on onto that same object. Groups and rooms then work on
  Levoit and mapped devices alike.

Decided so far:
- **Where it lives:** in a new integration of its own, **Room Climate**
  ([tuct/room-climate-ha](https://github.com/tuct/room-climate-ha)), which
  also works without our firmware. This integration keeps getting Levoit
  units onto ESPHome and updating them. See [Where it lives](#where-it-lives).
- **Profiles map known devices automatically.** We ship them with the
  integration: today's Levoit ESPHome matching becomes the first, Levoit
  purifiers and humidifiers on VeSync come next, then Xiaomi and others. A
  device a profile knows shows up mapped, with no step by the user.
- **Mapping by hand** covers every other device: the user picks an HA device
  and a kind. Roles are suggested from domain and device_class, and the user
  confirms or corrects each one.
- **What a mapped device gets:** the same device page, dashboard cards,
  history and group membership as a Levoit device.
- **Updates show for every device that has one:** Room Climate shows an
  available firmware update on the device page and in the mappings list,
  for Levoit and other brands alike. Its status and its install action are
  mappable like any other feature. Installing stays with whoever provides
  the update: Levoit ESPHome builds and installs ours. See
  [Updates](#updates).
- **Role keys:** today's keys stay (`fan.fan`, `sensor.pm25`,
  `text_sensor.timer_duration_remaining`, …), so nothing has to migrate.
- **Features:** what only some models have (Self clean, Drying, Warm mist,
  the cleaning reminder, …) becomes a named feature in the contract: a
  group of roles with a section on the device page. A mapped device gets a
  feature by mapping its entities to the feature's roles.
- **Custom sections:** an entity that no role covers still gets a place on
  the device page, in a section the user names and fills. Levoit devices
  can have them too.

## How it works today

- **The object is already a role map.**
  - `controls.py` `DEFAULT_NAMES` has about 80 role keys; `match_controls`
    turns them into `{role: entity_id}` per device by entity name (the
    Device Builder config names, otherwise the defaults plus
    `MODEL_NAMES`). That is a profile in all but name, for one integration
    (ESPHome) and our models.
  - `websocket.py` `_device_dict` sends `controls`, `model` and `supported`
    to the panel.
- **The panel renders its sections from that map.** Only about 11 places
  branch on the model (Eleva AQI index, Everest Turbo, timer quirks).
  Purifier vs humidifier is decided by `isHumidifier(model)`, so a mapped
  device needs an explicit `kind`.
- **Groups read the same map.** `groups.py` `levoit_fans()` builds group
  members from each device's `fan.fan`, PM sensors and CADR. A mapped
  purifier in the device list becomes a group member with no extra
  third-party code. The editor's "Other fans: Coming later" row is answered
  by mapping.
- **The device record is ESPHome-bound.** `coordinator.py` `LevoitDevice`
  has mac, ESPHome device id, components, firmware and channel. Mapped
  devices need their own record type, shown in the same device list.
- **The humidifier entity is synthesized** (`humidifier.py`) from the map
  for the four Levoit humidifiers. A mapped humidifier usually has its own
  HA `humidifier` entity, which needs a role of its own (new key, for
  example `humidifier.humidifier`).
- **Special features are already sections that follow the map.** A section
  shows when its roles are matched, whatever the model: `_selfCleanSection`
  returns nothing without `switch.self_clean`, and `_section` drops a
  section with no rows. What is model-bound is the text (Self clean's "12
  minutes" is the Vital Pet Pro's) and a few branches that are no role at
  all: the top speed named Turbo (Eleva 300X, Everest Air) and a timer that
  can be set only while the unit is on (OasisMist 450S, Classic 300S, Vital
  Pet Pro).
- **The row helpers are generic by domain.** `_toggle`, `_choices`,
  `_stepper`, `_slider` and `_readout` draw a switch, select, number or
  sensor; they take a role key, not an entity id.

## The gap

| Purifier | HA `fan` covers it |
|---|---|
| Power, speed, preset modes | yes |
| Air quality: PM1, PM2.5, PM10, AQI level and index, TVOC | no |
| Filter: life %, low, lifetime, reset, CADR | no |
| Timer: set, remaining | no |
| Display, child lock, night light, light detect, mute | no |
| Auto, sleep and quiet settings | no (model-specific) |
| Cover open, error | no |

| Humidifier | HA `humidifier` covers it |
|---|---|
| Power, target, current humidity, mode, action | yes |
| Mist level and speeds (through the fan) | no |
| Warm mist | no |
| Tank empty, tank removed, drying | no |
| Temperature | no |
| Timer, display, night light, cleaning reminder | no |

The problems:
1. **The object is implicit.** It exists only as role keys the panel reads.
   Nothing says which roles a purifier must have, which are optional, or
   what each role means.
2. **Only Levoit devices running ESPHome can become one.**
3. **A device cannot be mapped by hand.**
4. **Groups, rooms and automations (#87) need one contract** for every
   device.
5. **Special features have no name.** Self clean or Drying exist only as
   loose role keys of the Levoit model that has them, and what a device can
   do beyond every role (a UV lamp, an ionizer, another brand's auto clean)
   has no place on the page at all.

## The contract

One table per kind, generated from `DEFAULT_NAMES`. In code:
`custom_components/room_climate/contract.py`; the tables:
[docs/contract.md](../contract.md).
- **Columns:** role key, HA domain, required or optional, meaning (unit,
  which states count as on, accepted units such as timer in h, min or s,
  filter in %), and the page section that uses it.
- **Required:**
  - purifier: `fan.fan`;
  - humidifier: `humidifier.humidifier`, or `fan.humidifier` with
    `number.humidity_target`.
- **Levoit-only roles** (auto-mode internals, quiet period, MCU versions)
  are marked as not offered for mapping.

## Features

A feature is a named group of optional roles with its own section on the
device page.
- **Main role:** each feature has one. The mapping offers the other roles
  once it is set, and the section shows when it is mapped. The other roles
  add rows.
- **Text:** a hint written for one model (Self clean's 12 minutes at speed 1)
  stays with that model. A mapped device gets the plain row.
- **Levoit-only features** configure Levoit firmware and are not offered for
  mapping.

| Feature | Kind | Main role | Other roles | Levoit models today | Mappable |
|---|---|---|---|---|---|
| Self clean | purifier | `switch.self_clean` | `sensor.self_clean_remaining`, `binary_sensor.self_clean_paused` | Vital Pet Pro | yes |
| Vent angle | purifier | `number.vent_angle` | | Everest Air | yes |
| Automatic | purifier | `select.auto_mode` | room size numbers, `switch.adaptive_start`, `switch.dynamic_manual` | most Levoit purifiers | no |
| Sleep profile and quick clean | purifier | `select.sleep_preference` | sleep, quick clean and daytime numbers and switches | Vital 200S | no |
| Quiet period | purifier | `switch.quiet_period` | trigger, start, end, `binary_sensor.quiet_active`, `switch.dynamic_sleep` | Eleva 300X | no |
| Warm mist | humidifier | `number.warm_level` | | OasisMist 450S, LV600S | yes |
| Drying | humidifier | `binary_sensor.dry_active` | `select.dry_level`, `switch.auto_dry_power_off`, `switch.auto_dry_water_empty` | Superior 6000S | yes |
| Night light (a `light`: on, brightness, colour as it supports them) | humidifier | `light.nightlight` | | OasisMist 450S, NeoClassic 650S | yes |
| Cleaning reminder | humidifier | `switch.cleaning_reminder` | `number.cleaning_interval`, `binary_sensor.cleaning_due`, `button.cleaning_done` | OasisMist 450S | yes |
| Firmware update (see [Updates](#updates)) | both | `update.firmware`, or `binary_sensor.update_available` | `sensor.firmware_version`, `sensor.firmware_latest`, `button.firmware_install` | all, through Levoit ESPHome's update entity | yes |

The rest of the page (display and panel, timer, filter, water, info) stays
role by role, as today.

**Model behaviour as options.** The branches that are no role become
options on the device record, which a mapping can set:
- `top_speed_turbo`: the highest speed is named Turbo (Eleva 300X, Everest
  Air).
- `timer_needs_power`: a timer can be set only while the unit is on
  (OasisMist 450S, Classic 300S, NeoClassic 650S, Vital Pet Pro).

For Levoit devices they come from the model, as today.

## Custom sections

For what no role and no feature covers: an ionizer or UV lamp switch,
another brand's auto clean, a sensor someone added to their own ESPHome
config.
- **What:** sections on the device page, each with a title and rows. A row
  is an entity, a label (default: its name) and an optional hint. An auto
  clean with a time left is one section, *Auto clean*, with two rows.
- **Where:** after the feature sections, before Info.
- **Which devices:** mapped devices and Levoit devices alike, stored per HA
  device id. Rows take the device's own entities.
- **Rows by domain,** with the helpers the page already has:
  - `switch`: a toggle;
  - `number`: a slider, or a stepper when the range has few steps;
  - `select`: choices;
  - `button`: a button;
  - `sensor` and `binary_sensor`: a readout with its unit;
  - anything else: the state, opening Home Assistant's more-info dialog.
- **Not on cards and not in groups** at first.
- **Promotion:** when the contract later gets a role or feature for a
  custom row's entity, the page offers to move it there.

## Profiles

A profile is an automatic mapping that we write, test and ship with the
integration, for one integration and the models it knows. A device that a
profile matches becomes a mapped device without the user doing anything.

**What a profile holds:**
- **Match:** the integration (the device's config entry domain),
  manufacturer and model. Model strings map to our model id where we have
  one, so a VeSync `LUH-O451S-WEU` is an `OASISMIST450S` with its photo and
  name.
- **Kind:** purifier or humidifier, per model.
- **Roles:** for each role, which entity fills it, chosen by what survives a
  rename: domain, translation key or unique id suffix, device_class. Never
  the entity id or the name the user sees.
- **Conversions,** where a value differs from the contract: filter in days
  to %, timer in seconds, an AQI scale.
- **Options** (`top_speed_turbo`, `timer_needs_power`, …). These come from
  the profile, not the model id: the same model can behave differently on
  VeSync's firmware than on ours.
- **Features** follow from the roles it fills. Levoit-only features stay
  with ESPHome.

**Planned profiles:**

| Profile | Integration | Devices | When |
|---|---|---|---|
| `levoit_esphome` | `esphome`, our models | every model we support | first: today's matching, moved over unchanged |
| `levoit_vesync` | `vesync` (HA core) | Levoit purifiers and humidifiers on the VeSync cloud | next |
| `xiaomi` | `xiaomi_miio` (HA core) | Xiaomi purifiers and humidifiers | after VeSync |

More come the same way, one integration at a time.

**A VeSync humidifier, as Home Assistant has it** (a Classic 300S and an
OasisMist 450S before they were flashed):

| VeSync entity | Role |
|---|---|
| `humidifier.<name>` | `humidifier.humidifier` |
| `number.<name>_mist_level` | `number.mist_level` (new: VeSync's mist level is a number, not the fan's speed) |
| `sensor.<name>_humidity` | `sensor.humidity` |
| `binary_sensor.<name>_low_water` | `binary_sensor.water_tank_empty` |
| `binary_sensor.<name>_water_tank_lifted` | `binary_sensor.tank_removed` |
| `switch.<name>_display` | `switch.display` |
| `switch.<name>_auto_off` | `switch.auto_off` |
| `select.<name>_night_light_level` | `select.nightlight` |

So a profile can need roles our ESPHome devices do not: they join the
contract like any other role.

**Applying profiles:**
- **When:** at start and on every device registry change. A new VeSync
  purifier shows up in the device list on its own.
- **Order:** our ESPHome profile first, then the other profiles, then
  mapping by hand. A device is mapped once.
- **Corrections:** the user can still change a role, add a feature's role or
  custom sections. They are stored as overrides on top of the profile, so a
  newer profile version updates the roles nobody changed.
- **Turning off:** per device ("don't map this one", on its page) and per
  profile, in Room Climate's integration options (the entry option
  `disabled_profiles`). Profiles are on by default.
- **In code:** a profile is data, a `ProfileSpec` in `profiles/rules.py`:
  match, models (our model id, kind, options) and role rules (`Match`:
  domain, translation key, unique id suffix, device class). The shipped ones
  are `RULE_PROFILES`. Conversions are not there yet: a role that needs one
  waits for it.
- **A flashed unit's old record.** After flashing, the device's VeSync
  record stays in Home Assistant, unavailable for good. A profile does not
  map a device whose entities are all unavailable while one of our ESPHome
  devices of the same model exists. If both records carry the MAC address,
  they are known to be the same unit. Otherwise the page asks, and links to
  the old record so the user can delete it.

**Writing a new profile:** a device page action, *Copy for a profile*,
copies the device's registry entries (domain, translation key, unique id
suffix, device_class, unit; no states and no account ids) for an issue.
Each profile comes with such a dump from a real device as its test fixture.

## Mapped devices

- **Storage:** a new Store `levoit_esphome.devices`, one record per HA
  device id:
  - mapped devices: `{id, kind, device_id, title, source, controls,
    options, custom}`, where `source` is a profile and its version, or
    `hand`; for a profile, `controls` and `options` hold only the user's
    overrides;
  - Levoit devices: `{device_id, custom}` only, as their roles and options
    come from their config and model.
- **Suggestions,** for mapping by hand:
  - fan → `fan.fan`;
  - sensor device_class pm25, pm1 or pm10 → the PM roles;
  - humidity and temperature → those roles;
  - problem or moisture binary sensors → tank candidates;
  - switches by name → display and child lock;
  - an `update` entity of device_class firmware → `update.firmware`;
    otherwise binary sensors and buttons of device_class update → the
    update status and action;
  - entities by name → the main role of a mappable feature (clean, dry,
    warm, night light), always for the user to confirm;
  - and so on.
- **The device list** shows mapped devices next to Levoit devices, with a
  `kind` and without firmware fields. Model branches never apply to them:
  their options do, from their profile or set by hand.
- **Renames and removals:** the mapping follows entity registry updates,
  and a role whose entity is gone shows as unmapped.
- **What a mapped device gets:** device page sections for the roles and
  features it has, and its custom sections; cards and history; group
  membership (purifier groups now, humidifier groups when they come); an
  available update, when its integration offers one. Not onboarding or
  builds.
- **Panel flow,** for a device no profile knows:
  1. "Add a device".
  2. Pick an HA device, from those with a fan or humidifier entity that no
     profile maps and that are not this integration's own.
  3. Pick the kind.
  4. Review the suggested roles and confirm: the required ones first, then
     the optional ones, then the features with their roles.
  5. Optionally, put entities that are still unused into custom sections.

  The mapping can be edited later. On a Levoit device's page, the same
  editor edits its custom sections only.

## Updates

Owners should see that a unit has a firmware update, whichever integration
runs it. Home Assistant already has the entity for it: `update`, with an
installed and a latest version, release notes and, where the integration
can, Install.

Firmware update is a feature for both kinds, and mappable. The page shows
its status and offers its action.

| Role | Domain | Part | Meaning |
|---|---|---|---|
| `update.firmware` | `update` | status and action | the device's update entity of device_class firmware: installed and latest version, release notes, Install where supported |
| `binary_sensor.update_available` | `binary_sensor` | status | on while an update is available (device_class update) |
| `sensor.firmware_version` | `sensor` | status | the installed version |
| `sensor.firmware_latest` | `sensor` | status | the latest version, where the device reports it |
| `button.firmware_install` | `button` | action | starts the update (device_class update) |

- **Main role:** `update.firmware`, or `binary_sensor.update_available` for
  a device without an update entity. Either one makes the section show.
- **One or the other:** with `update.firmware` mapped, the other roles are
  not offered, because the entity already carries status and action. Without
  it, status and action are mapped separately. A device that reports only
  its version gets a version row in Info and no update section.
- **Who fills it:**
  - **`levoit_esphome`:** Levoit ESPHome's own update entity, which compares
    the reported component version with the device's channel. It sits on
    Levoit ESPHome's linked device, so the profile finds it by the shared
    MAC connection and the unique id suffix `-firmware`. Not the ESPHome
    integration's update entity, which follows the ESPHome version, not our
    component.
  - **Other profiles:** the integration's update entity, where it has one.
    VeSync lists `update` among its platforms. Otherwise the status and
    action entities it has.
  - **Mapping by hand:** suggested like any other role: an `update` entity
    of device_class firmware, a binary sensor or button of device_class
    update, and sensors named like a firmware version. The user confirms
    each one.
- **Where it shows:**
  - **Device page:** a firmware section with the status (up to date, or the
    installed and latest versions, with release notes where the entity has
    them) and the action.
  - **Mappings list and device list:** an *Update* badge on the device's
    row.
  - **Groups and cards:** not at first.
- **Installing:** Room Climate never installs firmware itself. The action
  calls `update.install` on `update.firmware` when that entity supports
  Install, or presses `button.firmware_install`, so the integration that
  offers the update does the work:
  - **Levoit ESPHome devices:** Install, which Levoit ESPHome turns into a
    Device Builder build and an OTA, with its progress. Without Levoit
    ESPHome installed there is no such entity, and the card says where
    updates come from.
  - **No action** (an update entity without Install, or status roles and no
    button; an app-only update, for example): the section shows that an
    update is available and says to install it in the maker's app.
- **Not in Room Climate:** channels, builds and component versions stay in
  Levoit ESPHome's *Updates & config*. The firmware section links there.

## Next on top (#87)

- **Humidifier groups:**
  - Auto pushes one target to every member, and each device regulates with
    its own humidity mode.
  - The per-model table covers all four Levoit humidifiers.
  - Prerequisite: `humidifier.py` calls its fan and target services without
    a context, so a group would mistake its own calls for a person's change.
- **Rooms as Home Assistant areas,** with the temperature and humidity
  sensors each area already has assigned. Designed in
  [rooms.md](rooms.md); they come first, in 0.1.1, and replace the
  purifier groups.
- **Rules across devices:** windows, heating, A/C, as ordinary Home
  Assistant automations that Room Climate helps to set up.

## Prior art

What Home Assistant and HACS already offer, checked in December 2026.

**Integrations give the entities, none gives a UI for them.**
- [VeSync](https://www.home-assistant.io/integrations/vesync/) (core,
  cloud, polled every 60 s):
  - **Purifiers:** a `fan` with speeds and presets; filter %, air quality,
    PM1, PM2.5 and PM10; display, child lock and light detection switches;
    auto-mode preference and night-light selects.
  - **Humidifiers:** a `humidifier`; mist level and warm mist level numbers;
    a night light (a `light` on the OasisMist 4.5L, a `select` on others);
    low water and tank lifted; display, child lock, auto off and
    drying-when-off switches; humidity, temperature and filter.
  - **Missing:** timers and self clean.
  - **Fit:** close to our roles, which makes `levoit_vesync` a good first
    profile for another integration.
- [Xiaomi Miio](https://www.home-assistant.io/integrations/xiaomi_miio/)
  (core):
  - **Purifiers:** presets, favorite level, filter life, PM2.5, buzzer,
    child lock, LED, and an ionizer on the 4 Pro.
  - **Humidifiers:** water tank, and dry and clean modes on some models.
  - **Fit:** its dry and clean modes map onto our features.
- [Xiaomi MIoT](https://github.com/al-one/hass-xiaomi-miot) (HACS) builds
  entities from each model's MIoT spec, so names vary by model. A profile
  for it would be written per model.

**Cards:**
- **HACS:**
  - [purifier-card](https://github.com/denysdovhan/purifier-card) takes a
    `fan`, and every stat's entity is set by hand in YAML. It gets fixes
    only, as its author no longer owns a purifier.
  - [mini-humidifier](https://github.com/artem-sedykh/mini-humidifier) has
    defaults per model, mostly Xiaomi.
  - The rest are cards for one brand.
- **Built in:**
  - the humidifier card;
  - [tile card features](https://www.home-assistant.io/dashboards/features/)
    for fan speed and presets, and for humidifier on/off, modes and target;
  - the [area card](https://www.home-assistant.io/dashboards/area/) with
    the area's median temperature and humidity and *Area controls*;
  - the Areas dashboard.
- **Nobody** maps devices automatically, has a device page with filter,
  tank and timer, or groups purifiers or humidifiers.

**No purifier entity in core.** Home Assistant's
[architecture discussion #1009](https://github.com/home-assistant/architecture/discussions/1009)
settled on a `fan` plus sensors. The richer object stays ours to build: the
contract.

**Rooms:**
- **HA areas** hold the sensors assigned to them.
- [Magic Areas](https://github.com/jseidl/magic-areas) (HACS) adds
  presence, per-area aggregates by device_class, fan groups per area driven
  by an aggregate, and climate presets by area state. It knows neither PM
  nor humidifiers.
- Room Climate uses areas as its rooms and does not rebuild presence or
  aggregates. Where Magic Areas is installed, its presence can be an input.

## Where it lives

Two integrations, each installed on its own:

| | Levoit ESPHome (`levoit_esphome`) | Room Climate (`room_climate`) |
|---|---|---|
| Job | get Levoit units onto our firmware and keep it current | make a good purifier or humidifier out of any device |
| Has | *Add device*, templates, the Device Builder, builds, component updates and channels | the contract, profiles, mapping, device pages, cards, the humidifier entity, groups, rooms |
| Today's code | `config_flow`, `onboarding*`, `templates`, `content`, `device_builder`, `build_log`, `button`, `update`, `versions`, `github`, `select`, `coordinator` | `controls`, `humidifier`, `groups*`, `group_entity`, `fan`, `switch`, `binary_sensor`, the cards, the panel's device pages and groups |

- **No dependency either way,** because HACS cannot install one.
  - Room Climate finds our ESPHome devices in the registry, by their
    `model` sensor; that is its `levoit_esphome` profile.
  - Levoit ESPHome links each device to its Room Climate page when Room
    Climate is installed, and otherwise says to install it.
- **Moving existing users over:**
  - **Levoit ESPHome 0.14** stops setting up the group and humidifier
    entities, the cards and the device pages while a Room Climate entry
    exists that is not disabled. It decides this at its setup, and reloads
    itself when such an entry is deleted or disabled, so it takes over
    again. Without Room Climate it works as before, with a repair issue
    pointing to it.
  - **Room Climate's first start** imports the groups from
    `levoit_esphome.groups` (`groups.py`).
  - **Every Room Climate start** moves Levoit ESPHome's group and humidifier
    entities over that are still there (`handover.py`), with
    `entity_registry.async_update_entity_platform`. That keeps their entity
    ids, and so their history, automations and dashboards.
    - It moves only entities that are not loaded. When Levoit ESPHome still
      has them loaded (Room Climate added while it runs), Room Climate
      reloads Levoit ESPHome's entry first, so it steps aside.
    - A group's device moves whole, keeping its area and name, once none of
      Levoit ESPHome's entities are left on it.
    - A humidifier entity goes to Room Climate's own device for that MAC,
      which takes the area and name of Levoit ESPHome's device. That device
      stays with Levoit ESPHome, since its firmware entities are on it.
    - **Next to a Levoit ESPHome before 0.14,** which does not step aside,
      Room Climate doesn't start: two integrations would run the same
      groups. Its config flow aborts, and a repair issue says to update.
  - **Cards:** Room Climate answers to the old `custom:levoit-*-card` names
    too.
- **Updates cross the line through Home Assistant only:** Room Climate shows
  Levoit ESPHome's update entity and calls `update.install` on it, and
  Levoit ESPHome does the build. Neither imports the other.
  - A later Levoit ESPHome release removes the moved code.
- **Room Climate 0.1.0** is the move itself, with no new behaviour; the PRs
  below follow it in `room-climate-ha`.

## PRs, in order

In [tuct/room-climate-ha](https://github.com/tuct/room-climate-ha), after
its 0.1.0 and the rooms of 0.1.1 ([rooms.md](rooms.md)):

1. The contract table, the feature table and required-role checks in code,
   with no behaviour change.
2. Today's matching as the `levoit_esphome` profile, with no behaviour
   change.
3. The device store and its websocket CRUD, with custom sections.
4. Custom sections on Levoit devices: the row helpers take an entity id,
   the page draws the sections, and an editor fills them. Useful on its
   own, and it builds the generic rows mapped devices need.
5. Model branches as options (`top_speed_turbo`, `timer_needs_power`),
   filled from the model for Levoit devices.
6. Mapped devices in the device list and `_device_dict` with `kind` and
   `source`; the panel uses `kind`.
7. Mapped humidifiers: `humidifier.humidifier` and `number.mist_level`.
8. The profile engine: matching, applying at start and on registry changes,
   overrides, the switches, flashed units' old records, *Copy for a
   profile*.
9. The `levoit_vesync` profile (`profiles/vesync.py`), written from Home
   Assistant core's `vesync` source (pyvesync 3.6's model list); its
   fixtures follow what that source registers. The profile switch in the
   integration options.
10. Updates: the Firmware update feature with its status and action roles,
    filled by both profiles; the firmware section and the *Update* badges;
    the action through `update.install` or the mapped button. The badge is on
    the device list; the mappings list gets it with mapping by hand (13).
11. Groups accept mapped purifiers (a test only, if PR 6 already covers it).
    Done with rooms: a VeSync and a hand-mapped purifier in one room; the
    room matches Sleep and Turbo presets with case ignored, as VeSync spells
    them in lower case.
12. Mapping by hand: suggestion rules, features included (`suggest.py`, a
    `Rule` per role: device classes, words, unit; the best pairs are picked,
    each entity once), and the websocket commands `room_climate/mapping/
    contract | devices | suggest`. A buzzer switch is never suggested as
    mute: it is the opposite.
13. Mapping by hand: the panel flow. *Add a device* on the device list
    (`/devices/add`), the editor (`/devices/map/<device id>`): kind, the
    required roles, then the roles by page section with each one's
    candidates, the options; *Edit the mapping* and, for a profile's device,
    *Correct the mapping* (only what differs is stored). With it *Copy for a
    profile* (`room_climate/mapping/profile`): a mapped device as a
    `ProfileSpec`, matched by translation key, else unique id suffix, else
    device class.
14. The `xiaomi` profile (`profiles/xiaomi.py`), written from Home
    Assistant core's `xiaomi_miio` source: its purifier (Air Fresh included)
    and humidifier models; roles by translation key (Xiaomi sets it to the
    entity's key) and device class, as its unique ids put the key first.
    Left out as they mean the opposite: `buzzer` (not mute) and
    `water_tank_detached` (on while the tank is in).
15. User docs (`docs/entities.md` and a new page: `docs/mapping.md`).

Each PR comes with pytest tests, plus a `tests/*.mjs` test where it touches
the panel.

## Open questions

1. Exactly which roles are required per kind?
2. Which role units do we accept or convert (filter in days or %, timer in
   seconds, AQI scales)?
3. Later, may a role take an entity from another device, such as a room PM
   sensor?
4. Profiles as data files (one per integration, with Python only for
   conversions), or as Python? Data files could later let users try a
   profile before it ships.
5. Philips: stays as it is, or becomes a profile?
6. Do custom rows belong on the cards, for example a toggle on the large
   card?
7. May a custom row take an entity from another device, such as a room
   sensor?
8. May a user correct a Levoit device's matched roles by hand, for entities
   whose names do not match?
9. Xiaomi: many newer models are only in the custom `xiaomi_miot`
   integration, not in `xiaomi_miio`. A profile for both? For now
   `xiaomi_miio` only; `xiaomi_miot` devices are mapped by hand, and *Copy
   for a profile* can start one.
10. ~~Which VeSync models get an `update` entity, and can it install?~~
    Answered from the source: every VeSync device gets one
    (`device_class: firmware`, installed and latest version), and it only
    reports: no install feature. So their firmware section says "install in
    the VeSync app".
