"""Config flow: one entry, confirmed by the user."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN
from .handover import async_levoit_too_old


class RoomClimateConfigFlow(ConfigFlow, domain=DOMAIN):
    """Set up Room Climate."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Confirm, then create the one entry; not next to a Levoit ESPHome before 0.14."""
        if (version := await async_levoit_too_old(self.hass)) is not None:
            return self.async_abort(
                reason="levoit_too_old", description_placeholders={"version": version}
            )
        if user_input is not None:
            return self.async_create_entry(title="Room Climate", data={})
        return self.async_show_form(step_id="user")
