"""Unit tests for app.services.table_time_service (Table Page Redesign S4): per-table inclusive time range and nearest-native-row resolution, in the
table's own authoritative time basis.

ORACLE. The code under test never produces an expected value here. Every fixture axis is built from a list of EXACT integer nanoseconds
(`ns / 1e9` for the DataFrame, the integer list itself for the oracle), and expectations come from brute force over those integers
(`[i for i, t in enumerate(ns) if lo <= t <= hi]`, `min(..., key=(abs(t - target), t))`) plus literals. Absolute instants are checked against
`datetime` / `calendar`, never against the service's own origin arithmetic.
"""

from __future__ import annotations

import calendar
import random
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from app.domain.source_timezone import TimeBasis
from app.services.errors import (
    InvalidTableTimeRangeError,
    InvalidTableWindowError,
    TableTimeAmbiguousError,
    TableTimeAxisNotOrderedError,
    TableTimeBasisMismatchError,
    TableTimeOutsideCoverageError,
    TableTimeReferenceChangedError,
    UnsupportedTimeAxisError,
)
from app.services.table_time_service import TableTimeSpec, resolve_table_nearest, resolve_table_range
from tests.test_table_data_service import START_UTC, UTC, _active

NS = 1_000_000_000
EPOCH0 = calendar.timegm(START_UTC.utctimetuple())          # whole seconds of the origin
FRAC0 = START_UTC.microsecond * 1000                         # 123,456,000 ns


def _axis(ns: list[int], **kwargs):
    """An absolute (verified UTC) recording whose native timestamps are exactly `ns` integer nanoseconds after START_UTC."""
    return _active(time=np.array([v / 1e9 for v in ns], dtype=np.float64), **kwargs)


def absolute(ns_after_origin: int) -> TableTimeSpec:
    total = FRAC0 + ns_after_origin
    return TableTimeSpec(kind="absolute", epoch_s=EPOCH0 + total // NS, frac_ns=total % NS)


def elapsed(ns: int) -> TableTimeSpec:
    return TableTimeSpec(kind="elapsed", elapsed_ns=ns)


def clock(seconds: float) -> TableTimeSpec:
    return TableTimeSpec(kind="time_of_day", time_of_day_ns=int(round(seconds * NS)))


def brute_range(ns: list[int], lo: int, hi: int) -> tuple[int, int]:
    inside = [i for i, t in enumerate(ns) if lo <= t <= hi]
    return (inside[0], inside[-1] + 1) if inside else (None, None)


def brute_nearest(ns: list[int], lo_row: int, hi_row: int, target: int) -> int | None:
    rows = range(lo_row, hi_row)
    if not rows or target < ns[lo_row] or target > ns[hi_row - 1]:
        return None
    chosen = min((abs(ns[i] - target), ns[i]) for i in rows)[1]   # smallest distance, the EARLIER timestamp on a tie
    return min(i for i in rows if ns[i] == chosen)                 # the first row of that timestamp


UNIFORM = [i * 1_000_000 for i in range(100)]                                   # 1 kHz, 100 rows: 0 .. 99 ms
MULTI_RATE = [i * 1_000_000 for i in range(50)] + [49_000_000 + (i + 1) * 200_000 for i in range(250)]     # 1 kHz then 5 kHz
HIRES = [i * 123 for i in range(1000)]                                          # 123 ns steps: far below a millisecond


class TestAbsoluteRange:
    def test_exact_bounds_are_inclusive_at_both_ends(self):
        active = _axis(UNIFORM)
        result = resolve_table_range(active, start=absolute(10_000_000), end=absolute(20_000_000))
        assert (result.row_start, result.row_end) == (10, 21)               # rows 10 .. 20 inclusive
        assert (result.first_elapsed_ns, result.last_elapsed_ns) == (10_000_000, 20_000_000)
        assert result.total_row_count == 100 and result.time.kind == "absolute"

    def test_bounds_between_native_samples_include_only_actual_samples(self):
        active = _axis(UNIFORM)
        result = resolve_table_range(active, start=absolute(10_000_001), end=absolute(19_999_999))
        assert (result.row_start, result.row_end) == (11, 20)               # 11 .. 19; neither boundary sample is invented or substituted
        assert result.first_elapsed_ns == 11_000_000 and result.last_elapsed_ns == 19_000_000

    def test_from_equals_to_selects_the_sample_at_that_instant(self):
        active = _axis(UNIFORM)
        one = resolve_table_range(active, start=absolute(42_000_000), end=absolute(42_000_000))
        assert (one.row_start, one.row_end) == (42, 43)

    def test_from_equals_to_between_samples_is_an_empty_interval_not_a_nearest_sample(self):
        active = _axis(UNIFORM)
        none = resolve_table_range(active, start=absolute(42_500_000), end=absolute(42_500_000))
        assert none.row_end == none.row_start == 43 and none.first_elapsed_ns is None and none.last_elapsed_ns is None

    def test_from_after_to_is_refused_and_never_swapped(self):
        with pytest.raises(InvalidTableTimeRangeError):
            resolve_table_range(_axis(UNIFORM), start=absolute(20_000_000), end=absolute(10_000_000))

    def test_both_bounds_are_required(self):
        for start, end in ((None, absolute(1)), (absolute(1), None), (None, None)):
            with pytest.raises(InvalidTableTimeRangeError):
                resolve_table_range(_axis(UNIFORM), start=start, end=end)

    def test_partial_overlap_returns_only_the_overlapping_native_samples(self):
        active = _axis(UNIFORM)
        head = resolve_table_range(active, start=absolute(-50_000_000), end=absolute(5_000_000))
        assert (head.row_start, head.row_end) == (0, 6)
        tail = resolve_table_range(active, start=absolute(95_000_000), end=absolute(900_000_000))
        assert (tail.row_start, tail.row_end) == (95, 100)
        whole = resolve_table_range(active, start=absolute(-1), end=absolute(10**12))
        assert (whole.row_start, whole.row_end) == (0, 100)

    def test_no_overlap_gives_an_empty_interval_without_touching_the_data(self):
        active = _axis(UNIFORM)
        before = resolve_table_range(active, start=absolute(-9_000_000), end=absolute(-1_000_000))
        after = resolve_table_range(active, start=absolute(200_000_000), end=absolute(300_000_000))
        assert before.row_end == before.row_start == 0 and after.row_end == after.row_start == 100
        assert len(active.record.waveform_data) == 100

    def test_multi_rate_non_uniform_axis_matches_brute_force(self):
        active = _axis(MULTI_RATE)
        rng = random.Random(20261206)
        for _ in range(300):
            lo = rng.randint(-5_000_000, MULTI_RATE[-1] + 5_000_000)
            hi = rng.randint(lo, MULTI_RATE[-1] + 8_000_000)
            result = resolve_table_range(active, start=absolute(lo), end=absolute(hi))
            expected = brute_range(MULTI_RATE, lo, hi)
            if expected[0] is None:
                assert result.row_end == result.row_start, (lo, hi)
            else:
                assert (result.row_start, result.row_end) == expected, (lo, hi)

    def test_high_resolution_fractional_timestamps_are_not_rounded_to_milliseconds(self):
        active = _axis(HIRES)
        for lo, hi in ((123 * 10, 123 * 10), (123 * 10 + 1, 123 * 12), (123 * 10 - 1, 123 * 10), (0, 122)):
            result = resolve_table_range(active, start=absolute(lo), end=absolute(hi))
            expected = brute_range(HIRES, lo, hi)
            got = (result.row_start, result.row_end) if result.row_end > result.row_start else (None, None)
            assert got == expected, (lo, hi)

    def test_the_instant_is_exact_to_the_nanosecond_not_via_a_float_epoch(self):
        # epoch ~1.77e9 s cannot hold a nanosecond in a float64; the service must work in integers.
        active = _axis([0, 1, 2, 3, 4])                                      # five rows one nanosecond apart
        result = resolve_table_range(active, start=absolute(2), end=absolute(3))
        assert (result.row_start, result.row_end) == (2, 4)

    def test_cross_midnight_absolute_interval_follows_real_chronology(self):
        start = datetime(2026, 3, 6, 15, 59, 59, 500000, tzinfo=UTC)         # 23:59:59.5 in Kuala Lumpur, 0.5 s before local midnight
        ns = [i * 100_000_000 for i in range(20)]                            # 0 .. 1.9 s
        active = _axis(ns, start_time=start)
        instant = start + timedelta(milliseconds=600)                        # 00:00:00.1 on the next local date
        spec = TableTimeSpec(kind="absolute", epoch_s=calendar.timegm(instant.utctimetuple()), frac_ns=instant.microsecond * 1000)
        result = resolve_table_range(active, start=spec, end=spec)
        assert (result.row_start, result.row_end) == (6, 7)

    def test_duplicate_timestamps_all_stay_inside_an_inclusive_range(self):
        ns = [0, 1_000_000, 1_000_000, 1_000_000, 2_000_000, 3_000_000]
        result = resolve_table_range(_axis(ns), start=absolute(1_000_000), end=absolute(1_000_000))
        assert (result.row_start, result.row_end) == (1, 4)

    def test_a_non_decreasing_axis_with_a_single_row(self):
        result = resolve_table_range(_axis([5_000_000]), start=absolute(0), end=absolute(10_000_000))
        assert (result.row_start, result.row_end) == (0, 1)

    def test_an_empty_recording_yields_an_empty_interval(self):
        active = _active(time=np.array([], dtype=np.float64), analog={"VA": np.array([], dtype=np.float64)}, digital={})
        result = resolve_table_range(active, start=absolute(0), end=absolute(1))
        assert (result.row_start, result.row_end, result.total_row_count) == (0, 0, 0)


class TestElapsedBasis:
    def _elapsed(self, ns=UNIFORM):
        return _axis(ns, start_time=None, timing_reference="elapsed", time_basis=None)

    def test_elapsed_range_in_nanoseconds(self):
        result = resolve_table_range(self._elapsed(), start=elapsed(10_000_000), end=elapsed(20_000_000))
        assert (result.row_start, result.row_end) == (10, 21) and result.time.kind == "elapsed"

    def test_an_unverified_clock_is_operated_in_elapsed_time(self):
        active = _axis(UNIFORM, start_time=datetime(2026, 3, 6, 10, 0, 0), time_basis=TimeBasis.UNKNOWN)
        result = resolve_table_range(active, start=elapsed(0), end=elapsed(5_000_000))
        assert result.time.kind == "elapsed" and (result.row_start, result.row_end) == (0, 6)
        with pytest.raises(TableTimeBasisMismatchError):                     # never reinterpreted as an absolute instant
            resolve_table_range(active, start=absolute(0), end=absolute(5_000_000))

    def test_elapsed_matches_brute_force_on_a_multi_rate_axis(self):
        active = self._elapsed(MULTI_RATE)
        rng = random.Random(7)
        for _ in range(200):
            lo = rng.randint(-1_000_000, MULTI_RATE[-1])
            hi = rng.randint(lo, MULTI_RATE[-1] + 1_000_000)
            result = resolve_table_range(active, start=elapsed(lo), end=elapsed(hi))
            expected = brute_range(MULTI_RATE, lo, hi)
            got = (result.row_start, result.row_end) if result.row_end > result.row_start else (None, None)
            assert got == expected


class TestBasisMismatch:
    def test_each_basis_refuses_the_others(self):
        absolute_table = _axis(UNIFORM)
        for wrong in (elapsed(0), clock(10.0)):
            with pytest.raises(TableTimeBasisMismatchError):
                resolve_table_range(absolute_table, start=wrong, end=wrong)
            with pytest.raises(TableTimeBasisMismatchError):
                resolve_table_nearest(absolute_table, target=wrong)
        elapsed_table = _axis(UNIFORM, start_time=None, timing_reference="elapsed", time_basis=None)
        with pytest.raises(TableTimeBasisMismatchError):
            resolve_table_range(elapsed_table, start=absolute(0), end=absolute(1))


class TestTimeOfDay:
    def _tod(self, ns, origin_seconds):
        return _axis(ns, start_time=None, timing_reference="time_of_day", time_basis=None, time_of_day_reference_seconds=origin_seconds)

    def test_range_within_one_day(self):
        active = self._tod(UNIFORM, 10 * 3600 + 0.0)                          # 10:00:00.000
        result = resolve_table_range(active, start=clock(10 * 3600 + 0.010), end=clock(10 * 3600 + 0.020))
        assert (result.row_start, result.row_end) == (10, 21) and result.time.kind == "time_of_day"

    def test_a_recording_that_crosses_midnight_keeps_native_chronology(self):
        ns = [i * 100_000_000 for i in range(200)]                            # 20 s
        active = self._tod(ns, 86400 - 10.0)                                  # starts 23:59:50, ends 00:00:09.9
        result = resolve_table_range(active, start=clock(86400 - 5.0), end=clock(5.0))        # 23:59:55 -> 00:00:05
        assert (result.row_start, result.row_end) == (50, 151)               # elapsed 5 s .. 15 s inclusive
        assert result.from_elapsed_ns == 5 * NS and result.to_elapsed_ns == 15 * NS

    def test_from_after_to_in_native_chronology_is_refused(self):
        ns = [i * 100_000_000 for i in range(200)]
        active = self._tod(ns, 86400 - 10.0)
        with pytest.raises(InvalidTableTimeRangeError):
            resolve_table_range(active, start=clock(5.0), end=clock(86400 - 5.0))             # 00:00:05 is LATER than 23:59:55 here

    def test_a_clock_time_that_never_occurs_is_reported_not_guessed(self):
        active = self._tod(UNIFORM, 10 * 3600.0)
        with pytest.raises(TableTimeOutsideCoverageError):
            resolve_table_range(active, start=clock(3 * 3600.0), end=clock(10 * 3600 + 0.01))

    def test_a_repeating_clock_time_is_ambiguous_never_arbitrarily_chosen(self):
        ns = [i * 3600 * NS for i in range(0, 60)]                            # one sample an hour for 59 hours: every clock time repeats
        active = self._tod(ns, 0.0)
        with pytest.raises(TableTimeAmbiguousError):
            resolve_table_range(active, start=clock(5 * 3600.0), end=clock(6 * 3600.0))

    def test_go_to_time_in_time_of_day_and_outside(self):
        active = self._tod(UNIFORM, 10 * 3600.0)
        found = resolve_table_nearest(active, target=clock(10 * 3600 + 0.0304))
        assert found.status == "found" and found.row == 30
        outside = resolve_table_nearest(active, target=clock(3 * 3600.0))
        assert outside.status == "outside_range" and outside.row is None

    def test_time_of_day_is_never_reinterpreted_as_an_absolute_time(self):
        active = self._tod(UNIFORM, 10 * 3600.0)
        with pytest.raises(TableTimeBasisMismatchError):
            resolve_table_nearest(active, target=absolute(0))


class TestNearest:
    def test_exact_native_timestamp(self):
        result = resolve_table_nearest(_axis(UNIFORM), target=absolute(37_000_000))
        assert (result.status, result.row, result.elapsed_ns) == ("found", 37, 37_000_000)

    def test_nearest_sample(self):
        active = _axis(UNIFORM)
        assert resolve_table_nearest(active, target=absolute(37_400_000)).row == 37
        assert resolve_table_nearest(active, target=absolute(37_600_000)).row == 38

    def test_an_equally_near_pair_resolves_to_the_earlier_sample(self):
        result = resolve_table_nearest(_axis(UNIFORM), target=absolute(37_500_000))
        assert result.row == 37 and result.elapsed_ns == 37_000_000

    def test_first_and_final_native_rows(self):
        active = _axis(UNIFORM)
        assert resolve_table_nearest(active, target=absolute(0)).row == 0
        assert resolve_table_nearest(active, target=absolute(99_000_000)).row == 99

    def test_a_timestamp_shared_by_several_rows_resolves_to_the_first(self):
        ns = [0, 1_000_000, 1_000_000, 1_000_000, 2_000_000]
        assert resolve_table_nearest(_axis(ns), target=absolute(1_000_000)).row == 1
        assert resolve_table_nearest(_axis(ns), target=absolute(1_200_000)).row == 1

    def test_inside_a_filtered_range_the_search_is_confined_to_it(self):
        active = _axis(UNIFORM)
        result = resolve_table_nearest(active, target=absolute(40_000_000), row_start=30, row_end=60)
        assert result.row == 40 and (result.coverage_first_elapsed_ns, result.coverage_last_elapsed_ns) == (30_000_000, 59_000_000)

    def test_outside_the_filtered_range_leaves_the_position_alone_and_says_so(self):
        active = _axis(UNIFORM)
        before = resolve_table_nearest(active, target=absolute(10_000_000), row_start=30, row_end=60)
        after = resolve_table_nearest(active, target=absolute(70_000_000), row_start=30, row_end=60)
        for result in (before, after):
            assert result.status == "outside_range" and result.row is None and result.elapsed_ns is None
            assert (result.coverage_first_elapsed_ns, result.coverage_last_elapsed_ns) == (30_000_000, 59_000_000)

    def test_outside_the_whole_recording(self):
        active = _axis(UNIFORM)
        assert resolve_table_nearest(active, target=absolute(-1)).status == "outside_range"
        assert resolve_table_nearest(active, target=absolute(99_000_001)).status == "outside_range"

    def test_an_empty_filtered_range_has_no_rows_to_navigate(self):
        result = resolve_table_nearest(_axis(UNIFORM), target=absolute(1), row_start=10, row_end=10)
        assert result.status == "no_rows" and result.row is None

    def test_matches_brute_force_on_multi_rate_and_high_resolution_axes(self):
        rng = random.Random(1206)
        for ns in (MULTI_RATE, HIRES):
            active = _axis(ns)
            for _ in range(300):
                lo_row = rng.randint(0, len(ns) - 1)
                hi_row = rng.randint(lo_row + 1, len(ns))
                target = rng.randint(ns[0] - 100_000, ns[-1] + 100_000)
                result = resolve_table_nearest(active, target=absolute(target), row_start=lo_row, row_end=hi_row)
                expected = brute_nearest(ns, lo_row, hi_row, target)
                if expected is None:
                    assert result.status == "outside_range", (lo_row, hi_row, target)
                else:
                    assert (result.status, result.row) == ("found", expected), (lo_row, hi_row, target)

    def test_row_bounds_outside_the_recording_are_refused(self):
        active = _axis(UNIFORM)
        for kwargs in ({"row_start": 5, "row_end": 4}, {"row_start": 0, "row_end": 101}, {"row_start": 101, "row_end": None}):
            with pytest.raises(InvalidTableWindowError):
                resolve_table_nearest(active, target=absolute(0), **kwargs)

    def test_a_target_is_required(self):
        with pytest.raises(InvalidTableTimeRangeError):
            resolve_table_nearest(_axis(UNIFORM), target=None)


class TestSafetyAndAuthority:
    def test_a_non_monotonic_axis_is_refused_not_answered_from_an_unsorted_array(self):
        active = _axis([0, 2_000_000, 1_000_000, 3_000_000])
        with pytest.raises(TableTimeAxisNotOrderedError):
            resolve_table_range(active, start=absolute(0), end=absolute(1))
        with pytest.raises(TableTimeAxisNotOrderedError):
            resolve_table_nearest(active, target=absolute(0))

    def test_an_axis_that_cannot_be_carried_exactly_is_refused_by_the_shared_profile(self):
        active = _active(time=np.array([0.0, 1.0, 2.0e7]))                    # 2e7 s is ~231 days: beyond the exact integer-nanosecond range
        with pytest.raises(UnsupportedTimeAxisError):
            resolve_table_range(active, start=absolute(0), end=absolute(1))

    def test_a_stale_time_reference_revision_is_refused(self):
        active = _axis(UNIFORM, revision=2)
        resolve_table_range(active, start=absolute(0), end=absolute(1), expected_time_reference_revision=2)
        with pytest.raises(TableTimeReferenceChangedError):
            resolve_table_range(active, start=absolute(0), end=absolute(1), expected_time_reference_revision=1)
        with pytest.raises(TableTimeReferenceChangedError):
            resolve_table_nearest(active, target=absolute(0), expected_time_reference_revision=3)

    def test_lookups_never_mutate_the_recording(self):
        active = _axis(MULTI_RATE)
        frame = active.record.waveform_data
        before = frame.copy(deep=True)
        resolve_table_range(active, start=absolute(1_000_000), end=absolute(60_000_000))
        resolve_table_nearest(active, target=absolute(2_000_000), row_start=3, row_end=90)
        assert frame.equals(before) and frame is active.record.waveform_data

    def test_the_row_found_is_the_row_whose_timestamp_the_window_service_reports(self):
        # one rule for "which timestamp does row i have": the S3 window's integer key and this service's binary-search key must agree
        from app.services.table_data_service import TableSignalRequest, fetch_table_window

        active = _axis(MULTI_RATE)
        window = fetch_table_window(active, channels=[TableSignalRequest(kind="analog", name="VA")], offset=0, limit=len(MULTI_RATE))
        assert window.elapsed_ns == MULTI_RATE
        for row in (0, 1, 49, 50, 150, len(MULTI_RATE) - 1):
            found = resolve_table_nearest(active, target=absolute(window.elapsed_ns[row]))
            assert (found.row, found.elapsed_ns) == (row, window.elapsed_ns[row])

    def test_waveform_offsets_cursor_and_t0_have_no_input_here(self):
        import inspect

        parameters = set(inspect.signature(resolve_table_range).parameters) | set(inspect.signature(resolve_table_nearest).parameters)
        assert not {"offset", "t0", "cursor", "cursor_a", "manual_offset", "alignment"} & parameters
