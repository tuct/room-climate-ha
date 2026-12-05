"""Room Climate: purifiers and humidifiers of any brand, as one kind of device.

It finds the devices (devices.py), hands them to the panel (websocket.py) and
gives each humidifier a humidifier entity (humidifier.py). The device pages,
cards and groups move here from levoit_esphome in 0.1.0; see
docs/design/devices.md.
"""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .const import DOMAIN
from .devices import DeviceIndex

type RoomClimateConfigEntry = ConfigEntry[DeviceIndex]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS: list[Platform] = [Platform.HUMIDIFIER]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the panel's commands, once."""
    websocket.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Set up Room Climate: find the devices once Home Assistant has started."""
    index = DeviceIndex(hass)
    await index.async_load()
    entry.runtime_data = index

    async def _start(_hass: HomeAssistant) -> None:
        index.async_start()
        await index.async_refresh()

    entry.async_on_unload(index.async_stop)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(async_at_started(hass, _start))
    # open panels follow the new index
    async_dispatcher_send(hass, websocket.SIGNAL_INDEX)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Unload Room Climate."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
