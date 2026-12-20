"""Rooms in Home Assistant: stored rooms and the loop that runs them.

The rules (levels, profiles, speed mapping, hold, rising fast, the AQI) are
in rooms_logic.py. Here each room follows its sensors and purifiers. In
Quiet, Normal or Fast it puts each purifier at its step for the room's
level: Off, Sleep, or Manual at a speed (Turbo for the Everest Air's top
one). In Manual it runs them at the level picked for it (1-4), or without
one lets go, and each purifier runs as it is set. Turned off
(its switch, its fan, the power button), the room turns its purifiers off.
Without any air-quality value it lets go too; so it does with a purifier
that leaves the room, and with every one of a deleted room.
Changes the room made carry its own Context; any other change to a purifier
it controls is a person's, and pauses the room for that purifier.

Humidity in Auto runs each humidifier for the room's humidity: a Levoit
humidifier through its fan (Off, or Manual at a mist level) and its warm
mist, any other unit (a switch, a humidifier entity) on or off; in Manual
at the level picked for it, as for the purifiers. A unit whose tank is empty
is skipped; a change by hand pauses the room for that unit.

Window, door and presence sensors are followed and shown (the room's state, its
binary sensors); nothing acts on them yet. So is heating: the room's main
thermostat and its A/C units, their state and readings (their readings join
the room's temperature).

The purifiers and humidifiers come from the device index (devices.py). Rooms replaced the
purifier groups: the first start reads the stored groups once, with their
ids: Room Climate's own (`room_climate.groups`), or else Levoit ESPHome's,
which it gives through its `purifier_groups` service (Room Climate never
opens another integration's storage). Neither is changed. The groups'
entities keep their entity ids (async_migrate_ids).
"""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
import logging
import math
from typing import TYPE_CHECKING, Any
from uuid import uuid4

from homeassistant.components.fan import (
    ATTR_PERCENTAGE,
    ATTR_PERCENTAGE_STEP,
    ATTR_PRESET_MODE,
    ATTR_PRESET_MODES,
    DOMAIN as FAN_DOMAIN,
)
from homeassistant.components.number import (
    ATTR_VALUE,
    DOMAIN as NUMBER_DOMAIN,
    SERVICE_SET_VALUE,
)
from homeassistant.const import (
    ATTR_ENTITY_ID,
    ATTR_MODE,
    ATTR_UNIT_OF_MEASUREMENT,
    EVENT_HOMEASSISTANT_STOP,
    SERVICE_TURN_OFF,
    SERVICE_TURN_ON,
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
)
from homeassistant.core import (
    CALLBACK_TYPE,
    Context,
    Event,
    EventStateChangedData,
    HomeAssistant,
    State,
    callback,
)
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
)
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from homeassistant.util.percentage import ranged_value_to_percentage

from .const import (
    DOMAIN,
    KIND_HUMIDIFIER,
    KIND_PURIFIER,
    KIND_THERMOSTAT,
    LEVOIT_DOMAIN,
    LEVOIT_SERVICE_PURIFIER_GROUPS,
)
from .rooms_logic import (
    AIR_TYPES,
    AQ_FAST,
    AQ_MANUAL,
    AQ_QUIET,
    AQI,
    CO2,
    CO2_WINDOW_DROP,
    CO2_WINDOW_FALL,
    CO2_WINDOW_RISE,
    COMBINE_AVG,
    COMBINE_MEDIAN,
    COMBINE_MIN,
    DETECTED_CO2,
    DOOR,
    ERR_AREA,
    ERR_MEMBERS,
    HUM_MANUAL,
    HUM_MAX_LEVEL,
    HUM_START,
    HUMIDITY,
    INDEX_NAMES,
    MAX_LEVEL,
    PM1,
    PM10,
    PM25,
    PRESENCE,
    PRESSURE,
    SENSOR_TYPES,
    STEP_OFF,
    STEP_SLEEP,
    TEMPERATURE,
    VOC,
    WINDOW,
    Contact,
    DetectedWindow,
    Evaluation,
    History,
    HumidityEvaluation,
    HumidityKeeper,
    LevelKeeper,
    MemberSpeeds,
    PresenceKeeper,
    PresenceState,
    Reading,
    RoomAqi,
    RoomConfig,
    RoomError,
    RoomSensor,
    SensorWindows,
    Smoother,
    Step,
    Thermo,
    Trend,
    TrendTracker,
    WindowState,
    air_quality,
    evaluate,
    hum_level,
    member_step,
    merge_sensors,
    parse_config,
    purifier_step,
    quality_name,
    room_aqi,
    room_heating,
    speed_count,
    type_values,
    voc_by_name,
    window_state,
    with_detected,
)
from .schedules import Schedules

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry

    from .devices import DeviceIndex

_LOGGER = logging.getLogger(__name__)

STORAGE_KEY = f"{DOMAIN}.rooms"
STORAGE_VERSION = 1
# the purifier groups before rooms, read once on the first start
GROUPS_STORAGE_KEY = f"{DOMAIN}.groups"
TICK = timedelta(seconds=30)

# a room added (its entities are created)
SIGNAL_ROOMS = f"{DOMAIN}_rooms"

ERR_NOT_FOUND = "not_found"

# the entities' unique ids and the device's identifier: room_<id>_<key>,
# group_<id>_<key> before rooms
ROOM_PREFIX = "room_"
GROUP_PREFIX = "group_"

PRESET_MANUAL = "Manual"
PRESET_SLEEP = "Sleep"
# the Everest Air's top speed is a preset, above its 3 fan speeds
PRESET_TURBO = "Turbo"

# a room's total CADR, next to its combined sensor types
CADR = "cadr"
CADR_KEY = "sensor.current_cadr"
# the room's own AQI, 0-500 (the "aqi" type is the Levoit level 1-4)
ROOM_AQI = "room_aqi"

# controls.py keys of a purifier's sensors
SENSOR_KEYS = {
    "sensor.pm1_0": PM1,
    "sensor.pm25": PM25,
    "sensor.pm10": PM10,
    "sensor.aqi": AQI,
    "sensor.temperature": TEMPERATURE,
    "sensor.humidity": HUMIDITY,
    "sensor.tvoc": VOC,  # an index, 1-500 (not "sensor.tvoc_level", 1-4)
}
TYPE_LABELS = {
    PM1: "PM1",
    PM25: "PM2.5",
    PM10: "PM10",
    AQI: "AQI index",
    TEMPERATURE: "Temperature",
    HUMIDITY: "Humidity",
    PRESSURE: "Pressure",
    CO2: "CO2",
    VOC: "VOC",
    WINDOW: "Windows",
    DOOR: "Doors",
    PRESENCE: "Presence",
}
# the device classes of an area's sensors the room suggests
DEVICE_CLASS_TYPES = {
    "pm1": PM1,
    "pm25": PM25,
    "pm10": PM10,
    "temperature": TEMPERATURE,
    "humidity": HUMIDITY,
    "atmospheric_pressure": PRESSURE,
    "pressure": PRESSURE,
    "carbon_dioxide": CO2,
    "volatile_organic_compounds": VOC,
    "volatile_organic_compounds_parts": VOC,
}
# the device classes of an area's binary sensors: windows, doors and presence.
# Only its windows and presence are picked: a door, or any other opening, is
# offered, to add as a door or as a window.
BINARY_CLASS_TYPES = {
    "window": WINDOW,
    "door": DOOR,
    "opening": DOOR,
    "garage_door": DOOR,
    "occupancy": PRESENCE,
    "presence": PRESENCE,
    "motion": PRESENCE,
}
PROFILE_WORDS = {AQ_QUIET: "Quiet", AQ_FAST: "Fast"}

# controls.py keys of a humidifier: its fan (power, mist level, modes), warm
# mist, tank and own sensors
HUMIDIFIER_FAN_KEYS = ("fan.humidifier", "fan.fan")
WARM_KEY = "number.warm_level"
MIST_KEY = "number.mist_level"  # a mapped humidifier's mist, a number
TANK_KEYS = ("binary_sensor.water_tank_empty", "binary_sensor.tank_removed")
TANK_REMOVED_KEY = "binary_sensor.tank_removed"  # on while the tank is out
FILTER_KEY = "binary_sensor.filter_low"  # a purifier's filter to replace
FILTER_LIFE_KEY = "sensor.filter_life_left"  # a purifier's filter life left, in %
HUMIDIFIER_SENSOR_KEYS = {"sensor.humidity": HUMIDITY, "sensor.temperature": TEMPERATURE}
ATTR_OUT_OF_WATER = "out_of_water"  # humidifier.py: the OasisMist's empty tank
# the Levoit AQI level 1-4 is air quality 0-3
AQI_WORDS = {n: INDEX_NAMES[n - 1] for n in range(1, 5)}
COMBINE_WORDS = {COMBINE_AVG: "average", COMBINE_MEDIAN: "median", COMBINE_MIN: "lowest"}

STATUS_PAUSED = "paused"  # control switch off
STATUS_MANUAL = "manual"  # the level picked in Manual, or hands off without one
STATUS_OVERRIDE = "override"  # a level set on the room's fan, for one hold time
STATUS_IN_CONTROL = "in_control"
STATUS_WATCHING = "watching"  # air is clean
STATUS_NO_SENSORS = "no_sensors"  # no sensor with a number: never takes control
STATUS_REACHED = "reached"  # humidity: at the target (or not 2 % below it yet)

OFFLINE = (STATE_UNAVAILABLE, STATE_UNKNOWN)
# humidifiers that are only switched on and off, by their domain
ON_OFF_DOMAINS = ("switch", "humidifier", "fan")


def signal_room(room_id: str) -> str:
    """Dispatcher signal: this room's config or state changed."""
    return f"{DOMAIN}_room_{room_id}"


def room_identifier(room_id: str) -> tuple[str, str]:
    """Device registry identifier of a room's device."""
    return (DOMAIN, f"{ROOM_PREFIX}{room_id}")


def room_unique_id(room_id: str, key: str) -> str:
    """Unique id of a room's entity."""
    return f"{ROOM_PREFIX}{room_id}_{key}"


@callback
def async_migrate_ids(hass: HomeAssistant, entry: ConfigEntry) -> int:
    """The groups' entities and devices become the rooms': group_<id> to room_<id>.

    Before the platforms load, so they find their entities. Entity ids and
    history stay. Returns how many entities moved.
    """
    ent_reg = er.async_get(hass)
    moved = 0
    for entity in er.async_entries_for_config_entry(ent_reg, entry.entry_id):
        if not entity.unique_id.startswith(GROUP_PREFIX):
            continue
        new_id = ROOM_PREFIX + entity.unique_id.removeprefix(GROUP_PREFIX)
        if ent_reg.async_get_entity_id(entity.domain, DOMAIN, new_id):
            continue
        ent_reg.async_update_entity(entity.entity_id, new_unique_id=new_id)
        moved += 1
    dev_reg = dr.async_get(hass)
    for device in dr.async_entries_for_config_entry(dev_reg, entry.entry_id):
        idents = {
            (domain, ROOM_PREFIX + ident.removeprefix(GROUP_PREFIX))
            if domain == DOMAIN and ident.startswith(GROUP_PREFIX)
            else (domain, ident)
            for domain, ident in device.identifiers
        }
        if idents != device.identifiers:
            dev_reg.async_update_device(device.id, new_identifiers=idents, model="Room")
    return moved


def _domain(entity_id: str) -> str:
    return entity_id.split(".", maxsplit=1)[0]


def _now() -> float:
    return dt_util.utcnow().timestamp()


def _iso(timestamp: float | None) -> str | None:
    return dt_util.utc_from_timestamp(timestamp).isoformat() if timestamp is not None else None


@dataclass(frozen=True)
class Purifier:
    """A purifier that can be in a room: its fan, sensors and device."""

    entity_id: str
    name: str
    title: str
    model: str | None
    device_id: str
    area_id: str | None
    sensors: tuple[RoomSensor, ...]
    cadr: str | None = None  # its CADR sensor
    filter_low: str | None = None  # on when its filter needs replacing
    filter_life: str | None = None  # its filter life left, in %


@dataclass(frozen=True)
class Humidifier:
    """A humidifier that can be in a room: its entity, fan or mist number, and sensors.

    A Levoit one has Room Climate's humidifier entity and its fan; a mapped one
    its own humidifier entity and maybe a mist level number.
    """

    entity_id: str  # Room Climate's humidifier entity
    name: str
    title: str
    model: str | None
    device_id: str
    area_id: str | None
    fan: str | None  # power, mist level and modes
    warm: str | None  # its warm mist number (OasisMist 450S)
    tank: tuple[str, ...]  # tank empty / removed
    sensors: tuple[RoomSensor, ...]
    mist: str | None = None  # its mist level number, when it has no fan (mapped)
    tank_removed: str | None = None  # on while its tank is out (one of `tank`)

    @property
    def power(self) -> str:
        """The entity that is on or off, and offline with the device."""
        return self.fan or self.entity_id


# thermostats: their type, and the climate attribute that is a room's reading
TYPE_HEATING = "heating"
TYPE_AC = "ac"
ATTR_CURRENT_TEMPERATURE = "current_temperature"
# a climate entity of these wraps a valve and regulates it (profiles/climate.py)
WRAPPERS = ("versatile_thermostat", "better_thermostat")


@dataclass(frozen=True)
class Thermostat:
    """A thermostat or A/C unit that can be in a room: its roles, type and reading."""

    device_id: str
    name: str
    title: str
    area_id: str | None
    type: str  # TYPE_HEATING or TYPE_AC
    room_level: bool  # it controls the whole room
    wrapper: bool  # it wraps a valve (Versatile or Better Thermostat)
    controls: Mapping[str, str]
    sensor: RoomSensor | None  # its reading, for the room's temperature
    target_step: float | None = None  # the target's step, where its entity has none

    @property
    def entities(self) -> tuple[str, ...]:
        """Its entities a room follows."""
        return tuple(self.controls.values())


def thermo_view(hass: HomeAssistant, unit: Thermostat) -> tuple[Thermo, dict[str, Any]]:
    """A thermostat now: for the room's heating, and as entities and the panel show it."""
    controls = unit.controls

    def state_of(key: str) -> State | None:
        return hass.states.get(controls[key]) if key in controls else None

    def text(key: str) -> str | None:
        state = state_of(key)
        return state.state if state is not None and state.state not in OFFLINE else None

    def attr(name: str) -> float | None:
        value = attributes.get(name)
        return float(value) if isinstance(value, (int, float)) and math.isfinite(value) else None

    climate = state_of("climate.climate")
    usable = climate is not None and climate.state not in OFFLINE
    attributes = climate.attributes if usable and climate is not None else {}
    heating = text("binary_sensor.heating")
    action = (
        attributes.get("hvac_action")
        or text("sensor.hvac_action")
        or {STATE_ON: "heating", STATE_OFF: "idle"}.get(heating or "")
    )
    current = attr(ATTR_CURRENT_TEMPERATURE)
    if current is None:
        current = _number(state_of("sensor.current_temperature"))
    target = attr("temperature")
    if target is None:
        target = _number(state_of("sensor.target_temperature")) or _number(
            state_of("number.target_temperature")
        )
    online = usable if "climate.climate" in controls else current is not None or target is not None
    override = text("binary_sensor.override")
    view = {
        "device_id": unit.device_id,
        "title": unit.title,
        "type": unit.type,
        "online": online,
        "mode": climate.state if usable and climate is not None else None,
        "action": action,
        "current": current,
        "target": target,
        "target_low": attr("target_temp_low"),
        "target_high": attr("target_temp_high"),
        "override": None if override is None else override == STATE_ON,
        "override_until": text("sensor.override_until"),
    }
    return Thermo(unit.device_id, online, view["mode"], action), view


def mist_values(state: State | None) -> list[float]:
    """The values a mist level number takes, lowest first; none while it is offline."""
    if state is None or state.state in OFFLINE:
        return []
    try:
        low = float(state.attributes["min"])
        high = float(state.attributes["max"])
        step = float(state.attributes.get("step") or 1)
    except (KeyError, TypeError, ValueError):
        return []
    if step <= 0 or high < low:
        return []
    count = min(round((high - low) / step) + 1, 100)
    return [low + i * step for i in range(count)]


def mist_step(state: State | None, level: int, rng: MemberSpeeds) -> int | None:
    """The mist number's step (1 its lowest value) for a room level, as a fan's speed."""
    values = mist_values(state)
    if not values or level <= 0:
        return None
    step = member_step(level, len(values), False, rng, HUM_MAX_LEVEL)
    return step if isinstance(step, int) else None


def _number(state: State | None) -> float | None:
    if state is None:
        return None
    try:
        value = float(state.state)
    except ValueError:
        return None
    return value if math.isfinite(value) else None


def _fan_view(state: State) -> tuple[Any, ...]:
    """What a room sets on a purifier: power, mode and speed."""
    return (
        state.state,
        state.attributes.get(ATTR_PRESET_MODE),
        state.attributes.get(ATTR_PERCENTAGE),
    )


def fan_preset(state: State, name: str) -> str | None:
    """The fan's own preset of that name, case ignored ("Sleep" on ours, "sleep" on VeSync)."""
    wanted = name.casefold()
    return next(
        (
            p
            for p in state.attributes.get(ATTR_PRESET_MODES) or []
            if isinstance(p, str) and p.casefold() == wanted
        ),
        None,
    )


def _in_preset(state: State, name: str) -> bool:
    """Whether the fan runs that preset now, case ignored."""
    mode = state.attributes.get(ATTR_PRESET_MODE)
    return isinstance(mode, str) and mode.casefold() == name.casefold()


def _has_turbo(state: State) -> bool:
    """A Turbo preset (Everest Air): one speed above the fan's own."""
    return fan_preset(state, PRESET_TURBO) is not None


def has_sleep(state: State) -> bool:
    """A Sleep preset: the room can use it as a purifier's lowest step."""
    return fan_preset(state, PRESET_SLEEP) is not None


def _fan_speeds(state: State) -> int:
    """The fan's speeds as a room counts them (Turbo is the top one)."""
    speeds = speed_count(state.attributes.get(ATTR_PERCENTAGE_STEP))
    return speeds + 1 if _has_turbo(state) else speeds


def _current_speed(state: State) -> int:
    """The purifier's speed now (0 while off)."""
    if state.state != STATE_ON:
        return 0
    if _has_turbo(state) and _in_preset(state, PRESET_TURBO):
        return _fan_speeds(state)
    speeds = speed_count(state.attributes.get(ATTR_PERCENTAGE_STEP))
    percentage = state.attributes.get(ATTR_PERCENTAGE) or 0
    return round(percentage * speeds / 100)


def _in_manual(state: State) -> bool:
    """In Manual, or a fan without modes."""
    presets = state.attributes.get(ATTR_PRESET_MODES) or []
    return (
        not presets
        or state.attributes.get(ATTR_PRESET_MODE) is None
        or _in_preset(state, PRESET_MANUAL)
    )


def _at_speed(state: State, speed: int) -> bool:
    """On at that speed as a room sets it: Manual, or Turbo for the top one."""
    if state.state != STATE_ON or _current_speed(state) != speed:
        return False
    if _has_turbo(state) and speed == _fan_speeds(state):
        return _in_preset(state, PRESET_TURBO)
    return _in_manual(state)


def _at_step(state: State, step: Step) -> bool:
    """At that step as a room sets it: off, in Sleep, or on at the speed."""
    if step == STEP_OFF:
        return state.state == STATE_OFF
    if step == STEP_SLEEP:
        return state.state == STATE_ON and _in_preset(state, PRESET_SLEEP)
    return isinstance(step, int) and _at_speed(state, step)


def step_of(hass: HomeAssistant, config: RoomConfig, member: str, level: int) -> Step | None:
    """A purifier's step for a room level, from its fan's speeds and presets now."""
    state = hass.states.get(member)
    speeds = _fan_speeds(state) if state else speed_count(None)
    sleep = has_sleep(state) if state else False
    return purifier_step(level, speeds, sleep, config.speeds_of(member), config.aq_mode)


class RoomManager:
    """The rooms: stored config, one runner per room."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, index: DeviceIndex) -> None:
        """Initialize."""
        self.hass = hass
        self.entry = entry
        self.index = index
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.rooms: dict[str, RoomConfig] = {}
        self.dismissed_areas: list[str] = []
        self._runners: dict[str, RoomRunner] = {}
        self._listeners: list[Callable[[], None]] = []
        self._started = False
        self._device_sensor_ids: set[str] = set()  # the devices' sensors seen so far
        self.schedules = Schedules(self)

    # ---- storage ----

    async def async_load(self) -> None:
        """Read the rooms.

        On the first start, with nothing stored yet, the purifier groups
        become rooms: Room Climate's, or else Levoit ESPHome's (from its
        service). They are stored here at once, so that happens only once.
        With a Levoit ESPHome too old for the service, nothing is stored, so
        the next start after its update takes its groups over. A room keeps
        its group's area unless another room has it already; without one,
        the panel asks for it.
        """
        data = await self._store.async_load()
        first_start = data is None
        source = "rooms"
        wait_for_levoit = False
        if first_start:
            store = Store[dict[str, Any]](self.hass, STORAGE_VERSION, GROUPS_STORAGE_KEY)
            if (data := await store.async_load()) is not None:
                source = "purifier groups"
            else:
                data, wait_for_levoit = await self._async_levoit_groups()
                source = "Levoit ESPHome's purifier groups"
        data = data or {}
        taken: set[str] = set()
        for raw in data.get("rooms", data.get("groups", [])):
            try:
                config = parse_config(raw, check=False)
            except RoomError as err:
                _LOGGER.warning("Skipping a stored room: %s", err)
                continue
            if not config.id:
                continue
            if config.area_id in taken:
                config = replace(config, area_id=None)
            if config.area_id:
                taken.add(config.area_id)
            self.rooms[config.id] = config
        self.dismissed_areas = [a for a in data.get("dismissed_areas", []) if isinstance(a, str)]
        self.schedules.load(data.get("schedules"))
        if first_start and not wait_for_levoit:
            if self.rooms:
                _LOGGER.info("Made %d rooms from the %s", len(self.rooms), source)
            await self._async_save()

    async def _async_levoit_groups(self) -> tuple[dict[str, Any] | None, bool]:
        """Levoit ESPHome's stored groups, from its service; and whether to wait for it.

        Waiting: Levoit ESPHome is set up but has no such service yet (before 0.15.0).
        """
        hass = self.hass
        if not hass.services.has_service(LEVOIT_DOMAIN, LEVOIT_SERVICE_PURIFIER_GROUPS):
            if hass.config_entries.async_entries(LEVOIT_DOMAIN, include_ignore=False):
                _LOGGER.warning(
                    "Levoit ESPHome's purifier groups become rooms once it is 0.15.0 or later"
                )
                return None, True
            return None, False
        try:
            response = await hass.services.async_call(
                LEVOIT_DOMAIN,
                LEVOIT_SERVICE_PURIFIER_GROUPS,
                blocking=True,
                return_response=True,
            )
        except HomeAssistantError as err:
            _LOGGER.warning("Levoit ESPHome's purifier groups could not be read: %s", err)
            return None, True
        if not isinstance(response, dict) or not (
            response.get("groups") or response.get("dismissed_areas")
        ):
            return None, False
        return dict(response), False

    @callback
    def _data_to_save(self) -> dict[str, Any]:
        return {
            "rooms": [config.as_dict() for config in self.rooms.values()],
            "dismissed_areas": self.dismissed_areas,
            "schedules": self.schedules.dump(),
        }

    async def _async_save(self) -> None:
        await self._store.async_save(self._data_to_save())

    async def async_save_schedules(self, room_id: str) -> None:
        """A room's schedule or its state changed: store it, entities and panels follow."""
        await self._async_save()
        self.async_notify(room_id)

    # ---- running ----

    @callback
    def async_start(self, _hass: HomeAssistant | None = None) -> None:
        """Run every room (once Home Assistant has started)."""
        self._started = True
        for config in self.rooms.values():
            self._sync_device(config)
            self._start_runner(config)
        # stored rooms keep their sensors as saved; ones a device gains from now on join
        self._device_sensor_ids = self._all_device_sensor_ids()
        self.schedules.start()

    @callback
    def async_follow_areas(self) -> CALLBACK_TYPE:
        """Follow the areas' names; returns the unsubscribe."""

        @callback
        def _areas_changed(_event: Event) -> None:
            for config in self.rooms.values():
                self._sync_device(config)
            self.async_notify()

        return self.hass.bus.async_listen(ar.EVENT_AREA_REGISTRY_UPDATED, _areas_changed)

    @callback
    def async_stop_with_hass(self) -> CALLBACK_TYPE:
        """Stop the rooms when Home Assistant stops; returns the unsubscribe."""
        fired = False

        @callback
        def _stop(_event: Event) -> None:
            nonlocal fired
            fired = True
            self.async_stop()

        unsub = self.hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, _stop)

        @callback
        def _unsub() -> None:
            if not fired:
                unsub()

        return _unsub

    @callback
    def async_stop(self) -> None:
        """Stop all rooms (unload, shutdown); the purifiers stay as they are."""
        self._started = False
        self.schedules.stop()
        for runner in self._runners.values():
            runner.stop()
        self._runners.clear()

    @callback
    def _start_runner(self, config: RoomConfig) -> None:
        runner = RoomRunner(self, config)
        self._runners[config.id] = runner
        runner.start()

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call `listener` whenever a room or its state changes."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    @callback
    def async_notify(self, room_id: str | None = None) -> None:
        """A room (or the list) changed: entities and panels follow."""
        if room_id is not None:
            # a schedule follows the room's windows and presence
            self.schedules.sensors_changed(room_id)
            async_dispatcher_send(self.hass, signal_room(room_id))
        for listener in list(self._listeners):
            listener()

    # ---- names, devices ----

    @callback
    def room_name(self, config: RoomConfig) -> str:
        """The room's name: its area's, or the name it kept from its group."""
        if config.area_id and (area := ar.async_get(self.hass).async_get_area(config.area_id)):
            return area.name
        return config.name or "Room"

    @callback
    def _sync_device(self, config: RoomConfig, old: RoomConfig | None = None) -> None:
        """The room's device: named as the room, and in its area.

        The area is set when the device has none or the room moved to
        another one, so a device the user put elsewhere stays there.
        """
        dev_reg = dr.async_get(self.hass)
        device = dev_reg.async_get_device_by_identifier(
            room_identifier(config.id), self.entry.entry_id
        )
        if device is None:
            return
        changes: dict[str, Any] = {}
        if device.name != (name := self.room_name(config)):
            changes["name"] = name
        moved = old is not None and old.area_id != config.area_id
        if config.area_id and device.area_id != config.area_id and (moved or not device.area_id):
            changes["area_id"] = config.area_id
        if changes:
            dev_reg.async_update_device(device.id, **changes)

    # ---- purifiers and sensors ----

    @callback
    def purifiers(self) -> dict[str, Purifier]:
        """Fan entity id -> purifier, for every purifier in the index with a fan."""
        fans: dict[str, Purifier] = {}
        for device in self.index.devices.values():
            if device.kind != KIND_PURIFIER:
                continue
            controls = device.controls
            if (fan := controls.get("fan.fan")) is None:
                continue
            fans[fan] = Purifier(
                entity_id=fan,
                name=device.name,
                title=device.title,
                model=device.model,
                device_id=device.id,
                area_id=device.area_id,
                sensors=tuple(
                    RoomSensor(controls[key], kind)
                    for key, kind in SENSOR_KEYS.items()
                    if key in controls
                ),
                cadr=controls.get(CADR_KEY),
                filter_low=controls.get(FILTER_KEY),
                filter_life=device.filter or controls.get(FILTER_LIFE_KEY),
            )
        return fans

    @callback
    def humidifiers(self) -> dict[str, Humidifier]:
        """Humidifier entity id -> humidifier, for every Levoit humidifier in the index."""
        found: dict[str, Humidifier] = {}
        ent_reg = er.async_get(self.hass)
        for device in self.index.devices.values():
            if device.kind != KIND_HUMIDIFIER:
                continue
            # the index learns of a new humidifier entity on its next scan
            entity_id = device.humidifier or (
                ent_reg.async_get_entity_id("humidifier", DOMAIN, f"{device.mac}-humidifier")
                if device.mac
                else None
            )
            if entity_id is None:
                continue
            controls = device.controls
            found[entity_id] = Humidifier(
                entity_id=entity_id,
                name=device.name,
                title=device.title,
                model=device.model,
                device_id=device.id,
                area_id=device.area_id,
                fan=next((controls[k] for k in HUMIDIFIER_FAN_KEYS if k in controls), None),
                warm=controls.get(WARM_KEY),
                mist=controls.get(MIST_KEY),
                tank=tuple(controls[k] for k in TANK_KEYS if k in controls),
                tank_removed=controls.get(TANK_REMOVED_KEY),
                sensors=tuple(
                    RoomSensor(controls[key], kind)
                    for key, kind in HUMIDIFIER_SENSOR_KEYS.items()
                    if key in controls
                ),
            )
        return found

    @callback
    def thermostats(self) -> dict[str, Thermostat]:
        """Device id -> thermostat or A/C unit, for every thermostat in the index."""
        found: dict[str, Thermostat] = {}
        for device in self.index.devices.values():
            if device.kind != KIND_THERMOSTAT:
                continue
            controls = dict(device.controls)
            reading = controls.get("sensor.current_temperature")
            climate = controls.get("climate.climate")
            sensor = (
                RoomSensor(reading, TEMPERATURE)
                if reading
                else RoomSensor(climate, TEMPERATURE, attribute=ATTR_CURRENT_TEMPERATURE)
                if climate
                else None
            )
            found[device.id] = Thermostat(
                device_id=device.id,
                name=device.name,
                title=device.title,
                area_id=device.area_id,
                type=TYPE_AC if device.options.get("type") == TYPE_AC else TYPE_HEATING,
                room_level=bool(device.options.get("room_level")),
                wrapper=device.platform in WRAPPERS,
                controls=controls,
                sensor=sensor,
                target_step=device.options.get("target_step"),
            )
        return found

    @callback
    def heating(self, config: RoomConfig) -> dict[str, Any] | None:
        """The room's heating now; None for a room without a thermostat or A/C unit."""
        if not config.thermostat and not config.ac_units:
            return None
        known = self.thermostats()
        main = (
            thermo_view(self.hass, known[config.thermostat]) if config.thermostat in known else None
        )
        units = [thermo_view(self.hass, known[a]) for a in config.ac_units if a in known]
        view = main[1] if main else None
        return {
            "state": room_heating(main[0] if main else None, [u[0] for u in units]),
            "target": view["target"] if view else None,
            "target_low": view["target_low"] if view else None,
            "target_high": view["target_high"] if view else None,
            "current": view["current"] if view else None,
            "override": view["override"] if view else None,
            "override_until": view["override_until"] if view else None,
            "thermostat": view,
            "ac_units": [u[1] for u in units],
        }

    @callback
    def has_heating(self, room_id: str) -> bool:
        """Whether a room has a main thermostat or an A/C unit."""
        config = self.rooms.get(room_id)
        return config is not None and bool(config.thermostat or config.ac_units)

    @callback
    def thermostat_entities(self, config: RoomConfig) -> tuple[str, ...]:
        """The entities of a room's thermostats, to follow."""
        known = self.thermostats()
        units = (config.thermostat, *config.ac_units)
        return tuple(e for d in units if d in known for e in known[d].entities)

    @callback
    def room_of_device(self, device_id: str) -> RoomConfig | None:
        """The room a thermostat or A/C unit is in."""
        return next(
            (r for r in self.rooms.values() if device_id in (r.thermostat, *r.ac_units)), None
        )

    @callback
    def async_devices_changed(self) -> None:
        """The index changed: runners follow new CADR sensors; panels the purifiers."""
        for runner in self._runners.values():
            runner.async_devices_changed()
        self._pick_up_device_sensors()
        self.async_notify()

    @callback
    def _all_device_sensor_ids(self) -> set[str]:
        """The sensors of every purifier, humidifier and thermostat."""
        return {
            *(s.entity_id for fan in self.purifiers().values() for s in fan.sensors),
            *(s.entity_id for unit in self.humidifiers().values() for s in unit.sensors),
            *(t.sensor.entity_id for t in self.thermostats().values() if t.sensor is not None),
        }

    @callback
    def _pick_up_device_sensors(self) -> None:
        """A sensor a device gained while running (a new mapping, a new entity) joins its room.

        A room takes its devices' sensors when it is saved, and a stored room
        keeps them as saved. This adds only sensors a device did not have
        before, unless the user removed them. Nothing is dropped here.
        """
        if not self._started:
            return
        now = self._all_device_sensor_ids()
        gained = now - self._device_sensor_ids
        self._device_sensor_ids = now
        if not gained:
            return
        fans = self.purifiers()
        for config in list(self.rooms.values()):
            known = {s.entity_id for s in config.sensors} | set(config.removed_sensors)
            new: dict[str, RoomSensor] = {}
            for sensor in self._device_sensors(config, fans):
                if sensor.entity_id in gained and sensor.entity_id not in known:
                    new.setdefault(
                        sensor.entity_id,
                        RoomSensor(sensor.entity_id, sensor.type, attribute=sensor.attribute),
                    )
            if not new:
                continue
            _LOGGER.info(
                "%s: its devices' new sensors join it: %s",
                self.room_name(config),
                ", ".join(new),
            )
            changed = replace(config, sensors=(*config.sensors, *new.values()))
            self.rooms[config.id] = changed
            self.entry.async_create_background_task(
                self.hass, self._async_add_sensors(changed), f"{DOMAIN} room {config.id} sensors"
            )

    async def _async_add_sensors(self, config: RoomConfig) -> None:
        """Run and save the room with its new sensors; its entities follow at once."""
        await self._async_apply(config)
        self.async_notify(config.id)

    @callback
    def filter_sensors(self, config: RoomConfig) -> tuple[str, ...]:
        """The filter sensors of a room's purifiers (low, life left), to follow."""
        fans = self.purifiers()
        return tuple(
            f
            for m in config.purifiers
            if m in fans
            for f in (fans[m].filter_low, fans[m].filter_life)
            if f
        )

    @callback
    def problems(self, config: RoomConfig) -> dict[str, dict[str, list[Any]]]:
        """A room's devices per kind, what each does, and the ones with a problem.

        `purifiers` / `humidifiers`: all of that kind, to tell some from all.
        `offline`: the device is unavailable. `filter_low` (purifiers): its
        filter needs replacing. `no_tank` (humidifiers): its tank is out.
        `no_water` (humidifiers): its tank is in and empty. A device is in one
        list at most: offline first, then no tank. Empty problem lists while
        all is well.

        What each does, a list each in the order of `purifiers` /
        `humidifiers`, for wall screens that cannot read the devices' own
        entities: `names`; `modes` ("offline", "off", or its mode in lower
        case: "auto", "manual", "sleep"); `speeds` (purifiers) and `levels`
        (humidifiers' mist), 0 while off; `filters` (purifiers): its filter
        life left in %, -1 without one; `held_until`: until when the room
        leaves it alone after a change by hand on the device (local ISO
        time), "" while the room sets it.
        """
        fans, units = self.purifiers(), self.humidifiers()
        runner = self._runners.get(config.id)

        def held(paused: Mapping[str, float], entity_id: str) -> str:
            until = paused.get(entity_id)
            if until is None:
                return ""
            return dt_util.as_local(dt_util.utc_from_timestamp(until)).isoformat()

        def offline(entity_id: str) -> bool:
            state = self.hass.states.get(entity_id)
            return state is None or state.state in OFFLINE

        def is_on(entity_id: str | None) -> bool:
            state = self.hass.states.get(entity_id) if entity_id else None
            return state is not None and state.state == STATE_ON

        def name(entity_id: str, title: str | None) -> str:
            if title:
                return title
            state = self.hass.states.get(entity_id)
            return state.name if state is not None else entity_id

        def mode(power: str, entity_id: str, attribute: str) -> str:
            if offline(power):
                return "offline"
            if not is_on(power):
                return STATE_OFF
            state = self.hass.states.get(entity_id)
            value = state.attributes.get(attribute) if state is not None else None
            return (
                value.casefold() if isinstance(value, str) and value else PRESET_MANUAL.casefold()
            )

        purifiers: dict[str, list[Any]] = {
            "purifiers": list(config.purifiers),
            "offline": [],
            "filter_low": [],
            "names": [],
            "modes": [],
            "speeds": [],
            "filters": [],
            "held_until": [],
        }
        for member in config.purifiers:
            fan = fans.get(member)
            state = self.hass.states.get(member)
            purifiers["names"].append(name(member, fan.title if fan else None))
            purifiers["modes"].append(mode(member, member, ATTR_PRESET_MODE))
            purifiers["speeds"].append(
                _current_speed(state) if state is not None and not offline(member) else 0
            )
            life = (
                _number(self.hass.states.get(fan.filter_life)) if fan and fan.filter_life else None
            )
            purifiers["filters"].append(round(life) if life is not None else -1)
            purifiers["held_until"].append(held(runner.paused_until, member) if runner else "")
            if offline(member):
                purifiers["offline"].append(member)
            elif fan and is_on(fan.filter_low):
                purifiers["filter_low"].append(member)
        humidifiers: dict[str, list[Any]] = {
            "humidifiers": list(config.humidifiers),
            "offline": [],
            "no_tank": [],
            "no_water": [],
            "names": [],
            "modes": [],
            "levels": [],
            "held_until": [],
        }
        for unit in config.humidifiers:
            info = units.get(unit)
            power = info.power if info else unit
            humidifiers["names"].append(name(unit, info.title if info else None))
            humidifiers["modes"].append(mode(power, unit, ATTR_MODE))
            humidifiers["levels"].append(self._mist_now(info) if info and is_on(power) else 0)
            humidifiers["held_until"].append(held(runner.hum_paused_until, unit) if runner else "")
            if offline(power):
                humidifiers["offline"].append(unit)
                continue
            if info is None:
                continue
            if is_on(info.tank_removed):
                humidifiers["no_tank"].append(unit)  # out of water too: the tank is the cause
            elif tank_empty(self.hass, info):
                humidifiers["no_water"].append(unit)
        return {"purifiers": purifiers, "humidifiers": humidifiers}

    @callback
    def _mist_now(self, info: Humidifier) -> int:
        """A humidifier's mist level now: its fan's speed or its mist number's step, else 0."""
        if info.fan:
            state = self.hass.states.get(info.fan)
            return _current_speed(state) if state is not None else 0
        if info.mist:
            state = self.hass.states.get(info.mist)
            values, value = mist_values(state), _number(state)
            if values and value is not None:
                return min(range(len(values)), key=lambda i: abs(values[i] - value)) + 1
        return 0

    @callback
    def cadr_sensors(self, config: RoomConfig) -> tuple[str, ...]:
        """The CADR sensors of a room's purifiers."""
        fans = self.purifiers()
        return tuple(c for m in config.purifiers if m in fans and (c := fans[m].cadr))

    @callback
    def value_types(self, room_id: str) -> list[str]:
        """What a room has a value of: its sensor types, CADR and its AQI.

        A sensor type counts once the room has a sensor of it (with a value or
        not); CADR once one of its purifiers has a CADR sensor; the AQI once
        it has a PM2.5 or PM10 sensor.
        """
        if (config := self.rooms.get(room_id)) is None:
            return []
        kinds = [t for t in SENSOR_TYPES if any(s.type == t for s in config.sensors)]
        runner = self._runners.get(room_id)
        if runner is not None and runner.cadr_sensors:
            kinds.append(CADR)
        if PM25 in kinds or PM10 in kinds:
            kinds.append(ROOM_AQI)
        return kinds

    @callback
    def _with_sensors(self, config: RoomConfig, fans: dict[str, Purifier]) -> RoomConfig:
        """The config with its devices' sensors picked (minus removed ones)."""
        auto = self._device_sensors(config, fans)
        return replace(config, sensors=merge_sensors(auto, config.sensors, config.removed_sensors))

    @callback
    def _device_sensors(self, config: RoomConfig, fans: dict[str, Purifier]) -> list[RoomSensor]:
        """The sensors of the room's purifiers, humidifiers and thermostats."""
        units = self.humidifiers()
        therms = self.thermostats()
        return [
            *(s for member in config.purifiers if member in fans for s in fans[member].sensors),
            *(s for unit in config.humidifiers if unit in units for s in units[unit].sensors),
            *(
                sensor
                for d in (config.thermostat, *config.ac_units)
                if d in therms and (sensor := therms[d].sensor) is not None
            ),
        ]

    @callback
    def room_of(self, entity_id: str) -> RoomConfig | None:
        """The room a purifier or humidifier is in."""
        return next(
            (r for r in self.rooms.values() if entity_id in (*r.purifiers, *r.humidifiers)),
            None,
        )

    @callback
    def suggest(self, area_id: str) -> dict[str, Any]:
        """What a new room in this area starts with: its devices and sensors.

        The area's purifiers, humidifiers and A/C units that are in no room
        yet, and its main thermostat (suggest_thermostat); and the area's sensors
        (their own area, or their device's) of a type a room knows, that
        measure (state class measurement). The area's assigned temperature
        and humidity sensors are picked already, and so are its window and
        presence binary sensors (not its doors).
        """
        fans = self.purifiers()
        in_rooms = {p for config in self.rooms.values() for p in config.purifiers}
        purifiers = [
            f.entity_id
            for f in fans.values()
            if f.area_id == area_id and f.entity_id not in in_rooms
        ]
        units = self.humidifiers()
        in_rooms |= {h for config in self.rooms.values() for h in config.humidifiers}
        humidifiers = [
            unit.entity_id
            for unit in units.values()
            if unit.area_id == area_id and unit.entity_id not in in_rooms
        ]
        therms = self.thermostats()
        taken = {d for config in self.rooms.values() for d in (config.thermostat, *config.ac_units)}
        free = [t for t in therms.values() if t.area_id == area_id and t.device_id not in taken]
        heating = [t for t in free if t.type == TYPE_HEATING]
        ac_units = [t.device_id for t in free if t.type == TYPE_AC]
        thermostat = suggest_thermostat(heating)
        own = {
            *(s.entity_id for p in purifiers for s in fans[p].sensors),
            *(s.entity_id for h in humidifiers for s in units[h].sensors),
            *(e for t in free for e in t.entities),
        }
        area = ar.async_get(self.hass).async_get_area(area_id)
        assigned = {
            entity_id: kind
            for entity_id, kind in (
                (area.temperature_entity_id if area else None, TEMPERATURE),
                (area.humidity_entity_id if area else None, HUMIDITY),
            )
            if entity_id
        }
        ent_reg, dev_reg = er.async_get(self.hass), dr.async_get(self.hass)
        sensors: dict[str, dict[str, Any]] = {}
        # the area's entities, and those of its devices that have no area of their own
        candidates = [
            *er.async_entries_for_area(ent_reg, area_id),
            *(
                entity
                for device in dr.async_entries_for_area(dev_reg, area_id)
                for entity in er.async_entries_for_device(ent_reg, device.id)
                if entity.area_id is None
            ),
        ]
        for entity in candidates:
            if (
                entity.domain not in ("sensor", "binary_sensor")
                or entity.disabled_by is not None
                or entity.platform == DOMAIN
                or entity.entity_id in own
                or entity.entity_id in sensors
            ):
                continue
            if (state := self.hass.states.get(entity.entity_id)) is None:
                continue
            device_class = state.attributes.get("device_class")
            if entity.domain == "binary_sensor":
                kind = BINARY_CLASS_TYPES.get(device_class)
                picked = kind in (WINDOW, PRESENCE)
            elif state.attributes.get("state_class") != "measurement":
                continue
            else:
                kind, picked = DEVICE_CLASS_TYPES.get(device_class), entity.entity_id in assigned
                if kind is None and voc_by_name(device_class, entity.entity_id, state.name):
                    kind = VOC
            if kind is None:
                continue
            sensors[entity.entity_id] = {
                "entity_id": entity.entity_id,
                "type": kind,
                "picked": picked,
            }
        for entity_id, kind in assigned.items():
            if entity_id not in own and entity_id not in sensors:
                sensors[entity_id] = {"entity_id": entity_id, "type": kind, "picked": True}
        return {
            "area_id": area_id,
            "purifiers": purifiers,
            "humidifiers": humidifiers,
            "thermostat": thermostat,
            "ac_units": ac_units,
            "sensors": list(sensors.values()),
        }

    # ---- changes from the panel, the switch and the fan ----

    async def async_save_room(self, data: dict[str, Any]) -> RoomConfig:
        """Create or change a room; raises RoomError."""
        config = parse_config(data)
        fans = self.purifiers()
        if unknown := [m for m in config.purifiers if m not in fans]:
            raise RoomError(ERR_MEMBERS, f"Not a purifier Room Climate knows: {', '.join(unknown)}")
        units = self.humidifiers()
        if odd := [
            h for h in config.humidifiers if h not in units and _domain(h) not in ON_OFF_DOMAINS
        ]:
            raise RoomError(ERR_MEMBERS, f"Not a humidifier, switch or fan: {', '.join(odd)}")
        therms = self.thermostats()
        if config.thermostat and (
            config.thermostat not in therms or therms[config.thermostat].type != TYPE_HEATING
        ):
            raise RoomError(ERR_MEMBERS, f"Not a heating thermostat: {config.thermostat}")
        if odd := [a for a in config.ac_units if a not in therms or therms[a].type != TYPE_AC]:
            raise RoomError(ERR_MEMBERS, f"Not an A/C unit: {', '.join(odd)}")
        if config.id and config.id not in self.rooms:
            raise RoomError(ERR_NOT_FOUND, "Unknown room")
        room_id = config.id or uuid4().hex
        for other in self.rooms.values():
            if other.id == room_id:
                continue
            if config.area_id and other.area_id == config.area_id:
                raise RoomError(ERR_AREA, f"{self.room_name(other)} has a room already")
            if taken := _devices_of(config) & _devices_of(other):
                raise RoomError(
                    ERR_MEMBERS,
                    f"Already in the room {self.room_name(other)}: {', '.join(sorted(taken))}",
                )
        config = self._with_sensors(replace(config, id=room_id), fans)
        await self._async_apply(config)
        return config

    async def async_set_enabled(self, room_id: str, enabled: bool) -> None:
        """Turn the room's air control on or off (its switch)."""
        await self.async_change(room_id, enabled=enabled)

    async def async_change(self, room_id: str, **changes: Any) -> None:
        """Change some settings of a room (its switch and fan); raises RoomError."""
        if (config := self.rooms.get(room_id)) is None:
            raise RoomError(ERR_NOT_FOUND, "Unknown room")
        changed = parse_config({**config.as_dict(), **changes}, check=False)
        if changed != config:
            await self._async_apply(changed)

    async def async_set_level(self, room_id: str, level: int) -> None:
        """Run the purifiers at this level for one hold time (the fan's speed)."""
        if room_id not in self.rooms:
            raise RoomError(ERR_NOT_FOUND, "Unknown room")
        await self.async_change(room_id, enabled=True)
        if (runner := self._runners.get(room_id)) is not None:
            runner.set_override(level)

    async def async_apply_schedule(
        self, room_id: str, changes: dict[str, Any], groups: list[str]
    ) -> None:
        """A schedule's slot: these settings, and the groups' devices changed by hand taken back.

        Not a change by hand: it overrides nothing.
        """
        if (config := self.rooms.get(room_id)) is None:
            raise RoomError(ERR_NOT_FOUND, "Unknown room")
        self.take_back(room_id, groups)
        changed = parse_config({**config.as_dict(), **changes}, check=False)
        if changed != config:
            await self._async_apply(changed, by_schedule=True)

    @callback
    def take_back(self, room_id: str, groups: Iterable[str]) -> None:
        """End the leave-alone time of a room's devices changed by hand: set them again now."""
        if (runner := self._runners.get(room_id)) is not None:
            runner.take_back(groups)
            self.async_notify(room_id)

    async def _async_apply(self, config: RoomConfig, *, by_schedule: bool = False) -> None:
        old = self.rooms.get(config.id)
        self.rooms[config.id] = config
        if (runner := self._runners.get(config.id)) is not None:
            await runner.async_update_config(config)
        elif self._started:
            self._start_runner(config)
        if old is not None and not by_schedule:
            self.schedules.room_changed(config.id, old.as_dict(), config.as_dict())
        await self._async_save()
        if old is None:
            async_dispatcher_send(self.hass, SIGNAL_ROOMS)
        else:
            self._sync_device(config, old)
        self.async_notify(config.id)

    async def async_apply_now(self, room_id: str) -> None:
        """The editor's apply button: run the saved settings now.

        The sensors' level is taken at once (no hold time) and purifiers paused
        after a change by hand are set again.
        """
        if room_id not in self.rooms:
            raise RoomError(ERR_NOT_FOUND, "Unknown room")
        if (runner := self._runners.get(room_id)) is not None:
            await runner.async_apply_now()

    async def async_delete_room(self, room_id: str) -> None:
        """Delete a room; its purifiers stay as they are."""
        if room_id not in self.rooms:
            raise RoomError(ERR_NOT_FOUND, "Unknown room")
        if (runner := self._runners.pop(room_id, None)) is not None:
            await runner.async_release()
        del self.rooms[room_id]
        self.schedules.room_removed(room_id)
        await self._async_save()
        dev_reg = dr.async_get(self.hass)
        if device := dev_reg.async_get_device_by_identifier(
            room_identifier(room_id), self.entry.entry_id
        ):
            dev_reg.async_remove_device(device.id)
        self.async_notify()

    async def async_dismiss_area(self, area_id: str) -> None:
        """Hide the panel's room suggestion for this area."""
        if area_id not in self.dismissed_areas:
            self.dismissed_areas.append(area_id)
            await self._async_save()
            self.async_notify()

    # ---- state for entities and the panel ----

    @callback
    def state(self, room_id: str) -> dict[str, Any]:
        """Status, level, reason, purifiers, air quality, values and AQI of a room."""
        config = self.rooms[room_id]
        runner = self._runners.get(room_id)
        state = runner.state() if runner is not None else self._idle_state(config)
        quality = air_quality(config, readings_of(self.hass, config))
        state["name"] = self.room_name(config)
        state["air_quality"] = quality.level
        state["air_quality_word"] = quality_name(
            quality.level, quality.worst.type if quality.worst else None
        )
        state["air_quality_sensor"] = quality.worst.top if quality.worst else None
        state["air_quality_levels"] = quality.levels
        # the combined value per sensor type, and the purifiers' total CADR
        trends = runner.trends if runner is not None else {}
        state["values"] = {
            t.type: {
                "value": t.value,
                "level": t.level,
                "how": t.how,
                "sensors": list(t.sensors),
                "min": t.min,
                "max": t.max,
                "avg": t.avg,
                "trend": trend_dict(trends.get(t.type)),
            }
            for t in quality.types
        }
        cadr = runner.cadr_sensors if runner is not None else ()
        numbers = [v for e in cadr if (v := _number(self.hass.states.get(e))) is not None]
        state["cadr"] = {"value": sum(numbers) if numbers else None, "sensors": list(cadr)}
        aqi = runner.aqi() if runner is not None else None
        state["aqi"] = aqi_dict(aqi)
        humidity = state["values"].get(HUMIDITY, {}).get("value")
        state["humidity"] = (
            runner.humidity_state(humidity)
            if runner is not None
            else idle_humidity(config, humidity)
        )
        # windows, doors and presence, shown (and a schedule's conditions);
        # an open window detected (from the temperature, from the CO2) among the windows
        detect = config.window_detect
        by_temp = runner.window.state if runner is not None and detect.temperature else None
        by_co2 = runner.window_co2.state if runner is not None and detect.co2 else None
        window, presence = self._window_presence(config, runner)
        state["window"] = window_dict(window)
        state["window"]["detected"] = (
            {
                "temperature": detected_dict(by_temp) if by_temp is not None else None,
                "co2": detected_dict(by_co2) if by_co2 is not None else None,
            }
            if runner is not None and detect.enabled
            else None
        )
        state["door"] = window_dict(window_state(contacts_of(self.hass, config, DOOR)))
        state["presence"] = presence_dict(presence)
        # heating, shown only
        state["heating"] = self.heating(config)
        state["schedule"] = self.schedules.status(room_id)
        return state

    @callback
    def _window_presence(
        self, config: RoomConfig, runner: RoomRunner | None
    ) -> tuple[WindowState, PresenceState]:
        """The room's windows (its own detection among them) and its presence (with its hold)."""
        detect = config.window_detect
        by_temp = runner.window.state if runner is not None and detect.temperature else None
        by_co2 = runner.window_co2.state if runner is not None and detect.co2 else None
        window = with_detected(window_state(contacts_of(self.hass, config, WINDOW)), by_temp)
        presence = (
            runner.presence.state
            if runner is not None
            else PresenceKeeper().step(contacts_of(self.hass, config, PRESENCE), _now(), 0)
        )
        return with_detected(window, by_co2, DETECTED_CO2), presence

    @callback
    def schedule_sensors(self, room_id: str) -> dict[str, str | None]:
        """The room's windows and presence in words, for its schedule's conditions.

        None where it has no such sensor or none reports.
        """
        config = self.rooms.get(room_id)
        if config is None:
            return {WINDOW: None, PRESENCE: None}
        window, presence = self._window_presence(config, self._runners.get(room_id))
        return {
            WINDOW: None if window.open is None else "open" if window.open else "closed",
            PRESENCE: None
            if presence.occupied is None
            else "occupied"
            if presence.occupied
            else "empty",
        }

    @callback
    def has_type(self, room_id: str, kind: str) -> bool:
        """Whether a room has a sensor of this type."""
        config = self.rooms.get(room_id)
        return config is not None and any(s.type == kind for s in config.sensors)

    @callback
    def detects_windows(self, room_id: str) -> bool:
        """Whether a room detects open windows from its temperature or CO2."""
        config = self.rooms.get(room_id)
        return config is not None and config.window_detect.enabled

    @staticmethod
    def _idle_state(config: RoomConfig) -> dict[str, Any]:
        """The state of a room that does not run yet (Home Assistant starting)."""
        return {
            "status": STATUS_PAUSED if not config.enabled else STATUS_WATCHING,
            "aq_mode": config.aq_mode,
            "level": 0,
            "sensor_level": None,
            "override_until": None,
            "reason": None,
            "worst": None,
            "worst_type": None,
            "rising": None,
            "sensor_levels": {},
            "members": [
                {"entity_id": m, "speed": None, "in_control": False, "paused_until": None}
                for m in config.purifiers
            ],
        }

    @callback
    def preview(self, data: dict[str, Any]) -> dict[str, Any]:
        """The editor's "Right now": the level an unsaved config would run at."""
        fans = self.purifiers()
        config = self._with_sensors(parse_config(data, check=False), fans)
        runner = self._runners.get(config.id)
        history = runner.keeper.history if runner else History()
        result = evaluate(config, readings := readings_of(self.hass, config), history)
        level = (config.manual_level or 0) if config.aq_mode == AQ_MANUAL else result.target
        values = {r.entity_id: r.value for r in readings}
        by_type = {t.type: t for t in result.types}
        aqi = room_aqi(
            by_type[PM25].value if PM25 in by_type else None,
            by_type[PM10].value if PM10 in by_type else None,
        )
        return {
            "level": level,
            "sensor_level": result.sensor_level,
            "air_quality": result.worst.level if result.worst else None,
            "reason": describe(self.hass, config, result),
            "worst": result.worst.top if result.worst else None,
            "worst_type": result.worst.type if result.worst else None,
            "rising": result.rising.entity_id if result.rising else None,
            "aqi": aqi_dict(aqi),
            "types": [
                {
                    "type": t.type,
                    "value": t.value,
                    "level": t.level,
                    "sensors": list(t.sensors),
                    "min": t.min,
                    "max": t.max,
                    "avg": t.avg,
                }
                for t in result.types
            ],
            "sensors": [
                {
                    "entity_id": s.entity_id,
                    "type": s.type,
                    "source": s.source,
                    # a thermostat's reading: the climate entity's attribute
                    **({"attribute": s.attribute} if s.attribute else {}),
                    "value": values.get(s.entity_id),
                    "level": result.levels.get(s.entity_id),
                }
                for s in config.sensors
            ],
            "members": [
                {
                    "entity_id": m,
                    "speeds": speeds_of(self.hass, m),
                    "speed": step_of(self.hass, config, m, level) if level else None,
                }
                for m in config.purifiers
            ],
            "humidity": self._preview_humidity(config, by_type),
        }

    @callback
    def _preview_humidity(self, config: RoomConfig, by_type: dict[str, Any]) -> dict[str, Any]:
        """What the humidifiers would run at now: the level and each one's mist.

        As the runner: off at the target, on only once 2 % below it while off.
        """
        humidity = by_type[HUMIDITY].value if HUMIDITY in by_type else None
        deficit = None if humidity is None else config.hum_target - humidity
        level = (config.hum_manual_level or 0) if config.hum_mode == HUM_MANUAL else 0
        if config.hum_enabled and config.hum_mode != HUM_MANUAL and deficit is not None:
            level = hum_level(deficit, config.hum_steps)
            runner = self._runners.get(config.id)
            running = runner is not None and runner.hum_keeper.level > 0
            if not running and deficit < HUM_START:
                level = 0
        units = self.humidifiers()
        result = []
        for unit in config.humidifiers:
            info = units.get(unit)
            state = self.hass.states.get(info.fan) if info and info.fan else None
            if info is None or (info.fan is None and not info.mist):
                step: Step | bool | None = level > 0  # on or off
            elif info.fan is None:
                mist = self.hass.states.get(info.mist) if info.mist else None
                step = mist_step(mist, level, config.mist_of(unit)) if level else None
            elif state is None or not level:
                step = None
            else:
                step = member_step(
                    level,
                    _fan_speeds(state),
                    has_sleep(state),
                    config.mist_of(unit),
                    HUM_MAX_LEVEL,
                )
            result.append(
                {
                    "entity_id": unit,
                    "step": step,
                    "warm": config.warm_of(unit, level) if info and info.warm and level else None,
                }
            )
        return {"humidity": humidity, "deficit": deficit, "level": level, "units": result}


def idle_humidity(config: RoomConfig, humidity: float | None) -> dict[str, Any]:
    """The humidity state of a room that does not run yet."""
    return {
        "status": STATUS_PAUSED if not config.hum_enabled else STATUS_WATCHING,
        "mode": config.hum_mode,
        "target": config.hum_target,
        "humidity": humidity,
        "level": 0,
        "reason": None,
        "units": [
            {"entity_id": h, "step": None, "in_control": False, "paused_until": None}
            for h in config.humidifiers
        ],
    }


def describe_humidity(config: RoomConfig, result: HumidityEvaluation | None) -> str | None:
    """Why the humidifiers run as they do."""
    if config.hum_mode == HUM_MANUAL:
        if config.hum_manual_level:
            return f"Manual: every humidifier at level {config.hum_manual_level}"
        return "Manual: each humidifier runs as it is set"
    if result is None:
        return None
    if not any(s.type == HUMIDITY for s in config.sensors):
        return "No humidity sensor"
    if result.humidity is None or result.deficit is None:
        return "No humidity sensor reports a value"
    room = f"Room {round(result.humidity, 1):g} %"
    if result.deficit <= 0:
        return f"{room}: target {config.hum_target} % reached"
    if result.target == 0:
        return f"{room}: starts below {config.hum_target - HUM_START:g} %"
    return f"{room}, {round(result.deficit, 1):g} % below the target {config.hum_target} %"


def aqi_dict(aqi: RoomAqi | None) -> dict[str, Any] | None:
    """The room's AQI for entities and the panel."""
    if aqi is None:
        return None
    return {
        "value": aqi.value,
        "category": aqi.category,
        "main_pollutant": aqi.main,
        "pm25_aqi": aqi.pm25,
        "pm10_aqi": aqi.pm10,
    }


def speeds_of(hass: HomeAssistant, entity_id: str) -> int:
    state = hass.states.get(entity_id)
    return _fan_speeds(state) if state else speed_count(None)


def readings_of(hass: HomeAssistant, config: RoomConfig) -> list[Reading]:
    """The room's sensors with a number now (not its window and presence sensors)."""
    return [
        Reading(s.entity_id, s.type, sensor_value(hass.states.get(s.entity_id), s.attribute))
        for s in config.sensors
        if s.type in SENSOR_TYPES
    ]


def sensor_value(state: State | None, attribute: str | None = None) -> float | None:
    """A sensor's number: its state, or one of its attributes (a climate entity's reading)."""
    if attribute is None:
        return _number(state)
    if state is None or state.state in OFFLINE:
        return None
    value = state.attributes.get(attribute)
    return float(value) if isinstance(value, (int, float)) and math.isfinite(value) else None


def _devices_of(config: RoomConfig) -> set[str]:
    """A room's purifiers, humidifiers (entity ids), thermostat and A/C units (device ids)."""
    return {*config.purifiers, *config.humidifiers, *config.ac_units} | (
        {config.thermostat} if config.thermostat else set()
    )


def suggest_thermostat(heating: list[Thermostat]) -> str | None:
    """An area's main thermostat: its room-level one, else a wrapper, else its only one."""
    for wanted in (
        [t for t in heating if t.room_level],
        [t for t in heating if t.wrapper],
        heating if len(heating) == 1 else [],
    ):
        if wanted:
            return sorted(wanted, key=lambda t: t.title.casefold())[0].device_id
    return None


def contacts_of(hass: HomeAssistant, config: RoomConfig, kind: str) -> list[Contact]:
    """The room's window or presence sensors now: on, off, or no state."""
    contacts = []
    for sensor in config.sensors:
        if sensor.type != kind:
            continue
        state = hass.states.get(sensor.entity_id)
        if state is None or state.state not in (STATE_ON, STATE_OFF):
            contacts.append(Contact(sensor.entity_id, None))
        else:
            contacts.append(
                Contact(sensor.entity_id, state.state == STATE_ON, state.last_changed.timestamp())
            )
    return contacts


def window_dict(window: WindowState) -> dict[str, Any]:
    """The room's windows for entities and the panel."""
    return {"open": window.open, "sensors": list(window.sensors), "since": _iso(window.since)}


def detected_dict(detected: DetectedWindow) -> dict[str, Any]:
    """The room's own window detection for entities and the panel."""
    return {"open": detected.open, "since": _iso(detected.since), "drop": detected.drop}


def trend_dict(trend: Trend | None) -> dict[str, Any] | None:
    """A value changing fast, for the panel."""
    return {"change": trend.change, "minutes": trend.minutes} if trend is not None else None


def presence_dict(presence: PresenceState) -> dict[str, Any]:
    """The room's presence for entities and the panel."""
    return {
        "occupied": presence.occupied,
        "sensors": list(presence.sensors),
        "last_seen": _iso(presence.last_seen),
        "held_until": _iso(presence.held_until),
    }


def _value_text(hass: HomeAssistant, kind: str, value: float, entity_id: str) -> str:
    if kind == AQI:
        return AQI_WORDS.get(round(value), f"{value:g}")
    state = hass.states.get(entity_id)
    unit = state.attributes.get(ATTR_UNIT_OF_MEASUREMENT) if state else None
    return f"{round(value, 1):g}{f' {unit}' if unit else ''}"


def _name(hass: HomeAssistant, entity_id: str) -> str:
    state = hass.states.get(entity_id)
    return state.name if state else entity_id


def describe(hass: HomeAssistant, config: RoomConfig, result: Evaluation | None) -> str | None:
    """Why the room runs at its level: the worst sensor type (or one rising fast).

    The worst type's air quality is named; Quiet and Fast say so, since they
    run the purifiers a level lower or higher for it.
    """
    if config.aq_mode == AQ_MANUAL:
        if config.manual_level:
            return f"Manual: every purifier at level {config.manual_level}"
        return "Manual: each purifier runs as it is set"
    if result is None:
        return None
    if not any(s.type in AIR_TYPES for s in config.sensors):
        return "No air sensors"
    if result.usable == 0:
        return "No air sensor reports a value"
    profile = f" · {word}" if (word := PROFILE_WORDS.get(config.aq_mode)) else ""
    if (rising := result.rising) is not None and rising.value is not None:
        value = _value_text(hass, rising.type, rising.value, rising.entity_id)
        name = _name(hass, rising.entity_id)
        return f"{TYPE_LABELS[rising.type]} {value} ({name}), rising fast{profile}"
    if (worst := result.worst) is None:
        return None
    value = _value_text(hass, worst.type, worst.value, worst.top)
    if len(worst.sensors) == 1:
        source = _name(hass, worst.top)
    else:
        source = f"{COMBINE_WORDS.get(worst.how, 'highest')} of {len(worst.sensors)}"
    name = quality_name(worst.level, worst.type)
    quality = f", {name.lower()}" if name else ""
    return f"{TYPE_LABELS[worst.type]} {value} ({source}){quality}{profile}"


def tank_empty(hass: HomeAssistant, info: Humidifier) -> bool:
    """Out of water or the tank removed: the room skips the unit."""
    if any(
        (state := hass.states.get(e)) is not None and state.state == STATE_ON for e in info.tank
    ):
        return True
    state = hass.states.get(info.entity_id)
    return state is not None and state.attributes.get(ATTR_OUT_OF_WATER) is True


class RoomRunner:
    """One room's control loop."""

    def __init__(self, manager: RoomManager, config: RoomConfig) -> None:
        """Initialize."""
        self.hass = manager.hass
        self.manager = manager
        self.config = config
        self.keeper = LevelKeeper()
        self.evaluation: Evaluation | None = None
        self.paused_until: dict[str, float] = {}
        # a level set on the room's fan, and until when it holds
        self.override: tuple[int, float] | None = None
        # the combined PM2.5 and PM10 over 10 minutes, for the room's AQI
        self._smooth = {PM25: Smoother(), PM10: Smoother()}
        self._targets: dict[str, Step] = {}  # step set per purifier the room runs
        # humidity: its level, and per humidifier the step (or on / off) it runs at
        self.hum_keeper = HumidityKeeper()
        self.hum_evaluation: HumidityEvaluation | None = None
        self.hum_paused_until: dict[str, float] = {}
        self._hum_targets: dict[str, Step | bool] = {}
        # paused after a change by hand, then a new mode or speed for the room:
        # set at the next evaluation, turned on too when that is wanted
        self._taken_back: set[str] = set()
        self._hum_watch: dict[str, str] = {}  # followed entity -> its humidifier
        self.presence = PresenceKeeper()  # occupied, with its hold time
        # an open window from a quick drop of a temperature sensor, and of a CO2 one
        self.window = SensorWindows()
        self.window_co2 = SensorWindows(CO2_WINDOW_DROP, CO2_WINDOW_RISE, CO2_WINDOW_FALL, 0)
        self.trend = TrendTracker()  # values changing fast, shown on the room's page
        self.trends: dict[str, Trend] = {}
        self.cadr_sensors: tuple[str, ...] = ()  # its purifiers' CADR, for the total
        self.filter_sensors: tuple[str, ...] = ()  # its devices' filters, for `problems`
        self.thermo_entities: tuple[str, ...] = ()  # its thermostats', shown
        self._own: deque[str] = deque(maxlen=64)  # context ids of our calls
        self._lock = asyncio.Lock()
        self._unsubs: list[CALLBACK_TYPE] = []
        self._task: asyncio.Task[None] | None = None
        self._again = False
        self._stopped = False

    @callback
    def start(self) -> None:
        """Follow the sensors and members, tick for hold and pause times."""
        self._track()
        self._unsubs.append(async_track_time_interval(self.hass, self._tick, TICK))
        self._schedule()

    @callback
    def _track(self) -> None:
        if self._unsubs:
            self._unsubs.pop(0)()
        self.cadr_sensors = self.manager.cadr_sensors(self.config)
        self.filter_sensors = self.manager.filter_sensors(self.config)
        units = self.manager.humidifiers()
        self._hum_watch = {}
        for unit in self.config.humidifiers:
            info = units.get(unit)
            watched = (unit, info.fan, info.warm, info.mist, *info.tank) if info else (unit,)
            for entity_id in watched:
                if entity_id:
                    self._hum_watch[entity_id] = unit
        self.thermo_entities = self.manager.thermostat_entities(self.config)
        entities = [
            *self.config.purifiers,
            *(s.entity_id for s in self.config.sensors),
            *self.cadr_sensors,
            *self.filter_sensors,
            *self._hum_watch,
            *self.thermo_entities,
        ]
        self._unsubs.insert(
            0, async_track_state_change_event(self.hass, entities, self._state_changed)
        )

    @callback
    def async_devices_changed(self) -> None:
        """A CADR or filter sensor or a humidifier's entity came or went: follow it."""
        if self._stopped:
            return
        before = (
            self.cadr_sensors,
            self.filter_sensors,
            dict(self._hum_watch),
            self.thermo_entities,
        )
        self._track()
        if (
            self.cadr_sensors,
            self.filter_sensors,
            self._hum_watch,
            self.thermo_entities,
        ) != before:
            self.manager.async_notify(self.config.id)
            self._schedule()

    @callback
    def stop(self) -> None:
        """Stop following (unload, delete)."""
        self._stopped = True
        while self._unsubs:
            self._unsubs.pop()()

    @callback
    def _tick(self, _now: datetime) -> None:
        self._schedule()

    @callback
    def _schedule(self) -> None:
        """Evaluate soon; once more after a run in progress."""
        if self._stopped:
            return
        if self._task is not None and not self._task.done():
            self._again = True
            return
        self._task = self.manager.entry.async_create_background_task(
            self.hass, self._async_loop(), f"{DOMAIN} room {self.config.id}"
        )

    async def _async_loop(self) -> None:
        self._again = True
        while self._again and not self._stopped:
            self._again = False
            await self.async_evaluate()

    @callback
    def _state_changed(self, event: Event[EventStateChangedData]) -> None:
        if event.data["entity_id"] in self.config.purifiers:
            self._member_changed(event)
        elif (unit := self._hum_watch.get(event.data["entity_id"])) is not None:
            self._humidifier_changed(event, unit)
        self._schedule()

    @callback
    def _member_changed(self, event: Event[EventStateChangedData]) -> None:
        """A person's change to a purifier pauses the room for it."""
        member = event.data["entity_id"]
        old, new = event.data["old_state"], event.data["new_state"]
        if new is None or new.state in OFFLINE:
            return
        if old is None or old.state in OFFLINE:
            return  # back online: gets the current level
        if (
            not self.config.respect_manual
            or member not in self._targets
            or event.context.id in self._own
            or _fan_view(old) == _fan_view(new)
        ):
            return
        if _at_step(new, self._targets[member]):
            return  # what we set, reported late
        self.paused_until[member] = _now() + self.config.manual_pause_min * 60
        self._targets.pop(member, None)
        _LOGGER.debug("%s changed by hand: room %s pauses it", member, self.config.id)
        self.manager.async_notify(self.config.id)

    @callback
    def _humidifier_changed(self, event: Event[EventStateChangedData], unit: str) -> None:
        """A person's change to a humidifier (power, mist, mode, warm mist) pauses it."""
        entity_id = event.data["entity_id"]
        old, new = event.data["old_state"], event.data["new_state"]
        if new is None or new.state in OFFLINE or old is None or old.state in OFFLINE:
            return
        if (
            not self.config.hum_respect_manual
            or unit not in self._hum_targets
            or event.context.id in self._own
        ):
            return
        target = self._hum_targets[unit]
        info = self.manager.humidifiers().get(unit)
        if info is not None and entity_id == info.fan:
            if _fan_view(old) == _fan_view(new) or (
                not isinstance(target, bool) and _at_step(new, target)
            ):
                return
        elif info is not None and entity_id in (info.warm, info.mist):
            if old.state == new.state:
                return
        elif (info is None or info.fan is None) and entity_id == unit:
            if old.state == new.state or (new.state == STATE_ON) == target:
                return
        else:
            return  # the tank, or the humidifier entity: no change of a person's
        self.hum_paused_until[unit] = _now() + self.config.hum_manual_pause_min * 60
        self._hum_targets.pop(unit, None)
        _LOGGER.debug("%s changed by hand: room %s pauses it", unit, self.config.id)
        self.manager.async_notify(self.config.id)

    async def async_update_config(self, config: RoomConfig) -> None:
        """New settings; purifiers that left are let go (they stay as they are).

        Turned off, the room turns its purifiers off: off means off, also for
        one paused after a change by hand. A new mode ends a level set on the
        fan. A new mode or level for the purifiers, or a new mode, level or
        target for the humidifiers, ends their pauses after a change by hand:
        the room sets them at once.
        """
        async with self._lock:
            old = self.config
            self._release([m for m in self._targets if m not in config.purifiers])
            for member in set(self.paused_until) - set(config.purifiers):
                del self.paused_until[member]
            self.config = config
            if old.enabled and not config.enabled:
                self.override = None
                await self._async_turn_off_members()
            if old.aq_mode != config.aq_mode:
                self.override = None
            if (old.aq_mode, old.manual_level) != (config.aq_mode, config.manual_level):
                self._take_back(self.paused_until)
            if (old.hum_mode, old.hum_manual_level, old.hum_target) != (
                config.hum_mode,
                config.hum_manual_level,
                config.hum_target,
            ):
                self._take_back(self.hum_paused_until)
            for unit in [u for u in self._hum_targets if u not in config.humidifiers]:
                del self._hum_targets[unit]
            for unit in set(self.hum_paused_until) - set(config.humidifiers):
                del self.hum_paused_until[unit]
            if old.hum_enabled and not config.hum_enabled:
                await self._async_turn_off_humidifiers()
            if (
                set(old.purifiers) != set(config.purifiers)
                or set(old.humidifiers) != set(config.humidifiers)
                or old.sensors != config.sensors
            ):
                self._track()
        self._schedule()

    @callback
    def set_override(self, level: int) -> None:
        """Run at this level for one hold time (at least a minute), then as before.

        Purifiers paused after a change by hand take the level too.
        """
        hold_s = max(self.config.hold_min * 60, 60)
        self.override = (min(max(level, 1), MAX_LEVEL), _now() + hold_s)
        self._take_back(self.paused_until)
        self._schedule()

    @callback
    def take_back(self, groups: Iterable[str]) -> None:
        """End the leave-alone time of a group's devices (purifiers, humidifiers) now."""
        groups = set(groups)
        if "purifiers" in groups:
            self._take_back(self.paused_until)
        if "humidifiers" in groups:
            self._take_back(self.hum_paused_until)
        self._schedule()

    @callback
    def _take_back(self, paused: dict[str, float]) -> None:
        """End the pauses after a change by hand: the room sets those devices again."""
        if paused:
            _LOGGER.debug("room %s takes back %s", self.config.id, sorted(paused))
        self._taken_back.update(paused)
        paused.clear()

    @callback
    def humidity_state(self, humidity: float | None) -> dict[str, Any]:
        """Humidity: status, level, why, and each humidifier."""
        config = self.config
        result = self.hum_evaluation
        level = self.hum_level
        if not config.hum_enabled:
            status = STATUS_PAUSED
        elif config.hum_mode == HUM_MANUAL:
            status = STATUS_MANUAL
        elif level > 0:
            status = STATUS_IN_CONTROL
        elif not any(s.type == HUMIDITY for s in config.sensors) or self.hum_keeper.released:
            status = STATUS_NO_SENSORS
        else:
            status = STATUS_REACHED
        return {
            "status": status,
            "mode": config.hum_mode,
            "target": config.hum_target,
            "humidity": humidity,
            "level": level if config.hum_enabled else 0,
            "reason": describe_humidity(config, result) if config.hum_enabled else None,
            "units": [
                {
                    "entity_id": unit,
                    "step": self._hum_targets.get(unit),
                    "in_control": unit in self._hum_targets,
                    "paused_until": _iso(self.hum_paused_until.get(unit)),
                }
                for unit in config.humidifiers
            ],
        }

    @callback
    def aqi(self) -> RoomAqi | None:
        """The room's AQI from the last 10 minutes of PM2.5 and PM10."""
        now = _now()
        return room_aqi(self._smooth[PM25].mean(now), self._smooth[PM10].mean(now))

    async def async_apply_now(self) -> None:
        """Set every member for the sensors' level now, also ones changed by hand."""
        async with self._lock:
            self.paused_until.clear()
            self.hum_paused_until.clear()
        await self.async_evaluate(now_level=True)

    async def async_release(self) -> None:
        """Stop and let go of every member (delete); they stay as they are."""
        self.stop()
        async with self._lock:
            self._release(list(self._targets))
            self._hum_targets.clear()

    async def _async_turn_off_humidifiers(self) -> None:
        """Turn off every humidifier that is on (the humidity control was turned off)."""
        self.hum_paused_until.clear()
        self._hum_targets.clear()
        self.hum_keeper.release()
        units = self.manager.humidifiers()
        for unit in self.config.humidifiers:
            info = units.get(unit)
            entity_id = (info.fan or unit) if info is not None else unit
            state = self.hass.states.get(entity_id)
            if entity_id and state is not None and state.state == STATE_ON:
                await self._async_call(
                    SERVICE_TURN_OFF, {ATTR_ENTITY_ID: entity_id}, _domain(entity_id)
                )

    async def _async_turn_off_members(self) -> None:
        """Turn off every purifier that is on (the room was turned off); then let go."""
        self.paused_until.clear()
        self._release(list(self._targets))
        for member in self.config.purifiers:
            state = self.hass.states.get(member)
            if state is not None and state.state == STATE_ON:
                await self._async_call(SERVICE_TURN_OFF, {ATTR_ENTITY_ID: member})

    @callback
    def _release(self, members: Iterable[str]) -> None:
        """Let go of purifiers: nothing is sent, they keep running as they are."""
        for member in members:
            self._targets.pop(member, None)

    def _detect_windows(self, readings: list[Reading], now: float) -> None:
        """An open window from a quick drop of a temperature or CO2 sensor, as set."""
        detect = self.config.window_detect
        for on, detector, kind in (
            (detect.temperature, self.window, TEMPERATURE),
            (detect.co2, self.window_co2, CO2),
        ):
            if on:
                detector.step({r.entity_id: r.value for r in readings if r.type == kind}, now)
            else:
                detector.reset()

    async def async_evaluate(self, *, now_level: bool = False) -> None:
        """Move the level and apply it, or let go at level 0 (and in Manual).

        `now_level` takes the sensors' level at once, without the hold time.
        A level set on the fan runs for its hold time, over the mode.
        """
        async with self._lock:
            if self._stopped:
                return
            now = _now()
            config = self.config
            for paused in (self.paused_until, self.hum_paused_until):
                for member, until in list(paused.items()):
                    if until <= now:
                        del paused[member]
            if self.override is not None and self.override[1] <= now:
                self.override = None
            readings = readings_of(self.hass, config)
            values = {t.type: t.value for t in type_values(config, readings)}
            self._smooth_values(values, now)
            self.trends = self.trend.step(values, now)
            self.presence.step(
                contacts_of(self.hass, config, PRESENCE), now, config.presence_hold_min * 60
            )
            self._detect_windows(readings, now)
            if not config.enabled or config.aq_mode == AQ_MANUAL:
                self.keeper.release()
                self.evaluation = None
            else:
                self.evaluation = self.keeper.step(config, readings, now, now_level=now_level)
            level = self.level
            if level == 0:
                self._release(list(self._targets))
            else:
                for member in config.purifiers:
                    await self._async_set(member, level)
            await self._async_humidity(values.get(HUMIDITY), now, now_level=now_level)
            self._taken_back.clear()
        self.manager.async_notify(config.id)

    async def _async_humidity(self, humidity: float | None, now: float, *, now_level: bool) -> None:
        """Humidity: run the humidifiers for the room's humidity, or let go."""
        config = self.config
        manual = config.hum_mode == HUM_MANUAL
        if not config.humidifiers or not config.hum_enabled or manual:
            self.hum_keeper.release()
            self.hum_evaluation = None
            if not (config.humidifiers and config.hum_enabled and config.hum_manual_level):
                self._hum_targets.clear()
                return
        else:
            self.hum_evaluation = self.hum_keeper.step(config, humidity, now, now_level=now_level)
            if self.hum_keeper.released:
                self._hum_targets.clear()
                return
        units = self.manager.humidifiers()
        for unit in config.humidifiers:
            await self._async_set_humidifier(unit, units.get(unit), self.hum_level)

    async def _async_set_on_off(self, unit: str, level: int) -> None:
        """A unit that is only switched on and off: on at any level above 0."""
        state = self.hass.states.get(unit)
        if state is None or state.state in OFFLINE:
            return
        want_on, is_on = level > 0, state.state == STATE_ON
        if (
            want_on
            and not is_on
            and not self._may_turn_on(unit, self.config.hum_turn_on, self._hum_targets)
        ):
            return
        self._hum_targets[unit] = want_on
        if want_on != is_on:
            service = SERVICE_TURN_ON if want_on else SERVICE_TURN_OFF
            await self._async_call(service, {ATTR_ENTITY_ID: unit}, _domain(unit))

    async def _async_set_without_fan(self, unit: str, info: Humidifier, level: int) -> None:
        """A humidifier with no fan of ours (mapped): on or off, and its mist number."""
        if tank_empty(self.hass, info):
            self._hum_targets.pop(unit, None)
            return
        await self._async_set_on_off(unit, level)
        if not info.mist or self._hum_targets.get(unit) is not True:
            return
        state = self.hass.states.get(info.mist)
        step = mist_step(state, level, self.config.mist_of(unit))
        if step is None:
            return
        value = mist_values(state)[step - 1]
        if _number(state) != value:
            await self._async_call(
                SERVICE_SET_VALUE, {ATTR_ENTITY_ID: info.mist, ATTR_VALUE: value}, NUMBER_DOMAIN
            )

    async def _async_set_humidifier(self, unit: str, info: Humidifier | None, level: int) -> None:
        """Put a humidifier at its mist for the level (off at 0), or a unit on or off."""
        config = self.config
        if unit in self.hum_paused_until:
            return
        if info is None:
            # one of Room Climate's own humidifiers the index does not know (yet)
            # is not switched on and off as a plain unit
            entry = er.async_get(self.hass).async_get(unit)
            if entry is None or entry.platform != DOMAIN:
                await self._async_set_on_off(unit, level)
            return
        if info.fan is None:
            await self._async_set_without_fan(unit, info, level)
            return
        state = self.hass.states.get(info.fan)
        if state is None or state.state in OFFLINE:
            return
        if tank_empty(self.hass, info):
            self._hum_targets.pop(unit, None)
            return
        is_on = state.state == STATE_ON
        if (
            level > 0
            and not is_on
            and not self._may_turn_on(unit, config.hum_turn_on, self._hum_targets)
        ):
            return
        step = (
            STEP_OFF
            if level == 0
            else member_step(
                level,
                _fan_speeds(state),
                has_sleep(state),
                config.mist_of(unit),
                HUM_MAX_LEVEL,
            )
        )
        if step is None:
            return
        self._hum_targets[unit] = step
        if not _at_step(state, step):
            await self._async_fan_step(info.fan, state, step)
        if info.warm and step != STEP_OFF:
            want = config.warm_of(unit, level)
            warm = _number(self.hass.states.get(info.warm))
            if warm is not None and round(warm) != want:
                await self._async_call(
                    SERVICE_SET_VALUE,
                    {ATTR_ENTITY_ID: info.warm, ATTR_VALUE: want},
                    NUMBER_DOMAIN,
                )

    @property
    def level(self) -> int:
        """The level the purifiers run at: one set on the fan, Manual's, or the sensors'."""
        if not self.config.enabled:
            return 0
        if self.override is not None:
            return self.override[0]
        if self.config.aq_mode == AQ_MANUAL:
            return self.config.manual_level or 0
        return self.keeper.level

    @property
    def hum_level(self) -> int:
        """The level the humidifiers run at: Manual's, or the humidity's."""
        if self.config.hum_mode == HUM_MANUAL:
            return self.config.hum_manual_level or 0
        return self.hum_keeper.level

    @callback
    def _smooth_values(self, values: dict[str, float], now: float) -> None:
        """Add the combined PM2.5 and PM10 to their 10-minute averages."""
        for kind, smoother in self._smooth.items():
            smoother.add(now, values.get(kind))

    async def _async_set(self, member: str, level: int) -> None:
        """Put a purifier at its step for the level: Off, Sleep, or Manual at a speed."""
        if member in self.paused_until:
            return
        state = self.hass.states.get(member)
        if state is None or state.state in OFFLINE:
            return
        is_on = state.state == STATE_ON
        if not is_on and not self._may_turn_on(member, self.config.turn_on, self._targets):
            return
        speeds = _fan_speeds(state)
        step = purifier_step(
            level, speeds, has_sleep(state), self.config.speeds_of(member), self.config.aq_mode
        )
        if step is None:
            return
        self._targets[member] = step
        if not _at_step(state, step):
            await self._async_fan_step(member, state, step)

    def _may_turn_on(self, entity_id: str, turn_on: bool, running: Mapping[str, Any]) -> bool:
        """Turned on by the room: always (`turn_on`), one it runs, or one taken back."""
        return turn_on or entity_id in running or entity_id in self._taken_back

    async def _async_fan_step(self, member: str, state: State, step: Step) -> None:
        """Put a fan (a purifier, a humidifier's mist) at a step: Off, Sleep or a speed."""
        speeds = _fan_speeds(state)
        if step == STEP_OFF:
            await self._async_call(SERVICE_TURN_OFF, {ATTR_ENTITY_ID: member})
            return
        if step == STEP_SLEEP:
            await self._async_call(
                SERVICE_TURN_ON,
                {ATTR_ENTITY_ID: member, ATTR_PRESET_MODE: fan_preset(state, PRESET_SLEEP)},
            )
            return
        speed = int(step)
        if _has_turbo(state) and speed == speeds:
            await self._async_call(
                SERVICE_TURN_ON,
                {ATTR_ENTITY_ID: member, ATTR_PRESET_MODE: fan_preset(state, PRESET_TURBO)},
            )
            return
        # a speed takes the levoit fan out of Auto / Sleep / Turbo into Manual
        fan_speeds = speed_count(state.attributes.get(ATTR_PERCENTAGE_STEP))
        await self._async_call(
            SERVICE_TURN_ON,
            {
                ATTR_ENTITY_ID: member,
                ATTR_PERCENTAGE: ranged_value_to_percentage((1, fan_speeds), speed),
            },
        )

    async def _async_call(
        self, service: str, data: dict[str, Any], domain: str = FAN_DOMAIN
    ) -> None:
        """A service with our own context (so its changes are not a person's)."""
        context = Context()
        self._own.append(context.id)
        try:
            await self.hass.services.async_call(
                domain, service, data, blocking=True, context=context
            )
        except HomeAssistantError as err:
            _LOGGER.warning(
                "Room %s: %s on %s failed: %s",
                self.manager.room_name(self.config),
                service,
                data[ATTR_ENTITY_ID],
                err,
            )

    @callback
    def state(self) -> dict[str, Any]:
        """Status, level, reason and purifiers, for entities and the panel."""
        config = self.config
        level = self.level
        result = self.evaluation
        no_air = not any(s.type in AIR_TYPES for s in config.sensors)
        if not config.enabled:
            status = STATUS_PAUSED
        elif self.override is not None:
            status = STATUS_OVERRIDE
        elif config.aq_mode == AQ_MANUAL:
            status = STATUS_MANUAL
        elif level > 0:
            status = STATUS_IN_CONTROL
        elif no_air or (result is not None and result.usable == 0):
            status = STATUS_NO_SENSORS
        else:
            status = STATUS_WATCHING
        if self.override is not None and config.enabled:
            reason: str | None = f"Level {level} set on the fan"
        else:
            reason = describe(self.hass, config, result) if config.enabled else None
        return {
            "status": status,
            "aq_mode": config.aq_mode,
            "level": level,
            "sensor_level": result.sensor_level if result else None,
            "override_until": _iso(self.override[1]) if self.override else None,
            "reason": reason,
            "worst": result.worst.top if result and result.worst else None,
            "worst_type": result.worst.type if result and result.worst else None,
            "rising": result.rising.entity_id if result and result.rising else None,
            "sensor_levels": dict(result.levels) if result else {},
            "members": [
                {
                    "entity_id": member,
                    "speed": self._targets.get(member),
                    "in_control": member in self._targets,
                    "paused_until": _iso(self.paused_until.get(member)),
                }
                for member in config.purifiers
            ],
        }
