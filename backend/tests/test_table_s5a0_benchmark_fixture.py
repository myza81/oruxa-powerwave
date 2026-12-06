"""Table Page Redesign S5a-0 -- the pinned synthetic multi-recorder benchmark fixture.

The fixture (`table_s5_oracle.benchmark`) is pure arithmetic: no file is stored, no private value is used, and the same keys come out on every
machine. These tests pin its documented characteristics with TWO techniques that share nothing with each other or with Oracle B:
numpy set operations (`np.unique`, `np.intersect1d`) and the closed-form construction arithmetic, then run Oracle B on the whole fixture.

SYNTHETIC data only (DEC-222).
"""

from __future__ import annotations

import hashlib
import itertools
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from table_s5_oracle import benchmark, canonical, oracle_b
from table_s5_oracle.oracle_b import Member

from app.domain.time_grouping import derive_time_groups

PINNED_KEYS_SHA256 = "95e306150f078fccf3862f72db07622c080d7737e67dd9c531a8ba9e7db8f321"          # the relative key arrays of the seven recordings, concatenated little-endian int64, scale 1


@pytest.fixture(scope="module")
def fixture():
    return benchmark.build()


def _members(fixture, participants=benchmark.EXPECTED_GROUP, columns=1) -> list[Member]:
    return [Member(m, tuple(fixture[m].absolute_keys()), active=m in participants, columns=tuple(f"c{i}" for i in range(columns))) for m in fixture]


class TestDocumentedCharacteristics:
    def test_seven_recordings_with_the_published_row_counts(self, fixture):
        assert list(fixture) == ["R1", "R2", "R3", "R4", "R5", "R6", "R7"]
        assert sum(r.rows for r in fixture.values()) == benchmark.TOTAL_ROWS == 228_976
        assert min(r.rows for r in fixture.values()) == 1_854 and max(r.rows for r in fixture.values()) == 151_713
        assert all(len(r.relative_keys) == r.rows for r in fixture.values())

    def test_every_recording_is_strictly_increasing_so_none_is_refused(self, fixture):
        for r in fixture.values():
            assert bool((np.diff(r.relative_keys) > 0).all()), r.member_id

    def test_mixed_sampling_rates_and_channel_counts_in_the_published_ranges(self, fixture):
        assert {r.rate_hz for r in fixture.values()} == {5000.0, 4800.0, 9600.0, 1200.0}
        assert all(42 <= r.analog_channels <= 126 and 88 <= r.digital_channels <= 420 for r in fixture.values())
        assert sum(r.analog_channels for r in fixture.values()) == 413 and sum(r.digital_channels for r in fixture.values()) == 1_166

    def test_distinct_canonical_instants_and_the_two_coinciding_pairs(self, fixture):
        union = np.unique(np.concatenate([r.relative_keys for r in fixture.values()]))
        assert len(union) == benchmark.DISTINCT_KEYS == 223_883
        coincidences = {(a, b): len(np.intersect1d(fixture[a].relative_keys, fixture[b].relative_keys)) for a, b in itertools.combinations(fixture, 2)}
        assert {pair: n for pair, n in coincidences.items() if n} == {("R1", "R3"): 3_239, ("R4", "R7"): 1_854}       # all 21 pairs: exactly two coincide
        everything = np.concatenate([r.relative_keys for r in fixture.values()])
        _, counts = np.unique(everything, return_counts=True)
        assert counts.max() == 2                                                                                  # no instant is shared by three recordings
        assert (counts == 2).sum() == 3_239 + 1_854                                                             # 2.2 % of native rows share a row

    def test_the_keys_are_pinned_by_checksum(self, fixture):
        digest = hashlib.sha256(b"".join(np.ascontiguousarray(fixture[m].relative_keys, dtype="<i8").tobytes() for m in fixture)).hexdigest()
        assert digest == PINNED_KEYS_SHA256

    def test_a_second_build_is_identical_and_every_key_matches_the_canonical_composition(self, fixture):
        again = benchmark.build()
        assert all(np.array_equal(fixture[m].relative_keys, again[m].relative_keys) for m in fixture)
        # the vectorised grid equals the canonical per-sample rule (Python round-half-even on the float product) on a sample of every recording
        for r in fixture.values():
            for k in (0, 1, 2, 7, r.rows // 2, r.rows - 2, r.rows - 1):
                assert int(r.relative_keys[k]) == r.start_offset_ns + canonical.elapsed_ns(k / r.rate_hz)

    def test_the_channel_values_are_a_deterministic_pure_function(self):
        assert benchmark.sample_value("R1", 3, 99) == benchmark.sample_value("R1", 3, 99)
        assert len({benchmark.sample_value("R1", c, n) for c in range(5) for n in range(50)}) > 200       # different coordinates, different values
        assert benchmark.describe() == benchmark.describe()


class TestGroupMembershipOfTheFixture:
    @staticmethod
    def _sources(fixture, left_out=()):
        base = datetime(2026, 3, 6, 2, 5, 0, tzinfo=timezone.utc)
        return [(m, "absolute", base + timedelta(microseconds=fixture[m].start_offset_ns // 1000), 0.0, (fixture[m].relative_keys[-1] - fixture[m].relative_keys[0]) / 1e9)
                for m in fixture if m not in left_out]

    def test_all_seven_recordings_are_one_authoritative_group(self, fixture):
        groups = derive_time_groups(self._sources(fixture))
        assert [sorted(g.source_ids) for g in groups] == [list(benchmark.EXPECTED_GROUP)] and groups[0].group_id == "R1"

    def test_without_the_long_reference_recording_the_chain_splits_exactly_where_the_timeline_does(self, fixture):
        groups = derive_time_groups(self._sources(fixture, left_out=("R1",)))
        assert sorted(sorted(g.source_ids) for g in groups) == [["R2", "R4", "R5", "R6", "R7"], ["R3"]]      # R3 starts at 29.7 s, after everyone else ends


class TestOracleBOnTheFullFixture:
    def test_one_column_per_recording_the_full_union_and_its_missing_cell_structure(self, fixture):
        result = oracle_b.synchronise(_members(fixture))
        expected = benchmark.expected_counts()
        assert result.eligible and len(result.rows) == expected["union_rows"] == 223_883
        present = sum(1 for row in result.rows for cell in row.cells if cell is not None)
        assert present == expected["present_cells"] == 228_976                                                  # every native sample appears exactly once
        assert sum(row.cells.count(None) for row in result.rows) == expected["missing_cells"] == 1_338_205      # 223,883 x 7 - 228,976
        assert sum(1 for row in result.rows if row.cells.count(None) == 5) == 5_093                              # the coinciding rows carry two samples
        assert [row.key for row in result.rows] == sorted({k for m in _members(fixture) for k in m.keys})

    def test_inactive_recordings_contribute_nothing_and_the_group_is_unchanged(self, fixture):
        participants = ("R1", "R3", "R4", "R7")                                                                  # R2, R5, R6 have no active column
        result = oracle_b.synchronise(_members(fixture, participants))
        expected = benchmark.expected_counts(participants=participants)
        assert result.participants == participants and len(result.rows) == expected["union_rows"]
        assert expected["union_rows"] == 151_713 + 22_000 + 12_000 + 1_854 - 3_239 - 1_854
        assert sum(row.cells.count(None) for row in result.rows) == expected["missing_cells"]

    def test_a_member_pair_with_the_long_reference_inactive(self, fixture):
        participants = ("R2", "R3", "R4", "R5", "R6", "R7")                                                      # R1 stays the authoritative origin but shows nothing
        result = oracle_b.synchronise(_members(fixture, participants))
        assert len(result.rows) == benchmark.expected_counts(participants=participants)["union_rows"] == 77_263 - 1_854   # R3's 3,239 overlap rows were R1's, not shown

    def test_the_scalable_variant_keeps_the_coincidence_ratio(self):
        big = benchmark.build(scale=3)
        union = np.unique(np.concatenate([r.relative_keys for r in big.values()]))
        counts = benchmark.expected_counts(scale=3)
        assert len(union) == counts["union_rows"] == 3 * 223_883 and counts["native_rows"] == 3 * benchmark.TOTAL_ROWS
        assert len(np.intersect1d(big["R1"].relative_keys, big["R3"].relative_keys)) == 3 * 3_239
