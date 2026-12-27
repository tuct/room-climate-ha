"""A room's weekly schedule: the rules, without Home Assistant."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

import pytest

from custom_components.room_climate.rooms_logic import RoomError
from custom_components.room_climate.schedules_logic import (
    DAYS,
    HUMIDIFIERS,
    MAX_RULES,
    PURIFIERS,
    Schedule,
    changed_groups,
    default_day,
    next_change,
    next_plan_change,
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
    """Off, every day follows the default day: quiet at night, normal by day, 45 % all day."""
    schedule = parse_schedule({})
    assert schedule == Schedule()
    assert not schedule.enabled
    assert schedule.as_dict()["days"] == dict.fromkeys(DAYS)
    assert all(slots == schedule.default for slots in schedule.days.values())
    day = schedule.as_dict()["default"]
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


WEEKDAY = [_slot("00:00", "08:30"), _slot("08:30", "24:00", QUIET)]
WEEKEND = [_slot("00:00", "24:00", QUIET)]


def test_default_day_and_own_days() -> None:
    """Each day follows the default day (None) or has its own slots."""
    schedule = parse_schedule({"default": WEEKDAY, "days": {"sat": WEEKEND, "sun": None}})
    assert set(schedule.own) == {"sat"}
    days = schedule.days
    assert days["mon"] == days["sun"] == schedule.default
    assert [s.start for s in days["mon"]] == [0, 510]
    assert [s.purifiers for s in days["sat"]] == [QUIET]
    stored = schedule.as_dict()
    assert stored["days"]["sat"] == [s.as_dict() for s in days["sat"]]
    assert stored["days"]["mon"] is None
    assert parse_schedule(stored) == schedule
    with pytest.raises(RoomError, match="default must have at least one slot"):
        parse_schedule({"default": []})
    # the slot the room is in: the default's on a day that follows it
    assert slot_at(schedule, datetime(2026, 12, 21, 9, 0)).purifiers == QUIET
    assert slot_at(schedule, datetime(2026, 12, 26, 3, 0)).purifiers == QUIET
    assert slot_at(schedule, datetime(2026, 12, 21, 3, 0)).purifiers == NORMAL


def test_days_saved_before_the_default_day() -> None:
    """Without a default day, the most common day becomes it; the days like it follow it."""
    week = {day: WEEKDAY for day in DAYS[:5]} | {"sat": WEEKEND, "sun": WEEKEND}
    schedule = parse_schedule({"days": week})
    assert set(schedule.own) == {"sat", "sun"}
    assert [s.start for s in schedule.default] == [0, 510]
    assert parse_schedule({"days": week}).days == schedule.days
    # a day not given was the default slots; a tie: the first
    one = parse_schedule({"days": {"mon": WEEKEND}})
    assert one.default == default_day()
    assert set(one.own) == {"mon"}
    tie = parse_schedule(
        {"days": {day: WEEKDAY if i % 2 else WEEKEND for i, day in enumerate(DAYS)}}
    )
    assert [s.purifiers for s in tie.default] == [QUIET]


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
FAST = {"mode": "auto", "profile": "fast"}
MANUAL_1 = {"mode": "manual", "level": 1}
OPEN = {"window": "open"}
OCCUPIED = {"presence": "occupied"}

# the room's four states
CLOSED_EMPTY = {"window": "closed", "presence": "empty"}
CLOSED_OCCUPIED = {"window": "closed", "presence": "occupied"}
OPEN_EMPTY = {"window": "open", "presence": "empty"}
OPEN_OCCUPIED = {"window": "open", "presence": "occupied"}


def _one_slot(**more: Any):
    (slot,) = parse_day([_slot("00:00", "24:00", **more)], "mon")
    return slot


def test_rules_first_match() -> None:
    """If both: D; if window open: C; if occupied: A; otherwise: B. In the order given."""
    slot = _one_slot(
        purifiers=NORMAL,  # B
        rules=[
            {"when": {**OCCUPIED, **OPEN}, PURIFIERS: MANUAL_1},  # D
            {"when": OPEN, PURIFIERS: OFF},  # C
            {"when": OCCUPIED, PURIFIERS: QUIET},  # A
        ],
    )
    assert slot.effective(PURIFIERS, OPEN_OCCUPIED) == MANUAL_1
    assert slot.effective(PURIFIERS, OPEN_EMPTY) == OFF
    assert slot.effective(PURIFIERS, CLOSED_OCCUPIED) == QUIET
    assert slot.effective(PURIFIERS, CLOSED_EMPTY) == NORMAL
    assert [slot.rule_for(PURIFIERS, s) for s in (OPEN_OCCUPIED, OPEN_EMPTY)] == [0, 1]
    assert slot.rule_for(PURIFIERS, CLOSED_EMPTY) is None
    # the order is kept, overlaps and all; it round-trips
    assert [r.as_dict()["when"] for r in slot.rules] == [{**OCCUPIED, **OPEN}, OPEN, OCCUPIED]
    assert parse_day([slot.as_dict()], "mon") == (slot,)
    # another order, another result: "window open" first hides "both"
    swapped = _one_slot(
        purifiers=NORMAL,
        rules=[{"when": OPEN, PURIFIERS: OFF}, {"when": {**OCCUPIED, **OPEN}, PURIFIERS: FAST}],
    )
    assert swapped.effective(PURIFIERS, OPEN_OCCUPIED) == OFF


def test_rules_fall_through_per_group() -> None:
    """A rule that does not set a group leaves it to the next matching rule, then the slot."""
    slot = _one_slot(
        rules=[
            {"when": OPEN, HUMIDIFIERS: OFF},
            {"when": OCCUPIED, PURIFIERS: QUIET, HUMIDIFIERS: None},
        ]
    )
    assert slot.effective(HUMIDIFIERS, OPEN_OCCUPIED) == OFF
    assert slot.effective(PURIFIERS, OPEN_OCCUPIED) == QUIET  # rule 1 does not set it
    assert slot.rule_for(PURIFIERS, OPEN_OCCUPIED) == 1
    assert slot.effective(PURIFIERS, OPEN_EMPTY) == NORMAL
    assert slot.effective(HUMIDIFIERS, CLOSED_OCCUPIED) == HUM


def test_rules_unknown_sensor() -> None:
    """A dimension the room does not know matches no rule that names it."""
    slot = _one_slot(
        rules=[{"when": {**OPEN, **OCCUPIED}, PURIFIERS: OFF}, {"when": OCCUPIED, PURIFIERS: QUIET}]
    )
    assert slot.effective(PURIFIERS, None) == NORMAL
    assert slot.effective(PURIFIERS, {"window": None, "presence": None}) == NORMAL
    # no window sensor: the presence rule still works
    assert slot.effective(PURIFIERS, {"window": None, "presence": "occupied"}) == QUIET


def test_rules_count_as_settings() -> None:
    """Rules are part of a slot's settings; old conditions are dropped."""
    ruled = _one_slot(rules=[{"when": OPEN, HUMIDIFIERS: OFF}])
    bare = _one_slot()
    assert not bare.same_settings(ruled)
    assert bare.as_dict()["rules"] == []
    old = _one_slot(conditions=[{"when": OPEN, HUMIDIFIERS: OFF}])
    assert old == bare
    # a slot's plan for a group: its setting and the rules that set it
    assert ruled.plan(PURIFIERS) == bare.plan(PURIFIERS)
    assert ruled.plan(HUMIDIFIERS) == {
        "settings": HUM,
        "rules": [{"when": OPEN, "settings": OFF}],
    }


@pytest.mark.parametrize(
    ("rules", "message"),
    [
        ([{"when": {}}], "when must name"),
        ([{}], "when must name"),
        (["open"], "rule 1 must be an object"),
        ([{"when": {"door": "open"}}], "window or presence only"),
        ([{"when": {"window": "ajar"}}], "window must be open or closed"),
        ([{"when": {"presence": "here"}}], "presence must be occupied or empty"),
        ([{"when": OPEN, PURIFIERS: {"mode": "turbo"}}], "mode must be"),
        ("open", "rules must be a list"),
        ([{"when": OPEN}] * (MAX_RULES + 1), f"more than {MAX_RULES} rules"),
    ],
)
def test_bad_rules(rules: Any, message: str) -> None:
    """Each rule names known dimensions and values; at most eight."""
    with pytest.raises(RoomError, match=message):
        parse_day([_slot("00:00", "24:00", rules=rules)], "mon")


def test_overlapping_rules_are_fine() -> None:
    """The same `when` twice, or one inside another: allowed, the first wins."""
    slot = _one_slot(
        rules=[{"when": OPEN}, {"when": OPEN, PURIFIERS: QUIET}, {"when": {**OPEN, **OCCUPIED}}]
    )
    assert len(slot.rules) == 3
    assert slot.effective(PURIFIERS, OPEN_OCCUPIED) == QUIET  # rule 1 sets nothing


def test_next_change_with_rules() -> None:
    """The next change, as the room is now; the next other plan, whatever the room is."""
    schedule = parse_schedule(
        {
            "days": {
                day: [
                    _slot("00:00", "12:00", NORMAL, rules=[{"when": OPEN, PURIFIERS: QUIET}]),
                    _slot("12:00", "18:00", QUIET),
                    _slot("18:00", "24:00", QUIET),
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
    # the plan changes at 12:00 (the rule ends there) whatever the window does,
    # and again at 00:00, not at 18:00
    day, slot = next_plan_change(schedule, monday, PURIFIERS)
    assert (day, slot.start) == (date(2026, 12, 21), 12 * 60)
    day, slot = next_plan_change(schedule, datetime(2026, 12, 21, 13, 0), PURIFIERS)
    assert (day, slot.start) == (date(2026, 12, 22), 0)
