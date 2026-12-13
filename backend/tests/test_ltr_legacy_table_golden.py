"""The surviving Table services reproduce the FROZEN GOLDEN VECTORS of the retired legacy Table endpoint (Legacy Table Retirement, DEC-221 Amendment 45).

`tests/data/ltr_legacy_table/legacy_table_golden_vectors.json` holds what `GET .../sources/{id}/table` answered for synthetic recordings (capture:
`capture_legacy_table_vectors.py`, run once against the accepted LTR-1 baseline). This module composes `table-range`, `table-nearest` and `table-window` the way Split
View does (the protocol is in `frontend/index.html`, `wwSplitLoadPage`) and requires the legacy answers back: the window's rows, the page offset and count, every native
value, the row times, and the channel metadata the header text is built from. No expected value here is produced by the code under test: the legacy answers are data, the
window's first row and the accepted-rule offsets were computed by numpy from the legacy axis alone, and the page-offset formula below is the documented legacy rule.

Documented differences are asserted as differences, never normalised away: an exactly equidistant cursor (the scenario gives the legacy endpoint the EARLIER sample) and
duplicate timestamps (`accepted` differs from `legacy` by exactly the recorded rule).
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

DATA = Path(__file__).resolve().parent / "data" / "ltr_legacy_table"
GOLDEN = json.loads((DATA / "legacy_table_golden_vectors.json").read_text(encoding="utf-8"))
FIXTURES = Path(__file__).resolve().parent / "fixtures" / "ben"
COMTRADE_FIXTURES = Path(__file__).resolve().parent / "fixtures" / "comtrade"
ROW_CAP = GOLDEN["row_cap"]
NS = 1_000_000_000
WS = "ltr-golden"

_spec = importlib.util.spec_from_file_location("ltr_capture_script", DATA / "capture_legacy_table_vectors.py")
_capture = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_capture)          # only the import steps (`upload`) and the recording table are used: the legacy endpoint is never called here

COMMITTED = {rid: rec for rid, rec in GOLDEN["recordings"].items() if rid != "short_5khz"}     # short_5khz is rebuilt and checked by the browser spec


def _input_bytes() -> dict[str, bytes]:
    data = {p.name: p.read_bytes() for p in (DATA / "inputs").iterdir()}
    for name in ("synthetic_fast.ben", "synthetic_ben5k.ben"):
        data[name] = (FIXTURES / name).read_bytes()
    for name in ("synth_ascii.cfg", "synth_ascii.dat"):
        blob = (COMTRADE_FIXTURES / name).read_bytes()
        data[name] = blob.replace(b"\r\n", b"\n") if name.endswith(".cfg") else blob       # the repository form of a text-attribute file (LF), as on every platform's checkout in CI
    return data


def test_the_committed_inputs_are_byte_identical_to_the_captured_ones() -> None:
    data = _input_bytes()
    recorded = {name: digest for name, digest in GOLDEN["input_hashes"].items()}
    assert set(recorded) == set(data)
    for name, digest in recorded.items():
        assert hashlib.sha256(data[name]).hexdigest() == digest, name


@pytest.fixture(scope="module")
def client():
    with tempfile.TemporaryDirectory() as tmp:
        settings = Settings(
            environment="development", storage_type="local", storage_path=tmp, cors_origins=("http://localhost:8101",), database_url=None,
            max_event_upload_size_mb=100, git_sha="local", version="local", ben5k_experimental_enabled=True,
        )
        with TestClient(create_app(settings)) as test_client:
            yield test_client


@pytest.fixture(scope="module")
def sources(client):
    data = _input_bytes()
    return {rid: _capture.upload(client, _capture.RECORDINGS[rid], data) for rid in COMMITTED}


def _post(client, source_id, tail, body):
    return client.post(f"/api/v1/workspaces/{WS}/sources/{source_id}/{tail}", json=body)


def _spec_at(basis: dict, elapsed_ns: int) -> dict:
    """A time in the table's OWN basis (the wire form `table-range` / `table-nearest` take)."""
    if basis["kind"] == "elapsed":
        return {"kind": "elapsed", "elapsed_ns": elapsed_ns}
    if basis["kind"] == "absolute":
        carry = basis["origin_frac_ns"] + elapsed_ns
        whole = carry // NS
        return {"kind": "absolute", "epoch_s": basis["origin_epoch_s"] + whole, "frac_ns": carry - whole * NS}
    day = 86_400 * NS
    return {"kind": "time_of_day", "time_of_day_ns": (basis["origin_time_of_day_ns"] + elapsed_ns) % day}


def _expected_page(rec: dict, sc: dict, offset: int, returned: int) -> tuple[list, list]:
    """The rows and row times the LEGACY endpoint held for the page [window_start_row + offset, + returned)."""
    first = sc["window_start_row"] + offset
    if "full_table" in rec:
        full = rec["full_table"]
        return full["rows"][first:first + returned], full["row_native_times"][first:first + returned]
    return sc["legacy"]["rows"], sc["legacy"]["row_native_times"]


def _cases():
    for rid, rec in COMMITTED.items():
        for index, sc in enumerate(rec["scenarios"]):
            yield pytest.param(rid, index, id=f"{rid}::{sc['name']}")


def _channels_in_header_order(client, source_id) -> list[tuple[str, str, str | None, str | None]]:
    body = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()
    return ([("analog", c["name"], c.get("unit"), c.get("engineering_quantity")) for c in body["analog_channels"]]
            + [("digital", c["name"], None, None) for c in body["digital_channels"]])


@pytest.mark.parametrize("rid", list(COMMITTED))
def test_channel_metadata_is_what_the_legacy_columns_carried(client, sources, rid) -> None:
    legacy = [(c["kind"], c["key"], c.get("unit"), c.get("engineering_quantity")) for c in COMMITTED[rid]["full_table"]["columns"][1:]]
    served = [(kind, name, unit, quantity) for kind, name, unit, quantity in _channels_in_header_order(client, sources[rid])]
    assert [(k, n) for k, n, _, _ in served] == [(k, n) for k, n, _, _ in legacy]
    for (kind, name, unit, quantity), (_, _, lunit, lquantity) in zip(served, legacy):
        assert (unit or None) == (lunit or None), name
        assert (quantity or None) == (lquantity or None), name


@pytest.mark.parametrize("rid,index", list(_cases()))
def test_split_view_protocol_over_the_surviving_services_reproduces_the_legacy_page(client, sources, rid, index) -> None:
    rec, source_id = COMMITTED[rid], sources[rid]
    sc = rec["scenarios"][index]
    basis = _post(client, source_id, "table-window", {"channels": [], "offset": 0, "limit": 1, "include_timestamps": False}).json()["time"]
    revision = basis["time_reference_revision"]
    start_ns, end_ns = round(sc["start"] * NS), round(sc["end"] * NS)

    if sc["legacy"]["status"] != 200:
        # the legacy endpoint refused an inverted range; the shared service refuses it too (From later than To is never swapped)
        assert sc["legacy"]["status"] in (400, 422)
        first, last = basis["elapsed_ns_min"], basis["elapsed_ns_max"]
        refused = _post(client, source_id, "table-range", {"start": _spec_at(basis, max(start_ns, first)), "end": _spec_at(basis, min(end_ns, last)),
                                                            "expected_time_reference_revision": revision})
        assert 400 <= refused.status_code < 500, refused.text
        return

    legacy, accepted = sc["legacy"], sc["accepted"]
    first, last = basis["elapsed_ns_min"], basis["elapsed_ns_max"]
    if end_ns < first or start_ns > last:
        assert legacy["total_row_count"] == 0 and legacy["returned_row_count"] == 0 and legacy["offset"] == 0   # a window holding no sample
        return
    rng = _post(client, source_id, "table-range", {"start": _spec_at(basis, max(start_ns, first)), "end": _spec_at(basis, min(end_ns, last)),
                                                    "expected_time_reference_revision": revision})
    assert rng.status_code == 200, rng.text
    rng = rng.json()
    # the window: the legacy row count, and the first row computed independently by numpy from the legacy axis
    assert rng["row_count"] == legacy["total_row_count"]
    if rng["row_count"] == 0:
        assert legacy["returned_row_count"] == 0
        return
    assert rng["row_start"] == sc["window_start_row"]

    # positioning: the documented legacy rule, from the nearest row the shared service names
    offset = 0
    if sc["center"] is not None:
        cursor_ns = min(max(round(sc["center"] * NS), rng["first_elapsed_ns"]), rng["last_elapsed_ns"])
        nearest = _post(client, source_id, "table-nearest", {"target": _spec_at(basis, cursor_ns), "row_start": rng["row_start"], "row_end": rng["row_end"],
                                                              "expected_time_reference_revision": revision})
        assert nearest.status_code == 200, nearest.text
        assert nearest.json()["status"] == "found"
        nearest_local = nearest.json()["row"] - rng["row_start"]
        offset = max(0, min(nearest_local - ROW_CAP // 2, max(0, rng["row_count"] - ROW_CAP)))
    assert offset == accepted["offset"], "page offset under the accepted rule"
    if "difference" in sc:
        assert accepted["offset"] != legacy["offset"], "a recorded difference must really differ"
    else:
        assert offset == legacy["offset"], "no recorded difference: the legacy offset exactly"

    returned = min(ROW_CAP, rng["row_count"] - offset)
    assert returned == accepted["returned_row_count"]
    channels = [{"kind": kind, "name": name} for kind, name, _, _ in _channels_in_header_order(client, source_id)]
    window = _post(client, source_id, "table-window", {"channels": channels, "offset": rng["row_start"] + offset, "limit": returned, "include_timestamps": True})
    assert window.status_code == 200, window.text
    window = window.json()
    rows, native = _expected_page(rec, sc, offset, returned)
    assert len(window["elapsed_ns"]) == returned == len(rows)
    for r in range(returned):
        assert abs(window["elapsed_ns"][r] / NS - native[r]) <= 1e-9, (r, window["elapsed_ns"][r], native[r])      # row times to one nanosecond
        for c, column in enumerate(window["columns"], start=1):
            assert column["values"][r] == rows[r][c], (r, column["name"] if "name" in column else c, column["values"][r], rows[r][c])   # every native value, strictly
    # when the accepted rule equals the legacy offset the page IS the legacy page: its hash was recorded at capture
    if "difference" not in sc and "full_table" in rec:
        assert hashlib.sha256(json.dumps(rows, separators=(",", ":")).encode()).hexdigest() == legacy["page_rows_sha256"]


def test_the_golden_file_records_the_documented_differences_exactly() -> None:
    """The only places the accepted deterministic rule differs from the legacy answer: duplicate timestamps, two cursors (lower stamp, exactly halfway), one row earlier."""
    differing = [(rid, sc["name"], sc["legacy"]["offset"] - sc["accepted"]["offset"]) for rid, rec in GOLDEN["recordings"].items() for sc in rec["scenarios"] if "difference" in sc]
    assert differing == [("csv_duplicate_timestamps", "nearer the lower stamp", 1), ("csv_duplicate_timestamps", "exactly halfway", 1)]
    # the equidistant-cursor scenarios hand the legacy endpoint the EARLIER sample, and expect the legacy page for it
    halves = [sc for rec in GOLDEN["recordings"].values() for sc in rec["scenarios"] if "exactly halfway" in sc["name"] and sc["center"] != sc["legacy_center"]]
    assert len(halves) == 9 and all(sc["legacy_center"] < sc["center"] for sc in halves)


def test_scenario_coverage_is_representative() -> None:
    kinds = {rid: rec["time_text"] for rid, rec in GOLDEN["recordings"].items()}
    assert {"recorder clock, ISO with microseconds", "UTC instant, ISO +00:00", "HH:MM:SS.mmm, wraps at midnight", "seconds, three decimals"} <= set(kinds.values())
    assert sum(len(rec["scenarios"]) for rec in GOLDEN["recordings"].values()) >= 150
    assert any(sc["legacy"]["status"] != 200 for rec in GOLDEN["recordings"].values() for sc in rec["scenarios"])       # the refused inverted range
    midnight = GOLDEN["recordings"]["csv_time_of_day"]["full_table"]["rows"]
    assert midnight[0][0] == "23:59:59.250" and midnight[749][0] == "23:59:59.999" and midnight[750][0] == "00:00:00.000"
