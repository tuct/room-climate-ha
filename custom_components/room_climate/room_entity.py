"""Base entity of a room: one device per room, updated by its runner."""

from __future__ import annotations

from collections.abc import Callable
from functools import partial
from typing import Any

from homeassistant.core import CALLBACK_TYPE, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import slugify

from .const import DOMAIN
from .rooms import SIGNAL_ROOMS, RoomManager, room_identifier, room_unique_id, signal_room
from .rooms_logic import RoomConfig

# a new entity's object id after the room's name, as the groups' had them:
# Home Assistant would put the area's name first, and a room is named as its area
OBJECT_ID_SUFFIXES = {
    "humidifier": "",
    "fan": "",
    "pm25": "pm2_5",
    "aqi": "aqi_index",
    "room_aqi": "aqi",
}


class RoomEntity(Entity):
    """An entity of one room."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _platform_domain: str  # its platform: the entity id a new one gets

    def __init__(self, manager: RoomManager, room_id: str, key: str) -> None:
        """Initialize."""
        self._manager = manager
        self._room_id = room_id
        self._attr_unique_id = room_unique_id(room_id, key)
        config = manager.rooms[room_id]
        suffix = OBJECT_ID_SUFFIXES.get(key, key)
        object_id = "_".join(p for p in (slugify(manager.room_name(config)), suffix) if p)
        self.entity_id = f"{self._platform_domain}.{object_id}"
        self._attr_device_info = DeviceInfo(
            identifiers={room_identifier(room_id)},
            name=manager.room_name(config),
            manufacturer="Room Climate",
            model="Room",
            entry_type=DeviceEntryType.SERVICE,
            suggested_area=manager.room_name(config) if config.area_id else None,
        )

    # not `group`: Home Assistant 2026.10 reserves Entity.group for its own
    # entity groups and warns about anything else there (an error from 2027.2)
    @property
    def room(self) -> RoomConfig | None:
        """The room's config (None once deleted)."""
        return self._manager.rooms.get(self._room_id)

    @property
    def room_state(self) -> dict[str, Any]:
        """The room's status, level and purifiers."""
        return self._manager.state(self._room_id)

    @property
    def available(self) -> bool:
        """Available while the room exists."""
        return self.room is not None

    async def async_added_to_hass(self) -> None:
        """Follow the room."""
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass, signal_room(self._room_id), self.async_write_ha_state
            )
        )


# a room's entities of one platform as they should be now: key -> how to make it
type Wanted = Callable[[RoomManager, str], dict[str, Callable[[], Entity]]]


def has_purifier(manager: RoomManager, room_id: str) -> bool:
    """Whether the room has a purifier (its air-quality entities exist then)."""
    config = manager.rooms.get(room_id)
    return config is not None and bool(config.purifiers)


@callback
def async_sync_per_room(
    manager: RoomManager,
    async_add_entities: AddConfigEntryEntitiesCallback,
    domain: str,
    wanted: Wanted,
) -> Callable[[], None]:
    """Per room, the entities `wanted` says it has: added and removed as that changes.

    A deleted room's entities go with its device.
    """
    hass = manager.hass
    added: dict[str, set[str]] = {}  # room id -> keys with an entity
    unsubs: dict[str, CALLBACK_TYPE] = {}

    @callback
    def _sync(room_id: str) -> None:
        if room_id not in manager.rooms:
            return
        want = wanted(manager, room_id)
        have = added.setdefault(room_id, set())
        if new := [key for key in want if key not in have]:
            have.update(new)
            async_add_entities(want[key]() for key in new)
        if gone := have - set(want):
            have.difference_update(gone)
            ent_reg = er.async_get(hass)
            for key in gone:
                if entity_id := ent_reg.async_get_entity_id(
                    domain, DOMAIN, room_unique_id(room_id, key)
                ):
                    ent_reg.async_remove(entity_id)

    @callback
    def _rooms_changed() -> None:
        for room_id in manager.rooms:
            if room_id not in unsubs:
                unsubs[room_id] = async_dispatcher_connect(
                    hass, signal_room(room_id), partial(_sync, room_id)
                )
                _sync(room_id)
        for room_id in [r for r in unsubs if r not in manager.rooms]:
            unsubs.pop(room_id)()
            added.pop(room_id, None)

    _rooms_changed()
    unsub_added = async_dispatcher_connect(hass, SIGNAL_ROOMS, _rooms_changed)
    unsub_list = manager.async_add_listener(_rooms_changed)

    @callback
    def _unsub() -> None:
        unsub_added()
        unsub_list()
        for unsub in unsubs.values():
            unsub()
        unsubs.clear()

    return _unsub
