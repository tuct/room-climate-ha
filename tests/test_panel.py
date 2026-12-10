"""Sidebar panel, dashboard cards and the devices' photos."""

from __future__ import annotations

from datetime import timedelta
import re
from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.const import DOMAIN, RESCAN_DELAY
from custom_components.room_climate.panel import PANEL_GRACE, PANEL_URL_PATH
from custom_components.room_climate.photos import CONTENT_URL, parse_photos
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL, DATA_PANELS, UrlManager
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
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

CORE300S_PHOTO = (
    "https://raw.githubusercontent.com/tuct/levoit/main/docs/images/devices/levoit-core300s.jpg"
)


@pytest.fixture
def frontend_loaded(hass: HomeAssistant) -> UrlManager:
    """The frontend counts as set up: the sidebar entry and the cards are registered."""
    hass.config.components.add("frontend")
    urls = hass.data[DATA_EXTRA_MODULE_URL] = UrlManager(lambda *_: None, [])
    return urls


async def test_panel(hass: HomeAssistant, frontend_loaded: UrlManager) -> None:
    """Room Climate's sidebar entry, admins only; it stays through a reload, goes with the entry.

    The cards load on every page, and go with the entry too.
    """
    entry = await setup_room_climate(hass)
    (cards,) = frontend_loaded.urls
    assert cards.startswith("/room_climate_static/room-climate-cards.js?v=")
    panel = hass.data[DATA_PANELS][PANEL_URL_PATH]
    assert panel.require_admin
    assert panel.sidebar_title == "Room Climate"
    custom = panel.config["_panel_custom"]
    assert custom["name"] == "room-climate-panel"
    assert custom["module_url"].startswith("/room_climate_static/room-climate-panel.js?v=")
    # the file's hash: a new file gets a new URL, also within one version
    assert re.fullmatch(r".*\?v=[^-]+-[0-9a-f]{10}", custom["module_url"])
    assert re.fullmatch(r".*\?v=[^-]+-[0-9a-f]{10}", cards)
    # the page knows the build it should run: the one in its URL, no reload offered
    assert custom["module_url"].endswith(f"?v={panel.config['version']}")

    # a reload keeps the same entry, also after the grace time
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert hass.data[DATA_PANELS][PANEL_URL_PATH] is panel
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=PANEL_GRACE + 1))
    await hass.async_block_till_done()
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]

    # deleted: gone at once
    assert await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert PANEL_URL_PATH not in hass.data[DATA_PANELS]
    assert frontend_loaded.urls == frozenset()


@pytest.mark.usefixtures("frontend_loaded")
async def test_panel_goes_after_unload(hass: HomeAssistant) -> None:
    """An entry that stays unloaded loses its sidebar entry after the grace time."""
    entry = await setup_room_climate(hass)
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=PANEL_GRACE + 1))
    await hass.async_block_till_done()
    assert PANEL_URL_PATH not in hass.data[DATA_PANELS]


async def test_devices_for_the_panel(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Each device with its photo, filter sensor, humidifier and update entities."""
    add_esphome_device(hass, "bedroom", MAC, "Bedroom", "1.9.0 esphome", model="CORE300S")
    ids = add_entities(hass, MAC, {"fan.fan": "Fan"})
    filters = {}
    for key, name in (("hepa", "HEPA Filter"), ("pre", "Pre-Filter")):
        entity = er.async_get(hass).async_get_or_create(
            "sensor",
            "esphome",
            f"{MAC}-sensor-{key}",
            device_id=er.async_get(hass).async_get(ids["fan.fan"]).device_id,
            original_name=name,
            unit_of_measurement="%",
        )
        filters[key] = entity.entity_id
        hass.states.async_set(entity.entity_id, "80", {"unit_of_measurement": "%"})
    # Levoit ESPHome's update entity of the same unit
    update = er.async_get(hass).async_get_or_create(
        "update", "levoit_esphome", f"{MAC}-firmware", suggested_object_id="bedroom_firmware"
    )
    add_esphome_device(hass, "living", OTHER_MAC, "Living", "1.9.0 esphome", model="OASISMIST450S")
    await setup_room_climate(hass)
    await _rescan(hass)  # the humidifier entity registered after the first scan
    client = await hass_ws_client(hass)

    devices = by_name(await subscribe(client))
    bedroom, living = devices["bedroom"], devices["living"]
    assert bedroom["photo_url"] == CORE300S_PHOTO
    assert bedroom["filter"] == filters["hepa"]  # the main filter, not the pre-filter
    assert bedroom["update"] == update.entity_id
    assert bedroom["humidifier"] is None
    assert living["humidifier"] == "humidifier.living"
    assert living["update"] is None
    assert living["photo_url"].endswith("/levoit-oasismist-450s.jpg")


async def test_photos_come_late(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, photos: AiohttpClientMocker
) -> None:
    """Without GitHub there are no photos, nothing else; they come with the next read."""
    photos.clear_requests()
    photos.get(CONTENT_URL, status=500)
    add_esphome_device(hass, "bedroom", MAC, "Bedroom", "1.9.0 esphome", model="CORE300S")
    entry = await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    (device,) = await subscribe(client)
    assert device["photo_url"] is None

    photos.clear_requests()
    photos.get(CONTENT_URL, json={"version": 1, "devices": [_entry("levoit-core300s.jpg")]})
    await entry.runtime_data.photos.async_refresh()
    (device,) = (await client.receive_json())["event"]["devices"]
    assert device["photo_url"] == CORE300S_PHOTO


async def _rescan(hass: HomeAssistant) -> None:
    async_fire_time_changed(hass, dt_util.utcnow() + RESCAN_DELAY)
    await hass.async_block_till_done(wait_background_tasks=True)


def _entry(photo: str, models: Any = ("CORE300S",)) -> dict[str, Any]:
    return {"id": "x", "photo": f"docs/images/devices/{photo}", "models": list(models)}


def test_parse_photos() -> None:
    """Model codes to photo URLs; entries that are not safe or not understood are left out."""
    assert parse_photos(
        {
            "version": 1,
            "devices": [
                _entry("levoit-core300s.jpg"),
                _entry("two.png", ["AC0650", "AC0651"]),
                _entry("../../etc/passwd.jpg", ["CORE400S"]),
                _entry("notes.txt", ["CORE600S"]),
                _entry("lower.jpg", ["core200s"]),
                {"id": "no-models", "photo": "docs/a.jpg"},
                "junk",
            ],
        }
    ) == {
        "CORE300S": CORE300S_PHOTO,
        "AC0650": "https://raw.githubusercontent.com/tuct/levoit/main/docs/images/devices/two.png",
        "AC0651": "https://raw.githubusercontent.com/tuct/levoit/main/docs/images/devices/two.png",
    }
    assert parse_photos({"version": 2, "devices": [_entry("a.jpg")]}) == {}
    assert parse_photos([]) == {}


async def test_cards_for_any_user(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """The dashboard cards' purifiers, groups and humidifiers, for a user who is not an admin."""
    add_esphome_device(hass, "bedroom", MAC, "Bedroom", "1.9.0 esphome", model="CORE300S")
    ids = add_entities(hass, MAC, {"fan.fan": "Fan", "sensor.pm25": "PM2.5"})
    add_esphome_device(hass, "living", OTHER_MAC, "Living", "1.9.0 esphome", model="OASISMIST450S")
    hum = add_entities(
        hass, OTHER_MAC, {"fan.humidifier": "Humidifier", "number.target": "Target Humidity"}
    )
    await setup_room_climate(hass)
    await _rescan(hass)
    client = await hass_ws_client(hass, hass_read_only_access_token)

    await client.send_json_auto_id({"type": "room_climate/cards"})
    msg = await client.receive_json()
    assert msg["success"], msg
    (purifier,) = msg["result"]["purifiers"]
    assert purifier["entity_id"] == ids["fan.fan"]
    assert purifier["pm25"] == ids["sensor.pm25"]
    assert purifier["photo_url"] == CORE300S_PHOTO
    assert purifier["group_id"] is None
    assert msg["result"]["groups"] == []
    (humidifier,) = msg["result"]["humidifiers"]
    assert humidifier["entity_id"] == "humidifier.living"
    assert humidifier["fan"] == hum["fan.humidifier"]
    assert humidifier["target"] == hum["number.target"]
    assert humidifier["tank_empty"] is None

    # the panel's commands stay admins only
    await client.send_json_auto_id({"type": "room_climate/groups/list"})
    assert (await client.receive_json())["error"]["code"] == "unauthorized"


async def test_cards_not_set_up(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """Without the entry the cards are told so."""
    entry = await setup_room_climate(hass)
    assert await hass.config_entries.async_unload(entry.entry_id)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "room_climate/cards"})
    assert (await client.receive_json())["error"]["code"] == "not_loaded"


async def test_frontend_files_are_there() -> None:
    """The files panel.py serves."""
    from custom_components.room_climate import panel  # noqa: PLC0415

    for name in (panel.PANEL_FILE, panel.CARDS_FILE):
        assert (panel.FRONTEND_DIR / name).is_file(), name
    assert DOMAIN == "room_climate"
