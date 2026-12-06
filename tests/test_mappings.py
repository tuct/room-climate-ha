"""The Mappings tab's commands: the shipped profiles with their devices, on and off."""

from __future__ import annotations

from typing import Any

from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant

from .test_profile_vesync import CORE300S, _setup, vesync_device


async def _call(client: Any, **msg: Any) -> dict[str, Any]:
    await client.send_json_auto_id(msg)
    return await client.receive_json()


async def test_the_profiles_on_and_off(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Each profile with its devices; turning one off reloads the entry without them."""
    device_id, _ = vesync_device(hass, "Bedroom", "Core300S", CORE300S)
    entry = await _setup(hass)
    client = await hass_ws_client(hass)

    msg = await _call(client, type="room_climate/profiles")
    assert msg["success"], msg
    profiles = {p["source"]: p for p in msg["result"]["profiles"]}
    assert list(profiles) == ["levoit_esphome", "levoit_vesync", "xiaomi", "bosch_shc", "climate"]
    assert profiles["levoit_vesync"] == {
        "source": "levoit_vesync",
        "integration": "vesync",
        "enabled": True,
        "can_disable": True,
        "devices": 1,
    }
    assert profiles["levoit_esphome"]["can_disable"] is False
    assert profiles["climate"]["integration"] is None

    msg = await _call(
        client, type="room_climate/profiles/set", source="levoit_vesync", enabled=False
    )
    assert msg["result"] == {"disabled": ["levoit_vesync"]}
    await hass.async_block_till_done(wait_background_tasks=True)
    assert entry.options == {"disabled_profiles": ["levoit_vesync"]}
    assert entry.state is ConfigEntryState.LOADED
    assert device_id not in entry.runtime_data.index.devices
    msg = await _call(client, type="room_climate/profiles")
    vesync = next(p for p in msg["result"]["profiles"] if p["source"] == "levoit_vesync")
    assert (vesync["enabled"], vesync["devices"]) == (False, 0)

    # Levoit ESPHome's is not one to turn off
    msg = await _call(
        client, type="room_climate/profiles/set", source="levoit_esphome", enabled=False
    )
    assert msg["error"]["code"] == "invalid"

    msg = await _call(
        client, type="room_climate/profiles/set", source="levoit_vesync", enabled=True
    )
    assert msg["result"] == {"disabled": []}
    await hass.async_block_till_done(wait_background_tasks=True)
    assert device_id in entry.runtime_data.index.devices
