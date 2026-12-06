"""Switches: a room's air control (off turns its purifiers off)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.components.switch import SwitchEntity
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
    """Set up the control switch per room with a purifier."""
    manager = entry.runtime_data.rooms
    entry.async_on_unload(
        async_sync_per_room(
            manager,
            async_add_entities,
            "switch",
            lambda manager, room_id: (
                {"control": lambda: RoomControlSwitch(manager, room_id)}
                if has_purifier(manager, room_id)
                else {}
            ),
        )
    )


class RoomControlSwitch(RoomEntity, SwitchEntity):
    """Whether the room controls its purifiers; automations can pause a room."""

    _platform_domain = "switch"

    _attr_translation_key = "group_control"

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "control")

    @property
    def is_on(self) -> bool | None:
        """On while the room is enabled."""
        group = self.room
        return group.enabled if group else None

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Let the room control its purifiers."""
        await self._manager.async_set_enabled(self._room_id, True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Turn the room and its purifiers off."""
        await self._manager.async_set_enabled(self._room_id, False)
