# Development

Home Assistant does not run on Windows; run the tests on Linux, macOS or in
WSL:

```bash
pip install -r requirements_test.txt
ruff check . && ruff format --check .
pytest
node --test tests/frontend_*.mjs
```

The README screenshots are made with
[Levoit ESPHome's `scripts/screenshots.py`](https://github.com/tuct/levoit-esphome-ha/blob/main/docs/development.md)
for now, and kept in `images/`.

[← Back to the README](../README.md)
