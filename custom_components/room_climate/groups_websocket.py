"""WebSocket commands for purifier groups (admins only).

* room_climate/groups/subscribe: groups with their live state, and the
  purifiers that can be in one; sent again whenever that changes
* room_climate/groups/list: the same, once
* room_climate/groups/save: create (no id) or change a group
* room_climate/groups/delete: delete a group (its purifiers stay as they are)
* room_climate/groups/preview: the editor's "Right now" for an unsaved config
* room_climate/groups/apply: run a group's saved settings now (the editor's
  apply button): the sensors' level at once, purifiers changed by hand too
* room_climate/groups/dismiss: hide the group suggestion for an area

And for the dashboard cards, any user (read only):

* room_climate/cards: every purifier, group and humidifier with the entities a
  card shows

Moved from Levoit ESPHome's levoit_esphome/groups/* and levoit_esphome/cards,
with the same messages.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN, KIND_HUMIDIFIER, SIGNAL_INDEX
from .groups import has_sleep, speeds_of
from .groups_logic import GroupError
from .websocket import entry_data

if TYPE_CHECKING:
    from . import RoomClimateData
    from .groups import GroupManager

ERR_NOT_LOADED = "not_loaded"


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands (once per Home Assistant run)."""
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_list)
    websocket_api.async_register_command(hass, ws_save)
    websocket_api.async_register_command(hass, ws_delete)
    websocket_api.async_register_command(hass, ws_preview)
    websocket_api.async_register_command(hass, ws_apply)
    websocket_api.async_register_command(hass, ws_dismiss)
    websocket_api.async_register_command(hass, ws_cards)


def _manager(hass: HomeAssistant) -> GroupManager | None:
    """The entry's groups; also while it is being set up (it announces itself then)."""
    data = entry_data(hass)
    return data.groups if data is not None else None


def _manager_or_error(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> GroupManager | None:
    if (manager := _manager(hass)) is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Room Climate is not set up")
    return manager


# a group's entities: unique id key -> domain
GROUP_ENTITIES = {
    "fan": "fan",
    "control": "switch",
    "active": "binary_sensor",
    "level": "sensor",
    "air_quality": "sensor",
    "pm1": "sensor",
    "pm25": "sensor",
    "pm10": "sensor",
    "aqi": "sensor",
    "cadr": "sensor",
}


@callback
def group_entities(hass: HomeAssistant, group_id: str) -> dict[str, str]:
    """A group's entity ids by key (the panel's history and links)."""
    ent_reg = er.async_get(hass)
    found = {
        key: ent_reg.async_get_entity_id(domain, DOMAIN, f"group_{group_id}_{key}")
        for key, domain in GROUP_ENTITIES.items()
    }
    return {key: entity_id for key, entity_id in found.items() if entity_id}


@callback
def groups_snapshot(manager: GroupManager) -> dict[str, Any]:
    """Groups with their state, and every purifier that can be in a group."""
    hass = manager.hass
    data = entry_data(hass)
    return {
        "groups": [
            {
                **config.as_dict(),
                "state": manager.state(group_id),
                "entities": group_entities(hass, group_id),
            }
            for group_id, config in sorted(
                manager.groups.items(), key=lambda item: item[1].name.lower()
            )
        ],
        "purifiers": [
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
                "sensors": [{"entity_id": s.entity_id, "type": s.type} for s in fan.sensors],
                "cadr": fan.cadr,
                "group_id": group.id if (group := manager.group_of(fan.entity_id)) else None,
            }
            for fan in sorted(manager.purifiers().values(), key=lambda f: f.title.lower())
        ],
        "dismissed_areas": list(manager.dismissed_areas),
    }


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "room_climate/groups/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send the groups now and whenever they or their state change.

    Follows the group manager across a reload of the entry.
    """
    msg_id = msg["id"]
    unsub_manager: CALLBACK_TYPE | None = None

    @callback
    def send() -> None:
        if (manager := _manager(hass)) is not None:
            connection.send_message(websocket_api.event_message(msg_id, groups_snapshot(manager)))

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


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "room_climate/groups/list"})
@callback
def ws_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The groups and purifiers, once."""
    if (manager := _manager_or_error(hass, connection, msg)) is not None:
        connection.send_result(msg["id"], groups_snapshot(manager))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/groups/save",
        probatio.Required("group"): dict,
    }
)
@websocket_api.async_response
async def ws_save(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Create or change a group; answers with it as saved (sensors picked)."""
    if (manager := _manager_or_error(hass, connection, msg)) is None:
        return
    try:
        config = await manager.async_save_group(msg["group"])
    except GroupError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], {**config.as_dict(), "state": manager.state(config.id)})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/groups/delete",
        probatio.Required("group_id"): str,
    }
)
@websocket_api.async_response
async def ws_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Delete a group; its purifiers stay as they are."""
    if (manager := _manager_or_error(hass, connection, msg)) is None:
        return
    try:
        await manager.async_delete_group(msg["group_id"])
    except GroupError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/groups/preview",
        probatio.Required("group"): dict,
    }
)
@callback
def ws_preview(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The level, reason and member speeds an unsaved config would run at now."""
    if (manager := _manager_or_error(hass, connection, msg)) is None:
        return
    try:
        result = manager.preview(msg["group"])
    except GroupError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/groups/apply",
        probatio.Required("group_id"): str,
    }
)
@websocket_api.async_response
async def ws_apply(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Run a group's saved settings now; answers with its state after."""
    if (manager := _manager_or_error(hass, connection, msg)) is None:
        return
    try:
        await manager.async_apply_now(msg["group_id"])
    except GroupError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    connection.send_result(msg["id"], manager.state(msg["group_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/groups/dismiss",
        probatio.Required("area_id"): str,
    }
)
@websocket_api.async_response
async def ws_dismiss(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Hide the "Suggested from your rooms" card of an area."""
    if (manager := _manager_or_error(hass, connection, msg)) is None:
        return
    await manager.async_dismiss_area(msg["area_id"])
    connection.send_result(msg["id"])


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
def cards_snapshot(data: RoomClimateData) -> dict[str, Any]:
    """What the dashboard cards show: purifiers, groups and humidifiers with their entity ids.

    Names and entity ids only: no configs, sensors' values come from the states.
    """
    manager, photos, devices = data.groups, data.photos, data.index.devices
    purifiers = []
    for fan in sorted(manager.purifiers().values(), key=lambda f: f.title.lower()):
        sensors = {s.type: s.entity_id for s in fan.sensors}
        device = devices.get(fan.device_id)
        group = manager.group_of(fan.entity_id)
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
                "group_id": group.id if group else None,
            }
        )
    groups = [
        {
            "id": group_id,
            "name": config.name,
            "area_id": config.area_id,
            "members": list(config.members),
            "entities": group_entities(manager.hass, group_id),
        }
        for group_id, config in sorted(manager.groups.items(), key=lambda i: i[1].name.lower())
    ]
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
    return {"purifiers": purifiers, "groups": groups, "humidifiers": humidifiers}


@websocket_api.websocket_command({probatio.Required("type"): "room_climate/cards"})
@callback
def ws_cards(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The purifiers, groups and humidifiers for the dashboard cards (any user)."""
    if (data := entry_data(hass)) is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Room Climate is not set up")
        return
    connection.send_result(msg["id"], cards_snapshot(data))
