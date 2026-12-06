"""Rooms as areas: suggestions, the room's name and device, its values and AQI, the move."""

from __future__ import annotations

from typing import Any

from freezegun.api import FrozenDateTimeFactory
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.const import DOMAIN
from custom_components.room_climate.rooms import GROUPS_STORAGE_KEY, STORAGE_KEY
from homeassistant.core import HomeAssistant
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
)

from .conftest import MAC
from .test_rooms import (
    LIVING_MAC,
    MEMBERS,
    _call,
    _fake_fans,
    _later,
    _pm,
    _purifiers,
    _settle,
    _setup,
)

TEMPERATURE = {
    "device_class": "temperature",
    "state_class": "measurement",
    "unit_of_measurement": "°C",
}
HUMIDITY = {"device_class": "humidity", "state_class": "measurement", "unit_of_measurement": "%"}


def _device_of(hass: HomeAssistant, mac: str) -> dr.DeviceEntry:
    entry = next(
        entry
        for entry in hass.config_entries.async_entries("esphome")
        if dr.async_get(hass).async_get_device_by_connection(
            (dr.CONNECTION_NETWORK_MAC, mac), entry.entry_id
        )
    )
    device = dr.async_get(hass).async_get_device_by_connection(
        (dr.CONNECTION_NETWORK_MAC, mac), entry.entry_id
    )
    assert device is not None
    return device


def _sensor(hass: HomeAssistant, entity_id: str, value: str, attributes: dict[str, Any], **kw: Any):
    """A sensor of another integration, in the registry and with a state."""
    object_id = entity_id.split(".", 1)[1]
    entry = er.async_get(hass).async_get_or_create(
        "sensor", "demo", object_id, suggested_object_id=object_id, **kw
    )
    assert entry.entity_id == entity_id
    hass.states.async_set(entity_id, value, attributes)
    return entry


def _living_room(hass: HomeAssistant) -> ar.AreaEntry:
    """The living room: the living purifier, a thermometer and a hygrometer (assigned)."""
    areas = ar.async_get(hass)
    area = areas.async_create("Living room")
    dr.async_get(hass).async_update_device(_device_of(hass, LIVING_MAC).id, area_id=area.id)
    _sensor(hass, "sensor.living_temperature", "21.5", TEMPERATURE)
    er.async_get(hass).async_update_entity("sensor.living_temperature", area_id=area.id)
    _sensor(hass, "sensor.hall_humidity", "45", HUMIDITY)  # elsewhere, but assigned
    _sensor(hass, "sensor.living_energy", "3", {"device_class": "energy"})
    return areas.async_update(area.id, humidity_entity_id="sensor.hall_humidity")


async def _save_room(client: Any, **room: Any) -> dict[str, Any]:
    msg = await _call(client, {"type": "room_climate/rooms/save", "room": room})
    assert msg["success"], msg
    return msg["result"]


async def test_room_in_an_area(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """Suggested from the area; named and placed as the area; its values."""
    await _fake_fans(hass)
    _purifiers(hass)
    area = _living_room(hass)
    entry = await _setup(hass)
    client = await hass_ws_client(hass)

    msg = await _call(client, {"type": "room_climate/rooms/suggest", "area_id": area.id})
    assert msg["result"] == {
        "area_id": area.id,
        "purifiers": ["fan.living"],
        "humidifiers": [],
        "sensors": [
            {"entity_id": "sensor.living_temperature", "type": "temperature", "picked": False},
            {"entity_id": "sensor.hall_humidity", "type": "humidity", "picked": True},
        ],
    }

    room = await _save_room(
        client,
        area_id=area.id,
        purifiers=["fan.living"],
        sensors=[
            {"entity_id": "sensor.living_temperature", "type": "temperature", "source": "manual"},
            {"entity_id": "sensor.hall_humidity", "type": "humidity", "source": "manual"},
        ],
    )
    await _settle(hass)
    assert room["name"] == "Living room"
    assert room["aq_mode"] == "normal"
    assert [s["entity_id"] for s in room["sensors"]] == [
        "sensor.living_pm25",
        "sensor.living_temperature",
        "sensor.hall_humidity",
    ]
    # its device: named as the area, in it
    device = dr.async_get(hass).async_get_device_by_identifier(
        (DOMAIN, f"room_{room['id']}"), entry.entry_id
    )
    assert device is not None
    assert (device.name, device.model, device.area_id) == ("Living room", "Room", area.id)
    assert hass.states.get("fan.living_room") is not None
    temperature = hass.states.get("sensor.living_room_temperature")
    assert temperature.state == "21.5"
    assert temperature.attributes["unit_of_measurement"] == "°C"
    assert temperature.attributes["combine"] == "avg"
    assert (temperature.attributes["min"], temperature.attributes["max"]) == (21.5, 21.5)
    assert "level" not in temperature.attributes
    assert hass.states.get("sensor.living_room_humidity").state == "45.0"

    # one room per area
    msg = await _call(
        client, {"type": "room_climate/rooms/save", "room": {"area_id": area.id, "purifiers": []}}
    )
    assert msg["error"]["code"] == "area"

    # the area renamed: so is the room, and its device
    ar.async_get(hass).async_update(area.id, name="Lounge")
    await _settle(hass)
    device = dr.async_get(hass).async_get_device_by_identifier(
        (DOMAIN, f"room_{room['id']}"), entry.entry_id
    )
    assert device.name == "Lounge"
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    assert listed["name"] == "Lounge"
    assert listed["state"]["aqi"]["value"] == 28  # PM2.5 5
    assert listed["state"]["values"]["temperature"]["avg"] == 21.5
    assert {p["entity_id"]: p["room_id"] for p in msg["result"]["purifiers"]} == {
        "fan.bedroom": None,
        "fan.living": room["id"],
    }


async def test_room_aqi(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """The room's AQI: from the 10-minute average of its PM2.5 and PM10."""
    await _fake_fans(hass)
    _purifiers(hass)
    area = _living_room(hass)
    await _setup(hass)
    client = await hass_ws_client(hass)
    await _save_room(client, area_id=area.id, purifiers=["fan.living"])
    await _settle(hass)

    # the AQI: the 10-minute average of PM2.5 (17.4 -> 66, Moderate)
    _pm(hass, 17.4)
    await _settle(hass)
    aqi = hass.states.get("sensor.living_room_aqi")
    assert aqi.state == "66"
    assert aqi.attributes["device_class"] == "aqi"
    assert aqi.attributes["category"] == "moderate"
    assert aqi.attributes["main_pollutant"] == "pm25"
    assert aqi.attributes["pm10_aqi"] is None
    await _later(hass, freezer, 5)
    assert hass.states.get("sensor.living_room_aqi").state == "66"
    _pm(hass, 40)  # 112 on its own
    await _later(hass, freezer, 5)
    value = int(hass.states.get("sensor.living_room_aqi").state)
    assert 66 < value < 112  # half of the window at each
    await _later(hass, freezer, 11)
    assert hass.states.get("sensor.living_room_aqi").state == "112"


async def test_room_without_purifier(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Without a purifier a room shows its values; the air-quality entities come with one."""
    await _fake_fans(hass)
    _purifiers(hass)
    area = _living_room(hass)
    await _setup(hass)
    client = await hass_ws_client(hass)

    sensors = [
        {"entity_id": "sensor.living_temperature", "type": "temperature", "source": "manual"}
    ]
    room = await _save_room(client, area_id=area.id, purifiers=[], sensors=sensors)
    await _settle(hass)
    assert hass.states.get("sensor.living_room_temperature").state == "21.5"
    assert hass.states.get("fan.living_room") is None
    assert hass.states.get("switch.living_room_control") is None
    assert hass.states.get("sensor.living_room_level") is None
    assert hass.states.get("sensor.living_room_aqi") is None  # no PM sensor

    await _save_room(client, id=room["id"], area_id=area.id, purifiers=["fan.living"])
    await _settle(hass)
    assert hass.states.get("fan.living_room") is not None
    assert hass.states.get("switch.living_room_control") is not None
    assert hass.states.get("sensor.living_room_aqi") is not None

    await _save_room(client, id=room["id"], area_id=area.id, purifiers=[], sensors=sensors)
    await _settle(hass)
    ent_reg = er.async_get(hass)
    assert ent_reg.async_get("fan.living_room") is None
    assert ent_reg.async_get("sensor.living_room_level") is None
    assert hass.states.get("sensor.living_room_temperature").state == "21.5"


async def test_groups_become_rooms(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_storage: dict[str, Any]
) -> None:
    """The stored groups are rooms; their entities keep their ids; one room per area."""
    _purifiers(hass)
    area = ar.async_get(hass).async_create("Living room")
    groups = {
        "version": 1,
        "key": GROUPS_STORAGE_KEY,
        "data": {
            "groups": [
                {"id": "g1", "name": "Tobi unten", "members": MEMBERS, "area_id": area.id},
                {
                    "id": "g2",
                    "name": "Second",
                    "members": [],
                    "area_id": area.id,
                    "mode": "manual",
                },
            ],
            "dismissed_areas": ["hall"],
        },
    }
    hass_storage[GROUPS_STORAGE_KEY] = groups
    # the group's entity and device, as 0.1 made them
    entry = MockConfigEntry(domain=DOMAIN, title="Room Climate")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, "group_g1")},
        name="Tobi unten",
        model="Purifier group",
    )
    er.async_get(hass).async_get_or_create(
        "fan",
        DOMAIN,
        "group_g1_fan",
        config_entry=entry,
        device_id=device.id,
        suggested_object_id="tobi_unten",
    )
    assert await hass.config_entries.async_setup(entry.entry_id)
    await _settle(hass)

    ent_reg = er.async_get(hass)
    fan = ent_reg.async_get("fan.tobi_unten")
    assert fan.unique_id == "room_g1_fan"
    assert hass.states.get("fan.tobi_unten") is not None
    assert hass.states.get("fan.living_room") is None
    moved = dr.async_get(hass).async_get(device.id)
    assert moved.identifiers == {(DOMAIN, "room_g1")}
    assert (moved.model, moved.area_id, moved.name) == ("Room", area.id, "Living room")
    # entities it did not have yet are named as the room (its area) now
    assert ent_reg.async_get_entity_id("switch", DOMAIN, "room_g1_control") == (
        "switch.living_room_control"
    )

    stored = hass_storage[STORAGE_KEY]["data"]
    assert [(r["id"], r["area_id"], r["aq_mode"]) for r in stored["rooms"]] == [
        ("g1", area.id, "normal"),
        ("g2", None, "manual"),  # its area has a room already: the panel asks
    ]
    assert stored["dismissed_areas"] == ["hall"]
    assert hass_storage[GROUPS_STORAGE_KEY] is groups

    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    assert [r["name"] for r in msg["result"]["rooms"]] == ["Living room", "Second"]
    # the groups' commands still answer, rooms as groups
    msg = await _call(client, {"type": "room_climate/groups/list"})
    group = next(g for g in msg["result"]["groups"] if g["id"] == "g1")
    assert (group["members"], group["mode"]) == (MEMBERS, "auto")
    assert {p["entity_id"]: p["group_id"] for p in msg["result"]["purifiers"]} == {
        "fan.bedroom": "g1",
        "fan.living": "g1",
    }


async def test_groups_save_keeps_the_profile(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A group saved through the groups' commands in Auto keeps the room's profile."""
    await _fake_fans(hass)
    _purifiers(hass)
    area = _living_room(hass)
    await _setup(hass)
    client = await hass_ws_client(hass)
    room = await _save_room(client, area_id=area.id, purifiers=MEMBERS, aq_mode="fast")
    msg = await _call(
        client,
        {
            "type": "room_climate/groups/save",
            "group": {"id": room["id"], "name": "x", "members": MEMBERS, "mode": "auto"},
        },
    )
    assert msg["success"], msg
    assert msg["result"]["aq_mode"] == "fast"
    assert msg["result"]["mode"] == "auto"
    assert msg["result"]["area_id"] == area.id
    assert _device_of(hass, MAC).area_id is None  # the bedroom purifier stays where it was
