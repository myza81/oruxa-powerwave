"""C3 Stage 1: the read-only calculated-channel preflight and the shared validation it drives (D-1, D-2, D-4, D-5).

Groups:
  A  Structure pins: check table order/needs, arity helper == the arity check, one authority (no second copy of policy).
  B  Differential: for a corpus of configurations the preflight verdict agrees with what `create_calculated_channel` actually
     does for the same current state (blocked <=> Create raises the same code; valid <=> Create succeeds; acknowledgement
     required <=> Create refuses until the matching flag is set, and succeeds once the preflight's digests are supplied).
  C  Depth (D-5): at depth "metadata" no sample-reading validator is called and the verdict can never be `valid` when such a
     check applies; at depth "samples" they run and are reported.
  D  Read-only: no registry, array or ack state changes.
  E  Acknowledgement binding (D-4): digests change with the evidence they address, not with presentation-only state.
  F  Incomplete drafts: unassigned slots, missing parameters, unknown operation.
  G  API: route, schema, Line-to-Line refusal, draft echo, no side effect.
"""

from __future__ import annotations

import copy
import io
import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd
import pytest

from app.domain.calculated_channel import (
    ALL_OPERATIONS,
    OP_ABSOLUTE_VALUE,
    OP_ACTIVE_POWER,
    OP_ADDITION,
    OP_MULTIPLY_CONSTANT,
    OP_REVERSE_POLARITY,
    OP_RMS,
    OP_ROCOF,
    OP_THREE_PHASE_ACTIVE_POWER,
    ChannelRef,
)
from app.domain.channels import AnalogChannel
from app.domain.physical_calibration import CALIBRATION_INVALID, CALIBRATION_UNVERIFIED, PhysicalCalibrationAuthority
from app.domain.channel_classification import (
    UNDEFINED,
    WAVEFORM_FORM_INSTANTANEOUS,
    WAVEFORM_FORM_RMS,
    WAVEFORM_FORM_UNKNOWN,
)
from app.domain.disturbance_record import DisturbanceRecord
from app.domain.metadata import RecordingMetadata
from app.domain.source import ActiveSource, AnalogChannelSummary, SourceMetadata
from app.domain.timing import SamplingInformation, TimingInformation
from app.services import calculated_channel_service as service
from app.services import calculated_timing_service
from app.services.calculated_channel_preflight import (
    ACK_ACKNOWLEDGED,
    ACK_REQUIRED,
    ACK_STALE,
    DEPTH_METADATA,
    DEPTH_SAMPLES,
    PreflightAcknowledgement,
    PreflightInput,
    run_preflight,
)
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import (
    VALIDATION_CHECKS,
    CalculationValidation,
    create_calculated_channel,
    operation_arity,
)
from app.services.errors import ImportServiceError, InvalidOperationArityError
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.nominal_frequency_registry import NominalFrequencyRegistry
from app.services.workspace_registry import WorkspaceRegistry

WS = "ws-1"
START = datetime(2026, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
F0 = 50.0
FS = 5000.0


# ----------------------------------------------------------------------------------------------------------------------
# Fixtures
# ----------------------------------------------------------------------------------------------------------------------
def time_axis(duration: float = 0.5, fs: float = FS) -> np.ndarray:
    return np.arange(int(round(fs * duration)), dtype=np.float64) / fs


def sine(t: np.ndarray, amplitude: float = 100.0, phase_deg: float = 0.0) -> np.ndarray:
    return amplitude * np.sin(2 * math.pi * F0 * t + math.radians(phase_deg))


@dataclass
class Ch:
    values: np.ndarray
    unit: str = "V"
    etype: str = "Voltage"
    form: str = WAVEFORM_FORM_UNKNOWN
    authority: object | None = None


def make_source(source_id: str, t: np.ndarray, channels: dict[str, Ch], start: datetime | None = START,
                nominal_frequency: float | None = 50.0) -> ActiveSource:
    record = DisturbanceRecord(
        metadata=RecordingMetadata(station_name="SYNTH", recorder_name="TEST", source_file="s.cfg",
                                   provider_type="COMTRADE", nominal_frequency=nominal_frequency),
        waveform_data=pd.DataFrame({"time": t, **{n: c.values for n, c in channels.items()}}),
        analog_channels=[AnalogChannel(name=n, unit=c.unit, index=i, calibration_authority=c.authority)
                         for i, (n, c) in enumerate(channels.items())],
        digital_channels=[],
        sampling_info=SamplingInformation(sampling_rates=[1.0], samples_per_rate=[len(t)]),
        timing_info=TimingInformation(start_time=START, trigger_time=START),
    )
    metadata = SourceMetadata(
        source_id=source_id, workspace_id=WS, provider_type="COMTRADE", original_filenames=("s.cfg", "s.dat"), created_at=START,
        station_name="SYNTH", recorder_name="TEST", nominal_frequency=nominal_frequency, timing_reference="absolute",
        start_time=start, trigger_time=start, sample_count=len(t),
        duration_seconds=float(t[-1] - t[0]) if len(t) else 0.0, elapsed_start_seconds=float(t[0]) if len(t) else 0.0,
        elapsed_end_seconds=float(t[-1]) if len(t) else 0.0, sampling_rates=(1.0,), samples_per_rate=(len(t),),
        analog_channels=[AnalogChannelSummary(name=n, index=i, unit=c.unit, engineering_type=c.etype, waveform_form=c.form)
                         for i, (n, c) in enumerate(channels.items())],
        digital_channels=[],
    )
    return ActiveSource(metadata=metadata, record=record)


@dataclass
class World:
    sources: WorkspaceRegistry
    calcs: CalculatedChannelRegistry
    access: NominalFrequencyAccess

    @classmethod
    def of(cls, *sources: ActiveSource) -> "World":
        registry = WorkspaceRegistry()
        for s in sources:
            registry.add(s)
        return cls(registry, CalculatedChannelRegistry(), NominalFrequencyAccess(registry, NominalFrequencyRegistry(), manual_override_enabled=False))


def src(source_id: str, name: str) -> ChannelRef:
    return ChannelRef(kind="source", source_id=source_id, channel_name=name)


def single_phase_world() -> World:
    t = time_axis()
    return World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0)), "IA": Ch(sine(t, 10.0, -30.0), "A", "Current"),
                                         "VB": Ch(sine(t, 1000.0, -120.0))}))


def three_phase_source(source_id: str = "s1", v=("VR", "VY", "VB"), i=("IR", "IY", "IB"), start=START) -> ActiveSource:
    t = time_axis()
    ch: dict[str, Ch] = {}
    for n, ph in zip(v, (0.0, -120.0, -240.0)):
        ch[n] = Ch(sine(t, 1000.0, ph))
    for n, ph in zip(i, (-30.0, -150.0, -270.0)):
        ch[n] = Ch(sine(t, 100.0, ph), "A", "Current")
    return make_source(source_id, t, ch, start)


def refs3(source_id: str = "s1", v=("VR", "VY", "VB"), i=("IR", "IY", "IB")) -> list[ChannelRef]:
    out: list[ChannelRef] = []
    for a, b in zip(v, i):
        out += [src(source_id, a), src(source_id, b)]
    return out


def preflight(world: World, operation: str, inputs, parameters=None, *, depth=DEPTH_SAMPLES, acks=(), **kw):
    return run_preflight(
        PreflightInput(operation=operation, inputs=tuple(inputs), parameters=parameters, depth=depth,
                       acknowledgements=tuple(acks), **kw),
        workspace_id=WS, source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access)


def create(world: World, operation: str, inputs, parameters=None, *, name="out", **kw):
    return create_calculated_channel(
        workspace_id=WS, name=name, operation=operation, inputs=list(inputs), parameters=parameters or {},
        source_registry=world.sources, calc_registry=world.calcs, frequency_access=world.access, **kw)


FLAG_FOR_ACK = {"rms_override": "override", "rocof_override": "override", "phase_pairing": "phase_pairing_confirmed",
                "voltage_reference": "voltage_reference_confirmed"}


# ----------------------------------------------------------------------------------------------------------------------
# A. Structure pins
# ----------------------------------------------------------------------------------------------------------------------
def test_check_table_is_ordered_and_self_consistent():
    ids = [c.id for c in VALIDATION_CHECKS]
    assert len(ids) == len(set(ids))
    seen: set[str] = set()
    for check in VALIDATION_CHECKS:
        assert set(check.needs) <= seen, f"{check.id} needs a check that does not run before it"
        assert check.stage in ("A", "B", "C", "D")
        seen.add(check.id)
    # The first checks keep Create's original order.
    assert ids[:6] == ["operation_arity", "null_policy", "name", "stale_inputs", "calibration_authority", "resolve_inputs"]


def test_every_acknowledgement_flag_is_a_validation_attribute():
    world = single_phase_world()
    v = CalculationValidation(workspace_id=WS, name=None, check_name=False, operation=OP_ADDITION, inputs=[],
                              parameters={}, source_registry=world.sources, calc_registry=world.calcs)
    for check in VALIDATION_CHECKS:
        if check.acknowledgement is not None:
            assert hasattr(v, check.acknowledgement[1])


@pytest.mark.parametrize("operation", sorted(ALL_OPERATIONS))
def test_operation_arity_helper_agrees_with_the_arity_check(operation):
    low, high = operation_arity(operation)
    world = single_phase_world()
    for count in range(0, 9):
        v = CalculationValidation(workspace_id=WS, name=None, check_name=False, operation=operation,
                                  inputs=[src("s1", "VA")] * count, parameters={}, source_registry=world.sources, calc_registry=world.calcs)
        try:
            v.c_operation_arity()
            accepted = True
        except InvalidOperationArityError:
            accepted = False
        assert accepted == (count >= low and (high is None or count <= high)), (operation, count)


# ----------------------------------------------------------------------------------------------------------------------
# B. Differential corpus: preflight vs Create
# ----------------------------------------------------------------------------------------------------------------------
@dataclass
class Scenario:
    id: str
    build: object                       # () -> (World, operation, inputs, parameters, extra kwargs)
    expect: str                         # "valid" | "blocked" | "ack"
    code: str | None = None             # the code Create raises first (blocked), or the first acknowledgement's error code
    acks: tuple[str, ...] = ()
    calc: bool = False                  # the operation has a stage-D (calculation-only) condition, so the settled verdict is pending


def _two_sources(second_start=START, second_len=0.5):
    t1 = time_axis()
    t2 = time_axis(second_len)
    return World.of(make_source("a", t1, {"VA": Ch(sine(t1))}), make_source("b", t2, {"VA": Ch(sine(t2))}, second_start))


def _freq_custom(values_fn, fs: float, duration: float):
    t = time_axis(duration, fs)
    return World.of(make_source("s1", t, {"F": Ch(values_fn(t), "Hz", "Frequency")}))


def _w_few_samples():
    return _freq_custom(lambda t: np.where(np.arange(t.size) < 2, 50.0, np.nan), 5000.0, 0.5)


def _w_slow_interval():
    return _freq_custom(lambda t: np.full(t.size, 50.0), 10.0, 20.0)  # 0.1 s between samples


def _w_cal(authority):
    t = time_axis()
    return World.of(make_source("s1", t, {"VA": Ch(sine(t), authority=authority)}))


def _freq_world(etype="Frequency", unit="Hz"):
    t = time_axis()
    return World.of(make_source("s1", t, {"F": Ch(50.0 + 0.01 * np.sin(2 * math.pi * 3 * t), unit, etype)}))


def _one(world_fn, op, names, params=None, kw=None):
    def build():
        w = world_fn()
        return w, op, [src("s1", n) for n in names], params, kw or {}
    return build


def _w_short():
    t = time_axis(0.01)
    return World.of(make_source("s1", t, {"VA": Ch(sine(t), form=WAVEFORM_FORM_INSTANTANEOUS),
                                          "IA": Ch(sine(t, 10.0), "A", "Current")}))


def _w_sparse():
    t = time_axis(0.5, 150.0)
    return World.of(make_source("s1", t, {"VA": Ch(sine(t), form=WAVEFORM_FORM_INSTANTANEOUS),
                                          "IA": Ch(sine(t, 10.0), "A", "Current")}))


def _w_nan():
    t = time_axis()
    v = sine(t)
    v[10] = np.nan
    return World.of(make_source("s1", t, {"VA": Ch(v)}))


def _w_forms():
    t = time_axis()
    return World.of(make_source("s1", t, {"VA": Ch(sine(t), form=WAVEFORM_FORM_RMS), "VB": Ch(sine(t), form=WAVEFORM_FORM_INSTANTANEOUS)}))


def _w_power_types():
    t = time_axis()
    return World.of(make_source("s1", t, {"IA": Ch(sine(t, 10.0), "A", "Current"), "VA": Ch(sine(t, 1000.0)),
                                          "UA": Ch(sine(t, 1000.0), "V", UNDEFINED), "XA": Ch(sine(t, 1000.0), "furlong", "Voltage")}))


def _pair(world_fn, op, a, b, params=None):
    def build():
        w = world_fn()
        return w, op, [a, b], params, {}
    return build


SCENARIOS: list[Scenario] = [
    Scenario("multiply-ok", _one(single_phase_world, OP_MULTIPLY_CONSTANT, ["VA"], {"constant": 2.0}), "valid"),
    Scenario("multiply-bad-constant", _one(single_phase_world, OP_MULTIPLY_CONSTANT, ["VA"], {"constant": "x"}), "blocked", "invalid_constant"),
    Scenario("absolute-ok", _one(single_phase_world, OP_ABSOLUTE_VALUE, ["VA"]), "valid"),
    Scenario("reverse-two-inputs", _one(single_phase_world, OP_REVERSE_POLARITY, ["VA", "VB"]), "blocked", "invalid_operation_arity"),
    Scenario("addition-same-source", _one(single_phase_world, OP_ADDITION, ["VA", "VB"]), "valid"),
    Scenario("addition-unit-mismatch", _one(single_phase_world, OP_ADDITION, ["VA", "IA"]), "blocked", "incompatible_unit"),
    Scenario("addition-two-sources-aligned", lambda: (_two_sources(), OP_ADDITION, [src("a", "VA"), src("b", "VA")], None, {}), "valid"),
    Scenario("addition-two-sources-offset", lambda: (_two_sources(START + timedelta(seconds=1)), OP_ADDITION,
                                                     [src("a", "VA"), src("b", "VA")], None, {}), "blocked", "incompatible_time_base"),
    Scenario("addition-two-sources-different-length", lambda: (_two_sources(second_len=0.4), OP_ADDITION,
                                                               [src("a", "VA"), src("b", "VA")], None, {}), "blocked", "incompatible_time_base"),
    Scenario("addition-unknown-clock", lambda: (_two_sources(None), OP_ADDITION,
                                                [src("a", "VA"), src("b", "VA")], None, {}), "blocked", "incompatible_time_base"),
    Scenario("null-policy-invalid", _one(single_phase_world, OP_ABSOLUTE_VALUE, ["VA"], None, {"null_policy": "nope"}), "blocked", "invalid_null_policy"),
    Scenario("estimation-fields-not-applicable", _one(single_phase_world, OP_ABSOLUTE_VALUE, ["VA"], None, {"estimation_method": "linear"}),
             "blocked", "estimation_fields_not_applicable"),
    Scenario("require-manual-null", _one(_w_nan, OP_ABSOLUTE_VALUE, ["VA"], None, {"null_policy": "require_manual_value"}),
             "blocked", "require_manual_value_null"),
    Scenario("rms-ok", _one(single_phase_world, OP_RMS, ["VA"], {"nominal_frequency_hz": 50.0}), "valid"),
    Scenario("rms-declared-rms-form", _one(_w_forms, OP_RMS, ["VA"], {"nominal_frequency_hz": 50.0}), "ack", "rms_override_required", ("rms_override",)),
    Scenario("rms-declared-instantaneous", _one(_w_forms, OP_RMS, ["VB"], {"nominal_frequency_hz": 50.0}), "valid"),
    Scenario("rms-bad-frequency", _one(single_phase_world, OP_RMS, ["VA"], {"nominal_frequency_hz": 5000.0}), "blocked", "invalid_nominal_frequency"),
    Scenario("rms-short-recording", _one(_w_short, OP_RMS, ["VA"], {"nominal_frequency_hz": 50.0}), "blocked", "rms_recording_too_short"),
    Scenario("rms-sparse-sampling", _one(_w_sparse, OP_RMS, ["VA"], {"nominal_frequency_hz": 50.0}), "blocked", "rms_sampling_too_sparse"),
    Scenario("rocof-frequency-ok", _one(_freq_world, OP_ROCOF, ["F"], {"window_ms": 100}), "valid", calc=True),
    Scenario("rocof-undefined-type", _one(lambda: _freq_world(UNDEFINED), OP_ROCOF, ["F"], {"window_ms": 100}), "ack", "rocof_override_required", ("rocof_override",), calc=True),
    Scenario("rocof-known-other-type", _one(lambda: _freq_world("Voltage", "V"), OP_ROCOF, ["F"], {"window_ms": 100}), "ack", "rocof_override_required", ("rocof_override",), calc=True),
    Scenario("rocof-too-few-valid-samples", _one(_w_few_samples, OP_ROCOF, ["F"], {"window_ms": 100}), "blocked", "rocof_insufficient_data"),
    Scenario("rocof-window-shorter-than-sampling-interval", _one(_w_slow_interval, OP_ROCOF, ["F"], {"window_ms": 100}), "blocked", "invalid_rocof_parameters"),
    Scenario("calibration-invalid", _one(lambda: _w_cal(PhysicalCalibrationAuthority(status=CALIBRATION_INVALID, reason="x", transform_id="t")),
                                         OP_ABSOLUTE_VALUE, ["VA"]), "blocked", "invalid_calibration_authority"),
    Scenario("rocof-null-zero", _one(_freq_world, OP_ROCOF, ["F"], {"window_ms": 100}, {"null_policy": "treat_null_as_zero"}), "blocked", "invalid_null_policy"),
    Scenario("rocof-bad-window", _one(_freq_world, OP_ROCOF, ["F"], {"window_ms": 7}), "blocked", "invalid_rocof_parameters"),
    Scenario("power-ok", _one(single_phase_world, OP_ACTIVE_POWER, ["VA", "IA"]), "valid"),
    Scenario("power-current-in-voltage-slot", _one(single_phase_world, OP_ACTIVE_POWER, ["IA", "VA"]), "blocked", "invalid_power_input_type"),
    Scenario("power-undefined-type-accepted", _one(_w_power_types, OP_ACTIVE_POWER, ["UA", "IA"]), "valid"),
    Scenario("power-unknown-unit", _one(_w_power_types, OP_ACTIVE_POWER, ["XA", "IA"]), "blocked", "invalid_power_input_unit"),
    Scenario("power-short-recording", _one(_w_short, OP_ACTIVE_POWER, ["VA", "IA"]), "blocked", "rms_recording_too_short"),
    Scenario("power-sparse-sampling", _one(_w_sparse, OP_ACTIVE_POWER, ["VA", "IA"]), "blocked", "rms_sampling_too_sparse"),
    Scenario("p3-ok", lambda: (World.of(three_phase_source()), OP_THREE_PHASE_ACTIVE_POWER, refs3(), None, {}), "valid"),
    Scenario("p3-duplicate-channel", lambda: (World.of(three_phase_source()), OP_THREE_PHASE_ACTIVE_POWER,
                                              refs3(v=("VR", "VR", "VB")), None, {}), "blocked", "duplicate_phase_assignment"),
    Scenario("p3-line-to-line-names", lambda: (World.of(three_phase_source(v=("VRY", "VYB", "VBR"))), OP_THREE_PHASE_ACTIVE_POWER,
                                               refs3(v=("VRY", "VYB", "VBR")), None, {}), "blocked", "line_to_line_voltage_rejected"),
    Scenario("p3-phase-mismatch", lambda: (World.of(three_phase_source()), OP_THREE_PHASE_ACTIVE_POWER,
                                           refs3(i=("IB", "IY", "IR")), None, {}), "blocked", "invalid_three_phase_phase_mismatch"),
    Scenario("p3-cross-convention", lambda: (World.of(three_phase_source(v=("VR", "VY", "VB"), i=("IA", "IB", "IC"))), OP_THREE_PHASE_ACTIVE_POWER,
                                             refs3(v=("VR", "VY", "VB"), i=("IA", "IB", "IC")), None, {}),
             "ack", "unconfirmed_phase_pairing", ("phase_pairing",)),
    Scenario("p3-generic-names", lambda: (World.of(three_phase_source(v=("CH1", "CH3", "CH5"), i=("CH2", "CH4", "CH6"))), OP_THREE_PHASE_ACTIVE_POWER,
                                          refs3(v=("CH1", "CH3", "CH5"), i=("CH2", "CH4", "CH6")), None, {}),
             "ack", "unconfirmed_phase_pairing", ("phase_pairing", "voltage_reference")),
    Scenario("unknown-operation", _one(single_phase_world, "frobnicate", ["VA"]), "blocked", "invalid_calculated_operation"),
]


def _assert_settled(result, calc: bool):
    """Everything the preflight can decide is decided and clear. A stage-D (calculation-only) condition keeps the verdict pending."""
    if not calc:
        assert result.verdict == "valid", [(f.check_id, f.code, f.severity) for f in result.findings]
        return
    assert result.verdict == "additional_validation_required"
    assert [f.code for f in result.findings if f.severity in ("blocker", "acknowledgement_required")] == []
    assert [f.code for f in result.findings if f.severity == "pending"] == ["calculation_required"]


def _create_first_error(world, operation, inputs, parameters, kw):
    try:
        create(world, operation, inputs, parameters, **kw)
    except ImportServiceError as exc:
        return exc
    return None


@pytest.mark.parametrize("scenario", SCENARIOS, ids=[s.id for s in SCENARIOS])
def test_preflight_agrees_with_create(scenario):
    world, operation, inputs, parameters, kw = scenario.build()
    result = preflight(world, operation, inputs, parameters, **kw)
    error = _create_first_error(copy.copy(world), operation, inputs, parameters, kw)
    gating = [f for f in result.findings if f.severity in ("blocker", "acknowledgement_required")]

    if scenario.expect == "valid":
        _assert_settled(result, scenario.calc)
        assert error is None
        return

    assert error is not None, "Create accepted a configuration the preflight did not call valid"
    assert gating, "Create refused but the preflight reported nothing that gates it"
    assert gating[0].code == error.code, (gating[0].code, error.code)
    if scenario.expect == "blocked":
        assert result.verdict == "blocked"
        assert error.code == scenario.code
        return

    # Acknowledgement required: Create refuses without the flags; the preflight names every acknowledgement and their
    # digests make it valid; Create then succeeds with the corresponding flags.
    assert result.verdict == "acknowledgement_required"
    assert error.code == scenario.code
    wanted = [f.acknowledgement for f in result.findings if f.acknowledgement is not None]
    assert {a.id for a in wanted} == set(scenario.acks)
    assert all(a.state == ACK_REQUIRED for a in wanted)
    acked = preflight(world, operation, inputs, parameters, acks=[PreflightAcknowledgement(a.id, a.digest) for a in wanted], **kw)
    _assert_settled(acked, scenario.calc)
    assert all(f.acknowledgement.state == ACK_ACKNOWLEDGED for f in acked.findings if f.acknowledgement is not None)
    flags = {FLAG_FOR_ACK[a.id]: True for a in wanted}
    create(world, operation, inputs, parameters, **flags, **kw)
    assert len(world.calcs.list_for_workspace(WS)) == 1


def test_a_blocked_scenario_also_keeps_create_atomic():
    world, operation, inputs, parameters, kw = SCENARIOS[1].build()
    assert _create_first_error(world, operation, inputs, parameters, kw) is not None
    assert world.calcs.list_for_workspace(WS) == []


def test_duplicate_name_is_reported_when_a_name_is_supplied():
    world = single_phase_world()
    create(world, OP_ABSOLUTE_VALUE, [src("s1", "VA")], None, name="taken")
    result = preflight(world, OP_ABSOLUTE_VALUE, [src("s1", "VA")], name="taken")
    assert result.verdict == "blocked"
    assert [f.code for f in result.findings] == ["duplicate_calculated_channel_name"]
    assert preflight(world, OP_ABSOLUTE_VALUE, [src("s1", "VA")]).verdict == "valid"  # no name supplied: not assessed


# ----------------------------------------------------------------------------------------------------------------------
# C. Depth
# ----------------------------------------------------------------------------------------------------------------------
SAMPLE_READERS = ["timebases_aligned", "rms_recording_long_enough", "rms_sampling_dense_enough",
                  "values_all_finite", "check_rms_window_prerequisites"]


def _forbid_sample_readers(monkeypatch):
    def forbidden(*a, **k):
        raise AssertionError("a sample-reading validator ran at depth 'metadata'")
    for name in SAMPLE_READERS:
        monkeypatch.setattr(service, name, forbidden)
    monkeypatch.setattr(calculated_timing_service, "timebases_aligned", forbidden)
    real = service.classify_input_form

    def declared_only(declared, *args, **kwargs):
        # The form classification may run at metadata depth only when the declared form decides it (no detector, no samples).
        assert not service.form_requires_detector(declared), "the waveform-form detector ran at depth 'metadata'"
        return real(declared, *args, **kwargs)
    monkeypatch.setattr(service, "classify_input_form", declared_only)


@pytest.mark.parametrize("scenario", SCENARIOS, ids=[s.id for s in SCENARIOS])
def test_metadata_depth_never_reads_samples(scenario, monkeypatch):
    world, operation, inputs, parameters, kw = scenario.build()
    _forbid_sample_readers(monkeypatch)
    result = preflight(world, operation, inputs, parameters, depth=DEPTH_METADATA, **kw)
    assert result.samples_scanned == ()
    # D-5: never "valid" while a required sample-reading check is still outstanding.
    for outcome in result.checks:
        if outcome.reason == "samples_deferred":
            assert result.verdict != "valid"
            assert outcome.id in result.deferred_checks


def test_cross_recording_alignment_is_pending_at_metadata_depth_and_decided_at_samples_depth():
    world = _two_sources()
    inputs = [src("a", "VA"), src("b", "VA")]
    shallow = preflight(world, OP_ADDITION, inputs, depth=DEPTH_METADATA)
    assert shallow.verdict == "additional_validation_required"
    assert "alignment_samples" in shallow.deferred_checks
    deep = preflight(world, OP_ADDITION, inputs, depth=DEPTH_SAMPLES)
    assert deep.verdict == "valid" and "alignment_samples" in deep.samples_scanned

    offset = _two_sources(START + timedelta(seconds=1))
    # Same shape, different clocks: metadata equality (count, rate) does not substitute for the sample-coordinate comparison.
    assert preflight(offset, OP_ADDITION, inputs, depth=DEPTH_METADATA).verdict == "additional_validation_required"
    assert preflight(offset, OP_ADDITION, inputs, depth=DEPTH_SAMPLES).verdict == "blocked"


def test_same_recording_calculation_is_valid_at_metadata_depth_with_nothing_scanned():
    world = single_phase_world()
    result = preflight(world, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")], depth=DEPTH_METADATA)
    assert result.verdict == "valid" and result.samples_scanned == ()


def test_power_is_not_calculation_ready_until_the_sampling_checks_have_run():
    world = single_phase_world()
    shallow = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")], depth=DEPTH_METADATA)
    assert shallow.verdict == "additional_validation_required" and shallow.deferred_checks == ("power_sampling",)
    deep = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")], depth=DEPTH_SAMPLES)
    # DEC-227 (D-3c): the advisory-only detector also reads a bounded slice of each undeclared power input at samples depth.
    assert deep.verdict == "valid" and deep.samples_scanned == ("power_sampling", "power_input_form_detector")


def test_rms_form_detector_is_deferred_only_for_an_undeclared_form():
    world = _w_forms()
    declared = preflight(world, OP_RMS, [src("s1", "VB")], {"nominal_frequency_hz": 50.0}, depth=DEPTH_METADATA)
    undeclared = preflight(single_phase_world(), OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0}, depth=DEPTH_METADATA)
    assert "rms_input_form" not in declared.deferred_checks
    assert "rms_input_form" in undeclared.deferred_checks
    assert "rms_window" in declared.deferred_checks  # the window prerequisite always reads the time axis


def test_rocof_is_never_valid_because_the_window_fit_is_decided_only_by_the_calculation():
    # A 500 ms window does not fit a 500 ms record: only evaluating ROCOF can know (D-5: a required check not performed is never "valid").
    world = _freq_world()
    result = preflight(world, OP_ROCOF, [src("s1", "F")], {"window_ms": 500})
    assert result.verdict == "additional_validation_required"
    assert [(o.id, o.stage, o.status, o.reason) for o in result.checks if o.id == "rocof_window_fit"] == \
        [("rocof_window_fit", "D", "pending", "calculation_required")]
    assert result.calculation_time_conditions == ("rocof_insufficient_data",)
    assert _create_first_error(world, OP_ROCOF, [src("s1", "F")], {"window_ms": 500}, {}).code == "rocof_insufficient_data"
    assert [c.id for c in VALIDATION_CHECKS if c.calculation_only] == ["rocof_window_fit"]


def test_the_data_dependent_rocof_refusals_are_validation_not_calculation():
    # Too few valid samples, or a window shorter than two sampling intervals, is decided by the preflight at samples depth ...
    for builder, code in ((_w_few_samples, "rocof_insufficient_data"), (_w_slow_interval, "invalid_rocof_parameters")):
        world = builder()
        deep = preflight(world, OP_ROCOF, [src("s1", "F")], {"window_ms": 100}, depth=DEPTH_SAMPLES)
        assert deep.verdict == "blocked" and [f.code for f in deep.findings if f.severity == "blocker"] == [code]
        # ... and, at metadata depth, is reported as pending rather than skipped.
        shallow = preflight(world, OP_ROCOF, [src("s1", "F")], {"window_ms": 100}, depth=DEPTH_METADATA)
        assert "rocof_data" in shallow.deferred_checks and shallow.verdict == "additional_validation_required"


def test_rocof_acknowledgement_carries_the_backends_own_classification():
    undefined = preflight(_freq_world(UNDEFINED), OP_ROCOF, [src("s1", "F")], {"window_ms": 100})
    other = preflight(_freq_world("Voltage", "V"), OP_ROCOF, [src("s1", "F")], {"window_ms": 100})
    assert next(f for f in undefined.findings if f.acknowledgement).detail["status"] == "uncertain"
    assert next(f for f in other.findings if f.acknowledgement).detail["status"] == "not_frequency"


# ----------------------------------------------------------------------------------------------------------------------
# D. Read-only
# ----------------------------------------------------------------------------------------------------------------------
def _fingerprint(world: World):
    arrays = {}
    for s in world.sources.list_for_workspace(WS):
        frame = s.record.waveform_data
        arrays[s.metadata.source_id] = {c: frame[c].to_numpy().tobytes() for c in frame.columns}
    return arrays, [c.id for c in world.calcs.list_for_workspace(WS)]


@pytest.mark.parametrize("scenario", SCENARIOS, ids=[s.id for s in SCENARIOS])
def test_preflight_changes_nothing(scenario):
    world, operation, inputs, parameters, kw = scenario.build()
    before = _fingerprint(world)
    flags_before = {id(s): s.record.waveform_data["time"].to_numpy().flags.writeable for s in world.sources.list_for_workspace(WS)}
    preflight(world, operation, inputs, parameters, depth=DEPTH_SAMPLES, **kw)
    preflight(world, operation, inputs, parameters, depth=DEPTH_METADATA, **kw)
    assert _fingerprint(world) == before
    assert flags_before == {id(s): s.record.waveform_data["time"].to_numpy().flags.writeable for s in world.sources.list_for_workspace(WS)}


def test_preflight_does_not_copy_the_input_arrays():
    world = single_phase_world()
    s = world.sources.list_for_workspace(WS)[0]
    column = s.record.waveform_data["VA"].to_numpy()
    seen = {}
    original = service.rms_sampling_dense_enough

    def spy(time, hz):
        seen["time"] = time
        return original(time, hz)
    service.rms_sampling_dense_enough = spy
    try:
        preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")], depth=DEPTH_SAMPLES)
    finally:
        service.rms_sampling_dense_enough = original
    assert np.shares_memory(seen["time"], s.record.waveform_data["time"].to_numpy())
    assert np.array_equal(column, s.record.waveform_data["VA"].to_numpy())


# ----------------------------------------------------------------------------------------------------------------------
# E. Acknowledgement binding
# ----------------------------------------------------------------------------------------------------------------------
def _p3_generic(v=("CH1", "CH3", "CH5"), i=("CH2", "CH4", "CH6")):
    return World.of(three_phase_source(v=v, i=i)), refs3(v=v, i=i)


def _ack_digests(world, inputs, **kw):
    result = preflight(world, OP_THREE_PHASE_ACTIVE_POWER, inputs, **kw)
    return {f.acknowledgement.id: f.acknowledgement.digest for f in result.findings if f.acknowledgement is not None}


def test_acknowledgement_digest_is_stable_across_presentation_only_changes():
    world, inputs = _p3_generic()
    base = _ack_digests(world, inputs)
    again = _ack_digests(world, inputs, name="a different name", depth=DEPTH_METADATA,
                         draft={"session_id": "draft-9", "edit_version": 12})
    assert base == again and set(base) == {"phase_pairing", "voltage_reference"}
    a = preflight(world, OP_THREE_PHASE_ACTIVE_POWER, inputs)
    b = preflight(world, OP_THREE_PHASE_ACTIVE_POWER, inputs, name="x", draft={"edit_version": 3})
    assert a.configuration_digest == b.configuration_digest


def test_acknowledgement_is_invalidated_by_a_change_of_input_order():
    world, inputs = _p3_generic()
    base = _ack_digests(world, inputs)
    swapped = list(inputs)
    swapped[0], swapped[2] = swapped[2], swapped[0]
    assert _ack_digests(world, swapped)["phase_pairing"] != base["phase_pairing"]
    stale = preflight(world, OP_THREE_PHASE_ACTIVE_POWER, swapped,
                      acks=[PreflightAcknowledgement(k, d) for k, d in base.items()])
    assert stale.verdict == "acknowledgement_required"
    assert {f.acknowledgement.state for f in stale.findings if f.acknowledgement} == {ACK_STALE}


def test_acknowledgement_is_invalidated_by_a_change_of_timing_authority():
    t = time_axis()
    names_v, names_i = ("CH1", "CH3", "CH5"), ("CH2", "CH4", "CH6")
    world, inputs = _p3_generic()
    base = _ack_digests(world, inputs)
    shifted = World.of(three_phase_source(v=names_v, i=names_i, start=START + timedelta(seconds=5)))
    assert _ack_digests(shifted, inputs)["phase_pairing"] != base["phase_pairing"]


def test_rms_acknowledgement_is_bound_to_the_nominal_frequency_but_not_to_unrelated_parameters():
    world = _w_forms()
    inputs = [src("s1", "VA")]
    first = preflight(world, OP_RMS, inputs, {"nominal_frequency_hz": 50.0})
    ack = first.findings[0].acknowledgement
    assert ack.id == "rms_override" and ack.state == ACK_REQUIRED
    changed = preflight(world, OP_RMS, inputs, {"nominal_frequency_hz": 60.0})
    assert changed.findings[0].acknowledgement.digest != ack.digest
    extra = preflight(world, OP_RMS, inputs, {"nominal_frequency_hz": 50.0, "ignored": 1})
    assert extra.findings[0].acknowledgement.digest == ack.digest


def test_an_acknowledgement_for_the_wrong_configuration_is_reported_stale_not_accepted():
    world = _w_forms()
    result = preflight(world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0},
                       acks=[PreflightAcknowledgement("rms_override", "0" * 64)])
    assert result.verdict == "acknowledgement_required"
    assert result.findings[0].acknowledgement.state == ACK_STALE


# ----------------------------------------------------------------------------------------------------------------------
# F. Incomplete drafts
# ----------------------------------------------------------------------------------------------------------------------
def test_unassigned_slot_is_pending_not_an_error():
    world = single_phase_world()
    result = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), None])
    assert result.verdict == "additional_validation_required"
    assert [f.code for f in result.findings] == ["inputs_incomplete"]
    assert result.findings[0].detail == {"unassigned_slots": [1]}


def test_too_few_inputs_is_pending_and_too_many_is_blocked():
    world = single_phase_world()
    assert preflight(world, OP_ACTIVE_POWER, [src("s1", "VA")]).verdict == "additional_validation_required"
    assert preflight(world, OP_ABSOLUTE_VALUE, []).verdict == "additional_validation_required"
    assert preflight(world, OP_ABSOLUTE_VALUE, [src("s1", "VA"), src("s1", "VB")]).verdict == "blocked"


def test_missing_required_parameters_are_pending_but_create_still_refuses_them():
    world = single_phase_world()
    for operation, params in ((OP_MULTIPLY_CONSTANT, None), (OP_RMS, {})):
        result = preflight(world, operation, [src("s1", "VA")], params)
        assert result.verdict == "additional_validation_required"
        assert [f.code for f in result.findings if f.severity == "pending"] == ["parameter_required"]
        assert _create_first_error(world, operation, [src("s1", "VA")], params, {}) is not None


def test_an_input_that_does_not_exist_is_a_blocker_on_that_input():
    world = single_phase_world()
    result = preflight(world, OP_ADDITION, [src("s1", "VA"), src("s1", "NOPE")])
    assert result.verdict == "blocked"
    assert result.findings[0].code == "channel_not_found" and result.findings[0].input_index == 1


def test_undefined_power_input_type_is_an_advisory_not_a_blocker():
    result = preflight(_w_power_types(), OP_ACTIVE_POWER, [src("s1", "UA"), src("s1", "IA")])
    assert result.verdict == "valid"
    assert [(f.severity, f.code, f.input_index) for f in result.findings] == [("advisory", "input_type_undefined", 0)]


def test_facts_report_the_declared_waveform_form_without_judging_it():
    world = _w_forms()
    result = preflight(world, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")])
    forms = [i["waveform_form"] for i in result.facts["inputs"]]
    assert forms == [WAVEFORM_FORM_RMS, WAVEFORM_FORM_INSTANTANEOUS]
    assert result.verdict == "valid"  # Addition is not a power operation: DEC-227 (D-3) restricts only the P/Q/S inputs


def test_power_with_a_declared_rms_input_is_refused_by_the_preflight_and_create_after_d3():
    t = time_axis()
    world = World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0), form=WAVEFORM_FORM_RMS), "IA": Ch(sine(t, 10.0), "A", "Current")}))
    result = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert result.verdict == "blocked"
    assert [(f.severity, f.code, f.input_index) for f in result.findings if f.severity == "blocker"] == [("blocker", "invalid_power_input_waveform_form", 0)]
    with pytest.raises(ImportServiceError) as caught:
        create(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert caught.value.code == "invalid_power_input_waveform_form"  # DEC-227 (approved D-3); see test_power_waveform_form_policy.py


def test_the_detected_voltage_reference_is_reported_separately_from_the_engineers_confirmation():
    world = World.of(three_phase_source())
    auto = preflight(world, OP_THREE_PHASE_ACTIVE_POWER, refs3())
    assert auto.verdict == "valid"
    assert auto.facts["voltage_reference"]["reference"] == "line_to_ground" and auto.facts["voltage_reference"]["confirmed"] is False
    generic, inputs = _p3_generic()
    needs = preflight(generic, OP_THREE_PHASE_ACTIVE_POWER, inputs)
    finding = next(f for f in needs.findings if f.acknowledgement and f.acknowledgement.id == "voltage_reference")
    assert finding.detail["detected_reference"] is None and finding.detail["detection_reason"] == "no_recognizable_pattern"


def test_nominal_frequency_authority_is_part_of_the_evidence():
    world = single_phase_world()
    result = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    nf = result.facts["frequency_authority"]
    assert nf["status"] == "agreed" and nf["common_hz"] == 50.0 and nf["members"][0][0] == "s1"


# ----------------------------------------------------------------------------------------------------------------------
# F2. Calculated inputs, advisories
# ----------------------------------------------------------------------------------------------------------------------
def _sum_world():
    world = _two_sources()
    total = create(world, OP_ADDITION, [src("a", "VA"), src("b", "VA")], name="sum")
    return world, ChannelRef(kind="calculated", calculated_channel_id=total.id)


def test_a_calculated_input_spanning_recordings_is_a_sample_reading_resolution():
    world, ref = _sum_world()
    shallow = preflight(world, OP_ABSOLUTE_VALUE, [ref], depth=DEPTH_METADATA)
    assert shallow.verdict == "additional_validation_required" and shallow.deferred_checks == ("resolve_inputs",)
    assert shallow.samples_scanned == ()
    deep = preflight(world, OP_ABSOLUTE_VALUE, [ref], depth=DEPTH_SAMPLES)
    assert deep.verdict == "valid" and deep.samples_scanned == ("resolve_inputs",)


def test_metadata_depth_never_compares_time_arrays_even_for_calculated_inputs(monkeypatch):
    world, ref = _sum_world()
    _forbid_sample_readers(monkeypatch)
    result = preflight(world, OP_ABSOLUTE_VALUE, [ref], depth=DEPTH_METADATA)
    assert result.verdict == "additional_validation_required"


def test_a_calculated_input_from_one_recording_resolves_at_metadata_depth():
    world = single_phase_world()
    parent = create(world, OP_ADDITION, [src("s1", "VA"), src("s1", "VB")], name="sum")
    result = preflight(world, OP_ABSOLUTE_VALUE, [ChannelRef(kind="calculated", calculated_channel_id=parent.id)], depth=DEPTH_METADATA)
    assert result.verdict == "valid" and result.deferred_checks == ()


def test_a_calculated_input_whose_parent_timing_is_no_longer_compatible_is_blocked():
    world, ref = _sum_world()
    t = time_axis()
    world.sources.remove(WS, "b")
    world.sources.add(make_source("b", t, {"VA": Ch(sine(t))}, START + timedelta(seconds=1)))  # the recording clock was re-interpreted
    result = preflight(world, OP_ABSOLUTE_VALUE, [ref], depth=DEPTH_SAMPLES)
    assert result.verdict == "blocked"
    finding = result.findings[0]
    assert (finding.check_id, finding.code, finding.input_index) == ("resolve_inputs", "incompatible_time_base", 0)
    assert _create_first_error(world, OP_ABSOLUTE_VALUE, [ref], None, {}).code == "incompatible_time_base"


def test_an_unverified_calibration_is_an_advisory_exactly_as_create_admits_it():
    auth = PhysicalCalibrationAuthority(status=CALIBRATION_UNVERIFIED, reason="ben5k_calibration_unverified", transform_id="t")
    world = _w_cal(auth)
    result = preflight(world, OP_ABSOLUTE_VALUE, [src("s1", "VA")])
    assert result.verdict == "valid"
    assert [(f.severity, f.code, f.input_index) for f in result.findings] == [("advisory", "calibration_unverified", 0)]
    create(world, OP_ABSOLUTE_VALUE, [src("s1", "VA")])
    plain = preflight(_w_cal(None), OP_ABSOLUTE_VALUE, [src("s1", "VA")])
    assert plain.findings == ()  # not assessed: unchanged compatibility behaviour, no noise


def test_an_assumed_nominal_frequency_is_qualified_not_hidden():
    t = time_axis()
    world = World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0)), "IA": Ch(sine(t, 10.0), "A", "Current")}, nominal_frequency=None))
    result = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert result.verdict == "valid"
    assert [(f.severity, f.code) for f in result.findings] == [("advisory", "frequency_assumed_default")]
    declared = preflight(single_phase_world(), OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert declared.findings == ()


# ----------------------------------------------------------------------------------------------------------------------
# G. API
# ----------------------------------------------------------------------------------------------------------------------
@pytest.fixture
def client(settings):
    from fastapi.testclient import TestClient
    from app.main import create_app

    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


def _upload(client, comtrade_fixtures_dir, workspace="w-api"):
    cfg = (comtrade_fixtures_dir / "synth_ascii.cfg").read_bytes()
    dat = (comtrade_fixtures_dir / "synth_ascii.dat").read_bytes()
    resp = client.post(f"/api/v1/workspaces/{workspace}/sources",
                       files={"cfg_file": ("e.cfg", io.BytesIO(cfg), "application/octet-stream"),
                              "dat_file": ("e.dat", io.BytesIO(dat), "application/octet-stream")})
    assert resp.status_code == 201, resp.text
    return resp.json()["source_id"]


def test_api_preflight_reports_findings_echoes_the_draft_and_registers_nothing(client, comtrade_fixtures_dir):
    sid = _upload(client, comtrade_fixtures_dir)
    body = {"operation": "addition",
            "inputs": [{"kind": "source", "source_id": sid, "channel_name": "VA"}, {"kind": "source", "source_id": sid, "channel_name": "VB"}],
            "draft": {"session_id": "draft-1", "workspace_epoch": 4, "edit_version": 7, "request_generation": 2}}
    resp = client.post("/api/v1/workspaces/w-api/calculated-channels/preflight", json=body)
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["verdict"] == "valid" and data["depth"] == "metadata"
    assert data["draft"] == body["draft"]
    assert [c["id"] for c in data["checks"]][:2] == ["operation_arity", "null_policy"]
    assert len(data["configuration_digest"]) == 64 and len(data["evidence_digest"]) == 64
    assert client.get("/api/v1/workspaces/w-api/calculated-channels").json() == []


def test_api_preflight_blocker_has_a_typed_finding(client, comtrade_fixtures_dir):
    sid = _upload(client, comtrade_fixtures_dir)
    body = {"operation": "addition", "depth": "samples",
            "inputs": [{"kind": "source", "source_id": sid, "channel_name": "VA"}, {"kind": "source", "source_id": sid, "channel_name": "IA"}]}
    data = client.post("/api/v1/workspaces/w-api/calculated-channels/preflight", json=body).json()
    assert data["verdict"] == "blocked"
    blocker = next(f for f in data["findings"] if f["severity"] == "blocker")
    assert blocker["code"] == "incompatible_unit" and blocker["check_id"] == "units"
    create_resp = client.post("/api/v1/workspaces/w-api/calculated-channels", json={"name": "n", **{k: body[k] for k in ("operation", "inputs")}})
    assert create_resp.status_code == 400 and create_resp.json()["detail"]["code"] == "incompatible_unit"


def test_api_preflight_refuses_line_to_line_and_keeps_its_dedicated_readiness(client):
    resp = client.post("/api/v1/workspaces/w-api/calculated-channels/preflight", json={"operation": "line_to_line_voltage", "inputs": []})
    assert resp.status_code == 400 and resp.json()["detail"]["code"] == "dedicated_readiness_required"


def test_api_preflight_rejects_malformed_bodies(client):
    url = "/api/v1/workspaces/w-api/calculated-channels/preflight"
    assert client.post(url, json={"operation": "addition", "depth": "everything"}).status_code == 422
    assert client.post(url, json={"inputs": []}).status_code == 422
    assert client.post(url, json={"operation": "addition", "inputs": [{"kind": "source"}]}).status_code == 422


def test_api_openapi_lists_the_preflight_route(client):
    paths = client.get("/openapi.json").json()["paths"]
    assert "post" in paths["/api/v1/workspaces/{workspace_id}/calculated-channels/preflight"]
