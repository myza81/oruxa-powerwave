"""S6-2 static guards for the per-table export frontend (`frontend/table-export.js`).

The behaviour is verified in the browser (`browser-tests/table-s6-export.spec.js`, real backend, native download). These guards pin the structure that must not
drift: the asset ships (the missing-COPY trap of the S1 slice), the export is built from the LOGICAL column model and never from rendered cells or a cached
window, no file is formatted or buffered in the browser, only the additive export endpoints are used, and the toolbar markup stays id-free.
"""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
INDEX = FRONTEND_DIR / "index.html"
DOCKERFILE = FRONTEND_DIR / "Dockerfile"
EXPORT_JS = FRONTEND_DIR / "table-export.js"
TIME_JS = FRONTEND_DIR / "table-time.js"
GRID_JS = FRONTEND_DIR / "table-grid.js"


def _code(path: Path) -> str:
    """The script without comments (so a rule that is only DESCRIBED in a comment is not mistaken for code)."""
    text = path.read_text(encoding="utf-8")
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", line) for line in text.splitlines())


def test_the_asset_ships_and_loads_between_the_time_controls_and_the_workspace() -> None:
    html = INDEX.read_text(encoding="utf-8")
    docker = DOCKERFILE.read_text(encoding="utf-8")
    assert EXPORT_JS.is_file()
    assert re.search(r"^COPY table-export\.js /usr/share/nginx/html/table-export\.js\s*$", docker, flags=re.M), "the Dockerfile must COPY the asset"
    assert html.count('<script src="table-export.js"></script>') == 1
    order = [html.index(f'<script src="{n}"></script>') for n in ("table-grid.js", "table-time.js", "table-export.js", "table-sync.js", "table-workspace.js")]
    assert order == sorted(order)


def test_every_script_the_index_loads_is_copied_by_the_dockerfile() -> None:
    html = INDEX.read_text(encoding="utf-8")
    docker = DOCKERFILE.read_text(encoding="utf-8")
    for name in re.findall(r'<script src="(table-[a-z-]+\.js)"></script>', html):
        assert f"COPY {name} /usr/share/nginx/html/{name}" in docker, name


def test_the_markup_carries_no_id_and_has_the_approved_choices_only() -> None:
    code = EXPORT_JS.read_text(encoding="utf-8")
    markup = code[code.index("function wwTpExportButtonHtml()"): code.index("// ---- State")]
    assert " id=" not in markup, "per-table controls carry no id, so any number of tables can coexist"
    assert markup.count('data-role="export-format"') == 2 and 'value="csv"' in markup and 'value="xlsx"' in markup
    assert markup.count('data-role="export-scope"') == 2 and 'value="applied"' in markup and 'value="entire"' in markup
    assert "settings" not in markup.lower() and "filename" not in markup.lower(), "no further settings and no filename editing"
    toolbar = TIME_JS.read_text(encoding="utf-8")
    body = toolbar[toolbar.index("function wwTpTimeToolbarHtml()"): toolbar.index("\n}\n", toolbar.index("function wwTpTimeToolbarHtml()"))]
    assert body.index("wwTpExportButtonHtml()") < body.index("wwTpExportStatusHtml()") < body.index("ww-tp-table-note"), "Export stays in the toolbar; the status line is inside it"


def test_the_export_is_built_from_the_logical_columns_never_from_the_rendered_cells() -> None:
    code = _code(EXPORT_JS)
    assert "wwTpGridLogicalColumns(" in code
    for forbidden in ("querySelectorAll(\"td", "querySelectorAll('td", "ww-tp-cell", "tbody", "innerText", "wwTpDataChunk(", "wwTpDataTimeline(", "wwTpGridState("):
        assert forbidden not in code, forbidden
    grid = GRID_JS.read_text(encoding="utf-8")
    accessor = grid[grid.index("function wwTpGridLogicalColumns(tableId)"): grid.index("function wwTpGridRange(tableId)")]
    assert "grid.columns.map(" in accessor and "querySelector" not in accessor and "colFirst" not in accessor, "the complete list, not the rendered run (OP-F1A)"


def test_no_value_or_timestamp_is_formatted_or_file_buffered_in_the_browser() -> None:
    code = _code(EXPORT_JS)
    for forbidden in ("new Blob", "createObjectURL", "FileReader", ".blob()", ".arrayBuffer()", "wwTpFmtValue", "wwTpFmtTimeline", "wwTpFmtWallClock", "Intl.", "toFixed", "toPrecision"):
        assert forbidden not in code, forbidden
    assert code.count('createElement("iframe")') == 1 and "frame.src = url" in code and "wwTpExportNavigate(apiBaseUrl() + exp.job.download_path)" in code, "a native download of the ticket URL in a hidden frame"
    assert 'createElement("a")' not in code and ".click()" not in code, "never a navigation of the application's own page: a non-attachment answer must not replace it"
    assert "download_path" in code and ".download =" not in code, "the server's Content-Disposition names the file"


def test_only_the_additive_export_endpoints_are_used() -> None:
    code = _code(EXPORT_JS)
    assert code.count('"/api/v1/workspaces/"') == 1
    suffixes = set(re.findall(r'wwTpExportRequest\("([A-Z]+)", ("[^"]*"|[^,]+),', code))
    assert {method for method, _ in suffixes} == {"POST", "GET", "DELETE"}
    assert "table-groups" not in code and "table-window" not in code and "table-range" not in code, "the backend resolves the rows; the frontend never asks for them"
    assert "/validate" in code


def test_the_request_carries_the_users_range_and_revision_not_row_numbers() -> None:
    code = _code(EXPORT_JS)
    body = code[code.index("function wwTpExportBody("): code.index("function wwTpExportUrl(")]
    assert "state.applied.from" in body and "state.applied.to" in body
    assert "rowStart" not in body and "rowEnd" not in body, "a client never supplies a row number"
    assert "expected_group_revision" in body and "expected_time_reference_revision" in body and "wwDisplayTimezone()" in body


def test_the_existing_toolbar_contract_is_kept() -> None:
    code = _code(TIME_JS)
    assert "wwTpExportAttach(state)" in code and "wwTpExportDetach(tableId)" in code and "wwTpExportSync(state, usable)" in code
    assert code.count("wwTpExportOnClick(state, action)") == 1
    assert "refs.export" not in code, "the Export button is owned by table-export.js"


def test_a_removed_table_does_not_cancel_or_discard_an_export() -> None:
    code = _code(EXPORT_JS)
    detach = code[code.index("function wwTpExportDetach("): code.index("function wwTpExportRehome(")]
    assert "DELETE" not in detach and "wwTpExportDiscard" not in detach and "wwTpExportStop" not in detach, "navigation, Unsynchronise and removal never cancel or discard"
    ready = code[code.index("function wwTpExportReady("): code.index("function wwTpExportNavigate(")]
    assert "if (!exp.live)" in ready and "wwTpExportTrigger(exp)" in ready.split("exp.phase = \"ready\"")[0], "a file whose table is gone is still delivered"
    assert "wwTpExportDiscard(" not in ready, "only an explicit Dismiss frees the server's copy"


def test_every_export_request_after_the_start_is_bound_to_the_workspace_it_was_requested_in() -> None:
    """"Start new workspace" rotates the id. A poll, a cancel, a dismiss or an expiry timer that still follows the old export must not ask the NEW workspace (a
    404 there was shown as a message in the new workspace's table), must not show anything and must not download."""
    code = _code(EXPORT_JS)
    assert code.count("exp.workspaceId = currentWorkspaceId()") == 1, "taken once, when Export is confirmed"
    url = code[code.index("function wwTpExportUrl("): code.index("function wwTpExportStale(")]
    assert "workspaceId || currentWorkspaceId()" in url
    for call in ('wwTpExportRequest("POST", "", body, null, exp.workspaceId)', 'null, controller.signal, exp.workspaceId)', 'null, null, exp.workspaceId)',
                 "wwTpExportDiscard(job.id, exp.workspaceId)"):
        assert call in code, call
    assert "wwTpExportRequest(\"DELETE\", \"/\" + encodeURIComponent(jobId), null, null, workspaceId)" in code
    poll = code[code.index("function wwTpExportPoll("): code.index("function wwTpExportReady(")]
    assert poll.count("wwTpExportStale(exp)") == 2, "before the request and after it"
    ready = code[code.index("function wwTpExportReady("): code.index("function wwTpExportNavigate(")]
    assert ready.index("wwTpExportStale(exp)") < ready.index("wwTpExportTrigger(exp)"), "never a download in a replaced workspace"
    assert "if (wwTpExportStale(exp)) { wwTpExportEnd(exp, \"info\", \"\"); return; }" in ready.split("exp.expiryTimer = setTimeout")[1], "the expiry timer"
    end = code[code.index("function wwTpExportEnd("): code.index("async function wwTpExportDiscard(")]
    assert end.index("wwTpExportStale(exp)") < end.index("wwTpExportRehome(kind, text)"), "a stale end is never re-homed into a table of the new workspace"


def test_the_status_says_finalising_once_every_row_is_written_and_never_a_percentage_of_one_hundred() -> None:
    code = _code(EXPORT_JS)
    render = code[code.index("function wwTpExportRender("):]
    assert 'text = "Finalising " + (exp.job.format === "xlsx" ? "Excel" : "CSV") + " file…"' in render
    assert "done >= total" in render and "Math.min(100" not in render, "100 % is never shown for a file that is not finished"
    assert render.index("Finalising") < render.index("Generating file…"), "the finalising message takes precedence once all rows are written"
    assert "Export ready" in code and code.count('exp.phase = "ready"') == 1, "ready is only ever entered from the server's `ready` status"
