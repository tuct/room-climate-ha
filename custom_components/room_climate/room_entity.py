"""Base entity of a purifier group: one device per group, updated by its runner."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from typing import Any

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .rooms import SIGNAL_ROOMS, RoomManager, room_identifier, signal_room
from .rooms_logic import RoomConfig


class RoomEntity(Entity):
    """An entity of one purifier group."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, manager: RoomManager, group_id: str, key: str) -> None:
        """Initialize."""
        self._manager = manager
        self._group_id = group_id
        self._attr_unique_id = f"group_{group_id}_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={room_identifier(group_id)},
            name=manager.rooms[group_id].name,
            manufacturer="Room Climate",
            model="Purifier group",
            entry_type=DeviceEntryType.SERVICE,
        )

    # not `group`: Home Assistant 2026.10 reserves Entity.group for its own
    # entity groups and warns about anything else there (an error from 2027.2)
    @property
    def room(self) -> RoomConfig | None:
        """The group's config (None once deleted)."""
        return self._manager.rooms.get(self._group_id)

    @property
    def room_state(self) -> dict[str, Any]:
        """The group's status, level and members."""
        return self._manager.state(self._group_id)

    @property
    def available(self) -> bool:
        """Available while the group exists."""
        return self.room is not None

    async def async_added_to_hass(self) -> None:
        """Follow the group."""
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass, signal_room(self._group_id), self.async_write_ha_state
            )
        )


def async_add_per_room(
    manager: RoomManager,
    async_add_entities: AddConfigEntryEntitiesCallback,
    factory: Callable[[RoomManager, str], Iterable[Entity]],
) -> Callable[[], None]:
    """Add entities for every group, now and when one is created."""
    known: set[str] = set()

    @callback
    def _add_new() -> None:
        new = [group_id for group_id in manager.rooms if group_id not in known]
        known.update(new)
        for group_id in new:
            async_add_entities(factory(manager, group_id))

    _add_new()
    return async_dispatcher_connect(manager.hass, SIGNAL_ROOMS, _add_new)
