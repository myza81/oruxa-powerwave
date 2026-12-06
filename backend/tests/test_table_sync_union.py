"""S5a-1: the production O3 union index (`app.services.table_sync_union`) against the independent references -- Oracle B (`oracle_b.synchronise`), the
brute-force union and a dense O1 reference built here from numpy set arithmetic. Pure int64 arrays: no recording, no HTTP.

Every comparison is EXACT (integer keys, native indices, row counts, ranges, nearest rows). A failure names the seed, which reproduces the scenario.
"""

from __future__ import annotations

import random

import numpy as np
import pytest

from app.services.table_sync_union import KEY_LIMIT, UnionIndex
from table_s5_oracle import benchmark, oracle_b, scenario, verify
from table_s5_oracle.oracle_b import Member

SEEDS = range(0, int(__import__("os").environ.get("TABLE_S5_PROPERTY_SEEDS", "300")))


def arrays(*key_lists) -> list[np.ndarray]:
    return [np.array(k, dtype=np.int64) for k in key_lists]


def relative(*key_lists) -> tuple[list[np.ndarray], int]:
    """Canonical (absolute) keys -> the group-origin-relative int64 arrays the engine works on, and the origin that was subtracted."""
    origin = min(min(k) for k in key_lists)
    return [np.array([int(v) - origin for v in k], dtype=np.int64) for k in key_lists], origin


class DenseReference:
    """O1: the simplest possible union -- one sorted unique key array and one dense native-index array per member (test reference only)."""

    def __init__(self, keys: list[np.ndarray]) -> None:
        self.union = np.unique(np.concatenate(keys))
        self.native = []
        for k in keys:
            dense = np.full(len(self.union), -1, dtype=np.int64)
            dense[np.searchsorted(self.union, k)] = np.arange(len(k), dtype=np.int64)
            self.native.append(dense)

    def window(self, start: int, count: int):
        return self.union[start:start + count], [d[start:start + count] for d in self.native]

    def range_rows(self, lower: int, upper: int) -> tuple[int, int]:
        start = int(np.searchsorted(self.union, lower, side="left"))
        return start, max(start, int(np.searchsorted(self.union, upper, side="right")))


def assert_same_as_dense(index: UnionIndex, dense: DenseReference, rng: random.Random, label: str) -> None:
    assert index.rows == len(dense.union), label
    probes = {0, max(0, index.rows - 1), index.rows // 2, index.rows, index.rows + 5}
    probes.update(rng.randrange(0, index.rows + 1) for _ in range(8))
    for start in sorted(probes):
        for count in (0, 1, 7, 64):
            got = index.window(start, count)
            keys, native = dense.window(start, count)
            assert np.array_equal(got.keys, keys), f"{label}: keys at {start}+{count}"
            for g, e in zip(got.native, native):
                assert np.array_equal(g, e), f"{label}: native indices at {start}+{count}"
    for _ in range(10):
        lower = rng.choice(dense.union.tolist()) + rng.choice((-1, 0, 0, 1)) if index.rows else 0
        upper = lower + rng.choice((0, 1, 5000, 10**9))
        assert index.range_rows(lower, upper) == dense.range_rows(lower, upper), f"{label}: range [{lower}, {upper}]"


class TestAgainstOracleB:
    @pytest.mark.parametrize("seed", SEEDS)
    def test_random_clean_groups_match_oracle_b_and_the_brute_force_union(self, seed):
        built = scenario.build(seed, inject=None)
        participants = [m for m in built.members if m.active]
        if len(participants) < 2:
            pytest.skip("fewer than two participants")
        expected = oracle_b.synchronise(built.members)
        rel, origin = relative(*[m.keys for m in participants])
        index = UnionIndex(rel)
        assert expected.eligible and index.rows == len(expected.rows)
        window = index.window(0, index.rows)
        assert [k + origin for k in window.keys.tolist()] == [row.key for row in expected.rows]
        for column, cells in enumerate(zip(*[row.cells for row in expected.rows])):
            assert [None if v < 0 else v for v in window.native[column].tolist()] == list(cells)
        assert [(r.key, r.cells) for r in expected.rows] == verify.brute_force_union(built.members)
        assert_same_as_dense(index, DenseReference(rel), random.Random(seed), f"seed {seed}")

    @pytest.mark.parametrize("seed", range(0, 80))
    def test_range_and_nearest_agree_with_oracle_b(self, seed):
        built = scenario.build(seed, inject=None)
        participants = [m for m in built.members if m.active]
        if len(participants) < 2:
            pytest.skip("fewer than two participants")
        expected = oracle_b.synchronise(built.members)
        rel, origin = relative(*[m.keys for m in participants])
        index = UnionIndex(rel)
        rng = random.Random(seed)
        keys = [row.key for row in expected.rows]
        for _ in range(12):
            lower = rng.choice(keys) + rng.choice((-3, -1, 0, 1, 3))
            upper = lower + rng.choice((0, 1, 400_000, 3_000_000, 10**10))
            assert index.range_rows(lower - origin, upper - origin) == expected.range_rows(lower, upper), (seed, lower, upper)
            target = rng.choice(keys) + rng.choice((-2, -1, 0, 0, 1, 2, 123_456))
            start = rng.randrange(0, len(keys))
            end = rng.randrange(start, len(keys) + 1)
            want = expected.nearest(target, start, end)
            status, row, key = index.nearest_row(target - origin, start, end)
            assert status == want["status"], (seed, target, start, end)
            if status == "found":
                assert (row, key + origin) == (want["row"], want["key"]), (seed, target, start, end)


class TestDeterministicShapes:
    def test_fully_coincident_recordings(self):
        keys = list(range(0, 1000, 10))
        index = UnionIndex(arrays(keys, keys, keys))
        assert index.rows == 100 and index.coincident_keys == 100
        assert index.window(0, 100).native[2].tolist() == list(range(100))

    def test_fully_non_coincident_recordings_need_no_coincidence_index(self):
        index = UnionIndex(arrays(range(0, 100, 3), range(1, 100, 3), range(2, 100, 3)))
        assert index.coincident_keys == 0 and index.rows == 100
        assert index.window(0, 100).keys.tolist() == list(range(100))
        assert index.nbytes == sum(index.keys[i].nbytes for i in range(3)) + index.shared.nbytes + index.multiplicity.nbytes + index.surplus.nbytes

    def test_one_key_shared_by_three_or_more_recordings(self):
        index = UnionIndex(arrays([1, 5, 9], [2, 5, 8], [3, 5, 7], [4, 5, 6], [5]))
        shared = index.window(0, index.rows)
        assert index.coincident_keys == 1 and int(index.multiplicity[0]) == 5
        assert index.rows == 3 + 3 + 3 + 3 + 1 - 4 and shared.keys.tolist() == [1, 2, 3, 4, 5, 6, 7, 8, 9]
        row_of_5 = shared.keys.tolist().index(5)
        assert [int(n[row_of_5]) for n in shared.native] == [1, 1, 1, 1, 0]
        assert index.key_at(row_of_5) == 5 and index.rank(5) == row_of_5

    def test_a_single_recording_is_a_valid_degenerate_index(self):
        index = UnionIndex(arrays([4, 8, 15]))
        assert index.rows == 3 and index.window(1, 5).keys.tolist() == [8, 15]

    def test_mixed_rates_and_negative_keys(self):
        a = [-3_000_000_000 + i * 833_333 for i in range(50)]
        b = [-3_000_000_000 + i * 1_000_000 for i in range(40)]
        index = UnionIndex(arrays(a, b))
        dense = DenseReference(arrays(a, b))
        assert_same_as_dense(index, dense, random.Random(3), "mixed rates")
        assert index.key_at(0) == -3_000_000_000 and index.range_rows(-10**12, 10**12) == (0, index.rows)

    def test_window_beyond_the_end_is_empty_and_partial_at_the_end(self):
        index = UnionIndex(arrays([1, 2, 3], [3, 4]))
        assert index.window(index.rows, 10).keys.tolist() == [] and index.window(index.rows + 9, 3).keys.tolist() == []
        assert index.window(3, 10).keys.tolist() == [4]
        assert [n.tolist() for n in index.window(index.rows, 10).native] == [[], []]

    def test_inclusive_bounds_and_empty_intervals(self):
        index = UnionIndex(arrays([10, 20, 30], [15, 25]))
        assert index.range_rows(10, 10) == (0, 1) and index.range_rows(10, 15) == (0, 2) and index.range_rows(11, 14) == (1, 1)
        assert index.range_rows(31, 99) == (index.rows, index.rows) and index.range_rows(-99, 9) == (0, 0)
        with pytest.raises(ValueError):
            index.range_rows(5, 4)

    def test_nearest_ties_resolve_to_the_earlier_row_and_outside_is_reported(self):
        index = UnionIndex(arrays([10, 20, 40]))
        assert index.nearest_row(15, 0, 3) == ("found", 0, 10)           # 15 is equally near 10 and 20 -> the earlier
        assert index.nearest_row(16, 0, 3) == ("found", 1, 20)
        assert index.nearest_row(40, 0, 3) == ("found", 2, 40) and index.nearest_row(10, 0, 3) == ("found", 0, 10)
        assert index.nearest_row(9, 0, 3)[0] == "outside_range" and index.nearest_row(41, 0, 3)[0] == "outside_range"
        assert index.nearest_row(30, 0, 2)[0] == "outside_range" and index.nearest_row(30, 1, 3) == ("found", 1, 20)
        assert index.nearest_row(5, 2, 2) == ("no_rows", None, None)

    def test_equal_keys_are_the_only_coincidence_no_tolerance(self):
        index = UnionIndex(arrays([1000, 2000], [1001, 2000]))
        assert index.rows == 3 and index.coincident_keys == 1 and index.window(0, 3).keys.tolist() == [1000, 1001, 2000]

    def test_input_order_of_the_recordings_changes_only_the_column_order(self):
        a, b, c = [1, 4, 9, 12], [4, 5, 12], [2, 12, 13]
        forward, backward = UnionIndex(arrays(a, b, c)), UnionIndex(arrays(c, b, a))
        f, r = forward.window(0, 99), backward.window(0, 99)
        assert f.keys.tolist() == r.keys.tolist()
        for i, j in ((0, 2), (1, 1), (2, 0)):
            assert f.native[i].tolist() == r.native[j].tolist()


class TestPreconditionsAndOverflow:
    def test_rejects_unsorted_duplicate_or_wrongly_typed_arrays(self):
        with pytest.raises(ValueError):
            UnionIndex(arrays([1, 3, 2]))
        with pytest.raises(ValueError):
            UnionIndex(arrays([1, 2, 2]))
        with pytest.raises(ValueError):
            UnionIndex([np.array([1.0, 2.0])])
        with pytest.raises(ValueError):
            UnionIndex([np.array([], dtype=np.int64)])
        with pytest.raises(ValueError):
            UnionIndex([])

    def test_keys_beyond_the_transportable_range_are_refused_not_wrapped(self):
        with pytest.raises(ValueError):
            UnionIndex(arrays([0, KEY_LIMIT + 1]))
        with pytest.raises(ValueError):
            UnionIndex(arrays([-KEY_LIMIT - 1, 0]))

    def test_the_safe_integer_boundaries_are_exact(self):
        a, b = [-KEY_LIMIT, -1, KEY_LIMIT], [-KEY_LIMIT, KEY_LIMIT]
        index = UnionIndex(arrays(a, b))
        assert index.rows == 3 and index.coincident_keys == 2
        assert index.key_at(0) == -KEY_LIMIT and index.key_at(2) == KEY_LIMIT
        assert index.range_rows(-KEY_LIMIT, KEY_LIMIT) == (0, 3) and index.range_rows(KEY_LIMIT, KEY_LIMIT) == (2, 3)
        assert index.window(0, 3).native[1].tolist() == [0, -1, 1]

    def test_arbitrary_python_integer_bounds_never_overflow_or_use_floats(self):
        index = UnionIndex(arrays([10, 20], [20, 30]))
        huge = 10**30
        assert index.rank(huge) == index.rows and index.rank(-huge) == 0
        assert index.range_rows(-huge, huge) == (0, index.rows) and index.range_rows(huge, huge + 1) == (index.rows, index.rows)
        assert index.nearest_row(huge, 0, index.rows)[0] == "outside_range" and index.nearest_row(-huge, 0, index.rows)[0] == "outside_range"

    def test_many_members_with_one_shared_key(self):
        members = [list(range(m, 1000, 64)) + [5000] for m in range(32)]
        index = UnionIndex(arrays(*members))
        assert index.coincident_keys == 1 and int(index.multiplicity[0]) == 32 and index.rows == 32 * 16 + 1       # 32 interleaved grids of 16 keys each, plus one key all share


class TestTheBenchmarkFixture:
    def test_pinned_union_size_and_coincidences(self):
        fixture = benchmark.build(1)
        index = UnionIndex([r.relative_keys for r in fixture.values()])
        expected = benchmark.expected_counts(1)
        assert index.rows == expected["union_rows"] == benchmark.DISTINCT_KEYS
        assert index.coincident_keys == expected["coincident_rows"]
        assert index.native_rows == tuple(benchmark._ROWS.values())

    def test_a_participant_subset_has_its_own_pinned_counts(self):
        fixture = benchmark.build(1)
        for subset in (("R1", "R3"), ("R4", "R7"), ("R1", "R2"), ("R2", "R5", "R6")):
            index = UnionIndex([fixture[m].relative_keys for m in subset])
            assert index.rows == benchmark.expected_counts(1, subset)["union_rows"], subset

    def test_windows_agree_with_the_dense_reference_across_the_fixture(self):
        fixture = benchmark.build(1)
        keys = [r.relative_keys for r in fixture.values()]
        index, dense = UnionIndex(keys), DenseReference(keys)
        assert_same_as_dense(index, dense, random.Random(benchmark.SEED), "benchmark")
