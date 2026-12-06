"""The climate profile: every `climate` entity is a thermostat, out of the box.

Radiator valves, room thermostats, heating circuits and A/C units of any
integration that has a `climate` entity (docs/design/heating.md, Profiles).
No step by the user; a profile for one integration can come before it and
add what an entity doesn't say.

* **Which:** every enabled `climate` entity on a device, except Room
  Climate's own. One thermostat per device: its first climate entity.
* **Roles:** `climate.climate`; from the same device, by device class, its
  battery, its humidity and its own window detection (a `window` binary
  sensor as `binary_sensor.window_open`).
* **Options:** `type` from the entity: `ac` when its modes have cool, dry or
  fan only, or it has fan modes; else `heating`. `room_level` off.
* **Wrappers:** an entity of Versatile Thermostat or Better Thermostat wraps
  a valve and regulates it: its `platform` says so, and a room suggests it
  before the valve.

It runs last, after mapping by hand: a device mapped as a purifier or
humidifier before keeps that mapping. The user's corrections from the
device store (roles, options) win over what it finds; an ignored device is
left out.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

from homeassistant.components.climate import HVACMode
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import State
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.util import slugify

from ..const import DOMAIN, KIND_THERMOSTAT, SOURCE_CLIMATE
from ..contract import ROLES, default_options
from .base import ClimateDevice, Profile

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

    from ..device_store import DeviceStore

OFFLINE = (STATE_UNAVAILABLE, STATE_UNKNOWN)
CLIMATE = "climate"

# integrations whose climate entity wraps a valve and regulates it
WRAPPERS = ("versatile_thermostat", "better_thermostat")

# the modes only an A/C unit has
AC_MODES = (HVACMode.COOL, HVACMode.DRY, HVACMode.FAN_ONLY)

# role -> (domain, device classes) found on the climate entity's device
_SIDE_ROLES: dict[str, tuple[str, tuple[str, ...]]] = {
    "sensor.battery": ("sensor", ("battery",)),
    "sensor.humidity": ("sensor", ("humidity",)),
    "binary_sensor.window_open": ("binary_sensor", ("window",)),
}


def climate_type(state: State | None) -> str:
    """`ac` for an entity that can cool, dry or only fan, or has fan modes; else `heating`."""
    if state is None:
        return "heating"
    modes = state.attributes.get("hvac_modes") or ()
    if any(mode in AC_MODES for mode in modes) or state.attributes.get("fan_modes"):
        return "ac"
    return "heating"


def _device_class(entry: er.RegistryEntry) -> str | None:
    return entry.device_class or entry.original_device_class


class ClimateProfile(Profile):
    """Every climate entity, as a thermostat."""

    source = SOURCE_CLIMATE
    integration = ""  # any

    def __init__(self, hass: HomeAssistant, store: DeviceStore) -> None:
        """Initialize."""
        super().__init__(hass)
        self._store = store

    def scan(
        self,
        known: Mapping[str, Mapping[str, Any]],
        found: Mapping[str, ClimateDevice] | None = None,
    ) -> dict[str, ClimateDevice]:
        """A thermostat for each device with a climate entity no profile before mapped."""
        found = found or {}
        dev_reg = dr.async_get(self.hass)
        ent_reg = er.async_get(self.hass)
        by_device: dict[str, list[er.RegistryEntry]] = {}
        for entry in ent_reg.entities.values():
            if entry.device_id and entry.disabled_by is None:
                by_device.setdefault(entry.device_id, []).append(entry)
        devices: dict[str, ClimateDevice] = {}
        for device_id, entries in by_device.items():
            climates = sorted(
                (e for e in entries if e.domain == CLIMATE and e.platform != DOMAIN),
                key=lambda e: e.entity_id,
            )
            if not climates or device_id in found:
                continue
            if (device := dev_reg.async_get(device_id)) is None:
                continue
            record = self._store.get(device_id)
            if record.ignored:
                continue
            main = climates[0]
            controls = {"climate.climate": main.entity_id, **self._side_roles(entries)}
            controls.update(
                {k: v for k, v in record.roles.items() if KIND_THERMOSTAT in ROLES[k].kinds}
            )
            state = self.hass.states.get(main.entity_id)
            options = default_options(KIND_THERMOSTAT)
            options["type"] = climate_type(state)
            options.update(record.options)
            title = device.name_by_user or device.name or main.entity_id
            devices[device_id] = ClimateDevice(
                id=device_id,
                kind=KIND_THERMOSTAT,
                source=self.source,
                name=slugify(title, separator="-") or device_id,
                title=title,
                mac=None,
                model=None,
                area_id=device.area_id,
                online=state is not None and state.state not in OFFLINE,
                controls=controls,
                supported=True,
                options=options,
                platform=main.platform,
                maker=device.manufacturer,
                device_model=device.model,
            )
        return devices

    @staticmethod
    def _side_roles(entries: list[er.RegistryEntry]) -> dict[str, str]:
        """Battery, humidity and window detection, by device class, one entity each."""
        found: dict[str, str] = {}
        for key, (domain, classes) in _SIDE_ROLES.items():
            entry = next(
                (e for e in entries if e.domain == domain and _device_class(e) in classes), None
            )
            if entry is not None:
                found[key] = entry.entity_id
        return found

    def may_detect(self, new: State | None, old: State | None) -> bool:
        """A climate entity that is new, gone, offline or back: look again."""
        state = new or old
        if state is None or state.domain != CLIMATE:
            return False
        if new is None or old is None:
            return True
        value = new.state if new is not None else None
        was = old.state if old is not None else None
        return (value in OFFLINE) != (was in OFFLINE)
