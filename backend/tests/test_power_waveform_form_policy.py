"""DEC-227 (D-3): the power waveform-form eligibility policy, enforced by the shared validator.

The approved policy, for the single-phase and three-phase P/Q/S engines (the calculation itself is unchanged):

  * an authoritatively known instantaneous input stays eligible (subject to every existing check);
  * an authoritatively known RMS or magnitude input is a non-overridable blocker;
  * an unknown waveform form keeps its existing eligibility and needs no acknowledgement;
  * the detector is advisory only: it never blocks, never needs an acknowledgement, runs only in the preflight at samples depth and
    only for an undeclared form, and its cost is bounded by its own one-second slice.

Groups: A matrix (single/three-phase, every slot) with preflight and Create agreeing; B precedence (every configuration Create
already refused keeps its first code); C calculated and derived inputs; D detector advisories; E numerical evidence (the silent
zero the policy prevents, and unchanged valid results); F saved channels stay inspectable; G RMS display mode is a view only;
H the preflight reports findings against slot indexes.
"""

from __future__ import annotations

import io
import math

import numpy as np
import pytest

from app.domain.calculated_channel import (
    OP_ABSOLUTE_VALUE,
    OP_ACTIVE_POWER,
    OP_ADDITION,
    OP_APPARENT_POWER,
    OP_MULTIPLY_CONSTANT,
    OP_REACTIVE_POWER,
    OP_REVERSE_POLARITY,
    OP_RMS,
    OP_THREE_PHASE_ACTIVE_POWER,
    OP_THREE_PHASE_APPARENT_POWER,
    OP_THREE_PHASE_REACTIVE_POWER,
    CalculatedChannel,
    ChannelRef,
    evaluate_power_channel,
)
from app.domain.channel_classification import (
    WAVEFORM_FORM_INSTANTANEOUS,
    WAVEFORM_FORM_MAGNITUDE,
    WAVEFORM_FORM_RMS,
    WAVEFORM_FORM_UNKNOWN,
)
from app.domain.physical_calibration import CALIBRATION_INVALID, CALIBRATION_UNVERIFIED, PhysicalCalibrationAuthority
from app.domain import rms_detector
from app.services.calculated_channel_preflight import DEPTH_METADATA, DEPTH_SAMPLES
from app.services.calculated_channel_service import VALIDATION_CHECKS
from app.services.errors import ImportServiceError, InvalidPowerInputWaveformFormError
from datetime import datetime, timezone

from tests.test_calculated_channel_preflight import (
    F0,
    FS,
    START,
    WS,
    Ch,
    World,
    create,
    make_source,
    preflight,
    refs3,
    sine,
    src,
    time_axis,
)

CODE = "invalid_power_input_waveform_form"
SINGLE_OPERATIONS = (OP_ACTIVE_POWER, OP_REACTIVE_POWER, OP_APPARENT_POWER)
THREE_PHASE_OPERATIONS = (OP_THREE_PHASE_ACTIVE_POWER, OP_THREE_PHASE_REACTIVE_POWER, OP_THREE_PHASE_APPARENT_POWER)
BLOCKED_FORMS = (WAVEFORM_FORM_RMS, WAVEFORM_FORM_MAGNITUDE)


def single_world(v_form=WAVEFORM_FORM_UNKNOWN, i_form=WAVEFORM_FORM_UNKNOWN) -> World:
    t = time_axis()
    return World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0), form=v_form),
                                         "IA": Ch(sine(t, 10.0, -30.0), "A", "Current", form=i_form)}))


def three_world(forms: dict[str, str] | None = None) -> World:
    forms = forms or {}
    t = time_axis()
    channels: dict[str, Ch] = {}
    for name, phase in zip(("VR", "VY", "VB"), (0.0, -120.0, -240.0)):
        channels[name] = Ch(sine(t, 1000.0, phase), form=forms.get(name, WAVEFORM_FORM_UNKNOWN))
    for name, phase in zip(("IR", "IY", "IB"), (-30.0, -150.0, -270.0)):
        channels[name] = Ch(sine(t, 100.0, phase), "A", "Current", form=forms.get(name, WAVEFORM_FORM_UNKNOWN))
    return World.of(make_source("s1", t, channels))


def blocker_of(result):
    found = [f for f in result.findings if f.severity == "blocker"]
    return found[0] if found else None


def create_error(world, operation, inputs, parameters=None):
    with pytest.raises(ImportServiceError) as caught:
        create(world, operation, inputs, parameters, name="refused")
    return caught.value


# ----------------------------------------------------------------------------------------------------------------------
# A. Matrix: preflight and Create agree
# ----------------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("operation", SINGLE_OPERATIONS)
@pytest.mark.parametrize("form", BLOCKED_FORMS)
@pytest.mark.parametrize("slot", [0, 1])
def test_single_phase_known_rms_or_magnitude_input_is_a_non_overridable_blocker(operation, form, slot):
    world = single_world(v_form=form if slot == 0 else WAVEFORM_FORM_INSTANTANEOUS,
                         i_form=form if slot == 1 else WAVEFORM_FORM_INSTANTANEOUS)
    inputs = [src("s1", "VA"), src("s1", "IA")]
    for depth in (DEPTH_METADATA, DEPTH_SAMPLES):
        result = preflight(world, operation, inputs, depth=depth)
        finding = blocker_of(result)
        assert result.verdict == "blocked" and finding is not None, depth
        assert finding.code == CODE and finding.check_id == "power_input_form" and finding.input_index == slot
        assert finding.acknowledgement is None
        assert "instantaneous" in finding.message and "RMS or magnitude" in finding.message
    error = create_error(world, operation, inputs)
    assert isinstance(error, InvalidPowerInputWaveformFormError) and error.code == CODE and error.input_index == slot
    assert error.message == finding.message  # one authority, one message
    assert world.calcs.list_for_workspace(WS) == []


@pytest.mark.parametrize("operation", THREE_PHASE_OPERATIONS)
@pytest.mark.parametrize("form", BLOCKED_FORMS)
@pytest.mark.parametrize("slot", range(6))
def test_three_phase_known_rms_or_magnitude_input_is_a_non_overridable_blocker(operation, form, slot):
    name = ("VR", "IR", "VY", "IY", "VB", "IB")[slot]
    world = three_world({name: form})
    inputs = refs3()
    result = preflight(world, operation, inputs, depth=DEPTH_METADATA)
    finding = next(f for f in result.findings if f.code == CODE)
    assert result.verdict == "blocked" and finding.severity == "blocker" and finding.input_index == slot
    assert finding.check_id == "p3_input_form" and finding.acknowledgement is None
    assert f"Input {slot + 1} (" in finding.message
    error = create_error(world, operation, inputs)
    assert error.code == CODE and error.input_index == slot and error.message == finding.message


@pytest.mark.parametrize("operation", SINGLE_OPERATIONS)
def test_known_instantaneous_inputs_stay_eligible(operation):
    world = single_world(WAVEFORM_FORM_INSTANTANEOUS, WAVEFORM_FORM_INSTANTANEOUS)
    inputs = [src("s1", "VA"), src("s1", "IA")]
    result = preflight(world, operation, inputs)
    assert result.verdict == "valid" and result.findings == ()
    assert create(world, operation, inputs).operation == operation


@pytest.mark.parametrize("operation", THREE_PHASE_OPERATIONS)
def test_three_phase_known_instantaneous_inputs_stay_eligible(operation):
    world = three_world({n: WAVEFORM_FORM_INSTANTANEOUS for n in ("VR", "VY", "VB", "IR", "IY", "IB")})
    result = preflight(world, operation, refs3())
    assert result.verdict == "valid" and result.findings == ()
    create(world, operation, refs3())


@pytest.mark.parametrize("operation", SINGLE_OPERATIONS)
def test_unknown_waveform_form_keeps_its_existing_eligibility_and_needs_no_acknowledgement(operation):
    world = single_world()
    inputs = [src("s1", "VA"), src("s1", "IA")]
    for depth in (DEPTH_METADATA, DEPTH_SAMPLES):
        result = preflight(world, operation, inputs, depth=depth)
        assert not [f for f in result.findings if f.acknowledgement is not None or f.severity in ("blocker", "acknowledgement_required")]
    assert preflight(world, operation, inputs).verdict == "valid"
    create(world, operation, inputs)


def test_the_form_checks_are_metadata_only_and_never_run_the_detector(monkeypatch):
    def boom(*args, **kwargs):  # pragma: no cover - the assertion is that it is never reached
        raise AssertionError("the waveform-form detector ran in a blocking path")
    monkeypatch.setattr(rms_detector, "classify_waveform_form", boom)
    import app.domain.rms_prerequisites as shared
    monkeypatch.setattr(shared, "classify_waveform_form", boom)
    world = single_world(WAVEFORM_FORM_RMS, WAVEFORM_FORM_INSTANTANEOUS)
    # Declared forms decide at metadata depth, with no sample read and no detector.
    assert preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")], depth=DEPTH_METADATA).verdict == "blocked"
    for check in VALIDATION_CHECKS:
        if check.id in ("power_input_form", "p3_input_form"):
            assert check.stage == "B" and check.needs == ("resolve_inputs",)
            assert check.reads_samples(None) is False


def test_the_policy_changes_no_calculation_only_input_eligibility():
    # The only two new checks; every other check id and order is untouched.
    ids = [c.id for c in VALIDATION_CHECKS]
    assert ids.index("power_input_form") == ids.index("dependency_cycle") + 1 and ids[-4:-2] == ["power_input_form", "p3_input_form"]


# ----------------------------------------------------------------------------------------------------------------------
# B. Precedence: what Create already refused keeps its first error code
# ----------------------------------------------------------------------------------------------------------------------
def test_an_existing_refusal_keeps_its_first_code_when_the_form_is_also_known_rms():
    t = time_axis()
    world = World.of(make_source("s1", t, {
        "VA": Ch(sine(t, 1000.0), form=WAVEFORM_FORM_RMS), "IA": Ch(sine(t, 10.0), "A", "Current", form=WAVEFORM_FORM_RMS),
        "FR": Ch(np.full(t.size, 50.0), "Hz", "Frequency"), "XV": Ch(sine(t, 1000.0), "furlong", "Voltage", form=WAVEFORM_FORM_RMS)}))
    # Wrong engineering type in the voltage slot: the type check was first before D-3 and still is.
    wrong_type = [src("s1", "FR"), src("s1", "IA")]
    assert create_error(world, OP_ACTIVE_POWER, wrong_type).code == "invalid_power_input_type"
    assert blocker_of(preflight(world, OP_ACTIVE_POWER, wrong_type)).code == "invalid_power_input_type"
    # Unsupported unit: the unit check was first and still is.
    bad_unit = [src("s1", "XV"), src("s1", "IA")]
    assert create_error(world, OP_ACTIVE_POWER, bad_unit).code == "invalid_power_input_unit"
    # A recording too short for one phasor window: the sampling check precedes the form check.
    short = np.arange(10, dtype=float) / FS
    world2 = World.of(make_source("s1", short, {"VA": Ch(sine(short, 1000.0), form=WAVEFORM_FORM_RMS),
                                               "IA": Ch(sine(short, 10.0), "A", "Current")}))
    assert create_error(world2, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")]).code == "rms_recording_too_short"


def test_the_invalid_calibration_gate_keeps_precedence_over_the_form_check():
    invalid = PhysicalCalibrationAuthority(status=CALIBRATION_INVALID, reason="x", transform_id="t")
    t = time_axis()
    world = World.of(make_source("s1", t, {"VA": Ch(sine(t, 1000.0), form=WAVEFORM_FORM_RMS, authority=invalid),
                                          "IA": Ch(sine(t, 10.0), "A", "Current")}))
    first = create_error(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert first.code != CODE


def test_a_configuration_still_needing_an_acknowledgement_also_reports_the_form_blocker():
    world = three_world({"IY": WAVEFORM_FORM_RMS})
    # A generic (unnamed) voltage set needs the voltage-reference acknowledgement; the independent form blocker is still reported.
    t = time_axis()
    generic = World.of(make_source("s1", t, {
        "CH1": Ch(sine(t, 1000.0)), "CH2": Ch(sine(t, 100.0, -30.0), "A", "Current", form=WAVEFORM_FORM_RMS),
        "CH3": Ch(sine(t, 1000.0, -120.0)), "CH4": Ch(sine(t, 100.0, -150.0), "A", "Current"),
        "CH5": Ch(sine(t, 1000.0, -240.0)), "CH6": Ch(sine(t, 100.0, -270.0), "A", "Current")}))
    inputs = [src("s1", n) for n in ("CH1", "CH2", "CH3", "CH4", "CH5", "CH6")]
    result = preflight(generic, OP_THREE_PHASE_ACTIVE_POWER, inputs, depth=DEPTH_METADATA)
    codes = {f.code for f in result.findings if f.severity in ("blocker", "acknowledgement_required")}
    assert CODE in codes and result.verdict == "blocked"
    assert world is not None


# ----------------------------------------------------------------------------------------------------------------------
# C. Calculated and derived inputs
# ----------------------------------------------------------------------------------------------------------------------
def _calc_world() -> World:
    t = time_axis()
    return World.of(make_source("s1", t, {
        "VA": Ch(sine(t, 1000.0), form=WAVEFORM_FORM_INSTANTANEOUS), "VB": Ch(sine(t, 1000.0, -120.0), form=WAVEFORM_FORM_INSTANTANEOUS),
        "IA": Ch(sine(t, 10.0, -30.0), "A", "Current", form=WAVEFORM_FORM_INSTANTANEOUS)}))


def _ref(channel) -> ChannelRef:
    return ChannelRef(kind="calculated", calculated_channel_id=channel.id)


def test_an_rms_calculated_channel_is_an_authoritatively_incompatible_power_input():
    world = _calc_world()
    rms = create(world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0})
    assert rms.waveform_form == WAVEFORM_FORM_RMS
    result = preflight(world, OP_ACTIVE_POWER, [_ref(rms), src("s1", "IA")])
    assert blocker_of(result).code == CODE and blocker_of(result).input_index == 0
    assert create_error(world, OP_ACTIVE_POWER, [_ref(rms), src("s1", "IA")]).code == CODE
    # A calculated input is named by its saved name, never by its internal identifier.
    assert f"'{rms.name}'" in blocker_of(result).message and rms.id not in blocker_of(result).message
    assert "instantaneous voltage samples; choose the instantaneous voltage channel." in blocker_of(result).message   # the slot wording is intact


def test_form_passes_through_reverse_polarity_and_multiplication_and_unanimous_arithmetic():
    world = _calc_world()
    rms_a = create(world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0}, name="rms-a")
    rms_b = create(world, OP_RMS, [src("s1", "VB")], {"nominal_frequency_hz": 50.0}, name="rms-b")
    negated = create(world, OP_REVERSE_POLARITY, [_ref(rms_a)], name="neg")
    scaled = create(world, OP_MULTIPLY_CONSTANT, [_ref(rms_a)], {"constant": 2.0}, name="scaled")
    summed = create(world, OP_ADDITION, [_ref(rms_a), _ref(rms_b)], name="sum")
    for derived in (negated, scaled, summed):
        assert derived.waveform_form == WAVEFORM_FORM_RMS, derived.name
        assert blocker_of(preflight(world, OP_ACTIVE_POWER, [_ref(derived), src("s1", "IA")])).code == CODE, derived.name


def test_a_descendant_whose_form_cannot_be_established_keeps_unknown_and_stays_eligible():
    world = _calc_world()
    rms_a = create(world, OP_RMS, [src("s1", "VA")], {"nominal_frequency_hz": 50.0}, name="rms-a")
    mixed = create(world, OP_ADDITION, [_ref(rms_a), src("s1", "VB")], name="mixed")     # RMS + instantaneous: not unanimous
    absolute = create(world, OP_ABSOLUTE_VALUE, [_ref(rms_a)], name="abs")                 # authority lost
    for derived in (mixed, absolute):
        assert derived.waveform_form == WAVEFORM_FORM_UNKNOWN, derived.name
        result = preflight(world, OP_ACTIVE_POWER, [_ref(derived), src("s1", "IA")], depth=DEPTH_METADATA)
        assert blocker_of(result) is None and result.verdict == "additional_validation_required", derived.name  # only the sample checks pend
        assert not [f for f in result.findings if f.severity == "acknowledgement_required"]


def test_an_instantaneous_unary_descendant_stays_instantaneous_and_eligible():
    world = _calc_world()
    scaled = create(world, OP_MULTIPLY_CONSTANT, [src("s1", "VA")], {"constant": 0.5}, name="half")
    assert scaled.waveform_form == WAVEFORM_FORM_INSTANTANEOUS
    assert preflight(world, OP_ACTIVE_POWER, [_ref(scaled), src("s1", "IA")]).verdict == "valid"


def test_a_power_output_is_refused_by_the_existing_type_check_before_any_form_rule():
    world = _calc_world()
    power = create(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")], name="p")
    assert create_error(world, OP_ACTIVE_POWER, [_ref(power), src("s1", "IA")]).code == "invalid_power_input_type"


# ----------------------------------------------------------------------------------------------------------------------
# D. Detector: advisory only, bounded
# ----------------------------------------------------------------------------------------------------------------------
def _undeclared_world(values_fn) -> World:
    t = time_axis(1.0)
    return World.of(make_source("s1", t, {"VA": Ch(values_fn(t)), "IA": Ch(sine(t, 10.0, -30.0), "A", "Current")}))


def test_an_undeclared_instantaneous_waveform_yields_no_finding():
    world = _undeclared_world(lambda t: sine(t, 1000.0))
    result = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert result.verdict == "valid" and result.findings == ()
    assert "power_input_form_detector" in result.samples_scanned


def test_a_detector_uncertain_result_is_advisory_and_never_rejects_or_needs_acknowledgement():
    world = _undeclared_world(lambda t: np.abs(sine(t, 1000.0)))         # a rectified sine: the detector is uncertain
    inputs = [src("s1", "VA"), src("s1", "IA")]
    result = preflight(world, OP_ACTIVE_POWER, inputs)
    assert result.verdict == "valid"
    advisory = [f for f in result.findings if f.code.startswith("input_form_")]
    assert [(f.severity, f.code, f.input_index, f.acknowledgement) for f in advisory] == [("advisory", "input_form_unconfirmed", 0, None)]
    create(world, OP_ACTIVE_POWER, inputs)      # Create is unchanged for an undeclared form


def test_a_detector_likely_rms_result_is_advisory_only():
    # A steady series (what a real RMS channel looks like): the detector votes magnitude/RMS.
    world = _undeclared_world(lambda t: np.full(t.size, 707.0))
    result = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    codes = [(f.severity, f.code, f.input_index) for f in result.findings if f.code.startswith("input_form_")]
    assert codes == [("advisory", "input_form_looks_rms", 0)]
    assert result.verdict == "valid" and not [f for f in result.findings if f.severity != "advisory"]
    create(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])


def test_the_detector_runs_only_at_samples_depth_and_only_for_an_undeclared_form(monkeypatch):
    calls = []
    real = rms_detector.classify_waveform_form

    def counting(time, values, hz):
        calls.append(values.shape[0])
        return real(time, values, hz)
    import app.domain.rms_prerequisites as shared
    monkeypatch.setattr(shared, "classify_waveform_form", counting)
    world = single_world(WAVEFORM_FORM_UNKNOWN, WAVEFORM_FORM_INSTANTANEOUS)
    inputs = [src("s1", "VA"), src("s1", "IA")]
    preflight(world, OP_ACTIVE_POWER, inputs, depth=DEPTH_METADATA)
    assert calls == []
    preflight(world, OP_ACTIVE_POWER, inputs, depth=DEPTH_SAMPLES)
    assert len(calls) == 1                       # one undeclared input; the declared one is never classified
    create(world, OP_ACTIVE_POWER, inputs)
    assert len(calls) == 1                       # Create never runs the detector for power


def test_the_detector_is_not_run_when_a_blocker_exists():
    world = single_world(WAVEFORM_FORM_RMS, WAVEFORM_FORM_UNKNOWN)
    result = preflight(world, OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert result.verdict == "blocked" and "power_input_form_detector" not in result.samples_scanned


def test_the_detector_reads_a_bounded_slice_whatever_the_record_length():
    assert rms_detector.MAX_SLICE_SECONDS == 1.0
    long_t = np.arange(int(FS * 120)) / FS            # two minutes, 600,000 samples
    values = sine(long_t, 1000.0)
    sliced_t, sliced_v = rms_detector._representative_slice(long_t, values, rms_detector.MAX_SLICE_SECONDS)
    assert sliced_t.shape[0] <= int(FS * rms_detector.MAX_SLICE_SECONDS) + 1
    assert np.shares_memory(sliced_v, values)          # a view, not a copy


# ----------------------------------------------------------------------------------------------------------------------
# E. Numerical evidence
# ----------------------------------------------------------------------------------------------------------------------
def _rms_series(t: np.ndarray, rms: float) -> np.ndarray:
    return np.full(t.size, rms)


def test_the_silent_zero_that_the_policy_prevents():
    """Stage 1 evidence, retained: the engine itself returns exactly zero for RMS-magnitude inputs (no error, no warning)."""
    t = time_axis()
    v_rms, i_rms = 1000.0 / math.sqrt(2), 100.0 / math.sqrt(2)
    zero = evaluate_power_channel(OP_ACTIVE_POWER, t, _rms_series(t, v_rms), 1.0, _rms_series(t, i_rms), 1.0, F0)
    finite = zero[np.isfinite(zero)]
    # Numerically zero (~1e-31 MW, floating-point residue), against 0.0433 MW for the same quantity as instantaneous waveforms.
    assert finite.size > 0 and np.max(np.abs(finite)) < 1e-12
    # The same physical quantity as instantaneous waveforms is non-zero.
    real_p = evaluate_power_channel(OP_ACTIVE_POWER, t, sine(t, 1000.0), 1.0, sine(t, 100.0, -30.0), 1.0, F0)
    assert abs(real_p[np.isfinite(real_p)][-1]) > 0.04
    # The approved policy: that input combination cannot be accepted for a new calculation.
    world = World.of(make_source("s1", t, {"VA": Ch(_rms_series(t, v_rms), form=WAVEFORM_FORM_RMS),
                                          "IA": Ch(_rms_series(t, i_rms), "A", "Current", form=WAVEFORM_FORM_RMS)}))
    inputs = [src("s1", "VA"), src("s1", "IA")]
    assert preflight(world, OP_ACTIVE_POWER, inputs).verdict == "blocked"
    assert create_error(world, OP_ACTIVE_POWER, inputs).code == CODE


@pytest.mark.parametrize("operation,oracle", [
    (OP_ACTIVE_POWER, lambda vp, ip, phi: vp * ip / 2 * math.cos(phi)),
    (OP_REACTIVE_POWER, lambda vp, ip, phi: vp * ip / 2 * math.sin(phi)),
    (OP_APPARENT_POWER, lambda vp, ip, phi: vp * ip / 2),
])
def test_valid_instantaneous_input_results_are_numerically_unchanged(operation, oracle):
    """Independent oracle (closed form, nothing imported from the code under test): with V = Vp sin(wt) and I = Ip sin(wt - phi),
    P = VpIp/2 cos(phi), Q = VpIp/2 sin(phi), |S| = VpIp/2, in MW/Mvar/MVA after the unit scaling."""
    vp, ip, phi = 1000.0, 10.0, math.radians(30.0)
    world = single_world(WAVEFORM_FORM_INSTANTANEOUS, WAVEFORM_FORM_INSTANTANEOUS)
    channel = create(world, operation, [src("s1", "VA"), src("s1", "IA")])
    steady = channel.values[np.isfinite(channel.values)][-50:]
    assert np.allclose(steady, oracle(vp, ip, phi) / 1e6, rtol=1e-6, atol=1e-12)


@pytest.mark.parametrize("operation,oracle", [
    (OP_THREE_PHASE_ACTIVE_POWER, lambda vp, ip, phi: 3 * vp * ip / 2 * math.cos(phi)),
    (OP_THREE_PHASE_REACTIVE_POWER, lambda vp, ip, phi: 3 * vp * ip / 2 * math.sin(phi)),
    (OP_THREE_PHASE_APPARENT_POWER, lambda vp, ip, phi: 3 * vp * ip / 2),
])
def test_valid_three_phase_instantaneous_results_are_numerically_unchanged(operation, oracle):
    vp, ip, phi = 1000.0, 100.0, math.radians(30.0)
    world = three_world({n: WAVEFORM_FORM_INSTANTANEOUS for n in ("VR", "VY", "VB", "IR", "IY", "IB")})
    channel = create(world, operation, refs3())
    steady = channel.values[np.isfinite(channel.values)][-50:]
    assert np.allclose(steady, oracle(vp, ip, phi) / 1e6, rtol=1e-6, atol=1e-12)


def test_the_unknown_form_result_is_identical_to_the_declared_instantaneous_result():
    declared = create(single_world(WAVEFORM_FORM_INSTANTANEOUS, WAVEFORM_FORM_INSTANTANEOUS), OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    unknown = create(single_world(), OP_ACTIVE_POWER, [src("s1", "VA"), src("s1", "IA")])
    assert np.array_equal(declared.values, unknown.values, equal_nan=True)


# ----------------------------------------------------------------------------------------------------------------------
# F/G. API: legacy Create message, saved channels stay inspectable, RMS display mode is a view only
# ----------------------------------------------------------------------------------------------------------------------
@pytest.fixture
def client(settings):
    from fastapi.testclient import TestClient
    from app.main import create_app

    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


def _install(client, world: World) -> None:
    for active in world.sources.list_for_workspace(WS):
        client.app.state.workspace_registry.add(active)


def _inputs_json(*names):
    return [{"kind": "source", "source_id": "s1", "channel_name": n} for n in names]


def test_legacy_create_returns_a_plain_language_error_through_its_established_error_path(client):
    _install(client, single_world(WAVEFORM_FORM_RMS, WAVEFORM_FORM_INSTANTANEOUS))
    response = client.post(f"/api/v1/workspaces/{WS}/calculated-channels",
                           json={"name": "p", "operation": "active_power", "inputs": _inputs_json("VA", "IA")})
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert detail["code"] == CODE
    # The legacy builder shows detail.message verbatim: it must read on its own and carry no internal code.
    assert "RMS or magnitude" in detail["message"] and "instantaneous" in detail["message"]
    assert CODE not in detail["message"] and "_" not in detail["message"].replace("VA", "")
    assert client.get(f"/api/v1/workspaces/{WS}/calculated-channels").json() == []


def test_preflight_and_create_agree_over_the_api(client):
    _install(client, single_world(WAVEFORM_FORM_RMS, WAVEFORM_FORM_INSTANTANEOUS))
    body = {"operation": "active_power", "inputs": _inputs_json("VA", "IA"), "depth": "samples"}
    data = client.post(f"/api/v1/workspaces/{WS}/calculated-channels/preflight", json=body).json()
    blocker = next(f for f in data["findings"] if f["severity"] == "blocker")
    created = client.post(f"/api/v1/workspaces/{WS}/calculated-channels", json={"name": "p", **{k: body[k] for k in ("operation", "inputs")}})
    assert data["verdict"] == "blocked" and blocker["code"] == created.json()["detail"]["code"] == CODE
    assert blocker["message"] == created.json()["detail"]["message"] and blocker["input_index"] == 0


def test_an_existing_saved_channel_made_from_now_blocked_inputs_stays_inspectable(client):
    world = single_world(WAVEFORM_FORM_RMS, WAVEFORM_FORM_RMS)
    _install(client, world)
    t = time_axis()
    saved = CalculatedChannel(
        id="calc-saved", workspace_id=WS, name="Historic P", unit="MW", operation=OP_ACTIVE_POWER,
        inputs=[src("s1", "VA"), src("s1", "IA")], parameters={}, dependency_ids=[], reference_source_id="s1", time=t,
        values=np.zeros(t.size), created_at=datetime(2026, 1, 1, tzinfo=timezone.utc))
    client.app.state.calculated_channel_registry.add(saved)
    base = f"/api/v1/workspaces/{WS}/calculated-channels"
    listed = client.get(base).json()
    assert [c["id"] for c in listed] == ["calc-saved"] and listed[0]["operation"] == "active_power"
    assert listed[0]["inputs"][0]["channel_name"] == "VA"
    assert client.get(f"{base}/calc-saved/waveform").status_code == 200
    # The restriction applies to new attempts only: the same inputs are refused now, and the saved channel is untouched.
    refused = client.post(base, json={"name": "again", "operation": "active_power", "inputs": _inputs_json("VA", "IA")})
    assert refused.status_code == 400 and refused.json()["detail"]["code"] == CODE
    assert [c["id"] for c in client.get(base).json()] == ["calc-saved"]
    assert client.app.state.calculated_channel_registry.get(WS, "calc-saved").values.tolist() == [0.0] * t.size


def test_displaying_a_native_instantaneous_channel_as_rms_does_not_make_it_ineligible(client):
    """RMS Waveform Display is a view-only representation (`value_representation=rms` on the read endpoints). It changes no channel
    property and is not part of the preflight contract, so a native instantaneous channel stays eligible after it is displayed so."""
    from app.schemas.calculated_channel_preflight import CalculatedChannelPreflightRequest
    assert not {"value_representation", "display", "display_mode"} & set(CalculatedChannelPreflightRequest.model_fields)
    world = single_world(WAVEFORM_FORM_INSTANTANEOUS, WAVEFORM_FORM_INSTANTANEOUS)
    _install(client, world)
    base = f"/api/v1/workspaces/{WS}"
    body = {"operation": "active_power", "inputs": _inputs_json("VA", "IA"), "depth": "samples"}
    before = client.post(f"{base}/calculated-channels/preflight", json=body).json()
    for channel in ("VA", "IA"):
        shown = client.get(f"{base}/sources/s1/waveform", params={"channel_name": channel, "value_representation": "rms"})
        assert shown.status_code == 200, shown.text
    after = client.post(f"{base}/calculated-channels/preflight", json=body).json()
    assert before["verdict"] == after["verdict"] == "valid"
    assert before["configuration_digest"] == after["configuration_digest"] and before["evidence_digest"] == after["evidence_digest"]
    assert [i["waveform_form"] for i in after["facts"]["inputs"]] == [WAVEFORM_FORM_INSTANTANEOUS] * 2
    created = client.post(f"{base}/calculated-channels", json={"name": "p", "operation": "active_power", "inputs": _inputs_json("VA", "IA")})
    assert created.status_code == 201, created.text


# ----------------------------------------------------------------------------------------------------------------------
# H. Findings speak in slot indexes (a Stage 1 correction)
# ----------------------------------------------------------------------------------------------------------------------
def test_findings_on_a_draft_with_a_gap_are_reported_against_the_slot_not_the_compacted_position():
    unverified = PhysicalCalibrationAuthority(status=CALIBRATION_UNVERIFIED, reason="ben5k_calibration_unverified", transform_id="t")
    t = time_axis()
    channels = {}
    for name, phase in zip(("VR", "VY", "VB"), (0.0, -120.0, -240.0)):
        channels[name] = Ch(sine(t, 1000.0, phase))
    for name, phase in zip(("IR", "IY", "IB"), (-30.0, -150.0, -270.0)):
        channels[name] = Ch(sine(t, 100.0, phase), "A", "Current", authority=unverified if name == "IR" else None)
    world = World.of(make_source("s1", t, channels))
    # Slot 0 (V1) is still empty; the Unverified current sits in slot 1 (I1).
    inputs = [None, src("s1", "IR"), src("s1", "VY"), src("s1", "IY"), src("s1", "VB"), src("s1", "IB")]
    result = preflight(world, OP_THREE_PHASE_ACTIVE_POWER, inputs, depth=DEPTH_METADATA)
    advisory = next(f for f in result.findings if f.code == "calibration_unverified")
    assert advisory.input_index == 1
    assert [i["index"] for i in result.facts["inputs"]] == [0, 1, 2, 3, 4, 5] and result.facts["inputs"][0]["assigned"] is False

