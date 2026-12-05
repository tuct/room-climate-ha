"""Room Climate: purifiers and humidifiers of any brand, as one kind of device.

It finds the devices (devices.py), hands them to the panel (websocket.py),
gives each humidifier a humidifier entity (humidifier.py) and runs the
purifier groups (groups.py). The device pages and cards move here from
levoit_esphome in 0.1.0; see docs/design/devices.md.
"""

from __future__ import annotations

from dataclasses import dataclass

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType

from . import groups_websocket, websocket
from .const import DOMAIN, SIGNAL_INDEX
from .devices import DeviceIndex
from .groups import GroupManager


@dataclass
class RoomClimateData:
    """What the entry runs: the devices and the purifier groups."""

    index: DeviceIndex
    groups: GroupManager


type RoomClimateConfigEntry = ConfigEntry[RoomClimateData]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS: list[Platform] = [
    Platform.BINARY_SENSOR,
    Platform.FAN,
    Platform.HUMIDIFIER,
    Platform.SENSOR,
    Platform.SWITCH,
]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the panel's commands, once."""
    websocket.async_register(hass)
    groups_websocket.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Set up Room Climate; once Home Assistant has started, find the devices, run the groups."""
    index = DeviceIndex(hass)
    await index.async_load()
    groups = GroupManager(hass, entry, index)
    await groups.async_load()
    entry.runtime_data = RoomClimateData(index, groups)

    async def _start(_hass: HomeAssistant) -> None:
        index.async_start()
        await index.async_refresh()
        # the groups need the purifiers: run them once those are found
        entry.async_on_unload(index.async_add_listener(groups.async_devices_changed))
        groups.async_start()

    entry.async_on_unload(index.async_stop)
    entry.async_on_unload(groups.async_stop)
    entry.async_on_unload(groups.async_stop_with_hass())
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(async_at_started(hass, _start))
    # open panels follow the new index and groups
    async_dispatcher_send(hass, SIGNAL_INDEX)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Unload Room Climate; the purifiers stay as the groups left them."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
