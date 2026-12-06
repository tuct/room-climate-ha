"""The profile engine: a profile as data, for one integration and the models it knows.

A ProfileSpec says which devices it maps (the integration, the manufacturer
and the model strings), what each model is (our model id, its kind and its
options) and, per role, how to find the entity that fills it. Entities are
found by what survives a rename: their domain, translation key, unique id
suffix and device class, never the entity id or the name.

On top of what the profile finds come the user's corrections from the device
store: roles and options set by hand win, so a newer profile still updates
the roles nobody changed. A device the user does not want mapped
(`ignored`) is left out.

A flashed unit's old record: once a Levoit unit runs our ESPHome firmware,
its record from the other integration stays in Home Assistant, unavailable
for good. Such a device (every entity unavailable, while an ESPHome device
of ours of the same model exists) is not mapped when both carry the same
MAC address; otherwise it is mapped with `superseded_by`, so the page can
ask and link to it for deleting.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.util import slugify

from ..const import SOURCE_LEVOIT_ESPHOME
from ..contract import ROLES, default_options, missing_required
from .base import ClimateDevice, Profile

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

    from ..device_store import DeviceStore

OFFLINE = (STATE_UNAVAILABLE, STATE_UNKNOWN)

# the role that says whether the device is online, by preference
_MAIN_ROLES = ("fan.fan", "humidifier.humidifier", "fan.humidifier", "climate.climate")


@dataclass(frozen=True)
class Match:
    """How to find the entity of a role: everything given must hold."""

    domain: str
    translation_key: str | None = None
    suffix: str | None = None  # of the unique id
    device_class: str | None = None

    def matches(self, entry: er.RegistryEntry) -> bool:
        """Whether a registry entry is the one."""
        device_class = entry.device_class or entry.original_device_class
        return (
            entry.domain == self.domain
            and (self.translation_key is None or entry.translation_key == self.translation_key)
            and (self.suffix is None or entry.unique_id.endswith(self.suffix))
            and (self.device_class is None or device_class == self.device_class)
        )


@dataclass(frozen=True)
class ModelSpec:
    """What a model string of the integration is to us."""

    kind: str
    model: str | None = None  # our model id: its photo and name
    options: frozenset[str] = frozenset()


@dataclass(frozen=True)
class ProfileSpec:
    """A profile as data."""

    source: str  # its key, the devices' `source`
    version: int
    integration: str  # the config entry domain
    models: Mapping[str, ModelSpec]  # the device's model (or model id) -> what it is
    # role key -> the ways to find it, tried in order; per kind where they differ
    roles: Mapping[str, tuple[Match, ...]]
    manufacturer: str | None = None  # contained in the device's, case ignored
    humidifier_roles: Mapping[str, tuple[Match, ...]] = field(default_factory=dict)

    def roles_for(self, kind: str) -> Mapping[str, tuple[Match, ...]]:
        """The role rules for a kind: the shared ones, a humidifier's own on top."""
        rules = {k: v for k, v in self.roles.items() if kind in ROLES[k].kinds}
        if kind == "humidifier":
            rules.update(self.humidifier_roles)
        return rules


def find_roles(
    rules: Mapping[str, tuple[Match, ...]], entries: list[er.RegistryEntry]
) -> dict[str, str]:
    """Role key -> entity id, each entity used once, the rules in their order."""
    found: dict[str, str] = {}
    used: set[str] = set()
    for key, matches in rules.items():
        for match in matches:
            entry = next((e for e in entries if e.entity_id not in used and match.matches(e)), None)
            if entry is not None:
                found[key] = entry.entity_id
                used.add(entry.entity_id)
                break
    return found


class RuleProfile(Profile):
    """A profile made from a ProfileSpec."""

    def __init__(self, hass: HomeAssistant, spec: ProfileSpec, store: DeviceStore) -> None:
        """Initialize."""
        super().__init__(hass)
        self.spec = spec
        self.source = spec.source
        self.integration = spec.integration
        self._store = store

    def _model(self, device: dr.DeviceEntry) -> ModelSpec | None:
        manufacturer = self.spec.manufacturer
        if manufacturer and manufacturer.casefold() not in (device.manufacturer or "").casefold():
            return None
        for model in (device.model_id, device.model):
            if model and model in self.spec.models:
                return self.spec.models[model]
        return None

    def scan(
        self,
        known: Mapping[str, Mapping[str, Any]],
        found: Mapping[str, ClimateDevice] | None = None,
    ) -> dict[str, ClimateDevice]:
        """The integration's devices of the models it knows, with the user's corrections."""
        found = found or {}
        dev_reg = dr.async_get(self.hass)
        ent_reg = er.async_get(self.hass)
        ours = [d for d in found.values() if d.source == SOURCE_LEVOIT_ESPHOME]
        devices: dict[str, ClimateDevice] = {}
        for config_entry in self.hass.config_entries.async_entries(self.integration):
            for device in dr.async_entries_for_config_entry(dev_reg, config_entry.entry_id):
                if device.id in found or (spec := self._model(device)) is None:
                    continue
                record = self._store.get(device.id)
                if record.ignored:
                    continue
                entries = [
                    e
                    for e in er.async_entries_for_device(ent_reg, device.id)
                    if e.disabled_by is None
                ]
                controls = {
                    **find_roles(self.spec.roles_for(spec.kind), entries),
                    **{k: v for k, v in record.roles.items() if spec.kind in ROLES[k].kinds},
                }
                if missing_required(spec.kind, controls):
                    continue
                mac = next(
                    (c[1] for c in device.connections if c[0] == dr.CONNECTION_NETWORK_MAC), None
                )
                superseded_by = None
                if self._all_unavailable(entries):
                    twins = [d for d in ours if spec.model and d.model == spec.model]
                    if mac and any(d.mac and d.mac.lower() == mac.lower() for d in twins):
                        continue  # the same unit, flashed: its old record
                    superseded_by = twins[0].id if twins else None
                options = default_options(spec.kind, spec.options)
                options.update(record.options)
                title = device.name_by_user or device.name or device.id
                main = next((controls[k] for k in _MAIN_ROLES if k in controls), None)
                state = self.hass.states.get(main) if main else None
                devices[device.id] = ClimateDevice(
                    id=device.id,
                    kind=spec.kind,
                    source=self.source,
                    name=slugify(title, separator="-") or device.id,
                    title=title,
                    mac=mac,
                    model=spec.model,
                    area_id=device.area_id,
                    online=state is not None and state.state not in OFFLINE,
                    controls=controls,
                    supported=True,
                    filter=controls.get("sensor.filter_life_left"),
                    humidifier=controls.get("humidifier.humidifier"),
                    update=controls.get("update.firmware"),
                    options=options,
                    superseded_by=superseded_by,
                    platform=self.integration,
                    maker=device.manufacturer,
                    device_model=device.model,
                )
        return devices

    def _all_unavailable(self, entries: list[er.RegistryEntry]) -> bool:
        states = [self.hass.states.get(e.entity_id) for e in entries]
        return all(s is None or s.state == STATE_UNAVAILABLE for s in states)
