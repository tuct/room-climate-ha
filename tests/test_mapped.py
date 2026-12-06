"""Devices mapped by hand: a kind and roles in the device store make a device of any integration."""

from __future__ import annotations

from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.device_store import StoreError, parse_record
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .conftest import MAC, add_entities, add_esphome_device, setup_room_climate, subscribe


def other_device(hass: HomeAssistant, title: str = "Office purifier") -> tuple[str, dict[str, str]]:
    """A purifier of another integration: its device id and entities by key."""
    entry = MockConfigEntry(domain="vesync")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={("vesync", title)}, name=title
    )
    ids = {}
    for key, domain, state in (
        ("fan", "fan", "on"),
        ("pm25", "sensor", "8"),
        ("filter", "sensor", "70"),
        ("light", "switch", "off"),
    ):
        entity = er.async_get(hass).async_get_or_create(
            domain, "vesync", f"{title}-{key}", device_id=device.id, config_entry=entry
        )
        hass.states.async_set(entity.entity_id, state)
        ids[key] = entity.entity_id
    return device.id, ids


@pytest.mark.parametrize(
    ("data", "code"),
    [
        ({"roles": {"fan.fan": "fan.a"}}, "invalid"),  # roles need a kind
        ({"kind": "toaster"}, "invalid"),
        ({"kind": "purifier", "roles": {"sensor.pm25": "sensor.a"}}, "required"),
        ({"kind": "humidifier", "roles": {"fan.humidifier": "fan.a"}}, "required"),
        (
            {"kind": "purifier", "roles": {"fan.fan": "fan.a", "select.auto_mode": "select.b"}},
            "invalid",
        ),
        ({"kind": "purifier", "roles": {"fan.fan": "switch.a"}}, "invalid"),  # wrong domain
        (
            {"kind": "purifier", "roles": {"fan.fan": "fan.a", "sensor.humidity": "sensor.b"}},
            "invalid",
        ),
        ({"kind": "purifier", "roles": {"fan.fan": "fan.a", "sensor.pm25": "fan.a"}}, "invalid"),
        (
            {"kind": "purifier", "roles": {"fan.fan": "fan.a"}, "options": {"turbo": True}},
            "invalid",
        ),
    ],
)
def test_mappings_refused(data: dict[str, Any], code: str) -> None:
    with pytest.raises(StoreError) as err:
        parse_record(data)
    assert err.value.code == code


def test_mappings_accepted() -> None:
    record = parse_record(
        {
            "kind": "humidifier",
            "roles": {
                "humidifier.humidifier": "humidifier.a",
                "text_sensor.timer_duration_remaining": "sensor.t",
            },
            "options": {"timer_needs_power": True},
        }
    )
    assert record.kind == "humidifier"
    assert record.options == {"timer_needs_power": True}
    assert not record.empty


async def test_a_mapped_purifier(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    device_id, ids = other_device(hass)
    # a second one with the same name: its own page address
    twin_id, twin = other_device(hass, "Office Purifier")
    entry = await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    assert await subscribe(client) == []

    async def save(dev: str, record: dict[str, Any]) -> dict[str, Any]:
        await client.send_json_auto_id(
            {"type": "room_climate/device_store/save", "device_id": dev, "record": record}
        )
        while "event" in (msg := await client.receive_json()):
            pass
        return msg

    roles = {
        "fan.fan": ids["fan"],
        "sensor.pm25": ids["pm25"],
        "sensor.filter_life_left": ids["filter"],
    }
    sections = [{"title": "Light", "rows": [{"entity_id": ids["light"]}]}]
    saved = await save(device_id, {"kind": "purifier", "roles": roles, "sections": sections})
    assert saved["success"], saved
    assert (await save(twin_id, {"kind": "purifier", "roles": {"fan.fan": twin["fan"]}}))["success"]

    devices = {k: d.as_dict() for k, d in entry.runtime_data.index.devices.items()}
    office = devices[device_id]
    assert office["kind"] == "purifier"
    assert office["source"] == "mapped"
    assert office["name"] == "office-purifier"
    assert devices[twin_id]["name"] == f"office-purifier-{twin_id[:6]}"
    assert office["controls"] == roles
    assert office["filter"] == ids["filter"]
    assert office["online"] and office["supported"]

    # rooms take it like any purifier
    assert ids["fan"] in entry.runtime_data.rooms.purifiers()

    # a fan of another integration: not one of the device's own entities
    _, other = other_device(hass, "Hall purifier")
    refused = await save(device_id, {"kind": "purifier", "roles": {"fan.fan": other["fan"]}})
    assert refused["error"]["code"] == "entity"

    # the kind taken away: no longer a device of ours, its sections stay
    assert (await save(device_id, {"sections": sections}))["success"]
    assert device_id not in entry.runtime_data.index.devices
    assert entry.runtime_data.store.get(device_id).sections


async def test_a_levoit_device_is_not_mapped_by_hand(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    device_id = add_esphome_device(
        hass, "bedroom", MAC, "Bedroom", "1.9.0 esphome", model="CORE300S"
    )
    ids = add_entities(hass, MAC, {"fan.fan": "Fan"})
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {
            "type": "room_climate/device_store/save",
            "device_id": device_id,
            "record": {"kind": "purifier", "roles": {"fan.fan": ids["fan.fan"]}},
        }
    )
    msg = await client.receive_json()
    assert msg["error"]["code"] == "mapped"
