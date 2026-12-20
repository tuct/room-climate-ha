"""WebSocket commands for rooms (admins only).

* room_climate/rooms/subscribe: rooms with their live state, and the
  purifiers, humidifiers and thermostats that can be in one; sent again
  whenever that changes
* room_climate/rooms/list: the same, once
* room_climate/rooms/save: create (no id) or change a room
* room_climate/rooms/delete: delete a room (its purifiers stay as they are)
* room_climate/rooms/preview: the editor's "Right now" for an unsaved config
* room_climate/rooms/apply: run a room's saved settings now (the editor's
  apply button): the sensors' level at once, purifiers changed by hand too
* room_climate/rooms/dismiss: hide the room suggestion for an area
* room_climate/rooms/suggest: what a new room in an area starts with
* room_climate/schedule/get: a room's weekly schedule and what it does now
* room_climate/schedule/set: save it (turned on, the current slot applies;
  without `enabled` it stays on or off)
* room_climate/schedule/copy_day: copy one day's slots to other days
* room_climate/schedule/enable: turn it on (the current slot applies) or off

The purifier groups' commands (room_climate/groups/*, with `group` and
`group_id`) stay for one release: the same, with each room as a group (its
purifiers as `members`, Auto or Manual as `mode`).

And for the dashboard cards, any user:

* room_climate/cards: every purifier, room and humidifier with the entities a
  card shows (read only)
* room_climate/cards/set_room: a room's power, mode, level, profile or target,
  as its fan and humidifier set them; Auto as `aq_mode: auto` goes back to the
  room's profile
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN, KIND_HUMIDIFIER, SIGNAL_INDEX
from .rooms import CADR, ROOM_AQI, has_sleep, mist_values, room_unique_id, speeds_of
from .rooms_logic import (
    AQ_MANUAL,
    AQ_MODES,
    AQ_NORMAL,
    AQ_PROFILES,
    DOOR,
    HUM_MODES,
    HUM_TARGET,
    LEGACY_AUTO,
    MAX_LEVEL,
    PRESENCE,
    SENSOR_TYPES,
    WINDOW,
    RoomError,
)
from .schedules_logic import DAYS
from .websocket import entry_data

if TYPE_CHECKING:
    from . import RoomClimateData
    from .rooms import RoomManager

ERR_NOT_LOADED = "not_loaded"


def _manager(hass: HomeAssistant) -> RoomManager | None:
    """The entry's rooms; also while it is being set up (it announces itself then)."""
    data = entry_data(hass)
    return data.rooms if data is not None else None


def _manager_or_error(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> RoomManager | None:
    if (manager := _manager(hass)) is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Room Climate is not set up")
    return manager


# a room's entities: unique id key -> domain
ROOM_ENTITIES = {
    "fan": "fan",
    "humidifier": "humidifier",
    "control": "switch",
    "active": "binary_sensor",
    WINDOW: "binary_sensor",
    DOOR: "binary_sensor",
    PRESENCE: "binary_sensor",
    "level": "sensor",
    "air_quality": "sensor",
    **dict.fromkeys(SENSOR_TYPES, "sensor"),
    CADR: "sensor",
    ROOM_AQI: "sensor",
    "heating": "sensor",
    "schedule": "sensor",  # its switch has the same key
}


@callback
def room_entities(hass: HomeAssistant, room_id: str) -> dict[str, str]:
    """A room's entity ids by key (the panel's history and links)."""
    ent_reg = er.async_get(hass)
    found = {
        key: ent_reg.async_get_entity_id(domain, DOMAIN, room_unique_id(room_id, key))
        for key, domain in ROOM_ENTITIES.items()
    }
    return {key: entity_id for key, entity_id in found.items() if entity_id}


def _as_group(room: dict[str, Any]) -> dict[str, Any]:
    """A room as the purifier groups' commands send it."""
    return {
        **room,
        "members": room["purifiers"],
        "mode": AQ_MANUAL if room["aq_mode"] == AQ_MANUAL else LEGACY_AUTO,
        "manual_level": room.get("manual_level") or 1,
    }


def _from_group(manager: RoomManager, data: dict[str, Any]) -> dict[str, Any]:
    """A group from the groups' commands as a room.

    Auto keeps the room's profile (Quiet, Normal or Fast); settings a group
    does not have stay as they are.
    """
    data = dict(data)
    # a group's Manual is hands off; the room's level is kept as it is
    data.pop("manual_level", None)
    existing = manager.rooms.get(str(data.get("id") or ""))
    if existing is not None:
        data["manual_level"] = existing.manual_level
    if "aq_mode" not in data:
        if data.get("mode") == AQ_MANUAL:
            data["aq_mode"] = AQ_MANUAL
        elif existing is not None and existing.aq_mode != AQ_MANUAL:
            data["aq_mode"] = existing.aq_mode
        else:
            data["aq_mode"] = AQ_NORMAL
    if existing is not None:
        data.setdefault("levels_from", existing.levels_from)
        data.setdefault("aqi_from", existing.aqi_from)
        data.setdefault("area_id", existing.area_id)
    return data


@callback
def rooms_snapshot(manager: RoomManager, *, legacy: bool = False) -> dict[str, Any]:
    """Rooms with their state, and every purifier that can be in a room."""
    hass = manager.hass
    data = entry_data(hass)
    rooms = [
        {
            **config.as_dict(),
            "name": manager.room_name(config),
            "state": manager.state(room_id),
            "entities": room_entities(hass, room_id),
        }
        for room_id, config in sorted(
            manager.rooms.items(), key=lambda item: manager.room_name(item[1]).lower()
        )
    ]
    purifiers = []
    for fan in sorted(manager.purifiers().values(), key=lambda f: f.title.lower()):
        room = manager.room_of(fan.entity_id)
        purifiers.append(
            {
                "entity_id": fan.entity_id,
                "name": fan.name,
                "title": fan.title,
                "model": fan.model,
                "photo_url": data.photos.url(fan.model) if data else None,
                "device_id": fan.device_id,
                "area_id": fan.area_id,
                "speeds": speeds_of(hass, fan.entity_id),
                "sleep": bool((st := hass.states.get(fan.entity_id)) and has_sleep(st)),
                "top_speed_turbo": _option(data, fan.device_id, "top_speed_turbo"),
                "sensors": [{"entity_id": s.entity_id, "type": s.type} for s in fan.sensors],
                "cadr": fan.cadr,
                "room_id" if not legacy else "group_id": room.id if room else None,
            }
        )
    if legacy:
        return {
            "groups": [_as_group(room) for room in rooms],
            "purifiers": purifiers,
            "dismissed_areas": list(manager.dismissed_areas),
        }
    return {
        "rooms": rooms,
        "purifiers": purifiers,
        "humidifiers": _humidifiers(manager),
        "thermostats": _thermostats(manager),
        "dismissed_areas": list(manager.dismissed_areas),
    }


@callback
def _thermostats(manager: RoomManager) -> list[dict[str, Any]]:
    """Every thermostat and A/C unit that can be in a room: its type and reading."""
    found = []
    for unit in sorted(manager.thermostats().values(), key=lambda t: t.title.lower()):
        room = manager.room_of_device(unit.device_id)
        sensor = unit.sensor
        found.append(
            {
                "device_id": unit.device_id,
                "name": unit.name,
                "title": unit.title,
                "area_id": unit.area_id,
                "type": unit.type,
                "room_level": unit.room_level,
                "wrapper": unit.wrapper,
                "climate": unit.controls.get("climate.climate"),
                "target_step": unit.target_step,
                "sensors": [sensor.as_dict()] if sensor else [],
                "room_id": room.id if room else None,
            }
        )
    return found


@callback
def _humidifiers(manager: RoomManager) -> list[dict[str, Any]]:
    """Every Levoit humidifier that can be in a room: its mist levels and sensors."""
    hass = manager.hass
    data = entry_data(hass)
    found = []
    for unit in sorted(manager.humidifiers().values(), key=lambda h: h.title.lower()):
        room = manager.room_of(unit.entity_id)
        fan = hass.states.get(unit.fan) if unit.fan else None
        found.append(
            {
                "entity_id": unit.entity_id,
                "name": unit.name,
                "title": unit.title,
                "model": unit.model,
                "photo_url": data.photos.url(unit.model) if data else None,
                "device_id": unit.device_id,
                "area_id": unit.area_id,
                "fan": unit.fan,
                "speeds": speeds_of(hass, unit.fan)
                if unit.fan
                else len(mist_values(hass.states.get(unit.mist)))
                if unit.mist
                else 0,
                "sleep": bool(fan and has_sleep(fan)),
                "warm": unit.warm is not None,
                "sensors": [{"entity_id": s.entity_id, "type": s.type} for s in unit.sensors],
                "room_id": room.id if room else None,
            }
        )
    return found


type Handler = Callable[[HomeAssistant, websocket_api.ActiveConnection, dict[str, Any]], Any]


def _commands(prefix: str, legacy: bool) -> list[Handler]:  # noqa: PLR0915  (a closure per command)
    """The commands under room_climate/<prefix>/; the groups' (legacy) as groups."""
    room_key, id_key = ("group", "group_id") if legacy else ("room", "room_id")

    def command(name: str, schema: dict[Any, Any] | None = None) -> Callable[[Handler], Handler]:
        def wrap(handler: Handler) -> Handler:
            return websocket_api.require_admin(
                websocket_api.websocket_command(
                    {probatio.Required("type"): f"{DOMAIN}/{prefix}/{name}", **(schema or {})}
                )(handler)
            )

        return wrap

    def snapshot(manager: RoomManager) -> dict[str, Any]:
        return rooms_snapshot(manager, legacy=legacy)

    def saved(manager: RoomManager, room_id: str) -> dict[str, Any]:
        config = manager.rooms[room_id]
        room = {
            **config.as_dict(),
            "name": manager.room_name(config),
            "state": manager.state(room_id),
        }
        return _as_group(room) if legacy else room

    @command("subscribe")
    @callback
    def ws_subscribe(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        """Send the rooms now and whenever they or their state change.

        Follows the room manager across a reload of the entry.
        """
        msg_id = msg["id"]
        unsub_manager: CALLBACK_TYPE | None = None

        @callback
        def send() -> None:
            if (manager := _manager(hass)) is not None:
                connection.send_message(websocket_api.event_message(msg_id, snapshot(manager)))

        @callback
        def attach() -> None:
            nonlocal unsub_manager
            if unsub_manager is not None:
                unsub_manager()
                unsub_manager = None
            if (manager := _manager(hass)) is not None:
                unsub_manager = manager.async_add_listener(send)
            send()

        if _manager_or_error(hass, connection, msg) is None:
            return
        unsub_signal = async_dispatcher_connect(hass, SIGNAL_INDEX, attach)

        @callback
        def unsubscribe() -> None:
            unsub_signal()
            if unsub_manager is not None:
                unsub_manager()

        connection.subscriptions[msg_id] = unsubscribe
        connection.send_result(msg_id)
        attach()

    @command("list")
    @callback
    def ws_list(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        """The rooms and purifiers, once."""
        if (manager := _manager_or_error(hass, connection, msg)) is not None:
            connection.send_result(msg["id"], snapshot(manager))

    @command("save", {probatio.Required(room_key): dict})
    @websocket_api.async_response
    async def ws_save(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        """Create or change a room; answers with it as saved (sensors picked)."""
        if (manager := _manager_or_error(hass, connection, msg)) is None:
            return
        data = _from_group(manager, msg[room_key]) if legacy else msg[room_key]
        try:
            config = await manager.async_save_room(data)
        except RoomError as err:
            connection.send_error(msg["id"], err.code, str(err))
            return
        connection.send_result(msg["id"], saved(manager, config.id))

    @command("delete", {probatio.Required(id_key): str})
    @websocket_api.async_response
    async def ws_delete(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        """Delete a room; its purifiers stay as they are."""
        if (manager := _manager_or_error(hass, connection, msg)) is None:
            return
        try:
            await manager.async_delete_room(msg[id_key])
        except RoomError as err:
            connection.send_error(msg["id"], err.code, str(err))
            return
        connection.send_result(msg["id"])

    @command("preview", {probatio.Required(room_key): dict})
    @callback
    def ws_preview(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        """The level, reason and purifier speeds an unsaved config would run at now."""
        if (manager := _manager_or_error(hass, connection, msg)) is None:
            return
        data = _from_group(manager, msg[room_key]) if legacy else msg[room_key]
        try:
            result = manager.preview(data)
        except RoomError as err:
            connection.send_error(msg["id"], err.code, str(err))
            return
        connection.send_result(msg["id"], result)

    @command("apply", {probatio.Required(id_key): str})
    @websocket_api.async_response
    async def ws_apply(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        """Run a room's saved settings now; answers with its state after."""
        if (manager := _manager_or_error(hass, connection, msg)) is None:
            return
        try:
            await manager.async_apply_now(msg[id_key])
        except RoomError as err:
            connection.send_error(msg["id"], err.code, str(err))
            return
        connection.send_result(msg["id"], manager.state(msg[id_key]))

    @command("dismiss", {probatio.Required("area_id"): str})
    @websocket_api.async_response
    async def ws_dismiss(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        """Hide the "Suggested from your areas" card of an area."""
        if (manager := _manager_or_error(hass, connection, msg)) is None:
            return
        await manager.async_dismiss_area(msg["area_id"])
        connection.send_result(msg["id"])

    commands: list[Handler] = [
        ws_subscribe,
        ws_list,
        ws_save,
        ws_delete,
        ws_preview,
        ws_apply,
        ws_dismiss,
    ]
    if not legacy:

        @command("suggest", {probatio.Required("area_id"): str})
        @callback
        def ws_suggest(
            hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
        ) -> None:
            """The area's purifiers in no room yet, and its sensors."""
            if (manager := _manager_or_error(hass, connection, msg)) is not None:
                connection.send_result(msg["id"], manager.suggest(msg["area_id"]))

        commands.append(ws_suggest)
    return commands


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands (once per Home Assistant run)."""
    for prefix, legacy in (("rooms", False), ("groups", True)):
        for handler in _commands(prefix, legacy):
            websocket_api.async_register_command(hass, handler)
    for handler in (ws_schedule_get, ws_schedule_set, ws_schedule_copy_day, ws_schedule_enable):
        websocket_api.async_register_command(hass, handler)
    websocket_api.async_register_command(hass, ws_cards)
    websocket_api.async_register_command(hass, ws_cards_set_room)


# a humidifier's ESPHome entities on its card: card key -> controls.py key
HUMIDIFIER_CARD_KEYS = {
    "target": "number.humidity_target",
    "humidity": "sensor.humidity",
    "temperature": "sensor.temperature",
    "mist_level": "sensor.mist_level",
    "target_reached": "binary_sensor.target_reached",
    "tank_empty": "binary_sensor.water_tank_empty",
    "tank_removed": "binary_sensor.tank_removed",
    "cleaning_due": "binary_sensor.cleaning_due",
}


@callback
def _option(data: RoomClimateData | None, device_id: str | None, key: str) -> bool:
    """A device option (contract.OPTIONS) of the device with that id."""
    device = data.index.devices.get(device_id) if data and device_id else None
    return bool(device and device.options.get(key))


def cards_snapshot(data: RoomClimateData) -> dict[str, Any]:
    """What the dashboard cards show: purifiers, rooms, humidifiers and A/C units with their ids.

    Names and entity ids only: no configs, sensors' values come from the states.
    """
    manager, photos, devices = data.rooms, data.photos, data.index.devices
    purifiers = []
    for fan in sorted(manager.purifiers().values(), key=lambda f: f.title.lower()):
        sensors = {s.type: s.entity_id for s in fan.sensors}
        device = devices.get(fan.device_id)
        room = manager.room_of(fan.entity_id)
        purifiers.append(
            {
                "entity_id": fan.entity_id,
                "name": fan.name,
                "title": fan.title,
                "model": fan.model,
                "photo_url": photos.url(fan.model),
                "area_id": fan.area_id,
                "pm25": sensors.get("pm25"),
                "aqi": sensors.get("aqi"),
                "cadr": fan.cadr,
                "filter": device.filter if device else None,
                # its Auto preference (Default, Quiet, Room Size…), for the card's row
                "auto_mode": device.controls.get("select.auto_mode") if device else None,
                "options": dict(device.options) if device else {},
                "room_id": room.id if room else None,
                "group_id": room.id if room else None,
            }
        )
    thermostats = manager.thermostats()

    def climate_of(device_id: str | None) -> str | None:
        unit = thermostats.get(device_id or "")
        return unit.controls.get("climate.climate") if unit else None

    rooms = [
        {
            "id": room_id,
            "name": manager.room_name(config),
            "area_id": config.area_id,
            # where the room's AQI comes from: "calculated" or "index"
            "aqi_from": config.aqi_from,
            "purifiers": list(config.purifiers),
            "humidifiers": list(config.humidifiers),
            "entities": room_entities(manager.hass, room_id),
            # the main thermostat's climate entity, and the A/C units the card controls
            "thermostat": climate_of(config.thermostat),
            "ac_units": [
                {
                    "entity_id": climate,
                    "name": thermostats[device_id].title,
                    "target_step": thermostats[device_id].target_step,
                }
                for device_id in config.ac_units
                if (climate := climate_of(device_id))
            ],
        }
        for room_id, config in sorted(
            manager.rooms.items(), key=lambda item: manager.room_name(item[1]).lower()
        )
    ]
    # the group card (until it is a room card): rooms with a purifier, as groups
    groups = [{**room, "members": room["purifiers"]} for room in rooms if room["purifiers"]]
    humidifiers = [
        {
            "entity_id": device.humidifier,
            "name": device.name,
            "title": device.title,
            "model": device.model,
            "photo_url": photos.url(device.model),
            "area_id": device.area_id,
            "fan": device.controls.get("fan.humidifier") or device.controls.get("fan.fan"),
            **{key: device.controls.get(ref) for key, ref in HUMIDIFIER_CARD_KEYS.items()},
        }
        for device in sorted(devices.values(), key=lambda d: d.title.lower())
        if device.kind == KIND_HUMIDIFIER and device.humidifier
    ]
    return {"purifiers": purifiers, "rooms": rooms, "groups": groups, "humidifiers": humidifiers}


@websocket_api.websocket_command({probatio.Required("type"): "room_climate/cards"})
@callback
def ws_cards(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The purifiers, rooms and humidifiers for the dashboard cards (any user)."""
    if (data := entry_data(hass)) is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Room Climate is not set up")
        return
    connection.send_result(msg["id"], cards_snapshot(data))


def _level_schema() -> Any:
    return probatio.All(int, probatio.Range(min=1, max=MAX_LEVEL))


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/cards/set_room",
        probatio.Required("room_id"): str,
        probatio.Optional("enabled"): bool,
        probatio.Optional("aq_mode"): probatio.In((*AQ_MODES, LEGACY_AUTO)),
        probatio.Optional("aq_profile"): probatio.In(AQ_PROFILES),
        probatio.Optional("manual_level"): _level_schema(),
        probatio.Optional("hum_enabled"): bool,
        probatio.Optional("hum_mode"): probatio.In(HUM_MODES),
        probatio.Optional("hum_manual_level"): _level_schema(),
        probatio.Optional("hum_target"): probatio.All(
            int, probatio.Range(min=HUM_TARGET[0], max=HUM_TARGET[1])
        ),
    }
)
@websocket_api.async_response
async def ws_cards_set_room(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """A room card's control row: what the room's fan and humidifier can set, and more.

    Any user, as the room's fan and humidifier: on or off, the mode, Manual's
    level, Auto's profile and the target. Auto goes back to the room's profile.
    """
    if (manager := _manager_or_error(hass, connection, msg)) is None:
        return
    room_id = msg["room_id"]
    changes = {k: v for k, v in msg.items() if k not in ("id", "type", "room_id")}
    if changes.get("aq_mode") == LEGACY_AUTO and (config := manager.rooms.get(room_id)):
        changes["aq_mode"] = config.as_dict()["aq_profile"]
    try:
        await manager.async_change(room_id, **changes)
    except RoomError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"])


@callback
def schedule_snapshot(manager: RoomManager, room_id: str) -> dict[str, Any]:
    """A room's schedule as saved, and what it does now."""
    return {
        "room_id": room_id,
        "schedule": manager.schedules.get(room_id).as_dict(),
        "status": manager.schedules.status(room_id),
    }


def _room_or_error(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> RoomManager | None:
    if (manager := _manager_or_error(hass, connection, msg)) is None:
        return None
    if msg["room_id"] not in manager.rooms:
        connection.send_error(msg["id"], "not_found", "Unknown room")
        return None
    return manager


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{DOMAIN}/schedule/get",
        probatio.Required("room_id"): str,
    }
)
@callback
def ws_schedule_get(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """A room's schedule (the default three slots, off, until one is saved)."""
    if (manager := _room_or_error(hass, connection, msg)) is not None:
        connection.send_result(msg["id"], schedule_snapshot(manager, msg["room_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{DOMAIN}/schedule/set",
        probatio.Required("room_id"): str,
        probatio.Required("schedule"): dict,
    }
)
@websocket_api.async_response
async def ws_schedule_set(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Save a room's schedule; answers with it as saved."""
    if (manager := _room_or_error(hass, connection, msg)) is None:
        return
    try:
        await manager.schedules.async_set(msg["room_id"], msg["schedule"])
    except RoomError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], schedule_snapshot(manager, msg["room_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{DOMAIN}/schedule/copy_day",
        probatio.Required("room_id"): str,
        probatio.Required("from"): probatio.In(DAYS),
        probatio.Required("to"): [probatio.In(DAYS)],
    }
)
@websocket_api.async_response
async def ws_schedule_copy_day(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Copy one day's slots to other days (a full copy each); answers with the schedule."""
    if (manager := _room_or_error(hass, connection, msg)) is None:
        return
    try:
        await manager.schedules.async_copy_day(msg["room_id"], msg["from"], msg["to"])
    except RoomError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], schedule_snapshot(manager, msg["room_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{DOMAIN}/schedule/enable",
        probatio.Required("room_id"): str,
        probatio.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def ws_schedule_enable(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Turn a room's schedule on (its current slot applies at once) or off."""
    if (manager := _room_or_error(hass, connection, msg)) is None:
        return
    try:
        await manager.schedules.async_set_enabled(msg["room_id"], msg["enabled"])
    except RoomError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], schedule_snapshot(manager, msg["room_id"]))
