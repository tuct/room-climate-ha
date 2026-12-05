"""WebSocket commands of the sidebar panel (admins only).

* room_climate/devices: every purifier and humidifier with its roles, its
  filter, humidifier and update entities and its photo; sent again whenever
  that changes. The device pages read their entities from it too.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN, SIGNAL_INDEX

if TYPE_CHECKING:
    from . import RoomClimateData

ERR_NOT_LOADED = "not_loaded"


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands (once per Home Assistant run)."""
    websocket_api.async_register_command(hass, ws_devices)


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
    return {"devices": [{**d.as_dict(), "photo_url": data.photos.url(d.model)} for d in devices]}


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
