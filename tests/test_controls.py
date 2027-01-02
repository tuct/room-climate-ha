"""The levoit_esphome profile: which entity is which role, by name.

Moved from levoit-esphome-ha's tests/test_controls.py and
tests/test_lv600s_template_controls.py. The Device Builder config names are
Levoit ESPHome's (its config_names); here they arrive already resolved.
"""

from __future__ import annotations

from typing import Any

import pytest
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.controls import (
    lv600s_timer_entities,
    match_controls,
    page_supported,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from .conftest import MAC, add_entities, add_esphome_device, setup_room_climate, subscribe


async def _device(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> dict[str, Any]:
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    (device,) = await subscribe(client)
    return device


async def test_default_names(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The default names, older spellings and an old config's device-name prefix match."""
    add_esphome_device(
        hass, "office-purifier", MAC, "Office", "1.7.3+abcdef1 esphome", model="CORE300S"
    )
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.fan": "Fan",
            "select.auto_mode": "Auto Mode",
            "number.timer": "Timer (min)",
            "sensor.pm25": "AQ - PM 2.5",
            "button.reset": "Reset Filter Stats",
            "switch.display": "office-purifier Display",
            "switch.other": "Something Else",
        },
    )
    device = await _device(hass, hass_ws_client)
    assert device["supported"] is True
    controls = device["controls"]
    assert controls["fan.fan"] == ids["fan.fan"]
    assert controls["select.auto_mode"] == ids["select.auto_mode"]
    assert controls["number.timer"] == ids["number.timer"]
    assert controls["sensor.pm25"] == ids["sensor.pm25"]
    assert controls["button.reset_filter_stats"] == ids["button.reset"]
    assert controls["switch.display"] == ids["switch.display"]
    assert ids["switch.other"] not in controls.values()


async def test_vital_200s_sleep(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The custom sleep mode of firmware 1.12, and the older firmware's fan levels."""
    add_esphome_device(
        hass, "bedroom-purifier", MAC, "Bedroom", "1.12.0+abcdef1 esphome", model="VITAL200S"
    )
    names = {
        "select.quick_clean_fan_speed": "Quick Clean Fan Speed",
        "switch.white_noise": "White Noise Preset",
        "number.white_noise_minutes": "White Noise Minutes",
        "select.white_noise_fan_speed": "White Noise Fan Speed",
        "select.sleep_fan_speed": "Sleep Fan Speed",
        "select.daytime_work_mode": "Daytime Work Mode",
        "number.sleep_fan_level": "Sleep Fan Level (5=auto)",
        "select.daytime_fan_mode": "Daytime Fan Mode",
    }
    ids = add_entities(hass, MAC, names)
    controls = (await _device(hass, hass_ws_client))["controls"]
    assert {key: controls.get(key) for key in names} == ids


async def test_eleva_aqi(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """On the Eleva "AQI" is the index and "Air Quality Level" the level."""
    add_esphome_device(hass, "eleva", MAC, "Eleva", "1.7.3+abcdef1 esphome", model="ELEVA300X")
    ids = add_entities(hass, MAC, {"sensor.aqi": "AQI", "sensor.level": "Air Quality Level"})
    controls = (await _device(hass, hass_ws_client))["controls"]
    assert controls["sensor.aqi_index"] == ids["sensor.aqi"]
    assert controls["sensor.aqi"] == ids["sensor.level"]


async def test_fan_without_a_name(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """`name: None` in the config: the fan without a name is the device's main fan."""
    add_esphome_device(hass, "humid", MAC, "Bedroom", "1.12.0 esphome", model="NEOCLASSIC650S")
    ids = add_entities(hass, MAC, {"fan.main": None, "number.humidity_target": "Target Humidity"})
    assert (await _device(hass, hass_ws_client))["controls"]["fan.humidifier"] == ids["fan.main"]

    # any ESPHome fan can have no name: not without a model, and not with two such fans
    device_id = er.async_get(hass).async_get(ids["fan.main"]).device_id
    assert "fan.fan" not in match_controls(hass, device_id, None)
    add_entities(hass, MAC, {"fan.second": None})
    assert "fan.humidifier" not in match_controls(hass, device_id, "NEOCLASSIC650S")


async def test_neoclassic650s(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The NeoClassic 650S, by the names in its tuct/levoit common.yaml."""
    add_esphome_device(hass, "humid", MAC, "Bedroom", "1.11.0 esphome", model="NEOCLASSIC650S")
    names = {
        "fan.humidifier": "Humidifier",
        "light.nightlight": "Night Light",
        "switch.display": "Display",
        "select.auto_mode": "Auto Preference",
        "select.scene": "Scene",
        "number.humidity_target": "Target Humidity",
        "number.nightlight_low": "Night Light Low",
        "number.nightlight_high": "Night Light High",
        "number.scene_minutes": "Scene Length",
        "number.timer": "Timer",
        "sensor.humidity": "Humidity",
        "sensor.temperature": "Temperature",
        "sensor.mist_level": "Mist Level",
        "sensor.clean_progress": "Cleaning Progress",
        "text_sensor.timer_duration_remaining": "Timer Remaining",
        "binary_sensor.water_tank_empty": "Water Tank Empty",
        "binary_sensor.tank_removed": "Water Tank Removed",
        "binary_sensor.humidifying": "Humidifying",
        "binary_sensor.target_reached": "Target Reached",
        "binary_sensor.cleaning_due": "Cleaning Due",
        "button.cleaning_done": "Reset Cleaning Reminder",
    }
    ids = add_entities(
        hass, MAC, {key.replace("text_sensor.", "sensor."): name for key, name in names.items()}
    )
    device = await _device(hass, hass_ws_client)
    assert device["supported"] is True
    assert device["kind"] == "humidifier"
    assert {key: device["controls"].get(key) for key in names} == {
        key: ids[key.replace("text_sensor.", "sensor.")] for key in names
    }


async def test_vital_pet_pro(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The Vital Pet Pro, by the names in its tuct/levoit common.yaml."""
    add_esphome_device(hass, "pet-purifier", MAC, "Pet", "1.9.0 esphome", model="VITALPETPRO")
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.fan": "Fan",
            "select.auto_mode": "Auto Mode",
            "switch.display": "Display",
            "switch.child_lock": "Child Lock",
            "switch.mute": "Mute",
            "switch.self_clean": "Self Clean",
            "number.timer": "Timer",
            "number.filter_months": "Filter Months",
            "sensor.pm2_5": "PM2.5",
            "sensor.aqi": "AQI",
            "sensor.tvoc": "TVOC",
            "sensor.tvoc_level": "TVOC Level",
            "sensor.self_clean_remaining": "Self Clean Remaining",
            "sensor.filter_life": "Filter Life",
            "sensor.current_cadr": "Current CADR",
            "binary_sensor.filter_low": "Filter Low",
            "binary_sensor.self_clean_paused": "Self Clean Paused",
            "button.filter_reset": "Filter Reset",
            "select.auto_clean_mode": "Auto Clean Mode",
            "time.auto_clean_time": "Auto Clean Time",
            "number.auto_clean_after": "Auto Clean After",
            "sensor.filter_used_since_clean": "Filter Used Since Clean",
        },
    )
    device = await _device(hass, hass_ws_client)
    assert device["supported"] is True
    controls = device["controls"]
    assert "fan.humidifier" not in controls
    expected = {
        "fan.fan": "fan.fan",
        "select.auto_mode": "select.auto_mode",
        "switch.display": "switch.display",
        "switch.child_lock": "switch.child_lock",
        "switch.mute": "switch.mute",
        "switch.self_clean": "switch.self_clean",
        "number.timer": "number.timer",
        "number.filter_lifetime_months": "number.filter_months",
        "sensor.pm25": "sensor.pm2_5",
        "sensor.aqi": "sensor.aqi",
        "sensor.tvoc": "sensor.tvoc",
        "sensor.tvoc_level": "sensor.tvoc_level",
        "sensor.self_clean_remaining": "sensor.self_clean_remaining",
        "sensor.filter_life_left": "sensor.filter_life",
        "sensor.current_cadr": "sensor.current_cadr",
        "binary_sensor.filter_low": "binary_sensor.filter_low",
        "binary_sensor.self_clean_paused": "binary_sensor.self_clean_paused",
        "button.reset_filter_stats": "button.filter_reset",
        "select.auto_clean_mode": "select.auto_clean_mode",
        "datetime.auto_clean_time": "time.auto_clean_time",
        "number.auto_clean_after": "number.auto_clean_after",
        "sensor.auto_clean_filter_used": "sensor.filter_used_since_clean",
    }
    assert {key: controls.get(key) for key in expected} == {
        key: ids[name] for key, name in expected.items()
    }


async def test_oasismist(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The OasisMist 450S: its fan, warm mist, night light and cleaning reminder."""
    add_esphome_device(hass, "humidifier", MAC, "Bedroom", "1.9.0 esphome", model="OASISMIST450S")
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.humidifier": "Humidifier",
            "light.night_light": "Night Light",
            "number.warm_mist_level": "Warm Mist Level",
            "number.timer": "Timer",
            "switch.auto_off": "Auto Off",
            "binary_sensor.tank_removed": "Tank Removed",
            "binary_sensor.water_tank_empty": "Water Tank Empty",
            "switch.cleaning_reminder": "Cleaning Reminder",
            "number.cleaning_interval": "Cleaning Interval",
            "binary_sensor.cleaning_due": "Cleaning Due",
            "button.cleaning_done": "Cleaning Done",
        },
    )
    device = await _device(hass, hass_ws_client)
    assert device["supported"] is True
    controls = device["controls"]
    assert controls["fan.humidifier"] == ids["fan.humidifier"]
    assert "fan.fan" not in controls
    assert controls["light.nightlight"] == ids["light.night_light"]
    assert controls["number.warm_level"] == ids["number.warm_mist_level"]
    assert controls["number.timer"] == ids["number.timer"]
    assert controls["switch.auto_off"] == ids["switch.auto_off"]
    assert controls["binary_sensor.tank_removed"] == ids["binary_sensor.tank_removed"]
    assert controls["binary_sensor.water_tank_empty"] == ids["binary_sensor.water_tank_empty"]
    assert controls["switch.cleaning_reminder"] == ids["switch.cleaning_reminder"]
    assert controls["number.cleaning_interval"] == ids["number.cleaning_interval"]
    assert controls["binary_sensor.cleaning_due"] == ids["binary_sensor.cleaning_due"]
    assert controls["button.cleaning_done"] == ids["button.cleaning_done"]


async def test_superior(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """Superior 6000S: its own names for the water, cover and filter sensors, and drying."""
    add_esphome_device(hass, "living", MAC, "Living", "1.9.0 esphome", model="SUPERIOR6000S")
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.fan": "Fan",
            "binary_sensor.water_level": "Water Level",
            "binary_sensor.cover_state": "Cover State",
            "binary_sensor.filter_state": "Filter State",
            "select.dry_level": "Dry Level",
            "switch.auto_dry_power_off": "Auto Dry (Power Off)",
            "sensor.timer_remaining": "Timer Remaining",
        },
    )
    device = await _device(hass, hass_ws_client)
    assert device["supported"] is True
    controls = device["controls"]
    assert controls["fan.fan"] == ids["fan.fan"]
    assert controls["binary_sensor.water_tank_empty"] == ids["binary_sensor.water_level"]
    assert controls["binary_sensor.cover_open"] == ids["binary_sensor.cover_state"]
    assert controls["binary_sensor.filter_low"] == ids["binary_sensor.filter_state"]
    assert controls["select.dry_level"] == ids["select.dry_level"]
    assert controls["switch.auto_dry_power_off"] == ids["switch.auto_dry_power_off"]
    # a sensor in hours there; the page reads its unit
    assert controls["text_sensor.timer_duration_remaining"] == ids["sensor.timer_remaining"]


async def test_unsupported_model(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """Models without a page yet (Sprout here) are listed, without one."""
    add_esphome_device(hass, "sprout", MAC, "Sprout", "1.7.3+abcdef1 esphome", model="SPROUT")
    add_entities(hass, MAC, {"fan.fan": "Fan"})
    assert (await _device(hass, hass_ws_client))["supported"] is False


@pytest.mark.parametrize("device_aware", [False, True])
async def test_lv600s_prefers_available_formatted_timer(
    hass: HomeAssistant, device_aware: bool
) -> None:
    """The LV600S's text timer while it reports, else its seconds sensor."""
    add_esphome_device(hass, "living-humidifier", MAC, "Humidifier", None, model="LV600S")
    ids = add_entities(hass, MAC, {"sensor.timer_seconds": "Timer Remaining"})
    registry = er.async_get(hass)
    numeric = registry.async_get(ids["sensor.timer_seconds"])
    timer_id = (
        f"{MAC}/0/text_sensor/Timer Remaining"
        if device_aware
        else f"{MAC}-text_sensor-timer_remaining"
    )
    formatted = registry.async_get_or_create(
        "sensor",
        "esphome",
        timer_id,
        device_id=numeric.device_id,
        original_name="Timer Remaining",
        suggested_object_id="formatted_timer",
    )
    hass.states.async_set(numeric.entity_id, "60")
    hass.states.async_set(formatted.entity_id, "1 min")
    key = "text_sensor.timer_duration_remaining"
    assert match_controls(hass, numeric.device_id, "LV600S")[key] == formatted.entity_id
    configured = {key: "Timer Remaining"}
    assert match_controls(hass, numeric.device_id, "LV600S", configured)[key] == formatted.entity_id
    hass.states.async_set(formatted.entity_id, "unavailable")
    assert match_controls(hass, numeric.device_id, "LV600S")[key] == numeric.entity_id
    assert match_controls(hass, numeric.device_id, "LV600S", configured)[key] == numeric.entity_id
    renamed = {key: "Countdown"}
    assert match_controls(hass, numeric.device_id, "LV600S", renamed)[key] == numeric.entity_id
    hass.states.async_set(formatted.entity_id, "Unknown")
    assert match_controls(hass, numeric.device_id, "LV600S")[key] == formatted.entity_id
    assert lv600s_timer_entities(hass, numeric.device_id, {}) == {
        numeric.entity_id,
        formatted.entity_id,
    }


async def test_lv600s(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """The LV600S: its humidifier fan and template entities, never fan.fan."""
    add_esphome_device(hass, "living-humidifier", MAC, "Humidifier", None, model="LV600S")
    names = {
        "fan.humidifier": "Humidifier",
        "switch.display": "Display",
        "number.humidity_target": "Target Humidity Preset",
        "sensor.mist_level": "Mist Level",
        "number.warm_level": "Warm Mist Level",
        "number.timer": "Timer (min)",
        "text_sensor.timer_duration_remaining": "Timer Remaining",
        "text_sensor.timer_duration_initial": "Timer Duration",
        "sensor.humidity": "Humidity",
        "sensor.temperature": "Temperature",
        "binary_sensor.water_tank_empty": "Water Tank Empty",
        "binary_sensor.tank_removed": "Tank Removed",
    }
    keys = {key: key.replace("text_sensor.", "sensor.", 1) for key in names}
    ids = add_entities(
        hass, MAC, {**{keys[key]: name for key, name in names.items()}, "number.mist": "Mist Level"}
    )
    device = await _device(hass, hass_ws_client)
    assert device["supported"]
    assert device["kind"] == "humidifier"
    assert device["controls"] == {key: ids[keys[key]] for key in names}


async def test_lv600s_renamed_entities(hass: HomeAssistant) -> None:
    """Names resolved from a renamed LV600S config (Levoit ESPHome's config_names)."""
    add_esphome_device(hass, "living-humidifier", MAC, "Humidifier", None, model="LV600S")
    names = {
        "fan.humidifier": "Bedroom humidifier",
        "sensor.mist_level": "Mist output",
        "number.lv600s_target_preset": "Desired moisture",
        "text_sensor.timer_duration_remaining": "Countdown left",
        "text_sensor.reported_mode": "Current mode",
    }
    ids = add_entities(
        hass,
        MAC,
        {
            "fan.humidifier": "Bedroom humidifier",
            "sensor.mist": "Mist output",
            "number.target": "Desired moisture",
            "sensor.timer": "Countdown left",
            "sensor.mode": "Current mode",
        },
    )
    entry = er.async_get(hass).async_get(ids["fan.humidifier"])
    found = match_controls(hass, entry.device_id, "LV600S", names)
    assert found == {
        "fan.humidifier": ids["fan.humidifier"],
        "sensor.mist_level": ids["sensor.mist"],
        "number.humidity_target": ids["number.target"],
        "text_sensor.timer_duration_remaining": ids["sensor.timer"],
        "text_sensor.reported_mode": ids["sensor.mode"],
    }
    assert page_supported("LV600S", (), found)
