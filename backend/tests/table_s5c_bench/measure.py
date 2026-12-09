"""S5c measurement plumbing (test support): monotonic timing, host / process memory (Windows API through ctypes, no new dependency), a keep-awake
guard, the safety abort, one documented percentile method and the JSONL observation recorder.

Percentile method: linear interpolation between closest ranks (numpy `method="linear"`, Hyndman-Fan type 7). p99 is reported only from at least 100
observations; a smaller sample is labelled exploratory. Raw observations are always written (nothing is dropped silently).
"""

from __future__ import annotations

import ctypes
import json
import os
import subprocess
import sys
import time
from contextlib import contextmanager
from ctypes import wintypes
from pathlib import Path

import numpy as np

AVAILABLE_FLOOR_MIB = 1536          # S5c-0 safe-abort criterion: stop when the host has less than this much available physical memory
PROCESS_CEILING_MIB = 2048          # S5c-0 safe-abort criterion: stop when the benchmark process itself holds more private memory than this


class SafetyAbort(RuntimeError):
    """The environment-specific safe-abort criterion fired; the run stops, nothing is retried."""


class _MemStatus(ctypes.Structure):
    _fields_ = [("dwLength", wintypes.DWORD), ("dwMemoryLoad", wintypes.DWORD), ("ullTotalPhys", ctypes.c_uint64), ("ullAvailPhys", ctypes.c_uint64),
                ("ullTotalPageFile", ctypes.c_uint64), ("ullAvailPageFile", ctypes.c_uint64), ("ullTotalVirtual", ctypes.c_uint64),
                ("ullAvailVirtual", ctypes.c_uint64), ("ullAvailExtendedVirtual", ctypes.c_uint64)]


class _ProcMem(ctypes.Structure):
    _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD), ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t), ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t), ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t),
                ("PrivateUsage", ctypes.c_size_t)]


def host_memory() -> dict:
    status = _MemStatus()
    status.dwLength = ctypes.sizeof(status)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
    return {"total_mib": status.ullTotalPhys // 2**20, "available_mib": status.ullAvailPhys // 2**20}


def process_memory(pid: int | None = None) -> dict:
    """Working set and private commit of a process (default: this one), in MiB."""
    kernel, psapi = ctypes.windll.kernel32, ctypes.windll.psapi
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    handle = kernel.GetCurrentProcess() if pid is None else kernel.OpenProcess(0x1000 | 0x0010, False, pid)
    if not handle:
        return {"working_set_mib": None, "private_mib": None, "peak_working_set_mib": None}
    counters = _ProcMem()
    counters.cb = ctypes.sizeof(counters)
    psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(_ProcMem), wintypes.DWORD]
    ok = psapi.GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb)
    if pid is not None:
        kernel.CloseHandle(handle)
    if not ok:
        return {"working_set_mib": None, "private_mib": None, "peak_working_set_mib": None}
    return {"working_set_mib": counters.WorkingSetSize / 2**20, "private_mib": counters.PrivateUsage / 2**20, "peak_working_set_mib": counters.PeakWorkingSetSize / 2**20}


def check_safety(label: str = "") -> None:
    """Called between observations: stop before the host or this process is endangered."""
    avail = host_memory()["available_mib"]
    if avail < AVAILABLE_FLOOR_MIB:
        raise SafetyAbort(f"{label}: available host memory {avail} MiB is below the {AVAILABLE_FLOOR_MIB} MiB floor")
    private = process_memory()["private_mib"]
    if private is not None and private > PROCESS_CEILING_MIB:
        raise SafetyAbort(f"{label}: this process holds {private:.0f} MiB, above the {PROCESS_CEILING_MIB} MiB ceiling")


@contextmanager
def keep_awake():
    """Prevents the system from sleeping while a benchmark runs (ES_CONTINUOUS | ES_SYSTEM_REQUIRED); restored on exit."""
    kernel = ctypes.windll.kernel32
    kernel.SetThreadExecutionState(0x80000001)
    try:
        yield
    finally:
        kernel.SetThreadExecutionState(0x80000000)


def power_events(since_iso: str, until_iso: str) -> list[dict]:
    """Kernel-Power sleep / resume and Power-Troubleshooter events inside a window: the evidence needed before a run may be called interrupted."""
    script = (
        "$s=[datetime]::Parse('%s').ToUniversalTime();$e=[datetime]::Parse('%s').ToUniversalTime();"
        "Get-WinEvent -FilterHashtable @{LogName='System';StartTime=$s;EndTime=$e;ProviderName='Microsoft-Windows-Kernel-Power','Microsoft-Windows-Power-Troubleshooter'} "
        "-ErrorAction SilentlyContinue | Where-Object { $_.Id -in 42,107,506,507,1,105 } | Select-Object TimeCreated,Id,ProviderName | ConvertTo-Json -Compress"
    ) % (since_iso, until_iso)
    out = subprocess.run(["powershell", "-NoProfile", "-Command", script], capture_output=True, text=True, timeout=120).stdout.strip()
    if not out:
        return []
    data = json.loads(out)
    return data if isinstance(data, list) else [data]


def percentile(values, q: float) -> float:
    return float(np.percentile(np.asarray(values, dtype=np.float64), q, method="linear"))


def summarise(values, *, unit: str = "ms") -> dict:
    xs = [float(v) for v in values]
    if not xs:
        return {"n": 0}
    q1, q3 = percentile(xs, 25), percentile(xs, 75)
    out = {"n": len(xs), "unit": unit, "min": min(xs), "median": percentile(xs, 50), "p95": percentile(xs, 95), "max": max(xs), "iqr": q3 - q1,
           "mean": float(np.mean(xs))}
    if len(xs) >= 100:
        out["p99"] = percentile(xs, 99)
    else:
        out["tail_label"] = "exploratory (fewer than 100 observations)" if len(xs) < 100 else ""
    return out


class Recorder:
    """Appends one JSON object per observation (JSONL) to a file outside the repository."""

    def __init__(self, path: str | Path, *, commit: str, environment: str) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.base = {"commit": commit, "environment": environment}

    def write(self, **fields) -> None:
        record = {**self.base, **fields, "wall_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        with self.path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, default=str) + "\n")


def monotonic_ms() -> float:
    return time.perf_counter() * 1000.0


def timed(fn, *args, **kwargs):
    """-> (result, elapsed_ms) with the monotonic performance counter."""
    start = time.perf_counter()
    result = fn(*args, **kwargs)
    return result, (time.perf_counter() - start) * 1000.0


def load_jsonl(path: str | Path) -> list[dict]:
    with Path(path).open(encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


if __name__ == "__main__":
    print(json.dumps({"host": host_memory(), "process": process_memory(), "python": sys.version.split()[0], "pid": os.getpid()}))
