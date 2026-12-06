"""Profiles: automatic mappings, one per integration (docs/design/devices.md)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from homeassistant.core import HomeAssistant

from .base import ClimateDevice, Profile
from .levoit_esphome import LevoitEsphome
from .mapped import Mapped

if TYPE_CHECKING:
    from ..device_store import DeviceStore

__all__ = ["ClimateDevice", "Profile", "profiles"]


def profiles(hass: HomeAssistant, store: DeviceStore) -> list[Profile]:
    """Every profile, in the order they are applied: ours first, mapping by hand last."""
    return [LevoitEsphome(hass), Mapped(hass, store)]
