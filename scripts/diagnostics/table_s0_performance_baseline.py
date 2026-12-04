"""Table redesign S0 -- backend performance baseline of the CURRENT Table endpoint.

Measures `GET /api/v1/workspaces/{ws}/sources/{id}/table` (DEC-079) and, for scale,
the sidebar `.../channels` and plot `.../waveform` payloads, against:

  * the owner's real recordings (``--reference-dir``): MEASURED, real parse path
    (``POST /sources``), real DataFrame, real JSON serialisation;
  * clearly labelled SYNTHETIC records injected straight into the workspace registry
    (a stress shape the owner's folder does not contain: 1 M rows).

Timings are in-process (FastAPI ``TestClient``): they include routing, pandas slicing,
pydantic validation and JSON encoding, and exclude any network. Process memory is the
resident set size of this Python process read from the OS (no new dependency).
Nothing here changes production code or writes anywhere except stdout.

    python scripts/diagnostics/table_s0_performance_baseline.py --reference-dir "<folder with .cfg/.dat>"
"""

from __future__ import annotations

import argparse
import glob
import io
import os
import statistics
import sys
import tempfile
import time
import warnings
from pathlib import Path


def rss_mb() -> float:
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class PMC(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
                        ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
                        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                        ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]

        counters = PMC()
        counters.cb = ctypes.sizeof(PMC)
        kernel32, psapi = ctypes.WinDLL("kernel32"), ctypes.WinDLL("psapi")
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(PMC), wintypes.DWORD]
        psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
        if not psapi.GetProcessMemoryInfo(kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
            raise OSError("GetProcessMemoryInfo failed")
        return counters.WorkingSetSize / 1e6
    import resource  # POSIX
    usage = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return usage / (1e6 if sys.platform == "darwin" else 1e3)


def timed(fn, repeat=5):
    samples = []
    result = None
    for _ in range(repeat):
        start = time.perf_counter()
        result = fn()
        samples.append((time.perf_counter() - start) * 1000)
    return result, statistics.median(samples), max(samples)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--reference-dir", help="folder with real .cfg/.dat recordings (optional)")
    parser.add_argument("--backend", default="backend")
    parser.add_argument("--synthetic-rows", type=int, nargs="*", default=[100_000, 1_000_000])
    args = parser.parse_args()
    sys.path.insert(0, args.backend)
    warnings.simplefilter("ignore")

    import numpy as np
    import pandas as pd
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.domain.disturbance_record import DisturbanceRecord
    from app.domain.metadata import RecordingMetadata
    from app.domain.source import ActiveSource, AnalogChannelSummary, SourceMetadata
    from app.domain.timing import SamplingInformation, TimingInformation
    from app.main import create_app
    from datetime import datetime, timezone

    tmp = tempfile.mkdtemp(prefix="table-s0-perf-")
    settings = Settings(environment="development", storage_type="local", storage_path=tmp, cors_origins=("http://localhost:8101",),
                        database_url=None, max_event_upload_size_mb=500, git_sha="local", version="local")
    print(f"python {sys.version.split()[0]}, pandas {pd.__version__}, numpy {np.__version__}")
    print(f"baseline process RSS before app start: {rss_mb():.0f} MB")

    with TestClient(create_app(settings)) as client:
        base = f"/api/v1/workspaces/perf-{os.getpid()}"
        rss0 = rss_mb()
        print(f"RSS with app started, no recordings: {rss0:.0f} MB\n")

        def measure(label, source_id, n_rows, n_analog, n_digital, origin):
            cols = 1 + n_analog + n_digital
            print(f"--- {label}  [{origin}]  rows={n_rows:,} analog={n_analog} digital={n_digital} columns={cols}")
            frame = client.app.state.workspace_registry.get(base.rsplit('/', 1)[1], source_id).record.waveform_data
            print(f"    DataFrame memory: {frame.memory_usage(deep=False).sum() / 1e6:,.1f} MB")
            rows = [
                ("table default page (limit=200)", dict(limit=200)),
                ("table max page (limit=1000)", dict(limit=1000)),
                ("table last page", dict(limit=200, offset=max(0, n_rows - 200))),
                ("table 1-s window (start/end)", dict(limit=200, start_time=1.0, end_time=2.0)),
                ("table centred on mid-record", dict(limit=200, center_time=float(frame['time'].iloc[n_rows // 2]))),
            ]
            for name, params in rows:
                response, median_ms, worst_ms = timed(lambda p=params: client.get(f"{base}/sources/{source_id}/table", params=p))
                assert response.status_code == 200, response.text
                body = response.json()
                cells = body["returned_row_count"] * cols
                print(f"    {name:<34} median {median_ms:8.1f} ms  max {worst_ms:8.1f} ms  {len(response.content) / 1e3:10,.1f} KB  rows={body['returned_row_count']:>5}  cells={cells:>9,}  total_rows={body['total_row_count']:,}")
            response, median_ms, worst_ms = timed(lambda: client.get(f"{base}/sources/{source_id}/channels"))
            print(f"    {'sidebar /channels (reference)':<34} median {median_ms:8.1f} ms  max {worst_ms:8.1f} ms  {len(response.content) / 1e3:10,.1f} KB")
            first_analog = client.get(f"{base}/sources/{source_id}/channels").json()["analog_channels"]
            if first_analog:
                response, median_ms, worst_ms = timed(lambda: client.get(f"{base}/sources/{source_id}/waveform", params={"channel_name": first_analog[0]["name"]}))
                print(f"    {'plot /waveform one channel (ref.)':<34} median {median_ms:8.1f} ms  max {worst_ms:8.1f} ms  {len(response.content) / 1e3:10,.1f} KB")
            print(f"    pages needed at limit=200: {-(-n_rows // 200):,}; at limit=1000: {-(-n_rows // 1000):,}")

        uploaded = []
        if args.reference_dir:
            print("================ REAL OWNER RECORDINGS (measured) ================")
            cfgs = sorted(glob.glob(os.path.join(args.reference_dir, "*.cfg")), key=lambda p: os.path.getsize(p[:-4] + ".dat"))
            for cfg in cfgs:
                dat = cfg[:-4] + ".dat"
                before = rss_mb()
                start = time.perf_counter()
                with open(cfg, "rb") as f_cfg, open(dat, "rb") as f_dat:
                    files = {"cfg_file": (os.path.basename(cfg), io.BytesIO(f_cfg.read()), "application/octet-stream"),
                             "dat_file": (os.path.basename(dat), io.BytesIO(f_dat.read()), "application/octet-stream")}
                response = client.post(f"{base}/sources", files=files)
                upload_s = time.perf_counter() - start
                assert response.status_code == 201, response.text
                sid = response.json()["source_id"]
                meta = response.json()
                size_mb = os.path.getsize(dat) / 1e6
                rows = meta["sample_count"]
                n_a = len(client.get(f"{base}/sources/{sid}/channels").json()["analog_channels"])
                n_d = len(client.get(f"{base}/sources/{sid}/channels").json()["digital_channels"])
                print(f"\nUPLOAD {os.path.basename(cfg)}: .dat {size_mb:,.1f} MB, parse+register {upload_s:.2f} s, RSS +{rss_mb() - before:.0f} MB, "
                      f"duration {meta['duration_seconds']:.3f} s, rate {meta['sampling_rates']} Hz")
                measure(os.path.basename(cfg).split("_")[0], sid, rows, n_a, n_d, "real")
                uploaded.append((sid, rows, n_a, n_d))
            total_rows = sum(u[1] for u in uploaded)
            total_cells = sum(u[1] * (1 + u[2] + u[3]) for u in uploaded)
            print(f"\nMULTI-RECORDING VOLUME (measured): {len(uploaded)} recordings, {total_rows:,} native rows, {total_cells:,} native cells; "
                  f"process RSS now {rss_mb():.0f} MB (+{rss_mb() - rss0:.0f} MB over empty app)")
            response, median_ms, _ = timed(lambda: client.get(f"{base}/synchronization/time-groups"))
            groups = response.json()
            print(f"time-groups endpoint over {len(uploaded)} recordings: median {median_ms:.1f} ms, {len(groups)} group(s), {len(response.content)} B")

        print("\n================ SYNTHETIC STRESS RECORDS (measured, NOT owner data) ================")
        registry = client.app.state.workspace_registry
        workspace_id = base.rsplit("/", 1)[1]
        for n_rows in args.synthetic_rows:
            n_analog, rate = 12, 10_000.0
            rng = np.random.default_rng(1)
            frame = {"time": np.arange(n_rows) / rate}
            names = [f"CH{i:02d}" for i in range(n_analog)]
            for name in names:
                frame[name] = rng.standard_normal(n_rows) * 100
            start = datetime(2026, 3, 6, 10, 0, 0, tzinfo=timezone.utc)
            record = DisturbanceRecord(
                metadata=RecordingMetadata(station_name="SYN", recorder_name="SYN", source_file="syn.cfg", provider_type="COMTRADE", nominal_frequency=50.0),
                waveform_data=pd.DataFrame(frame), analog_channels=[], digital_channels=[],
                sampling_info=SamplingInformation(sampling_rates=[rate], samples_per_rate=[n_rows]),
                timing_info=TimingInformation(start_time=start, trigger_time=start),
            )
            sid = f"synthetic-{n_rows}"
            metadata = SourceMetadata(
                source_id=sid, workspace_id=workspace_id, provider_type="COMTRADE", original_filenames=("syn.cfg",), created_at=start,
                station_name="SYN", recorder_name="SYN", nominal_frequency=50.0, timing_reference="absolute", start_time=start, trigger_time=start,
                sample_count=n_rows, duration_seconds=(n_rows - 1) / rate, elapsed_start_seconds=0.0, elapsed_end_seconds=(n_rows - 1) / rate,
                sampling_rates=(rate,), samples_per_rate=(n_rows,),
                analog_channels=[AnalogChannelSummary(name=n, index=i, unit="kV", engineering_type="Voltage") for i, n in enumerate(names)],
                digital_channels=[],
            )
            registry.add(ActiveSource(metadata=metadata, record=record))
            measure(f"synthetic {n_rows:,} rows x {n_analog} analog @ {rate:.0f} Hz", sid, n_rows, n_analog, 0, "SYNTHETIC")
        print(f"\nfinal process RSS: {rss_mb():.0f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
