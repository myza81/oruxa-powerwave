"""S5a-1 closure, owner clarification C-5 (READ-ONLY): which CSV / Excel recordings the interim provenance guard refuses, shown END TO END -- a real CSV / Excel
file goes through the application's own preparation, time-axis interpretation and canonical conversion; the metadata the importer ACTUALLY retains is then read
by the S5 guard. Nothing in an importer, the time-axis service or the guard was changed to write this.

The finding (see the S5a-1 closure record): for an absolute or time-of-day axis the importer can record a `time_interval_seconds` ONLY through the
repeated-timestamp interpreter, i.e. only when repeated source timestamps were spread across rows (`position x interval`). Native, unique timestamps never carry one.
"""

from __future__ import annotations

import asyncio
import io
from datetime import datetime

import pytest
from fastapi import UploadFile
from openpyxl import Workbook
from starlette.datastructures import Headers

from app.services.preparation_conversion_service import convert_preparation_source
from app.services.preparation_import_service import import_csv_preparation_source, import_excel_preparation_source
from app.services.preparation_session_registry import PreparationSessionRegistry
from app.services.table_data_service import build_time_info
from app.services.table_sync_provenance import assess_anchor
from app.services.time_axis_service import set_time_axis_configuration
from app.services.working_overlay_service import set_column_role
from app.services.workspace_registry import WorkspaceRegistry

WS = "ws-1"


def _upload(content: bytes, filename: str, content_type: str) -> UploadFile:
    return UploadFile(file=io.BytesIO(content), filename=filename, headers=Headers({"content-type": content_type}))


def convert(content: bytes, *, interpreter: str, excel: bool = False, interval_seconds: float | None = None):
    prep, registry = PreparationSessionRegistry(), WorkspaceRegistry()
    if excel:
        summary = asyncio.run(import_excel_preparation_source(
            workspace_id=WS, excel_upload=_upload(content, "e.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            max_total_bytes=100 * 1024 * 1024, registry=prep))
    else:
        summary = asyncio.run(import_csv_preparation_source(workspace_id=WS, csv_upload=_upload(content, "e.csv", "text/csv"),
                                                            max_total_bytes=100 * 1024 * 1024, registry=prep))
    sid = summary.source_id
    set_column_role(workspace_id=WS, source_id=sid, column_index=0, role="time_axis", registry=prep)
    set_column_role(workspace_id=WS, source_id=sid, column_index=1, role="waveform", registry=prep)
    kwargs = {} if interval_seconds is None else {"interval_seconds": interval_seconds}
    set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(0,), interpreter_id=interpreter, confirmed=True, registry=prep, **kwargs)
    metadata = convert_preparation_source(workspace_id=WS, source_id=sid, preparation_registry=prep, workspace_registry=registry)
    return registry.get(WS, metadata.source_id)


def csv(lines) -> bytes:
    return ("\n".join(f"{t},1.0" for t in lines) + "\n").encode()


def facts(active):
    p = active.metadata.preparation_provenance
    verdict = assess_anchor(active)
    return {"time_family": p["time_family"], "time_provenance": p["time_provenance"], "interval": p["time_interval_seconds"], "reconstructed": p["reconstructed"],
            "eligible": verdict.ok, "reason": verdict.reason}


REPEATED_ABSOLUTE = csv([f"2026-08-31 13:00:0{i}" for i in range(4) for _ in range(5)])
NATIVE_ABSOLUTE = csv([f"2026-08-31 13:00:00.{ms:03d}" for ms in (0, 2, 4, 6, 8)])
REPEATED_TOD = csv([f"13:14:0{i}" for i in range(4) for _ in range(5)])
NATIVE_TOD = csv([f"13:14:00.{ms:03d}" for ms in (0, 2, 4, 6, 8)])


class TestWhichCsvRecordingsAreRefused:
    def test_1_native_unique_absolute_timestamps_carry_no_interval_and_are_eligible(self):
        got = facts(convert(NATIVE_ABSOLUTE, interpreter="absolute_datetime"))
        assert got == {"time_family": "absolute", "time_provenance": "native", "interval": None, "reconstructed": False, "eligible": True, "reason": None}

    def test_2_a_supplementary_interval_given_with_native_timestamps_is_not_recorded_at_all(self):
        """The absolute interpreter has no use for an interval when nothing repeats: it is dropped, so the guard never sees one and the recording stays eligible."""
        got = facts(convert(NATIVE_ABSOLUTE, interpreter="absolute_datetime", interval_seconds=0.001))
        assert got["interval"] is None and got["eligible"] is True

    def test_3_repeated_timestamps_spread_by_an_inferred_interval_are_reconstructed_and_refused(self):
        active = convert(REPEATED_ABSOLUTE, interpreter="repeated_timestamp_precision_loss")
        got = facts(active)
        assert got["time_provenance"] == "reconstructed" and got["reconstructed"] is True and got["interval"] is not None
        assert got["eligible"] is False and got["reason"] == "reconstructed_timestamp_axis"
        assert not build_time_info(active).profile.has_duplicate_timestamps                  # the spreading REMOVED the duplicates: that is what must not be trusted

    def test_4_repeated_timestamps_spread_by_a_user_interval_are_refused_although_the_reconstructed_flag_is_false(self):
        """The metadata gap: provenance `user_specified`, `reconstructed` False -- yet every sample time is `stamp + position x interval`."""
        active = convert(REPEATED_ABSOLUTE, interpreter="repeated_timestamp_precision_loss", interval_seconds=0.0002)
        got = facts(active)
        assert got["time_provenance"] == "user_specified" and got["reconstructed"] is False and got["interval"] == 0.0002
        assert got["eligible"] is False and got["reason"] == "reconstructed_timestamp_axis"
        assert assess_anchor(active).gaps and "reconstructed_flag_false_when_user_interval_given" in assess_anchor(active).gaps

    def test_5_time_of_day_follows_the_same_rule(self):
        assert facts(convert(NATIVE_TOD, interpreter="time_of_day"))["eligible"] is True
        spread = facts(convert(REPEATED_TOD, interpreter="repeated_timestamp_precision_loss"))
        assert spread["time_family"] == "partial" and spread["interval"] is not None and spread["eligible"] is False

    def test_6_the_original_native_timestamps_are_not_retained_in_the_recording_metadata(self):
        """They remain in the preparation session (raw bytes, never mutated), but `SourceMetadata` / `preparation_provenance` keep no copy and no flag that says
        'the stamps were repeated': so a spread axis cannot be told apart from a native one except through the interval itself."""
        provenance = convert(REPEATED_ABSOLUTE, interpreter="repeated_timestamp_precision_loss").metadata.preparation_provenance
        assert not any("repeat" in str(k).lower() for k in provenance)                    # no flag says the source stamps repeated
        assert not any(isinstance(v, (list, tuple)) and len(v) > 3 for v in provenance.values())      # and no copy of the original stamps is kept


class TestExcel:
    @staticmethod
    def workbook(rows):
        wb = Workbook()
        for row in rows:
            wb.active.append(row)
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    def test_native_excel_datetimes_are_eligible_and_report_their_own_resolution(self):
        content = self.workbook([[datetime(2026, 8, 31, 13, 0, 0, ms * 1000), 1.0] for ms in (0, 2, 4, 6, 8)])
        active = convert(content, interpreter="absolute_datetime", excel=True)
        got = facts(active)
        assert got["eligible"] is True and got["interval"] is None
        assert build_time_info(active).profile.fraction_digits_exact <= 3             # millisecond resolution, never presented as finer (U-3)

    def test_excel_repeated_timestamps_are_spread_and_refused_like_csv(self):
        content = self.workbook([[datetime(2026, 8, 31, 13, 0, i), 1.0] for i in range(4) for _ in range(5)])
        got = facts(convert(content, interpreter="repeated_timestamp_precision_loss", excel=True))
        assert got["interval"] is not None and got["eligible"] is False
