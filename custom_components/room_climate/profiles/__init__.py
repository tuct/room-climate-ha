"""Profiles: automatic mappings, one per integration (docs/design/devices.md)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from homeassistant.core import HomeAssistant

from ..const import SOURCE_CLIMATE
from .base import ClimateDevice, Profile
from .bosch_shc import BOSCH_SHC
from .climate import ClimateProfile
from .levoit_esphome import LevoitEsphome
from .mapped import Mapped
from .rules import ProfileSpec, RuleProfile
from .vesync import LEVOIT_VESYNC
from .xiaomi import XIAOMI

# the profiles we write and ship, one per integration, in the order they apply
RULE_PROFILES: tuple[ProfileSpec, ...] = (LEVOIT_VESYNC, XIAOMI, BOSCH_SHC)
# the profiles the user can turn off, in the order they apply
SWITCHABLE: tuple[str, ...] = (*(spec.source for spec in RULE_PROFILES), SOURCE_CLIMATE)

if TYPE_CHECKING:
    from ..device_store import DeviceStore

__all__ = ["RULE_PROFILES", "SWITCHABLE", "ClimateDevice", "Profile", "profiles"]


def profiles(
    hass: HomeAssistant,
    store: DeviceStore,
    disabled: frozenset[str] = frozenset(),
    specs: tuple[ProfileSpec, ...] | None = None,
) -> list[Profile]:
    """Every profile, in the order they are applied: ours first, then mapping by
    hand, then any climate entity as a thermostat.

    The shipped profiles the user turned off (`disabled`, by source) are left out.
    """
    rules = [
        RuleProfile(hass, spec, store)
        for spec in (RULE_PROFILES if specs is None else specs)
        if spec.source not in disabled
    ]
    climate = [] if SOURCE_CLIMATE in disabled else [ClimateProfile(hass, store)]
    return [LevoitEsphome(hass), *rules, Mapped(hass, store), *climate]
