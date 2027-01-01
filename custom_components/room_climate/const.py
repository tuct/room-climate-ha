"""Constants for Room Climate."""

from __future__ import annotations

from datetime import timedelta
from typing import Final

DOMAIN: Final = "room_climate"

KIND_PURIFIER: Final = "purifier"
KIND_HUMIDIFIER: Final = "humidifier"
KIND_THERMOSTAT: Final = "thermostat"  # radiator valves, room thermostats, A/C units

# Profiles: how a device became one of ours
SOURCE_LEVOIT_ESPHOME: Final = "levoit_esphome"
SOURCE_LEVOIT_VESYNC: Final = "levoit_vesync"  # Levoit units on HA's VeSync
SOURCE_XIAOMI: Final = "xiaomi"  # Xiaomi units on HA's Xiaomi Home (miio)
SOURCE_BOSCH_SHC: Final = "bosch_shc"  # Bosch Smart Home rooms on HA's Bosch SHC
SOURCE_MAPPED: Final = "mapped"  # mapped by hand, from the device store
SOURCE_CLIMATE: Final = "climate"  # any climate entity, as a thermostat

# The ESPHome integration, and Levoit ESPHome, which gets Levoit units onto
# ESPHome. Room Climate imports neither; it reads the registries and, when
# Levoit ESPHome is installed, calls its services.
ESPHOME_DOMAIN: Final = "esphome"
LEVOIT_DOMAIN: Final = "levoit_esphome"
# Levoit ESPHome's service with the entity names from each device's Device
# Builder config (renamed entities), keyed by MAC address
LEVOIT_SERVICE_ENTITY_NAMES: Final = "entity_names"
# Levoit ESPHome's service with its stored purifier groups (0.15.0 and later),
# read once on the first start to make rooms of them
LEVOIT_SERVICE_PURIFIER_GROUPS: Final = "purifier_groups"

# `model:` values of tuct/levoit's levoit component (VALID_MODELS in
# components/levoit/__init__.py). The `model` text sensor is recognised by
# its state being one of these; add new models here when the component gets
# them.
LEVOIT_MODELS: Final = frozenset(
    {
        "CLASSIC300S",
        "CORE200S",
        "CORE300S",
        "CORE400S",
        "CORE600S",
        "ELEVA300X",
        "EVERESTAIR",
        "LV600S",
        "NEOCLASSIC650S",
        "OASISMIST450S",
        "SPROUT",
        "SUPERIOR6000S",
        "VITAL100S",
        "VITAL200S",
        "VITALPETPRO",
    }
)
# tuct/levoit's philips component. Its devices report their model too; they
# are not ours yet (see docs/design/devices.md, Philips), so they are skipped.
PHILIPS_MODELS: Final = frozenset({"AC0650", "AC0651", "AC0950", "AC0951"})

# The humidifiers among them: a humidifier entity each, never a purifier (the
# Superior 6000S's fan is named "Fan", like a purifier's).
HUMIDIFIER_MODELS: Final = frozenset(
    {"CLASSIC300S", "LV600S", "NEOCLASSIC650S", "OASISMIST450S", "SUPERIOR6000S"}
)

# Look at the registries again this long after the last change to them
RESCAN_DELAY: Final = timedelta(seconds=2)
# and this often anyway (Levoit ESPHome's names can change without one)
RESCAN_INTERVAL: Final = timedelta(minutes=5)

# the entry was set up again: panel subscriptions follow its new index and groups
SIGNAL_INDEX: Final = f"{DOMAIN}_index"

# The entry option: the shipped profiles the user turned off, by source
CONF_DISABLED_PROFILES: Final = "disabled_profiles"
