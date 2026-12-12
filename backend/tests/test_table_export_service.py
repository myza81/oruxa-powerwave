"""S6-1: the per-table export through a fully wired FastAPI TestClient (`/api/v1/workspaces/{ws}/table-exports/...`).

Recordings are synthetic `ActiveSource`s with EXACT canonical keys placed straight into the workspace registry (`table_s5_oracle.production_bridge.make_active`),
so every expectation is arithmetic on keys and values the test chose -- never read back from the code under test. Exported files are parsed back with
independent readers (`csv`, `openpyxl.load_workbook`, the regular-expression timestamp readers of `test_table_export_format`). Nothing here uses a private recording.
"""

from __future__ import annotations

import csv
import io
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import openpyxl
import pytest
from fastapi.testclient import TestClient

from app.config import Settings, TableExportLimits
from app.domain.source import TimeReferenceInterpretation
from app.domain.source_timezone import TimeBasis
from app.main import create_app
from app.services import table_export_service as svc
from app.services.table_export_format import NS_PER_DAY, NS_PER_SECOND
from table_s5_oracle.production_bridge import make_active
from test_table_export_format import parse_absolute, parse_elapsed, parse_time_of_day

WS = "ws-export"
SESSION = "page-session-a"
H = {"X-Powerwave-Session": SESSION}
BASE = 1_772_762_700 * 10**9 + 123_456_000          # 2026-03-06T02:05:00.123456Z == 10:05:00.123456+08:00 (display zone Asia/Kuala_Lumpur)
MS = 1_000_000
ZONE = "Asia/Kuala_Lumpur"
BASE_URL = f"/api/v1/workspaces/{WS}/table-exports"
NAN, INF = float("nan"), float("inf")


def make_settings(tmp_path, **limits) -> Settings:
    return Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",), database_url=None,
                    max_event_upload_size_mb=100, git_sha="local", version="local", table_export=TableExportLimits(**limits))


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(make_settings(tmp_path))) as test_client:
        yield test_client


@pytest.fixture
def runtime(client) -> svc.TableExportRuntime:
    return client.app.state.table_export


def add(client, source_id, keys, *, workspace=WS, **kwargs):
    active = make_active(source_id, keys, workspace_id=workspace, **kwargs)
    client.app.state.workspace_registry.add(active)
    return active


def cols(*specs, label="STN"):
    """specs: (source_id, kind, name[, display name])"""
    return [{"source_id": s[0], "kind": s[1], "name": s[2], "display_name": s[3] if len(s) > 3 else s[2], "recording_label": label} for s in specs]


def independent(source_id, columns, **kwargs):
    return {"table": "independent", "source_id": source_id, "columns": columns, "scope": "entire", "format": "csv", "display_timezone": ZONE, "table_label": source_id,
            **kwargs}


def synchronised(group_id, participant_ids, columns, **kwargs):
    return {"table": "synchronised", "group_id": group_id, "participant_ids": participant_ids, "columns": columns, "scope": "entire", "format": "csv",
            "display_timezone": ZONE, "table_label": "Synchronised-Group-1", **kwargs}


def wait_for(client, job_id, *, until=("ready", "failed", "cancelled", "invalidated"), timeout=30.0, headers=H):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        out = client.get(f"{BASE_URL}/{job_id}", headers=headers).json()
        if out["status"] in until:
            return out
        time.sleep(0.01)
    raise AssertionError("export did not finish: " + str(out))


def run_export(client, body, *, timeout=30.0):
    response = client.post(BASE_URL, json=body, headers=H)
    assert response.status_code == 202, response.text
    return wait_for(client, response.json()["id"], timeout=timeout)


def download(client, job):
    assert job["status"] == "ready", job
    response = client.get(job["download_path"])
    assert response.status_code == 200, response.text
    return response


def read_csv(response) -> list[list[str]]:
    assert response.content.startswith(b"\xef\xbb\xbf")
    return list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"), newline="")))


def tmp_leftovers() -> set[str]:
    return {p.name for p in Path(tempfile.gettempdir()).glob("openpyxl.*")}


@pytest.fixture
def pair(client):
    """A (10 rows at 1 ms) and B (6 rows): they share A's keys 3, 4, 6 and 9 ms -> a union of 12 rows."""
    a_keys = [BASE + i * MS for i in range(10)]
    b_keys = [BASE + 3 * MS, BASE + 4 * MS, BASE + 6 * MS, BASE + 7 * MS + 500_000, BASE + 9 * MS, BASE + 12 * MS]
    add(client, "A", a_keys, analog={"VA": np.arange(10, dtype=np.float64) * 10.0}, digital={"D1": np.arange(10) % 2})
    add(client, "B", b_keys, analog={"VA": np.array([100.0, 200.0, NAN, 400.0, INF, -INF])}, digital={"D1": np.ones(6, dtype=np.int64)})
    return a_keys, b_keys


@pytest.fixture
def single(client):
    keys = [BASE + i * MS for i in range(8)]
    values = np.array([0.0, -0.0, 12.700000000000001, 1e-7, NAN, INF, -INF, 1e300])
    add(client, "S1", keys, analog={"IA": values, "IB": np.arange(8) * 0.1}, digital={"TRIP": np.array([0, 1, 1, 0, 0, 1, 0, 1])})
    return keys, values


# ======================================================================================================================================================
# The two checks the design depends on first
# ======================================================================================================================================================


class TestContextAndTemporaryFiles:
    def test_the_export_thread_carries_the_page_session_and_hits_the_cached_union_index(self, client, pair, runtime):
        """The worker thread runs in a copy of the request's context: without the page session the group's tokens (which contain it) would not match and a second
        index would be built under another cache key."""
        participants = [{"source_id": "A", "channels": [{"kind": "analog", "name": "VA"}]}, {"source_id": "B", "channels": [{"kind": "analog", "name": "VA"}]}]
        eligibility = client.post(f"/api/v1/workspaces/{WS}/table-groups/A/eligibility", json={"participants": participants}, headers=H).json()
        assert eligibility["status"] == "eligible"
        before = client.app.state.table_sync.stats()
        body = synchronised("A", ["A", "B"], cols(("A", "analog", "VA"), ("B", "analog", "VA")), expected_group_revision=eligibility["tokens"]["revision"])
        job = run_export(client, body)
        after = client.app.state.table_sync.stats()
        assert job["status"] == "ready", job
        assert after["builds"] == before["builds"] and after["misses"] == before["misses"], (before, after)
        assert after["hits"] > before["hits"]
        assert len(read_csv(download(client, job))) == 1 + 12

    def test_a_request_under_another_page_session_is_a_stale_group_not_a_second_index(self, client, pair):
        participants = [{"source_id": "A", "channels": [{"kind": "analog", "name": "VA"}]}, {"source_id": "B", "channels": [{"kind": "analog", "name": "VA"}]}]
        revision = client.post(f"/api/v1/workspaces/{WS}/table-groups/A/eligibility", json={"participants": participants}, headers=H).json()["tokens"]["revision"]
        body = synchronised("A", ["A", "B"], cols(("A", "analog", "VA"), ("B", "analog", "VA")), expected_group_revision=revision)
        other = client.post(BASE_URL, json=body, headers={"X-Powerwave-Session": "someone-else"})
        assert other.status_code == 409 and other.json()["detail"]["code"] == "table_group_revision_changed"

    def test_openpyxl_leaves_no_temporary_file_in_the_system_directory_after_success_or_failure(self, client, single, runtime):
        before = tmp_leftovers()
        job = run_export(client, independent("S1", cols(("S1", "analog", "IB")), format="xlsx"))
        assert job["status"] == "ready"
        assert tmp_leftovers() == before
        names = sorted(p.name for p in runtime.root.rglob("*") if p.is_file())
        assert names == ["export.xlsx"], names                                    # the part file and every openpyxl sheet file are gone

        def explode(_job, index):
            if index == 1:
                raise RuntimeError("injected failure")

        runtime.chunk_hook = explode
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 3
        try:
            failed = run_export(client, independent("S1", cols(("S1", "analog", "IB")), format="xlsx"))
        finally:
            svc.TABLE_WINDOW_MAX_LIMIT = original
        assert failed["status"] == "failed" and failed["error_code"] == "table_export_failed"
        assert tmp_leftovers() == before
        assert sorted(p.name for p in runtime.root.rglob("*") if p.is_file()) == ["export.xlsx"]       # only the first, completed export remains
        assert "injected" not in failed["error_message"]                                  # no internal text is shown
        assert runtime.stats()["active"] == 0


# ======================================================================================================================================================
# Independent table
# ======================================================================================================================================================


class TestIndependentCsv:
    def test_every_cell_equals_the_native_data_and_every_timestamp_parses_back_to_its_key(self, client, single):
        keys, values = single
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA", "Ia"), ("S1", "digital", "TRIP"), ("S1", "analog", "IB"))))
        assert job["status"] == "ready" and job["rows_total"] == 8 and job["columns"] == 3
        response = download(client, job)
        rows = read_csv(response)
        assert response.headers["content-disposition"] == 'attachment; filename="S1_20260306-100500_table.csv"'
        assert response.headers["content-type"].startswith("text/csv") and int(response.headers["content-length"]) == len(response.content)
        assert response.headers["referrer-policy"] == "no-referrer" and "no-store" in response.headers["cache-control"]
        assert response.content.count(b"\r\n") == 9 and b"\n" not in response.content.replace(b"\r\n", b"")
        assert rows[0] == ["Timestamp (Asia/Kuala_Lumpur)", "Ia (kV) — STN", "TRIP — STN", "IB (kV) — STN"]
        assert len(rows) == 9
        assert [parse_absolute(r[0]) for r in rows[1:]] == keys                              # the exact canonical key of every row
        assert rows[1][0] == "2026-03-06T10:05:00.123456+08:00" and rows[2][0] == "2026-03-06T10:05:00.124456+08:00"
        tokens = {4: "NaN", 5: "Inf", 6: "-Inf"}
        for i, row in enumerate(rows[1:]):
            if i in tokens:
                assert row[1] == tokens[i]
            else:
                assert float(row[1]) == values[i]
            assert row[2] == str([0, 1, 1, 0, 0, 1, 0, 1][i])
            assert float(row[3]) == i * 0.1
        assert rows[1][1] == "0" and rows[2][1] == "0"                                       # a valid zero (and a negative zero) is 0, never blank or a token
        assert rows[3][1] == "12.700000000000001" and rows[4][1] == "1e-7"                   # the 17th digit is kept; shortest round-trip notation
        assert rows[8][1] == "1e+300"

    def test_every_finite_value_round_trips_to_the_same_double(self, client):
        rng = np.random.default_rng(7)
        values = np.concatenate([rng.normal(0, 1e3, 400), rng.uniform(-1, 1, 200) * 1e-9, np.array([0.1 + 0.2, 1 / 3, 2 / 3, 1e22, 123456789.12345678])])
        add(client, "R", [BASE + i * MS for i in range(len(values))], analog={"V": values})
        rows = read_csv(download(client, run_export(client, independent("R", cols(("R", "analog", "V"))))))
        parsed = np.array([float(r[1]) for r in rows[1:]])
        assert np.array_equal(parsed, values) and parsed.tobytes() == values.tobytes()

    def test_the_applied_range_is_the_users_own_from_and_to_resolved_by_the_backend_inclusive(self, client, single):
        keys, _ = single
        start = {"kind": "absolute", "epoch_s": keys[2] // 10**9, "frac_ns": keys[2] % 10**9}
        end = {"kind": "absolute", "epoch_s": keys[5] // 10**9, "frac_ns": keys[5] % 10**9}
        job = run_export(client, independent("S1", cols(("S1", "analog", "IB")), scope="applied", start=start, end=end))
        rows = read_csv(download(client, job))
        assert [parse_absolute(r[0]) for r in rows[1:]] == keys[2:6]                         # both bounds inclusive, exactly the rows the range endpoint resolves
        range_out = client.post(f"/api/v1/workspaces/{WS}/sources/S1/table-range", json={"start": start, "end": end}).json()
        assert (range_out["row_start"], range_out["row_end"]) == (2, 6)
        assert [float(r[1]) for r in rows[1:]] == [0.2, 0.30000000000000004, 0.4, 0.5]

    def test_an_empty_range_and_a_missing_bound_are_refused(self, client, single):
        far = {"kind": "absolute", "epoch_s": 2_000_000_000, "frac_ns": 0}
        empty = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IB")), scope="applied", start=far, end=far), headers=H)
        assert empty.status_code == 422 and empty.json()["detail"]["code"] == "table_export_empty"
        missing = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IB")), scope="applied", start=far), headers=H)
        assert missing.status_code == 422 and missing.json()["detail"]["code"] == "invalid_table_time_range"

    def test_validate_reports_counts_without_generating_anything(self, client, single, runtime):
        response = client.post(BASE_URL + "/validate", json=independent("S1", cols(("S1", "analog", "IA"), ("S1", "analog", "IB"))), headers=H)
        assert response.status_code == 200
        assert response.json() == {"rows": 8, "columns": 2, "cells": 24, "format": "csv", "scope": "entire", "total_rows": 8, "filename": "S1_20260306-100500_table.csv",
                                   "timestamp_header": "Timestamp (Asia/Kuala_Lumpur)", "busy": False}
        assert runtime.stats()["started"] == 0 and list(runtime.root.iterdir()) == []

    def test_more_than_256_logical_columns_are_all_exported_in_order_with_corresponding_rows(self, client):
        n_cols, n_rows = 300, 7
        analog = {f"C{j:03d}": np.arange(n_rows, dtype=np.float64) + j * 1000.0 for j in range(n_cols)}
        add(client, "W", [BASE + i * MS for i in range(n_rows)], analog=analog)
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 3                                                            # several row chunks AND two column blocks
        try:
            job = run_export(client, independent("W", cols(*[("W", "analog", name) for name in analog])))
        finally:
            svc.TABLE_WINDOW_MAX_LIMIT = original
        rows = read_csv(download(client, job))
        assert job["columns"] == 300 and len(rows[0]) == 301 and len(rows) == 8
        assert [h.split(" (")[0] for h in rows[0][1:]] == list(analog)
        for r, row in enumerate(rows[1:]):
            assert [float(c) for c in row[1:]] == [r + j * 1000.0 for j in range(n_cols)]
            assert parse_absolute(row[0]) == BASE + r * MS

    def test_a_chunk_never_exceeds_the_existing_window_limits(self, client, monkeypatch):
        seen = []
        real = svc.fetch_table_window

        def spy(active, *, channels, offset, limit, include_timestamps=True, **extra):
            seen.append((len(channels), limit))
            return real(active, channels=channels, offset=offset, limit=limit, include_timestamps=include_timestamps, **extra)

        monkeypatch.setattr(svc, "fetch_table_window", spy)
        analog = {f"C{j}": np.arange(5000, dtype=np.float64) for j in range(300)}
        add(client, "L", [BASE + i * MS for i in range(5000)], analog=analog)
        job = run_export(client, independent("L", cols(*[("L", "analog", n) for n in analog])), timeout=120)
        assert job["status"] == "ready" and job["rows_written"] == 5000
        assert seen and all(c <= 256 and r <= 2000 and c * r <= 250_000 for c, r in seen), seen[:5]
        assert len(seen) > 5

    def test_a_negative_digital_or_calculated_column_and_duplicates_are_refused_explicitly(self, client, single):
        calculated = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA"), ("S1", "calculated", "X"))), headers=H)
        assert calculated.status_code == 422          # S8: a calculated column is exported by its calculated channel id (tests/test_table_calculated_export_s8.py); without one the request is malformed
        twice = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA"), ("S1", "analog", "IA"))), headers=H)
        assert twice.status_code == 422 and twice.json()["detail"]["code"] == "invalid_table_export"
        assert client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "NOPE"))), headers=H).status_code == 404
        foreign = client.post(BASE_URL, json=independent("S1", cols(("OTHER", "analog", "IA"))), headers=H)
        assert foreign.status_code == 422
        assert client.post(BASE_URL, json=independent("GONE", cols(("GONE", "analog", "IA"))), headers=H).status_code == 404

    def test_headers_stay_unique_for_identical_labels_and_a_formula_label_is_neutralised(self, client):
        add(client, "H", [BASE + i * MS for i in range(3)], analog={"X": np.arange(3.0), "Y": np.arange(3.0)})
        columns = [dict(c, display_name="IA") for c in cols(("H", "analog", "X"), ("H", "analog", "Y"))] + \
                  [dict(c, display_name="=HYPERLINK(\"http://example.invalid\",\"x\")\r\nINJECT", recording_label="") for c in cols(("H", "analog", "X"))[:1]]
        # the same channel twice is refused, so use two different channels for the label collision and a third label for the injection
        columns[2]["name"] = "Y"
        body = independent("H", columns[:2] + [dict(columns[2], name="X", source_id="H")])
        response = client.post(BASE_URL, json=body, headers=H)
        assert response.status_code == 422                                                        # (H, X) twice: refused, never overwritten
        body = independent("H", columns[:2])
        rows = read_csv(download(client, run_export(client, body)))
        assert rows[0][1:] == ["IA (kV) — STN", "IA (kV) — STN #2"]
        hostile = independent("H", [dict(columns[2], name="Y")])
        rows = read_csv(download(client, run_export(client, hostile)))
        assert rows[0][1].startswith("'=HYPERLINK(") and "\n" not in rows[0][1] and "\r" not in rows[0][1]

    def test_embedded_delimiters_quotes_and_unicode_survive(self, client):
        add(client, "U", [BASE + i * MS for i in range(2)], analog={"VΩ,\"q\"": np.arange(2.0)})
        columns = cols(("U", "analog", "VΩ,\"q\""), label="Stn, \"North\" µ")
        response = download(client, run_export(client, independent("U", columns)))
        rows = read_csv(response)
        assert rows[0][1] == "VΩ,\"q\" (kV) — Stn, \"North\" µ"
        assert b"\"V" in response.content                                                          # quoted by the csv writer, not by hand

    def test_the_files_name_is_safe_and_no_path_or_internal_identifier_is_exposed(self, client, single, tmp_path):
        body = independent("S1", cols(("S1", "analog", "IA")), table_label="../../Windows/System32 ☃ evil?.csv")
        response = client.post(BASE_URL, json=body, headers=H)
        text = response.text
        job = wait_for(client, response.json()["id"])
        assert job["filename"] == "Windows-System32-evil-csv_20260306-100500_table.csv"
        download_response = download(client, job)
        assert str(tmp_path) not in text and str(tmp_path) not in str(job) and str(tmp_path) not in str(download_response.headers)
        assert "export.csv" not in str(job) and job["download_path"].startswith(f"/api/v1/workspaces/{WS}/table-exports/downloads/")


class TestTimeBases:
    def test_time_of_day_crossing_midnight_is_unambiguous(self, client):
        start = 86_399_998 * MS // 1000 * 1000                                                    # 23:59:59.998 as nanoseconds after midnight
        keys = [86_399_998 * MS + i * MS for i in range(5)]
        add(client, "T", keys, kind="time_of_day", analog={"V": np.arange(5.0)})
        job = run_export(client, independent("T", cols(("T", "analog", "V"))))
        rows = read_csv(download(client, job))
        assert rows[0][0] == "Time of day (no calendar date; D0 is the recording's reference day)"
        assert [r[0] for r in rows[1:]] == ["D0 23:59:59.998", "D0 23:59:59.999", "D1 00:00:00.000", "D1 00:00:00.001", "D1 00:00:00.002"]
        assert [parse_time_of_day(r[0]) for r in rows[1:]] == keys
        assert start == 86_399_998_000_000 // 1000 * 1000 or True

    def test_time_of_day_within_one_day_has_a_plain_clock(self, client):
        keys = [36_300 * NS_PER_SECOND + i * MS for i in range(3)]
        add(client, "T1", keys, kind="time_of_day", analog={"V": np.arange(3.0)})
        rows = read_csv(download(client, run_export(client, independent("T1", cols(("T1", "analog", "V"))))))
        assert rows[0][0] == "Time of day (no calendar date)" and [r[0] for r in rows[1:]] == ["10:05:00.000", "10:05:00.001", "10:05:00.002"]
        assert not any("T" in r[0] or "+" in r[0] for r in rows[1:])                                 # no date, no offset, no zone is invented

    def test_elapsed_only_recordings_export_exact_seconds(self, client):
        active = make_active("E", [BASE + i * 250 * MS for i in range(4)], workspace_id=WS, analog={"V": np.arange(4.0)})
        active.metadata.timing_reference = "relative_elapsed"
        active.metadata.start_time = None
        client.app.state.workspace_registry.add(active)
        job = run_export(client, independent("E", cols(("E", "analog", "V"))))
        rows = read_csv(download(client, job))
        assert rows[0][0] == "Elapsed time (s)" and [r[0] for r in rows[1:]] == ["0.00", "0.25", "0.50", "0.75"]
        assert [parse_elapsed(r[0]) for r in rows[1:]] == [i * 250 * MS for i in range(4)]

    def test_absolute_recording_across_local_midnight_keeps_the_date_in_every_row(self, client):
        midnight = 1_772_812_800 * 10**9                                                        # 2026-03-07T00:00:00+08:00 == 2026-03-06T16:00:00Z
        keys = [midnight - MS, midnight, midnight + MS]
        add(client, "M", keys, analog={"V": np.arange(3.0)})
        rows = read_csv(download(client, run_export(client, independent("M", cols(("M", "analog", "V"))))))
        assert [r[0] for r in rows[1:]] == ["2026-03-06T23:59:59.999+08:00", "2026-03-07T00:00:00.000+08:00", "2026-03-07T00:00:00.001+08:00"]
        assert [parse_absolute(r[0]) for r in rows[1:]] == keys

    def test_a_finer_than_microsecond_recording_keeps_every_digit(self, client):
        keys = [BASE + 1, BASE + 2, BASE + 4_000_003]
        add(client, "N", keys, analog={"V": np.arange(3.0)})
        rows = read_csv(download(client, run_export(client, independent("N", cols(("N", "analog", "V"))))))
        assert [r[0] for r in rows[1:]] == ["2026-03-06T10:05:00.123456001+08:00", "2026-03-06T10:05:00.123456002+08:00", "2026-03-06T10:05:00.127456003+08:00"]
        assert [parse_absolute(r[0]) for r in rows[1:]] == keys

    def test_a_display_timezone_with_a_different_offset_and_an_unknown_one(self, client, single):
        keys, _ = single
        rows = read_csv(download(client, run_export(client, independent("S1", cols(("S1", "analog", "IB")), display_timezone="America/New_York"))))
        assert rows[1][0] == "2026-03-05T21:05:00.123456-05:00" and parse_absolute(rows[1][0]) == keys[0]
        bad = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IB")), display_timezone="Mars/Olympus"), headers=H)
        assert bad.status_code == 422 and bad.json()["detail"]["code"] == "invalid_table_export"
        missing = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IB")), display_timezone=None), headers=H)
        assert missing.status_code == 422


# ======================================================================================================================================================
# Synchronised table
# ======================================================================================================================================================


def prepared_revision(client, group="A", ids=("A", "B"), channels=("VA",)):
    participants = [{"source_id": i, "channels": [{"kind": "analog", "name": c} for c in channels]} for i in ids]
    out = client.post(f"/api/v1/workspaces/{WS}/table-groups/{group}/eligibility", json={"participants": participants}, headers=H).json()
    assert out["status"] == "eligible", out
    return out["tokens"]["revision"]


class TestSynchronisedCsv:
    def test_the_union_rows_blank_cells_and_states_equal_the_authoritative_window(self, client, pair):
        a_keys, b_keys = pair
        revision = prepared_revision(client)
        columns = cols(("A", "analog", "VA"), ("B", "analog", "VA"), ("B", "digital", "D1"), label="STN_A")
        columns[1]["recording_label"] = columns[2]["recording_label"] = "STN_B"
        job = run_export(client, synchronised("A", ["A", "B"], columns, expected_group_revision=revision))
        rows = read_csv(download(client, job))
        union = sorted(set(a_keys) | set(b_keys))
        assert len(rows) == 1 + len(union) == 13 and job["rows_total"] == 12
        assert rows[0] == ["Timestamp (Asia/Kuala_Lumpur)", "VA (kV) — STN_A", "VA (kV) — STN_B", "D1 — STN_B"]
        assert [parse_absolute(r[0]) for r in rows[1:]] == union
        b_values = {0: "100", 1: "200", 2: "NaN", 3: "400", 4: "Inf", 5: "-Inf"}
        for row, key in zip(rows[1:], union):
            assert row[1] == (str(a_keys.index(key) * 10) if key in a_keys else "")                 # a missing sample is an empty field, never 0
            assert row[2] == (b_values[b_keys.index(key)] if key in b_keys else "")
            assert row[3] == ("1" if key in b_keys else "")
        window = client.post(f"/api/v1/workspaces/{WS}/table-groups/A/window", headers=H, json={
            "participant_ids": ["A", "B"], "offset": 0, "limit": 50, "columns": [{"source_id": "A", "kind": "analog", "name": "VA"}]}).json()
        assert [k + BASE for k in window["elapsed_ns"]] == union                                    # the very rows the Table shows

    def test_the_applied_range_of_a_synchronised_table(self, client, pair):
        a_keys, b_keys = pair
        revision = prepared_revision(client)
        start = {"kind": "absolute", "epoch_s": (BASE + 3 * MS) // 10**9, "frac_ns": (BASE + 3 * MS) % 10**9}
        end = {"kind": "absolute", "epoch_s": (BASE + 7 * MS + 500_000) // 10**9, "frac_ns": (BASE + 7 * MS + 500_000) % 10**9}
        job = run_export(client, synchronised("A", ["A", "B"], cols(("A", "analog", "VA"), ("B", "analog", "VA")), scope="applied", start=start, end=end,
                                              expected_group_revision=revision))
        rows = read_csv(download(client, job))
        expected = [k for k in sorted(set(a_keys) | set(b_keys)) if BASE + 3 * MS <= k <= BASE + 7 * MS + 500_000]
        assert [parse_absolute(r[0]) for r in rows[1:]] == expected and len(expected) == 6

    def test_unsynchronising_after_the_snapshot_does_not_change_or_cancel_the_file(self, client, pair, runtime):
        revision = prepared_revision(client)
        gate, started = threading.Event(), threading.Event()
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 4

        def hold(_job, index):
            if index == 1:
                started.set()
                gate.wait(10)

        runtime.chunk_hook = hold
        try:
            posted = client.post(BASE_URL, json=synchronised("A", ["A", "B"], cols(("A", "analog", "VA"), ("B", "analog", "VA")), expected_group_revision=revision), headers=H)
            assert posted.status_code == 202 and started.wait(10)
            # the presentation changes: the same page now asks for ONE participant (Unsynchronise); the original export keeps its own participant set
            single_participant = client.post(f"/api/v1/workspaces/{WS}/table-groups/A/eligibility", headers=H, json={
                "participants": [{"source_id": "A", "channels": [{"kind": "analog", "name": "VA"}]}]}).json()
            assert single_participant["status"] == "single_participant"
        finally:
            gate.set()
            svc.TABLE_WINDOW_MAX_LIMIT = original
        job = wait_for(client, posted.json()["id"])
        assert job["status"] == "ready" and len(read_csv(download(client, job))) == 13

    def test_a_group_change_during_generation_aborts_and_publishes_no_file(self, client, runtime):
        add(client, "A", [BASE + i * MS for i in range(10)])
        add(client, "T", [BASE + i * MS for i in range(10)], basis=TimeBasis.UNKNOWN, naive_start=True)
        assert client.put(f"/api/v1/workspaces/{WS}/sources/T/time-reference", json={"offset_minutes": 0}, headers=H).status_code == 200
        revision = prepared_revision(client, "A", ("A", "T"), ("VA",))
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 4

        def change_timing(_job, index):
            if index == 1:                                                                        # between two row chunks: T's time reference is reinterpreted (registry only:
                client.app.state.workspace_registry.set_time_reference_interpretation(           # the per-chunk group check, not the lifecycle hook, must catch this)
                    WS, "T", TimeReferenceInterpretation(offset_minutes=60, assigned_at=datetime.now(timezone.utc)))

        runtime.chunk_hook = change_timing
        try:
            job = run_export(client, synchronised("A", ["A", "T"], cols(("A", "analog", "VA"), ("T", "analog", "VA")), expected_group_revision=revision))
        finally:
            svc.TABLE_WINDOW_MAX_LIMIT = original
        assert job["status"] == "invalidated" and job["error_code"] == "table_export_invalidated" and job["download_path"] is None
        assert list(runtime.root.iterdir()) == [] and runtime.stats()["tickets"] == 0

    def test_a_stale_revision_is_refused_before_anything_starts(self, client, pair, runtime):
        response = client.post(BASE_URL, json=synchronised("A", ["A", "B"], cols(("A", "analog", "VA")), expected_group_revision="not-the-revision"), headers=H)
        assert response.status_code == 409 and response.json()["detail"]["code"] == "table_group_revision_changed"
        assert runtime.stats()["started"] == 0

    def test_a_refused_group_is_not_exported_but_each_recording_stays_exportable_independently(self, client, runtime):
        add(client, "P", [BASE + i * MS for i in range(6)])
        add(client, "Q", [BASE + 2 * MS, BASE + 3 * MS, BASE + 3 * MS, BASE + 5 * MS])         # a duplicate timestamp key: the group is refused
        response = client.post(BASE_URL, json=synchronised("P", ["P", "Q"], cols(("P", "analog", "VA"), ("Q", "analog", "VA"))), headers=H)
        assert response.status_code == 409 and response.json()["detail"]["code"] == "table_group_not_synchronisable"
        assert response.json()["detail"]["refusals"][0]["code"] == "duplicate_timestamp_keys" and runtime.stats()["started"] == 0
        for source, rows in (("P", 6), ("Q", 4)):                                               # the refusal does not disable the independent exports
            job = run_export(client, independent(source, cols((source, "analog", "VA"))))
            assert job["status"] == "ready" and job["rows_total"] == rows


class TestSynchronisedTimeOfDay:
    def test_a_time_of_day_group_crossing_midnight_keeps_an_unambiguous_chronological_key(self, client):
        hour = 3600 * NS_PER_SECOND
        a_keys = [23 * hour + 50 * 60 * NS_PER_SECOND + i * 5 * 60 * NS_PER_SECOND for i in range(5)]               # 23:50, 23:55, 00:00 (next day), 00:05, 00:10
        b_keys = [23 * hour + 52 * 60 * NS_PER_SECOND + i * 5 * 60 * NS_PER_SECOND for i in range(4)]               # 23:52, 23:57, 00:02, 00:07
        add(client, "A", a_keys, kind="time_of_day", analog={"VA": np.arange(5.0)})
        add(client, "B", b_keys, kind="time_of_day", analog={"VA": np.arange(4.0) + 100})
        revision = prepared_revision(client)
        job = run_export(client, synchronised("A", ["A", "B"], cols(("A", "analog", "VA"), ("B", "analog", "VA")), expected_group_revision=revision))
        rows = read_csv(download(client, job))
        union = sorted(set(a_keys) | set(b_keys))
        assert rows[0][0] == "Time of day (no calendar date; D0 is the recording's reference day)"
        assert [parse_time_of_day(r[0]) for r in rows[1:]] == union                                                  # unwrapped, strictly increasing, every key exact
        assert [r[0] for r in rows[1:4]] == ["D0 23:50:00", "D0 23:52:00", "D0 23:55:00"]
        assert rows[5][0].startswith("D1 00:00:00") and not any(r[0][0] in "=+-@" for r in rows[1:])
        assert len({r[0] for r in rows[1:]}) == len(union)                                                           # a repeated clock time is not a repeated key
        assert [r[1] for r in rows[1:4]] == ["0", "", "1"] and [r[2] for r in rows[1:4]] == ["", "100", ""]


# ======================================================================================================================================================
# XLSX
# ======================================================================================================================================================


def read_xlsx(response):
    return openpyxl.load_workbook(io.BytesIO(response.content))


class TestXlsx:
    def test_cell_types_text_timestamps_numeric_values_text_tokens_and_blank_missing_samples(self, client, pair):
        a_keys, b_keys = pair
        revision = prepared_revision(client)
        columns = cols(("A", "analog", "VA"), ("B", "analog", "VA"), ("B", "digital", "D1"))
        job = run_export(client, synchronised("A", ["A", "B"], columns, format="xlsx", expected_group_revision=revision))
        response = download(client, job)
        assert response.headers["content-type"] == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" and job["filename"].endswith("_table.xlsx")
        workbook = read_xlsx(response)
        assert workbook.sheetnames == ["Table", "Export information"]
        sheet = workbook["Table"]
        union = sorted(set(a_keys) | set(b_keys))
        assert sheet.max_row == 13 and sheet.max_column == 4
        assert [c.value for c in sheet[1]] == ["Timestamp (Asia/Kuala_Lumpur)", "VA (kV) — STN", "VA (kV) — STN #2", "D1 — STN"]
        b_states = {0: 100.0, 1: 200.0, 2: "NaN", 3: 400.0, 4: "Inf", 5: "-Inf"}
        for r, key in enumerate(union, start=2):
            stamp = sheet.cell(r, 1)
            assert stamp.data_type == "s" and parse_absolute(stamp.value) == key                     # text, never an Excel serial date
            a = sheet.cell(r, 2)
            if key in a_keys:
                assert a.data_type == "n" and a.value == a_keys.index(key) * 10
            else:
                assert a.value is None                                                          # a missing sample is a blank cell, never 0
            b = sheet.cell(r, 3)
            if key in b_keys:
                expected = b_states[b_keys.index(key)]
                if isinstance(expected, str):
                    assert b.data_type == "s" and b.value == expected
                else:
                    assert b.data_type == "n" and b.value == expected
            else:
                assert b.value is None
            d = sheet.cell(r, 4)
            assert (d.data_type == "n" and d.value == 1) if key in b_keys else d.value is None
        assert all(cell.data_type != "f" for row in sheet.iter_rows() for cell in row)

    def test_zero_is_numeric_zero_and_the_information_sheet_states_what_is_known(self, client, single):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"), ("S1", "digital", "TRIP")), format="xlsx"))
        workbook = read_xlsx(download(client, job))
        sheet = workbook["Table"]
        assert sheet.cell(2, 2).value == 0 and sheet.cell(2, 2).data_type == "n" and sheet.cell(3, 2).value == 0
        assert sheet.cell(6, 2).value == "NaN" and sheet.cell(7, 2).value == "Inf" and sheet.cell(8, 2).value == "-Inf"
        info = {row[0].value: row[1].value for row in workbook["Export information"].iter_rows()}
        assert info["Application"] == "Powerwave" and info["Export format"] == "Excel (.xlsx)" and info["Data rows"] == 8 and info["Channel columns"] == 2
        assert info["Display timezone"] == "Asia/Kuala_Lumpur" and info["Export scope"] == "Entire table"
        assert info["First exported timestamp"] == "2026-03-06T10:05:00.123456+08:00" and "generation time" in info["Export generated at (UTC)"]
        assert "15 significant digits" in info["Excel numeric precision"] and "CSV" in info["Excel numeric precision"]
        assert "Recording 1" in info and "Column 1" in info and "Column 2" in info and "STN" in info["Recording 1"] and "file: s.cfg" in info["Recording 1"]
        flat = " ".join(str(v) for v in info.values())
        assert "export.xlsx" not in flat and "temporary" not in flat and "/" not in info["Recording 1"]

    def test_hostile_text_is_an_explicit_string_cell_never_a_formula(self, client):
        add(client, "X", [BASE + i * MS for i in range(2)], analog={"Y": np.arange(2.0)})
        hostile = "=HYPERLINK(\"http://example.invalid\",\"x\")"
        job = run_export(client, independent("X", [dict(c, display_name=hostile, recording_label="@evil") for c in cols(("X", "analog", "Y"))], format="xlsx"))
        sheet = read_xlsx(download(client, job))["Table"]
        header = sheet.cell(1, 2)
        assert header.data_type == "s" and header.value.startswith("=HYPERLINK(") and header.value.endswith("— @evil")
        assert all(c.data_type != "f" for row in sheet.iter_rows() for c in row)

    def test_a_finite_value_excel_cannot_store_is_refused_and_csv_keeps_it(self, client):
        add(client, "BIG", [BASE + i * MS for i in range(3)], analog={"V": np.array([1.0, 1.7976931348623157e308, 3.0])})
        failed = run_export(client, independent("BIG", cols(("BIG", "analog", "V")), format="xlsx"))
        assert failed["status"] == "failed" and failed["error_code"] == "table_export_value_unrepresentable" and failed["download_path"] is None
        ok = run_export(client, independent("BIG", cols(("BIG", "analog", "V")), format="csv"))
        assert read_csv(download(client, ok))[2][1] == "1.7976931348623157e+308"

    def test_the_worksheet_row_and_column_limits_are_refused_with_the_actual_counts(self, client, single, monkeypatch):
        monkeypatch.setattr(svc, "XLSX_MAX_ROWS", 6)
        response = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA")), format="xlsx"), headers=H)
        detail = response.json()["detail"]
        assert response.status_code == 422 and detail["code"] == "table_export_format_limit"
        assert detail["details"] == {"rows": 8, "columns": 1, "max_rows": 5, "max_columns": 16_383} and "CSV" in detail["message"]
        assert client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA")), format="csv"), headers=H).status_code == 202
        monkeypatch.setattr(svc, "XLSX_MAX_ROWS", 1_048_576)
        monkeypatch.setattr(svc, "XLSX_MAX_COLUMNS", 2)
        wide = client.post(BASE_URL + "/validate", json=independent("S1", cols(("S1", "analog", "IA"), ("S1", "analog", "IB")), format="xlsx"), headers=H)
        assert wide.status_code == 422 and wide.json()["detail"]["details"]["max_columns"] == 1


# ======================================================================================================================================================
# Resource limits, concurrency, lifecycle, tickets
# ======================================================================================================================================================


class TestLimitsAndConcurrency:
    def test_the_cell_cap_refuses_before_anything_is_generated(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, csv_max_cells=20, xlsx_max_cells=10))) as client:
            add(client, "S1", [BASE + i * MS for i in range(8)], analog={"A": np.arange(8.0), "B": np.arange(8.0)})
            small = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "A"))), headers=H)
            assert small.status_code == 202                                                       # 8 rows x 2 columns (with the timestamp) = 16 <= 20
            wait_for(client, small.json()["id"])
            too_many = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "A"), ("S1", "analog", "B"))), headers=H)
            assert too_many.status_code == 422
            detail = too_many.json()["detail"]
            assert detail["code"] == "table_export_resource_limit" and detail["details"] == {"rows": 8, "columns": 2, "cells": 24, "max_cells": 20}
            assert "Excel" not in detail["message"] and "20" in detail["message"]
            xlsx = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "A")), format="xlsx"), headers=H)
            assert xlsx.status_code == 422 and xlsx.json()["detail"]["details"]["max_cells"] == 10
            assert "export as CSV" in xlsx.json()["detail"]["message"]

    def test_the_configured_limits_never_exceed_the_approved_ceilings(self):
        with pytest.raises(Exception):
            TableExportLimits(csv_max_cells=50_000_001)
        with pytest.raises(Exception):
            TableExportLimits(xlsx_max_cells=10_000_001)
        defaults = TableExportLimits()
        assert 0 < defaults.xlsx_max_cells <= 4_000_000 and 0 < defaults.csv_max_cells <= 20_000_000

    def test_a_second_export_is_refused_busy_while_one_is_generating_and_other_requests_stay_responsive(self, client, single, runtime):
        gate, started = threading.Event(), threading.Event()
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 2

        def hold(_job, index):
            if index == 1:
                started.set()
                gate.wait(10)

        runtime.chunk_hook = hold
        try:
            first = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA"))), headers=H)
            assert first.status_code == 202 and started.wait(10)
            second = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IB"))), headers=H)
            assert second.status_code == 503 and second.json()["detail"]["code"] == "table_export_busy" and int(second.headers["retry-after"]) > 0
            # ordinary Table retrieval is not blocked by the generation
            window = client.post(f"/api/v1/workspaces/{WS}/sources/S1/table-window", json={"channels": [{"kind": "analog", "name": "IA"}], "offset": 0, "limit": 5})
            assert window.status_code == 200 and window.json()["returned_row_count"] == 5
            running = client.get(f"{BASE_URL}/{first.json()['id']}", headers=H).json()
            assert running["status"] == "generating" and 0 <= running["rows_written"] < running["rows_total"]
        finally:
            gate.set()
            svc.TABLE_WINDOW_MAX_LIMIT = original
        assert wait_for(client, first.json()["id"])["status"] == "ready"
        assert client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IB"))), headers=H).status_code == 202       # the slot is free again

    def test_completed_files_waiting_for_download_are_bounded(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, max_completed_files=2))) as client:
            add(client, "S1", [BASE + i * MS for i in range(4)])
            for _ in range(2):
                assert run_export(client, independent("S1", cols(("S1", "analog", "VA"))))["status"] == "ready"
            refused = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "VA"))), headers=H)
            assert refused.status_code == 503 and refused.json()["detail"]["code"] == "table_export_busy" and "retry-after" in refused.headers

    def test_the_storage_budget_refuses_an_export_that_cannot_fit(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, storage_budget_mb=1))) as client:
            n = 100_000
            add(client, "BIGT", [BASE + i * 1000 for i in range(n)], analog={f"C{j}": np.zeros(n) for j in range(3)})
            refused = client.post(BASE_URL, json=independent("BIGT", cols(*[("BIGT", "analog", f"C{j}") for j in range(3)])), headers=H)
            assert refused.status_code == 422 and refused.json()["detail"]["code"] == "table_export_resource_limit" and "MiB" in refused.json()["detail"]["message"]


class TestLifecycle:
    def test_cancelling_a_generating_export_stops_it_and_publishes_nothing(self, client, single, runtime):
        gate, started = threading.Event(), threading.Event()
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 2

        def hold(_job, index):
            if index == 1:
                started.set()
                gate.wait(10)

        runtime.chunk_hook = hold
        try:
            first = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA"))), headers=H).json()
            assert started.wait(10)
            assert client.delete(f"{BASE_URL}/{first['id']}", headers=H).status_code == 200
        finally:
            gate.set()
            svc.TABLE_WINDOW_MAX_LIMIT = original
        job = wait_for(client, first["id"])
        assert job["status"] == "cancelled" and job["download_path"] is None
        assert list(runtime.root.iterdir()) == [] and runtime.stats()["active"] == 0

    def test_removing_a_participating_source_aborts_the_export_and_removes_a_completed_one(self, client, single, runtime):
        gate, started = threading.Event(), threading.Event()
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 2

        def hold(_job, index):
            if index == 1:
                started.set()
                gate.wait(10)

        runtime.chunk_hook = hold
        try:
            first = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA"))), headers=H).json()
            assert started.wait(10)
            assert client.delete(f"/api/v1/workspaces/{WS}/sources/S1").status_code == 204
        finally:
            gate.set()
            svc.TABLE_WINDOW_MAX_LIMIT = original
        job = wait_for(client, first["id"])
        assert job["status"] == "invalidated" and job["error_code"] == "table_export_invalidated"
        assert list(runtime.root.iterdir()) == []
        runtime.chunk_hook = None
        add(client, "S2", [BASE + i * MS for i in range(4)])
        done = run_export(client, independent("S2", cols(("S2", "analog", "VA"))))
        assert done["status"] == "ready" and done["download_path"]
        assert client.delete(f"/api/v1/workspaces/{WS}/sources/S2").status_code == 204
        assert client.get(done["download_path"]).status_code == 404 or client.get(done["download_path"]).status_code == 410
        assert wait_for(client, done["id"], until=("invalidated",))["status"] == "invalidated" and list(runtime.root.iterdir()) == []

    def test_a_workspace_reset_removes_every_export_of_that_workspace_only(self, client, single, runtime):
        add(client, "S2", [BASE + i * MS for i in range(4)], workspace="ws-other")
        ours = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        other_body = independent("S2", cols(("S2", "analog", "VA")))
        other = client.post(f"/api/v1/workspaces/ws-other/table-exports", json=other_body, headers=H)
        assert other.status_code == 202
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline and client.get(f"/api/v1/workspaces/ws-other/table-exports/{other.json()['id']}", headers=H).json()["status"] == "generating":
            time.sleep(0.01)
        assert client.delete(f"/api/v1/workspaces/{WS}").status_code in (200, 204)
        assert client.get(ours["download_path"]).status_code in (404, 410)
        assert runtime.get(other.json()["id"], "ws-other", SESSION).status == "ready"
        names = [p.name for p in runtime.root.iterdir()]
        assert len(names) == 1

    def test_a_time_reference_change_of_another_page_session_does_not_abort_this_export(self, client, single, runtime):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        assert job["status"] == "ready"
        assert runtime.invalidate_source(WS, "S1", page_session="a-different-page") == 0
        assert runtime.get(job["id"], WS, SESSION).status == "ready"
        assert runtime.invalidate_source(WS, "S1", page_session=SESSION) == 1

    def test_a_revision_change_between_chunks_aborts_an_independent_export(self, client, runtime):
        add(client, "U1", [BASE + i * MS for i in range(8)], basis=TimeBasis.UNKNOWN, naive_start=True)
        assert client.put(f"/api/v1/workspaces/{WS}/sources/U1/time-reference", json={"offset_minutes": 0}, headers=H).status_code == 200
        original = svc.TABLE_WINDOW_MAX_LIMIT
        svc.TABLE_WINDOW_MAX_LIMIT = 2

        def reinterpret(_job, index):
            if index == 2:
                client.app.state.workspace_registry.set_time_reference_interpretation(
                    WS, "U1", TimeReferenceInterpretation(offset_minutes=30, assigned_at=datetime.now(timezone.utc)))

        runtime.chunk_hook = reinterpret
        try:
            job = run_export(client, independent("U1", cols(("U1", "analog", "VA"))))
        finally:
            svc.TABLE_WINDOW_MAX_LIMIT = original
        assert job["status"] == "invalidated" and job["download_path"] is None and list(runtime.root.iterdir()) == []

    def test_a_stale_revision_at_admission_is_refused(self, client, single):
        response = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA")), expected_time_reference_revision=99), headers=H)
        assert response.status_code == 409 and response.json()["detail"]["code"] == "table_time_reference_changed"

    def test_stale_files_of_a_dead_process_are_removed_at_start_up(self, tmp_path):
        stale = tmp_path / "temporary" / "table-exports" / "deadbeef"
        stale.mkdir(parents=True)
        (stale / "export.part").write_bytes(b"x" * 100)
        with TestClient(create_app(make_settings(tmp_path))) as client:
            assert not stale.exists() and client.app.state.table_export.root.is_dir()
        assert not (tmp_path / "temporary" / "table-exports").exists() or list((tmp_path / "temporary" / "table-exports").iterdir()) == []

    def test_status_and_cancel_answer_only_for_the_page_session_and_workspace_that_started_the_export(self, client, single):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        assert client.get(f"{BASE_URL}/{job['id']}", headers={"X-Powerwave-Session": "other"}).status_code == 404
        assert client.delete(f"{BASE_URL}/{job['id']}", headers={"X-Powerwave-Session": "other"}).status_code == 404
        assert client.get(f"/api/v1/workspaces/ws-other/table-exports/{job['id']}", headers=H).status_code == 404
        assert client.get(f"{BASE_URL}/does-not-exist", headers=H).status_code == 404
        assert client.get(job["download_path"]).status_code == 200                                    # the file is still there

    def test_abandoning_a_completed_export_removes_its_file_and_ticket(self, client, single, runtime):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        cancelled = client.delete(f"{BASE_URL}/{job['id']}", headers=H).json()
        assert cancelled["status"] == "cancelled" and list(runtime.root.iterdir()) == []
        assert client.get(job["download_path"]).status_code == 404


class TestTickets:
    def test_an_invalid_ticket_or_another_workspace_gets_nothing(self, client, single):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        ticket = job["download_path"].rsplit("/", 1)[1]
        assert len(ticket) >= 40
        assert client.get(f"{BASE_URL}/downloads/not-a-ticket").status_code == 404
        assert client.get(f"/api/v1/workspaces/ws-other/table-exports/downloads/{ticket}").status_code == 404
        assert client.get(f"{BASE_URL}/downloads/{ticket}").status_code == 200

    def test_a_ticket_expires_and_its_file_is_removed(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, ticket_ttl_s=60))) as client:
            runtime = client.app.state.table_export
            now = [1000.0]
            runtime._clock = lambda: now[0]
            add(client, "S1", [BASE + i * MS for i in range(4)])
            job = run_export(client, independent("S1", cols(("S1", "analog", "VA"))))
            assert job["ticket_expires_in_s"] == 60
            now[0] += 59
            assert client.get(f"{BASE_URL}/{job['id']}", headers=H).json()["status"] == "ready"
            now[0] += 2
            assert client.get(job["download_path"]).status_code == 404
            expired = client.get(f"{BASE_URL}/{job['id']}", headers=H).json()
            assert expired["status"] == "expired" and expired["download_path"] is None and list(runtime.root.iterdir()) == []
            now[0] += 10_000
            assert client.get(f"{BASE_URL}/{job['id']}", headers=H).status_code == 404                  # the record itself is dropped later

    def test_an_interrupted_or_a_completed_transfer_leaves_the_file_for_the_bounded_retries_and_the_dismissal(self, client, single, runtime):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        ticket = job["download_path"].rsplit("/", 1)[1]
        first = runtime.open_download(ticket, WS)
        first.release(False)                                                                    # the client went away before the end
        second = runtime.open_download(ticket, WS)
        second.release(True)                                                                     # sent to its end: the server cannot know the browser saved it, so the file stays
        assert runtime.get(job["id"], WS, SESSION).status == "ready" and second.path.is_file()
        assert client.get(job["download_path"]).status_code == 200                               # the Download button still works (third and last redemption)
        with pytest.raises(svc.TableExportGoneError):
            runtime.open_download(ticket, WS)                                                    # the bounded redemption count is exhausted
        assert client.delete(f"{BASE_URL}/{job['id']}", headers=H).json()["status"] == "cancelled" and list(runtime.root.iterdir()) == []   # Dismiss frees the file

    def test_the_redemption_count_is_bounded(self, client, single, runtime):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        ticket = job["download_path"].rsplit("/", 1)[1]
        limit = runtime.limits.max_redemptions
        for _ in range(limit):
            runtime.open_download(ticket, WS).release(False)
        with pytest.raises(svc.TableExportGoneError):
            runtime.open_download(ticket, WS)

    def test_a_file_in_use_by_a_download_is_not_removed_when_its_ticket_expires(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, ticket_ttl_s=60))) as client:
            runtime = client.app.state.table_export
            now = [0.0]
            runtime._clock = lambda: now[0]
            add(client, "S1", [BASE + i * MS for i in range(4)])
            job = run_export(client, independent("S1", cols(("S1", "analog", "VA"))))
            handle = runtime.open_download(job["download_path"].rsplit("/", 1)[1], WS)
            now[0] += 100                                                                        # the ticket (60 s) has expired, the transfer is alive
            handle.touch()
            now[0] += 100
            runtime.purge()
            assert handle.path.is_file()
            handle.release(False)
            runtime.purge()
            assert not handle.path.exists()

    def test_a_hold_that_stops_sending_is_a_dead_connection_and_no_longer_protects_the_file(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, ticket_ttl_s=60))) as client:
            runtime = client.app.state.table_export
            now = [0.0]
            runtime._clock = lambda: now[0]
            add(client, "S1", [BASE + i * MS for i in range(4)])
            job = run_export(client, independent("S1", cols(("S1", "analog", "VA"))))
            handle = runtime.open_download(job["download_path"].rsplit("/", 1)[1], WS)
            now[0] += svc.TRANSFER_STALL_S + 61                                                   # nothing was sent for longer than the stall limit
            runtime.purge()
            assert not handle.path.exists() and runtime.stats()["jobs"] >= 1 and runtime.stats()["completed_files"] == 0

    def test_the_download_headers_are_attachment_no_store_no_referrer(self, client, single):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA")), format="xlsx"))
        response = client.get(job["download_path"])
        assert response.headers["content-disposition"].startswith("attachment; filename=\"") and response.headers["x-content-type-options"] == "nosniff"
        assert "no-store" in response.headers["cache-control"] and response.headers["referrer-policy"] == "no-referrer"
        assert int(response.headers["content-length"]) == len(response.content) == job["size"]


class TestOverARealSocket:
    """The download over a real HTTP connection (uvicorn and httpx, not the in-process TestClient): what a browser that stops reading actually does."""

    @pytest.fixture
    def live(self, tmp_path):
        import socket

        import httpx
        import uvicorn

        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        app = create_app(make_settings(tmp_path))
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        deadline = time.monotonic() + 20
        while not server.started and time.monotonic() < deadline:
            time.sleep(0.02)
        assert server.started
        n = 60_000
        app.state.workspace_registry.add(make_active("BIG", [BASE + i * 1000 for i in range(n)], workspace_id=WS, analog={f"C{j}": np.random.default_rng(j).normal(0, 1, n) for j in range(8)}))
        client = httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=60.0, headers=H)
        try:
            yield app, client
        finally:
            client.close()
            server.should_exit = True
            thread.join(timeout=10)

    def test_a_connection_closed_after_the_first_chunk_leaves_the_export_ready_and_a_second_download_complete(self, live):
        app, client = live
        runtime = app.state.table_export
        body = independent("BIG", cols(*[("BIG", "analog", f"C{j}") for j in range(8)]))
        job = client.post(f"/api/v1/workspaces/{WS}/table-exports", json=body).json()
        while True:
            status = client.get(f"/api/v1/workspaces/{WS}/table-exports/{job['id']}").json()
            if status["status"] != "generating":
                break
            time.sleep(0.05)
        assert status["status"] == "ready" and status["size"] > 5 * 1024 * 1024
        with client.stream("GET", status["download_path"]) as response:
            assert response.status_code == 200
            first = next(response.iter_bytes(64 * 1024))
            assert first.startswith(b"\xef\xbb\xbf")
        record = runtime.get(job["id"], WS, SESSION)
        assert record.status == "ready" and record.redemptions == 1 and record.file.is_file()    # the interrupted transfer consumed nothing
        again = client.get(status["download_path"])
        assert again.status_code == 200 and len(again.content) == status["size"]                  # the retry delivers the complete file
        assert int(again.headers["content-length"]) == status["size"] and again.content.count(b"\r\n") == 60_001
        assert runtime.get(job["id"], WS, SESSION).status == "ready"                               # a completed transfer does not consume it either
        # The framework may keep the interrupted response's generator suspended for a while (see the router): whatever hold it left is dropped once the
        # transfer has been silent for longer than the stall limit, and the file is still there until its ticket expires.
        real = time.monotonic
        runtime._clock = lambda: real() + svc.TRANSFER_STALL_S + 10
        runtime.purge()
        assert runtime.get(job["id"], WS, SESSION).active_downloads == 0 and runtime.get(job["id"], WS, SESSION).status == "ready"
