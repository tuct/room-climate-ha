"""Custom sections, stored per device: checked, saved, listed and forgotten."""

from __future__ import annotations

from typing import Any

import pytest
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.device_store import StoreError, parse_record
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr

from .conftest import (
    MAC,
    OTHER_MAC,
    add_entities,
    add_esphome_device,
    setup_room_climate,
    subscribe,
)

IONIZER = {
    "title": "Ionizer",
    "rows": [{"entity_id": "switch.bedroom_ion", "hint": "  On at night "}],
}


def test_parse_a_record() -> None:
    record = parse_record({"sections": [IONIZER]})
    (section,) = record.sections
    assert section.title == "Ionizer"
    assert len(section.id) == 8  # given one
    assert section.rows[0].hint == "On at night"
    assert section.rows[0].label is None
    assert record.entities == {"switch.bedroom_ion"}
    assert parse_record({}).sections == ()
    # a correction without a kind may set any option of the contract
    assert parse_record({"options": {"target_step": 0.5}}).options == {"target_step": 0.5}


@pytest.mark.parametrize(
    "data",
    [
        [],
        {"sections": {}},
        {"sections": [{"rows": []}]},  # no title
        {"sections": [{"title": "  ", "rows": []}]},
        {"sections": [{"title": "x" * 61, "rows": []}]},
        {"sections": [{"title": "A", "rows": [{"entity_id": "not an id"}]}]},
        {"sections": [{"title": "A", "rows": [{"entity_id": "switch.a", "label": 3}]}]},
        {
            "sections": [
                {"title": "A", "rows": [{"entity_id": "switch.a"}, {"entity_id": "switch.a"}]}
            ]
        },
        {"sections": [{"id": "s", "title": "A"}, {"id": "s", "title": "B"}]},
        {"sections": [{"title": str(i)} for i in range(21)]},
        # a thermostat needs its climate entity, or its reading and a target
        {"kind": "thermostat", "roles": {"sensor.current_temperature": "sensor.den"}},
        {"kind": "heater", "roles": {"climate.climate": "climate.den"}},
        # a thermostat's option on a purifier; a flag that is no true or false
        {"kind": "purifier", "roles": {"fan.fan": "fan.a"}, "options": {"room_level": True}},
        {"kind": "purifier", "roles": {"fan.fan": "fan.a"}, "options": {"top_speed_turbo": 1}},
        {"options": {"target_step": 2}},
        {"options": {"target_step": True}},
    ],
)
def test_parse_refuses(data: Any) -> None:
    with pytest.raises(StoreError):
        parse_record(data)


async def _call(client: Any, **msg: Any) -> dict[str, Any]:
    await client.send_json_auto_id(msg)
    return await client.receive_json()


async def test_save_get_list_delete(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_storage: dict[str, Any]
) -> None:
    device_id = add_esphome_device(
        hass, "bedroom", MAC, "Bedroom", "1.9.0 esphome", model="CORE300S"
    )
    ids = add_entities(hass, MAC, {"fan.fan": "Fan", "switch.bedroom_ion": "Ionizer"})
    add_esphome_device(hass, "living", OTHER_MAC, "Living", "1.9.0 esphome")
    other = add_entities(hass, OTHER_MAC, {"switch.living_uv": "UV"})
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)

    empty = await _call(client, type="room_climate/device_store/get", device_id=device_id)
    assert empty["result"] == {
        "ignored": False,
        "kind": None,
        "roles": {},
        "options": {},
        "sections": [],
    }

    record = {
        "sections": [{"title": "Ionizer", "rows": [{"entity_id": ids["switch.bedroom_ion"]}]}]
    }
    saved = await _call(
        client, type="room_climate/device_store/save", device_id=device_id, record=record
    )
    assert saved["success"], saved
    section = saved["result"]["sections"][0]
    assert section["title"] == "Ionizer" and section["id"]
    stored = hass_storage["room_climate.device_store"]["data"]["devices"]
    assert stored == {device_id: saved["result"]}

    # another device's entity, or no such device
    foreign = {"sections": [{"title": "UV", "rows": [{"entity_id": other["switch.living_uv"]}]}]}
    refused = await _call(
        client, type="room_climate/device_store/save", device_id=device_id, record=foreign
    )
    assert refused["error"]["code"] == "entity"
    refused = await _call(
        client, type="room_climate/device_store/save", device_id="nope", record=record
    )
    assert refused["error"]["code"] == "device"
    refused = await _call(
        client, type="room_climate/device_store/save", device_id=device_id, record={"sections": 1}
    )
    assert refused["error"]["code"] == "invalid"

    listed = await _call(client, type="room_climate/device_store/list")
    assert listed["result"] == {"devices": {device_id: saved["result"]}}

    # saving it empty, or deleting it, forgets it
    await _call(
        client, type="room_climate/device_store/save", device_id=device_id, record={"sections": []}
    )
    assert (await _call(client, type="room_climate/device_store/list"))["result"]["devices"] == {}
    await _call(client, type="room_climate/device_store/save", device_id=device_id, record=record)
    deleted = await _call(client, type="room_climate/device_store/delete", device_id=device_id)
    assert deleted["success"]
    assert (await _call(client, type="room_climate/device_store/list"))["result"]["devices"] == {}


async def test_loaded_and_forgotten_with_the_device(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_storage: dict[str, Any]
) -> None:
    device_id = add_esphome_device(
        hass, "bedroom", MAC, "Bedroom", "1.9.0 esphome", model="CORE300S"
    )
    ids = add_entities(hass, MAC, {"switch.bedroom_ion": "Ionizer"})
    record = {
        "sections": [
            {"id": "ion", "title": "Ionizer", "rows": [{"entity_id": ids["switch.bedroom_ion"]}]}
        ]
    }
    hass_storage["room_climate.device_store"] = {
        "version": 1,
        "key": "room_climate.device_store",
        "data": {"devices": {device_id: record, "broken": {"sections": "x"}}},
    }
    entry = await setup_room_climate(hass)
    store = entry.runtime_data.store
    assert set(store.records) == {device_id}  # the broken one dropped
    assert store.get(device_id).sections[0].id == "ion"

    dr.async_get(hass).async_remove_device(device_id)
    await hass.async_block_till_done()
    assert store.records == {}
    assert hass_storage["room_climate.device_store"]["data"]["devices"] == {}


async def test_the_devices_list_has_the_sections(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    device_id = add_esphome_device(
        hass, "bedroom", MAC, "Bedroom", "1.9.0 esphome", model="CORE300S"
    )
    ids = add_entities(hass, MAC, {"fan.fan": "Fan", "switch.bedroom_ion": "Ionizer"})
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    devices = await subscribe(client)
    assert devices[0]["sections"] == []

    record = {
        "sections": [{"title": "Ionizer", "rows": [{"entity_id": ids["switch.bedroom_ion"]}]}]
    }
    await client.send_json_auto_id(
        {"type": "room_climate/device_store/save", "device_id": device_id, "record": record}
    )
    # the devices come again with it, then the save's answer
    event = await client.receive_json()
    assert event["event"]["devices"][0]["sections"][0]["title"] == "Ionizer"
    assert (await client.receive_json())["success"]


def test_a_thermostat_mapped_by_hand() -> None:
    record = parse_record(
        {
            "kind": "thermostat",
            "roles": {
                "sensor.current_temperature": "sensor.hc_room",
                "number.target_temperature": "number.hc_set",
                "binary_sensor.heating": "binary_sensor.hc_burner",
            },
            "options": {"room_level": True, "target_step": 0.5, "type": "heating"},
        }
    )
    assert record.kind == "thermostat"
    assert record.options == {"room_level": True, "target_step": 0.5, "type": "heating"}
    assert parse_record({"kind": "thermostat", "roles": {"climate.climate": "climate.den"}}).kind
