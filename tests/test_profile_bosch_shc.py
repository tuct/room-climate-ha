"""The bosch_shc profile, on registry entries as Home Assistant's Bosch SHC integration makes them.

The fixture is taken from a real system (anonymised: room names, serials and
the controller's MAC are made up; everything else is as the integration
registers it): a Smart Home Controller, a room climate control per room
with heating, radiator thermostats II, a room thermostat II and a window
contact.
"""

from __future__ import annotations

from typing import Any

from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.room_climate.profiles.bosch_shc import BOSCH_SHC
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .conftest import setup_room_climate

# a room climate control's climate entity, as the integration reports it
ROOM_CLIMATE = {
    "hvac_modes": ["auto", "heat", "off"],
    "min_temp": 5.0,
    "max_temp": 30.0,
    "target_temp_step": 0.5,
    "preset_modes": ["none", "boost"],
    "current_temperature": 21.0,
    "temperature_unit": "°C",
    "temperature": 21.5,
    "hvac_action": "heating",
    "preset_mode": "none",
}

# (domain, unique id suffix, translation key, device class, state): a radiator thermostat II
TRV_GEN2 = (
    ("binary_sensor", "_battery", None, "battery", "off"),
    ("number", "_offset", "offset", None, "0.0"),
    ("select", "_display_direction", "display_direction", None, "normal"),
    ("select", "_displayed_temperature", "displayed_temperature", None, "measured"),
    ("sensor", "_temperature", None, "temperature", "21.0"),
    ("sensor", "_valvetappet", "valvetappet", None, "27"),
    ("sensor", "_valve_tappet_state", "valve_tappet_state", None, "valve_adaption_successful"),
    ("switch", "_child_lock", "child_lock", None, "off"),
    ("switch", "", "humidity_warning_enabled", None, "off"),
    ("valve", "", "valve", None, "open"),
)
# a room thermostat II (battery)
RTH2_BAT = (
    ("number", "_offset", "offset", None, "0.0"),
    ("select", "_terminal_type", "terminal_type", None, "not_connected"),
    ("sensor", "_humidity", None, "humidity", "51.2"),
    ("sensor", "_temperature", None, "temperature", "21.8"),
    ("switch", "_child_lock", "child_lock", None, "off"),
    ("switch", "", "humidity_warning_enabled", None, "on"),
)
# a window contact II
SWD2 = (("binary_sensor", "", None, "window", "off"),)


def _device(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    identifier: str,
    name: str,
    model: str,
    *,
    entities: tuple[tuple[Any, ...], ...] = (),
    manufacturer: str = "BOSCH",
    climate: dict[str, Any] | None = None,
) -> tuple[str, dict[str, str]]:
    """A device of the integration: its id, and entity ids by unique id suffix."""
    controller = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={("bosch_shc", "64-da-a0-00-00-01")},
        name="shc0000aa",
        manufacturer="Bosch",
        model="SmartHomeController",
    )
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={("bosch_shc", identifier)},
        name=name,
        manufacturer=manufacturer,
        model=model,
        via_device=("bosch_shc", "64-da-a0-00-00-01"),
    )
    assert device.via_device_id == controller.id
    ids = {}
    rows = [*entities]
    if climate is not None:
        rows.insert(0, ("climate", "", None, None, "auto"))
    for domain, suffix, translation_key, device_class, state in rows:
        entity = er.async_get(hass).async_get_or_create(
            domain,
            "bosch_shc",
            f"{identifier}{suffix}",
            device_id=device.id,
            config_entry=entry,
            translation_key=translation_key,
            original_device_class=device_class,
            has_entity_name=True,
        )
        hass.states.async_set(
            entity.entity_id,
            state,
            climate if domain == "climate" else {"device_class": device_class},
        )
        ids[f"{domain}{suffix}"] = entity.entity_id
    return device.id, ids


def test_the_model() -> None:
    assert BOSCH_SHC.integration == "bosch_shc"
    spec = BOSCH_SHC.models["ROOM_CLIMATE_CONTROL"]
    assert spec.kind == "thermostat"
    assert spec.options == {"room_level"}
    assert "TRV_GEN2" not in BOSCH_SHC.models  # no climate entity, no room


async def test_bosch_rooms(hass: HomeAssistant) -> None:
    entry = MockConfigEntry(domain="bosch_shc", unique_id="shc")
    entry.add_to_hass(hass)
    living_id, living = _device(
        hass,
        entry,
        "roomClimateControl_hz_5",
        "Living room",
        "ROOM_CLIMATE_CONTROL",
        climate=ROOM_CLIMATE,
    )
    bath_id, _ = _device(
        hass,
        entry,
        "roomClimateControl_hz_2",
        "Bath",
        "ROOM_CLIMATE_CONTROL",
        climate={**ROOM_CLIMATE, "hvac_action": "idle", "temperature": 22},
    )
    trv_id, _ = _device(
        hass, entry, "18FC2600000000A1", "Radiator living", "TRV_GEN2", entities=TRV_GEN2
    )
    rth_id, _ = _device(
        hass, entry, "001E5E09000000B2", "Room thermostat", "RTH2_BAT", entities=RTH2_BAT
    )
    door_id, _ = _device(hass, entry, "08B95FFFFE0000C3", "Door", "SWD2_DUAL", entities=SWD2)
    await setup_room_climate(hass)
    devices = hass.config_entries.async_entries("room_climate")[0].runtime_data.index.devices

    living_room = devices[living_id]
    assert living_room.source == "bosch_shc"
    assert living_room.kind == "thermostat"
    assert living_room.title == "Living room"
    assert living_room.online
    assert living_room.controls == {"climate.climate": living["climate"]}
    assert living_room.options == {"type": "heating", "room_level": True, "target_step": None}
    assert living_room.platform == "bosch_shc"
    assert (living_room.maker, living_room.device_model) == ("BOSCH", "ROOM_CLIMATE_CONTROL")
    assert devices[bath_id].source == "bosch_shc"
    # the radiator and room thermostats, the window contact and the controller: none of ours
    for other in (trv_id, rth_id, door_id):
        assert other not in devices
    assert not any(d.title == "shc0000aa" for d in devices.values())


async def test_turned_off_the_climate_profile_takes_them(hass: HomeAssistant) -> None:
    """Without the profile its rooms are plain climate entities: not room level."""
    entry = MockConfigEntry(domain="bosch_shc", unique_id="shc")
    entry.add_to_hass(hass)
    living_id, _ = _device(
        hass,
        entry,
        "roomClimateControl_hz_5",
        "Living room",
        "ROOM_CLIMATE_CONTROL",
        climate=ROOM_CLIMATE,
    )
    room_climate = MockConfigEntry(
        domain="room_climate", title="Room Climate", options={"disabled_profiles": ["bosch_shc"]}
    )
    room_climate.add_to_hass(hass)
    assert await hass.config_entries.async_setup(room_climate.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    device = room_climate.runtime_data.index.devices[living_id]
    assert device.source == "climate"
    assert device.options["room_level"] is False
