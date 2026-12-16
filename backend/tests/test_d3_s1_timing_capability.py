"""D3-S1 (ER-D3 / D3-OD2): the shared timing-capability foundation.

Sections: the resolver (one verdict engine), the recording model (an honest sample-index representation, never a fabricated rate or
second), the shared accessor, every consumer that reads a coordinate as seconds, the Time Group / ER / Table bucket, an API-wide sweep with an
injected sample-index recording (nothing may answer 5xx), and the reader inventory after the gates. Default-basis (seconds) parity is the job of
test_d3_s0_timing_baseline.py, which must keep passing unchanged.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.domain import timing_capability as tcap
from app.domain.calculated_channel import OP_ABSOLUTE_VALUE, OP_ADDITION, OP_RMS, OP_ROCOF, ChannelRef
from app.domain.event_reconstruction import reconstruction_eligibility
from app.domain.time_grouping import TIME_REFERENCE_INDEX_ONLY, derive_time_groups, time_reference_type_for_source
from app.main import create_app
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import check_rms_eligibility, create_calculated_channel
from app.services.errors import TimingCapabilityRefusedError
from app.services.timing_access import require_operation, seconds_axis
from app.services.workspace_registry import WorkspaceRegistry
from tests.d3_timing_support import WS, index_source, seconds_source, sine
from tests.nf3c_access_support import access_for

APP = Path(__file__).resolve().parents[1] / "app"
INDEX = np.arange(2000, dtype=float)  # a unit-step index: the case that reads as a fictitious 1 Hz recording if it ever leaks into seconds maths


def _ref(source_id: str, channel: str = "IA") -> ChannelRef:
    return ChannelRef(kind="source", source_id=source_id, channel_name=channel)


# ---------------------------------------------------------------------------------------------------- the resolver

_PHYSICAL = [tcap.OP_TIME_DELTA, tcap.OP_RMS, tcap.OP_FREQUENCY_ROCOF, tcap.OP_PHASOR, tcap.OP_OVERCURRENT, tcap.OP_IMPEDANCE_DISTANCE,
             tcap.OP_OSCILLATION, tcap.OP_EVENT_DETECTION, tcap.OP_COMPLIANCE, tcap.OP_ALIGNMENT_OFFSET]
_PRIMITIVES = [tcap.OP_NATIVE_SAMPLE_ACCESS, tcap.OP_COORDINATE_DELTA, tcap.OP_SAME_RECORDING_ARITHMETIC]


class TestResolver:
    def test_every_operation_is_normal_for_a_seconds_recording(self):
        facts = tcap.TimingFacts(tcap.COORDINATE_BASIS_SECONDS)
        for operation in tcap.ALL_OPERATIONS:
            verdict = tcap.evaluate_operation(facts, operation)
            assert (verdict.disposition, verdict.reason_code, verdict.message, verdict.allowed) == (tcap.DISPOSITION_NORMAL, None, None, True)

    @pytest.mark.parametrize("operation", _PHYSICAL)
    def test_a_physical_time_operation_is_refused_for_a_sample_index_recording(self, operation):
        verdict = tcap.evaluate_operation(tcap.TimingFacts(tcap.COORDINATE_BASIS_SAMPLE_INDEX), operation)
        assert verdict.disposition == tcap.DISPOSITION_REFUSED and not verdict.allowed
        assert verdict.reason_code == tcap.REASON_NO_PHYSICAL_TIME_SCALE
        assert "needs a time scale" in verdict.message       # plain wording since D3-S3 (DEC-226)

    @pytest.mark.parametrize("operation", _PRIMITIVES)
    def test_a_basis_free_primitive_stays_normal_for_a_sample_index_recording(self, operation):
        assert tcap.evaluate_operation(tcap.TimingFacts(tcap.COORDINATE_BASIS_SAMPLE_INDEX), operation).disposition == tcap.DISPOSITION_NORMAL

    def test_table_is_an_interim_refusal_with_its_own_reason(self):
        verdict = tcap.evaluate_operation(tcap.TimingFacts(tcap.COORDINATE_BASIS_SAMPLE_INDEX), tcap.OP_TABLE_TIME_AXIS)
        assert (verdict.disposition, verdict.reason_code) == (tcap.DISPOSITION_REFUSED, tcap.REASON_INDEX_AXIS_NOT_SUPPORTED_YET)

    def test_an_unknown_basis_fails_closed_but_primitives_still_work(self):
        facts = tcap.TimingFacts("furlongs")
        assert tcap.evaluate_operation(facts, tcap.OP_RMS).reason_code == tcap.REASON_UNKNOWN_COORDINATE_BASIS
        assert tcap.evaluate_operation(facts, tcap.OP_TABLE_TIME_AXIS).reason_code == tcap.REASON_UNKNOWN_COORDINATE_BASIS
        assert tcap.evaluate_operation(facts, tcap.OP_NATIVE_SAMPLE_ACCESS).allowed

    def test_an_unknown_operation_is_a_programming_error(self):
        with pytest.raises(KeyError):
            tcap.evaluate_operation(tcap.TimingFacts(), "teleport")

    def test_no_qualified_disposition_is_decided_by_this_dimension(self):
        for basis in tcap.ALL_COORDINATE_BASES:
            assert all(v.disposition != tcap.DISPOSITION_QUALIFIED for v in tcap.timing_capabilities(tcap.TimingFacts(basis)).values())

    def test_the_capability_summary_covers_every_operation(self):
        assert set(tcap.timing_capabilities(tcap.TimingFacts())) == set(tcap.ALL_OPERATIONS)

    def test_a_verdict_is_a_cheap_lookup(self):
        import timeit

        facts = tcap.TimingFacts(tcap.COORDINATE_BASIS_SAMPLE_INDEX)
        per_call = timeit.timeit(lambda: tcap.evaluate_operation(facts, tcap.OP_RMS), number=20000) / 20000
        assert per_call < 5e-5


# ------------------------------------------------------------------------------------------------ the recording model


class TestRecordingModel:
    def test_a_sample_index_record_is_valid_and_carries_no_fabricated_timing(self):
        active = index_source("idx", INDEX, {"IA": sine(INDEX / 40.0)})
        record = active.record
        assert record.validate() == []
        assert record.sampling_info.sampling_rates == [] and record.sampling_info.rate_known is False
        assert (record.duration_seconds(), record.elapsed_start_seconds(), record.elapsed_end_seconds()) == (None, None, None)
        metadata = active.metadata
        assert (metadata.duration_seconds, metadata.elapsed_start_seconds, metadata.elapsed_end_seconds) == (None, None, None)
        assert metadata.sampling_rates == () and metadata.start_time is None and metadata.trigger_time is None
        assert metadata.coordinate_basis == tcap.COORDINATE_BASIS_SAMPLE_INDEX

    def test_the_index_coordinates_are_kept_exactly_as_recorded(self):
        coordinates = np.array([5000.0, 5001.0, 5002.0, 5004.0])
        active = index_source("idx", coordinates, {"IA": np.zeros(4)})
        np.testing.assert_array_equal(active.record.waveform_data["time"].to_numpy(), coordinates)

    @pytest.mark.parametrize("mutate,expected", [
        (lambda r: setattr(r.sampling_info, "rate_known", True), "no known sampling rate"),
        (lambda r: setattr(r.sampling_info, "sampling_rates", [1.0]), "no known sampling rate"),
        (lambda r: setattr(r.timing_info, "timing_reference", "relative_elapsed"), "timing_reference 'sample_index'"),
        (lambda r: setattr(r.timing_info, "start_time", __import__("datetime").datetime(2026, 1, 1)), "no absolute or time-of-day anchor"),
        (lambda r: setattr(r.timing_info, "coordinate_basis", "furlongs"), "unknown coordinate_basis"),
    ])
    def test_an_inconsistent_sample_index_record_is_rejected(self, mutate, expected):
        record = index_source("idx", INDEX, {"IA": np.zeros(2000)}).record
        mutate(record)
        assert any(expected in error for error in record.validate())

    def test_a_seconds_record_cannot_claim_an_unknown_rate_or_the_index_reference(self):
        record = seconds_source("sec", np.arange(100) / 1000.0, {"IA": np.zeros(100)}).record
        record.sampling_info.rate_known = False
        assert any("rate_known False is only valid" in e for e in record.validate())
        record.sampling_info.rate_known = True
        record.timing_info.timing_reference = tcap.TIMING_REFERENCE_SAMPLE_INDEX
        assert any("requires coordinate_basis 'sample_index'" in e for e in record.validate())

    def test_the_registry_refuses_a_basis_mismatch_between_metadata_and_record(self):
        active = index_source("idx", INDEX, {"IA": np.zeros(2000)})
        active.record.timing_info.coordinate_basis = tcap.COORDINATE_BASIS_SECONDS
        with pytest.raises(ValueError, match="coordinate_basis mismatch"):
            WorkspaceRegistry().add(active)


# ---------------------------------------------------------------------------------------------------- the accessor


class TestAccessor:
    def test_a_seconds_recording_returns_exactly_the_native_array(self):
        t = np.arange(500) / 1000.0
        active = seconds_source("sec", t, {"IA": sine(t)})
        axis = seconds_axis(active, tcap.OP_RMS)
        assert axis.dtype == t.dtype and np.array_equal(axis, t)
        assert np.shares_memory(axis, active.record.waveform_data["time"].to_numpy())  # no copy

    def test_a_sample_index_recording_is_refused_with_a_typed_error(self):
        active = index_source("idx", INDEX, {"IA": np.zeros(2000)})
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            seconds_axis(active, tcap.OP_PHASOR)
        assert raised.value.code == tcap.REASON_NO_PHYSICAL_TIME_SCALE and raised.value.operation == tcap.OP_PHASOR

    def test_require_operation_allows_primitives_and_seconds(self):
        require_operation(tcap.COORDINATE_BASIS_SAMPLE_INDEX, tcap.OP_NATIVE_SAMPLE_ACCESS)
        require_operation(tcap.COORDINATE_BASIS_SECONDS, tcap.OP_RMS)


# ---------------------------------------------------------- time groups, Event Reconstruction, Table bucket


class TestBucketAndGroups:
    def test_the_index_reference_maps_to_its_own_bucket_and_the_legacy_mapping_is_unchanged(self):
        assert time_reference_type_for_source("sample_index") == TIME_REFERENCE_INDEX_ONLY
        assert time_reference_type_for_source("relative_elapsed") == "elapsed_only"
        assert time_reference_type_for_source("gps_synchronized") == "elapsed_only"

    def test_index_recordings_are_independent_singletons_even_with_equal_coordinates(self):
        groups = derive_time_groups([("a", "sample_index", None, None, None), ("b", "sample_index", None, None, None),
                                     ("c", "relative_elapsed", None, 0.0, 1.0)])
        assert {g.group_id: (g.time_reference_type, g.source_ids) for g in groups} == {
            "a": (TIME_REFERENCE_INDEX_ONLY, ["a"]), "b": (TIME_REFERENCE_INDEX_ONLY, ["b"]), "c": ("elapsed_only", ["c"])}

    def test_er_gives_the_new_bucket_the_same_verdict_and_text_as_elapsed_only(self):
        assert reconstruction_eligibility(TIME_REFERENCE_INDEX_ONLY) == reconstruction_eligibility("elapsed_only")

    def test_er_lists_an_index_recording_as_ineligible_with_no_duration(self):
        from app.services.event_reconstruction_service import list_reconstruction_records
        from app.services.event_reconstruction_registry import EventReconstructionRegistry

        registry = WorkspaceRegistry()
        registry.add(index_source("idx", INDEX, {"IA": np.zeros(2000)}))
        t = np.arange(100) / 1000.0
        registry.add(seconds_source("sec", t, {"IA": sine(t)}))
        views = {v.record_id: v for v in list_reconstruction_records(workspace_id=WS, source_registry=registry, registry=EventReconstructionRegistry())}
        assert (views["idx"].eligible, views["idx"].reason_code, views["idx"].duration_s) == (False, "no_absolute_time_reference", None)
        assert views["sec"].eligible and views["sec"].duration_s == pytest.approx(0.099)


# ----------------------------------------------------------------------------------- calculated channels (service)


@pytest.fixture
def registries():
    sources, calcs = WorkspaceRegistry(), CalculatedChannelRegistry()
    sources.add(index_source("idx", INDEX, {"IA": 10.0 * np.sin(2 * np.pi * INDEX / 40.0), "IB": np.ones(2000)}))
    t = np.arange(5000) / 5000.0
    sources.add(seconds_source("sec", t, {"IA": sine(t)}))
    return sources, calcs


def _create(registries, operation, source_id, **parameters):
    sources, calcs = registries
    return create_calculated_channel(
        workspace_id=WS, name=f"{operation}({source_id})", operation=operation,
        inputs=[_ref(source_id)], parameters=parameters, source_registry=sources, calc_registry=calcs, frequency_access=access_for(sources),
    )


class TestCalculatedChannelGates:
    def test_rms_is_refused_on_an_index_recording(self, registries):
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            _create(registries, OP_RMS, "idx", nominal_frequency_hz=50.0)
        assert raised.value.code == "no_physical_time_scale" and raised.value.operation == tcap.OP_RMS

    def test_rocof_is_refused_on_an_index_recording(self, registries):
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            _create(registries, OP_ROCOF, "idx")
        assert raised.value.operation == tcap.OP_FREQUENCY_ROCOF

    def test_the_rms_eligibility_check_is_refused_on_an_index_recording(self, registries):
        sources, calcs = registries
        with pytest.raises(TimingCapabilityRefusedError):
            check_rms_eligibility(workspace_id=WS, input_ref=_ref("idx"), nominal_frequency_hz=50.0, source_registry=sources, calc_registry=calcs)

    def test_sample_wise_arithmetic_on_an_index_recording_still_works_and_is_exact(self, registries):
        channel = _create(registries, OP_ABSOLUTE_VALUE, "idx")
        np.testing.assert_array_equal(channel.values, np.abs(10.0 * np.sin(2 * np.pi * INDEX / 40.0)))
        np.testing.assert_array_equal(channel.time, INDEX)

    def test_rms_of_a_calculated_channel_derived_from_an_index_recording_is_refused(self, registries):
        sources, calcs = registries
        derived = _create(registries, OP_ABSOLUTE_VALUE, "idx")
        with pytest.raises(TimingCapabilityRefusedError):
            create_calculated_channel(
                workspace_id=WS, name="RMS(derived)", operation=OP_RMS,
                inputs=[ChannelRef(kind="calculated", calculated_channel_id=derived.id)], parameters={"nominal_frequency_hz": 50.0},
                source_registry=sources, calc_registry=calcs, frequency_access=access_for(sources),
            )

    def test_an_rms_on_a_seconds_recording_is_unchanged_and_correct(self, registries):
        channel = _create(registries, OP_RMS, "sec", nominal_frequency_hz=50.0)
        valid = channel.values[np.isfinite(channel.values)]
        assert valid.size > 4000 and np.max(np.abs(valid - 100.0 / np.sqrt(2.0))) < 1e-9
        assert channel.time.shape == (5000,)  # the seconds axis is untouched

    def test_two_index_recordings_with_equal_coordinates_are_never_aligned(self, registries):
        from app.domain.calculated_channel import timebases_aligned

        assert timebases_aligned("a", INDEX, None, "b", INDEX.copy(), None) is False


# ---------------------------------------------------- the other consumers (service level, injected index recording)


class TestEngineeringConsumersRefuseAnIndexAxis:
    def test_the_oscillation_spectrum_input_is_refused(self, registries):
        from app.services.oscillation_spectrum_service import _analysis_series

        sources, calcs = registries
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            _analysis_series(workspace_id=WS, input_ref=_ref("idx"), representation="native", source_registry=sources, calc_registry=calcs,
                             frequency_access=access_for(sources))
        assert raised.value.operation == tcap.OP_OSCILLATION

    def test_the_oscillation_rms_representation_is_refused(self, registries):
        from app.services.oscillation_representation_service import derive_analysis_representation

        sources, calcs = registries
        with pytest.raises(TimingCapabilityRefusedError):
            derive_analysis_representation(workspace_id=WS, input_ref=_ref("idx"), representation="rms_magnitude", source_registry=sources,
                                           frequency_access=access_for(sources), calc_registry=calcs)

    def test_the_rms_display_reports_a_typed_reason_without_loading_samples(self, registries):
        from app.domain.rms_display_eligibility import RmsDisplayReason
        from app.services.rms_display_service import evaluate_rms_display_eligibility

        sources, calcs = registries
        [result] = evaluate_rms_display_eligibility(WS, [_ref("idx")], source_registry=sources, calc_registry=calcs, frequency_access=access_for(sources))
        assert result.decision.eligible is False and result.decision.reason == RmsDisplayReason.NO_PHYSICAL_TIME_SCALE

    def test_the_rms_display_of_a_calculated_channel_on_an_index_recording_is_refused(self, registries):
        from app.domain.rms_display_eligibility import RmsDisplayReason
        from app.services.rms_display_service import evaluate_rms_display_eligibility

        sources, calcs = registries
        derived = _create(registries, OP_ABSOLUTE_VALUE, "idx")
        [result] = evaluate_rms_display_eligibility(
            WS, [ChannelRef(kind="calculated", calculated_channel_id=derived.id)], source_registry=sources, calc_registry=calcs,
            frequency_access=access_for(sources))
        assert result.decision.reason == RmsDisplayReason.NO_PHYSICAL_TIME_SCALE

    def test_a_channel_declared_rms_keeps_its_own_reason_without_a_time_scale(self):
        """Not a blanket refusal: a channel already declared RMS or magnitude needs no time scale to be shown as recorded."""
        from app.domain.channel_classification import CURRENT, WAVEFORM_FORM_MAGNITUDE, WAVEFORM_FORM_RMS
        from app.domain.rms_display_eligibility import (
            CalibrationOutcome, FrequencyFacts, RmsDisplayFacts, RmsDisplayReason, decide_rms_display_eligibility,
        )
        from app.domain.nominal_frequency import ORIGIN_RECORDING_METADATA

        def decide(form, physical):
            facts = RmsDisplayFacts(engineering_type=CURRENT, engineering_quantity_is_angle=False, declared_waveform_form=form,
                                    calibration=CalibrationOutcome.OK, frequency=FrequencyFacts(hz=50.0, origin=ORIGIN_RECORDING_METADATA, revision=0),
                                    physical_time_scale=physical)
            return decide_rms_display_eligibility(facts, lambda: (_ for _ in ()).throw(AssertionError("samples must not be read")))
        assert decide(WAVEFORM_FORM_RMS, False).reason == RmsDisplayReason.ALREADY_RMS
        assert decide(WAVEFORM_FORM_MAGNITUDE, False).reason == RmsDisplayReason.ALREADY_MAGNITUDE
        assert decide("unknown", False).reason == RmsDisplayReason.NO_PHYSICAL_TIME_SCALE

    def test_the_rms_display_of_a_seconds_recording_is_not_refused_by_the_gate(self, registries):
        from app.domain.rms_display_eligibility import RmsDisplayReason
        from app.services.rms_display_service import evaluate_rms_display_eligibility

        sources, calcs = registries
        [result] = evaluate_rms_display_eligibility(WS, [_ref("sec")], source_registry=sources, calc_registry=calcs, frequency_access=access_for(sources))
        assert result.decision.reason != RmsDisplayReason.NO_PHYSICAL_TIME_SCALE

    def test_event_detection_is_refused(self, registries):
        from app.services.synchronization_registry import SynchronizationRegistry
        from app.services.synchronization_service import detect_event_candidate

        sources, _ = registries
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            detect_event_candidate(workspace_id=WS, source_id="idx", channel_name="IA", sensitivity="normal", search_start_time=None,
                                   search_end_time=None, source_registry=sources, synchronization_registry=SynchronizationRegistry(),
                                   frequency_access=access_for(sources))
        assert raised.value.operation == tcap.OP_EVENT_DETECTION

    def test_a_manual_offset_and_t0_in_seconds_are_refused_but_zero_is_a_no_op(self, registries):
        from app.services.synchronization_registry import SynchronizationRegistry
        from app.services.synchronization_service import set_source_alignment_offset, set_t0

        sources, _ = registries
        sync = SynchronizationRegistry()
        with pytest.raises(TimingCapabilityRefusedError):
            set_source_alignment_offset(workspace_id=WS, source_id="idx", alignment_offset_s=0.5, registry=sync, source_registry=sources)
        with pytest.raises(TimingCapabilityRefusedError):
            set_t0(workspace_id=WS, source_id="idx", t0_workspace_time=1.0, registry=sync, source_registry=sources)
        set_source_alignment_offset(workspace_id=WS, source_id="idx", alignment_offset_s=0.0, registry=sync, source_registry=sources)

    def test_the_table_time_axis_is_refused_and_a_seconds_table_is_unchanged(self, registries):
        from app.services.table_data_service import build_time_info

        sources, _ = registries
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            build_time_info(sources.get(WS, "idx"))
        assert raised.value.code == tcap.REASON_INDEX_AXIS_NOT_SUPPORTED_YET
        assert build_time_info(sources.get(WS, "sec")).kind == "absolute"

    def test_the_phasor_input_is_refused(self, registries):
        from app.services.phasor_analysis_service import _fetch_role_candidate

        sources, calcs = registries
        kwargs = dict(workspace_id=WS, source_registry=sources, calculated_channel_registry=calcs, frequency_access=access_for(sources))
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            _fetch_role_candidate("Ia", _ref("idx"), **kwargs)
        assert raised.value.operation == tcap.OP_PHASOR
        assert _fetch_role_candidate("Ia", _ref("sec"), **kwargs) is not None  # seconds: unchanged

    def test_the_overcurrent_input_is_refused(self, registries):
        from app.services.overcurrent_analysis_service import _fetch_current_candidate

        sources, calcs = registries
        kwargs = dict(workspace_id=WS, source_registry=sources, calculated_channel_registry=calcs, frequency_access=access_for(sources))
        with pytest.raises(TimingCapabilityRefusedError) as raised:
            _fetch_current_candidate(_ref("idx"), **kwargs)
        assert raised.value.operation == tcap.OP_OVERCURRENT
        assert _fetch_current_candidate(_ref("sec"), **kwargs) is not None

    def test_the_compliance_input_classification_is_refused(self, registries):
        from app.services.compliance_measurement_service import _classify_input_type

        sources, _ = registries
        for source_id in ("idx",):
            with pytest.raises(TimingCapabilityRefusedError) as raised:
                _classify_input_type(_ref(source_id), workspace_id=WS, source_registry=sources, frequency_access=access_for(sources))
            assert raised.value.operation == tcap.OP_COMPLIANCE
        assert _classify_input_type(_ref("sec"), workspace_id=WS, source_registry=sources, frequency_access=access_for(sources)) is not None

    def test_phasor_overcurrent_and_compliance_readers_use_the_accessor(self):
        """These three read the native axis inside large resolution functions; their gate is the shared accessor, checked structurally here and
        behaviourally by the API sweep below."""
        for relative in ("phasor_analysis_service", "overcurrent_analysis_service", "compliance_series", "compliance_measurement_service",
                         "compliance_alignment_service"):
            source = (APP / "services" / f"{relative}.py").read_text(encoding="utf-8")
            assert "seconds_axis(" in source and 'waveform_data["time"]' not in source, relative


# ------------------------------------------------------------------------------------------------ API-wide sweep


@pytest.fixture
def client(tmp_path):
    settings = Settings(environment="development", storage_type="local", storage_path=str(tmp_path), cors_origins=("http://localhost:8101",),
                        database_url=None, max_event_upload_size_mb=100, git_sha="local", version="local")
    with TestClient(create_app(settings)) as test_client:
        t = np.arange(5000) / 5000.0
        test_client.app.state.workspace_registry.add(seconds_source("sec", t, {"IA": sine(t)}))
        test_client.app.state.workspace_registry.add(index_source("idx", INDEX, {"IA": 10.0 * np.sin(2 * np.pi * INDEX / 40.0)}))
        yield test_client


def _fill(path: str) -> str | None:
    path = path.replace("{workspace_id}", WS).replace("{source_id}", "idx")
    return None if "{" in path else path


class TestApiSweep:
    def test_no_route_answers_5xx_for_a_workspace_holding_an_index_recording(self, client):
        paths = client.get("/openapi.json").json()["paths"]
        called, failures = 0, []
        for template, operations in paths.items():
            url = _fill(template)
            if url is None:
                continue
            for method in operations:
                if method in ("delete",):
                    continue
                response = client.request(method.upper(), url, json={} if method in ("post", "put", "patch") else None)
                called += 1
                if response.status_code >= 500:
                    failures.append((method, template, response.status_code, response.text[:200]))
        assert called > 40
        assert failures == []

    def test_the_source_lists_report_the_basis_and_no_seconds_for_the_index_recording(self, client):
        base = f"/api/v1/workspaces/{WS}"
        listed = {s["source_id"]: s for s in client.get(f"{base}/sources").json()}
        assert listed["sec"]["duration_seconds"] == pytest.approx(0.9998)
        index = listed["idx"]
        assert "coordinate_basis" not in index  # the summary's key set is frozen by the COMTRADE baseline; the basis is on the timebase
        assert (index["duration_seconds"], index["elapsed_start_seconds"], index["elapsed_end_seconds"], index["sampling_rates"]) == (None, None, None, [])
        channels = client.get(f"{base}/sources/idx/channels").json()
        assert channels["timebase"]["coordinate_basis"] == "sample_index" and channels["timebase"]["duration_seconds"] is None
        assert client.get(f"{base}/sources/sec/channels").json()["timebase"]["coordinate_basis"] == "seconds"

    def test_time_groups_label_the_index_recording_and_keep_it_alone(self, client):
        groups = client.get(f"/api/v1/workspaces/{WS}/synchronization/time-groups").json()
        by_id = {g["group_id"]: g for g in groups}
        assert by_id["idx"]["time_reference_type"] == "index_only" and by_id["idx"]["source_ids"] == ["idx"]

    def test_the_unit_agnostic_primitives_still_serve_the_index_recording(self, client):
        base = f"/api/v1/workspaces/{WS}/sources/idx"
        response = client.get(f"{base}/waveform", params={"channel_name": "IA", "start_time": 0, "end_time": 1999, "point_budget": 500})
        assert response.status_code == 200, response.text
        cursor = client.post(f"{base}/cursor-values", json={"cursor_a_time": 100.0, "analog_channel_names": ["IA"], "digital_channel_names": []})
        assert cursor.status_code == 200, cursor.text
        [value] = cursor.json()["channels"]
        assert value["a_value"] == pytest.approx(float(10.0 * np.sin(2 * np.pi * 100.0 / 40.0)))  # nearest native sample at index 100

    def test_rms_eligibility_and_calculated_channel_creation_answer_with_the_typed_code(self, client):
        base = f"/api/v1/workspaces/{WS}/calculated-channels"
        eligibility = client.post(f"{base}/rms-eligibility", json={"input": {"kind": "source", "source_id": "idx", "channel_name": "IA"}, "nominal_frequency_hz": 50.0})
        assert eligibility.status_code == 400 and eligibility.json()["detail"]["code"] == "no_physical_time_scale"
        for operation, parameters in (("rms", {"nominal_frequency_hz": 50.0}), ("rocof", {})):
            created = client.post(base, json={"name": f"{operation}-idx", "operation": operation, "parameters": parameters,
                                              "inputs": [{"kind": "source", "source_id": "idx", "channel_name": "IA"}]})
            assert created.status_code == 400 and created.json()["detail"]["code"] == "no_physical_time_scale", created.text
        ok = client.post(base, json={"name": "abs-idx", "operation": "absolute_value", "parameters": {},
                                     "inputs": [{"kind": "source", "source_id": "idx", "channel_name": "IA"}]})
        assert ok.status_code in (200, 201), ok.text

    def test_event_detection_alignment_and_the_oscillation_endpoints_answer_with_the_typed_code(self, client):
        base = f"/api/v1/workspaces/{WS}"
        detect = client.post(f"{base}/synchronization/detect-event", json={"source_id": "idx", "channel_name": "IA"})
        assert detect.status_code == 400 and detect.json()["detail"]["code"] == "no_physical_time_scale", detect.text
        offset = client.put(f"{base}/synchronization/sources/idx", json={"alignment_offset_s": 0.25})
        assert offset.status_code == 400 and offset.json()["detail"]["code"] == "no_physical_time_scale", offset.text
        spectrum = client.post(f"{base}/oscillation-analysis/spectrum", json={
            "input": {"kind": "source", "source_id": "idx", "channel_name": "IA"}, "representation": "native", "signal_revision": "r1",
            "window_start_s": 0.0, "window_end_s": 1.0, "frequency_min_hz": 1.0, "frequency_max_hz": 15.0})
        assert spectrum.status_code < 500 and spectrum.status_code != 200, spectrum.text

    def test_table_window_is_refused_for_the_index_recording_and_unchanged_for_seconds(self, client):
        base = f"/api/v1/workspaces/{WS}/sources"
        refused = client.post(f"{base}/idx/table-window", json={"offset": 0, "limit": 10, "signals": [{"kind": "analog", "name": "IA"}]})
        assert refused.status_code < 500 and refused.status_code != 200, refused.text
        accepted = client.post(f"{base}/sec/table-window", json={"offset": 0, "limit": 10, "signals": [{"kind": "analog", "name": "IA"}]})
        assert accepted.status_code == 200, accepted.text


# -------------------------------------------------------------------------------- the reader inventory after the gates

#: Files that read the native time column directly, and why that is safe. (D3-S0 pinned every reader; D3-S1 moved the seconds-semantic ones
#: behind `seconds_axis()` or a capability check, so they no longer read the column literally.)
_DIRECT_READERS = {
    "domain/disturbance_record.py": ("model", 7),            # D3-S3: + coordinate_start()/coordinate_end(), index-only and unit-agnostic
    "domain/timestamp_ownership.py": ("primitive", 1),
    "services/timing_access.py": ("accessor", 1),
    "services/waveform_service.py": ("primitive", 5),                       # range, cursor, anchor, peak, digital: unit-agnostic
    "services/analysis_input_resolution_service.py": ("alignment-proof", 1),  # same-instant proof; two index axes are never aligned
    "services/calculated_timing_service.py": ("alignment-proof", 2),
    "services/calculated_channel_service.py": ("gated-by-resolved-basis", 1),  # `_resolve_input`; RMS and ROCOF check `coordinate_basis`
    "services/rms_display_service.py": ("gated-before-load", 1),            # the sample loader runs only after the capability check
    "services/table_data_service.py": ("gated-by-build_time_info", 4),
    "services/table_export_service.py": ("gated-by-build_time_info", 1),
    "services/table_sync_eligibility.py": ("gated-by-build_time_info", 1),
    "services/table_sync_service.py": ("gated-by-eligibility", 2),
    "services/table_time_service.py": ("gated-by-build_time_info", 1),
}


def _literal_time_reads() -> dict[str, int]:
    found: dict[str, int] = {}
    for path in APP.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            literal = isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Constant) and node.slice.value == "time"
            getter = (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "get"
                      and node.args and isinstance(node.args[0], ast.Constant) and node.args[0].value == "time")
            if literal or getter:
                key = path.relative_to(APP).as_posix()
                found[key] = found.get(key, 0) + 1
    return found


class TestReaderInventoryAfterTheGates:
    def test_every_direct_reader_is_classified(self):
        assert _literal_time_reads() == {file: count for file, (_cls, count) in _DIRECT_READERS.items()}

    def test_every_gated_reader_references_its_gate(self):
        gates = {
            "gated-by-resolved-basis": "require_operation(",
            "gated-before-load": "evaluate_operation(",
            "gated-by-build_time_info": "build_time_info",
            "gated-by-eligibility": "eligib",
        }
        for relative, (classification, _count) in _DIRECT_READERS.items():
            token = gates.get(classification)
            if token is not None:
                assert token in (APP / relative).read_text(encoding="utf-8"), relative

    def test_build_time_info_is_gated_and_is_the_only_door_to_the_table_time_axis(self):
        source = (APP / "services" / "table_data_service.py").read_text(encoding="utf-8")
        body = source.split("def build_time_info(", 1)[1].split("\n\n\n", 1)[0]
        assert "require_operation_for(active, tcap.OP_TABLE_TIME_AXIS)" in body.split("kind,", 1)[0]

    def test_every_indirect_time_consumer_of_resolved_inputs_is_gated(self):
        """Files that take `_resolve_input(...).time` must check the resolved basis (RMS-family, oscillation) or be same-recording arithmetic."""
        sample_wise = {"services/calculated_channel_service.py", "services/line_to_line_voltage_service.py"}
        offenders = []
        for path in (APP / "services").glob("*.py"):
            text = path.read_text(encoding="utf-8")
            relative = path.relative_to(APP).as_posix()
            if re.search(r"\b_resolve_input\(", text) and relative not in sample_wise and "def _resolve_input" not in text:
                if "resolved.coordinate_basis" not in text:
                    offenders.append(relative)
        assert offenders == []

    def test_the_metadata_seconds_fields_are_read_only_where_a_none_is_handled(self):
        pattern = re.compile(r"\.(duration_seconds|elapsed_start_seconds|elapsed_end_seconds)\b")
        readers = {p.relative_to(APP).as_posix() for p in APP.rglob("*.py")
                   if not p.relative_to(APP).as_posix().startswith("providers/") and pattern.search(p.read_text(encoding="utf-8"))}
        assert readers == {"domain/disturbance_record.py", "schemas/source.py", "services/event_reconstruction_service.py", "services/import_service.py",
                           "services/preparation_conversion_service.py", "services/synchronization_service.py", "services/table_sync_eligibility.py",
                           "services/overcurrent_analysis_service.py"}
