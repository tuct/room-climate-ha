"""Binary sensors of each room: running its purifiers, its windows, its doors, presence.

The windows, doors and presence sensors exist while the room has a sensor of
that type; the windows one also while the room detects open windows from a
quick drop of its temperature or of its CO2, which counts among its windows.
They are shown only: nothing in the room acts on them yet, but automations can.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN
from .room_entity import RoomEntity, async_sync_per_room, has_purifier
from .rooms import room_unique_id
from .rooms_logic import DOOR, PRESENCE, WINDOW

if TYPE_CHECKING:
    from homeassistant.helpers.entity import Entity
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .rooms import RoomManager
    from .rooms_logic import RoomConfig

PARALLEL_UPDATES = 0
# the room's own window detection had a sensor of its own (0.3); it counts among the windows now
GONE_KEYS = ("window_detected",)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the active sensor per room with a purifier, its windows, doors and presence."""
    manager = entry.runtime_data.rooms
    ent_reg = er.async_get(hass)
    for room_id in manager.rooms:
        for key in GONE_KEYS:
            unique_id = room_unique_id(room_id, key)
            if entity_id := ent_reg.async_get_entity_id("binary_sensor", DOMAIN, unique_id):
                ent_reg.async_remove(entity_id)
    entry.async_on_unload(
        async_sync_per_room(manager, async_add_entities, "binary_sensor", _wanted)
    )


def _wanted(manager: RoomManager, room_id: str) -> dict[str, Callable[[], Entity]]:
    """A room's binary sensors as it should have them now."""
    wanted: dict[str, Callable[[], Entity]] = {}
    if has_purifier(manager, room_id):
        wanted["active"] = lambda: RoomActiveSensor(manager, room_id)
    if manager.has_type(room_id, WINDOW) or manager.detects_windows(room_id):
        wanted[WINDOW] = lambda: RoomWindowSensor(manager, room_id)
    if manager.has_type(room_id, DOOR):
        wanted[DOOR] = lambda: RoomDoorSensor(manager, room_id)
    if manager.has_type(room_id, PRESENCE):
        wanted[PRESENCE] = lambda: RoomPresenceSensor(manager, room_id)
    return wanted


def sensor_count(room: RoomConfig | None, kind: str) -> int:
    """How many sensors of a type (window, door, presence) a room has."""
    return sum(1 for sensor in room.sensors if sensor.type == kind) if room else 0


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


class RoomOpeningSensor(RoomEntity, BinarySensorEntity):
    """On while any of the room's sensors of its type (windows or doors) is open."""

    _platform_domain = "binary_sensor"

    _kind: str

    @property
    def _count(self) -> int:
        """How many sensors of its type the room has."""
        return sensor_count(self.room, self._kind)

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, self._kind)

    @property
    def is_on(self) -> bool | None:
        """Open; unknown while none of them reports."""
        return self.room_state[self._kind]["open"] if self.room is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The open ones, since when, and how many sensors it has."""
        if self.room is None:
            return None
        opened = self.room_state[self._kind]
        return {"open": opened["sensors"], "since": opened["since"], "count": self._count}


class RoomWindowSensor(RoomOpeningSensor):
    """On while any of the room's windows is open, or it detects one.

    Its own detection is "detected" (a quick drop of the temperature) or
    "detected_co2" among the open ones.
    """

    _attr_translation_key = "room_window"
    _attr_device_class = BinarySensorDeviceClass.WINDOW
    _kind = WINDOW


class RoomDoorSensor(RoomOpeningSensor):
    """On while any of the room's doors is open."""

    _attr_translation_key = "room_door"
    _attr_device_class = BinarySensorDeviceClass.DOOR
    _kind = DOOR


class RoomPresenceSensor(RoomEntity, BinarySensorEntity):
    """On while someone is in the room, and for its hold time after."""

    _platform_domain = "binary_sensor"

    _attr_translation_key = "room_presence"
    _attr_device_class = BinarySensorDeviceClass.OCCUPANCY

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, PRESENCE)

    @property
    def _count(self) -> int:
        """How many presence sensors the room has."""
        return sensor_count(self.room, PRESENCE)

    @property
    def is_on(self) -> bool | None:
        """Occupied; unknown while none of its sensors reports."""
        return self.room_state["presence"]["occupied"] if self.room is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The sensors on now, how many it has, when someone was last seen, and the hold."""
        if self.room is None:
            return None
        presence = self.room_state["presence"]
        return {
            "sensors": presence["sensors"],
            "count": self._count,
            "last_seen": presence["last_seen"],
            "held_until": presence["held_until"],
        }
