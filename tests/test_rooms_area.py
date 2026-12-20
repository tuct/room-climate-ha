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
CO2 = {"device_class": "carbon_dioxide", "state_class": "measurement", "unit_of_measurement": "ppm"}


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
        "thermostat": None,
        "ac_units": [],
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


WINDOW = "binary_sensor.living_window"
DOOR = "binary_sensor.terrace_door"
MOTION = "binary_sensor.living_motion"


def _binary(hass: HomeAssistant, entity_id: str, value: str, device_class: str, area_id: str):
    """A binary sensor of another integration, in an area."""
    object_id = entity_id.split(".", 1)[1]
    ent_reg = er.async_get(hass)
    ent_reg.async_get_or_create("binary_sensor", "demo", object_id, suggested_object_id=object_id)
    ent_reg.async_update_entity(entity_id, area_id=area_id)
    hass.states.async_set(entity_id, value, {"device_class": device_class})


async def _room_with_windows(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> tuple[Any, ar.AreaEntry, list[dict[str, Any]]]:
    """The living room with a window, a door, a motion sensor and a smoke detector."""
    await _fake_fans(hass)
    _purifiers(hass)
    area = _living_room(hass)
    _binary(hass, WINDOW, "off", "window", area.id)
    _binary(hass, DOOR, "off", "door", area.id)
    _binary(hass, MOTION, "off", "motion", area.id)
    _binary(hass, "binary_sensor.living_smoke", "off", "smoke", area.id)  # not a room's
    await _setup(hass)
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": "room_climate/rooms/suggest", "area_id": area.id})
    binary = [s for s in msg["result"]["sensors"] if s["entity_id"].startswith("binary_sensor.")]
    return client, area, binary


async def test_windows(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The area's window and presence sensors are picked, its doors offered; the room shows them."""
    client, area, binary = await _room_with_windows(hass, hass_ws_client)
    assert binary == [
        {"entity_id": WINDOW, "type": "window", "picked": True},
        {"entity_id": DOOR, "type": "door", "picked": False},
        {"entity_id": MOTION, "type": "presence", "picked": True},
    ]
    room = await _save_room(
        client,
        area_id=area.id,
        purifiers=["fan.living"],
        sensors=[{**s, "source": "manual"} for s in binary],
    )
    await _settle(hass)
    room_window = hass.states.get("binary_sensor.living_room_window")
    assert room_window.state == "off"
    assert room_window.attributes["device_class"] == "window"
    assert room_window.attributes["open"] == []
    assert room_window.attributes["count"] == 1
    room_door = hass.states.get("binary_sensor.living_room_door")
    assert room_door.state == "off"
    assert room_door.attributes["device_class"] == "door"
    assert room_door.attributes["count"] == 1
    room_presence = hass.states.get("binary_sensor.living_room_presence")
    assert room_presence.state == "off"
    assert room_presence.attributes["device_class"] == "occupancy"
    assert room_presence.attributes["count"] == 1
    # shown only: no combined value of their own
    assert hass.states.get("sensor.living_room_window") is None

    # a door opens: the doors, not the windows
    hass.states.async_set(DOOR, "on", {"device_class": "door"})
    await _settle(hass)
    room_door = hass.states.get("binary_sensor.living_room_door")
    assert room_door.state == "on"
    assert room_door.attributes["open"] == [DOOR]
    assert room_door.attributes["since"] is not None
    assert hass.states.get("binary_sensor.living_room_window").state == "off"
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    assert listed["state"]["door"]["open"] is True
    assert listed["state"]["window"]["open"] is False
    assert listed["state"]["presence"]["occupied"] is False
    assert listed["entities"]["window"] == "binary_sensor.living_room_window"
    assert listed["entities"]["door"] == "binary_sensor.living_room_door"
    assert listed["entities"]["presence"] == "binary_sensor.living_room_presence"

    # the door added as a window instead: a window now
    await _save_room(
        client,
        id=room["id"],
        area_id=area.id,
        purifiers=["fan.living"],
        sensors=[{"entity_id": DOOR, "type": "window", "source": "manual"}],
    )
    await _settle(hass)
    room_window = hass.states.get("binary_sensor.living_room_window")
    assert room_window.state == "on"
    assert room_window.attributes["open"] == [DOOR]

    # without them, their entities go
    await _save_room(client, id=room["id"], area_id=area.id, purifiers=["fan.living"])
    await _settle(hass)
    ent_reg = er.async_get(hass)
    assert ent_reg.async_get("binary_sensor.living_room_window") is None
    assert ent_reg.async_get("binary_sensor.living_room_door") is None
    assert ent_reg.async_get("binary_sensor.living_room_presence") is None


async def test_presence_hold(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """Occupied while the motion sensor is on, and for the hold time after."""
    client, area, binary = await _room_with_windows(hass, hass_ws_client)
    room = await _save_room(
        client,
        area_id=area.id,
        purifiers=["fan.living"],
        sensors=[{**s, "source": "manual"} for s in binary if s["type"] == "presence"],
        presence_hold_min=5,
    )
    await _settle(hass)
    assert room["presence_hold_min"] == 5
    assert hass.states.get("binary_sensor.living_room_window") is None
    assert hass.states.get("binary_sensor.living_room_presence").state == "off"

    hass.states.async_set(MOTION, "on", {"device_class": "motion"})
    await _settle(hass)
    room_presence = hass.states.get("binary_sensor.living_room_presence")
    assert room_presence.state == "on"
    assert room_presence.attributes["sensors"] == [MOTION]
    hass.states.async_set(MOTION, "off", {"device_class": "motion"})
    await _settle(hass)
    room_presence = hass.states.get("binary_sensor.living_room_presence")
    assert room_presence.state == "on"
    assert room_presence.attributes["sensors"] == []
    assert room_presence.attributes["held_until"] is not None
    await _later(hass, freezer, 6)
    room_presence = hass.states.get("binary_sensor.living_room_presence")
    assert room_presence.state == "off"
    assert room_presence.attributes["last_seen"] is not None


async def test_window_detected(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, freezer: FrozenDateTimeFactory
) -> None:
    """A quick drop of the temperature, or of the CO2, is an open window among the room's."""
    await _fake_fans(hass)
    _purifiers(hass)
    area = _living_room(hass)
    _sensor(hass, "sensor.living_co2", "1000", CO2)
    await _setup(hass)
    client = await hass_ws_client(hass)
    sensors = [
        {"entity_id": "sensor.living_temperature", "type": "temperature", "source": "manual"},
        {"entity_id": "sensor.living_co2", "type": "co2", "source": "manual"},
    ]
    room = await _save_room(client, area_id=area.id, purifiers=["fan.living"], sensors=sensors)
    await _settle(hass)
    # off by default: no window at all
    assert room["window_detect"] == {"enabled": False, "temperature": False, "co2": False}
    assert hass.states.get("binary_sensor.living_room_window") is None

    await _save_room(
        client,
        id=room["id"],
        area_id=area.id,
        purifiers=["fan.living"],
        sensors=sensors,
        window_detect={"temperature": True},
    )
    await _settle(hass)
    assert hass.states.get("binary_sensor.living_room_window").state == "off"
    # the earlier sensor of its own is gone
    assert hass.states.get("binary_sensor.living_room_window_detected") is None

    # 1.2 °C colder within a minute: open
    await _later(hass, freezer, 1)
    hass.states.async_set("sensor.living_temperature", "20.3", TEMPERATURE)
    await _settle(hass)
    room_window = hass.states.get("binary_sensor.living_room_window")
    assert room_window.state == "on"
    assert room_window.attributes["open"] == ["detected"]
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    detected = listed["state"]["window"]["detected"]
    assert detected["temperature"]["open"] is True
    assert detected["temperature"]["drop"] == 1.2
    assert detected["co2"] is None
    # the room page's arrow: the temperature falling fast
    assert listed["state"]["values"]["temperature"]["trend"]["change"] == -1.2

    # colder still: open; warmer again: closed
    await _later(hass, freezer, 2)
    hass.states.async_set("sensor.living_temperature", "20.1", TEMPERATURE)
    await _settle(hass)
    assert hass.states.get("binary_sensor.living_room_window").state == "on"
    await _later(hass, freezer, 1)
    hass.states.async_set("sensor.living_temperature", "20.4", TEMPERATURE)
    await _settle(hass)
    assert hass.states.get("binary_sensor.living_room_window").state == "off"

    # from the CO2 only: 200 ppm lower within a minute is open (on a new
    # connection: the clock's jumps outlast the old one's heartbeat)
    client = await hass_ws_client(hass)
    await _save_room(
        client,
        id=room["id"],
        area_id=area.id,
        purifiers=["fan.living"],
        sensors=sensors,
        window_detect={"temperature": False, "co2": True},
    )
    await _later(hass, freezer, 1)
    hass.states.async_set("sensor.living_co2", "800", CO2)
    await _settle(hass)
    room_window = hass.states.get("binary_sensor.living_room_window")
    assert room_window.state == "on"
    assert room_window.attributes["open"] == ["detected_co2"]
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    (listed,) = msg["result"]["rooms"]
    assert listed["window_detect"] == {"enabled": True, "temperature": False, "co2": True}
    assert listed["state"]["window"]["detected"]["co2"] == {
        "open": True,
        "since": listed["state"]["window"]["since"],
        "drop": 200,
    }
    assert listed["state"]["window"]["detected"]["temperature"] is None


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
