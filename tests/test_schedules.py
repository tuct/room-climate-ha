"""Rooms' weekly schedules in Home Assistant: applied at slot starts, overridden, resumed."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from freezegun.api import FrozenDateTimeFactory
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.const import DOMAIN
from custom_components.room_climate.schedules import instant
from custom_components.room_climate.schedules_logic import DAYS
from homeassistant.core import Context, Event, HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util

from .test_rooms import MEMBERS, _call, _fake_fans, _purifiers, _settle, _setup

SCHEDULE = "sensor.living_room_schedule"
SWITCH = "switch.living_room_schedule"
QUIET = {"mode": "auto", "profile": "quiet"}
NORMAL = {"mode": "auto", "profile": "normal"}


async def _at(hass: HomeAssistant, freezer: FrozenDateTimeFactory, when: str) -> None:
    """Move the clock to a local time (Europe/Vienna) and let the timers fire."""
    freezer.move_to(datetime.fromisoformat(when).replace(tzinfo=dt_util.get_default_time_zone()))
    async_fire_time_changed(hass)
    await _settle(hass)


async def _room(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> tuple[MockConfigEntry, Any, str]:
    """A room with two purifiers, on Monday 21 December 2026 at 23:15."""
    await hass.config.async_set_time_zone("Europe/Vienna")
    await _fake_fans(hass)
    _purifiers(hass)
    entry = await _setup(hass)
    client = await hass_ws_client(hass)  # its token is checked now, by the real time
    freezer.move_to(datetime(2026, 12, 21, 23, 15, tzinfo=dt_util.get_default_time_zone()))
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {"name": "Living room", "purifiers": MEMBERS, "rise": {"enabled": False}},
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    return entry, client, msg["result"]["id"]


async def _set(client: Any, room_id: str, **schedule: Any) -> dict[str, Any]:
    msg = await _call(
        client, {"type": "room_climate/schedule/set", "room_id": room_id, "schedule": schedule}
    )
    assert msg["success"], msg
    return msg["result"]


async def test_turned_on_applies_and_follows_the_slots(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """On: the current slot at once; then each slot start with other settings."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    rooms = entry.runtime_data.rooms
    assert rooms.rooms[room_id].aq_mode == "normal"
    assert hass.states.get(SCHEDULE).state == "off"
    assert hass.states.get(SWITCH).state == "off"

    # off by default, with the three default slots
    msg = await _call(client, {"type": "room_climate/schedule/get", "room_id": room_id})
    assert msg["result"]["schedule"]["enabled"] is False
    assert len(msg["result"]["schedule"]["days"]["sun"]) == 3
    assert msg["result"]["status"] == {"state": "off"}

    started: list[Event] = []
    hass.bus.async_listen(f"{DOMAIN}_slot_started", started.append)
    result = await _set(client, room_id, enabled=True)
    await _settle(hass)
    assert result["status"]["state"] == "following"
    assert rooms.rooms[room_id].aq_mode == "quiet"
    assert rooms.rooms[room_id].hum_target == 45
    assert [e.data["slot_id"] for e in started] == ["s3"]
    assert hass.states.get(SWITCH).state == "on"
    state = hass.states.get(SCHEDULE)
    assert state.state == "following"
    assert state.attributes["purifiers"] == "quiet"
    assert state.attributes["purifiers_next"] == "normal"
    # 19:00-24:00 and 00:00-06:00 set the same: the next change is at 06:00
    assert state.attributes["next_start"].startswith("2026-12-22T06:00:00")
    assert state.attributes["slot_end"].startswith("2026-12-22T00:00:00")
    assert state.attributes["humidifiers"] == "auto_45"
    assert state.attributes["humidifiers_next"] is None
    assert state.attributes["purifiers_override"] is False

    # midnight: the same settings, nothing is sent
    await _at(hass, freezer, "2026-12-22T00:00:01")
    assert len(started) == 1
    # 06:00: normal
    await _at(hass, freezer, "2026-12-22T06:00:00")
    assert rooms.rooms[room_id].aq_mode == "normal"
    assert [e.data["slot_id"] for e in started] == ["s3", "s2"]
    assert started[-1].data["day"] == "tue"
    assert started[-1].data["actions"] == {"purifiers": NORMAL}
    assert hass.states.get(SCHEDULE).attributes["purifiers_next"] == "quiet"

    # off: the room keeps its settings
    await hass.services.async_call("switch", "turn_off", {"entity_id": SWITCH}, blocking=True)
    await _at(hass, freezer, "2026-12-22T19:00:00")
    assert rooms.rooms[room_id].aq_mode == "normal"
    assert hass.states.get(SCHEDULE).state == "off"


async def test_change_on_the_room_overrides_its_group(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """A change by hand holds until the next slot with other settings for that group."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    rooms = entry.runtime_data.rooms
    await _set(client, room_id, enabled=True)
    await _settle(hass)

    # 23:30, the room page: Fast
    await _at(hass, freezer, "2026-12-21T23:30:00")
    msg = await _call(
        client, {"type": "room_climate/cards/set_room", "room_id": room_id, "aq_mode": "fast"}
    )
    assert msg["success"], msg
    await _settle(hass)
    state = hass.states.get(SCHEDULE)
    assert state.state == "overridden"
    assert state.attributes["purifiers_override"] is True
    assert state.attributes["purifiers_override_until"].startswith("2026-12-22T06:00:00")
    assert state.attributes["humidifiers_override"] is False

    # midnight goes on with the same settings: Fast stays
    await _at(hass, freezer, "2026-12-22T00:00:01")
    assert rooms.rooms[room_id].aq_mode == "fast"
    assert hass.states.get(SCHEDULE).state == "overridden"
    # the humidifiers are not overridden: a new target for them still applies
    await rooms.async_change(room_id, hum_target=55)
    await _settle(hass)
    assert hass.states.get(SCHEDULE).attributes["humidifiers_override"] is True

    # 06:00 has other settings for the purifiers: back to the schedule
    await _at(hass, freezer, "2026-12-22T06:00:00")
    assert rooms.rooms[room_id].aq_mode == "normal"
    state = hass.states.get(SCHEDULE)
    assert state.attributes["purifiers_override"] is False
    # the humidifiers' slots are all the same: they stay as set
    assert rooms.rooms[room_id].hum_target == 55
    assert state.attributes["humidifiers_override"] is True
    assert state.attributes["humidifiers_override_until"] is None
    assert state.state == "overridden"

    # resume, one group: the schedule's 45 % at once
    await hass.services.async_call(
        DOMAIN,
        "schedule_resume",
        {"room": SCHEDULE, "group": "humidifiers"},
        blocking=True,
    )
    await _settle(hass)
    assert rooms.rooms[room_id].hum_target == 45
    assert hass.states.get(SCHEDULE).state == "following"


async def test_override_for_some_minutes(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """With the minutes option a change by hand holds that long, then the slot is back."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    rooms = entry.runtime_data.rooms
    await _set(client, room_id, enabled=True, override={"kind": "minutes", "minutes": 30})
    await _settle(hass)
    await rooms.async_change(room_id, aq_mode="manual", manual_level=3)
    await _settle(hass)
    state = hass.states.get(SCHEDULE)
    assert state.attributes["purifiers_override_until"].startswith("2026-12-21T23:45:00")
    await _at(hass, freezer, "2026-12-21T23:40:00")
    assert rooms.rooms[room_id].aq_mode == "manual"
    await _at(hass, freezer, "2026-12-21T23:45:01")
    assert rooms.rooms[room_id].aq_mode == "quiet"
    assert hass.states.get(SCHEDULE).state == "following"


async def test_restart_keeps_a_change_by_hand(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """A reload applies nothing that was applied before: the override and its setting stay."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    await _set(client, room_id, enabled=True)
    await _settle(hass)
    await entry.runtime_data.rooms.async_change(room_id, aq_mode="fast")
    await _settle(hass)

    assert await hass.config_entries.async_reload(entry.entry_id)
    await _settle(hass)
    rooms = entry.runtime_data.rooms
    assert rooms.rooms[room_id].aq_mode == "fast"
    assert hass.states.get(SCHEDULE).state == "overridden"
    await _at(hass, freezer, "2026-12-22T06:00:00")
    assert rooms.rooms[room_id].aq_mode == "normal"


async def test_slot_start_takes_back_devices_changed_by_hand(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """A new slot ends a device's leave-alone time, as resume with devices does.

    The room fan lists until when each purifier is left alone.
    """
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    runner = entry.runtime_data.rooms._runners[room_id]

    def by_hand(percentage: int) -> None:
        bedroom = hass.states.get("fan.bedroom")
        hass.states.async_set(
            "fan.bedroom", "on", {**bedroom.attributes, "percentage": percentage}, context=Context()
        )

    def held() -> list[str]:
        return hass.states.get("fan.living_room").attributes["held_until"]

    # Monday: a slot starts at 23:30
    days = {
        "mon": [
            {"start": "00:00", "end": "23:30", "purifiers": QUIET, "humidifiers": {"mode": "off"}},
            {"start": "23:30", "end": "24:00", "purifiers": NORMAL, "humidifiers": {"mode": "off"}},
        ]
    }
    await _set(client, room_id, enabled=True, days=days)
    await _settle(hass)
    by_hand(100)
    await _settle(hass)
    assert held()[MEMBERS.index("fan.bedroom")].startswith("2026-12-21T23:45:00")
    assert held()[MEMBERS.index("fan.living")] == ""

    # resume with the devices: taken back, without a change of the schedule's state
    await hass.services.async_call(
        DOMAIN, "schedule_resume", {"room": room_id, "devices": True}, blocking=True
    )
    await _settle(hass)
    assert held() == ["", ""]
    assert not runner.paused_until

    # changed by hand again; 23:30 starts a slot: taken back
    by_hand(75)
    await _settle(hass)
    assert held()[MEMBERS.index("fan.bedroom")] != ""
    await _at(hass, freezer, "2026-12-21T23:30:00")
    assert held() == ["", ""]
    assert entry.runtime_data.rooms.rooms[room_id].aq_mode == "normal"


async def test_pause_and_resume(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """A pause applies nothing and overrides nothing; when it ends the slot is back."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    rooms = entry.runtime_data.rooms
    await _set(client, room_id, enabled=True)
    await _settle(hass)
    await hass.services.async_call(
        DOMAIN, "schedule_pause", {"room": SWITCH, "duration": 60}, blocking=True
    )
    await _settle(hass)
    state = hass.states.get(SCHEDULE)
    assert state.state == "paused"
    assert state.attributes["paused_until"].startswith("2026-12-22T00:15:00")
    await rooms.async_change(room_id, aq_mode="fast")
    await _settle(hass)
    assert hass.states.get(SCHEDULE).attributes["purifiers_override"] is False
    await _at(hass, freezer, "2026-12-22T00:15:01")
    assert rooms.rooms[room_id].aq_mode == "quiet"
    assert hass.states.get(SCHEDULE).state == "following"

    # until the next slot with other settings: 06:00
    await hass.services.async_call(
        DOMAIN, "schedule_pause", {"room": room_id, "until_next_slot": True}, blocking=True
    )
    await _settle(hass)
    assert hass.states.get(SCHEDULE).attributes["paused_until"].startswith("2026-12-22T06:00")
    # until resumed
    await hass.services.async_call(DOMAIN, "schedule_pause", {"room": room_id}, blocking=True)
    await _settle(hass)
    assert hass.states.get(SCHEDULE).attributes["paused_until"] is None
    await rooms.async_change(room_id, aq_mode="fast")
    await _at(hass, freezer, "2026-12-22T07:00:00")
    assert rooms.rooms[room_id].aq_mode == "fast"
    await hass.services.async_call(DOMAIN, "schedule_resume", {"room": room_id}, blocking=True)
    await _settle(hass)
    assert rooms.rooms[room_id].aq_mode == "normal"
    assert hass.states.get(SCHEDULE).state == "following"

    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(
            DOMAIN, "schedule_resume", {"room": "fan.bedroom"}, blocking=True
        )


async def test_edit_copy_and_delete(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """An edit of the current slot applies at once; copy day; a bad day; a deleted room."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    rooms = entry.runtime_data.rooms
    await _set(client, room_id, enabled=True)
    await _settle(hass)
    days = {
        "mon": [
            {"start": "00:00", "end": "19:00", "purifiers": NORMAL, "humidifiers": {"mode": "off"}},
            {
                "start": "19:00",
                "end": "24:00",
                "purifiers": {"mode": "manual", "level": 1},
                "humidifiers": {"mode": "off"},
            },
        ]
    }
    result = await _set(client, room_id, enabled=True, days=days)
    await _settle(hass)
    assert rooms.rooms[room_id].aq_mode == "manual"
    assert rooms.rooms[room_id].manual_level == 1
    assert rooms.rooms[room_id].hum_enabled is False
    assert [s["id"] for s in result["schedule"]["days"]["mon"]] == ["s1", "s2"]

    msg = await _call(
        client,
        {
            "type": "room_climate/schedule/copy_day",
            "room_id": room_id,
            "from": "mon",
            "to": ["tue", "wed"],
        },
    )
    assert msg["success"], msg
    days_now = msg["result"]["schedule"]["days"]
    assert days_now["tue"] == days_now["mon"] == days_now["wed"]
    assert len(days_now["thu"]) == 3

    msg = await _call(
        client,
        {
            "type": "room_climate/schedule/set",
            "room_id": room_id,
            "schedule": {"days": {"mon": [{"start": "00:00", "end": "12:00"}]}},
        },
    )
    assert not msg["success"]
    assert msg["error"]["code"] == "invalid"

    msg = await _call(client, {"type": "room_climate/rooms/delete", "room_id": room_id})
    assert msg["success"], msg
    assert room_id not in rooms.schedules.schedules
    msg = await _call(client, {"type": "room_climate/schedule/get", "room_id": room_id})
    assert msg["error"]["code"] == "not_found"


async def test_enable_and_an_edit_without_enabled(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """The panel's switch: schedule/enable. An edit without `enabled` keeps it as it is."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    rooms = entry.runtime_data.rooms
    msg = await _call(
        client, {"type": "room_climate/schedule/enable", "room_id": room_id, "enabled": True}
    )
    assert msg["success"], msg
    await _settle(hass)
    assert msg["result"]["schedule"]["enabled"] is True
    assert msg["result"]["status"]["state"] == "following"
    assert rooms.rooms[room_id].aq_mode == "quiet"
    assert hass.states.get(SWITCH).state == "on"

    # an edit from the panel: no `enabled`, the schedule stays on
    result = await _set(client, room_id, override={"kind": "minutes", "minutes": 30})
    assert result["schedule"]["enabled"] is True
    assert result["schedule"]["override"] == {"kind": "minutes", "minutes": 30}

    msg = await _call(
        client, {"type": "room_climate/schedule/enable", "room_id": room_id, "enabled": False}
    )
    assert msg["success"], msg
    await _settle(hass)
    assert msg["result"]["status"] == {"state": "off"}
    assert hass.states.get(SWITCH).state == "off"
    result = await _set(client, room_id, override={"kind": "next_slot", "minutes": 30})
    assert result["schedule"]["enabled"] is False

    msg = await _call(
        client, {"type": "room_climate/schedule/enable", "room_id": "nope", "enabled": True}
    )
    assert msg["error"]["code"] == "not_found"


async def test_slot_times_across_clock_changes(hass: HomeAssistant) -> None:
    """A slot in the hour the clocks skip starts when they jump; a doubled hour, the first time."""
    await hass.config.async_set_time_zone("Europe/Vienna")
    utc = dt_util.UTC
    assert instant(datetime(2027, 1, 4, 6, 0)) == datetime(2027, 1, 4, 5, 0, tzinfo=utc)
    # 28 March 2027: 02:00 becomes 03:00 (01:00 UTC)
    assert instant(datetime(2027, 3, 28, 2, 30)) == datetime(2027, 3, 28, 1, 0, tzinfo=utc)
    assert instant(datetime(2027, 3, 28, 3, 0)) == datetime(2027, 3, 28, 1, 0, tzinfo=utc)
    # 31 October 2027: 03:00 becomes 02:00 again; 02:30 is the first one (00:30 UTC)
    assert instant(datetime(2027, 10, 31, 2, 30)) == datetime(2027, 10, 31, 0, 30, tzinfo=utc)


WINDOW_SENSOR = "binary_sensor.living_window"
MOTION_SENSOR = "binary_sensor.living_motion"


async def test_conditions_follow_window_and_presence(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """In a slot with conditions, the room's windows and presence pick the settings."""
    entry, client, room_id = await _room(hass, hass_ws_client, freezer)
    rooms = entry.runtime_data.rooms
    hass.states.async_set(WINDOW_SENSOR, "off", {"device_class": "window"})
    hass.states.async_set(MOTION_SENSOR, "on", {"device_class": "motion"})
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {
                "id": room_id,
                "name": "Living room",
                "purifiers": MEMBERS,
                "rise": {"enabled": False},
                "presence_hold_min": 1,
                "sensors": [
                    {"entity_id": WINDOW_SENSOR, "type": "window", "source": "manual"},
                    {"entity_id": MOTION_SENSOR, "type": "presence", "source": "manual"},
                ],
            },
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    slot = {
        "start": "00:00",
        "end": "24:00",
        "purifiers": NORMAL,
        "humidifiers": {"mode": "auto", "target": 45},
        "conditions": [
            {"when": {"window": "open"}, "humidifiers": {"mode": "off"}},
            {"when": {"window": "closed", "presence": "empty"}, "purifiers": QUIET},
        ],
    }
    started: list[Event] = []
    hass.bus.async_listen(f"{DOMAIN}_slot_started", started.append)
    result = await _set(client, room_id, enabled=True, days={day: [slot] for day in DAYS})
    await _settle(hass)
    # occupied, window closed: the slot's own settings
    assert result["status"]["condition"] is None
    assert result["status"]["sensors"] == {"window": "closed", "presence": "occupied"}
    assert result["status"]["conditions"] == 2
    assert rooms.rooms[room_id].aq_mode == "normal"
    assert rooms.rooms[room_id].hum_enabled is True
    state = hass.states.get(SCHEDULE)
    assert state.attributes["condition_window"] is None

    # the window opens: the humidifiers go off at once; the purifiers keep the slot's
    hass.states.async_set(WINDOW_SENSOR, "on", {"device_class": "window"})
    await _settle(hass)
    assert rooms.rooms[room_id].hum_enabled is False
    assert rooms.rooms[room_id].aq_mode == "normal"
    assert started[-1].data["condition"] == {"window": "open"}
    assert started[-1].data["actions"] == {"humidifiers": {"mode": "off"}}
    state = hass.states.get(SCHEDULE)
    assert state.state == "following"
    assert state.attributes["condition_window"] == "open"
    assert state.attributes["condition_presence"] is None
    assert state.attributes["humidifiers"] == "off"

    # closed, and nobody there after the hold: quiet, the humidifiers back on
    hass.states.async_set(WINDOW_SENSOR, "off", {"device_class": "window"})
    hass.states.async_set(MOTION_SENSOR, "off", {"device_class": "motion"})
    await _settle(hass)
    assert rooms.rooms[room_id].hum_enabled is True
    assert rooms.rooms[room_id].aq_mode == "normal"  # still occupied, for the hold
    await _at(hass, freezer, "2026-12-21T23:17:30")
    assert rooms.rooms[room_id].aq_mode == "quiet"
    state = hass.states.get(SCHEDULE)
    assert state.attributes["condition_window"] == "closed"
    assert state.attributes["condition_presence"] == "empty"
    assert state.attributes["purifiers"] == "quiet"

    # a change by hand holds while the room stays as it is
    await rooms.async_change(room_id, aq_mode="fast")
    await _settle(hass)
    assert hass.states.get(SCHEDULE).state == "overridden"
    # someone comes in: other settings for the purifiers, so the schedule takes them back
    hass.states.async_set(MOTION_SENSOR, "on", {"device_class": "motion"})
    await _settle(hass)
    assert rooms.rooms[room_id].aq_mode == "normal"
    assert hass.states.get(SCHEDULE).state == "following"
