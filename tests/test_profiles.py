"""The profiles: which there are, in which order, and what the levoit_esphome one decides."""

from __future__ import annotations

from custom_components.room_climate.const import KIND_HUMIDIFIER, KIND_PURIFIER
from custom_components.room_climate.profiles import profiles
from custom_components.room_climate.profiles.levoit_esphome import LevoitEsphome, kind_of
from homeassistant.core import HomeAssistant, State


async def test_levoit_esphome_comes_first(hass: HomeAssistant) -> None:
    found = profiles(hass)
    assert isinstance(found[0], LevoitEsphome)
    assert [p.source for p in found] == ["levoit_esphome"]
    assert found[0].integration == "esphome"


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
