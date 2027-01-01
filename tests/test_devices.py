"""Finding the Levoit ESPHome devices in the registries, without Levoit ESPHome."""

from __future__ import annotations

from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.const import (
    LEVOIT_DOMAIN,
    LEVOIT_SERVICE_ENTITY_NAMES,
    RESCAN_DELAY,
)
from custom_components.room_climate.profiles.levoit_esphome import is_component_version
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.util import dt as dt_util

from .conftest import (
    MAC,
    OTHER_MAC,
    add_entities,
    add_esphome_device,
    by_name,
    setup_room_climate,
    subscribe,
)


@pytest.mark.parametrize(
    ("state", "expected"),
    [
        ("1.10.0 esphome", True),
        ("1.7.3+abcdef1 esphome", True),
        ("1.8.0+abcdef1.dirty esphome", True),
        ("1.9.0-beta.1 esphome", True),
        ("1.0.2", False),  # the MCU's version
        ("2026.11.0", False),
        (None, False),
    ],
)
def test_component_version(state: str | None, expected: bool) -> None:
    """The component's version format, not the MCU's or ESPHome's."""
    assert is_component_version(state) is expected


async def test_found_by_model_or_version(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A model sensor or a component version makes a device ours; others are left out."""
    add_esphome_device(hass, "bedroom", MAC, "Bedroom purifier", None, model="CORE300S")
    add_esphome_device(hass, "office", "aa:bb:cc:dd:ee:01", "Office", "1.7.3+abcdef1 esphome")
    add_entities(hass, "aa:bb:cc:dd:ee:01", {"fan.fan": "Fan"})
    add_esphome_device(hass, "garage", OTHER_MAC, "Garage sensor", None)
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)

    devices = by_name(await subscribe(client))
    assert set(devices) == {"bedroom", "office"}
    bedroom = devices["bedroom"]
    assert bedroom["kind"] == "purifier"
    assert bedroom["source"] == "levoit_esphome"
    assert bedroom["model"] == "CORE300S"
    assert bedroom["title"] == "Bedroom purifier"
    assert bedroom["mac"] == MAC
    assert bedroom["online"] is True
    assert bedroom["names_from_config"] is False
    # no model: shown as a purifier with its fan, like Levoit ESPHome does
    assert devices["office"]["model"] is None
    assert devices["office"]["kind"] == "purifier"
    assert devices["office"]["supported"] is True


@pytest.mark.parametrize(
    "model", ["CLASSIC300S", "LV600S", "NEOCLASSIC650S", "OASISMIST450S", "SUPERIOR6000S"]
)
async def test_humidifiers(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, model: str
) -> None:
    """The humidifiers are humidifiers, by their model."""
    add_esphome_device(hass, "humidifier", MAC, "Bedroom", "1.9.0 esphome", model=model)
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)

    (device,) = await subscribe(client)
    assert device["kind"] == "humidifier"
    assert device["model"] == model


async def test_left_out(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """Philips units, and a version-only device without a fan, are not listed."""
    add_esphome_device(hass, "philips", MAC, "Philips", "1.9.0 esphome", model="AC0950")
    add_entities(hass, MAC, {"fan.fan": "Fan"})
    add_esphome_device(hass, "bare", OTHER_MAC, "Bare", "1.9.0 esphome")
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)

    assert await subscribe(client) == []


async def test_new_device_and_offline(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A device that appears is sent; one that goes offline stays, offline."""
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    assert await subscribe(client) == []

    add_esphome_device(hass, "bedroom", MAC, "Bedroom", None, model="CORE600S")
    async_fire_time_changed(hass, dt_util.utcnow() + RESCAN_DELAY)
    (device,) = (await client.receive_json())["event"]["devices"]
    assert device["model"] == "CORE600S"
    assert device["online"] is True

    hass.states.async_set("sensor.bedroom_model", "unavailable")
    async_fire_time_changed(hass, dt_util.utcnow() + 2 * RESCAN_DELAY)
    (device,) = (await client.receive_json())["event"]["devices"]
    assert device["online"] is False
    assert device["model"] == "CORE600S"  # remembered


async def test_remembered_across_restart(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_storage: dict[str, Any]
) -> None:
    """After a restart, a device whose sensors have no value yet is listed from memory."""
    device_id = add_esphome_device(hass, "bedroom", MAC, "Bedroom", None, model="VITAL200S")
    hass.states.async_set("sensor.bedroom_model", "unavailable")
    hass_storage["room_climate.devices"] = {
        "version": 1,
        "data": {"devices": {device_id: {"source": "levoit_esphome", "model": "VITAL200S"}}},
    }
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)

    (device,) = await subscribe(client)
    assert device["model"] == "VITAL200S"
    assert device["online"] is False


async def test_offline_known_to_levoit_esphome(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Never seen online, but Levoit ESPHome knows its model from the config: listed, offline."""
    add_esphome_device(hass, "bedroom", MAC, "Bedroom", None, model="CORE200S")
    hass.states.async_set("sensor.bedroom_model", "unavailable")
    add_esphome_device(hass, "hall", OTHER_MAC, "Hall", None, model="CORE400S")
    hass.states.async_set("sensor.hall_model", "unavailable")
    # Levoit ESPHome's model sensor of the bedroom unit only
    levoit = er.async_get(hass).async_get_or_create(
        "sensor", "levoit_esphome", f"{MAC}-model", suggested_object_id="bedroom_component_model"
    )
    hass.states.async_set(levoit.entity_id, "unknown")  # its config not read yet
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    assert await subscribe(client) == []

    hass.states.async_set(levoit.entity_id, "CORE200S")
    async_fire_time_changed(hass, dt_util.utcnow() + RESCAN_DELAY)
    (device,) = (await client.receive_json())["event"]["devices"]
    assert device["name"] == "bedroom"
    assert device["model"] == "CORE200S"
    assert device["kind"] == "purifier"
    assert device["online"] is False


async def test_forgotten_when_deleted(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_storage: dict[str, Any]
) -> None:
    """A device deleted from Home Assistant is no longer listed or remembered."""
    device_id = add_esphome_device(hass, "bedroom", MAC, "Bedroom", None, model="CORE300S")
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    assert len(await subscribe(client)) == 1

    dr.async_get(hass).async_remove_device(device_id)
    async_fire_time_changed(hass, dt_util.utcnow() + RESCAN_DELAY)
    assert (await client.receive_json())["event"]["devices"] == []
    await hass.async_block_till_done()
    assert hass_storage["room_climate.devices"]["data"]["devices"] == {}


async def test_names_from_levoit_esphome(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """With Levoit ESPHome's entity_names service, renamed entities are found."""
    add_esphome_device(hass, "bedroom", MAC, "Bedroom", None, model="CORE300S")
    ids = add_entities(hass, MAC, {"select.smart_mode": "Smart Mode", "fan.fan": "Fan"})

    async def entity_names(_call: ServiceCall) -> ServiceResponse:
        return {"devices": {MAC.upper(): {"select.auto_mode": "Smart Mode"}}}

    hass.services.async_register(
        LEVOIT_DOMAIN,
        LEVOIT_SERVICE_ENTITY_NAMES,
        entity_names,
        supports_response=SupportsResponse.ONLY,
    )
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)

    (device,) = await subscribe(client)
    assert device["names_from_config"] is True
    assert device["controls"]["select.auto_mode"] == ids["select.smart_mode"]
    assert device["controls"]["fan.fan"] == ids["fan.fan"]


async def test_follows_a_reload(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """An open subscription gets the devices again after the entry is reloaded."""
    add_esphome_device(hass, "bedroom", MAC, "Bedroom", None, model="CORE300S")
    entry = await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    assert len(await subscribe(client)) == 1

    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    msg = await client.receive_json()
    assert msg["type"] == "event"


async def test_not_set_up(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """Without the entry the command says so."""
    entry = await setup_room_climate(hass)
    assert await hass.config_entries.async_unload(entry.entry_id)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "room_climate/devices"})
    msg = await client.receive_json()
    assert msg["error"]["code"] == "not_loaded"


async def test_admins_only(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_read_only_access_token: str
) -> None:
    """Like every panel command: admins only."""
    await setup_room_climate(hass)
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json_auto_id({"type": "room_climate/devices"})
    msg = await client.receive_json()
    assert msg["error"]["code"] == "unauthorized"
