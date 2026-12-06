"""The levoit_vesync profile, on registry entries as Home Assistant's VeSync makes them.

The fixtures follow HA core's `vesync` integration (pyvesync 3.6): the
device's model is pyvesync's device type, its fan or humidifier entity has
the bare device id as unique id and the translation key `vesync`, every
other entity `<id>-<key>` with its own translation key, the PM, humidity
and temperature sensors only a device class.
"""

from __future__ import annotations

from typing import Any

from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.room_climate.const import DOMAIN
from custom_components.room_climate.profiles.vesync import LEVOIT_VESYNC, MODELS
from homeassistant import config_entries
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .conftest import MAC, add_entities, add_esphome_device

# (domain, unique id suffix, translation key, device class, state): HA's
# VeSync entities of a Core 300S, with the ones of a Vital 200S
CORE300S = (
    ("fan", "", "vesync", None, "on"),
    ("sensor", "-filter-life", "filter_life", None, "87"),
    ("sensor", "-air-quality", "air_quality", "enum", "good"),
    ("sensor", "-pm25", None, "pm25", "4"),
    ("switch", "-display", "display", None, "on"),
    ("switch", "-child_lock", "child_lock", None, "off"),
    ("select", "-night_light_level", "night_light_level", None, "off"),
    ("button", "-reset_filter", "reset_filter", None, "unknown"),
    ("update", "", None, "firmware", "off"),
)
VITAL200S = (
    *CORE300S,
    ("sensor", "-pm1", None, "pm1", "2"),
    ("sensor", "-pm10", None, "pm10", "6"),
    ("switch", "-light_detection", "light_detection", None, "on"),
    ("select", "-auto_preference", "auto_preference", None, "default"),
)
# an OasisMist 450S (EU): a humidifier entity and a mist level number
OASISMIST = (
    ("humidifier", "", "vesync", "humidifier", "on"),
    ("number", "-mist_level", "mist_level", None, "3"),
    ("number", "-warm_mist_level", "warm_mist_level", None, "0"),
    ("sensor", "-humidity", None, "humidity", "48"),
    ("binary_sensor", "-water_lacks", "water_lacks", "problem", "off"),
    ("binary_sensor", "-details.water_tank_lifted", "water_tank_lifted", "problem", "off"),
    ("switch", "-display", "display", None, "on"),
    ("switch", "-auto_off_config", "auto_off_config", None, "off"),
    ("switch", "-drying_mode_power_off", "drying_mode_power_off", None, "on"),
    ("select", "-night_light_level", "night_light_level", None, "off"),
    ("light", "-nightlight", "nightlight", None, "off"),
    ("update", "", None, "firmware", "off"),
)
TOWER_FAN = (("fan", "", "vesync", None, "on"),)


def vesync_device(
    hass: HomeAssistant,
    name: str,
    model: str,
    entities: tuple[tuple[str, str, str | None, str | None, str], ...],
    *,
    state: str | None = None,
) -> tuple[str, dict[str, str]]:
    """A VeSync device: its id and its entity ids by `domain<suffix>`."""
    entries = hass.config_entries.async_entries("vesync")
    if entries:
        entry = entries[0]
    else:
        entry = MockConfigEntry(domain="vesync")
        entry.add_to_hass(hass)
    cid = "vs" + name.lower().replace(" ", "")
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={("vesync", cid)},
        name=name,
        manufacturer="VeSync",
        model=model,
        sw_version="2.0.11",
    )
    ids: dict[str, str] = {}
    for domain, suffix, key, device_class, value in entities:
        entity = er.async_get(hass).async_get_or_create(
            domain,
            "vesync",
            f"{cid}{suffix}",
            device_id=device.id,
            config_entry=entry,
            translation_key=key,
            original_device_class=device_class,
            has_entity_name=True,
        )
        hass.states.async_set(entity.entity_id, state or value)
        ids[f"{domain}{suffix}"] = entity.entity_id
    return device.id, ids


async def _setup(hass: HomeAssistant, **options: Any) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, title="Room Climate", options=options)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    return entry


def test_the_model_list() -> None:
    """Every model type once, each of a kind; ours named where we have a photo."""
    assert LEVOIT_VESYNC.source == "levoit_vesync"
    assert LEVOIT_VESYNC.integration == "vesync"
    assert MODELS["Core300S"].model == "CORE300S"
    assert MODELS["LAP-C301S-WJP"].model == "CORE300S"
    assert MODELS["LAP-C341S-WEU"].model == "ELEVA300X"
    assert MODELS["LAP-B851S-WEU"].model == "SPROUT"
    assert MODELS["LUH-O451S-WEU"].kind == "humidifier"
    assert MODELS["LUH-O451S-WEU"].model == "OASISMIST450S"
    assert MODELS["LEH-S601S-WEUR"].model == "SUPERIOR6000S"
    assert MODELS["Dual200S"].model is None
    assert MODELS["Dual200S"].kind == "humidifier"
    assert "LTF-F422S-WUS" not in MODELS  # a tower fan
    # VeSync's firmware: no option of our firmware's models
    assert all(not spec.options for spec in MODELS.values())


async def test_a_vesync_purifier(hass: HomeAssistant) -> None:
    core_id, core = vesync_device(hass, "Bedroom", "Core300S", CORE300S)
    vital_id, vital = vesync_device(hass, "Office", "LAP-V201S-WEU", VITAL200S)
    vesync_device(hass, "Tower fan", "LTF-F422S-WUS", TOWER_FAN)
    entry = await _setup(hass)
    devices = entry.runtime_data.index.devices
    assert set(devices) == {core_id, vital_id}  # not the tower fan

    bedroom = devices[core_id]
    assert bedroom.source == "levoit_vesync"
    assert bedroom.kind == "purifier"
    assert bedroom.model == "CORE300S"
    assert bedroom.name == "bedroom"
    assert bedroom.online
    assert bedroom.mac is None  # VeSync knows none
    assert bedroom.controls == {
        "fan.fan": core["fan"],
        "sensor.pm25": core["sensor-pm25"],
        "sensor.filter_life_left": core["sensor-filter-life"],
        "button.reset_filter_stats": core["button-reset_filter"],
        "switch.display": core["switch-display"],
        "switch.child_lock": core["switch-child_lock"],
        "select.nightlight": core["select-night_light_level"],
        "update.firmware": core["update"],
    }  # the air quality words wait for a conversion
    assert bedroom.filter == core["sensor-filter-life"]
    assert bedroom.update == core["update"]
    assert bedroom.options == {"top_speed_turbo": False, "timer_needs_power": False}

    office = devices[vital_id]
    assert office.model == "VITAL200S"
    assert office.controls["sensor.pm1_0"] == vital["sensor-pm1"]
    assert office.controls["sensor.pm10"] == vital["sensor-pm10"]
    assert office.controls["switch.light_detect"] == vital["switch-light_detection"]
    assert vital["select-auto_preference"] not in office.controls.values()

    # the rooms take their fans
    purifiers = entry.runtime_data.rooms.purifiers()
    assert core["fan"] in purifiers
    assert vital["fan"] in purifiers


async def test_a_vesync_humidifier(hass: HomeAssistant) -> None:
    device_id, ids = vesync_device(hass, "Nursery", "LUH-O451S-WEU", OASISMIST)
    entry = await _setup(hass)
    nursery = entry.runtime_data.index.devices[device_id]
    assert nursery.kind == "humidifier"
    assert nursery.model == "OASISMIST450S"
    assert nursery.humidifier == ids["humidifier"]
    assert nursery.online
    assert nursery.controls == {
        "humidifier.humidifier": ids["humidifier"],
        "number.mist_level": ids["number-mist_level"],
        "number.warm_level": ids["number-warm_mist_level"],
        "sensor.humidity": ids["sensor-humidity"],
        "binary_sensor.water_tank_empty": ids["binary_sensor-water_lacks"],
        "binary_sensor.tank_removed": ids["binary_sensor-details.water_tank_lifted"],
        "switch.display": ids["switch-display"],
        "switch.auto_off": ids["switch-auto_off_config"],
        "switch.auto_dry_power_off": ids["switch-drying_mode_power_off"],
        "select.nightlight": ids["select-night_light_level"],
        "light.nightlight": ids["light-nightlight"],
        "update.firmware": ids["update"],
    }


async def test_a_humidifier_of_no_model_of_ours(hass: HomeAssistant) -> None:
    device_id, _ = vesync_device(hass, "Hall", "LUH-D301S-WEU", OASISMIST)
    entry = await _setup(hass)
    hall = entry.runtime_data.index.devices[device_id]
    assert hall.kind == "humidifier"
    assert hall.model is None


async def test_a_flashed_units_vesync_record(hass: HomeAssistant) -> None:
    """VeSync knows no MAC: the old record is mapped, asking, next to its ESPHome twin."""
    add_esphome_device(hass, "den", MAC, "Den", "1.9.0 esphome", model="CORE300S")
    add_entities(hass, MAC, {"fan.fan": "Fan"})
    old_id, _ = vesync_device(hass, "Den", "Core300S", CORE300S, state="unavailable")
    entry = await _setup(hass)
    devices = entry.runtime_data.index.devices
    ours = next(d for d in devices.values() if d.source == "levoit_esphome")
    assert devices[old_id].superseded_by == ours.id
    assert not devices[old_id].online


async def test_the_profile_turned_off(hass: HomeAssistant) -> None:
    vesync_device(hass, "Bedroom", "Core300S", CORE300S)
    entry = await _setup(hass, disabled_profiles=["levoit_vesync"])
    assert entry.runtime_data.index.devices == {}


async def test_the_options_turn_a_profile_off_and_on(hass: HomeAssistant) -> None:
    """The options list the profiles, ticked while on; a change reloads the entry."""
    device_id, _ = vesync_device(hass, "Bedroom", "Core300S", CORE300S)
    entry = await _setup(hass)
    assert device_id in entry.runtime_data.index.devices

    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "init"
    schema = result["data_schema"].schema
    field = next(iter(schema))
    assert field.default() == ["levoit_vesync", "xiaomi", "bosch_shc", "climate"]

    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {"profiles": ["xiaomi", "bosch_shc", "climate"]}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done(wait_background_tasks=True)
    assert entry.options == {"disabled_profiles": ["levoit_vesync"]}
    assert entry.state is ConfigEntryState.LOADED
    assert device_id not in entry.runtime_data.index.devices

    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert next(iter(result["data_schema"].schema)).default() == ["xiaomi", "bosch_shc", "climate"]
    await hass.config_entries.options.async_configure(
        result["flow_id"], {"profiles": ["levoit_vesync", "xiaomi", "bosch_shc", "climate"]}
    )
    await hass.async_block_till_done(wait_background_tasks=True)
    assert entry.options == {"disabled_profiles": []}
    assert device_id in entry.runtime_data.index.devices


async def test_the_options_flow_exists(hass: HomeAssistant) -> None:
    """The config flow offers options."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    entry = result["result"]
    assert entry.supports_options
