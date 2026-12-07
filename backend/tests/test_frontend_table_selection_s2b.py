"""Static structural guards for Table channel selection and the recording-table lifecycle (Table Page Redesign, Slice S2b).

The behaviour is exercised in a real browser by ``browser-tests/table-s2b-channel-selection.spec.js``. These checks pin what a
browser run cannot see cheaply: that the two new scripts ship and load in order, that the selection model is page-local state with
no request, no storage and no Waveform state, that it reads channel identity only through the shared signal catalogue's public
API, that the workspace script draws structure only (no sample values, no ids, no handlers, no height arithmetic), and that every
S2a / S1 protection it builds on is still in place.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
INDEX = FRONTEND_DIR / "index.html"
DOCKERFILE = FRONTEND_DIR / "Dockerfile"
SELECTION_JS = FRONTEND_DIR / "table-selection.js"
WORKSPACE_JS = FRONTEND_DIR / "table-workspace.js"
SIDEBAR_JS = FRONTEND_DIR / "table-sidebar.js"
TABLE_JS = FRONTEND_DIR / "table-page.js"
TABLE_CSS = FRONTEND_DIR / "table-page.css"


def _index() -> str:
    return INDEX.read_text(encoding="utf-8")


def _code(path: Path) -> str:
    text = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
    return "\n".join(line.split("//", 1)[0] for line in text.splitlines())


def _between(text: str, start: str, end: str) -> str:
    i = text.index(start)
    return text[i : text.index(end, i)]


def test_new_scripts_are_shipped_and_loaded_in_order_after_the_sidebar_script() -> None:
    html = _index()
    docker = DOCKERFILE.read_text(encoding="utf-8")
    for name in ("table-selection.js", "table-workspace.js"):
        assert (FRONTEND_DIR / name).is_file()
        assert re.search(rf"^COPY {re.escape(name)} /usr/share/nginx/html/{re.escape(name)}\s*$", docker, flags=re.M), name
        assert html.count(f'<script src="{name}"></script>') == 1
    order = [html.index(f'<script src="{n}"></script>') for n in ("table-page.js", "table-sidebar.js", "table-selection.js", "table-workspace.js")]
    assert order == sorted(order)
    assert 'type="module"' not in html[order[2] - 40 : order[3] + 60]
    # nothing in the document loads after them but the closing tags
    assert html[html.index('<script src="table-workspace.js"></script>') :].count("<script") == 1


def test_selection_model_is_page_local_state_that_fetches_nothing_and_persists_nothing() -> None:
    code = _code(SELECTION_JS)
    for forbidden in ("fetch(", "apiBaseUrl", "XMLHttpRequest", "/sources/", "EventSource", "WebSocket", "localStorage", "sessionStorage", "indexedDB", "document."):
        assert forbidden not in code, f"the selection model is pure in-memory state: {forbidden}"
    # no Waveform or legacy-Table state is read or written, and no second registry is kept
    assert not re.search(r"\bww\.|\bww\[|\bwwTable|\bwwDisplayed|\bwwIs(Analog|Digital)ChannelVisible|\bwwAdd(Selected|Digital)Channels", code)
    state = _between(code, "const wwTpSel = {", "};")
    assert re.findall(r"^\s+(\w+):", state, flags=re.M) == ["columns", "tables", "listeners", "sequence", "index"]
    assert "Object.freeze({" in code    # a descriptor cannot be changed after the fact


def test_selection_model_reads_channel_identity_only_through_the_signal_catalogues_public_api() -> None:
    code = _code(SELECTION_JS)
    used = set(re.findall(r"\bwwSignalCatalogue\w*", code))
    assert used == {"wwSignalCatalogueList", "wwSignalCatalogueSubscribe"}
    # identity is the catalogue's own key format (never a display name), built with the shared channel-key helper
    assert 'return "raw:" + kind + ":" + wwChannelKey(sourceId, channelName);' in code
    assert "tableId: signal.referenceSourceId" in code
    # the name comes from the shared naming authority; no unit conversion or formatting is done here
    assert "wwChannelDisplayName(signal.sourceId, signal.name)" in code
    assert not re.search(r"toFixed|toPrecision|Math\.(round|pow)|\*\s*1000|parseFloat|Number\(", code)
    # every catalogue event is handled, and a column whose channel is gone is dropped whatever the event said
    handler = _between(code, "function wwTpSelOnCatalogueEvent(event) {", "(function wwTpSelInit()")
    for token in ('event.type === "reset"', 'event.type === "removed"', '"updated"', '"presentation"', "wwTpSel.index = null"):
        assert token in handler, token
    assert "!index.has(key)" in handler


def test_workspace_script_draws_structure_only() -> None:
    code = _code(WORKSPACE_JS)
    for forbidden in ("fetch(", "apiBaseUrl", "XMLHttpRequest", "/sources/", "localStorage", "sessionStorage", "EventSource", "WebSocket", "Math.random", "setTimeout", "setInterval"):
        assert forbidden not in code, f"S2b retrieves, fabricates and persists nothing: {forbidden}"
    assert not re.search(r"\bww\.|\bww\[|\bwwSignalCatalogue|\bwwTable|\bwwDisplayed", code)
    # no id is created for a table or a column, and no listener is attached to one (so a redraw cannot duplicate either). S5b adds exactly ONE
    # delegated listener, installed once at initialisation on the workspace element itself, for the Retry button of a synchronised group's note.
    assert code.count("addEventListener") == 1
    assert re.search(r'getElementById\("wwTpWorkspace"\)\.addEventListener\("click"', code) and '[data-action="sync-retry"]' in code
    assert not re.search(r"""setAttribute\(\s*["']id["']|\.id\s*=|\bid=\\?["']""", code)
    assert set(re.findall(r'getElementById\("([^"]+)"\)', code)) == {"wwTpWorkspace"}
    # height is the stylesheet's job (S1): the script never measures or sets one
    assert not re.search(r"\.style\.(height|minHeight|maxHeight|flex)|offsetHeight|clientHeight|getBoundingClientRect|scrollHeight", code)
    # S3 adapted this guard (S2b: "the body is empty and an explicit note says samples are not shown yet"). The workspace script still draws
    # only the container, the header row and an EMPTY body; the sample rows are drawn by table-grid.js, and the S2b "not shown yet" note is
    # gone because samples are shown now.
    assert code.count("<tr") == 1 and "<tbody></tbody>" in code and "<td" not in code
    assert "ww-tp-pending" not in code and "not shown in this preview" not in code
    # only containers the script created are touched
    assert code.count("[data-ww-tp-managed]") >= 2
    # the Waveform's own sidebar is not used or reached
    assert not re.search(r"#(channelGroups|channelsPanel|workspaceSidebar|workspaceRow)", code)


def test_the_page_is_connected_to_the_production_adapter_only_by_the_workspace_script() -> None:
    selection = _code(SELECTION_JS)
    workspace = _code(WORKSPACE_JS)
    assert "wwTsbSetSelectionAdapter" not in selection and "wwTsbSetSelectionAdapter(WW_TPSEL_ADAPTER);" in workspace
    adapter = _between(selection, "const WW_TPSEL_ADAPTER = Object.freeze({", "});\n")
    assert re.findall(r"^\s+(isActive|setActive|subscribe)\(", adapter, flags=re.M) == ["isActive", "setActive", "subscribe"]
    # a click is one batch, whatever its size, and the adapter alone decides what "active" means
    assert 'wwTpSelSetKeys(changes.map(' in adapter and '"sidebar"' in adapter
    # the sidebar itself still starts from the null object and holds no selection (S2a protections)
    sidebar = _code(SIDEBAR_JS)
    assert "adapter: WW_TSB_NULL_ADAPTER" in sidebar
    state = _between(sidebar, "const wwTsb = {", "};")
    assert re.findall(r"^\s+(\w+):", state, flags=re.M) == ["adapter", "unsubscribe", "sources", "stale", "paths"]
    assert not re.search(r"\bwwSignalCatalogue|\bww\.", sidebar)


def test_s1_page_script_and_the_waveform_renderer_are_untouched() -> None:
    page = TABLE_JS.read_text(encoding="utf-8")
    for name in ("table-sidebar", "table-selection", "table-workspace", "wwTpSel", "wwTsb"):
        assert name not in page, f"table-page.js stays the S1 shell: {name}"
    html = _index()
    # the shared row refresh still queries the whole document (S2b reaches the Table row through the catalogue's presentation event)
    assert "function wwRefreshChannelSidebarRow(sourceId, channelName) {" in html
    assert html.count('if (typeof wwTsbOnRecordingsRendered === "function") wwTsbOnRecordingsRendered(') == 3
    assert 'const hasSidebarDrawer = page === "waveform" || page === "event-reconstruction";' in html


def test_table_stylesheet_adds_structure_rules_only_under_its_own_names() -> None:
    css = re.sub(r"/\*.*?\*/", "", TABLE_CSS.read_text(encoding="utf-8"), flags=re.S)
    for selector in (".ww-tp-table-head", ".ww-tp-table-title", ".ww-tp-table-count", ".ww-tp-grid", ".ww-tp-col--time", ".ww-tp-col--channel"):
        assert selector in css, selector
    assert ".ww-tp-pending" not in css      # S3: the S2b "samples are not shown yet" note, and its rule, are gone
    structure = css[css.index(".ww-tp-table-head") : css.index(".ww-tp-empty")]
    assert not re.search(r"\d(vh|dvh|svh|lvh|cqh)\b|#[0-9a-fA-F]{3,6}\b|rgba?\(", structure)   # theme tokens only, no viewport units
    assert "height:" not in structure                                                          # no table height outside the S1 layout rules
