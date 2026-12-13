"""Static structural guards for the Table data viewer (Table Page Redesign, Slice S3).

The behaviour is exercised in a real browser by ``browser-tests/table-s3-data-viewer.spec.js`` (real backend, independent oracles) and
``browser-tests/table-s3-lifecycle.spec.js`` (controlled endpoint: geometry, races, lifecycle, states), and on the backend by
``test_table_data_service.py`` / ``test_table_data_api.py``. These checks pin what a browser run cannot see cheaply: that the three new
assets ship and load in order, that the data layer talks to the one additive endpoint and to nothing else, that nothing here persists or
rounds a value, that the timestamp text goes through the shared display-timezone authority only, and that the protected legacy surface
(the Canonical Table endpoint and its Split View consumer) is untouched.
"""

from __future__ import annotations

import re
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
FRONTEND_DIR = BACKEND_DIR.parent / "frontend"
INDEX = FRONTEND_DIR / "index.html"
DOCKERFILE = FRONTEND_DIR / "Dockerfile"
FORMAT_JS = FRONTEND_DIR / "table-format.js"
DATA_JS = FRONTEND_DIR / "table-data.js"
GRID_JS = FRONTEND_DIR / "table-grid.js"
WORKSPACE_JS = FRONTEND_DIR / "table-workspace.js"
TABLE_CSS = FRONTEND_DIR / "table-page.css"
NEW_ASSETS = ("table-format.js", "table-data.js", "table-grid.js")


def _code(path: Path) -> str:
    text = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
    return "\n".join(line.split("//", 1)[0] for line in text.splitlines())


def test_new_assets_are_shipped_and_load_in_order_before_the_workspace_script() -> None:
    html = INDEX.read_text(encoding="utf-8")
    docker = DOCKERFILE.read_text(encoding="utf-8")
    for name in NEW_ASSETS:
        assert (FRONTEND_DIR / name).is_file()
        assert re.search(rf"^COPY {re.escape(name)} /usr/share/nginx/html/{re.escape(name)}\s*$", docker, flags=re.M), name
        assert html.count(f'<script src="{name}"></script>') == 1
    order = [html.index(f'<script src="{n}"></script>') for n in ("table-selection.js", *NEW_ASSETS, "table-workspace.js")]
    assert order == sorted(order)
    assert "type=\"module\"" not in html[order[0] - 40 : order[-1] + 60]
    assert html[html.index('<script src="table-workspace.js"></script>') :].count("<script") == 1   # still the last script of the document


def test_data_layer_talks_to_the_one_additive_endpoint_and_never_to_the_legacy_one() -> None:
    code = _code(DATA_JS)
    assert code.count("fetch(") == 1
    assert '"/table-window"' in code and 'method: "POST"' in code
    for forbidden in ("/table?", '/table"', "/waveform", "/cursor-values", "/peak-values", "center_time", "start_time", "end_time"):
        assert forbidden not in code, forbidden
    # nothing is persisted, and nothing reaches the Waveform's or the legacy Table's state
    for forbidden in ("localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest", "EventSource", "WebSocket", "document."):
        assert forbidden not in code, forbidden
    assert not re.search(r"\bww\.|\bww\[|\bwwTable\b|\bwwDisplayed", code)
    # obsolete work is cancellable, and a response is applied only to the generation that asked for it
    assert "new AbortController()" in code and "signal: job.controller.signal" in code
    assert "job.gen === store.gen" in code and "store.workspaceId === currentWorkspaceId()" in code
    # the provisional parameters are plain constants, not user-facing settings
    for constant in ("WW_TP_DATA_CHUNK_ROWS = 500", "WW_TP_DATA_CELL_BUDGET", "WW_TP_DATA_TIMELINE_ROW_BUDGET", "WW_TP_DATA_MAX_CONCURRENT = 4"):
        assert constant in code, constant
    assert "POWERWAVE_CONFIG" not in code and "localStorage" not in code


def test_data_layer_never_edits_a_value() -> None:
    code = _code(DATA_JS)
    assert not re.search(r"toFixed|toPrecision|Math\.(round|floor|ceil|trunc)\(.*values|\.map\(\(?v|interpolat|average|forward", code.replace("Math.floor(rowStart", "").replace("Math.floor(Math.max", ""))
    # the response arrays are stored as received
    assert "values: column.values" in code and "store.timeline.set(job.chunk, data.elapsed_ns)" in code


def test_value_and_timestamp_text_follow_the_approved_policy() -> None:
    code = _code(FORMAT_JS)
    # O-4: shortest round-trip text, no rounding, never the lossy waveform formatter
    assert "String(value)" in code
    for forbidden in ("toFixed", "toPrecision", "wwFormatEngineeringValue", "Math.round", "parseFloat", "Number("):
        assert forbidden not in code, forbidden
    # O-3: the five states and their text
    assert 'nan: "NaN"' in code and 'pos_inf: "Inf"' in code and 'neg_inf: "-Inf"' in code and 'invalid: "N/A"' in code and 'missing: ""' in code
    # O-5: the shared display-timezone authority is the only one; the Table adds no timezone rule of its own
    assert "wwDisplayTimezone()" in code and "wwDisplayWallClockFormatter()" in code
    assert "new Intl.DateTimeFormat" not in code and "timeZone" not in code and "getTimezoneOffset" not in code
    assert code.count("new Date(") == 1 and "new Date(epochSeconds * 1000)" in code            # a whole-second instant only; never the fraction
    assert not re.search(r"Date\.(now|parse|UTC)|\.toISOString|\.getMilliseconds|toLocale", code)
    # the fraction is integer text, truncated, never rounded; no Waveform alignment state is consulted
    assert 'padStart(width, "0")' in code and ".slice(0, digits)" in code
    assert not re.search(r"\bww\.|manual|t0\b|offset_seconds", code)


def test_grid_is_a_bounded_virtualisation_with_no_third_party_grid_and_a_safe_scroll_limit() -> None:
    code = _code(GRID_JS)
    html = INDEX.read_text(encoding="utf-8")
    for library in ("ag-grid", "tanstack", "handsontable", "slickgrid", "react-window", "datatables", "tabulator"):
        assert library not in code.lower() and library not in html.lower(), library
    limit = int(re.search(r"WW_TP_GRID_MAX_SCROLL_PX = (\d+);", code).group(1))
    assert limit <= 10_000_000          # far below Firefox's ~17.9 million px scroll-height limit, and so below Chrome's and Safari's
    assert "WW_TP_GRID_ROW_HEIGHT = 22" in code and "--ww-tp-row-height: 22px" in TABLE_CSS.read_text(encoding="utf-8")
    # nothing persistent, nothing of the Waveform, no request of its own
    for forbidden in ("localStorage", "sessionStorage", "fetch(", "XMLHttpRequest", "apiBaseUrl"):
        assert forbidden not in code, forbidden
    assert not re.search(r"\bww\.|\bww\[|\bwwTable\b|\bwwDisplayed", code)
    # it touches only the container it was attached to, and releases its observers and subscription on detach
    # (S5b: the store a grid releases is its DATA id -- the table id for an independent table, a prepared revision's id for a synchronised one)
    assert "observer.disconnect()" in code and "grid.unsubscribe()" in code and "wwTpDataRelease(grid.dataId)" in code
    # rows are keyed by native row index
    assert 'setAttribute("data-row", String(m.base + index))' in code      # S4: a time range shifts the position, never the native identity


def test_workspace_script_hands_the_grid_its_columns_and_moves_only_tables_that_are_out_of_place() -> None:
    code = _code(WORKSPACE_JS)
    # (S5b: one attach per created container, independent (`entry.id`) and synchronised alike; the columns are handed over by the shared reconcile)
    assert code.count("wwTpGridAttach(section, entry.id)") == 2 and "wwTpGridSetColumns(table.id" in code and "wwTpGridDetach(id)" in code
    assert "function wwTpWsPlaceSections(workspace, sections)" in code
    # the S2b re-append of every table (which reset every table's scroll position) is gone
    assert "for (const section of sections) workspace.appendChild(section)" not in code
    for forbidden in ("fetch(", "apiBaseUrl", "/sources/", "localStorage", "sessionStorage"):
        assert forbidden not in code, forbidden


def test_stylesheet_grid_rules_use_theme_tokens_and_own_names_only() -> None:
    css = re.sub(r"/\*.*?\*/", "", TABLE_CSS.read_text(encoding="utf-8"), flags=re.S)
    grid = css[css.index(".ww-tp-table { --ww-tp-row-height") : css.index("@media (max-width: 900px)")]
    assert not re.search(r"#[0-9a-fA-F]{3,6}\b|rgba?\(", grid)               # theme tokens only
    assert not re.search(r"\d(vh|dvh|svh|lvh|cqh)\b", grid)
    for rule in ("position: sticky; left: 0", "table-layout: fixed", "font-variant-numeric: tabular-nums"):
        assert rule in grid, rule


def test_legacy_canonical_table_surface_is_untouched() -> None:
    html = INDEX.read_text(encoding="utf-8")
    # LTR-1/LTR-2: no page code calls the legacy Canonical Table endpoint any more -- the legacy Table sub-view is retired and Split View reads the authoritative
    # Table services (table-range, table-nearest, table-window) through wwSplitLoadPage
    assert html.count('encodeURIComponent(wwTable.sourceId) + "/table" +') == 0 and "wwTable" not in html.replace("wwTableXX", "")
    assert html.count('encodeURIComponent(sourceId) + "/table" +') == 0
    assert '"/table" +' not in html and '"/table?' not in html
    for tail in ("/table-range", "/table-nearest", "/table-window"):
        assert f'wwSplitSourceUrl(sourceId, "{tail}")' in html, tail
    sources = (BACKEND_DIR / "app" / "api" / "v1" / "sources.py").read_text(encoding="utf-8")
    assert '@router.get("/{source_id}/table", response_model=SourceTableOut)' in sources
    assert '@router.post("/{source_id}/table-window", response_model=TableWindowOut)' in sources
    service = (BACKEND_DIR / "app" / "services" / "table_data_service.py").read_text(encoding="utf-8")
    assert "from app.services.table_service" not in service and "import table_service" not in service   # the new service never calls the legacy one
    # and the legacy service never learned of the new one
    assert "table_data_service" not in (BACKEND_DIR / "app" / "services" / "table_service.py").read_text(encoding="utf-8")
