"""The contract: what a purifier, a humidifier and a thermostat are, role by role.

A device becomes one of ours by filling roles: `fan.fan` is a purifier's fan,
`sensor.pm25` its PM2.5, and so on. The levoit_esphome profile (controls.py)
fills them by entity name; later profiles and mapping by hand fill the same
roles. The device page, the cards and the rooms read roles only.

Each role has its kinds (purifier, humidifier, thermostat), a Home Assistant
domain, the page section that shows it, and what it means. Roles that
configure Levoit firmware itself are not offered for mapping. A feature is a
named group of optional roles with a section of its own, shown once its main
role is filled. An option is model behaviour that is no role: a flag, or one
of a few values, per kind.

A thermostat is a radiator valve, a room thermostat, a heating circuit or an
A/C unit: a `climate` entity, or for a system without one its reading and
target as sensors or numbers (docs/design/heating.md).

docs/contract.md is made from these tables (scripts/contract_doc.py).
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from .const import (
    KIND_HUMIDIFIER as HUMIDIFIER,
    KIND_PURIFIER as PURIFIER,
    KIND_THERMOSTAT as THERMOSTAT,
)
from .controls import PLATFORM_DOMAINS, TIMER_REMAINING

KINDS = (PURIFIER, HUMIDIFIER, THERMOSTAT)
BOTH = (PURIFIER, HUMIDIFIER)  # the air devices: purifier and humidifier
ALL = KINDS

# role keys of domains no ESPHome platform has: their domain is their prefix
_OWN_DOMAINS = ("humidifier", "update", "climate")

# device page sections, in page order
SECTIONS = {
    "hero": "Top: power, mode, speed and the main readings",
    "alerts": "Alerts above the sections",
    "target": "Humidity target",
    "mist": "Mist",
    "auto": "Auto",
    "sleep": "Sleep and quick clean",
    "quiet": "Quiet period",
    "timer": "Timer",
    "display": "Display and panel",
    "night_light": "Night light",
    "water": "Water and cleaning",
    "dry": "Drying",
    "self_clean": "Self clean",
    "filter": "Filter",
    "firmware": "Firmware update",
    "heating": "The target, and the override of the schedule",
    "boost": "Boost and eco",
    "window": "Window detection",
    "valves": "Valve positions",
    "info": "Info",
}


@dataclass(frozen=True)
class Role:
    """One role of the contract."""

    key: str
    kinds: tuple[str, ...]
    section: str
    meaning: str
    mappable: bool = True  # False: it configures Levoit firmware, Levoit devices only

    @property
    def domain(self) -> str:
        """The Home Assistant domain of the entity that fills it."""
        platform = self.key.split(".", 1)[0]
        return platform if platform in _OWN_DOMAINS else PLATFORM_DOMAINS[platform]


def _roles(*rows: tuple) -> dict[str, Role]:
    return {row[0]: Role(*row) for row in rows}


LEVOIT = False  # not offered for mapping

ROLES: dict[str, Role] = _roles(
    # the fans: power, speed (percentage), preset modes
    (
        "fan.fan",
        BOTH,
        "hero",
        "The purifier's fan: power, speeds as percentage steps, preset modes."
        " A Superior 6000S's mist fan.",
    ),
    (
        "fan.humidifier",
        (HUMIDIFIER,),
        "hero",
        "The humidifier's mist fan: power, mist levels as percentage steps, preset modes.",
    ),
    (
        "humidifier.humidifier",
        (HUMIDIFIER,),
        "hero",
        "A humidifier entity: power, target, current humidity, mode.",
    ),
    # Auto (Levoit firmware)
    (
        "select.auto_mode",
        BOTH,
        "auto",
        "Auto mode: Default, Quiet, Efficient. A NeoClassic 650S's Auto preference,"
        " beside its target.",
        LEVOIT,
    ),
    (
        "number.auto_profile_room_size_input",
        (PURIFIER,),
        "auto",
        "Auto mode room size preset.",
        LEVOIT,
    ),
    (
        "number.efficiency_room_size",
        (PURIFIER,),
        "auto",
        "Auto mode room size, in m² or ft².",
        LEVOIT,
    ),
    ("sensor.efficiency_counter", (PURIFIER,), "auto", "Efficient mode run counter.", LEVOIT),
    (
        "text_sensor.auto_mode_room_size_high_fan",
        (PURIFIER,),
        "auto",
        "Efficient mode: high speed time left.",
        LEVOIT,
    ),
    ("switch.adaptive_start", (PURIFIER,), "auto", "Adaptive start.", LEVOIT),
    ("switch.dynamic_manual", (PURIFIER,), "auto", "Dynamic manual speed.", LEVOIT),
    (
        "select.fan_operating_mode",
        (PURIFIER,),
        "auto",
        "The fan's operating mode as the MCU reports it.",
        LEVOIT,
    ),
    # Sleep, quick clean, daytime (Vital 200S)
    ("select.sleep_preference", (PURIFIER,), "sleep", "Sleep profile.", LEVOIT),
    ("number.sleep_minutes", (PURIFIER,), "sleep", "Sleep profile minutes.", LEVOIT),
    (
        "number.sleep_fan_level",
        (PURIFIER,),
        "sleep",
        "Sleep profile fan level (5 is auto).",
        LEVOIT,
    ),
    ("select.sleep_fan_speed", (PURIFIER,), "sleep", "Sleep profile fan speed.", LEVOIT),
    ("switch.quick_clean", (PURIFIER,), "sleep", "Quick clean before sleep.", LEVOIT),
    ("number.quick_clean_minutes", (PURIFIER,), "sleep", "Quick clean minutes.", LEVOIT),
    ("number.quick_clean_fan_level", (PURIFIER,), "sleep", "Quick clean fan level.", LEVOIT),
    ("select.quick_clean_fan_speed", (PURIFIER,), "sleep", "Quick clean fan speed.", LEVOIT),
    ("switch.white_noise", (PURIFIER,), "sleep", "Fan noise before sleep.", LEVOIT),
    ("number.white_noise_minutes", (PURIFIER,), "sleep", "White noise minutes.", LEVOIT),
    ("select.white_noise_fan_speed", (PURIFIER,), "sleep", "White noise fan speed.", LEVOIT),
    ("switch.daytime_enabled", (PURIFIER,), "sleep", "Daytime after sleep.", LEVOIT),
    ("select.daytime_fan_mode", (PURIFIER,), "sleep", "Daytime fan mode.", LEVOIT),
    ("number.daytime_fan_level", (PURIFIER,), "sleep", "Daytime fan level.", LEVOIT),
    ("select.daytime_work_mode", (PURIFIER,), "sleep", "Daytime work mode.", LEVOIT),
    # Quiet period (Eleva 300X)
    ("switch.quiet_period", (PURIFIER,), "quiet", "Quiet period on or off.", LEVOIT),
    ("select.quiet_trigger", (PURIFIER,), "quiet", "What starts the quiet period.", LEVOIT),
    (
        "number.quiet_start",
        (PURIFIER,),
        "quiet",
        "Quiet period start, hours after midnight.",
        LEVOIT,
    ),
    ("number.quiet_end", (PURIFIER,), "quiet", "Quiet period end, hours after midnight.", LEVOIT),
    ("binary_sensor.quiet_active", (PURIFIER,), "quiet", "On while the quiet period runs.", LEVOIT),
    ("switch.dynamic_sleep", (PURIFIER,), "quiet", "Dynamic sleep.", LEVOIT),
    # Timer
    (
        "number.timer",
        BOTH,
        "timer",
        "Sets a timer that turns the unit off, in minutes (0 cancels).",
    ),
    (
        "text_sensor.timer_duration_initial",
        BOTH,
        "timer",
        "The timer as set: a duration, or a number with a unit (h, min, s).",
    ),
    (
        TIMER_REMAINING,
        BOTH,
        "timer",
        "Time left on the timer: a duration, or a number with a unit (h, min, s).",
    ),
    # Display and panel
    ("switch.display", BOTH, "display", "The unit's display."),
    ("switch.child_lock", ALL, "display", "Child lock: the buttons do nothing."),
    (
        "switch.light_detect",
        (PURIFIER,),
        "display",
        "Light detection: the display dims in the dark.",
    ),
    ("binary_sensor.dark_detected", (PURIFIER,), "display", "On while the room is dark."),
    ("select.nightlight", BOTH, "display", "Night light: off or its levels."),
    ("switch.mute", BOTH, "display", "Mute the beeps."),
    ("switch.aqi_ring_dim", (PURIFIER,), "display", "Dim the air quality ring."),
    ("number.vent_angle", (PURIFIER,), "hero", "Vent angle, in degrees."),
    # Air quality
    ("sensor.pm25", (PURIFIER,), "hero", "PM2.5 in µg/m³."),
    ("sensor.pm1_0", (PURIFIER,), "hero", "PM1 in µg/m³."),
    ("sensor.pm10", (PURIFIER,), "hero", "PM10 in µg/m³."),
    ("sensor.aqi", (PURIFIER,), "hero", "Air quality level: 1 very good to 4 poor."),
    ("sensor.aqi_index", (PURIFIER,), "hero", "Air quality index, 0-500."),
    ("sensor.tvoc", (PURIFIER,), "hero", "TVOC, 1-500, no unit."),
    ("sensor.tvoc_level", (PURIFIER,), "hero", "TVOC level, 1-4."),
    ("sensor.ambient_light", (PURIFIER,), "info", "Ambient light."),
    # Filter
    ("sensor.filter_life_left", BOTH, "filter", "Filter life left, in %."),
    ("binary_sensor.filter_low", BOTH, "alerts", "On when the filter needs replacing."),
    ("number.filter_lifetime_months", (PURIFIER,), "filter", "Filter lifetime, in months.", LEVOIT),
    ("button.reset_filter_stats", BOTH, "filter", "Resets the filter life after a new filter."),
    ("sensor.current_cadr", (PURIFIER,), "hero", "Clean air delivery rate now, in m³/h."),
    # Self clean (Vital Pet Pro), and its auto clean run by the ESP
    ("switch.self_clean", (PURIFIER,), "self_clean", "Runs the pre-filter's self clean."),
    ("sensor.self_clean_remaining", (PURIFIER,), "self_clean", "Self clean time left."),
    (
        "binary_sensor.self_clean_paused",
        (PURIFIER,),
        "self_clean",
        "On while the self clean is paused.",
    ),
    (
        "select.auto_clean_mode",
        (PURIFIER,),
        "self_clean",
        "When the ESP runs the self clean.",
        LEVOIT,
    ),
    (
        "datetime.auto_clean_time",
        (PURIFIER,),
        "self_clean",
        "The ESP's self clean time of day.",
        LEVOIT,
    ),
    (
        "number.auto_clean_after",
        (PURIFIER,),
        "self_clean",
        "Self clean after this much filter use.",
        LEVOIT,
    ),
    (
        "sensor.auto_clean_filter_used",
        (PURIFIER,),
        "self_clean",
        "Filter use since the last clean.",
        LEVOIT,
    ),
    # Info
    ("binary_sensor.cover_open", BOTH, "alerts", "On while the cover is open."),
    (
        "text_sensor.error_message",
        BOTH,
        "alerts",
        "An error the unit reports; empty or none without one.",
    ),
    ("text_sensor.mcu_version", BOTH, "info", "The MCU's firmware version.", LEVOIT),
    ("text_sensor.esp_version", BOTH, "info", "The levoit component's version.", LEVOIT),
    ("text_sensor.model", BOTH, "info", "The Levoit model id.", LEVOIT),
    # Humidifiers
    ("number.humidity_target", (HUMIDIFIER,), "target", "Target humidity, in %."),
    ("sensor.humidity", (HUMIDIFIER, THERMOSTAT), "hero", "Humidity, in %."),
    ("binary_sensor.humidifying", (HUMIDIFIER,), "hero", "On while the unit humidifies."),
    ("binary_sensor.dry_active", (HUMIDIFIER,), "dry", "On while the unit dries itself."),
    ("number.warm_level", (HUMIDIFIER,), "mist", "Warm mist: 0 off, then its levels."),
    (
        "number.mist_level",
        (HUMIDIFIER,),
        "mist",
        "The mist level to run at, where it is a number of its own (VeSync), not the fan's speed.",
    ),
    ("switch.auto_off", (HUMIDIFIER,), "target", "Turns off at the target."),
    ("binary_sensor.target_reached", (HUMIDIFIER,), "hero", "On at the target."),
    ("sensor.temperature", BOTH, "hero", "Temperature."),
    ("sensor.mist_level", (HUMIDIFIER,), "hero", "The mist level running now."),
    ("binary_sensor.water_tank_empty", (HUMIDIFIER,), "water", "On while the tank is empty."),
    ("binary_sensor.tank_removed", (HUMIDIFIER,), "water", "On while the tank is out."),
    (
        "light.nightlight",
        (HUMIDIFIER,),
        "night_light",
        "Night light: on, brightness and colour as it supports them.",
    ),
    (
        "number.nightlight_low",
        (HUMIDIFIER,),
        "night_light",
        "Brightness of the panel button's first step, in %.",
        LEVOIT,
    ),
    (
        "number.nightlight_high",
        (HUMIDIFIER,),
        "night_light",
        "Brightness of the panel button's second step, in %.",
        LEVOIT,
    ),
    ("select.scene", (HUMIDIFIER,), "night_light", "The light scene that runs, or Off.", LEVOIT),
    (
        "number.scene_minutes",
        (HUMIDIFIER,),
        "night_light",
        "How long the next scene runs, in minutes.",
        LEVOIT,
    ),
    ("select.auto_profile", (HUMIDIFIER,), "target", "Auto profile.", LEVOIT),
    ("select.humidity_subtype", (HUMIDIFIER,), "target", "Humidity mode subtype.", LEVOIT),
    (
        "text_sensor.reported_mode",
        (HUMIDIFIER,),
        "info",
        "The mode the MCU reports (LV600S).",
        LEVOIT,
    ),
    ("select.dry_level", (HUMIDIFIER,), "dry", "How long the unit dries itself."),
    ("switch.auto_dry_power_off", (HUMIDIFIER,), "dry", "Dry when turned off."),
    ("switch.auto_dry_water_empty", (HUMIDIFIER,), "dry", "Dry when the tank is empty."),
    ("switch.cleaning_reminder", (HUMIDIFIER,), "water", "Cleaning reminder on or off."),
    ("number.cleaning_interval", (HUMIDIFIER,), "water", "Cleaning reminder interval, in days."),
    ("binary_sensor.cleaning_due", (HUMIDIFIER,), "alerts", "On when cleaning is due."),
    ("button.cleaning_done", (HUMIDIFIER,), "water", "Marks the cleaning as done."),
    (
        "sensor.clean_progress",
        (HUMIDIFIER,),
        "water",
        "The cleaning progress the unit reports, in %.",
        LEVOIT,
    ),
    # Firmware update (Levoit ESPHome's update entity for Levoit devices)
    (
        "update.firmware",
        BOTH,
        "firmware",
        "An update entity (device_class firmware): installed and latest version,"
        " Install where supported.",
    ),
    (
        "binary_sensor.update_available",
        BOTH,
        "firmware",
        "On while an update is available (device_class update).",
    ),
    ("sensor.firmware_version", BOTH, "firmware", "The installed firmware version."),
    ("sensor.firmware_latest", BOTH, "firmware", "The latest firmware version."),
    ("button.firmware_install", BOTH, "firmware", "Starts the update (device_class update)."),
    # Thermostats: radiator valves, room thermostats, heating circuits, A/C units
    (
        "climate.climate",
        (THERMOSTAT,),
        "hero",
        "A climate entity: its mode (hvac_mode), what it does (hvac_action), its"
        " target, its own reading and its presets.",
    ),
    (
        "sensor.current_temperature",
        (THERMOSTAT,),
        "hero",
        "Its own temperature reading (device_class temperature), without a climate entity.",
    ),
    (
        "sensor.target_temperature",
        (THERMOSTAT,),
        "heating",
        "The target temperature, read only, without a climate entity.",
    ),
    (
        "number.target_temperature",
        (THERMOSTAT,),
        "heating",
        "The target temperature as a number, without a climate entity.",
    ),
    ("binary_sensor.heating", (THERMOSTAT,), "hero", "On while it heats (calls for heat)."),
    (
        "sensor.hvac_action",
        (THERMOSTAT,),
        "hero",
        "What it does: heating, cooling, idle or off, without a climate entity.",
    ),
    ("sensor.mode", (THERMOSTAT,), "hero", "The system's own mode: schedule, manual and so on."),
    (
        "binary_sensor.override",
        (THERMOSTAT,),
        "heating",
        "On while a target set by hand overrides the schedule.",
    ),
    (
        "sensor.override_until",
        (THERMOSTAT,),
        "heating",
        "When it goes back to the schedule (device_class timestamp).",
    ),
    ("switch.boost", (THERMOSTAT,), "boost", "Boost on or off, where it is no preset."),
    ("sensor.boost_remaining", (THERMOSTAT,), "boost", "Boost time left."),
    ("switch.eco", (THERMOSTAT,), "boost", "Eco on or off, where it is no preset."),
    (
        "binary_sensor.window_open",
        (THERMOSTAT,),
        "window",
        "On while the device itself sees an open window (device_class window).",
    ),
    ("switch.window_detection", (THERMOSTAT,), "window", "The device's window detection."),
    (
        "sensor.valve_position",
        (THERMOSTAT,),
        "valves",
        "How far the valve is open, in %.",
    ),
    ("sensor.battery", (THERMOSTAT,), "info", "Battery, in % (device_class battery)."),
)

# Per kind, the sets of roles of which a device needs one complete set.
REQUIRED: dict[str, tuple[tuple[str, ...], ...]] = {
    PURIFIER: (("fan.fan",),),
    HUMIDIFIER: (
        ("humidifier.humidifier",),
        ("fan.humidifier", "number.humidity_target"),
        # the Superior 6000S: its mist fan is "Fan"
        ("fan.fan", "number.humidity_target"),
    ),
    THERMOSTAT: (
        ("climate.climate",),
        # a system without a climate entity: its reading and its target
        ("sensor.current_temperature", "sensor.target_temperature"),
        ("sensor.current_temperature", "number.target_temperature"),
    ),
}


@dataclass(frozen=True)
class Option:
    """Model behaviour that is no role: a flag (off by default) or one of a few values."""

    key: str
    kinds: tuple[str, ...]
    meaning: str
    values: tuple[Any, ...] = (False, True)
    default: Any = False

    @property
    def flag(self) -> bool:
        """True for an on / off option."""
        return self.values == (False, True)

    def takes(self, value: Any) -> bool:
        """Whether the value is one of the option's (True is no 1, nor 1 True)."""
        if self.flag:
            return isinstance(value, bool)
        return not isinstance(value, bool) and value in self.values


# Options on the device, which a profile or a mapping sets. Levoit devices get
# them from their model.
OPTIONS: dict[str, Option] = {
    o.key: o
    for o in (
        Option(
            "top_speed_turbo",
            BOTH,
            "The highest speed is named Turbo (Eleva 300X, Everest Air).",
        ),
        Option(
            "timer_needs_power",
            BOTH,
            "A timer can be set only while the unit is on (OasisMist 450S, Classic 300S,"
            " NeoClassic 650S, Vital Pet Pro).",
        ),
        Option(
            "type",
            (THERMOSTAT,),
            "How a room uses it: heating, or an A/C unit, which the room controls."
            " A/C where the climate entity can cool, dry or fan, else heating.",
            ("heating", "ac"),
            "heating",
        ),
        Option(
            "room_level",
            (THERMOSTAT,),
            "It stands for a whole room (a room climate control, a wall thermostat),"
            " not one radiator.",
        ),
        Option(
            "target_step",
            (THERMOSTAT,),
            "The step of an A/C's - and +, in °C; none: the climate entity's own, else 0.5.",
            (None, 0.1, 0.5, 1),
            None,
        ),
    )
}


def options_of(kind: str) -> list[Option]:
    """The options a device of this kind can have, in contract order."""
    return [o for o in OPTIONS.values() if kind in o.kinds]


def default_options(kind: str, on: Iterable[str] = ()) -> dict[str, Any]:
    """Every option of a kind at its default, the flags in `on` on."""
    on = set(on)
    return {o.key: (o.key in on) if o.flag else o.default for o in options_of(kind)}


@dataclass(frozen=True)
class Feature:
    """A named group of optional roles with its own page section."""

    key: str
    name: str
    kinds: tuple[str, ...]
    main: tuple[str, ...]  # its main role: one of these shows the section
    others: tuple[str, ...]
    mappable: bool = True

    @property
    def roles(self) -> tuple[str, ...]:
        """Every role of the feature, the main ones first."""
        return (*self.main, *self.others)


FEATURES: dict[str, Feature] = {
    f.key: f
    for f in (
        Feature(
            "self_clean",
            "Self clean",
            (PURIFIER,),
            ("switch.self_clean",),
            ("sensor.self_clean_remaining", "binary_sensor.self_clean_paused"),
        ),
        Feature("vent_angle", "Vent angle", (PURIFIER,), ("number.vent_angle",), ()),
        Feature(
            "auto",
            "Automatic",
            (PURIFIER,),
            ("select.auto_mode",),
            (
                "number.auto_profile_room_size_input",
                "number.efficiency_room_size",
                "switch.adaptive_start",
                "switch.dynamic_manual",
            ),
            mappable=False,
        ),
        Feature(
            "sleep",
            "Sleep profile and quick clean",
            (PURIFIER,),
            ("select.sleep_preference",),
            (
                "number.sleep_minutes",
                "number.sleep_fan_level",
                "select.sleep_fan_speed",
                "switch.quick_clean",
                "number.quick_clean_minutes",
                "number.quick_clean_fan_level",
                "select.quick_clean_fan_speed",
                "switch.white_noise",
                "number.white_noise_minutes",
                "select.white_noise_fan_speed",
                "switch.daytime_enabled",
                "select.daytime_fan_mode",
                "number.daytime_fan_level",
                "select.daytime_work_mode",
            ),
            mappable=False,
        ),
        Feature(
            "quiet",
            "Quiet period",
            (PURIFIER,),
            ("switch.quiet_period",),
            (
                "select.quiet_trigger",
                "number.quiet_start",
                "number.quiet_end",
                "binary_sensor.quiet_active",
                "switch.dynamic_sleep",
            ),
            mappable=False,
        ),
        Feature("warm_mist", "Warm mist", (HUMIDIFIER,), ("number.warm_level",), ()),
        Feature(
            "drying",
            "Drying",
            (HUMIDIFIER,),
            ("binary_sensor.dry_active",),
            ("select.dry_level", "switch.auto_dry_power_off", "switch.auto_dry_water_empty"),
        ),
        Feature("night_light", "Night light", (HUMIDIFIER,), ("light.nightlight",), ()),
        Feature(
            "cleaning_reminder",
            "Cleaning reminder",
            (HUMIDIFIER,),
            ("switch.cleaning_reminder",),
            ("number.cleaning_interval", "binary_sensor.cleaning_due", "button.cleaning_done"),
        ),
        Feature(
            "firmware",
            "Firmware update",
            BOTH,
            ("update.firmware", "binary_sensor.update_available"),
            ("sensor.firmware_version", "sensor.firmware_latest", "button.firmware_install"),
        ),
        # thermostats: a climate entity's boost and eco presets are its own,
        # and shown from it; these are for the devices with a switch
        Feature("boost", "Boost", (THERMOSTAT,), ("switch.boost",), ("sensor.boost_remaining",)),
        Feature("eco", "Eco", (THERMOSTAT,), ("switch.eco",), ()),
        Feature(
            "window_detection",
            "Window detection",
            (THERMOSTAT,),
            ("binary_sensor.window_open",),
            ("switch.window_detection",),
        ),
        Feature("child_lock", "Child lock", (THERMOSTAT,), ("switch.child_lock",), ()),
        Feature("valves", "Valve positions", (THERMOSTAT,), ("sensor.valve_position",), ()),
    )
}


def roles_of(kind: str, *, mappable_only: bool = False) -> list[Role]:
    """The roles a device of this kind can have, in contract order."""
    return [
        role
        for role in ROLES.values()
        if kind in role.kinds and (role.mappable or not mappable_only)
    ]


def missing_required(kind: str, controls: Mapping[str, str]) -> tuple[str, ...]:
    """The required roles a device lacks: none once one set of them is filled.

    Otherwise the set it is closest to says what is missing: fewest missing,
    then most filled, then the first.
    """
    options = REQUIRED[kind]
    missing = [tuple(key for key in option if key not in controls) for option in options]
    if any(not m for m in missing):
        return ()
    best = min(
        range(len(options)),
        key=lambda i: (len(missing[i]), len(missing[i]) - len(options[i]), i),
    )
    return missing[best]


def features_of(kind: str, controls: Mapping[str, str]) -> list[str]:
    """The features a device has: those whose main role is filled."""
    return [
        f.key
        for f in FEATURES.values()
        if kind in f.kinds and any(key in controls for key in f.main)
    ]


def _kinds_text(kinds: tuple[str, ...]) -> str:
    if kinds == ALL:
        return "all"
    if kinds == BOTH:
        return "both"
    return ", ".join(kinds)


def _value_text(value: Any) -> str:
    if value is None:
        return "none"
    if isinstance(value, bool):
        return "on" if value else "off"
    return f"`{value}`"


def _values_text(option: Option) -> str:
    return "on, off" if option.flag else ", ".join(_value_text(v) for v in option.values)


def markdown() -> str:
    """docs/contract.md: the tables above as a page."""
    out = [
        "# The contract",
        "",
        "<!-- made by scripts/contract_doc.py from contract.py: do not edit -->",
        "",
        "What a purifier, a humidifier and a thermostat are to Room Climate, role by",
        "role. A role is filled by one entity of the device. Levoit ESPHome devices fill",
        "them by entity name; profiles and mapping by hand fill the same roles. Roles",
        "marked *no* under Mappable configure Levoit firmware and stay with Levoit",
        "devices. A thermostat is a radiator valve, a room thermostat, a heating circuit",
        "or an A/C unit.",
    ]
    for kind in KINDS:
        sets = " or ".join(" with ".join(f"`{key}`" for key in option) for option in REQUIRED[kind])
        required = {key for option in REQUIRED[kind] for key in option}
        out += [
            "",
            f"## {kind.capitalize()}",
            "",
            f"Required: {sets}.",
            "",
            "| Role | Domain | Required | Section | Meaning | Mappable |",
            "|---|---|---|---|---|---|",
        ]
        out += [
            f"| `{r.key}` | {r.domain} | {'yes' if r.key in required else ''} | {r.section} "
            f"| {r.meaning} | {'yes' if r.mappable else 'no'} |"
            for r in roles_of(kind)
        ]
    out += [
        "",
        "## Features",
        "",
        "A feature is a named group of optional roles with its own section on the",
        "device page, shown once its main role is filled.",
        "",
        "| Feature | Kind | Main role | Other roles | Mappable |",
        "|---|---|---|---|---|",
    ]
    for f in FEATURES.values():
        kinds = _kinds_text(f.kinds)
        main = ", or ".join(f"`{key}`" for key in f.main)
        others = ", ".join(f"`{key}`" for key in f.others)
        out.append(f"| {f.name} | {kinds} | {main} | {others} | {'yes' if f.mappable else 'no'} |")
    out += [
        "",
        "## Options",
        "",
        "Model behaviour that is no role. A profile sets them, or the mapping.",
        "",
        "| Option | Kind | Values | Default | Meaning |",
        "|---|---|---|---|---|",
    ]
    out += [
        f"| `{o.key}` | {_kinds_text(o.kinds)} | {_values_text(o)} | {_value_text(o.default)} "
        f"| {o.meaning} |"
        for o in OPTIONS.values()
    ]
    out += ["", "## Sections", "", "| Section | On the device page |", "|---|---|"]
    out += [f"| {key} | {text} |" for key, text in SECTIONS.items()]
    return "\n".join(out) + "\n"
