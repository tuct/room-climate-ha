"""The profiles: which there are, in which order, and what the levoit_esphome one decides."""

from __future__ import annotations

from custom_components.room_climate.const import KIND_HUMIDIFIER, KIND_PURIFIER
from custom_components.room_climate.device_store import DeviceStore
from custom_components.room_climate.profiles import profiles
from custom_components.room_climate.profiles.levoit_esphome import (
    LevoitEsphome,
    kind_of,
    options_of,
)
from homeassistant.core import HomeAssistant, State


async def test_levoit_esphome_comes_first(hass: HomeAssistant) -> None:
    found = profiles(hass, DeviceStore(hass))
    assert isinstance(found[0], LevoitEsphome)
    assert [p.source for p in found] == [
        "levoit_esphome",
        "levoit_vesync",
        "xiaomi",
        "bosch_shc",
        "mapped",
        "climate",
    ]
    assert found[0].integration == "esphome"
    assert found[1].integration == "vesync"
    # a profile turned off is left out
    off = profiles(hass, DeviceStore(hass), frozenset({"levoit_vesync", "climate"}))
    assert [p.source for p in off] == ["levoit_esphome", "xiaomi", "bosch_shc", "mapped"]


def test_kind_by_model() -> None:
    assert kind_of("OASISMIST450S") == KIND_HUMIDIFIER
    assert kind_of("SUPERIOR6000S") == KIND_HUMIDIFIER
    assert kind_of("CORE300S") == KIND_PURIFIER
    assert kind_of(None) == KIND_PURIFIER


async def test_may_detect(hass: HomeAssistant) -> None:
    profile = LevoitEsphome(hass)

    def state(value: str) -> State:
        return State("sensor.x_model", value)

    assert profile.may_detect(state("CORE300S"), None)
    assert profile.may_detect(state("CORE300S"), state("unavailable"))
    assert not profile.may_detect(state("CORE300S"), state("CORE300S"))
    assert profile.may_detect(state("1.10.0+abc1234 esphome"), None)
    assert not profile.may_detect(state("1.0.2"), None)
    assert not profile.may_detect(state("unavailable"), state("CORE300S"))


def test_options_by_model() -> None:
    assert options_of("ELEVA300X") == {"top_speed_turbo": True, "timer_needs_power": False}
    assert options_of("EVERESTAIR")["top_speed_turbo"]
    assert options_of("OASISMIST450S") == {"top_speed_turbo": False, "timer_needs_power": True}
    assert options_of("VITALPETPRO")["timer_needs_power"]
    assert options_of("NEOCLASSIC650S") == {"top_speed_turbo": False, "timer_needs_power": True}
    assert options_of("CORE300S") == {"top_speed_turbo": False, "timer_needs_power": False}
    assert options_of(None) == {"top_speed_turbo": False, "timer_needs_power": False}
