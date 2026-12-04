"""Table redesign S0 / D4 -- timestamp coincidence policy experiments.

Read-only numerical investigation. Imports nothing from the application except
(optionally) the COMTRADE provider to read the owner's real recordings; it never
writes, never changes production code and is not imported by any test or module.

Question (owner decision D4): when a synchronised Table aligns *recorded*
samples from several recordings, which criterion decides that two native
samples are "the same instant"?  Candidates compared against an exact truth:

  float_eq   absolute float64 epoch equality (``start.timestamp() + elapsed``) -- the
             naive baseline; shown only to document why it is unusable.
  ns_key     exact integer nanoseconds: ``start_us * 1000 + rint(elapsed * 1e9)``.
  us_key     integer microseconds: ``start_us + rint(elapsed * 1e6)``.
  tol300     the existing ``TIME_ALIGNMENT_TOLERANCE_SECONDS`` (3e-7 s) applied as a
             nearest-neighbour match on ``elapsed_diff + epoch_diff``.
  ns_guard1  integer-ns key with a +/-1 ns numerical guard (an additional candidate,
             not one of the three owner-named policies; evaluated because the
             exact-ns key has one theoretical weakness, see scenario 5).

Truth is computed in exact integer picoseconds relative to the earliest start, so
it is immune to every float effect under test.

Usage (from repo root, any Python 3.10+ with numpy)::

    python scripts/diagnostics/table_s0_timestamp_coincidence_policy.py
    python scripts/diagnostics/table_s0_timestamp_coincidence_policy.py --reference-dir "<folder of .cfg/.dat>" --backend backend
"""

from __future__ import annotations

import argparse
import glob
import math
import os
import sys
import warnings
from datetime import datetime, timezone
from fractions import Fraction

import numpy as np

UTC = timezone.utc
EPOCH0 = datetime(1970, 1, 1, tzinfo=UTC)
BASE_START = datetime(2026, 3, 6, 18, 4, 8, 817733, tzinfo=UTC)
TOL = 3e-7  # app.domain.calculated_channel.TIME_ALIGNMENT_TOLERANCE_SECONDS


def start_us(dt: datetime) -> int:
    d = dt - EPOCH0
    return d.days * 86_400_000_000 + d.seconds * 1_000_000 + d.microseconds


class Src:
    """One synthetic/real source as the application stores it:
    ``start_us`` (python datetime resolution, integer microseconds) and ``elapsed``
    (float64 seconds). ``truth_ps`` is the exact instant in picoseconds relative to
    ``ref_us`` (set by ``prepare``)."""

    def __init__(self, name, start_us_, elapsed, truth_rel_ps):
        self.name = name
        self.start_us = int(start_us_)
        self.elapsed = np.asarray(elapsed, dtype=np.float64)
        # relative to own start, exact (int64 where the instant is an integer number of ps, else Fractions)
        arr = np.asarray(truth_rel_ps)
        self._truth_rel_ps = arr if arr.dtype == object else arr.astype(np.int64)
        self.truth_ps = None


def prepare(sources):
    ref = min(s.start_us for s in sources)
    for s in sources:
        s.truth_ps = (s.start_us - ref) * 1_000_000 + s._truth_rel_ps  # exact ps (int64 or object Fractions)
    return sources


def recorded_us(name, start_us_, rate_hz, n, first_k=0):
    """What a COMTRADE/BEN file holds: integer-microsecond timestamps."""
    k = np.arange(first_k, first_k + n, dtype=np.int64)
    t_us = np.rint(k * 1e6 / rate_hz).astype(np.int64)
    return Src(name, start_us_, t_us / 1e6, t_us * 1_000_000)


def recorded_ns(name, start_us_, period_ns, n, offset_ns=0):
    t_ns = offset_ns + np.arange(n, dtype=np.int64) * period_ns
    return Src(name, start_us_, t_ns / 1e9, t_ns * 1_000)


def ideal_grid(name, start_us_, rate_hz, n, first_k=0):
    """Ideal rational grid k / rate written as a float (a generator / long-decimal CSV).
    Truth is the exact rational instant in ps: an int64 when 1e12 / rate is an integer
    (4096, 5000, ...), exact Fractions otherwise (1200, 2400, 9600 Hz: 24/48/192 samples per
    50 Hz cycle -- non-terminating periods)."""
    k = np.arange(first_k, first_k + n, dtype=np.int64)
    ps = Fraction(10**12, int(rate_hz))
    if ps.denominator == 1:
        truth = k * int(ps)
    else:
        truth = np.array([int(kk) * ps for kk in k], dtype=object)
    return Src(name, start_us_, k / float(rate_hz), truth)


# ---------------------------------------------------------------- keys / policies
def key_ns(s):
    return s.start_us * 1000 + np.rint(s.elapsed * 1e9).astype(np.int64)


def key_us(s):
    return s.start_us + np.rint(s.elapsed * 1e6).astype(np.int64)


def key_float(s):
    return s.start_us / 1e6 + s.elapsed  # absolute epoch seconds as one float64 (what the naive merge would do)


def _pairs_from_keys(ka, kb):
    """Index pairs (i, j) with equal keys; first-come pairing inside a bucket
    (documents the ambiguity count separately)."""
    ordb = np.argsort(kb, kind="stable")
    kb_sorted = kb[ordb]
    pairs = []
    used = set()
    ambiguous = 0
    left = np.searchsorted(kb_sorted, ka, side="left")
    right = np.searchsorted(kb_sorted, ka, side="right")
    for i, (lo, hi) in enumerate(zip(left, right)):
        if hi - lo > 1:
            ambiguous += 1
        for p in range(lo, hi):
            j = int(ordb[p])
            if j not in used:
                used.add(j)
                pairs.append((i, j))
                break
    ba = np.unique(ka, return_counts=True)[1]
    bb = np.unique(kb, return_counts=True)[1]
    ambiguous += int((ba > 1).sum()) + int((bb > 1).sum())
    return pairs, ambiguous


def _pairs_from_tolerance(a, b, tol_s, one_to_one=True):
    """Nearest-neighbour matching on ``elapsed_diff + epoch_diff`` with an absolute
    tolerance, as ``timebases_aligned`` computes it: the start difference is an
    exact integer number of microseconds (so ``epoch_diff`` carries no ULP error
    here -- the *best case* for the tolerance approach)."""
    shift = (a.start_us - b.start_us) / 1e6
    tb = b.elapsed - shift  # b's sample times expressed on a's elapsed axis
    ordb = np.argsort(tb, kind="stable")
    tb_sorted = tb[ordb]
    pairs, used, ambiguous = [], set(), 0
    lo_idx = np.searchsorted(tb_sorted, a.elapsed - tol_s, side="left")
    hi_idx = np.searchsorted(tb_sorted, a.elapsed + tol_s, side="right")
    for i, (lo, hi) in enumerate(zip(lo_idx, hi_idx)):
        if hi - lo > 1:
            ambiguous += 1
        if hi - lo >= 1:
            cand = ordb[lo:hi]
            j = int(cand[np.argmin(np.abs(tb[cand] - a.elapsed[i]))])
            if not one_to_one or j not in used:
                used.add(j)
                pairs.append((i, j))
    return pairs, ambiguous


def policy_pairs(name, a, b):
    if name == "float_eq":
        return _pairs_from_keys(key_float(a), key_float(b))
    if name == "ns_key":
        return _pairs_from_keys(key_ns(a), key_ns(b))
    if name == "us_key":
        return _pairs_from_keys(key_us(a), key_us(b))
    if name == "tol300":
        return _pairs_from_tolerance(a, b, TOL)
    if name == "ns_guard1":
        return _pairs_from_tolerance(a, b, 1.0e-9)
    raise KeyError(name)


POLICIES = ["float_eq", "us_key", "ns_key", "tol300", "ns_guard1"]


def truth_pairs(a, b):
    pairs, _ = _pairs_from_keys(a.truth_ps, b.truth_ps)
    return set(pairs)


def evaluate(a, b):
    truth = truth_pairs(a, b)
    out = {}
    for pol in POLICIES:
        pairs, amb = policy_pairs(pol, a, b)
        ps = set(pairs)
        tp = len(ps & truth)
        merged_dt_ns = [abs(float(a.truth_ps[i] - b.truth_ps[j])) / 1000 for i, j in ps - truth]
        out[pol] = dict(
            matched=len(ps), true_pos=tp, false_coincidence=len(ps - truth), false_separation=len(truth - ps),
            ambiguous=amb, max_false_merge_ns=max(merged_dt_ns) if merged_dt_ns else 0.0,
            rows=len(a.elapsed) + len(b.elapsed) - len(ps),
        )
    return len(truth), out


def report(title, a, b, note=""):
    n_truth, res = evaluate(a, b)
    print(f"\n[{title}]  |A|={len(a.elapsed)} |B|={len(b.elapsed)} start_diff={(b.start_us - a.start_us)} us  true-coincident pairs={n_truth}")
    if note:
        print(f"    {note}")
    print(f"    {'policy':<10}{'matched':>8}{'false_sep':>10}{'false_coinc':>12}{'ambiguous':>10}{'maxFalseMerge':>15}{'rows':>8}")
    for pol in POLICIES:
        r = res[pol]
        print(f"    {pol:<10}{r['matched']:>8}{r['false_separation']:>10}{r['false_coincidence']:>12}{r['ambiguous']:>10}{r['max_false_merge_ns']:>13.1f}ns{r['rows']:>8}")
    return n_truth, res


# ---------------------------------------------------------------- scenarios
def scenario_1_float_epoch():
    print("\n=== 1. Why absolute float64 epoch is unusable =====================================")
    e = BASE_START.timestamp()
    ulp = np.spacing(e)
    print(f"float64 ULP at epoch {e:.3f} s = {ulp * 1e9:.1f} ns (0.3 us tolerance exists because of this: DEC-202 Amendment 1)")
    a = recorded_us("A", start_us(BASE_START), 5000, 20000)
    b = recorded_us("B", start_us(BASE_START) + 400_000, 5000, 20000, first_k=0)  # B starts exactly 2000 periods later -> grids coincide
    report("same 5 kHz grid, B starts 400 ms later (every B sample coincides with an A sample)", a, b,
           "float_eq false-separates because start+elapsed is rounded to a 238 ns grid")


def scenario_2_rates_recorded_us():
    print("\n=== 2. Recorded-microsecond sources (what COMTRADE/BEN files hold) ================")
    for rate in (1000, 1200, 2000, 2400, 4096, 5000, 9600, 10000):
        # B starts at an exact whole number of A-samples later when the period is an integer us,
        # otherwise at the largest integer-us offset that is a multiple of the period (31250 us for 4096 Hz).
        period_us = 1e6 / rate
        # smallest integer-us start offset that is an exact whole number of sample periods
        step = int(period_us * next(m for m in range(1, 100000) if abs(period_us * m - round(period_us * m)) < 1e-9))
        off = step * (4 if rate == 4096 else 4 if rate in (1200, 2400, 9600) else 40)
        a = recorded_us("A", start_us(BASE_START), rate, 4000)
        b = recorded_us("B", start_us(BASE_START) + off, rate, 4000, first_k=0)
        report(f"{rate} Hz both, B start +{off} us (start on an exact whole number of periods)", a, b,
               "recorded timestamps are the recorder's own integer-us values (rounded), so truth is integer-us equality" if rate in (1200, 2400, 4096, 9600) else "")
    # unrelated start offsets: the realistic multi-recorder case
    rng = np.random.default_rng(7)
    for rate in (1000, 5000, 10000):
        off = int(rng.integers(1000, 30000))
        a = recorded_us("A", start_us(BASE_START), rate, 4000)
        b = recorded_us("B", start_us(BASE_START) + off, rate, 4000)
        report(f"{rate} Hz both, B start +{off} us (arbitrary, as real recorders)", a, b)


def scenario_3_multirate():
    print("\n=== 3. Multi-rate pairs (different native rates) ===================================")
    for ra, rb in ((1000, 5000), (2000, 10000), (4096, 5000), (5000, 10000)):
        a = recorded_us("A", start_us(BASE_START), ra, 3000)
        b = recorded_us("B", start_us(BASE_START), rb, 3000 * rb // ra)
        report(f"A {ra} Hz vs B {rb} Hz, same start", a, b)


def scenario_4_sub_us():
    print("\n=== 4. Sub-microsecond differences (recorders with ns-resolution timestamps) =======")
    base = start_us(BASE_START)
    a = recorded_ns("A", base, 100_000, 5000)  # 10 kHz, ns timestamps
    for off_ns in (0, 100, 250, 350, 1000):
        b = recorded_ns("B", base, 100_000, 5000, offset_ns=off_ns)
        report(f"10 kHz both; B sample times shifted by +{off_ns} ns", a, b,
               "true coincidence only at 0 ns; 100/250 ns are distinct recorded instants" if off_ns else "")
    # very high rates: many-to-one hazard
    a = recorded_ns("A", base, 500, 20000)  # 2 MHz
    b = recorded_ns("B", base, 500, 20000, offset_ns=0)
    report("2 MHz both, identical grid (transient/traveling-wave class rate)", a, b)
    b = recorded_ns("B", base, 500, 20000, offset_ns=250)
    report("2 MHz both, B shifted +250 ns (half a sample)", a, b,
           "tol300/us_key collapse distinct samples; many candidates per A sample")


def scenario_5_ideal_grid():
    print("\n=== 5. Ideal rational grids written as floats (generator / long-decimal CSV) ========")
    for rate in (4096, 5000, 1200, 2400, 9600):
        period_us = 1e6 / rate
        m = next(m for m in range(1, 100000) if abs(period_us * m - round(period_us * m)) < 1e-9)
        step = int(round(period_us * m))
        off = step * (20 if rate == 4096 else 6)
        a = ideal_grid("A", start_us(BASE_START), rate, 8192)
        b = ideal_grid("B", start_us(BASE_START) + off, rate, 8192)
        frac_ns = (1e9 / rate) % 1
        report(f"{rate} Hz ideal grid (period {1e9 / rate:.3f} ns), B start +{off} us", a, b,
               f"period has a fractional-ns part ({frac_ns:.3f}) -> instants are not on a 1 ns grid" if frac_ns else "")


def scenario_6_duration():
    print("\n=== 6. Long recordings: float64 elapsed resolution vs 1 ns key ====================")
    for hours in (1, 24, 24 * 7, 24 * 30, 24 * 60, 24 * 120):
        t = hours * 3600.0
        ulp_ns = np.spacing(t) * 1e9
        print(f"    elapsed up to {hours:>5} h ({t:>12.0f} s): float64 spacing = {ulp_ns:9.4f} ns"
              + ("   <-- ns key no longer exact (spacing > 1 ns)" if ulp_ns > 1 else ""))
    base = start_us(BASE_START)
    n = 2000
    for hours in (24, 1440, 2880, 8760):
        k0 = int(hours * 3600 * 10_000)  # 10 kHz sample index `hours` into the recording
        k = np.arange(n, dtype=np.int64) + k0
        t_ns = k * 100_000
        a = Src("A", base, t_ns / 1e9, t_ns * 1000)
        # B is a second recorder whose own elapsed axis starts 1 s later (exactly 10 000 periods): the same instants,
        # but B's float64 elapsed values are different doubles from A's.
        tb_ns = t_ns - 1_000_000_000
        b = Src("B", base + 1_000_000, tb_ns / 1e9, tb_ns * 1000)
        report(f"10 kHz, ~{hours} h into the recording, B recorder starts 1 s later (same instants, different float64 elapsed)", a, b)


def scenario_7_duplicates():
    print("\n=== 7. Duplicate / non-monotonic native timestamps inside one source ================")
    base = start_us(BASE_START)
    t_us = np.array([0, 200, 400, 400, 600, 800, 800, 800, 1000], dtype=np.int64)
    a = Src("A", base, t_us / 1e6, t_us * 1_000_000)
    b = recorded_us("B", base, 5000, 6)
    report("A has duplicate timestamps (400,400 / 800,800,800); B regular 5 kHz", a, b,
           "keys give ambiguous buckets for every policy: duplicates must stay on their own rows; never merged across")
    t_us = np.array([0, 200, 400, 300, 600, 800], dtype=np.int64)
    a = Src("A", base, t_us / 1e6, t_us * 1_000_000)
    print("    non-monotonic source A (0,200,400,300,600,800): key equality is order-independent; a sorted merge must keep A's own order stable")
    pairs, amb = _pairs_from_keys(key_ns(a), key_ns(b))
    print(f"    ns_key matches against B: {pairs}  ambiguous={amb}")


# ---------------------------------------------------------------- real recordings
def real_recordings(reference_dir, backend):
    print("\n=== 8. Real multi-recorder event recordings (--reference-dir) ==========")
    sys.path.insert(0, backend)
    warnings.simplefilter("ignore")
    from pathlib import Path
    from app.providers.comtrade import ComtradeProvider  # noqa: WPS433 (read-only use of the real importer)

    cfgs = sorted(glob.glob(os.path.join(reference_dir, "*.cfg")))
    srcs = []
    for cfg in cfgs:
        rec = ComtradeProvider().load(Path(cfg))
        st = rec.timing_info.start_time
        st = st.replace(tzinfo=timezone.utc) if st.tzinfo is None else st
        t = rec.waveform_data["time"].to_numpy()
        us = t * 1e6
        grid_dev = float(np.abs(us - np.rint(us)).max())
        t_us = np.rint(us).astype(np.int64)
        srcs.append(Src(os.path.basename(cfg).split("_")[0], start_us(st), t, t_us * 1_000_000))
        print(f"    {srcs[-1].name:<14} n={len(t):>7} start_us%1e6={start_us(st) % 1_000_000:>6} elapsed on integer-us grid: max deviation {grid_dev:.2e} us")
    prepare(srcs)
    print(f"\n    pairwise results (recorded integer-us timestamps; truth = exact equality):")
    print(f"    {'pair':<16}{'truth':>7}" + "".join(f"{p:>11}" for p in POLICIES) + "   (matched pairs per policy)")
    any_diff = False
    for i in range(len(srcs)):
        for j in range(i + 1, len(srcs)):
            a, b = srcs[i], srcs[j]
            n_truth, res = evaluate(a, b)
            row = f"    {a.name[:7]}-{b.name[:7]:<8}{n_truth:>7}" + "".join(f"{res[p]['matched']:>11}" for p in POLICIES)
            print(row)
            if any(res[p]["false_coincidence"] or res[p]["false_separation"] for p in ("us_key", "ns_key", "tol300", "ns_guard1")):
                any_diff = True
    print(f"\n    any disagreement between us_key / ns_key / tol300 / ns_guard1 on real data: {any_diff}")
    # sparsity of the synchronised table across all recorders
    allkeys = np.concatenate([key_ns(s) for s in srcs])
    uniq = np.unique(allkeys)
    print(f"    synchronised row count (unique ns instants) = {len(uniq)} vs sum of native rows = {len(allkeys)}"
          f"  -> {100 * (1 - len(uniq) / len(allkeys)):.3f}% of native samples share a row with another recorder")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--reference-dir", help="folder with .cfg/.dat files of one multi-recorder event (optional real-data section)")
    ap.add_argument("--backend", default="backend", help="path to the backend package root (for the real-data section)")
    args = ap.parse_args()

    np.set_printoptions(linewidth=200)
    print("Table S0 / D4 timestamp coincidence policy experiments")
    print(f"numpy {np.__version__}; TIME_ALIGNMENT_TOLERANCE_SECONDS = {TOL}")

    # Build + prepare sources inside each scenario via a thin wrapper so truth is relative to the pair.
    global report
    _report = report

    def prepared_report(title, a, b, note=""):
        prepare([a, b])
        return _report(title, a, b, note)

    report = prepared_report
    scenario_1_float_epoch()
    scenario_2_rates_recorded_us()
    scenario_3_multirate()
    scenario_4_sub_us()
    scenario_5_ideal_grid()
    scenario_6_duration()
    scenario_7_duplicates()
    if args.reference_dir:
        real_recordings(args.reference_dir, args.backend)


if __name__ == "__main__":
    main()
