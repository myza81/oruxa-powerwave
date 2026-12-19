"""D3-S3 Hardening, finding A (independent review): a native sample index at the float64 precision boundary must never be silently rounded.

The index column is read as text (CSV) or as a native int / float (Excel) and was turned into a float64 BEFORE its magnitude was checked, so 2**53 + 1
became exactly 2**53 and passed the "exactly representable" check, producing an artificial repeated coordinate. These tests go through the real
preparation and conversion workflow (readiness included) and through the conversion-time defence on its own.

Supported coordinate contract (unchanged): a finite number with |value| <= 2**53, kept exactly as recorded in a float64. From 2**52 upward a float64 holds
integers only, so a value there must be an integer that the float64 holds exactly; below 2**52 any finite decimal is carried at ordinary float64 precision.
"""

from __future__ import annotations

import io

import pytest

from app.domain.time_axis import TimeAxisSampleRow
from app.services.errors import ConversionNotReadyError, ConversionValidationError
from app.services.preparation_conversion_service import _index_coordinates
from app.services.preparation_issue_service import build_issue_summary
from app.services.preparation_session_registry import PreparationSessionRegistry
from app.services.time_axis_service import get_time_axis_summary, set_time_axis_configuration
from app.services.workspace_registry import WorkspaceRegistry
from tests.test_d3_s2_index_ingestion import WS, _convert, _prepare
from tests.test_preparation_conversion_service import _add_csv, _add_excel, _build_xlsx, _mark_time_axis, _mark_waveform

TWO53 = 2 ** 53


def _csv(*indices) -> bytes:
    return "".join(f"{index},{position + 1}.0\n" for position, index in enumerate(indices)).encode()


def _xlsx_with_literal_index(indices) -> bytes:
    """A workbook whose first column holds each index as the LITERAL text of a number in the sheet XML. openpyxl's own writer rounds an integer above
    2**53 through a float before writing, so this is how a workbook that really holds 9007199254740993 (another producer, or a crafted file) is made."""
    import re
    import zipfile

    original = io.BytesIO(_build_xlsx({"S": [[position + 1, float(position + 1)] for position in range(len(indices))]}))
    patched = io.BytesIO()
    with zipfile.ZipFile(original) as source, zipfile.ZipFile(patched, "w", zipfile.ZIP_DEFLATED) as target:
        for item in source.infolist():
            data = source.read(item.filename)
            if item.filename == "xl/worksheets/sheet1.xml":
                sheet = data.decode("utf-8")
                for position, index in enumerate(indices, start=1):
                    sheet, count = re.subn(rf'(<c r="A{position}"[^>]*>)<v>[^<]*</v>', lambda m, v=index: f"{m.group(1)}<v>{v}</v>", sheet)
                    assert count == 1
                data = sheet.encode("utf-8")
            target.writestr(item, data)
    return patched.getvalue()


def _excel_prepared(indices):
    prep, ws = PreparationSessionRegistry(), WorkspaceRegistry()
    sid = _add_excel(prep, _xlsx_with_literal_index(indices))
    _mark_time_axis(prep, sid, 0)
    _mark_waveform(prep, sid, 1)
    set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(0,), interpreter_id="sample_index", registry=prep)
    return prep, ws, sid


def _row_order_alternative(content: bytes):
    prep, ws = PreparationSessionRegistry(), WorkspaceRegistry()
    sid = _add_csv(prep, content)
    _mark_waveform(prep, sid, 0, 1)
    set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(), interpreter_id="row_order", registry=prep, index_recordings_enabled=True)
    return _convert(prep, ws, sid)


# ------------------------------------------------------------------------------- the reported defect, through the whole workflow


class TestTheReportedDefect:
    def test_csv_two_pow_53_plus_one_is_refused_not_rounded_into_an_artificial_repeat(self):
        prep, ws, sid = _prepare(_csv(TWO53, TWO53 + 1))
        with pytest.raises(ConversionNotReadyError):
            _convert(prep, ws, sid)
        assert prep.get(WS, sid) is not None                       # nothing was converted or replaced
        assert ws.list_for_workspace(WS) == []

    def test_excel_integer_cell_two_pow_53_plus_one_is_refused(self):
        prep, ws, sid = _excel_prepared([TWO53 - 1, TWO53, TWO53 + 1])
        with pytest.raises(ConversionNotReadyError):
            _convert(prep, ws, sid)

    def test_the_refusal_is_a_readiness_blocker_named_for_the_time_axis_column_and_does_not_fall_back_to_row_order(self):
        prep, ws, sid = _prepare(_csv(TWO53 - 1, TWO53, TWO53 + 1))
        summary = build_issue_summary(workspace_id=WS, source_id=sid, registry=prep)
        assert summary.is_ready is False
        blocking = [i for i in summary.issues if i.severity == "blocking"]
        assert blocking and all(i.location.field == "time_axis" for i in blocking)
        assert {d.code for d in get_time_axis_summary(workspace_id=WS, source_id=sid, registry=prep).diagnostics} >= {"unsupported_sample_index"}
        with pytest.raises(ConversionNotReadyError):
            _convert(prep, ws, sid)
        assert ws.list_for_workspace(WS) == []                    # never silently Row order

    def test_row_order_stays_the_explicit_alternative_and_keeps_the_original_column_as_data(self):
        content = _csv(TWO53 - 1, TWO53, TWO53 + 1)
        metadata, active = _row_order_alternative(content)
        frame = active.record.waveform_data
        assert list(frame["time"]) == [1.0, 2.0, 3.0]
        assert metadata.preparation_provenance["coordinate_source"] == "row_order"
        assert [float(v) for v in frame[frame.columns[1]]] == [float(TWO53 - 1), float(TWO53), float(TWO53)]  # ordinary data, as float64 data always was

    def test_the_conversion_defends_on_its_own_when_readiness_is_bypassed(self):
        rows = lambda *v: [TimeAxisSampleRow(row_number=i + 1, values=(x,)) for i, x in enumerate(v)]
        for bad in (str(TWO53 + 1), TWO53 + 1, "9.007199254740993e15", f"{TWO53}.5", "-" + str(TWO53 + 1), "9007199254740991.5", "4503599627370496.5"):
            with pytest.raises(ConversionValidationError, match="too large|too precise"):
                _index_coordinates(rows("1", bad), row_order=False)


# ----------------------------------------------------------------------------------------------------- the precision boundary


class TestBoundary:
    @pytest.mark.parametrize("indices", [
        (TWO53 - 2, TWO53 - 1, TWO53),                      # the largest supported neighbourhood, adjacent values
        (TWO53,),                                          # exactly 2**53 on its own
        (-TWO53, -TWO53 + 1, -TWO53 + 2),                  # and its negative mirror
        (2 ** 52, 2 ** 52 + 1, 2 ** 52 + 2),               # integer step across the 2**52 spacing change
        (TWO53 - 3, TWO53 - 3, TWO53 - 1),                 # a genuine repeat and a gap near the boundary
    ])
    def test_supported_coordinates_near_the_boundary_are_kept_bit_for_bit(self, indices):
        prep, ws, sid = _prepare(_csv(*indices))
        _, active = _convert(prep, ws, sid)
        assert [int(v) for v in active.record.waveform_data["time"]] == list(indices)

    @pytest.mark.parametrize("text", [
        "9007199254740992", "9007199254740992.0", "9.007199254740992e15", "+9007199254740992", " 9007199254740992 ",
    ])
    def test_every_spelling_of_exactly_2_pow_53_is_accepted(self, text):
        rows = [TimeAxisSampleRow(row_number=1, values=(text,))]
        assert _index_coordinates(rows, row_order=False)[0] == [float(TWO53)]

    @pytest.mark.parametrize("text", [
        "9007199254740993", "9007199254740993.0", "9.007199254740993e15", "9007199254740992.5", "9007199254740994", "9007199254740995",
        "-9007199254740993", "9007199254740991.5", "4503599627370496.5", "1e300",
    ])
    def test_every_value_that_float64_would_round_or_that_lies_beyond_the_range_is_refused(self, text):
        rows = [TimeAxisSampleRow(row_number=1, values=(text,))]
        with pytest.raises(ConversionValidationError):
            _index_coordinates(rows, row_order=False)

    def test_ordinary_fractional_indices_are_unaffected(self):
        rows = [TimeAxisSampleRow(row_number=i, values=(v,)) for i, v in enumerate(["0.5", "1.25", "0.1", "2.718281828459045", "4503599627370495.5", "1e-3"], 1)]
        # not monotonic on purpose is not under test here; only that every one of them is individually accepted
        for row in rows:
            assert _index_coordinates([row], row_order=False)[0] == [float(row.values[0])]

    def test_text_that_is_not_a_number_keeps_the_existing_message(self):
        with pytest.raises(ConversionValidationError, match="finite number"):
            _index_coordinates([TimeAxisSampleRow(row_number=1, values=("abc",))], row_order=False)

    def test_a_float_excel_cell_is_taken_as_the_value_the_workbook_holds(self):
        # Excel stores a double; a file can never reveal digits the author typed beyond what that double holds (Excel itself keeps 15 significant
        # digits when typing). The stored value 2**53 is exactly representable, so it is accepted as recorded; a stored value above 2**53 is refused.
        prep, ws, sid = _excel_prepared([f"{TWO53 - 1}.0", f"{TWO53}.0"])
        _, active = _convert(prep, ws, sid)
        assert [int(v) for v in active.record.waveform_data["time"]] == [TWO53 - 1, TWO53]
        prep2, ws2, sid2 = _excel_prepared([f"{TWO53}.0", f"{TWO53 + 2}.0"])
        with pytest.raises(ConversionNotReadyError):
            _convert(prep2, ws2, sid2)


# ---------------------------------------------------------------------------------------------------- nothing else is affected


class TestOrdinaryRecordingsAreUnaffected:
    def test_ordinary_indices_gaps_and_genuine_repeats_convert_as_before(self):
        prep, ws, sid = _prepare(_csv(0, 1, 2, 2, 7, 8, 100000, 100001))
        summary = build_issue_summary(workspace_id=WS, source_id=sid, registry=prep)
        assert summary.is_ready is True
        metadata, active = _convert(prep, ws, sid)
        assert [int(v) for v in active.record.waveform_data["time"]] == [0, 1, 2, 2, 7, 8, 100000, 100001]
        assert metadata.preparation_provenance["repeated_coordinates"] == 1

    def test_a_genuine_repeat_at_the_boundary_is_a_repeat_not_an_artefact(self):
        prep, ws, sid = _prepare(_csv(TWO53 - 1, TWO53 - 1, TWO53))
        metadata, active = _convert(prep, ws, sid)
        assert [int(v) for v in active.record.waveform_data["time"]] == [TWO53 - 1, TWO53 - 1, TWO53]
        assert metadata.preparation_provenance["repeated_coordinates"] == 1

    def test_a_known_rate_recording_is_unaffected(self):
        content = b"5000,1.0\n5001,2.0\n5003,3.0\n5004,4.0\n"
        prep, ws, sid = _prepare(content, interval=0.02)
        metadata, active = _convert(prep, ws, sid)
        assert metadata.coordinate_basis == "seconds" and metadata.sampling_rates
        assert [round(float(v), 12) for v in active.record.waveform_data["time"]] == [0.0, 0.02, 0.06, 0.08]

    def test_a_known_rate_recording_keeps_ignoring_the_index_magnitude_check(self):
        # The index there is only an ordinal turned into seconds; the native-coordinate contract does not apply and that path is not changed.
        prep, ws, sid = _prepare(_csv(TWO53 - 2, TWO53 - 1, TWO53), interval=0.5)
        _, active = _convert(prep, ws, sid)
        assert [float(v) for v in active.record.waveform_data["time"]] == [0.0, 0.5, 1.0]


# ------------------------------------------------------------------------- recorded limitations (pinned, not silently different later)


class TestRecordedLimitations:
    """Two precision behaviours the finding-A correction deliberately leaves as they were. They are pinned so a later change is a conscious one."""

    def test_a_known_interval_recording_still_treats_the_index_only_as_an_ordinal(self):
        # With an interval the index is just an ordinal turned into seconds ((index - first) * interval); the native-coordinate contract does not apply there.
        # Indices 2**53 and 2**53 + 1 therefore still read as the same ordinal. Established behaviour, unchanged; not a native index recording.
        prep, ws, sid = _prepare(_csv(TWO53, TWO53 + 1), interval=0.5)
        _, active = _convert(prep, ws, sid)
        assert [float(v) for v in active.record.waveform_data["time"]] == [0.0, 0.0]

    def test_a_decimal_beyond_float64_precision_below_2_pow_52_is_still_carried_at_ordinary_float64_precision(self):
        # "1" and "1.0000000000000001" are different decimals but the same float64: the same precision every other value in the application has.
        coordinates, qualification = _index_coordinates(
            [TimeAxisSampleRow(row_number=1, values=("1",)), TimeAxisSampleRow(row_number=2, values=("1.0000000000000001",))], row_order=False)
        assert coordinates == [1.0, 1.0] and qualification["repeated_coordinates"] == 1

    def test_a_native_nan_or_infinite_index_is_now_stopped_at_readiness_not_only_at_conversion(self):
        for text in ("nan", "inf", "-inf"):
            prep, ws, sid = _prepare(_csv(1, text))
            assert build_issue_summary(workspace_id=WS, source_id=sid, registry=prep).is_ready is False
            with pytest.raises(ConversionNotReadyError):
                _convert(prep, ws, sid)
