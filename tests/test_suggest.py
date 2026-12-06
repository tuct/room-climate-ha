"""Mapping by hand: the devices that can be mapped and what their entities suggest."""

from __future__ import annotations

from typing import Any

from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.room_climate.suggest import guess_kind, suggest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .conftest import MAC, add_entities, add_esphome_device, setup_room_climate
from .test_profile_vesync import CORE300S, vesync_device

# (domain, key, extras, state, attributes): a Xiaomi purifier as the custom
# xiaomi_miot integration has one (no profile maps it)
PURIFIER = (
    ("fan", "air_purifier", {}, "on", {}),
    ("sensor", "pm25", {"original_device_class": "pm25"}, "6", {}),
    (
        "sensor",
        "filter_life_remaining",
        {"translation_key": "filter_life_remaining"},
        "71",
        {"unit_of_measurement": "%"},
    ),
    (
        "sensor",
        "filter_hours_used",
        {"translation_key": "filter_hours_used"},
        "1200",
        {"unit_of_measurement": "h"},
    ),
    ("sensor", "temperature", {"original_device_class": "temperature"}, "21", {}),
    ("sensor", "humidity", {"original_device_class": "humidity"}, "40", {}),
    ("switch", "child_lock", {"translation_key": "child_lock"}, "off", {}),
    ("switch", "led", {"translation_key": "led"}, "on", {}),
    ("switch", "buzzer", {"translation_key": "buzzer"}, "on", {}),
    ("select", "led_brightness", {"translation_key": "led_brightness"}, "bright", {}),
    ("update", "firmware", {"original_device_class": "firmware"}, "off", {}),
)
# a humidifier of another brand
HUMIDIFIER = (
    ("humidifier", "humidifier", {}, "on", {}),
    ("sensor", "humidity", {"original_device_class": "humidity"}, "41", {}),
    ("number", "mist_level", {"original_name": "Mist level"}, "2", {}),
    ("number", "warm_mist_level", {"original_name": "Warm mist level"}, "0", {}),
    (
        "binary_sensor",
        "water_lacks",
        {"original_device_class": "problem", "original_name": "Low water"},
        "off",
        {},
    ),
    ("binary_sensor", "tank_lifted", {"original_name": "Water tank lifted"}, "off", {}),
    ("light", "night_light", {}, "off", {}),
    ("binary_sensor", "update", {"original_device_class": "update"}, "off", {}),
    (
        "button",
        "install",
        {"original_device_class": "update", "original_name": "Install update"},
        "unknown",
        {},
    ),
)


# a heating circuit read through a gateway: no climate entity
HEATING_CIRCUIT = (
    (
        "sensor",
        "room_temperature",
        {"original_device_class": "temperature", "original_name": "Room temperature"},
        "20.5",
        {"unit_of_measurement": "°C"},
    ),
    (
        "sensor",
        "flow_temperature",
        {"original_device_class": "temperature", "original_name": "Flow temperature"},
        "45",
        {"unit_of_measurement": "°C"},
    ),
    ("number", "setpoint", {"original_name": "Room setpoint"}, "21", {"unit_of_measurement": "°C"}),
    ("number", "offset", {"original_name": "Sensor offset"}, "0", {"unit_of_measurement": "°C"}),
    (
        "binary_sensor",
        "burner",
        {"original_device_class": "running", "original_name": "Burner"},
        "on",
        {},
    ),
    ("sensor", "operating_mode", {"original_name": "Operating mode"}, "auto", {}),
)


def a_device(
    hass: HomeAssistant, name: str, entities: tuple, integration: str = "xiaomi_miot"
) -> tuple[str, dict[str, str]]:
    """A device of another integration: its id and entity ids by key."""
    entry = MockConfigEntry(domain=integration)
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(integration, name)},
        name=name,
        manufacturer="Xiaomi",
        model="zhimi.airpurifier.ma4",
    )
    ids = {}
    for domain, key, extras, state, attributes in entities:
        entity = er.async_get(hass).async_get_or_create(
            domain,
            integration,
            f"{name}-{key}",
            device_id=device.id,
            config_entry=entry,
            suggested_object_id=f"{name}_{key}".replace(" ", "_").lower(),
            **extras,
        )
        hass.states.async_set(entity.entity_id, state, attributes)
        ids[key] = entity.entity_id
    return device.id, ids


async def _call(client: Any, message: dict[str, Any]) -> dict[str, Any]:
    await client.send_json_auto_id(message)
    while True:
        msg = await client.receive_json()
        if msg["id"] == message["id"] and msg["type"] == "result":
            return msg


async def test_a_purifier_suggests_its_roles(hass: HomeAssistant) -> None:
    device_id, ids = a_device(hass, "Den", PURIFIER)
    found = suggest(hass, device_id)
    assert found["kind"] == "purifier"
    assert found["roles"] == {
        "fan.fan": ids["air_purifier"],
        "switch.display": ids["led"],
        "switch.child_lock": ids["child_lock"],
        "sensor.pm25": ids["pm25"],
        "sensor.filter_life_left": ids["filter_life_remaining"],  # in %, not the hours
        "sensor.temperature": ids["temperature"],
        "update.firmware": ids["firmware"],
    }  # no buzzer as mute (the opposite), no humidity (a humidifier's role)
    # every entity of the role's domain is a candidate, the best first
    assert found["candidates"]["switch.mute"] == sorted(
        [ids["buzzer"], ids["child_lock"], ids["led"]]
    )
    assert found["candidates"]["sensor.pm25"][0] == ids["pm25"]
    assert "sensor.humidity" not in found["candidates"]
    assert {e["entity_id"] for e in found["entities"]} == set(ids.values())


async def test_a_humidifier_suggests_its_roles(hass: HomeAssistant) -> None:
    device_id, ids = a_device(hass, "Nursery", HUMIDIFIER, "acme")
    found = suggest(hass, device_id)
    assert found["kind"] == "humidifier"
    assert found["roles"] == {
        "humidifier.humidifier": ids["humidifier"],
        "sensor.humidity": ids["humidity"],
        "number.warm_level": ids["warm_mist_level"],
        "number.mist_level": ids["mist_level"],
        "binary_sensor.water_tank_empty": ids["water_lacks"],
        "binary_sensor.tank_removed": ids["tank_lifted"],
        "light.nightlight": ids["night_light"],
        "binary_sensor.update_available": ids["update"],
        "button.firmware_install": ids["install"],
    }
    # asked as a purifier: a purifier's roles only
    assert "humidifier.humidifier" not in suggest(hass, device_id, "purifier")["roles"]


async def test_a_heating_circuit_suggests_a_thermostat(hass: HomeAssistant) -> None:
    device_id, ids = a_device(hass, "Circuit", HEATING_CIRCUIT, "ems_esp")
    found = suggest(hass, device_id)
    assert found["kind"] == "thermostat"
    assert found["roles"] == {
        "sensor.current_temperature": ids["room_temperature"],  # the room's, not the flow
        "number.target_temperature": ids["setpoint"],  # not the offset
        "binary_sensor.heating": ids["burner"],
        "sensor.mode": ids["operating_mode"],
    }


def test_guess_kind(hass: HomeAssistant) -> None:
    ent_reg = er.async_get(hass)
    fan = ent_reg.async_get_or_create("fan", "x", "1")
    mist = ent_reg.async_get_or_create("fan", "x", "2", original_name="Mist")
    hum = ent_reg.async_get_or_create("humidifier", "x", "3")
    assert guess_kind([fan]) == "purifier"
    assert guess_kind([mist]) == "humidifier"
    assert guess_kind([fan, hum]) == "humidifier"
    climate = ent_reg.async_get_or_create("climate", "x", "4")
    setpoint = ent_reg.async_get_or_create("number", "x", "5", unit_of_measurement="°C")
    assert guess_kind([climate]) == "thermostat"
    assert guess_kind([setpoint]) == "thermostat"
    assert guess_kind([fan, setpoint]) == "purifier"  # a fan's device stays one


async def test_the_devices_that_can_be_mapped(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    den_id, den = a_device(hass, "Den", PURIFIER)
    nursery_id, _ = a_device(hass, "Nursery", HUMIDIFIER, "acme")
    a_device(hass, "Lamp", (("switch", "lamp", {}, "on", {}),), "hue")  # no fan
    vesync_device(hass, "Bedroom", "Core300S", CORE300S)  # a profile's
    add_esphome_device(hass, "living", MAC, "Living", "1.9.0 esphome", model="CORE300S")
    add_entities(hass, MAC, {"fan.fan": "Fan"})  # ours
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)

    msg = await _call(
        client,
        {
            "type": "room_climate/device_store/save",
            "device_id": den_id,
            "record": {"kind": "purifier", "roles": {"fan.fan": den["air_purifier"]}},
        },
    )
    assert msg["success"], msg
    msg = await _call(client, {"type": "room_climate/mapping/devices"})
    assert msg["success"], msg
    devices = msg["result"]["devices"]
    assert [(d["device_id"], d["kind"], d["mapped"]) for d in devices] == [
        (den_id, "purifier", True),  # mapped already: first
        (nursery_id, "humidifier", False),
    ]
    assert devices[0]["integration"] == "xiaomi_miot"
    assert devices[0]["title"] == "Den"

    msg = await _call(
        client,
        {"type": "room_climate/mapping/suggest", "device_id": nursery_id, "kind": "humidifier"},
    )
    assert msg["result"]["kind"] == "humidifier"
    msg = await _call(client, {"type": "room_climate/mapping/suggest", "device_id": "nope"})
    assert msg["error"]["code"] == "device"
    msg = await _call(
        client, {"type": "room_climate/mapping/suggest", "device_id": den_id, "kind": "toaster"}
    )
    assert not msg["success"]


async def test_the_contract_for_the_editor(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": "room_climate/mapping/contract"})
    result = msg["result"]
    keys = [r["key"] for r in result["roles"]]
    assert "fan.fan" in keys
    assert "select.auto_mode" not in keys  # configures Levoit firmware
    assert result["required"]["purifier"] == [["fan.fan"]]
    assert {f["key"] for f in result["features"]} >= {"firmware", "night_light", "self_clean"}
    assert "sleep_profile" not in {f["key"] for f in result["features"]}
    assert set(result["options"]) == {
        "top_speed_turbo",
        "timer_needs_power",
        "type",
        "room_level",
        "target_step",
    }
    assert result["options"]["type"] == {
        "kinds": ["thermostat"],
        "meaning": result["options"]["type"]["meaning"],
        "values": ["heating", "ac"],
        "default": "heating",
    }
    assert result["required"]["thermostat"][0] == ["climate.climate"]
    assert result["sections"]["firmware"] == "Firmware update"


async def test_copy_for_a_profile(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """A mapped device as a ProfileSpec: translation key, else unique id suffix, else class."""
    den_id, den = a_device(hass, "Den", PURIFIER)
    await setup_room_climate(hass)
    client = await hass_ws_client(hass)
    record = {
        "kind": "purifier",
        "roles": {
            "fan.fan": den["air_purifier"],
            "sensor.pm25": den["pm25"],
            "switch.child_lock": den["child_lock"],
        },
        "options": {"top_speed_turbo": True},
    }
    msg = await _call(
        client, {"type": "room_climate/device_store/save", "device_id": den_id, "record": record}
    )
    assert msg["success"], msg
    msg = await _call(client, {"type": "room_climate/mapping/profile", "device_id": den_id})
    assert msg["result"]["profile"] == "\n".join(
        [
            "ProfileSpec(",
            '    source="xiaomi_miot",',
            "    version=1,",
            '    integration="xiaomi_miot",',
            '    manufacturer="Xiaomi",',
            '    models={"zhimi.airpurifier.ma4": ModelSpec("purifier", '
            "options=frozenset({'top_speed_turbo'}))},",
            "    roles={",
            '        "fan.fan": (Match("fan", suffix="air_purifier"),),',
            '        "sensor.pm25": (Match("sensor", suffix="pm25"),),',
            '        "switch.child_lock": (Match("switch", translation_key="child_lock"),),',
            "    },",
            ")",
        ]
    )
    msg = await _call(client, {"type": "room_climate/mapping/profile", "device_id": "nope"})
    assert msg["error"]["code"] == "device"
