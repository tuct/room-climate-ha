"""Rooms take mapped purifiers: one a profile found (VeSync) and one mapped by hand."""

from __future__ import annotations

from typing import Any

from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er

from .test_profile_vesync import CORE300S, vesync_device
from .test_rooms import UNIT, _call, _fake_fans, _settle, _setup

# VeSync's presets: its own words, lower case; 3 speeds and Turbo
VESYNC_FAN = {
    "preset_modes": ["auto", "sleep", "turbo"],
    "preset_mode": "auto",
    "percentage": None,
    "percentage_step": 100 / 3,
}
# another brand's fan without presets, 5 speeds
OTHER_FAN = {"percentage": 0, "percentage_step": 20}


def _hand_mapped(hass: HomeAssistant, area_id: str) -> tuple[str, dict[str, str]]:
    """A purifier of an integration no profile knows: its device and entities by key."""
    entry = MockConfigEntry(domain="acme_air")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={("acme_air", "a1")}, name="Study tower"
    )
    dr.async_get(hass).async_update_device(device.id, area_id=area_id)
    ids = {}
    for key, domain in (("fan", "fan"), ("pm25", "sensor")):
        entity = er.async_get(hass).async_get_or_create(
            domain, "acme_air", f"a1-{key}", device_id=device.id, config_entry=entry
        )
        ids[key] = entity.entity_id
    hass.states.async_set(ids["fan"], "off", OTHER_FAN)
    hass.states.async_set(ids["pm25"], "5", UNIT)
    return device.id, ids


async def _study(hass: HomeAssistant, client: Any) -> tuple[str, dict[str, str], dict[str, str]]:
    """The study: a VeSync Core 300S and a purifier mapped by hand, both in its area."""
    area = ar.async_get(hass).async_create("Study")
    vesync_id, vesync = vesync_device(hass, "Study purifier", "Core300S", CORE300S)
    dr.async_get(hass).async_update_device(vesync_id, area_id=area.id)
    hass.states.async_set(vesync["fan"], "on", VESYNC_FAN)
    hand_id, hand = _hand_mapped(hass, area.id)
    await _settle(hass)
    msg = await _call(
        client,
        {
            "type": "room_climate/device_store/save",
            "device_id": hand_id,
            "record": {
                "kind": "purifier",
                "roles": {"fan.fan": hand["fan"], "sensor.pm25": hand["pm25"]},
            },
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    return area.id, vesync, hand


async def test_mapped_purifiers_are_suggested_and_run_by_a_room(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    calls = await _fake_fans(hass)
    entry = await _setup(hass)
    client = await hass_ws_client(hass)
    area_id, vesync, hand = await _study(hass, client)
    fans = [vesync["fan"], hand["fan"]]
    assert set(entry.runtime_data.rooms.purifiers()) == set(fans)

    msg = await _call(client, {"type": "room_climate/rooms/suggest", "area_id": area_id})
    assert sorted(msg["result"]["purifiers"]) == sorted(fans)

    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {"area_id": area_id, "purifiers": fans, "aq_mode": "fast"},
        },
    )
    assert msg["success"], msg
    room = msg["result"]
    # their PM2.5 sensors came along
    assert {s["entity_id"] for s in room["sensors"] if s["type"] == "pm25"} == {
        vesync["sensor-pm25"],
        hand["pm25"],
    }
    # the speeds a room counts: VeSync's turbo is its 4th, Sleep found in lower case
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    purifiers = {p["entity_id"]: p for p in msg["result"]["purifiers"]}
    assert purifiers[vesync["fan"]]["speeds"] == 4
    assert purifiers[vesync["fan"]]["sleep"] is True
    assert purifiers[hand["fan"]]["speeds"] == 5
    assert purifiers[hand["fan"]]["sleep"] is False
    await _settle(hass)
    calls.clear()

    # hazardous air in Fast: VeSync's top speed is its own "turbo", the other brand's 100 %
    hass.states.async_set(hand["pm25"], "783", UNIT)
    await _settle(hass)
    assert sorted(calls) == sorted(
        [
            ("turn_on", vesync["fan"], {"preset_mode": "turbo"}),
            ("turn_on", hand["fan"], {"percentage": 100}),
        ]
    )
    # what the room set, so nobody is paused
    msg = await _call(client, {"type": "room_climate/rooms/list"})
    members = msg["result"]["rooms"][0]["state"]["members"]
    assert all(m["in_control"] for m in members)
    assert {m["entity_id"]: m["speed"] for m in members} == {vesync["fan"]: 4, hand["fan"]: 5}


async def test_sleep_in_the_fans_own_word(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    calls = await _fake_fans(hass)
    await _setup(hass)
    client = await hass_ws_client(hass)
    area_id, vesync, _hand = await _study(hass, client)
    msg = await _call(
        client,
        {
            "type": "room_climate/rooms/save",
            "room": {
                "area_id": area_id,
                "purifiers": [vesync["fan"]],
                "member_speeds": {vesync["fan"]: {"lowest": "sleep"}},
            },
        },
    )
    assert msg["success"], msg
    await _settle(hass)
    # very good air, level 1: VeSync's "sleep"
    assert calls == [("turn_on", vesync["fan"], {"preset_mode": "sleep"})]
    calls.clear()
    hass.states.async_set(vesync["sensor-pm25"], "6", UNIT)
    await _settle(hass)
    assert calls == []  # in sleep already, in lower case
