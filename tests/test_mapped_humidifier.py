"""A mapped humidifier (its own humidifier entity and a mist number) run by a room."""

from __future__ import annotations

from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.rooms import mist_step, mist_values
from custom_components.room_climate.rooms_logic import DEFAULT_MEMBER_SPEEDS
from homeassistant.core import Context, HomeAssistant, ServiceCall, State
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er

from .test_rooms import Calls, _call, _settle, _setup

HYGROMETER = "sensor.living_humidity"


def test_mist_steps() -> None:
    nine = State("number.m", "1", {"min": 1, "max": 9, "step": 1})
    assert mist_values(nine) == [float(v) for v in range(1, 10)]
    assert [mist_step(nine, level, DEFAULT_MEMBER_SPEEDS) for level in (1, 2, 3, 4)] == [1, 4, 7, 9]
    assert mist_step(nine, 0, DEFAULT_MEMBER_SPEEDS) is None
    assert mist_values(State("number.m", "unavailable", {"min": 1, "max": 9})) == []
    assert mist_values(State("number.m", "1", {})) == []


def _vesync_humidifier(hass: HomeAssistant) -> tuple[str, dict[str, str]]:
    """A humidifier of another integration, off: its device id and entities."""
    entry = MockConfigEntry(domain="vesync")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={("vesync", "office")}, name="Office mist"
    )
    ids = {}
    for key, domain in (
        ("humidifier", "humidifier"),
        ("mist", "number"),
        ("low_water", "binary_sensor"),
    ):
        entity = er.async_get(hass).async_get_or_create(
            domain, "vesync", f"office-{key}", device_id=device.id, config_entry=entry
        )
        ids[key] = entity.entity_id
    hass.states.async_set(
        ids["humidifier"],
        "off",
        {"humidity": 50, "available_modes": ["manual", "auto", "sleep"], "mode": "manual"},
    )
    hass.states.async_set(ids["mist"], "1", {"min": 1, "max": 9, "step": 1})
    hass.states.async_set(ids["low_water"], "off")
    hass.states.async_set(
        HYGROMETER, "44", {"device_class": "humidity", "unit_of_measurement": "%"}
    )
    return device.id, ids


def _fake_services(hass: HomeAssistant, calls: Calls) -> None:
    """The humidifier and number services of the mapped unit: the state follows."""

    async def handle(call: ServiceCall) -> None:
        entity_id = call.data["entity_id"]
        data = {k: v for k, v in call.data.items() if k != "entity_id"}
        calls.append((f"{call.domain}.{call.service}", entity_id, data))
        state = hass.states.get(entity_id)
        value = str(call.data["value"]) if call.domain == "number" else call.service[5:]
        hass.states.async_set(entity_id, value, state.attributes, context=call.context)

    for domain, service in (
        ("humidifier", "turn_on"),
        ("humidifier", "turn_off"),
        ("number", "set_value"),
    ):
        hass.services.async_register(domain, service, handle)


async def test_a_mapped_humidifier_no_tank(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A tank that is out is no tank, also when its unit reports no water; back in, no water."""
    device_id, ids = _vesync_humidifier(hass)
    tank = (
        er.async_get(hass)
        .async_get_or_create("binary_sensor", "vesync", "office-tank", device_id=device_id)
        .entity_id
    )
    hass.states.async_set(tank, "off")
    await _setup(hass)
    _fake_services(hass, [])
    client = await hass_ws_client(hass)
    unit = ids["humidifier"]
    roles = {
        "humidifier.humidifier": unit,
        "number.mist_level": ids["mist"],
        "binary_sensor.water_tank_empty": ids["low_water"],
        "binary_sensor.tank_removed": tank,
    }
    msg = await _call(
        client,
        {
            "type": "room_climate/device_store/save",
            "device_id": device_id,
            "record": {"kind": "humidifier", "roles": roles},
        },
    )
    assert msg["success"], msg
    area = ar.async_get(hass).async_get_or_create("Living room")
    room = {"area_id": area.id, "humidifiers": [unit], "hum_target": 50, "sensors": []}
    msg = await _call(client, {"type": "room_climate/rooms/save", "room": room})
    assert msg["success"], msg
    await _settle(hass)
    entity = "humidifier.living_room"
    attributes = hass.states.get(entity).attributes
    assert (attributes["no_tank"], attributes["no_water"]) == ([], [])
    assert "tank_low" not in attributes and "filter_low" not in attributes
    assert (attributes["names"], attributes["modes"], attributes["levels"]) == (
        ["Office mist"],
        ["off"],
        [0],
    )

    # on at its mist number's fourth step (1 to 9): level 4, in its own mode
    hass.states.async_set(unit, "on", {**hass.states.get(unit).attributes, "mode": "Auto"})
    hass.states.async_set(ids["mist"], "4", hass.states.get(ids["mist"]).attributes)
    await _settle(hass)
    attributes = hass.states.get(entity).attributes
    assert (attributes["modes"], attributes["levels"]) == (["auto"], [4])

    # the tank taken out: the unit reports no water too, the tank is the cause
    hass.states.async_set(tank, "on")
    hass.states.async_set(ids["low_water"], "on")
    await _settle(hass)
    attributes = hass.states.get(entity).attributes
    assert (attributes["no_tank"], attributes["no_water"]) == ([unit], [])

    # back in, still empty
    hass.states.async_set(tank, "off")
    await _settle(hass)
    attributes = hass.states.get(entity).attributes
    assert (attributes["no_tank"], attributes["no_water"]) == ([], [unit])


async def test_a_room_runs_a_mapped_humidifier(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    device_id, ids = _vesync_humidifier(hass)
    entry = await _setup(hass)
    calls: Calls = []
    _fake_services(hass, calls)
    client = await hass_ws_client(hass)
    unit, mist = ids["humidifier"], ids["mist"]

    roles = {
        "humidifier.humidifier": unit,
        "number.mist_level": mist,
        "binary_sensor.water_tank_empty": ids["low_water"],
    }
    msg = await _call(
        client,
        {
            "type": "room_climate/device_store/save",
            "device_id": device_id,
            "record": {"kind": "humidifier", "roles": roles},
        },
    )
    assert msg["success"], msg
    manager = entry.runtime_data.rooms
    info = manager.humidifiers()[unit]
    assert info.fan is None and info.mist == mist

    # the room editor sees its 9 mist levels
    rooms = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = [h for h in rooms["result"]["humidifiers"] if h["entity_id"] == unit]
    assert listed["speeds"] == 9

    area = ar.async_get(hass).async_get_or_create("Living room")
    room = {
        "area_id": area.id,
        "humidifiers": [unit],
        "hum_target": 50,
        "sensors": [{"entity_id": HYGROMETER, "type": "humidity", "source": "manual"}],
    }
    msg = await _call(client, {"type": "room_climate/rooms/save", "room": room})
    assert msg["success"], msg
    await _settle(hass)
    # 6 % below the target: level 3, on at mist 7 of 9
    assert calls == [
        ("humidifier.turn_on", unit, {}),
        ("number.set_value", mist, {"value": 7.0}),
    ]
    preview = await _call(client, {"type": "room_climate/rooms/preview", "room": msg["result"]})
    assert preview["result"]["humidity"]["units"][0]["step"] == 7

    # a person's mist pauses it
    runner = manager._runners[msg["result"]["id"]]
    hass.states.async_set(mist, "2", hass.states.get(mist).attributes, context=Context())
    await _settle(hass)
    assert unit in runner.hum_paused_until

    # humidity control off: the unit goes off
    calls.clear()
    runner.hum_paused_until.clear()
    msg = await _call(
        client,
        {"type": "room_climate/rooms/save", "room": {**msg["result"], "hum_enabled": False}},
    )
    assert msg["success"], msg
    await _settle(hass)
    assert ("humidifier.turn_off", unit, {}) in calls


async def test_the_page_of_a_mapped_humidifier(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    device_id, ids = _vesync_humidifier(hass)
    entry = await _setup(hass)
    client = await hass_ws_client(hass)
    roles = {"humidifier.humidifier": ids["humidifier"], "number.mist_level": ids["mist"]}
    await _call(
        client,
        {
            "type": "room_climate/device_store/save",
            "device_id": device_id,
            "record": {"kind": "humidifier", "roles": roles},
        },
    )
    device = entry.runtime_data.index.devices[device_id]
    assert device.kind == "humidifier"
    assert device.humidifier == ids["humidifier"]
    assert device.online is True  # off, not unavailable
    cards = await _call(client, {"type": "room_climate/cards"})
    assert any(h["entity_id"] == ids["humidifier"] for h in cards["result"]["humidifiers"])
    assert not any(c for c in cards["result"]["humidifiers"] if c["entity_id"] is None)
