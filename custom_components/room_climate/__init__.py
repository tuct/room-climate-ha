"""Room Climate: purifiers and humidifiers of any brand, as one kind of device.

Only the config entry for now. The device pages, cards and groups move here
from levoit_esphome in 0.1.0; see docs/design/devices.md.
"""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

type RoomClimateConfigEntry = ConfigEntry[None]


async def async_setup_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Set up Room Climate."""
    return True


async def async_unload_entry(hass: HomeAssistant, entry: RoomClimateConfigEntry) -> bool:
    """Unload Room Climate."""
    return True
