"""Static guards of the Table Page Redesign S5b frontend (synchronised tables): what must hold without running a browser.

The behaviour is covered by the browser specs (``browser-tests/table-s5b-*.spec.js``) against the real backend; these tests pin the structural contracts
that a browser run would only reveal late: the new script ships with the frontend image, loads in the right place, the independent S3 transport is
byte-for-byte what it was, and the frontend never reimplements an engineering rule the backend owns (DEC-221 Amendment 12).
"""

from __future__ import annotations

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
FRONTEND = REPO / "frontend"
INDEX = FRONTEND / "index.html"
DOCKERFILE = FRONTEND / "Dockerfile"
SYNC_JS = FRONTEND / "table-sync.js"
DATA_JS = FRONTEND / "table-data.js"


def _code(path: Path) -> str:
    """The file's code without block comments, line comments and string-free noise (so a rule is judged on what runs, not on what is said)."""
    text = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
    return "\n".join(re.sub(r"(?<![:\"'])//.*$", "", line) for line in text.splitlines())


def test_the_script_ships_and_loads_after_the_time_controls_and_before_the_workspace_script() -> None:
    html = INDEX.read_text(encoding="utf-8-sig")
    docker = DOCKERFILE.read_text(encoding="utf-8")
    assert SYNC_JS.is_file()
    assert re.search(r"^COPY table-sync\.js /usr/share/nginx/html/table-sync\.js\s*$", docker, flags=re.M), "the image must ship the script (DEV / PROD would 404 otherwise)"
    assert html.count('<script src="table-sync.js"></script>') == 1
    order = [html.index(f'<script src="{n}"></script>') for n in ("table-data.js", "table-grid.js", "table-time.js", "table-sync.js", "table-workspace.js")]
    assert order == sorted(order)


def test_the_page_markup_still_has_exactly_one_button_and_it_is_the_synchronise_control() -> None:
    html = INDEX.read_text(encoding="utf-8-sig")
    start = html.index('id="pageTable"')
    page = html[start : html.index("</section>", start)]
    assert page.count("<button") == 1 and 'id="wwTpSynchroniseBtn"' in page
    assert re.search(r'id="wwTpSynchroniseBtn"[^>]*\bdisabled\b', page), "disabled until a candidate group exists; table-sync.js owns the state afterwards"


def test_the_independent_transport_is_unchanged() -> None:
    """The independent S3 request body and URL are built by the same code as before: the synchronised branch is separate and additive."""
    code = DATA_JS.read_text(encoding="utf-8")
    assert '"/table-window"' in code
    body = code[code.index("function wwTpDataBody(store, job)") :]
    independent = body[: body.index("return {\n        participant_ids")]
    # S8: the column reference is built by `wwTpDataSignalRef`; for a RAW column it is exactly the S3 shape, and only a calculated column (identified by its id) differs
    for field in ("channels: job.columns.map((column) => wwTpDataSignalRef(column))", "offset: job.chunk * WW_TP_DATA_CHUNK_ROWS", "limit: WW_TP_DATA_CHUNK_ROWS", "include_timestamps: job.withTime"):
        assert field in independent, field
    reference = code[code.index("function wwTpDataSignalRef(column)") :]
    reference = reference[: reference.index("\n}\n")]
    assert ": { kind: column.kind, name: column.name };" in reference and "calculated_channel_id: column.calculatedChannelId" in reference
    assert "expected_group_revision" not in independent and "participant_ids" not in independent


def test_a_synchronised_window_carries_the_declared_participants_and_the_prepared_revision() -> None:
    code = DATA_JS.read_text(encoding="utf-8")
    body = code[code.index("function wwTpDataBody(store, job)") :]
    synchronised = body[body.index("return {\n        participant_ids") : body.index("\n}\n")]
    for field in ("participant_ids: store.sync.participantIds", "expected_group_revision: store.sync.revision", "source_id: column.sourceId"):
        assert field in synchronised, field


def test_the_frontend_does_not_reimplement_the_union_or_substitute_a_sample() -> None:
    """The backend alone matches timestamps. No synchronised-table script may merge keys, interpolate, resample or hold a value."""
    for path in (SYNC_JS, FRONTEND / "table-workspace.js", DATA_JS):
        code = _code(path)
        for banned in (r"\binterpolat\w*\(", r"\bresampl\w*\(", "sampleAndHold", "previousValue", "lastValue", "nearestSample", "unionKeys", "mergeTimestamps"):
            assert not re.search(banned, code), f"{path.name}: {banned}"


def test_no_absolute_epoch_nanoseconds_in_one_number() -> None:
    """The split-origin transport stays: no script of the synchronised path multiplies an epoch second by 1e9 into one JavaScript Number."""
    for path in (SYNC_JS, DATA_JS):
        code = _code(path)
        assert not re.search(r"epoch\w*\s*\*\s*(1e9|1000000000)", code), path.name


def test_every_response_is_checked_before_it_changes_state() -> None:
    """The generation guard exists and is used by the preparation path (D8): an answer of an older operation never mutates the presentation."""
    code = SYNC_JS.read_text(encoding="utf-8")
    assert "function wwTpSyncCurrent(ctl, op)" in code
    for token in ("op.modeGen === wwTpSync.modeGen", "op.workspaceId === currentWorkspaceId()", "op.gen === ctl.gen", "ctl.op === op"):
        assert token in code, token
    assert code.count("wwTpSyncCurrent(ctl, op)") >= 3
