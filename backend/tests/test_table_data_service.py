"""Unit tests for app.services.table_data_service (Table Page Redesign S3): selected-column, windowed, full-resolution retrieval; the
approved value-state contract (O-3); native integer-nanosecond timestamps and the time-basis authority (O-5).

Fixtures build ActiveSource objects directly (the convention the retired legacy test_table_service.py established). Expected values are NOT produced by the
code under test: timestamps are checked against exact rational arithmetic (`fractions.Fraction`) and `datetime`, values against
literals and against the raw numpy arrays the fixture wrote.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from fractions import Fraction

import numpy as np
import pandas as pd
import pytest

from app.domain.disturbance_record import DisturbanceRecord
from app.domain.metadata import RecordingMetadata
from app.domain.source import ActiveSource, AnalogChannelSummary, DigitalChannelSummary, SourceMetadata
from app.domain.source_timezone import TimeBasis
from app.domain.time_reference import TimeReferenceInterpretation
from app.domain.timing import SamplingInformation, TimingInformation
from app.services.errors import (
    ChannelNotAnalogError,
    ChannelNotDigitalError,
    ChannelNotFoundError,
    DuplicateTableChannelError,
    InvalidTableWindowError,
    UnsupportedTableSignalError,
    UnsupportedTimeAxisError,
)
from app.services.table_data_service import (
    TABLE_WINDOW_MAX_CELLS,
    TABLE_WINDOW_MAX_CHANNELS,
    TABLE_WINDOW_MAX_LIMIT,
    TableSignalRequest,
    fetch_table_window,
)

UTC = timezone.utc
START_UTC = datetime(2026, 3, 6, 2, 0, 0, 123456, tzinfo=UTC)


def _active(
    *,
    time: np.ndarray,
    analog: dict[str, np.ndarray] | None = None,
    digital: dict[str, np.ndarray] | None = None,
    start_time: datetime | None = START_UTC,
    timing_reference: str = "absolute",
    time_basis: TimeBasis | None = TimeBasis.VERIFIED_UTC,
    interpretation: TimeReferenceInterpretation | None = None,
    revision: int = 0,
    time_of_day_reference_seconds: float | None = None,
    source_id: str = "src-1",
) -> ActiveSource:
    n = len(time)
    analog = analog if analog is not None else {"VA": np.arange(n, dtype=np.float64) * 10.0}
    digital = digital if digital is not None else {"BRK": np.zeros(n, dtype=np.int8)}
    data: dict[str, np.ndarray] = {"time": time}
    data.update(analog)
    data.update(digital)
    frame = pd.DataFrame(data)
    record = DisturbanceRecord(
        metadata=RecordingMetadata(station_name="S", recorder_name="R", source_file="s.cfg", provider_type="COMTRADE", nominal_frequency=50.0),
        waveform_data=frame, analog_channels=[], digital_channels=[],
        sampling_info=SamplingInformation(sampling_rates=[1000.0], samples_per_rate=[n]),
        timing_info=TimingInformation(start_time=start_time, trigger_time=None),
    )
    metadata = SourceMetadata(
        source_id=source_id, workspace_id="ws-1", provider_type="COMTRADE", original_filenames=("s.cfg", "s.dat"),
        created_at=datetime(2026, 1, 1, tzinfo=UTC), station_name="S", recorder_name="R", nominal_frequency=50.0,
        timing_reference=timing_reference, start_time=start_time, trigger_time=None,
        sample_count=n, duration_seconds=float(time[-1] - time[0]) if n else 0.0,
        elapsed_start_seconds=float(time[0]) if n else 0.0, elapsed_end_seconds=float(time[-1]) if n else 0.0,
        sampling_rates=(1000.0,), samples_per_rate=(n,),
        analog_channels=[AnalogChannelSummary(name=name, index=i, unit="kV" if name.startswith("V") else "A", engineering_type="Voltage")
                         for i, name in enumerate(analog)],
        digital_channels=[DigitalChannelSummary(name=name, index=i, normal_state=0) for i, name in enumerate(digital)],
        time_of_day_reference_seconds=time_of_day_reference_seconds,
        time_basis=time_basis, time_reference_interpretation=interpretation, time_reference_revision=revision,
    )
    return ActiveSource(metadata=metadata, record=record)


def _ramp(n: int = 100, rate: float = 1000.0) -> ActiveSource:
    return _active(time=np.arange(n, dtype=np.float64) / rate)


def _window(active: ActiveSource, channels=(("analog", "VA"),), offset=0, limit=500, **kw):
    return fetch_table_window(
        active, channels=[TableSignalRequest(kind=k, name=n) for k, n in channels], offset=offset, limit=limit, **kw
    )


class TestSelectedColumnsAndWindows:
    def test_only_the_requested_columns_in_the_requested_order(self):
        active = _active(
            time=np.arange(5) / 1000.0,
            analog={"VA": np.array([1.0, 2, 3, 4, 5]), "IA": np.array([10.0, 20, 30, 40, 50]), "VB": np.arange(5) * 0.5},
            digital={"BRK": np.array([0, 1, 1, 0, 1], dtype=np.int8)},
        )
        result = _window(active, [("analog", "IA"), ("digital", "BRK"), ("analog", "VA")])
        assert [(c.kind, c.name) for c in result.columns] == [("analog", "IA"), ("digital", "BRK"), ("analog", "VA")]
        assert result.columns[0].values == [10.0, 20.0, 30.0, 40.0, 50.0]
        assert result.columns[1].values == [0, 1, 1, 0, 1]
        assert result.columns[2].values == [1.0, 2.0, 3.0, 4.0, 5.0]
        assert "VB" not in [c.name for c in result.columns]

    def test_units_come_from_the_recording_metadata(self):
        result = _window(_ramp(), [("analog", "VA"), ("digital", "BRK")])
        assert result.columns[0].unit == "kV"
        assert result.columns[1].unit is None

    def test_native_row_window_total_first_and_last_rows(self):
        active = _ramp(1000)
        first = _window(active, offset=0, limit=10)
        assert (first.offset, first.returned_row_count, first.total_row_count) == (0, 10, 1000)
        assert first.columns[0].values[0] == 0.0 and first.columns[0].values[-1] == 90.0
        assert first.elapsed_ns[0] == 0 and first.elapsed_ns[-1] == 9_000_000

        last = _window(active, offset=995, limit=500)
        assert last.returned_row_count == 5 and last.total_row_count == 1000
        assert last.columns[0].values[-1] == 9990.0           # the final native sample, value = row index * 10
        assert last.elapsed_ns[-1] == 999_000_000

        middle = _window(active, offset=250, limit=3)
        assert middle.columns[0].values == [2500.0, 2510.0, 2520.0]
        assert middle.elapsed_ns == [250_000_000, 251_000_000, 252_000_000]

    def test_window_beyond_the_end_is_empty_not_an_error(self):
        active = _ramp(10)
        result = _window(active, offset=10, limit=5)
        assert result.returned_row_count == 0 and result.total_row_count == 10
        assert result.elapsed_ns == [] and result.columns[0].values == []
        assert _window(active, offset=5000, limit=5).returned_row_count == 0

    def test_empty_recording(self):
        active = _active(time=np.array([], dtype=np.float64), analog={"VA": np.array([], dtype=np.float64)}, digital={})
        result = _window(active)
        assert result.returned_row_count == 0 and result.total_row_count == 0
        assert result.time.profile.elapsed_ns_min is None and result.time.profile.row_count == 0

    def test_timestamps_only_and_include_timestamps_false(self):
        active = _ramp(10)
        only_time = _window(active, channels=())
        assert only_time.columns == [] and len(only_time.elapsed_ns) == 10
        no_time = _window(active, include_timestamps=False)
        assert no_time.elapsed_ns is None and len(no_time.columns[0].values) == 10

    @pytest.mark.parametrize("offset,limit", [(-1, 10), (0, 0), (0, -5), (0, TABLE_WINDOW_MAX_LIMIT + 1)])
    def test_invalid_windows_are_refused(self, offset, limit):
        with pytest.raises(InvalidTableWindowError):
            _window(_ramp(), offset=offset, limit=limit)

    def test_request_size_is_bounded(self):
        names = {f"C{i}": np.arange(10, dtype=np.float64) for i in range(TABLE_WINDOW_MAX_CHANNELS + 1)}
        active = _active(time=np.arange(10) / 1000.0, analog=names, digital={})
        with pytest.raises(InvalidTableWindowError):
            _window(active, [("analog", n) for n in names])
        few = {f"C{i}": np.arange(10, dtype=np.float64) for i in range(200)}
        active = _active(time=np.arange(10) / 1000.0, analog=few, digital={})
        rows = TABLE_WINDOW_MAX_CELLS // 200 + 1
        with pytest.raises(InvalidTableWindowError):
            _window(active, [("analog", n) for n in few], limit=rows)


class TestChannelValidation:
    def test_unknown_channel(self):
        with pytest.raises(ChannelNotFoundError):
            _window(_ramp(), [("analog", "NOPE")])
        with pytest.raises(ChannelNotFoundError):
            _window(_ramp(), [("digital", "NOPE")])

    def test_wrong_kind(self):
        with pytest.raises(ChannelNotAnalogError):
            _window(_ramp(), [("analog", "BRK")])
        with pytest.raises(ChannelNotDigitalError):
            _window(_ramp(), [("digital", "VA")])

    def test_duplicate_request_is_refused_not_silently_merged(self):
        with pytest.raises(DuplicateTableChannelError):
            _window(_ramp(), [("analog", "VA"), ("analog", "VA")])

    def test_calculated_channels_are_refused_explicitly(self):
        with pytest.raises(UnsupportedTableSignalError):
            _window(_ramp(), [("calculated", "calc-1")])

    def test_a_displayed_name_is_not_an_identity(self):
        # The key is the channel's own name; a renamed / displayed label does not resolve.
        with pytest.raises(ChannelNotFoundError):
            _window(_ramp(), [("analog", "VA (kV)")])

    def test_same_named_channels_of_different_recordings_stay_separate(self):
        a = _active(time=np.arange(4) / 1000.0, analog={"VA": np.array([1.0, 2, 3, 4])}, source_id="rec-a")
        b = _active(time=np.arange(4) / 1000.0, analog={"VA": np.array([-1.0, -2, -3, -4])}, source_id="rec-b")
        ra, rb = _window(a), _window(b)
        assert (ra.source_id, rb.source_id) == ("rec-a", "rec-b")
        assert ra.columns[0].values == [1.0, 2.0, 3.0, 4.0] and rb.columns[0].values == [-1.0, -2.0, -3.0, -4.0]


class TestNumericalFidelity:
    """Values are compared with literals and with the raw arrays the fixture wrote -- never rounded to make a comparison pass."""

    LITERALS = [0.0, 1.0, -1.0, 0.1, 0.30000000000000004, 12.700000000000001, 1e-300, -1e-300, 5e-324, 1.7976931348623157e308,
                123456789.12345679, 3.141592653589793, -0.0001, 2.2250738585072014e-308, 1e21, 1e-7]

    def test_values_are_stored_values_bit_for_bit(self):
        values = np.array(self.LITERALS, dtype=np.float64)
        active = _active(time=np.arange(len(values)) / 1000.0, analog={"VA": values})
        got = _window(active).columns[0].values
        assert got == self.LITERALS
        assert [float(v).hex() for v in got] == [float(v).hex() for v in values.tolist()]   # includes -0.0 and subnormals

    def test_the_json_text_round_trips_every_stored_double(self):
        values = np.array(self.LITERALS, dtype=np.float64)
        active = _active(time=np.arange(len(values)) / 1000.0, analog={"VA": values})
        text = json.dumps(_window(active).columns[0].values)
        assert [float(x).hex() for x in json.loads(text)] == [float(v).hex() for v in values]

    def test_valid_zero_is_a_number_not_an_exception(self):
        active = _active(time=np.arange(3) / 1000.0, analog={"VA": np.array([0.0, -0.0, 1.0])}, digital={"BRK": np.zeros(3, dtype=np.int8)})
        result = _window(active, [("analog", "VA"), ("digital", "BRK")])
        assert result.columns[0].values[:2] == [0.0, 0.0] and result.columns[0].exceptions == []
        assert result.columns[1].values == [0, 0, 0] and result.columns[1].exceptions == []

    def test_non_finite_cells_are_null_with_an_explicit_state_never_zero(self):
        raw = np.array([1.5, np.nan, 0.0, np.inf, -np.inf, 2.5])
        active = _active(time=np.arange(6) / 1000.0, analog={"VA": raw})
        column = _window(active).columns[0]
        assert column.values == [1.5, None, 0.0, None, None, 2.5]
        assert column.exceptions == [(1, "nan"), (3, "pos_inf"), (4, "neg_inf")]
        assert column.values[2] == 0.0                       # the valid zero stays distinguishable from every exception

    def test_exception_indices_are_relative_to_the_window(self):
        raw = np.array([0.0] * 10 + [np.nan] + [0.0] * 4)
        active = _active(time=np.arange(15) / 1000.0, analog={"VA": raw})
        assert _window(active, offset=8, limit=5).columns[0].exceptions == [(2, "nan")]
        assert _window(active, offset=0, limit=5).columns[0].exceptions == []

    def test_digital_states(self):
        active = _active(time=np.arange(4) / 1000.0, analog={}, digital={"BRK": np.array([0, 1, 0, 1], dtype=np.int8)})
        column = _window(active, [("digital", "BRK")]).columns[0]
        assert column.values == [0, 1, 0, 1] and all(isinstance(v, int) for v in column.values)

    def test_digital_non_finite_is_flagged(self):
        active = _active(time=np.arange(3) / 1000.0, analog={}, digital={"BRK": np.array([1.0, np.nan, 0.0])})
        column = _window(active, [("digital", "BRK")]).columns[0]
        assert column.values == [1, None, 0] and column.exceptions == [(1, "nan")]

    def test_the_recording_is_never_mutated(self):
        raw = np.array([1.0, np.nan, np.inf, -3.5, 0.0])
        active = _active(time=np.arange(5) / 1000.0, analog={"VA": raw}, digital={"BRK": np.array([0, 1, 0, 1, 0], dtype=np.int8)})
        before = active.record.waveform_data.copy(deep=True)
        _window(active, [("analog", "VA"), ("digital", "BRK")])
        _window(active, offset=2, limit=2, channels=())
        pd.testing.assert_frame_equal(active.record.waveform_data, before)


class TestNativeTimestamps:
    def test_elapsed_ns_matches_exact_rational_arithmetic(self):
        # 9600 Hz: sample k is exactly k/9600 s, which is not a whole number of nanoseconds. The oracle rounds the exact fraction.
        k = np.arange(2000)
        active = _active(time=k / 9600.0)
        got = _window(active, limit=2000).elapsed_ns
        want = [int(round(Fraction(int(i), 9600) * 10**9)) for i in k]
        assert got == want

    def test_distinct_sub_millisecond_timestamps_stay_distinct(self):
        # 2 MHz: 500 ns apart. None may collapse, whatever precision the page later chooses to display.
        active = _active(time=np.arange(1000) / 2_000_000.0)
        ns = _window(active, limit=1000).elapsed_ns
        assert len(set(ns)) == 1000 and ns[1] - ns[0] == 500

    def test_native_multi_rate_and_non_uniform_axis_is_preserved(self):
        time = np.concatenate([np.arange(0, 0.010, 0.001), np.arange(0.010, 0.0121, 0.00025), [0.0127, 0.0138]])
        active = _active(time=time)
        got = _window(active, limit=len(time)).elapsed_ns
        assert got == [int(round(Fraction(float(t)) * 10**9)) for t in time]
        assert len(set(got)) == len(time)

    def test_duplicate_native_timestamps_are_never_collapsed(self):
        active = _active(time=np.array([0.0, 0.001, 0.001, 0.002]))
        result = _window(active)
        assert result.returned_row_count == 4 and result.elapsed_ns == [0, 1_000_000, 1_000_000, 2_000_000]
        assert result.time.profile.has_duplicate_timestamps is True and result.time.profile.monotonic is True

    def test_non_monotonic_axis_is_reported_and_kept_in_native_order(self):
        active = _active(time=np.array([0.0, 0.002, 0.001, 0.003]))
        result = _window(active)
        assert result.elapsed_ns == [0, 2_000_000, 1_000_000, 3_000_000] and result.time.profile.monotonic is False

    def test_non_finite_time_axis_is_an_explicit_error(self):
        with pytest.raises(UnsupportedTimeAxisError):
            _window(_active(time=np.array([0.0, np.nan, 0.002])))

    def test_time_axis_beyond_the_exact_range_is_an_explicit_error(self):
        with pytest.raises(UnsupportedTimeAxisError):
            _window(_active(time=np.array([0.0, 120 * 24 * 3600.0])))

    @pytest.mark.parametrize(
        "rate,expected",
        [(1.0, 0), (1000.0, 3), (5000.0, 4), (2_000_000.0, 7), (50.0, 2), (10.0, 1)],
    )
    def test_exact_fraction_digits_follow_the_native_resolution_when_the_origin_is_whole_seconds(self, rate, expected):
        start = datetime(2026, 3, 6, 2, 0, 0, tzinfo=UTC)
        active = _active(time=np.arange(2000) / rate, start_time=start)
        assert _window(active, limit=1).time.profile.fraction_digits_exact == expected

    def test_the_origin_fraction_adds_its_own_digits(self):
        # 5 kHz (4 digits) with an origin at .123456 s (6 digits): every absolute timestamp needs 6.
        active = _active(time=np.arange(2000) / 5000.0, start_time=START_UTC)
        assert _window(active, limit=1).time.profile.fraction_digits_exact == 6
        assert _window(active, limit=1).time.origin_frac_ns == 123_456_000

    def test_min_step_and_extent(self):
        active = _active(time=np.arange(100) / 5000.0)
        profile = _window(active, limit=1).time.profile
        assert (profile.min_step_ns, profile.elapsed_ns_min, profile.elapsed_ns_max, profile.row_count) == (200_000, 0, 19_800_000, 100)
        assert profile.monotonic is True


class TestTimeBasis:
    def _origin(self, result) -> datetime:
        info = result.time
        return datetime.fromtimestamp(info.origin_epoch_s, UTC) + timedelta(microseconds=info.origin_frac_ns // 1000)

    def test_verified_utc_origin_is_the_canonical_instant(self):
        info = _window(_ramp()).time
        assert info.kind == "absolute" and info.time_basis == "verified_utc"
        assert self._origin(_window(_ramp())) == START_UTC
        assert info.elapsed_reason is None

    def test_verified_local_is_converted_to_utc_by_the_shared_authority(self):
        local = datetime(2026, 3, 6, 10, 0, 0, 500000, tzinfo=timezone(timedelta(hours=8)))
        active = _active(time=np.arange(10) / 1000.0, start_time=local, time_basis=TimeBasis.VERIFIED_LOCAL)
        assert self._origin(_window(active)) == datetime(2026, 3, 6, 2, 0, 0, 500000, tzinfo=UTC)

    def test_source_timezone_basis_reads_naive_digits_in_the_default_zone(self):
        naive = datetime(2026, 3, 6, 10, 0, 0, 250000)    # Asia/Kuala_Lumpur, UTC+8 (DEC-121)
        active = _active(time=np.arange(10) / 1000.0, start_time=naive, time_basis=TimeBasis.SOURCE_TIMEZONE)
        info = _window(active).time
        assert info.kind == "absolute" and self._origin(_window(active)) == datetime(2026, 3, 6, 2, 0, 0, 250000, tzinfo=UTC)

    def test_unverified_basis_manufactures_no_absolute_time(self):
        naive = datetime(2026, 3, 6, 10, 0, 0)
        active = _active(time=np.arange(10) / 1000.0, start_time=naive, time_basis=TimeBasis.UNKNOWN)
        info = _window(active).time
        assert info.kind == "elapsed" and info.elapsed_reason == "clock_unverified"
        assert info.origin_epoch_s is None and info.origin_frac_ns is None and info.time_basis == "unknown"

    def test_user_assigned_interpretation_makes_the_clock_absolute(self):
        naive = datetime(2026, 3, 6, 10, 0, 0, 750000)
        interpretation = TimeReferenceInterpretation(offset_minutes=480, assigned_at=datetime(2026, 3, 7, tzinfo=UTC))
        active = _active(time=np.arange(10) / 1000.0, start_time=naive, time_basis=TimeBasis.UNKNOWN, interpretation=interpretation, revision=3)
        result = _window(active)
        assert result.time.kind == "absolute" and result.time.time_reference_revision == 3
        assert self._origin(result) == datetime(2026, 3, 6, 2, 0, 0, 750000, tzinfo=UTC)

    def test_a_changed_interpretation_changes_the_reported_origin_and_revision(self):
        naive = datetime(2026, 3, 6, 10, 0, 0, 750000)
        active = _active(time=np.arange(10) / 1000.0, start_time=naive, time_basis=TimeBasis.UNKNOWN)
        before = _window(active).time
        active.metadata.time_reference_interpretation = TimeReferenceInterpretation(offset_minutes=0, assigned_at=datetime(2026, 3, 7, tzinfo=UTC))
        active.metadata.time_reference_revision = 1
        after = _window(active).time
        assert before.kind == "elapsed" and after.kind == "absolute" and after.time_reference_revision == 1
        assert datetime.fromtimestamp(after.origin_epoch_s, UTC) == datetime(2026, 3, 6, 10, 0, 0, tzinfo=UTC)

    def test_time_of_day_has_no_date(self):
        active = _active(time=np.arange(10) / 1000.0, start_time=None, timing_reference="time_of_day", time_basis=None,
                         time_of_day_reference_seconds=23 * 3600 + 59 * 60 + 59.5)
        info = _window(active).time
        assert info.kind == "time_of_day" and info.origin_epoch_s is None and info.origin_time_of_day_ns == 86_399_500_000_000

    def test_elapsed_only_recording(self):
        active = _active(time=np.arange(10) / 1000.0, start_time=None, timing_reference="elapsed", time_basis=None)
        info = _window(active).time
        assert info.kind == "elapsed" and info.elapsed_reason == "no_clock_reference" and info.origin_epoch_s is None

    def test_a_recording_that_spans_midnight_is_plain_integer_arithmetic(self):
        start = datetime(2026, 3, 6, 15, 59, 59, 999000, tzinfo=UTC)          # 23:59:59.999 in Kuala Lumpur
        active = _active(time=np.arange(5) / 1000.0, start_time=start)
        result = _window(active)
        instants = [datetime.fromtimestamp(result.time.origin_epoch_s, UTC) + timedelta(microseconds=result.time.origin_frac_ns // 1000 + ns // 1000)
                    for ns in result.elapsed_ns]
        assert instants[0] == start and instants[-1] == start + timedelta(milliseconds=4)
        assert instants[-1].astimezone(timezone(timedelta(hours=8))).date() == datetime(2026, 3, 7).date()

    def test_waveform_alignment_offsets_never_reach_the_table(self):
        # The service reads only the recording and its own time-reference metadata: the origin is the stored start, nothing else.
        active = _ramp()
        assert _window(active).elapsed_ns[0] == 0
        assert not hasattr(active.metadata, "manual_offset")


class TestWireFormat:
    def test_the_serialised_window_is_standards_compliant_json(self):
        from app.schemas.table_data import TableWindowOut

        raw = np.array([1.5, np.nan, np.inf, -np.inf, 0.0, 5e-324])
        active = _active(time=np.arange(6) / 1000.0, analog={"VA": raw})
        payload = TableWindowOut.from_result(_window(active)).model_dump_json()

        def refuse(constant):                       # json.loads calls this only for the non-standard NaN / Infinity / -Infinity literals
            raise AssertionError(f"non-standard JSON constant {constant!r}")

        parsed = json.loads(payload, parse_constant=refuse)
        assert parsed["columns"][0]["values"] == [1.5, None, None, None, 0.0, 5e-324]
        assert parsed["columns"][0]["exceptions"] == [[1, "nan"], [2, "pos_inf"], [3, "neg_inf"]]
        assert "NaN" not in payload and "Infinity" not in payload

    def test_timestamps_are_integers_a_browser_holds_exactly(self):
        from app.schemas.table_data import TableWindowOut

        active = _active(time=np.arange(200) / 9600.0)
        parsed = json.loads(TableWindowOut.from_result(_window(active, limit=200)).model_dump_json())
        assert all(isinstance(v, int) and abs(v) < 2**53 for v in parsed["elapsed_ns"])
        assert isinstance(parsed["time"]["origin_epoch_s"], int) and parsed["time"]["origin_epoch_s"] < 2**53
