"""The profile engine: a profile as data maps another integration's devices by itself."""

from __future__ import annotations

from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate import profiles as profiles_module
from custom_components.room_climate.const import DOMAIN
from custom_components.room_climate.profiles.rules import Match, ModelSpec, ProfileSpec
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .conftest import MAC, OTHER_MAC, add_entities, add_esphome_device

ACME = ProfileSpec(
    source="acme",
    version=1,
    integration="acme",
    manufacturer="Acme",
    models={
        "AP-1": ModelSpec("purifier", model="CORE300S", options=frozenset({"timer_needs_power"})),
        "AH-2": ModelSpec("humidifier"),
    },
    roles={
        "fan.fan": (Match("fan"),),
        "sensor.pm25": (Match("sensor", device_class="pm25"),),
        "sensor.filter_life_left": (Match("sensor", suffix="-filter_life"),),
        "switch.display": (Match("switch", translation_key="display"),),
        "sensor.humidity": (Match("sensor", device_class="humidity"),),
    },
    humidifier_roles={"humidifier.humidifier": (Match("humidifier"),)},
)


@pytest.fixture(autouse=True)
def acme_profile(monkeypatch: pytest.MonkeyPatch) -> None:
    """The ACME profile is shipped."""
    monkeypatch.setattr(profiles_module, "RULE_PROFILES", (ACME,))


def acme_device(
    hass: HomeAssistant,
    name: str = "Den purifier",
    *,
    model: str = "AP-1",
    manufacturer: str = "ACME Corp",
    mac: str | None = None,
    state: str = "on",
) -> tuple[str, dict[str, str]]:
    """An ACME device: its id and entities by key."""
    entry = MockConfigEntry(domain="acme")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={("acme", name)},
        connections={(dr.CONNECTION_NETWORK_MAC, mac)} if mac else set(),
        name=name,
        manufacturer=manufacturer,
        model=model,
    )
    ids: dict[str, str] = {}
    for key, domain, extra in (
        ("fan", "fan", {}),
        ("humidifier", "humidifier", {}),
        ("pm25", "sensor", {"original_device_class": "pm25"}),
        ("pm25_out", "sensor", {"original_device_class": "pm25"}),
        ("humidity", "sensor", {"original_device_class": "humidity"}),
        ("filter_life", "sensor", {}),
        ("display", "switch", {"translation_key": "display"}),
        ("beep", "switch", {"translation_key": "beep"}),
    ):
        entity = er.async_get(hass).async_get_or_create(
            domain, "acme", f"{name}-{key}", device_id=device.id, config_entry=entry, **extra
        )
        hass.states.async_set(entity.entity_id, state if key in ("fan", "humidifier") else "5")
        if state == "unavailable":
            hass.states.async_set(entity.entity_id, "unavailable")
        ids[key] = entity.entity_id
    return device.id, ids


async def _setup(hass: HomeAssistant, **options: Any) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, title="Room Climate", options=options)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    return entry


async def _save(client: Any, device_id: str, record: dict[str, Any]) -> dict[str, Any]:
    await client.send_json_auto_id(
        {"type": "room_climate/device_store/save", "device_id": device_id, "record": record}
    )
    while "event" in (msg := await client.receive_json()):
        pass
    return msg


async def test_a_device_the_profile_knows_is_mapped(hass: HomeAssistant) -> None:
    device_id, ids = acme_device(hass)
    acme_device(hass, "Other brand", manufacturer="Globex")
    acme_device(hass, "Unknown model", model="AP-9")
    entry = await _setup(hass)
    devices = entry.runtime_data.index.devices
    assert list(devices) == [device_id]
    den = devices[device_id]
    assert den.source == "acme"
    assert den.kind == "purifier"
    assert den.model == "CORE300S"  # its photo and name
    assert den.name == "den-purifier"
    assert den.online
    assert den.controls == {
        "fan.fan": ids["fan"],
        "sensor.pm25": ids["pm25"],  # the first of two
        "sensor.filter_life_left": ids["filter_life"],
        "switch.display": ids["display"],
    }  # no sensor.humidity: a humidifier's role
    assert den.filter == ids["filter_life"]
    assert den.options == {"top_speed_turbo": False, "timer_needs_power": True}
    # and the rooms take its fan
    assert ids["fan"] in entry.runtime_data.rooms.purifiers()


async def test_a_humidifier_and_a_device_without_its_required_roles(
    hass: HomeAssistant,
) -> None:
    hum_id, ids = acme_device(hass, "Den mist", model="AH-2")
    bare_id, bare = acme_device(hass, "Bare", model="AP-1")
    er.async_get(hass).async_remove(bare["fan"])  # no fan: not a purifier
    entry = await _setup(hass)
    devices = entry.runtime_data.index.devices
    assert bare_id not in devices
    mist = devices[hum_id]
    assert mist.kind == "humidifier"
    assert mist.humidifier == ids["humidifier"]
    assert "fan.fan" in mist.controls  # a humidifier's fan.fan is a role too


async def test_corrections_ignoring_and_no_kind(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    device_id, ids = acme_device(hass)
    entry = await _setup(hass)
    client = await hass_ws_client(hass)
    index = entry.runtime_data.index

    # the user picks the other PM2.5 sensor and Turbo: on top of the profile
    msg = await _save(
        client,
        device_id,
        {"roles": {"sensor.pm25": ids["pm25_out"]}, "options": {"top_speed_turbo": True}},
    )
    assert msg["success"], msg
    den = index.devices[device_id]
    assert den.controls["sensor.pm25"] == ids["pm25_out"]
    assert den.controls["fan.fan"] == ids["fan"]
    assert den.options == {"top_speed_turbo": True, "timer_needs_power": True}

    # a kind: the profile maps it already
    msg = await _save(client, device_id, {"kind": "purifier", "roles": {"fan.fan": ids["fan"]}})
    assert msg["error"]["code"] == "mapped"

    # don't map this one, then again
    assert (await _save(client, device_id, {"ignored": True}))["success"]
    assert device_id not in index.devices
    assert (await _save(client, device_id, {"ignored": False}))["success"]
    assert device_id in index.devices


async def test_a_profile_turned_off(hass: HomeAssistant) -> None:
    acme_device(hass)
    entry = await _setup(hass, disabled_profiles=["acme"])
    assert entry.runtime_data.index.devices == {}


async def test_a_flashed_units_old_record(hass: HomeAssistant) -> None:
    # the unit on our firmware now: an ESPHome Core 300S
    add_esphome_device(hass, "den", MAC, "Den", "1.9.0 esphome", model="CORE300S")
    add_entities(hass, MAC, {"fan.fan": "Fan"})
    # its old record, unavailable for good, with the same MAC: not mapped
    same_id, _ = acme_device(hass, "Den purifier", mac=MAC, state="unavailable")
    # another old record without a MAC: mapped, asking
    other_id, _ = acme_device(hass, "Hall purifier", state="unavailable")
    # one of another MAC that is online: just mapped
    live_id, _ = acme_device(hass, "Study purifier", mac=OTHER_MAC)
    entry = await _setup(hass)
    devices = entry.runtime_data.index.devices
    ours = next(d for d in devices.values() if d.source == "levoit_esphome")
    assert same_id not in devices
    assert devices[other_id].superseded_by == ours.id
    assert devices[live_id].superseded_by is None


async def test_a_hand_mapping_does_not_take_a_profiles_device(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    device_id, ids = acme_device(hass)
    hass_storage["room_climate.device_store"] = {
        "version": 1,
        "key": "room_climate.device_store",
        "data": {"devices": {device_id: {"kind": "purifier", "roles": {"fan.fan": ids["fan"]}}}},
    }
    entry = await _setup(hass)
    assert entry.runtime_data.index.devices[device_id].source == "acme"
