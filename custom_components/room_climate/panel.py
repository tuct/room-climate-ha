"""Sidebar panel and dashboard cards.

The panel is the Room Climate page for admins: the devices, their pages and
the purifier groups. The dashboard cards (room-climate-cards.js) load on every
page for every user, so they can be added to any dashboard without a resource
of their own; they also answer to Levoit ESPHome's old card names.
"""

from __future__ import annotations

import hashlib
import logging
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later
from homeassistant.loader import async_get_integration
from homeassistant.util.hass_dict import HassKey

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

PANEL_URL_PATH = "room-climate"
PANEL_COMPONENT = "room-climate-panel"
STATIC_URL = "/room_climate_static"
FRONTEND_DIR = Path(__file__).parent / "frontend"
PANEL_FILE = "room-climate-panel.js"
CARDS_FILE = "room-climate-cards.js"
# static paths cannot be removed again: registered once per Home Assistant run
_STATIC_REGISTERED: HassKey[bool] = HassKey(f"{DOMAIN}_static")
_CARDS_URL: HassKey[str] = HassKey(f"{DOMAIN}_cards_url")
# a removal of the sidebar entry waiting to happen (see async_remove_panel)
_PANEL_REMOVAL: HassKey[CALLBACK_TYPE] = HassKey(f"{DOMAIN}_panel_removal")
# how long an unloaded entry keeps its sidebar entry, for the setup of a reload
PANEL_GRACE = 60  # seconds


async def _async_serve_frontend(hass: HomeAssistant) -> None:
    """Serve the frontend folder (once per run), for the frontend only."""
    if hass.data.get(_STATIC_REGISTERED):
        return
    if "frontend" not in hass.config.components or hass.http is None:  # tests
        _LOGGER.debug("No frontend: frontend files not served")
        return
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), cache_headers=False)]
    )
    hass.data[_STATIC_REGISTERED] = True


async def _async_file_version(hass: HomeAssistant, name: str) -> str:
    """A frontend file's build: the version and its content's hash.

    The version alone stays the same between builds of one version (a branch
    installed again, a beta), and browsers keep the old file; its content's
    hash makes them load the new one.
    """
    version = (await async_get_integration(hass, DOMAIN)).version
    data = await hass.async_add_executor_job((FRONTEND_DIR / name).read_bytes)
    return f"{version}-{hashlib.sha256(data).hexdigest()[:10]}"


async def _async_file_url(hass: HomeAssistant, name: str) -> str:
    """A frontend file's URL, new whenever the file is."""
    return f"{STATIC_URL}/{name}?v={await _async_file_version(hass, name)}"


async def async_register_cards(hass: HomeAssistant) -> None:
    """Load the dashboard cards on every page (any user)."""
    if hass.data.get(_CARDS_URL) or "frontend" not in hass.config.components:
        return
    await _async_serve_frontend(hass)
    url = await _async_file_url(hass, CARDS_FILE)
    frontend.add_extra_js_url(hass, url)
    hass.data[_CARDS_URL] = url


@callback
def async_remove_cards(hass: HomeAssistant) -> None:
    """Stop loading the dashboard cards (unload)."""
    if url := hass.data.pop(_CARDS_URL, None):
        frontend.remove_extra_js_url(hass, url)


async def async_register_panel(hass: HomeAssistant) -> None:
    """Add the sidebar entry (admins only); keep it if it is still there from a reload."""
    _cancel_removal(hass)
    if "frontend" not in hass.config.components:
        return  # no frontend (tests)
    if frontend.async_panel_exists(hass, PANEL_URL_PATH):
        return
    await _async_serve_frontend(hass)
    # the build the page should run, as in its URL: an older one offers a reload
    version = await _async_file_version(hass, PANEL_FILE)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL_PATH,
        webcomponent_name=PANEL_COMPONENT,
        sidebar_title="Room Climate",
        sidebar_icon="mdi:air-purifier",
        module_url=f"{STATIC_URL}/{PANEL_FILE}?v={version}",
        require_admin=True,
        config={"version": version},
    )


def _cancel_removal(hass: HomeAssistant) -> None:
    if (cancel := hass.data.pop(_PANEL_REMOVAL, None)) is not None:
        cancel()


@callback
def async_remove_panel(hass: HomeAssistant, *, later: bool = False) -> None:
    """Remove the sidebar entry, now or (`later`) unless the entry is set up again first.

    A reload of the entry would otherwise send whoever has the page open to
    the default dashboard. So an unload only schedules the removal, and the
    setup that follows keeps the entry; an entry that stays unloaded
    (disabled, deleted, failing) loses it after PANEL_GRACE seconds.
    """
    _cancel_removal(hass)
    if "frontend" not in hass.config.components or not frontend.async_panel_exists(
        hass, PANEL_URL_PATH
    ):
        return
    if not later:
        frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
        return

    @callback
    def remove(_now: object) -> None:
        hass.data.pop(_PANEL_REMOVAL, None)
        frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)

    hass.data[_PANEL_REMOVAL] = async_call_later(hass, PANEL_GRACE, remove)
