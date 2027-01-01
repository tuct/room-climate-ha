"""Humidifiers: one Home Assistant humidifier per Levoit humidifier.

ESPHome has no humidifier entity, so a humidifier's ESPHome device shows its
fan (power, mist level, modes), a target humidity number and a humidity
sensor. This entity puts them together, for Home Assistant's humidifier card,
voice assistants and HomeKit: on / off, the target, the current humidity, the
fan's modes, and whether it is humidifying, drying or idle. It only calls the
ESPHome entities' own services; the device itself is unchanged.

The roles come from the device index, so the entity and the panel always use
the same ESPHome entities.

A new target switches a running unit to the mode that follows it first, as the
app does: Auto on the OasisMist 450S, Humidity on the Superior 6000S and the
LV600S. The Classic 300S and NeoClassic 650S follow the target in Auto and in
Sleep: they stay in either, and go to Auto from Manual. The NeoClassic 650S
takes no target while it is off.

The OasisMist 450S reports an empty tank for about 9 seconds, switches itself
off and then no longer reports it. The entity remembers it in its
`out_of_water` attribute, so the page and the cards can say why it is off.

Moved from Levoit ESPHome with the same unique id (`<mac>-humidifier`), so
the import can hand its registry entry over and keep the entity id.

Each room with a humidifier has one too (RoomHumidifier): on / off is its
humidity control, Manual or Auto its modes, the room's target and humidity.
"""

from __future__ import annotations

import asyncio
import logging
from typing import TYPE_CHECKING, Any, ClassVar

from homeassistant.components.fan import (
    ATTR_PRESET_MODE,
    ATTR_PRESET_MODES,
    DOMAIN as FAN_DOMAIN,
    SERVICE_SET_PRESET_MODE,
)
from homeassistant.components.humidifier import (
    DEFAULT_MAX_HUMIDITY,
    DEFAULT_MIN_HUMIDITY,
    HumidifierAction,
    HumidifierDeviceClass,
    HumidifierEntity,
    HumidifierEntityFeature,
)
from homeassistant.components.number import (
    ATTR_MAX,
    ATTR_MIN,
    ATTR_VALUE,
    DOMAIN as NUMBER_DOMAIN,
    SERVICE_SET_VALUE,
)
from homeassistant.const import (
    ATTR_ENTITY_ID,
    SERVICE_TURN_OFF,
    SERVICE_TURN_ON,
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
)
from homeassistant.core import Event, EventStateChangedData, State, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC, DeviceInfo
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.restore_state import RestoreEntity

from .const import DOMAIN, KIND_HUMIDIFIER
from .room_entity import RoomEntity, async_sync_per_room
from .rooms_logic import HUM_AUTO, HUM_MANUAL, HUM_TARGET, RoomError

if TYPE_CHECKING:
    from collections.abc import Mapping

    from homeassistant.core import HomeAssistant
    from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

    from . import RoomClimateConfigEntry
    from .devices import ClimateDevice, DeviceIndex
    from .rooms import RoomManager

_LOGGER = logging.getLogger(__name__)

PARALLEL_UPDATES = 0

# Model -> the fan presets that run to the target humidity; a unit in another
# one is switched to the first
TARGET_MODES: dict[str, tuple[str, ...]] = {
    "CLASSIC300S": ("Auto", "Sleep"),
    "NEOCLASSIC650S": ("Auto", "Sleep"),
    "OASISMIST450S": ("Auto",),
    "SUPERIOR6000S": ("Humidity",),
    "LV600S": ("Humidity",),
}

# Models whose firmware refuses a target while the unit is off. The cards turn a
# unit on and set its target in a row, so wait this long for it to show on.
TARGET_NEEDS_POWER_MODELS = frozenset({"NEOCLASSIC650S"})
POWER_TIMEOUT = 2.0

# Models that stop reporting the empty tank once they have switched themselves off
REMEMBER_EMPTY_MODELS = frozenset({"OASISMIST450S"})
ATTR_OUT_OF_WATER = "out_of_water"

# controls.py keys
FAN_KEYS = ("fan.fan", "fan.humidifier")
TARGET_KEY = "number.humidity_target"
HUMIDITY_KEY = "sensor.humidity"
HUMIDIFYING_KEY = "binary_sensor.humidifying"
DRYING_KEY = "binary_sensor.dry_active"
TANK_EMPTY_KEY = "binary_sensor.water_tank_empty"
TANK_REMOVED_KEY = "binary_sensor.tank_removed"
FOLLOWED_KEYS = (
    *FAN_KEYS,
    TARGET_KEY,
    HUMIDITY_KEY,
    HUMIDIFYING_KEY,
    DRYING_KEY,
    TANK_EMPTY_KEY,
    TANK_REMOVED_KEY,
)

# How long a new target waits for the mode switch to show before it is sent
MODE_TIMEOUT = 5.0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: RoomClimateConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up a humidifier per humidifier the index finds, now and later."""
    index = entry.runtime_data.index
    added: set[str] = set()

    @callback
    def _add_new() -> None:
        # a device's model, and so its kind, can become known after the device
        new = [
            device
            for device in index.devices.values()
            if device.kind == KIND_HUMIDIFIER and device.mac and device.id not in added
        ]
        if not new:
            return
        added.update(device.id for device in new)
        async_add_entities(RoomClimateHumidifier(index, device) for device in new)

    _add_new()
    entry.async_on_unload(index.async_add_listener(_add_new))
    entry.async_on_unload(
        async_sync_per_room(
            entry.runtime_data.rooms,
            async_add_entities,
            "humidifier",
            lambda manager, room_id: (
                {"humidifier": lambda: RoomHumidifier(manager, room_id)}
                if (config := manager.rooms.get(room_id)) and config.humidifiers
                else {}
            ),
        )
    )


def _float(state: State | None) -> float | None:
    if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
        return None
    try:
        return float(state.state)
    except ValueError:
        return None


class RoomClimateHumidifier(HumidifierEntity, RestoreEntity):
    """A humidifier's fan, target, humidity and activity as one entity."""

    _attr_has_entity_name = True
    _attr_name = None  # the device's name: the humidifier is the device
    _attr_should_poll = False
    _attr_device_class = HumidifierDeviceClass.HUMIDIFIER
    _attr_supported_features = HumidifierEntityFeature.MODES

    def __init__(self, index: DeviceIndex, device: ClimateDevice) -> None:
        """Initialize."""
        mac = device.mac or ""  # only devices with one get a humidifier
        self._index = index
        self._device_id = device.id
        self._controls: Mapping[str, str] = {}
        self._unsub_states: Any = None
        self._out_of_water = False
        self._attr_unique_id = f"{mac}-humidifier"
        # Room Climate's own device, named like the humidifier. The shared MAC
        # connection lists the ESPHome device under "Linked devices".
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, mac)},
            connections={(CONNECTION_NETWORK_MAC, mac)},
            name=device.title,
            manufacturer="Levoit",
            model=device.model,
        )

    @property
    def device(self) -> ClimateDevice | None:
        """The humidifier as the index has it now."""
        return self._index.devices.get(self._device_id)

    async def async_added_to_hass(self) -> None:
        """Follow the index and the ESPHome entities' states."""
        await super().async_added_to_hass()
        self.async_on_remove(self._index.async_add_listener(self._index_updated))
        self.async_on_remove(self._unsubscribe)
        if (last := await self.async_get_last_state()) is not None:
            self._out_of_water = last.attributes.get(ATTR_OUT_OF_WATER) is True
        self._update_controls()
        self._update_water()

    @callback
    def _unsubscribe(self) -> None:
        if self._unsub_states is not None:
            self._unsub_states()
            self._unsub_states = None

    @callback
    def _update_controls(self) -> bool:
        """Take the device's roles from the index; follow the new ones if they changed."""
        device = self.device
        controls = device.controls if device is not None else {}
        if controls == self._controls and self._unsub_states is not None:
            return False
        self._controls = controls
        self._unsubscribe()
        if ids := [controls[key] for key in FOLLOWED_KEYS if key in controls]:
            self._unsub_states = async_track_state_change_event(self.hass, ids, self._state_changed)
        return True

    @callback
    def _index_updated(self) -> None:
        # ESPHome entities registered later or renamed, or the device went offline
        if self._update_controls():
            self._update_water()
        self.async_write_ha_state()

    @callback
    def _state_changed(self, event: Event[EventStateChangedData]) -> None:
        self._update_water()
        self.async_write_ha_state()

    @callback
    def _update_water(self) -> None:
        """Remember an empty tank until the tank is taken out or the unit mists again.

        The sensor going off says nothing: it also does when the unit has
        switched itself off.
        """
        if self._is_on(TANK_REMOVED_KEY) or self._is_on(HUMIDIFYING_KEY):
            self._out_of_water = False
        elif self._is_on(TANK_EMPTY_KEY):
            self._out_of_water = True

    # ---- the ESPHome entities ----

    @property
    def _fan_id(self) -> str | None:
        return next((self._controls[key] for key in FAN_KEYS if key in self._controls), None)

    def _state(self, key: str) -> State | None:
        entity_id = self._fan_id if key == "fan" else self._controls.get(key)
        return self.hass.states.get(entity_id) if entity_id else None

    def _is_on(self, key: str) -> bool:
        state = self._state(key)
        return state is not None and state.state == STATE_ON

    # ---- state ----

    @property
    def available(self) -> bool:
        """Available while the device is in the index and its fan is."""
        fan = self._state("fan")
        return self.device is not None and fan is not None and fan.state != STATE_UNAVAILABLE

    @property
    def is_on(self) -> bool | None:
        """The fan's power."""
        fan = self._state("fan")
        if fan is None or fan.state not in (STATE_ON, STATE_OFF):
            return None
        return fan.state == STATE_ON

    @property
    def current_humidity(self) -> float | None:
        """The humidity sensor."""
        return _float(self._state(HUMIDITY_KEY))

    @property
    def target_humidity(self) -> float | None:
        """The target humidity number."""
        return _float(self._state(TARGET_KEY))

    @property
    def min_humidity(self) -> float:
        """The target number's minimum."""
        target = self._state(TARGET_KEY)
        value = target.attributes.get(ATTR_MIN) if target else None
        return float(value) if isinstance(value, (int, float)) else DEFAULT_MIN_HUMIDITY

    @property
    def max_humidity(self) -> float:
        """The target number's maximum."""
        target = self._state(TARGET_KEY)
        value = target.attributes.get(ATTR_MAX) if target else None
        return float(value) if isinstance(value, (int, float)) else DEFAULT_MAX_HUMIDITY

    @property
    def mode(self) -> str | None:
        """The fan's preset."""
        fan = self._state("fan")
        return fan.attributes.get(ATTR_PRESET_MODE) if fan else None

    @property
    def available_modes(self) -> list[str] | None:
        """The fan's presets."""
        fan = self._state("fan")
        modes = fan.attributes.get(ATTR_PRESET_MODES) if fan else None
        return list(modes) if modes else None

    @property
    def action(self) -> HumidifierAction | None:
        """Off, drying (Superior 6000S), humidifying or idle."""
        if self.is_on is None:
            return None
        if not self.is_on:
            return HumidifierAction.OFF
        if self._is_on(DRYING_KEY):
            return HumidifierAction.DRYING
        humidifying = self._state(HUMIDIFYING_KEY)
        if humidifying is None or humidifying.state not in (STATE_ON, STATE_OFF):
            return None
        if humidifying.state == STATE_ON:
            return HumidifierAction.HUMIDIFYING
        return HumidifierAction.IDLE

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Whether the tank ran empty, on the models that stop reporting it."""
        device = self.device
        if device is None or device.model not in REMEMBER_EMPTY_MODELS:
            return None
        return {ATTR_OUT_OF_WATER: self._out_of_water}

    # ---- control ----

    def _require(self, entity_id: str | None, what: str) -> str:
        if entity_id is None:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="humidifier_entity_missing",
                translation_placeholders={"entity": what},
            )
        return entity_id

    async def _async_fan(self, service: str, **data: Any) -> None:
        fan = self._require(self._fan_id, "fan")
        await self.hass.services.async_call(
            FAN_DOMAIN, service, {ATTR_ENTITY_ID: fan, **data}, blocking=True
        )

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Turn the fan on."""
        await self._async_fan(SERVICE_TURN_ON)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Turn the fan off."""
        await self._async_fan(SERVICE_TURN_OFF)

    async def async_set_mode(self, mode: str) -> None:
        """Set the fan's preset."""
        await self._async_fan(SERVICE_SET_PRESET_MODE, **{ATTR_PRESET_MODE: mode})

    async def async_set_humidity(self, humidity: int) -> None:
        """Set the target; a running unit first goes to the mode that follows it.

        A unit that is off only gets the target, so moving the slider does not
        start it. The NeoClassic 650S refuses it then: say so, instead of
        letting the slider jump back.
        """
        target = self._require(self._controls.get(TARGET_KEY), "target humidity")
        device = self.device
        modes = TARGET_MODES.get(device.model or "", ()) if device else ()
        if (
            device
            and device.model in TARGET_NEEDS_POWER_MODELS
            and not self.is_on
            and not await self._async_wait_on()
        ):
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="humidifier_target_needs_power",
            )
        if (
            modes
            and self.is_on
            and self.mode not in modes
            and modes[0] in (self.available_modes or ())
        ):
            await self._async_switch_mode(modes[0])
        await self.hass.services.async_call(
            NUMBER_DOMAIN,
            SERVICE_SET_VALUE,
            {ATTR_ENTITY_ID: target, ATTR_VALUE: humidity},
            blocking=True,
        )

    async def _async_wait_on(self) -> bool:
        """Wait a moment for a unit that was just turned on to show it."""
        fan = self._require(self._fan_id, "fan")
        turned_on = asyncio.Event()

        @callback
        def _changed(event: Event[EventStateChangedData]) -> None:
            new = event.data["new_state"]
            if new is not None and new.state == STATE_ON:
                turned_on.set()

        unsub = async_track_state_change_event(self.hass, [fan], _changed)
        try:
            async with asyncio.timeout(POWER_TIMEOUT):
                await turned_on.wait()
        except TimeoutError:
            return False
        finally:
            unsub()
        return True

    async def _async_switch_mode(self, mode: str) -> None:
        """Set the preset and wait (a few seconds at most) until the fan shows it."""
        fan = self._require(self._fan_id, "fan")
        switched = asyncio.Event()

        @callback
        def _changed(event: Event[EventStateChangedData]) -> None:
            new = event.data["new_state"]
            if new is not None and new.attributes.get(ATTR_PRESET_MODE) == mode:
                switched.set()

        unsub = async_track_state_change_event(self.hass, [fan], _changed)
        try:
            await self._async_fan(SERVICE_SET_PRESET_MODE, **{ATTR_PRESET_MODE: mode})
            if self.mode != mode:
                async with asyncio.timeout(MODE_TIMEOUT):
                    await switched.wait()
        except TimeoutError:
            _LOGGER.debug(
                "%s: %s did not show mode %s; sending the target anyway",
                self.entity_id,
                fan,
                mode,
            )
        finally:
            unsub()


ROOM_MODES = {HUM_MANUAL: "Manual", HUM_AUTO: "Auto"}


class RoomHumidifier(RoomEntity, HumidifierEntity):
    """A room's humidity as one humidifier: its control, Manual or Auto, its target."""

    _platform_domain = "humidifier"
    # what each humidifier does changes with every level: kept out of the history
    _unrecorded_attributes = frozenset({"names", "modes", "levels", "held_until"})
    _attr_name = None  # the room's name
    # what it is (see RoomFan); its name stays the room's
    _attr_translation_key = "room_humidifier"
    _attr_device_class = HumidifierDeviceClass.HUMIDIFIER
    _attr_supported_features = HumidifierEntityFeature.MODES
    _attr_available_modes: ClassVar[list[str]] = list(ROOM_MODES.values())
    _attr_min_humidity = HUM_TARGET[0]
    _attr_max_humidity = HUM_TARGET[1]

    def __init__(self, manager: RoomManager, room_id: str) -> None:
        """Initialize."""
        super().__init__(manager, room_id, "humidifier")

    @property
    def _humidity(self) -> dict[str, Any] | None:
        return self.room_state["humidity"] if self.room is not None else None

    @property
    def is_on(self) -> bool | None:
        """On while the room controls its humidifiers."""
        room = self.room
        return room.hum_enabled if room else None

    @property
    def mode(self) -> str | None:
        """Manual (hands off) or Auto."""
        room = self.room
        return ROOM_MODES[room.hum_mode] if room else None

    @property
    def target_humidity(self) -> float | None:
        """The room's target."""
        room = self.room
        return room.hum_target if room else None

    @property
    def current_humidity(self) -> float | None:
        """The room's humidity: its humidity sensors, combined."""
        humidity = self._humidity
        value = humidity["humidity"] if humidity else None
        return round(value, 1) if value is not None else None

    @property
    def action(self) -> HumidifierAction | None:
        """Humidifying while the room runs its humidifiers at a level, else idle."""
        humidity = self._humidity
        if humidity is None:
            return None
        if not self.is_on:
            return HumidifierAction.OFF
        return HumidifierAction.HUMIDIFYING if humidity["level"] > 0 else HumidifierAction.IDLE

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Status, level and why; the humidifiers with a problem.

        `humidifiers` lists all of them; `offline`, `no_tank` (tank out) and
        `no_water` (tank in and empty) the ones with that problem, each in one
        list at most, empty when all is well. `names`, `modes` and `levels`
        have one entry per humidifier, in its order.
        """
        room = self.room
        if room is None:
            return None
        problems = self._manager.problems(room)["humidifiers"]
        humidity = self._humidity
        if humidity is None:
            return problems
        return {
            "status": humidity["status"],
            "level": humidity["level"],
            "reason": humidity["reason"],
            "humidifiers_in_control": [
                u["entity_id"] for u in humidity["units"] if u["in_control"]
            ],
            **problems,
        }

    async def _async_change(self, **changes: Any) -> None:
        try:
            await self._manager.async_change(self._room_id, **changes)
        except RoomError as err:
            raise HomeAssistantError(str(err)) from err

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Turn the room's humidity control on."""
        await self._async_change(hum_enabled=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Turn the room's humidity control and its humidifiers off."""
        await self._async_change(hum_enabled=False)

    async def async_set_mode(self, mode: str) -> None:
        """Manual or Auto; turns the humidity control on."""
        hum_mode = HUM_MANUAL if mode == ROOM_MODES[HUM_MANUAL] else HUM_AUTO
        await self._async_change(hum_enabled=True, hum_mode=hum_mode)

    async def async_set_humidity(self, humidity: int) -> None:
        """The room's target."""
        await self._async_change(hum_target=humidity)
