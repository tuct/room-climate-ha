"""Mapping by hand: which devices can be mapped, and which entity suggests itself for a role.

A device can be mapped when it has a fan or a humidifier entity, or a
temperature it can be set to (a `number` in °C or °F: a heating circuit
read through a gateway), no profile maps it (ours or a shipped one) and it
is not Room Climate's own (a room). A climate entity's device is the
climate profile's: its mapping is corrected, not made.
Devices mapped by hand already are listed too, to edit.

Suggestions are only suggestions: the user confirms each role. An entity
fits a role by its domain (it must match), then by what it says about
itself: its device class, its unit, and words in its name, translation key,
unique id or entity id. Every role of the kind gets its candidates (every
entity of the role's domain, the best first), and the best pairs are
picked, each entity for one role.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
import re
from typing import TYPE_CHECKING, Any

from homeassistant.const import ATTR_UNIT_OF_MEASUREMENT, PERCENTAGE
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .const import DOMAIN, KIND_HUMIDIFIER, KIND_PURIFIER, KIND_THERMOSTAT, SOURCE_MAPPED
from .contract import FEATURES, OPTIONS, REQUIRED, ROLES, SECTIONS, roles_of
from .controls import DEFAULT_NAMES

if TYPE_CHECKING:
    from .device_store import DeviceStore
    from .devices import DeviceIndex


@dataclass(frozen=True)
class Rule:
    """What makes an entity of the role's domain fit it."""

    device_classes: tuple[str, ...] = ()
    words: tuple[str, ...] = ()  # each one found adds to the score
    not_words: tuple[str, ...] = ()  # each one found takes away
    unit: str | None = None  # must be this unit
    any: bool = False  # the domain alone fits (a little)
    units: tuple[str, ...] = ()  # must be one of these units


TEMPERATURE_UNITS = ("°C", "°F")

# role key -> its rule; roles without one are only offered, never picked
RULES: dict[str, Rule] = {
    "fan.fan": Rule(any=True, not_words=("mist", "humid")),
    "fan.humidifier": Rule(words=("mist", "humid"), any=True),
    "humidifier.humidifier": Rule(any=True),
    "number.timer": Rule(words=("timer",)),
    "text_sensor.timer_duration_remaining": Rule(
        device_classes=("duration",), words=("timer", "time left"), not_words=("filter", "clean")
    ),
    "switch.display": Rule(words=("display", "screen", "led")),
    "switch.child_lock": Rule(words=("child lock", "lock")),
    "switch.light_detect": Rule(words=("light detect", "light sensor", "auto brightness")),
    "binary_sensor.dark_detected": Rule(words=("dark",)),
    "select.nightlight": Rule(words=("night light", "nightlight")),
    # a buzzer switch is the opposite (on: beeps), so only mute
    "switch.mute": Rule(words=("mute",)),
    "number.vent_angle": Rule(words=("angle", "vent")),
    "sensor.pm25": Rule(device_classes=("pm25",), words=("pm2 5", "pm25")),
    "sensor.pm1_0": Rule(device_classes=("pm1",), words=("pm1 ", "pm1 0")),
    "sensor.pm10": Rule(device_classes=("pm10",), words=("pm10",)),
    "sensor.aqi_index": Rule(device_classes=("aqi",), words=("aqi",)),
    "sensor.tvoc": Rule(
        device_classes=("volatile_organic_compounds", "volatile_organic_compounds_parts"),
        words=("voc",),
    ),
    "sensor.ambient_light": Rule(device_classes=("illuminance",)),
    "sensor.filter_life_left": Rule(words=("filter",), unit=PERCENTAGE),
    "binary_sensor.filter_low": Rule(words=("filter",)),
    "button.reset_filter_stats": Rule(words=("filter",)),
    "sensor.current_cadr": Rule(words=("cadr",)),
    "switch.self_clean": Rule(words=("self clean", "clean"), not_words=("remind",)),
    "binary_sensor.cover_open": Rule(device_classes=("door", "opening"), words=("cover", "lid")),
    "text_sensor.error_message": Rule(words=("error", "fault")),
    "number.humidity_target": Rule(device_classes=("humidity",), words=("target",)),
    "sensor.humidity": Rule(device_classes=("humidity",)),
    "binary_sensor.humidifying": Rule(words=("humidifying",)),
    "binary_sensor.dry_active": Rule(words=("drying", "dry")),
    "number.warm_level": Rule(words=("warm",)),
    "number.mist_level": Rule(words=("mist",), not_words=("warm",)),
    "switch.auto_off": Rule(words=("auto off", "auto stop", "automatic stop")),
    "binary_sensor.target_reached": Rule(words=("target reached", "reached")),
    "sensor.temperature": Rule(device_classes=("temperature",)),
    "sensor.mist_level": Rule(words=("mist",), not_words=("warm",)),
    "binary_sensor.water_tank_empty": Rule(
        device_classes=("problem", "moisture"),
        words=("water", "lack", "empty", "no water"),
        not_words=("lift", "removed"),
    ),
    "binary_sensor.tank_removed": Rule(words=("tank lift", "lifted", "removed", "tank")),
    "sensor.water_level": Rule(words=("water level", "tank level", "water"), unit="%"),
    "light.nightlight": Rule(any=True),
    "select.dry_level": Rule(words=("dry",)),
    "switch.auto_dry_power_off": Rule(
        words=("dry", "power off", "turn off"), not_words=("water", "empty")
    ),
    "switch.auto_dry_water_empty": Rule(words=("dry", "water", "empty")),
    "switch.cleaning_reminder": Rule(words=("clean", "remind"), not_words=("self",)),
    "number.cleaning_interval": Rule(words=("clean", "interval")),
    "binary_sensor.cleaning_due": Rule(words=("clean", "due")),
    "button.cleaning_done": Rule(words=("clean", "done")),
    "update.firmware": Rule(device_classes=("firmware",), any=True),
    "binary_sensor.update_available": Rule(device_classes=("update",)),
    "sensor.firmware_version": Rule(
        words=("firmware", "version"), not_words=("latest", "available", "new")
    ),
    "sensor.firmware_latest": Rule(words=("latest", "available", "new")),
    "button.firmware_install": Rule(device_classes=("update",), words=("install",)),
    # thermostats
    "climate.climate": Rule(any=True),
    "sensor.current_temperature": Rule(
        device_classes=("temperature",),
        words=("current", "room", "actual", "measured"),
        not_words=("target", "setpoint", "set ", "offset", "flow", "outdoor"),
    ),
    "sensor.target_temperature": Rule(
        words=("target", "setpoint", "set point", "set "), units=TEMPERATURE_UNITS
    ),
    "number.target_temperature": Rule(
        words=("target", "setpoint", "set point", "set "),
        not_words=("offset",),
        units=TEMPERATURE_UNITS,
    ),
    "binary_sensor.heating": Rule(
        device_classes=("heat", "running"), words=("heating", "call for heat", "burner")
    ),
    "sensor.hvac_action": Rule(words=("hvac action", "action")),
    "sensor.mode": Rule(words=("mode", "schedule", "program"), not_words=("display",)),
    "binary_sensor.override": Rule(words=("override", "manual")),
    "sensor.override_until": Rule(device_classes=("timestamp",), words=("until", "override")),
    "switch.boost": Rule(words=("boost",)),
    "sensor.boost_remaining": Rule(device_classes=("duration",), words=("boost",)),
    "switch.eco": Rule(words=("eco",)),
    "binary_sensor.window_open": Rule(device_classes=("window", "opening"), words=("window",)),
    "switch.window_detection": Rule(words=("window",)),
    "sensor.valve_position": Rule(words=("valve", "tappet", "position")),
    "sensor.battery": Rule(device_classes=("battery",)),
}

_SEP = re.compile(r"[\s_.\-:/]+")


def _text(entry: er.RegistryEntry) -> str:
    """What an entity says about itself, in plain words."""
    parts = (
        entry.name,
        entry.original_name,
        entry.translation_key,
        entry.unique_id,
        entry.entity_id.split(".", 1)[1],
    )
    return " " + _SEP.sub(" ", " ".join(str(p) for p in parts if p).casefold()) + " "


def score(rule: Rule, entry: er.RegistryEntry, unit: str | None) -> float:
    """How well an entity fits; 0 when it does not."""
    if rule.unit is not None and unit != rule.unit:
        return 0
    if rule.units and unit not in rule.units:
        return 0
    text = _text(entry)
    device_class = entry.device_class or entry.original_device_class
    value = 3.0 if device_class and device_class in rule.device_classes else 0.0
    value += sum(1 for word in rule.words if f" {word}" in text)
    if value == 0 and rule.any:
        value = 0.5
    if value > 0:
        value -= sum(2 for word in rule.not_words if f" {word}" in text)
    return max(value, 0)


@callback
def device_entities(hass: HomeAssistant, device_id: str) -> list[er.RegistryEntry]:
    """A device's enabled entities, by entity id."""
    entries = er.async_entries_for_device(er.async_get(hass), device_id)
    return sorted((e for e in entries if e.disabled_by is None), key=lambda e: e.entity_id)


def _unit(hass: HomeAssistant, entry: er.RegistryEntry) -> str | None:
    if entry.unit_of_measurement:
        return entry.unit_of_measurement
    state = hass.states.get(entry.entity_id)
    return state.attributes.get(ATTR_UNIT_OF_MEASUREMENT) if state is not None else None


def _is_setpoint(hass: HomeAssistant | None, entry: er.RegistryEntry) -> bool:
    """A number in °C or °F: a temperature it can be set to."""
    unit = _unit(hass, entry) if hass is not None else entry.unit_of_measurement
    return entry.domain == "number" and unit in TEMPERATURE_UNITS


def guess_kind(entries: Iterable[er.RegistryEntry], hass: HomeAssistant | None = None) -> str:
    """A humidifier when it has a humidifier entity or a mist fan; a thermostat
    when it has a climate entity, or a setpoint and no fan; else a purifier."""
    entries = list(entries)
    if any(e.domain == "climate" for e in entries):
        return KIND_THERMOSTAT
    if not any(e.domain in ("fan", "humidifier") for e in entries) and any(
        _is_setpoint(hass, e) for e in entries
    ):
        return KIND_THERMOSTAT
    if any(e.domain == "humidifier" for e in entries):
        return KIND_HUMIDIFIER
    fans = [e for e in entries if e.domain == "fan"]
    if fans and all(" mist" in _text(e) or " humid" in _text(e) for e in fans):
        return KIND_HUMIDIFIER
    return KIND_PURIFIER


@callback
def suggest(hass: HomeAssistant, device_id: str, kind: str | None = None) -> dict[str, Any]:
    """The roles a device's entities suggest, its candidates per role and its entities."""
    entries = device_entities(hass, device_id)
    kind = kind or guess_kind(entries, hass)
    units = {e.entity_id: _unit(hass, e) for e in entries}
    roles = roles_of(kind, mappable_only=True)
    candidates: dict[str, list[str]] = {}
    pairs: list[tuple[float, int, str, str]] = []
    for order, role in enumerate(roles):
        rule = RULES.get(role.key)
        fits = []
        for entry in entries:
            if entry.domain != role.domain:
                continue
            value = score(rule, entry, units[entry.entity_id]) if rule else 0
            fits.append((value, entry.entity_id))
            if value > 0:
                pairs.append((value, order, role.key, entry.entity_id))
        if fits:
            candidates[role.key] = [e for _v, e in sorted(fits, key=lambda f: (-f[0], f[1]))]
    # the best pairs first; a tie goes to the role first in the contract
    picked: dict[str, str] = {}
    used: set[str] = set()
    for _value, _order, key, entity_id in sorted(pairs, key=lambda p: (-p[0], p[1], p[3])):
        if key not in picked and entity_id not in used:
            picked[key] = entity_id
            used.add(entity_id)
    order = {role.key: i for i, role in enumerate(roles)}
    picked = dict(sorted(picked.items(), key=lambda kv: order[kv[0]]))
    device = dr.async_get(hass).async_get(device_id)
    return {
        "device_id": device_id,
        "title": (device.name_by_user or device.name) if device is not None else None,
        "kind": kind,
        "roles": picked,
        "candidates": candidates,
        "entities": [
            {
                "entity_id": e.entity_id,
                "domain": e.domain,
                "name": e.name or e.original_name,
                "device_class": e.device_class or e.original_device_class,
                "unit": units[e.entity_id],
            }
            for e in entries
        ],
    }


@callback
def mappable_devices(hass: HomeAssistant, index: DeviceIndex, store: DeviceStore) -> list[dict]:
    """Devices that can be mapped by hand: a fan or humidifier, and no profile maps them."""
    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)
    by_device: dict[str, list[er.RegistryEntry]] = {}
    for entry in ent_reg.entities.values():
        if entry.device_id and entry.disabled_by is None:
            by_device.setdefault(entry.device_id, []).append(entry)
    found = []
    for device_id, entries in by_device.items():
        if not any(e.domain in ("fan", "humidifier") or _is_setpoint(hass, e) for e in entries):
            continue
        if any(e.platform == DOMAIN for e in entries):
            continue  # a room's device
        mapped = index.devices.get(device_id)
        if mapped is not None and mapped.source != SOURCE_MAPPED:
            continue  # ours, or a profile's
        if (device := dev_reg.async_get(device_id)) is None:
            continue
        config_entry = (
            hass.config_entries.async_get_entry(device.config_entry_id)
            if device.config_entry_id
            else None
        )
        integration = config_entry.domain if config_entry is not None else None
        record = store.get(device_id)
        found.append(
            {
                "device_id": device_id,
                "title": device.name_by_user or device.name or device_id,
                "manufacturer": device.manufacturer,
                "model": device.model,
                "integration": integration,
                "area_id": device.area_id,
                "kind": record.kind or guess_kind(entries, hass),
                "mapped": mapped is not None,
                "ignored": record.ignored,
            }
        )
    return sorted(found, key=lambda d: (not d["mapped"], str(d["title"]).casefold()))


def contract() -> dict[str, Any]:
    """The contract as the mapping editor needs it: the roles that can be mapped."""
    return {
        "roles": [
            {
                "key": role.key,
                "label": label(role.key),
                "domain": role.domain,
                "kinds": list(role.kinds),
                "section": role.section,
                "meaning": role.meaning,
            }
            for role in ROLES.values()
            if role.mappable
        ],
        "required": {
            kind: [list(option) for option in options] for kind, options in REQUIRED.items()
        },
        "features": [
            {
                "key": f.key,
                "name": f.name,
                "kinds": list(f.kinds),
                "main": list(f.main),
                "others": list(f.others),
            }
            for f in FEATURES.values()
            if f.mappable
        ],
        "options": {
            o.key: {
                "kinds": list(o.kinds),
                "meaning": o.meaning,
                "values": list(o.values),
                "default": o.default,
            }
            for o in OPTIONS.values()
        },
        "sections": dict(SECTIONS),
    }


def label(key: str) -> str:
    """A role's short name: the entity name our configs give it, else its key in words."""
    names = DEFAULT_NAMES.get(key)
    if names:
        return names[0]
    return key.split(".", 1)[1].replace("_", " ").capitalize()


def _common_prefix(values: list[str]) -> str:
    if not values:
        return ""
    first, last = min(values), max(values)
    size = next((i for i, (a, b) in enumerate(zip(first, last, strict=False)) if a != b), None)
    return first[: size if size is not None else min(len(first), len(last))]


@callback
def profile_snippet(
    hass: HomeAssistant,
    device_id: str,
    kind: str,
    controls: dict[str, str],
    options: dict[str, bool],
) -> str:
    """A mapped device as a ProfileSpec, to start a profile for its integration from.

    Each role is matched the way a profile matches, by what survives a rename:
    the entity's translation key, else its unique id's own suffix (after what
    the device's unique ids share), else its device class.
    """
    dev_reg, ent_reg = dr.async_get(hass), er.async_get(hass)
    device = dev_reg.async_get(device_id)
    config_entry = (
        hass.config_entries.async_get_entry(device.config_entry_id)
        if device is not None and device.config_entry_id
        else None
    )
    integration = config_entry.domain if config_entry is not None else "integration"
    entries = er.async_entries_for_device(ent_reg, device_id, include_disabled_entities=True)
    prefix = _common_prefix([e.unique_id for e in entries]) if len(entries) > 1 else ""
    lines = []
    for key, entity_id in controls.items():
        entry = ent_reg.async_get(entity_id)
        if entry is None or key not in ROLES:
            continue
        args = [f'"{entry.domain}"']
        device_class = entry.device_class or entry.original_device_class
        if entry.translation_key:
            args.append(f'translation_key="{entry.translation_key}"')
        elif entry.device_id == device_id and len(entry.unique_id) > len(prefix):
            args.append(f'suffix="{entry.unique_id[len(prefix) :]}"')
        elif device_class:
            args.append(f'device_class="{device_class}"')
        lines.append(f'        "{key}": (Match({", ".join(args)}),),')
    model = (device.model_id or device.model) if device is not None else None
    on = sorted(k for k, v in options.items() if v)
    model_spec = f'ModelSpec("{kind}"' + (
        f", options=frozenset({{{', '.join(repr(o) for o in on)}}})" if on else ""
    )
    manufacturer = device.manufacturer if device is not None else None
    return "\n".join(
        [
            "ProfileSpec(",
            f'    source="{integration}",',
            "    version=1,",
            f'    integration="{integration}",',
            *([f'    manufacturer="{manufacturer}",'] if manufacturer else []),
            f'    models={{"{model or "MODEL"}": {model_spec})}},',
            "    roles={",
            *lines,
            "    },",
            ")",
        ]
    )
