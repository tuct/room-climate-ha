"""Fixtures, and ESPHome devices registered like the esphome integration does.

The esphome integration is marked as loaded instead of set up: its setup needs
Bluetooth, ffmpeg and more, none of which matter here. Room Climate only reads
the registries and states it leaves behind.
"""

from __future__ import annotations

from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker

from custom_components.room_climate.const import (
    DOMAIN,
    LEVOIT_DOMAIN,
    LEVOIT_SERVICE_PURIFIER_GROUPS,
)
from custom_components.room_climate.photos import CONTENT_URL
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.helpers import device_registry as dr, entity_registry as er

MAC = "aa:bb:cc:dd:ee:ff"
OTHER_MAC = "11:22:33:44:55:66"


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations: None) -> None:
    """Load custom_components/ in every test."""


@pytest.fixture(autouse=True)
def esphome_loaded(hass: HomeAssistant) -> None:
    """The esphome integration counts as set up."""
    hass.config.components.add("esphome")


# tuct/levoit's devices/onboarding.json, as far as the photos need it
ONBOARDING = {
    "version": 1,
    "devices": [
        {
            "id": "levoit-core300s",
            "photo": "docs/images/devices/levoit-core300s.jpg",
            "models": ["CORE300S"],
        },
        {
            "id": "levoit-oasismist-450s",
            "photo": "docs/images/devices/levoit-oasismist-450s.jpg",
            "models": ["OASISMIST450S"],
        },
    ],
}


@pytest.fixture(autouse=True)
def photos(aioclient_mock: AiohttpClientMocker) -> AiohttpClientMocker:
    """GitHub answers with the photos above; no test goes out to the network."""
    aioclient_mock.get(CONTENT_URL, json=ONBOARDING)
    return aioclient_mock


def add_esphome_device(
    hass: HomeAssistant,
    name: str,
    mac: str,
    title: str,
    version: str | None,
    *,
    model: str | None = None,
) -> str:
    """Register an ESPHome device like the esphome integration does; its device id.

    With `model`, it gets a `model` text sensor reporting it; with `version`,
    an `esp_version` sensor, after the MCU's own version sensor (which looks
    like a version too, but is not the component's).
    """
    entry = MockConfigEntry(domain="esphome", data={"device_name": name, "host": f"{name}.local"})
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        connections={(dr.CONNECTION_NETWORK_MAC, mac)},
        name=title,
    )
    sensors = {}
    if model is not None:
        sensors["model"] = model
    if version is not None:
        sensors["mcu_version"] = "1.0.2"
        sensors["esp_version"] = version
    for key, value in sensors.items():
        entity = er.async_get(hass).async_get_or_create(
            "sensor",
            "esphome",
            f"{mac}-text_sensor-{key}",
            device_id=device.id,
            config_entry=entry,
            suggested_object_id=f"{name}_{key}",
        )
        hass.states.async_set(entity.entity_id, value)
    return device.id


def add_entities(hass: HomeAssistant, mac: str, entities: dict[str, str | None]) -> dict[str, str]:
    """ESPHome entities on the device with that MAC: 'domain.object_id' -> name."""
    dev_reg = dr.async_get(hass)
    entry, device = next(
        (entry, device)
        for entry in hass.config_entries.async_entries("esphome")
        for device in dr.async_entries_for_config_entry(dev_reg, entry.entry_id)
        if (dr.CONNECTION_NETWORK_MAC, mac) in device.connections
    )
    ids = {}
    for key, name in entities.items():
        domain, object_id = key.split(".", 1)
        entity = er.async_get(hass).async_get_or_create(
            domain,
            "esphome",
            f"{mac}-{domain}-{object_id}",
            device_id=device.id,
            config_entry=entry,
            original_name=name,
            suggested_object_id=object_id,
        )
        ids[key] = entity.entity_id
    return ids


async def setup_room_climate(hass: HomeAssistant) -> MockConfigEntry:
    """Set up the entry and let it find the devices."""
    entry = MockConfigEntry(domain=DOMAIN, title="Room Climate")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    return entry


async def subscribe(client: Any) -> list[dict[str, Any]]:
    """Subscribe to the devices; the first list sent."""
    await client.send_json_auto_id({"type": "room_climate/devices"})
    msg = await client.receive_json()
    assert msg["success"], msg
    return (await client.receive_json())["event"]["devices"]


def by_name(devices: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """The devices by ESPHome node name."""
    return {d["name"]: d for d in devices}


def levoit_groups_service(
    hass: HomeAssistant, groups: list[dict[str, Any]], dismissed_areas: list[str] | None = None
) -> list[ServiceCall]:
    """Levoit ESPHome's purifier_groups service (0.15.0), answering with these groups."""
    calls: list[ServiceCall] = []

    async def handle(call: ServiceCall) -> ServiceResponse:
        calls.append(call)
        return {"groups": groups, "dismissed_areas": dismissed_areas or []}

    hass.services.async_register(
        LEVOIT_DOMAIN,
        LEVOIT_SERVICE_PURIFIER_GROUPS,
        handle,
        supports_response=SupportsResponse.ONLY,
    )
    return calls
