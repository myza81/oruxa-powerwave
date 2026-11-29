"""RMS Waveform Toggle R3 -- benchmark of the RMS display's cache and resource governor under the approved initial DEV limits.

A standalone script, NOT a pytest test (never collected by the regression run). Run from `backend/`:

    python tests/perf/rms_display_benchmark.py run [--cpus 2] [--json out.json]

WHAT THE NUMBERS ARE. They are WORKSTATION figures: this process, on this machine, with the approved DEV limits (`RmsDisplayLimits()`),
optionally pinned to the first N logical CPUs (`--cpus 2` emulates the DEV VPS's two vCPU in core count ONLY: the clock, the cache sizes
and the memory subsystem are the workstation's, and no memory limit is imposed). They are not DEV VPS measurements and must be quoted as
"workstation, 2 cores pinned". Memory is reported as peak working set / peak RSS (`tests/perf/mem_probe.py`), measured in isolated
processes (a high-water mark is meaningless in a process that already did other work).

What is measured: the first activation, cached, and return latency; the cost and memory of a pane's channels; concurrency (16 callers
for one key, and different keys against the single compute slot); eligibility batches and its in-flight limit; cache fill, LRU eviction
and memory recovery; the responsiveness of an ordinary waveform request while an RMS computation runs; and whether the admission
estimates cover the allocation actually measured on the real, DataFrame-backed path.
"""

from __future__ import annotations

import argparse
import ctypes
import json
import os
import statistics
import subprocess
import sys
import threading
import time
from dataclasses import replace
from pathlib import Path

import numpy as np

BACKEND = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND))
sys.dont_write_bytecode = True

from app.config import RmsDisplayLimits, Settings                                    # noqa: E402
from app.domain.calculated_channel import ChannelRef                                 # noqa: E402
from app.main import create_app                                                      # noqa: E402
from app.services.errors import RmsBusyError                                         # noqa: E402
from app.services.rms_governor import assess_admission                               # noqa: E402
from app.services.rms_series_service import RmsDisplayRuntime                        # noqa: E402
from tests.perf.mem_probe import peak_bytes                                          # noqa: E402
from tests.rms_baseline_scenarios import WS, build_source                            # noqa: E402

LIMITS = RmsDisplayLimits()
FS = 5000.0


def pin_cpus(count: int) -> None:
    if os.name == "nt":
        kernel32 = ctypes.windll.kernel32
        kernel32.SetProcessAffinityMask(kernel32.GetCurrentProcess(), (1 << count) - 1)
    else:
        os.sched_setaffinity(0, set(range(count)))


def current_rss() -> int:
    if os.name == "nt":
        class Counters(ctypes.Structure):
            _fields_ = [("cb", ctypes.c_ulong), ("PageFaultCount", ctypes.c_ulong), ("PeakWorkingSetSize", ctypes.c_size_t),
                        ("WorkingSetSize", ctypes.c_size_t), ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPagedPoolUsage", ctypes.c_size_t), ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaNonPagedPoolUsage", ctypes.c_size_t), ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]
        from ctypes import wintypes
        kernel32, psapi = ctypes.WinDLL("kernel32", use_last_error=True), ctypes.WinDLL("psapi", use_last_error=True)
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
        psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
        counters = Counters()
        counters.cb = ctypes.sizeof(Counters)
        if not psapi.GetProcessMemoryInfo(kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
            raise OSError(ctypes.get_last_error(), "GetProcessMemoryInfo failed")
        return int(counters.WorkingSetSize)
    with open("/proc/self/statm") as handle:
        return int(handle.read().split()[1]) * os.sysconf("SC_PAGE_SIZE")


def timebase(n: int, irregular: bool) -> np.ndarray:
    if not irregular:
        return np.arange(n) / FS
    half = n // 2
    return np.concatenate([np.arange(half) / FS, half / FS + np.arange(n - half) / 2000.0])


def make_world(n: int, irregular: bool, channels: int = 1, source_id: str = "src1"):
    from app.services.workspace_registry import WorkspaceRegistry
    from app.services.calculated_channel_registry import CalculatedChannelRegistry
    t = timebase(n, irregular)
    extra = {f"V{i}": 141.4 * np.sin(2 * np.pi * (50.0 + i * 0.01) * t) for i in range(1, channels)}
    source = build_source(source_id, t, 141.4 * np.sin(2 * np.pi * 50.0 * t), extra_channels=extra)
    sources, calcs = WorkspaceRegistry(), CalculatedChannelRegistry()
    sources.add(source)
    return sources, calcs, t, ["VA"] + list(extra)


def ref(channel: str, source_id: str = "src1") -> ChannelRef:
    return ChannelRef(kind="source", source_id=source_id, channel_name=channel)


def lease(runtime, sources, calcs, channel, workspace=WS, source_id="src1", f=50.0):
    return runtime.series_service.lease_series(workspace, ref(channel, source_id), f, source_registry=sources, calc_registry=calcs)


def ms(seconds: float) -> float:
    return round(seconds * 1000.0, 1)


def percentile(values, q):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(round(q * (len(ordered) - 1))))]


# --------------------------------------------------------------------------------------- isolated-process cases (one per call)
def case_single(kind: str, n: int) -> dict:
    """First activation, cached and the memory of the REAL service path on DataFrame-backed samples, in a fresh process."""
    sources, calcs, t, channels = make_world(n, kind == "irregular")
    runtime = RmsDisplayRuntime(LIMITS)
    before = peak_bytes()
    t0 = time.perf_counter()
    first = lease(runtime, sources, calcs, "VA")
    first_s = time.perf_counter() - t0
    first.release()
    peak_delta = peak_bytes() - before
    t0 = time.perf_counter()
    lease(runtime, sources, calcs, "VA").release()
    cached_s = time.perf_counter() - t0
    admission = assess_admission(t, LIMITS)
    return {"kind": kind, "samples": n, "first_ms": ms(first_s), "cached_ms": ms(cached_s), "peak_delta_MB": round(peak_delta / 1e6, 1),
            "measured_bytes_per_sample": round(peak_delta / n, 1), "admission_spacing": admission.spacing.value,
            "reserved_MB": round(admission.reserve_bytes / 1e6, 1), "estimate_bytes_per_sample": admission.reserve_bytes // n,
            "estimate_covers_measured": admission.reserve_bytes >= peak_delta, "retained_MB": round(admission.retained_bytes / 1e6, 2)}


def run_isolated(*args) -> dict:
    out = subprocess.run([sys.executable, "-W", "ignore", str(Path(__file__)), "case", *map(str, args)], capture_output=True, text=True,
                         env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"), cwd=BACKEND)
    if out.returncode:
        raise RuntimeError(out.stderr[-2000:])
    return json.loads(out.stdout.strip().splitlines()[-1])


# --------------------------------------------------------------------------------------- in-process scenarios
def scenario_pane(n: int = 561_737, channels: int = 6) -> dict:
    sources, calcs, _, names = make_world(n, False, channels)
    runtime = RmsDisplayRuntime(LIMITS)
    first = []
    for name in names:
        t0 = time.perf_counter()
        lease(runtime, sources, calcs, name).release()
        first.append(time.perf_counter() - t0)
    cached = []
    for name in names:
        t0 = time.perf_counter()
        lease(runtime, sources, calcs, name).release()
        cached.append(time.perf_counter() - t0)
    stats = runtime.stats()
    return {"channels": channels, "samples_per_channel": n, "first_total_ms": ms(sum(first)), "first_each_ms": [ms(x) for x in first],
            "cached_total_ms": ms(sum(cached)), "retained_MB": round(stats["series_cache"]["bytes"] / 1e6, 1),
            "cache_hits": stats["series_cache"]["hits"], "computations": stats["series_service"]["computations"]}


def scenario_sixteen_callers(n: int = 561_737) -> dict:
    sources, calcs, _, _ = make_world(n, False)
    runtime = RmsDisplayRuntime(LIMITS)
    outcomes, lock, barrier = {"served": 0, "busy": 0}, threading.Lock(), threading.Barrier(16)

    def call():
        barrier.wait()
        try:
            lease(runtime, sources, calcs, "VA").release()
            key = "served"
        except RmsBusyError:
            key = "busy"
        with lock:
            outcomes[key] += 1

    threads = [threading.Thread(target=call) for _ in range(16)]
    t0 = time.perf_counter()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    wall = time.perf_counter() - t0
    stats = runtime.stats()
    return {"callers": 16, "samples": n, **outcomes, "computations": stats["series_service"]["computations"], "wall_ms": ms(wall),
            "busy_refusals": stats["governor"]["busy_refusals"], "reserved_after": stats["governor"]["reserved_bytes"]}


def scenario_different_keys(n: int = 561_737, channels: int = 8) -> dict:
    sources, calcs, _, names = make_world(n, False, channels)
    runtime = RmsDisplayRuntime(LIMITS)
    served, busy, lock = [0], [0], threading.Lock()

    def call(name):
        try:
            lease(runtime, sources, calcs, name).release()
            with lock:
                served[0] += 1
        except RmsBusyError:
            with lock:
                busy[0] += 1

    threads = [threading.Thread(target=call, args=(name,)) for name in names]
    t0 = time.perf_counter()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    wall = time.perf_counter() - t0
    sequential = RmsDisplayRuntime(LIMITS)
    t0 = time.perf_counter()
    for name in names:
        lease(sequential, sources, calcs, name).release()
    return {"channels": channels, "samples": n, "served": served[0], "busy": busy[0], "concurrent_wall_ms": ms(wall),
            "sequential_wall_ms": ms(time.perf_counter() - t0), "compute_slots": LIMITS.max_concurrency,
            "computations": runtime.stats()["series_service"]["computations"]}


def scenario_cache_fill(n: int = 561_737, one_workspace: bool = True) -> dict:
    """40 series of `n` samples. `one_workspace=True`: they all belong to one workspace, so the 50% quota is what limits them; False: one
    workspace each, so the global 128 MiB cap is."""
    import gc
    from app.services.workspace_registry import WorkspaceRegistry
    from app.services.calculated_channel_registry import CalculatedChannelRegistry
    sources, calcs = WorkspaceRegistry(), CalculatedChannelRegistry()
    t = timebase(n, False)
    keys = []
    for i in range(40):
        source = build_source(f"s{i}", t, 141.4 * np.sin(2 * np.pi * 50.0 * t + i))
        workspace = WS if one_workspace else f"w{i}"
        source.metadata.workspace_id = workspace
        sources.add(source)
        keys.append((workspace, f"s{i}"))
    runtime = RmsDisplayRuntime(LIMITS)
    gc.collect()
    rss_before = current_rss()
    for workspace, source_id in keys:
        lease(runtime, sources, calcs, "VA", workspace=workspace, source_id=source_id).release()
    stats = runtime.stats()["series_cache"]
    gc.collect()
    rss_full = current_rss()
    for workspace in {w for w, _ in keys}:
        runtime.evict_workspace(workspace)
    gc.collect()
    return {"layout": "one workspace (quota-limited)" if one_workspace else "one workspace per series (cap-limited)", "series_of_samples": n,
            "series_requested": len(keys), "entries_kept": stats["entries"], "lru_evictions": stats["lru_evictions"],
            "cache_MB": round(stats["bytes"] / 1e6, 1), "cap_MB": round(LIMITS.cache_bytes / 1e6, 1), "quota_MB": round(LIMITS.workspace_quota_bytes / 1e6, 1),
            "rss_growth_to_full_MB": round((rss_full - rss_before) / 1e6, 1), "rss_growth_after_eviction_MB": round((current_rss() - rss_before) / 1e6, 1),
            "entries_after_eviction": runtime.stats()["series_cache"]["entries"]}


def scenario_eligibility(n: int = 561_737) -> dict:
    from app.services.nominal_frequency_access import NominalFrequencyAccess
    from app.services.nominal_frequency_registry import NominalFrequencyRegistry
    from app.services.rms_display_service import evaluate_rms_display_eligibility
    sources, calcs, _, names = make_world(n, False, 64)
    access = NominalFrequencyAccess(sources, NominalFrequencyRegistry(), manual_override_enabled=False)
    runtime = RmsDisplayRuntime(LIMITS)
    refs = [ref(name) for name in names]

    def batch():
        return evaluate_rms_display_eligibility(WS, refs, source_registry=sources, calc_registry=calcs, frequency_access=access, runtime=runtime)

    t0 = time.perf_counter()
    cold = batch()
    cold_s = time.perf_counter() - t0
    t0 = time.perf_counter()
    warm = batch()
    warm_s = time.perf_counter() - t0
    outcomes, lock = {"ok": 0, "busy": 0}, threading.Lock()
    fresh = RmsDisplayRuntime(LIMITS)

    def concurrent_call():
        try:
            evaluate_rms_display_eligibility(WS, refs[:16], source_registry=sources, calc_registry=calcs, frequency_access=access, runtime=fresh)
            key = "ok"
        except RmsBusyError:
            key = "busy"
        with lock:
            outcomes[key] += 1

    threads = [threading.Thread(target=concurrent_call) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return {"channels": 64, "samples_per_channel": n, "cold_ms": ms(cold_s), "warm_ms": ms(warm_s), "all_eligible": all(r.decision.eligible for r in cold),
            "same_when_warm": [r.decision for r in cold] == [r.decision for r in warm], "step_cache": runtime.step_cache.stats()["hits"],
            "four_concurrent_requests_with_two_slots": outcomes, "reserved_after": fresh.governor.stats()["reserved_bytes"]}


def scenario_responsiveness(n: int, irregular: bool) -> dict:
    """Latency of an ordinary waveform request (the real endpoint, through the app) idle versus while an RMS computation runs."""
    settings = Settings(environment="development", storage_type="local", storage_path=str(Path(os.environ.get("TEMP", ".")) / "rms_bench"),
                        cors_origins=("http://localhost:8101",), database_url=None, max_event_upload_size_mb=100, git_sha="local", version="local")
    from fastapi.testclient import TestClient
    t = timebase(n, irregular)
    source = build_source("src1", t, 141.4 * np.sin(2 * np.pi * 50.0 * t), extra_channels={"VB": np.cos(t)})
    probe_t = timebase(561_737, False)
    probe = build_source("probe", probe_t, np.sin(probe_t))
    with TestClient(create_app(settings)) as client:
        client.app.state.workspace_registry.add(source)
        client.app.state.workspace_registry.add(probe)
        url = f"/api/v1/workspaces/{WS}/sources/probe/waveform"
        client.get(url, params={"channel_name": "VA"})

        def sample(count):
            out = []
            for _ in range(count):
                t0 = time.perf_counter()
                assert client.get(url, params={"channel_name": "VA"}).status_code == 200
                out.append(time.perf_counter() - t0)
            return out

        idle = sample(40)
        runtime = client.app.state.rms_display
        done = threading.Event()
        started = threading.Event()

        def compute():
            started.set()
            lease(runtime, client.app.state.workspace_registry, client.app.state.calculated_channel_registry, "VA").release()
            done.set()

        worker = threading.Thread(target=compute)
        worker.start()
        started.wait()
        busy = []
        while not done.is_set():
            t0 = time.perf_counter()
            assert client.get(url, params={"channel_name": "VA"}).status_code == 200
            busy.append(time.perf_counter() - t0)
        worker.join()
    return {"rms_samples": n, "rms_path": "irregular" if irregular else "uniform", "probe_samples": 561_737,
            "idle_p50_ms": ms(statistics.median(idle)), "idle_p95_ms": ms(percentile(idle, 0.95)), "idle_max_ms": ms(max(idle)),
            "during_requests": len(busy), "during_p50_ms": ms(statistics.median(busy)) if busy else None,
            "during_p95_ms": ms(percentile(busy, 0.95)) if busy else None, "during_max_ms": ms(max(busy)) if busy else None}


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run")
    run.add_argument("--cpus", type=int, default=0, help="pin this process to the first N logical CPUs (0 = do not pin)")
    run.add_argument("--json", default=None)
    case = sub.add_parser("case")
    case.add_argument("kind")
    case.add_argument("n", type=int)
    args = parser.parse_args()
    if args.command == "case":
        print(json.dumps(case_single(args.kind, args.n)))
        return
    if args.cpus:
        pin_cpus(args.cpus)
    report = {"label": "WORKSTATION benchmark, approved initial DEV limits; NOT the DEV VPS",
              "cpus_pinned": args.cpus or os.cpu_count(), "limits": {k: getattr(LIMITS, k) for k in LIMITS.__dataclass_fields__}}
    report["single_channel_isolated_process"] = [
        run_isolated(kind, n) for kind, n in (("uniform", 174_762), ("uniform", 561_737), ("uniform", 1_048_576), ("uniform", 2_097_152),
                                              ("irregular", 174_762), ("irregular", 561_737), ("irregular", 1_000_000))]
    report["pane_of_six_channels"] = scenario_pane()
    report["sixteen_callers_one_key"] = scenario_sixteen_callers()
    report["eight_keys_one_compute_slot"] = scenario_different_keys()
    report["cache_fill_and_eviction"] = [scenario_cache_fill(one_workspace=True), scenario_cache_fill(one_workspace=False)]
    report["eligibility_batch_of_64"] = scenario_eligibility()
    report["responsiveness"] = [scenario_responsiveness(2_097_152, False)] + [scenario_responsiveness(n, True) for n in (100_000, 250_000, 500_000, 1_000_000)]
    text = json.dumps(report, indent=2)
    print(text)
    if args.json:
        Path(args.json).write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
