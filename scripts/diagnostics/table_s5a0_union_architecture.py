"""Table Page Redesign S5a-0 -- union-architecture comparison (read-only DIAGNOSTIC; not production code, not imported by the application).

Compares three ways a future S5 backend could answer "give me union rows [a, b)" for a group of recordings, on the pinned SYNTHETIC multi-recorder
fixture (`backend/tests/table_s5_oracle/benchmark.py`) and its scalable variants. Every prototype here is a few lines of numpy written to
MEASURE memory and latency; none is the S5a-1 implementation, and the figures describe these prototypes on one machine, not production.

  O1  dense      union key array U (int64) + one dense int32 "native row at each union row" array per member      (U*8 + M*U*4 bytes)
  O2  sparse     one int32 "union row of each native row" array per member; no union key array                    (sum(N_m)*4 bytes)
  O3  implicit   NO union index at all: only the sorted keys that two or more members share (the coincidence index);
                 a union row's key is found by binary search over the key space (rank selection); every member's own sorted key array is
                 the only large structure and it already exists as the recording's time axis                      (C*(8+1) bytes, C = shared keys)

All three are checked against each other (and O1 against numpy set arithmetic) before anything is timed. Run from the repository root:

    python scripts/diagnostics/table_s5a0_union_architecture.py [--scales 1 10 50] [--repeat 5]

Output is plain text; the committed copy is docs/project-memory/evidence/table-s5a0-union-architecture.txt.
"""

from __future__ import annotations

import argparse
import os
import platform
import statistics
import sys
import time
import tracemalloc
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend" / "tests"))
from table_s5_oracle import benchmark  # noqa: E402


# ---- O1 dense ---------------------------------------------------------------------------------------------------------------------------
class DenseUnion:
    def __init__(self, keys: list[np.ndarray]):
        self.union = np.unique(np.concatenate(keys))
        self.native_at = []
        for k in keys:
            dense = np.full(len(self.union), -1, dtype=np.int32)
            dense[np.searchsorted(self.union, k)] = np.arange(len(k), dtype=np.int32)
            self.native_at.append(dense)

    @property
    def rows(self) -> int:
        return len(self.union)

    def nbytes(self) -> int:
        return self.union.nbytes + sum(a.nbytes for a in self.native_at)

    def window(self, start: int, stop: int):
        return self.union[start:stop], [a[start:stop] for a in self.native_at]


# ---- O2 sparse positions ----------------------------------------------------------------------------------------------------------------
class SparseUnion:
    def __init__(self, keys: list[np.ndarray]):
        self.keys = keys
        concatenated = np.concatenate(keys)
        _, inverse = np.unique(concatenated, return_inverse=True)
        self.rows = int(inverse.max()) + 1
        dtype = np.int32 if self.rows < 2**31 else np.int64
        bounds = np.cumsum([0] + [len(k) for k in keys])
        self.position = [inverse[bounds[i]:bounds[i + 1]].astype(dtype) for i in range(len(keys))]

    def nbytes(self) -> int:
        return sum(p.nbytes for p in self.position)

    def window(self, start: int, stop: int):
        natives = []
        row_keys = np.full(stop - start, np.iinfo(np.int64).max, dtype=np.int64)
        for member, pos in enumerate(self.position):
            lo, hi = np.searchsorted(pos, [start, stop])
            cell = np.full(stop - start, -1, dtype=np.int32)
            cell[pos[lo:hi] - start] = np.arange(lo, hi, dtype=np.int32)
            np.minimum.at(row_keys, pos[lo:hi] - start, self.keys[member][lo:hi])
            natives.append(cell)
        return row_keys, natives


# ---- O3 implicit union + coincidence index ----------------------------------------------------------------------------------------------
class ImplicitUnion:
    """Union rank of a key r(k) = sum_m count_m(< k) - extra(k), where extra(k) = sum over shared keys c < k of (multiplicity(c) - 1)."""

    def __init__(self, keys: list[np.ndarray]):
        self.keys = keys
        shared = np.unique(np.concatenate([np.intersect1d(keys[i], keys[j], assume_unique=True)
                                           for i in range(len(keys)) for j in range(i + 1, len(keys))] or [np.empty(0, dtype=np.int64)]))
        self.shared = shared
        multiplicity = np.zeros(len(shared), dtype=np.int8)
        for k in keys:
            multiplicity += np.isin(shared, k, assume_unique=True).astype(np.int8)
        self.extra = np.concatenate([[0], np.cumsum(multiplicity.astype(np.int64) - 1)])      # extra[i] = duplicates among the first i shared keys
        self.rows = int(sum(len(k) for k in keys) - self.extra[-1])
        self.multiplicity = multiplicity

    def nbytes(self) -> int:
        return self.shared.nbytes + self.extra.nbytes + self.multiplicity.nbytes

    def rank(self, key: int) -> int:
        below = sum(int(np.searchsorted(k, key, side="left")) for k in self.keys)
        return below - int(self.extra[np.searchsorted(self.shared, key, side="left")])

    def key_at(self, row: int) -> int:
        """The smallest key whose rank is > row, minus... i.e. the key of union row `row` (binary search over the key space)."""
        lo = min(int(k[0]) for k in self.keys)
        hi = max(int(k[-1]) for k in self.keys) + 1
        while lo < hi:                                     # first key with rank(key + 1) > row, i.e. the row-th smallest distinct key
            mid = (lo + hi) // 2
            if self.rank(mid + 1) > row:
                hi = mid
            else:
                lo = mid + 1
        return lo

    def window(self, start: int, stop: int):
        first = self.key_at(start)
        pointers = [int(np.searchsorted(k, first, side="left")) for k in self.keys]
        out_keys, natives = [], [[] for _ in self.keys]
        for _ in range(stop - start):
            heads = [(int(k[p]), m) for m, (k, p) in enumerate(zip(self.keys, pointers)) if p < len(k)]
            if not heads:
                break
            key = min(h[0] for h in heads)
            out_keys.append(key)
            for m, (k, p) in enumerate(zip(self.keys, pointers)):
                if p < len(k) and int(k[p]) == key:
                    natives[m].append(p)
                    pointers[m] += 1
                else:
                    natives[m].append(-1)
        return np.array(out_keys, dtype=np.int64), [np.array(n, dtype=np.int32) for n in natives]


# ---- harness ----------------------------------------------------------------------------------------------------------------------------
def _median_ms(fn, repeat: int) -> float:
    times = []
    for _ in range(repeat):
        t0 = time.perf_counter()
        fn()
        times.append((time.perf_counter() - t0) * 1000)
    return statistics.median(times)


def _build_with_peak(cls, keys):
    tracemalloc.start()
    t0 = time.perf_counter()
    obj = cls(keys)
    elapsed = (time.perf_counter() - t0) * 1000
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return obj, elapsed, peak


def _check_agreement(dense: DenseUnion, sparse: SparseUnion, implicit: ImplicitUnion, rng: np.random.Generator, rows: int) -> None:
    assert dense.rows == sparse.rows == implicit.rows == rows, (dense.rows, sparse.rows, implicit.rows, rows)
    for start in [0, rows - 200, *rng.integers(0, rows - 200, size=25).tolist()]:
        stop = start + 200
        k1, n1 = dense.window(start, stop)
        k2, n2 = sparse.window(start, stop)
        k3, n3 = implicit.window(start, stop)
        assert np.array_equal(k1, k2) and np.array_equal(k1, k3), f"keys differ at {start}"
        for a, b, c in zip(n1, n2, n3):
            assert np.array_equal(a, b) and np.array_equal(a, c), f"cells differ at {start}"


def run(scale: int, repeat: int) -> None:
    fixture = benchmark.build(scale)
    keys = [r.relative_keys for r in fixture.values()]
    expected = benchmark.expected_counts(scale)
    members = len(keys)
    native = sum(len(k) for k in keys)
    print(f"\n=== scale {scale}: {members} recordings, {native:,} native rows, {expected['union_rows']:,} union rows, {expected['coincident_rows']:,} shared keys ===")
    print(f"member key arrays (exist already as the recordings' own time axes, int64): {sum(k.nbytes for k in keys) / 1e6:,.1f} MB")
    structures = {}
    for name, cls in (("O1 dense", DenseUnion), ("O2 sparse", SparseUnion), ("O3 implicit", ImplicitUnion)):
        obj, build_ms, peak = _build_with_peak(cls, keys)
        structures[name] = obj
        print(f"{name:12s} build {build_ms:9.1f} ms   resident {obj.nbytes() / 1e6:9.2f} MB   build peak (python-tracked) {peak / 1e6:9.1f} MB")
    _check_agreement(structures["O1 dense"], structures["O2 sparse"], structures["O3 implicit"], np.random.default_rng(benchmark.SEED), expected["union_rows"])
    rows = expected["union_rows"]
    probes = {"first window (rows 0..200)": 0, "middle window": rows // 2, "distant window (last 200 rows)": rows - 200}
    print("window of 200 union rows, median ms (all three agree row for row):")
    for label, start in probes.items():
        cells = "   ".join(f"{name.split()[0]} {_median_ms(lambda s=obj, a=start: s.window(a, a + 200), repeat):8.3f}" for name, obj in structures.items())
        print(f"  {label:34s} {cells}")
    rng = np.random.default_rng(1)
    starts = rng.integers(0, rows - 200, size=40).tolist()
    for name, obj in structures.items():
        t = _median_ms(lambda s=obj: [s.window(a, a + 200) for a in starts[:10]], max(1, repeat // 2)) / 10
        print(f"  random-access window {name.split()[0]}: {t:8.3f} ms")


def incremental(repeat: int) -> None:
    fixture = benchmark.build(1)
    keys = [r.relative_keys for r in fixture.values()]
    print("\n=== membership change: a seventh recording joins a six-recording group (scale 1) ===")
    print(f"  full rebuild O1 dense   {_median_ms(lambda: DenseUnion(keys), repeat):9.1f} ms")
    print(f"  full rebuild O2 sparse  {_median_ms(lambda: SparseUnion(keys), repeat):9.1f} ms")
    base = ImplicitUnion(keys[:6])

    def add_member():
        new = keys[6]
        fresh = np.unique(np.concatenate([base.shared] + [np.intersect1d(k, new, assume_unique=True) for k in keys[:6]]))
        return fresh
    print(f"  O3 implicit: new shared keys only (6 pairwise intersections with the new member)  {_median_ms(add_member, repeat):9.1f} ms")
    print(f"  adding a channel of an already participating recording: no union work in any option (the union depends on timestamps only)")


def projection() -> None:
    print("\n=== resident-memory projection (formula, not measurement) ===")
    print("  O1 = U*8 + M*U*4   O2 = sum(N_m)*4   O3 = C*(8+8+1);  M recordings, U union rows, C shared keys; the fixture's shared-key ratio (5,093 of 228,976 rows)")
    for label, n_total, members, groups in (("fixture", 228_976, 7, 1), ("10x", 2_289_760, 7, 1), ("100x", 22_897_600, 7, 1), ("fixture, 4 groups cached", 228_976, 7, 4),
                                           ("100x, 4 groups cached", 22_897_600, 7, 4)):
        shared = round(n_total * benchmark.expected_counts()['coincident_rows'] / benchmark.TOTAL_ROWS)
        union = n_total - shared
        o1 = (union * 8 + members * union * 4) * groups
        o2 = n_total * 4 * groups
        o3 = shared * 17 * groups
        print(f"  {label:26s} union {union:>12,}  O1 {o1 / 1e6:10.1f} MB   O2 {o2 / 1e6:9.1f} MB   O3 {o3 / 1e6:8.2f} MB")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scales", type=int, nargs="*", default=[1, 10])
    parser.add_argument("--repeat", type=int, default=5)
    args = parser.parse_args()
    print("Table S5a-0 union-architecture comparison (DIAGNOSTIC PROTOTYPES, synthetic fixture)")
    print(f"environment: {platform.system()} {platform.release()} {platform.machine()}, python {platform.python_version()}, numpy {np.__version__}, "
          f"{os.cpu_count()} logical CPUs, single process, warm file cache; timings are medians of {args.repeat} runs")
    print(benchmark.describe())
    for scale in args.scales:
        run(scale, args.repeat)
    incremental(args.repeat)
    projection()


if __name__ == "__main__":
    main()
