"""Sensors of each room: its level and air quality, its values and its AQI.

Its combined value of each sensor type it has (PM1, PM2.5, PM10, AQI index,
temperature, humidity, pressure, CO2, VOC), its purifiers' total CADR, and
its own AQI (0-500, from PM2.5 and PM10), so Home Assistant keeps their
history. Those are added when the room gets a sensor of that type and
removed when it has none any more. The level and air quality exist while the
room has a purifier; its heating (heating, cooling, idle or off) while it
has a thermostat or an A/C unit.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import (
    ATTR_UNIT_OF_MEASUREMENT,
    CONCENTRATION_MICROGRAMS_PER_CUBIC_METER,
    CONCENTRATION_PARTS_PER_BILLION,
    CONCENTRATION_PARTS_PER_MILLION,
    PERCENTAGE,
    UnitOfVolumeFlowRate,
)
from homeassistant.core import HomeAssistant

from .room_entity import RoomEntity, async_sync_per_room, has_purifier
from .rooms import CADR, ROOM_AQI
from .rooms_logic import (
    AQI,
    CO2,
    HEATING_STATES,
    HUMIDITY,
    PM1,
    PM10,
    PM25,
    PRESSURE,
    TEMPERATURE,
    VOC,
)
from .schedules import (
    STATE_FOLLOWING,
    STATE_OFF,
    STATE_OVERRIDDEN,
    STATE_PAUSED,
    settings_code,
)
from .schedules_logic import GROUPS

if TYPE_CHECKING:
    from collections.abc import Callable

    from homeassistant.helpers.entity import Entity
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .rooms import RoomManager

PARALLEL_UPDATES = 0

HEATING = "heating"  # the room's heating sensor
SCHEDULE = "schedule"  # the room's schedule sensor
SCHEDULE_STATES = (STATE_OFF, STATE_FOLLOWING, STATE_OVERRIDDEN, STATE_PAUSED)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the level and air quality per room, and its values as it gets them."""
    entry.async_on_unload(
        async_sync_per_room(entry.runtime_data.rooms, async_add_entities, "sensor", _wanted)
    )


def _wanted(manager: RoomManager, room_id: str) -> dict[str, Callable[[], Entity]]:
    """A room's sensors as it should have them now."""
    wanted: dict[str, Callable[[], Entity]] = {
        SCHEDULE: lambda: RoomScheduleSensor(manager, room_id)
    }
    if has_purifier(manager, room_id):
        wanted["level"] = lambda: RoomLevelSensor(manager, room_id)
        wanted["air_quality"] = lambda: RoomAirQualitySensor(manager, room_id)
    if manager.has_heating(room_id):
        wanted[HEATING] = lambda: RoomHeatingSensor(manager, room_id)
    for key in manager.value_types(room_id):
        if key == ROOM_AQI:
            wanted[key] = lambda: RoomAqiSensor(manager, room_id)
        elif key in ROOM_VALUES:
            wanted[key] = lambda key=key: RoomValueSensor(manager, room_id, key)
    return wanted


def _pm(key: str, device_class: SensorDeviceClass) -> SensorEntityDescription:
    return SensorEntityDescription(
        key=key,
        translation_key=f"group_{key}",
        device_class=device_class,
        native_unit_of_measurement=CONCENTRATION_MICROGRAMS_PER_CUBIC_METER,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    )


# the unit of temperature, pressure and VOC is their sensors'
ROOM_VALUES: dict[str, SensorEntityDescription] = {
    PM1: _pm(PM1, SensorDeviceClass.PM1),
    PM25: _pm(PM25, SensorDeviceClass.PM25),
    PM10: _pm(PM10, SensorDeviceClass.PM10),
    # the Levoit level 1-4, not the 0-500 AQI device class
    AQI: SensorEntityDescription(
        key=AQI,
        translation_key="group_aqi",
        icon="mdi:air-filter",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        # the purifiers' own AQI, one more input of the room's Air quality: off
        # until someone turns it on (the room's US AQI stays)
        entity_registry_enabled_default=False,
    ),
    TEMPERATURE: SensorEntityDescription(
        key=TEMPERATURE,
        translation_key="room_temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
    ),
    HUMIDITY: SensorEntityDescription(
        key=HUMIDITY,
        translation_key="room_humidity",
        device_class=SensorDeviceClass.HUMIDITY,
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    PRESSURE: SensorEntityDescription(
        key=PRESSURE,
        translation_key="room_pressure",
        device_class=SensorDeviceClass.PRESSURE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    CO2: SensorEntityDescription(
        key=CO2,
        translation_key="room_co2",
        device_class=SensorDeviceClass.CO2,
        native_unit_of_measurement=CONCENTRATION_PARTS_PER_MILLION,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    VOC: SensorEntityDescription(
        key=VOC,
        translation_key="room_voc",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    CADR: SensorEntityDescription(
        key=CADR,
        translation_key="group_cadr",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
}
# types that take their unit from their sensors
UNIT_FROM_SENSORS = (TEMPERATURE, PRESSURE, VOC)
VOC_DEVICE_CLASSES = {
    CONCENTRATION_MICROGRAMS_PER_CUBIC_METER: SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS,
    CONCENTRATION_PARTS_PER_BILLION: SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
    CONCENTRATION_PARTS_PER_MILLION: SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
}


class RoomLevelSensor(RoomEntity, SensorEntity):
    """A room's level: 1-4, or 0 while it lets go (no sensor value, Manual, off).

    What the purifiers do: the profile's level for the air quality.
    """

    _platform_domain = "sensor"

    _attr_translation_key = "group_level"
    _attr_icon = "mdi:air-purifier"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "level")

    @property
    def native_value(self) -> int | None:
        """The level."""
        return self.room_state["level"] if self.room is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Status, mode, why, the worst sensor and the purifiers in control."""
        if self.room is None:
            return None
        state = self.room_state
        return {
            "status": state["status"],
            "mode": state["aq_mode"],
            "sensor_level": state["sensor_level"],
            "reason": state["reason"],
            "worst_sensor": state["worst"],
            "members_in_control": [m["entity_id"] for m in state["members"] if m["in_control"]],
        }


class RoomAirQualitySensor(RoomEntity, SensorEntity):
    """A room's air quality, 0-3: its worst sensor type on the room's thresholds.

    In the words of the room's AQI source: 0 good, 1 moderate, 2 unhealthy for
    sensitive groups, 3 unhealthy (calculated); or very good, good, moderate,
    poor (the AQI index).

    Unlike the level, no hold time, no rising-fast jump and no profile, and it
    reads the same in Manual or with the room off.
    """

    _platform_domain = "sensor"

    _attr_translation_key = "group_air_quality"
    _attr_icon = "mdi:air-filter"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "air_quality")

    @property
    def native_value(self) -> int | None:
        """0-3; unknown while no sensor has a number."""
        return self.room_state["air_quality"] if self.room is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The worst sensor and each sensor's level."""
        if self.room is None:
            return None
        state = self.room_state
        level = state["air_quality"]
        return {
            "quality": state.get("air_quality_word") if level is not None else None,
            "worst_sensor": state["air_quality_sensor"],
            "sensor_levels": state["air_quality_levels"],
        }


class RoomValueSensor(RoomEntity, SensorEntity):
    """A room's combined value of one sensor type, or its total CADR.

    The type's sensors combined as the room says (highest, average, median or
    lowest), with their min, max and average. CADR is the sum of its
    purifiers'.
    """

    _platform_domain = "sensor"

    def __init__(self, manager: RoomManager, room_id: str, key: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, key)
        self.entity_description = ROOM_VALUES[key]

    @property
    def _value(self) -> dict[str, Any] | None:
        if self.room is None:
            return None
        state = self.room_state
        if self.entity_description.key == CADR:
            return state["cadr"]
        return state["values"].get(self.entity_description.key)

    @property
    def _source_unit(self) -> str | None:
        """The unit of the type's first sensor that has one."""
        config = self.room
        if config is None:
            return None
        for sensor in config.sensors:
            if sensor.type != self.entity_description.key:
                continue
            if sensor.attribute:
                # a climate entity's reading is in Home Assistant's unit
                if self.entity_description.key == TEMPERATURE:
                    return self.hass.config.units.temperature_unit
                continue
            if (state := self.hass.states.get(sensor.entity_id)) and (
                unit := state.attributes.get(ATTR_UNIT_OF_MEASUREMENT)
            ):
                return unit
        return None

    @property
    def native_unit_of_measurement(self) -> str | None:
        """The description's unit, or its sensors' (temperature, pressure, VOC)."""
        if self.entity_description.key in UNIT_FROM_SENSORS:
            return self._source_unit
        return self.entity_description.native_unit_of_measurement

    @property
    def device_class(self) -> SensorDeviceClass | None:
        """VOC: by its unit (a VOC index has none)."""
        if self.entity_description.key == VOC:
            return VOC_DEVICE_CLASSES.get(self._source_unit or "")
        return self.entity_description.device_class

    @property
    def available(self) -> bool:
        """Available while one of its sensors has a number."""
        value = self._value
        return super().available and value is not None and value["value"] is not None

    @property
    def native_value(self) -> float | None:
        """The combined value."""
        value = self._value
        return round(value["value"], 2) if value and value["value"] is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """How it is combined, from which sensors and how many, their spread, and its level."""
        value = self._value
        if value is None:
            return None
        if self.entity_description.key == CADR:
            return {"sensors": value["sensors"], "count": len(value["sensors"])}
        attributes = {
            "combine": value["how"],
            "sensors": value["sensors"],
            "count": len(value["sensors"]),
            "min": round(value["min"], 2),
            "max": round(value["max"], 2),
            "avg": round(value["avg"], 2),
        }
        if value["level"] is not None:
            attributes["level"] = value["level"]
        return attributes


class RoomAqiSensor(RoomEntity, SensorEntity):
    """A room's US AQI, 0-500, from its PM2.5 and PM10 over the last 10 minutes."""

    _platform_domain = "sensor"

    _attr_translation_key = "room_aqi"
    _attr_device_class = SensorDeviceClass.AQI
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, ROOM_AQI)

    @property
    def _aqi(self) -> dict[str, Any] | None:
        return self.room_state["aqi"] if self.room is not None else None

    @property
    def available(self) -> bool:
        """Available while the room has a PM2.5 or PM10 value."""
        return super().available and self._aqi is not None

    @property
    def native_value(self) -> int | None:
        """The AQI."""
        return aqi["value"] if (aqi := self._aqi) else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Its category, main pollutant and each pollutant's own AQI."""
        if (aqi := self._aqi) is None:
            return None
        return {key: value for key, value in aqi.items() if key != "value"}


class RoomHeatingSensor(RoomEntity, SensorEntity):
    """A room's heating, shown only: heating, cooling, idle or off.

    Heating while its main thermostat heats, cooling while an A/C unit cools.
    Its attributes: the main thermostat's target and reading, its override,
    and each A/C unit's mode and target.
    """

    _platform_domain = "sensor"

    _attr_translation_key = "room_heating"
    _attr_device_class = SensorDeviceClass.ENUM

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, HEATING)
        self._attr_options = list(HEATING_STATES)

    @property
    def _heating(self) -> dict[str, Any] | None:
        return self.room_state.get("heating") if self.room is not None else None

    @property
    def available(self) -> bool:
        """Available while one of its thermostats reports."""
        heating = self._heating
        return super().available and heating is not None and heating["state"] is not None

    @property
    def native_value(self) -> str | None:
        """Heating, cooling, idle or off."""
        return heating["state"] if (heating := self._heating) else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The target, reading and override of the main thermostat, and the A/C units."""
        if (heating := self._heating) is None:
            return None
        main = heating["thermostat"]
        return {
            "target": heating["target"],
            "target_low": heating["target_low"],
            "target_high": heating["target_high"],
            "current": heating["current"],
            "override": heating["override"],
            "override_until": heating["override_until"],
            "thermostat": main["device_id"] if main else None,
            "ac_units": [
                {
                    "device_id": unit["device_id"],
                    "name": unit["title"],
                    "mode": unit["mode"],
                    "action": unit["action"],
                    "target": unit["target"],
                }
                for unit in heating["ac_units"]
            ],
        }


class RoomScheduleSensor(RoomEntity, SensorEntity):
    """What a room's schedule does: off, following, overridden or paused.

    Flat attributes, for wall screens: per group (`purifiers`,
    `humidifiers`) its setting now and next as one word (off, manual_2,
    quiet, normal, fast, auto_45), when the next one starts, and whether a
    change on the room overrides the schedule, until when. Times are local
    ISO text: characters 11-16 are the time of day (HH:MM). The condition
    the room is in now, by its cell: `condition_window` (open, closed) and
    `condition_presence` (occupied, empty), None where it names neither or
    the slot's own settings apply.
    """

    _platform_domain = "sensor"

    _attr_translation_key = "room_schedule"
    _attr_device_class = SensorDeviceClass.ENUM

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, SCHEDULE)
        self._attr_options = list(SCHEDULE_STATES)

    @property
    def _status(self) -> dict[str, Any] | None:
        return self._manager.schedules.status(self._room_id) if self.room is not None else None

    @property
    def native_value(self) -> str | None:
        """Off, following, overridden or paused."""
        return status["state"] if (status := self._status) else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The slot's end, the next change, the pause, and per group its setting and override."""
        if (status := self._status) is None or status["state"] == STATE_OFF:
            return None
        attributes: dict[str, Any] = {
            "slot_end": status["slot_end"],
            "next_start": status["next_start"],
            "paused_until": status["paused_until"],
            "condition_window": (status.get("condition") or {}).get("window"),
            "condition_presence": (status.get("condition") or {}).get("presence"),
        }
        for group in GROUPS:
            info = status[group]
            attributes[group] = settings_code(info["setting"])
            attributes[f"{group}_next"] = settings_code(info["next"])
            attributes[f"{group}_next_start"] = info["next_start"]
            attributes[f"{group}_override"] = info["overridden"]
            attributes[f"{group}_override_until"] = info["override_until"]
        return attributes
