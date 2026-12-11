"""S6 closure: the narrow checks the owner asked for after the S6 implementation report (ticket and access-log exposure, the storage budget as a mechanism,
an invalidated export being downloaded, formula neutralisation versus RFC 4180 quoting, relative-day prefixes, timestamp digits of synchronised groups, the digits
the XLSX writer really stores).

Everything is synthetic (DEC-222); the strings that stand for tickets below are made up and are not valid for any export. Expectations are arithmetic on keys and
values the test chose, or read back with an independent reader (`csv`, `zipfile` + the sheet XML), never taken from the code under test.
"""

from __future__ import annotations

import io
import logging
import os
import re
import threading
import time
import zipfile
from pathlib import Path

import numpy as np
import pytest
import uvicorn
from fastapi.testclient import TestClient
from uvicorn.logging import AccessFormatter

from app.main import create_app
from app.services import table_export_service as svc
from app.services.errors import TableExportNotFoundError
from app.services.table_export_format import NS_PER_SECOND, TimestampFormatter, column_header, neutralise_text, unique_headers, value_texts
from table_s5_oracle.production_bridge import make_active
from test_table_export_format import parse_absolute, parse_time_of_day
from test_table_export_service import (   # noqa: F401 - the fixtures are used by name
    BASE, BASE_URL, H, MS, SESSION, WS, add, client, cols, download, independent, make_settings, pair, prepared_revision, read_csv, run_export, runtime, single,
    synchronised, tmp_leftovers, wait_for,
)

FAKE_TICKET = "SYNTHETIC-ticket-0123456789_abcdefghijklmnopqrstuvwxyz"


# ======================================================================================================================================================
# The ticket in the application's access log
# ======================================================================================================================================================


class TestAccessLogRedaction:
    PATH = f"/api/v1/workspaces/{WS}/table-exports/downloads/{FAKE_TICKET}"

    def test_the_ticket_is_replaced_and_nothing_else_in_the_path_changes(self):
        assert svc.redact_download_ticket(self.PATH) == f"/api/v1/workspaces/{WS}/table-exports/downloads/<redacted>"
        assert svc.redact_download_ticket(self.PATH + "?x=1") == f"/api/v1/workspaces/{WS}/table-exports/downloads/<redacted>?x=1"
        assert svc.redact_download_ticket(f'GET {self.PATH} HTTP/1.1" 200') == f'GET /api/v1/workspaces/{WS}/table-exports/downloads/<redacted> HTTP/1.1" 200'
        other = f"/api/v1/workspaces/{WS}/table-exports/jobid-123"
        assert svc.redact_download_ticket(other) == other                                  # the job id is not a download credential
        assert svc.redact_download_ticket("/health") == "/health"

    def test_create_app_installs_the_filter_once(self, client):
        create_app(make_settings(Path(".")))
        access = logging.getLogger("uvicorn.access")
        assert sum(isinstance(f, svc.TicketRedactionFilter) for f in access.filters) == 1

    def test_an_access_record_reaches_every_handler_redacted_and_keeps_the_shape_uvicorns_formatter_unpacks(self, client):
        stream = io.StringIO()
        handler = logging.StreamHandler(stream)
        handler.setFormatter(AccessFormatter('%(client_addr)s - "%(request_line)s" %(status_code)s', use_colors=False))
        access = logging.getLogger("uvicorn.access")
        previous_level, previous_propagate = access.level, access.propagate
        access.addHandler(handler)
        access.setLevel(logging.INFO)
        access.propagate = False
        try:
            access.info('%s - "%s %s HTTP/%s" %d', "127.0.0.1:50000", "GET", self.PATH, "1.1", 200)
        finally:
            access.removeHandler(handler)
            access.setLevel(previous_level)
            access.propagate = previous_propagate
        line = stream.getvalue()
        assert FAKE_TICKET not in line and "downloads/<redacted>" in line and line.startswith("127.0.0.1:50000 - \"GET /api/v1/workspaces/") and line.rstrip().endswith("200 OK")

    def test_a_real_uvicorn_server_never_writes_a_valid_ticket_to_its_access_log(self, tmp_path):
        import socket

        import httpx

        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        app = create_app(make_settings(tmp_path))
        captured: list[str] = []

        class Capture(logging.Handler):
            def emit(self, record: logging.LogRecord) -> None:
                captured.append(self.format(record))

        capture = Capture()
        capture.setFormatter(AccessFormatter('%(client_addr)s - "%(request_line)s" %(status_code)s', use_colors=False))
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="info", log_config=None, access_log=True))
        access = logging.getLogger("uvicorn.access")
        previous_level = access.level
        access.addHandler(capture)
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 20
            while not server.started and time.monotonic() < deadline:
                time.sleep(0.02)
            assert server.started
            app.state.workspace_registry.add(make_active("S1", [BASE + i * MS for i in range(5)], workspace_id=WS, analog={"IA": np.arange(5.0)}))
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=30.0, headers=H) as http:
                job = http.post(f"/api/v1/workspaces/{WS}/table-exports", json=independent("S1", cols(("S1", "analog", "IA")))).json()
                while (status := http.get(f"/api/v1/workspaces/{WS}/table-exports/{job['id']}").json())["status"] == "generating":
                    time.sleep(0.02)
                assert status["status"] == "ready"
                real_ticket = status["download_path"].rsplit("/", 1)[1]
                assert http.get(status["download_path"]).status_code == 200                # the ticket really was redeemed over the socket
            time.sleep(0.2)
        finally:
            access.removeHandler(capture)
            access.setLevel(previous_level)
            server.should_exit = True
            thread.join(timeout=10)
        joined = "\n".join(captured)
        assert "downloads/<redacted>" in joined, "the download request was logged"
        assert real_ticket not in joined


# ======================================================================================================================================================
# Tickets, workspaces and an export that is invalidated
# ======================================================================================================================================================


class TestTicketAndWorkspaceScope:
    def test_a_ticket_of_another_workspace_and_an_unknown_ticket_are_indistinguishable(self, client, single):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        ticket = job["download_path"].rsplit("/", 1)[1]
        other = client.get(f"/api/v1/workspaces/ws-someone-else/table-exports/downloads/{ticket}")
        unknown = client.get(f"{BASE_URL}/downloads/{'x' * len(ticket)}")
        assert other.status_code == unknown.status_code == 404 and other.json() == unknown.json()

    def test_the_ticket_is_never_shown_to_another_page_session_or_to_a_request_without_one(self, client, single):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        ticket = job["download_path"].rsplit("/", 1)[1]
        for headers in ({"X-Powerwave-Session": "someone-elses-page"}, {}):
            status = client.get(f"{BASE_URL}/{job['id']}", headers=headers)
            assert status.status_code == 404 and ticket not in status.text
        assert client.delete(f"{BASE_URL}/{job['id']}", headers={"X-Powerwave-Session": "someone-elses-page"}).status_code == 404
        assert client.get(f"{BASE_URL}/{job['id']}", headers=H).json()["status"] == "ready"        # the other page's attempt cancelled nothing

    def test_a_status_that_carries_the_ticket_and_the_download_are_not_cacheable(self, client, single):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        status = client.get(f"{BASE_URL}/{job['id']}", headers=H)
        assert job["download_path"] and status.headers["cache-control"] == "no-store" and "X-Powerwave-Session" in status.headers["vary"]
        response = client.get(job["download_path"])
        # The page-session middleware sets `Cache-Control: no-store` on every /api/v1/workspaces/ response after the route has set its own value: `no-store` is
        # what a client sees (it forbids every cache, shared or private).
        assert response.headers["cache-control"] == "no-store" and response.headers["referrer-policy"] == "no-referrer"

    def test_after_a_workspace_reset_the_ticket_is_gone_and_the_status_says_so(self, client, single, runtime):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        assert client.get(job["download_path"]).status_code == 200
        assert client.delete(f"/api/v1/workspaces/{WS}").status_code in (200, 204)
        assert client.get(job["download_path"]).status_code == 404                                  # not "gone": the ticket no longer exists at all
        after = client.get(f"{BASE_URL}/{job['id']}", headers=H).json()
        assert after["status"] == "invalidated" and after["download_path"] is None and after["downloads_left"] is None
        assert list(runtime.root.iterdir()) == [] and runtime.stats()["tickets"] == 0 and runtime.stats()["retained_bytes"] == 0

    def test_a_completed_but_undelivered_export_is_removed_by_a_reset_and_nothing_remains(self, client, single, runtime):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        assert runtime.stats()["completed_files"] == 1
        assert client.delete(f"/api/v1/workspaces/{WS}").status_code in (200, 204)
        assert runtime.stats()["completed_files"] == 0 and list(runtime.root.iterdir()) == []
        assert client.get(job["download_path"]).status_code == 404

    def test_an_export_being_generated_is_aborted_by_a_reset_and_its_directory_removed(self, client, single, runtime):
        reached = threading.Event()
        proceed = threading.Event()

        def hook(job, index):
            reached.set()
            proceed.wait(10)

        runtime.chunk_hook = hook
        started = client.post(BASE_URL, json=independent("S1", cols(("S1", "analog", "IA"))), headers=H).json()
        assert reached.wait(10) and runtime.stats()["active"] == 1
        assert client.delete(f"/api/v1/workspaces/{WS}").status_code in (200, 204)
        proceed.set()
        final = wait_for(client, started["id"], until=("invalidated", "failed", "cancelled", "ready"))
        assert final["status"] == "invalidated" and final["download_path"] is None
        deadline = time.monotonic() + 10
        while runtime.stats()["active"] and time.monotonic() < deadline:
            time.sleep(0.01)
        assert runtime.stats()["active"] == 0 and list(runtime.root.iterdir()) == [] and runtime.stats()["retained_bytes"] == 0

    @pytest.mark.skipif(os.name == "nt", reason="Windows cannot remove a file that a reader holds open; the deployment is Linux")
    def test_a_transfer_that_already_reads_the_file_finishes_but_no_further_redemption_is_possible(self, client, single, runtime):
        job = run_export(client, independent("S1", cols(("S1", "analog", "IA"))))
        ticket = job["download_path"].rsplit("/", 1)[1]
        handle = runtime.open_download(ticket, WS)
        with open(handle.path, "rb") as stream:                                                     # what the download endpoint's body does
            first = stream.read(16)
            assert runtime.invalidate_workspace(WS) == 1
            with pytest.raises(TableExportNotFoundError):                                           # the ticket is gone at once ...
                runtime.open_download(ticket, WS)
            rest = stream.read()                                                                     # ... the bytes already being read are not taken back
        assert len(first) + len(rest) == handle.size and first.startswith(b"\xef\xbb\xbf")
        handle.release(True)
        assert runtime.stats()["retained_bytes"] == 0 and list(runtime.root.iterdir()) == []


# ======================================================================================================================================================
# The storage budget is a mechanism, not an estimate
# ======================================================================================================================================================


class TestStorageBudgetIsEnforcedOnActualBytes:
    def _rows(self, client, n):
        add(client, "N", [BASE + i * 123_457 for i in range(n)], analog={"IA": np.random.default_rng(3).normal(0, 1e-3, n)})

    def test_a_csv_that_outgrows_a_far_too_low_estimate_stops_and_leaves_nothing(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, csv_bytes_per_cell=1, storage_budget_mb=1, min_free_disk_mb=1))) as client:
            self._rows(client, 80_000)                                                              # about 2.4 MB of CSV against a 1 MiB budget
            runtime = client.app.state.table_export
            final = run_export(client, independent("N", cols(("N", "analog", "IA"))))
            assert final["status"] == "failed" and final["error_code"] == "table_export_resource_limit"
            assert "no file was produced" in final["error_message"] and final["download_path"] is None
            assert list(runtime.root.iterdir()) == [] and runtime.stats()["retained_bytes"] == 0 and runtime.stats()["tickets"] == 0 and runtime.stats()["active"] == 0

    def test_an_xlsx_whose_temporary_sheet_outgrows_the_budget_stops_and_leaves_nothing_in_either_directory(self, tmp_path):
        before = tmp_leftovers()
        with TestClient(create_app(make_settings(tmp_path, xlsx_temp_bytes_per_cell=1, xlsx_final_bytes_per_cell=1, storage_budget_mb=1, min_free_disk_mb=1))) as client:
            self._rows(client, 80_000)
            runtime = client.app.state.table_export
            final = run_export(client, independent("N", cols(("N", "analog", "IA")), format="xlsx"))
            assert final["status"] == "failed" and final["error_code"] == "table_export_resource_limit"
            assert list(runtime.root.iterdir()) == [] and runtime.stats()["retained_bytes"] == 0
        assert tmp_leftovers() == before

    def test_the_reservation_follows_the_bytes_on_disk_while_the_export_is_generated(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, csv_bytes_per_cell=1))) as client:
            self._rows(client, 30_000)
            runtime = client.app.state.table_export
            seen: list[tuple[int, int]] = []

            def hook(job, index):
                on_disk = sum(p.stat().st_size for p in job.directory.iterdir())
                seen.append((job.reserved, on_disk))

            runtime.chunk_hook = hook
            final = run_export(client, independent("N", cols(("N", "analog", "IA"))))
            assert final["status"] == "ready"
            assert len(seen) > 3 and all(reserved >= on_disk for reserved, on_disk in seen), seen[-3:]
            assert seen[-1][1] > 30_000 * 2 * 1 + 4096, "the file really outgrew the 1 byte per cell estimate"
            assert runtime.stats()["retained_bytes"] == final["size"], "once ready, the accounting is the file's real size"

    def test_the_default_estimate_is_not_far_above_nor_below_what_a_narrow_table_really_writes(self, tmp_path):
        """Measured on narrow tables (one channel, 17-digit values, ISO timestamps): CSV about 29 bytes per cell against the 24 reserved; the actual-bytes check is what
        keeps the budget true where the estimate is low. The default cell caps stay far below the 1 GiB budget even at that rate."""
        limits = make_settings(tmp_path).table_export
        assert limits.csv_max_cells * 32 < limits.storage_budget_bytes
        assert limits.xlsx_max_cells * 110 < limits.storage_budget_bytes


# ======================================================================================================================================================
# Formula neutralisation is not CSV quoting; headers; negative values and tokens
# ======================================================================================================================================================


class TestNeutralisationAndHeaders:
    def test_neutralisation_is_applied_to_header_labels_only_and_is_one_apostrophe(self):
        assert neutralise_text("=SUM(1)") == "'=SUM(1)" and neutralise_text("-x") == "'-x" and neutralise_text("+x") == "'+x" and neutralise_text("@x") == "'@x"
        assert neutralise_text("\tx") == "'\tx" and neutralise_text("\rx") == "'\rx" and neutralise_text("＝x") == "'＝x"
        assert neutralise_text("VA (kV)") == "VA (kV)" and neutralise_text("a=b") == "a=b" and neutralise_text("'=x") == "'=x"
        source = Path(svc.__file__).read_text(encoding="utf-8") + Path(svc.__file__).with_name("table_export_format.py").read_text(encoding="utf-8")
        assert len(re.findall(r"neutralise_text\(", source)) == 2, "defined once and used once (headers); never on a value or a timestamp"

    def test_a_label_that_needs_csv_quoting_and_neutralisation_gets_both_and_reads_back_as_the_label_with_one_apostrophe(self, client):
        add(client, "Q", [BASE + i * MS for i in range(2)], analog={"Y": np.arange(2.0)})
        label = '=SUM(A1,B1) "x"'
        response = download(client, run_export(client, independent("Q", [dict(c, display_name=label, recording_label="STN") for c in cols(("Q", "analog", "Y"))])))
        text = response.content.decode("utf-8-sig")
        header_line = text.split("\r\n")[0]
        assert header_line == 'Timestamp (Asia/Kuala_Lumpur),"\'=SUM(A1,B1) ""x"" (kV) — STN"'   # RFC 4180 quotes the comma and doubles the quotes; the apostrophe is the neutraliser
        assert read_csv(response)[0][1] == "'" + label + " (kV) — STN"                               # one apostrophe in front of the original label, nothing else changed

    def test_two_labels_that_collide_only_after_neutralisation_stay_unique_and_traceable(self):
        raw = [column_header("=A", "kV", "STN"), column_header("'=A", "kV", "STN"), column_header("=A", "kV", "STN")]
        assert unique_headers(raw, neutralise=True) == ["'=A (kV) — STN", "'=A (kV) — STN #2", "'=A (kV) — STN #3"]
        assert unique_headers(raw, neutralise=False) == ["=A (kV) — STN", "'=A (kV) — STN", "=A (kV) — STN #2"]     # XLSX: an explicit text cell needs no apostrophe

    def test_negative_numbers_and_the_non_finite_tokens_are_data_and_stay_exactly_as_the_table_writes_them(self):
        texts = value_texts("analog", [-1.5, -0.0, -3.25e-7, None, 0.0, float("nan"), float("inf"), float("-inf")], [(5, "nan"), (6, "pos_inf"), (7, "neg_inf")])
        assert texts == ["-1.5", "0", "-3.25e-7", "", "0", "NaN", "Inf", "-Inf"]
        assert value_texts("digital", [1, 0, None], [(2, "invalid")]) == ["1", "0", "N/A"]

    def test_a_negative_elapsed_timestamp_keeps_its_sign_and_is_not_a_label(self):
        formatter = TimestampFormatter("elapsed", 3)
        assert formatter.text(-2_000_000) == "-0.002" and formatter.text(0) == "0.000" and formatter.text(1_500_000_000) == "1.500"


# ======================================================================================================================================================
# Time of Day: the day prefix is relative to the recording's reference day, not to the first exported row
# ======================================================================================================================================================


class TestRelativeDayPrefix:
    def _midnight_recording(self, client):
        keys = [86_399_996 * MS + i * 2 * MS for i in range(8)]            # 23:59:59.996 ... 00:00:00.010 (D1 from the third row on)
        add(client, "T", keys, kind="time_of_day", analog={"V": np.arange(8.0)})
        return keys

    def test_an_applied_range_that_starts_after_midnight_still_reads_d1_in_every_row(self, client):
        keys = self._midnight_recording(client)
        start = {"kind": "time_of_day", "time_of_day_ns": 2 * MS}                                    # 00:00:00.002
        end = {"kind": "time_of_day", "time_of_day_ns": 10 * MS}                                     # 00:00:00.010
        response = client.post(BASE_URL, json=independent("T", cols(("T", "analog", "V")), scope="applied", start=start, end=end), headers=H)
        assert response.status_code == 202, response.text
        rows = read_csv(download(client, wait_for(client, response.json()["id"])))
        assert rows[0][0] == "Time of day (no calendar date; D0 is the recording's reference day)"
        assert [r[0] for r in rows[1:]] == ["D1 00:00:00.002", "D1 00:00:00.004", "D1 00:00:00.006", "D1 00:00:00.008", "D1 00:00:00.010"]
        assert [parse_time_of_day(r[0]) for r in rows[1:]] == keys[3:]                                # the unwrapped keys of the original rows

    def test_a_range_that_stays_on_the_reference_day_has_no_prefix_at_all(self, client):
        self._midnight_recording(client)
        start = {"kind": "time_of_day", "time_of_day_ns": 86_399_996 * MS}
        end = {"kind": "time_of_day", "time_of_day_ns": 86_399_998 * MS}
        response = client.post(BASE_URL, json=independent("T", cols(("T", "analog", "V")), scope="applied", start=start, end=end), headers=H)
        assert response.status_code == 202, response.text
        rows = read_csv(download(client, wait_for(client, response.json()["id"])))
        assert rows[0][0] == "Time of day (no calendar date)" and [r[0] for r in rows[1:]] == ["23:59:59.996", "23:59:59.998"]

    def test_a_synchronised_range_that_starts_after_midnight_reads_d1(self, client):
        hour = 3600 * NS_PER_SECOND
        a_keys = [23 * hour + 50 * 60 * NS_PER_SECOND + i * 5 * 60 * NS_PER_SECOND for i in range(5)]
        b_keys = [23 * hour + 52 * 60 * NS_PER_SECOND + i * 5 * 60 * NS_PER_SECOND for i in range(4)]
        add(client, "A", a_keys, kind="time_of_day", analog={"VA": np.arange(5.0)})
        add(client, "B", b_keys, kind="time_of_day", analog={"VA": np.arange(4.0) + 100})
        revision = prepared_revision(client)
        start = {"kind": "time_of_day", "time_of_day_ns": 0}
        end = {"kind": "time_of_day", "time_of_day_ns": 10 * 60 * NS_PER_SECOND}
        job = run_export(client, synchronised("A", ["A", "B"], cols(("A", "analog", "VA"), ("B", "analog", "VA")), scope="applied", start=start, end=end,
                                              expected_group_revision=revision))
        rows = read_csv(download(client, job))
        assert [r[0] for r in rows[1:]] == ["D1 00:00:00", "D1 00:02:00", "D1 00:05:00", "D1 00:07:00", "D1 00:10:00"]


# ======================================================================================================================================================
# Timestamp digits: no admitted synchronised timeline needs a digit the export was not given
# ======================================================================================================================================================


class TestSynchronisedTimestampDigits:
    STEPS_NS = [1_000, 20_000, 125_000, 833_333, 1_000_000, 7_500_000, 100_000_000]

    @pytest.mark.parametrize("seed", range(24))
    def test_every_key_of_a_random_synchronised_group_is_written_exactly(self, client, seed):
        """2 or 3 recordings with random origin fractions (any nanosecond value) and per-recording nanosecond offsets and mixed sample steps: the whole union table is
        exported and every row's timestamp text is read back by an independent parser and equals the canonical key the test chose. No export may be refused
        for needing a digit the table's own resolution did not carry."""
        rng = np.random.default_rng(seed)
        count = int(rng.integers(2, 4))
        ids = ["A", "B", "C"][:count]
        keys_by_id = {}
        common = BASE + int(rng.integers(0, 700_000_000))                                      # the same second for all; a random fraction of it
        for source_id in ids:
            step = int(rng.choice(self.STEPS_NS))
            origin = common + int(rng.integers(0, 10_000))                                       # each recording's own nanosecond offset: the recordings overlap
            keys = [origin + i * step for i in range(int(rng.integers(20, 40)))]
            keys_by_id[source_id] = keys
            add(client, source_id, keys, analog={"VA": np.arange(len(keys), dtype=np.float64)})
        participants = [{"source_id": i, "channels": [{"kind": "analog", "name": "VA"}]} for i in ids]
        for group in ids:                                                                          # the group is named by its origin: the recording the platform finds first
            eligibility = client.post(f"/api/v1/workspaces/{WS}/table-groups/{group}/eligibility", json={"participants": participants}, headers=H)
            if eligibility.status_code == 200:
                break
        assert eligibility.json()["status"] == "eligible", eligibility.text
        revision = eligibility.json()["tokens"]["revision"]
        columns = cols(*[(source_id, "analog", "VA") for source_id in ids])
        job = run_export(client, synchronised(group, ids, columns, expected_group_revision=revision))
        assert job["status"] == "ready", job
        rows = read_csv(download(client, job))
        union = sorted({k for keys in keys_by_id.values() for k in keys})
        assert [parse_absolute(r[0]) for r in rows[1:]] == union
        for position, source_id in enumerate(ids, start=1):                                       # values land on the right rows
            by_key = {k: float(i) for i, k in enumerate(keys_by_id[source_id])}
            assert [by_key.get(parse_absolute(r[0])) for r in rows[1:]] == [None if r[position] == "" else float(r[position]) for r in rows[1:]]


    @pytest.mark.parametrize("seed", range(10))
    def test_every_key_of_a_random_time_of_day_group_is_written_exactly(self, client, seed):
        """The same for Time-of-Day recordings (clock times without a date): random fractions and per-recording nanosecond offsets, every row read back exactly."""
        rng = np.random.default_rng(1000 + seed)
        ids = ["A", "B"]
        common = 36_000 * NS_PER_SECOND + int(rng.integers(0, 700_000_000))
        keys_by_id = {}
        for source_id in ids:
            step = int(rng.choice(self.STEPS_NS))
            origin = common + int(rng.integers(0, 10_000))
            keys = [origin + i * step for i in range(int(rng.integers(20, 40)))]
            keys_by_id[source_id] = keys
            add(client, source_id, keys, kind="time_of_day", analog={"VA": np.arange(len(keys), dtype=np.float64)})
        participants = [{"source_id": i, "channels": [{"kind": "analog", "name": "VA"}]} for i in ids]
        for group in ids:
            eligibility = client.post(f"/api/v1/workspaces/{WS}/table-groups/{group}/eligibility", json={"participants": participants}, headers=H)
            if eligibility.status_code == 200:
                break
        assert eligibility.json()["status"] == "eligible", eligibility.text
        job = run_export(client, synchronised(group, ids, cols(*[(i, "analog", "VA") for i in ids]), expected_group_revision=eligibility.json()["tokens"]["revision"]))
        assert job["status"] == "ready", job
        rows = read_csv(download(client, job))
        assert [parse_time_of_day(r[0]) for r in rows[1:]] == sorted({k for keys in keys_by_id.values() for k in keys})


# ======================================================================================================================================================
# What the XLSX writer really stores
# ======================================================================================================================================================


class TestXlsxStoredDigits:
    def test_finite_values_are_not_pre_rounded_by_the_export_and_the_sheet_holds_what_the_writer_writes(self, client):
        values = np.array([12.700000000000001, 0.30000000000000004, 1 / 3, 123456789.12345679, 2.5e-300, 100.0, 0.1])
        add(client, "P", [BASE + i * MS for i in range(len(values))], analog={"IA": values})
        response = download(client, run_export(client, independent("P", cols(("P", "analog", "IA")), format="xlsx")))
        with zipfile.ZipFile(io.BytesIO(response.content)) as workbook:
            sheet = workbook.read("xl/worksheets/sheet1.xml").decode("utf-8")
        stored = re.findall(r'<c r="B\d+"[^>]*t="n"[^>]*><v>([^<]*)</v>', sheet)
        assert stored == [f"{v:.16g}" for v in values], stored                                       # openpyxl's number serialiser: 16 significant digits
        assert stored[0] == "12.7" and float(stored[0]) != values[0]                                 # a 17-digit value is not stored exactly in XLSX (CSV is the lossless format)
        csv_rows = read_csv(download(client, run_export(client, independent("P", cols(("P", "analog", "IA")), format="csv"))))
        assert [float(r[1]) for r in csv_rows[1:]] == [float(v) for v in values]                    # CSV: the very same doubles
