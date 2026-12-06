"""Devices mapped by hand: a kind and roles stored for the device (device_store.py).

Last in line: a device a profile maps keeps that profile's mapping. Any
integration's device can be mapped, so `integration` is empty. The roles are
the stored ones as they are; the page shows what they fill.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.helpers import device_registry as dr
from homeassistant.util import slugify

from ..const import KIND_THERMOSTAT, SOURCE_MAPPED
from ..contract import default_options
from .base import ClimateDevice, Profile

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

    from ..device_store import DeviceStore

# the role that says whether the device is online, by preference
_MAIN_ROLES = (
    "fan.fan",
    "humidifier.humidifier",
    "fan.humidifier",
    "climate.climate",
    "sensor.current_temperature",
)


class Mapped(Profile):
    """The devices the user mapped by hand."""

    source = SOURCE_MAPPED
    integration = ""

    def __init__(self, hass: HomeAssistant, store: DeviceStore) -> None:
        """Initialize."""
        super().__init__(hass)
        self._store = store

    def scan(
        self,
        known: Mapping[str, Mapping[str, Any]],
        found: Mapping[str, ClimateDevice] | None = None,
    ) -> dict[str, ClimateDevice]:
        """Every stored record with a kind, whose device is still there and no profile maps."""
        found = found or {}
        dev_reg = dr.async_get(self.hass)
        devices: dict[str, ClimateDevice] = {}
        for device_id, record in self._store.records.items():
            if record.kind is None or device_id in found:
                continue
            if (device := dev_reg.async_get(device_id)) is None:
                continue
            title = device.name_by_user or device.name or device_id
            roles = record.roles
            main = next((roles[key] for key in _MAIN_ROLES if key in roles), None)
            state = self.hass.states.get(main) if main else None
            devices[device_id] = ClimateDevice(
                id=device_id,
                kind=record.kind,
                source=self.source,
                name=slugify(title, separator="-") or device_id,
                title=title,
                mac=None,
                model=None,
                area_id=device.area_id,
                online=state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN),
                controls=dict(roles),
                supported=True,
                filter=roles.get("sensor.filter_life_left"),
                update=roles.get("update.firmware"),
                # its own humidifier entity: rooms and cards use it as ours
                humidifier=roles.get("humidifier.humidifier"),
                # a thermostat's type and step as the panel and rooms read them
                options={
                    **(default_options(KIND_THERMOSTAT) if record.kind == KIND_THERMOSTAT else {}),
                    **record.options,
                },
                maker=device.manufacturer,
                device_model=device.model,
            )
        return devices
