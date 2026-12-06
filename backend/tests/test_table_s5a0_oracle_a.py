"""Table Page Redesign S5a-0 -- Oracle A: source-level mathematical truth, and the proof that its model of each importer is the real importer.

Three jobs:

1. The oracle's own arithmetic (independent calendar, exact rationals, the exact three-term loss decomposition).
2. Each importer MODEL (what an importer retains of a source) is checked against the REAL importer / time authority on the same synthetic source,
   so a change in an importer turns a model red here instead of silently invalidating the oracle.
3. The source-to-canonical differences the owner asked to see, recorded as exact facts: which sub-microsecond offsets the canonical
   representation preserves and which the importers lose (importer limitation, not a synchronisation defect).

SYNTHETIC data only (DEC-222). No `app` timestamp helper is used to compute an EXPECTED value; production code appears only as the thing checked.
"""

from __future__ import annotations

import io
from datetime import datetime, timedelta
from fractions import Fraction

import numpy as np
import pytest

from table_s5_oracle import canonical, oracle_a
from table_s5_oracle.oracle_a import BenSpec, ComtradeSpec, CsvAbsoluteSpec, ExcelSerialSpec, TimeOfDaySpec
from table_s5_oracle.production_bridge import active_for, production_keys, write_comtrade

from app.domain.source import ActiveSource
from app.providers.ben.model import BenHeader, BenRecord, BenRecordClass, BenTriggerTime
from app.providers.comtrade import ComtradeProvider
from app.services.import_service import _build_source_metadata
from app.services.time_axis_normalization import parse_native_time_value, relative_seconds, relative_seconds_with_anchor, seconds_from_midnight

NS = canonical.NS_PER_SECOND


def _regular_ts(rate_hz: float, n: int) -> tuple[int, ...]:
    return tuple(round(k * 1_000_000 / rate_hz) for k in range(n))


def _comtrade(label: str = "ca", digits: str = "123456789", ts=None, timemult: str = "1", clock: str = "10:05:00", date: str = "06/03/2026", offset: int = 480) -> ComtradeSpec:
    return ComtradeSpec(label, date, clock, digits, tuple(ts if ts is not None else _regular_ts(5000.0, 40)), timemult, offset)


# ---- 1. the oracle's own arithmetic ------------------------------------------------------------------------------------------------------
class TestOracleArithmetic:
    @pytest.mark.parametrize("date", [(1970, 1, 1), (2026, 3, 6), (2024, 2, 29), (1969, 12, 31), (2100, 3, 1), (2262, 4, 11), (1, 1, 1), (9999, 12, 31)])
    def test_the_independent_calendar_agrees_with_the_standard_library(self, date):
        y, m, d = date
        assert oracle_a.days_from_civil(y, m, d) == (datetime(y, m, d) - datetime(1970, 1, 1)).days

    @pytest.mark.parametrize("spec", [
        _comtrade(),
        _comtrade(digits="000000001", ts=_regular_ts(1000.0, 10)),
        _comtrade(ts=(0, 1, 2, 3), timemult="0.001"),
        BenSpec("b", (2026, 3, 6, 2, 5, 0), (12, 34, 56), 1_200_000, 10, 30),
        BenSpec("b2", (2026, 3, 6, 2, 5, 0), (0, 0, 0), 4_096_000, 7, 30),
        CsvAbsoluteSpec("c", (1_772_791_500_123_456 + 28_800_000_000, 1_772_791_500_123_456 + 28_800_000_200)),
        TimeOfDaySpec("t", (43_200_123_456, 43_200_323_456, 43_200_523_456)),
    ])
    def test_the_loss_decomposition_is_exact(self, spec):
        for d in spec.decompose():
            assert d.start_loss_ns + d.float_elapsed_error_ns + d.key_rounding_ns == d.total_ns          # exact Fraction identity
            assert abs(d.key_rounding_ns) <= Fraction(1, 2)                                              # the last step is a round to the nearest ns
            assert abs(d.float_elapsed_error_ns) < 1                                                     # float64 elapsed is within 1 ns at these magnitudes


# ---- 2a. COMTRADE ----------------------------------------------------------------------------------------------------------------------
class TestComtradeModelIsTheRealImporter:
    @pytest.mark.parametrize("spec", [
        _comtrade(),                                                                           # nine fractional digits in the CFG start
        _comtrade(digits="", ts=_regular_ts(1000.0, 12)),                                     # no fractional part at all
        _comtrade(digits="5", ts=_regular_ts(4800.0, 12)),                                    # one digit
        _comtrade(digits="000000999", ts=tuple(range(0, 40, 3)), timemult="0.001"),          # ns-resolution timestamps
        _comtrade(ts=(0, 1, 2, 2, 3, 4)),                                                    # a real duplicate timestamp
        _comtrade(clock="23:59:59", ts=_regular_ts(1000.0, 3000)),                           # crosses midnight in the recorder's zone
        _comtrade(date="01/01/2099", ts=_regular_ts(1000.0, 10)),                            # a future calendar date
    ])
    def test_start_axis_and_canonical_keys_match_the_real_provider_and_time_authority(self, spec, tmp_path):
        record, provenance = ComtradeProvider().load_with_provenance(write_comtrade(spec, tmp_path))
        retained = spec.retained()
        stored_start = record.timing_info.start_time
        assert stored_start.tzinfo is None                                                         # naive digits; the time authority adds the zone
        assert stored_start.microsecond * 1000 == retained.origin_frac_ns                          # TRUNCATION of digits 7-9 (documented), no rounding
        assert np.array_equal(record.waveform_data["time"].to_numpy(), np.asarray(retained.elapsed))   # the float64 axis is bit-identical to the model
        metadata = _build_source_metadata(record=record, workspace_id="w", source_id="s", original_filenames=("a.cfg", "a.dat"), file_size_bytes=1, provenance=provenance)
        assert production_keys(ActiveSource(metadata=metadata, record=record)) == spec.keys()

    def test_the_cfg_digits_beyond_a_microsecond_are_not_retained_anywhere(self, tmp_path):
        a, b = _comtrade("lo", digits="123456000"), _comtrade("hi", digits="123456999")
        ra, pa = ComtradeProvider().load_with_provenance(write_comtrade(a, tmp_path))
        rb, pb = ComtradeProvider().load_with_provenance(write_comtrade(b, tmp_path))
        assert ra.timing_info.start_time == rb.timing_info.start_time                              # 999 ns of source information are gone
        assert pa is None and pb is None                                                           # no provenance of any kind is retained for COMTRADE


# ---- 2b. BEN32 -------------------------------------------------------------------------------------------------------------------------
def _ben_header(spec: BenSpec) -> BenHeader:
    h1, h2, h3 = spec.fraction_digits
    return BenHeader(
        recorder_unit_id=1, station_name="STN", record_label="", record_number=1, record_class=list(BenRecordClass)[0], record_class_code=0,
        rate_field=spec.rate_field, sample_count=spec.sample_count, pre_trigger_samples=spec.pre_trigger, words_per_sample=1, sample_data_offset=0,
        trigger_time=BenTriggerTime(datetime(*spec.trigger, tzinfo=__import__("datetime").timezone.utc), spec.fraction_digits, h1 * 10_000 + h2 * 100 + h3),
        trigger_info_raw=b"",
    )


class TestBenModelIsTheRealModel:
    @pytest.mark.parametrize("spec", [
        BenSpec("b1", (2026, 3, 6, 2, 5, 0), (12, 34, 56), 1_200_000, 10, 50),
        BenSpec("b2", (2026, 3, 6, 2, 5, 0), (0, 0, 0), 1_200_000, 11, 50),
        BenSpec("b3", (2026, 3, 6, 2, 5, 0), (0, 6, 25), 4_800_000, 2, 50),
        BenSpec("b4", (2026, 3, 6, 2, 5, 0), (99, 99, 99), 4_096_000, 7, 50),
        BenSpec("b5", (2026, 3, 6, 2, 5, 0), (0, 0, 0), 5_000_000, 500, 100),
    ])
    def test_derived_start_axis_and_keys_match_the_real_header_and_record(self, spec):
        header = _ben_header(spec)
        record = BenRecord(header, (), (), (), np.zeros((spec.sample_count, 1), dtype=">u2"))
        retained = spec.retained()
        start = header.start_time_utc
        assert (start.timestamp() // 1, start.microsecond * 1000) == (retained.origin_epoch_s, retained.origin_frac_ns)
        assert np.array_equal(record.time_axis(), np.asarray(retained.elapsed))
        assert production_keys(active_for(retained)) == spec.keys()

    def test_derived_start_rounding_is_an_exact_signed_rational(self):
        # 1200 Hz, trigger on a whole microsecond: 10 samples = 8333.33.. us -> 8333 (the start is LATER than the truth by 1/3 us); 11 samples = 9166.67 -> 9167
        losses = {p: BenSpec("x", (2026, 3, 6, 2, 5, 0), (0, 0, 0), 1_200_000, p, 5).decompose()[0].start_loss_ns for p in (10, 11)}
        assert losses[10] == Fraction(1000, 3) and losses[11] == Fraction(-1000, 3)

    def test_physically_coincident_grids_can_be_separated_by_the_derived_start(self):
        # 4800 Hz; B's trigger is exactly 3 samples (625 us) after A's. The grids coincide (A[j+2] is B[j]), but each start is rounded separately.
        a = BenSpec("a", (2026, 3, 6, 2, 5, 0), (0, 0, 0), 4_800_000, 1, 30)
        b = BenSpec("b", (2026, 3, 6, 2, 5, 0), (0, 6, 25), 4_800_000, 2, 30)
        verdict = oracle_a.compare_pairs(a, b)
        assert verdict.true_pairs == frozenset((j + 2, j) for j in range(28))
        assert verdict.key_pairs == frozenset()                       # every pair is separated by ~667 ns of derived-start rounding
        assert verdict.missed_coincidences == verdict.true_pairs and not verdict.false_coincidences


# ---- 2c. CSV (absolute text), Time of Day, Excel ---------------------------------------------------------------------------------------
class TestCsvTimeOfDayAndExcelModels:
    def test_absolute_csv_elapsed_is_the_shared_normalisation(self):
        wall = (1_772_791_500_000_000 + 28_800_000_000, 1_772_791_500_000_200 + 28_800_000_000, 1_772_791_500_000_999 + 28_800_000_000)
        spec = CsvAbsoluteSpec("c", wall)
        datetimes = [datetime(1970, 1, 1) + timedelta(microseconds=us) for us in wall]
        production = relative_seconds_with_anchor(datetimes, datetimes[0], family="absolute")
        assert tuple(production) == spec.retained().elapsed
        assert production_keys(active_for(spec.retained())) == spec.keys()

    @pytest.mark.parametrize("clocks", [
        (43_200_123_456, 43_200_323_456, 43_200_523_456),                                           # midday
        (86_398_500_000, 86_399_500_000, 500_000, 1_500_000),                                       # crosses midnight within the 2 s rollover window
        (86_398_500_000, 86_399_500_000, 3_000_000),                                                # a backward step NOT near midnight: left alone
    ])
    def test_time_of_day_anchor_and_elapsed_match_the_shared_normalisation(self, clocks):
        spec = TimeOfDaySpec("t", clocks)
        values = [parse_native_time_value(f"{c // 3_600_000_000:02d}:{c // 60_000_000 % 60:02d}:{c // 1_000_000 % 60:02d}.{c % 1_000_000:06d}", family="partial") for c in clocks]
        assert tuple(relative_seconds(values, family="partial")) == spec.retained().elapsed
        assert seconds_from_midnight(values[0]) == spec.retained().anchor_seconds
        assert production_keys(active_for(spec.retained())) == spec.keys()

    def test_the_time_of_day_key_recovers_every_sampled_microsecond_exactly(self):
        """anchor (float seconds from midnight) -> integer ns, and elapsed (float difference) -> integer ns: no sampled clock reading is off by even 1 ns."""
        import random
        rng = random.Random(20261206)
        clocks = [0, 1, 999_999, 43_200_000_000, 86_399_999_999] + [rng.randrange(86_400_000_000) for _ in range(40_000)]
        for clock in clocks:
            assert canonical.time_of_day_origin_ns(oracle_a._seconds_from_midnight(clock)) == clock * 1000
        for _ in range(20_000):
            first = rng.randrange(0, 80_000_000_000)
            later = first + rng.randrange(0, 5_000_000_000)                            # up to 5000 s later, whole microseconds
            anchor = oracle_a._seconds_from_midnight(first)
            elapsed = oracle_a._seconds_from_midnight(later) - anchor
            assert canonical.time_of_day_key(anchor, elapsed) == later * 1000

    def test_a_non_rollover_backward_step_stays_negative(self):
        spec = TimeOfDaySpec("t", (86_398_500_000, 86_399_500_000, 3_000_000))
        assert spec.retained().elapsed[2] < 0                                  # never reinterpreted as a rollover; S4 refuses such an axis

    def test_excel_numeric_date_serials_are_read_at_millisecond_resolution(self):
        openpyxl = pytest.importorskip("openpyxl")
        wall_us = [1_772_791_500_123_456 + 28_800_000_000 + off for off in (0, 1, 200, 399, 401, 700, 999)]
        serials = tuple((us / 86_400_000_000) + oracle_a.EXCEL_EPOCH_SERIAL_DAYS for us in wall_us)
        workbook = openpyxl.Workbook()
        sheet = workbook.active
        for row, serial in enumerate(serials, start=1):
            sheet.cell(row, 1, serial).number_format = "yyyy-mm-dd hh:mm:ss.000"
        buffer = io.BytesIO()
        workbook.save(buffer)
        buffer.seek(0)
        read = openpyxl.load_workbook(buffer, read_only=True, data_only=True)       # exactly the call the import path makes
        cells = [row[0].value for row in read.active.iter_rows()]
        assert all(isinstance(c, datetime) for c in cells)
        spec = ExcelSerialSpec("x", serials)
        assert [(c - datetime(1970, 1, 1)) // timedelta(microseconds=1) for c in cells] == list(spec.retained_stamps_us())
        # the consequence: sub-millisecond neighbours collapse -- a duplicate-key mechanism that exists only in the importer
        assert len(set(spec.retained_stamps_us())) < len(wall_us)
        assert all(abs(d.start_loss_ns) < 500_000 for d in spec.decompose())


# ---- 3. what the canonical representation preserves, and what the importers lose ---------------------------------------------------------
class TestSourceToCanonicalDifferences:
    GRID = _regular_ts(1000.0, 8)

    @pytest.mark.parametrize("offset_ns", [1, 100, 900, 999, 1000, 1500, 2000])
    def test_an_offset_carried_in_the_cfg_start_digits_survives_only_to_the_microsecond(self, offset_ns):
        a = _comtrade("a", digits="000000000", ts=self.GRID)
        b = _comtrade("b", digits=f"{offset_ns:09d}", ts=self.GRID)
        verdict = oracle_a.compare_pairs(a, b)
        assert verdict.true_pairs == frozenset()                                    # the SOURCES never share an instant (the offset is < 1 ms)
        retained_shift = b.retained().origin_frac_ns - a.retained().origin_frac_ns
        assert retained_shift == (offset_ns // 1000) * 1000                         # truncation: everything below a whole microsecond is gone
        assert offset_ns - retained_shift == offset_ns % 1000                       # the exact information lost
        if offset_ns < 1000:
            assert verdict.false_coincidences == frozenset((i, i) for i in range(len(self.GRID)))      # every sample FALSELY coincides: importer loss
        else:
            assert not verdict.false_coincidences and not verdict.key_pairs

    @pytest.mark.parametrize("offset_ns", [1, 100, 900, 1000, 2500])
    def test_the_same_offset_carried_as_a_nanosecond_timestamp_is_preserved_exactly(self, offset_ns):
        ts_ns = tuple(k * 1_000_000 for k in range(8))          # 1 kHz written in nanoseconds with timemult 0.001
        a = _comtrade("a", digits="000000000", ts=ts_ns, timemult="0.001")
        b = _comtrade("b", digits="000000000", ts=tuple(t + offset_ns for t in ts_ns), timemult="0.001")
        verdict = oracle_a.compare_pairs(a, b)
        assert verdict.key_pairs == verdict.true_pairs == frozenset()          # distinct instants stay distinct
        assert all(Fraction(offset_ns) - 1 <= (kb - ka) <= Fraction(offset_ns) + 1 for ka, kb in zip(a.keys(), b.keys()))

    def test_equivalent_instants_written_in_different_timezones_share_keys(self):
        local = _comtrade("kl", clock="10:05:00", offset=480)
        west = _comtrade("ny", date="05/03/2026", clock="21:05:00", offset=-300)           # the same instant, UTC-5, the previous evening
        assert local.keys() == west.keys()
        assert oracle_a.compare_pairs(local, west).key_pairs == oracle_a.compare_pairs(local, west).true_pairs
