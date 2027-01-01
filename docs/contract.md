# The contract

<!-- made by scripts/contract_doc.py from contract.py: do not edit -->

What a purifier, a humidifier and a thermostat are to Room Climate, role by
role. A role is filled by one entity of the device. Levoit ESPHome devices fill
them by entity name; profiles and mapping by hand fill the same roles. Roles
marked *no* under Mappable configure Levoit firmware and stay with Levoit
devices. A thermostat is a radiator valve, a room thermostat, a heating circuit
or an A/C unit.

## Purifier

Required: `fan.fan`.

| Role | Domain | Required | Section | Meaning | Mappable |
|---|---|---|---|---|---|
| `fan.fan` | fan | yes | hero | The purifier's fan: power, speeds as percentage steps, preset modes. A Superior 6000S's mist fan. | yes |
| `select.auto_mode` | select |  | auto | Auto mode: Default, Quiet, Efficient. A NeoClassic 650S's Auto preference, beside its target. | no |
| `number.auto_profile_room_size_input` | number |  | auto | Auto mode room size preset. | no |
| `number.efficiency_room_size` | number |  | auto | Auto mode room size, in m² or ft². | no |
| `sensor.efficiency_counter` | sensor |  | auto | Efficient mode run counter. | no |
| `text_sensor.auto_mode_room_size_high_fan` | sensor |  | auto | Efficient mode: high speed time left. | no |
| `switch.adaptive_start` | switch |  | auto | Adaptive start. | no |
| `switch.dynamic_manual` | switch |  | auto | Dynamic manual speed. | no |
| `select.fan_operating_mode` | select |  | auto | The fan's operating mode as the MCU reports it. | no |
| `select.sleep_preference` | select |  | sleep | Sleep profile. | no |
| `number.sleep_minutes` | number |  | sleep | Sleep profile minutes. | no |
| `number.sleep_fan_level` | number |  | sleep | Sleep profile fan level (5 is auto). | no |
| `select.sleep_fan_speed` | select |  | sleep | Sleep profile fan speed. | no |
| `switch.quick_clean` | switch |  | sleep | Quick clean before sleep. | no |
| `number.quick_clean_minutes` | number |  | sleep | Quick clean minutes. | no |
| `number.quick_clean_fan_level` | number |  | sleep | Quick clean fan level. | no |
| `select.quick_clean_fan_speed` | select |  | sleep | Quick clean fan speed. | no |
| `switch.white_noise` | switch |  | sleep | Fan noise before sleep. | no |
| `number.white_noise_minutes` | number |  | sleep | White noise minutes. | no |
| `select.white_noise_fan_speed` | select |  | sleep | White noise fan speed. | no |
| `switch.daytime_enabled` | switch |  | sleep | Daytime after sleep. | no |
| `select.daytime_fan_mode` | select |  | sleep | Daytime fan mode. | no |
| `number.daytime_fan_level` | number |  | sleep | Daytime fan level. | no |
| `select.daytime_work_mode` | select |  | sleep | Daytime work mode. | no |
| `switch.quiet_period` | switch |  | quiet | Quiet period on or off. | no |
| `select.quiet_trigger` | select |  | quiet | What starts the quiet period. | no |
| `number.quiet_start` | number |  | quiet | Quiet period start, hours after midnight. | no |
| `number.quiet_end` | number |  | quiet | Quiet period end, hours after midnight. | no |
| `binary_sensor.quiet_active` | binary_sensor |  | quiet | On while the quiet period runs. | no |
| `switch.dynamic_sleep` | switch |  | quiet | Dynamic sleep. | no |
| `number.timer` | number |  | timer | Sets a timer that turns the unit off, in minutes (0 cancels). | yes |
| `text_sensor.timer_duration_initial` | sensor |  | timer | The timer as set: a duration, or a number with a unit (h, min, s). | yes |
| `text_sensor.timer_duration_remaining` | sensor |  | timer | Time left on the timer: a duration, or a number with a unit (h, min, s). | yes |
| `switch.display` | switch |  | display | The unit's display. | yes |
| `switch.child_lock` | switch |  | display | Child lock: the buttons do nothing. | yes |
| `switch.light_detect` | switch |  | display | Light detection: the display dims in the dark. | yes |
| `binary_sensor.dark_detected` | binary_sensor |  | display | On while the room is dark. | yes |
| `select.nightlight` | select |  | display | Night light: off or its levels. | yes |
| `switch.mute` | switch |  | display | Mute the beeps. | yes |
| `switch.aqi_ring_dim` | switch |  | display | Dim the air quality ring. | yes |
| `number.vent_angle` | number |  | hero | Vent angle, in degrees. | yes |
| `sensor.pm25` | sensor |  | hero | PM2.5 in µg/m³. | yes |
| `sensor.pm1_0` | sensor |  | hero | PM1 in µg/m³. | yes |
| `sensor.pm10` | sensor |  | hero | PM10 in µg/m³. | yes |
| `sensor.aqi` | sensor |  | hero | Air quality level: 1 very good to 4 poor. | yes |
| `sensor.aqi_index` | sensor |  | hero | Air quality index, 0-500. | yes |
| `sensor.tvoc` | sensor |  | hero | TVOC, 1-500, no unit. | yes |
| `sensor.tvoc_level` | sensor |  | hero | TVOC level, 1-4. | yes |
| `sensor.ambient_light` | sensor |  | info | Ambient light. | yes |
| `sensor.filter_life_left` | sensor |  | filter | Filter life left, in %. | yes |
| `binary_sensor.filter_low` | binary_sensor |  | alerts | On when the filter needs replacing. | yes |
| `number.filter_lifetime_months` | number |  | filter | Filter lifetime, in months. | no |
| `button.reset_filter_stats` | button |  | filter | Resets the filter life after a new filter. | yes |
| `sensor.current_cadr` | sensor |  | hero | Clean air delivery rate now, in m³/h. | yes |
| `switch.self_clean` | switch |  | self_clean | Runs the pre-filter's self clean. | yes |
| `sensor.self_clean_remaining` | sensor |  | self_clean | Self clean time left. | yes |
| `binary_sensor.self_clean_paused` | binary_sensor |  | self_clean | On while the self clean is paused. | yes |
| `select.auto_clean_mode` | select |  | self_clean | When the ESP runs the self clean. | no |
| `datetime.auto_clean_time` | time |  | self_clean | The ESP's self clean time of day. | no |
| `number.auto_clean_after` | number |  | self_clean | Self clean after this much filter use. | no |
| `sensor.auto_clean_filter_used` | sensor |  | self_clean | Filter use since the last clean. | no |
| `binary_sensor.cover_open` | binary_sensor |  | alerts | On while the cover is open. | yes |
| `text_sensor.error_message` | sensor |  | alerts | An error the unit reports; empty or none without one. | yes |
| `text_sensor.mcu_version` | sensor |  | info | The MCU's firmware version. | no |
| `text_sensor.esp_version` | sensor |  | info | The levoit component's version. | no |
| `text_sensor.model` | sensor |  | info | The Levoit model id. | no |
| `sensor.temperature` | sensor |  | hero | Temperature. | yes |
| `update.firmware` | update |  | firmware | An update entity (device_class firmware): installed and latest version, Install where supported. | yes |
| `binary_sensor.update_available` | binary_sensor |  | firmware | On while an update is available (device_class update). | yes |
| `sensor.firmware_version` | sensor |  | firmware | The installed firmware version. | yes |
| `sensor.firmware_latest` | sensor |  | firmware | The latest firmware version. | yes |
| `button.firmware_install` | button |  | firmware | Starts the update (device_class update). | yes |

## Humidifier

Required: `humidifier.humidifier` or `fan.humidifier` with `number.humidity_target` or `fan.fan` with `number.humidity_target`.

| Role | Domain | Required | Section | Meaning | Mappable |
|---|---|---|---|---|---|
| `fan.fan` | fan | yes | hero | The purifier's fan: power, speeds as percentage steps, preset modes. A Superior 6000S's mist fan. | yes |
| `fan.humidifier` | fan | yes | hero | The humidifier's mist fan: power, mist levels as percentage steps, preset modes. | yes |
| `humidifier.humidifier` | humidifier | yes | hero | A humidifier entity: power, target, current humidity, mode. | yes |
| `select.auto_mode` | select |  | auto | Auto mode: Default, Quiet, Efficient. A NeoClassic 650S's Auto preference, beside its target. | no |
| `number.timer` | number |  | timer | Sets a timer that turns the unit off, in minutes (0 cancels). | yes |
| `text_sensor.timer_duration_initial` | sensor |  | timer | The timer as set: a duration, or a number with a unit (h, min, s). | yes |
| `text_sensor.timer_duration_remaining` | sensor |  | timer | Time left on the timer: a duration, or a number with a unit (h, min, s). | yes |
| `switch.display` | switch |  | display | The unit's display. | yes |
| `switch.child_lock` | switch |  | display | Child lock: the buttons do nothing. | yes |
| `select.nightlight` | select |  | display | Night light: off or its levels. | yes |
| `switch.mute` | switch |  | display | Mute the beeps. | yes |
| `sensor.filter_life_left` | sensor |  | filter | Filter life left, in %. | yes |
| `binary_sensor.filter_low` | binary_sensor |  | alerts | On when the filter needs replacing. | yes |
| `button.reset_filter_stats` | button |  | filter | Resets the filter life after a new filter. | yes |
| `binary_sensor.cover_open` | binary_sensor |  | alerts | On while the cover is open. | yes |
| `text_sensor.error_message` | sensor |  | alerts | An error the unit reports; empty or none without one. | yes |
| `text_sensor.mcu_version` | sensor |  | info | The MCU's firmware version. | no |
| `text_sensor.esp_version` | sensor |  | info | The levoit component's version. | no |
| `text_sensor.model` | sensor |  | info | The Levoit model id. | no |
| `number.humidity_target` | number | yes | target | Target humidity, in %. | yes |
| `sensor.humidity` | sensor |  | hero | Humidity, in %. | yes |
| `binary_sensor.humidifying` | binary_sensor |  | hero | On while the unit humidifies. | yes |
| `binary_sensor.dry_active` | binary_sensor |  | dry | On while the unit dries itself. | yes |
| `number.warm_level` | number |  | mist | Warm mist: 0 off, then its levels. | yes |
| `number.mist_level` | number |  | mist | The mist level to run at, where it is a number of its own (VeSync), not the fan's speed. | yes |
| `switch.auto_off` | switch |  | target | Turns off at the target. | yes |
| `binary_sensor.target_reached` | binary_sensor |  | hero | On at the target. | yes |
| `sensor.temperature` | sensor |  | hero | Temperature. | yes |
| `sensor.mist_level` | sensor |  | hero | The mist level running now. | yes |
| `binary_sensor.water_tank_empty` | binary_sensor |  | water | On while the tank is empty. | yes |
| `binary_sensor.tank_removed` | binary_sensor |  | water | On while the tank is out. | yes |
| `light.nightlight` | light |  | night_light | Night light: on, brightness and colour as it supports them. | yes |
| `number.nightlight_low` | number |  | night_light | Brightness of the panel button's first step, in %. | no |
| `number.nightlight_high` | number |  | night_light | Brightness of the panel button's second step, in %. | no |
| `select.scene` | select |  | night_light | The light scene that runs, or Off. | no |
| `number.scene_minutes` | number |  | night_light | How long the next scene runs, in minutes. | no |
| `select.auto_profile` | select |  | target | Auto profile. | no |
| `select.humidity_subtype` | select |  | target | Humidity mode subtype. | no |
| `text_sensor.reported_mode` | sensor |  | info | The mode the MCU reports (LV600S). | no |
| `select.dry_level` | select |  | dry | How long the unit dries itself. | yes |
| `switch.auto_dry_power_off` | switch |  | dry | Dry when turned off. | yes |
| `switch.auto_dry_water_empty` | switch |  | dry | Dry when the tank is empty. | yes |
| `switch.cleaning_reminder` | switch |  | water | Cleaning reminder on or off. | yes |
| `number.cleaning_interval` | number |  | water | Cleaning reminder interval, in days. | yes |
| `binary_sensor.cleaning_due` | binary_sensor |  | alerts | On when cleaning is due. | yes |
| `button.cleaning_done` | button |  | water | Marks the cleaning as done. | yes |
| `sensor.clean_progress` | sensor |  | water | The cleaning progress the unit reports, in %. | no |
| `update.firmware` | update |  | firmware | An update entity (device_class firmware): installed and latest version, Install where supported. | yes |
| `binary_sensor.update_available` | binary_sensor |  | firmware | On while an update is available (device_class update). | yes |
| `sensor.firmware_version` | sensor |  | firmware | The installed firmware version. | yes |
| `sensor.firmware_latest` | sensor |  | firmware | The latest firmware version. | yes |
| `button.firmware_install` | button |  | firmware | Starts the update (device_class update). | yes |

## Thermostat

Required: `climate.climate` or `sensor.current_temperature` with `sensor.target_temperature` or `sensor.current_temperature` with `number.target_temperature`.

| Role | Domain | Required | Section | Meaning | Mappable |
|---|---|---|---|---|---|
| `switch.child_lock` | switch |  | display | Child lock: the buttons do nothing. | yes |
| `sensor.humidity` | sensor |  | hero | Humidity, in %. | yes |
| `climate.climate` | climate | yes | hero | A climate entity: its mode (hvac_mode), what it does (hvac_action), its target, its own reading and its presets. | yes |
| `sensor.current_temperature` | sensor | yes | hero | Its own temperature reading (device_class temperature), without a climate entity. | yes |
| `sensor.target_temperature` | sensor | yes | heating | The target temperature, read only, without a climate entity. | yes |
| `number.target_temperature` | number | yes | heating | The target temperature as a number, without a climate entity. | yes |
| `binary_sensor.heating` | binary_sensor |  | hero | On while it heats (calls for heat). | yes |
| `sensor.hvac_action` | sensor |  | hero | What it does: heating, cooling, idle or off, without a climate entity. | yes |
| `sensor.mode` | sensor |  | hero | The system's own mode: schedule, manual and so on. | yes |
| `binary_sensor.override` | binary_sensor |  | heating | On while a target set by hand overrides the schedule. | yes |
| `sensor.override_until` | sensor |  | heating | When it goes back to the schedule (device_class timestamp). | yes |
| `switch.boost` | switch |  | boost | Boost on or off, where it is no preset. | yes |
| `sensor.boost_remaining` | sensor |  | boost | Boost time left. | yes |
| `switch.eco` | switch |  | boost | Eco on or off, where it is no preset. | yes |
| `binary_sensor.window_open` | binary_sensor |  | window | On while the device itself sees an open window (device_class window). | yes |
| `switch.window_detection` | switch |  | window | The device's window detection. | yes |
| `sensor.valve_position` | sensor |  | valves | How far the valve is open, in %. | yes |
| `sensor.battery` | sensor |  | info | Battery, in % (device_class battery). | yes |

## Features

A feature is a named group of optional roles with its own section on the
device page, shown once its main role is filled.

| Feature | Kind | Main role | Other roles | Mappable |
|---|---|---|---|---|
| Self clean | purifier | `switch.self_clean` | `sensor.self_clean_remaining`, `binary_sensor.self_clean_paused` | yes |
| Vent angle | purifier | `number.vent_angle` |  | yes |
| Automatic | purifier | `select.auto_mode` | `number.auto_profile_room_size_input`, `number.efficiency_room_size`, `switch.adaptive_start`, `switch.dynamic_manual` | no |
| Sleep profile and quick clean | purifier | `select.sleep_preference` | `number.sleep_minutes`, `number.sleep_fan_level`, `select.sleep_fan_speed`, `switch.quick_clean`, `number.quick_clean_minutes`, `number.quick_clean_fan_level`, `select.quick_clean_fan_speed`, `switch.white_noise`, `number.white_noise_minutes`, `select.white_noise_fan_speed`, `switch.daytime_enabled`, `select.daytime_fan_mode`, `number.daytime_fan_level`, `select.daytime_work_mode` | no |
| Quiet period | purifier | `switch.quiet_period` | `select.quiet_trigger`, `number.quiet_start`, `number.quiet_end`, `binary_sensor.quiet_active`, `switch.dynamic_sleep` | no |
| Warm mist | humidifier | `number.warm_level` |  | yes |
| Drying | humidifier | `binary_sensor.dry_active` | `select.dry_level`, `switch.auto_dry_power_off`, `switch.auto_dry_water_empty` | yes |
| Night light | humidifier | `light.nightlight` |  | yes |
| Cleaning reminder | humidifier | `switch.cleaning_reminder` | `number.cleaning_interval`, `binary_sensor.cleaning_due`, `button.cleaning_done` | yes |
| Firmware update | both | `update.firmware`, or `binary_sensor.update_available` | `sensor.firmware_version`, `sensor.firmware_latest`, `button.firmware_install` | yes |
| Boost | thermostat | `switch.boost` | `sensor.boost_remaining` | yes |
| Eco | thermostat | `switch.eco` |  | yes |
| Window detection | thermostat | `binary_sensor.window_open` | `switch.window_detection` | yes |
| Child lock | thermostat | `switch.child_lock` |  | yes |
| Valve positions | thermostat | `sensor.valve_position` |  | yes |

## Options

Model behaviour that is no role. A profile sets them, or the mapping.

| Option | Kind | Values | Default | Meaning |
|---|---|---|---|---|
| `top_speed_turbo` | both | on, off | off | The highest speed is named Turbo (Eleva 300X, Everest Air). |
| `timer_needs_power` | both | on, off | off | A timer can be set only while the unit is on (OasisMist 450S, Classic 300S, NeoClassic 650S, Vital Pet Pro). |
| `type` | thermostat | `heating`, `ac` | `heating` | How a room uses it: heating, or an A/C unit, which the room controls. A/C where the climate entity can cool, dry or fan, else heating. |
| `room_level` | thermostat | on, off | off | It stands for a whole room (a room climate control, a wall thermostat), not one radiator. |
| `target_step` | thermostat | none, `0.1`, `0.5`, `1` | none | The step of an A/C's - and +, in °C; none: the climate entity's own, else 0.5. |

## Sections

| Section | On the device page |
|---|---|
| hero | Top: power, mode, speed and the main readings |
| alerts | Alerts above the sections |
| target | Humidity target |
| mist | Mist |
| auto | Auto |
| sleep | Sleep and quick clean |
| quiet | Quiet period |
| timer | Timer |
| display | Display and panel |
| night_light | Night light |
| water | Water and cleaning |
| dry | Drying |
| self_clean | Self clean |
| filter | Filter |
| firmware | Firmware update |
| heating | The target, and the override of the schedule |
| boost | Boost and eco |
| window | Window detection |
| valves | Valve positions |
| info | Info |
