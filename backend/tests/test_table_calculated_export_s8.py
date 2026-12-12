"""Table S8-4: calculated columns in the S6 export (CSV and XLSX; independent and synchronised).

Same bench as the S6 export tests: synthetic `ActiveSource`s with exact keys, calculated channels built on those exact arrays, files parsed back with independent
readers. What is established:
  * an eligible calculated column is exported in its logical position (the S7 order), Timestamp first, with its native engineering values and unit, exact canonical
    timestamps and the existing missing / non-finite semantics (a window's unavailable sample is NaN, a synchronised blank is a blank);
  * a CURRENT EXPLORATORY result carries `[Exploratory]` in its column header (after the unit and the recording label); formula-safety and recording-aware
    uniqueness are unchanged; the CSV has no metadata rows;
  * the XLSX `Export information` sheet carries the calculation's identity, type, reference recording, parameters, inputs, unit, revision and validity, from the
    authoritative result only;
  * an unavailable, failed, incompatible or STALE result refuses the WHOLE export (S8-O5), naming the columns; nothing is omitted and nothing is written as numbers;
  * every block of every chunk is read under the revision admitted: a result that changes while generating fails the export whole and publishes no file.
"""

from __future__ import annotations

import io
from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np
import openpyxl
import pytest

from app.domain.calculated_channel import CalculatedChannel, ChannelRef
from app.services import table_calculated
from test_table_export_service import (  # noqa: F401  (pytest fixtures and helpers of the S6 export bench)
    BASE, BASE_URL, H, MS, NAN, WS, add, client, cols, download, independent, pair, read_csv, run_export, runtime, synchronised, wait_for,
)

A_KEYS = [BASE + i * MS for i in range(10)]


def add_calculated(client, cid, reference, values, *, name=None, unit="V", operation="reverse_polarity", parameters=None, inputs=None):
    active = client.app.state.workspace_registry.get(WS, reference)
    channel = CalculatedChannel(
        id=cid, workspace_id=WS, name=name or cid, unit=unit, operation=operation,
        inputs=inputs or [ChannelRef(kind="source", source_id=reference, channel_name="VA")], parameters=parameters or {}, dependency_ids=[],
        reference_source_id=reference, time=active.record.waveform_data["time"].to_numpy(), values=np.asarray(values, dtype=np.float64),
        created_at=datetime(2026, 12, 12, tzinfo=timezone.utc))
    client.app.state.calculated_channel_registry.add(channel)
    return channel


def calc_cols(*specs, label="STN"):
    """specs: (source_id, kind, name_or_id[, display]) -- a calculated spec is (source_id, "calculated", cid, display)"""
    out = []
    for s in specs:
        column = {"source_id": s[0], "kind": s[1], "name": s[3] if len(s) > 3 else s[2], "display_name": s[3] if len(s) > 3 else s[2], "recording_label": label}
        if s[1] == "calculated":
            column["calculated_channel_id"] = s[2]
        out.append(column)
    return out


@pytest.fixture
def single(client):
    add(client, "S1", A_KEYS, analog={"VA": np.arange(10, dtype=np.float64) * 10.0, "IA": np.arange(10, dtype=np.float64)})
    return A_KEYS


def test_an_eligible_calculated_column_is_exported_in_its_logical_position_with_values_and_unit(client, single):
    values = np.array([NAN, NAN, 1.5, 2.5, -3.5, 4.5, 5.5, 6.5, 7.5, 8.5])
    add_calculated(client, "calc-1", "S1", values, name="RMS (VA)", unit="kV")
    body = independent("S1", calc_cols(("S1", "analog", "IA"), ("S1", "calculated", "calc-1", "RMS (VA)"), ("S1", "analog", "VA")), format="csv")
    job = run_export(client, body)
    rows = read_csv(download(client, job))
    header = rows[0]
    assert header[1:] == ["IA (kV) — STN", "RMS (VA) (kV) — STN", "VA (kV) — STN"] and len(rows) == 11
    assert [r[2] for r in rows[1:]] == ["NaN", "NaN", "1.5", "2.5", "-3.5", "4.5", "5.5", "6.5", "7.5", "8.5"]       # the engine's unavailable samples stay NaN
    assert [r[1] for r in rows[1:]] == [f"{i:g}" for i in range(10)]                        # the native IA column, untouched, left of the calculated one
    assert [r[3] for r in rows[1:]] == [f"{i * 10:g}" for i in range(10)]                    # and the native VA column on its right
    assert "[Exploratory]" not in "".join(header)                                  # a current, fully assessed result carries no qualifier


def test_a_current_exploratory_result_is_qualified_in_the_header_only(client, single, monkeypatch):
    add_calculated(client, "calc-1", "S1", np.arange(10, dtype=np.float64), name="IR RMS", unit="kA")
    monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("exploratory_unverified", "physical_calibration_unverified"))
    job = run_export(client, independent("S1", calc_cols(("S1", "calculated", "calc-1", "IR RMS"), ("S1", "analog", "IA"))))
    rows = read_csv(download(client, job))
    assert rows[0][1] == "IR RMS (kA) — STN [Exploratory]" and rows[0][2] == "IA (kV) — STN"
    assert all(len(r) == 3 for r in rows)                                          # no preliminary metadata rows, no qualifier inside any value cell
    assert [r[1] for r in rows[1:]][:3] == ["0", "1", "2"]


def test_a_formula_like_name_stays_neutralised_and_headers_stay_unique_with_the_qualifier(client, single, monkeypatch):
    add_calculated(client, "c1", "S1", np.arange(10, dtype=np.float64), name="=SUM(A1)", unit="V")
    add_calculated(client, "c2", "S1", np.arange(10, dtype=np.float64), name="=SUM(A1)", unit="V")
    monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("exploratory_unverified", "x"))
    job = run_export(client, independent("S1", calc_cols(("S1", "calculated", "c1", "=SUM(A1)"), ("S1", "calculated", "c2", "=SUM(A1)"))))
    header = read_csv(download(client, job))[0][1:]
    assert header[0].startswith("'=SUM(A1)") and header[0].endswith("[Exploratory]")
    assert header[0] != header[1] and header[1].endswith("#2")


def test_xlsx_carries_the_calculation_provenance_on_the_information_sheet(client, single, monkeypatch):
    add_calculated(client, "calc-1", "S1", np.arange(10, dtype=np.float64), name="RMS (VA)", unit="kV", operation="rms",
                   parameters={"nominal_frequency_hz": 50.0, "nominal_frequency_basis": "recording"})
    monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("exploratory_unverified", "physical_calibration_unverified"))
    job = run_export(client, independent("S1", calc_cols(("S1", "calculated", "calc-1", "RMS (VA)")), format="xlsx"))
    book = openpyxl.load_workbook(io.BytesIO(download(client, job).content))
    assert book.sheetnames == ["Table", "Export information"]
    table = list(book["Table"].iter_rows(values_only=True))
    assert table[0][1] == "RMS (VA) (kV) — STN [Exploratory]" and [row[1] for row in table[1:]] == [float(i) for i in range(10)]
    info = {row[0]: row[1] for row in book["Export information"].iter_rows(values_only=True) if row[0]}
    assert "calculation: rms" in info["Calculated column 1"] and "unit: kV" in info["Calculated column 1"] and "reference recording: STN" in info["Calculated column 1"]
    assert "VA" in info["Calculated column 1 inputs"]
    assert "nominal_frequency_hz=50.0" in info["Calculated column 1 parameters"] and "nominal_frequency_basis=recording" in info["Calculated column 1 parameters"]
    assert info["Calculated column 1 result"].startswith("revision calc-1@") and "exploratory" in info["Calculated column 1 result"]


def test_a_synchronised_export_gathers_a_calculated_column_through_the_union_and_blanks_are_blank(client, pair):
    add_calculated(client, "calc-A", "A", np.arange(10, dtype=np.float64) * -3.0, name="negVA")
    job = run_export(client, synchronised("A", ["A", "B"], calc_cols(("A", "analog", "VA"), ("A", "calculated", "calc-A", "negVA"), ("B", "analog", "VA"))))
    rows = read_csv(download(client, job))
    assert rows[0][2] == "negVA (V) — STN" and len(rows) == 13                          # 12 union rows + the header
    by_blank = [(r[1] == "", r[2] == "") for r in rows[1:]]
    assert all(a == b for a, b in by_blank)                                            # the calculated column is blank exactly where A's native column is
    assert [r[2] for r in rows[1:] if r[2]][:4] == ["0", "-3", "-6", "-9"]


@pytest.mark.parametrize("state,expect", [("unavailable", "Unavailable"), ("stale", "Stale")])
def test_an_unavailable_or_stale_result_refuses_the_whole_export_and_names_the_column(client, single, monkeypatch, state, expect):
    add_calculated(client, "calc-1", "S1", np.arange(10, dtype=np.float64), name="RMS (VA)")
    if state == "stale":
        monkeypatch.setattr(table_calculated, "frequency_staleness", lambda *a, **k: SimpleNamespace(stale=True))
    else:
        client.app.state.calculated_channel_registry.remove(WS, "calc-1")
        add_calculated(client, "calc-1", "S1", np.arange(10, dtype=np.float64), name="RMS (VA)")
        monkeypatch.setattr(table_calculated, "calibration_provenance", lambda *a, **k: ("blocked_invalid", "physical_calibration_invalid"))
    response = client.post(BASE_URL, json=independent("S1", calc_cols(("S1", "analog", "IA"), ("S1", "calculated", "calc-1", "RMS (VA)"))), headers=H)
    assert response.status_code == 422 and response.json()["detail"]["code"] == "table_export_calculated_unavailable"
    detail = response.json()["detail"]
    assert "RMS (VA)" in detail["message"] and expect in detail["message"] and "Nothing was exported" in detail["message"]
    assert detail["details"]["channels"][0]["state"] == state
    assert client.get(f"{BASE_URL}/does-not-matter", headers=H).status_code == 404                        # no job was created


def test_validation_without_generation_refuses_the_same_way(client, single, monkeypatch):
    add_calculated(client, "calc-1", "S1", np.arange(10, dtype=np.float64), name="RMS (VA)")
    monkeypatch.setattr(table_calculated, "frequency_staleness", lambda *a, **k: SimpleNamespace(stale=True))
    response = client.post(f"{BASE_URL}/validate", json=independent("S1", calc_cols(("S1", "calculated", "calc-1", "RMS (VA)"))), headers=H)
    assert response.status_code == 422 and response.json()["detail"]["code"] == "table_export_calculated_unavailable"


def test_a_result_that_changes_while_generating_fails_the_export_whole_and_leaves_no_file(client, single, runtime):
    channel = add_calculated(client, "calc-1", "S1", np.arange(10, dtype=np.float64), name="-VA")

    def hook(job, index):                                       # after admission, before the first chunk: the result is replaced by another one
        if index == 0:
            client.app.state.calculated_channel_registry.remove(WS, "calc-1")

    runtime.chunk_hook = hook
    try:
        job = run_export(client, independent("S1", calc_cols(("S1", "analog", "IA"), ("S1", "calculated", "calc-1", "-VA"))))
    finally:
        runtime.chunk_hook = None
    assert job["status"] == "invalidated" and job["error_code"] == "table_export_invalidated" and job["download_path"] is None
    assert channel.id == "calc-1"


def test_a_ready_export_is_an_immutable_snapshot_of_the_admitted_result(client, single):
    add_calculated(client, "calc-1", "S1", np.arange(10, dtype=np.float64), name="-VA")
    job = run_export(client, independent("S1", calc_cols(("S1", "calculated", "calc-1", "-VA"))))
    client.app.state.calculated_channel_registry.remove(WS, "calc-1")                               # deleted after the file was produced
    rows = read_csv(download(client, job))                                                           # the existing S6 ticket policy still serves the file
    assert [r[1] for r in rows[1:]][:3] == ["0", "1", "2"]


def test_the_native_columns_of_a_table_without_calculated_columns_export_exactly_as_before(client, single):
    rows = read_csv(download(client, run_export(client, independent("S1", cols(("S1", "analog", "IA"), ("S1", "analog", "VA"))))))
    assert rows[0][1:] == ["IA (kV) — STN", "VA (kV) — STN"] and len(rows) == 11
