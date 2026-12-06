"""S5a-1: mutation checks of the production-versus-oracle comparison itself.

Each test breaks the production synchronisation engine in one specific, plausible way and requires the comparison (`test_table_sync_oracle_comparison.compare`)
to FAIL on at least one seeded scenario. A comparison that cannot fail proves nothing; these show it can, for the defect classes that matter: off-by-one native
indices, an exclusive inclusive bound, the wrong tie, lost coincidences, a shifted key, a missing cell filled with zero and a skipped Policy C refusal.
"""

from __future__ import annotations

import random

import numpy as np
import pytest

from app.services import table_sync_eligibility, table_sync_service
from app.services.table_sync_union import UnionIndex
from table_s5_oracle import scenario
from table_s5_oracle.oracle_b import Member
from test_table_sync_oracle_comparison import compare

SEEDS = range(0, 60)


def detects(seeds=SEEDS, inject=None) -> bool:
    for seed in seeds:
        built = scenario.build(seed, inject=inject)
        try:
            compare(built.members, label=f"mutant seed {seed}", values=built.values, rng=random.Random(seed))
        except (AssertionError, ValueError, KeyError, IndexError, TypeError):
            return True
    return False


def test_the_unmutated_engine_passes_the_same_seeds():
    assert not detects()


def test_the_tie_scenario_passes_on_the_unmutated_engine():
    base = 1_772_791_500 * 10**9 + 123_456_000
    members = [Member("a", tuple(base + 2 * i for i in range(40))), Member("b", tuple(base + 1 + 4 * i for i in range(20)))]
    for seed in range(30):
        assert compare(members, label="ties", rng=random.Random(seed)) == "eligible"


def test_an_off_by_one_native_index_is_detected(monkeypatch):
    original = UnionIndex.window

    def wrong(self, start, count):
        rows = original(self, start, count)
        rows.native[0] = np.where(rows.native[0] >= 0, rows.native[0] + 1, rows.native[0])
        return rows
    monkeypatch.setattr(UnionIndex, "window", wrong)
    assert detects()


def test_an_exclusive_upper_bound_is_detected(monkeypatch):
    def wrong(self, lower, upper):
        start = self.rank(lower)
        return start, max(start, self.rank(upper))
    monkeypatch.setattr(UnionIndex, "range_rows", wrong)
    assert detects()


def test_the_wrong_tie_is_detected(monkeypatch):
    def wrong(self, target, row_start, row_end):
        """nearest_row with the tie going to the LATER row."""
        if row_end <= row_start:
            return "no_rows", None, None
        first_key, last_key = self.key_at(row_start), self.key_at(row_end - 1)
        if target < first_key or target > last_key:
            return "outside_range", None, None
        after = max(row_start, min(self.rank(target), row_end - 1))
        after_key = self.key_at(after)
        if after_key == target or after == row_start:
            return "found", after, after_key
        before_key = self.key_at(after - 1)
        return ("found", after - 1, before_key) if target - before_key < after_key - target else ("found", after, after_key)
    monkeypatch.setattr(UnionIndex, "nearest_row", wrong)
    base = 1_772_791_500 * 10**9 + 123_456_000
    members = [Member("a", tuple(base + 2 * i for i in range(40))), Member("b", tuple(base + 1 + 4 * i for i in range(20)))]   # 1 ns gaps and 2 ns gaps: ties abound
    with pytest.raises(AssertionError):
        for seed in range(30):
            compare(members, label="ties", rng=random.Random(seed))


def test_lost_coincidences_are_detected(monkeypatch):
    original = UnionIndex._build_coincidence

    def wrong(self):
        original(self)
        self.surplus = np.zeros_like(self.surplus)
        self.rows = sum(self.native_rows)
    monkeypatch.setattr(UnionIndex, "_build_coincidence", wrong)
    assert detects()


def test_a_shifted_key_is_detected(monkeypatch):
    original = table_sync_service._relative_keys

    def wrong(evaluation, source_id):
        keys = original(evaluation, source_id)
        return keys + 1 if source_id == evaluation.participant_ids[-1] else keys
    monkeypatch.setattr(table_sync_service, "_relative_keys", wrong)
    assert detects()


def test_a_missing_cell_filled_with_zero_is_detected(monkeypatch):
    original = table_sync_service._sync_column

    def wrong(column, kind, unit, samples, native):
        data = original(column, kind, unit, samples, native)
        data.values = [0.0 if v is None else v for v in data.values]
        return data
    monkeypatch.setattr(table_sync_service, "_sync_column", wrong)
    assert detects()


def test_a_skipped_policy_c_refusal_is_detected(monkeypatch):
    monkeypatch.setattr(table_sync_eligibility, "_gate_integrity", lambda participant_ids, members: [])
    assert detects(range(1000, 1150), inject="random")


def test_a_skipped_anchor_refusal_is_detected(monkeypatch):
    from app.services.table_sync_provenance import AnchorAssessment
    monkeypatch.setattr(table_sync_eligibility, "assess_anchor", lambda active: AnchorAssessment(True, None, "mutant"))
    assert detects(range(1000, 1150), inject="random")
