"""Room Climate: purifiers and humidifiers of any brand, as one kind of device.

It finds the devices (devices.py), gives each humidifier a humidifier entity
(humidifier.py) and runs the rooms (rooms.py). The sidebar panel
and the dashboard cards (panel.py, frontend/) show them, through the
WebSocket commands (websocket.py, rooms_websocket.py). All of it moved here
from Levoit ESPHome, which hands its entities over (handover.py); see
docs/design/devices.md.
"""

from __future__ import annotations

from dataclasses import dataclass

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv, issue_registry as ir
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType

from . import rooms_websocket, services, websocket
from .const import CONF_DISABLED_PROFILES, DOMAIN, SIGNAL_INDEX
from .device_store import DeviceStore
from .devices import DeviceIndex
from .handover import ISSUE_LEVOIT_TOO_OLD, async_check_levoit, async_take_over
from .panel import (
    async_register_cards,
    async_register_panel,
    async_remove_cards,
    async_remove_panel,
)
from .photos import Photos
from .rooms import RoomManager, async_migrate_ids


@dataclass
class RoomClimateData:
    """What the entry runs: the devices, the rooms, the devices' photos and their records."""

    index: DeviceIndex
    rooms: RoomManager
    photos: Photos
    store: DeviceStore


type RoomClimateConfigEntry = ConfigEntry[RoomClimateData]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS: list[Platform] = [
    Platform.BINARY_SENSOR,
    Platform.FAN,
    Platform.HUMIDIFIER,
    Platform.NUMBER,
    Platform.SENSOR,
    Platform.SWITCH,
]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the panel's commands and the actions, once."""
    websocket.async_register(hass)
    rooms_websocket.async_register(hass)
    services.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Set up Room Climate; once Home Assistant has started, find the devices, run the rooms.

    Not next to a Levoit ESPHome that still runs the same groups (before
    0.14). Its group and humidifier entities are taken over first, so the
    platforms below find them under their entity ids.
    """
    if (version := await async_check_levoit(hass)) is not None:
        raise ConfigEntryError(
            translation_domain=DOMAIN,
            translation_key="levoit_too_old",
            translation_placeholders={"version": version},
        )
    await async_take_over(hass, entry)
    # the purifier groups' entities are the rooms' now (same entity ids)
    async_migrate_ids(hass, entry)
    store = DeviceStore(hass)
    await store.async_load()
    entry.async_on_unload(store.async_follow_devices())
    index = DeviceIndex(hass, store, frozenset(entry.options.get(CONF_DISABLED_PROFILES, ())))
    await index.async_load()
    # a mapping saved or gone: the device list follows
    entry.async_on_unload(store.async_add_listener(index.async_schedule_refresh))
    rooms = RoomManager(hass, entry, index)
    await rooms.async_load()
    photos = Photos(hass)
    entry.runtime_data = RoomClimateData(index, rooms, photos, store)

    async def _start(_hass: HomeAssistant) -> None:
        index.async_start()
        await index.async_refresh()
        # the rooms need the purifiers: run them once those are found
        entry.async_on_unload(index.async_add_listener(rooms.async_devices_changed))
        rooms.async_start()
        # the panel's group list shows the photos too
        entry.async_on_unload(photos.async_add_listener(rooms.async_notify))
        entry.async_on_unload(photos.async_start())
        entry.async_create_background_task(hass, photos.async_refresh(), f"{DOMAIN} photos")

    entry.async_on_unload(index.async_stop)
    entry.async_on_unload(rooms.async_stop)
    entry.async_on_unload(rooms.async_stop_with_hass())
    entry.async_on_unload(rooms.async_follow_areas())
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(async_at_started(hass, _start))
    await async_register_cards(hass)
    entry.async_on_unload(lambda: async_remove_cards(hass))
    await async_register_panel(hass)
    # kept for a reload: see async_remove_panel
    entry.async_on_unload(lambda: async_remove_panel(hass, later=True))
    # open panels follow the new index and rooms
    async_dispatcher_send(hass, SIGNAL_INDEX)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Deleted: the sidebar entry goes now, not after the grace of an unload."""
    async_remove_panel(hass)
    ir.async_delete_issue(hass, DOMAIN, ISSUE_LEVOIT_TOO_OLD)


async def async_unload_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Unload Room Climate; the purifiers stay as the rooms left them."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
