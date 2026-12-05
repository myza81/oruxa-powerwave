"""Table redesign S3 -- backend performance of the new windowed endpoint, against the S0 baseline conditions.

Measures `POST /api/v1/workspaces/{ws}/sources/{id}/table-window` (a 500-row chunk of SELECTED columns, which is what the Table page requests)
and, in the same process under the same conditions, the existing `GET .../table` default page (the S0 baseline), against:

  * the owner's real recordings (``--reference-dir``): MEASURED, real parse path, real DataFrame, real JSON serialisation;
  * clearly labelled SYNTHETIC records injected straight into the workspace registry (1 M and 100 k rows): NOT owner data.

Timings are in-process (FastAPI ``TestClient``: routing, pandas slicing, pydantic validation and JSON encoding, no network); the browser
benchmark (browser-tests/table-s3-performance.spec.js) adds the loopback transport and the rendering. Each figure is the median and the 95th
percentile of ``--repeat`` runs (default 30), after one discarded warm-up; the first call on a recording (which also builds its cached timestamp
profile) is reported separately as "cold". Process memory is the resident set size read from the OS (no new dependency).
Nothing here changes production code or writes anywhere except stdout.

    python scripts/diagnostics/table_s3_performance.py --reference-dir "<folder with .cfg/.dat>"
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
from datetime import datetime, timezone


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


def percentile(samples: list[float], q: float) -> float:
    ordered = sorted(samples)
    index = min(len(ordered) - 1, max(0, int(round(q * (len(ordered) - 1)))))
    return ordered[index]


def timed(fn, repeat: int):
    fn()  # warm-up, discarded
    samples = []
    result = None
    for _ in range(repeat):
        start = time.perf_counter()
        result = fn()
        samples.append((time.perf_counter() - start) * 1000)
    return result, statistics.median(samples), percentile(samples, 0.95), max(samples)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--reference-dir", help="folder with real .cfg/.dat recordings (optional)")
    parser.add_argument("--backend", default="backend")
    parser.add_argument("--synthetic-rows", type=int, nargs="*", default=[100_000, 1_000_000])
    parser.add_argument("--repeat", type=int, default=30)
    parser.add_argument("--columns", type=int, nargs="*", default=[1, 10, 20, 60])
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

    tmp = tempfile.mkdtemp(prefix="table-s3-perf-")
    settings = Settings(environment="development", storage_type="local", storage_path=tmp, cors_origins=("http://localhost:8101",),
                        database_url=None, max_event_upload_size_mb=500, git_sha="local", version="local")
    print(f"python {sys.version.split()[0]}, pandas {pd.__version__}, numpy {np.__version__}, repeat {args.repeat} (+1 discarded warm-up)")

    with TestClient(create_app(settings)) as client:
        workspace_id = f"perf-{os.getpid()}"
        base = f"/api/v1/workspaces/{workspace_id}"
        rss0 = rss_mb()
        print(f"RSS with app started, no recordings: {rss0:.0f} MB\n")

        def window(source_id, names, offset, limit=500, timestamps=True):
            body = {"channels": [{"kind": "analog", "name": n} for n in names], "offset": offset, "limit": limit, "include_timestamps": timestamps}
            response = client.post(f"{base}/sources/{source_id}/table-window", json=body)
            assert response.status_code == 200, response.text
            return response

        def measure(label, source_id, n_rows, analog_names, origin):
            cols = len(analog_names)
            print(f"--- {label}  [{origin}]  rows={n_rows:,} analog={cols}")
            frame = client.app.state.workspace_registry.get(workspace_id, source_id).record.waveform_data
            # cold: the first request on this recording also builds its timestamp profile (one pass over the whole time axis)
            start = time.perf_counter()
            window(source_id, analog_names[:1], 0)
            cold_ms = (time.perf_counter() - start) * 1000
            print(f"    first request on the recording (cold: builds the timestamp profile once): {cold_ms:8.1f} ms")
            rss_before = rss_mb()
            for count in args.columns:
                if count > cols:
                    continue
                names = analog_names[:count]
                for where, offset in (("first window", 0), ("mid window", (n_rows // 2) // 500 * 500), ("last window", max(0, (n_rows - 1) // 500 * 500))):
                    response, median_ms, p95_ms, worst_ms = timed(lambda: window(source_id, names, offset), args.repeat)
                    body = response.json()
                    print(f"    table-window 500 rows x {count:>3} cols {where:<12} median {median_ms:7.1f} ms  p95 {p95_ms:7.1f} ms  max {worst_ms:7.1f} ms  "
                          f"{len(response.content) / 1e3:9,.1f} KB  returned={body['returned_row_count']}  cells={body['returned_row_count'] * count:,}")
            response, median_ms, p95_ms, worst_ms = timed(lambda: window(source_id, analog_names[:1], 0, 500, False), args.repeat)
            print(f"    table-window 500 rows x   1 col  (no timestamps)   median {median_ms:7.1f} ms  p95 {p95_ms:7.1f} ms  {len(response.content) / 1e3:9,.1f} KB")
            print(f"    RSS change across the table-window requests above: {rss_mb() - rss_before:+.1f} MB (the DataFrame is sliced, never copied)")
            # the S0 baseline endpoint, same process, same recording
            response, median_ms, p95_ms, worst_ms = timed(lambda: client.get(f"{base}/sources/{source_id}/table", params=dict(limit=200)), args.repeat)
            body = response.json()
            print(f"    [S0 baseline] GET /table default page (200 rows x ALL {len(body['columns']) - 1} cols)  median {median_ms:7.1f} ms  p95 {p95_ms:7.1f} ms  "
                  f"{len(response.content) / 1e3:9,.1f} KB  cells={body['returned_row_count'] * len(body['columns']):,}")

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
                meta = response.json()
                sid = meta["source_id"]
                channels = client.get(f"{base}/sources/{sid}/channels").json()
                names = [c["name"] for c in channels["analog_channels"]]
                print(f"\nUPLOAD {os.path.basename(cfg)}: .dat {os.path.getsize(dat) / 1e6:,.1f} MB, parse+register {upload_s:.2f} s, RSS +{rss_mb() - before:.0f} MB, "
                      f"rows {meta['sample_count']:,}, analog {len(names)}, digital {len(channels['digital_channels'])}, rate {meta['sampling_rates']} Hz")
                measure(os.path.basename(cfg).split("_")[0], sid, meta["sample_count"], names, "real")
                uploaded.append(sid)

        print("\n================ SYNTHETIC STRESS RECORDS (measured, NOT owner data) ================")
        registry = client.app.state.workspace_registry
        for n_rows in args.synthetic_rows:
            n_analog, rate = max(args.columns), 10_000.0
            rng = np.random.default_rng(1)
            frame = {"time": np.arange(n_rows) / rate}
            names = [f"CH{i:02d}" for i in range(n_analog)]
            for name in names:
                frame[name] = rng.standard_normal(n_rows) * 100
            start = datetime(2026, 3, 6, 10, 0, 0, 123456, tzinfo=timezone.utc)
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
            measure(f"synthetic {n_rows:,} rows x {n_analog} analog @ {rate:.0f} Hz", sid, n_rows, names, "SYNTHETIC")
        print(f"\nfinal process RSS: {rss_mb():.0f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
