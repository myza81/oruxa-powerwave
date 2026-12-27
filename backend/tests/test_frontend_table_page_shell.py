"""Static structural guards for the standalone Table page shell (Table Page Redesign, Slice S1).

The behaviour is exercised in a real browser by ``browser-tests/table-page-shell.spec.js``; these checks pin what a
browser run cannot see cheaply: that every local asset ``index.html`` references is actually copied into the image,
the script order, that the lifecycle hooks and the legacy Table entry are exactly what the transitional design says,
and the S1 boundaries (no data retrieval, no Waveform coupling, no shared-sidebar change, no deployment-config change).
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
INDEX = FRONTEND_DIR / "index.html"
DOCKERFILE = FRONTEND_DIR / "Dockerfile"
TABLE_JS = FRONTEND_DIR / "table-page.js"
TABLE_CSS = FRONTEND_DIR / "table-page.css"
ENTRYPOINT = FRONTEND_DIR / "docker-entrypoint.d" / "10-powerwave-config.sh"


def _index() -> str:
    return INDEX.read_text(encoding="utf-8")


def _code(text: str) -> str:
    """JS/CSS with comments removed, so checks see code only (the comments name what the code deliberately avoids)."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(line.split("//", 1)[0] for line in text.splitlines())


def _copied() -> dict[str, str]:
    """destination -> source for every ``COPY src /usr/share/nginx/html/dest`` line of the frontend image.

    A rule may also name several sources, or glob patterns, and copy them into the web root (``COPY a-*.js b-*.css /usr/share/nginx/html/``, the
    Calculated Channels rule): each file the patterns match in the frontend directory is copied under its own name."""
    copied: dict[str, str] = {}
    for line in DOCKERFILE.read_text(encoding="utf-8").splitlines():
        match = re.match(r"^COPY\s+(.+?)\s+/usr/share/nginx/html/(\S*?)/?\s*$", line)
        if not match:
            continue
        sources, dest = match.group(1).split(), match.group(2)
        if dest == "":
            for pattern in sources:
                for path in sorted(FRONTEND_DIR.glob(pattern)):
                    copied[path.name] = path.name
        else:
            copied[dest] = sources[0]
    return copied


def test_every_local_asset_index_html_loads_is_copied_into_the_image() -> None:
    html = _index()
    referenced = set(re.findall(r'<script[^>]*\bsrc="([^"#?]+)"', html))
    referenced |= set(re.findall(r'<link[^>]*\bhref="([^"#?]+)"', html))
    local = {ref for ref in referenced if not re.match(r"^(https?:)?//", ref)}
    assert {"table-page.js", "table-page.css", "theme.css", "theme.js", "config.js"} <= local
    copied = _copied()
    unshipped = sorted(ref for ref in local if ref not in copied and ref.split("/")[0] not in copied)
    assert unshipped == [], f"referenced by index.html but not copied by frontend/Dockerfile: {unshipped}"
    # and each copied Table asset exists in the source tree under the name the Dockerfile uses
    for name in ("table-page.js", "table-page.css"):
        assert copied[name] == name and (FRONTEND_DIR / name).is_file()


def test_table_page_script_is_a_classic_script_after_the_main_inline_script() -> None:
    html = _index()
    tag = '<script src="table-page.js"></script>'
    assert html.count(tag) == 1
    main_end = html.rindex("</script>", 0, html.index(tag))
    # the shared helpers table-page.js calls are declared in the inline script that closes immediately before the tag
    assert html.rindex("function shellSetCurrentPage", 0, main_end) < main_end
    assert html.rindex("function shellCreateHorizontalSplit", 0, main_end) < main_end
    assert html.rindex("const SHELL_WORKSPACE_SIDEBAR_MIN_WIDTH", 0, main_end) < main_end
    assert html.index(tag) > main_end
    assert 'type="module"' not in html[html.index(tag) - 40 : html.index(tag) + len(tag)]
    assert html.index('<link rel="stylesheet" href="table-page.css">') > html.index("</style>")


def test_page_is_registered_with_the_shared_lifecycle_and_nothing_else_changed_in_it() -> None:
    html = _index()
    start = html.index("function shellSetCurrentPage(page)")
    body = html[start : html.index("function shellSetSidebarDrawerOpen", start)]
    assert 'page !== "table-page" &&' in body
    # LTR-2: the page can be entered only while its release gate is open -- a direct call is refused (fail closed when table-page.js is absent)
    assert 'if (page === "table-page" && !(typeof wwTpPageExposed === "function" && wwTpPageExposed())) return;' in body
    assert body.index('if (page === "table-page" && !(typeof wwTpPageExposed') < body.index('page !== "table-page" &&')
    assert 'document.getElementById("pageTable").hidden = page !== "table-page";' in body
    # the nav entry exists only while the gate is on, so the shared highlight call is guarded
    assert 'if (document.getElementById("mainNavTablePageBtn")) setShellNavCurrent("mainNavTablePageBtn", page === "table-page");' in body
    assert 'typeof wwTpOnPageEntered === "function"' in body
    # the Waveform drawer toggle is still scoped to the pages that have a drawer: the Table page does not
    assert 'const hasSidebarDrawer = page === "waveform" || page === "event-reconstruction";' in body


def test_legacy_table_entry_and_sub_view_are_retired() -> None:
    """LTR-2 (DEC-221 Amendment 45): the standalone legacy Table -- the Waveform page's Table sub-view and its navigation entry -- is gone, and the redesigned
    Table is the only standalone Table. Split View (a Waveform layout) is not affected."""
    html = _index()
    assert not re.search(r"(?<![A-Za-z])viewTable", html) and "mainNavTableBtn" not in html
    assert not re.search(r"\bwwTable[A-Z(.]|\bwwTable\b", html)
    for retired in ("ww-table-view", "ww-table-wrap", "ww-table-toolbar", "ww-table-source-field", "wwTablePagination", "wwTableSourceSelect"):
        assert retired not in html, retired
    # the shell knows two Waveform views now; the retired one is refused
    assert 'if (view !== "waveform" && view !== "split") return;' in html
    assert '"waveform" | "split"' in html
    # the redesigned Table entry is NOT in the static markup: the Main Sidebar Menu's DOM (and every other page's nav-order contract) has no Table entry unless the
    # gate is open. table-page.js creates it, right after Event Reconstruction, only inside the release-gate branch.
    assert 'id="mainNavTablePageBtn"' not in html
    assert html.count('shellSetCurrentPage("table-page")') == 0   # the entry's click is wired in table-page.js, not in index.html
    js = TABLE_JS.read_text(encoding="utf-8")
    assert 'shellSetCurrentPage("table-page")' in js
    assert 'document.getElementById("mainNavEventReconstructionBtn")' in js and "anchor.after(button)" in js
    assert "mainNavTableBtn" not in js and "legacy" not in _code(js)
    gate = js[js.index("wwTp.exposed = wwTpPageExposed();") :]
    assert gate.index("if (wwTp.exposed)") < gate.index("wwTpCreateNavEntry()")


def test_release_gate_is_closed_by_default_and_no_deployment_config_emits_it() -> None:
    """LTR-2: the one release gate is `tablePageDefault`, from TABLE_PAGE_DEFAULT_ENABLED, development only; the old explicit preview flag (`tablePage`) and the address
    parameter (`?tablePage=1`) are retired, so "tablePage" may appear in those files only as part of that name (see test_frontend_table_page_default_s9)."""
    js = TABLE_JS.read_text(encoding="utf-8")
    assert 'flags.tablePage === true' not in js and '"tablePage") === "1"' not in js and "URLSearchParams" not in js and "location" not in _code(js)
    assert "tablePageDefault === true" in js
    only_the_default = lambda text: re.sub(r"tablePageDefault|TABLE_PAGE_DEFAULT_ENABLED", "", text)    # noqa: E731
    assert "tablePage" not in only_the_default(ENTRYPOINT.read_text(encoding="utf-8"))
    assert "tablePage" not in (FRONTEND_DIR / "config.js").read_text(encoding="utf-8")
    assert "tablePage" not in only_the_default("\n".join(p.read_text(encoding="utf-8") for p in (Path(__file__).resolve().parents[2]).glob("compose*.yaml")))


def test_s1_does_no_data_retrieval_and_never_touches_waveform_state() -> None:
    code = _code(TABLE_JS.read_text(encoding="utf-8"))
    for forbidden in ("fetch(", "apiBaseUrl", "XMLHttpRequest", "/sources/", "/table", "EventSource", "WebSocket"):
        assert forbidden not in code, f"S1 retrieves no data: {forbidden}"
    # no Waveform / catalogue / Split View state or helper is read or written (the legacy Table state no longer exists)
    assert not re.search(r"\bww\.|\bww\[|\bwwTable|\bwwSplit|\bwwSignalCatalogue|\bwwSourceChannels|\bwwRenderWorkspaceRecordings|\bwwHcg", code)
    # the only persistence is the shared split helper's own width key, separate from the other pages' keys
    assert code.count("localStorage") == 0
    keys = re.findall(r'"(powerwave\.shell\.[A-Za-z]+)"', code)
    assert keys == ["powerwave.shell.tableSidebarWidth"]
    # the only DOM it reaches into is its own page, its nav entry, and the Event Reconstruction entry the nav entry is placed after (never altered)
    ids = set(re.findall(r'getElementById\("([^"]+)"\)', code))
    assert ids <= {"mainNavTablePageBtn", "mainNavEventReconstructionBtn", "wwTpWorkspace", "wwTpSplitHandle", "wwTpSidebar"}


def test_table_stylesheet_is_scoped_and_height_is_css_driven() -> None:
    css = TABLE_CSS.read_text(encoding="utf-8")
    code = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    code_no_at = re.sub(r"@media[^{]*\{", "", code)   # the one media query: its inner rules are checked as ordinary selectors
    selectors = []
    for block in re.finditer(r"([^{}]+)\{", code_no_at):
        selectors += [s.strip() for s in block.group(1).split(",") if s.strip()]
    # S5b: one keyframes animation (the preparation spinner), named in the Table page's own namespace; its step selectors are not page selectors
    selectors = [s for s in selectors if s not in ("to", "from") and not re.fullmatch(r"@keyframes ww-tp-[a-z-]+", s)]
    stray = [s for s in selectors if not re.match(r"^(#pageTable|#wwTp[A-Za-z]*|\.ww-tp-[a-z-]+)", s)]
    assert stray == [], f"selectors outside the Table page's own names: {stray}"
    # sizing: no viewport units as the layout mechanism, no container queries, a 240 px minimum, a vertical stack
    assert not re.search(r"\d(vh|dvh|svh|lvh|cqh)\b", code)
    assert "@container" not in code and "container-type" not in code
    assert "--ww-tp-min-table-height: 240px;" in code
    assert re.search(r"#wwTpWorkspace\s*\{[^}]*flex-direction:\s*column;[^}]*overflow-y:\s*auto;", code, flags=re.S)
    assert "flex: 0 0 calc((100% - var(--ww-tp-gap)) / 2);" in code
    assert '#wwTpWorkspace[data-table-count="1"] > .ww-tp-table { flex-basis: 100%; }' in code


def test_shared_sidebar_renderer_and_waveform_sidebar_contract_are_not_touched() -> None:
    html = _index()
    # the S0 anatomy the shared renderer must keep (S2a owns any change): still the Waveform-only Phase / Cur A / Cur B cells
    assert "wwRenderWorkspaceRecordings" in html and "wwHcgRenderSidebarHtml" in html and "renderChannelTable" in html
    # the new page's sidebar is an empty integration boundary, not a second channel list
    boundary = html[html.index('<aside id="wwTpSidebar"') : html.index("</aside>", html.index('<aside id="wwTpSidebar"'))]
    assert 'data-integration-boundary="table-channel-sidebar"' in boundary
    for forbidden in ("<table", "<details", 'type="checkbox"', "channel-row--toggle", "channel-color-dot"):
        assert forbidden not in boundary


def test_workspace_toolbar_carries_only_synchronise_all_other_controls_are_per_table() -> None:
    # S4 (owner decision, DEC-221 Amendment 5) supersedes the S1 seven-control global toolbar: only Synchronise stays at workspace level, disabled
    # until S5; From / To / Apply / Reset / Go to Time / Export belong to each table (table-time.js) and no global copy remains.
    html = _index()
    toolbar = html[html.index('<div class="ww-toolbar" id="wwTpToolbar"') : html.index('<div id="wwTpWorkspace"')]
    ids = re.findall(r'<(?:input|button)[^>]*\bid="(wwTp[A-Za-z]+)"', toolbar)
    assert ids == ["wwTpSynchroniseBtn"]
    controls = re.findall(r"<(?:input|button)[^>]*>", toolbar)
    assert len(controls) == 1 and re.search(r"\bdisabled>$", controls[0])
    for superseded in ("wwTpFromInput", "wwTpToInput", "wwTpApplyRangeBtn", "wwTpResetRangeBtn", "wwTpGoToTimeBtn", "wwTpExportBtn", "ww-tp-time-input"):
        assert superseded not in html, f"superseded global control is still present: {superseded}"
    for excluded in ("<select", "zoom", "cursor", "annotation", "reference", 'type="number"', "precision", "height", "Import"):
        assert excluded.lower() not in toolbar.lower(), f"excluded control family present: {excluded}"
    # the page has no heading and no panel chrome
    page = html[html.index('<section id="pageTable"') : html.index("</section>", html.index('<section id="pageTable"'))]
    assert not re.search(r"<h[1-6]\b", page) and 'class="panel"' not in page
