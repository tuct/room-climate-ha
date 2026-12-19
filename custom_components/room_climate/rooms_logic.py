"""Rooms: the rules, without Home Assistant.

A room is a Home Assistant area with its purifiers and sensors. The sensors
of one type are combined into one value (by default the highest for air
quality, the average for the rest). The air-quality types (PM1, PM2.5, PM10,
the Levoit AQI level) each give an air quality from 0 to 3 (very good, good,
moderate, bad), and the worst type is the room's air quality. That is what the
air is like, and nothing else.

What the purifiers do is the room's level, 1 to 4, one for each air quality
(air_level): 1 for very good air up to 4 for bad. Each purifier runs at a step
between its lowest (Off, Sleep or a speed) and the profile's top
(purifier_step): Fast tops out at the purifier's highest speed, Normal one
speed below, Quiet two below. The level goes up at once and down one step per
hold time; without any air-quality value the room lets go and leaves the
purifiers as they are. In Manual the room runs at the level picked for it
(manual_level), from 1 to 4 over the whole range, or lets go without one.

The room also has a US AQI (0-500) from its PM2.5 and PM10, as the EPA
defines it, over a 10-minute average (room_aqi, Smoother). It is shown only.

Humidity in Auto regulates on the room's humidity: how far it is below the
target gives a level 1-4 (hum_steps: 3, 6 and 10 % by default), and each
humidifier runs at a mist level between its lowest and highest for it (and a
warm mist setting per level), like a purifier's speeds. The humidifiers start
once the room is 2 % below the target and turn off when it reaches it; the
level goes up at once and down one step per hold time (HumidityKeeper).

Window, door and presence sensors are shown only: the room's windows (or
doors) are open while any of them is (window_state), and it is occupied while a presence
sensor is on and for its hold time after the last one goes off
(PresenceKeeper). Where the room detects open windows (window_detect), a
quick drop of its temperature or of its CO2 counts as an open window too
(WindowDetector).

Heating is shown only: the room's main thermostat (one, of type heating)
and its A/C units. The room is heating while a thermostat heats, cooling
while an A/C cools, else idle, or off while all of them are off
(room_heating). Their readings join the room's temperature sensors: a
climate entity's from its `current_temperature` attribute.
rooms.py runs this against Home Assistant states and services.
"""

from __future__ import annotations

from collections import deque
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from itertools import pairwise
import math
import re
from statistics import fmean, median
from typing import Any

PM1 = "pm1"
PM25 = "pm25"
PM10 = "pm10"
AQI = "aqi"  # Levoit air quality level 1-4 (very good to poor): air quality 0-3
TEMPERATURE = "temperature"
HUMIDITY = "humidity"
PRESSURE = "pressure"
CO2 = "co2"
VOC = "voc"
# the types that set the air-quality level; the others are shown only
AIR_TYPES = (PM1, PM25, PM10, AQI)
SENSOR_TYPES = (*AIR_TYPES, TEMPERATURE, HUMIDITY, PRESSURE, CO2, VOC)
THRESHOLD_TYPES = (PM1, PM25, PM10)
# on/off sensors: open while any window (or door) is, occupied while anyone is seen.
# Shown only: nothing in the room acts on them yet.
WINDOW = "window"
DOOR = "door"
PRESENCE = "presence"
BINARY_TYPES = (WINDOW, DOOR, PRESENCE)
ROOM_SENSOR_TYPES = (*SENSOR_TYPES, *BINARY_TYPES)
# A VOC index has no device class of its own: most have none (a Levoit
# purifier's TVOC) or "aqi" (Sensirion's SGP4x and SEN6x). Such a sensor is
# VOC by its name, unless the name says it is a level or an air quality
# made from it ("TVOC level", "AQI VOC").
VOC_NAME_CLASSES = (None, "aqi")
_VOC_WORD = re.compile(r"(?:^|[^a-z0-9])t?voc(?:[^a-z0-9]|$)")
_NOT_VOC_WORD = re.compile(r"(?:^|[^a-z0-9])(?:level|quality|aqi)(?:[^a-z0-9]|$)")


def voc_by_name(device_class: str | None, *names: str | None) -> bool:
    """A sensor without a VOC device class that is a VOC index: by its names."""
    if device_class not in VOC_NAME_CLASSES:
        return False
    text = " ".join(n.lower() for n in names if n)
    return bool(_VOC_WORD.search(text)) and not _NOT_VOC_WORD.search(text)


PRESENCE_HOLD_MAX = 240  # minutes
# an open window: the room's temperature this many °C lower within this many
# minutes; it stays open while the temperature keeps falling
WINDOW_DROP = 1.0
WINDOW_DROP_MIN = 5
# closed again: the temperature up this far from its lowest, or not lower by
# WINDOW_FALL for WINDOW_STABLE_MIN minutes
WINDOW_RISE = 0.3
WINDOW_FALL = 0.1
WINDOW_STABLE_MIN = 5
# the same from the room's CO2: 150 ppm lower within WINDOW_DROP_MIN minutes;
# closed once it is 50 ppm above its lowest, or has not fallen 20 ppm further
CO2_WINDOW_DROP = 150
CO2_WINDOW_RISE = 50
CO2_WINDOW_FALL = 20
# a value changing fast, shown on the room's page: per type the minutes it
# looks back, the change it takes, and for PM2.5 also a share of its value
TRENDS: dict[str, tuple[int, float, float]] = {
    TEMPERATURE: (15, 0.5, 0.0),
    HUMIDITY: (15, 5.0, 0.0),
    PM25: (10, 5.0, 0.25),
}
# earlier versions also had the Eleva's 0-500 index; a stored one is dropped
LEGACY_TYPES = ("aqi_index",)

SOURCE_AUTO = "auto"  # picked from a member
SOURCE_MANUAL = "manual"  # added by the user

# air quality: hands off, or Auto in one of three profiles
AQ_MANUAL = "manual"  # the room lets go: each purifier runs as it is set
AQ_QUIET = "quiet"  # up to two speeds below the highest, never below Sleep
AQ_NORMAL = "normal"  # up to one speed below the highest
AQ_FAST = "fast"  # up to the highest
AQ_MODES = (AQ_MANUAL, AQ_QUIET, AQ_NORMAL, AQ_FAST)
AQ_PROFILES = (AQ_QUIET, AQ_NORMAL, AQ_FAST)
# how many speeds below a purifier's highest each profile tops out
PROFILE_DROP = {AQ_QUIET: 2, AQ_NORMAL: 1}
# a group's mode, before rooms: Auto became Normal, Manual (one level) Manual
LEGACY_AUTO = "auto"

# humidity: hands off, or Auto on the room's humidity
HUM_MANUAL = "manual"
HUM_AUTO = "auto"
HUM_MODES = (HUM_MANUAL, HUM_AUTO)
HUM_TARGET = (30, 70)  # the target's range, in %
HUM_START = 2.0  # the humidifiers start this far below the target (fixed)
HUM_MAX_LEVEL = 4  # humidity levels 1-4
DEFAULT_HUM_STEPS = (3.0, 6.0, 10.0)  # % below the target where levels 2, 3, 4 start
HUM_STEPS_MAX = 30
WARM_LEVELS = 3  # warm mist: off, 1, 2 or 3
DEFAULT_WARM = (0, 1, 2, 3)  # per level 1-4

# where the levels' thresholds come from
LEVELS_THRESHOLDS = "thresholds"  # the room's own, per type
LEVELS_AQI = "aqi"  # the US AQI's categories, see AQI_THRESHOLDS
LEVELS_FROM = (LEVELS_THRESHOLDS, LEVELS_AQI)
# the room's AQI: calculated from PM2.5 and PM10 (US EPA), or the purifiers'
# own AQI index; on the AQI's categories it alone rates the air
AQI_FROM_CALCULATED = "calculated"
AQI_FROM_INDEX = "index"
AQI_FROM = (AQI_FROM_CALCULATED, AQI_FROM_INDEX)

# how the sensors of one type make one value
COMBINE_MAX = "max"
COMBINE_AVG = "avg"
COMBINE_MEDIAN = "median"
COMBINE_MIN = "min"
COMBINES = (COMBINE_MAX, COMBINE_AVG, COMBINE_MEDIAN, COMBINE_MIN)


def default_combine(kind: str) -> str:
    """The highest for air quality (the worst air counts), the average for the rest."""
    return COMBINE_MAX if kind in AIR_TYPES else COMBINE_AVG


# a member's steps: Off, Sleep (fans with that preset), then its speeds
STEP_OFF = "off"
STEP_SLEEP = "sleep"
type Step = int | str

# the air quality, 0-3: what the air is like
VERY_GOOD, GOOD, MODERATE, BAD = range(4)
# its words follow the room's AQI source (Room AQI from): the calculated US
# AQI's first four categories (its Very unhealthy and Hazardous count as
# Unhealthy), or the AQI index's four
CALCULATED_NAMES = ("Good", "Moderate", "Unhealthy for sensitive groups", "Unhealthy")
INDEX_NAMES = ("Very good", "Good", "Moderate", "Poor")
MAX_AIR_QUALITY = BAD
# the room's level, 1-4: what the purifiers do; 0 lets go
MAX_LEVEL = 4
MAX_FAN_SPEEDS = 10
DEFAULT_SPEEDS = 4  # a fan whose speeds are unknown
LEGACY_MAX_SPEED = 4  # a group's top speed, before rooms

# Where good, moderate and bad air (levels 2, 3 and 4) start per sensor type,
# in µg/m³; below the first it is very good. PM2.5 as the Levoit AQI ring
# (very good to 12, good to 35, moderate to 55), PM10 as the US AQI bands.
DEFAULT_THRESHOLDS: dict[str, tuple[float, ...]] = {
    PM1: (12, 35, 55),
    PM25: (12, 35, 55),
    PM10: (55, 155, 255),
}
THRESHOLD_COUNT = MAX_AIR_QUALITY
# from the US AQI: Good is very good, Moderate good, Unhealthy for sensitive
# groups moderate, Unhealthy and worse bad (PM2.5 as revised in 2024)
AQI_THRESHOLDS: dict[str, tuple[float, ...]] = {
    PM25: (9.1, 35.5, 55.5),
    PM10: (55, 155, 255),
}

ERR_INVALID = "invalid"
ERR_MEMBERS = "members"
ERR_THRESHOLDS = "thresholds"
ERR_AREA = "area"


class RoomError(ValueError):
    """A room config that cannot be saved."""

    def __init__(self, code: str, message: str) -> None:
        """Initialize."""
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class RoomSensor:
    """A sensor of a room: an entity's state, or one of its attributes."""

    entity_id: str
    type: str
    source: str = SOURCE_AUTO
    attribute: str | None = None  # a climate entity's current_temperature

    def as_dict(self) -> dict[str, Any]:
        """As saved: the attribute only when it is one."""
        data = {"entity_id": self.entity_id, "type": self.type, "source": self.source}
        if self.attribute:
            data["attribute"] = self.attribute
        return data


@dataclass(frozen=True)
class Rise:
    """Rising fast: a PM2.5 climb this big within the window counts as bad air."""

    enabled: bool = True
    pm25: float = 20
    window_min: int = 5


@dataclass(frozen=True)
class WindowDetect:
    """An open window from a quick drop of the room's temperature, or of its CO2.

    Open once the temperature falls WINDOW_DROP °C (the CO2 CO2_WINDOW_DROP
    ppm) within WINDOW_DROP_MIN minutes; closed once it is stable or rises
    again. Each on or off; nothing else to set.
    """

    temperature: bool = False
    co2: bool = False

    @property
    def enabled(self) -> bool:
        """Whether the room detects open windows at all."""
        return self.temperature or self.co2

    def as_dict(self) -> dict[str, Any]:
        """As saved."""
        return {"enabled": self.enabled, "temperature": self.temperature, "co2": self.co2}


@dataclass(frozen=True)
class MemberSpeeds:
    """A purifier's range in the room: level 1 runs at lowest; Fast tops out at highest."""

    lowest: Step = 1  # STEP_OFF, STEP_SLEEP or a speed
    highest: int | None = None  # None: its fastest speed

    def as_dict(self) -> dict[str, Any]:
        """As saved."""
        return {"lowest": self.lowest, "highest": self.highest}


DEFAULT_MEMBER_SPEEDS = MemberSpeeds()


@dataclass(frozen=True)
class RoomConfig:
    """One room, as saved.

    `name` is kept for a room without an area (a group moved over); a room
    with an area takes the area's name.
    """

    id: str
    name: str
    purifiers: tuple[str, ...]
    area_id: str | None = None
    enabled: bool = True  # the air control: off turns the purifiers off
    sensors: tuple[RoomSensor, ...] = ()
    removed_sensors: tuple[str, ...] = ()
    combine: Mapping[str, str] = field(
        default_factory=lambda: {kind: default_combine(kind) for kind in SENSOR_TYPES}
    )
    thresholds: Mapping[str, tuple[float, ...]] = field(
        default_factory=lambda: dict(DEFAULT_THRESHOLDS)
    )
    levels_from: str = LEVELS_THRESHOLDS
    aqi_from: str = AQI_FROM_CALCULATED
    rise: Rise = Rise()
    hold_min: int = 2
    turn_on: bool = True
    respect_manual: bool = True
    manual_pause_min: int = 30
    aq_mode: str = AQ_NORMAL
    # Auto's profile, kept while in Manual: Auto goes back to it
    aq_profile: str = AQ_NORMAL
    # Manual: the level the purifiers run at, 1-4 (None: each runs as it is set)
    manual_level: int | None = None
    # per purifier: its lowest and highest step (absent: speed 1 to its fastest)
    member_speeds: Mapping[str, MemberSpeeds] = field(default_factory=dict)
    # humidity: humidifier entities (Room Climate's, or any on/off entity)
    humidifiers: tuple[str, ...] = ()
    hum_enabled: bool = True  # the humidity control: off turns the humidifiers off
    hum_mode: str = HUM_AUTO
    # Manual: the level the humidifiers run at, 1-4 (None: each runs as it is set)
    hum_manual_level: int | None = None
    hum_target: int = 50
    hum_steps: tuple[float, ...] = DEFAULT_HUM_STEPS
    # per humidifier: its lowest and highest mist (absent: mist 1 to its highest)
    mist_ranges: Mapping[str, MemberSpeeds] = field(default_factory=dict)
    # per humidifier with warm mist: its warm setting for humidity levels 1-4
    warm_levels: Mapping[str, tuple[int, ...]] = field(default_factory=dict)
    hum_hold_min: int = 2
    hum_turn_on: bool = True
    hum_respect_manual: bool = True
    hum_manual_pause_min: int = 30
    # presence: still occupied this long after the last sensor went off
    presence_hold_min: int = 1
    # an open window from a quick drop of the temperature
    window_detect: WindowDetect = WindowDetect()
    # heating, shown only: the main thermostat and the A/C units (device ids)
    thermostat: str | None = None
    ac_units: tuple[str, ...] = ()

    def speeds_of(self, member: str) -> MemberSpeeds:
        """A purifier's range (the default when it has none)."""
        return self.member_speeds.get(member, DEFAULT_MEMBER_SPEEDS)

    def mist_of(self, humidifier: str) -> MemberSpeeds:
        """A humidifier's mist range (the default when it has none)."""
        return self.mist_ranges.get(humidifier, DEFAULT_MEMBER_SPEEDS)

    def warm_of(self, humidifier: str, level: int) -> int:
        """A humidifier's warm mist setting at a level (1-4)."""
        warm = self.warm_levels.get(humidifier, DEFAULT_WARM)
        return warm[min(max(level, 1), HUM_MAX_LEVEL) - 1]

    def thresholds_for(self, kind: str) -> tuple[float, ...]:
        """Where good, moderate and bad air start for a PM type: the room's, or the AQI's."""
        if self.levels_from == LEVELS_AQI and kind in AQI_THRESHOLDS:
            return AQI_THRESHOLDS[kind]
        return self.thresholds[kind]

    def as_dict(self) -> dict[str, Any]:
        """The config as saved and sent to the panel."""
        return {
            "id": self.id,
            "name": self.name,
            "area_id": self.area_id,
            "enabled": self.enabled,
            "purifiers": list(self.purifiers),
            "sensors": [s.as_dict() for s in self.sensors],
            "removed_sensors": list(self.removed_sensors),
            "combine": dict(self.combine),
            "thresholds": {t: list(self.thresholds[t]) for t in THRESHOLD_TYPES},
            "levels_from": self.levels_from,
            "aqi_from": self.aqi_from,
            "rise": {
                "enabled": self.rise.enabled,
                "pm25": self.rise.pm25,
                "window_min": self.rise.window_min,
            },
            "hold_min": self.hold_min,
            "turn_on": self.turn_on,
            "respect_manual": self.respect_manual,
            "manual_pause_min": self.manual_pause_min,
            "aq_mode": self.aq_mode,
            "aq_profile": self.aq_mode if self.aq_mode in AQ_PROFILES else self.aq_profile,
            "manual_level": self.manual_level,
            "member_speeds": {m: s.as_dict() for m, s in self.member_speeds.items()},
            "humidifiers": list(self.humidifiers),
            "hum_enabled": self.hum_enabled,
            "hum_mode": self.hum_mode,
            "hum_manual_level": self.hum_manual_level,
            "hum_target": self.hum_target,
            "hum_steps": list(self.hum_steps),
            "mist_ranges": {h: s.as_dict() for h, s in self.mist_ranges.items()},
            "warm_levels": {h: list(w) for h, w in self.warm_levels.items()},
            "hum_hold_min": self.hum_hold_min,
            "hum_turn_on": self.hum_turn_on,
            "hum_respect_manual": self.hum_respect_manual,
            "hum_manual_pause_min": self.hum_manual_pause_min,
            "presence_hold_min": self.presence_hold_min,
            "window_detect": self.window_detect.as_dict(),
            "thermostat": self.thermostat,
            "ac_units": list(self.ac_units),
        }


def _int(data: Mapping[str, Any], key: str, default: int, low: int, high: int) -> int:
    value = data.get(key, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != int(value):
        raise RoomError(ERR_INVALID, f"{key} must be a whole number")
    if not low <= value <= high:
        raise RoomError(ERR_INVALID, f"{key} must be {low} to {high}")
    return int(value)


def _number(data: Mapping[str, Any], key: str, default: float) -> float:
    value = data.get(key, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
        raise RoomError(ERR_INVALID, f"{key} must be a number of 0 or more")
    return value


def _bool(data: Mapping[str, Any], key: str, default: bool) -> bool:
    value = data.get(key, default)
    if not isinstance(value, bool):
        raise RoomError(ERR_INVALID, f"{key} must be true or false")
    return value


def _level(data: Mapping[str, Any], key: str) -> int | None:
    """A level picked in Manual, 1 to MAX_LEVEL, or None (none picked)."""
    if data.get(key) is None:
        return None
    return _int(data, key, 1, 1, MAX_LEVEL)


def _choice(data: Mapping[str, Any], key: str, default: str, choices: Iterable[str]) -> str:
    value = data.get(key, default)
    if value not in choices:
        raise RoomError(ERR_INVALID, f"{key} must be one of {', '.join(choices)}")
    return value


def _thresholds(data: Any, *, group: bool = False) -> dict[str, tuple[float, ...]]:
    """Where good, moderate and bad air start per PM type.

    Rooms saved by 0.2 to 0.4 kept a fourth value, where hazardous air
    started: it is dropped. A purifier group (before rooms) kept 4, the first
    where it started at all: that one is dropped instead.
    """
    if data is None:
        data = {}
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, "thresholds must be per sensor type")
    result: dict[str, tuple[float, ...]] = {}
    for kind in THRESHOLD_TYPES:
        values = data.get(kind, DEFAULT_THRESHOLDS[kind])
        if isinstance(values, list | tuple) and len(values) == THRESHOLD_COUNT + 1:
            values = values[1:] if group and kind in data else values[:THRESHOLD_COUNT]
        if (
            not isinstance(values, (list, tuple))
            or len(values) != THRESHOLD_COUNT
            or any(isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0 for v in values)
        ):
            raise RoomError(
                ERR_INVALID, f"thresholds.{kind} must be {THRESHOLD_COUNT} numbers of 0 or more"
            )
        if any(b < a for a, b in pairwise(values)):
            raise RoomError(ERR_THRESHOLDS, f"thresholds.{kind} must rise from good to bad")
        result[kind] = tuple(values)
    return result


def _combine(data: Any) -> dict[str, str]:
    if data is None:
        data = {}
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, "combine must be per sensor type")
    return {kind: _choice(data, kind, default_combine(kind), COMBINES) for kind in SENSOR_TYPES}


def _sensors(data: Any) -> tuple[RoomSensor, ...]:
    if data is None:
        return ()
    if not isinstance(data, (list, tuple)):
        raise RoomError(ERR_INVALID, "sensors must be a list")
    sensors: list[RoomSensor] = []
    seen: set[str] = set()
    for item in data:
        if not isinstance(item, Mapping) or not isinstance(item.get("entity_id"), str):
            raise RoomError(ERR_INVALID, "each sensor needs an entity_id")
        if item.get("type") in LEGACY_TYPES:
            continue
        kind = _choice(item, "type", "", ROOM_SENSOR_TYPES)
        source = _choice(item, "source", SOURCE_MANUAL, (SOURCE_AUTO, SOURCE_MANUAL))
        attribute = item.get("attribute") or None
        if attribute is not None and (not isinstance(attribute, str) or len(attribute) > 64):
            raise RoomError(ERR_INVALID, "a sensor's attribute must be text")
        if item["entity_id"] in seen:
            continue
        seen.add(item["entity_id"])
        sensors.append(RoomSensor(item["entity_id"], kind, source, attribute))
    return tuple(sensors)


def _entity_ids(data: Any, key: str) -> tuple[str, ...]:
    if data is None:
        return ()
    if not isinstance(data, (list, tuple)) or not all(isinstance(e, str) for e in data):
        raise RoomError(ERR_INVALID, f"{key} must be a list of entity ids")
    return tuple(dict.fromkeys(data))


def _member_range(member: str, data: Any) -> MemberSpeeds:
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, f"member_speeds.{member} must have lowest and highest")
    lowest = data.get("lowest", DEFAULT_MEMBER_SPEEDS.lowest)
    if lowest not in (STEP_OFF, STEP_SLEEP):
        lowest = _int(data, "lowest", 1, 1, MAX_FAN_SPEEDS)
    highest = data.get("highest")
    if highest is not None:
        highest = _int(data, "highest", MAX_FAN_SPEEDS, 1, MAX_FAN_SPEEDS)
    if isinstance(lowest, int) and highest is not None and lowest > highest:
        raise RoomError(ERR_INVALID, f"{member}: the lowest speed is above the highest")
    return MemberSpeeds(lowest, highest)


def _member_speeds(data: Mapping[str, Any], members: Iterable[str]) -> dict[str, MemberSpeeds]:
    """Per-member ranges, for members of the group only.

    Earlier versions had a group max speed and a highest speed per member
    (member_max_speed); a purifier's top speed was the lower of the two.
    """
    raw = data.get("member_speeds")
    if raw is None:
        max_speed = _int(data, "max_speed", LEGACY_MAX_SPEED, 1, LEGACY_MAX_SPEED)
        limits = data.get("member_max_speed")
        limits = limits if isinstance(limits, Mapping) else {}
        result: dict[str, MemberSpeeds] = {}
        for member in members:
            limit = limits.get(member)
            top = min(limit, max_speed) if isinstance(limit, int) else max_speed
            if top < LEGACY_MAX_SPEED or isinstance(limit, int):
                result[member] = MemberSpeeds(1, max(1, top))
        return result
    if not isinstance(raw, Mapping):
        raise RoomError(ERR_INVALID, "member_speeds must be per purifier")
    ranges = {m: _member_range(m, raw[m]) for m in members if m in raw}
    return {m: r for m, r in ranges.items() if r != DEFAULT_MEMBER_SPEEDS}


def _hum_steps(data: Any) -> tuple[float, ...]:
    """Where humidity levels 2, 3 and 4 start, in % below the target."""
    if data is None:
        return DEFAULT_HUM_STEPS
    if (
        not isinstance(data, (list, tuple))
        or len(data) != HUM_MAX_LEVEL - 1
        or any(
            isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 < v <= HUM_STEPS_MAX
            for v in data
        )
    ):
        raise RoomError(
            ERR_INVALID, f"hum_steps must be {HUM_MAX_LEVEL - 1} numbers from 1 to {HUM_STEPS_MAX}"
        )
    if any(b <= a for a, b in pairwise(data)):
        raise RoomError(ERR_THRESHOLDS, "hum_steps must rise from level 2 to 4")
    return tuple(float(v) for v in data)


def _mist_ranges(data: Any, humidifiers: Iterable[str]) -> dict[str, MemberSpeeds]:
    """Per-humidifier mist ranges, for the room's humidifiers only."""
    if data is None:
        return {}
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, "mist_ranges must be per humidifier")
    ranges = {h: _member_range(h, data[h]) for h in humidifiers if h in data}
    return {h: r for h, r in ranges.items() if r != DEFAULT_MEMBER_SPEEDS}


def _warm_levels(data: Any, humidifiers: Iterable[str]) -> dict[str, tuple[int, ...]]:
    """Per-humidifier warm mist for levels 1-4 (0 off, 1-3 warm)."""
    if data is None:
        return {}
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, "warm_levels must be per humidifier")
    result: dict[str, tuple[int, ...]] = {}
    for humidifier in humidifiers:
        if (values := data.get(humidifier)) is None:
            continue
        if (
            not isinstance(values, (list, tuple))
            or len(values) != HUM_MAX_LEVEL
            or any(
                isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= WARM_LEVELS
                for v in values
            )
        ):
            raise RoomError(
                ERR_INVALID, f"warm_levels.{humidifier} must be {HUM_MAX_LEVEL} values of 0 to 3"
            )
        if tuple(values) != DEFAULT_WARM:
            result[humidifier] = tuple(values)
    return result


def _aq_mode(data: Mapping[str, Any]) -> str:
    """The air-quality mode; a group's mode (before rooms) is moved over.

    A group's Auto becomes Normal. Its Manual held one level; a room's Manual
    is hands off.
    """
    if "aq_mode" in data:
        return _choice(data, "aq_mode", AQ_NORMAL, AQ_MODES)
    mode = data.get("mode", LEGACY_AUTO)
    if mode == AQ_MANUAL:
        return AQ_MANUAL
    if mode == LEGACY_AUTO:
        return AQ_NORMAL
    raise RoomError(ERR_INVALID, "mode must be auto or manual")


def parse_config(data: Mapping[str, Any], *, check: bool = True) -> RoomConfig:
    """A room config from what the panel sends or the store holds.

    Raises RoomError. `check=False` lets an unfinished room through (the
    editor's preview, and what is stored). A group's config (before rooms)
    is read too: its `members` are the purifiers, its mode the profile.
    """
    area_id = data.get("area_id")
    if area_id is not None and not isinstance(area_id, str):
        raise RoomError(ERR_INVALID, "area_id must be text")
    name = data.get("name")
    if not isinstance(name, str):
        name = ""
    if check and not area_id and not name.strip():
        raise RoomError(ERR_AREA, "Pick the room's area")
    purifiers = _entity_ids(
        data["purifiers"] if "purifiers" in data else data.get("members"), "purifiers"
    )
    humidifiers = _entity_ids(data.get("humidifiers"), "humidifiers")
    rise = data.get("rise") or {}
    if not isinstance(rise, Mapping):
        raise RoomError(ERR_INVALID, "rise must be an object")
    detect = data.get("window_detect") or {}
    if not isinstance(detect, Mapping):
        raise RoomError(ERR_INVALID, "window_detect must be an object")
    thermostat = data.get("thermostat") or None
    if thermostat is not None and not isinstance(thermostat, str):
        raise RoomError(ERR_INVALID, "thermostat must be a device id")
    return RoomConfig(
        id=str(data.get("id") or ""),
        name=name.strip(),
        purifiers=purifiers,
        area_id=area_id or None,
        enabled=_bool(data, "enabled", True),
        sensors=_sensors(data.get("sensors")),
        removed_sensors=_entity_ids(data.get("removed_sensors"), "removed_sensors"),
        combine=_combine(data.get("combine")),
        thresholds=_thresholds(
            data.get("thresholds"), group="purifiers" not in data and "members" in data
        ),
        levels_from=_choice(data, "levels_from", LEVELS_THRESHOLDS, LEVELS_FROM),
        aqi_from=_choice(data, "aqi_from", AQI_FROM_CALCULATED, AQI_FROM),
        rise=Rise(
            enabled=_bool(rise, "enabled", True),
            pm25=_number(rise, "pm25", Rise.pm25),
            window_min=_int(rise, "window_min", Rise.window_min, 1, 60),
        ),
        hold_min=_int(data, "hold_min", 2, 0, 240),
        turn_on=_bool(data, "turn_on", True),
        respect_manual=_bool(data, "respect_manual", True),
        manual_pause_min=_int(data, "manual_pause_min", 30, 1, 1440),
        aq_mode=(aq_mode := _aq_mode(data)),
        aq_profile=(
            aq_mode
            if aq_mode in AQ_PROFILES
            else _choice(data, "aq_profile", AQ_NORMAL, AQ_PROFILES)
        ),
        # a group's Manual held a level of its own (1-5): a room's starts with none
        manual_level=_level(data, "manual_level") if "aq_mode" in data else None,
        member_speeds=_member_speeds(data, purifiers),
        humidifiers=humidifiers,
        hum_enabled=_bool(data, "hum_enabled", True),
        hum_mode=_choice(data, "hum_mode", HUM_AUTO, HUM_MODES),
        hum_manual_level=_level(data, "hum_manual_level"),
        hum_target=_int(data, "hum_target", 50, *HUM_TARGET),
        hum_steps=_hum_steps(data.get("hum_steps")),
        mist_ranges=_mist_ranges(data.get("mist_ranges"), humidifiers),
        warm_levels=_warm_levels(data.get("warm_levels"), humidifiers),
        hum_hold_min=_int(data, "hum_hold_min", 2, 0, 240),
        hum_turn_on=_bool(data, "hum_turn_on", True),
        hum_respect_manual=_bool(data, "hum_respect_manual", True),
        hum_manual_pause_min=_int(data, "hum_manual_pause_min", 30, 1, 1440),
        presence_hold_min=_int(data, "presence_hold_min", 1, 0, PRESENCE_HOLD_MAX),
        window_detect=WindowDetect(
            # "enabled" alone (before 0.4): both; earlier settings (drop,
            # window_min, max_min, keep_min) are dropped
            temperature=_bool(detect, "temperature", _bool(detect, "enabled", False)),
            co2=_bool(detect, "co2", _bool(detect, "enabled", False)),
        ),
        thermostat=thermostat,
        ac_units=tuple(a for a in _entity_ids(data.get("ac_units"), "ac_units") if a != thermostat),
    )


def merge_sensors(
    auto: Iterable[RoomSensor],
    chosen: Iterable[RoomSensor],
    removed: Iterable[str],
) -> tuple[RoomSensor, ...]:
    """The room's sensors: its devices' (minus removed ones), then the user's own.

    Auto sensors of former devices drop out; ones the user added stay.
    """
    removed_ids = set(removed)
    result: dict[str, RoomSensor] = {}
    for sensor in auto:
        if sensor.entity_id not in removed_ids:
            result.setdefault(
                sensor.entity_id,
                RoomSensor(sensor.entity_id, sensor.type, attribute=sensor.attribute),
            )
    for sensor in chosen:
        if sensor.source == SOURCE_MANUAL and sensor.entity_id not in result:
            result[sensor.entity_id] = sensor
    return tuple(result.values())


def speed_count(percentage_step: Any) -> int:
    """A fan's number of speeds from its percentage step (100 / step)."""
    try:
        step = float(percentage_step)
    except (TypeError, ValueError):
        return DEFAULT_SPEEDS
    if step <= 0:
        return DEFAULT_SPEEDS
    return max(1, round(100 / step))


def member_ladder(speeds: int, has_sleep: bool) -> list[Step]:
    """A member's steps, slowest first: Off, Sleep (if it has it), speeds 1 to N."""
    return [STEP_OFF, *([STEP_SLEEP] if has_sleep else []), *range(1, max(1, speeds) + 1)]


def _step_value(step: Step) -> int:
    """A step's speed, doubled to stay whole: Off 0, Sleep 1 (speed 0.5), speed n 2n."""
    if step == STEP_OFF:
        return 0
    if step == STEP_SLEEP:
        return 1
    return 2 * int(step)


def air_level(quality: int | None) -> int:
    """The room's level (1-4) for an air quality (0-3), the same in every profile.

    Very good air is level 1, bad 4; the profile only sets how fast
    the purifiers run at the top (purifier_step). No air quality (None) is
    level 0: the room lets go.
    """
    if quality is None:
        return 0
    return min(max(quality, VERY_GOOD), MAX_AIR_QUALITY) + 1


def _member_steps(ladder: list[Step], has_sleep: bool, rng: MemberSpeeds, high: Step) -> list[Step]:
    """A member's steps from its lowest to `high`, slowest first.

    A range the device cannot do is narrowed: Sleep without a Sleep preset is
    speed 1, a lowest step above `high` is `high`.
    """
    low: Step = rng.lowest
    if low == STEP_SLEEP and not has_sleep:
        low = 1
    if low not in ladder:
        low = high
    if ladder.index(low) > ladder.index(high):
        low = high
    return ladder[ladder.index(low) : ladder.index(high) + 1]


def _spread(steps: list[Step], level: int, levels: int) -> Step:
    """The step for a level (1 to `levels`) over steps from the lowest to the top.

    Level 1 runs at the lowest step and the last level at the top. With as
    many steps as levels or fewer, each level takes the next step and the
    rest the top (1..3 over 4 levels: 1, 2, 3, 3). With more, the levels in
    between are spread evenly by speed, Sleep counting as 0.5, and rounded up
    to a step (1..9: 1, 4, 7, 9).
    """
    index = min(max(level, 1), levels) - 1
    if len(steps) <= levels:
        return steps[min(index, len(steps) - 1)]
    # the step at or above lowest + index * (top - lowest) / (levels - 1)
    v0, v1, gaps = _step_value(steps[0]), _step_value(steps[-1]), levels - 1
    target = v0 * gaps + index * (v1 - v0)
    return next(step for step in steps if _step_value(step) * gaps >= target)


def purifier_step(
    level: int, speeds: int, has_sleep: bool, rng: MemberSpeeds, aq_mode: str = AQ_FAST
) -> Step | None:
    """A purifier's step for a room level (1-4); None at level 0 (let go).

    Level 1 (good air) runs at its lowest step (Off, Sleep or a speed),
    level 4 (unhealthy air) at the profile's top: Fast the purifier's highest speed,
    Normal one speed below, Quiet two below (never below Sleep, or speed 1
    without it). Levels 2 and 3 are spread between, as a humidifier's mist
    (_spread). A Core600S from speed 1 (Sleep and speeds 1-4): Quiet 1, 2, 2,
    2; Normal 1, 2, 3, 3; Fast 1, 2, 3, 4. Manual (its level, or a speed set
    on the room's fan) runs the whole range, as Fast.
    """
    if level <= 0:
        return None
    ladder = member_ladder(speeds, has_sleep)
    fastest = int(ladder[-1])
    top = min(rng.highest or fastest, fastest) - PROFILE_DROP.get(aq_mode, 0)
    high: Step = top if top >= 1 else (STEP_SLEEP if has_sleep else 1)
    return _spread(_member_steps(ladder, has_sleep, rng, high), level, MAX_LEVEL)


def room_speed(level: int, aq_mode: str) -> int:
    """The room's speed (1-4) for its level: the level after its mode; 0 at level 0.

    The room runs like one purifier of four speeds, which its purifiers follow
    on their own speeds (purifier_step): Fast 1, 2, 3, 4; Normal 1, 2, 3, 3;
    Quiet 1, 2, 2, 2. Manual runs the whole range: its speed is its level.
    """
    step = purifier_step(level, MAX_LEVEL, False, MemberSpeeds(), aq_mode)
    return int(step) if step is not None else 0


def member_step(
    level: int, speeds: int, has_sleep: bool, rng: MemberSpeeds, levels: int
) -> Step | None:
    """A humidifier's mist step for a humidity level (1 to `levels`); None at 0.

    Level 1 runs at the lowest step and the last level at the highest. With
    as many steps in the range as levels or fewer, each level takes the next
    step and the rest the highest (1..3 over 4 levels: 1, 2, 3, 3). With
    more, the levels in between are spread evenly by speed, Sleep counting as
    0.5, and rounded up to a step (1..9: 1, 4, 7, 9). Speeds above its
    fastest are its fastest.
    """
    if level <= 0:
        return None
    ladder = member_ladder(speeds, has_sleep)
    fastest = int(ladder[-1])
    steps = _member_steps(ladder, has_sleep, rng, min(rng.highest or fastest, fastest))
    return _spread(steps, level, levels)


def type_level(config: RoomConfig, kind: str, value: float) -> int:
    """The air quality, 0-3, an air-quality value of this type gives.

    The Levoit AQI level 1-4 (very good to poor) is 0-3. A PM value is the
    number of the type's thresholds it meets.
    """
    if kind == AQI:
        return min(max(round(value), 1), 4) - 1
    return sum(1 for threshold in config.thresholds_for(kind) if value >= threshold)


def combine(values: Sequence[float], how: str) -> float:
    """One value from a type's sensors."""
    if how == COMBINE_MIN:
        return min(values)
    if how == COMBINE_AVG:
        return fmean(values)
    if how == COMBINE_MEDIAN:
        return median(values)
    return max(values)


@dataclass(frozen=True)
class Reading:
    """A room sensor's state now; value None while it has no number."""

    entity_id: str
    type: str
    value: float | None


@dataclass(frozen=True)
class TypeValue:
    """A sensor type's combined value, its spread and (air quality) its level."""

    type: str
    value: float
    level: int | None  # air quality only
    how: str  # the combine used; it makes no difference with one sensor
    sensors: tuple[str, ...]  # the sensors with a number
    top: str  # the sensor with the highest value
    min: float = 0
    max: float = 0
    avg: float = 0


def type_values(config: RoomConfig, readings: Iterable[Reading]) -> list[TypeValue]:
    """Per sensor type with a number: its value, combined as the room says."""
    by_type: dict[str, list[Reading]] = {}
    for reading in readings:
        if reading.value is not None and reading.type in SENSOR_TYPES:
            by_type.setdefault(reading.type, []).append(reading)
    result: list[TypeValue] = []
    for kind in SENSOR_TYPES:
        if not (found := by_type.get(kind)):
            continue
        how = config.combine.get(kind, default_combine(kind))
        numbers = [r.value for r in found if r.value is not None]
        value = combine(numbers, how)
        top = max(found, key=lambda r: r.value or 0)
        result.append(
            TypeValue(
                type=kind,
                value=value,
                level=type_level(config, kind, value) if kind in AIR_TYPES else None,
                how=how,
                sensors=tuple(r.entity_id for r in found),
                top=top.entity_id,
                min=min(numbers),
                max=max(numbers),
                avg=fmean(numbers),
            )
        )
    return result


def _sensor_levels(config: RoomConfig, readings: Iterable[Reading]) -> dict[str, int]:
    """Each air-quality sensor's own level, as if it were alone."""
    return {
        r.entity_id: type_level(config, r.type, r.value)
        for r in readings
        if r.value is not None and r.type in AIR_TYPES
    }


def _rated(config: RoomConfig, types: list[TypeValue]) -> list[TypeValue]:
    """The types that rate the air: the room AQI's source.

    Calculated: the particles, all of them on the room's thresholds, PM2.5
    and PM10 on the US AQI's categories. Index: the AQI index of the room's
    sensors. The other one while the room has no value of its source.
    """
    if config.levels_from == LEVELS_AQI:
        calculated = [t for t in types if t.type in AQI_THRESHOLDS]
    else:
        calculated = [t for t in types if t.type != AQI]
    index = [t for t in types if t.type == AQI]
    if config.aqi_from == AQI_FROM_INDEX:
        return index or calculated
    return calculated or index


def quality_name(level: int | None, kind: str | None) -> str | None:
    """An air quality (0-3) in the words of what rated it: the AQI index or the calculated AQI."""
    if level is None:
        return None
    names = INDEX_NAMES if kind == AQI else CALCULATED_NAMES
    return names[min(level, len(names) - 1)]


def _worst(values: Iterable[TypeValue]) -> TypeValue | None:
    worst: TypeValue | None = None
    for value in values:
        if value.level is None:
            continue
        if worst is None or worst.level is None or value.level > worst.level:
            worst = value
    return worst


@dataclass(frozen=True)
class Evaluation:
    """What the sensors ask for now."""

    target: int  # the level, 1-5 in the room's profile; 0 without any air-quality value
    levels: dict[str, int]  # per air-quality sensor with a number, on its own
    types: tuple[TypeValue, ...]  # per sensor type with a number
    worst: TypeValue | None  # the type that sets the target
    rising: Reading | None  # a PM2.5 sensor climbing fast, if any
    usable: int  # air-quality sensors with a number
    # the air quality the level is for (bad rising fast); None without a value
    sensor_level: int | None = None


class History:
    """Recent readings per sensor, for the rising-fast rule."""

    def __init__(self) -> None:
        """Initialize."""
        self._samples: dict[str, deque[tuple[float, float]]] = {}

    def add(self, readings: Iterable[Reading], now: float, window_s: float) -> None:
        """Record the readings and forget what the window no longer needs.

        The newest sample from before the window stays: it is the value the
        sensor had when the window opened.
        """
        for reading in readings:
            if reading.value is None:
                continue
            samples = self._samples.setdefault(reading.entity_id, deque())
            if not samples or samples[-1] != (now, reading.value):
                samples.append((now, reading.value))
        start = now - window_s
        for entity_id in list(self._samples):
            samples = self._samples[entity_id]
            while len(samples) > 1 and samples[1][0] <= start:
                samples.popleft()

    def climb(self, entity_id: str, value: float) -> float:
        """How far the value is above the lowest one in the window."""
        samples = self._samples.get(entity_id)
        if not samples:
            return 0
        return value - min(v for _, v in samples)


@dataclass(frozen=True)
class AirQuality:
    """The room's air quality on its own thresholds."""

    level: int | None  # 0-4; None while no sensor has a number
    worst: TypeValue | None
    levels: dict[str, int]  # per sensor with a number, on its own
    types: tuple[TypeValue, ...] = ()  # per sensor type with a number


def air_quality(config: RoomConfig, readings: Iterable[Reading]) -> AirQuality:
    """The worst type's air quality, 0-4, on the room's thresholds.

    What the air is like, not what the room does: no hold time, no rising
    fast, no profile, and the same in Manual or when off.
    """
    readings = list(readings)
    types = type_values(config, readings)
    worst = _worst(_rated(config, types))
    return AirQuality(
        level=worst.level if worst else None,  # set: _worst skips types without one
        worst=worst,
        levels=_sensor_levels(config, readings),
        types=tuple(types),
    )


def evaluate(config: RoomConfig, readings: Iterable[Reading], history: History) -> Evaluation:
    """The level the sensors ask for (Auto), in the room's profile.

    Rising fast counts as bad air: level 4.
    """
    readings = list(readings)
    types = type_values(config, readings)
    worst = _worst(_rated(config, types))
    rising: Reading | None = None
    if config.rise.enabled:
        rising = next(
            (
                r
                for r in readings
                if r.type == PM25
                and r.value is not None
                and history.climb(r.entity_id, r.value) >= config.rise.pm25
            ),
            None,
        )
    sensor_level = MAX_AIR_QUALITY if rising is not None else (worst.level if worst else None)
    return Evaluation(
        target=air_level(sensor_level),
        sensor_level=sensor_level,
        levels=_sensor_levels(config, readings),
        types=tuple(types),
        worst=worst,
        rising=rising,
        usable=sum(1 for r in readings if r.value is not None and r.type in AIR_TYPES),
    )


class LevelKeeper:
    """The room's current level: up at once, down one level per hold time."""

    def __init__(self, level: int = 0, since: float | None = None) -> None:
        """Initialize; `since` None lets the next evaluation step down at once."""
        self.level = level
        self.since = since
        self.history = History()
        self._no_data_since: float | None = None

    def release(self) -> None:
        """Manual or off: no level; back in Auto the sensors' level is taken at once."""
        self.level = 0
        self.since = None
        self._no_data_since = None

    def step(
        self, config: RoomConfig, readings: list[Reading], now: float, *, now_level: bool = False
    ) -> Evaluation:
        """Evaluate the sensors and move the level (Auto mode).

        `now_level` (the editor's apply button) takes the sensors' level at
        once, down too, without waiting for the hold time.
        """
        self.history.add(readings, now, config.rise.window_min * 60)
        result = evaluate(config, readings, self.history)
        hold_s = config.hold_min * 60
        if result.usable == 0:
            # no numbers at all: hold the level for hold_min, then let go
            if self.level > 0:
                if self._no_data_since is None:
                    self._no_data_since = now
                if now - self._no_data_since >= hold_s:
                    self.level = 0
                    self.since = now
            return result
        self._no_data_since = None
        if result.target > self.level or (now_level and result.target != self.level):
            self.level = result.target
            self.since = now
        elif result.target < self.level and (self.since is None or now - self.since >= hold_s):
            self.level -= 1
            self.since = now
        elif self.since is None:
            self.since = now
        return result


# ---- humidity ----


def hum_level(deficit: float, steps: Sequence[float]) -> int:
    """The humidity level 1-4 for how far the room is below its target; 0 at or above it."""
    if deficit <= 0:
        return 0
    return 1 + sum(1 for step in steps if deficit >= step)


@dataclass(frozen=True)
class HumidityEvaluation:
    """What the room's humidity asks for now."""

    humidity: float | None  # the room's combined humidity; None without a value
    deficit: float | None  # % below the target (negative above it)
    target: int  # the level asked for: 0 off (reached, or not yet 2 % below)


class HumidityKeeper:
    """The room's humidity level: up at once, down one level per hold time.

    Off (0) at the target; from off, on again only once the room is 2 %
    below it, so the humidifiers don't switch on and off around the target.
    Without a humidity value it holds the level for one hold time, then lets
    go (`released`).
    """

    def __init__(self) -> None:
        """Initialize."""
        self.level = 0
        self.since: float | None = None
        self.released = True  # no value: the humidifiers are left as they are
        self._no_data_since: float | None = None

    def release(self) -> None:
        """Manual or off: let go; back in Auto the level is taken at once."""
        self.level = 0
        self.since = None
        self.released = True
        self._no_data_since = None

    def step(
        self, config: RoomConfig, humidity: float | None, now: float, *, now_level: bool = False
    ) -> HumidityEvaluation:
        """Move the level for the room's humidity now (Auto)."""
        hold_s = config.hum_hold_min * 60
        if humidity is None:
            if not self.released:
                if self._no_data_since is None:
                    self._no_data_since = now
                if now - self._no_data_since >= hold_s:
                    self.release()
            return HumidityEvaluation(None, None, self.level)
        self._no_data_since = None
        self.released = False
        deficit = config.hum_target - humidity
        target = hum_level(deficit, config.hum_steps)
        if self.level == 0 and deficit < HUM_START:
            target = 0  # not started yet
        if target == 0 or target > self.level or (now_level and target != self.level):
            if target != self.level:
                self.level = target
                self.since = now
        elif target < self.level and (self.since is None or now - self.since >= hold_s):
            self.level -= 1
            self.since = now
        elif self.since is None:
            self.since = now
        return HumidityEvaluation(humidity, deficit, target)


# ---- windows and presence (shown only) ----


@dataclass(frozen=True)
class Contact:
    """A window or presence sensor now: on, off, or None while it has no state."""

    entity_id: str
    on: bool | None
    since: float | None = None  # when it last turned on or off


@dataclass(frozen=True)
class WindowState:
    """The room's windows: open while any of them is."""

    open: bool | None  # None while none of its sensors reports
    sensors: tuple[str, ...] = ()  # the open ones
    since: float | None = None  # when the first of the open ones opened


def window_state(contacts: Iterable[Contact]) -> WindowState:
    """Open while any window sensor is on; unknown while none reports."""
    known = [c for c in contacts if c.on is not None]
    if not known:
        return WindowState(None)
    opened = [c for c in known if c.on]
    return WindowState(
        bool(opened),
        tuple(c.entity_id for c in opened),
        min((c.since for c in opened if c.since is not None), default=None),
    )


@dataclass(frozen=True)
class PresenceState:
    """The room's presence: occupied while a sensor is on, and for the hold time after."""

    occupied: bool | None  # None while none of its sensors reports
    sensors: tuple[str, ...] = ()  # the ones on now
    last_seen: float | None = None  # when the last one went off (None while one is on)
    held_until: float | None = None  # still occupied until then, after the last one went off


class PresenceKeeper:
    """Presence with its hold time: motion sensors go off between movements.

    The hold starts when the keeper sees the last sensor go off, not at a
    sensor's own last change: after a restart, a sensor that was off all
    along does not make the room occupied.
    """

    def __init__(self) -> None:
        """Initialize."""
        self._on = False
        self.last_seen: float | None = None
        self.state = PresenceState(None)

    def step(self, contacts: Iterable[Contact], now: float, hold_s: float) -> PresenceState:
        """The presence now."""
        known = [c for c in contacts if c.on is not None]
        on = [c for c in known if c.on]
        if on:
            self._on = True
            self.last_seen = None
        elif self._on and known:
            # the last one just went off: the hold starts when it did
            self._on = False
            self.last_seen = min(
                max((c.since for c in known if c.since is not None), default=now), now
            )
        held = (
            self.last_seen + hold_s
            if not on and self.last_seen is not None and now < self.last_seen + hold_s
            else None
        )
        if not known:
            self.state = PresenceState(None, (), self.last_seen, None)
        else:
            self.state = PresenceState(
                bool(on) or held is not None,
                tuple(c.entity_id for c in on),
                self.last_seen,
                held,
            )
        return self.state


# the room's own window detection, among its windows: from the temperature, from the CO2
DETECTED = "detected"
DETECTED_CO2 = "detected_co2"


@dataclass(frozen=True)
class DetectedWindow:
    """An open window from a quick drop of the room's temperature (or CO2)."""

    open: bool | None  # None while it has no value yet
    since: float | None = None  # when it opened
    drop: float | None = None  # how far the value fell, °C (or ppm)


class WindowDetector:
    """An open window from a quick drop of the room's temperature (or CO2).

    The value over the last WINDOW_DROP_MIN minutes: once it is `drop` below
    the highest of them, the window is open. It stays open while the value
    keeps falling, and closes once it is `rise` above its lowest, or has not
    fallen `fall` further for WINDOW_STABLE_MIN minutes; the drop has to
    happen again to open it again. The temperature's by default.
    """

    def __init__(
        self,
        drop: float = WINDOW_DROP,
        rise: float = WINDOW_RISE,
        fall: float = WINDOW_FALL,
        digits: int = 1,
    ) -> None:
        """Initialize."""
        self._drop, self._rise, self._fall, self._digits = drop, rise, fall, digits
        self._samples: deque[tuple[float, float]] = deque()
        self._since: float | None = None
        self._peak: float | None = None
        self._lowest: float | None = None
        self._fell: float | None = None  # when it last fell further
        self.state = DetectedWindow(None)

    def reset(self) -> None:
        """Forget it all (off, or its settings changed)."""
        self.__init__(self._drop, self._rise, self._fall, self._digits)

    def step(self, temperature: float | None, now: float) -> DetectedWindow:
        """The window now, with the room's temperature (or CO2)."""
        if temperature is None:
            return self.state
        samples = self._samples
        if not samples or samples[-1][1] != temperature:
            samples.append((now, temperature))
        start = now - WINDOW_DROP_MIN * 60
        while len(samples) > 1 and samples[1][0] <= start:
            samples.popleft()
        if self._since is None:
            peak = max(v for _, v in samples)
            if peak - temperature >= self._drop - 1e-9:
                self._since, self._peak, self._lowest = now, peak, temperature
                self._fell = now
        else:
            if temperature <= self._lowest - self._fall + 1e-9:
                self._fell = now
            self._lowest = min(self._lowest, temperature)
            if (
                temperature >= self._lowest + self._rise - 1e-9
                or now - self._fell >= WINDOW_STABLE_MIN * 60
            ):
                # closed: the drop has to happen again
                self._since = self._peak = self._lowest = self._fell = None
                samples.clear()
                samples.append((now, temperature))
        if self._since is None:
            self.state = DetectedWindow(False)
        else:
            drop = round(self._peak - self._lowest, self._digits)
            self.state = DetectedWindow(True, self._since, drop if self._digits else int(drop))
        return self.state


class SensorWindows:
    """An open window from a quick drop of any one of the room's sensors of a type.

    Each sensor on its own: the one by the window sees the drop, which the
    room's combined value (an average with sensors further away) can halve.
    Open while any of them is, since the first of those, by the biggest drop.
    """

    def __init__(self, *args: float) -> None:
        """Initialize; `args` as WindowDetector's."""
        self._args = args
        self._by: dict[str, WindowDetector] = {}
        self.state = DetectedWindow(None)

    def reset(self) -> None:
        """Forget it all (off, or its settings changed)."""
        self._by.clear()
        self.state = DetectedWindow(None)

    def step(self, values: Mapping[str, float | None], now: float) -> DetectedWindow:
        """The window now, with each sensor's value (None: it has none right now)."""
        for gone in [e for e in self._by if e not in values]:
            del self._by[gone]
        states = [
            self._by.setdefault(entity_id, WindowDetector(*self._args)).step(value, now)
            for entity_id, value in values.items()
        ]
        opened = [s for s in states if s.open]
        if opened:
            self.state = DetectedWindow(
                True,
                min(s.since for s in opened if s.since is not None),
                max(s.drop for s in opened if s.drop is not None),
            )
        else:
            self.state = DetectedWindow(False if any(s.open is False for s in states) else None)
        return self.state


def with_detected(
    window: WindowState, detected: DetectedWindow | None, name: str = DETECTED
) -> WindowState:
    """The room's windows, with its own detection as one of them (named `name`)."""
    if detected is None or detected.open is None:
        return window
    if not detected.open:
        return window if window.open is not None else WindowState(False)
    since = min(s for s in (window.since, detected.since) if s is not None)
    return WindowState(True, (*window.sensors, name), since)


# ---- a value changing fast (shown only) ----


@dataclass(frozen=True)
class Trend:
    """A value changing fast: by how much, over how many minutes."""

    change: float  # up from its lowest (> 0) or down from its highest (< 0)
    minutes: int


class TrendTracker:
    """The room's values that change fast (TRENDS), from their last minutes.

    A value rises fast once it is the change above its lowest of its last
    minutes (and for PM2.5 also the share of that lowest), and falls fast once
    it is that far below its highest. It settles once that is out of the
    minutes it looks back.
    """

    def __init__(self) -> None:
        """Initialize."""
        self._samples: dict[str, deque[tuple[float, float]]] = {t: deque() for t in TRENDS}

    def step(self, values: Mapping[str, float | None], now: float) -> dict[str, Trend]:
        """The values changing fast now, with the room's values."""
        trends: dict[str, Trend] = {}
        for kind, (minutes, change, share) in TRENDS.items():
            samples = self._samples[kind]
            value = values.get(kind)
            if value is None:
                samples.clear()
                continue
            if not samples or samples[-1][1] != value:
                samples.append((now, value))
            start = now - minutes * 60
            # the one before the start holds the value at the start
            while len(samples) > 1 and samples[1][0] <= start:
                samples.popleft()
            low = min(samples, key=lambda s: s[1])
            high = max(samples, key=lambda s: s[1])
            rise, fall = value - low[1], high[1] - value
            up = rise >= fall
            amount, base, at = (rise, low[1], low[0]) if up else (fall, high[1], high[0])
            if amount < change - 1e-9 or amount < share * base - 1e-9:
                continue
            ago = min(minutes, max(1, math.ceil((now - max(at, start)) / 60)))
            trends[kind] = Trend(round(amount if up else -amount, 1), ago)
        return trends


# ---- heating (shown only) ----

HEAT_HEATING = "heating"
HEAT_COOLING = "cooling"
HEAT_IDLE = "idle"
HEAT_OFF = "off"
HEATING_STATES = (HEAT_HEATING, HEAT_COOLING, HEAT_IDLE, HEAT_OFF)

# a climate entity's hvac_action that heats or cools
HEATING_ACTIONS = ("heating", "preheating")
COOLING_ACTIONS = ("cooling",)


@dataclass(frozen=True)
class Thermo:
    """A thermostat or A/C unit now; mode and action None while it does not say."""

    device_id: str
    online: bool
    mode: str | None = None  # its hvac mode: off, heat, cool, heat_cool, auto, dry, fan_only
    action: str | None = None  # its hvac action: heating, cooling, idle, off ...


def room_heating(main: Thermo | None, ac_units: Iterable[Thermo]) -> str | None:
    """The room's heating: heating, cooling, idle or off; None without any that reports.

    Heating while the main thermostat (or an A/C) heats, cooling while an A/C
    cools; off while each that reports is off; else idle.
    """
    units = [u for u in (main, *ac_units) if u is not None and u.online]
    if not units:
        return None
    if any(u.action in HEATING_ACTIONS for u in units):
        return HEAT_HEATING
    if any(u.action in COOLING_ACTIONS for u in units if u is not main):
        return HEAT_COOLING
    if all(u.mode == HEAT_OFF or (u.mode is None and u.action == HEAT_OFF) for u in units):
        return HEAT_OFF
    return HEAT_IDLE


# ---- the room's AQI (US EPA) ----

# (concentration low, high, AQI low, high) per band; PM2.5 as revised in 2024
AQI_BANDS: dict[str, tuple[tuple[float, float, int, int], ...]] = {
    PM25: (
        (0.0, 9.0, 0, 50),
        (9.1, 35.4, 51, 100),
        (35.5, 55.4, 101, 150),
        (55.5, 125.4, 151, 200),
        (125.5, 225.4, 201, 300),
        (225.5, 325.4, 301, 500),
    ),
    PM10: (
        (0, 54, 0, 50),
        (55, 154, 51, 100),
        (155, 254, 101, 150),
        (255, 354, 151, 200),
        (355, 424, 201, 300),
        (425, 604, 301, 500),
    ),
}
AQI_MAX = 500
AQI_WINDOW_S = 600  # the room's AQI averages the last 10 minutes

# the AQI categories, by their highest AQI: the EPA's first four, its Very
# unhealthy and Hazardous counting as Unhealthy
AQI_CATEGORIES = (
    (50, "good"),
    (100, "moderate"),
    (150, "unhealthy_sensitive"),
    (AQI_MAX, "unhealthy"),
)


def aqi_index(kind: str, concentration: float) -> int:
    """The AQI of one pollutant (PM2.5 or PM10), 0-500.

    PM2.5 is cut to one decimal and PM10 to a whole number, then
    interpolated within its band; above the last band it stays 500.
    """
    bands = AQI_BANDS[kind]
    value = (
        math.floor(max(concentration, 0) * 10) / 10
        if kind == PM25
        else math.floor(max(concentration, 0))
    )
    for c_lo, c_hi, i_lo, i_hi in bands:
        if value <= c_hi:
            return round((i_hi - i_lo) / (c_hi - c_lo) * (max(value, c_lo) - c_lo) + i_lo)
    return AQI_MAX


def aqi_category(aqi: int) -> str:
    """The category of an AQI: good to unhealthy."""
    return next(name for top, name in AQI_CATEGORIES if aqi <= top or top == AQI_MAX)


@dataclass(frozen=True)
class RoomAqi:
    """The room's AQI: the higher of its PM2.5 and PM10 ones."""

    value: int
    category: str
    main: str  # the pollutant it comes from: PM25 or PM10
    pm25: int | None
    pm10: int | None


def room_aqi(pm25: float | None, pm10: float | None) -> RoomAqi | None:
    """The AQI from PM2.5 and PM10 (either may be missing); None without both."""
    sub = {
        kind: aqi_index(kind, value)
        for kind, value in ((PM25, pm25), (PM10, pm10))
        if value is not None
    }
    if not sub:
        return None
    main = max(sub, key=lambda kind: (sub[kind], kind == PM25))
    return RoomAqi(sub[main], aqi_category(sub[main]), main, sub.get(PM25), sub.get(PM10))


class Smoother:
    """A value's average over a time window, each sample counting for as long as it held."""

    def __init__(self, window_s: float = AQI_WINDOW_S) -> None:
        """Initialize."""
        self.window_s = window_s
        self._samples: deque[tuple[float, float]] = deque()

    def add(self, now: float, value: float | None) -> None:
        """Record the value now; None (no sensor value) starts over."""
        if value is None:
            self._samples.clear()
            return
        if not self._samples or self._samples[-1][1] != value:
            self._samples.append((now, value))
        start = now - self.window_s
        # the newest sample from before the window stays: it held when the window opened
        while len(self._samples) > 1 and self._samples[1][0] <= start:
            self._samples.popleft()

    def mean(self, now: float) -> float | None:
        """The average over the window up to now; None without a value."""
        if not self._samples:
            return None
        start = now - self.window_s
        total = weight = 0.0
        samples = list(self._samples)
        for (t, value), nxt in zip(samples, [*samples[1:], (now, 0.0)], strict=True):
            span = nxt[0] - max(t, start)
            if span > 0:
                total += value * span
                weight += span
        return total / weight if weight > 0 else samples[-1][1]
