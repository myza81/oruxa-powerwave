"""Static structural guards for the shared sidebar adaptation (Table Page Redesign, Slice S2a).

The behaviour is exercised in a real browser by ``browser-tests/table-s2a-shared-sidebar.spec.js`` and, for the Waveform sidebar's
markup, by the golden comparison ``browser-tests/table-s2a-waveform-golden.spec.js``. These checks pin what a browser run cannot
see cheaply: that the Waveform is still the default rendering context and defines exactly the columns it always had, that the
Table context omits only the approved elements, that the new script holds no channel state, makes no request and touches no
Waveform state, that it uses only its own ids, that the shared stylesheet rules were extended in lockstep (never forked), and that
the new asset ships in the image.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
INDEX = FRONTEND_DIR / "index.html"
DOCKERFILE = FRONTEND_DIR / "Dockerfile"
SIDEBAR_JS = FRONTEND_DIR / "table-sidebar.js"
TABLE_JS = FRONTEND_DIR / "table-page.js"
TABLE_CSS = FRONTEND_DIR / "table-page.css"


def _index() -> str:
    return INDEX.read_text(encoding="utf-8")


def _code(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(line.split("//", 1)[0] for line in text.splitlines())


def _between(text: str, start: str, end: str) -> str:
    i = text.index(start)
    return text[i : text.index(end, i)]


def test_new_script_is_shipped_and_loaded_after_table_page_js() -> None:
    html = _index()
    docker = DOCKERFILE.read_text(encoding="utf-8")
    assert re.search(r"^COPY table-sidebar\.js /usr/share/nginx/html/table-sidebar\.js\s*$", docker, flags=re.M)
    tag = '<script src="table-sidebar.js"></script>'
    assert html.count(tag) == 1
    assert html.index('<script src="table-page.js"></script>') < html.index(tag)
    assert 'type="module"' not in html[html.index(tag) - 40 : html.index(tag) + len(tag)]
    # and it is the last of the classic scripts it depends on, never before the main inline script closes
    main_end = html.rindex("</script>", 0, html.index('<script src="table-page.js"></script>'))
    assert html.index(tag) > main_end


def test_waveform_is_the_default_rendering_context_with_exactly_its_original_extras() -> None:
    html = _index()
    assert "let wwSidebarContext = WW_SIDEBAR_CONTEXT_WAVEFORM;" in html
    waveform = _between(html, "const WW_SIDEBAR_CONTEXT_WAVEFORM = Object.freeze({", "let wwSidebarContext")
    assert 'id: "waveform"' in waveform
    # the Waveform's extra analog columns, in order, with the same accessors and classes as before S2a
    assert re.findall(r'\["(Phase|Cur A|Cur B)"', waveform) == ["Phase", "Cur A", "Cur B"]
    assert '["Phase", (c) => c.phase || "—"]' in waveform
    assert 'wwCurValueCellHtml(source.source_id, c.name, "a")' in waveform and 'wwCurValueCellHtml(source.source_id, c.name, "b")' in waveform
    assert waveform.count('className: "cur-value-col"') == 2
    # the Waveform keeps its recording badge, PU status, cursor badges, phase search and its own visibility authorities and labels
    assert "recordingBadgeHtml: (sourceId) => wwSourceSyncBadgeHtml(sourceId)" in waveform
    for flag in ("puReference: true", "cursorBadges: true", "searchPhase: true"):
        assert flag in waveform
    assert "wwIsDigitalChannelVisible(sourceId, channelName)" in waveform and "wwIsAnalogChannelVisible(sourceId, channelName)" in waveform
    assert '(isActive ? "Hide " : "Show ") + displayName' in waveform


def test_only_table_sidebar_opts_in_to_another_context_and_the_swap_is_exception_safe() -> None:
    html = _index()
    swap = _between(html, "function wwSidebarRenderWithContext(context, render) {", "// Phase 4A: presentation-group labels")
    assert "wwSidebarContext = context;" in swap and "finally {" in swap and "wwSidebarContext = WW_SIDEBAR_CONTEXT_WAVEFORM;" in swap
    assert "throw new Error(" in swap          # no nesting
    # nothing in index.html opts in: the Waveform and Event Reconstruction render under the default
    uses = [line for line in html.splitlines() if "wwSidebarRenderWithContext(" in line and not line.lstrip().startswith("//")]
    assert len(uses) == 1 and uses[0].lstrip().startswith("function wwSidebarRenderWithContext(")   # its definition only
    assert "wwSidebarRenderWithContext(WW_TSB_CONTEXT" in SIDEBAR_JS.read_text(encoding="utf-8")


def test_renderer_reads_every_presentation_point_from_the_context() -> None:
    html = _index()
    recording = _between(html, "function wwRenderSourceRecordingHtml(sourceSummary, entry)", "async function wwRenderWorkspaceRecordings")
    assert "wwSidebarContext.recordingBadgeHtml(sourceId)" in recording and "wwSourceSyncBadgeHtml(" not in recording
    analog = _between(html, "function renderAnalogGroup(channels, source, timebase)", "function wwHcgQuantityLabelHtml")
    assert "...wwSidebarContext.analogExtraColumns(source)" in analog
    assert '["Channel", (c) => analogChannelNameCellHtml(source, c), { raw: true, hideLabel: true }]' in analog   # unchanged
    assert "wwSidebarContext.puReference ? wwDisplayedReference(source.source_id, channel.name) : null" in html
    assert "wwSidebarContext.cursorBadges ? wwDigitalCurBadgeHtml(sourceId, channel.name) : \"\"" in html
    assert 'wwSidebarContext.searchPhase ? channel.phase : ""' in html
    attrs = _between(html, "function analogChannelRowAttrs(source, channel, timebase)", "function digitalChannelNameCellHtml")
    assert 'wwSidebarContext.isActive("analog", source.source_id, channel.name)' in attrs and "wwIsAnalogChannelVisible" not in attrs
    digital = _between(html, "function digitalChannelRowAttrs(source, channel, timebase)", "// ----")
    assert 'wwSidebarContext.isActive("digital", source.source_id, channel.name)' in digital and "wwIsDigitalChannelVisible" not in digital


def test_table_context_omits_only_the_approved_elements() -> None:
    js = SIDEBAR_JS.read_text(encoding="utf-8")
    context = _between(js, "const WW_TSB_CONTEXT = Object.freeze({", "});")
    assert 'id: "table"' in context
    assert 'recordingBadgeHtml: () => ""' in context            # no Reference badge, no placement-offset badge
    assert "analogExtraColumns: () => []" in context            # no Phase, Cur A, Cur B
    for flag in ("puReference: false", "cursorBadges: false", "searchPhase: false"):
        assert flag in context
    assert "isActive: (kind, sourceId, channelName) => !!wwTsb.adapter.isActive(kind, sourceId, channelName)" in context
    # it adds no column and no control of its own: nothing in the file builds a table, a checkbox or a second channel list
    code = _code(js)
    for forbidden in ("<table", "type=\"checkbox\"", "class=\"channel-row--toggle", "<tr", "<td"):
        assert forbidden not in code, forbidden


def test_new_script_holds_no_channel_state_makes_no_request_and_touches_no_waveform_state() -> None:
    code = _code(SIDEBAR_JS.read_text(encoding="utf-8"))
    for forbidden in ("fetch(", "apiBaseUrl", "XMLHttpRequest", "/sources/", "/table", "EventSource", "WebSocket", "localStorage", "sessionStorage"):
        assert forbidden not in code, f"S2a retrieves and persists nothing: {forbidden}"
    # no Waveform / catalogue / legacy-table state or registry is read or written; the tree comes from the shared renderer only
    assert not re.search(r"\bww\.|\bww\[|\bwwTable|\bwwSplit|\bwwSignalCatalogue|\bwwSourceChannels|\bwwCalculated|\bwwDisplayed|\bwwIs(Analog|Digital)ChannelVisible", code)
    assert "wwHcgRenderSidebarHtml(sources)" in code and "wwSidebarRenderWithContext(" in code
    # it runs inside the Waveform's refresh, so a failure is contained and reported, never propagated
    assert code.count("wwTsbRenderSafely()") == 3 and 'console.error("Table sidebar render failed", error)' in code
    # the only state it keeps is the adapter, the list the renderer last received, and the render bookkeeping
    state = _between(code, "const wwTsb = {", "};")
    assert re.findall(r"^\s+(\w+):", state, flags=re.M) == ["adapter", "unsubscribe", "sources", "stale", "paths"]
    # S2a defines no production selection: the default adapter is the null object
    assert "adapter: WW_TSB_NULL_ADAPTER" in code
    null_adapter = _between(code, "const WW_TSB_NULL_ADAPTER", "});")
    assert "return false;" in null_adapter


def test_new_script_uses_only_its_own_ids_and_the_shared_drawer_helpers() -> None:
    code = _code(SIDEBAR_JS.read_text(encoding="utf-8"))
    ids = set(re.findall(r'getElementById\("([^"]+)"\)', code))
    assert ids == {
        "pageTable", "wwTpSidebarHost", "wwTpSidebar", "wwTpChannelGroups", "wwTpChannelSearch", "wwTpChannelSearchCount",
        "wwTpChannelSearchEmpty", "wwTpSidebarBackdrop", "shellSidebarToggleBtn",
    }
    # never the Waveform sidebar's ids, in selectors either
    assert not re.search(r"#(channelGroups|channelsPanel|channelSearch\b|channelSearchCount|channelSearchEmpty|workspaceSidebar|workspaceRow)", code)
    # one shared mechanism for the drawer; the same breakpoint as index.html and table-page.css
    assert "shellSetSidebarDrawerOpen(false)" in code
    assert 'window.matchMedia("(max-width: 900px)")' in code
    assert 'const shellDrawerBreakpoint = window.matchMedia("(max-width: 900px)");' in _index()
    css = TABLE_CSS.read_text(encoding="utf-8")
    assert "@media (max-width: 900px)" in css


def test_index_hooks_are_guarded_and_the_shared_drawer_resolves_the_table_page() -> None:
    html = _index()
    assert html.count('if (typeof wwTsbOnRecordingsRendered === "function") wwTsbOnRecordingsRendered(') == 3
    row = _between(html, "function shellSidebarDrawerRowEl() {", "// ----")
    assert 'if (shell.currentPage === "table-page") return document.getElementById("pageTable");' in row
    assert 'shell.currentPage === "event-reconstruction" ? "pageEventReconstruction" : "workspaceRow"' in row
    # the Waveform's own drawer button wiring is unchanged
    assert 'const hasSidebarDrawer = page === "waveform" || page === "event-reconstruction";' in html
    # table-page.js (S1) is untouched by S2a: it still knows nothing of the sidebar renderer
    assert "table-sidebar" not in TABLE_JS.read_text(encoding="utf-8")


def test_shared_hierarchy_stylesheet_rules_were_extended_in_lockstep_never_forked() -> None:
    html = _index()
    style = html[: html.index("</style>")]
    lines = style.splitlines()
    waveform = [i for i, line in enumerate(lines) if re.match(r"^\s+#channelGroups .+ \{", line)]
    assert len(waveform) >= 20, "the Waveform hierarchy rules this guard protects are missing"
    for i in waveform:
        selector = re.match(r"^(\s+)#channelGroups (.+?) \{", lines[i])
        twin = f"{selector.group(1)}#wwTpChannelGroups {selector.group(2)},"
        assert lines[i - 1] == twin, f"line {i + 1}: rule not shared with the Table sidebar: {lines[i].strip()[:80]}"
    # no declaration is duplicated for the Table sidebar: its id appears only as a selector in a shared rule list, never alone
    for i, line in enumerate(lines):
        if re.match(r"^\s+#wwTpChannel(Groups|sPanel)\b", line) and line.rstrip().endswith("{"):
            raise AssertionError(f"line {i + 1}: the Table sidebar has a rule of its own: {line.strip()[:80]}")
    # the Waveform's own rules still exist, unchanged in selector text
    assert '#channelGroups :is(details[data-hcg-level="quantity"], details[data-hcg-level="classification"]) > summary {' in style
    assert "#channelsPanel .search-row {" in style


def test_table_stylesheet_gains_the_drawer_rules_with_its_own_ids_only() -> None:
    css = TABLE_CSS.read_text(encoding="utf-8")
    code = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    media = _between(code, "@media (max-width: 900px) {", "\n}\n") if "\n}\n" in code[code.index("@media (max-width: 900px) {"):] else code[code.index("@media (max-width: 900px) {"):]
    assert "#wwTpSidebar" in media and "#pageTable.shell-sidebar-open #wwTpSidebar { transform: translateX(0); }" in media
    assert "#pageTable.shell-sidebar-open #wwTpSidebarBackdrop" in media
    assert "#wwTpSplitHandle { display: none; }" in media
    # S1's "collapse the region below 900 px" limitation is gone
    assert not re.search(r"#wwTpSidebar,\s*#wwTpSplitHandle\s*\{\s*display:\s*none", code)
    assert "#wwTpSidebarBackdrop { display: none; }" in code
