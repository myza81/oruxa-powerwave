"""S5c-6C OP-B1 characterisation (resource admission of the synchronised-table union index). CHARACTERISATION ONLY: nothing in the application is
changed; the defaults are never modified. Larger limits are used only in isolated test processes, only to measure workloads the defaults refuse, and are
reported separately. Run from `backend/tests` with `PYTHONPATH=..`:

    python -m table_s5c_bench.opb1 --out <evidence dir> [--commit <sha>]

For every case it records the admission figures the application computes (the assessment-only eligibility call: retained and working-memory estimates, the
limits and the first limit that refuses), the outcome of an actual preparation under the defaults, and, where a preparation succeeded (under the defaults or
the isolated larger limits), the measured retained index bytes and the measured transient (process private memory) peak.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from app.services import table_sync_service as svc

from . import fixtures as F
from . import measure as M
from .bench_backend import ALT_LIMITS, _rec, _Sampler
from .harness import Harness, collect

MIB = 2 ** 20
# the accepted defaults, restated from backend/app/config.py (TableSyncLimits) so the record can show the equations; asserted against the live object below
DEFAULTS = dict(cache_mb=64, workspace_quota_percent=50, max_entry_mb=32, transient_budget_mb=128, build_bytes_per_row=64)
# isolated larger limits that relax ONE constraint at a time (cache and quota must stay >= the entry limit, a configuration rule of the limits object)
ENTRY_ONLY = dict(cache_mb=256, workspace_quota_percent=50, max_entry_mb=64, transient_budget_mb=128)        # entry limit 64 MiB; working-memory budget unchanged (128 MiB)
WORKING_ONLY = dict(cache_mb=64, workspace_quota_percent=50, max_entry_mb=32, transient_budget_mb=1024)     # working-memory budget 1 GiB; entry limit unchanged (32 MiB)


def cases() -> list[tuple[str, str, F.Fixture]]:
    out: list[tuple[str, str, F.Fixture]] = [("pinned", "F3", F.pinned_fixture(4, 1)), ("pinned", "F4", F.pinned_fixture(11, 1)), ("pinned", "F5", F.pinned_fixture(22, 1))]
    for pattern in ("coincident", "partial", "noncoincident", "irregular"):               # one total (1.6 M participating rows), four timestamp distributions
        out.append(("distribution", f"2x800k-{pattern}", F.shaped(f"D-{pattern}", recordings=2, rows=800_000, rate_hz=5000.0, pattern=pattern, channels=1)))
    for n in (2, 4, 8, 16, 32, 64):                                                       # one total (about 1.6 M rows), growing participant counts
        out.append(("participants", f"{n}x{1_600_000 // n}-partial", F.shaped(f"P{n}", recordings=n, rows=1_600_000 // n, rate_hz=5000.0, pattern="partial", channels=1)))
    for total_m in (1.7, 1.9, 2.0, 2.1, 2.2):                                              # the boundary sweep of the S5c record (two non-coincident recordings)
        out.append(("boundary", f"2x{int(total_m * 1e6) // 2}-noncoincident", F.shaped(f"B{total_m}", recordings=2, rows=int(total_m * 1e6) // 2, rate_hz=5000.0, pattern="noncoincident", channels=1)))
    return out


def prepare(limits: dict, fixture: F.Fixture, *, measure_peak: bool = True) -> dict:
    h = Harness(**limits)
    try:
        cols = h.register(fixture, channels=1)
        gid = h.group_of(next(iter(cols)))
        assessed = h.eligibility(gid, cols, build_index=False)
        assess_body = assessed.json()
        est = assess_body.get("preparation_estimate") or assess_body.get("estimate") or {}
        collect()
        with _Sampler() as sampler:
            response, ms = M.timed(h.eligibility, gid, cols)
        body = response.json()
        detail = body.get("detail") if isinstance(body, dict) else None
        diag = (body.get("diagnostics") or {}) if response.status_code == 200 else {}
        return {
            "limits": {**DEFAULTS, **limits} if limits else dict(DEFAULTS), "assessment": est, "status_code": response.status_code,
            "outcome": "admitted" if response.status_code == 200 else (detail or {}).get("code", "error"), "message": (detail or {}).get("message"), "ms": ms,
            "retained_index_bytes": diag.get("index_bytes"), "union_rows": (body.get("timeline") or {}).get("row_count") if response.status_code == 200 else None,
            "transient_private_peak_delta_mib": round(sampler.peak - sampler.base, 1) if response.status_code == 200 else None, "counters": h.stats(),
        }
    finally:
        h.close()
        collect()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--commit", default="unknown")
    parser.add_argument("--only", nargs="*")
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    rec = _rec(out, args.commit, "opb1")
    with M.keep_awake():
        h = Harness()
        live = h.app.state.table_sync.limits
        h.close()
        for key, value in DEFAULTS.items():
            assert getattr(live, key) == value, (key, getattr(live, key), value)            # the restated defaults ARE the live defaults
        for family, name, fixture in cases():
            if args.only and name not in args.only:
                continue
            native = fixture.native_rows
            row = {"benchmark": "OP-B1", "family": family, "fixture": name, "fixture_id": fixture.identity(), "native_rows": native, "recordings": len(fixture.members),
                   "largest_recording_rows": max(m.rows for m in fixture.members),
                   "equation_retained_mib": round((svc._KEY_BYTES * native + svc._COINCIDENCE_BYTES * (native - max(m.rows for m in fixture.members)) + svc._FIXED_OVERHEAD_BYTES) / MIB, 2),
                   "equation_working_mib": round(DEFAULTS["build_bytes_per_row"] * native / MIB, 2)}
            M.check_safety(name)
            row["defaults"] = prepare({}, fixture)
            if row["defaults"]["status_code"] != 200:
                M.check_safety(name)
                row["entry_relaxed_only"] = prepare(ENTRY_ONLY, fixture)         # the entry limit raised to 64 MiB, the 128 MiB working budget unchanged
                M.check_safety(name)
                row["working_relaxed_only"] = prepare(WORKING_ONLY, fixture)     # the working budget raised to 1 GiB, the 32 MiB entry limit unchanged
                M.check_safety(name)
                row["both_relaxed"] = prepare(ALT_LIMITS, fixture)               # both raised: what the workload actually needs
            rec.write(**row)
            summary = {k: (v["outcome"] if isinstance(v, dict) and "outcome" in v else v) for k, v in row.items() if k in ("defaults", "entry_relaxed_only", "working_relaxed_only", "both_relaxed")}
            print(name, native, "eq retained/working MiB", row["equation_retained_mib"], row["equation_working_mib"], summary, flush=True)
            del fixture
            collect()
    (out / "opb1.run.json").write_text(json.dumps({"finished": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "host": M.host_memory(), "commit": args.commit}), encoding="utf-8")


if __name__ == "__main__":
    main()
