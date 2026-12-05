"""Config flow: one entry, confirmed by the user."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class RoomClimateConfigFlow(ConfigFlow, domain=DOMAIN):
    """Set up Room Climate."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Confirm, then create the one entry."""
        if user_input is not None:
            return self.async_create_entry(title="Room Climate", data={})
        return self.async_show_form(step_id="user")
