"""Room Climate's actions: a room's schedule paused and resumed.

`room` is the room's id, its area's id, or the entity id of one of the
room's entities (sensor.living_room_schedule): wall screens and automations
know those.

* room_climate.schedule_pause: `room`, and `duration` (minutes) or
  `until_next_slot`; neither: until resumed
* room_climate.schedule_resume: `room`, optional `group` (purifiers or
  humidifiers, else both), `devices` (also set the devices changed by hand
  again, with or without a schedule)
"""

from __future__ import annotations

import probatio

from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN
from .rooms import ROOM_PREFIX
from .rooms_logic import RoomError
from .schedules_logic import GROUPS
from .websocket import entry_data

SERVICE_SCHEDULE_PAUSE = "schedule_pause"
SERVICE_SCHEDULE_RESUME = "schedule_resume"

ATTR_ROOM = "room"
ATTR_DURATION = "duration"
ATTR_UNTIL_NEXT_SLOT = "until_next_slot"
ATTR_GROUP = "group"
ATTR_DEVICES = "devices"

PAUSE_MAX_MIN = 7 * 24 * 60

PAUSE_SCHEMA = probatio.Schema(
    {
        probatio.Required(ATTR_ROOM): str,
        probatio.Exclusive(ATTR_DURATION, "how_long"): probatio.All(
            int, probatio.Range(min=1, max=PAUSE_MAX_MIN)
        ),
        probatio.Exclusive(ATTR_UNTIL_NEXT_SLOT, "how_long"): bool,
    }
)
RESUME_SCHEMA = probatio.Schema(
    {
        probatio.Required(ATTR_ROOM): str,
        probatio.Optional(ATTR_GROUP): probatio.In(GROUPS),
        probatio.Optional(ATTR_DEVICES, default=False): bool,
    }
)


@callback
def _room_id(hass: HomeAssistant, value: str) -> str:
    """The room meant by a room id, an area id or one of the room's entity ids."""
    data = entry_data(hass)
    if data is None:
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="not_loaded")
    rooms = data.rooms.rooms
    if value in rooms:
        return value
    for room_id, config in rooms.items():
        if config.area_id and config.area_id == value:
            return room_id
    entity = er.async_get(hass).async_get(value)
    if entity is not None and entity.platform == DOMAIN:
        for room_id in rooms:
            if entity.unique_id.startswith(f"{ROOM_PREFIX}{room_id}_"):
                return room_id
    raise ServiceValidationError(
        translation_domain=DOMAIN,
        translation_key="unknown_room",
        translation_placeholders={"room": value},
    )


def _error(err: RoomError) -> ServiceValidationError:
    return ServiceValidationError(
        translation_domain=DOMAIN,
        translation_key="schedule_error",
        translation_placeholders={"error": str(err)},
    )


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the actions (once per Home Assistant run)."""

    async def pause(call: ServiceCall) -> None:
        room_id = _room_id(hass, call.data[ATTR_ROOM])
        data = entry_data(hass)
        assert data is not None  # _room_id checked it
        try:
            await data.rooms.schedules.async_pause(
                room_id,
                minutes=call.data.get(ATTR_DURATION),
                until_next_slot=call.data.get(ATTR_UNTIL_NEXT_SLOT, False),
            )
        except RoomError as err:
            raise _error(err) from err

    async def resume(call: ServiceCall) -> None:
        room_id = _room_id(hass, call.data[ATTR_ROOM])
        data = entry_data(hass)
        assert data is not None  # _room_id checked it
        try:
            await data.rooms.schedules.async_resume(
                room_id, group=call.data.get(ATTR_GROUP), devices=call.data[ATTR_DEVICES]
            )
        except RoomError as err:
            raise _error(err) from err

    hass.services.async_register(DOMAIN, SERVICE_SCHEDULE_PAUSE, pause, PAUSE_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_SCHEDULE_RESUME, resume, RESUME_SCHEMA)
