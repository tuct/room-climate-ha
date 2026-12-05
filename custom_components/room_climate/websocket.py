"""WebSocket commands of the sidebar panel (admins only).

* room_climate/devices: every purifier and humidifier with its roles; sent
  again whenever that changes
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN

if TYPE_CHECKING:
    from .devices import DeviceIndex

ERR_NOT_LOADED = "not_loaded"

# the entry was set up again: subscriptions follow the new device index
SIGNAL_INDEX = f"{DOMAIN}_index"


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands (once per Home Assistant run)."""
    websocket_api.async_register_command(hass, ws_devices)


def _index(hass: HomeAssistant) -> DeviceIndex | None:
    """The entry's device index; also while it is being set up (it announces itself then)."""
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state in (ConfigEntryState.LOADED, ConfigEntryState.SETUP_IN_PROGRESS):
            return getattr(entry, "runtime_data", None)
    return None


@callback
def snapshot(index: DeviceIndex) -> dict[str, Any]:
    """What the panel shows of the devices."""
    devices = sorted(index.devices.values(), key=lambda d: d.title.lower())
    return {"devices": [d.as_dict() for d in devices]}


@websocket_api.require_admin
@websocket_api.websocket_command({probatio.Required("type"): "room_climate/devices"})
@callback
def ws_devices(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send the devices now and whenever they change, across a reload of the entry."""
    msg_id = msg["id"]
    unsub_index: CALLBACK_TYPE | None = None

    @callback
    def send() -> None:
        if (index := _index(hass)) is not None:
            connection.send_message(websocket_api.event_message(msg_id, snapshot(index)))

    @callback
    def attach() -> None:
        nonlocal unsub_index
        if unsub_index is not None:
            unsub_index()
            unsub_index = None
        if (index := _index(hass)) is not None:
            unsub_index = index.async_add_listener(send)
        send()

    if _index(hass) is None:
        connection.send_error(msg_id, ERR_NOT_LOADED, "Room Climate is not set up")
        return

    unsub_signal = async_dispatcher_connect(hass, SIGNAL_INDEX, attach)

    @callback
    def unsubscribe() -> None:
        unsub_signal()
        if unsub_index is not None:
            unsub_index()

    connection.subscriptions[msg_id] = unsubscribe
    connection.send_result(msg_id)
    attach()
