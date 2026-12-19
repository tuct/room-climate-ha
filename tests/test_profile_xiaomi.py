"""The xiaomi profile, on registry entries as Home Assistant's Xiaomi Home (miio) makes them.

The fixtures follow HA core's `xiaomi_miio` integration: the device's model
is the miio model, its MAC a connection; the fan and humidifier entities
have no translation key, every other entity its key as translation key (the
temperature, humidity and PM10 sensors a device class only); unique ids are
`<key>_<device id>`.
"""

from __future__ import annotations

from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.room_climate.profiles.xiaomi import HUMIDIFIERS, PURIFIERS, XIAOMI
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .conftest import setup_room_climate

# (domain, key, translation key, device class, state): an Air Purifier 3H
PURIFIER_3H = (
    ("fan", None, None, None, "on"),
    ("sensor", "aqi", "aqi", "pm25", "7"),
    ("sensor", "temperature", None, "temperature", "21.4"),
    ("sensor", "humidity", None, "humidity", "41"),
    ("sensor", "filter_life_remaining", "filter_life_remaining", None, "64"),
    ("sensor", "filter_hours_used", "filter_hours_used", "duration", "1220"),
    ("sensor", "motor_speed", "motor_speed", None, "780"),
    ("switch", "buzzer", "buzzer", None, "on"),
    ("switch", "child_lock", "child_lock", None, "off"),
    ("switch", "led", "led", None, "on"),
    ("select", "led_brightness", "led_brightness", None, "bright"),
    ("number", "favorite_level", "favorite_level", None, "8"),
)
# an Air Fresh VA4: its dust filter
AIRFRESH = (
    ("fan", None, None, None, "on"),
    ("sensor", "aqi", "aqi", "pm25", "3"),
    ("sensor", "co2", None, "carbon_dioxide", "650"),
    ("sensor", "dust_filter_life_remaining", "dust_filter_life_remaining", None, "90"),
    ("button", "reset_dust_filter", "reset_dust_filter", None, "unknown"),
    ("number", "delay_off_countdown", "delay_off_countdown", None, "0"),
    ("switch", "display", "display", None, "on"),
)
# a Smartmi Evaporative Humidifier 2 (CA4)
HUMIDIFIER_CA4 = (
    ("humidifier", None, None, "humidifier", "on"),
    ("sensor", "humidity", None, "humidity", "44"),
    ("sensor", "temperature", None, "temperature", "22"),
    ("sensor", "water_level", "water_level", None, "80"),
    ("binary_sensor", "no_water", "no_water", None, "off"),
    ("binary_sensor", "water_tank_detached", "water_tank_detached", "connectivity", "on"),
    ("switch", "buzzer", "buzzer", None, "off"),
    ("switch", "child_lock", "child_lock", None, "off"),
    ("switch", "dry", "dry", None, "off"),
    ("select", "led_brightness", "led_brightness", None, "dim"),
)


def xiaomi_device(
    hass: HomeAssistant, name: str, model: str, entities: tuple, mac: str
) -> tuple[str, dict[str, str]]:
    """A Xiaomi device: its id and entity ids by key ("main" for the fan or humidifier)."""
    entry = MockConfigEntry(domain="xiaomi_miio", unique_id=name)
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={("xiaomi_miio", name)},
        connections={(dr.CONNECTION_NETWORK_MAC, mac)},
        name=name,
        manufacturer="Xiaomi",
        model=model,
    )
    ids = {}
    for domain, key, translation_key, device_class, state in entities:
        entity = er.async_get(hass).async_get_or_create(
            domain,
            "xiaomi_miio",
            f"{key}_{name}" if key else name,
            device_id=device.id,
            config_entry=entry,
            translation_key=translation_key,
            original_device_class=device_class,
            has_entity_name=True,
        )
        hass.states.async_set(entity.entity_id, state)
        ids[key or "main"] = entity.entity_id
    return device.id, ids


def test_the_models() -> None:
    assert XIAOMI.integration == "xiaomi_miio"
    assert len(set(PURIFIERS)) == len(PURIFIERS) == 29
    assert len(set(HUMIDIFIERS)) == len(HUMIDIFIERS) == 7
    assert XIAOMI.models["zhimi.airp.mb5"].kind == "purifier"  # Air Purifier 4
    assert XIAOMI.models["zhimi.humidifier.ca4"].kind == "humidifier"
    assert "dmaker.fan.p5" not in XIAOMI.models  # a pedestal fan
    assert all(spec.model is None for spec in XIAOMI.models.values())


async def test_xiaomi_purifiers(hass: HomeAssistant) -> None:
    den_id, den = xiaomi_device(
        hass, "Den", "zhimi.airpurifier.mb3", PURIFIER_3H, "aa:bb:cc:00:00:01"
    )
    hall_id, hall = xiaomi_device(hass, "Hall", "zhimi.airfresh.va4", AIRFRESH, "aa:bb:cc:00:00:02")
    xiaomi_device(hass, "Fan", "dmaker.fan.p5", (("fan", None, None, None, "on"),), "aa:00")
    entry = await setup_room_climate(hass)
    devices = entry.runtime_data.index.devices
    assert set(devices) == {den_id, hall_id}

    purifier = devices[den_id]
    assert purifier.source == "xiaomi"
    assert purifier.kind == "purifier"
    assert purifier.model is None
    assert purifier.mac == "aa:bb:cc:00:00:01"
    assert purifier.controls == {
        "fan.fan": den["main"],
        "sensor.pm25": den["aqi"],
        "sensor.temperature": den["temperature"],
        "sensor.filter_life_left": den["filter_life_remaining"],
        "switch.display": den["led"],
        "switch.child_lock": den["child_lock"],
    }  # no buzzer as mute, no humidity (a humidifier's role)
    assert purifier.filter == den["filter_life_remaining"]

    fresh = devices[hall_id]
    assert fresh.controls == {
        "fan.fan": hall["main"],
        "sensor.pm25": hall["aqi"],
        "sensor.filter_life_left": hall["dust_filter_life_remaining"],
        "button.reset_filter_stats": hall["reset_dust_filter"],
        "number.timer": hall["delay_off_countdown"],
        "switch.display": hall["display"],
    }
    assert den["main"] in entry.runtime_data.rooms.purifiers()


async def test_a_xiaomi_humidifier(hass: HomeAssistant) -> None:
    device_id, ids = xiaomi_device(
        hass, "Nursery", "zhimi.humidifier.ca4", HUMIDIFIER_CA4, "aa:bb:cc:00:00:03"
    )
    entry = await setup_room_climate(hass)
    nursery = entry.runtime_data.index.devices[device_id]
    assert nursery.kind == "humidifier"
    assert nursery.humidifier == ids["main"]
    assert nursery.controls == {
        "humidifier.humidifier": ids["main"],
        "sensor.humidity": ids["humidity"],
        "sensor.temperature": ids["temperature"],
        "binary_sensor.water_tank_empty": ids["no_water"],
        "sensor.water_level": ids["water_level"],
        "switch.child_lock": ids["child_lock"],
    }  # the tank sensor is on while it is in: not tank_removed
    assert ids["main"] in entry.runtime_data.rooms.humidifiers()
