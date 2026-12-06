"""The contract: every role today's matching fills, the required roles, the features."""

from pathlib import Path

from custom_components.room_climate.contract import (
    FEATURES,
    HUMIDIFIER,
    KINDS,
    OPTIONS,
    PURIFIER,
    REQUIRED,
    ROLES,
    SECTIONS,
    THERMOSTAT,
    default_options,
    features_of,
    markdown,
    missing_required,
    options_of,
    roles_of,
)
from custom_components.room_climate.controls import DEFAULT_NAMES, MODEL_NAMES

DOC = Path(__file__).resolve().parent.parent / "docs" / "contract.md"


def test_every_matched_key_is_a_role() -> None:
    keys = set(DEFAULT_NAMES)
    for names in MODEL_NAMES.values():
        keys |= set(names)
    keys.discard("number.lv600s_target_preset")  # the LV600S's own, read by the page only
    assert keys - set(ROLES) == set()


def test_roles_are_complete() -> None:
    for role in ROLES.values():
        assert role.kinds and set(role.kinds) <= set(KINDS), role.key
        assert role.section in SECTIONS, role.key
        assert role.meaning.endswith("."), role.key
        assert role.domain, role.key


def test_domains() -> None:
    assert ROLES["fan.fan"].domain == "fan"
    assert ROLES["text_sensor.model"].domain == "sensor"
    assert ROLES["datetime.auto_clean_time"].domain == "time"
    assert ROLES["humidifier.humidifier"].domain == "humidifier"
    assert ROLES["update.firmware"].domain == "update"
    assert ROLES["climate.climate"].domain == "climate"


def test_levoit_only_roles_are_not_mappable() -> None:
    for key in ("select.auto_mode", "switch.quiet_period", "text_sensor.mcu_version"):
        assert not ROLES[key].mappable
        assert ROLES[key] not in roles_of(PURIFIER, mappable_only=True)
    assert ROLES["switch.self_clean"] in roles_of(PURIFIER, mappable_only=True)
    assert ROLES["sensor.pm25"] not in roles_of(HUMIDIFIER)


def test_required_roles() -> None:
    for kind, options in REQUIRED.items():
        for option in options:
            assert all(kind in ROLES[key].kinds for key in option), option
    assert missing_required(PURIFIER, {"fan.fan": "fan.a"}) == ()
    assert missing_required(PURIFIER, {"sensor.pm25": "sensor.a"}) == ("fan.fan",)
    assert missing_required(HUMIDIFIER, {"humidifier.humidifier": "humidifier.a"}) == ()
    target = {"number.humidity_target": "number.t"}
    assert missing_required(HUMIDIFIER, {"fan.humidifier": "fan.h", **target}) == ()
    assert missing_required(HUMIDIFIER, {"fan.fan": "fan.s6000", **target}) == ()
    assert missing_required(HUMIDIFIER, {"fan.humidifier": "fan.h"}) == ("number.humidity_target",)
    assert missing_required(HUMIDIFIER, {}) == ("humidifier.humidifier",)


def test_thermostat_roles() -> None:
    """A climate entity, or a reading and a target; no purifier or humidifier role."""
    assert missing_required(THERMOSTAT, {"climate.climate": "climate.den"}) == ()
    reading = {"sensor.current_temperature": "sensor.den_temperature"}
    assert missing_required(THERMOSTAT, {**reading, "number.target_temperature": "n"}) == ()
    assert missing_required(THERMOSTAT, {**reading, "sensor.target_temperature": "s"}) == ()
    assert missing_required(THERMOSTAT, reading) == ("sensor.target_temperature",)
    assert missing_required(THERMOSTAT, {}) == ("climate.climate",)
    keys = {r.key for r in roles_of(THERMOSTAT)}
    assert {"switch.child_lock", "sensor.humidity", "sensor.valve_position"} <= keys
    assert "fan.fan" not in keys
    assert "sensor.temperature" not in keys  # its reading is sensor.current_temperature
    assert all(r.mappable for r in roles_of(THERMOSTAT))
    assert "climate.climate" not in {r.key for r in roles_of(PURIFIER)}


def test_options() -> None:
    """Per kind; flags off by default, the rest one of their values."""
    assert [o.key for o in options_of(PURIFIER)] == ["top_speed_turbo", "timer_needs_power"]
    assert [o.key for o in options_of(THERMOSTAT)] == ["type", "room_level", "target_step"]
    assert default_options(PURIFIER, {"top_speed_turbo"}) == {
        "top_speed_turbo": True,
        "timer_needs_power": False,
    }
    assert default_options(THERMOSTAT, {"room_level"}) == {
        "type": "heating",
        "room_level": True,
        "target_step": None,
    }
    for option in OPTIONS.values():
        assert option.kinds and set(option.kinds) <= set(KINDS), option.key
        assert option.takes(option.default), option.key
        assert option.meaning.endswith("."), option.key
    assert OPTIONS["type"].takes("ac")
    assert not OPTIONS["type"].takes("cool")
    assert OPTIONS["target_step"].takes(0.5)
    assert not OPTIONS["target_step"].takes(True)  # True == 1, but no step
    assert not OPTIONS["room_level"].takes(1)


def test_features() -> None:
    for feature in FEATURES.values():
        assert feature.main
        for key in feature.roles:
            assert set(feature.kinds) <= set(ROLES[key].kinds), key
            if feature.mappable:
                assert ROLES[key].mappable, key
    assert not FEATURES["quiet"].mappable
    controls = {"fan.fan": "fan.a", "switch.self_clean": "switch.a", "number.vent_angle": "n"}
    assert features_of(PURIFIER, controls) == ["self_clean", "vent_angle"]
    assert features_of(HUMIDIFIER, {"binary_sensor.update_available": "b"}) == ["firmware"]
    controls = {"climate.climate": "c", "switch.child_lock": "s", "binary_sensor.window_open": "w"}
    assert features_of(THERMOSTAT, controls) == ["window_detection", "child_lock"]
    # the child lock is a section of its own for a thermostat only
    assert features_of(PURIFIER, {"fan.fan": "f", "switch.child_lock": "s"}) == []


def test_the_doc_is_made_from_the_code() -> None:
    assert DOC.read_text(encoding="utf-8") == markdown(), "run: python -m scripts.contract_doc"
