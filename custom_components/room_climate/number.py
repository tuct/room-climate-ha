"""Numbers: each room's mist level, to run its humidifiers at a level from anywhere.

Home Assistant's humidifier has no level, so the room's humidifier entity can
only set Manual or Auto and the target. This number is Manual's level: setting
it to 1-4 turns the room's humidity control on in Manual, every humidifier at
that level; 0 leaves Manual hands off (each humidifier runs as it is set). It
shows the level the humidifiers run at, in Auto too.

It is there for whoever has no websocket: a wall screen (Tessera) or an
automation.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.exceptions import HomeAssistantError

from .room_entity import RoomEntity, async_sync_per_room
from .rooms_logic import HUM_MANUAL, HUM_MAX_LEVEL, RoomError

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .rooms import RoomManager

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the mist level of each room with a humidifier."""
    entry.async_on_unload(
        async_sync_per_room(
            entry.runtime_data.rooms,
            async_add_entities,
            "number",
            lambda manager, room_id: (
                {"mist_level": lambda: RoomMistLevel(manager, room_id)}
                if (config := manager.rooms.get(room_id)) and config.humidifiers
                else {}
            ),
        )
    )


class RoomMistLevel(RoomEntity, NumberEntity):
    """Manual's level of a room's humidifiers, 0 (as each is set) to 4."""

    _platform_domain = "number"

    _attr_translation_key = "room_mist_level"
    _attr_icon = "mdi:air-humidifier"
    _attr_native_min_value = 0
    _attr_native_max_value = HUM_MAX_LEVEL
    _attr_native_step = 1
    _attr_mode = NumberMode.SLIDER

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "mist_level")

    @property
    def native_value(self) -> float | None:
        """The level the humidifiers run at: Manual's, or the humidity's in Auto; 0 while off."""
        room = self.room
        if room is None:
            return None
        if not room.hum_enabled:
            return 0
        return self.room_state["humidity"]["level"]

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Whether the level is Manual's (set here) or the room's Auto."""
        room = self.room
        return {"manual": room.hum_mode == HUM_MANUAL} if room else None

    async def async_set_native_value(self, value: float) -> None:
        """Manual at this level (0: hands off); turns the humidity control on."""
        level = round(value)
        try:
            await self._manager.async_change(
                self._room_id,
                hum_enabled=True,
                hum_mode=HUM_MANUAL,
                hum_manual_level=level or None,
            )
        except RoomError as err:
            raise HomeAssistantError(str(err)) from err
