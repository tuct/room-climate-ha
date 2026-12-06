"""Profiles: automatic mappings, one per integration (docs/design/devices.md)."""

from __future__ import annotations

from homeassistant.core import HomeAssistant

from .base import ClimateDevice, Profile
from .levoit_esphome import LevoitEsphome

__all__ = ["ClimateDevice", "Profile", "profiles"]


def profiles(hass: HomeAssistant) -> list[Profile]:
    """Every profile, in the order they are applied: ours first."""
    return [LevoitEsphome(hass)]
