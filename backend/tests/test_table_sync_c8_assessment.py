"""S5a-1 final closure, C-8 (DEC-221 Amendment 11): demand-driven union-index construction -- the additive ASSESSMENT-ONLY mode of the eligibility operation
(`build_index: false`) next to the unchanged FULL PREPARATION (`build_index` omitted or true).

Index construction is observed with a counter on `UnionIndex.__init__` and with the cache's own counters, never inferred from latency.
"""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import Settings, TableSyncLimits
from app.main import create_app
from app.services import table_sync_union
from table_s5_oracle.production_bridge import make_active

WS = "ws-c8"
BASE = 1_772_791_500 * 10**9
MS = 10**6


def settings_for(tmp_path, **limits) -> Settings:
    return Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",), database_url=None,
                    max_event_upload_size_mb=100, git_sha="local", version="local", table_sync=TableSyncLimits(**limits) if limits else TableSyncLimits())


@pytest.fixture
def builds(monkeypatch):
    """Counts every union-index construction (the real constructor still runs)."""
    count = [0]
    real = table_sync_union.UnionIndex.__init__

    def counting(self, keys):
        count[0] += 1
        real(self, keys)
    monkeypatch.setattr(table_sync_union.UnionIndex, "__init__", counting)
    return count


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(settings_for(tmp_path))) as c:
        yield c


def grid(start_ms, n, step_ms=1, base=BASE):
    return [base + (start_ms + i * step_ms) * MS for i in range(n)]


def add(client, sid, keys, workspace=WS, **kw):
    client.app.state.workspace_registry.add(make_active(sid, keys, workspace_id=workspace, **kw))


def url(group, op, workspace=WS):
    return f"/api/v1/workspaces/{workspace}/table-groups/{group}/{op}"


def body(*ids, **extra):
    return {"participants": [{"source_id": i, "channels": [{"kind": "analog", "name": "VA"}]} for i in ids], **extra}


def assess(client, group, *ids, workspace=WS, headers=None, **extra):
    return client.post(url(group, "eligibility", workspace), json=body(*ids, build_index=False, **extra), headers=headers or {})


def prepare(client, group, *ids, workspace=WS, headers=None, **extra):
    return client.post(url(group, "eligibility", workspace), json=body(*ids, **extra), headers=headers or {})


def stats(client):
    return client.app.state.table_sync.stats()


@pytest.fixture
def trio(client):
    add(client, "A", grid(0, 10))
    add(client, "B", grid(5, 10))
    add(client, "C", grid(8, 10))
    return client


QUIET = ("builds", "build_failures", "hits", "misses", "lru_evictions", "slot_evictions", "lifecycle_evictions", "stale_drops", "orphaned_evictions",
         "late_discards", "stale_refusals", "resource_refusals", "busy_refusals", "single_flight_waits", "entries", "retained_bytes", "orphan_bytes", "building_bytes",
         "builds_running", "peak_building_bytes", "peak_cached_bytes")


def untouched(before, after):
    return {k: (before[k], after[k]) for k in QUIET if before[k] != after[k]} == {}


class TestModes:
    def test_1_the_default_request_keeps_the_full_preparation_behaviour(self, trio, builds):
        out = prepare(trio, "A", "A", "B").json()                                               # build_index omitted
        assert out["preparation"] == {"mode": "full", "state": "prepared_new", "exact_union_available": True, "estimate": None}
        assert out["timeline"]["row_count"] == 15 and out["diagnostics"]["index_cache"] == "built" and builds[0] == 1
        explicit = prepare(trio, "A", "A", "B", build_index=True).json()
        assert explicit["preparation"]["state"] == "prepared_existing" and explicit["diagnostics"]["index_cache"] == "hit" and builds[0] == 1

    def test_2_assessment_only_identifies_an_eligible_group_without_an_exact_union(self, trio, builds):
        out = assess(trio, "A", "A", "B").json()
        assert out["status"] == "eligible" and out["refusals"] == []
        assert out["preparation"]["mode"] == "assessment_only" and out["preparation"]["state"] == "not_prepared" and out["preparation"]["exact_union_available"] is False
        estimate = out["preparation"]["estimate"]
        assert estimate["participating_native_rows"] == 20 and estimate["within_configured_limits"] is True and estimate["limit_reason"] is None
        assert estimate["estimated_retained_bytes"] > 0 and estimate["estimated_working_bytes"] == 20 * 64
        assert [p["source_id"] for p in out["participants"]] == ["A", "B"] and out["participants"][1]["origin_offset_ns"] == 5 * MS
        assert set(out["tokens"]) == {"membership", "participants", "timing", "revision"} and out["group"]["sync_table_id"] == "sync:A"

    def test_3_assessment_only_identifies_engineering_refusals(self, client, builds):
        add(client, "A", grid(0, 6))
        add(client, "B", [BASE + 2 * MS, BASE + 3 * MS, BASE + 3 * MS, BASE + 5 * MS])
        out = assess(client, "A", "A", "B").json()
        assert out["status"] == "refused" and [(r["code"], r["source_id"]) for r in out["refusals"]] == [("duplicate_timestamp_keys", "B")]
        assert out["preparation"]["state"] == "not_applicable" and out["preparation"]["estimate"] is None and builds[0] == 0

    def test_18_assessment_only_cannot_bypass_provenance_or_sample_integrity(self, client):
        from datetime import datetime, timezone
        from app.domain.source_timezone import TimeBasis
        from app.domain.time_reference import TimeReferenceInterpretation
        bad = bytes((126, 13, 40, 2, 5, 0, 12, 34, 56))
        add(client, "A", grid(0, 10))
        add(client, "T", grid(5, 10), basis=TimeBasis.UNKNOWN, naive_start=True, interpretation=TimeReferenceInterpretation(0, datetime(2026, 1, 1, tzinfo=timezone.utc)),
            provenance={"source_format": "BEN", "layout_family": "BEN32 BEN5K Legacy", "record_class": "BEN32 BEN5K Legacy", "diagnostics": [], "trigger_timestamp_raw": bad.hex(" ")})
        add(client, "D", grid(0, 6))
        add(client, "E", [BASE + 2 * MS, BASE + 2 * MS + 1, BASE + 2 * MS + 1, BASE + 5 * MS], workspace=WS)
        provenance = assess(client, "A", "A", "T").json()
        assert provenance["status"] == "refused" and provenance["refusals"][0]["reason"] == "importer_fallback_timestamp"
        integrity = assess(client, "A", "D", "E").json()
        assert integrity["status"] == "refused" and ("duplicate_timestamp_keys", "E") in {(r["code"], r["source_id"]) for r in integrity["refusals"]}

    def test_19_missing_exact_union_metadata_is_explicit_not_fabricated(self, trio):
        out = assess(trio, "A", "A", "B").json()
        assert out["timeline"] is None and out["time"] is None and out["diagnostics"] is None and out["preparation"]["exact_union_available"] is False
        assert "row_count" not in str(out["preparation"])                                        # no union row count appears anywhere in the preparation block


class TestAssessmentOnlyTouchesNothing:
    def test_4_5_no_index_is_constructed_or_admitted(self, trio, builds):
        before = stats(trio)
        for ids in (("A", "B"), ("A", "B", "C"), ("B", "C")):
            assert assess(trio, "A", *ids).json()["status"] == "eligible"
        after = stats(trio)
        assert builds[0] == 0 and after["builds"] == 0 and after["entries"] == 0 and after["retained_bytes"] == 0
        assert after["misses"] == 0 and after["peak_building_bytes"] == 0 and after["builds_running"] == 0 and untouched(before, after)

    def test_6_no_existing_index_is_evicted_to_make_room(self, tmp_path):
        with TestClient(create_app(settings_for(tmp_path, cache_mb=2, max_entry_mb=2, workspace_quota_percent=100, transient_budget_mb=64))) as client:
            groups = range(5)
            for g in groups:                                                                     # five groups of two 40k-row recordings: each index is about 0.65 MiB
                far = g * 10**13
                add(client, f"A{g}", [BASE + far + i * 1000 for i in range(40_000)])
                add(client, f"B{g}", [BASE + far + 500 + i * 1000 for i in range(40_000)])
            for g in groups:                                                                     # the 2 MiB cache cannot hold five: later preparations evict the oldest
                prepare(client, f"A{g}", f"A{g}", f"B{g}")
            full = stats(client)
            assert full["lru_evictions"] >= 2 and 1 <= full["entries"] <= 3
            order = list(client.app.state.table_sync.cache._entries)
            for _ in range(20):                                                                  # assessments of every group, cached or evicted
                for g in groups:
                    assert assess(client, f"A{g}", f"A{g}", f"B{g}").json()["status"] == "eligible"
            after = stats(client)
            assert after["lru_evictions"] == full["lru_evictions"] and list(client.app.state.table_sync.cache._entries) == order
            assert untouched({**full, "peeks": 0}, {**after, "peeks": 0})

    def test_7_repeated_assessments_cause_no_cache_churn_and_never_extend_an_entrys_life(self, trio):
        prepare(trio, "A", "A", "B")
        prepare(trio, "A", "A", "B", build_index=True)                                           # one hit so the counters are non-trivial
        cache = trio.app.state.table_sync.cache
        key_order = list(cache._entries)
        before = stats(trio)
        for _ in range(60):
            out = assess(trio, "A", "A", "B").json()
            assert out["preparation"]["state"] == "prepared_existing"
        after = stats(trio)
        assert list(cache._entries) == key_order and untouched(before, after) and after["peeks"] - before["peeks"] == 60

    def test_9_an_existing_valid_index_is_reported_with_its_exact_timeline_without_being_touched(self, trio, builds):
        full = prepare(trio, "A", "A", "B").json()
        before = stats(trio)
        out = assess(trio, "A", "A", "B").json()
        assert out["preparation"] == {**out["preparation"], "mode": "assessment_only", "state": "prepared_existing", "exact_union_available": True}
        assert out["timeline"] == full["timeline"] and out["time"] == full["time"] and out["diagnostics"] is None
        assert untouched(before, stats(trio)) and builds[0] == 1


class TestPreparation:
    def test_8_full_preparation_after_assessments_builds_exactly_one_valid_index(self, trio, builds):
        for _ in range(5):
            assess(trio, "A", "A", "B")
        out = prepare(trio, "A", "A", "B").json()
        assert builds[0] == 1 and out["preparation"]["state"] == "prepared_new" and out["timeline"]["row_count"] == 15 and stats(trio)["entries"] == 1
        window = trio.post(url("A", "window"), json={"participant_ids": ["A", "B"], "columns": [{"source_id": "A", "kind": "analog", "name": "VA"}], "limit": 20})
        assert window.status_code == 200 and window.json()["total_row_count"] == 15 and builds[0] == 1

    def test_10_an_engineering_invalid_group_cannot_be_prepared(self, client, builds):
        add(client, "A", grid(0, 6))
        add(client, "B", [BASE + 2 * MS, BASE + 3 * MS, BASE + 3 * MS, BASE + 5 * MS])
        out = prepare(client, "A", "A", "B").json()
        assert out["status"] == "refused" and out["preparation"]["state"] == "not_applicable" and out["timeline"] is None and builds[0] == 0
        window = client.post(url("A", "window"), json={"participant_ids": ["A", "B"], "columns": []})
        assert window.status_code == 409 and window.json()["detail"]["code"] == "table_group_not_synchronisable" and builds[0] == 0

    def test_11_a_change_after_assessment_is_detected_before_preparation(self, trio, builds):
        assessed = assess(trio, "A", "A", "B").json()
        add(trio, "D", grid(7, 3))                                                              # the authoritative membership changed
        stale = prepare(trio, "A", "A", "B", expected_group_revision=assessed["tokens"]["revision"])
        assert stale.status_code == 409 and stale.json()["detail"]["code"] == "table_group_revision_changed" and builds[0] == 0
        assert stale.json()["detail"]["tokens"]["membership"] != assessed["tokens"]["membership"]
        stale_assessment = assess(trio, "A", "A", "B", expected_group_revision=assessed["tokens"]["revision"])
        assert stale_assessment.status_code == 409
        fresh = prepare(trio, "A", "A", "B").json()                                              # without the guard the CURRENT state is used, never the assessed one
        assert fresh["group"]["member_ids"] == ["A", "B", "C", "D"] and builds[0] == 1

    def test_12_a_participant_change_replaces_the_index_of_its_slot(self, trio, builds):
        prepare(trio, "A", "A", "B")
        out = prepare(trio, "A", "A", "B", "C").json()
        assert builds[0] == 2 and out["timeline"]["row_count"] == 18 and stats(trio)["entries"] == 1          # one slot: the older revision was replaced

    def test_13_a_channel_only_change_preserves_index_reuse(self, client, builds):
        add(client, "A", grid(0, 10), analog={"VA": np.zeros(10), "VB": np.ones(10)})
        add(client, "B", grid(5, 10), analog={"VA": np.zeros(10), "VB": np.ones(10)})
        prepare(client, "A", "A", "B")
        wider = {"participants": [{"source_id": "A", "channels": [{"kind": "analog", "name": "VA"}, {"kind": "analog", "name": "VB"}]},
                                  {"source_id": "B", "channels": [{"kind": "analog", "name": "VB"}]}]}
        out = client.post(url("A", "eligibility"), json=wider).json()
        assert out["preparation"]["state"] == "prepared_existing" and builds[0] == 1
        again = client.post(url("A", "eligibility"), json={**wider, "build_index": False}).json()
        assert again["preparation"]["state"] == "prepared_existing" and builds[0] == 1

    def test_20_the_window_range_and_nearest_operations_still_obtain_an_index_on_demand(self, trio, builds):
        assess(trio, "A", "A", "B")
        assert builds[0] == 0
        spec = {"kind": "absolute", "epoch_s": BASE // 10**9, "frac_ns": BASE % 10**9}
        assert trio.post(url("A", "range"), json={"participant_ids": ["A", "B"], "start": spec, "end": spec}).status_code == 200
        assert builds[0] == 1
        assert trio.post(url("A", "nearest"), json={"participant_ids": ["A", "B"], "target": spec}).status_code == 200 and builds[0] == 1


class TestResourcesAndOperationalStates:
    def test_14_resource_limits_are_enforced_by_preparation_and_only_reported_by_assessment(self, tmp_path, builds):
        with TestClient(create_app(settings_for(tmp_path, cache_mb=2, max_entry_mb=1, workspace_quota_percent=100, transient_budget_mb=64))) as client:
            add(client, "A", [BASE + i * 1000 for i in range(70_000)])
            add(client, "B", [BASE + 500 + i * 1000 for i in range(70_000)])
            assessed = assess(client, "A", "A", "B")
            assert assessed.status_code == 200 and assessed.json()["status"] == "eligible"           # engineering-eligible ...
            estimate = assessed.json()["preparation"]["estimate"]
            assert estimate["within_configured_limits"] is False and "largest that can be kept" in estimate["limit_reason"]
            refused = prepare(client, "A", "A", "B")                                                 # ... but preparation is an operational error, never an engineering refusal
            assert refused.status_code == 422 and refused.json()["detail"]["code"] == "table_sync_resource_limit" and builds[0] == 0
            assert stats(client)["resource_refusals"] == 1 and stats(client)["entries"] == 0

    def test_15_a_momentarily_busy_system_is_a_503_for_preparation_and_not_an_assessment_matter(self, tmp_path):
        with TestClient(create_app(settings_for(tmp_path, transient_budget_mb=4, queue_timeout_s=0.2))) as client:
            add(client, "A", grid(0, 100))
            add(client, "B", grid(50, 100))
            cache = client.app.state.table_sync.cache
            with cache._cond:
                cache._building = cache.limits.transient_budget_bytes
            assert assess(client, "A", "A", "B").status_code == 200                                  # assessment needs no build slot and no working memory
            busy = prepare(client, "A", "A", "B")
            assert busy.status_code == 503 and busy.json()["detail"]["code"] == "table_sync_busy" and "retry-after" in busy.headers
            with cache._cond:
                cache._building = 0
            assert prepare(client, "A", "A", "B").status_code == 200

    def test_16_single_flight_is_intact_with_assessments_running_concurrently(self, trio, builds):
        results = []

        def work(i):
            r = prepare(trio, "A", "A", "B") if i % 2 == 0 else assess(trio, "A", "A", "B")
            results.append(r.status_code)
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(work, range(24)))
        assert set(results) == {200} and builds[0] == 1 and stats(trio)["builds_running"] == 0 and stats(trio)["building_bytes"] == 0

    def test_17_workspace_and_page_session_isolation(self, client, builds):
        for workspace in ("w1", "w2"):
            add(client, "A", grid(0, 10), workspace=workspace)
            add(client, "B", grid(5, 10), workspace=workspace)
        page1, page2 = {"X-Powerwave-Session": "p1"}, {"X-Powerwave-Session": "p2"}
        prepare(client, "A", "A", "B", workspace="w1", headers=page1)
        assert assess(client, "A", "A", "B", workspace="w1", headers=page1).json()["preparation"]["state"] == "prepared_existing"
        assert assess(client, "A", "A", "B", workspace="w1", headers=page2).json()["preparation"]["state"] == "not_prepared"      # another page: its own index
        assert assess(client, "A", "A", "B", workspace="w2", headers=page1).json()["preparation"]["state"] == "not_prepared"      # another workspace
        assert builds[0] == 1

    def test_a_workspace_reset_releases_prepared_indexes_and_assessment_reports_it(self, trio):
        prepare(trio, "A", "A", "B")
        trio.delete(f"/api/v1/workspaces/{WS}")
        assert stats(trio)["entries"] == 0 and assess(trio, "A", "A", "B").status_code == 404

    def test_the_default_mode_is_visible_in_the_openapi_contract(self, client):
        schema = client.get("/openapi.json").json()["components"]["schemas"]
        assert schema["SyncEligibilityRequest"]["properties"]["build_index"]["default"] is True
        assert set(schema["PreparationOut"]["properties"]) == {"mode", "state", "exact_union_available", "estimate"}


class TestTheInstrumentationCanFail:
    def test_an_assessment_that_secretly_prepared_would_be_caught_by_the_counters(self, trio, builds, monkeypatch):
        """A deliberately broken assessment that builds the index: the construction counter and the cache counters must show it."""
        from app.api.v1 import table_groups
        from app.services import table_sync_service

        def secretly_prepares(evaluation, runtime, expected_revision=None):
            result = table_sync_service.assess(evaluation, runtime, expected_revision)
            table_sync_service.acquire_index(evaluation, runtime).release()
            return result
        monkeypatch.setattr(table_groups, "assess", secretly_prepares)
        assess(trio, "A", "A", "B")
        assert builds[0] == 1 and stats(trio)["builds"] == 1 and stats(trio)["entries"] == 1
