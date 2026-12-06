"""The levoit_vesync profile: Levoit purifiers and humidifiers on Home Assistant's VeSync.

Written from Home Assistant core's `vesync` integration (pyvesync 3.6) as
it names things:

* devices: manufacturer "VeSync", model = pyvesync's device type
  ("Core300S", "LAP-C401S-WUSR", "LUH-O451S-WEU" ...), no MAC address;
* the fan of a purifier and the humidifier entity of a humidifier carry the
  translation key `vesync` (and the device's bare id as unique id);
* the other entities carry their own translation key (`filter_life`,
  `mist_level`, `water_lacks` ...), the PM, humidity and temperature
  sensors only their device class.

The model types are pyvesync's `device_map.py` lists; a model with a photo
of ours gets our model id. VeSync's tower and pedestal fans are no
purifiers and stay out.

Not mapped yet:
* VeSync's air quality sensor: it reports words (excellent ... poor), not
  the contract's 1-4 level, and waits for conversions;
* `auto_preference` (VeSync's auto mode: default, efficient, quiet): the
  contract's `select.auto_mode` configures Levoit firmware only.
"""

from __future__ import annotations

from ..const import KIND_HUMIDIFIER, KIND_PURIFIER, SOURCE_LEVOIT_VESYNC
from .rules import Match, ModelSpec, ProfileSpec

PURIFIER = KIND_PURIFIER
HUMIDIFIER = KIND_HUMIDIFIER


def _models(kind: str, model: str | None, *types: str) -> dict[str, ModelSpec]:
    spec = ModelSpec(kind, model=model)
    return dict.fromkeys(types, spec)


# pyvesync 3.6 device_map.py: device type -> what it is
MODELS: dict[str, ModelSpec] = {
    # purifiers
    **_models(PURIFIER, "CORE200S", "Core200S", "LAP-C201S-AUSR", "LAP-C202S-WUSR"),
    **_models(
        PURIFIER,
        "CORE300S",
        "Core300S",
        "LAP-C301S-WJP",
        "LAP-C302S-WUSB",
        "LAP-C301S-WAAA",
        "LAP-C302S-WGC",
    ),
    **_models(
        PURIFIER, "CORE400S", "Core400S", "LAP-C401S-WJP", "LAP-C401S-WUSR", "LAP-C401S-WAAA"
    ),
    **_models(PURIFIER, "CORE600S", "Core600S", "LAP-C601S-WUS", "LAP-C601S-WUSR", "LAP-C601S-WEU"),
    **_models(
        PURIFIER,
        "VITAL100S",
        "LAP-V102S-AASR",
        "LAP-V102S-WUS",
        "LAP-V102S-WEU",
        "LAP-V102S-AUSR",
        "LAP-V102S-WJP",
        "LAP-V102S-AJPR",
        "LAP-V102S-AEUR",
    ),
    **_models(
        PURIFIER,
        "VITAL200S",
        "LAP-V201S-AASR",
        "LAP-V201S-WJP",
        "LAP-V201S-WEU",
        "LAP-V201S-WUS",
        "LAP-V201-AUSR",
        "LAP-V201S-AUSR",
        "LAP-V201S-AEUR",
    ),
    **_models(
        PURIFIER,
        "EVERESTAIR",
        "LAP-EL551S-AUS",
        "LAP-EL551S-AEUR",
        "LAP-EL551S-WEU",
        "LAP-EL551S-WUS",
    ),
    **_models(
        PURIFIER,
        "SPROUT",
        "LAP-B851S-WEU",
        "LAP-B851S-WNA",
        "LAP-B851S-AEUR",
        "LAP-B851S-AUS",
        "LAP-B851S-WUS",
        "LAP-BAY-MAX01S",
    ),
    **_models(
        PURIFIER,
        "VITALPETPRO",
        "LAP-P501S-WUSR",
        "LAP-P501S-AUSR",
        "LAP-P501S-AUKR",
        "LAP-P501S-AJPR",
        "LAP-P501S-AASR",
    ),
    **_models(PURIFIER, "ELEVA300X", "LAP-C341S-WUSZ", "LAP-C341S-WEU"),
    # purifiers without a model of ours: LV-PUR131S, Vital Pet, Eleva 500X
    **_models(PURIFIER, None, "LV-PUR131S", "LV-RH131S-WM", "LV-RH131S", "LAP-P201S-WUS"),
    **_models(PURIFIER, None, "LAP-C511S-WUS"),
    # humidifiers
    **_models(HUMIDIFIER, "CLASSIC300S", "Classic300S", "LUH-A601S-WUSB", "LUH-A601S-AUSW"),
    **_models(
        HUMIDIFIER,
        "LV600S",
        "LUH-A602S-WUSR",
        "LUH-A602S-WUS",
        "LUH-A602S-WEUR",
        "LUH-A602S-WEU",
        "LUH-A602S-WJP",
        "LUH-A602S-WUSC",
        "LUH-A603S-WUS",
    ),
    **_models(HUMIDIFIER, "OASISMIST450S", "LUH-O451S-WEU", "LUH-O451S-WUS", "LUH-O451S-WUSR"),
    **_models(
        HUMIDIFIER,
        "SUPERIOR6000S",
        "LEH-S601S-WUS",
        "LEH-S601S-WUSR",
        "LEH-S601S-WEUR",
        "LEH-S602S-WUS",
    ),
    # humidifiers without a model of ours: Classic 200S, Dual 200S, OasisMist
    # 600S and 1000S, Sprout Humidifier
    **_models(
        HUMIDIFIER,
        None,
        "Classic200S",
        "Dual200S",
        "LUH-D301S-WUSR",
        "LUH-D301S-WJP",
        "LUH-D301S-WEU",
        "LUH-D301S-KEUR",
        "LUH-O601S-WUS",
        "LUH-O601S-KUS",
        "LUH-M101S-WUS",
        "LUH-M101S-WUSR",
        "LUH-M101S-WEUR",
        "LEH-B381S-WUS",
        "LEH-B381S-WEU",
    ),
}

LEVOIT_VESYNC = ProfileSpec(
    source=SOURCE_LEVOIT_VESYNC,
    version=1,
    integration="vesync",
    manufacturer="VeSync",
    models=MODELS,
    roles={
        "fan.fan": (Match("fan", translation_key="vesync"),),
        "sensor.pm25": (Match("sensor", device_class="pm25"),),
        "sensor.pm1_0": (Match("sensor", device_class="pm1"),),
        "sensor.pm10": (Match("sensor", device_class="pm10"),),
        "sensor.tvoc": (Match("sensor", translation_key="voc"),),
        "sensor.temperature": (Match("sensor", device_class="temperature"),),
        "sensor.filter_life_left": (
            Match("sensor", translation_key="filter_life"),
            Match("sensor", translation_key="hepa_filter_life"),
        ),
        "button.reset_filter_stats": (Match("button", translation_key="reset_filter"),),
        "switch.display": (Match("switch", translation_key="display"),),
        "switch.child_lock": (Match("switch", translation_key="child_lock"),),
        "switch.light_detect": (Match("switch", translation_key="light_detection"),),
        "select.nightlight": (Match("select", translation_key="night_light_level"),),
        "update.firmware": (Match("update", device_class="firmware"),),
    },
    humidifier_roles={
        "humidifier.humidifier": (Match("humidifier", translation_key="vesync"),),
        "number.mist_level": (Match("number", translation_key="mist_level"),),
        "number.warm_level": (Match("number", translation_key="warm_mist_level"),),
        "sensor.humidity": (Match("sensor", device_class="humidity"),),
        "binary_sensor.water_tank_empty": (Match("binary_sensor", translation_key="water_lacks"),),
        "binary_sensor.tank_removed": (
            Match("binary_sensor", translation_key="water_tank_lifted"),
        ),
        "switch.auto_off": (Match("switch", translation_key="auto_off_config"),),
        "switch.auto_dry_power_off": (Match("switch", translation_key="drying_mode_power_off"),),
        "light.nightlight": (Match("light", translation_key="nightlight"),),
    },
)
