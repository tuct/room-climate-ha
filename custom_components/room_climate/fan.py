"""Fans: each room's air quality as one fan, to run a room like one purifier.

On / off is the room's air control. The presets are the room's modes:
Manual (hands off: each purifier runs as it is set), and Auto in Quiet,
Normal or Fast. The percentage is the room's speed: its level after its mode
(room_speed), which its purifiers follow on their own speeds; the level the
air asks for is the Level sensor. Setting a percentage runs the room at that
level for one hold time, then the mode goes on.
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any, ClassVar

from homeassistant.components.fan import FanEntity, FanEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util.percentage import (
    percentage_to_ranged_value,
    ranged_value_to_percentage,
)

from .room_entity import RoomEntity, async_sync_per_room, has_purifier
from .rooms_logic import AQ_FAST, AQ_MANUAL, AQ_NORMAL, AQ_QUIET, MAX_LEVEL, RoomError, room_speed

if TYPE_CHECKING:
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .rooms import RoomManager

PARALLEL_UPDATES = 0

PRESETS = {AQ_MANUAL: "Manual", AQ_QUIET: "Quiet", AQ_NORMAL: "Normal", AQ_FAST: "Fast"}
MODES = {preset: mode for mode, preset in PRESETS.items()}
SPEED_RANGE = (1, MAX_LEVEL)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the fan of each room with a purifier."""
    entry.async_on_unload(
        async_sync_per_room(
            entry.runtime_data.rooms,
            async_add_entities,
            "fan",
            lambda manager, room_id: (
                {"fan": lambda: RoomFan(manager, room_id)} if has_purifier(manager, room_id) else {}
            ),
        )
    )


class RoomFan(RoomEntity, FanEntity):
    """A room's air quality as one fan: on / off, its mode, and its speed."""

    _platform_domain = "fan"
    # what each purifier does changes with every speed: kept out of the history
    _unrecorded_attributes = frozenset({"names", "modes", "speeds", "filters", "held_until"})

    _attr_name = None  # the room's name
    # what it is, for whoever looks for a room's air: a wall screen's "fill from
    # a device" (Tessera) finds it by this; its name stays the room's
    _attr_translation_key = "room_air"
    _attr_preset_modes: ClassVar[list[str]] = list(PRESETS.values())
    _attr_speed_count = MAX_LEVEL
    _attr_supported_features = (
        FanEntityFeature.SET_SPEED
        | FanEntityFeature.PRESET_MODE
        | FanEntityFeature.TURN_ON
        | FanEntityFeature.TURN_OFF
    )

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "fan")

    @property
    def is_on(self) -> bool | None:
        """On while the room controls its purifiers' air quality."""
        room = self.room
        return room.enabled if room else None

    @property
    def preset_mode(self) -> str | None:
        """Manual, Quiet, Normal or Fast."""
        room = self.room
        return PRESETS[room.aq_mode] if room else None

    @property
    def percentage(self) -> int | None:
        """The room's speed: its level after its mode.

        None in Manual without a level (the purifiers run as set).
        """
        room = self.room
        if room is None:
            return None
        if not room.enabled:
            return 0
        state = self.room_state
        if room.aq_mode == AQ_MANUAL and not state["override_until"] and not room.manual_level:
            return None
        speed = room_speed(state["level"], room.aq_mode)
        return ranged_value_to_percentage(SPEED_RANGE, speed) if speed else 0

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Its `purifiers`, the ones `offline` or with `filter_low`, and what each does.

        The problem lists are empty when all is well. `names`, `modes`,
        `speeds` and `filters` have one entry per purifier, in its order.
        """
        room = self.room
        return self._manager.problems(room)["purifiers"] if room else None

    async def _async_change(self, **changes: Any) -> None:
        try:
            await self._manager.async_change(self._room_id, **changes)
        except RoomError as err:
            raise HomeAssistantError(str(err)) from err

    @staticmethod
    def _level(percentage: int) -> int:
        return max(1, math.ceil(percentage_to_ranged_value(SPEED_RANGE, percentage)))

    @staticmethod
    def _mode(preset_mode: str) -> str:
        return MODES.get(preset_mode, AQ_NORMAL)

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        """Manual, Quiet, Normal or Fast; turns the room's air control on."""
        await self._async_change(enabled=True, aq_mode=self._mode(preset_mode))

    async def async_turn_on(
        self, percentage: int | None = None, preset_mode: str | None = None, **kwargs: Any
    ) -> None:
        """Turn the air control on; with a mode or a speed, as those set it."""
        changes: dict[str, Any] = {"enabled": True}
        if preset_mode is not None:
            changes["aq_mode"] = self._mode(preset_mode)
        await self._async_change(**changes)
        if percentage:
            await self.async_set_percentage(percentage)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Turn the room's air control and its purifiers off."""
        await self._async_change(enabled=False)

    async def async_set_percentage(self, percentage: int) -> None:
        """Run every purifier at this level: Manual's level, else for one hold time.

        0 turns the room off.
        """
        if percentage == 0:
            await self.async_turn_off()
            return
        room = self.room
        if room is not None and room.aq_mode == AQ_MANUAL:
            await self._async_change(enabled=True, manual_level=self._level(percentage))
            return
        try:
            await self._manager.async_set_level(self._room_id, self._level(percentage))
        except RoomError as err:
            raise HomeAssistantError(str(err)) from err
