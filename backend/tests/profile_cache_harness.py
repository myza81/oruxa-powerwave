"""Shared-cache concurrency harness (S5a-1 closure): drives the S3 axis-profile cache (`table_data_service._profile_for`) from many threads through every
caller the application has -- the independent Table services (`build_time_info`, `fetch_table_window`, `resolve_table_range`, `resolve_table_nearest`)
and the synchronised path (`evaluate`, `read_timeline`, `fetch_window`) -- with a 1 microsecond interpreter switch interval, so that a thread switch inside
the cache's pruning loop is likely. Synthetic recordings only; nothing here knows how the cache is protected.
"""

from __future__ import annotations

import random
import sys
import threading
import time
from collections import Counter

import numpy as np

from app.config import TableSyncLimits
from app.services import table_data_service
from app.services.table_data_service import TableSignalRequest, build_time_info, fetch_table_window
from app.services.table_sync_cache import TableSyncRuntime
from app.services.table_sync_service import SyncColumnRequest, evaluate, fetch_window, read_timeline
from app.services.table_time_service import TableTimeSpec, resolve_table_nearest, resolve_table_range
from app.services.workspace_registry import WorkspaceRegistry
from table_s5_oracle.production_bridge import make_active

BASE = 1_772_791_500 * 10**9
MS = 10**6


def pairs(workspace: str, groups: int, rows: int = 120, registry: WorkspaceRegistry | None = None) -> tuple[WorkspaceRegistry, list[tuple[str, str]]]:
    """`groups` overlapping pairs (A_i, B_i) far apart in time: each pair is one authoritative group. 2 x groups recordings = 2 x groups cached profiles."""
    registry = registry or WorkspaceRegistry()
    ids = []
    for g in range(groups):
        origin = BASE + g * 10**14
        a, b = f"A{g}", f"B{g}"
        registry.add(make_active(a, [origin + i * MS for i in range(rows)], workspace_id=workspace, analog={"VA": np.arange(rows, dtype=float)}))
        registry.add(make_active(b, [origin + (rows // 2 + i) * MS for i in range(rows)], workspace_id=workspace, analog={"VA": np.arange(rows, dtype=float) * 2}))
        ids.append((a, b))
    return registry, ids


def stress(operations, *, threads: int, iterations: int, switch_interval: float = 1e-6, seed: int = 1) -> dict:
    """Run `operations` (callables taking a random.Random) round-robin from `threads` threads, `iterations` calls each. -> operations, error counter, wall."""
    errors: Counter = Counter()
    guard = threading.Lock()
    done = [0]

    def worker(n: int) -> None:
        rng = random.Random(seed * 1000 + n)
        for i in range(iterations):
            try:
                operations[(n + i) % len(operations)](rng)
            except BaseException as exc:                     # noqa: BLE001 - every failure is counted and reported
                with guard:
                    errors[type(exc).__name__ + ": " + str(exc)[:70]] += 1
            with guard:
                done[0] += 1
    previous = sys.getswitchinterval()
    sys.setswitchinterval(switch_interval)
    started = time.perf_counter()
    try:
        pool = [threading.Thread(target=worker, args=(n,)) for n in range(threads)]
        [t.start() for t in pool]
        [t.join(300) for t in pool]
    finally:
        sys.setswitchinterval(previous)
    return {"operations": done[0], "errors": errors, "error_count": sum(errors.values()), "wall_s": time.perf_counter() - started,
            "alive": sum(t.is_alive() for t in pool)}


# ---- operations ---------------------------------------------------------------------------------------------------------------------------------

def independent_ops(registry: WorkspaceRegistry, workspace: str, ids: list[tuple[str, str]]):
    actives = {sid: registry.get(workspace, sid) for pair in ids for sid in pair}
    names = list(actives)

    def profile(rng):
        build_time_info(actives[rng.choice(names)])

    def window(rng):
        fetch_table_window(actives[rng.choice(names)], channels=[TableSignalRequest("analog", "VA")], offset=0, limit=5)

    def rng_op(rng):
        a = actives[rng.choice(names)]
        info = build_time_info(a)
        epoch, frac = info.origin_epoch_s, info.origin_frac_ns
        resolve_table_range(a, start=TableTimeSpec("absolute", epoch, frac), end=TableTimeSpec("absolute", epoch + 1, frac))

    def nearest(rng):
        a = actives[rng.choice(names)]
        info = build_time_info(a)
        resolve_table_nearest(a, target=TableTimeSpec("absolute", info.origin_epoch_s, info.origin_frac_ns))
    return [profile, window, rng_op, nearest]


def synchronised_ops(registry: WorkspaceRegistry, workspace: str, ids: list[tuple[str, str]], runtime: TableSyncRuntime):
    def evaluation(rng):
        a, b = rng.choice(ids)
        assert evaluate(workspace, a, [a, b], registry, runtime.limits, epoch=runtime.cache.epoch(workspace)).status == "eligible"

    def window(rng):
        a, b = rng.choice(ids)
        ev = evaluate(workspace, a, [a, b], registry, runtime.limits, epoch=runtime.cache.epoch(workspace))
        fetch_window(ev, runtime, columns=[SyncColumnRequest(a, "analog", "VA"), SyncColumnRequest(b, "analog", "VA")], offset=0, limit=20)

    def timeline(rng):
        a, b = rng.choice(ids)
        read_timeline(evaluate(workspace, a, [a, b], registry, runtime.limits, epoch=runtime.cache.epoch(workspace)), runtime)
    return [evaluation, window, timeline]


def reset_profile_cache() -> None:
    lock = getattr(table_data_service, "_PROFILE_LOCK", None)
    if lock is not None:
        with lock:
            table_data_service._PROFILE_CACHE.clear()
    else:
        table_data_service._PROFILE_CACHE.clear()


def default_runtime() -> TableSyncRuntime:
    return TableSyncRuntime(TableSyncLimits())
