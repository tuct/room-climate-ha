"""Taking over from Levoit ESPHome: its purifier groups' and humidifiers' entities.

Levoit ESPHome up to 0.13 ran the purifier groups and the humidifier
entities that Room Climate runs now. From 0.14 it steps aside while a Room
Climate entry exists that is not disabled: it no longer sets them up. Room
Climate then moves their registry entries over to itself, so they keep their
entity ids, and with them their history, automations and dashboards:

* a group's entities (unique id group_<id>_<key>) with the group's device,
  which keeps its area and its name;
* a humidifier's entity (<mac>-humidifier), to Room Climate's device of the
  humidifier, which takes the area and the name of Levoit ESPHome's device.
  That device stays Levoit ESPHome's: its firmware entities are on it.

Home Assistant moves only entities that are not loaded. When Levoit ESPHome
still has them loaded (Room Climate added while it runs), its entry is
reloaded first, so it steps aside. An older Levoit ESPHome does not step
aside, and two integrations would run the same groups: with it, Room Climate
does not start. The groups' settings come over in groups.py.
"""

from __future__ import annotations

import logging
from typing import Any

from awesomeversion import AwesomeVersion

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import (
    device_registry as dr,
    entity_registry as er,
    issue_registry as ir,
)
from homeassistant.helpers.entity import entity_sources
from homeassistant.loader import IntegrationNotFound, async_get_integration

from .const import DOMAIN, LEVOIT_DOMAIN

_LOGGER = logging.getLogger(__name__)

# the first Levoit ESPHome that steps aside (its betas included)
MIN_LEVOIT_VERSION = AwesomeVersion("0.14.0b0")
ISSUE_LEVOIT_TOO_OLD = "levoit_too_old"

GROUP_PREFIX = "group_"
HUMIDIFIER_SUFFIX = "-humidifier"
GROUP_PLATFORMS = frozenset(
    {Platform.BINARY_SENSOR, Platform.FAN, Platform.SENSOR, Platform.SWITCH}
)


async def async_levoit_version(hass: HomeAssistant) -> AwesomeVersion | None:
    """The installed Levoit ESPHome's version (None: not installed)."""
    try:
        integration = await async_get_integration(hass, LEVOIT_DOMAIN)
    except IntegrationNotFound:
        return None
    return integration.version


async def async_levoit_too_old(hass: HomeAssistant) -> str | None:
    """Levoit ESPHome's version if it is set up and does not step aside; else None."""
    if not hass.config_entries.async_entries(
        LEVOIT_DOMAIN, include_ignore=False, include_disabled=False
    ):
        return None
    version = await async_levoit_version(hass)
    if version is None or version >= MIN_LEVOIT_VERSION:
        return None
    return str(version)


async def async_check_levoit(hass: HomeAssistant) -> str | None:
    """Raise or clear the repair issue; Levoit ESPHome's version if it is too old."""
    if (version := await async_levoit_too_old(hass)) is None:
        ir.async_delete_issue(hass, DOMAIN, ISSUE_LEVOIT_TOO_OLD)
        return None
    ir.async_create_issue(
        hass,
        DOMAIN,
        ISSUE_LEVOIT_TOO_OLD,
        is_fixable=False,
        severity=ir.IssueSeverity.ERROR,
        translation_key=ISSUE_LEVOIT_TOO_OLD,
        translation_placeholders={"version": version},
        learn_more_url="https://github.com/tuct/levoit-esphome-ha/releases",
    )
    return version


def _moves(entry: er.RegistryEntry) -> bool:
    """One of the entities Room Climate runs now."""
    if entry.platform != LEVOIT_DOMAIN:
        return False
    if entry.unique_id.startswith(GROUP_PREFIX):
        return entry.domain in GROUP_PLATFORMS
    return entry.domain == Platform.HUMIDIFIER and entry.unique_id.endswith(HUMIDIFIER_SUFFIX)


def _levoit_entities(hass: HomeAssistant) -> list[er.RegistryEntry]:
    return [e for e in er.async_get(hass).entities.values() if _moves(e)]


async def async_take_over(hass: HomeAssistant, entry: ConfigEntry) -> int:
    """Move Levoit ESPHome's group and humidifier entities to Room Climate; how many."""
    if not (entities := _levoit_entities(hass)):
        return 0
    if any(e.entity_id in entity_sources(hass) for e in entities):
        for levoit in hass.config_entries.async_loaded_entries(LEVOIT_DOMAIN):
            _LOGGER.info("Reloading Levoit ESPHome, so it hands its entities over")
            await hass.config_entries.async_reload(levoit.entry_id)
        entities = _levoit_entities(hass)
    loaded = entity_sources(hass)
    ent_reg = er.async_get(hass)
    group_devices: set[str] = set()
    moved = 0
    for entity in entities:
        if entity.entity_id in loaded:
            _LOGGER.warning(
                "%s is still run by Levoit ESPHome; update it to %s or later",
                entity.entity_id,
                MIN_LEVOIT_VERSION,
            )
            continue
        if taken := ent_reg.async_get_entity_id(entity.domain, DOMAIN, entity.unique_id):
            _LOGGER.warning(
                "%s stays Levoit ESPHome's: Room Climate has it already as %s",
                entity.entity_id,
                taken,
            )
            continue
        kwargs: dict[str, Any] = {}
        if entity.config_subentry_id:  # Levoit ESPHome's Add device sub-entries
            kwargs["new_config_subentry_id"] = None
        if entity.domain == Platform.HUMIDIFIER:
            kwargs["new_device_id"] = _humidifier_device(hass, entry, entity)
        elif entity.device_id is not None:
            group_devices.add(entity.device_id)
        try:
            ent_reg.async_update_entity_platform(
                entity.entity_id, DOMAIN, new_config_entry_id=entry.entry_id, **kwargs
            )
        except ValueError as err:
            _LOGGER.warning("%s stays Levoit ESPHome's: %s", entity.entity_id, err)
            continue
        moved += 1
    # the devices after their entities: a device moved to another entry takes
    # the entities of the old one on it out of the registry
    for device_id in group_devices:
        _move_group_device(hass, entry, device_id)
    if moved:
        _LOGGER.info("Took over %d entities from Levoit ESPHome, with their entity ids", moved)
    return moved


def _move_group_device(hass: HomeAssistant, entry: ConfigEntry, device_id: str) -> None:
    """A group's device, moved over whole so its area and name stay.

    Not while Levoit ESPHome still has an entity on it. When Room Climate has
    the group's device already, its entities go to that one instead.
    """
    dev_reg, ent_reg = dr.async_get(hass), er.async_get(hass)
    if (device := dev_reg.async_get(device_id)) is None or device.config_entry_id == entry.entry_id:
        return
    on_it = er.async_entries_for_device(ent_reg, device_id, include_disabled_entities=True)
    if any(e.config_entry_id != entry.entry_id for e in on_it):
        return
    identifiers = {
        (DOMAIN, ident) for domain, ident in device.identifiers if domain == LEVOIT_DOMAIN
    }
    for identifier in identifiers:
        if (ours := dev_reg.async_get_device_by_identifier(identifier, entry.entry_id)) is not None:
            for entity in on_it:
                ent_reg.async_update_entity(entity.entity_id, device_id=ours.id)
            return
    kwargs: dict[str, Any] = {}
    if device.config_subentry_id:
        kwargs["new_config_subentry_id"] = None
    dev_reg.async_update_device(
        device.id,
        new_config_entry_id=entry.entry_id,
        new_identifiers=identifiers or device.identifiers,
        manufacturer="Room Climate",
        **kwargs,
    )


def _humidifier_device(hass: HomeAssistant, entry: ConfigEntry, entity: er.RegistryEntry) -> str:
    """Room Climate's device of the humidifier, with the area and name of Levoit ESPHome's."""
    dev_reg = dr.async_get(hass)
    mac = entity.unique_id.removesuffix(HUMIDIFIER_SUFFIX)
    old = dev_reg.async_get(entity.device_id) if entity.device_id else None
    device = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, mac)},
        connections={(dr.CONNECTION_NETWORK_MAC, mac)},
        name=old.name if old else None,
        manufacturer="Levoit",
    )
    if old is not None:
        dev_reg.async_update_device(
            device.id,
            area_id=device.area_id or old.area_id,
            name_by_user=device.name_by_user or old.name_by_user,
        )
    return device.id
