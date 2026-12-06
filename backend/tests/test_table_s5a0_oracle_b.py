"""Table Page Redesign S5a-0 -- Oracle B (canonical synchronisation truth) and the deterministic fixtures A-J of the S5a-0 brief (section 14).

Every expectation below is derived by hand from the fixture's construction (stated next to it), never by running the oracle and copying its
answer. Production code appears only where the brief requires the AUTHORITATIVE grouping (`derive_time_groups`) or the existing
integer-nanosecond guard. Two kinds of difference are kept apart in the assertions and the comments:

* source -> canonical : an importer limitation (Oracle A's `compare_pairs`); never a synchronisation defect;
* canonical -> synchronisation : what Oracle B does with the canonical keys; any divergence from the brute-force union would be a merge defect.

SYNTHETIC data only (DEC-222).
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from fractions import Fraction

import numpy as np
import pytest

from table_s5_oracle import canonical, oracle_a, oracle_b, transport, verify
from table_s5_oracle.oracle_a import BenSpec, ComtradeSpec, CsvAbsoluteSpec, TimeOfDaySpec
from table_s5_oracle.oracle_b import Member

from app.domain.time_grouping import derive_time_groups
from app.services.errors import UnsupportedTimeAxisError
from app.services.table_data_service import MAX_EXACT_NS, _compute_profile, _elapsed_ns_array

BASE = canonical.absolute_key(1_772_791_500, 123_456_000, 0.0)      # 2026-03-06T02:05:00.123456Z, an arbitrary synthetic instant


def grid(member_id: str, n: int, step_ns: int, start_ns: int = 0, **kw) -> Member:
    return Member(member_id, tuple(BASE + start_ns + k * step_ns for k in range(n)), **kw)


# ---- A. exact coincidence --------------------------------------------------------------------------------------------------------------
class TestA_ExactCoincidence:
    def test_identical_axes_give_one_row_per_instant_with_every_cell_present(self):
        a = grid("a", 10, 1_000_000, columns=("VA", "IA"))
        b = grid("b", 10, 1_000_000, columns=("VB",))
        result = oracle_b.synchronise([a, b])
        assert result.eligible and result.participants == ("a", "b")
        assert len(result.rows) == 10
        assert all(row.cells == (k, k) for k, row in enumerate(result.rows))           # same native index on both sides; nothing is missing
        assert [row.key for row in result.rows] == list(a.keys)

    def test_columns_never_change_the_rows_only_the_cell_content(self):
        one = oracle_b.synchronise([grid("a", 10, 1_000_000, columns=("c1",)), grid("b", 10, 1_000_000, columns=("c1",))])
        many = oracle_b.synchronise([grid("a", 10, 1_000_000, columns=("c1", "c2", "c3")), grid("b", 10, 1_000_000, columns=("c1", "c2"))])
        assert one.rows == many.rows


# ---- B. different sampling rates -----------------------------------------------------------------------------------------------------
class TestB_DifferentRates:
    def test_5khz_and_1khz_with_partial_coincidence_and_different_durations(self):
        a = grid("a", 50, 200_000)                          # 5 kHz, 9.8 ms span: keys 0, 200, ..., 9800 us
        b = grid("b", 12, 1_000_000, start_ns=400_000)      # 1 kHz from 0.4 ms: 400, 1400, ..., 11400 us -- the first 10 lie on A's grid
        result = oracle_b.synchronise([a, b])
        assert len(result.rows) == 50 + 2                    # A's 50 rows + B's last two (10.4 ms and 11.4 ms are beyond A's last sample)
        both = [row for row in result.rows if None not in row.cells]
        assert [row.cells for row in both] == [(2 + 5 * j, j) for j in range(10)]       # A index 2+5j  <->  B index j
        only_b = [row for row in result.rows if row.cells[0] is None]
        assert [row.cells[1] for row in only_b] == [10, 11]
        assert sum(1 for row in result.rows if row.cells[1] is None) == 40               # A's other 40 rows show B as missing

    def test_a_non_coincident_pair_still_synchronises_with_no_shared_row(self):
        result = oracle_b.synchronise([grid("a", 50, 200_000), grid("c", 50, 200_000, start_ns=100_000)])      # 100 us offset: interleaved
        assert result.eligible and len(result.rows) == 100
        assert all(row.cells.count(None) == 1 for row in result.rows)                       # every row has exactly one sample


# ---- C. small timestamp offsets ------------------------------------------------------------------------------------------------------
class TestC_SmallOffsets:
    @staticmethod
    def _pair(offset_ns: int, via: str):
        grid_us = tuple(k * 1000 for k in range(8))
        if via == "start_digits":
            return ComtradeSpec("a", "06/03/2026", "10:05:00", "000000000", grid_us), ComtradeSpec("b", "06/03/2026", "10:05:00", f"{offset_ns:09d}", grid_us)
        ns = tuple(k * 1_000_000 for k in range(8))
        return ComtradeSpec("a", "06/03/2026", "10:05:00", "000000000", ns, "0.001"), ComtradeSpec("b", "06/03/2026", "10:05:00", "000000000", tuple(t + offset_ns for t in ns), "0.001")

    @pytest.mark.parametrize("offset_ns", [1, 100, 900])
    def test_offsets_below_a_microsecond_in_the_cfg_start_collapse_in_the_canonical_axis_and_oracle_b_merges_them(self, offset_ns):
        a, b = self._pair(offset_ns, "start_digits")
        # source -> canonical (importer limitation): the SOURCES are distinct instants, the CANONICAL keys are equal
        assert oracle_a.compare_pairs(a, b).false_coincidences == frozenset((i, i) for i in range(8))
        # canonical -> synchronisation: given equal keys the union MUST merge them (exact canonical equality is the approved rule)
        result = oracle_b.synchronise([Member("a", a.keys()), Member("b", b.keys())])
        assert len(result.rows) == 8 and all(row.cells == (i, i) for i, row in enumerate(result.rows))

    @pytest.mark.parametrize("offset_ns", [1, 100, 900, 1000])
    def test_the_same_offsets_carried_as_nanosecond_timestamps_are_preserved_and_stay_separate_rows(self, offset_ns):
        a, b = self._pair(offset_ns, "ns_timestamps")
        assert oracle_a.compare_pairs(a, b).key_pairs == frozenset()
        result = oracle_b.synchronise([Member("a", a.keys()), Member("b", b.keys())])
        assert len(result.rows) == 16 and all(row.cells.count(None) == 1 for row in result.rows)

    def test_one_microsecond_in_the_start_is_preserved(self):
        a, b = self._pair(1000, "start_digits")
        assert oracle_a.compare_pairs(a, b).key_pairs == frozenset()


# ---- D. non-integer sampling intervals, multi-rate ---------------------------------------------------------------------------------
class TestD_NonIntegerIntervals:
    @pytest.mark.parametrize("rate_field", [1_200_000, 4_096_000, 4_800_000, 9_600_000])
    def test_keys_are_strictly_increasing_unique_and_within_one_nanosecond_of_the_derived_truth(self, rate_field):
        spec = BenSpec("b", (2026, 3, 6, 2, 5, 0), (0, 0, 0), rate_field, 0, 2000)
        keys = spec.keys()
        assert all(a < b for a, b in zip(keys, keys[1:]))
        for d in spec.decompose():
            assert abs(d.float_elapsed_error_ns + d.key_rounding_ns) <= 1                    # exact elapsed -> float -> integer ns: <= 1 ns in total

    def test_a_multi_rate_recording_keeps_its_native_order_and_can_synchronise(self):
        # 1,200 Hz for 10 samples then 9,600 Hz for 20, written as integer NANOSECOND timestamps (timemult 0.001), i.e. the source's own resolution
        ts, t = [], Fraction(0)
        for i in range(30):
            ts.append(round(t))
            t += Fraction(10**9, 1200 if i < 10 else 9600)
        multi = ComtradeSpec("m", "06/03/2026", "10:05:00", "", tuple(ts), "0.001")
        regular = ComtradeSpec("r", "06/03/2026", "10:05:00", "", tuple(round(k * 10**9 / 4800) for k in range(40)), "0.001")
        keys_m, keys_r = multi.keys(), regular.keys()
        assert all(a < b for a, b in zip(keys_m, keys_m[1:]))
        result = oracle_b.synchronise([Member("m", keys_m), Member("r", keys_r)])
        assert result.eligible and len(result.rows) == len(set(keys_m) | set(keys_r))


# ---- E. rounding boundaries ----------------------------------------------------------------------------------------------------------
class TestE_RoundingBoundaries:
    def test_exact_half_nanoseconds_round_half_to_even_and_the_exact_residue_is_recorded(self):
        # 4,096 Hz: k / 4096 s is a dyadic rational, exactly representable; k = 4 -> 976,562.5 ns, k = 12 -> 2,929,687.5 ns
        assert canonical.elapsed_ns(4 / 4096) == 976_562 and canonical.elapsed_ns(12 / 4096) == 2_929_688       # the even neighbour in both cases
        for k in (4, 12, 20, 28):
            exact = Fraction(k, 4096) * 10**9
            assert exact.denominator == 2                                                                      # truly a half
            assert canonical.elapsed_ns(k / 4096) == round(exact)                                              # Python's Fraction rounding is half-even too
            assert canonical.elapsed_ns(k / 4096) % 2 == 0

    @pytest.mark.parametrize("base", [4 / 4096, 12 / 4096, 1e-3, 2.5e-7])
    def test_floating_point_neighbours_of_a_rounding_boundary_follow_the_exact_value_of_the_float(self, base):
        for x in (math.nextafter(base, 0.0), base, math.nextafter(base, 1.0)):
            product = x * 1e9                                                  # the float product the canonical rule rounds
            assert canonical.elapsed_ns(x) == round(Fraction(product))          # half-even of the EXACT binary value of that product
            assert int(_elapsed_ns_array(np.array([x]))[0]) == canonical.elapsed_ns(x)       # and it is what the production axis does

    def test_large_elapsed_values_the_guard_is_not_a_proof_of_one_nanosecond_resolution(self):
        t = 9_000_000.0                                                           # 104.2 days: still inside the 2**53 ns guard
        spacing_ns = (math.nextafter(t, math.inf) - t) * 1e9
        assert spacing_ns > 1.0                                                   # neighbouring floats are about 1.86 ns apart: not every integer ns is reachable
        assert int(np.max(np.abs(np.array([t]))) * 1e9) < MAX_EXACT_NS            # ... although the production guard accepts this axis
        profile = _compute_profile(np.array([0.0, t]), 0)
        assert profile.elapsed_ns_max == 9_000_000_000_000_000

    def test_beyond_the_integer_transport_limit_the_production_guard_refuses_the_axis(self):
        with pytest.raises(UnsupportedTimeAxisError):
            _compute_profile(np.array([0.0, (MAX_EXACT_NS + 2) / 1e9 * 1.001]), 0)
        with pytest.raises(UnsupportedTimeAxisError):
            _compute_profile(np.array([0.0, float("nan")]), 0)


# ---- F. duplicate keys ---------------------------------------------------------------------------------------------------------------
class TestF_DuplicateKeys:
    def test_a_repeated_source_timestamp_refuses_the_group_and_keeps_every_native_sample(self):
        spec = ComtradeSpec("d", "06/03/2026", "10:05:00", "", (0, 1000, 1000, 3000, 4000))
        a, b = Member("d", spec.keys()), grid("ok", 5, 1_000_000, start_ns=0)
        result = oracle_b.synchronise([a, b])
        verify.check_refusal([a, b], result, expected_codes={oracle_b.REFUSAL_DUPLICATE_KEYS}, scenario="repeated ts")
        assert result.native_rows == {"d": 5, "ok": 5}                                      # nothing collapsed, nothing dropped
        assert [r.member_id for r in result.refusals] == ["d"]                              # the refusal names the member

    def test_source_resolution_coarser_than_the_sampling_interval_refuses(self):
        ms_stamps = tuple((1_772_791_500_000_000 + 28_800_000_000) + (k * 200 // 1000) * 1000 for k in range(1000))       # 5 kHz recorded to the millisecond
        spec = CsvAbsoluteSpec("c", ms_stamps)
        assert len(spec.keys()) - len(set(spec.keys())) == 800                               # 800 duplicates in 1000 rows (every run of 5)
        two_mhz = ComtradeSpec("t", "06/03/2026", "10:05:00", "", tuple(k // 2 for k in range(2000)))                   # 2 MHz stamped in whole microseconds
        assert len(two_mhz.keys()) - len(set(two_mhz.keys())) == 1000                                                   # every stamp appears twice
        for dup in (Member("c", spec.keys()), Member("t", two_mhz.keys())):
            result = oracle_b.synchronise([dup, grid("ok", 5, 1_000_000)])
            assert result.status == oracle_b.STATUS_REFUSED and result.refusals[0].code == oracle_b.REFUSAL_DUPLICATE_KEYS

    def test_multiple_duplicates_in_one_recording_and_a_duplicate_shared_with_another_recording(self):
        shared = BASE + 5_000_000
        a = Member("a", (BASE, BASE, BASE + 1_000_000, BASE + 1_000_000, BASE + 1_000_000, shared))                    # three repeated stamps
        b = Member("b", (BASE, shared))                                                                                 # clean, but shares keys with a's duplicates
        result = oracle_b.synchronise([a, b])
        assert [r.member_id for r in result.refusals] == ["a"] and result.native_rows == {"a": 6, "b": 2}

    def test_an_inactive_recording_with_duplicates_does_not_stop_the_group(self):
        dup = Member("x", (BASE, BASE), active=False)
        result = oracle_b.synchronise([grid("a", 5, 1_000_000), dup, grid("c", 5, 1_000_000, start_ns=500_000)])
        assert result.eligible and result.participants == ("a", "c")

    def test_other_groups_are_not_affected_by_a_refused_group(self):
        refused = oracle_b.synchronise([Member("p", (BASE, BASE)), grid("q", 3, 1_000_000)])
        fine = oracle_b.synchronise([grid("r", 3, 1_000_000), grid("s", 3, 1_000_000, start_ns=500_000)])
        assert refused.status == oracle_b.STATUS_REFUSED and fine.eligible and len(fine.rows) == 6


# ---- G. non-monotonic and unsupported axes -------------------------------------------------------------------------------------------
class TestG_NonMonotonicAndInvalid:
    def test_an_out_of_order_axis_is_refused_not_sorted(self):
        a, b = Member("a", (BASE, BASE + 2_000_000, BASE + 1_000_000)), grid("b", 3, 1_000_000)
        result = oracle_b.synchronise([a, b])
        verify.check_refusal([a, b], result, expected_codes={oracle_b.REFUSAL_NON_MONOTONIC}, scenario="swap")

    def test_an_axis_the_exact_transport_cannot_hold_is_refused(self):
        a = Member("a", grid("a", 3, 1_000_000).keys, axis_supported=False)
        result = oracle_b.synchronise([a, grid("b", 3, 1_000_000)])
        verify.check_refusal([a, grid("b", 3, 1_000_000)], result, expected_codes={oracle_b.REFUSAL_UNSUPPORTED_AXIS}, scenario="unsupported")

    def test_both_duplicate_and_disorder_are_reported_together(self):
        a = Member("a", (BASE + 1_000_000, BASE, BASE))
        assert {r.code for r in oracle_b.synchronise([a, grid("b", 3, 1_000_000)]).refusals} == {oracle_b.REFUSAL_DUPLICATE_KEYS, oracle_b.REFUSAL_NON_MONOTONIC}


# ---- H. absolute representation, midnight, negative / future / large ---------------------------------------------------------------
class TestH_AbsoluteRepresentation:
    def test_equivalent_instants_in_different_timezones_are_one_row(self):
        kl = ComtradeSpec("kl", "06/03/2026", "10:05:00", "123456", (0, 1000, 2000), offset_minutes=480)
        ny = ComtradeSpec("ny", "05/03/2026", "21:05:00", "123456", (0, 1000, 2000), offset_minutes=-300)
        result = oracle_b.synchronise([Member("kl", kl.keys()), Member("ny", ny.keys())])
        assert len(result.rows) == 3 and all(row.cells == (i, i) for i, row in enumerate(result.rows))

    def test_a_recording_that_crosses_midnight_in_one_zone_but_not_in_another(self):
        spec = ComtradeSpec("m", "06/03/2026", "23:59:59", "500000", tuple(k * 1000 for k in range(2000)))
        keys = spec.keys()
        first, last = canonical.split_absolute(keys[0]), canonical.split_absolute(keys[-1])
        day = lambda epoch_s, off: (epoch_s + off * 60) // 86400
        assert day(first[0], 480) != day(last[0], 480)            # Kuala Lumpur: the date changes inside the recording
        assert day(first[0], 0) == day(last[0], 0)                # UTC: it does not
        assert all(a < b for a, b in zip(keys, keys[1:]))          # the canonical axis is unaffected either way

    def test_negative_native_elapsed_values_are_ordinary_keys(self):
        pre = tuple(canonical.absolute_key(1_772_791_500, 0, (k - 5) / 1000.0) for k in range(10))      # five pre-trigger samples
        assert pre[0] < pre[5] == canonical.absolute_key(1_772_791_500, 0, 0.0) < pre[-1]
        result = oracle_b.synchronise([Member("a", pre), Member("b", pre[3:])])
        assert len(result.rows) == 10 and result.rows[3].cells == (3, 0)

    @pytest.mark.parametrize("epoch_s", [4_102_444_800, 9_223_372_035, 253_402_300_799, -2_208_988_800])
    def test_future_pre_epoch_and_very_large_instants_remain_exact_python_integers(self, epoch_s):
        key = canonical.absolute_key(epoch_s, 999_999_999, 0.0)
        assert canonical.split_absolute(key) == (epoch_s, 999_999_999)
        assert transport.to_split(key) == (epoch_s, 999_999_999)                         # both halves are safe JavaScript integers
        assert not transport.js_safe(key)                                                # the whole key never is, for any realistic date

    def test_the_whole_key_exceeds_int64_beyond_the_year_2262_so_a_numpy_int64_union_axis_is_not_universally_safe(self):
        assert transport.fits_int64(canonical.absolute_key(9_223_372_035, 0, 0.0))        # 2262-04-11
        assert not transport.fits_int64(canonical.absolute_key(9_223_372_037, 0, 0.0))
        assert not transport.fits_int64(canonical.absolute_key(253_402_300_799, 0, 0.0))  # 9999-12-31, a valid `datetime`


# ---- I. Time of Day ------------------------------------------------------------------------------------------------------------------
def _tod_source(source_id: str, anchor_us: int, length_s: float):
    anchor = anchor_us / 1_000_000
    return (source_id, "time_of_day", None, 0.0, length_s), {source_id: anchor}


def _groups(sources):
    time_of_day = {}
    plain = []
    for item in sources:
        if isinstance(item, tuple) and len(item) == 2 and isinstance(item[1], dict):
            plain.append(item[0])
            time_of_day.update(item[1])
        else:
            plain.append(item)
    return sorted(sorted(g.source_ids) for g in derive_time_groups(plain, time_of_day_reference_seconds=time_of_day))


class TestI_TimeOfDay:
    def test_overlapping_clock_intervals_share_a_group_and_non_overlapping_ones_do_not(self):
        a, b, c = _tod_source("a", 43_200_000_000, 10.0), _tod_source("b", 43_205_000_000, 10.0), _tod_source("c", 50_000_000_000, 5.0)
        assert _groups([a, b, c]) == [["a", "b"], ["c"]]

    def test_midnight_crossing_members_group_in_their_own_unwrapped_frame_and_no_cross_source_day_shift_is_invented(self):
        crossing = _tod_source("x", 86_398_000_000, 6.0)             # 23:59:58 -> 00:00:04 (unwrapped 86398 .. 86404)
        also = _tod_source("y", 86_399_000_000, 4.0)                 # 23:59:59 -> 00:00:03 (unwrapped 86399 .. 86403)
        after = _tod_source("z", 1_000_000, 2.0)                      # starts 00:00:01, raw 1 s: physically inside x's interval, but never shifted by a day
        assert _groups([crossing, also, after]) == [["x", "y"], ["z"]]

    def test_time_of_day_never_groups_with_absolute_even_with_the_same_clock(self):
        absolute = ("abs", "absolute", datetime(2026, 3, 6, 12, 0, 0, tzinfo=timezone.utc), 0.0, 10.0)
        tod = _tod_source("tod", 43_200_000_000, 10.0)
        assert _groups([absolute, tod]) == [["abs"], ["tod"]]

    def test_matching_clock_readings_merge_rows_in_the_clock_frame_and_the_row_identity_carries_no_date(self):
        a = TimeOfDaySpec("a", tuple(43_200_000_000 + k * 1000 for k in range(5)))
        b = TimeOfDaySpec("b", tuple(43_200_000_000 + k * 2000 for k in range(3)))
        result = oracle_b.synchronise([Member("a", a.keys(), kind="time_of_day"), Member("b", b.keys(), kind="time_of_day")])
        assert len(result.rows) == 5 and [r.cells for r in result.rows] == [(0, 0), (1, None), (2, 1), (3, None), (4, 2)]
        assert oracle_b.SyncResult.row_id(result.rows[0].key, "time_of_day").startswith("t:")          # a clock-frame identity, not an instant

    def test_a_midnight_crossing_axis_keeps_native_chronology_in_the_unwrapped_frame(self):
        spec = TimeOfDaySpec("m", (86_398_500_000, 86_399_500_000, 500_000, 1_500_000))
        assert list(spec.keys()) == sorted(spec.keys()) and spec.keys()[-1] > 86_400 * 10**9      # beyond one day: unwrapped, never reduced
        assert oracle_b.synchronise([Member("m", spec.keys(), kind="time_of_day"), Member("n", spec.keys(), kind="time_of_day")]).eligible

    def test_a_multi_day_clock_only_axis_repeats_clock_readings_and_is_refused_not_guessed(self):
        # hourly samples over 30 hours: the only unwrap the normaliser performs is the +-2 s midnight window, so 23:00 -> 00:00 is a backward step
        clocks = tuple(((h * 3600) % 86400) * 1_000_000 for h in range(30))
        spec = TimeOfDaySpec("long", clocks)
        result = oracle_b.synchronise([Member("long", spec.keys(), kind="time_of_day"), Member("o", spec.keys()[:5], kind="time_of_day")])
        # 24:00 reads 00:00 again -> a backward step AND a repeated key: the repeated-clock-time ambiguity, reported as both, never resolved by guessing a day
        assert result.status == oracle_b.STATUS_REFUSED
        assert {r.code for r in result.refusals} == {oracle_b.REFUSAL_NON_MONOTONIC, oracle_b.REFUSAL_DUPLICATE_KEYS}

    def test_absolute_and_time_of_day_members_are_never_merged(self):
        result = oracle_b.synchronise([grid("a", 3, 1_000_000), Member("t", (1, 2, 3), kind="time_of_day")])
        assert {r.code for r in result.refusals} == {oracle_b.REFUSAL_MIXED_BASES}


# ---- J. group membership ----------------------------------------------------------------------------------------------------------
T0 = datetime(2026, 3, 6, 10, 0, 0, tzinfo=timezone.utc)


def src(source_id: str, offset_s: float, length_s: float, reference: str = "absolute"):
    return (source_id, reference, T0 + timedelta(seconds=offset_s) if reference == "absolute" else None, 0.0, length_s)


class TestJ_GroupMembership:
    def test_two_overlapping_recordings_form_one_group_and_touching_intervals_overlap(self):
        assert _groups([src("a", 0, 1.0), src("b", 0.5, 1.0)]) == [["a", "b"]]
        assert _groups([src("a", 0, 1.0), src("b", 1.0, 1.0)]) == [["a", "b"]]                  # inclusive overlap: a shared endpoint is overlap
        assert _groups([src("a", 0, 1.0), src("b", 1.000001, 1.0)]) == [["a"], ["b"]]          # a gap of one microsecond is not

    def test_transitive_overlap_is_one_group_even_when_the_ends_do_not_overlap(self):
        assert _groups([src("a", 0, 1.0), src("b", 0.9, 1.1), src("c", 1.95, 1.0)]) == [["a", "b", "c"]]

    def test_independent_groups_stay_independent(self):
        assert _groups([src("a", 0, 1), src("b", 0.5, 1), src("c", 100, 1), src("d", 100.5, 1)]) == [["a", "b"], ["c", "d"]]

    def test_an_elapsed_only_recording_is_its_own_group_whatever_its_zero(self):
        elapsed = ("e", "relative_elapsed", None, 0.0, 1.0)
        assert _groups([src("a", 0, 1.0), elapsed, ("f", "relative_elapsed", None, 0.0, 1.0)]) == [["a"], ["e"], ["f"]]

    def test_an_inactive_recording_bridges_two_active_ones_but_contributes_no_rows(self):
        assert _groups([src("a", 0, 1.0), src("b", 0.9, 1.1), src("c", 1.95, 1.0)]) == [["a", "b", "c"]]       # authoritative: B is the bridge
        a, b, c = grid("a", 5, 1_000_000), grid("b", 5, 1_000_000, active=False), grid("c", 5, 1_000_000, start_ns=10_000_000)
        result = oracle_b.synchronise([a, b, c])
        assert result.eligible and result.participants == ("a", "c") and result.native_rows["b"] == 5
        assert len(result.rows) == 10 and all(row.cells.count(None) == 1 for row in result.rows)        # no coincident samples: still a valid group

    def test_groups_with_no_directly_coincident_samples_are_not_invalid(self):
        result = oracle_b.synchronise([grid("a", 4, 1_000_000), grid("c", 4, 1_000_000, start_ns=500_000)])
        assert result.eligible and len(result.rows) == 8

    def test_active_participants_with_different_coverage(self):
        result = oracle_b.synchronise([grid("a", 100, 1_000_000), grid("c", 3, 1_000_000, start_ns=50_000_000)])
        assert len(result.rows) == 100 and sum(1 for r in result.rows if r.cells[1] is not None) == 3

    def test_fewer_than_two_participants_is_an_ordinary_table(self):
        result = oracle_b.synchronise([grid("a", 5, 1_000_000), grid("b", 5, 1_000_000, active=False)])
        assert result.status == oracle_b.STATUS_SINGLE_PARTICIPANT and result.rows == ()

    def test_the_authoritative_group_id_is_the_earliest_origin_and_it_changes_when_an_earlier_source_joins(self):
        first = derive_time_groups([src("a", 5, 1.0), src("b", 5.5, 1.0)])
        assert [g.group_id for g in first] == ["a"]
        later = derive_time_groups([src("a", 5, 1.0), src("b", 5.5, 1.0), src("c", 4.5, 1.0)])
        assert [g.group_id for g in later] == ["c"] and sorted(later[0].source_ids) == ["a", "b", "c"]


# ---- the inactive-bridge integrity policy (unresolved decision U-1) -----------------------------------------------------------------
class TestAnchorPolicyForAnInactiveBridge:
    def _members(self):
        bridge = Member("b", grid("b", 5, 1_000_000).keys, active=False, anchor_ok=False, anchor_reason="importer fallback timestamp")
        return [grid("a", 5, 1_000_000), bridge, grid("c", 5, 1_000_000, start_ns=10_000_000)]

    def test_recommended_all_members_the_invalid_bridge_refuses_the_group_with_a_reason_naming_it(self):
        result = oracle_b.synchronise(self._members(), anchor_policy=oracle_b.ANCHOR_ALL_MEMBERS)
        assert result.status == oracle_b.STATUS_REFUSED
        assert [(r.code, r.member_id) for r in result.refusals] == [(oracle_b.REFUSAL_ANCHOR, "b")] and "inactive" in result.refusals[0].detail
        assert result.native_rows == {"a": 5, "b": 5, "c": 5}                      # nothing is removed, and no replacement group is derived

    def test_the_alternative_participants_only_synchronises_a_and_c_on_a_relationship_the_invalid_bridge_alone_established(self):
        result = oracle_b.synchronise(self._members(), anchor_policy=oracle_b.ANCHOR_PARTICIPANTS_ONLY)
        assert result.eligible and result.participants == ("a", "c")


# ---- windows, inclusive ranges and nearest-row navigation on the union axis ------------------------------------------------------
class TestWindowsRangesNearest:
    RESULT = oracle_b.synchronise([grid("a", 6, 2_000_000), grid("b", 6, 3_000_000)])          # keys at 0,2,3,4,6,8,9,10,12,15 ms (a: 0..10, b: 0..15)

    def test_the_union_and_its_windows(self):
        assert [(r.key - BASE) // 1_000_000 for r in self.RESULT.rows] == [0, 2, 3, 4, 6, 8, 9, 10, 12, 15]
        assert self.RESULT.window(8, 5) == self.RESULT.rows[8:]                                  # a window past the end returns what exists
        assert self.RESULT.window(20, 5) == () and self.RESULT.window(0, 0) == ()

    def test_inclusive_range_on_union_keys(self):
        ms = lambda n: BASE + n * 1_000_000
        assert self.RESULT.range_rows(ms(2), ms(6)) == (1, 5)            # 2, 3, 4, 6: both bounds are samples and both are included
        assert self.RESULT.range_rows(ms(5), ms(5)) == (4, 4)            # no sample at 5 ms: an empty interval, at the insertion point (after 0, 2, 3, 4 ms)
        assert self.RESULT.range_rows(ms(3), ms(3)) == (2, 3)            # From == To selects exactly that instant
        assert self.RESULT.range_rows(ms(-5), ms(100)) == (0, 10)
        with pytest.raises(ValueError):
            self.RESULT.range_rows(ms(6), ms(2))                          # never swapped

    def test_nearest_picks_the_closest_row_the_earlier_of_two_equals_and_reports_outside(self):
        ms = lambda n: BASE + n * 1_000_000
        assert self.RESULT.nearest(ms(7)) == {"status": "found", "row": 4, "key": ms(6)}      # 7 ms is equally near 6 and 8: the EARLIER row
        assert self.RESULT.nearest(ms(11))["key"] == ms(10)
        assert self.RESULT.nearest(ms(-1)) == {"status": "outside_range", "row": None}
        assert self.RESULT.nearest(ms(0), row_start=3, row_end=3) == {"status": "no_rows", "row": None}
        within = self.RESULT.nearest(ms(9), row_start=1, row_end=5)       # restricted to a filtered interval (rows 1..4 = 2,3,4,6 ms)
        assert within["status"] == "outside_range"

    def test_the_row_identity_is_the_split_key_and_does_not_depend_on_the_window(self):
        ids = [oracle_b.SyncResult.row_id(r.key) for r in self.RESULT.rows]
        assert ids[0] == "a:1772791500:123456000" and len(set(ids)) == len(ids)
        window = [oracle_b.SyncResult.row_id(r.key) for r in self.RESULT.window(3, 4)]
        assert window == ids[3:7]


# ---- the wire contract ---------------------------------------------------------------------------------------------------------------
class TestTransportContract:
    def test_relative_offsets_are_exact_in_a_javascript_number_within_104_days_and_refused_beyond(self):
        origin = BASE
        for delta in (0, 1, -1, 999_999_999, -86_400 * 10**9 * 100, 2**53 - 1, -(2**53 - 1)):
            offset = transport.to_relative(origin + delta, origin)
            assert offset == delta and float(offset) == offset and transport.from_relative(offset, origin) == origin + delta
        for delta in (2**53, -(2**53), 10**17):
            with pytest.raises(transport.NotTransportable):
                transport.to_relative(origin + delta, origin)

    def test_the_split_form_round_trips_every_key_including_negative_and_boundary_values(self):
        for key in (BASE, BASE + 999_999_999, -1, -10**9, -10**9 - 1, 0, 10**9 - 1, 10**9):
            assert transport.from_split(*transport.to_split(key)) == key
            assert 0 <= transport.to_split(key)[1] < 10**9

    def test_a_group_spanning_more_than_104_days_cannot_use_relative_offsets_and_must_fall_back_to_the_split_form(self):
        far = BASE + 120 * 86_400 * 10**9
        with pytest.raises(transport.NotTransportable):
            transport.to_relative(far, BASE)
        assert transport.from_split(*transport.to_split(far)) == far
