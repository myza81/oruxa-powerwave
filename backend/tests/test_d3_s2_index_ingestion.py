"""D3-S2 (ER-D3 / D3-OD1, D3-OD3): native index-only recording ingestion behind the closed-by-default server-side gate.

Everything here goes through the REAL preparation and conversion workflow (CSV and Excel uploads), never an injected recording. The default
(gate closed) behaviour is the job of the existing preparation / conversion suites and of test_d3_s0_timing_baseline.py, which must pass unchanged;
this file adds the closed-gate assertions that are specific to D3-S2 and the open-gate behaviour.
"""

from __future__ import annotations

import io

import numpy as np
import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.config import Settings, load_settings
from app.domain import timing_capability as tcap
from app.domain.time_grouping import TIME_REFERENCE_INDEX_ONLY
from app.main import create_app
from app.services.errors import (
    ConversionNotReadyError,
    ConversionRequiresIntervalError,
    ConversionValidationError,
    TimingCapabilityRefusedError,
    UnknownTimeAxisInterpreterError,
)
from app.services.preparation_conversion_service import convert_preparation_source
from app.services.preparation_session_registry import PreparationSessionRegistry
from app.services.time_axis_service import list_time_axis_interpreters, set_time_axis_configuration
from app.services.workspace_registry import WorkspaceRegistry
from tests.test_preparation_conversion_service import _add_csv, _add_excel, _build_xlsx, _mark_time_axis, _mark_waveform

WS = "ws-1"


def _prepare(content: bytes, *, time_columns=(0,), waveform_columns=(1,), interpreter="sample_index", interval=None, enabled=True):
    prep, ws = PreparationSessionRegistry(), WorkspaceRegistry()
    sid = _add_csv(prep, content)
    if time_columns:
        _mark_time_axis(prep, sid, *time_columns)
    _mark_waveform(prep, sid, *waveform_columns)
    if interpreter == "row_order":
        set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(), interpreter_id="row_order", registry=prep,
                                    index_recordings_enabled=enabled)
    else:
        set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=tuple(time_columns), interpreter_id=interpreter,
                                    interval_seconds=interval, confirmed=interval is not None, registry=prep)
    return prep, ws, sid


def _convert(prep, ws, sid, enabled=True):
    metadata = convert_preparation_source(workspace_id=WS, source_id=sid, preparation_registry=prep, workspace_registry=ws,
                                          index_recordings_enabled=enabled)
    return metadata, ws.get(WS, metadata.source_id)


# ------------------------------------------------------------------------------------------------- the gate


class TestGate:
    def test_the_gate_is_closed_by_default_and_configurable_from_the_environment(self, monkeypatch, tmp_path):
        assert Settings.__dataclass_fields__["index_recording_ingestion_enabled"].default is False
        base = {"STORAGE_PATH": str(tmp_path), "ENVIRONMENT": "development"}
        assert load_settings(base).index_recording_ingestion_enabled is False
        assert load_settings({**base, "INDEX_RECORDING_INGESTION_ENABLED": "1"}).index_recording_ingestion_enabled is True
        assert load_settings({**base, "INDEX_RECORDING_INGESTION_ENABLED": "no"}).index_recording_ingestion_enabled is False

    def test_the_gate_has_no_environment_specific_behaviour(self, tmp_path):
        for environment in ("development", "staging", "production"):
            env = {"STORAGE_PATH": str(tmp_path), "ENVIRONMENT": environment, "INDEX_RECORDING_INGESTION_ENABLED": "1"}
            try:
                assert load_settings(env).index_recording_ingestion_enabled is True
            except Exception as exc:  # a deployed environment may need unrelated settings; the gate itself must not be what refuses
                assert "INDEX_RECORDING_INGESTION_ENABLED" not in str(exc)

    def test_closed_gate_still_refuses_an_index_only_conversion_exactly_as_before(self):
        prep, ws, sid = _prepare(b"1,1.0\n2,2.0\n3,3.0\n")
        with pytest.raises(ConversionRequiresIntervalError):
            _convert(prep, ws, sid, enabled=False)
        assert ws.list_for_workspace(WS) == []

    def test_closed_gate_does_not_offer_or_accept_row_order(self):
        assert "row_order" not in list_time_axis_interpreters()
        assert "row_order" in list_time_axis_interpreters(index_recordings_enabled=True)
        prep, ws = PreparationSessionRegistry(), WorkspaceRegistry()
        sid = _add_csv(prep, b"1.0\n2.0\n")
        with pytest.raises(UnknownTimeAxisInterpreterError):
            set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(), interpreter_id="row_order", registry=prep)

    def test_row_order_takes_no_column_and_other_interpreters_still_require_one(self):
        prep = PreparationSessionRegistry()
        sid = _add_csv(prep, b"1,1.0\n2,2.0\n")
        _mark_time_axis(prep, sid, 0)
        with pytest.raises(Exception, match="must be empty"):
            set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(0,), interpreter_id="row_order", registry=prep,
                                        index_recordings_enabled=True)
        with pytest.raises(Exception, match="must not be empty"):
            set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(), interpreter_id="sample_index", registry=prep,
                                        index_recordings_enabled=True)


# ------------------------------------------------------------------------- a file's own index column (OD1 1-3, 5, 8)


class TestOwnIndexColumn:
    def test_start_value_gaps_and_repeats_are_preserved_exactly_and_in_file_order(self):
        prep, ws, sid = _prepare(b"5000,1.0\n5001,2.0\n5003,3.0\n5003,4.0\n5010,5.0\n")
        metadata, active = _convert(prep, ws, sid)
        frame = active.record.waveform_data
        assert list(frame["time"]) == [5000.0, 5001.0, 5003.0, 5003.0, 5010.0]
        assert list(frame[frame.columns[1]]) == [1.0, 2.0, 3.0, 4.0, 5.0]  # no sorting, no interpolation, no fill
        provenance = metadata.preparation_provenance
        assert (provenance["coordinate_source"], provenance["repeated_coordinates"], provenance["coordinate_first_value"]) == ("file_index_column", 1, 5000.0)
        assert provenance["time_interval_seconds"] is None and provenance["time_provenance"] == "index_only"

    def test_the_record_is_an_honest_sample_index_recording(self):
        prep, ws, sid = _prepare(b"0,1.0\n1,2.0\n2,3.0\n")
        metadata, active = _convert(prep, ws, sid)
        assert active.record.validate() == []
        assert metadata.coordinate_basis == tcap.COORDINATE_BASIS_SAMPLE_INDEX and metadata.timing_reference == tcap.TIMING_REFERENCE_SAMPLE_INDEX
        assert (metadata.duration_seconds, metadata.elapsed_start_seconds, metadata.elapsed_end_seconds) == (None, None, None)
        assert metadata.sampling_rates == () and metadata.samples_per_rate == ()
        assert (metadata.start_time, metadata.trigger_time, metadata.time_of_day_reference_seconds) == (None, None, None)
        assert active.record.sampling_info.rate_known is False and metadata.sample_count == 3

    def test_negative_and_zero_based_indices_are_kept(self):
        prep, ws, sid = _prepare(b"-2,1.0\n-1,2.0\n0,3.0\n1,4.0\n")
        _, active = _convert(prep, ws, sid)
        assert list(active.record.waveform_data["time"]) == [-2.0, -1.0, 0.0, 1.0]

    def test_a_backward_index_blocks_the_column_but_never_the_import_and_row_order_is_the_explicit_alternative(self):
        content = b"1,10.0\n2,20.0\n0,30.0\n4,40.0\n"
        prep, ws, sid = _prepare(content)
        with pytest.raises(ConversionNotReadyError):
            _convert(prep, ws, sid)
        assert prep.get(WS, sid) is not None  # the preparation session is untouched; nothing was silently replaced
        # The engineer chooses Row order explicitly; the original index column is kept as ordinary data (assigned a Waveform role).
        prep2, ws2 = PreparationSessionRegistry(), WorkspaceRegistry()
        sid2 = _add_csv(prep2, content)
        _mark_waveform(prep2, sid2, 0, 1)
        set_time_axis_configuration(workspace_id=WS, source_id=sid2, column_indices=(), interpreter_id="row_order", registry=prep2,
                                    index_recordings_enabled=True)
        metadata, active = _convert(prep2, ws2, sid2)
        frame = active.record.waveform_data
        assert list(frame["time"]) == [1.0, 2.0, 3.0, 4.0]
        assert [list(frame[c]) for c in frame.columns[1:]] == [[1.0, 2.0, 0.0, 4.0], [10.0, 20.0, 30.0, 40.0]]  # file order and values untouched

    def test_a_non_numeric_index_blocks_the_column_and_row_order_still_imports_the_file(self):
        prep, ws, sid = _prepare(b"a,10.0\nb,20.0\nc,30.0\n")
        with pytest.raises(ConversionNotReadyError):
            _convert(prep, ws, sid)
        prep2, ws2 = PreparationSessionRegistry(), WorkspaceRegistry()
        sid2 = _add_csv(prep2, b"a,10.0\nb,20.0\nc,30.0\n")
        _mark_waveform(prep2, sid2, 1)
        set_time_axis_configuration(workspace_id=WS, source_id=sid2, column_indices=(), interpreter_id="row_order", registry=prep2,
                                    index_recordings_enabled=True)
        _, active = _convert(prep2, ws2, sid2)
        assert list(active.record.waveform_data["time"]) == [1.0, 2.0, 3.0]

    def test_the_conversion_defends_against_a_backward_or_huge_index_even_if_readiness_were_bypassed(self):
        from app.services.preparation_conversion_service import _index_coordinates
        from app.domain.time_axis import TimeAxisSampleRow

        rows = lambda *v: [TimeAxisSampleRow(row_number=i + 1, values=(x,)) for i, x in enumerate(v)]
        with pytest.raises(ConversionValidationError, match="backward"):
            _index_coordinates(rows("1", "3", "2"), row_order=False)
        with pytest.raises(ConversionValidationError, match="finite"):
            _index_coordinates(rows("1", "nan"), row_order=False)
        with pytest.raises(ConversionValidationError, match="too large"):
            _index_coordinates(rows("1", str(2 ** 60)), row_order=False)

    def test_excel_files_take_the_same_path(self):
        prep, ws = PreparationSessionRegistry(), WorkspaceRegistry()
        sid = _add_excel(prep, _build_xlsx({"S": [[100, 1.5], [101, 2.5], [104, 3.5]]}))
        _mark_time_axis(prep, sid, 0)
        _mark_waveform(prep, sid, 1)
        set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(0,), interpreter_id="sample_index", registry=prep)
        _, active = _convert(prep, ws, sid)
        assert list(active.record.waveform_data["time"]) == [100.0, 101.0, 104.0]


# ------------------------------------------------------------------------------------------------ row order (OD1 2, 4, 7)


class TestRowOrder:
    def test_a_file_with_no_coordinate_column_is_numbered_from_one(self):
        prep, ws, sid = _prepare(b"0.5,9.0\n0.25,8.0\n0.75,7.0\n", time_columns=(), waveform_columns=(0, 1), interpreter="row_order")
        metadata, active = _convert(prep, ws, sid)
        frame = active.record.waveform_data
        assert list(frame["time"]) == [1.0, 2.0, 3.0]
        assert [list(frame[c]) for c in frame.columns[1:]] == [[0.5, 0.25, 0.75], [9.0, 8.0, 7.0]]  # not sorted, nothing dropped
        assert metadata.preparation_provenance["coordinate_source"] == "row_order" and metadata.preparation_provenance["coordinate_base"] == 1
        assert metadata.coordinate_basis == tcap.COORDINATE_BASIS_SAMPLE_INDEX and active.record.validate() == []

    def test_row_order_numbers_the_active_rows_only(self):
        from app.services.working_overlay_service import set_row_excluded

        prep, ws = PreparationSessionRegistry(), WorkspaceRegistry()
        sid = _add_csv(prep, b"1.0\n2.0\n3.0\n4.0\n")
        _mark_waveform(prep, sid, 0)
        set_row_excluded(workspace_id=WS, source_id=sid, row_number=2, excluded=True, registry=prep)
        set_time_axis_configuration(workspace_id=WS, source_id=sid, column_indices=(), interpreter_id="row_order", registry=prep,
                                    index_recordings_enabled=True)
        _, active = _convert(prep, ws, sid)
        assert list(active.record.waveform_data["time"]) == [1.0, 2.0, 3.0]
        assert list(active.record.waveform_data.iloc[:, 1]) == [1.0, 3.0, 4.0]

    def test_readiness_reports_the_missing_physical_time_scale_and_stays_ready(self):
        from app.services.preparation_issue_service import build_issue_summary

        prep, ws, sid = _prepare(b"1.0\n2.0\n", time_columns=(), waveform_columns=(0,), interpreter="row_order")
        summary = build_issue_summary(workspace_id=WS, source_id=sid, registry=prep)
        assert summary.is_ready is True
        assert [i.code for i in summary.issues if i.severity == "warning"] == ["sample_index_fallback"]


# ----------------------------------------------------- known-rate equivalence and cleaned export (existing behaviour)


class TestExistingBehaviourIsPreserved:
    def test_the_same_file_with_a_known_interval_still_equals_index_minus_first_times_interval(self):
        content = b"5000,1.0\n5001,2.0\n5003,3.0\n5004,4.0\n"
        prep, ws, sid = _prepare(content, interval=0.02)
        metadata, active = _convert(prep, ws, sid)
        seconds = active.record.waveform_data["time"].to_numpy()
        np.testing.assert_allclose(seconds, (np.array([5000.0, 5001.0, 5003.0, 5004.0]) - 5000.0) * 0.02, rtol=0, atol=1e-15)
        assert metadata.coordinate_basis == tcap.COORDINATE_BASIS_SECONDS and metadata.timing_reference == "relative_elapsed"
        assert metadata.sampling_rates and metadata.duration_seconds == pytest.approx(0.08)

    def test_known_interval_conversion_is_identical_with_the_gate_open_or_closed(self):
        content = b"5000,1.0\n5001,2.0\n5003,3.0\n"
        results = []
        for enabled in (False, True):
            prep, ws, sid = _prepare(content, interval=0.02)
            metadata, active = _convert(prep, ws, sid, enabled=enabled)
            results.append((list(active.record.waveform_data["time"]), metadata.sampling_rates, metadata.timing_reference))
        assert results[0] == results[1]

    def test_cleaned_export_of_an_index_only_file_stays_refused(self):
        from app.services.errors import ExportRequiresIntervalError
        from app.services.preparation_export_service import export_preparation_source

        prep, ws, sid = _prepare(b"1,1.0\n2,2.0\n")
        with pytest.raises(ExportRequiresIntervalError):
            export_preparation_source(workspace_id=WS, source_id=sid, registry=prep)


# ------------------------------------------------ an actually imported recording through the whole application (API)


def _client(tmp_path, *, enabled: bool):
    settings = Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",),
                        database_url=None, max_event_upload_size_mb=100, git_sha="local", version="local", index_recording_ingestion_enabled=enabled)
    return TestClient(create_app(settings))


def _upload_and_configure(client, content: bytes, *, row_order=False):
    base = f"/api/v1/workspaces/{WS}/preparation-sources"
    sid = client.post(base, files={"csv_file": ("index.csv", io.BytesIO(content), "text/csv")}).json()["source_id"]
    if row_order:
        client.put(f"{base}/{sid}/working/columns/0/role", json={"role": "waveform"})
        client.put(f"{base}/{sid}/working/columns/1/role", json={"role": "waveform"})
        body = {"column_indices": [], "interpreter_id": "row_order"}
    else:
        client.put(f"{base}/{sid}/working/columns/0/role", json={"role": "time_axis"})
        client.put(f"{base}/{sid}/working/columns/1/role", json={"role": "waveform"})
        body = {"column_indices": [0], "interpreter_id": "sample_index"}
    client.put(f"{base}/{sid}/working/columns/1/engineering-quantity", json={"engineering_quantity": "Current"})
    return base, sid, client.put(f"{base}/{sid}/working/time-axis", json=body)


@pytest.fixture
def open_client(tmp_path):
    with _client(tmp_path, enabled=True) as c:
        yield c


class TestImportedRecordingThroughTheApplication:
    CONTENT = b"5000,1.0\n5001,2.0\n5003,3.0\n5003,4.0\n5010,5.0\n5011,6.0\n"

    def test_the_gate_closed_application_refuses_conversion_and_row_order(self, tmp_path):
        with _client(tmp_path, enabled=False) as client:
            base, sid, _ = _upload_and_configure(client, self.CONTENT)
            refused = client.post(f"{base}/{sid}/convert")
            assert refused.status_code == 409 and refused.json()["detail"]["code"] == "conversion_requires_interval"
            ids = [i["interpreter_id"] for i in client.get(f"{base}/{sid}/time-axis/interpreters").json()]
            assert "row_order" not in ids
            _, _, response = _upload_and_configure(client, b"1.0,2.0\n3.0,4.0\n", row_order=True)
            assert response.status_code >= 400

    def test_an_imported_recording_is_labelled_honestly_everywhere(self, open_client):
        client = open_client
        base, sid, response = _upload_and_configure(client, self.CONTENT)
        assert response.status_code == 200
        assert "row_order" in [i["interpreter_id"] for i in client.get(f"{base}/{sid}/time-axis/interpreters").json()]
        converted = client.post(f"{base}/{sid}/convert")
        assert converted.status_code == 200, converted.text
        summary = converted.json()
        source_id = summary["source_id"]
        assert (summary["duration_seconds"], summary["elapsed_start_seconds"], summary["elapsed_end_seconds"], summary["sampling_rates"]) == (None, None, None, [])
        channels = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()
        assert channels["timebase"]["coordinate_basis"] == "sample_index" and channels["timebase"]["timing_reference"] == "sample_index"
        groups = {g["group_id"]: g for g in client.get(f"/api/v1/workspaces/{WS}/synchronization/time-groups").json()}
        assert groups[source_id]["time_reference_type"] == TIME_REFERENCE_INDEX_ONLY and groups[source_id]["source_ids"] == [source_id]
        records = {r["record_id"]: r for r in client.get(f"/api/v1/workspaces/{WS}/event-reconstruction/records").json()}
        assert records[source_id]["eligible"] is False and records[source_id]["duration_s"] is None

    def test_the_native_samples_are_served_in_native_units_and_duplicates_resolve_deterministically(self, open_client):
        client = open_client
        base, sid, _ = _upload_and_configure(client, self.CONTENT)
        source_id = client.post(f"{base}/{sid}/convert").json()["source_id"]
        channel = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()["analog_channels"][0]["name"]
        wave = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/waveform", params={"channel_name": channel}).json()
        assert wave["time"] == [5000.0, 5001.0, 5003.0, 5003.0, 5010.0, 5011.0] and wave["values"] == [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]
        def at(coordinate):
            body = client.post(f"/api/v1/workspaces/{WS}/sources/{source_id}/cursor-values",
                               json={"cursor_a_time": coordinate, "analog_channel_names": [channel], "digital_channel_names": []}).json()
            return body["cursor_a"]["sample_time"], body["channels"][0]["a_value"]
        # Repeated coordinates (two samples at 5003): the lookup is deterministic and always returns a REAL sample. An exact request resolves to the
        # FIRST of the repeats; a request inside the following gap resolves to the nearest real sample, which is the LAST of the repeats (the existing
        # nearest-sample rule, unchanged by D3-S2; recorded as a limitation, not altered).
        assert at(5003.0) == (5003.0, 3.0)
        assert [at(5003.0) for _ in range(3)] == [(5003.0, 3.0)] * 3
        assert at(5004.0) == (5003.0, 4.0) and at(5004.0) == at(5004.0)
        assert at(4000.0) == (None, None)       # outside coverage: unavailable, never extrapolated

    def test_every_physical_time_consumer_refuses_the_imported_recording_with_the_typed_code(self, open_client):
        client = open_client
        base, sid, _ = _upload_and_configure(client, self.CONTENT)
        source_id = client.post(f"{base}/{sid}/convert").json()["source_id"]
        channel = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()["analog_channels"][0]["name"]
        api = f"/api/v1/workspaces/{WS}"
        ref = {"kind": "source", "source_id": source_id, "channel_name": channel}
        refused = {
            "rms-eligibility": client.post(f"{api}/calculated-channels/rms-eligibility", json={"input": ref, "nominal_frequency_hz": 50.0}),
            "rms": client.post(f"{api}/calculated-channels", json={"name": "r", "operation": "rms", "inputs": [ref], "parameters": {"nominal_frequency_hz": 50.0}}),
            "rocof": client.post(f"{api}/calculated-channels", json={"name": "f", "operation": "rocof", "inputs": [ref], "parameters": {}}),
            "detect-event": client.post(f"{api}/synchronization/detect-event", json={"source_id": source_id, "channel_name": channel}),
            "alignment": client.put(f"{api}/synchronization/sources/{source_id}", json={"alignment_offset_s": 1.0}),
            "t0": client.put(f"{api}/synchronization/t0", json={"source_id": source_id, "t0_workspace_time": 1.0}),
        }
        for name, response in refused.items():
            assert response.status_code == 400 and response.json()["detail"]["code"] == "no_physical_time_scale", (name, response.status_code, response.text[:200])
        table = client.post(f"{api}/sources/{source_id}/table-window", json={"offset": 0, "limit": 5, "signals": [{"kind": "analog", "name": channel}]})
        assert table.status_code == 400 and table.json()["detail"]["code"] == "index_axis_not_supported_yet"
        display = client.post(f"{api}/rms-display/eligibility", json={"channels": [ref]}).json()["results"][0]
        assert display["eligible"] is False and display["reason_code"] == "no_physical_time_scale"

    def test_imported_quantities_remain_viewable_and_sample_wise_arithmetic_works(self, open_client):
        client = open_client
        base, sid, _ = _upload_and_configure(client, self.CONTENT)
        source_id = client.post(f"{base}/{sid}/convert").json()["source_id"]
        api = f"/api/v1/workspaces/{WS}"
        channel = client.get(f"{api}/sources/{source_id}/channels").json()["analog_channels"][0]["name"]
        wave = client.get(f"{api}/sources/{source_id}/waveform", params={"channel_name": channel, "value_representation": "rms"}).json()
        assert wave["values"] == [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]                                  # shown as recorded, not blocked and not computed
        assert wave["display_representation"]["applied"] == "native" and wave["display_representation"]["reason_code"] == "no_physical_time_scale"
        created = client.post(f"{api}/calculated-channels", json={"name": "x2", "operation": "multiply_constant", "parameters": {"constant": 2.0},
                                                                   "inputs": [{"kind": "source", "source_id": source_id, "channel_name": channel}]})
        assert created.status_code in (200, 201), created.text

    def test_row_order_through_the_application(self, open_client):
        client = open_client
        base, sid, response = _upload_and_configure(client, b"0.5,9.0\n0.25,8.0\n", row_order=True)
        assert response.status_code == 200 and response.json()["status"] == "index_fallback"
        converted = client.post(f"{base}/{sid}/convert")
        assert converted.status_code == 200, converted.text
        source_id = converted.json()["source_id"]
        names = [c["name"] for c in client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/channels").json()["analog_channels"]]
        wave = client.get(f"/api/v1/workspaces/{WS}/sources/{source_id}/waveform", params={"channel_name": names[0]}).json()
        assert wave["time"] == [1.0, 2.0] and wave["values"] == [0.5, 0.25]
