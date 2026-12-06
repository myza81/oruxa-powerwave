"""Table Page Redesign S5a-1 -- performance and resource validation of the PRODUCTION synchronised-table backend (read-only DIAGNOSTIC; not imported by the app).

Everything here is SYNTHETIC: the pinned seven-recorder fixture of S5a-0 (`backend/tests/table_s5_oracle/benchmark.py`, 228,976 native rows, 223,883 union
instants, two coinciding pairs) and variants of it. It drives the real production code in one process:

  * `internal`  -- the union index and the service functions called directly: cold eligibility, cold index build, warm reuse, internal window / range / nearest
                   lookup latency (no HTTP, no JSON);
  * `api`       -- the same operations as complete HTTP responses through FastAPI's in-process TestClient (routing, validation, JSON serialisation, the response
                   body), WITHOUT a network. These are NOT network or DEV figures.

Memory is reported as the SEPARATE quantities the owner asked for: the native waveform arrays that already exist, the additional canonical key arrays, the
coincidence index, the temporary construction memory (peak, by tracemalloc), the cached index, the response, and the process working set (Windows
`GetProcessMemoryInfo`, else /proc). Run from the repository root:

    python scripts/diagnostics/table_s5a1_performance.py [--scales 1 10 30] [--repeat 7] [--skip-api]

Prototype figures of S5a-0 are NOT production results; this script is how the production figures are produced. Output is plain text; the committed copy is
docs/project-memory/evidence/table-s5a1-performance.txt.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import statistics
import sys
import tempfile
import threading
import time
import tracemalloc
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "backend" / "tests"))

import warnings  # noqa: E402

warnings.filterwarnings("ignore")

from fastapi.testclient import TestClient  # noqa: E402

from app.config import Settings, TableSyncLimits  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services.table_sync_cache import TableSyncRuntime  # noqa: E402
from app.services.table_sync_service import (  # noqa: E402
    SyncColumnRequest,
    _estimates,
    acquire_index,
    evaluate,
    fetch_window,
    read_timeline,
    resolve_nearest,
    resolve_range,
)
from app.services.table_time_service import TableTimeSpec  # noqa: E402
from table_s5_oracle import benchmark  # noqa: E402
from table_s5_oracle.production_bridge import make_active  # noqa: E402

WS = "perf"
BASE = benchmark.BASE_KEY
MS = 1_000_000
#: generous limits so that the LARGE variants can be measured; the DEFAULT limits are reported alongside them
BIG = TableSyncLimits(cache_mb=1024, max_entry_mb=512, workspace_quota_percent=100, transient_budget_mb=2048, max_builds=4, queue_timeout_s=120)


# ---- process memory ---------------------------------------------------------------------------------------------------------------------
def process_memory_mb() -> tuple[float, float]:
    """(current working set, peak working set) of this process in MiB."""
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD), ("PeakWorkingSetSize", ctypes.c_size_t),
                        ("WorkingSetSize", ctypes.c_size_t), ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                        ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]
        kernel, psapi = ctypes.windll.kernel32, ctypes.windll.psapi
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
        counters = Counters()
        counters.cb = ctypes.sizeof(Counters)
        psapi.GetProcessMemoryInfo(kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb)
        return counters.WorkingSetSize / 2**20, counters.PeakWorkingSetSize / 2**20
    try:
        fields = dict(line.split(":", 1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)
        return int(fields["VmRSS"].split()[0]) / 1024, int(fields["VmHWM"].split()[0]) / 1024
    except OSError:
        return float("nan"), float("nan")


# ---- timing helpers ---------------------------------------------------------------------------------------------------------------------
def timed(fn, repeat: int) -> list[float]:
    out = []
    for _ in range(repeat):
        t0 = time.perf_counter()
        fn()
        out.append((time.perf_counter() - t0) * 1000.0)
    return out


def stats(samples: list[float]) -> str:
    ordered = sorted(samples)
    p95 = ordered[min(len(ordered) - 1, int(round(0.95 * (len(ordered) - 1))))]
    return f"median {statistics.median(samples):9.3f}  min {ordered[0]:9.3f}  p95 {p95:9.3f}  max {ordered[-1]:9.3f} ms (n={len(samples)})"


def make_settings(limits: TableSyncLimits) -> Settings:
    return Settings(environment="development", storage_type="local", storage_path=tempfile.mkdtemp(), cors_origins=("http://localhost:8101",), database_url=None,
                    max_event_upload_size_mb=100, git_sha="local", version="local", table_sync=limits)


# ---- workloads --------------------------------------------------------------------------------------------------------------------------
def native_columns(rows: int) -> dict:
    index = np.arange(rows, dtype=np.float64)
    return {"analog": {"VA": np.sin(index * 1e-3), "IA": np.cos(index * 1e-3)}, "digital": {"D1": (np.arange(rows) // 97) % 2}}


def load(registry, recordings: dict[str, np.ndarray], workspace: str = WS, rich: bool = True) -> None:
    for source_id, rel in recordings.items():
        cols = native_columns(len(rel)) if rich else {"analog": {"VA": np.zeros(len(rel))}, "digital": {}}
        registry.add(make_active(source_id, BASE + rel, workspace_id=workspace, analog=cols["analog"], digital=cols["digital"]))


def fixture_keys(scale: int) -> dict[str, np.ndarray]:
    return {rid: rec.relative_keys for rid, rec in benchmark.build(scale).items()}


def workload_dense(members=7, rows=32_000) -> dict[str, np.ndarray]:
    """Every recording on the SAME grid: every union row is shared by all of them (maximum coincidence)."""
    grid = np.arange(rows, dtype=np.int64) * 200_000
    return {f"D{i}": grid.copy() for i in range(members)}


def workload_disjoint(members=7, rows=32_000) -> dict[str, np.ndarray]:
    """Interleaved grids that never share an instant (no coincidence at all)."""
    return {f"N{i}": np.arange(rows, dtype=np.int64) * members * 100_000 + i * 100_000 for i in range(members)}


def workload_irregular(members=7, rows=32_000, seed=20261206) -> dict[str, np.ndarray]:
    """Strictly increasing keys with irregular (random) gaps; a few instants shared by construction."""
    rng = np.random.default_rng(seed)
    out = {}
    for i in range(members):
        gaps = rng.integers(50_000, 450_000, size=rows).astype(np.int64)
        out[f"I{i}"] = np.cumsum(gaps) + (i % 3) * 7_000
    return out


def workload_many(members: int, rows: int = 8_000) -> dict[str, np.ndarray]:
    return {f"P{i}": np.arange(rows, dtype=np.int64) * 200_000 + (i % 5) * 200_000 + (i // 5) * 13_000 for i in range(members)}


def group_id_of(registry, source_id: str) -> str:
    """The authoritative group id of a recording (the earliest-starting member's id), derived by the production Time Group mechanism."""
    from app.services.synchronization_service import list_time_groups
    return next(g.group_id for g in list_time_groups(workspace_id=WS, source_registry=registry) if source_id in g.source_ids)


def columns_for(ids: list[str], per=2) -> list[SyncColumnRequest]:
    cols = []
    for sid in ids[: max(1, 8 // per) if len(ids) > 8 else len(ids)]:
        cols.append(SyncColumnRequest(sid, "analog", "VA"))
        cols.append(SyncColumnRequest(sid, "digital", "D1"))
    return cols[:16]


def time_spec(key: int) -> TableTimeSpec:
    epoch, frac = divmod(BASE + key, 10**9)
    return TableTimeSpec(kind="absolute", epoch_s=epoch, frac_ns=frac)


# ---- sections ---------------------------------------------------------------------------------------------------------------------------
def internal_section(label: str, recordings: dict[str, np.ndarray], repeat: int, limits: TableSyncLimits = BIG, rich: bool = True) -> dict:
    from app.services.workspace_registry import WorkspaceRegistry
    registry = WorkspaceRegistry()
    native_rows = sum(len(k) for k in recordings.values())
    base_mem = process_memory_mb()[0]
    load(registry, recordings, rich=rich)
    loaded_mem = process_memory_mb()[0]
    runtime = TableSyncRuntime(limits)
    ids = list(recordings)
    frame_bytes = sum(registry.get(WS, s).record.waveform_data.memory_usage(index=False).sum() for s in ids)
    print(f"\n--- {label}: {len(ids)} recordings, {native_rows:,} native rows ---")
    print(f"  native waveform arrays already held by the recordings (all columns): {frame_bytes / 2**20:9.1f} MiB   (process +{loaded_mem - base_mem:,.0f} MiB after loading)")

    group = group_id_of(registry, ids[0])
    cold_eval = timed(lambda: evaluate(WS, group, ids, registry, limits), 1)      # first call: the S3 axis profiles are computed
    warm_eval = timed(lambda: evaluate(WS, group, ids, registry, limits), max(3, repeat))
    evaluation = evaluate(WS, group, ids, registry, limits)
    if not evaluation.eligible:
        print(f"  NOT ELIGIBLE: {[(r.code, r.source_id) for r in evaluation.refusals][:4]}")
        return {}
    print(f"  eligibility (both gates) cold (first call, computes each axis profile): {cold_eval[0]:10.3f} ms")
    print(f"  eligibility warm                                                      : {stats(warm_eval)}")
    retained_est, peak_est = _estimates(evaluation, limits)

    tracemalloc.start()
    t0 = time.perf_counter()
    lease = acquire_index(evaluation, runtime)
    build_ms = (time.perf_counter() - t0) * 1000.0
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    index = lease.index
    keys_bytes = sum(k.nbytes for k in index.keys)
    coincidence_bytes = index.shared.nbytes + index.multiplicity.nbytes + index.surplus.nbytes
    print(f"  union index COLD build (includes the key arrays)                      : {build_ms:10.1f} ms   rows {index.rows:,}   shared keys {index.coincident_keys:,}")
    print(f"    canonical key arrays (additional, 8 B per participating native row)  : {keys_bytes / 2**20:9.2f} MiB")
    print(f"    coincidence index (18-20 B per shared key)                          : {coincidence_bytes / 2**20:9.3f} MiB   -> cached entry {index.nbytes / 2**20:.2f} MiB (admission estimate {retained_est / 2**20:.2f} MiB)")
    print(f"    temporary construction memory, peak (tracemalloc)                   : {peak / 2**20:9.2f} MiB   (admission estimate {peak_est / 2**20:.2f} MiB; {peak / max(1, native_rows):.1f} B per native row measured vs {limits.build_bytes_per_row} configured)")
    lease.release()

    def warm():
        with acquire_index(evaluation, runtime):
            pass
    print(f"  warm reuse of the cached index (lookup + lease)                       : {stats(timed(warm, max(5, repeat)))}")

    with acquire_index(evaluation, runtime) as lease:
        index = lease.index
        rows = index.rows
        probes = {"first 200 rows": 0, "middle 200 rows": rows // 2, "distant: last 200 rows": max(0, rows - 200)}
        for name, start in probes.items():
            print(f"  INTERNAL index.window {name:22s}                    : {stats(timed(lambda s=start: index.window(s, 200), max(5, repeat)))}")
        rng = np.random.default_rng(1)
        starts = rng.integers(0, max(1, rows - 2000), size=40).tolist()
        print(f"  INTERNAL index.window 2000 rows (maximum), random starts                 : {stats(timed(lambda: [index.window(s, 2000) for s in starts[:5]], max(3, repeat // 2)))} per 5 windows")
        lo, hi = int(index.keys[0][len(index.keys[0]) // 3]), int(index.keys[0][len(index.keys[0]) // 3 * 2])
        print(f"  INTERNAL index.range_rows (inclusive, a third of the union)              : {stats(timed(lambda: index.range_rows(lo, hi), max(5, repeat)))}")
        print(f"  INTERNAL index.nearest_row (whole union)                                 : {stats(timed(lambda: index.nearest_row((lo + hi) // 2 + 1, 0, rows), max(5, repeat)))}")
        print(f"  INTERNAL index.key_at / rank                                              : {stats(timed(lambda: index.key_at(rows // 3), max(5, repeat)))}")

    cols = columns_for(ids)
    first = timed(lambda: fetch_window(evaluation, runtime, columns=cols, offset=0, limit=500), 1)
    print(f"  service fetch_window first (index warm; {len(cols)} columns x 500 rows)            : {first[0]:10.3f} ms")
    print(f"  service fetch_window sequential 500-row pages                            : {stats(timed(lambda: [fetch_window(evaluation, runtime, columns=cols, offset=o, limit=500) for o in range(500, 5500, 500)], max(3, repeat // 2)))} per 10 pages")
    print(f"  service fetch_window distant window (last 500 rows)                      : {stats(timed(lambda: fetch_window(evaluation, runtime, columns=cols, offset=max(0, rows - 500), limit=500), max(5, repeat)))}")
    print(f"  service resolve_range / resolve_nearest (absolute bounds)                : {stats(timed(lambda: resolve_range(evaluation, runtime, start=time_spec(lo), end=time_spec(hi)), max(5, repeat)))}  /  {stats(timed(lambda: resolve_nearest(evaluation, runtime, target=time_spec((lo + hi) // 2)), max(5, repeat)))}")
    return {"registry": registry, "runtime": runtime, "ids": ids, "limits": limits}


def membership_section(recordings: dict[str, np.ndarray], repeat: int) -> None:
    from app.services.workspace_registry import WorkspaceRegistry
    print("\n--- participant addition / removal and group-revision rebuild (benchmark fixture, scale 1) ---")
    registry = WorkspaceRegistry()
    load(registry, recordings)
    runtime = TableSyncRuntime(BIG)
    ids = list(recordings)
    six, seven = ids[:6], ids
    group = group_id_of(registry, ids[0])
    ev6 = evaluate(WS, group, six, registry, BIG)
    acquire_index(ev6, runtime).release()
    ev7 = evaluate(WS, group, seven, registry, BIG)
    t0 = time.perf_counter()
    acquire_index(ev7, runtime).release()
    print(f"  add the 7th participant (a new revision: the whole index is rebuilt)         : {(time.perf_counter() - t0) * 1000:9.1f} ms")
    ev6b = evaluate(WS, group, six, registry, BIG)
    t0 = time.perf_counter()
    acquire_index(ev6b, runtime).release()
    print(f"  remove it again (the 6-participant revision was replaced -> rebuilt)         : {(time.perf_counter() - t0) * 1000:9.1f} ms   entries cached now: {runtime.stats()['entries']} (one slot)")
    # a new earlier member changes the group origin: every relative key changes
    earlier = BASE - 5_000_000 + np.arange(30, dtype=np.int64) * 200_000                 # starts 5 ms before R1 and overlaps it: it becomes the group origin
    registry.add(make_active("E0", earlier, workspace_id=WS))
    group_id = group_id_of(registry, ids[0])
    ev_new = evaluate(WS, group_id, seven, registry, BIG)
    t0 = time.perf_counter()
    acquire_index(ev_new, runtime).release()
    print(f"  group-origin change (new group id {group_id}): full rebuild                      : {(time.perf_counter() - t0) * 1000:9.1f} ms")
    channel_change = timed(lambda: acquire_index(ev_new, runtime).release(), max(5, repeat))
    print(f"  channel-only change (no index work: a hit)                                  : {stats(channel_change)}")


def eviction_section() -> None:
    from app.services.workspace_registry import WorkspaceRegistry
    print("\n--- cache eviction under churn (DEFAULT limits: 64 MiB cache, 32 MiB workspace quota; 120 distinct groups of 2 x 60,000 rows) ---")
    registry = WorkspaceRegistry()
    for g in range(120):
        far = np.arange(60_000, dtype=np.int64) * 200_000
        registry.add(make_active(f"G{g}A", BASE + g * 10**13 + far, workspace_id=WS, analog={"VA": np.zeros(60_000)}))
        registry.add(make_active(f"G{g}B", BASE + g * 10**13 + far + 100_000, workspace_id=WS, analog={"VA": np.zeros(60_000)}))
    runtime = TableSyncRuntime(TableSyncLimits())
    plain, evicting = [], []
    for g in range(120):
        evaluation = evaluate(WS, f"G{g}A", [f"G{g}A", f"G{g}B"], registry, runtime.limits)
        before = runtime.stats()["lru_evictions"]
        t0 = time.perf_counter()
        acquire_index(evaluation, runtime).release()
        elapsed = (time.perf_counter() - t0) * 1000
        (evicting if runtime.stats()["lru_evictions"] > before else plain).append(elapsed)
    s = runtime.stats()
    print(f"  after 120 builds: {s['entries']} entries, {s['retained_bytes'] / 2**20:.1f} MiB retained (workspace quota {runtime.limits.workspace_quota_bytes / 2**20:.0f} MiB, cache cap {s['cache_cap_bytes'] / 2**20:.0f} MiB); "
          f"LRU evictions {s['lru_evictions']}; peak cached {s['peak_cached_bytes'] / 2**20:.1f} MiB; limits never exceeded: {s['peak_cached_bytes'] <= runtime.limits.workspace_quota_bytes}")
    print(f"  build of a group WITHOUT eviction ({len(plain)} builds): {stats(plain)}")
    print(f"  build of a group that EVICTED the least recently used entry ({len(evicting)} builds): {stats(evicting)}")
    evaluation = evaluate(WS, "G0A", ["G0A", "G0B"], registry, runtime.limits)
    t0 = time.perf_counter()
    lease = acquire_index(evaluation, runtime)
    print(f"  re-requesting an evicted group (state {lease.state}): {(time.perf_counter() - t0) * 1000:.1f} ms (a full rebuild)")
    lease.release()


def api_section(scale: int, repeat: int) -> None:
    print(f"\n--- API (complete HTTP responses, in-process TestClient, NO network) -- benchmark fixture scale {scale} ---")
    recordings = fixture_keys(scale)
    with TestClient(create_app(make_settings(BIG))) as client:
        # one-off framework warm-up (route / schema first use) is measured on its own, in a tiny group of another workspace, so that the figures below are the feature's
        tiny = {f"W{i}": np.arange(50, dtype=np.int64) * 200_000 + i * 50_000 for i in range(2)}
        load(client.app.state.workspace_registry, tiny, workspace="warm")
        t0 = time.perf_counter()
        client.post("/api/v1/workspaces/warm/table-groups/W0/eligibility", json={"participants": [
            {"source_id": s, "channels": [{"kind": "analog", "name": "VA"}]} for s in tiny]})
        print(f"  one-off first-request framework warm-up (tiny group, another workspace)  : {(time.perf_counter() - t0) * 1000:10.1f} ms   (excluded from the figures below)")
        print(f"  framework floor, GET /health (no work)                                  : {stats(timed(lambda: client.get('/health'), repeat))}")
        load(client.app.state.workspace_registry, recordings)
        ids = list(recordings)
        participants = [{"source_id": sid, "channels": [{"kind": "analog", "name": "VA"}, {"kind": "digital", "name": "D1"}]} for sid in ids]
        group = group_id_of(client.app.state.workspace_registry, ids[0])
        url = f"/api/v1/workspaces/{WS}/table-groups/{group}"
        t0 = time.perf_counter()
        first = client.post(url + "/eligibility", json={"participants": participants})
        cold_ms = (time.perf_counter() - t0) * 1000
        assert first.status_code == 200, first.text
        out = first.json()
        print(f"  POST eligibility (COLD: both gates + index build + timeline)           : {cold_ms:10.1f} ms   rows {out['timeline']['row_count']:,}   response {len(first.content):,} B")
        cols = [{"source_id": sid, "kind": k, "name": n} for sid in ids[:4] for k, n in (("analog", "VA"), ("digital", "D1"))]
        win_body = {"participant_ids": ids, "columns": cols, "offset": 0, "limit": 500, "expected_group_revision": out["tokens"]["revision"]}
        t0 = time.perf_counter()
        resp = client.post(url + "/window", json=win_body)
        first_window_ms = (time.perf_counter() - t0) * 1000
        print(f"  POST window FIRST ({len(cols)} columns x 500 rows, index already built)      : {first_window_ms:10.1f} ms   response {len(resp.content):,} B   [provisional target 500 ms: {'met' if cold_ms + first_window_ms < 500 else 'cold total not met'} for cold eligibility + first window = {cold_ms + first_window_ms:.0f} ms]")
        print(f"  POST window warm 500 rows (median)                                      : {stats(timed(lambda: client.post(url + '/window', json=win_body), repeat))}")
        independent = {"channels": [{"kind": "analog", "name": "VA"}, {"kind": "digital", "name": "D1"}], "offset": 0, "limit": 500}
        print(f"  [baseline] INDEPENDENT S3 table-window, one recording, 2 columns x 500  : {stats(timed(lambda: client.post(f'/api/v1/workspaces/{WS}/sources/{ids[0]}/table-window', json=independent), repeat))}")
        seq = timed(lambda: [client.post(url + "/window", json={**win_body, "offset": o}) for o in range(500, 5500, 500)], max(3, repeat // 2))
        print(f"  POST window 10 sequential pages                                         : {stats(seq)} per 10 pages")
        rows = out["timeline"]["row_count"]
        print(f"  POST window distant (last 500 rows)                                     : {stats(timed(lambda: client.post(url + '/window', json={**win_body, 'offset': max(0, rows - 500)}), repeat))}")
        big = {**win_body, "columns": cols, "limit": 2000}
        print(f"  POST window maximum page (2000 rows x {len(cols)} columns)                      : {stats(timed(lambda: client.post(url + '/window', json=big), max(3, repeat // 2)))}   response {len(client.post(url + '/window', json=big).content):,} B")
        lo, hi = out["timeline"]["key_min_ns"] + 10 * 10**9, out["timeline"]["key_min_ns"] + 20 * 10**9
        spec = lambda rel: dict(zip(("kind", "epoch_s", "frac_ns"), ("absolute", *divmod(BASE + rel, 10**9))))  # noqa: E731
        print(f"  POST range                                                              : {stats(timed(lambda: client.post(url + '/range', json={'participant_ids': ids, 'start': spec(lo), 'end': spec(hi)}), repeat))}")
        print(f"  POST nearest                                                            : {stats(timed(lambda: client.post(url + '/nearest', json={'participant_ids': ids, 'target': spec((lo + hi) // 2)}), repeat))}")
        print(f"  POST eligibility WARM (a cache hit, both gates re-run)                   : {stats(timed(lambda: client.post(url + '/eligibility', json={'participants': participants}), repeat))}")
        stat = client.app.state.table_sync.stats()
        print(f"  cache after the run: {stat['entries']} entry, {stat['retained_bytes'] / 2**20:.2f} MiB retained, hits {stat['hits']}, builds {stat['builds']}")


def _cold_group_client(limits: TableSyncLimits, groups: int = 4, members: int = 7, rows: int = 20_000):
    client = TestClient(create_app(make_settings(limits)))
    client.__enter__()
    ids_by_group = {}
    for g in range(groups):
        for sid, rel in workload_many(members, rows=rows).items():
            client.app.state.workspace_registry.add(make_active(f"{sid}_{g}", BASE + g * 10**14 + rel, workspace_id=WS, analog={"VA": np.zeros(len(rel))}))
        ids_by_group[g] = [f"P{i}_{g}" for i in range(members)]
    group_ids = {g: group_id_of(client.app.state.workspace_registry, ids[0]) for g, ids in ids_by_group.items()}
    return client, ids_by_group, group_ids


def _elig(client, group_id, ids):
    body = {"participants": [{"source_id": s, "channels": [{"kind": "analog", "name": "VA"}]} for s in ids]}
    return client.post(f"/api/v1/workspaces/{WS}/table-groups/{group_id}/eligibility", json=body)


def concurrency_section(repeat: int) -> None:
    print("\n--- concurrency (in-process TestClient, 8 client threads; 4 groups of 7 recordings x 20,000 rows) ---")
    # A. COLD builds of four groups at once: the build slots queue
    for max_builds in (1, 2):
        client, ids_by_group, group_ids = _cold_group_client(TableSyncLimits(max_builds=max_builds, queue_timeout_s=30, transient_budget_mb=512, cache_mb=256, max_entry_mb=64,
                                                                              workspace_quota_percent=100))
        latencies: list[float] = []
        statuses: list[int] = []
        guard = threading.Lock()

        def work(g):
            t0 = time.perf_counter()
            r = _elig(client, group_ids[g], ids_by_group[g])
            with guard:
                latencies.append((time.perf_counter() - t0) * 1000)
                statuses.append(r.status_code)
        t0 = time.perf_counter()
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(work, list(range(4)) * 2))
        wall = (time.perf_counter() - t0) * 1000
        st = client.app.state.table_sync.stats()
        print(f"  A. COLD eligibility+build of 4 groups (8 requests, 2 per group), max_builds={max_builds}: wall {wall:8.0f} ms   latency {stats(latencies)}   "
              f"statuses {sorted(set(statuses))}   builds {st['builds']}  single-flight waits {st['single_flight_waits']}  peak building {st['peak_building_bytes'] / 2**20:.1f} MiB")
        client.__exit__(None, None, None)
    # B. a tight queue timeout: the second group's request is refused (503 + Retry-After) while the first builds, and succeeds when retried
    client, ids_by_group, group_ids = _cold_group_client(TableSyncLimits(max_builds=1, queue_timeout_s=0.001, transient_budget_mb=512, cache_mb=256, max_entry_mb=64, workspace_quota_percent=100),
                                                          groups=2, rows=60_000)
    results: list = []

    def tight(g):
        r = _elig(client, group_ids[g], ids_by_group[g])
        results.append((r.status_code, r.headers.get("retry-after")))
    threads = [threading.Thread(target=tight, args=(g,)) for g in (0, 1)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    codes = sorted(c for c, _ in results)
    retried = _elig(client, group_ids[1], ids_by_group[1]).status_code
    st = client.app.state.table_sync.stats()
    print(f"  B. queue timeout 1 ms, one build slot, two cold groups at once: statuses {codes} (503 carries Retry-After {[h for c, h in results if c == 503]}); retried: {retried}; "
          f"busy refusals {st['busy_refusals']}; building bytes afterwards {st['building_bytes']} (released)")
    client.__exit__(None, None, None)
    # C. the SAME index requested cold by 16 threads at once: one build
    client, ids_by_group, group_ids = _cold_group_client(TableSyncLimits(queue_timeout_s=30, transient_budget_mb=512, cache_mb=256, max_entry_mb=64, workspace_quota_percent=100), groups=1)
    latencies, states = [], []
    guard = threading.Lock()

    def same(_):
        t0 = time.perf_counter()
        r = _elig(client, group_ids[0], ids_by_group[0])
        with guard:
            latencies.append((time.perf_counter() - t0) * 1000)
            states.append(r.json()["diagnostics"]["index_cache"])
    with ThreadPoolExecutor(16) as pool:
        list(pool.map(same, range(16)))
    st = client.app.state.table_sync.stats()
    print(f"  C. ONE group requested cold by 16 threads: builds {st['builds']} (index_cache built x{states.count('built')}, hit x{states.count('hit')}), single-flight waits {st['single_flight_waits']}   latency {stats(latencies)}")
    # D. warm windows over the four groups
    for g in range(1, 4):
        pass
    client.__exit__(None, None, None)
    client, ids_by_group, group_ids = _cold_group_client(BIG)
    for g in range(4):
        assert _elig(client, group_ids[g], ids_by_group[g]).status_code == 200
    latencies = []

    def warm(i):
        g = i % 4
        t0 = time.perf_counter()
        r = client.post(f"/api/v1/workspaces/{WS}/table-groups/{group_ids[g]}/window", json={
            "participant_ids": ids_by_group[g], "columns": [{"source_id": ids_by_group[g][0], "kind": "analog", "name": "VA"}], "offset": (i * 137) % 5000, "limit": 500})
        assert r.status_code == 200
        with guard:
            latencies.append((time.perf_counter() - t0) * 1000)
    t0 = time.perf_counter()
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(warm, range(160)))
    wall = time.perf_counter() - t0
    print(f"  D. WARM: 160 window requests across 4 groups: wall {wall * 1000:8.0f} ms  ({160 / wall:6.1f} requests/s)   latency {stats(latencies)}")
    client.__exit__(None, None, None)


def sample_peak(fn, interval: float = 0.002):
    """Run fn() and return (result, working set before, highest working set sampled DURING it) in MiB: isolates the peak of one operation."""
    before = process_memory_mb()[0]
    peak = [before]
    stop = threading.Event()

    def sampler():
        while not stop.is_set():
            peak[0] = max(peak[0], process_memory_mb()[0])
            time.sleep(interval)
    thread = threading.Thread(target=sampler, daemon=True)
    thread.start()
    try:
        result = fn()
    finally:
        stop.set()
        thread.join()
    peak[0] = max(peak[0], process_memory_mb()[0])
    return result, before, peak[0]


def memory_worker(scale: int) -> None:
    """Runs in a FRESH process per scale: what the feature adds to the process, separated from everything else."""
    from app.services.workspace_registry import WorkspaceRegistry
    start = process_memory_mb()[0]
    registry = WorkspaceRegistry()
    recordings = fixture_keys(scale)
    native_rows = sum(len(k) for k in recordings.values())
    _, before_load, peak_load = sample_peak(lambda: load(registry, recordings))
    loaded = process_memory_mb()[0]
    ids = list(recordings)
    limits = BIG
    evaluation = evaluate(WS, group_id_of(registry, ids[0]), ids, registry, limits)
    runtime = TableSyncRuntime(limits)
    lease, before_build, peak_build = sample_peak(lambda: acquire_index(evaluation, runtime))
    after_build = process_memory_mb()[0]
    retained = lease.entry.nbytes
    lease.release()
    index_cached = runtime.stats()["retained_bytes"]
    page, before_win, peak_win = sample_peak(lambda: fetch_window(evaluation, runtime, columns=columns_for(ids), offset=0, limit=2000))
    print(f"  x{scale:<3d} {native_rows:>10,} native rows | working set: fresh process+imports {start:7.0f} MiB -> after loading recordings {loaded:7.0f} MiB (+{loaded - start:6.0f}; "
          f"loading peaked at {peak_load:7.0f}) | BUILD peak {peak_build:7.0f} MiB = +{peak_build - before_build:6.1f} MiB over {before_build:.0f} before the build "
          f"(admission estimate {limits.build_bytes_per_row * native_rows / 2**20:7.1f} MiB), after the build +{after_build - before_build:6.1f} MiB (cached entry {retained / 2**20:6.1f} MiB) "
          f"| a 2000-row window adds {max(0.0, peak_win - before_win):5.1f} MiB (response {len(json.dumps(page.columns[0].values)) / 1024:5.0f} KiB for one column)")


def default_limits_matrix() -> None:
    from app.services.errors import TableSyncBusyError, TableSyncResourceLimitError
    from app.services.workspace_registry import WorkspaceRegistry
    d = TableSyncLimits()
    print(f"\n--- what the DEFAULT limits accept (cache {d.cache_mb} MiB, largest entry {d.max_entry_mb} MiB, working memory {d.transient_budget_mb} MiB at {d.build_bytes_per_row} B/row) ---")
    for scale in (1, 4, 8, 9, 10, 30):
        registry = WorkspaceRegistry()
        recordings = fixture_keys(scale)
        load(registry, recordings, rich=False)
        ids = list(recordings)
        evaluation = evaluate(WS, group_id_of(registry, ids[0]), ids, registry, d)
        runtime = TableSyncRuntime(d)
        rows = sum(len(k) for k in recordings.values())
        retained, peak = _estimates(evaluation, d)
        try:
            lease = acquire_index(evaluation, runtime)
            outcome = f"BUILT (index {lease.entry.nbytes / 2**20:.1f} MiB)"
            lease.release()
        except (TableSyncResourceLimitError, TableSyncBusyError) as exc:
            outcome = f"REFUSED {exc.code}: {exc.message[:110]}"
        print(f"  x{scale:<3d} {rows:>10,} participating rows: estimated retained {retained / 2**20:6.1f} MiB / working memory {peak / 2**20:6.1f} MiB -> {outcome}")


def fresh_process_first_request() -> None:
    """The first synchronised request a user makes after a restart: framework warm-up + cold eligibility + index build, in a fresh interpreter."""
    t_process = time.perf_counter()
    client = TestClient(create_app(make_settings(TableSyncLimits())))
    client.__enter__()
    recordings = fixture_keys(1)
    load(client.app.state.workspace_registry, recordings)
    ids = list(recordings)
    group = group_id_of(client.app.state.workspace_registry, ids[0])
    participants = [{"source_id": sid, "channels": [{"kind": "analog", "name": "VA"}, {"kind": "digital", "name": "D1"}]} for sid in ids]
    t0 = time.perf_counter()
    first = client.post(f"/api/v1/workspaces/{WS}/table-groups/{group}/eligibility", json=participants and {"participants": participants})
    first_ms = (time.perf_counter() - t0) * 1000
    t0 = time.perf_counter()
    window = client.post(f"/api/v1/workspaces/{WS}/table-groups/{group}/window", json={
        "participant_ids": ids, "columns": [{"source_id": ids[0], "kind": "analog", "name": "VA"}], "offset": 0, "limit": 500})
    window_ms = (time.perf_counter() - t0) * 1000
    print(f"  FIRST eligibility request of a fresh process (framework warm-up + both gates + index build, benchmark fixture): {first_ms:8.1f} ms   status {first.status_code}")
    print(f"  FIRST window after it (500 rows, 1 column): {window_ms:8.1f} ms   status {window.status_code}   => first synchronised view after a restart: {first_ms + window_ms:8.1f} ms (provisional target 500 ms)")
    client.__exit__(None, None, None)
    del t_process


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scales", type=int, nargs="*", default=[1, 10, 30])
    parser.add_argument("--repeat", type=int, default=7)
    parser.add_argument("--skip-api", action="store_true")
    parser.add_argument("--memory-worker", type=int, default=None, help="internal: measure one scale in this fresh process")
    parser.add_argument("--first-request-worker", action="store_true", help="internal: measure the first request of this fresh process")
    args = parser.parse_args()
    if args.memory_worker is not None:
        memory_worker(args.memory_worker)
        return
    if args.first_request_worker:
        fresh_process_first_request()
        return
    print("Table S5a-1 synchronised-table backend: PRODUCTION performance and resource validation (synthetic data, single process)")
    print(f"environment: {platform.system()} {platform.release()} {platform.machine()}, python {platform.python_version()}, numpy {np.__version__}, "
          f"{os.cpu_count()} logical CPUs; timings are medians of {args.repeat} runs unless stated; warm file cache; NO network, NO DEV measurement")
    print(benchmark.describe())
    defaults = TableSyncLimits()
    print(f"default limits (initial DEV values): cache {defaults.cache_mb} MiB, workspace quota {defaults.workspace_quota_percent}%, largest entry {defaults.max_entry_mb} MiB, "
          f"working memory {defaults.transient_budget_mb} MiB, {defaults.max_builds} build slot, build estimate {defaults.build_bytes_per_row} B/row; "
          f"the measurements below use the larger limits they state so that the large variants can be built at all")
    for scale in args.scales:
        internal_section(f"benchmark fixture x{scale}", fixture_keys(scale), args.repeat)
    print("\n=== process memory per scale, each in a FRESH process (working set sampled every 2 ms during the build) ===")
    import subprocess
    for scale in args.scales:
        out = subprocess.run([sys.executable, __file__, "--memory-worker", str(scale)], capture_output=True, text=True, check=True).stdout
        print("".join(line + "\n" for line in out.splitlines() if line.startswith("  x")), end="")
    default_limits_matrix()
    print("\n=== first request of a fresh process ===")
    out = subprocess.run([sys.executable, __file__, "--first-request-worker"], capture_output=True, text=True, check=True).stdout
    print("".join(line + "\n" for line in out.splitlines() if line.startswith("  FIRST")), end="")
    print("\n=== other workloads (scale-1 sized) ===")
    internal_section("DENSE coincidence (7 identical grids, every union row shared by all)", workload_dense(), args.repeat)
    internal_section("FULLY NON-COINCIDENT (7 interleaved grids)", workload_disjoint(), args.repeat)
    internal_section("IRREGULAR sampling (random gaps)", workload_irregular(), args.repeat)
    for members in (16, 32, 64):
        internal_section(f"MANY participants ({members} recordings of 8,000 rows)", workload_many(members), args.repeat)
    membership_section(fixture_keys(1), args.repeat)
    eviction_section()
    if not args.skip_api:
        for scale in (1, 10):
            api_section(scale, args.repeat)
        concurrency_section(args.repeat)
    working, peak = process_memory_mb()
    print(f"\nthis (long-running) process's working set at the end: {working:,.0f} MiB, peak {peak:,.0f} MiB -- it holds every fixture built above, so it BOUNDS the feature's share; "
          f"the per-scale figures from fresh processes above are the isolating ones")


if __name__ == "__main__":
    main()
