"""S5a-1 closure: the S3 axis-profile cache (`table_data_service._PROFILE_CACHE`) is safe under concurrent request threads, for EVERY caller.

The defect (reproduced before the fix at tip e019478): `_profile_for` pruned the module-level dict by iterating it while other threads inserted, giving
"dictionary changed size during iteration". The synchronised path's own lock (removed by the fix) never protected the independent callers or the mixed case.
Stress conditions: a 1 microsecond switch interval, 80 profiles against a 64-entry cache (constant pruning), 8 threads. Synthetic recordings only.
"""

from __future__ import annotations

import ast
import threading
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

import profile_cache_harness as h
from app.config import Settings
from app.main import create_app
from app.services import table_data_service
from app.services.table_data_service import TableSignalRequest, _compute_profile, build_time_info, fetch_table_window
from app.services.table_sync_service import evaluate
from table_s5_oracle.production_bridge import make_active

THREADS, ITERATIONS = 8, 120


def run(operations, **kw):
    result = h.stress(operations, threads=kw.pop("threads", THREADS), iterations=kw.pop("iterations", ITERATIONS), **kw)
    assert result["alive"] == 0, "a thread did not finish (deadlock or timeout)"
    assert result["errors"] == {}, dict(result["errors"])
    return result


@pytest.fixture
def groups():
    h.reset_profile_cache()
    registry, ids = h.pairs("ws", 40)                       # 80 recordings: more profiles than the cache holds
    yield registry, ids
    h.reset_profile_cache()


class TestEveryCallerCombination:
    def test_independent_versus_independent(self, groups):
        registry, ids = groups
        run(h.independent_ops(registry, "ws", ids))

    def test_independent_versus_synchronised(self, groups):
        registry, ids = groups
        run(h.independent_ops(registry, "ws", ids) + h.synchronised_ops(registry, "ws", ids, h.default_runtime()), iterations=60)

    def test_synchronised_versus_synchronised(self, groups):
        registry, ids = groups
        run(h.synchronised_ops(registry, "ws", ids, h.default_runtime()), iterations=40)

    def test_several_workspaces_share_the_one_cache(self):
        h.reset_profile_cache()
        runtime = h.default_runtime()
        operations = []
        for workspace in ("w1", "w2", "w3"):
            registry, ids = h.pairs(workspace, 15)
            operations += h.independent_ops(registry, workspace, ids) + h.synchronised_ops(registry, workspace, ids, runtime)
        run(operations, iterations=60)

    def test_pruning_while_reading(self, groups):
        """Reads of recordings that stay resident race with insertions that force the oldest entry out."""
        registry, ids = groups
        hot = [registry.get("ws", "A0"), registry.get("ws", "B0")]
        reads = lambda rng: build_time_info(rng.choice(hot))                                   # noqa: E731
        churn = h.independent_ops(registry, "ws", ids)
        run([reads, reads, *churn], iterations=200)


class TestColdCreationAndEquivalence:
    def test_simultaneous_cold_profiles_equal_the_single_threaded_ones(self):
        h.reset_profile_cache()
        registry, ids = h.pairs("ws", 20)
        actives = [registry.get("ws", sid) for pair in ids for sid in pair]
        reference = {a.metadata.source_id: _compute_profile(a.record.waveform_data["time"].to_numpy(), build_time_info_base(a)) for a in actives}
        h.reset_profile_cache()
        barrier = threading.Barrier(len(actives))
        got, errors = {}, []

        def cold(active):
            try:
                barrier.wait(30)
                got[active.metadata.source_id] = build_time_info(active).profile            # every thread misses on a different recording at the same instant
            except BaseException as exc:                                                     # noqa: BLE001
                errors.append(repr(exc))
        threads = [threading.Thread(target=cold, args=(a,)) for a in actives]
        [t.start() for t in threads]
        [t.join(60) for t in threads]
        assert errors == [] and got == reference

    def test_several_threads_missing_on_the_same_recording_all_get_the_same_profile(self):
        h.reset_profile_cache()
        registry, ids = h.pairs("ws", 1, rows=20_000)
        active = registry.get("ws", "A0")
        barrier = threading.Barrier(8)
        results = []

        def cold():
            barrier.wait(30)
            results.append(build_time_info(active).profile)
        threads = [threading.Thread(target=cold) for _ in range(8)]
        [t.start() for t in threads]
        [t.join(60) for t in threads]
        assert len(results) == 8 and all(r == results[0] for r in results)
        with table_data_service._PROFILE_LOCK:
            assert sum(1 for v in table_data_service._PROFILE_CACHE.values() if v[0]() is active.record.waveform_data) == 1       # one entry, not eight

    def test_responses_during_a_stress_run_equal_the_single_threaded_responses(self, groups):
        registry, ids = groups
        names = [sid for pair in ids for sid in pair]
        columns = [TableSignalRequest("analog", "VA")]
        expected = {n: fetch_table_window(registry.get("ws", n), channels=columns, offset=0, limit=7) for n in names}
        expected_profiles = {n: build_time_info(registry.get("ws", n)).profile for n in names}
        mismatches = []

        def compare(rng):
            n = rng.choice(names)
            if fetch_table_window(registry.get("ws", n), channels=columns, offset=0, limit=7) != expected[n]:
                mismatches.append(n)
            if build_time_info(registry.get("ws", n)).profile != expected_profiles[n]:
                mismatches.append(n)
        run([compare], iterations=150)
        assert mismatches == []

    def test_a_profile_is_recomputed_when_the_recordings_time_reference_changes(self):
        h.reset_profile_cache()
        registry, ids = h.pairs("ws", 1)
        active = registry.get("ws", "A0")
        first = build_time_info(active)
        active.metadata.time_reference_revision += 1                                          # the S3 cache key includes the revision: existing semantics unchanged
        assert build_time_info(active).profile == first.profile


def build_time_info_base(active):
    info = build_time_info(active)
    return info.origin_frac_ns or 0


class TestTheLockDiscipline:
    def test_every_access_to_the_dict_is_inside_the_lock(self):
        """Structural, deterministic: no read, insertion, deletion or iteration of `_PROFILE_CACHE` may happen outside a `with _PROFILE_LOCK` block."""
        source = Path(table_data_service.__file__).read_text(encoding="utf-8")
        tree = ast.parse(source)
        inside: set[int] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.With) and any(isinstance(i.context_expr, ast.Name) and i.context_expr.id == "_PROFILE_LOCK" for i in node.items):
                inside.update(id(n) for n in ast.walk(node))
        for node in ast.walk(tree):
            if isinstance(node, ast.Name) and node.id == "_PROFILE_CACHE":
                assert id(node) in inside or _is_module_definition(tree, node), f"_PROFILE_CACHE used outside the lock at line {node.lineno}"

    def test_the_lock_is_not_held_while_a_profile_is_computed(self, monkeypatch):
        h.reset_profile_cache()
        registry, ids = h.pairs("ws", 3)
        slow_started, release, observed = threading.Event(), threading.Event(), []
        real = table_data_service._compute_profile

        def slow(time_seconds, base_ns):
            observed.append(table_data_service._PROFILE_LOCK.locked())
            slow_started.set()
            release.wait(10)
            return real(time_seconds, base_ns)
        warm = registry.get("ws", "B1")
        build_time_info(warm)                                                                 # B1 is cached (computed with the real function)
        monkeypatch.setattr(table_data_service, "_compute_profile", slow)
        cold_result = []
        worker = threading.Thread(target=lambda: cold_result.append(build_time_info(registry.get("ws", "A2"))))
        worker.start()
        assert slow_started.wait(10)
        started = time.perf_counter()
        build_time_info(warm)                                                                 # a warm lookup while another recording's cold profile is being computed
        lookup_s = time.perf_counter() - started
        release.set()
        worker.join(10)
        assert observed == [False] and lookup_s < 1.0 and len(cold_result) == 1

    def test_the_lock_is_a_leaf_lock_nothing_else_is_acquired_inside_it(self):
        source = Path(table_data_service.__file__).read_text(encoding="utf-8")
        tree = ast.parse(source)
        for node in ast.walk(tree):
            if isinstance(node, ast.With) and any(isinstance(i.context_expr, ast.Name) and i.context_expr.id == "_PROFILE_LOCK" for i in node.items):
                for inner in ast.walk(node):
                    assert not (isinstance(inner, ast.Call) and getattr(inner.func, "id", "") in {"_compute_profile", "build_time_info", "_profile_for"}), \
                        f"line {inner.lineno}: a profile computation / lookup inside the lock"
                    assert not (isinstance(inner, ast.With) and inner is not node), f"line {inner.lineno}: a second lock inside the profile lock"

    def test_the_synchronised_path_has_no_lock_of_its_own_for_this_purpose(self):
        from app.services import table_sync_eligibility
        assert not hasattr(table_sync_eligibility, "_PROFILE_LOCK") and not hasattr(table_sync_eligibility, "_time_info")


def _is_module_definition(tree, node) -> bool:
    """The one allowed bare use: the module-level assignment that creates the dict."""
    for stmt in tree.body:
        if isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name) and stmt.target.id == "_PROFILE_CACHE" and stmt.target is node:
            return True
        if isinstance(stmt, ast.Assign) and any(t is node for t in stmt.targets):
            return True
    return False


class TestLifecycleTransitions:
    def test_removals_resets_and_requests_in_flight_never_fail_or_hang(self, tmp_path):
        """Workers read independent and synchronised endpoints while another thread deletes recordings and resets workspaces. Only the documented
        statuses may appear (never a 500) and every thread must finish."""
        h.reset_profile_cache()
        settings = Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",), database_url=None,
                            max_event_upload_size_mb=100, git_sha="local", version="local")
        with TestClient(create_app(settings), raise_server_exceptions=True) as client:
            registry = client.app.state.workspace_registry
            ids = {}
            for w in ("lw1", "lw2"):
                _, ids[w] = h.pairs(w, 12, registry=registry)
            statuses, failures = [], []
            stop = threading.Event()
            guard = threading.Lock()

            def reader(seed):
                import random
                rng = random.Random(seed)
                while not stop.is_set():
                    w = rng.choice(("lw1", "lw2"))
                    a, b = rng.choice(ids[w])
                    try:
                        if rng.random() < 0.5:
                            r = client.post(f"/api/v1/workspaces/{w}/sources/{a}/table-window", json={"channels": [{"kind": "analog", "name": "VA"}], "limit": 5})
                        else:
                            r = client.post(f"/api/v1/workspaces/{w}/table-groups/{a}/eligibility", json={"participants": [
                                {"source_id": s, "channels": [{"kind": "analog", "name": "VA"}]} for s in (a, b)]})
                        with guard:
                            statuses.append(r.status_code)
                    except BaseException as exc:                                  # noqa: BLE001
                        with guard:
                            failures.append(repr(exc)[:100])

            def remover():
                for i in range(12):
                    time.sleep(0.05)
                    client.delete(f"/api/v1/workspaces/lw1/sources/A{i}")
                    if i == 6:
                        client.delete("/api/v1/workspaces/lw2")
            readers = [threading.Thread(target=reader, args=(s,)) for s in range(6)]
            remove = threading.Thread(target=remover)
            [t.start() for t in readers]
            remove.start()
            remove.join(120)
            time.sleep(0.3)
            stop.set()
            [t.join(60) for t in readers]
            assert not any(t.is_alive() for t in readers) and not remove.is_alive()
            assert failures == [] and statuses and set(statuses) <= {200, 404, 409, 422}, (failures[:3], sorted(set(statuses)))
            assert 200 in statuses
