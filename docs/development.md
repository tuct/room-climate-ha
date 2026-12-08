# Development

Home Assistant does not run on Windows; run the tests on Linux, macOS or in
WSL:

```bash
pip install -r requirements_test.txt
ruff check . && ruff format --check .
pytest
node --test tests/frontend_*.mjs
```

The README's and the docs' screenshots come from a running Home Assistant
with this version installed, and go to `images/`:

```bash
pip install playwright        # once; Windows uses the installed Edge
HA_TOKEN=<long-lived token> python scripts/screenshots.py   # or the token in ha_token (git-ignored)
python scripts/screenshots.py --only rooms cards-room       # some of them
python scripts/screenshots.py --rename "Anna=Bedroom"       # a name swapped in the pictures
```

It opens the pages without the sidebar, and puts the dashboard cards on a page
as a sections view lays them out; nothing is changed in Home Assistant. See
`--help` for the room, device and humidifier it shows, and `--dark`.

[← Back to the README](../README.md)
