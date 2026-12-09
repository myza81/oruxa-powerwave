"""S5c-1 backend characterisation experiments (environment E1: the real application in process, no network). Run from `backend/tests` with
`PYTHONPATH=..`:  python -m table_s5c_bench.bench_backend <experiment> --out <evidence dir> [--commit <sha>]

Experiments: engine, latency, admission, concurrency, coldprocess.  Raw observations are JSONL in the evidence directory (outside the repository).
Every run is wrapped in the keep-awake guard and checks the safe-abort criteria between observations. Nothing here changes the application.
"""

from __future__ import annotations

import argparse
import gc
import json
import subprocess
import sys
import threading
import time
import tracemalloc
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from . import fixtures as F
from . import measure as M
from .harness import Harness, collect

W1A = dict(recordings=2, rows=50_001, rate_hz=5000.0, pattern="coincident", channels=3)          # BM-01: two-ended line fault, 6 columns
W1B = dict(recordings=4, rows=50_001, rate_hz=5000.0, pattern="partial", channels=6)             # BM-02 small busbar event, 24 columns
W2 = dict(recordings=8, rows=80_001, rate_hz=4000.0, pattern="partial", channels=10)             # BM-03 multi-substation, 80 columns
W3 = dict(recordings=24, rows=40_001, rate_hz=2000.0, pattern="partial", channels=7)             # major disturbance, 168 columns
W4C = dict(recordings=12, rows=20_001, rate_hz=2000.0, pattern="partial", channels=24)          # stress: 288 columns, beyond the 256-column request limit


def build_cases() -> dict:
    """name -> (Fixture, channels per member, label)"""
    return {
        "W1a": (F.shaped("W1a", **W1A), 3), "W1b": (F.shaped("W1b", **W1B), 6), "W2": (F.shaped("W2", **W2), 10), "W3": (F.shaped("W3", **W3), 7), "W4c": (F.shaped("W4c", **W4C), 24),
        "F0": (F.f0(), 4), "F1": (F.pinned_fixture(1, 4), 4), "F2": (F.pinned_fixture(2, 2), 2), "F3": (F.pinned_fixture(4, 2), 2),
    }


def _rec(out: Path, commit: str, name: str) -> M.Recorder:
    return M.Recorder(out / f"{name}.jsonl", commit=commit, environment="E1 in-process ASGI, local")


# ---- A. the union index itself --------------------------------------------------------------------------------------------------------

def exp_engine(out: Path, commit: str) -> None:
    from app.services.table_sync_union import UnionIndex
    rec = _rec(out, commit, "engine")
    plan = [("F0", F.f0(), 30), ("F1", F.pinned_fixture(1, 1), 30), ("F2", F.pinned_fixture(2, 1), 30), ("F3", F.pinned_fixture(4, 1), 20),
            ("F4", F.pinned_fixture(11, 1), 10), ("F5", F.pinned_fixture(22, 1), 5)]
    for name, fx, reps in plan:
        M.check_safety(name)
        keys = [m.keys for m in fx.members]
        times, nbytes = [], 0
        for r in range(reps):
            gc.collect()
            M.check_safety(name)
            index, ms = M.timed(UnionIndex, keys)
            times.append(ms)
            nbytes = index.nbytes
            assert index.rows == fx.union_rows() if r == 0 else True          # the union row count against numpy.union1d (independent)
            del index
        before = M.process_memory()["private_mib"]
        tracemalloc.start()
        index = UnionIndex(keys)
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        rec.write(benchmark="BM-05" if fx.native_rows > 400_000 else "BM-03", experiment="engine_build", fixture=name, fixture_id=fx.identity(), native_rows=fx.native_rows,
                  union_rows=index.rows, participants=len(fx.members), coincident_keys=index.coincident_keys, repetitions=reps, build_ms=times, retained_index_bytes=index.nbytes,
                  tracemalloc_peak_bytes=peak, peak_bytes_per_native_row=round(peak / fx.native_rows, 2), key_array_bytes=8 * fx.native_rows,
                  private_mib_before=before, private_mib_after=M.process_memory()["private_mib"], summary=M.summarise(times))
        print(name, fx.native_rows, index.rows, M.summarise(times)["median"], "peak B/row", round(peak / fx.native_rows, 2), flush=True)
        del index, keys
        collect()


# ---- B. API latency: cold / warm preparation, windows -------------------------------------------------------------------------------------

def _expected_union(fx: F.Fixture) -> np.ndarray:
    return F._union([m.keys for m in fx.members])


def _verify_window(fx: F.Fixture, channels: dict[str, list[str]], union: np.ndarray, body: dict, offset: int, limit: int) -> dict:
    """Independent check of one window: keys against numpy.union1d, values and missing cells against the pure value function."""
    want = union[offset:offset + limit]
    got = np.asarray(body["elapsed_ns"], dtype=np.int64)
    ok_keys = bool(np.array_equal(got, want))
    if got.shape != want.shape:
        return {"keys_exact": False, "values_exact": False, "returned": int(got.shape[0]), "expected": int(want.shape[0])}
    ok_vals = True
    by_id = {m.member_id: m for m in fx.members}
    for col in body["columns"]:
        member = by_id[col["source_id"]]
        pos = np.searchsorted(member.keys, want)
        present = (pos < member.rows) & (member.keys[np.minimum(pos, member.rows - 1)] == want)
        expect = F.value(member.member_id, int(col["name"][2:]), np.minimum(pos, member.rows - 1))
        values = col["values"]
        for i in range(len(want)):
            v = values[i]
            if present[i]:
                if v != expect[i]:
                    ok_vals = False
                    break
            elif v is not None:
                ok_vals = False
                break
    return {"keys_exact": ok_keys, "values_exact": ok_vals}


def exp_latency(out: Path, commit: str, only: list[str] | None = None) -> None:
    rec = _rec(out, commit, "latency")
    cases = build_cases()
    reps_cold = {"W1a": 50, "W1b": 50, "W2": 50, "W3": 20, "F0": 50, "F1": 30, "F2": 20, "F3": 20}
    for name, (fx, nch) in cases.items():
        if only and name not in only:
            continue
        M.check_safety(name)
        h = Harness()
        cols = h.register(fx, channels=nch)
        gid = h.group_of(next(iter(cols)))
        union = _expected_union(fx)
        n_cols = sum(len(v) for v in cols.values())
        meta = dict(fixture=name, fixture_id=fx.identity(), native_rows=fx.native_rows, union_rows=int(union.shape[0]), participants=len(cols), active_channels=n_cols)
        # C1: running backend, index absent
        cold = []
        for _ in range(reps_cold[name]):
            h.evict_workspace()
            before = h.stats()
            r, ms = M.timed(h.eligibility, gid, cols)
            after = h.stats()
            assert r.status_code == 200 and after["misses"] == before["misses"] + 1, "cold state not verified by the cache counters"
            cold.append(ms)
        rec.write(benchmark="cold_prepare", cache_condition="C1", repetitions=len(cold), ms=cold, summary=M.summarise(cold), counters=h.stats(), **meta)
        # C2: warm index
        warm = []
        for _ in range(100):
            before = h.stats()["hits"]
            r, ms = M.timed(h.eligibility, gid, cols)
            assert h.stats()["hits"] == before + 1
            warm.append(ms)
        rec.write(benchmark="warm_prepare", cache_condition="C2", repetitions=len(warm), ms=warm, summary=M.summarise(warm), **meta)
        # C5: channels changed, participants unchanged -> the same index (no build)
        subset = {sid: names[: max(1, len(names) // 2)] for sid, names in cols.items()}
        builds_before = h.stats()["builds"]
        r, ms = M.timed(h.eligibility, gid, subset)
        rec.write(benchmark="channel_only_change", cache_condition="C5", ms=ms, index_cache=r.json()["diagnostics"]["index_cache"], no_new_build=h.stats()["builds"] == builds_before, **meta)
        # windows: offsets x limits x column counts
        total = int(union.shape[0])
        for n_c in sorted({min(6, n_cols), min(24, n_cols), min(80, n_cols), min(256, n_cols)}):
            sel: dict[str, list[str]] = {}                     # round-robin over the participants, so at least two recordings take part
            for k in range(max(len(v) for v in cols.values())):
                for sid, names in cols.items():
                    if sum(len(v) for v in sel.values()) < n_c and k < len(names):
                        sel.setdefault(sid, []).append(names[k])
            sub_union = F._union([m.keys for m in fx.members if m.member_id in sel])      # the union depends on the PARTICIPANT set only
            total = int(sub_union.shape[0])
            builds0 = h.stats()['builds']
            h.window(gid, sel, offset=0, limit=1)                        # untimed: prepares the index of THIS participant set, so the timed windows are cache hits (C2)
            for limit in (100, 500, 2000):
                if limit * n_c > 250_000:
                    limit = max(1, 250_000 // n_c)
                for where, offset in (("start", 0), ("middle", max(0, total // 2)), ("end", max(0, total - limit))):
                    obs, size = [], 0
                    for rep in range(50):
                        r, ms = M.timed(h.window, gid, sel, offset=offset, limit=limit)
                        assert r.status_code == 200, (r.status_code, r.text[:200])
                        obs.append(ms)
                        size = len(r.content)
                        if rep == 0:
                            check = _verify_window(fx, sel, sub_union, r.json(), offset, limit)
                    rec.write(benchmark="window", cache_condition="C2", position=where, offset=offset, limit=limit, columns=n_c, window_participants=len(sel), window_union_rows=total, cells=limit * n_c, payload_bytes=size,
                              repetitions=len(obs), ms=obs, summary=M.summarise(obs), correctness=check, **meta)
        print(name, "cold", M.summarise(cold)["median"], "warm", M.summarise(warm)["median"], flush=True)
        h.close()
        del h, fx, union
        collect()


# ---- C. admission, estimates and refusals -------------------------------------------------------------------------------------------------

class _Sampler:
    """Samples this process's private memory every few ms while a build runs (peak above the starting point)."""

    def __init__(self) -> None:
        self.stop_flag = threading.Event()
        self.peak = 0.0
        self.base = 0.0

    def __enter__(self):
        self.base = M.process_memory()["private_mib"]
        self.peak = self.base

        def run():
            while not self.stop_flag.is_set():
                p = M.process_memory()["private_mib"]
                self.peak = max(self.peak, p)
                time.sleep(0.004)
        self.thread = threading.Thread(target=run, daemon=True)
        self.thread.start()
        return self

    def __exit__(self, *exc):
        self.stop_flag.set()
        self.thread.join()


def exp_admission(out: Path, commit: str) -> None:
    rec = _rec(out, commit, "admission")
    cases = [("F3", F.pinned_fixture(4, 1)), ("F4", F.pinned_fixture(11, 1)), ("F5", F.pinned_fixture(22, 1))]
    for total_m in (1.7, 1.9, 2.0, 2.05, 2.1, 2.2):         # two non-coincident recordings of equal size: a total of N participating native rows
        rows = int(total_m * 1e6) // 2
        cases.append((f"S2x{total_m}M", F.shaped(f"S{total_m}", recordings=2, rows=rows, rate_hz=5000.0, pattern="noncoincident", channels=1)))
    for name, fx in cases:
        M.check_safety(name)
        h = Harness()
        cols = h.register(fx, channels=1)
        gid = h.group_of(next(iter(cols)))
        r_assess = h.eligibility(gid, cols, build_index=False)
        estimate = r_assess.json().get("preparation_estimate") or r_assess.json().get("estimate")
        counters0 = h.stats()
        collect()
        with _Sampler() as s:
            r, ms = M.timed(h.eligibility, gid, cols)
        body = r.json()
        peak_delta = round(s.peak - s.base, 1)
        detail = body.get("detail") if isinstance(body, dict) else None
        rec.write(benchmark="BM-05", experiment="admission", fixture=name, fixture_id=fx.identity(), native_rows=fx.native_rows, status_code=r.status_code,
                  outcome="admitted" if r.status_code == 200 else (detail or {}).get("code", "error"), message=(detail or {}).get("message"), ms=ms,
                  estimate=estimate, process_private_peak_delta_mib=peak_delta, estimated_transient_mib=round(h.app.state.table_sync.limits.build_bytes_per_row * fx.native_rows / 2**20, 1),
                  counters_before=counters0, counters_after=h.stats(), index_bytes=(body.get("diagnostics") or {}).get("index_bytes") if r.status_code == 200 else None)
        # the application stays healthy: a small group still prepares afterwards
        small = F.shaped("small", recordings=2, rows=1001, rate_hz=1000.0, pattern="partial", channels=1)
        c2 = h.register(small, workspace="ws-after", prefix="after-", channels=1)
        g2 = h.group_of(next(iter(c2)), workspace="ws-after")
        ok = h.eligibility(g2, c2, workspace="ws-after")
        rec.write(experiment="admission_health_check", fixture=name, still_serving=ok.status_code == 200)
        print(name, fx.native_rows, r.status_code, (detail or {}).get("code"), "peak delta MiB", peak_delta, "health", ok.status_code, flush=True)
        h.close()
        del h, fx, cols
        collect()


# ---- D. concurrent workspaces ------------------------------------------------------------------------------------------------------------

def exp_concurrency(out: Path, commit: str) -> None:
    rec = _rec(out, commit, "concurrency")
    levels = [1, 2, 4, 8, 16]
    fx_cold = F.pinned_fixture(2, 2)        # about 0.46 M native rows: the work of one cold preparation
    for n in levels:
        M.check_safety(f"CT-{n}")
        h = Harness()
        cols_by_ws, gid_by_ws = {}, {}
        for i in range(n):
            ws = f"ws-{i:02d}"
            cols_by_ws[ws] = h.register(fx_cold, workspace=ws, channels=2, prefix=f"w{i:02d}-")
            gid_by_ws[ws] = h.group_of(next(iter(cols_by_ws[ws])), workspace=ws)

        def call(ws):
            return M.timed(h.eligibility, gid_by_ws[ws], cols_by_ws[ws], workspace=ws)

        for phase in ("cold", "warm"):
            if phase == "cold":
                for ws in cols_by_ws:
                    h.evict_workspace(ws)
            start = M.monotonic_ms()
            with ThreadPoolExecutor(max_workers=n) as pool:
                results = list(pool.map(call, list(cols_by_ws)))
            wall = M.monotonic_ms() - start
            codes = [r.status_code for r, _ in results]
            ms = [t for _, t in results]
            detail = [(r.json().get("detail") or {}).get("code") for r, _ in results if r.status_code != 200]
            rec.write(benchmark="BM-06", experiment="concurrent_workspaces", level=f"CT-{n:02d}", workspaces=n, phase=phase, wall_ms=wall, ms=ms, status_codes=codes,
                      refusal_codes=detail, summary=M.summarise(ms), counters=h.stats(), fixture_id=fx_cold.identity(), native_rows=fx_cold.native_rows)
            print(f"CT-{n:02d} {phase}: wall {wall:.0f} ms, max {max(ms):.0f} ms, codes {sorted(set(codes))}", flush=True)
        h.close()
        collect()
        time.sleep(1)

    # interference: window latency in workspace A while workspace B prepares a large group (single build slot)
    h = Harness()
    fa = F.pinned_fixture(1, 2)
    fb = F.pinned_fixture(4, 2)
    ca = h.register(fa, workspace="ws-a", channels=2, prefix="a-")
    cb = h.register(fb, workspace="ws-b", channels=2, prefix="b-")
    ga, gb = h.group_of(next(iter(ca)), workspace="ws-a"), h.group_of(next(iter(cb)), workspace="ws-b")
    h.eligibility(ga, ca, workspace="ws-a")
    quiet = [M.timed(h.window, ga, ca, offset=1000, limit=500, workspace="ws-a")[1] for _ in range(50)]
    busy_ms = []
    for _ in range(8):
        h.evict_workspace("ws-b")
        done = threading.Event()

        def prepare_b():
            h.eligibility(gb, cb, workspace="ws-b")
            done.set()
        t = threading.Thread(target=prepare_b)
        t.start()
        while not done.is_set():
            busy_ms.append(M.timed(h.window, ga, ca, offset=1000, limit=500, workspace="ws-a")[1])
        t.join()
    rec.write(benchmark="BM-06", experiment="interference", quiet_summary=M.summarise(quiet), during_other_workspace_cold_build_summary=M.summarise(busy_ms), quiet_ms=quiet, busy_ms=busy_ms,
              note="window requests of workspace A while workspace B builds a 0.92 M-row index (one build slot); in-process threads share one interpreter (GIL)")
    print("interference quiet median", M.summarise(quiet)["median"], "busy median", M.summarise(busy_ms)["median"], "max", max(busy_ms), flush=True)
    h.close()


# ---- E. cold process ----------------------------------------------------------------------------------------------------------------------

_COLD_CHILD = r"""
import sys, time, json
t0 = time.perf_counter()
sys.path.insert(0, ".."); sys.path.insert(0, ".")
from table_s5c_bench.harness import Harness
from table_s5c_bench import fixtures as F
t_import = time.perf_counter()
h = Harness()
t_app = time.perf_counter()
fx = F.pinned_fixture(1, 2)
cols = h.register(fx, channels=2)
t_reg = time.perf_counter()
gid = h.group_of(next(iter(cols)))
r = h.eligibility(gid, cols)
t_first = time.perf_counter()
print(json.dumps({"import_ms": (t_import - t0) * 1000, "app_create_ms": (t_app - t_import) * 1000, "load_recordings_ms": (t_reg - t_app) * 1000,
                  "first_prepare_ms": (t_first - t_reg) * 1000, "status": r.status_code, "index_cache": r.json()["diagnostics"]["index_cache"]}))
"""


def exp_coldprocess(out: Path, commit: str) -> None:
    rec = _rec(out, commit, "coldprocess")
    rows = []
    for _ in range(10):
        M.check_safety("coldprocess")
        proc = subprocess.run([sys.executable, "-W", "ignore", "-c", _COLD_CHILD], capture_output=True, text=True, cwd=str(Path(__file__).resolve().parents[1]),
                              env={**__import__("os").environ, "PYTHONPATH": ".."})
        line = [ln for ln in proc.stdout.splitlines() if ln.startswith("{")][-1]
        rows.append(json.loads(line))
    for key in ("import_ms", "app_create_ms", "load_recordings_ms", "first_prepare_ms"):
        rec.write(benchmark="BM-05", experiment="cold_process", phase=key, ms=[r[key] for r in rows], summary=M.summarise([r[key] for r in rows]), repetitions=10,
                  fixture="F1", fixture_id=F.pinned_fixture(1, 2).identity(), cache_condition="C0")
        print(key, M.summarise([r[key] for r in rows])["median"], flush=True)


# ---- F. alternative configuration (test-only, isolated; never the accepted defaults) ---------------------------------------------------

ALT_LIMITS = dict(cache_mb=1024, workspace_quota_percent=100, max_entry_mb=512, transient_budget_mb=1024)


def exp_altconfig(out: Path, commit: str) -> None:
    """What the large fixtures cost when the limits are enlarged in an isolated test process. Reported SEPARATELY: the defaults are not changed."""
    rec = _rec(out, commit, "altconfig")
    for name, scale, reps in (("F4", 11, 3), ("F5", 22, 3), ("F6", 44, 1)):
        M.check_safety(name)
        fx = F.pinned_fixture(scale, 1)
        h = Harness(**ALT_LIMITS)
        cols = h.register(fx, channels=1)
        gid = h.group_of(next(iter(cols)))
        union = _expected_union(fx)
        M.check_safety(name)
        times, peaks = [], []
        for _ in range(reps):
            h.evict_workspace()
            collect()
            with _Sampler() as sampler:
                r, ms = M.timed(h.eligibility, gid, cols)
            assert r.status_code == 200, (r.status_code, r.text[:200])
            times.append(ms)
            peaks.append(round(sampler.peak - sampler.base, 1))
            M.check_safety(name)
        diag = r.json()["diagnostics"]
        checks = []
        total = int(union.shape[0])
        for offset in (0, total // 2, total - 500):
            r2, ms2 = M.timed(h.window, gid, cols, offset=offset, limit=500)
            checks.append({"offset": offset, "ms": ms2, "payload_bytes": len(r2.content), **_verify_window(fx, cols, union, r2.json(), offset, 500)})
        rec.write(benchmark="BM-05", experiment="alt_configuration", limits=ALT_LIMITS, fixture=name, fixture_id=fx.identity(), native_rows=fx.native_rows, union_rows=total,
                  cold_prepare_ms=times, summary=M.summarise(times), process_private_peak_delta_mib=peaks, index_bytes=diag["index_bytes"], windows=checks, counters=h.stats())
        print(name, fx.native_rows, "prepare ms", [round(t) for t in times], "peak MiB", peaks, "index MiB", round(diag["index_bytes"] / 2**20, 1), "windows ok", all(c["keys_exact"] and c["values_exact"] for c in checks), flush=True)
        h.close()
        del h, fx, union, cols
        collect()


def exp_floor(out: Path, commit: str) -> None:
    """The cost of one request through the in-process harness itself (a trivial endpoint): the floor under every latency figure of this slice."""
    rec = _rec(out, commit, "floor")
    h = Harness()
    h.client.get("/health")
    obs = [M.timed(h.client.get, "/health")[1] for _ in range(300)]
    rec.write(benchmark="harness_floor", experiment="health_request", repetitions=len(obs), ms=obs, summary=M.summarise(obs))
    print("floor", M.summarise(obs))
    h.close()


# ---- G. backend lifecycle and cache pressure ----------------------------------------------------------------------------------------------

def exp_lifecycle(out: Path, commit: str) -> None:
    """Repeated prepare / remove / reset cycles through the real routes: the cache must return to empty, nothing may accumulate, process memory must stay bounded."""
    rec = _rec(out, commit, "lifecycle")
    h = Harness()
    fx = F.pinned_fixture(1, 2)
    samples = []
    ws = "ws-life"
    cycles = 300
    for i in range(cycles):
        cols = h.register(fx, workspace=ws, channels=2, prefix=f"c{i}-")
        gid = h.group_of(next(iter(cols)), workspace=ws)
        r = h.eligibility(gid, cols, workspace=ws)
        assert r.status_code == 200
        h.window(gid, cols, offset=1000, limit=200, workspace=ws)
        stats_mid = h.stats()
        assert stats_mid["entries"] == 1 and stats_mid["workspace_bytes"].get(ws, 0) > 0
        if i % 3 == 2:
            d = h.client.delete(f"/api/v1/workspaces/{ws}")                                   # a workspace reset
            assert d.status_code == 204
        else:
            for sid in cols:
                d = h.client.delete(f"/api/v1/workspaces/{ws}/sources/{sid}")                   # source removal, one by one
                assert d.status_code == 204, d.text
        stats_end = h.stats()
        assert stats_end["entries"] == 0 and not stats_end["workspace_bytes"].get(ws), stats_end      # the index went with its recording / workspace
        if i % 25 == 24:
            collect()
            M.check_safety("lifecycle")
            samples.append({"cycle": i + 1, "private_mib": M.process_memory()["private_mib"], "working_set_mib": M.process_memory()["working_set_mib"], "entries": stats_end["entries"],
                            "lifecycle_evictions": stats_end["lifecycle_evictions"], "orphan_bytes": stats_end["orphan_bytes"], "building_bytes": stats_end["building_bytes"]})
    xs = [s["cycle"] for s in samples]
    ys = [s["private_mib"] for s in samples]
    slope = float(np.polyfit(xs, ys, 1)[0]) if len(xs) > 2 else None
    rec.write(benchmark="BM-06", experiment="backend_lifecycle", cycles=cycles, samples=samples, private_mib_slope_per_cycle=slope, final_counters=h.stats(), fixture_id=fx.identity(),
              note="every cycle: register a seven-recording group, prepare, one window, then remove its sources one by one (two of three cycles) or reset the workspace (one of three)")
    print("lifecycle: private MiB first", ys[0], "last", ys[-1], "slope/cycle", slope, "entries", h.stats()["entries"], flush=True)
    h.close()


def exp_pressure(out: Path, commit: str) -> None:
    """Cache pressure under the defaults: many groups of one workspace (quota), many workspaces (global cap), LRU eviction, nothing above the cap."""
    rec = _rec(out, commit, "pressure")
    h = Harness()
    fx = F.pinned_fixture(4, 1)                                                              # a 0.92 M-row group: retains about 7.4 MiB
    peak = {"retained": 0}
    rows = []
    for w in range(12):                                                                       # 12 workspaces, each its own group
        ws = f"ws-p{w:02d}"
        cols = h.register(fx, workspace=ws, channels=1, prefix=f"w{w}-")
        gid = h.group_of(next(iter(cols)), workspace=ws)
        r = h.eligibility(gid, cols, workspace=ws)
        st = h.stats()
        peak["retained"] = max(peak["retained"], st["retained_bytes"])
        rows.append({"workspace": ws, "status": r.status_code, "entries": st["entries"], "retained_mib": round(st["retained_bytes"] / 2**20, 2), "lru_evictions": st["lru_evictions"], "slot_evictions": st["slot_evictions"]})
        assert st["retained_bytes"] <= st["cache_cap_bytes"], st
    # a returning workspace after eviction rebuilds (a counter-proven C1), never fails
    rebuild = []
    for w in (0, 1, 11):
        ws = f"ws-p{w:02d}"
        sources = [s for s in h.app.state.workspace_registry.list_for_workspace(ws)]
        cols = {s.metadata.source_id: ["CH00"] for s in sources}
        gid = h.group_of(next(iter(cols)), workspace=ws)
        b = h.stats()["builds"]
        r, ms = M.timed(h.eligibility, gid, cols, workspace=ws)
        rebuild.append({"workspace": ws, "status": r.status_code, "built_again": h.stats()["builds"] > b, "ms": ms})
    rec.write(benchmark="BM-06", experiment="cache_pressure", cap_mib=h.stats()["cache_cap_bytes"] / 2**20, peak_retained_mib=peak["retained"] / 2**20, steps=rows, rebuild=rebuild, final_counters=h.stats(), fixture_id=fx.identity())
    print("pressure: peak retained MiB", round(peak["retained"] / 2**20, 2), "cap", h.stats()["cache_cap_bytes"] / 2**20, "lru", h.stats()["lru_evictions"], "entries", h.stats()["entries"], flush=True)
    h.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("experiment", choices=["engine", "latency", "admission", "concurrency", "coldprocess", "altconfig", "floor", "lifecycle", "pressure"])
    parser.add_argument("--out", required=True)
    parser.add_argument("--commit", default="unknown")
    parser.add_argument("--only", nargs="*")
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    started = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    with M.keep_awake():
        if args.experiment == "latency":
            exp_latency(out, args.commit, args.only)
        else:
            {"engine": exp_engine, "admission": exp_admission, "concurrency": exp_concurrency, "coldprocess": exp_coldprocess, "altconfig": exp_altconfig, "floor": exp_floor, "lifecycle": exp_lifecycle, "pressure": exp_pressure}[args.experiment](out, args.commit)
    (out / f"{args.experiment}.run.json").write_text(json.dumps({"started": started, "finished": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "host": M.host_memory(), "commit": args.commit}), encoding="utf-8")


if __name__ == "__main__":
    main()
