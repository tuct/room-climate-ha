"""Taking over Levoit ESPHome's group and humidifier entities, with their entity ids.

Levoit ESPHome is a mock here that behaves like 0.14: it sets up a group's
fan, a humidifier entity and an update entity, the first two only while no
Room Climate entry exists (not disabled).
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from awesomeversion import AwesomeVersion
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    MockEntity,
    MockModule,
    MockPlatform,
    mock_config_flow,
    mock_integration,
    mock_platform,
)

from custom_components.room_climate.const import DOMAIN, LEVOIT_DOMAIN
from custom_components.room_climate.handover import ISSUE_LEVOIT_TOO_OLD
from custom_components.room_climate.rooms import LEVOIT_STORAGE_KEY
from homeassistant import config_entries
from homeassistant.config_entries import ConfigEntryDisabler, ConfigEntryState
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
    issue_registry as ir,
)
from homeassistant.helpers.entity import entity_sources

from .conftest import OTHER_MAC, add_esphome_device, setup_room_climate

MEMBERS = ["fan.bedroom", "fan.living"]
GROUP_FAN = "fan.living_room_purifiers"  # Levoit ESPHome's ids, not the ones Room Climate gives
HUMIDIFIER = "humidifier.living_mist_maker"
UPDATE = "update.living_firmware"
LEVOIT_PLATFORMS = [Platform.FAN, Platform.HUMIDIFIER, Platform.UPDATE]


class _LevoitFlow(config_entries.ConfigFlow):
    """Levoit ESPHome's config flow, there for its entry."""

    VERSION = 1


@pytest.fixture(autouse=True)
def _levoit_flow() -> Iterator[None]:
    with mock_config_flow(LEVOIT_DOMAIN, _LevoitFlow):
        yield


def _mock_levoit(hass: HomeAssistant, version: str = "0.14.0") -> None:
    """Levoit ESPHome: steps aside (from 0.14) while Room Climate is there."""

    def steps_aside() -> bool:
        return AwesomeVersion(version) >= "0.14.0" and bool(
            hass.config_entries.async_entries(DOMAIN, include_disabled=False)
        )

    async def setup_entry(hass: HomeAssistant, entry: config_entries.ConfigEntry) -> bool:
        await hass.config_entries.async_forward_entry_setups(entry, LEVOIT_PLATFORMS)
        return True

    async def unload_entry(hass: HomeAssistant, entry: config_entries.ConfigEntry) -> bool:
        return await hass.config_entries.async_unload_platforms(entry, LEVOIT_PLATFORMS)

    mock_integration(
        hass,
        MockModule(
            LEVOIT_DOMAIN,
            async_setup_entry=setup_entry,
            async_unload_entry=unload_entry,
            partial_manifest={"version": version},
        ),
    )
    mock_platform(hass, f"{LEVOIT_DOMAIN}.config_flow", None)
    unit = {
        "identifiers": {(LEVOIT_DOMAIN, OTHER_MAC)},
        "connections": {(dr.CONNECTION_NETWORK_MAC, OTHER_MAC)},
        "name": "Living",
    }
    entities: dict[Platform, tuple[bool, dict[str, Any]]] = {
        Platform.FAN: (
            True,
            {
                "unique_id": "group_g1_fan",
                "name": "Purifiers",
                "device_info": {
                    "identifiers": {(LEVOIT_DOMAIN, "group_g1")},
                    "name": "Living room",
                },
            },
        ),
        Platform.HUMIDIFIER: (
            True,
            {"unique_id": f"{OTHER_MAC}-humidifier", "name": "Mist maker", "device_info": unit},
        ),
        Platform.UPDATE: (
            False,
            {"unique_id": f"{OTHER_MAC}-firmware", "name": "Living firmware", "device_info": unit},
        ),
    }
    for platform, (moves, values) in entities.items():

        async def setup_platform(
            hass: HomeAssistant, entry: Any, add: Any, moves: bool = moves, values: Any = values
        ) -> None:
            if not (moves and steps_aside()):
                add([MockEntity(**values)])

        mock_platform(
            hass, f"{LEVOIT_DOMAIN}.{platform}", MockPlatform(async_setup_entry=setup_platform)
        )


async def _setup_levoit(
    hass: HomeAssistant, hass_storage: dict[str, Any], version: str = "0.14.0"
) -> MockConfigEntry:
    """Levoit ESPHome with a group "Living room" and a humidifier, both in areas."""
    _mock_levoit(hass, version)
    hass_storage[LEVOIT_STORAGE_KEY] = {
        "version": 1,
        "key": LEVOIT_STORAGE_KEY,
        "data": {"groups": [{"id": "g1", "name": "Living room", "members": MEMBERS}]},
    }
    add_esphome_device(hass, "living", OTHER_MAC, "Living", "1.9.0 esphome", model="OASISMIST450S")
    entry = MockConfigEntry(domain=LEVOIT_DOMAIN, title="Levoit ESPHome")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert {GROUP_FAN, HUMIDIFIER, UPDATE} <= set(entity_sources(hass))
    areas = ar.async_get(hass)
    dev_reg = dr.async_get(hass)
    group = dev_reg.async_get_device_by_identifier((LEVOIT_DOMAIN, "group_g1"), entry.entry_id)
    unit = dev_reg.async_get_device_by_identifier((LEVOIT_DOMAIN, OTHER_MAC), entry.entry_id)
    assert group is not None and unit is not None
    dev_reg.async_update_device(group.id, area_id=areas.async_create("Living room").id)
    dev_reg.async_update_device(
        unit.id, area_id=areas.async_create("Bedroom").id, name_by_user="Bedroom mist"
    )
    return entry


async def test_taken_over_while_levoit_runs(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    """Room Climate added next to a running Levoit ESPHome: it steps aside, the ids stay."""
    levoit = await _setup_levoit(hass, hass_storage)
    ent_reg, dev_reg = er.async_get(hass), dr.async_get(hass)
    group_device = ent_reg.async_get(GROUP_FAN).device_id
    unit_device = ent_reg.async_get(UPDATE).device_id

    entry = await setup_room_climate(hass)
    assert levoit.state is ConfigEntryState.LOADED

    # the group's fan: Room Climate's room now (room_<id>), under Levoit ESPHome's entity id
    fan = ent_reg.async_get(GROUP_FAN)
    assert fan.platform == DOMAIN
    assert fan.config_entry_id == entry.entry_id
    assert ent_reg.async_get_entity_id("fan", DOMAIN, "room_g1_fan") == GROUP_FAN
    assert entity_sources(hass)[GROUP_FAN]["domain"] == DOMAIN
    assert "restored" not in hass.states.get(GROUP_FAN).attributes
    assert hass.states.get("fan.living_room") is None
    # with its device: the same one, in its area
    assert fan.device_id == group_device
    device = dev_reg.async_get(group_device)
    assert device.config_entry_id == entry.entry_id
    assert device.identifiers == {(DOMAIN, "room_g1")}
    assert device.model == "Room"
    assert device.area_id == ar.async_get(hass).async_get_area_by_name("Living room").id

    # the humidifier: Room Climate's device, with the area and name of Levoit ESPHome's
    humidifier = ent_reg.async_get(HUMIDIFIER)
    assert humidifier.platform == DOMAIN
    assert entity_sources(hass)[HUMIDIFIER]["domain"] == DOMAIN
    assert hass.states.get("humidifier.living") is None
    ours = dev_reg.async_get(humidifier.device_id)
    assert ours.identifiers == {(DOMAIN, OTHER_MAC)}
    assert ours.config_entry_id == entry.entry_id
    assert ours.area_id == ar.async_get(hass).async_get_area_by_name("Bedroom").id
    assert ours.name_by_user == "Bedroom mist"

    # Levoit ESPHome keeps its device and its firmware
    update = ent_reg.async_get(UPDATE)
    assert update.platform == LEVOIT_DOMAIN
    assert update.device_id == unit_device
    assert dev_reg.async_get(unit_device).config_entry_id == levoit.entry_id
    assert entity_sources(hass)[UPDATE]["domain"] == LEVOIT_DOMAIN

    # a reload of either changes nothing
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert await hass.config_entries.async_reload(levoit.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert ent_reg.async_get(GROUP_FAN).platform == DOMAIN
    assert entity_sources(hass)[HUMIDIFIER]["domain"] == DOMAIN


async def test_taken_over_at_start(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    """At a start Levoit ESPHome's entities are not loaded: no reload needed."""
    levoit = await _setup_levoit(hass, hass_storage)
    assert await hass.config_entries.async_unload(levoit.entry_id)
    await hass.async_block_till_done()

    entry = await setup_room_climate(hass)
    assert levoit.state is ConfigEntryState.NOT_LOADED
    ent_reg = er.async_get(hass)
    assert ent_reg.async_get(GROUP_FAN).config_entry_id == entry.entry_id
    assert ent_reg.async_get(HUMIDIFIER).config_entry_id == entry.entry_id
    assert ent_reg.async_get(UPDATE).platform == LEVOIT_DOMAIN


async def test_not_next_to_an_older_levoit(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    """Levoit ESPHome 0.13 does not step aside: Room Climate does not start, and says why."""
    levoit = await _setup_levoit(hass, hass_storage, "0.13.0")

    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "levoit_too_old"
    assert result["description_placeholders"] == {"version": "0.13.0"}

    entry = MockConfigEntry(domain=DOMAIN, title="Room Climate")
    entry.add_to_hass(hass)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    issue = ir.async_get(hass).async_get_issue(DOMAIN, ISSUE_LEVOIT_TOO_OLD)
    assert issue is not None
    assert issue.translation_placeholders == {"version": "0.13.0"}
    # Levoit ESPHome's entities and groups are left alone
    assert er.async_get(hass).async_get(GROUP_FAN).platform == LEVOIT_DOMAIN
    assert entity_sources(hass)[GROUP_FAN]["domain"] == LEVOIT_DOMAIN
    assert f"{DOMAIN}.groups" not in hass_storage

    # disabled, it is no reason: Room Climate starts, the issue goes
    await hass.config_entries.async_set_disabled_by(levoit.entry_id, ConfigEntryDisabler.USER)
    await hass.async_block_till_done()
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert entry.state is ConfigEntryState.LOADED
    assert ir.async_get(hass).async_get_issue(DOMAIN, ISSUE_LEVOIT_TOO_OLD) is None
    assert er.async_get(hass).async_get(GROUP_FAN).platform == DOMAIN


async def test_already_room_climates(hass: HomeAssistant, hass_storage: dict[str, Any]) -> None:
    """An entity Room Climate has already stays as it is; Levoit ESPHome's is left."""
    levoit = await _setup_levoit(hass, hass_storage)
    assert await hass.config_entries.async_unload(levoit.entry_id)
    entry = MockConfigEntry(domain=DOMAIN, title="Room Climate")
    entry.add_to_hass(hass)
    ent_reg = er.async_get(hass)
    ours = ent_reg.async_get_or_create(
        "fan", DOMAIN, "group_g1_fan", config_entry=entry, suggested_object_id="living_room"
    )
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert ent_reg.async_get(GROUP_FAN).platform == LEVOIT_DOMAIN
    assert ent_reg.async_get_entity_id("fan", DOMAIN, "room_g1_fan") == ours.entity_id
    # the humidifier, not taken yet, moves
    assert ent_reg.async_get(HUMIDIFIER).platform == DOMAIN
