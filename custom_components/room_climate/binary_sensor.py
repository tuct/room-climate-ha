"""Binary sensors: whether a room is running its purifiers."""

from __future__ import annotations

from typing import TYPE_CHECKING

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.core import HomeAssistant

from .room_entity import RoomEntity, async_sync_per_room, has_purifier

if TYPE_CHECKING:
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .rooms import RoomManager

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the active sensor per room with a purifier."""
    entry.async_on_unload(
        async_sync_per_room(
            entry.runtime_data.rooms,
            async_add_entities,
            "binary_sensor",
            lambda manager, room_id: (
                {"active": lambda: RoomActiveSensor(manager, room_id)}
                if has_purifier(manager, room_id)
                else {}
            ),
        )
    )


class RoomActiveSensor(RoomEntity, BinarySensorEntity):
    """On while the room runs at a level above 0."""

    _platform_domain = "binary_sensor"

    _attr_translation_key = "group_active"
    _attr_device_class = BinarySensorDeviceClass.RUNNING

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "active")

    @property
    def is_on(self) -> bool:
        """Level above 0."""
        return self.room is not None and self.room_state["level"] > 0
