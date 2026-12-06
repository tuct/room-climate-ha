"""Binary sensors of each room: running its purifiers, a window open, presence.

The window and presence sensors exist while the room has a sensor of that
type. They are shown only: nothing in the room acts on them yet, but
automations can.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.core import HomeAssistant

from .room_entity import RoomEntity, async_sync_per_room, has_purifier
from .rooms_logic import PRESENCE, WINDOW

if TYPE_CHECKING:
    from homeassistant.helpers.entity import Entity
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .rooms import RoomManager

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the active sensor per room with a purifier, and its window and presence."""
    entry.async_on_unload(
        async_sync_per_room(entry.runtime_data.rooms, async_add_entities, "binary_sensor", _wanted)
    )


def _wanted(manager: RoomManager, room_id: str) -> dict[str, Callable[[], Entity]]:
    """A room's binary sensors as it should have them now."""
    wanted: dict[str, Callable[[], Entity]] = {}
    if has_purifier(manager, room_id):
        wanted["active"] = lambda: RoomActiveSensor(manager, room_id)
    if manager.has_type(room_id, WINDOW):
        wanted[WINDOW] = lambda: RoomWindowSensor(manager, room_id)
    if manager.has_type(room_id, PRESENCE):
        wanted[PRESENCE] = lambda: RoomPresenceSensor(manager, room_id)
    return wanted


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


class RoomWindowSensor(RoomEntity, BinarySensorEntity):
    """On while any of the room's window and door sensors is open."""

    _platform_domain = "binary_sensor"

    _attr_translation_key = "room_window"
    _attr_device_class = BinarySensorDeviceClass.WINDOW

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, WINDOW)

    @property
    def is_on(self) -> bool | None:
        """Open; unknown while none of them reports."""
        return self.room_state["window"]["open"] if self.room is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The open ones, and since when."""
        if self.room is None:
            return None
        window = self.room_state["window"]
        return {"open": window["sensors"], "since": window["since"]}


class RoomPresenceSensor(RoomEntity, BinarySensorEntity):
    """On while someone is in the room, and for its hold time after."""

    _platform_domain = "binary_sensor"

    _attr_translation_key = "room_presence"
    _attr_device_class = BinarySensorDeviceClass.OCCUPANCY

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, PRESENCE)

    @property
    def is_on(self) -> bool | None:
        """Occupied; unknown while none of its sensors reports."""
        return self.room_state["presence"]["occupied"] if self.room is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The sensors on now, when someone was last seen, and the hold."""
        if self.room is None:
            return None
        presence = self.room_state["presence"]
        return {
            "sensors": presence["sensors"],
            "last_seen": presence["last_seen"],
            "held_until": presence["held_until"],
        }
