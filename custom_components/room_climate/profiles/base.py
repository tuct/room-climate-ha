"""What every profile gives: devices, as ClimateDevice.

A profile is an automatic mapping we ship for one integration and the models
it knows (docs/design/devices.md, Profiles). It finds the integration's
purifiers and humidifiers in the registries and fills their roles
(contract.py). The device index asks each profile in turn; a device is mapped
once, by the first profile that finds it.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

from homeassistant.core import HomeAssistant, State


@dataclass(frozen=True)
class ClimateDevice:
    """A purifier, humidifier or thermostat, whichever integration runs it."""

    id: str  # its Home Assistant device id
    kind: str  # KIND_PURIFIER, KIND_HUMIDIFIER or KIND_THERMOSTAT
    source: str  # the profile that found it
    name: str  # the ESPHome node name
    title: str
    mac: str | None
    model: str | None
    area_id: str | None
    online: bool
    controls: Mapping[str, str] = field(default_factory=dict)
    # role names came from its Device Builder config, through Levoit ESPHome
    names_from_config: bool = False
    supported: bool = False  # the device page has sections for it
    filter: str | None = None  # its filter life sensor
    humidifier: str | None = None  # Room Climate's humidifier entity of it
    update: str | None = None  # Levoit ESPHome's firmware update entity of it
    # model behaviour that is no role (contract.OPTIONS): option -> on
    options: Mapping[str, Any] = field(default_factory=dict)
    # maybe the old record of one of our ESPHome devices (that device's id), flashed
    superseded_by: str | None = None
    # the integration of its main entity (a thermostat's: a wrapper is
    # versatile_thermostat or better_thermostat)
    platform: str | None = None
    # the device registry's manufacturer and model, for a device of no model of ours
    maker: str | None = None
    device_model: str | None = None

    def as_dict(self) -> dict[str, Any]:
        """For the panel."""
        return {
            "id": self.id,
            "kind": self.kind,
            "source": self.source,
            "name": self.name,
            "title": self.title,
            "mac": self.mac,
            "model": self.model,
            "area_id": self.area_id,
            "online": self.online,
            "controls": dict(self.controls),
            "names_from_config": self.names_from_config,
            "supported": self.supported,
            "filter": self.filter,
            "humidifier": self.humidifier,
            "update": self.update,
            "options": dict(self.options),
            "superseded_by": self.superseded_by,
            "platform": self.platform,
            "maker": self.maker,
            "device_model": self.device_model,
        }


class Profile(ABC):
    """An automatic mapping for one integration."""

    source: str  # its key, the devices' `source`
    integration: str  # the config entry domain of the devices it maps

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize."""
        self.hass = hass

    async def async_prepare(self) -> None:  # noqa: B027
        """Fetch what the scan needs that takes a call; nothing by default."""

    @abstractmethod
    def scan(
        self,
        known: Mapping[str, Mapping[str, Any]],
        found: Mapping[str, ClimateDevice] | None = None,
    ) -> dict[str, ClimateDevice]:
        """Its devices now, by device id.

        `known` is what the index remembers of devices seen before ({"source",
        "model"}), so a device can stay listed while it is offline. `found`:
        the devices the profiles before it mapped.
        """

    def may_detect(self, new: State | None, old: State | None) -> bool:
        """Whether a sensor's state change could make a device one of its own."""
        return False
