"""Switches: a room's air control (off turns its purifiers off) and its schedule."""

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
    """Set up the schedule switch per room, the control switch per room with a purifier."""
    manager = entry.runtime_data.rooms
    entry.async_on_unload(
        async_sync_per_room(
            manager,
            async_add_entities,
            "switch",
            lambda manager, room_id: {
                "schedule": lambda: RoomScheduleSwitch(manager, room_id),
                **(
                    {"control": lambda: RoomControlSwitch(manager, room_id)}
                    if has_purifier(manager, room_id)
                    else {}
                ),
            },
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


class RoomScheduleSwitch(RoomEntity, SwitchEntity):
    """Whether the room follows its weekly schedule; on applies the current slot."""

    _platform_domain = "switch"

    _attr_translation_key = "room_schedule"

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "schedule")

    @property
    def is_on(self) -> bool | None:
        """On while the schedule runs."""
        return self._manager.schedules.get(self._room_id).enabled if self.room else None

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Follow the schedule: its current slot now."""
        await self._manager.schedules.async_set_enabled(self._room_id, True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Stop following the schedule; the room keeps its settings."""
        await self._manager.schedules.async_set_enabled(self._room_id, False)
