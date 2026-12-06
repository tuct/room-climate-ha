"""Config flow: one entry, confirmed by the user; its options turn profiles on and off."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlowWithReload,
)
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
)

from .const import CONF_DISABLED_PROFILES, DOMAIN, SOURCE_CLIMATE
from .handover import async_levoit_too_old
from .profiles import RULE_PROFILES

# the form's field: the profiles that are on
CONF_PROFILES = "profiles"


class RoomClimateConfigFlow(ConfigFlow, domain=DOMAIN):
    """Set up Room Climate."""

    VERSION = 1

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> RoomClimateOptionsFlow:
        """The options: which profiles map devices by themselves."""
        return RoomClimateOptionsFlow()

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Confirm, then create the one entry; not next to a Levoit ESPHome before 0.14."""
        if (version := await async_levoit_too_old(self.hass)) is not None:
            return self.async_abort(
                reason="levoit_too_old", description_placeholders={"version": version}
            )
        if user_input is not None:
            return self.async_create_entry(title="Room Climate", data={})
        return self.async_show_form(step_id="user")


class RoomClimateOptionsFlow(OptionsFlowWithReload):
    """The profiles that are on: on by default, stored as the ones turned off."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """One field: the shipped profiles, ticked while they are on."""
        sources = [*(spec.source for spec in RULE_PROFILES), SOURCE_CLIMATE]
        if user_input is not None:
            on = set(user_input.get(CONF_PROFILES, ()))
            return self.async_create_entry(
                data={
                    **self.config_entry.options,
                    CONF_DISABLED_PROFILES: [s for s in sources if s not in on],
                }
            )
        disabled = set(self.config_entry.options.get(CONF_DISABLED_PROFILES, ()))
        schema = vol.Schema(
            {
                vol.Optional(
                    CONF_PROFILES, default=[s for s in sources if s not in disabled]
                ): SelectSelector(
                    SelectSelectorConfig(
                        options=sources,
                        multiple=True,
                        mode=SelectSelectorMode.LIST,
                        translation_key=CONF_PROFILES,
                    )
                )
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)
