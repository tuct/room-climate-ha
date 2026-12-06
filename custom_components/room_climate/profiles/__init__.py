"""Profiles: automatic mappings, one per integration (docs/design/devices.md)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from homeassistant.core import HomeAssistant

from .base import ClimateDevice, Profile
from .levoit_esphome import LevoitEsphome
from .mapped import Mapped
from .rules import ProfileSpec, RuleProfile
from .vesync import LEVOIT_VESYNC
from .xiaomi import XIAOMI

# the profiles we write and ship, one per integration, in the order they apply
RULE_PROFILES: tuple[ProfileSpec, ...] = (LEVOIT_VESYNC, XIAOMI)

if TYPE_CHECKING:
    from ..device_store import DeviceStore

__all__ = ["RULE_PROFILES", "ClimateDevice", "Profile", "profiles"]


def profiles(
    hass: HomeAssistant,
    store: DeviceStore,
    disabled: frozenset[str] = frozenset(),
    specs: tuple[ProfileSpec, ...] | None = None,
) -> list[Profile]:
    """Every profile, in the order they are applied: ours first, mapping by hand last.

    The shipped profiles the user turned off (`disabled`, by source) are left out.
    """
    rules = [
        RuleProfile(hass, spec, store)
        for spec in (RULE_PROFILES if specs is None else specs)
        if spec.source not in disabled
    ]
    return [LevoitEsphome(hass), *rules, Mapped(hass, store)]
