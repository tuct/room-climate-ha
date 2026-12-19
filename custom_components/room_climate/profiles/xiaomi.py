"""The xiaomi profile: Xiaomi purifiers and humidifiers on Home Assistant's Xiaomi Home (miio).

Written from Home Assistant core's `xiaomi_miio` integration as it names
things:

* devices: manufacturer "Xiaomi", model = the miio model ("zhimi.airp.mb5"
  ...), the MAC address as a connection;
* the purifier's fan and the humidifier entity carry no translation key,
  so they are found by their domain; each other entity carries its key as
  translation key (`filter_life_remaining`, `child_lock`, `led` ...), the
  temperature, humidity and PM10 sensors only their device class;
* unique ids are `<key>_<device id>`: the key comes first, so they are not
  matched.

The models are const.py's purifier (with the Air Fresh units) and humidifier
lists; its pedestal fans stay out. No model of ours: no photo.

Not mapped, as they mean the opposite of the role or need a conversion:
* `buzzer` (on: it beeps) is no `switch.mute`;
* `water_tank_detached` is on while the tank is in place (connectivity), the
  opposite of `binary_sensor.tank_removed`;
* `tvoc` is in µg/m³, not the 1-500 index of `sensor.tvoc`.
"""

from __future__ import annotations

from ..const import KIND_HUMIDIFIER, KIND_PURIFIER, SOURCE_XIAOMI
from .rules import Match, ModelSpec, ProfileSpec

_PURIFIER = ModelSpec(KIND_PURIFIER)
_HUMIDIFIER = ModelSpec(KIND_HUMIDIFIER)

# xiaomi_miio const.py: MODELS_PURIFIER_MIOT + MODELS_PURIFIER_MIIO (with the Air Fresh units)
PURIFIERS = (
    "zhimi.airpurifier.ma4",
    "zhimi.airpurifier.mb4",
    "zhimi.airp.mb4a",
    "zhimi.airpurifier.mb3",
    "zhimi.airpurifier.va1",
    "zhimi.airpurifier.vb2",
    "zhimi.airpurifier.rma1",
    "zhimi.airp.rmb1",
    "zhimi.airp.mb5",
    "zhimi.airp.vb4",
    "zhimi.airpurifier.za1",
    "zhimi.airpurifier.v1",
    "zhimi.airpurifier.v2",
    "zhimi.airpurifier.v3",
    "zhimi.airpurifier.v5",
    "zhimi.airpurifier.v6",
    "zhimi.airpurifier.v7",
    "zhimi.airpurifier.m1",
    "zhimi.airpurifier.m2",
    "zhimi.airpurifier.ma1",
    "zhimi.airpurifier.ma2",
    "zhimi.airpurifier.sa1",
    "zhimi.airpurifier.sa2",
    "zhimi.airpurifier.mc1",
    "zhimi.airpurifier.mc2",
    "dmaker.airfresh.a1",
    "zhimi.airfresh.va2",
    "zhimi.airfresh.va4",
    "dmaker.airfresh.t2017",
)
# MODELS_HUMIDIFIER_MIOT + MODELS_HUMIDIFIER_MIIO + MODELS_HUMIDIFIER_MJJSQ
HUMIDIFIERS = (
    "zhimi.humidifier.ca4",
    "zhimi.humidifier.v1",
    "zhimi.humidifier.ca1",
    "zhimi.humidifier.cb1",
    "deerma.humidifier.jsq",
    "deerma.humidifier.jsq1",
    "deerma.humidifier.mjjsq",
)

XIAOMI = ProfileSpec(
    source=SOURCE_XIAOMI,
    version=1,
    integration="xiaomi_miio",
    manufacturer="Xiaomi",
    models={
        **dict.fromkeys(PURIFIERS, _PURIFIER),
        **dict.fromkeys(HUMIDIFIERS, _HUMIDIFIER),
    },
    roles={
        "fan.fan": (Match("fan"),),
        # "aqi" is the PM2.5 reading (device class pm25) on most purifiers
        "sensor.pm25": (
            Match("sensor", translation_key="aqi"),
            Match("sensor", device_class="pm25"),
        ),
        "sensor.pm10": (Match("sensor", device_class="pm10"),),
        "sensor.temperature": (Match("sensor", device_class="temperature"),),
        "sensor.ambient_light": (Match("sensor", device_class="illuminance"),),
        "sensor.filter_life_left": (
            Match("sensor", translation_key="filter_life_remaining"),
            Match("sensor", translation_key="dust_filter_life_remaining"),
        ),
        "button.reset_filter_stats": (Match("button", translation_key="reset_dust_filter"),),
        "number.timer": (Match("number", translation_key="delay_off_countdown"),),
        "switch.display": (
            Match("switch", translation_key="display"),
            Match("switch", translation_key="led"),
        ),
        "switch.child_lock": (Match("switch", translation_key="child_lock"),),
    },
    humidifier_roles={
        "humidifier.humidifier": (Match("humidifier"),),
        "sensor.humidity": (Match("sensor", device_class="humidity"),),
        "binary_sensor.water_tank_empty": (Match("binary_sensor", translation_key="no_water"),),
        "sensor.water_level": (Match("sensor", translation_key="water_level"),),
    },
)
