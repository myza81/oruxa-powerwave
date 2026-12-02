"""RMS Waveform Toggle R1 -- display eligibility of real registry-backed channels (`app.services.rms_display_service`).

Covers the calibration matrix, the effective nominal-frequency authority (declared, assumed, Manual, unusable), calculated channels (no
RMS-of-RMS, Power refused as an unsupported quantity, staleness), batch behaviour, that nothing is written, and the detector corpus pinned
as CURRENT behaviour (including the four documented false rejections, which are limitations and not desired engineering behaviour).
"""

from __future__ import annotations

import copy
import hashlib

import numpy as np
import pandas as pd
import pytest

import app.domain.rms_prerequisites as shared
from app.domain.calculated_channel import OP_ABSOLUTE_VALUE, OP_REVERSE_POLARITY, OP_RMS, ChannelRef
from app.domain.channel_classification import ENGINEERING_QUANTITY_CURRENT_ANGLE, ENGINEERING_QUANTITY_VOLTAGE_ANGLE, FREQUENCY, POWER
from app.domain.rms_display_eligibility import RmsDisplayReason as R
from app.services import rms_display_service
from app.services.calculated_channel_service import create_calculated_channel
from app.services.errors import IncompatibleTimeBaseError
from app.services.nominal_frequency_access import NominalFrequencyAccess
from tests import nf3b_baseline_scenarios as nf3b
from tests.rms_baseline_scenarios import NOT_SET, WS
from tests.rms_display_support import F0, FS, corpus, new_world, sine, single_source, src_ref, timebase

T = timebase(3.0)


def world_with(values=None, *, time=T, **kw):
    world = new_world()
    world.add(single_source(sine(time) if values is None else values, time, **kw))
    return world


def reason(result):
    return None if result.decision.reason is None else result.decision.reason.value


def make_rms(world, *, name="RMS(VA)", hz=50.0, basis="recording", source="src1", channel="VA"):
    return create_calculated_channel(
        workspace_id=world.workspace, name=name, operation=OP_RMS, inputs=[src_ref(source, channel)],
        parameters={"nominal_frequency_hz": hz, "nominal_frequency_basis": basis}, source_registry=world.sources, calc_registry=world.calcs,
        override=True, frequency_access=world.access)


def calc_ref(channel) -> ChannelRef:
    return ChannelRef(kind="calculated", calculated_channel_id=channel.id)


class TestSourceChannels:
    def test_a_clean_instantaneous_voltage_is_eligible_and_reports_its_frequency_provenance(self):
        result = world_with().one(src_ref())
        assert result.decision.eligible and reason(result) is None
        assert (result.frequency.hz, result.frequency.origin, result.frequency.revision) == (50.0, "recording_metadata", 0)
        assert result.decision.form_basis == "detector" and result.decision.detector_result == "likely_instantaneous"

    def test_current_is_in_scope(self):
        world = world_with(engineering_type="Current", unit="A")
        assert world.one(src_ref()).decision.eligible

    @pytest.mark.parametrize("engineering_type", ["Power", "Frequency", "ROCOF", "Undefined"])
    def test_other_quantities_are_not_supported_and_read_no_samples(self, engineering_type, monkeypatch):
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        assert reason(world_with(engineering_type=engineering_type).one(src_ref())) == "quantity_not_supported"

    @pytest.mark.parametrize("quantity", [ENGINEERING_QUANTITY_VOLTAGE_ANGLE, ENGINEERING_QUANTITY_CURRENT_ANGLE])
    def test_an_angle_quantity_is_not_eligible(self, quantity):
        source = single_source(sine(T), T)
        source.metadata.analog_channels[0].engineering_quantity = quantity
        world = new_world()
        world.add(source)
        assert reason(world.one(src_ref())) == "angle_quantity"

    @pytest.mark.parametrize("form, expected", [("rms", "already_rms"), ("magnitude", "already_magnitude")])
    def test_a_source_channel_declared_rms_or_magnitude_is_not_converted(self, form, expected):
        assert reason(world_with(form=form).one(src_ref())) == expected

    def test_a_declared_instantaneous_source_is_eligible_by_metadata_alone(self, monkeypatch):
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        result = world_with(form="instantaneous").one(src_ref())
        assert result.decision.eligible and result.decision.form_basis == "declared_waveform_form"

    def test_an_unknown_channel_or_recording_is_channel_not_found(self):
        world = world_with()
        assert reason(world.one(src_ref(channel="NOPE"))) == "channel_not_found"
        assert reason(world.one(src_ref("nope"))) == "channel_not_found"
        assert world.one(src_ref("nope")).frequency is None


class TestCalibration:
    @pytest.mark.parametrize("authority, ben5k, expected, qualifier", [
        (NOT_SET, False, None, False),                        # not assessed: existing compatibility behaviour
        ("verified", False, None, False),
        ("verified", True, None, False),
        ("unverified", False, None, True),                    # eligible, qualified
        ("unverified", True, None, True),
        ("invalid", False, "calibration_invalid", False),
        ("invalid", True, "calibration_invalid", False),
        (None, True, "calibration_authority_missing", False),             # BEN5K without an authority record
        (None, False, None, False),                                        # any other format without one: not assessed
    ])
    def test_the_source_matrix(self, authority, ben5k, expected, qualifier):
        result = world_with(authority=authority, ben5k=ben5k).one(src_ref())
        assert reason(result) == expected
        assert ("calibration_unverified" in result.decision.qualifiers) is qualifier

    def test_a_ben5k_channel_missing_from_the_record_is_authority_missing(self):
        assert reason(world_with(ben5k=True, with_record_channel=False).one(src_ref())) == "calibration_authority_missing"

    def test_calibration_precedes_the_frequency_and_the_samples(self, monkeypatch):
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        assert reason(world_with(authority="invalid", nominal=0.0).one(src_ref())) == "calibration_invalid"

    def test_a_calculated_channel_is_judged_through_its_leaf_authorities(self):
        world = world_with(authority="verified")
        channel = create_calculated_channel(
            workspace_id=world.workspace, name="neg", operation=OP_REVERSE_POLARITY, inputs=[src_ref()], parameters={},
            source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access)
        assert world.one(calc_ref(channel)).decision.eligible
        leaf = world.sources.get(world.workspace, "src1").record.analog_channels[0]
        from tests.rms_baseline_scenarios import _AUTHORITIES
        leaf.calibration_authority = _AUTHORITIES["unverified"]
        unverified = world.one(calc_ref(channel))
        assert unverified.decision.eligible and "calibration_unverified" in unverified.decision.qualifiers
        leaf.calibration_authority = _AUTHORITIES["invalid"]
        assert reason(world.one(calc_ref(channel))) == "calibration_invalid"

    def test_a_calculated_channel_whose_calibration_cannot_be_traced_is_authority_missing(self):
        world = world_with(authority="verified", ben5k=True)
        channel = create_calculated_channel(
            workspace_id=world.workspace, name="neg", operation=OP_REVERSE_POLARITY, inputs=[src_ref()], parameters={},
            source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access)
        world.sources.get(world.workspace, "src1").record.analog_channels.clear()
        assert reason(world.one(calc_ref(channel))) == "calibration_authority_missing"


class TestEffectiveNominalFrequency:
    def test_a_declared_60_hz_recording_is_judged_at_60_hz(self):
        t = timebase(3.0)
        result = world_with(sine(t, f=60.0), time=t, nominal=60.0).one(src_ref())
        assert result.decision.eligible and (result.frequency.hz, result.frequency.origin) == (60.0, "recording_metadata")

    def test_the_same_60_hz_signal_at_an_assumed_50_hz_is_the_documented_false_rejection(self):
        result = world_with(sine(T, f=60.0), provenance={"nominal_frequency_assumed": True}).one(src_ref())
        assert (result.frequency.hz, result.frequency.origin) == (50.0, "assumed_default")
        assert reason(result) == "detector_uncertain" and "nominal_frequency_assumed" in result.decision.qualifiers

    def test_an_assumed_frequency_is_preserved_with_its_qualifier(self):
        result = world_with(provenance={"nominal_frequency_assumed": True}).one(src_ref())
        assert result.decision.eligible and result.frequency.origin == "assumed_default"
        assert "nominal_frequency_assumed" in result.decision.qualifiers

    def test_a_manual_value_is_the_frequency_used_and_is_reported_as_manual(self):
        t = timebase(3.0)
        world = world_with(sine(t, f=60.0), time=t)               # declared 50, the signal is 60
        assert reason(world.one(src_ref())) == "detector_uncertain"
        world.access.set_manual(world.workspace, "src1", 60.0)
        result = world.one(src_ref())
        assert result.decision.eligible and (result.frequency.hz, result.frequency.origin, result.frequency.revision) == (60.0, "manual", 1)
        assert "nominal_frequency_assumed" not in result.decision.qualifiers

    def test_a_manual_value_changes_the_window_prerequisites(self):
        t = timebase(0.030)                                           # 30 ms: longer than one 50 Hz cycle, shorter than one 30 Hz cycle
        world = world_with(sine(t), time=t)
        assert reason(world.one(src_ref())) != "recording_too_short"
        world.access.set_manual(world.workspace, "src1", 30.0)
        assert reason(world.one(src_ref())) == "recording_too_short"

    def test_a_closed_gate_ignores_a_stored_manual_value(self):
        world = world_with()
        world.access.set_manual(world.workspace, "src1", 60.0)
        assert world.one(src_ref()).frequency.origin == "manual"
        closed = NominalFrequencyAccess(world.sources, world.frequency_registry, manual_override_enabled=False)
        (result,) = rms_display_service.evaluate_rms_display_eligibility(
            world.workspace, [src_ref()], source_registry=world.sources, calc_registry=world.calcs, frequency_access=closed)
        assert (result.frequency.hz, result.frequency.origin) == (50.0, "recording_metadata")

    @pytest.mark.parametrize("declared", [0.0, -50.0, float("nan"), float("inf"), 0.5, 1001.0])
    def test_an_unusable_declared_frequency_is_a_typed_result_never_a_default(self, declared, monkeypatch):
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        result = world_with(nominal=declared).one(src_ref())
        assert reason(result) == "nominal_frequency_unusable"
        assert (result.frequency.hz, result.frequency.origin) == (None, "unusable")

    def test_a_manual_value_repairs_an_unusable_declaration(self):
        world = world_with(nominal=0.0)
        assert reason(world.one(src_ref())) == "nominal_frequency_unusable"
        world.access.set_manual(world.workspace, "src1", 50.0)
        assert world.one(src_ref()).decision.eligible

    def test_a_calculated_channel_follows_its_recordings_frequency(self):
        world = world_with()
        channel = create_calculated_channel(
            workspace_id=world.workspace, name="neg", operation=OP_REVERSE_POLARITY, inputs=[src_ref()], parameters={},
            source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access)
        world.access.set_manual(world.workspace, "src1", 60.0)
        assert world.one(calc_ref(channel)).frequency.hz == 60.0

    def test_no_request_can_supply_a_frequency(self):
        import inspect
        assert "nominal_frequency" not in "".join(inspect.signature(rms_display_service.evaluate_rms_display_eligibility).parameters)


class TestCalculatedChannels:
    def test_a_calculated_rms_channel_is_never_converted_again(self):
        world = world_with()
        rms = make_rms(world)
        result = world.one(calc_ref(rms))
        assert reason(result) == "already_rms" and result.decision.form_basis == "declared_waveform_form"

    def test_a_calculated_current_rms_channel_is_not_converted_again_either(self):
        world = world_with(engineering_type="Current", unit="A")
        assert reason(world.one(calc_ref(make_rms(world)))) == "already_rms"

    def test_rms_declared_form_propagates_through_unary_operations(self):
        world = world_with()
        rms = make_rms(world)
        negated = create_calculated_channel(
            workspace_id=world.workspace, name="neg rms", operation=OP_REVERSE_POLARITY, inputs=[calc_ref(rms)], parameters={},
            source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access)
        assert reason(world.one(calc_ref(negated))) == "already_rms"

    def test_a_calculated_instantaneous_voltage_is_eligible(self):
        world = world_with()
        negated = create_calculated_channel(
            workspace_id=world.workspace, name="neg", operation=OP_REVERSE_POLARITY, inputs=[src_ref()], parameters={},
            source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access)
        assert world.one(calc_ref(negated)).decision.eligible

    @pytest.mark.parametrize("three_phase", [False, True])
    def test_a_calculated_power_channel_is_an_unsupported_quantity_not_already_rms(self, three_phase):
        from app.domain.calculated_channel import OP_ACTIVE_POWER
        world = new_world(workspace=nf3b.WS)
        world.add(nf3b.build_source("src1", 50.0, {"source_format": "COMTRADE"}, 50.0))
        power = create_calculated_channel(
            workspace_id=world.workspace, name="P", operation=OP_ACTIVE_POWER, parameters={}, source_registry=world.sources,
            calc_registry=world.calcs, frequency_access=world.access,
            inputs=[ChannelRef(kind="source", source_id="src1", channel_name="VA"), ChannelRef(kind="source", source_id="src1", channel_name="IA")])
        assert power.engineering_type == POWER and power.waveform_form == "rms"
        result = world.one(calc_ref(power))
        assert reason(result) == "quantity_not_supported" and result.decision.form_outcome is None

    def test_a_frequency_channel_is_an_unsupported_quantity(self):
        world = world_with(engineering_type=FREQUENCY, unit="Hz")
        assert reason(world.one(src_ref())) == "quantity_not_supported"

    def test_an_unknown_calculated_channel_is_channel_not_found(self):
        assert reason(world_with().one(ChannelRef(kind="calculated", calculated_channel_id="nope"))) == "channel_not_found"

    def test_a_calculated_channel_whose_samples_are_unreadable_is_channel_unavailable(self, monkeypatch):
        world = world_with()
        channel = make_rms(world)
        monkeypatch.setattr(rms_display_service, "get_calculated_result",
                            lambda *a, **k: (_ for _ in ()).throw(IncompatibleTimeBaseError("time bases differ")))
        assert reason(world.one(calc_ref(channel))) == "channel_unavailable"


class TestCalculatedChannelStaleness:
    def test_a_recording_following_channel_is_stale_after_the_recordings_frequency_changes(self):
        world = world_with()
        rms = make_rms(world)
        assert reason(world.one(calc_ref(rms))) == "already_rms"
        world.access.set_manual(world.workspace, "src1", 60.0)
        assert reason(world.one(calc_ref(rms))) == "calculated_channel_stale"
        world.access.reset_to_auto(world.workspace, "src1")
        assert reason(world.one(calc_ref(rms))) == "already_rms"

    def test_an_explicit_frequency_channel_is_not_stale_because_it_differs_from_the_recording(self):
        world = world_with()
        rms = make_rms(world, hz=60.0, basis="explicit")
        world.access.set_manual(world.workspace, "src1", 50.0)
        assert reason(world.one(calc_ref(rms))) == "already_rms"

    def test_a_dependant_inherits_the_staleness_and_it_precedes_the_form_and_the_samples(self, monkeypatch):
        world = world_with()
        rms = make_rms(world)
        absolute = create_calculated_channel(
            workspace_id=world.workspace, name="abs", operation=OP_ABSOLUTE_VALUE, inputs=[calc_ref(rms)], parameters={},
            source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access)
        world.access.set_manual(world.workspace, "src1", 60.0)
        monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: pytest.fail("the detector must not run"))
        assert reason(world.one(calc_ref(absolute))) == "calculated_channel_stale"

    def test_a_source_channel_is_never_stale(self):
        world = world_with()
        make_rms(world)
        world.access.set_manual(world.workspace, "src1", 60.0)
        assert reason(world.one(src_ref())) != "calculated_channel_stale"

    def test_an_unusable_frequency_is_reported_before_staleness(self):
        world = world_with()
        rms = make_rms(world)
        world.sources.get(world.workspace, "src1").metadata.nominal_frequency = 0.0
        assert reason(world.one(calc_ref(rms))) == "nominal_frequency_unusable"


class TestBatches:
    def test_one_result_per_channel_in_request_order_and_one_failure_does_not_stop_the_rest(self):
        world = world_with()
        refs = [src_ref(channel="NOPE"), src_ref(), src_ref("nope"), src_ref()]
        got = [reason(r) for r in world.evaluate(*refs)]
        assert got == ["channel_not_found", None, "channel_not_found", None]

    def test_an_unknown_workspace_is_channel_not_found(self):
        world = world_with()
        world.workspace = "another-workspace"
        assert reason(world.one(src_ref())) == "channel_not_found"


def _fingerprint(world):
    source = world.sources.get(world.workspace, "src1")
    frame = source.record.waveform_data
    return {
        "samples": hashlib.sha256(pd.util.hash_pandas_object(frame, index=True).to_numpy().tobytes()).hexdigest(),
        "columns": list(frame.columns),
        "metadata": copy.deepcopy(source.metadata), "record_channels": copy.deepcopy(source.record.analog_channels),
        "calcs": [(c.id, c.name, c.time.tobytes(), c.values.tobytes(), dict(c.parameters), c.engineering_type, c.waveform_form)
                  for c in world.calcs.list_for_workspace(world.workspace)],
        "frequency": world.frequency_registry.snapshot(world.workspace, "src1"),
        "revision": world.access.for_source(world.workspace, "src1").revision,
    }


class TestReadOnly:
    def test_evaluating_changes_no_sample_metadata_registry_or_frequency_state(self):
        world = world_with()
        rms = make_rms(world)
        refs = [src_ref(), calc_ref(rms), src_ref(channel="NOPE")]
        before = _fingerprint(world)
        for _ in range(3):
            world.evaluate(*refs)
        after = _fingerprint(world)
        assert after == before

    def test_a_detector_verdict_is_never_written_back_to_the_channel(self):
        world = world_with()
        assert world.one(src_ref()).decision.detector_result == "likely_instantaneous"
        assert world.sources.get(world.workspace, "src1").metadata.analog_channels[0].waveform_form == "unknown"

    def test_the_decision_is_repeatable(self):
        world = world_with()
        first = world.one(src_ref()).decision
        assert world.one(src_ref()).decision == first

    def test_the_returned_arrays_are_not_exposed_or_modified(self):
        world = world_with()
        values = world.sources.get(world.workspace, "src1").record.waveform_data["VA"].to_numpy().copy()
        world.evaluate(src_ref())
        assert np.array_equal(world.sources.get(world.workspace, "src1").record.waveform_data["VA"].to_numpy(), values)


# --------------------------------------------------------------------------------------------------------------------- detector corpus
#: Pinned as the CURRENT behaviour of the unchanged detector on the stage-2 probe corpus. A change here means the detector (or its
#: composition) changed: that needs its own approval and a conscious update of this table.
ELIGIBLE = {
    "clean_sine", "fault_with_decaying_dc_then_collapse", "harmonics_3rd_5th", "ct_saturation_clipped_with_dc",
    "off_nominal_45hz", "off_nominal_47hz", "off_nominal_48.5hz", "off_nominal_52hz", "voltage_collapse_to_3_percent",
    "voltage_collapse_to_zero", "quantised_plus_minus_2_lsb", "sine_960hz_sampling", "square_wave", "amplitude_modulated",
    "beat_50_and_50_5hz",
}
#: The four documented false rejections (plus the short fault, which the detector also leaves unclassified): existing limitations of the
#: detector, kept as they are. They are NOT desired behaviour and are not fixed here (thresholds and the one-second slice are untouched).
FALSE_REJECTIONS = {
    "FALSE_REJECTION_idle_noise_for_two_seconds_then_fault": "detector_uncertain",
    "FALSE_REJECTION_inrush_unipolar_decaying": "detector_uncertain",
    "FALSE_REJECTION_60hz_record_evaluated_at_50hz": "detector_uncertain",
    "FALSE_REJECTION_record_shorter_than_three_cycles": "detector_uncertain",
}
SHORT_FAULT = {"short_fault_then_zero": "detector_uncertain"}
NOT_ELIGIBLE = {
    "dc_battery_with_1_percent_ripple": "detector_uncertain", "flat_dc_plus_noise": "detector_uncertain",
    "dc_plus_5_percent_50hz_ripple": "detector_uncertain", "dc_biased_ac": "detector_uncertain",
    "rms_step_100_400_100": "detector_magnitude_or_rms", "full_wave_rectified_sine": "detector_uncertain",
    "magnitude_with_small_ripple": "detector_magnitude_or_rms",
}


class TestDetectorCorpus:
    CORPUS = corpus()

    def test_the_tables_cover_the_whole_corpus_exactly(self):
        assert set(self.CORPUS) == ELIGIBLE | set(FALSE_REJECTIONS) | set(SHORT_FAULT) | set(NOT_ELIGIBLE)

    @pytest.mark.parametrize("name", sorted(ELIGIBLE))
    def test_genuine_instantaneous_waveforms_are_eligible(self, name):
        time, values, nominal = self.CORPUS[name]
        world = new_world()
        world.add(single_source(values, time, nominal=nominal))
        assert reason(world.one(src_ref())) is None

    @pytest.mark.parametrize("name, expected", sorted({**FALSE_REJECTIONS, **SHORT_FAULT}.items()))
    def test_the_documented_false_rejections_stay_as_recorded_with_an_explainable_reason(self, name, expected):
        time, values, nominal = self.CORPUS[name]
        world = new_world()
        world.add(single_source(values, time, nominal=nominal))
        result = world.one(src_ref())
        assert reason(result) == expected and result.decision.message

    @pytest.mark.parametrize("name, expected", sorted(NOT_ELIGIBLE.items()))
    def test_dc_rms_and_magnitude_signals_are_never_eligible(self, name, expected):
        time, values, nominal = self.CORPUS[name]
        world = new_world()
        world.add(single_source(values, time, nominal=nominal))
        result = world.one(src_ref())
        assert reason(result) == expected and "dc" not in result.decision.message.lower().split()

    def test_the_corpus_is_deterministic(self):
        again = corpus()
        assert all(np.array_equal(again[k][1], self.CORPUS[k][1]) for k in self.CORPUS)
