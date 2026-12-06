"""The purifiers, humidifiers and thermostats Room Climate knows, found in the registries.

The profiles (profiles/) find them, one integration each, and the `climate`
profile every climate entity. A device is mapped once, by the first profile
that finds it.

A device seen once is remembered, so it stays listed while it is offline
(after a restart its sensors may have no value). A device is forgotten when it
is deleted from Home Assistant.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
from datetime import datetime
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.const import EVENT_STATE_CHANGED, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import (
    CALLBACK_TYPE,
    Event,
    EventStateChangedData,
    HomeAssistant,
    callback,
)
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.debounce import Debouncer
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store

from .const import DOMAIN, RESCAN_DELAY, RESCAN_INTERVAL
from .profiles import ClimateDevice, profiles

if TYPE_CHECKING:
    from .device_store import DeviceStore

__all__ = ["ClimateDevice", "DeviceIndex"]

_LOGGER = logging.getLogger(__name__)

STORAGE_KEY = f"{DOMAIN}.devices"
STORAGE_VERSION = 1

OFFLINE = (STATE_UNAVAILABLE, STATE_UNKNOWN)


class DeviceIndex:
    """Every device a profile maps, kept current with the registries."""

    def __init__(
        self,
        hass: HomeAssistant,
        store: DeviceStore,
        disabled_profiles: frozenset[str] = frozenset(),
    ) -> None:
        """Initialize; `disabled_profiles`: the shipped profiles the user turned off."""
        self.hass = hass
        self.devices: dict[str, ClimateDevice] = {}
        # device id -> what is remembered of it: {"source", "model"}
        self._known: dict[str, dict[str, Any]] = {}
        self._profiles = profiles(hass, store, disabled_profiles)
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
        if not entity_id.startswith(("sensor.", "climate.")):
            return False
        new, old = data["new_state"], data["old_state"]
        if any(profile.may_detect(new, old) for profile in self._profiles):
            return True
        # went offline: only ours matter
        value = new.state if new is not None else None
        was = old.state if old is not None else None
        return value in OFFLINE and was not in OFFLINE and self._is_ours(entity_id)

    @callback
    def _is_ours(self, entity_id: str) -> bool:
        entry = er.async_get(self.hass).async_get(entity_id)
        return entry is not None and entry.device_id in self.devices

    @callback
    def async_schedule_refresh(self) -> None:
        """Look again shortly (the device store changed)."""
        self._debouncer.async_schedule_call()

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call `listener` whenever the devices change."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    # ---- scanning ----

    async def async_refresh(self) -> None:
        """Look at the registries again; tell the listeners if anything changed."""
        devices: dict[str, ClimateDevice] = {}
        for profile in self._profiles:
            await profile.async_prepare()
            for device_id, device in profile.scan(self._known, devices).items():
                devices.setdefault(device_id, device)
        # the page's address is the name: one per device
        names: set[str] = set()
        for device_id, device in list(devices.items()):
            name = device.name
            if name in names:
                name = f"{name}-{device_id[:6]}"
                devices[device_id] = replace(device, name=name)
            names.add(name)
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
