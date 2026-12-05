"""Product photos of the Levoit devices, from tuct/levoit's devices/onboarding.json.

Each entry there names the component's model codes it is for ("models") and
its photo, a path in the repo. The panel and the cards show the photo of a
device's model, over its icon. Read from main, so a new photo needs no
release here; without the file (or GitHub) there are no photos, nothing else.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timedelta
import logging
import re
from typing import Any

import aiohttp

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_interval

_LOGGER = logging.getLogger(__name__)

GITHUB_RAW = "https://raw.githubusercontent.com/tuct/levoit/main"
CONTENT_URL = f"{GITHUB_RAW}/devices/onboarding.json"
REFRESH_INTERVAL = timedelta(hours=24)
_TIMEOUT = aiohttp.ClientTimeout(total=30)
_MODEL = re.compile(r"^[A-Z0-9]+$")
# a path in the repo, no way out of it
_PATH = re.compile(r"^(?!/)(?!.*\.\.)[A-Za-z0-9_./-]+$")
_PHOTO = (".jpg", ".jpeg", ".png", ".webp")


def parse_photos(data: Any) -> dict[str, str]:
    """Model code -> photo URL; entries this version cannot use are left out."""
    if not isinstance(data, dict) or data.get("version") != 1:
        return {}
    devices = data.get("devices")
    if not isinstance(devices, list):
        return {}
    photos: dict[str, str] = {}
    for entry in devices:
        if not isinstance(entry, dict):
            continue
        photo, models = entry.get("photo"), entry.get("models")
        if (
            not isinstance(photo, str)
            or not _PATH.match(photo)
            or not photo.lower().endswith(_PHOTO)
            or not isinstance(models, list)
        ):
            continue
        for model in models:
            if isinstance(model, str) and _MODEL.match(model):
                photos.setdefault(model, f"{GITHUB_RAW}/{photo}")
    return photos


class Photos:
    """The photos, read now and once a day."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize."""
        self.hass = hass
        self.urls: dict[str, str] = {}
        self._listeners: list[Callable[[], None]] = []

    def url(self, model: str | None) -> str | None:
        """The photo of a model, if there is one."""
        return self.urls.get(model) if model else None

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call `listener` whenever the photos change."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    @callback
    def async_start(self) -> CALLBACK_TYPE:
        """Read them again once a day; returns the stop."""

        async def _refresh(_now: datetime) -> None:
            await self.async_refresh()

        return async_track_time_interval(self.hass, _refresh, REFRESH_INTERVAL)

    async def async_refresh(self) -> None:
        """Read onboarding.json; the photos read before stay when that fails."""
        try:
            async with async_get_clientsession(self.hass).get(
                CONTENT_URL, timeout=_TIMEOUT
            ) as resp:
                if resp.status == 404:
                    urls: dict[str, str] = {}
                else:
                    resp.raise_for_status()
                    urls = parse_photos(await resp.json(content_type=None))
        except (aiohttp.ClientError, TimeoutError, ValueError) as err:
            _LOGGER.debug("Could not read the device photos from GitHub: %s", err)
            return
        if urls != self.urls:
            self.urls = urls
            for listener in list(self._listeners):
                listener()
