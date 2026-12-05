"""Sensors of each purifier group: its level and air quality, and its values.

Its combined value of each sensor type it has (PM1, PM2.5, PM10, AQI index)
and its purifiers' total CADR, so Home Assistant keeps their history. Those
are added when the group gets a sensor of that type and removed when it has
none any more.
"""

from __future__ import annotations

from collections.abc import Callable
from functools import partial
from typing import TYPE_CHECKING, Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import CONCENTRATION_MICROGRAMS_PER_CUBIC_METER, UnitOfVolumeFlowRate
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN
from .group_entity import GroupEntity, async_add_per_group
from .groups import CADR, SIGNAL_GROUPS, signal_group
from .groups_logic import AQI, PM1, PM10, PM25

if TYPE_CHECKING:
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .groups import GroupManager

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up level and air quality per group, and its values as it gets them."""
    manager = entry.runtime_data.groups
    entry.async_on_unload(
        async_add_per_group(
            manager,
            async_add_entities,
            lambda manager, group_id: [
                GroupLevelSensor(manager, group_id),
                GroupAirQualitySensor(manager, group_id),
            ],
        )
    )
    entry.async_on_unload(_async_add_group_values(hass, manager, async_add_entities))


GROUP_VALUES: dict[str, SensorEntityDescription] = {
    PM1: SensorEntityDescription(
        key=PM1,
        translation_key="group_pm1",
        device_class=SensorDeviceClass.PM1,
        native_unit_of_measurement=CONCENTRATION_MICROGRAMS_PER_CUBIC_METER,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    PM25: SensorEntityDescription(
        key=PM25,
        translation_key="group_pm25",
        device_class=SensorDeviceClass.PM25,
        native_unit_of_measurement=CONCENTRATION_MICROGRAMS_PER_CUBIC_METER,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    PM10: SensorEntityDescription(
        key=PM10,
        translation_key="group_pm10",
        device_class=SensorDeviceClass.PM10,
        native_unit_of_measurement=CONCENTRATION_MICROGRAMS_PER_CUBIC_METER,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    # the Levoit level 1-4, not the 0-500 AQI device class
    AQI: SensorEntityDescription(
        key=AQI,
        translation_key="group_aqi",
        icon="mdi:air-filter",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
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


@callback
def _async_add_group_values(
    hass: HomeAssistant,
    manager: GroupManager,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> Callable[[], None]:
    """Per group, one sensor per value it has; added and removed as that changes."""
    added: dict[str, set[str]] = {}  # group id -> value keys with an entity
    unsubs: dict[str, CALLBACK_TYPE] = {}

    @callback
    def _sync(group_id: str) -> None:
        wanted = set(manager.value_types(group_id))
        have = added.setdefault(group_id, set())
        if new := [k for k in GROUP_VALUES if k in wanted and k not in have]:
            have.update(new)
            async_add_entities(GroupValueSensor(manager, group_id, k) for k in new)
        if gone := have - wanted:
            have.difference_update(gone)
            ent_reg = er.async_get(hass)
            for key in gone:
                if entity_id := ent_reg.async_get_entity_id(
                    "sensor", DOMAIN, f"group_{group_id}_{key}"
                ):
                    ent_reg.async_remove(entity_id)

    @callback
    def _groups_changed() -> None:
        for group_id in manager.groups:
            if group_id not in unsubs:
                unsubs[group_id] = async_dispatcher_connect(
                    hass, signal_group(group_id), partial(_sync, group_id)
                )
                _sync(group_id)
        # a deleted group's entities go with its device
        for group_id in [g for g in unsubs if g not in manager.groups]:
            unsubs.pop(group_id)()
            added.pop(group_id, None)

    _groups_changed()
    unsub_added = async_dispatcher_connect(hass, SIGNAL_GROUPS, _groups_changed)
    unsub_list = manager.async_add_listener(_groups_changed)

    @callback
    def _unsub() -> None:
        unsub_added()
        unsub_list()
        for unsub in unsubs.values():
            unsub()
        unsubs.clear()

    return _unsub


class GroupLevelSensor(GroupEntity, SensorEntity):
    """A purifier group's level: 1-4, or 0 while it lets go (no sensor value, paused)."""

    _attr_translation_key = "group_level"
    _attr_icon = "mdi:air-purifier"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, manager: GroupManager, group_id: str) -> None:
        """Initialize."""
        super().__init__(manager, group_id, "level")

    @property
    def native_value(self) -> int | None:
        """The level."""
        return self.group_state["level"] if self.purifier_group is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Status, why, the worst sensor and the members in control."""
        if self.purifier_group is None:
            return None
        state = self.group_state
        return {
            "status": state["status"],
            "reason": state["reason"],
            "worst_sensor": state["worst"],
            "members_in_control": [m["entity_id"] for m in state["members"] if m["in_control"]],
        }


class GroupAirQualitySensor(GroupEntity, SensorEntity):
    """A purifier group's air quality, 1-4: its worst sensor type on the group's thresholds.

    Unlike the level, no hold time and no rising-fast jump, and it reads the
    same in Manual or with the group off.
    """

    _attr_translation_key = "group_air_quality"
    _attr_icon = "mdi:air-filter"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, manager: GroupManager, group_id: str) -> None:
        """Initialize."""
        super().__init__(manager, group_id, "air_quality")

    @property
    def native_value(self) -> int | None:
        """1-4; unknown while no sensor has a number."""
        return self.group_state["air_quality"] if self.purifier_group is not None else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The worst sensor and each sensor's level."""
        if self.purifier_group is None:
            return None
        state = self.group_state
        return {
            "worst_sensor": state["air_quality_sensor"],
            "sensor_levels": state["air_quality_levels"],
        }


class GroupValueSensor(GroupEntity, SensorEntity):
    """A purifier group's combined value of one sensor type, or its total CADR.

    The type's sensors combined as the group says (highest, average, median or
    lowest): the value its level comes from. CADR is the sum of its purifiers'.
    """

    def __init__(self, manager: GroupManager, group_id: str, key: str) -> None:
        """Initialize."""
        super().__init__(manager, group_id, key)
        self.entity_description = GROUP_VALUES[key]

    @property
    def _value(self) -> dict[str, Any] | None:
        if self.purifier_group is None:
            return None
        state = self.group_state
        if self.entity_description.key == CADR:
            return state["cadr"]
        return state["values"].get(self.entity_description.key)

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
        """How it is combined, from which sensors, and the level it gives."""
        value = self._value
        if value is None:
            return None
        if self.entity_description.key == CADR:
            return {"sensors": value["sensors"]}
        return {"combine": value["how"], "sensors": value["sensors"], "level": value["level"]}
