"""Static structural guards for the per-table time controls (Table Page Redesign, Slice S4).

The behaviour is exercised in a real browser by ``browser-tests/table-s4-toolbar.spec.js`` (architecture and layout),
``table-s4-time-controls.spec.js`` (real backend, independent oracles) and ``table-s4-lifecycle.spec.js`` (controlled endpoints), and on the
backend by ``test_table_time_service.py`` / ``test_table_time_api.py``. These checks pin what a browser run cannot see cheaply: that the new
asset ships and loads in order, that the controls are per table and global-free, that the script talks to the two additive endpoints and to
nothing else, that it persists nothing and reads no Waveform state, and that the new backend service stays on the S3 authority and off the
protected legacy Table service.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
FRONTEND_DIR = BACKEND_DIR.parent / "frontend"
INDEX = FRONTEND_DIR / "index.html"
DOCKERFILE = FRONTEND_DIR / "Dockerfile"
TIME_JS = FRONTEND_DIR / "table-time.js"
WORKSPACE_JS = FRONTEND_DIR / "table-workspace.js"
GRID_JS = FRONTEND_DIR / "table-grid.js"
TABLE_CSS = FRONTEND_DIR / "table-page.css"
SERVICE = BACKEND_DIR / "app" / "services" / "table_time_service.py"


def _code(path: Path) -> str:
    text = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
    return "\n".join(line.split("//", 1)[0] for line in text.splitlines())


def test_the_asset_ships_and_loads_after_the_grid_and_before_the_workspace_script() -> None:
    html = INDEX.read_text(encoding="utf-8")
    docker = DOCKERFILE.read_text(encoding="utf-8")
    assert TIME_JS.is_file()
    assert re.search(r"^COPY table-time\.js /usr/share/nginx/html/table-time\.js\s*$", docker, flags=re.M)
    assert html.count('<script src="table-time.js"></script>') == 1
    order = [html.index(f'<script src="{n}"></script>') for n in ("table-format.js", "table-data.js", "table-grid.js", "table-time.js", "table-workspace.js")]
    assert order == sorted(order)


def test_the_toolbar_markup_has_the_six_per_table_controls_and_no_id() -> None:
    code = TIME_JS.read_text(encoding="utf-8")
    start = code.index("function wwTpTimeToolbarHtml()")
    markup = code[start : code.index("\n}\n", start)]
    for role in ('data-role="from"', 'data-role="to"', 'data-action="apply"', 'data-action="reset"', 'data-action="goto"'):
        assert role in markup, role
    assert "wwTpExportButtonHtml()" in markup, "the sixth control, Export, is built by table-export.js (S6) at the same place in the toolbar"
    assert 'data-action="export"' in (FRONTEND_DIR / "table-export.js").read_text(encoding="utf-8")
    assert " id=" not in markup, "per-table controls carry no id, so any number of tables can coexist"
    export_markup = (FRONTEND_DIR / "table-export.js").read_text(encoding="utf-8")
    assert re.search(r'data-action="export"[^>]*\bdisabled\b', export_markup), "Export is present and starts disabled, like the other controls, until the table's samples have loaded (S6)"
    assert 'data-action="export"' not in markup and "wwTpExportStatusHtml()" in markup
    # no control is created for synchronisation or any other later slice
    assert "synchronise" not in markup.lower()


def test_each_table_container_gets_a_toolbar_and_its_lifecycle_follows_the_container() -> None:
    code = _code(WORKSPACE_JS)
    assert "wwTpTimeToolbarHtml()" in code
    # (S5b: the same container lifecycle serves both kinds of table -- an independent table and a synchronised one are each attached once when created and
    # detached once when removed; nothing else attaches or detaches)
    assert code.count("wwTpTimeAttach(section, entry.id)") == 2 and code.count("wwTpTimeDetach(id)") == 1
    # the toolbar is inserted between the identification header and the scrolling sample region, never inside it
    assert code.index("wwTpTimeToolbarHtml()") < code.index('class="ww-tp-table-scroll"')


def test_the_workspace_markup_has_no_global_time_control_left() -> None:
    html = INDEX.read_text(encoding="utf-8")
    page = html[html.index('<section id="pageTable"') : html.index("</section>", html.index('<section id="pageTable"'))]
    for superseded in ("wwTpFromInput", "wwTpToInput", "wwTpApplyRangeBtn", "wwTpResetRangeBtn", "wwTpGoToTimeBtn", "wwTpExportBtn"):
        assert superseded not in page, superseded
    assert 'id="wwTpSynchroniseBtn"' in page and page.count("<button") == 1


def test_the_script_uses_only_the_two_additive_endpoints_and_the_shared_authorities() -> None:
    code = _code(TIME_JS)
    endpoints = set(re.findall(r'wwTpTimeRequest\(state, "[a-z]+", "([a-z-]+)"', code))
    assert endpoints == {"table-range", "table-nearest"}
    assert "/table?" not in code and "table-window" not in code            # never the legacy endpoint, and the data layer owns table-window
    for forbidden in ("localStorage", "sessionStorage", "indexedDB", "XMLHttpRequest", "document.cookie"):
        assert forbidden not in code, forbidden
    # nothing of the Waveform: no `ww.` state, no offsets, cursor or t0
    assert not re.search(r"\bww\.|\bww\[|\bwwTable\b|\bwwDisplayed|\bt0\b|cursor|manualOffset|placement", code, flags=re.I)
    # display timezone only through the shared authority: no timezone rule of its own, no browser-local timezone
    assert "wwDisplayTimezone()" in code and "wwDisplayWallClockFormatter()" in code
    assert not re.search(r"getTimezoneOffset|toLocale(Date|Time)String|Intl\.DateTimeFormat\(", code)
    # no value is created or changed here: nothing interpolated, resampled or filled
    assert not re.search(r"interpolat|resampl|forwardFill|downsampl", code, flags=re.I)
    # a time is never converted between bases here: the parsed kind is the table's kind
    assert "meta.kind" in code


def test_the_grid_addresses_data_by_native_row_when_a_range_is_applied() -> None:
    code = _code(GRID_JS)
    assert "wwTpGridSetRange" in code and "wwTpGridScrollToRow" in code
    assert "grid.range ? grid.range.start" in code or "base: grid.range ? grid.range.start : 0" in code
    # the request window handed to the data layer is in native rows (the cache and requests know nothing of a range)
    assert "m.base +" in code
    for forbidden in ("localStorage", "sessionStorage", "fetch(", "XMLHttpRequest", "apiBaseUrl"):
        assert forbidden not in code, forbidden


def test_the_stylesheet_has_the_per_table_toolbar_under_its_own_names_and_theme_tokens_only() -> None:
    css = re.sub(r"/\*.*?\*/", "", TABLE_CSS.read_text(encoding="utf-8"), flags=re.S)
    for selector in (".ww-tp-table-toolbar", ".ww-tp-time-input", ".ww-tp-goto", ".ww-tp-table-note", ".ww-tp-row--target"):
        assert selector in css, selector
    start = css.index(".ww-tp-table-toolbar {")
    block = css[start : css.index("#wwTpSidebarBackdrop", start)]      # the S4 block ends where the (older) responsive drawer rules begin
    assert not re.search(r"#[0-9a-fA-F]{3,6}\b|rgba?\(", block), "theme tokens only"
    assert "flex-wrap: wrap" in block, "the toolbar wraps instead of clipping at narrow widths"


def test_the_backend_service_is_additive_and_never_imported_the_retired_legacy_table_service() -> None:
    tree = ast.parse(SERVICE.read_text(encoding="utf-8"))
    imported = {node.module for node in ast.walk(tree) if isinstance(node, ast.ImportFrom) and node.module}
    assert "app.services.table_service" not in imported and "app.schemas.table" not in imported
    assert "app.services.table_data_service" in imported                  # the one shared time authority and integer-nanosecond rule
    # the endpoints read; none of them writes a recording
    source = SERVICE.read_text(encoding="utf-8")
    assert not re.search(r"\.waveform_data\s*(\[[^\]]*\]\s*)?=[^=]|\.loc\[|\.iloc\[[^\]]*\]\s*=", source)


def test_the_toolbar_carries_no_duplicate_timezone_label_beside_reset() -> None:
    """UAT-002: the time basis (zone, Time of day, Elapsed) is stated once, under the Timestamp column header, not again in the toolbar."""
    assert "ww-tp-time-basis" not in TIME_JS.read_text(encoding="utf-8")
    assert "ww-tp-time-basis" not in TABLE_CSS.read_text(encoding="utf-8")
    assert 'data-role="basis"' not in TIME_JS.read_text(encoding="utf-8")


def test_the_timestamp_header_and_rows_follow_the_shared_display_timezone_without_a_second_authority() -> None:
    """UAT-003: the grid redraws its Timestamp header and rows when the (shared) timezone changes; it reads no zone itself."""
    code = _code(GRID_JS)
    # the early return is keyed on the metadata AND on the timeline object, which wwTpFmtTimeline() rebuilds whenever the zone changes
    assert "meta === grid.metaSeen && timeline === grid.timelineSeen" in code
    # rows drawn from a previous timeline are rewritten: the row signature carries the timeline generation
    # (S5c-6, OP-F1A: the signature also names the rendered run of columns, so a row is rewritten when the run moves)
    assert re.search(r'const signature = grid\.columnsSig \+ "\|" \+ wwTpDataVersion\(grid\.dataId\) \+ "\|" \+ grid\.timeGen \+ "\|" \+ grid\.colFirst \+ "," \+ grid\.colLast;', code)
    assert "function wwTpGridRefreshAll()" in code and "wwTpGridRefreshAll()" in TIME_JS.read_text(encoding="utf-8")
    # the grid has no timezone rule of its own and does not call the authority
    assert "wwDisplayTimezone" not in code and "Intl.DateTimeFormat" not in code and "timeZone" not in code
