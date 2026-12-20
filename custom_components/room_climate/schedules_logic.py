"""A room's weekly schedule: the rules, without Home Assistant.

A schedule has seven days, Monday to Sunday. Each day is cut into slots
that cover 00:00 to 24:00 with no gap and no overlap, on a 30 minute grid,
each at least 30 minutes long. A slot holds the setting of the room's two
groups, as the room page sets them:

* purifiers: `{"mode": "off"}`, `{"mode": "manual", "level": 1-4}` or
  `{"mode": "auto", "profile": "quiet" | "normal" | "fast"}`
* humidifiers: `{"mode": "off"}`, `{"mode": "manual", "level": 1-4}` or
  `{"mode": "auto", "target": 30-70}`

A slot can have conditions on the room's windows and presence, at most
four: each is one cell of the room's grid (window closed or open, presence
empty or occupied; only what the room has sensors for), and cells never
overlap. In a condition each group uses the slot's setting (None) or one of
its own. While a condition's cell is what the room is, its settings apply;
otherwise the slot's.

Slots have no names; a slot's id is unique within its day only. The engine
(schedules.py) puts a slot's settings on the room (room_changes); the room
sets its devices as it always does. A change on the room that the schedule
did not make overrides that group: until the next slot with other settings
for it, or for some minutes (the schedule's `override`).
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, replace
from datetime import date, datetime, time, timedelta
from typing import Any

from .rooms_logic import (
    AQ_MANUAL,
    AQ_NORMAL,
    AQ_PROFILES,
    AQ_QUIET,
    ERR_INVALID,
    HUM_AUTO,
    HUM_MANUAL,
    HUM_TARGET,
    MAX_LEVEL,
    RoomError,
)

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")  # date.weekday() order
DAY_MIN = 24 * 60
GRID_MIN = 30  # slot times, and the shortest slot
MAX_SLOTS = DAY_MIN // GRID_MIN

PURIFIERS = "purifiers"
HUMIDIFIERS = "humidifiers"
GROUPS = (PURIFIERS, HUMIDIFIERS)

OFF = "off"
MANUAL = "manual"
AUTO = "auto"
MODES = (OFF, MANUAL, AUTO)

# how long a change on the room overrides the schedule
OVERRIDE_NEXT_SLOT = "next_slot"  # until the next slot with other settings for that group
OVERRIDE_MINUTES = "minutes"  # for some minutes
OVERRIDE_KINDS = (OVERRIDE_NEXT_SLOT, OVERRIDE_MINUTES)
OVERRIDE_MIN = (15, 240)
DEFAULT_OVERRIDE_MIN = 60
DEFAULT_TARGET = 45

# a condition's cell: the room's windows and presence
WINDOW = "window"
PRESENCE = "presence"
CLOSED, OPEN = "closed", "open"
EMPTY, OCCUPIED = "empty", "occupied"
CELL_VALUES = {WINDOW: (CLOSED, OPEN), PRESENCE: (EMPTY, OCCUPIED)}
MAX_CONDITIONS = 4

# the room's settings of each group: a change of one of them by anyone but
# the schedule overrides that group
GROUP_FIELDS = {
    PURIFIERS: ("enabled", "aq_mode", "manual_level"),
    HUMIDIFIERS: ("hum_enabled", "hum_mode", "hum_manual_level", "hum_target"),
}

type Settings = Mapping[str, Any]
# the room now: window open or closed, presence occupied or empty (None: no sensor, no state)
type Sensors = Mapping[str, str | None]


def _hhmm(minute: int) -> str:
    return f"{minute // 60:02d}:{minute % 60:02d}"


def _minute(value: Any, what: str) -> int:
    """`HH:MM` (00:00 to 24:00) as minutes after midnight."""
    if not isinstance(value, str) or len(value) != 5 or value[2] != ":":
        raise RoomError(ERR_INVALID, f"{what} must be HH:MM")
    hours, minutes = value[:2], value[3:]
    if not (hours.isdigit() and minutes.isdigit()):
        raise RoomError(ERR_INVALID, f"{what} must be HH:MM")
    minute = int(hours) * 60 + int(minutes)
    if int(minutes) >= 60 or minute > DAY_MIN:
        raise RoomError(ERR_INVALID, f"{what} must be 00:00 to 24:00")
    if minute % GRID_MIN:
        raise RoomError(ERR_INVALID, f"{what} must be on the hour or half hour")
    return minute


def _level(data: Mapping[str, Any], what: str) -> int:
    value = data.get("level")
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= MAX_LEVEL:
        raise RoomError(ERR_INVALID, f"{what}: level must be 1 to {MAX_LEVEL}")
    return value


def parse_settings(group: str, data: Any) -> dict[str, Any]:
    """One group's setting in a slot, as stored (only the keys its mode uses)."""
    what = f"{group} setting"
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, f"{what} must be an object")
    mode = data.get("mode")
    if mode not in MODES:
        raise RoomError(ERR_INVALID, f"{what}: mode must be off, manual or auto")
    if mode == OFF:
        return {"mode": OFF}
    if mode == MANUAL:
        return {"mode": MANUAL, "level": _level(data, what)}
    if group == PURIFIERS:
        profile = data.get("profile", AQ_NORMAL)
        if profile not in AQ_PROFILES:
            raise RoomError(ERR_INVALID, f"{what}: profile must be quiet, normal or fast")
        return {"mode": AUTO, "profile": profile}
    target = data.get("target", DEFAULT_TARGET)
    low, high = HUM_TARGET
    if isinstance(target, bool) or not isinstance(target, int) or not low <= target <= high:
        raise RoomError(ERR_INVALID, f"{what}: target must be {low} to {high}")
    return {"mode": AUTO, "target": target}


@dataclass(frozen=True)
class Condition:
    """A slot's condition: its cell (`when`), and each group's own setting (None: the slot's)."""

    when: Mapping[str, str]
    purifiers: Settings | None = None
    humidifiers: Settings | None = None

    def settings(self, group: str) -> Settings | None:
        """A group's own setting in this condition, or None."""
        return self.purifiers if group == PURIFIERS else self.humidifiers

    def matches(self, sensors: Sensors | None) -> bool:
        """Whether the room is in this cell now."""
        if sensors is None:
            return False
        return all(sensors.get(key) == value for key, value in self.when.items())

    def overlaps(self, other: Condition) -> bool:
        """Whether both can match at once: they agree on what both name."""
        shared = [key for key in self.when if key in other.when]
        return all(other.when[key] == self.when[key] for key in shared)

    def order(self) -> tuple[int, int]:
        """The grid's order: window closed first, then empty first."""
        window, presence = (
            CELL_VALUES[key].index(self.when[key]) if key in self.when else -1
            for key in (WINDOW, PRESENCE)
        )
        return window, presence

    def as_dict(self) -> dict[str, Any]:
        """As stored and sent to the panel."""
        return {
            "when": dict(self.when),
            PURIFIERS: dict(self.purifiers) if self.purifiers is not None else None,
            HUMIDIFIERS: dict(self.humidifiers) if self.humidifiers is not None else None,
        }


def parse_condition(data: Any, what: str) -> Condition:
    """One condition of a slot; raises RoomError."""
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, f"{what} must be an object")
    when = data.get("when")
    if not isinstance(when, Mapping) or not when:
        raise RoomError(ERR_INVALID, f"{what}: when must name the window or presence")
    for key, value in when.items():
        if key not in CELL_VALUES:
            raise RoomError(ERR_INVALID, f"{what}: when names window or presence only")
        if value not in CELL_VALUES[key]:
            raise RoomError(ERR_INVALID, f"{what}: {key} must be {' or '.join(CELL_VALUES[key])}")
    groups = {
        group: None if data.get(group) is None else parse_settings(group, data.get(group))
        for group in GROUPS
    }
    return Condition(dict(when), groups[PURIFIERS], groups[HUMIDIFIERS])


@dataclass(frozen=True)
class Slot:
    """One slot of a day: from `start` to `end` (minutes after midnight)."""

    id: str
    start: int
    end: int
    purifiers: Settings = field(default_factory=lambda: {"mode": AUTO, "profile": AQ_NORMAL})
    humidifiers: Settings = field(default_factory=lambda: {"mode": AUTO, "target": DEFAULT_TARGET})
    conditions: tuple[Condition, ...] = ()

    def settings(self, group: str) -> Settings:
        """A group's setting in this slot (when no condition matches)."""
        return self.purifiers if group == PURIFIERS else self.humidifiers

    def condition(self, sensors: Sensors | None) -> Condition | None:
        """The condition the room is in now, if any."""
        return next((c for c in self.conditions if c.matches(sensors)), None)

    def effective(self, group: str, sensors: Sensors | None) -> Settings:
        """A group's setting now: its condition's own, else the slot's."""
        condition = self.condition(sensors)
        own = condition.settings(group) if condition is not None else None
        return own if own is not None else self.settings(group)

    def same_settings(self, other: Slot) -> bool:
        """Whether both slots set the same, conditions included."""
        return (
            self.purifiers == other.purifiers
            and self.humidifiers == other.humidifiers
            and self.conditions == other.conditions
        )

    def as_dict(self) -> dict[str, Any]:
        """As stored and sent to the panel."""
        return {
            "id": self.id,
            "start": _hhmm(self.start),
            "end": _hhmm(self.end),
            PURIFIERS: dict(self.purifiers),
            HUMIDIFIERS: dict(self.humidifiers),
            "conditions": [condition.as_dict() for condition in self.conditions],
        }


def default_day() -> tuple[Slot, ...]:
    """A new day: quiet at night (00:00-06:00, 19:00-24:00), normal by day; 45 % all day."""
    quiet = {"mode": AUTO, "profile": AQ_QUIET}
    normal = {"mode": AUTO, "profile": AQ_NORMAL}
    humidity = {"mode": AUTO, "target": DEFAULT_TARGET}
    return (
        Slot("s1", 0, 6 * 60, quiet, humidity),
        Slot("s2", 6 * 60, 19 * 60, normal, humidity),
        Slot("s3", 19 * 60, DAY_MIN, quiet, humidity),
    )


@dataclass(frozen=True)
class Schedule:
    """A room's week; off until turned on."""

    enabled: bool = False
    days: Mapping[str, tuple[Slot, ...]] = field(
        default_factory=lambda: {day: default_day() for day in DAYS}
    )
    override: str = OVERRIDE_NEXT_SLOT
    override_min: int = DEFAULT_OVERRIDE_MIN

    def as_dict(self) -> dict[str, Any]:
        """As stored and sent to the panel."""
        return {
            "enabled": self.enabled,
            "override": {"kind": self.override, "minutes": self.override_min},
            "days": {day: [slot.as_dict() for slot in self.days[day]] for day in DAYS},
        }


def parse_day(data: Any, day: str) -> tuple[Slot, ...]:
    """A day's slots; raises RoomError unless they cover 00:00-24:00 exactly.

    A slot without an id gets one not used that day.
    """
    if not isinstance(data, list) or not data:
        raise RoomError(ERR_INVALID, f"{day} must have at least one slot")
    if len(data) > MAX_SLOTS:
        raise RoomError(ERR_INVALID, f"{day} has more than {MAX_SLOTS} slots")
    slots: list[Slot] = []
    ids: set[str] = set()
    at = 0
    for number, raw in enumerate(data, 1):
        what = f"{day} slot {number}"
        if not isinstance(raw, Mapping):
            raise RoomError(ERR_INVALID, f"{what} must be an object")
        start = _minute(raw.get("start"), f"{what} start")
        end = _minute(raw.get("end"), f"{what} end")
        if start != at:
            raise RoomError(
                ERR_INVALID,
                f"{what} must start at {_hhmm(at)}"
                + (" (the day starts at 00:00)" if number == 1 else ", where the one before ends"),
            )
        if end - start < GRID_MIN:
            raise RoomError(ERR_INVALID, f"{what} must last at least {GRID_MIN} minutes")
        slot_id = raw.get("id")
        if slot_id is not None and (not isinstance(slot_id, str) or not slot_id.strip()):
            raise RoomError(ERR_INVALID, f"{what}: id must be text")
        if slot_id in ids:
            raise RoomError(ERR_INVALID, f"{day} has two slots with the id {slot_id}")
        if slot_id:
            ids.add(slot_id)
        slots.append(
            Slot(
                slot_id or "",
                start,
                end,
                parse_settings(PURIFIERS, raw.get(PURIFIERS)),
                parse_settings(HUMIDIFIERS, raw.get(HUMIDIFIERS)),
                _parse_conditions(raw.get("conditions"), what),
            )
        )
        at = end
    if at != DAY_MIN:
        raise RoomError(ERR_INVALID, f"{day}'s last slot must end at 24:00")
    free = (f"s{n}" for n in range(1, MAX_SLOTS * 2) if f"s{n}" not in ids)
    return tuple(slot if slot.id else replace(slot, id=next(free)) for slot in slots)


def _parse_conditions(data: Any, what: str) -> tuple[Condition, ...]:
    """A slot's conditions, in the grid's order; at most four, no two that overlap."""
    if data is None:
        return ()
    if not isinstance(data, list):
        raise RoomError(ERR_INVALID, f"{what}: conditions must be a list")
    if len(data) > MAX_CONDITIONS:
        raise RoomError(ERR_INVALID, f"{what} has more than {MAX_CONDITIONS} conditions")
    conditions = [parse_condition(raw, f"{what} condition {n}") for n, raw in enumerate(data, 1)]
    for n, condition in enumerate(conditions):
        if any(condition.overlaps(other) for other in conditions[n + 1 :]):
            raise RoomError(ERR_INVALID, f"{what}: two conditions cover the same cell")
    return tuple(sorted(conditions, key=Condition.order))


def parse_schedule(data: Any) -> Schedule:
    """A schedule from what the panel sends or the store holds; raises RoomError.

    A day that is not given gets the default slots.
    """
    if not isinstance(data, Mapping):
        raise RoomError(ERR_INVALID, "schedule must be an object")
    enabled = data.get("enabled", False)
    if not isinstance(enabled, bool):
        raise RoomError(ERR_INVALID, "enabled must be true or false")
    override = data.get("override") or {}
    if not isinstance(override, Mapping):
        raise RoomError(ERR_INVALID, "override must be an object")
    kind = override.get("kind", OVERRIDE_NEXT_SLOT)
    if kind not in OVERRIDE_KINDS:
        raise RoomError(ERR_INVALID, "override kind must be next_slot or minutes")
    minutes = override.get("minutes", DEFAULT_OVERRIDE_MIN)
    low, high = OVERRIDE_MIN
    if isinstance(minutes, bool) or not isinstance(minutes, int) or not low <= minutes <= high:
        raise RoomError(ERR_INVALID, f"override minutes must be {low} to {high}")
    days = data.get("days") or {}
    if not isinstance(days, Mapping):
        raise RoomError(ERR_INVALID, "days must be an object")
    if unknown := [d for d in days if d not in DAYS]:
        raise RoomError(ERR_INVALID, f"Not a day: {', '.join(map(str, unknown))}")
    return Schedule(
        enabled=enabled,
        days={day: parse_day(days[day], day) if day in days else default_day() for day in DAYS},
        override=kind,
        override_min=minutes,
    )


def copy_day(schedule: Schedule, source: str, targets: Iterable[str]) -> Schedule:
    """The schedule with `source`'s slots copied to each target day (a full copy each)."""
    targets = list(targets)
    if unknown := [d for d in (source, *targets) if d not in DAYS]:
        raise RoomError(ERR_INVALID, f"Not a day: {', '.join(map(str, unknown))}")
    days = dict(schedule.days)
    for day in targets:
        days[day] = days[source]
    return replace(schedule, days=days)


def day_of(when: date) -> str:
    """The schedule's day of a date."""
    return DAYS[when.weekday()]


def slot_at(schedule: Schedule, when: datetime) -> Slot:
    """The slot of `when`'s day that holds its time of day (start <= now < end)."""
    minute = when.hour * 60 + when.minute
    return next(slot for slot in schedule.days[day_of(when)] if slot.start <= minute < slot.end)


def edges_after(schedule: Schedule, when: datetime, days: int = 8) -> Iterable[tuple[date, Slot]]:
    """The slots that start after `when` (by its date and time of day), in order."""
    minute = when.hour * 60 + when.minute
    today = when.date()
    for offset in range(days):
        day = today + timedelta(days=offset)
        for slot in schedule.days[day_of(day)]:
            if offset or slot.start > minute:
                yield day, slot


def next_change(
    schedule: Schedule, when: datetime, group: str | None = None, sensors: Sensors | None = None
) -> tuple[date, Slot] | None:
    """The next slot whose settings (of one group, or of either) differ from the one before.

    The settings as the room is now (`sensors`): a condition's where it
    matches. None when the whole week sets the same.
    """
    groups = (group,) if group else GROUPS
    before = slot_at(schedule, when)
    for day, slot in edges_after(schedule, when):
        if any(slot.effective(g, sensors) != before.effective(g, sensors) for g in groups):
            return day, slot
        before = slot
    return None


def wall_time(day: date, minute: int) -> datetime:
    """A day's time of day, without a time zone (24:00 is the next day's 00:00)."""
    return datetime.combine(day, time()) + timedelta(minutes=minute)


def room_changes(group: str, settings: Settings) -> dict[str, Any]:
    """The room settings (as RoomManager.async_change takes them) for a group's setting."""
    mode = settings["mode"]
    if group == PURIFIERS:
        if mode == OFF:
            return {"enabled": False}
        if mode == MANUAL:
            return {"enabled": True, "aq_mode": AQ_MANUAL, "manual_level": settings["level"]}
        return {"enabled": True, "aq_mode": settings["profile"]}
    if mode == OFF:
        return {"hum_enabled": False}
    if mode == MANUAL:
        return {
            "hum_enabled": True,
            "hum_mode": HUM_MANUAL,
            "hum_manual_level": settings["level"],
        }
    return {"hum_enabled": True, "hum_mode": HUM_AUTO, "hum_target": settings["target"]}


def changed_groups(old: Mapping[str, Any], new: Mapping[str, Any]) -> list[str]:
    """The groups whose room settings differ between two configs (as_dict)."""
    return [
        group
        for group, fields in GROUP_FIELDS.items()
        if any(old.get(name) != new.get(name) for name in fields)
    ]
