"""Room humidity: Auto on the room's humidity, mist and warm mist per level, on/off units."""

from __future__ import annotations

from typing import Any

from freezegun.api import FrozenDateTimeFactory
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.const import DOMAIN
from homeassistant.core import Context, HomeAssistant, ServiceCall
from homeassistant.helpers import area_registry as ar, entity_registry as er
from homeassistant.setup import async_setup_component
from homeassistant.util.percentage import ranged_value_to_percentage

from .conftest import MAC, add_entities, add_esphome_device
from .test_rooms import Calls, _call, _fake_fans, _later, _settle, _setup

ROOM = "humidifier.living_room"
HYGROMETER = "sensor.living_humidity"
PLUG = "switch.mist_plug"
MIST_STEP = 100 / 9


def _mist(level: int) -> int:
    """The percentage of a mist level, of 9."""
    return ranged_value_to_percentage((1, 9), level)


async def _fake_others(hass: HomeAssistant, calls: Calls, *, numbers: bool = True) -> None:
    """Switch and number services that act like the devices, with the call's context.

    The switch and number integrations (ours too) are set up first, so they do
    not replace them. Without `numbers` the real number service stays, for the
    room's own mist level.
    """
    for domain in ("switch", "number"):
        assert await async_setup_component(hass, domain, {})

    async def handle(call: ServiceCall) -> None:
        entity_id = call.data["entity_id"]
        calls.append(
            (
                f"{call.domain}.{call.service}",
                entity_id,
                {k: v for k, v in call.data.items() if k != "entity_id"},
            )
        )
        state = hass.states.get(entity_id)
        if call.domain == "number":
            value = str(call.data["value"])
        else:
            value = "on" if call.service == "turn_on" else "off"
        hass.states.async_set(entity_id, value, state.attributes, context=call.context)

    services = [("switch", "turn_on"), ("switch", "turn_off")]
    if numbers:
        services.append(("number", "set_value"))
    for domain, service in services:
        hass.services.async_register(domain, service, handle)


async def _oasismist(hass: HomeAssistant) -> dict[str, str]:
    """An OasisMist 450S in the living room, off: 9 mist levels, warm mist, a tank."""
    hass.config.components.add("esphome")
    add_esphome_device(
        hass, "living-humidifier", MAC, "Living mist", "1.9.0 esphome", model="OASISMIST450S"
    )
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.humidifier": "Humidifier",
            "number.warm_level": "Warm Mist Level",
            "binary_sensor.water_tank_empty": "Water Tank Empty",
        },
    )
    hass.states.async_set(
        ids["fan.humidifier"],
        "off",
        {
            "preset_mode": "Manual",
            "preset_modes": ["Manual", "Sleep", "Auto"],
            "percentage": 0,
            "percentage_step": MIST_STEP,
        },
    )
    hass.states.async_set(ids["number.warm_level"], "0", {"min": 0, "max": 3})
    hass.states.async_set(ids["binary_sensor.water_tank_empty"], "off")
    hass.states.async_set(
        HYGROMETER, "44", {"device_class": "humidity", "unit_of_measurement": "%"}
    )
    hass.states.async_set(PLUG, "off")
    return ids


def _humidity(hass: HomeAssistant, value: float) -> None:
    hass.states.async_set(
        HYGROMETER, str(value), {"device_class": "humidity", "unit_of_measurement": "%"}
    )


async def _room(hass: HomeAssistant, client: Any, **room: Any) -> dict[str, Any]:
    area = ar.async_get(hass).async_get_or_create("Living room")
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {
                "area_id": area.id,
                "sensors": [{"entity_id": HYGROMETER, "type": "humidity", "source": "manual"}],
                **room,
            },
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    return msg["result"]


def _unit(hass: HomeAssistant) -> str:
    entity_id = er.async_get(hass).async_get_entity_id("humidifier", DOMAIN, f"{MAC}-humidifier")
    assert entity_id is not None
    return entity_id


async def test_humidity_auto(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """Levels from how far below the target; mist and warm mist per level; off at the target."""
    calls = await _fake_fans(hass)
    await _fake_others(hass, calls)
    ids = await _oasismist(hass)
    fan, warm = ids["fan.humidifier"], ids["number.warm_level"]
    await _setup(hass)
    client = await hass_ws_client(hass)
    unit = _unit(hass)

    await _room(hass, client, humidifiers=[unit], hum_target=50)
    # 6 % below: level 3 -> mist 7 of 9 (the levels spread over 1..9), warm 2
    assert calls == [
        ("turn_on", fan, {"percentage": _mist(7)}),
        ("number.set_value", warm, {"value": 2}),
    ]
    state = hass.states.get(ROOM)
    assert state.state == "on"
    assert state.attributes["mode"] == "Auto"
    assert state.attributes["humidity"] == 50
    assert state.attributes["current_humidity"] == 44
    assert state.attributes["action"] == "humidifying"
    assert state.attributes["level"] == 3
    assert state.attributes["reason"] == "Room 44 %, 6 % below the target 50 %"
    assert state.attributes["humidifiers_in_control"] == [unit]
    calls.clear()

    # 1 % below: down one level per hold time
    _humidity(hass, 49)
    await _settle(hass)
    assert calls == []
    await _later(hass, freezer, 3)
    assert calls == [
        ("turn_on", fan, {"percentage": _mist(4)}),
        ("number.set_value", warm, {"value": 1}),
    ]
    calls.clear()

    # at the target: off at once; and not on again until 2 % below
    _humidity(hass, 50)
    await _settle(hass)
    assert calls == [("turn_off", fan, {})]
    assert hass.states.get(ROOM).attributes["action"] == "idle"
    calls.clear()
    _humidity(hass, 48.5)
    await _settle(hass)
    assert calls == []
    assert hass.states.get(ROOM).attributes["reason"] == "Room 48.5 %: starts below 48 %"
    _humidity(hass, 47.5)
    await _settle(hass)
    # level 1: mist 1, warm mist off
    assert calls == [
        ("turn_on", fan, {"percentage": _mist(1)}),
        ("number.set_value", warm, {"value": 0}),
    ]
    calls.clear()


async def test_humidity_by_hand_and_room_entity(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A change by hand pauses the unit; the room's humidifier sets the target and control.

    A new target ends the pause: the room sets the unit at once.
    """
    calls = await _fake_fans(hass)
    await _fake_others(hass, calls)
    ids = await _oasismist(hass)
    fan = ids["fan.humidifier"]
    await _setup(hass)
    client = await hass_ws_client(hass)
    room = await _room(hass, client, humidifiers=[_unit(hass)], hum_target=50)
    calls.clear()
    assert er.async_get(hass).async_get(ROOM).translation_key == "room_humidifier"

    # a mist level set by hand: the room leaves that unit alone
    state = hass.states.get(fan)
    hass.states.async_set(fan, "on", {**state.attributes, "percentage": 55}, context=Context())
    _humidity(hass, 40)
    await _settle(hass)
    assert calls == []
    assert hass.states.get(ROOM).attributes["humidifiers_in_control"] == []

    # the target and the control through the room's humidifier
    await hass.services.async_call(
        "humidifier", "set_humidity", {"entity_id": ROOM, "humidity": 45}, blocking=True
    )
    await _settle(hass)
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    assert (listed["id"], listed["hum_target"]) == (room["id"], 45)
    assert listed["state"]["humidity"]["target"] == 45
    # the new target takes the unit back from the change by hand
    assert hass.states.get(ROOM).attributes["humidifiers_in_control"] == [_unit(hass)]
    assert [c[1] for c in calls] == [fan, ids["number.warm_level"]]
    await hass.services.async_call("humidifier", "turn_off", {"entity_id": ROOM}, blocking=True)
    await _settle(hass)
    assert ("turn_off", fan, {}) in calls  # off means off, the paused unit too
    assert hass.states.get(ROOM).state == "off"


async def test_room_humidifier_problems(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """The room's humidifier lists its units that are offline, have no tank or no water."""
    calls = await _fake_fans(hass)
    await _fake_others(hass, calls)
    ids = await _oasismist(hass)
    removed = add_entities(hass, MAC, {"binary_sensor.tank_removed": "Tank Removed"})[
        "binary_sensor.tank_removed"
    ]
    hass.states.async_set(removed, "off")
    await _setup(hass)
    client = await hass_ws_client(hass)
    unit = _unit(hass)
    await _room(hass, client, humidifiers=[unit, PLUG], hum_target=50)
    attributes = hass.states.get(ROOM).attributes
    assert attributes["humidifiers"] == [unit, PLUG]
    assert (attributes["offline"], attributes["no_tank"], attributes["no_water"]) == ([], [], [])
    assert "filter_low" not in attributes  # a humidifier has no filter to report
    # what each does, in the order of `humidifiers`: the unit's own mist level (7 of 9);
    # a plug has no mode and no level
    assert attributes["names"] == ["Living mist", "mist plug"]
    assert (attributes["modes"], attributes["levels"]) == (["manual", "manual"], [7, 0])

    hass.states.async_set(ids["binary_sensor.water_tank_empty"], "on")
    await _settle(hass)
    attributes = hass.states.get(ROOM).attributes
    assert (attributes["no_tank"], attributes["no_water"]) == ([], [unit])

    hass.states.async_set(removed, "on")  # out, and empty: no tank only
    await _settle(hass)
    attributes = hass.states.get(ROOM).attributes
    assert (attributes["no_tank"], attributes["no_water"]) == ([unit], [])

    fan = hass.states.get(ids["fan.humidifier"])
    hass.states.async_set(ids["fan.humidifier"], "unavailable", fan.attributes)
    await _settle(hass)
    attributes = hass.states.get(ROOM).attributes
    assert attributes["offline"] == [unit]
    assert (attributes["no_tank"], attributes["no_water"]) == ([], [])
    assert (attributes["modes"], attributes["levels"]) == (["offline", "manual"], [0, 0])


async def test_on_off_units_tank_and_manual(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A plug is on at any level; a unit without water is skipped; Manual lets go."""
    calls = await _fake_fans(hass)
    await _fake_others(hass, calls)
    ids = await _oasismist(hass)
    hass.states.async_set(ids["binary_sensor.water_tank_empty"], "on")
    await _setup(hass)
    client = await hass_ws_client(hass)
    unit = _unit(hass)

    room = await _room(hass, client, humidifiers=[unit, PLUG], hum_target=50)
    assert calls == [("switch.turn_on", PLUG, {})]
    humidity = hass.states.get(ROOM).attributes
    assert humidity["humidifiers_in_control"] == [PLUG]
    calls.clear()

    _humidity(hass, 51)
    await _settle(hass)
    assert calls == [("switch.turn_off", PLUG, {})]
    calls.clear()

    # Manual: hands off
    await hass.services.async_call(
        "humidifier", "set_mode", {"entity_id": ROOM, "mode": "Manual"}, blocking=True
    )
    _humidity(hass, 30)
    await _settle(hass)
    assert calls == []
    assert hass.states.get(ROOM).attributes["status"] == "manual"

    # Manual at a level: every humidifier at its step for it, the plug on
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {**room, "hum_mode": "manual", "hum_manual_level": 2},
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    assert calls == [("switch.turn_on", PLUG, {})]
    attributes = hass.states.get(ROOM).attributes
    assert (attributes["status"], attributes["level"]) == ("manual", 2)
    assert attributes["reason"] == "Manual: every humidifier at level 2"
    calls.clear()

    # without a humidifier the room has no humidifier entity
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {"id": room["id"], "area_id": room["area_id"], "humidifiers": []},
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    assert er.async_get(hass).async_get(ROOM) is None


async def test_panel_humidifiers_and_preview(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """The panel lists the humidifiers; the editor's preview shows their mist."""
    calls = await _fake_fans(hass)
    await _fake_others(hass, calls)
    ids = await _oasismist(hass)
    await _setup(hass)
    client = await hass_ws_client(hass)
    unit = _unit(hass)

    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["humidifiers"]
    assert listed["entity_id"] == unit
    assert listed["fan"] == ids["fan.humidifier"]
    assert (listed["speeds"], listed["sleep"], listed["warm"]) == (9, True, True)
    assert listed["room_id"] is None

    area = ar.async_get(hass).async_get_or_create("Living room")
    room = {
        "area_id": area.id,
        "sensors": [{"entity_id": HYGROMETER, "type": "humidity", "source": "manual"}],
        "humidifiers": [unit, PLUG],
        "hum_target": 50,
    }
    msg = await _call(client, {"type": "room_climate/rooms/preview", "room": room})
    assert msg["success"], msg
    # 6 % below: level 3, mist 7 of 9 and warm 2; the plug is on
    assert msg["result"]["humidity"] == {
        "humidity": 44,
        "deficit": 6,
        "level": 3,
        "units": [
            {"entity_id": unit, "step": 7, "warm": 2},
            {"entity_id": PLUG, "step": True, "warm": None},
        ],
    }
    # 1 % below and not running yet: it starts only 2 % below the target
    _humidity(hass, 49)
    msg = await _call(client, {"type": "room_climate/rooms/preview", "room": room})
    assert msg["result"]["humidity"]["level"] == 0
    assert msg["result"]["humidity"]["units"][1]["step"] is False
    # Manual: nothing
    msg = await _call(
        client,
        {"type": "room_climate/rooms/preview", "room": {**room, "hum_mode": "manual"}},
    )
    assert msg["result"]["humidity"]["level"] == 0

    msg = await _call(client, {"type": "room_climate/rooms/save", "room": room})
    assert msg["success"], msg
    await _settle(hass)
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    assert msg["result"]["humidifiers"][0]["room_id"] == msg["result"]["rooms"][0]["id"]

    # the dashboard cards: the room with its humidifiers and its humidifier entity
    msg = await _call(client, {"type": "room_climate/cards"})
    (card_room,) = msg["result"]["rooms"]
    assert card_room["humidifiers"] == [unit, PLUG]
    assert card_room["entities"]["humidifier"] == ROOM


async def test_card_sets_a_room(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_read_only_access_token: str
) -> None:
    """A room card's row, any user: power, modes, Manual's levels, Auto's profile, target."""
    await _setup(hass)
    admin = await hass_ws_client(hass)
    _humidity(hass, 44)
    room = await _room(hass, admin, humidifiers=[PLUG], aq_mode="quiet")
    user = await hass_ws_client(hass, hass_read_only_access_token)

    async def set_room(**changes: Any) -> dict[str, Any]:
        msg = await _call(
            user, {"type": "room_climate/cards/set_room", "room_id": room["id"], **changes}
        )
        assert msg["success"], msg
        await _settle(hass)
        return (await _call(admin, {"type": "room_climate/rooms/list"}))["result"]["rooms"][0]

    saved = await set_room(aq_mode="manual", manual_level=3)
    assert (saved["aq_mode"], saved["manual_level"], saved["aq_profile"]) == ("manual", 3, "quiet")
    # Auto: back to the profile it had
    saved = await set_room(aq_mode="auto")
    assert (saved["aq_mode"], saved["aq_profile"]) == ("quiet", "quiet")
    saved = await set_room(enabled=False, aq_mode="fast", aq_profile="fast")
    assert (saved["enabled"], saved["aq_mode"], saved["aq_profile"]) == (False, "fast", "fast")
    saved = await set_room(hum_enabled=True, hum_mode="manual", hum_manual_level=2)
    assert (saved["hum_mode"], saved["hum_manual_level"]) == ("manual", 2)
    saved = await set_room(hum_mode="auto", hum_target=55)
    assert (saved["hum_mode"], saved["hum_target"]) == ("auto", 55)
    # out of range, or no such room: refused
    msg = await _call(
        user, {"type": "room_climate/cards/set_room", "room_id": room["id"], "manual_level": 5}
    )
    assert not msg["success"]
    msg = await _call(
        user, {"type": "room_climate/cards/set_room", "room_id": "x", "enabled": True}
    )
    assert msg["error"]["code"] == "not_found"


async def test_mist_level_number(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The room's mist level: 1-4 is Manual at that level and turns it on, 0 hands off."""
    calls = await _fake_fans(hass)
    await _fake_others(hass, calls, numbers=False)
    hass.states.async_set(PLUG, "off")
    await _setup(hass)
    client = await hass_ws_client(hass)
    room = await _room(hass, client, humidifiers=[PLUG], hum_target=50, hum_enabled=False)
    number = "number.living_room_mist_level"
    entry = er.async_get(hass).async_get(number)
    assert entry is not None and entry.translation_key == "room_mist_level"
    state = hass.states.get(number)
    assert (state.state, state.attributes["max"], state.attributes["manual"]) == ("0", 4, False)

    await hass.services.async_call(
        "number", "set_value", {"entity_id": number, "value": 3}, blocking=True
    )
    await _settle(hass)
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    assert (listed["hum_enabled"], listed["hum_mode"], listed["hum_manual_level"]) == (
        True,
        "manual",
        3,
    )
    assert (hass.states.get(number).state, hass.states.get(ROOM).attributes["level"]) == ("3", 3)
    assert ("switch.turn_on", PLUG, {}) in calls
    assert hass.states.get(number).attributes["manual"] is True

    # 0: Manual, hands off
    await hass.services.async_call(
        "number", "set_value", {"entity_id": number, "value": 0}, blocking=True
    )
    await _settle(hass)
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    assert (listed["hum_mode"], listed["hum_manual_level"]) == ("manual", None)
    assert hass.states.get(number).state == "0"

    # without a humidifier the room has no mist level
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {"id": room["id"], "area_id": room["area_id"], "humidifiers": []},
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    assert er.async_get(hass).async_get(number) is None
