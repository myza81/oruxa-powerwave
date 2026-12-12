"""S7 static guards for the Table column presentation modules (`frontend/table-columns.js` and the interaction modules that follow it).

The browser specifications prove behaviour; these guards pin what a browser run cannot see cheaply: every S7 module is shipped by the frontend image, is loaded exactly once and
before `table-workspace.js` (the last script of the document), and the presentation state is never persisted (O-5 / O-10: nothing in browser storage).
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
INDEX = FRONTEND_DIR / "index.html"
DOCKERFILE = FRONTEND_DIR / "Dockerfile"

S7_MODULES = [name for name in ("table-columns.js", "table-column-interact.js", "table-cell-selection.js", "table-clipboard.js") if (FRONTEND_DIR / name).is_file()]


def _code(path: Path) -> str:
    text = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
    return "\n".join(line.split("//", 1)[0] for line in text.splitlines())


def test_s7_modules_are_shipped_and_loaded_once_before_the_workspace_script() -> None:
    html = INDEX.read_text(encoding="utf-8")
    docker = DOCKERFILE.read_text(encoding="utf-8")
    assert "table-columns.js" in S7_MODULES
    for name in S7_MODULES:
        assert re.search(rf"^COPY {re.escape(name)} /usr/share/nginx/html/{re.escape(name)}\s*$", docker, flags=re.M), name
        assert html.count(f'<script src="{name}"></script>') == 1, name
        assert html.index(f'<script src="{name}"></script>') < html.index('<script src="table-workspace.js"></script>'), name
    assert html.index('<script src="table-selection.js"></script>') < html.index('<script src="table-columns.js"></script>')
    assert html[html.index('<script src="table-workspace.js"></script>') :].count("<script") == 1   # still the last script of the document


def test_presentation_state_is_never_persisted() -> None:
    for name in S7_MODULES:
        code = _code(FRONTEND_DIR / name)
        for forbidden in ("localStorage", "sessionStorage", "indexedDB", "document.cookie"):
            assert forbidden not in code, f"{name} must not use {forbidden}"


def test_column_state_does_not_touch_the_waveform_or_the_data_layer() -> None:
    code = _code(FRONTEND_DIR / "table-columns.js")
    assert not re.search(r"\bww\.|\bww\[|\bwwDisplayed|\bwwTpData", code)
    assert "fetch(" not in code
