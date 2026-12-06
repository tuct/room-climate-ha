"""Writes docs/contract.md from custom_components/room_climate/contract.py.

Run from the repository root: python -m scripts.contract_doc
"""

from pathlib import Path

from custom_components.room_climate.contract import markdown

DOC = Path(__file__).resolve().parent.parent / "docs" / "contract.md"

if __name__ == "__main__":
    DOC.write_text(markdown(), encoding="utf-8", newline="\n")
    print(f"wrote {DOC}")
