"""S5a-1: the synchronised-table endpoints (`/api/v1/workspaces/{ws}/table-groups/{group}/...`) through a fully wired FastAPI TestClient.

Recordings are synthetic `ActiveSource`s with EXACT canonical keys (`production_bridge.make_active`) placed straight into the workspace registry,
so every expectation is arithmetic on keys the test chose -- never read back from the code under test. Nothing here uses a private recording.
"""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from table_s5_oracle import oracle_b
from table_s5_oracle.production_bridge import make_active

WS = "ws-sync"
BASE = 1_772_791_500 * 10**9 + 123_456_000          # an arbitrary synthetic instant (2026-03-06T02:05:00.123456Z)
MS = 1_000_000


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def add(client, source_id, keys, *, workspace=WS, **kwargs):
    active = make_active(source_id, keys, workspace_id=workspace, **kwargs)
    client.app.state.workspace_registry.add(active)
    return active


def grid(start_ns, step_ns, n):
    return [BASE + start_ns + i * step_ns for i in range(n)]


def base_url(group_id, workspace=WS):
    return f"/api/v1/workspaces/{workspace}/table-groups/{group_id}"


def participants(*specs):
    """specs: (source_id, [(kind, name), ...])"""
    return [{"source_id": sid, "channels": [{"kind": k, "name": n} for k, n in channels]} for sid, channels in specs]


@pytest.fixture
def pair(client):
    """A (1 kHz, 10 rows) and B (500 Hz-ish offset: every key 1 ms late for 5 rows, then on A's grid): coincidences on rows 3..7 of A."""
    a_keys = grid(0, MS, 10)
    b_keys = [BASE + 3 * MS, BASE + 4 * MS, BASE + 6 * MS, BASE + 7 * MS + 500_000, BASE + 9 * MS, BASE + 12 * MS]
    add(client, "A", a_keys, analog={"VA": np.arange(10, dtype=np.float64) * 10.0}, digital={"D1": np.arange(10) % 2})
    add(client, "B", b_keys, analog={"VA": np.array([100.0, 200.0, np.nan, 400.0, np.inf, -np.inf])}, digital={"D1": np.ones(6, dtype=np.int64)})
    return a_keys, b_keys


class TestEligibility:
    def test_two_overlapping_recordings_form_one_eligible_group(self, client, pair):
        body = {"participants": participants(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))}
        response = client.post(base_url("A") + "/eligibility", json=body)
        assert response.status_code == 200, response.text
        out = response.json()
        assert out["status"] == "eligible" and out["refusals"] == []
        assert out["group"]["group_id"] == "A" and out["group"]["sync_table_id"] == "sync:A" and out["group"]["origin_source_id"] == "A"
        assert out["group"]["member_ids"] == ["A", "B"] and out["group"]["kind"] == "absolute" and out["group"]["calendar_dates_verified"] is True
        # union: A has 10, B has 6, they share BASE+3ms, +4ms, +6ms, +9ms -> 10 + 6 - 4 = 12 rows
        assert out["timeline"] == {"row_count": 12, "key_min_ns": 0, "key_max_ns": 12 * MS, "coincident_key_count": 4}
        assert out["time"]["kind"] == "absolute" and out["time"]["origin_epoch_s"] == 1_772_791_500 and out["time"]["origin_frac_ns"] == 123_456_000
        assert out["time"]["elapsed_ns_min"] == 0 and out["time"]["elapsed_ns_max"] == 12 * MS and out["time"]["total_row_count"] == 12
        assert [p["source_id"] for p in out["participants"]] == ["A", "B"] and out["participants"][1]["origin_offset_ns"] == 3 * MS
        assert out["diagnostics"]["index_cache"] == "built" and out["diagnostics"]["index_bytes"] > 0
        assert set(out["tokens"]) == {"membership", "participants", "timing", "revision"}
        again = client.post(base_url("A") + "/eligibility", json=body).json()
        assert again["diagnostics"]["index_cache"] == "hit" and again["tokens"] == out["tokens"]

    def test_the_group_id_is_the_authoritative_one_and_a_non_member_is_not_a_participant(self, client, pair):
        add(client, "FAR", grid(10**12, MS, 5))           # 1000 s later: its own group
        far = client.post(base_url("FAR") + "/eligibility", json={"participants": participants(("FAR", [("analog", "VA")]))}).json()
        assert far["status"] == "single_participant" and far["group"]["member_ids"] == ["FAR"]
        response = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("FAR", [("analog", "VA")]))})
        assert response.status_code == 422 and response.json()["detail"]["code"] == "table_group_participant_invalid"

    def test_unknown_group_and_a_group_of_another_workspace_are_not_found(self, client, pair):
        assert client.post(base_url("NOPE") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]))}).status_code == 404
        response = client.post(base_url("A", "other-ws") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]))})
        assert response.status_code == 404 and response.json()["detail"]["code"] == "table_group_not_found"

    def test_a_single_participant_is_an_ordinary_table_not_a_refusal(self, client, pair):
        out = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]))}).json()
        assert out["status"] == "single_participant" and out["refusals"] == [] and out["timeline"] is None
        assert client.post(base_url("A") + "/window", json={"participant_ids": ["A"], "columns": []}).status_code == 409

    def test_a_participant_needs_a_known_raw_channel(self, client, pair):
        unknown = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "ZZ")]), ("B", [("analog", "VA")]))})
        assert unknown.status_code == 404 and unknown.json()["detail"]["code"] == "channel_not_found"
        # S8: a calculated column is retrievable, but only by its calculated channel id (without one the declaration is malformed); a declared id that
        # no recording owns is refused as a participant error (tests/test_table_calculated_sync_s8.py)
        calculated = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("calculated", "X")]), ("B", [("analog", "VA")]))})
        assert calculated.status_code == 422
        empty = client.post(base_url("A") + "/eligibility", json={"participants": [{"source_id": "A", "channels": []}]})
        assert empty.status_code == 422                                              # a participant has at least one channel
        dup = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("A", [("analog", "VA")]))})
        assert dup.status_code == 422 and dup.json()["detail"]["code"] == "table_group_participant_invalid"

    def test_elapsed_only_recordings_stay_independent(self, client):
        active = make_active("E", grid(0, MS, 5), workspace_id=WS)
        active.metadata.timing_reference = "relative_elapsed"
        client.app.state.workspace_registry.add(active)
        out = client.post(base_url("E") + "/eligibility", json={"participants": participants(("E", [("analog", "VA")]))}).json()
        assert out["status"] == "not_applicable" and out["group"]["kind"] == "elapsed" and out["timeline"] is None


class TestWindow:
    def window(self, client, **kwargs):
        body = {"participant_ids": ["A", "B"], "columns": [{"source_id": "A", "kind": "analog", "name": "VA"},
                                                           {"source_id": "B", "kind": "analog", "name": "VA"},
                                                           {"source_id": "B", "kind": "digital", "name": "D1"}], **kwargs}
        return client.post(base_url("A") + "/window", json=body)

    def test_union_rows_missing_cells_and_native_indices(self, client, pair):
        a_keys, b_keys = pair
        out = self.window(client, offset=0, limit=50, include_row_ids=True).json()
        union = sorted(set(a_keys) | set(b_keys))
        assert out["total_row_count"] == len(union) == 12 and out["returned_row_count"] == 12
        assert out["elapsed_ns"] == [k - BASE for k in union]
        a_native = [a_keys.index(k) if k in a_keys else None for k in union]
        b_native = [b_keys.index(k) if k in b_keys else None for k in union]
        assert out["native_indices"] == {"A": a_native, "B": b_native}
        a_col, b_col, b_dig = out["columns"]
        assert a_col["values"] == [None if i is None else i * 10.0 for i in a_native]
        # a missing cell is null + `missing`; B's NaN / +Inf / -Inf keep their own states; a valid value stays a number
        assert [e for e in a_col["exceptions"]] == [[r, "missing"] for r, n in enumerate(a_native) if n is None]
        b_expected = {0: 100.0, 1: 200.0, 2: None, 3: 400.0, 4: None, 5: None}
        assert [b_col["values"][r] for r, n in enumerate(b_native) if n is not None] == [b_expected[n] for n in b_native if n is not None]
        states = dict((r, s) for r, s in b_col["exceptions"])
        for r, n in enumerate(b_native):
            expected_state = "missing" if n is None else {2: "nan", 4: "pos_inf", 5: "neg_inf"}.get(n)
            assert states.get(r) == expected_state
        assert all(v == 1 for r, v in enumerate(b_dig["values"]) if b_native[r] is not None)
        assert all(v is None for r, v in enumerate(b_dig["values"]) if b_native[r] is None)
        assert all(0 not in [v] or b_native[r] is not None for r, v in enumerate(b_dig["values"]))          # a missing digital cell is never 0
        assert out["row_ids"][0] == "a:1772791500:123456000" and len(set(out["row_ids"])) == 12

    def test_paging_matches_one_big_window_and_a_window_past_the_end_is_empty(self, client, pair):
        whole = self.window(client, offset=0, limit=50).json()
        pieces = [self.window(client, offset=o, limit=5).json() for o in (0, 5, 10)]
        assert sum((p["elapsed_ns"] for p in pieces), []) == whole["elapsed_ns"]
        assert sum((p["columns"][0]["values"] for p in pieces), []) == whole["columns"][0]["values"]
        beyond = self.window(client, offset=12, limit=5).json()
        assert beyond["returned_row_count"] == 0 and beyond["elapsed_ns"] == [] and beyond["columns"][0]["values"] == []
        assert self.window(client, offset=500, limit=5).json()["returned_row_count"] == 0

    def test_a_window_of_a_subset_of_the_columns_does_not_change_the_union(self, client, pair):
        full = self.window(client, offset=0, limit=50).json()
        body = {"participant_ids": ["A", "B"], "columns": [{"source_id": "B", "kind": "digital", "name": "D1"}], "offset": 0, "limit": 50}
        subset = client.post(base_url("A") + "/window", json=body).json()
        assert subset["total_row_count"] == full["total_row_count"] and subset["elapsed_ns"] == full["elapsed_ns"]
        assert subset["columns"][0]["values"] == full["columns"][2]["values"]

    def test_two_recordings_may_both_have_a_channel_of_the_same_name(self, client, pair):
        out = self.window(client, offset=0, limit=50).json()
        assert [(c["source_id"], c["name"]) for c in out["columns"][:2]] == [("A", "VA"), ("B", "VA")] and out["columns"][0]["values"] != out["columns"][1]["values"]

    def test_invalid_window_requests(self, client, pair):
        assert self.window(client, offset=0, limit=0).status_code == 422
        assert self.window(client, offset=-1, limit=5).status_code == 422
        outsider = client.post(base_url("A") + "/window", json={"participant_ids": ["A", "B"], "columns": [{"source_id": "C", "kind": "analog", "name": "VA"}]})
        assert outsider.status_code == 422 and outsider.json()["detail"]["code"] == "table_group_participant_invalid"
        duplicate = client.post(base_url("A") + "/window", json={"participant_ids": ["A", "B"], "columns": [
            {"source_id": "A", "kind": "analog", "name": "VA"}, {"source_id": "A", "kind": "analog", "name": "VA"}]})
        assert duplicate.status_code == 422 and duplicate.json()["detail"]["code"] == "duplicate_table_channel"
        wrong_kind = client.post(base_url("A") + "/window", json={"participant_ids": ["A", "B"], "columns": [{"source_id": "A", "kind": "digital", "name": "VA"}]})
        assert wrong_kind.status_code == 400 and wrong_kind.json()["detail"]["code"] == "channel_not_digital"
        calculated = client.post(base_url("A") + "/window", json={"participant_ids": ["A", "B"], "columns": [{"source_id": "A", "kind": "calculated", "name": "X"}]})
        assert calculated.status_code == 422          # S8: a calculated column needs its calculated channel id (retrieval is tested in test_table_calculated_sync_s8.py)

    def test_a_stale_revision_is_refused_with_the_current_tokens(self, client, pair):
        tokens = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))}).json()["tokens"]
        ok = self.window(client, offset=0, limit=3, expected_group_revision=tokens["revision"])
        assert ok.status_code == 200
        add(client, "C", grid(2 * MS, MS, 3), analog={"VA": np.zeros(3)})              # a new member changes the membership
        stale = self.window(client, offset=0, limit=3, expected_group_revision=tokens["revision"])
        assert stale.status_code == 409 and stale.json()["detail"]["code"] == "table_group_revision_changed"
        assert stale.json()["detail"]["tokens"]["membership"] != tokens["membership"] and stale.json()["detail"]["tokens"]["revision"] != tokens["revision"]


class TestRangeAndNearest:
    def range(self, client, start_ns, end_ns, **kwargs):
        def at(rel):
            epoch, frac = divmod(BASE + rel, 10**9)
            return {"kind": "absolute", "epoch_s": epoch, "frac_ns": frac}
        return client.post(base_url("A") + "/range", json={"participant_ids": ["A", "B"], "start": at(start_ns), "end": at(end_ns), **kwargs})

    def test_inclusive_union_range(self, client, pair):
        out = self.range(client, 3 * MS, 6 * MS).json()
        assert (out["row_start"], out["row_end"], out["row_count"]) == (3, 7, 4) and out["total_row_count"] == 12
        assert out["first_elapsed_ns"] == 3 * MS and out["last_elapsed_ns"] == 6 * MS and out["from_elapsed_ns"] == 3 * MS
        assert self.range(client, 3 * MS + 1, 4 * MS - 1).json()["row_count"] == 0                 # nothing between two samples
        assert self.range(client, -10**15, 10**15).json()["row_count"] == 12
        assert self.range(client, 5 * MS, 5 * MS).json()["row_count"] == 1
        bad = self.range(client, 6 * MS, 3 * MS)
        assert bad.status_code == 422 and bad.json()["detail"]["code"] == "invalid_table_time_range"

    def test_a_range_in_the_wrong_basis_is_refused_not_reinterpreted(self, client, pair):
        body = {"participant_ids": ["A", "B"], "start": {"kind": "elapsed", "elapsed_ns": 0}, "end": {"kind": "elapsed", "elapsed_ns": 5}}
        response = client.post(base_url("A") + "/range", json=body)
        assert response.status_code == 422 and response.json()["detail"]["code"] == "table_time_basis_mismatch"
        missing = client.post(base_url("A") + "/range", json={"participant_ids": ["A", "B"], "start": None, "end": None})
        assert missing.status_code == 422 and missing.json()["detail"]["code"] == "invalid_table_time_range"

    def nearest(self, client, target_ns, **kwargs):
        epoch, frac = divmod(BASE + target_ns, 10**9)
        return client.post(base_url("A") + "/nearest", json={"participant_ids": ["A", "B"], "target": {"kind": "absolute", "epoch_s": epoch, "frac_ns": frac}, **kwargs})

    def test_nearest_row_ties_go_to_the_earlier_row_and_outside_is_reported(self, client, pair):
        found = self.nearest(client, 5 * MS).json()
        assert found["status"] == "found" and found["row"] == 5 and found["elapsed_ns"] == 5 * MS and found["row_id"].startswith("a:")
        # 7 ms and 7.5 ms are rows; 7.25 ms is exactly between them -> the earlier (7 ms)
        assert self.nearest(client, 7 * MS + 250_000).json()["elapsed_ns"] == 7 * MS
        assert self.nearest(client, 7 * MS + 250_001).json()["elapsed_ns"] == 7 * MS + 500_000
        assert self.nearest(client, 99 * MS).json()["status"] == "outside_range"
        restricted = self.nearest(client, 1 * MS, row_start=4, row_end=8).json()
        assert restricted["status"] == "outside_range" and restricted["coverage_first_elapsed_ns"] == 4 * MS
        assert self.nearest(client, 1 * MS, row_start=4, row_end=4).json()["status"] == "no_rows"
        assert self.nearest(client, 1 * MS, row_start=4, row_end=99).status_code == 422


class TestIndependentEndpointsAreUnchanged:
    def test_independent_table_endpoints_still_serve_every_native_sample(self, client, pair):
        window = client.post(f"/api/v1/workspaces/{WS}/sources/B/table-window", json={"channels": [{"kind": "analog", "name": "VA"}], "offset": 0, "limit": 10}).json()
        assert window["total_row_count"] == 6 and window["columns"][0]["exceptions"] == [[2, "nan"], [4, "pos_inf"], [5, "neg_inf"]]
        assert window["time"]["origin_epoch_s"] == 1_772_791_500 + 0 and window["elapsed_ns"][0] == 0           # B's own origin, not the group's
        client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))})
        again = client.post(f"/api/v1/workspaces/{WS}/sources/B/table-window", json={"channels": [{"kind": "analog", "name": "VA"}], "offset": 0, "limit": 10}).json()
        assert again == window

    def test_the_openapi_contract_lists_the_four_additive_operations(self, client):
        paths = client.get("/openapi.json").json()["paths"]
        base = "/api/v1/workspaces/{workspace_id}/table-groups/{group_id}"
        assert {p for p in paths if p.startswith(base)} == {base + "/eligibility", base + "/window", base + "/range", base + "/nearest"}


class TestRefusal:
    def test_a_duplicate_key_refuses_the_group_and_every_operation_names_it(self, client):
        add(client, "A", grid(0, MS, 6))
        add(client, "B", [BASE + 2 * MS, BASE + 3 * MS, BASE + 3 * MS, BASE + 5 * MS])
        out = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))}).json()
        assert out["status"] == "refused" and out["timeline"] is None and out["time"] is None
        assert [(r["code"], r["source_id"], r["gate"]) for r in out["refusals"]] == [("duplicate_timestamp_keys", "B", 2)]
        response = client.post(base_url("A") + "/window", json={"participant_ids": ["A", "B"], "columns": []})
        assert response.status_code == 409
        detail = response.json()["detail"]
        assert detail["code"] == "table_group_not_synchronisable" and detail["status"] == "refused"
        assert detail["refusals"][0]["code"] == "duplicate_timestamp_keys" and detail["tokens"]["revision"] == out["tokens"]["revision"]
        # every native sample stays available independently
        assert client.post(f"/api/v1/workspaces/{WS}/sources/B/table-window", json={"channels": [], "limit": 10}).json()["total_row_count"] == 4

    def test_an_unaffected_group_still_synchronises(self, client):
        add(client, "A", grid(0, MS, 6))
        add(client, "B", [BASE + 2 * MS, BASE + 3 * MS, BASE + 3 * MS, BASE + 5 * MS])
        add(client, "X", grid(10**13, MS, 6))
        add(client, "Y", grid(10**13 + 3 * MS, MS, 6))
        refused = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))}).json()
        fine = client.post(base_url("X") + "/eligibility", json={"participants": participants(("X", [("analog", "VA")]), ("Y", [("analog", "VA")]))}).json()
        assert refused["status"] == "refused" and fine["status"] == "eligible" and fine["timeline"]["row_count"] == 9

    def test_a_non_monotonic_axis_is_refused_with_both_codes_when_it_also_repeats(self, client):
        add(client, "A", grid(0, MS, 6))
        add(client, "B", grid(0, MS, 4), elapsed=np.array([0.001, 0.003, 0.002, 0.001]))
        out = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))}).json()
        assert sorted(r["code"] for r in out["refusals"]) == ["duplicate_timestamp_keys", "non_monotonic_timestamp_axis"]

    def test_a_group_spanning_more_than_the_transportable_range_is_refused_without_shifting_anything(self, client):
        add(client, "A", [BASE, BASE + 10**9, BASE + 2 * 10**9])
        add(client, "B", [BASE + 120 * 86_400 * 10**9 + 1, BASE + 120 * 86_400 * 10**9 + 2])
        add(client, "BRIDGE", [BASE + 2 * 10**9] + [BASE + k * 86_400 * 10**9 for k in range(1, 120)] + [BASE + 120 * 86_400 * 10**9], provenance=None)
        out = client.post(base_url("A") + "/eligibility", json={"participants": participants(("A", [("analog", "VA")]), ("B", [("analog", "VA")]))}).json()
        assert out["group"]["member_ids"] == ["A", "BRIDGE", "B"] or set(out["group"]["member_ids"]) == {"A", "B", "BRIDGE"}
        assert out["status"] == "refused" and "group_span_exceeds_transport" in {r["code"] for r in out["refusals"]}
        assert next(r for r in out["refusals"] if r["code"] == "group_span_exceeds_transport")["source_id"] == "B"
        # C-1: the inactive bridge spans more than the transportable range, but it contributes no samples: it is NOT refused; only participant B is
        assert not any(r["source_id"] == "BRIDGE" for r in out["refusals"])


class TestWaveformPresentationDoesNotParticipate:
    """The Table uses canonical recording timing only: not manual alignment offsets, event-relative t0 or a viewport (DEC-221 Amendment 8)."""

    def test_manual_alignment_and_event_t0_leave_every_key_token_and_index_untouched(self, client, pair):
        before = client.post(base_url("A") + "/window", json={"participant_ids": ["A", "B"], "columns": [], "limit": 50, "include_row_ids": True}).json()
        sync = f"/api/v1/workspaces/{WS}/synchronization"
        assert client.put(f"{sync}/sources/B", json={"alignment_offset_s": 0.25}).status_code == 200      # a Waveform manual alignment of recording B
        assert client.put(f"{sync}/t0", json={"source_id": "A", "t0_workspace_time": 0.004}).status_code == 200   # an event origin of the group
        after = client.post(base_url("A") + "/window", json={"participant_ids": ["A", "B"], "columns": [], "limit": 50, "include_row_ids": True}).json()
        assert after["elapsed_ns"] == before["elapsed_ns"] and after["row_ids"] == before["row_ids"] and after["tokens"] == before["tokens"]
        assert after["diagnostics"]["index_cache"] == "hit"


class TestTimeOfDayAmbiguity:
    def test_a_clock_reading_that_occurs_twice_in_the_union_extent_is_ambiguous_and_never_chosen(self, client):
        hour = 3600 * 10**9
        add(client, "A", [10 * hour + i * hour for i in range(30)], kind="time_of_day")               # 10:00 for 29 hours: spans two days of clock readings
        add(client, "B", [10 * hour + hour // 2 + i * hour for i in range(30)], kind="time_of_day")
        out = client.post(base_url("A") + "/range", json={"participant_ids": ["A", "B"], "start": {"kind": "time_of_day", "time_of_day_ns": 12 * hour},
                                                           "end": {"kind": "time_of_day", "time_of_day_ns": 13 * hour}})
        assert out.status_code == 422 and out.json()["detail"]["code"] == "table_time_ambiguous"
        single = client.post(base_url("A") + "/range", json={"participant_ids": ["A", "B"], "start": {"kind": "time_of_day", "time_of_day_ns": 8 * hour},
                                                              "end": {"kind": "time_of_day", "time_of_day_ns": 8 * hour + hour // 2}})
        assert single.status_code == 200 and single.json()["row_count"] == 2 and single.json()["first_row_id"] == f"t:{32 * hour}"      # 08:00 occurs once (next day), never a date
        outside = client.post(base_url("A") + "/range", json={"participant_ids": ["A", "B"], "start": {"kind": "time_of_day", "time_of_day_ns": 9 * hour + 1},
                                                              "end": {"kind": "time_of_day", "time_of_day_ns": 9 * hour + 2}})
        assert outside.status_code == 200 and outside.json()["row_count"] == 0                                                  # one occurrence, between two samples
        nowhere = client.post(base_url("A") + "/range", json={"participant_ids": ["A", "B"], "start": {"kind": "time_of_day", "time_of_day_ns": 0},
                                                              "end": {"kind": "time_of_day", "time_of_day_ns": 5}})
        assert nowhere.status_code == 200 and nowhere.json()["row_count"] == 1                                                  # midnight occurs once (at +14 h), exactly on A's sample
