"""The levoit_esphome profile: ESPHome devices that run tuct/levoit's levoit component.

They are recognised the way Levoit ESPHome recognises a device without a
Device Builder config, by their sensors' values:

* the `model` text sensor reports one of the component's models, or
* the `esp_version` text sensor reports the component's version format
  ("1.10.0+abc1234 esphome").

So Levoit ESPHome need not be installed. When it is, its `entity_names`
service hands over the entity names from each device's Device Builder config,
for entities renamed there. Roles are matched by name (controls.py).

A device seen once is remembered by the index, so it stays listed while it is
offline (after a restart its sensors have no value). One never seen online is
still listed when Levoit ESPHome knows it: its `model` sensor of the device
(from the Device Builder config) names the model.

Besides its roles, each device has its filter life sensor (picked the way
Levoit ESPHome picks it), its humidifier entity and Levoit ESPHome's firmware
update entity, when it has them.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
import logging
import re
from typing import Any

from homeassistant.const import (
    ATTR_FRIENDLY_NAME,
    ATTR_ICON,
    ATTR_UNIT_OF_MEASUREMENT,
    PERCENTAGE,
    Platform,
)
from homeassistant.core import HomeAssistant, State, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er

from ..const import (
    DOMAIN,
    ESPHOME_DOMAIN,
    HUMIDIFIER_MODELS,
    KIND_HUMIDIFIER,
    KIND_PURIFIER,
    LEVOIT_DOMAIN,
    LEVOIT_MODELS,
    LEVOIT_SERVICE_ENTITY_NAMES,
    PHILIPS_MODELS,
    SOURCE_LEVOIT_ESPHOME,
)
from ..contract import default_options
from ..controls import match_controls, page_supported
from .base import ClimateDevice, Profile

_LOGGER = logging.getLogger(__name__)

# the levoit component's `esp_version` sensor; the " esphome" suffix tells it
# apart from the MCU version sensor ("1.0.2")
_VERSION = re.compile(
    r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9a-f]{7,40}(?:\.dirty)?)? esphome$"
)

_PRE_FILTER = re.compile(r"\bpre[- ]?filter")


def filter_score(entity: er.RegistryEntry, state: State | None) -> int | None:
    """How well a sensor fits as the device's filter life; None if it does not.

    The levoit / philips filter sensors report `%` with the `mdi:air-filter`
    icon by default; the name may be anything ("Filter %", "HEPA Filter" ...),
    so "filter" in the name also counts. With several, the main filter wins:
    HEPA over the pre-filter, the computed value over the MCU's.
    """
    attrs = state.attributes if state is not None else {}
    unit = entity.unit_of_measurement or attrs.get(ATTR_UNIT_OF_MEASUREMENT)
    if unit != PERCENTAGE:
        return None
    icon = entity.icon or entity.original_icon or attrs.get(ATTR_ICON)
    name = " ".join(
        str(n) for n in (entity.name, entity.original_name, attrs.get(ATTR_FRIENDLY_NAME)) if n
    ).lower()
    if icon != "mdi:air-filter" and "filter" not in name:
        return None
    score = 0
    if "hepa" in name:
        score += 2
    if _PRE_FILTER.search(name):
        score -= 2
    if "mcu" in name:
        score -= 1
    return score


def is_component_version(state: str | None) -> bool:
    """Whether a sensor state is the levoit component's version."""
    return bool(state) and _VERSION.match(state.strip()) is not None


# contract.OPTIONS by model
_MODEL_OPTIONS: dict[str, frozenset[str]] = {
    "ELEVA300X": frozenset({"top_speed_turbo"}),
    "EVERESTAIR": frozenset({"top_speed_turbo"}),
    "OASISMIST450S": frozenset({"timer_needs_power"}),
    "CLASSIC300S": frozenset({"timer_needs_power"}),
    "NEOCLASSIC650S": frozenset({"timer_needs_power"}),
    "VITALPETPRO": frozenset({"timer_needs_power"}),
}


def options_of(model: str | None) -> dict[str, bool]:
    """A model's options: every option of its kind, on where the model has it."""
    return default_options(kind_of(model), _MODEL_OPTIONS.get(model or "", frozenset()))


def kind_of(model: str | None) -> str:
    """A model's kind: the humidifier models, else a purifier."""
    return KIND_HUMIDIFIER if model in HUMIDIFIER_MODELS else KIND_PURIFIER


@dataclass
class _Seen:
    """What the sensors of one ESPHome device say right now."""

    model: str | None = None
    detected: bool = False  # a model or version sensor of the component
    online: bool = False
    filter: str | None = None  # the best filter life sensor


class LevoitEsphome(Profile):
    """ESPHome devices running the levoit component, matched by entity name."""

    source = SOURCE_LEVOIT_ESPHOME
    integration = ESPHOME_DOMAIN

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize."""
        super().__init__(hass)
        # MAC -> role key -> entity name, from Levoit ESPHome
        self._names: dict[str, dict[str, str]] = {}

    def may_detect(self, new: State | None, old: State | None) -> bool:
        """A model or version sensor that is new, or back online."""
        value = new.state if new is not None else None
        was = old.state if old is not None else None
        return (value in LEVOIT_MODELS or is_component_version(value)) and was != value

    async def async_prepare(self) -> None:
        """Fetch the entity names of the Device Builder configs."""
        self._names = await self._async_levoit_names()

    async def _async_levoit_names(self) -> dict[str, dict[str, str]]:
        """MAC -> role key -> entity name, from Levoit ESPHome's Device Builder configs.

        Empty without Levoit ESPHome, or with a version that has no such
        service: the profile then uses the names tuct/levoit's configs use.
        """
        if not self.hass.services.has_service(LEVOIT_DOMAIN, LEVOIT_SERVICE_ENTITY_NAMES):
            return {}
        try:
            response = await self.hass.services.async_call(
                LEVOIT_DOMAIN,
                LEVOIT_SERVICE_ENTITY_NAMES,
                blocking=True,
                return_response=True,
            )
        except HomeAssistantError as err:
            _LOGGER.debug("Levoit ESPHome did not give its entity names: %s", err)
            return {}
        devices = (response or {}).get("devices")
        if not isinstance(devices, dict):
            return {}
        return {
            str(mac).lower(): {k: v for k, v in names.items() if isinstance(v, str)}
            for mac, names in devices.items()
            if isinstance(names, dict)
        }

    @callback
    def scan(
        self,
        known: Mapping[str, Mapping[str, Any]],
        found: Mapping[str, ClimateDevice] | None = None,
    ) -> dict[str, ClimateDevice]:
        """The ESPHome devices that run the levoit component, by device id."""
        levoit_names = self._names
        dev_reg = dr.async_get(self.hass)
        ent_reg = er.async_get(self.hass)
        devices: dict[str, ClimateDevice] = {}

        for entry in self.hass.config_entries.async_entries(ESPHOME_DOMAIN):
            for device in dr.async_entries_for_config_entry(dev_reg, entry.entry_id):
                mac = next(
                    (c[1] for c in device.connections if c[0] == dr.CONNECTION_NETWORK_MAC),
                    None,
                )
                if mac is None:
                    continue
                seen = self._seen(ent_reg, device.id)
                remembered = known.get(device.id)
                levoit_model = self._levoit_model(ent_reg, mac)
                if not seen.detected and remembered is None and levoit_model is None:
                    continue  # not one of ours
                model = seen.model or (remembered or {}).get("model") or levoit_model
                if model in PHILIPS_MODELS:
                    continue
                names = levoit_names.get(mac.lower(), {})
                controls = match_controls(self.hass, device.id, model, names)
                if model is None and "fan.fan" not in controls:
                    continue  # no model and no fan: nothing to show
                kind = kind_of(model)
                name = entry.data.get("device_name") or device.name or mac
                devices[device.id] = ClimateDevice(
                    id=device.id,
                    kind=kind,
                    source=self.source,
                    name=name,
                    title=device.name_by_user or device.name or name,
                    mac=mac,
                    model=model,
                    area_id=device.area_id,
                    online=seen.online,
                    controls=controls,
                    names_from_config=bool(names),
                    supported=page_supported(model, (), controls),
                    options=options_of(model),
                    filter=seen.filter,
                    humidifier=ent_reg.async_get_entity_id(
                        Platform.HUMIDIFIER, DOMAIN, f"{mac}-humidifier"
                    ),
                    update=ent_reg.async_get_entity_id(
                        Platform.UPDATE, LEVOIT_DOMAIN, f"{mac}-firmware"
                    ),
                )
        return devices

    @callback
    def _levoit_model(self, ent_reg: er.EntityRegistry, mac: str) -> str | None:
        """The model Levoit ESPHome knows for the device (from its config), if any."""
        entity_id = ent_reg.async_get_entity_id(Platform.SENSOR, LEVOIT_DOMAIN, f"{mac}-model")
        state = self.hass.states.get(entity_id) if entity_id else None
        if state is None or state.state not in LEVOIT_MODELS | PHILIPS_MODELS:
            return None
        return state.state

    @callback
    def _seen(self, ent_reg: er.EntityRegistry, device_id: str) -> _Seen:
        """The component's model and version sensors of one ESPHome device, and its filter."""
        seen = _Seen()
        best_filter: int | None = None
        for entity in er.async_entries_for_device(ent_reg, device_id):
            if entity.domain != Platform.SENSOR or entity.platform != ESPHOME_DOMAIN:
                continue
            state = self.hass.states.get(entity.entity_id)
            score = filter_score(entity, state)
            if score is not None and (best_filter is None or score > best_filter):
                best_filter = score
                seen.filter = entity.entity_id
            if state is None:
                continue
            if state.state in LEVOIT_MODELS or state.state in PHILIPS_MODELS:
                seen.model = seen.model or state.state
                seen.detected = seen.online = True
            elif is_component_version(state.state):
                seen.detected = seen.online = True
        return seen
