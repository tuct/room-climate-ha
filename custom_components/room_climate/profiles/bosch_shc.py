"""The bosch_shc profile: Bosch Smart Home rooms on Home Assistant's Bosch SHC integration.

Written from a real system (a Smart Home Controller with radiator
thermostats II, room thermostats II and window contacts) as Home Assistant
core's `bosch_shc` integration shows it:

* each Bosch room with heating is a device of its own, manufacturer "BOSCH",
  model `ROOM_CLIMATE_CONTROL`, named as the room, with one `climate` entity
  (unique id `roomClimateControl_hz_<n>`): modes auto, heat and off,
  presets none and boost, its `hvac_action`, the room's reading
  (`current_temperature`) and target;
* the radiator thermostats (`TRV_GEN2`, `TRV_GEN2_DUAL`) and room
  thermostats (`RTH2_BAT`, `RTH2_230`) are devices of their own, with
  their temperature, valve position (`valvetappet`), battery, humidity
  and child lock, but no climate entity and nothing that says which room
  they are in.

So a room climate control is the room's main thermostat: room level,
heating (Bosch's cooling, where a room has one, is floor cooling, not an
A/C). Boost is its preset. The radiator thermostats are left out: no target,
and no way to tell their room.
"""

from __future__ import annotations

from ..const import KIND_THERMOSTAT, SOURCE_BOSCH_SHC
from .rules import Match, ModelSpec, ProfileSpec

BOSCH_SHC = ProfileSpec(
    source=SOURCE_BOSCH_SHC,
    version=1,
    integration="bosch_shc",
    manufacturer="Bosch",
    models={
        "ROOM_CLIMATE_CONTROL": ModelSpec(KIND_THERMOSTAT, options=frozenset({"room_level"})),
    },
    roles={"climate.climate": (Match("climate"),)},
)
