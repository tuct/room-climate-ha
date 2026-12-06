"""The climate profile: every climate entity on a device is a thermostat."""

from __future__ import annotations

from typing import Any

from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.room_climate.profiles.climate import ClimateProfile, climate_type
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .conftest import setup_room_climate

HEATING = {"hvac_modes": ["off", "heat", "auto"], "current_temperature": 20.5, "temperature": 21}
AC = {"hvac_modes": ["off", "cool", "heat", "dry", "fan_only"], "fan_modes": ["auto", "low"]}


def climate_device(
    hass: HomeAssistant,
    name: str,
    platform: str,
    attributes: dict[str, Any],
    *,
    extra: tuple = (),
    state: str = "heat",
) -> tuple[str, dict[str, str]]:
    """A device with a climate entity: its id and entity ids by key ("climate" for the main)."""
    entry = MockConfigEntry(domain=platform, unique_id=name)
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(platform, name)},
        name=name,
        manufacturer="Acme",
        model="TRV 1",
    )
    ids = {}
    for domain, key, device_class, value, attrs in (
        ("climate", "climate", None, state, attributes),
        *extra,
    ):
        entity = er.async_get(hass).async_get_or_create(
            domain,
            platform,
            f"{name}-{key}",
            device_id=device.id,
            config_entry=entry,
            original_device_class=device_class,
        )
        hass.states.async_set(entity.entity_id, value, attrs)
        ids[key] = entity.entity_id
    return device.id, ids


def test_climate_type() -> None:
    assert climate_type(None) == "heating"
    assert climate_type(State("climate.x", "heat", HEATING)) == "heating"
    assert climate_type(State("climate.x", "cool", AC)) == "ac"
    fans = {"hvac_modes": ["heat"], "fan_modes": ["a"]}
    assert climate_type(State("climate.x", "auto", fans)) == "ac"
    assert climate_type(State("climate.x", "heat", {"hvac_modes": ["heat_cool"]})) == "heating"


async def test_thermostats(hass: HomeAssistant) -> None:
    valve_id, valve = climate_device(
        hass,
        "Office valve",
        "zha",
        HEATING,
        extra=(
            ("sensor", "battery", "battery", "80", {}),
            ("sensor", "humidity", "humidity", "45", {}),
            ("binary_sensor", "window", "window", "off", {}),
            ("sensor", "temperature", "temperature", "20.5", {}),
        ),
    )
    ac_id, ac = climate_device(hass, "Bedroom AC", "daikin", AC, state="cool")
    vt_id, _ = climate_device(hass, "Office VT", "versatile_thermostat", HEATING)
    entry = await setup_room_climate(hass)
    devices = entry.runtime_data.index.devices
    assert set(devices) == {valve_id, ac_id, vt_id}

    trv = devices[valve_id]
    assert trv.kind == "thermostat"
    assert trv.source == "climate"
    assert trv.title == "Office valve"
    assert trv.name == "office-valve"
    assert trv.online
    assert trv.platform == "zha"
    assert (trv.maker, trv.device_model) == ("Acme", "TRV 1")
    assert trv.controls == {
        "climate.climate": valve["climate"],
        "sensor.battery": valve["battery"],
        "sensor.humidity": valve["humidity"],
        "binary_sensor.window_open": valve["window"],
    }
    assert trv.options == {"type": "heating", "room_level": False, "target_step": None}

    unit = devices[ac_id]
    assert unit.options["type"] == "ac"
    assert unit.controls == {"climate.climate": ac["climate"]}
    assert devices[vt_id].platform == "versatile_thermostat"

    # a thermostat is neither a purifier nor a humidifier of a room
    assert valve["climate"] not in entry.runtime_data.rooms.purifiers()

    # offline and back
    hass.states.async_set(valve["climate"], "unavailable", HEATING)
    await entry.runtime_data.index.async_refresh()
    assert not entry.runtime_data.index.devices[valve_id].online


async def test_corrections_and_ignored(hass: HomeAssistant) -> None:
    valve_id, valve = climate_device(
        hass, "Hall valve", "zha", HEATING, extra=(("sensor", "position", None, "40", {}),)
    )
    ac_id, _ = climate_device(hass, "Hall AC", "daikin", AC, state="cool")
    entry = await setup_room_climate(hass)
    store = entry.runtime_data.store
    await store.async_save(
        valve_id,
        {"roles": {"sensor.valve_position": valve["position"]}, "options": {"room_level": True}},
    )
    await store.async_save(ac_id, {"ignored": True})
    await entry.runtime_data.index.async_refresh()
    devices = entry.runtime_data.index.devices
    assert ac_id not in devices
    trv = devices[valve_id]
    assert trv.controls["sensor.valve_position"] == valve["position"]
    assert trv.controls["climate.climate"] == valve["climate"]
    assert trv.options["room_level"] is True


async def test_a_disabled_entity_left_out(hass: HomeAssistant) -> None:
    device_id, ids = climate_device(hass, "Den valve", "zha", HEATING)
    er.async_get(hass).async_update_entity(
        ids["climate"], disabled_by=er.RegistryEntryDisabler.USER
    )
    entry = await setup_room_climate(hass)
    assert device_id not in entry.runtime_data.index.devices


async def test_may_detect(hass: HomeAssistant) -> None:
    profile = ClimateProfile(hass, None)  # type: ignore[arg-type]

    def state(value: str) -> State:
        return State("climate.x", value)

    assert profile.may_detect(state("heat"), state("unavailable"))
    assert profile.may_detect(state("unavailable"), state("heat"))
    assert profile.may_detect(state("heat"), None)
    assert not profile.may_detect(state("heat"), state("off"))
    assert not profile.may_detect(State("sensor.x", "1"), None)
