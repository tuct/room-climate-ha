"""Thermostats in a room, shown only: the main one and the A/C units."""

from __future__ import annotations

from typing import Any

from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, device_registry as dr

from .test_profile_climate import AC, HEATING, climate_device
from .test_rooms import _call, _settle, _setup

AC_READING = {**AC, "current_temperature": 24, "temperature": 23}


async def _office(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> tuple[Any, ar.AreaEntry, dict[str, tuple[str, dict[str, str]]]]:
    """The office: a valve, its Versatile Thermostat and an A/C unit."""
    area = ar.async_get(hass).async_create("Office")
    units = {
        "valve": climate_device(hass, "Office valve", "zha", HEATING),
        "vt": climate_device(hass, "Office VT", "versatile_thermostat", HEATING),
        "ac": climate_device(hass, "Office AC", "daikin", AC_READING, state="cool"),
    }
    for device_id, _ in units.values():
        dr.async_get(hass).async_update_device(device_id, area_id=area.id)
    await _setup(hass)
    return await hass_ws_client(hass), area, units


async def test_room_heating(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """Suggested from the area, the wrapper first; the room's heating and temperature."""
    client, area, units = await _office(hass, hass_ws_client)
    valve_id = units["valve"][0]
    vt_id, vt = units["vt"]
    ac_id, ac = units["ac"]

    msg = await _call(client, {"type": "room_climate/rooms/suggest", "area_id": area.id})
    assert msg["result"]["thermostat"] == vt_id  # the wrapper before the valve
    assert msg["result"]["ac_units"] == [ac_id]

    # an A/C unit is no main thermostat, a valve no A/C unit
    room = {"area_id": area.id, "purifiers": []}
    msg = await _call(
        client, {"type": "room_climate/rooms/save", "room": {**room, "thermostat": ac_id}}
    )
    assert not msg["success"]
    msg = await _call(
        client, {"type": "room_climate/rooms/save", "room": {**room, "ac_units": [valve_id]}}
    )
    assert not msg["success"]

    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {**room, "thermostat": vt_id, "ac_units": [ac_id]},
        },
    )
    assert msg["success"], msg
    saved = msg["result"]
    assert saved["thermostat"] == vt_id
    assert saved["ac_units"] == [ac_id]
    # their readings, from the climate entities' attribute, are the room's temperature
    assert {
        (s["entity_id"], s.get("attribute")) for s in saved["sensors"] if s["type"] == "temperature"
    } == {(vt["climate"], "current_temperature"), (ac["climate"], "current_temperature")}
    await _settle(hass)
    temperature = hass.states.get("sensor.office_temperature")
    assert float(temperature.state) == 22.25  # the average of 20.5 and 24
    assert temperature.attributes["unit_of_measurement"] == "°C"

    heating = hass.states.get("sensor.office_heating")
    assert heating.state == "idle"  # no hvac_action: it does not say it heats
    assert heating.attributes["target"] == 21
    assert heating.attributes["current"] == 20.5
    assert heating.attributes["thermostat"] == vt_id
    assert heating.attributes["ac_units"][0]["mode"] == "cool"

    hass.states.async_set(vt["climate"], "heat", {**HEATING, "hvac_action": "heating"})
    await _settle(hass)
    assert hass.states.get("sensor.office_heating").state == "heating"

    hass.states.async_set(vt["climate"], "heat", {**HEATING, "hvac_action": "idle"})
    hass.states.async_set(ac["climate"], "cool", {**AC_READING, "hvac_action": "cooling"})
    await _settle(hass)
    assert hass.states.get("sensor.office_heating").state == "cooling"

    hass.states.async_set(vt["climate"], "off", HEATING)
    hass.states.async_set(ac["climate"], "off", AC_READING)
    await _settle(hass)
    assert hass.states.get("sensor.office_heating").state == "off"

    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    assert listed["entities"]["heating"] == "sensor.office_heating"
    assert listed["state"]["heating"]["state"] == "off"
    thermostats = {t["device_id"]: t for t in msg["result"]["thermostats"]}
    assert thermostats[vt_id]["room_id"] == listed["id"]
    assert thermostats[vt_id]["wrapper"] is True
    assert thermostats[ac_id]["type"] == "ac"
    assert thermostats[valve_id]["room_id"] is None


async def test_the_cards_get_the_heating(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """The room card: the room's thermostat and A/C units by their climate entities."""
    client, area, units = await _office(hass, hass_ws_client)
    vt_id, vt = units["vt"]
    ac_id, ac = units["ac"]
    room = {"area_id": area.id, "purifiers": [], "thermostat": vt_id, "ac_units": [ac_id]}
    assert (await _call(client, {"type": "room_climate/rooms/save", "room": room}))["success"]
    await _settle(hass)

    msg = await _call(client, {"type": "room_climate/cards"})
    (card_room,) = msg["result"]["rooms"]
    assert card_room["aqi_from"] == "calculated"
    assert card_room["thermostat"] == vt["climate"]
    assert card_room["ac_units"] == [
        {"entity_id": ac["climate"], "name": "Office AC", "target_step": None}
    ]
    assert card_room["entities"]["heating"] == "sensor.office_heating"


async def test_one_room_each(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """A thermostat is in one room; without any the heating sensor goes."""
    client, area, units = await _office(hass, hass_ws_client)
    ac_id = units["ac"][0]
    room = {"area_id": area.id, "purifiers": []}
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {**room, "thermostat": units["vt"][0], "ac_units": [ac_id]},
        },
    )
    assert msg["success"], msg
    saved = msg["result"]
    await _settle(hass)
    assert hass.states.get("sensor.office_heating") is not None

    other = ar.async_get(hass).async_create("Hall")
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {"area_id": other.id, "purifiers": [], "ac_units": [ac_id]},
        },
    )
    assert not msg["success"]
    assert "Already in the room" in msg["error"]["message"]

    # without them the heating sensor goes
    await _call(
        client,
        {"type": "room_climate/rooms/save", "room": {**room, "id": saved["id"]}},
    )
    await _settle(hass)
    assert hass.states.get("sensor.office_heating") is None


async def test_the_room_level_thermostat_first(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A room-level thermostat before a wrapper; an area's only valve otherwise."""
    area = ar.async_get(hass).async_create("Den")
    valve_id, _ = climate_device(hass, "Den valve", "zha", HEATING)
    room_id, _ = climate_device(hass, "Den room", "zha", HEATING)
    dr.async_get(hass).async_update_device(valve_id, area_id=area.id)
    entry = await _setup(hass)
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": "room_climate/rooms/suggest", "area_id": area.id})
    assert msg["result"]["thermostat"] == valve_id  # the only one

    dr.async_get(hass).async_update_device(room_id, area_id=area.id)
    await entry.runtime_data.index.async_refresh()
    msg = await _call(client, {"type": "room_climate/rooms/suggest", "area_id": area.id})
    assert msg["result"]["thermostat"] is None  # two valves: the user picks

    await entry.runtime_data.store.async_save(room_id, {"options": {"room_level": True}})
    await entry.runtime_data.index.async_refresh()
    msg = await _call(client, {"type": "room_climate/rooms/suggest", "area_id": area.id})
    assert msg["result"]["thermostat"] == room_id
