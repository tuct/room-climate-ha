"""WebSocket commands of the sidebar panel (admins only).

* room_climate/devices: every purifier and humidifier with its roles, its
  filter, humidifier and update entities, its photo and its custom sections;
  sent again whenever that changes. The device pages read their entities from it too.
* room_climate/device_store/list | get | save | delete: what the user adds to
  a device (custom sections), by Home Assistant device id.
* room_climate/mapping/contract | devices | suggest: for mapping by hand, the
  roles that can be mapped, the devices that can be, and what a device's
  entities suggest (suggest.py); room_climate/mapping/profile: a mapped
  device as a ProfileSpec, to start a profile from.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN, SIGNAL_INDEX, SOURCE_LEVOIT_ESPHOME, SOURCE_MAPPED
from .contract import KINDS
from .device_store import ERR_DEVICE, ERR_MAPPED, StoreError
from .suggest import contract, mappable_devices, profile_snippet, suggest

if TYPE_CHECKING:
    from . import RoomClimateData

ERR_NOT_LOADED = "not_loaded"


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands (once per Home Assistant run)."""
    websocket_api.async_register_command(hass, ws_devices)
    websocket_api.async_register_command(hass, ws_store_list)
    websocket_api.async_register_command(hass, ws_store_get)
    websocket_api.async_register_command(hass, ws_store_save)
    websocket_api.async_register_command(hass, ws_store_delete)
    websocket_api.async_register_command(hass, ws_mapping_contract)
    websocket_api.async_register_command(hass, ws_mapping_devices)
    websocket_api.async_register_command(hass, ws_mapping_suggest)
    websocket_api.async_register_command(hass, ws_mapping_profile)


def entry_data(hass: HomeAssistant) -> RoomClimateData | None:
    """The entry's runtime data; also while it is being set up (it announces itself then)."""
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state in (ConfigEntryState.LOADED, ConfigEntryState.SETUP_IN_PROGRESS):
            return getattr(entry, "runtime_data", None)
    return None


@callback
def snapshot(data: RoomClimateData) -> dict[str, Any]:
    """What the panel shows of the devices."""
    devices = sorted(data.index.devices.values(), key=lambda d: d.title.lower())
    return {
        "devices": [
            {
                **d.as_dict(),
                "photo_url": data.photos.url(d.model),
                "sections": data.store.get(d.id).as_dict()["sections"],
            }
            for d in devices
        ]
    }


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "room_climate/devices"})
@callback
def ws_devices(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send the devices now and whenever they or their photos change, across a reload."""
    msg_id = msg["id"]
    unsubs: list[CALLBACK_TYPE] = []

    @callback
    def send() -> None:
        if (data := entry_data(hass)) is not None:
            connection.send_message(websocket_api.event_message(msg_id, snapshot(data)))

    @callback
    def detach() -> None:
        while unsubs:
            unsubs.pop()()

    @callback
    def attach() -> None:
        detach()
        if (data := entry_data(hass)) is not None:
            unsubs.append(data.index.async_add_listener(send))
            unsubs.append(data.photos.async_add_listener(send))
            unsubs.append(data.store.async_add_listener(send))
        send()

    if entry_data(hass) is None:
        connection.send_error(msg_id, ERR_NOT_LOADED, "Room Climate is not set up")
        return

    unsub_signal = async_dispatcher_connect(hass, SIGNAL_INDEX, attach)

    @callback
    def unsubscribe() -> None:
        unsub_signal()
        detach()

    connection.subscriptions[msg_id] = unsubscribe
    connection.send_result(msg_id)
    attach()


def _data_or_error(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> RoomClimateData | None:
    if (data := entry_data(hass)) is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Room Climate is not set up")
    return data


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "room_climate/device_store/list"})
@callback
def ws_store_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Every stored record, by device id."""
    if (data := _data_or_error(hass, connection, msg)) is not None:
        records = {k: v.as_dict() for k, v in data.store.records.items()}
        connection.send_result(msg["id"], {"devices": records})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/device_store/get",
        probatio.Required("device_id"): str,
    }
)
@callback
def ws_store_get(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """One device's record; empty if it has none."""
    if (data := _data_or_error(hass, connection, msg)) is not None:
        connection.send_result(msg["id"], data.store.get(msg["device_id"]).as_dict())


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/device_store/save",
        probatio.Required("device_id"): str,
        probatio.Required("record"): dict,
    }
)
@websocket_api.async_response
async def ws_store_save(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Store a device's record; answers with it as stored (sections with their ids).

    What a record may hold depends on who maps the device:
    * our ESPHome profile: sections only (its roles come from its config);
    * another profile: corrections (roles and options) and `ignored`, no kind;
    * no profile: anything, a kind making it a mapped device.
    The device list follows at once.
    """
    if (data := _data_or_error(hass, connection, msg)) is None:
        return
    device = data.index.devices.get(msg["device_id"])
    record = msg["record"]
    source = device.source if device is not None else SOURCE_MAPPED
    refused = (
        source == SOURCE_LEVOIT_ESPHOME
        and any(record.get(k) for k in ("kind", "roles", "options", "ignored"))
    ) or (source not in (SOURCE_LEVOIT_ESPHOME, SOURCE_MAPPED) and record.get("kind"))
    if refused:
        connection.send_error(
            msg["id"], ERR_MAPPED, f"{device.title} is mapped by the {device.source} profile"
        )
        return
    try:
        record = await data.store.async_save(msg["device_id"], msg["record"])
    except StoreError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    await data.index.async_refresh()
    connection.send_result(msg["id"], record.as_dict())


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/device_store/delete",
        probatio.Required("device_id"): str,
    }
)
@websocket_api.async_response
async def ws_store_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Forget a device's record."""
    if (data := _data_or_error(hass, connection, msg)) is not None:
        await data.store.async_delete(msg["device_id"])
        connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "room_climate/mapping/contract"})
@callback
def ws_mapping_contract(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The roles, required sets, features and options that can be mapped."""
    connection.send_result(msg["id"], contract())


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "room_climate/mapping/devices"})
@callback
def ws_mapping_devices(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """The devices that can be mapped by hand, those mapped already first."""
    if (data := _data_or_error(hass, connection, msg)) is not None:
        connection.send_result(
            msg["id"], {"devices": mappable_devices(hass, data.index, data.store)}
        )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/mapping/suggest",
        probatio.Required("device_id"): str,
        probatio.Optional("kind"): probatio.In(KINDS),
    }
)
@callback
def ws_mapping_suggest(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """What a device's entities suggest for each role of the kind (guessed when not given)."""
    if dr.async_get(hass).async_get(msg["device_id"]) is None:
        connection.send_error(msg["id"], ERR_DEVICE, "No such device")
        return
    connection.send_result(msg["id"], suggest(hass, msg["device_id"], msg.get("kind")))


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): "room_climate/mapping/profile",
        probatio.Required("device_id"): str,
    }
)
@callback
def ws_mapping_profile(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """A mapped device's roles as a ProfileSpec (Python), for a profile of its integration."""
    if (data := _data_or_error(hass, connection, msg)) is None:
        return
    device = data.index.devices.get(msg["device_id"])
    if device is None or device.source == SOURCE_LEVOIT_ESPHOME:
        connection.send_error(msg["id"], ERR_DEVICE, "Not a mapped device")
        return
    text = profile_snippet(
        hass, device.id, device.kind, dict(device.controls), dict(device.options)
    )
    connection.send_result(msg["id"], {"profile": text})
