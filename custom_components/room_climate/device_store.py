"""What the user adds to a device, stored per Home Assistant device id.

* **Custom sections:** sections of the device page for what no role and no
  feature covers (an ionizer switch, another brand's auto clean, a sensor
  added to someone's own ESPHome config). A section has a title and rows; a
  row is one of the device's own entities, with an optional label (default:
  the entity's name) and hint.
* **A mapping:** a kind, its roles (role key -> entity id, see contract.py)
  and options. A device no profile maps becomes a mapped device with it
  (profiles/mapped.py). Its required roles must be filled.
* **Corrections** to a profile's mapping: roles and options without a kind,
  laid over what the profile finds (profiles/rules.py).
* **Ignored:** the user does not want the device mapped by a profile.

Records belong to Levoit devices and mapped devices alike. A record goes
when its device is deleted from Home Assistant.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
import logging
from typing import Any
from uuid import uuid4

from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback, valid_entity_id
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.storage import Store

from .const import DOMAIN
from .contract import BOTH, OPTIONS, ROLES, missing_required

_LOGGER = logging.getLogger(__name__)

STORAGE_KEY = f"{DOMAIN}.device_store"
STORAGE_VERSION = 1

MAX_SECTIONS = 20
MAX_ROWS = 40
MAX_TITLE = 60
MAX_HINT = 200

ERR_INVALID = "invalid"
ERR_DEVICE = "device"
ERR_ENTITY = "entity"
ERR_REQUIRED = "required"
ERR_MAPPED = "mapped"  # a profile maps the device already


class StoreError(ValueError):
    """A record that cannot be saved."""

    def __init__(self, code: str, message: str) -> None:
        """Initialize."""
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class Row:
    """One entity of the device, with its label and hint."""

    entity_id: str
    label: str | None = None
    hint: str | None = None

    def as_dict(self) -> dict[str, Any]:
        """For storage and the panel."""
        return {"entity_id": self.entity_id, "label": self.label, "hint": self.hint}


@dataclass(frozen=True)
class Section:
    """A custom section: a title and its rows."""

    id: str
    title: str
    rows: tuple[Row, ...] = ()

    def as_dict(self) -> dict[str, Any]:
        """For storage and the panel."""
        return {"id": self.id, "title": self.title, "rows": [r.as_dict() for r in self.rows]}


@dataclass(frozen=True)
class DeviceRecord:
    """What is stored for one device."""

    sections: tuple[Section, ...] = ()
    kind: str | None = None  # set: the device is mapped by hand
    roles: Mapping[str, str] = field(default_factory=dict)  # role key -> entity id
    options: Mapping[str, Any] = field(default_factory=dict)
    ignored: bool = False  # no profile maps it

    def as_dict(self) -> dict[str, Any]:
        """For storage and the panel."""
        return {
            "ignored": self.ignored,
            "kind": self.kind,
            "roles": dict(self.roles),
            "options": dict(self.options),
            "sections": [s.as_dict() for s in self.sections],
        }

    @property
    def entities(self) -> set[str]:
        """Every entity its rows and roles use."""
        rows = {row.entity_id for section in self.sections for row in section.rows}
        return rows | set(self.roles.values())

    @property
    def empty(self) -> bool:
        """Nothing stored: no sections, no mapping."""
        return not (self.sections or self.kind or self.roles or self.options or self.ignored)


def _text(item: Mapping[str, Any], key: str, limit: int, *, required: bool = False) -> str | None:
    value = item.get(key)
    if value is None or (isinstance(value, str) and not value.strip()):
        if required:
            raise StoreError(ERR_INVALID, f"{key} is required")
        return None
    if not isinstance(value, str):
        raise StoreError(ERR_INVALID, f"{key} must be text")
    value = " ".join(value.split())
    if len(value) > limit:
        raise StoreError(ERR_INVALID, f"{key} must be {limit} characters or fewer")
    return value


def _row(item: Any) -> Row:
    if not isinstance(item, Mapping):
        raise StoreError(ERR_INVALID, "a row must be an object")
    entity_id = item.get("entity_id")
    if not isinstance(entity_id, str) or not valid_entity_id(entity_id):
        raise StoreError(ERR_INVALID, f"not an entity id: {entity_id!r}")
    return Row(entity_id, _text(item, "label", MAX_TITLE), _text(item, "hint", MAX_HINT))


def _section(item: Any) -> Section:
    if not isinstance(item, Mapping):
        raise StoreError(ERR_INVALID, "a section must be an object")
    rows = item.get("rows", [])
    if not isinstance(rows, list):
        raise StoreError(ERR_INVALID, "rows must be a list")
    if len(rows) > MAX_ROWS:
        raise StoreError(ERR_INVALID, f"a section has at most {MAX_ROWS} rows")
    section_id = item.get("id")
    if not isinstance(section_id, str) or not section_id.strip():
        section_id = uuid4().hex[:8]
    title = _text(item, "title", MAX_TITLE, required=True)
    assert title is not None
    return Section(section_id.strip(), title, tuple(_row(r) for r in rows))


def _mapping(data: Mapping[str, Any]) -> tuple[str | None, dict[str, str], dict[str, Any]]:
    """The kind, roles and options of a record, checked against the contract.

    Thermostats are in the contract, but not mapped by hand yet.
    """
    kind = data.get("kind")
    if kind is not None and kind not in BOTH:
        raise StoreError(ERR_INVALID, f"kind must be one of {', '.join(BOTH)}")
    roles = data.get("roles") or {}
    options = data.get("options") or {}
    if not isinstance(roles, Mapping) or not isinstance(options, Mapping):
        raise StoreError(ERR_INVALID, "roles and options must be objects")
    for key, entity_id in roles.items():
        role = ROLES.get(key)
        # without a kind: corrections to a profile's roles, of either kind
        if role is None or (kind is not None and kind not in role.kinds):
            raise StoreError(ERR_INVALID, f"{key} is no role of a {kind or 'device'}")
        if not role.mappable:
            raise StoreError(ERR_INVALID, f"{key} is a Levoit firmware setting, not mappable")
        if not isinstance(entity_id, str) or not valid_entity_id(entity_id):
            raise StoreError(ERR_INVALID, f"not an entity id: {entity_id!r}")
        if entity_id.split(".", 1)[0] != role.domain:
            raise StoreError(ERR_INVALID, f"{key} takes a {role.domain} entity, not {entity_id}")
    if len(set(roles.values())) != len(roles):
        raise StoreError(ERR_INVALID, "an entity fills one role only")
    for key, value in options.items():
        option = OPTIONS.get(key)
        if option is None or (kind is not None and kind not in option.kinds):
            raise StoreError(ERR_INVALID, f"{key} is no option of a {kind or 'device'}")
        if not option.takes(value):
            raise StoreError(ERR_INVALID, f"{key} takes {option.values}, not {value!r}")
    if kind is not None and (missing := missing_required(kind, roles)):
        raise StoreError(ERR_REQUIRED, f"a {kind} needs {', '.join(missing)}")
    return kind, dict(roles), dict(options)


def parse_record(data: Any) -> DeviceRecord:
    """A record from the panel or storage; raises StoreError if it is not one.

    Sections without an id get one. An entity is in one row and fills one
    role at most. A kind needs its required roles.
    """
    if not isinstance(data, Mapping):
        raise StoreError(ERR_INVALID, "a record must be an object")
    sections = data.get("sections", [])
    if not isinstance(sections, list):
        raise StoreError(ERR_INVALID, "sections must be a list")
    if len(sections) > MAX_SECTIONS:
        raise StoreError(ERR_INVALID, f"a device has at most {MAX_SECTIONS} sections")
    parsed = tuple(_section(s) for s in sections)
    ids = [s.id for s in parsed]
    if len(set(ids)) != len(ids):
        raise StoreError(ERR_INVALID, "section ids must differ")
    entities = [row.entity_id for s in parsed for row in s.rows]
    if len(set(entities)) != len(entities):
        raise StoreError(ERR_INVALID, "an entity can be in one row only")
    kind, roles, options = _mapping(data)
    ignored = data.get("ignored", False)
    if not isinstance(ignored, bool):
        raise StoreError(ERR_INVALID, "ignored must be true or false")
    return DeviceRecord(parsed, kind, roles, options, ignored)


class DeviceStore:
    """The records, by device id, saved in .storage."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize."""
        self.hass = hass
        self.records: dict[str, DeviceRecord] = {}
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._listeners: list[Callable[[], None]] = []

    async def async_load(self) -> None:
        """Read the records; one that no longer parses is dropped with a warning."""
        data = await self._store.async_load() or {}
        devices = data.get("devices")
        if not isinstance(devices, dict):
            return
        for device_id, item in devices.items():
            try:
                self.records[device_id] = parse_record(item)
            except StoreError as err:
                _LOGGER.warning("Dropped the stored sections of device %s: %s", device_id, err)

    async def _async_save(self) -> None:
        await self._store.async_save({"devices": {k: v.as_dict() for k, v in self.records.items()}})
        for listener in list(self._listeners):
            listener()

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call `listener` whenever a record changes."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    def get(self, device_id: str) -> DeviceRecord:
        """A device's record; an empty one if it has none."""
        return self.records.get(device_id, DeviceRecord())

    async def async_save(self, device_id: str, data: Any) -> DeviceRecord:
        """Check and store a device's record; answers with it as stored.

        The device must exist, and each row must be one of its own entities.
        """
        if dr.async_get(self.hass).async_get(device_id) is None:
            raise StoreError(ERR_DEVICE, f"no device {device_id}")
        record = parse_record(data)
        ent_reg = er.async_get(self.hass)
        for entity_id in sorted(record.entities):
            entry = ent_reg.async_get(entity_id)
            if entry is None or entry.device_id != device_id:
                raise StoreError(ERR_ENTITY, f"{entity_id} is not an entity of this device")
        if not record.empty:
            self.records[device_id] = record
        else:
            self.records.pop(device_id, None)
        await self._async_save()
        return record

    async def async_delete(self, device_id: str) -> None:
        """Forget a device's record."""
        if self.records.pop(device_id, None) is not None:
            await self._async_save()

    @callback
    def async_follow_devices(self) -> CALLBACK_TYPE:
        """Forget the record of a device deleted from Home Assistant."""

        @callback
        def removed(event: Event[dr.EventDeviceRegistryUpdatedData]) -> None:
            if event.data["action"] == "remove" and event.data["device_id"] in self.records:
                self.hass.async_create_task(self.async_delete(event.data["device_id"]))

        return self.hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, removed)
