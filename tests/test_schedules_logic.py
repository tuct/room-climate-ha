"""A room's weekly schedule: the rules, without Home Assistant."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

import pytest

from custom_components.room_climate.rooms_logic import RoomError
from custom_components.room_climate.schedules_logic import (
    DAYS,
    HUMIDIFIERS,
    MAX_CONDITIONS,
    PURIFIERS,
    Schedule,
    changed_groups,
    copy_day,
    default_day,
    next_change,
    parse_day,
    parse_schedule,
    room_changes,
    slot_at,
)

QUIET = {"mode": "auto", "profile": "quiet"}
NORMAL = {"mode": "auto", "profile": "normal"}
HUM = {"mode": "auto", "target": 45}


def _slot(start: str, end: str, purifiers: Any = NORMAL, humidifiers: Any = HUM, **more: Any):
    return {"start": start, "end": end, PURIFIERS: purifiers, HUMIDIFIERS: humidifiers, **more}


def test_default_schedule() -> None:
    """Off, three slots every day: quiet at night, normal by day, 45 % all day."""
    schedule = parse_schedule({})
    assert schedule == Schedule()
    assert not schedule.enabled
    day = schedule.as_dict()["days"]["mon"]
    assert [(s["id"], s["start"], s["end"]) for s in day] == [
        ("s1", "00:00", "06:00"),
        ("s2", "06:00", "19:00"),
        ("s3", "19:00", "24:00"),
    ]
    assert [s[PURIFIERS] for s in day] == [QUIET, NORMAL, QUIET]
    assert all(s[HUMIDIFIERS] == HUM for s in day)
    assert schedule.as_dict()["override"] == {"kind": "next_slot", "minutes": 60}
    # saved and read back: the same
    assert parse_schedule(schedule.as_dict()) == schedule


def test_day_slices() -> None:
    """A day covers 00:00-24:00 on a 30 minute grid; ids are given where missing."""
    slots = parse_day(
        [
            _slot("00:00", "08:30", id="s2"),
            _slot("08:30", "17:00", {"mode": "manual", "level": 1}, {"mode": "off"}),
            _slot("17:00", "24:00"),
        ],
        "mon",
    )
    assert [s.id for s in slots] == ["s2", "s1", "s3"]
    assert slots[1].purifiers == {"mode": "manual", "level": 1}
    assert slots[1].humidifiers == {"mode": "off"}
    # only the keys a mode uses are kept; Auto's defaults fill in
    (only,) = parse_day(
        [_slot("00:00", "24:00", {"mode": "auto", "level": 3}, {"mode": "auto"})], "x"
    )
    assert only.purifiers == NORMAL
    assert only.humidifiers == HUM


@pytest.mark.parametrize(
    ("day", "message"),
    [
        ([], "at least one slot"),
        ([_slot("00:30", "24:00")], "must start at 00:00"),
        ([_slot("00:00", "12:00"), _slot("13:00", "24:00")], "must start at 12:00"),
        ([_slot("00:00", "12:00")], "must end at 24:00"),
        ([_slot("00:00", "12:15"), _slot("12:15", "24:00")], "hour or half hour"),
        ([_slot("00:00", "00:00"), _slot("00:00", "24:00")], "at least 30 minutes"),
        ([_slot("00:00", "24:30")], "00:00 to 24:00"),
        ([_slot("00:00", "7:00")], "HH:MM"),
        ([_slot("00:00", "12:00", id="a"), _slot("12:00", "24:00", id="a")], "two slots"),
        ([_slot("00:00", "24:00", {"mode": "turbo"})], "off, manual or auto"),
        ([_slot("00:00", "24:00", {"mode": "manual", "level": 5})], "level must be 1 to 4"),
        ([_slot("00:00", "24:00", {"mode": "auto", "profile": "sleep"})], "quiet, normal"),
        ([_slot("00:00", "24:00", NORMAL, {"mode": "auto", "target": 80})], "30 to 70"),
    ],
)
def test_bad_days(day: list[Any], message: str) -> None:
    """Gaps, overlaps, odd times and settings are refused."""
    with pytest.raises(RoomError, match=message):
        parse_day(day, "mon")


def test_bad_schedules() -> None:
    """Unknown days and odd override settings are refused."""
    with pytest.raises(RoomError, match="Not a day"):
        parse_schedule({"days": {"monday": []}})
    with pytest.raises(RoomError, match="next_slot or minutes"):
        parse_schedule({"override": {"kind": "forever"}})
    with pytest.raises(RoomError, match="15 to 240"):
        parse_schedule({"override": {"kind": "minutes", "minutes": 5}})


def test_copy_day() -> None:
    """A copy is a full copy: the target days get the source's slots."""
    monday = [_slot("00:00", "08:30"), _slot("08:30", "24:00", QUIET)]
    schedule = copy_day(parse_schedule({"days": {"mon": monday}}), "mon", ["tue", "fri"])
    days = schedule.as_dict()["days"]
    assert days["tue"] == days["mon"] == days["fri"]
    assert days["wed"] == [s.as_dict() for s in default_day()]
    with pytest.raises(RoomError, match="Not a day"):
        copy_day(schedule, "mon", ["someday"])


def test_slot_at_and_next_change() -> None:
    """The slot now; the next one with other settings, across midnight."""
    schedule = parse_schedule({})
    monday = datetime(2026, 12, 21, 23, 15)  # a Monday
    assert DAYS[monday.weekday()] == "mon"
    assert slot_at(schedule, monday).id == "s3"
    assert slot_at(schedule, monday.replace(hour=6, minute=0)).id == "s2"
    assert slot_at(schedule, monday.replace(hour=5, minute=59)).id == "s1"
    # 19:00-24:00 and 00:00-06:00 set the same: the next change is at 06:00
    day, slot = next_change(schedule, monday)
    assert (day, slot.id, slot.start) == (date(2026, 12, 22), "s2", 6 * 60)
    # the humidifiers set 45 % all week: nothing changes for them
    assert next_change(schedule, monday, HUMIDIFIERS) is None


def test_room_changes() -> None:
    """A group's setting as the room's settings."""
    assert room_changes(PURIFIERS, {"mode": "off"}) == {"enabled": False}
    assert room_changes(PURIFIERS, {"mode": "manual", "level": 2}) == {
        "enabled": True,
        "aq_mode": "manual",
        "manual_level": 2,
    }
    assert room_changes(PURIFIERS, QUIET) == {"enabled": True, "aq_mode": "quiet"}
    assert room_changes(HUMIDIFIERS, {"mode": "off"}) == {"hum_enabled": False}
    assert room_changes(HUMIDIFIERS, {"mode": "manual", "level": 3}) == {
        "hum_enabled": True,
        "hum_mode": "manual",
        "hum_manual_level": 3,
    }
    assert room_changes(HUMIDIFIERS, HUM) == {
        "hum_enabled": True,
        "hum_mode": "auto",
        "hum_target": 45,
    }


def test_changed_groups() -> None:
    """Only a group's own settings count as a change of it."""
    old = {"enabled": True, "aq_mode": "normal", "hum_target": 45, "hold_min": 2}
    assert changed_groups(old, {**old, "hold_min": 5}) == []
    assert changed_groups(old, {**old, "aq_mode": "fast"}) == [PURIFIERS]
    assert changed_groups(old, {**old, "enabled": False, "hum_target": 50}) == [
        PURIFIERS,
        HUMIDIFIERS,
    ]


OFF = {"mode": "off"}
OPEN = {"window": "open"}
EMPTY_CLOSED = {"presence": "empty", "window": "closed"}


def test_conditions() -> None:
    """A slot's conditions: one cell each, in the grid's order; own settings or the slot's."""
    (slot,) = parse_day(
        [
            _slot(
                "00:00",
                "24:00",
                conditions=[
                    {"when": OPEN, HUMIDIFIERS: OFF},
                    {"when": EMPTY_CLOSED, PURIFIERS: QUIET, HUMIDIFIERS: None},
                ],
            )
        ],
        "mon",
    )
    # window closed first
    assert [c.as_dict() for c in slot.conditions] == [
        {"when": EMPTY_CLOSED, PURIFIERS: QUIET, HUMIDIFIERS: None},
        {"when": OPEN, PURIFIERS: None, HUMIDIFIERS: OFF},
    ]
    assert parse_day([slot.as_dict()], "mon") == (slot,)
    # the room now: the condition it is in, else the slot's settings
    occupied = {"window": "closed", "presence": "occupied"}
    empty = {"window": "closed", "presence": "empty"}
    opened = {"window": "open", "presence": "empty"}
    assert slot.condition(occupied) is None
    assert slot.effective(PURIFIERS, occupied) == NORMAL
    assert slot.condition(empty).when == EMPTY_CLOSED
    assert slot.effective(PURIFIERS, empty) == QUIET
    assert slot.effective(HUMIDIFIERS, empty) == HUM  # the slot's
    assert slot.effective(HUMIDIFIERS, opened) == OFF
    assert slot.effective(PURIFIERS, opened) == NORMAL
    # no sensor, or no state: no condition
    assert slot.condition(None) is None
    assert slot.condition({"window": None, "presence": None}) is None
    # conditions count as settings: the same times and settings without them differ
    (bare,) = parse_day([_slot("00:00", "24:00")], "mon")
    assert not bare.same_settings(slot)
    assert bare.as_dict()["conditions"] == []


@pytest.mark.parametrize(
    ("conditions", "message"),
    [
        ([{"when": OPEN}, {"when": {"window": "open", "presence": "occupied"}}], "same cell"),
        ([{"when": OPEN}, {"when": OPEN}], "same cell"),
        ([{"when": {}}], "when must name"),
        ([{"when": {"door": "open"}}], "window or presence only"),
        ([{"when": {"window": "ajar"}}], "window must be closed or open"),
        ([{"when": {"presence": "here"}}], "presence must be empty or occupied"),
        ([{"when": OPEN, PURIFIERS: {"mode": "turbo"}}], "mode must be"),
        ("open", "conditions must be a list"),
        (
            [
                {"when": {"window": w, "presence": p}}
                for w in ("closed", "open")
                for p in ("empty", "occupied")
            ]
            + [{"when": OPEN}],
            f"more than {MAX_CONDITIONS} conditions",
        ),
    ],
)
def test_bad_conditions(conditions: Any, message: str) -> None:
    """Each condition is one cell of the grid; cells never overlap."""
    with pytest.raises(RoomError, match=message):
        parse_day([_slot("00:00", "24:00", conditions=conditions)], "mon")


def test_next_change_with_conditions() -> None:
    """The next change, as the room is now: a condition's settings where it matches."""
    schedule = parse_schedule(
        {
            "days": {
                day: [
                    _slot("00:00", "12:00", NORMAL, conditions=[{"when": OPEN, PURIFIERS: QUIET}]),
                    _slot("12:00", "24:00", QUIET),
                ]
                for day in DAYS
            }
        }
    )
    monday = datetime(2026, 12, 21, 8, 0)
    # window closed: normal, then quiet at 12:00
    day, slot = next_change(schedule, monday, PURIFIERS, {"window": "closed"})
    assert (day, slot.start) == (date(2026, 12, 21), 12 * 60)
    # window open: quiet all along, so nothing changes
    assert next_change(schedule, monday, PURIFIERS, {"window": "open"}) is None
