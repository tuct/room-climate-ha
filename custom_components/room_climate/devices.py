"""The purifiers and humidifiers Room Climate knows, found in the registries.

0.1.0 has one profile, `levoit_esphome`: ESPHome devices that run tuct/levoit's
levoit component. They are recognised the way Levoit ESPHome recognises a
device without a Device Builder config, by their sensors' values:

* the `model` text sensor reports one of the component's models, or
* the `esp_version` text sensor reports the component's version format
  ("1.10.0+abc1234 esphome").

So Levoit ESPHome need not be installed. When it is, its `entity_names`
service hands over the entity names from each device's Device Builder config,
for entities renamed there.

A device seen once is remembered, so it stays listed while it is offline
(after a restart its sensors have no value). One never seen online is still
listed when Levoit ESPHome knows it: its `model` sensor of the device (from
the Device Builder config) names the model. A device is forgotten when it is
deleted from Home Assistant.

Besides its roles, each device has its filter life sensor (picked the way
Levoit ESPHome picks it), its humidifier entity and Levoit ESPHome's firmware
update entity, when it has them.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
import logging
import re
from typing import Any

from homeassistant.const import (
    ATTR_FRIENDLY_NAME,
    ATTR_ICON,
    ATTR_UNIT_OF_MEASUREMENT,
    EVENT_STATE_CHANGED,
    PERCENTAGE,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
    Platform,
)
from homeassistant.core import (
    CALLBACK_TYPE,
    Event,
    EventStateChangedData,
    HomeAssistant,
    State,
    callback,
)
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.debounce import Debouncer
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store

from .const import (
    DOMAIN,
    ESPHOME_DOMAIN,
    HUMIDIFIER_MODELS,
    KIND_HUMIDIFIER,
    KIND_PURIFIER,
    LEVOIT_DOMAIN,
    LEVOIT_MODELS,
    LEVOIT_SERVICE_ENTITY_NAMES,
    PHILIPS_MODELS,
    RESCAN_DELAY,
    RESCAN_INTERVAL,
    SOURCE_LEVOIT_ESPHOME,
)
from .controls import match_controls, page_supported

_LOGGER = logging.getLogger(__name__)

STORAGE_KEY = f"{DOMAIN}.devices"
STORAGE_VERSION = 1

# the levoit component's `esp_version` sensor; the " esphome" suffix tells it
# apart from the MCU version sensor ("1.0.2")
_VERSION = re.compile(
    r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9a-f]{7,40}(?:\.dirty)?)? esphome$"
)

OFFLINE = (STATE_UNAVAILABLE, STATE_UNKNOWN)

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


@dataclass(frozen=True)
class ClimateDevice:
    """A purifier or humidifier, whichever integration runs it."""

    id: str  # its Home Assistant device id
    kind: str  # KIND_PURIFIER or KIND_HUMIDIFIER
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
        }


@dataclass
class _Seen:
    """What the sensors of one ESPHome device say right now."""

    model: str | None = None
    detected: bool = False  # a model or version sensor of the component
    online: bool = False
    filter: str | None = None  # the best filter life sensor


class DeviceIndex:
    """Every device a profile maps, kept current with the registries."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize."""
        self.hass = hass
        self.devices: dict[str, ClimateDevice] = {}
        # device id -> what is remembered of it: {"source", "model"}
        self._known: dict[str, dict[str, Any]] = {}
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._listeners: list[Callable[[], None]] = []
        self._unsubs: list[CALLBACK_TYPE] = []
        self._debouncer = Debouncer(
            hass,
            _LOGGER,
            cooldown=RESCAN_DELAY.total_seconds(),
            immediate=False,
            function=self.async_refresh,
        )

    # ---- storage ----

    async def async_load(self) -> None:
        """Read the devices seen before."""
        data = await self._store.async_load() or {}
        known = data.get("devices")
        if isinstance(known, dict):
            self._known = {k: v for k, v in known.items() if isinstance(v, dict)}

    # ---- following the registries ----

    @callback
    def async_start(self) -> None:
        """Follow registry changes, the component's sensors and the clock."""
        self._unsubs += [
            self.hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, self._registry_changed),
            self.hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._registry_changed),
            self.hass.bus.async_listen(
                EVENT_STATE_CHANGED, self._registry_changed, event_filter=self._may_detect
            ),
            async_track_time_interval(self.hass, self._tick, RESCAN_INTERVAL),
        ]

    @callback
    def async_stop(self) -> None:
        """Stop following."""
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        self._debouncer.async_cancel()

    @callback
    def _registry_changed(self, _event: Event) -> None:
        self._debouncer.async_schedule_call()

    @callback
    def _tick(self, _now: datetime) -> None:
        self._debouncer.async_schedule_call()

    @callback
    def _may_detect(self, data: EventStateChangedData) -> bool:
        """A sensor that could make a device ours, or one of ours came back."""
        entity_id = data["entity_id"]
        if not entity_id.startswith("sensor."):
            return False
        new, old = data["new_state"], data["old_state"]
        value = new.state if new is not None else None
        was = old.state if old is not None else None
        if value in LEVOIT_MODELS or is_component_version(value):
            # new, or back online
            return was != value
        # went offline: only ours matter
        return value in OFFLINE and was not in OFFLINE and self._is_ours(entity_id)

    @callback
    def _is_ours(self, entity_id: str) -> bool:
        entry = er.async_get(self.hass).async_get(entity_id)
        return entry is not None and entry.device_id in self.devices

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call `listener` whenever the devices change."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    # ---- scanning ----

    async def async_refresh(self) -> None:
        """Look at the registries again; tell the listeners if anything changed."""
        names = await self._async_levoit_names()
        devices = self._scan(names)
        known = {
            d.id: {"source": d.source, "model": d.model or self._known.get(d.id, {}).get("model")}
            for d in devices.values()
        }
        if known != self._known:
            self._known = known
            await self._store.async_save({"devices": known})
        if devices != self.devices:
            self.devices = devices
            for listener in list(self._listeners):
                listener()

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
    def _scan(self, levoit_names: Mapping[str, Mapping[str, str]]) -> dict[str, ClimateDevice]:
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
                remembered = self._known.get(device.id)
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
                kind = KIND_HUMIDIFIER if model in HUMIDIFIER_MODELS else KIND_PURIFIER
                name = entry.data.get("device_name") or device.name or mac
                devices[device.id] = ClimateDevice(
                    id=device.id,
                    kind=kind,
                    source=SOURCE_LEVOIT_ESPHOME,
                    name=name,
                    title=device.name_by_user or device.name or name,
                    mac=mac,
                    model=model,
                    area_id=device.area_id,
                    online=seen.online,
                    controls=controls,
                    names_from_config=bool(names),
                    supported=page_supported(model, (), controls),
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
