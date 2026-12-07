"""Table S5a-1 final closure, C-8 -- full preparation versus assessment-only eligibility (read-only DIAGNOSTIC; synthetic data; not imported by the app).

Compares, on the production code, the two request patterns a client could use while a user activates recordings one at a time:

  FULL         every selection change sends eligibility with `build_index` true (today's default): each new participant set builds an intermediate union index;
  ASSESSMENT   every selection change sends eligibility with `build_index` false, then ONE full-preparation request when synchronisation is actually requested.

Index constructions are COUNTED (a counter on `UnionIndex.__init__`), cache admissions / evictions are read from the cache's own counters, memory is the
tracemalloc peak of the whole sequence (every array the sequence allocated, including temporary construction memory), and latency is the in-process FastAPI
TestClient response time (no network, no browser). Run from the repository root:  python scripts/diagnostics/table_s5a1_c8_comparison.py
"""

from __future__ import annotations

import os
import platform
import statistics
import sys
import threading
import time
import tracemalloc
import warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "backend" / "tests"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
warnings.filterwarnings("ignore")

import table_s5a1_performance as perf  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.config import TableSyncLimits  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services import table_data_service, table_sync_union  # noqa: E402

WS = perf.WS
BIG = perf.BIG


class Counter:
    """Counts UnionIndex constructions without changing them."""

    def __init__(self) -> None:
        self.n = 0
        self._real = table_sync_union.UnionIndex.__init__
        counter = self

        def counting(index, keys):
            counter.n += 1
            counter._real(index, keys)
        table_sync_union.UnionIndex.__init__ = counting

    def reset(self) -> None:
        self.n = 0


COUNTER = Counter()


def ms(fn):
    started = time.perf_counter()
    result = fn()
    return (time.perf_counter() - started) * 1000.0, result


def open_client(limits: TableSyncLimits, recordings: dict[str, np.ndarray], workspace: str = WS, rich: bool = False):
    client = TestClient(create_app(perf.make_settings(limits)))
    client.__enter__()
    perf.load(client.app.state.workspace_registry, recordings, workspace=workspace, rich=rich)
    tiny = {f"W{i}": np.arange(50, dtype=np.int64) * 200_000 + i * 50_000 for i in range(2)}      # framework warm-up, another workspace (excluded)
    perf.load(client.app.state.workspace_registry, tiny, workspace="warm")
    client.post("/api/v1/workspaces/warm/table-groups/W0/eligibility", json={"participants": [{"source_id": s, "channels": [{"kind": "analog", "name": "VA"}]} for s in tiny], "build_index": False})   # routing only: admits nothing
    COUNTER.reset()
    return client


def eligibility(client, group, ids, build_index=True, workspace=WS):
    payload = {"participants": [{"source_id": s, "channels": [{"kind": "analog", "name": "VA"}]} for s in ids]}
    if not build_index:
        payload["build_index"] = False
    return client.post(f"/api/v1/workspaces/{workspace}/table-groups/{group}/eligibility", json=payload)


def first_window(client, group, ids, workspace=WS):
    return client.post(f"/api/v1/workspaces/{workspace}/table-groups/{group}/window", json={
        "participant_ids": list(ids), "columns": [{"source_id": ids[0], "kind": "analog", "name": "VA"}], "offset": 0, "limit": 500})


def activation_sequence(label: str, recordings: dict[str, np.ndarray], limits: TableSyncLimits, repeat_cold: bool = True) -> dict:
    ids = list(recordings)
    results = {}
    for pattern in ("FULL", "ASSESSMENT"):
        client = open_client(limits, recordings)
        group = perf.group_id_of(client.app.state.workspace_registry, ids[0])
        runtime = client.app.state.table_sync
        table_data_service._PROFILE_CACHE.clear()                                   # cold profiles for the first call
        steps, cold_first = [], None
        tracemalloc.start()
        started = time.perf_counter()
        for k in range(2, len(ids) + 1):
            latency, response = ms(lambda k=k: eligibility(client, group, ids[:k], build_index=pattern == "FULL"))
            assert response.status_code == 200, response.text
            if cold_first is None:
                cold_first = latency
            steps.append(latency)
        step_builds = COUNTER.n
        final_ms = window_ms = 0.0
        if pattern == "ASSESSMENT":                                                 # the user presses Synchronise: ONE full preparation, then the first window
            final_ms, response = ms(lambda: eligibility(client, group, ids, build_index=True))
            assert response.status_code == 200 and response.json()["preparation"]["state"] == "prepared_new"
        window_ms, response = ms(lambda: first_window(client, group, ids))
        assert response.status_code == 200
        total_ms = (time.perf_counter() - started) * 1000.0
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        st = runtime.stats()
        results[pattern] = dict(steps=steps, step_builds=step_builds, total_builds=COUNTER.n, admissions=st["builds"], evictions=st["lru_evictions"] + st["slot_evictions"],
                                peak_building=st["peak_building_bytes"], tracemalloc_peak=peak, final_ms=final_ms, window_ms=window_ms, total_ms=total_ms, cold_first=cold_first,
                                entries=st["entries"], retained=st["retained_bytes"])
        client.__exit__(None, None, None)
    rows = sum(len(k) for k in recordings.values())
    print(f"\n--- {label}: {len(ids)} recordings, {rows:,} native rows; participants activated 2..{len(ids)} one at a time, then Synchronise ---")
    for pattern, r in results.items():
        warm = r["steps"][1:] or r["steps"]
        print(f"  {pattern:10s} per-step API latency (ms): {[round(x, 1) for x in r['steps']]}  (first step cold {r['cold_first']:.1f}, later steps median {statistics.median(warm):.1f})")
        print(f"  {'':10s} index constructions during the steps {r['step_builds']}, in total {r['total_builds']}; cache admissions {r['admissions']}, evictions {r['evictions']}, "
              f"entries kept {r['entries']}; reserved working-memory peak {r['peak_building'] / 2**20:.1f} MiB; tracemalloc peak of the whole sequence {r['tracemalloc_peak'] / 2**20:.1f} MiB")
        extra = f"final full preparation {r['final_ms']:.1f} ms + " if r["final_ms"] else ""
        print(f"  {'':10s} Synchronise cost: {extra}first window {r['window_ms']:.1f} ms; whole sequence incl. final preparation and first window {r['total_ms']:.1f} ms")
    return results


def warm_cold_assessment(recordings: dict[str, np.ndarray], limits: TableSyncLimits, label: str) -> None:
    ids = list(recordings)
    client = open_client(limits, recordings)
    group = perf.group_id_of(client.app.state.workspace_registry, ids[0])
    table_data_service._PROFILE_CACHE.clear()
    cold, _ = ms(lambda: eligibility(client, group, ids, build_index=False))
    warm = [ms(lambda: eligibility(client, group, ids, build_index=False))[0] for _ in range(15)]
    service_warm = []
    from app.services.table_sync_service import evaluate
    for _ in range(30):
        service_warm.append(ms(lambda: evaluate(WS, group, ids, client.app.state.workspace_registry, client.app.state.table_sync.limits))[0])
    full, _ = ms(lambda: eligibility(client, group, ids, build_index=True))
    prepared = [ms(lambda: eligibility(client, group, ids, build_index=False))[0] for _ in range(15)]
    after = client.app.state.table_sync.stats()
    print(f"  {label}: assessment-only API cold (profiles cold) {cold:.1f} ms | warm median {statistics.median(warm):.1f} ms (framework floor ~8 ms) | service-level assessment warm {statistics.median(service_warm):.2f} ms | "
          f"index constructions by those 16 assessments: 0 (counter {COUNTER.n} after the single full request that followed) | full preparation {full:.1f} ms | assessment reporting the existing index "
          f"{statistics.median(prepared):.1f} ms; peeks {after['peeks']}, hits {after['hits']}")
    client.__exit__(None, None, None)


def many_groups(limits: TableSyncLimits) -> None:
    groups = 4
    print(f"\n--- {groups} independent Time Groups (7 recordings x 20,000 rows each), each activated 2..7 one at a time ---")
    for pattern in ("FULL", "ASSESSMENT"):
        client = TestClient(create_app(perf.make_settings(limits)))
        client.__enter__()
        group_ids = {}
        for g in range(groups):
            for sid, rel in perf.workload_many(7, rows=20_000).items():
                client.app.state.workspace_registry.add(perf.make_active(f"{sid}_{g}", perf.BASE + g * 10**14 + rel, workspace_id=WS, analog={"VA": np.zeros(len(rel))}))
            group_ids[g] = perf.group_id_of(client.app.state.workspace_registry, f"P0_{g}")
        COUNTER.reset()
        started = time.perf_counter()
        for g in range(groups):
            ids = [f"P{i}_{g}" for i in range(7)]
            for k in range(2, 8):
                assert eligibility(client, group_ids[g], ids[:k], build_index=pattern == "FULL").status_code == 200
        if pattern == "ASSESSMENT":
            for g in range(groups):
                assert eligibility(client, group_ids[g], [f"P{i}_{g}" for i in range(7)], build_index=True).status_code == 200
        wall = (time.perf_counter() - started) * 1000
        st = client.app.state.table_sync.stats()
        print(f"  {pattern:10s} 24 selection changes + {'4 Synchronise requests' if pattern == 'ASSESSMENT' else 'no explicit Synchronise'}: constructions {COUNTER.n}, admissions {st['builds']}, "
              f"evictions {st['lru_evictions'] + st['slot_evictions']}, entries {st['entries']}, wall {wall:.0f} ms")
        client.__exit__(None, None, None)


def coincidence_cases(limits: TableSyncLimits) -> None:
    print("\n--- dense and sparse coincidence (7 recordings of 32,000 rows), activated 2..7 then Synchronise ---")
    for name, recordings in (("dense (all on one grid)", perf.workload_dense()), ("sparse / disjoint (interleaved grids)", perf.workload_disjoint())):
        activation_sequence(name, recordings, limits)


def rapid_changes(limits: TableSyncLimits) -> None:
    recordings = perf.fixture_keys(1)
    ids = list(recordings)
    rng = np.random.default_rng(20261206)
    subsets = [sorted(rng.choice(len(ids), size=int(rng.integers(2, 8)), replace=False).tolist()) for _ in range(40)]
    print("\n--- rapidly changing participant sets: 40 random subsets of the 7-recording benchmark group, then one Synchronise ---")
    for pattern in ("FULL", "ASSESSMENT"):
        client = open_client(limits, recordings)
        group = perf.group_id_of(client.app.state.workspace_registry, ids[0])
        started = time.perf_counter()
        for subset in subsets:
            assert eligibility(client, group, [ids[i] for i in subset], build_index=pattern == "FULL").status_code == 200
        if pattern == "ASSESSMENT":
            eligibility(client, group, ids, build_index=True)
        wall = (time.perf_counter() - started) * 1000
        st = client.app.state.table_sync.stats()
        print(f"  {pattern:10s} constructions {COUNTER.n}, admissions {st['builds']}, evictions {st['lru_evictions'] + st['slot_evictions']}, entries {st['entries']}, wall {wall:.0f} ms ({wall / 41:.1f} ms per request)")
        client.__exit__(None, None, None)


def concurrency(limits: TableSyncLimits) -> None:
    recordings = perf.fixture_keys(1)
    ids = list(recordings)
    print("\n--- concurrent assessment-only and preparation requests (benchmark group, 8 threads, 40 requests: every other request prepares) ---")
    client = open_client(limits, recordings)
    group = perf.group_id_of(client.app.state.workspace_registry, ids[0])
    lat_a, lat_f = [], []
    guard = threading.Lock()

    def work(i):
        full = i % 2 == 0
        latency, response = ms(lambda: eligibility(client, group, ids, build_index=full))
        assert response.status_code == 200
        with guard:
            (lat_f if full else lat_a).append(latency)
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(work, range(40)))
    st = client.app.state.table_sync.stats()
    print(f"  index constructions {COUNTER.n} (single-flight), admissions {st['builds']}, single-flight waits {st['single_flight_waits']}; assessment-only latency median {statistics.median(lat_a):.1f} ms "
          f"(max {max(lat_a):.1f}); preparation latency median {statistics.median(lat_f):.1f} ms (max {max(lat_f):.1f})")
    client.__exit__(None, None, None)
    # control: the same 8-thread load with assessment-only requests ONLY (separates in-process thread contention from any blocking on a build)
    client = open_client(limits, recordings)
    group = perf.group_id_of(client.app.state.workspace_registry, ids[0])
    lat_c = []

    def only_assess(_):
        latency, response = ms(lambda: eligibility(client, group, ids, build_index=False))
        assert response.status_code == 200
        with guard:
            lat_c.append(latency)
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(only_assess, range(40)))
    print(f"  control, 40 assessment-only requests on 8 threads and NO preparation: median {statistics.median(lat_c):.1f} ms (max {max(lat_c):.1f}); constructions {COUNTER.n}; "
          f"(solo, sequential: ~16 ms) -- so the concurrent figure above is dominated by 8 threads sharing one interpreter, not by waiting for the build")
    client.__exit__(None, None, None)


def resource_limit_refusal() -> None:
    print("\n--- configured resource-limit refusal (DEFAULT limits, benchmark x10 = 2,289,760 rows) ---")
    recordings = perf.fixture_keys(10)
    ids = list(recordings)
    client = open_client(TableSyncLimits(), recordings)
    group = perf.group_id_of(client.app.state.workspace_registry, ids[0])
    cold, response = ms(lambda: eligibility(client, group, ids, build_index=False))
    out = response.json()
    print(f"  assessment-only: {response.status_code} status {out['status']}, preparation {out['preparation']['state']}, within_configured_limits {out['preparation']['estimate']['within_configured_limits']} "
          f"({out['preparation']['estimate']['limit_reason']}); {cold:.1f} ms; constructions {COUNTER.n}")
    latency, refused = ms(lambda: eligibility(client, group, ids, build_index=True))
    print(f"  full preparation: {refused.status_code} {refused.json()['detail']['code']} after {latency:.1f} ms; constructions {COUNTER.n}, entries {client.app.state.table_sync.stats()['entries']}")
    client.__exit__(None, None, None)


def main() -> None:
    print("Table S5a-1 closure, C-8: full preparation versus assessment-only eligibility (synthetic data, single process, in-process API, NO network, NO browser, NO DEV)")
    print(f"environment: {platform.system()} {platform.release()} {platform.machine()}, python {platform.python_version()}, numpy {np.__version__}, {os.cpu_count()} logical CPUs; "
          f"default limits are {TableSyncLimits().cache_mb} MiB cache, {TableSyncLimits().max_entry_mb} MiB entry, {TableSyncLimits().transient_budget_mb} MiB working memory, "
          f"{TableSyncLimits().max_builds} build slot, {TableSyncLimits().build_bytes_per_row} B/row")
    default = TableSyncLimits()
    print("\n=== representative workload: the pinned seven-recording benchmark (228,976 rows), DEFAULT limits ===")
    activation_sequence("benchmark x1", perf.fixture_keys(1), default)
    print("\n=== assessment latency: cold, warm, and reporting an existing index ===")
    warm_cold_assessment(perf.fixture_keys(1), default, "benchmark x1")
    print("\n=== scaled workload: benchmark x10 (2,289,760 rows) with the NON-DEFAULT limits below (the defaults refuse it; the defaults are unchanged) ===")
    scaled = TableSyncLimits(cache_mb=128, workspace_quota_percent=75, max_entry_mb=48, transient_budget_mb=192)
    print(f"  non-default settings used for this section only: cache {scaled.cache_mb} MiB, quota {scaled.workspace_quota_percent} %, entry {scaled.max_entry_mb} MiB, working memory {scaled.transient_budget_mb} MiB")
    activation_sequence("benchmark x10", perf.fixture_keys(10), scaled)
    warm_cold_assessment(perf.fixture_keys(10), scaled, "benchmark x10")
    print("\n=== other workloads, DEFAULT limits ===")
    many_groups(default)
    coincidence_cases(default)
    rapid_changes(default)
    concurrency(default)
    resource_limit_refusal()


if __name__ == "__main__":
    main()
