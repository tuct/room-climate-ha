"""Humidifier entity: a humidifier's ESPHome fan, target and sensors as one entity."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import (
    async_fire_time_changed,
    async_mock_service,
    mock_restore_cache,
)

from custom_components.room_climate import humidifier
from custom_components.room_climate.const import DOMAIN, RESCAN_DELAY
from homeassistant.components.humidifier import (
    ATTR_ACTION,
    ATTR_AVAILABLE_MODES,
    ATTR_CURRENT_HUMIDITY,
    ATTR_HUMIDITY,
    ATTR_MAX_HUMIDITY,
    ATTR_MIN_HUMIDITY,
    ATTR_MODE,
    HumidifierAction,
)
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, ServiceCall, State
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.util import dt as dt_util

from .conftest import MAC, add_entities, add_esphome_device, setup_room_climate


def _humidifier_id(hass: HomeAssistant, mac: str = MAC) -> str | None:
    return er.async_get(hass).async_get_entity_id("humidifier", DOMAIN, f"{mac}-humidifier")


def _fan(hass: HomeAssistant, entity_id: str, state: str, preset: str, modes: list[str]) -> None:
    hass.states.async_set(entity_id, state, {"preset_mode": preset, "preset_modes": modes})


async def _rescan(hass: HomeAssistant) -> None:
    """Let the index look at the registries again."""
    async_fire_time_changed(hass, dt_util.utcnow() + RESCAN_DELAY)
    await hass.async_block_till_done(wait_background_tasks=True)


async def _oasismist(
    hass: HomeAssistant, *, fan_state: str = "on", humidifying: str = "on"
) -> dict[str, str]:
    """An OasisMist 450S, in Manual."""
    add_esphome_device(
        hass, "bedroom-humidifier", MAC, "Bedroom", "1.9.0 esphome", model="OASISMIST450S"
    )
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.humidifier": "Humidifier",
            "number.target_humidity": "Target Humidity",
            "sensor.humidity": "Humidity",
            "binary_sensor.humidifying": "Humidifying",
            "binary_sensor.target_reached": "Target Reached",
        },
    )
    _fan(hass, ids["fan.humidifier"], fan_state, "Manual", ["Manual", "Auto"])
    hass.states.async_set(ids["number.target_humidity"], "45", {"min": 40, "max": 80})
    hass.states.async_set(ids["sensor.humidity"], "48")
    hass.states.async_set(ids["binary_sensor.humidifying"], humidifying)
    await setup_room_climate(hass)
    return ids


async def test_oasismist_state(hass: HomeAssistant) -> None:
    """Power, target and its range, humidity, modes and activity from the ESPHome entities."""
    ids = await _oasismist(hass)
    entity_id = _humidifier_id(hass)
    assert entity_id is not None

    state = hass.states.get(entity_id)
    assert state is not None
    assert state.state == "on"
    assert state.attributes[ATTR_HUMIDITY] == 45
    assert state.attributes[ATTR_CURRENT_HUMIDITY] == 48
    assert state.attributes[ATTR_MIN_HUMIDITY] == 40
    assert state.attributes[ATTR_MAX_HUMIDITY] == 80
    assert state.attributes[ATTR_MODE] == "Manual"
    assert state.attributes[ATTR_AVAILABLE_MODES] == ["Manual", "Auto"]
    assert state.attributes[ATTR_ACTION] == HumidifierAction.HUMIDIFYING

    # follows the ESPHome entities
    hass.states.async_set(ids["binary_sensor.humidifying"], "off")
    hass.states.async_set(ids["sensor.humidity"], "50")
    await hass.async_block_till_done()
    state = hass.states.get(entity_id)
    assert state.attributes[ATTR_ACTION] == HumidifierAction.IDLE
    assert state.attributes[ATTR_CURRENT_HUMIDITY] == 50

    _fan(hass, ids["fan.humidifier"], "off", "Manual", ["Manual", "Auto"])
    await hass.async_block_till_done()
    state = hass.states.get(entity_id)
    assert state.state == "off"
    assert state.attributes[ATTR_ACTION] == HumidifierAction.OFF

    _fan(hass, ids["fan.humidifier"], "unavailable", "Manual", [])
    await hass.async_block_till_done()
    assert hass.states.get(entity_id).state == "unavailable"


async def test_own_device_linked_by_mac(hass: HomeAssistant) -> None:
    """On Room Climate's own device, named like the humidifier, sharing its MAC."""
    await _oasismist(hass)
    entry = er.async_get(hass).async_get(_humidifier_id(hass))
    assert entry is not None
    assert entry.unique_id == f"{MAC}-humidifier"  # Levoit ESPHome's, for the import
    device = dr.async_get(hass).async_get(entry.device_id)
    assert device is not None
    assert device.identifiers == {(DOMAIN, MAC)}
    assert (dr.CONNECTION_NETWORK_MAC, MAC) in device.connections
    assert device.name == "Bedroom"
    assert device.model == "OASISMIST450S"
    assert entry.entity_id == "humidifier.bedroom"


async def test_oasismist_not_a_group_fan(hass: HomeAssistant) -> None:
    """The humidifier's fan is not fan.fan, which purifier groups use."""
    ids = await _oasismist(hass)
    (entry,) = hass.config_entries.async_entries(DOMAIN)
    (device,) = entry.runtime_data.index.devices.values()
    assert "fan.fan" not in device.controls
    assert device.controls["fan.humidifier"] == ids["fan.humidifier"]


async def test_set_humidity_switches_to_auto(hass: HomeAssistant) -> None:
    """A new target on a running 450S in Manual: Auto first, then the target."""
    ids = await _oasismist(hass)
    entity_id = _humidifier_id(hass)
    calls: list[tuple[str, dict[str, Any]]] = []

    async def set_preset(call: ServiceCall) -> None:
        calls.append(("preset", dict(call.data)))
        _fan(hass, ids["fan.humidifier"], "on", call.data["preset_mode"], ["Manual", "Auto"])

    async def set_value(call: ServiceCall) -> None:
        calls.append(("value", dict(call.data)))

    hass.services.async_register("fan", "set_preset_mode", set_preset)
    hass.services.async_register("number", "set_value", set_value)

    await hass.services.async_call(
        "humidifier", "set_humidity", {"entity_id": entity_id, "humidity": 60}, blocking=True
    )
    assert calls == [
        ("preset", {"entity_id": ids["fan.humidifier"], "preset_mode": "Auto"}),
        ("value", {"entity_id": ids["number.target_humidity"], "value": 60}),
    ]

    # already in Auto: only the target
    calls.clear()
    await hass.services.async_call(
        "humidifier", "set_humidity", {"entity_id": entity_id, "humidity": 55}, blocking=True
    )
    assert calls == [("value", {"entity_id": ids["number.target_humidity"], "value": 55})]


async def test_set_humidity_mode_not_shown(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The target is still sent when the fan does not show the new mode in time."""
    monkeypatch.setattr(humidifier, "MODE_TIMEOUT", 0.01)
    ids = await _oasismist(hass)
    presets = async_mock_service(hass, "fan", "set_preset_mode")
    values = async_mock_service(hass, "number", "set_value")

    await hass.services.async_call(
        "humidifier",
        "set_humidity",
        {"entity_id": _humidifier_id(hass), "humidity": 70},
        blocking=True,
    )
    assert len(presets) == 1
    assert [c.data["value"] for c in values] == [70]
    assert values[0].data["entity_id"] == ids["number.target_humidity"]


async def test_set_humidity_while_off(hass: HomeAssistant) -> None:
    """A unit that is off only gets the target: no mode change that could start it."""
    await _oasismist(hass, fan_state="off")
    presets = async_mock_service(hass, "fan", "set_preset_mode")
    values = async_mock_service(hass, "number", "set_value")

    await hass.services.async_call(
        "humidifier",
        "set_humidity",
        {"entity_id": _humidifier_id(hass), "humidity": 50},
        blocking=True,
    )
    assert presets == []
    assert [c.data["value"] for c in values] == [50]


async def test_power_and_mode(hass: HomeAssistant) -> None:
    """On, off and the mode go to the fan."""
    ids = await _oasismist(hass)
    entity_id = _humidifier_id(hass)
    on = async_mock_service(hass, "fan", "turn_on")
    off = async_mock_service(hass, "fan", "turn_off")
    presets = async_mock_service(hass, "fan", "set_preset_mode")

    await hass.services.async_call(
        "humidifier", "turn_off", {"entity_id": entity_id}, blocking=True
    )
    await hass.services.async_call("humidifier", "turn_on", {"entity_id": entity_id}, blocking=True)
    await hass.services.async_call(
        "humidifier", "set_mode", {"entity_id": entity_id, "mode": "Auto"}, blocking=True
    )
    assert [c.data["entity_id"] for c in off] == [ids["fan.humidifier"]]
    assert [c.data["entity_id"] for c in on] == [ids["fan.humidifier"]]
    assert [c.data["preset_mode"] for c in presets] == ["Auto"]


async def test_superior(hass: HomeAssistant) -> None:
    """Superior 6000S: its fan is "Fan", the target "Humidity Target", and it dries."""
    add_esphome_device(
        hass, "living-humidifier", MAC, "Living", "1.9.0 esphome", model="SUPERIOR6000S"
    )
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.fan": "Fan",
            "number.humidity_target": "Humidity Target",
            "sensor.humidity": "Humidity",
            "binary_sensor.humidifying": "Humidifying",
            "binary_sensor.dry_active": "Drying",
        },
    )
    modes = ["Manual", "Sleep", "Auto", "Humidity", "Dry"]
    _fan(hass, ids["fan.fan"], "on", "Dry", modes)
    hass.states.async_set(ids["number.humidity_target"], "55", {"min": 30, "max": 80})
    hass.states.async_set(ids["sensor.humidity"], "41")
    hass.states.async_set(ids["binary_sensor.humidifying"], "off")
    hass.states.async_set(ids["binary_sensor.dry_active"], "on")
    await setup_room_climate(hass)
    entity_id = _humidifier_id(hass)

    state = hass.states.get(entity_id)
    assert state.attributes[ATTR_ACTION] == HumidifierAction.DRYING
    assert state.attributes[ATTR_MIN_HUMIDITY] == 30
    assert state.attributes[ATTR_MODE] == "Dry"

    presets = async_mock_service(hass, "fan", "set_preset_mode")
    values = async_mock_service(hass, "number", "set_value")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(humidifier, "MODE_TIMEOUT", 0.01)
        await hass.services.async_call(
            "humidifier", "set_humidity", {"entity_id": entity_id, "humidity": 60}, blocking=True
        )
    assert [c.data["preset_mode"] for c in presets] == ["Humidity"]
    assert values[0].data["entity_id"] == ids["number.humidity_target"]


async def test_lv600s(hass: HomeAssistant) -> None:
    """LV600S: the target is its "Target Humidity Preset" number, the mode Humidity."""
    add_esphome_device(hass, "office-humidifier", MAC, "Office", "1.9.0 esphome", model="LV600S")
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.humidifier": "Humidifier",
            "number.target_humidity_preset": "Target Humidity Preset",
            "sensor.humidity": "Humidity",
            "binary_sensor.humidifying": "Humidifying",
        },
    )
    _fan(hass, ids["fan.humidifier"], "on", "Manual", ["Manual", "Sleep", "Humidity"])
    hass.states.async_set(ids["number.target_humidity_preset"], "55", {"min": 40, "max": 80})
    await setup_room_climate(hass)
    entity_id = _humidifier_id(hass)
    assert hass.states.get(entity_id).attributes[ATTR_HUMIDITY] == 55

    presets = async_mock_service(hass, "fan", "set_preset_mode")
    values = async_mock_service(hass, "number", "set_value")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(humidifier, "MODE_TIMEOUT", 0.01)
        await hass.services.async_call(
            "humidifier", "set_humidity", {"entity_id": entity_id, "humidity": 65}, blocking=True
        )
    assert [c.data["preset_mode"] for c in presets] == ["Humidity"]
    assert values[0].data["entity_id"] == ids["number.target_humidity_preset"]


@pytest.mark.parametrize("model", ["CLASSIC300S", "NEOCLASSIC650S"])
@pytest.mark.parametrize(
    ("preset", "switched"), [("Manual", ["Auto"]), ("Auto", []), ("Sleep", [])]
)
async def test_target_in_auto_and_sleep(
    hass: HomeAssistant, model: str, preset: str, switched: list[str]
) -> None:
    """Classic 300S, NeoClassic 650S: a target in Auto and Sleep; Manual goes to Auto."""
    add_esphome_device(hass, "bedroom-humidifier", MAC, "Bedroom", "1.9.0 esphome", model=model)
    ids = add_entities(
        hass,
        MAC,
        {"fan.humidifier": "Humidifier", "number.target_humidity": "Target Humidity"},
    )
    _fan(hass, ids["fan.humidifier"], "on", preset, ["Manual", "Sleep", "Auto"])
    hass.states.async_set(ids["number.target_humidity"], "45", {"min": 30, "max": 80})
    await setup_room_climate(hass)
    entity_id = _humidifier_id(hass)
    assert hass.states.get(entity_id).attributes[ATTR_MODE] == preset

    presets = async_mock_service(hass, "fan", "set_preset_mode")
    values = async_mock_service(hass, "number", "set_value")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(humidifier, "MODE_TIMEOUT", 0.01)
        await hass.services.async_call(
            "humidifier", "set_humidity", {"entity_id": entity_id, "humidity": 60}, blocking=True
        )
    assert [c.data["preset_mode"] for c in presets] == switched
    assert [c.data["value"] for c in values] == [60]


@pytest.mark.parametrize(
    ("model", "turned_on", "sent"),
    [
        ("CLASSIC300S", False, [60]),
        ("NEOCLASSIC650S", False, []),
        # the cards turn it on and set the target in a row
        ("NEOCLASSIC650S", True, [60]),
    ],
)
async def test_target_while_off(
    hass: HomeAssistant, model: str, turned_on: bool, sent: list[int]
) -> None:
    """The NeoClassic 650S refuses a target while off: an error, unless it comes on."""
    add_esphome_device(hass, "bedroom-humidifier", MAC, "Bedroom", "1.9.0 esphome", model=model)
    ids = add_entities(
        hass,
        MAC,
        {"fan.humidifier": "Humidifier", "number.target_humidity": "Target Humidity"},
    )
    modes = ["Manual", "Sleep", "Auto"]
    _fan(hass, ids["fan.humidifier"], "off", "Auto", modes)
    hass.states.async_set(ids["number.target_humidity"], "45", {"min": 20, "max": 90})
    await setup_room_climate(hass)
    values = async_mock_service(hass, "number", "set_value")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(humidifier, "POWER_TIMEOUT", 0.5 if turned_on else 0.01)
        call = hass.async_create_task(
            hass.services.async_call(
                "humidifier",
                "set_humidity",
                {"entity_id": _humidifier_id(hass), "humidity": 60},
                blocking=True,
            )
        )
        if turned_on:
            await asyncio.sleep(0.01)
            _fan(hass, ids["fan.humidifier"], "on", "Auto", modes)
        if sent:
            await call
        else:
            with pytest.raises(ServiceValidationError):
                await call
    assert [c.data["value"] for c in values] == sent


async def test_purifier_has_none(hass: HomeAssistant) -> None:
    """A purifier gets no humidifier entity."""
    add_esphome_device(hass, "office-purifier", MAC, "Office", "1.9.0 esphome", model="CORE300S")
    await setup_room_climate(hass)
    assert _humidifier_id(hass) is None
    assert hass.states.async_entity_ids("humidifier") == []


async def test_entities_registered_later(hass: HomeAssistant) -> None:
    """ESPHome entities that register after the humidifier are picked up."""
    add_esphome_device(
        hass, "bedroom-humidifier", MAC, "Bedroom", "1.9.0 esphome", model="OASISMIST450S"
    )
    await setup_room_climate(hass)
    entity_id = _humidifier_id(hass)
    assert hass.states.get(entity_id).state == "unavailable"

    ids = add_entities(hass, MAC, {"fan.humidifier": "Humidifier"})
    _fan(hass, ids["fan.humidifier"], "on", "Auto", ["Manual", "Auto"])
    await _rescan(hass)
    state = hass.states.get(entity_id)
    assert state.state == "on"
    assert state.attributes[ATTR_MODE] == "Auto"


async def test_humidifier_found_later(hass: HomeAssistant) -> None:
    """A humidifier that shows up after setup gets its entity."""
    await setup_room_climate(hass)
    assert hass.states.async_entity_ids("humidifier") == []

    add_esphome_device(
        hass, "bedroom-humidifier", MAC, "Bedroom", "1.9.0 esphome", model="OASISMIST450S"
    )
    ids = add_entities(hass, MAC, {"fan.humidifier": "Humidifier"})
    _fan(hass, ids["fan.humidifier"], "off", "Auto", ["Manual", "Auto"])
    await _rescan(hass)
    assert hass.states.get("humidifier.bedroom").state == "off"


async def test_target_missing(hass: HomeAssistant) -> None:
    """Without a target number, setting the target says which entity is missing."""
    add_esphome_device(
        hass, "bedroom-humidifier", MAC, "Bedroom", "1.9.0 esphome", model="OASISMIST450S"
    )
    ids = add_entities(hass, MAC, {"fan.humidifier": "Humidifier"})
    _fan(hass, ids["fan.humidifier"], "on", "Auto", ["Manual", "Auto"])
    await setup_room_climate(hass)

    with pytest.raises(HomeAssistantError) as err:
        await hass.services.async_call(
            "humidifier",
            "set_humidity",
            {"entity_id": "humidifier.bedroom", "humidity": 50},
            blocking=True,
        )
    assert err.value.translation_key == "humidifier_entity_missing"


async def test_unload(hass: HomeAssistant) -> None:
    """Unloading the entry takes the entity down with it."""
    await _oasismist(hass)
    (entry,) = hass.config_entries.async_entries(DOMAIN)
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert entry.state is ConfigEntryState.NOT_LOADED
    assert hass.states.get("humidifier.bedroom").state == "unavailable"


def _out_of_water(hass: HomeAssistant) -> bool | None:
    entity_id = _humidifier_id(hass)
    assert entity_id is not None
    state = hass.states.get(entity_id)
    assert state is not None
    return state.attributes.get("out_of_water")


async def _oasismist_tank(hass: HomeAssistant) -> dict[str, str]:
    """The OasisMist 450S misting, with its two tank sensors."""
    ids = await _oasismist(hass)
    ids |= add_entities(
        hass,
        MAC,
        {
            "binary_sensor.water_tank_empty": "Water Tank Empty",
            "binary_sensor.tank_removed": "Tank Removed",
        },
    )
    hass.states.async_set(ids["binary_sensor.water_tank_empty"], "off")
    hass.states.async_set(ids["binary_sensor.tank_removed"], "off")
    await _rescan(hass)
    return ids


async def test_oasismist_remembers_empty_tank(hass: HomeAssistant) -> None:
    """Out of water stays after the unit has switched itself off, until it mists again.

    The order is the one a 450S on MCU 1.0.21 gave: the sensor goes off again
    about 9 s later, with the power.
    """
    ids = await _oasismist_tank(hass)
    empty, removed = ids["binary_sensor.water_tank_empty"], ids["binary_sensor.tank_removed"]
    humidifying, fan = ids["binary_sensor.humidifying"], ids["fan.humidifier"]
    assert _out_of_water(hass) is False

    async def set_state(entity_id: str, state: str) -> None:
        hass.states.async_set(entity_id, state, hass.states.get(entity_id).attributes)
        await hass.async_block_till_done()

    await set_state(empty, "on")
    await set_state(humidifying, "off")
    assert _out_of_water(hass) is True
    # it switches itself off: the sensor first, then the fan
    await set_state(empty, "off")
    await set_state(fan, "off")
    assert _out_of_water(hass) is True
    # offline and back changes nothing
    for entity_id in (fan, empty, removed, humidifying):
        await set_state(entity_id, "unavailable")
    for entity_id in (empty, removed, humidifying, fan):
        await set_state(entity_id, "off")
    assert _out_of_water(hass) is True
    # on again without water: no mist
    await set_state(fan, "on")
    assert _out_of_water(hass) is True
    # refilled from the top, the tank never out: it mists
    await set_state(humidifying, "on")
    assert _out_of_water(hass) is False


async def test_oasismist_tank_out_clears_empty(hass: HomeAssistant) -> None:
    """Taking the tank out counts as the refill."""
    ids = await _oasismist_tank(hass)
    hass.states.async_set(ids["binary_sensor.humidifying"], "off")
    hass.states.async_set(ids["binary_sensor.water_tank_empty"], "on")
    await hass.async_block_till_done()
    hass.states.async_set(ids["binary_sensor.water_tank_empty"], "off")
    await hass.async_block_till_done()
    assert _out_of_water(hass) is True
    hass.states.async_set(ids["binary_sensor.tank_removed"], "on")
    await hass.async_block_till_done()
    assert _out_of_water(hass) is False
    hass.states.async_set(ids["binary_sensor.tank_removed"], "off")
    await hass.async_block_till_done()
    assert _out_of_water(hass) is False


async def test_oasismist_empty_tank_survives_restart(hass: HomeAssistant) -> None:
    """After a restart of Home Assistant the unit that is off still has its reason."""
    mock_restore_cache(hass, [State("humidifier.bedroom", "off", {"out_of_water": True})])
    ids = await _oasismist(hass, fan_state="off", humidifying="off")
    assert _humidifier_id(hass) == "humidifier.bedroom"
    assert _out_of_water(hass) is True
    hass.states.async_set(ids["binary_sensor.humidifying"], "on")
    await hass.async_block_till_done()
    assert _out_of_water(hass) is False
