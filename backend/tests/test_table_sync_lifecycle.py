"""S5a-1: lifecycle, isolation, concurrency and resource behaviour of the synchronised-table backend, end to end (HTTP) and at the service level.

What must hold: a removed / reinterpreted recording or a reset workspace releases its union indexes; a changed group is a different revision (never a stale
answer); page sessions never share an index or a time interpretation; a request that fails halfway releases every reservation; the limits are enforced
with explicit results; concurrent requests build an index once.
"""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import Settings, TableSyncLimits
from app.domain.source_timezone import TimeBasis
from app.main import create_app
from app.services.table_sync_service import acquire_index, evaluate, read_timeline
from table_s5_oracle.production_bridge import make_active

WS = "ws-life"
BASE = 1_772_791_500 * 10**9
MS = 1_000_000


def make_settings(tmp_path, **limits) -> Settings:
    return Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",), database_url=None,
                    max_event_upload_size_mb=100, git_sha="local", version="local", table_sync=TableSyncLimits(**limits) if limits else TableSyncLimits())


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as c:
        yield c


def grid(start_ms, n, step_ms=1, base=BASE):
    return [base + (start_ms + i * step_ms) * MS for i in range(n)]


def add(client, source_id, keys, workspace=WS, **kw):
    client.app.state.workspace_registry.add(make_active(source_id, keys, workspace_id=workspace, **kw))


def url(group, op, workspace=WS):
    return f"/api/v1/workspaces/{workspace}/table-groups/{group}/{op}"


def elig(client, group, ids, workspace=WS, headers=None, **extra):
    body = {"participants": [{"source_id": i, "channels": [{"kind": "analog", "name": "VA"}]} for i in ids], **extra}
    return client.post(url(group, "eligibility", workspace), json=body, headers=headers or {})


def entries(client):
    return client.app.state.table_sync.stats()["entries"]


@pytest.fixture
def trio(client):
    add(client, "A", grid(0, 10))
    add(client, "B", grid(5, 10))
    add(client, "C", grid(8, 10))
    return client


class TestRemovalAndReset:
    def test_deleting_a_participant_releases_its_indexes_and_the_group_changes(self, trio):
        client = trio
        first = elig(client, "A", ["A", "B"]).json()
        assert first["status"] == "eligible" and entries(client) == 1
        assert client.delete(f"/api/v1/workspaces/{WS}/sources/B").status_code == 204
        assert entries(client) == 0
        gone = elig(client, "A", ["A", "B"])
        assert gone.status_code == 422 and gone.json()["detail"]["code"] == "table_group_participant_invalid"
        assert client.post(url("A", "window"), json={"participant_ids": ["A", "C"], "expected_group_revision": first["tokens"]["revision"]}).status_code == 409

    def test_resetting_the_workspace_releases_everything(self, trio):
        client = trio
        elig(client, "A", ["A", "B"])
        assert entries(client) == 1
        assert client.delete(f"/api/v1/workspaces/{WS}").status_code == 204
        assert entries(client) == 0 and client.app.state.table_sync.stats()["retained_bytes"] == 0
        assert elig(client, "A", ["A", "B"]).status_code == 404

    def test_other_workspaces_are_untouched_by_a_reset(self, client):
        for ws in ("w1", "w2"):
            add(client, "A", grid(0, 10), workspace=ws)
            add(client, "B", grid(5, 10), workspace=ws)
            assert elig(client, "A", ["A", "B"], workspace=ws).status_code == 200
        assert entries(client) == 2
        client.delete("/api/v1/workspaces/w1")
        assert entries(client) == 1 and elig(client, "A", ["A", "B"], workspace="w2").json()["diagnostics"]["index_cache"] == "hit"

    def test_a_group_of_another_workspace_cannot_be_reached_even_with_the_same_ids(self, client):
        add(client, "A", grid(0, 10), workspace="w1")
        add(client, "B", grid(5, 10), workspace="w1")
        add(client, "A", grid(0, 10), workspace="w2")                       # w2 has an A but no B
        assert elig(client, "A", ["A", "B"], workspace="w2").status_code == 422
        assert elig(client, "A", ["A", "B"], workspace="w1").status_code == 200


class TestChangesAreNewRevisions:
    def test_a_channel_only_change_does_not_rebuild_or_change_the_index_revision(self, client):
        add(client, "A", grid(0, 10), analog={"VA": np.zeros(10), "VB": np.ones(10)})
        add(client, "B", grid(5, 10), analog={"VA": np.zeros(10), "VB": np.ones(10)})
        first = elig(client, "A", ["A", "B"]).json()
        body = {"participants": [{"source_id": "A", "channels": [{"kind": "analog", "name": "VA"}, {"kind": "analog", "name": "VB"}]},
                                 {"source_id": "B", "channels": [{"kind": "analog", "name": "VB"}]}]}
        second = client.post(url("A", "eligibility"), json=body).json()
        assert second["diagnostics"]["index_cache"] == "hit" and second["tokens"] == first["tokens"]
        assert client.app.state.table_sync.stats()["builds"] == 1

    def test_adding_and_removing_a_participant_changes_only_the_participant_token(self, trio):
        client = trio
        two = elig(client, "A", ["A", "B"]).json()["tokens"]
        three = elig(client, "A", ["A", "B", "C"]).json()
        assert three["tokens"]["participants"] != two["participants"] and three["tokens"]["membership"] == two["membership"] and three["timeline"]["row_count"] == 18
        back = elig(client, "A", ["A", "B"]).json()
        assert back["tokens"] == two and client.app.state.table_sync.stats()["entries"] == 1       # one slot, never an accumulation of revisions

    def test_a_new_overlapping_recording_changes_the_membership_and_the_old_revision_is_stale(self, trio):
        client = trio
        before = elig(client, "A", ["A", "B"]).json()["tokens"]
        add(client, "D", grid(7, 3))
        after = elig(client, "A", ["A", "B"]).json()
        assert after["tokens"]["membership"] != before["membership"] and after["group"]["member_ids"] == ["A", "B", "C", "D"]
        stale = client.post(url("A", "window"), json={"participant_ids": ["A", "B"], "expected_group_revision": before["revision"]})
        assert stale.status_code == 409 and stale.json()["detail"]["tokens"]["revision"] == after["tokens"]["revision"]

    def test_a_group_origin_change_moves_the_group_id_and_changes_every_key(self, trio):
        client = trio
        old = elig(client, "A", ["A", "B"]).json()
        add(client, "E", grid(-5, 8))                                          # starts earlier and overlaps A: E becomes the group origin
        assert elig(client, "A", ["A", "B"]).status_code == 404                # the old group id no longer names a group
        new = elig(client, "E", ["A", "B"]).json()
        assert new["group"]["group_id"] == "E" and new["group"]["sync_table_id"] == "sync:E" and new["tokens"]["participants"] != old["tokens"]["participants"]
        assert new["timeline"]["row_count"] == old["timeline"]["row_count"] and new["timeline"]["key_min_ns"] == 5 * MS      # same rows, new origin
        row_ids_new = client.post(url("E", "window"), json={"participant_ids": ["A", "B"], "limit": 30, "include_row_ids": True}).json()["row_ids"]
        assert len(row_ids_new) == 15 and row_ids_new[0] == "a:%d:%09d" % divmod(BASE, 10**9)         # a row's identity does not depend on the origin

    def test_removing_the_bridge_splits_the_group(self, client):
        add(client, "A", grid(0, 10))
        add(client, "BRIDGE", grid(5, 20))
        add(client, "C", grid(20, 10))
        token = elig(client, "A", ["A", "C"]).json()["tokens"]
        client.delete(f"/api/v1/workspaces/{WS}/sources/BRIDGE")
        assert elig(client, "A", ["A", "C"]).status_code == 422                 # C is no longer in A's group
        stale = client.post(url("A", "window"), json={"participant_ids": ["A"], "expected_group_revision": token["revision"]})
        assert stale.status_code in (409,)

    def test_a_display_timezone_is_not_part_of_any_token_or_key(self, trio):
        client = trio
        a = elig(client, "A", ["A", "B"], headers={"X-Display-Timezone": "UTC"}).json()
        b = elig(client, "A", ["A", "B"], headers={"X-Display-Timezone": "America/New_York"}).json()
        assert a["tokens"] == b["tokens"] and b["diagnostics"]["index_cache"] == "hit" and a["time"] == b["time"]


def unknown_basis(source_id, keys, **kw):
    """A recording whose clock basis is UNKNOWN (BEN5K-like): independent until the user assigns a UTC offset."""
    from app.domain.source_timezone import TimeBasis as TB
    return make_active(source_id, keys, workspace_id=WS, basis=TB.UNKNOWN, naive_start=True, **kw)


class TestTimeInterpretationAndPageSessions:
    def put(self, client, source_id, offset_minutes, headers=None):
        return client.put(f"/api/v1/workspaces/{WS}/sources/{source_id}/time-reference", json={"offset_minutes": offset_minutes}, headers=headers or {})

    def test_assigning_a_clock_interpretation_changes_the_group_and_the_keys(self, client):
        add(client, "A", grid(0, 10))
        client.app.state.workspace_registry.add(unknown_basis("T", grid(5, 10)))
        assert elig(client, "A", ["A"]).json()["group"]["member_ids"] == ["A"]          # T has no verified clock: independent
        assert self.put(client, "T", 0).status_code == 200
        joined = elig(client, "A", ["A", "T"]).json()
        assert joined["status"] == "eligible" and joined["group"]["member_ids"] == ["A", "T"] and joined["participants"][1]["interpreted_by_user"] is True
        assert joined["timeline"]["row_count"] == 15 and entries(client) == 1
        assert self.put(client, "T", 60).status_code == 200                              # +01:00: T's instant moves an hour earlier -> out of the group
        assert entries(client) == 0
        assert elig(client, "A", ["A", "T"]).status_code == 422
        stale = client.post(url("A", "window"), json={"participant_ids": ["A"], "expected_group_revision": joined["tokens"]["revision"]})
        assert stale.status_code == 409

    def test_an_interpretation_is_page_local_and_the_index_is_not_shared_between_pages(self, client):
        add(client, "A", grid(0, 10))
        client.app.state.workspace_registry.add(unknown_basis("T", grid(5, 10)))
        page1, page2 = {"X-Powerwave-Session": "page-1"}, {"X-Powerwave-Session": "page-2"}
        assert self.put(client, "T", 0, page1).status_code == 200
        assert elig(client, "A", ["A", "T"], headers=page1).json()["status"] == "eligible"
        other = elig(client, "A", ["A", "T"], headers=page2)
        assert other.status_code == 422                                                      # page 2 never assigned the interpretation: T is not in A's group there
        assert self.put(client, "T", 0, page2).status_code == 200
        t1 = elig(client, "A", ["A", "T"], headers=page1).json()
        t2 = elig(client, "A", ["A", "T"], headers=page2).json()
        assert t1["tokens"]["revision"] != t2["tokens"]["revision"] and t2["diagnostics"]["index_cache"] == "built"
        assert entries(client) == 2

    def test_clearing_one_pages_interpretations_releases_only_its_indexes(self, client):
        add(client, "A", grid(0, 10))
        add(client, "B", grid(5, 10))
        page1, page2 = {"X-Powerwave-Session": "page-1"}, {"X-Powerwave-Session": "page-2"}
        elig(client, "A", ["A", "B"], headers=page1)
        elig(client, "A", ["A", "B"], headers=page2)
        assert entries(client) == 2
        assert client.delete(f"/api/v1/workspaces/{WS}/sources/time-reference/session", headers=page1).status_code == 204
        assert entries(client) == 1 and elig(client, "A", ["A", "B"], headers=page2).json()["diagnostics"]["index_cache"] == "hit"


class TestConcurrency:
    def test_concurrent_requests_for_one_group_build_its_index_once(self, client):
        add(client, "A", grid(0, 5000))
        add(client, "B", grid(2500, 5000))
        with ThreadPoolExecutor(8) as pool:
            results = list(pool.map(lambda _: elig(client, "A", ["A", "B"]), range(16)))
        assert all(r.status_code == 200 for r in results)
        assert sorted({r.json()["diagnostics"]["index_cache"] for r in results}) == ["built", "hit"] or {r.json()["diagnostics"]["index_cache"] for r in results} == {"hit"}
        stats = client.app.state.table_sync.stats()
        assert stats["builds"] == 1 and stats["builds_running"] == 0 and stats["building_bytes"] == 0 and len({r.json()["tokens"]["revision"] for r in results}) == 1

    def test_concurrent_requests_for_different_groups_all_succeed_within_the_limits(self, client):
        for g in range(4):
            far = g * 10**5
            add(client, f"A{g}", grid(far, 3000))
            add(client, f"B{g}", grid(far + 1500, 3000))
        with ThreadPoolExecutor(8) as pool:
            results = list(pool.map(lambda g: elig(client, f"A{g}", [f"A{g}", f"B{g}"]), [g for g in range(4) for _ in range(3)]))
        assert all(r.status_code == 200 and r.json()["status"] == "eligible" for r in results)
        stats = client.app.state.table_sync.stats()
        assert stats["entries"] == 4 and stats["builds"] == 4 and stats["builds_running"] == 0

    def test_service_level_leases_from_many_threads_share_one_index(self, client):
        add(client, "A", grid(0, 2000))
        add(client, "B", grid(1000, 2000))
        runtime, registry = client.app.state.table_sync, client.app.state.workspace_registry
        seen, errors = [], []

        def worker():
            try:
                evaluation = evaluate(WS, "A", ["A", "B"], registry, runtime.limits)
                with acquire_index(evaluation, runtime) as lease:
                    seen.append(id(lease.index))
            except BaseException as exc:                     # noqa: BLE001 - asserted below
                errors.append(repr(exc))
        threads = [threading.Thread(target=worker) for _ in range(10)]
        [t.start() for t in threads]
        [t.join(30) for t in threads]
        assert errors == [] and len(set(seen)) == 1 and runtime.stats()["builds"] == 1


class TestResourceLimits:
    def big_pair(self, client, rows=70_000):
        add(client, "A", grid(0, rows, step_ms=1))
        add(client, "B", grid(rows // 2, rows, step_ms=1))

    def test_a_group_whose_index_exceeds_the_largest_entry_is_refused_explicitly_and_independent_tables_still_work(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, cache_mb=2, max_entry_mb=1, workspace_quota_percent=100, transient_budget_mb=64))) as client:
            self.big_pair(client)
            response = elig(client, "A", ["A", "B"])
            assert response.status_code == 422 and response.json()["detail"]["code"] == "table_sync_resource_limit"
            stats = client.app.state.table_sync.stats()
            assert stats["entries"] == 0 and stats["retained_bytes"] == 0 and stats["building_bytes"] == 0 and stats["resource_refusals"] == 1
            independent = client.post(f"/api/v1/workspaces/{WS}/sources/A/table-window", json={"channels": [{"kind": "analog", "name": "VA"}], "limit": 5})
            assert independent.status_code == 200 and independent.json()["total_row_count"] == 70_000

    def test_working_memory_that_is_momentarily_in_use_is_a_503_with_retry_after_and_recovers(self, tmp_path):
        with TestClient(create_app(make_settings(tmp_path, transient_budget_mb=4, queue_timeout_s=0.2))) as client:
            add(client, "A", grid(0, 100))
            add(client, "B", grid(50, 100))
            cache = client.app.state.table_sync.cache
            with cache._cond:                                                  # another request's build holds the whole working memory
                cache._building = cache.limits.transient_budget_bytes
            busy = elig(client, "A", ["A", "B"])
            assert busy.status_code == 503 and busy.json()["detail"]["code"] == "table_sync_busy" and int(busy.headers["retry-after"]) > 0
            with cache._cond:
                cache._building = 0
            assert elig(client, "A", ["A", "B"]).status_code == 200

    def test_an_unexpected_failure_while_building_releases_every_reservation(self, tmp_path, monkeypatch):
        from app.services import table_sync_union
        with TestClient(create_app(make_settings(tmp_path)), raise_server_exceptions=False) as client:
            add(client, "A", grid(0, 100))
            add(client, "B", grid(50, 100))

            def boom(self, keys):
                raise RuntimeError("injected failure")
            monkeypatch.setattr(table_sync_union.UnionIndex, "__init__", boom)
            assert elig(client, "A", ["A", "B"]).status_code == 500
            stats = client.app.state.table_sync.stats()
            assert (stats["entries"], stats["builds_running"], stats["building_bytes"], stats["build_failures"]) == (0, 0, 0, 1)
            monkeypatch.undo()
            assert elig(client, "A", ["A", "B"]).status_code == 200

    def test_the_estimate_is_never_below_the_real_retained_size(self, client):
        from app.services.table_sync_service import _estimates
        for rows_a, rows_b, shift in ((5000, 5000, 0), (5000, 3000, 2000), (4000, 4000, 3999), (1000, 9000, 500)):
            ws = f"w{rows_a}-{rows_b}-{shift}"
            add(client, "A", grid(0, rows_a), workspace=ws)
            add(client, "B", grid(shift, rows_b), workspace=ws)
            evaluation = evaluate(ws, "A", ["A", "B"], client.app.state.workspace_registry, client.app.state.table_sync.limits)
            retained, peak = _estimates(evaluation, client.app.state.table_sync.limits)
            timeline = read_timeline(evaluation, client.app.state.table_sync)
            assert timeline.index_bytes <= retained and peak > retained


class TestTheSharedAxisProfileCacheUnderThreads:
    def test_many_threads_evaluating_more_groups_than_the_s3_profile_cache_holds_never_fail(self, tmp_path):
        """The S3 profile cache holds 64 recordings and prunes by iterating its dict; 40 groups of 2 recordings (80 profiles) evaluated by 8 threads forces
        constant pruning. The shared cache is guarded at its source (`table_data_service._PROFILE_LOCK`; see test_shared_profile_cache_concurrency.py), so no thread may ever see the dictionary change size under it."""
        from app.services.table_data_service import _PROFILE_CACHE_MAX
        assert _PROFILE_CACHE_MAX == 64
        with TestClient(create_app(make_settings(tmp_path))) as client:
            registry = client.app.state.workspace_registry
            for g in range(40):
                registry.add(make_active(f"A{g}", grid(g * 10**5, 200), workspace_id=WS))
                registry.add(make_active(f"B{g}", grid(g * 10**5 + 100, 200), workspace_id=WS))
            limits, errors = client.app.state.table_sync.limits, []

            def worker(seed):
                import random
                rng = random.Random(seed)
                for _ in range(40):
                    g = rng.randrange(40)
                    try:
                        assert evaluate(WS, f"A{g}", [f"A{g}", f"B{g}"], registry, limits).status == "eligible"
                    except BaseException as exc:             # noqa: BLE001 - collected and asserted below
                        errors.append(repr(exc))
            import sys
            interval = sys.getswitchinterval()
            sys.setswitchinterval(1e-6)                      # make a thread switch inside the S3 cache's pruning loop likely (without the lock this fails at once)
            try:
                threads = [threading.Thread(target=worker, args=(s,)) for s in range(8)]
                [t.start() for t in threads]
                [t.join(180) for t in threads]
            finally:
                sys.setswitchinterval(interval)
            assert errors == []


class TestStaleRequestsAreNeverResurrected:
    """A request that read the group, then a source removal / reset / re-interpretation happened, then the request reached the cache."""

    def evaluation(self, client, ids=("A", "B")):
        runtime = client.app.state.table_sync
        epoch = runtime.cache.epoch(WS)                                            # the router reads this before the workspace
        return evaluate(WS, "A", list(ids), client.app.state.workspace_registry, runtime.limits, epoch=epoch), runtime

    def test_an_index_is_never_built_after_the_source_it_would_use_was_removed(self, trio):
        evaluation, runtime = self.evaluation(trio)
        assert trio.delete(f"/api/v1/workspaces/{WS}/sources/B").status_code == 204
        with pytest.raises(Exception) as caught:
            acquire_index(evaluation, runtime)
        assert getattr(caught.value, "code", None) == "table_group_revision_changed"
        stats = runtime.stats()
        assert stats["entries"] == 0 and stats["retained_bytes"] == 0 and stats["builds"] == 0 and stats["builds_running"] == 0

    def test_nothing_survives_a_workspace_reset_for_a_request_that_read_before_it(self, trio):
        evaluation, runtime = self.evaluation(trio)
        assert trio.delete(f"/api/v1/workspaces/{WS}").status_code == 204
        with pytest.raises(Exception) as caught:
            read_timeline(evaluation, runtime)
        assert getattr(caught.value, "code", None) == "table_group_revision_changed" and runtime.stats()["entries"] == 0

    def test_a_reinterpretation_between_the_read_and_the_acquire_is_refused(self, client):
        add(client, "A", grid(0, 10))
        client.app.state.workspace_registry.add(unknown_basis("T", grid(5, 10)))
        assert client.put(f"/api/v1/workspaces/{WS}/sources/T/time-reference", json={"offset_minutes": 0}).status_code == 200
        runtime = client.app.state.table_sync
        evaluation = evaluate(WS, "A", ["A", "T"], client.app.state.workspace_registry, runtime.limits, epoch=runtime.cache.epoch(WS))
        assert client.put(f"/api/v1/workspaces/{WS}/sources/T/time-reference", json={"offset_minutes": 60}).status_code == 200
        with pytest.raises(Exception) as caught:
            acquire_index(evaluation, runtime)
        assert getattr(caught.value, "code", None) == "table_group_revision_changed" and runtime.stats()["entries"] == 0

    def test_a_fresh_request_after_the_removal_is_served_from_the_new_state(self, trio):
        trio.delete(f"/api/v1/workspaces/{WS}/sources/C")
        out = elig(trio, "A", ["A", "B"]).json()
        assert out["status"] == "eligible" and "C" not in out["group"]["member_ids"] and trio.app.state.table_sync.stats()["entries"] == 1
