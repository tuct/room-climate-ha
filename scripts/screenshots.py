"""Take the README's and the docs' screenshots from a running Home Assistant.

    pip install playwright          # once; Windows uses the installed Edge
    python -m playwright install chromium   # once, only without Edge or Chrome

    HA_URL=http://homeassistant.local:8123 HA_TOKEN=<long-lived token> \
        python scripts/screenshots.py

The token is a long-lived access token of an admin (your profile -> Security),
from HA_TOKEN or else the first line of ha_token in the repository (git-ignored);
it is never written anywhere. Home Assistant has to run the version in this
repository's manifest (update it first). The pictures go to images/:

    rooms.png          Rooms
    room-hero.png      that room's page down to its charts, for the top of the README
    room-page.png      a room's page, its devices and sensors open (--room, else the first)
    room-editor.png    that room's editor, Setup
    room-editor-config.png  that room's editor, Configuration
    schedule.png       a room's Schedule page: the status, the week and the day
                       (the first room with its schedule on, else that room)
    overview.png       Devices
    device-page.png    a device's page (--device, else the first running purifier)
    humidifier-page.png  a humidifier's page (--humidifier, else the first running one)
    cards-room.png     the room card: large, medium (air, humidity, both) and small
    cards-purifier.png the purifier card in its sizes
    cards-group.png    the room air quality card in its sizes
    cards-humidifier.png  the humidifier card in its sizes
    cards-list.png     the list card, wide and narrow
    mappings.png       Mappings: the profiles, the mapped devices, the ones not mapped
    mapping-editor.png the mapping editor, for a purifier no profile maps

--rename "My room=Bedroom" (again for more) swaps a name in the pictures,
such as an area named after someone: only on the page, nothing is renamed in
Home Assistant. Each page picture is as tall as the page, at --width (default 1280) CSS pixels,
without Home Assistant's sidebar (--sidebar to keep it). The cards are put on
the page as a sections view would (12 columns, 56 px rows): nothing is added to
a dashboard.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import pathlib
import sys
import time

PANEL = "room-climate"
TAG = "room-climate-panel"
ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE_HEIGHT = 900
# bottom of the panel's content, in page pixels
MEASURE = """e => {
  const top = window.scrollY;
  const parts = [e, ...(e.shadowRoot ? e.shadowRoot.children : [])];
  const bottom = (c) => c.getBoundingClientRect().top + top + c.scrollHeight;
  return Math.ceil(Math.max(...parts.map(bottom)));
}"""


# Dashboard cards on top of the current page, laid out like the sections view:
# sections of 12 columns, 56 px rows, 8 px gaps. rows "auto" grows with the card.
SECTION_WIDTH = 492
SHOW_CARDS = """async (sections) => {
  await Promise.all(sections.flat().map(({ type }) => customElements.whenDefined(type)));
  const hass = document.querySelector('home-assistant').hass;
  document.getElementById('rc-cards')?.remove();
  const root = document.createElement('div');
  root.id = 'rc-cards';
  root.style.cssText = 'position:absolute;left:0;top:0;z-index:10000;display:flex;gap:24px;'
    + 'align-items:flex-start;padding:24px;background:var(--primary-background-color);'
    + 'font-family:var(--ha-font-family-body,Roboto,sans-serif);color:var(--primary-text-color)';
  for (const section of sections) {
    const grid = document.createElement('div');
    grid.style.cssText = `width:${SECTION_WIDTH}px;flex:none;display:grid;gap:8px;`
      + 'grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-rows:minmax(56px,auto)';
    for (const { type, config } of section) {
      const { columns = 12, rows = 'auto' } = config.grid_options || {};
      const cell = document.createElement('div');
      cell.style.gridColumn = `span ${columns}`;
      if (rows !== 'auto') cell.style.gridRow = `span ${rows}`;
      const card = document.createElement(type);
      card.setConfig(config);
      card.hass = hass;
      cell.appendChild(card);
      grid.appendChild(cell);
    }
    root.appendChild(grid);
  }
  document.body.appendChild(root);
  return { width: root.offsetWidth, height: root.offsetHeight };
}""".replace("${SECTION_WIDTH}", str(SECTION_WIDTH))


# names swapped in the pictures (--rename): in every text, title and label,
# shadow roots too, and again while the page renders; in any case ("tobi" too)
RENAME = """(pairs) => {
  const has = (s) => pairs.some(([a]) => s.toLowerCase().includes(a.toLowerCase()));
  const swapOne = (t, a, b) => {
    const lt = t.toLowerCase();
    const la = a.toLowerCase();
    let out = "";
    let i = 0;
    for (let j = lt.indexOf(la); j >= 0; j = lt.indexOf(la, i)) {
      out += t.slice(i, j) + b;
      i = j + a.length;
    }
    return out + t.slice(i);
  };
  const swap = (s) => pairs.reduce((t, [a, b]) => swapOne(t, a, b), s);
  const walk = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.currentNode; n; n = w.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) {
        if (has(n.data)) n.data = swap(n.data);
        continue;
      }
      for (const at of ['title', 'aria-label', 'alt']) {
        const v = n.getAttribute?.(at);
        if (v && has(v)) n.setAttribute(at, swap(v));
      }
      if (n.shadowRoot) walk(n.shadowRoot);
    }
  };
  walk(document);
  clearInterval(window.__rcRename);
  window.__rcRename = setInterval(() => walk(document), 100);
}"""


def card(type_: str, columns: int, rows: int | str, **config) -> dict:
    """One card of a section, at its grid size."""
    return {
        "type": f"room-climate-{type_}-card",
        "config": {
            "type": f"custom:room-climate-{type_}-card",
            **config,
            "grid_options": {"columns": columns, "rows": rows},
        },
    }


def running_first(devices: list[dict], states: dict[str, str], first: str | None) -> list[dict]:
    """The named one, then the running ones, the unavailable ones last."""
    return sorted(
        devices,
        key=lambda d: (
            d["name"] != first,
            states.get(d["entity_id"]) != "on",
            states.get(d["entity_id"]) in (None, "unavailable"),
        ),
    )


def card_sections(snap: dict, states: dict[str, str], room: str | None, humidifier: str | None):
    """The card pictures: name -> sections, from room_climate/cards."""
    purifiers = running_first(snap.get("purifiers", []), states, None)
    humidifiers = running_first(snap.get("humidifiers", []), states, humidifier)
    # the named room, else the one with the most to show: heating, purifiers, humidifiers
    rooms = sorted(
        (r for r in snap.get("rooms", []) if r.get("area_id")),
        key=lambda r: (
            r["id"] != room,
            not (r.get("thermostat") or r.get("ac_units")),
            not r.get("purifiers"),
            not r.get("humidifiers"),
        ),
    )
    pictures = {}
    if rooms:
        area = [r["area_id"] for r in rooms]
        pick = lambda i: area[i % len(area)]  # noqa: E731 - fewer rooms: again
        pictures["cards-room"] = [
            [card("room", 12, "auto", area=pick(0))],
            [
                card("room", 6, 4, area=pick(1), controls=["air_quality"]),
                card("room", 6, 4, area=pick(0), controls=["humidity"]),
                card("room", 6, 4, area=pick(0), controls=["air_quality", "humidity"]),
                card("room", 6, 4, area=pick(0), controls=["heating"]),
                card("room", 12, 1, area=pick(0)),
                card("room", 12, 1, area=pick(1)),
            ],
        ]
    if purifiers:
        fan = [p["entity_id"] for p in purifiers]
        pick = lambda i: fan[i % len(fan)]  # noqa: E731
        pictures["cards-purifier"] = [
            [
                card("purifier", 12, 4, entity=pick(0)),
                card("purifier", 6, 2, entity=pick(1)),
                card("purifier", 6, 2, entity=pick(2)),
            ],
            [
                card("purifier", 6, 4, entity=pick(1)),
                card("purifier", 6, 4, entity=pick(2)),
                card("purifier", 6, 1, entity=pick(3)),
                card("purifier", 3, 1, entity=pick(4)),
                card("purifier", 3, 1, entity=pick(0)),
            ],
        ]
    groups = [r for r in rooms if r.get("purifiers") and r.get("entities", {}).get("fan")]
    if groups:
        fan = [g["entities"]["fan"] for g in groups]
        pick = lambda i: fan[i % len(fan)]  # noqa: E731
        pictures["cards-group"] = [
            [card("group", 12, 5, entity=pick(0))],
            [
                card("group", 6, 4, entity=pick(1)),
                card("group", 6, 2, entity=pick(0)),
                card("group", 6, 1, entity=pick(1)),
                card("group", 3, 1, entity=pick(0)),
            ],
        ]
    if humidifiers:
        entity = [h["entity_id"] for h in humidifiers]
        pick = lambda i: entity[i % len(entity)]  # noqa: E731
        pictures["cards-humidifier"] = [
            [card("humidifier", 12, 4, entity=pick(0))],
            [
                card("humidifier", 6, 4, entity=pick(0)),
                card("humidifier", 6, 2, entity=pick(1)),
                card("humidifier", 6, 1, entity=pick(0)),
                card("humidifier", 3, 1, entity=pick(1)),
            ],
        ]
    if purifiers or rooms:
        pictures["cards-list"] = [
            [card("list", 12, "auto", title="Room Climate")],
            [card("list", 6, "auto", title="Rooms", items="groups")],
        ]
    return pictures


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    p.add_argument("--url", default=os.environ.get("HA_URL", "http://homeassistant.local:8123"))
    p.add_argument("--room", help="room id for its page, editor and cards (default: the first)")
    p.add_argument(
        "--device", help="device name as in its page's URL (default: the first running purifier)"
    )
    p.add_argument("--humidifier", help="humidifier's device name (default: the first running one)")
    p.add_argument("--out", type=pathlib.Path, default=ROOT / "images")
    p.add_argument("--width", type=int, default=1280)
    p.add_argument(
        "--scale", type=float, default=1, help="device pixel ratio, 2 for sharper pictures"
    )
    p.add_argument("--dark", action="store_true", help="Home Assistant's dark theme")
    p.add_argument("--sidebar", action="store_true", help="with Home Assistant's sidebar")
    p.add_argument(
        "--settle", type=float, default=3, help="seconds to wait for live data and history"
    )
    p.add_argument("--only", nargs="*", help="only these pictures, e.g. rooms room-page")
    p.add_argument(
        "--rename",
        action="append",
        default=[],
        metavar="OLD=NEW",
        help="a name to swap in the pictures, e.g. an area named after someone",
    )
    p.add_argument("--headed", action="store_true", help="show the browser")
    p.add_argument(
        "--token-file",
        type=pathlib.Path,
        default=ROOT / "ha_token",
        help="file with the token, when HA_TOKEN is not set (default: ha_token, git-ignored)",
    )
    return p.parse_args()


def login_script(url: str, token: str, dark: bool, hide_sidebar: bool) -> str:
    """localStorage as the frontend keeps it after a login, with the long-lived token."""
    tokens = {
        "access_token": token,
        "token_type": "Bearer",
        "expires_in": 315360000,
        "expires": int(time.time() * 1000) + 315360000 * 1000,
        "refresh_token": "",
        "hassUrl": url,
        "clientId": url + "/",
    }
    items = {
        "hassTokens": json.dumps(tokens),
        "selectedTheme": json.dumps({"theme": "default", "dark": dark}),
    }
    if hide_sidebar:
        items["dockedSidebar"] = json.dumps("always_hidden")
    sets = "".join(
        f"localStorage.setItem({json.dumps(k)}, {json.dumps(v)});" for k, v in items.items()
    )
    return f"try {{ {sets} }} catch (e) {{}}"


async def launch(pw, headed: bool):
    """The installed Edge or Chrome first, then Playwright's own Chromium."""
    last = None
    for channel in ("msedge", "chrome", None):
        try:
            return await pw.chromium.launch(channel=channel, headless=not headed)
        except Exception as err:
            last = err
    raise SystemExit(f"No browser found ({last}). Run: python -m playwright install chromium")


def read_token(args: argparse.Namespace) -> str:
    """HA_TOKEN, else the first line with something on it in the token file."""
    token = os.environ.get("HA_TOKEN")
    if not token and args.token_file.is_file():
        lines = args.token_file.read_text(encoding="utf-8-sig").splitlines()
        token = next((line.strip() for line in lines if line.strip()), "")
    return token or ""


async def main() -> int:  # noqa: PLR0912, PLR0915 - one run, top to bottom
    args = parse_args()
    token = read_token(args)
    if not token:
        print(
            f"Set HA_TOKEN, or put the token in {args.token_file}: a long-lived access token"
            " (profile -> Security).",
            file=sys.stderr,
        )
        return 2
    try:
        from playwright.async_api import async_playwright  # noqa: PLC0415 - optional
    except ImportError:
        print("pip install playwright", file=sys.stderr)
        return 2

    url = args.url.rstrip("/")
    renames = [pair.split("=", 1) for pair in args.rename if "=" in pair]
    args.out.mkdir(parents=True, exist_ok=True)
    want = set(args.only or [])

    async with async_playwright() as pw:
        browser = await launch(pw, args.headed)
        context = await browser.new_context(
            viewport={"width": args.width, "height": BASE_HEIGHT},
            device_scale_factor=args.scale,
            color_scheme="dark" if args.dark else "light",
        )
        await context.add_init_script(login_script(url, token, args.dark, not args.sidebar))
        page = await context.new_page()
        panel = page.locator(TAG)

        async def open_(path: str, ready: str = "") -> None:
            try:
                await page.goto(f"{url}/{PANEL}{path}")
            except Exception as err:
                raise SystemExit(f"Cannot open {url}: {str(err).splitlines()[0]}") from None
            try:
                await panel.wait_for(state="attached", timeout=30000)
                if ready:
                    await page.locator(f"{TAG} {ready}").first.wait_for(timeout=60000)
            except Exception:
                if "/auth/" in page.url:
                    raise SystemExit("Not logged in: check HA_URL and HA_TOKEN.") from None
                raise SystemExit(f"The page did not open at {page.url}.") from None
            await page.wait_for_timeout(args.settle * 1000)

        async def click(selector: str) -> None:
            await page.locator(f"{TAG} {selector}").first.click()
            await page.wait_for_timeout(400)

        async def hide_names() -> None:
            if renames:
                await page.evaluate(RENAME, renames)
                await page.wait_for_timeout(300)

        async def shoot(name: str, max_height: int = 6000) -> None:
            await page.mouse.move(0, 0)  # no hover on a card
            # measured at the base height: the page is at least 100vh tall
            await page.set_viewport_size({"width": args.width, "height": BASE_HEIGHT})
            await page.wait_for_timeout(300)
            height = max(BASE_HEIGHT, min(await panel.evaluate(MEASURE), 6000))
            clip = height > max_height
            await page.set_viewport_size({"width": args.width, "height": height})
            await page.wait_for_timeout(500)
            await hide_names()
            path = args.out / f"{name}.png"
            if clip:
                height = max_height
                await page.screenshot(
                    path=str(path), clip={"x": 0, "y": 0, "width": args.width, "height": height}
                )
            else:
                await page.screenshot(path=str(path))
            print(f"{path}  ({args.width}x{height})")

        def wanted(*names: str) -> bool:
            return not want or bool(want.intersection(names))

        async def ws(message: dict):
            return await page.evaluate(
                "m => document.querySelector('home-assistant')"
                ".hass.connection.sendMessagePromise(m)",
                message,
            )

        await open_("", ".gcard")
        manifest = json.loads(
            (ROOT / "custom_components" / "room_climate" / "manifest.json").read_text("utf-8")
        )
        running = (await ws({"type": "manifest/get", "integration": "room_climate"}))["version"]
        if running != manifest["version"]:
            print(
                f"Note: Home Assistant runs {running}, the repository {manifest['version']}.",
                file=sys.stderr,
            )
        if wanted("rooms"):
            await shoot("rooms")

        snap = await ws({"type": "room_climate/cards"})
        rooms = snap.get("rooms", [])
        room = args.room or next(
            (r["id"] for r in rooms if r.get("purifiers") and r.get("humidifiers")),
            rooms[0]["id"] if rooms else None,
        )
        if room and wanted("room-hero"):
            # the README's first picture: the room's top cards and its charts
            await open_(f"/rooms/{room}", ".card.history .hist-plot")
            await page.mouse.move(0, 0)
            await page.set_viewport_size({"width": args.width, "height": 1400})
            await page.wait_for_timeout(500)
            await hide_names()
            box = await page.locator(f"{TAG} .card.history").bounding_box()
            height = int(box["y"] + box["height"] + 6)
            path = args.out / "room-hero.png"
            clip = {"x": 0, "y": 0, "width": args.width, "height": height}
            await page.screenshot(path=str(path), clip=clip)
            print(f"{path}  ({args.width}x{height})")
        if room and wanted("room-page"):
            await open_(f"/rooms/{room}", '[data-key="devices"]')
            await click('[data-key="devices"]')
            await click('[data-key="sensors"]')
            await shoot("room-page")
        if room and wanted("room-editor", "room-editor-config"):
            await open_(f"/rooms/{room}/edit", '[data-action="ed-tab"]')
            if wanted("room-editor"):
                await shoot("room-editor")
            if wanted("room-editor-config"):
                await click('[data-action="ed-tab"][data-tab="config"]')
                await shoot("room-editor-config")
        if room and wanted("schedule"):
            # the first room whose schedule is on shows the most
            sched = room
            for r in rooms:
                got = await ws({"type": "room_climate/schedule/get", "room_id": r["id"]})
                if got["schedule"].get("enabled"):
                    sched = r["id"]
                    break
            await open_(f"/rooms/{sched}/schedule", ".sc-wrow")
            await shoot("schedule", max_height=3200)
        if not room:
            print("room-page, the room editor and the schedule skipped: no room yet")

        await open_("/devices", ".dcard")
        if wanted("overview"):
            await shoot("overview")
        states = await page.evaluate(
            "() => Object.fromEntries(Object.entries(document.querySelector('home-assistant')"
            ".hass.states).filter(([id]) => /^(fan|humidifier)[.]/.test(id))"
            ".map(([id, s]) => [id, s.state]))"
        )
        device = args.device
        if not device:
            # a running purifier shows the most; else any online one
            for selector in (".dcard.on", ".dcard:not(.offline)"):
                first = page.locator(f"{TAG} {selector}").first
                if await first.count():
                    path = await first.get_attribute("data-path") or ""
                    device = path.rsplit("/", 1)[-1] or None
                    break
        if device and wanted("device-page"):
            await open_(f"/device/{device}")
            await shoot("device-page")
        humidifiers = running_first(snap.get("humidifiers", []), states, args.humidifier)
        humidifier = args.humidifier or (humidifiers[0]["name"] if humidifiers else None)
        if humidifier and wanted("humidifier-page"):
            await open_(f"/device/{humidifier}")
            await shoot("humidifier-page")

        # the Mappings tab, and the mapping editor of its first mapped device
        if wanted("mappings", "mapping-editor"):
            await open_("/mappings", ".mtable")
            await page.locator(f"{TAG} .prow, {TAG} .pad.muted").first.wait_for(timeout=30000)
            if wanted("mappings"):
                # the profiles, the mapped devices and the first few not mapped
                await shoot("mappings", max_height=2200)
            # the editor: a purifier no profile maps, else the first mapped device
            purifier = '.prow:has(.chip:text-is("Purifier")) button[data-path*="/map/"]'
            edit = page.locator(f"{TAG} {purifier}").first
            if not await edit.count():
                edit = page.locator(f'{TAG} .mrow-act button[data-path*="/map/"]').first
            if wanted("mapping-editor") and await edit.count():
                path = await edit.get_attribute("data-path") or ""
                await open_(path.split(PANEL, 1)[-1], "select")
                await shoot("mapping-editor")

        # the dashboard cards, on the Rooms tab as a sections view shows them
        await open_("", ".gcard")
        for name, sections in card_sections(snap, states, args.room, humidifier).items():
            if not wanted(name):
                continue
            await page.mouse.move(0, 0)
            await page.set_viewport_size({"width": 1600, "height": 1200})
            await page.evaluate(SHOW_CARDS, sections)
            await page.wait_for_timeout(args.settle * 1000)
            # measured once the cards have their data
            size = await page.locator("#rc-cards").evaluate(
                "e => ({ width: e.offsetWidth, height: e.offsetHeight })"
            )
            await page.set_viewport_size(
                {"width": max(size["width"], 320), "height": max(size["height"], 200)}
            )
            await page.wait_for_timeout(500)
            await hide_names()
            path = args.out / f"{name}.png"
            await page.locator("#rc-cards").screenshot(path=str(path))
            print(f"{path}  ({size['width']}x{size['height']})")
        await browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
