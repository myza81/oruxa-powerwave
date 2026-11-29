"""RMS Waveform Toggle R1 -- the pure display-eligibility decision (`app.domain.rms_display_eligibility`).

Pins the approved first-failure precedence, the supported and unsupported quantities, that nothing already RMS or magnitude is converted
again, that the samples are read only when step 5 is reached and the detector only when no form is declared, and that the module is pure.
"""

from __future__ import annotations

import ast
from pathlib import Path

import numpy as np
import pytest

import app.domain.rms_prerequisites as shared
from app.domain.channel_classification import (
    CURRENT,
    FREQUENCY,
    POWER,
    ROCOF,
    UNDEFINED,
    VOLTAGE,
    WAVEFORM_FORM_INSTANTANEOUS,
    WAVEFORM_FORM_MAGNITUDE,
    WAVEFORM_FORM_RMS,
    WAVEFORM_FORM_UNKNOWN,
)
from app.domain.nominal_frequency import ORIGIN_ASSUMED_DEFAULT, ORIGIN_MANUAL, ORIGIN_RECORDING_METADATA, ORIGIN_UNUSABLE
from app.domain.rms_display_eligibility import (
    REASON_MESSAGES,
    CalibrationOutcome,
    FrequencyFacts,
    RmsDisplayFacts,
    RmsDisplayReason,
    decide_rms_display_eligibility,
    unresolved,
)

DOMAIN_FILE = Path(__file__).resolve().parents[1] / "app" / "domain" / "rms_display_eligibility.py"
R = RmsDisplayReason

GOOD_FREQUENCY = FrequencyFacts(hz=50.0, origin=ORIGIN_RECORDING_METADATA, revision=0)
FS = 5000.0
T = np.arange(int(3.0 * FS)) / FS
SINE = 141.4 * np.sin(2 * np.pi * 50.0 * T)


def facts(**kw) -> RmsDisplayFacts:
    base = dict(engineering_type=VOLTAGE, engineering_quantity_is_angle=False, declared_waveform_form=WAVEFORM_FORM_UNKNOWN,
                calibration=CalibrationOutcome.OK, frequency=GOOD_FREQUENCY, stale=False)
    base.update(kw)
    return RmsDisplayFacts(**base)


class Samples:
    """A `load_samples` that records how often it is asked."""

    def __init__(self, time=T, values=SINE):
        self.calls, self._pair = 0, (time, values)

    def __call__(self):
        self.calls += 1
        return self._pair


@pytest.fixture()
def detector_calls(monkeypatch):
    calls = []
    real = shared.classify_waveform_form
    monkeypatch.setattr(shared, "classify_waveform_form", lambda *a, **k: calls.append(a) or real(*a, **k))
    return calls


class TestSupportedAndUnsupportedQuantities:
    @pytest.mark.parametrize("quantity", [VOLTAGE, CURRENT])
    def test_instantaneous_voltage_and_current_may_be_eligible(self, quantity):
        decision = decide_rms_display_eligibility(facts(engineering_type=quantity), Samples())
        assert decision.eligible and decision.reason is None and decision.message is None

    @pytest.mark.parametrize("quantity", [POWER, FREQUENCY, ROCOF, UNDEFINED, "Impedance", ""])
    def test_power_frequency_and_every_other_quantity_is_quantity_not_supported(self, quantity):
        samples = Samples()
        decision = decide_rms_display_eligibility(facts(engineering_type=quantity), samples)
        assert (decision.eligible, decision.reason) == (False, R.QUANTITY_NOT_SUPPORTED)
        assert samples.calls == 0

    @pytest.mark.parametrize("form", [WAVEFORM_FORM_RMS, WAVEFORM_FORM_MAGNITUDE, WAVEFORM_FORM_INSTANTANEOUS, WAVEFORM_FORM_UNKNOWN])
    def test_a_power_channel_stops_at_the_quantity_whatever_its_declared_form(self, form):
        # A calculated Power channel is declared RMS by construction; it must still be reported as an unsupported QUANTITY, not as `already_rms`.
        decision = decide_rms_display_eligibility(facts(engineering_type=POWER, declared_waveform_form=form), Samples())
        assert decision.reason is R.QUANTITY_NOT_SUPPORTED

    def test_an_angle_quantity_is_not_eligible(self):
        assert decide_rms_display_eligibility(facts(engineering_quantity_is_angle=True), Samples()).reason is R.ANGLE_QUANTITY


class TestNoRmsOfRms:
    @pytest.mark.parametrize("form, reason", [(WAVEFORM_FORM_RMS, R.ALREADY_RMS), (WAVEFORM_FORM_MAGNITUDE, R.ALREADY_MAGNITUDE)])
    @pytest.mark.parametrize("quantity", [VOLTAGE, CURRENT])
    def test_a_declared_rms_or_magnitude_channel_is_never_converted_again(self, form, reason, quantity, detector_calls):
        decision = decide_rms_display_eligibility(facts(engineering_type=quantity, declared_waveform_form=form), Samples())
        assert (decision.eligible, decision.reason) == (False, reason)
        assert decision.form_basis == "declared_waveform_form" and decision.detector_result is None
        assert detector_calls == []                                    # metadata first: no detector run

    def test_a_declared_instantaneous_channel_is_eligible_without_the_detector(self, detector_calls):
        decision = decide_rms_display_eligibility(facts(declared_waveform_form=WAVEFORM_FORM_INSTANTANEOUS), Samples())
        assert decision.eligible and decision.form_basis == "declared_waveform_form" and detector_calls == []
        assert "form_inferred" not in decision.qualifiers

    def test_an_unknown_form_is_decided_by_the_unchanged_detector_and_marked_inferred(self, detector_calls):
        decision = decide_rms_display_eligibility(facts(), Samples())
        assert decision.eligible and decision.form_basis == "detector" and decision.detector_result == "likely_instantaneous"
        assert "form_inferred" in decision.qualifiers and len(detector_calls) == 1

    def test_a_detector_verdict_of_rms_is_a_different_reason_from_a_declared_one(self):
        step = np.where((T > 1.0) & (T < 2.0), 400.0, 100.0)
        decision = decide_rms_display_eligibility(facts(), Samples(values=step))
        assert (decision.eligible, decision.reason, decision.form_basis) == (False, R.DETECTOR_MAGNITUDE_OR_RMS, "detector")


class TestFirstFailureDecides:
    """Start from a channel that fails at EVERY step, then repair one step at a time: the reason is always the first remaining failure."""

    def _all_bad(self):
        return dict(
            engineering_type=POWER, engineering_quantity_is_angle=True, calibration=CalibrationOutcome.INVALID,
            frequency=FrequencyFacts(hz=None, origin=ORIGIN_UNUSABLE, revision=0), stale=True, declared_waveform_form=WAVEFORM_FORM_RMS)

    def test_the_documented_order(self):
        bad = self._all_bad()
        short = Samples(time=np.arange(5) / FS, values=np.zeros(5))
        steps = [
            (R.QUANTITY_NOT_SUPPORTED, dict(engineering_type=VOLTAGE)),
            (R.ANGLE_QUANTITY, dict(engineering_quantity_is_angle=False)),
            (R.CALIBRATION_INVALID, dict(calibration=CalibrationOutcome.AUTHORITY_MISSING)),
            (R.CALIBRATION_AUTHORITY_MISSING, dict(calibration=CalibrationOutcome.OK)),
            (R.NOMINAL_FREQUENCY_UNUSABLE, dict(frequency=GOOD_FREQUENCY)),
            (R.CALCULATED_CHANNEL_STALE, dict(stale=False)),
            (R.RECORDING_TOO_SHORT, None),
        ]
        for expected, repair in steps:
            decision = decide_rms_display_eligibility(facts(**bad), short)
            assert decision.reason is expected, (expected, decision.reason)
            if repair is None:
                break
            bad.update(repair)
        # the window prerequisites then the form
        assert decide_rms_display_eligibility(facts(**bad), Samples(time=T[:50], values=SINE[:50])).reason is R.RECORDING_TOO_SHORT
        assert decide_rms_display_eligibility(facts(**bad), Samples(time=np.arange(40) * 0.01, values=np.ones(40))).reason is R.SAMPLING_TOO_SPARSE
        assert decide_rms_display_eligibility(facts(**bad), Samples()).reason is R.ALREADY_RMS

    def test_the_window_prerequisites_run_before_the_form_so_a_declared_rms_short_record_reports_the_window(self):
        decision = decide_rms_display_eligibility(
            facts(declared_waveform_form=WAVEFORM_FORM_RMS), Samples(time=T[:50], values=SINE[:50]))
        assert decision.reason is R.RECORDING_TOO_SHORT

    def test_a_channel_that_could_not_be_resolved_has_only_a_reason(self):
        decision = unresolved(R.CHANNEL_NOT_FOUND)
        assert (decision.eligible, decision.reason, decision.form_outcome, decision.qualifiers) == (False, R.CHANNEL_NOT_FOUND, None, ())


class TestSamplesAreReadOnlyWhenNeeded:
    @pytest.mark.parametrize("override", [
        dict(engineering_type=POWER), dict(engineering_quantity_is_angle=True), dict(calibration=CalibrationOutcome.INVALID),
        dict(calibration=CalibrationOutcome.AUTHORITY_MISSING), dict(frequency=FrequencyFacts(None, ORIGIN_UNUSABLE, 0)), dict(stale=True),
    ])
    def test_a_metadata_refusal_reads_no_sample_and_runs_no_detector(self, override, detector_calls):
        samples = Samples()
        assert not decide_rms_display_eligibility(facts(**override), samples).eligible
        assert samples.calls == 0 and detector_calls == []

    def test_an_eligible_decision_reads_the_samples_once(self):
        samples = Samples()
        assert decide_rms_display_eligibility(facts(), samples).eligible and samples.calls == 1


class TestQualifiersAndFrequencyProvenance:
    def test_unverified_calibration_is_eligible_with_a_qualifier(self):
        decision = decide_rms_display_eligibility(facts(calibration=CalibrationOutcome.UNVERIFIED), Samples())
        assert decision.eligible and "calibration_unverified" in decision.qualifiers

    def test_an_assumed_frequency_is_eligible_with_a_qualifier_and_a_manual_one_is_not_flagged_assumed(self):
        assumed = decide_rms_display_eligibility(facts(frequency=FrequencyFacts(50.0, ORIGIN_ASSUMED_DEFAULT, 0)), Samples())
        manual = decide_rms_display_eligibility(facts(frequency=FrequencyFacts(50.0, ORIGIN_MANUAL, 1)), Samples())
        assert assumed.eligible and "nominal_frequency_assumed" in assumed.qualifiers
        assert manual.eligible and "nominal_frequency_assumed" not in manual.qualifiers

    def test_qualifiers_known_at_the_failing_step_are_kept(self):
        decision = decide_rms_display_eligibility(
            facts(calibration=CalibrationOutcome.UNVERIFIED, frequency=FrequencyFacts(50.0, ORIGIN_ASSUMED_DEFAULT, 0), stale=True), Samples())
        assert decision.reason is R.CALCULATED_CHANNEL_STALE
        assert decision.qualifiers == ("calibration_unverified", "nominal_frequency_assumed")

    def test_the_window_is_judged_at_the_effective_frequency_not_at_50_hz(self):
        short = Samples(time=T[:int(0.030 * FS)], values=SINE[:int(0.030 * FS)])          # 30 ms: more than one 50 Hz cycle, less than one 30 Hz cycle
        assert decide_rms_display_eligibility(facts(), short).reason is not R.RECORDING_TOO_SHORT
        at_30 = facts(frequency=FrequencyFacts(30.0, ORIGIN_MANUAL, 1))
        assert decide_rms_display_eligibility(at_30, Samples(time=short._pair[0], values=short._pair[1])).reason is R.RECORDING_TOO_SHORT


class TestMessages:
    def test_every_reason_has_one_concise_message(self):
        assert set(REASON_MESSAGES) == set(RmsDisplayReason)
        assert all(m and len(m) < 200 for m in REASON_MESSAGES.values())

    def test_no_message_claims_dc_or_offers_an_override(self):
        text = " ".join(REASON_MESSAGES.values()).lower()
        assert "dc detected" not in text and "override" not in text

    def test_the_message_follows_the_reason(self):
        assert decide_rms_display_eligibility(facts(engineering_type=POWER), Samples()).message == REASON_MESSAGES[R.QUANTITY_NOT_SUPPORTED]


class TestThePurityOfTheModule:
    def _tree(self):
        return ast.parse(DOMAIN_FILE.read_text(encoding="utf-8"))

    def test_it_imports_no_service_api_schema_or_registry(self):
        modules = [n.module for n in ast.walk(self._tree()) if isinstance(n, ast.ImportFrom)]
        assert not [m for m in modules if m and m.startswith(("app.services", "app.api", "app.schemas"))]

    def test_it_contains_no_mathematics_and_no_rms_engine(self):
        names = {n.attr for n in ast.walk(self._tree()) if isinstance(n, ast.Attribute)} | {n.id for n in ast.walk(self._tree()) if isinstance(n, ast.Name)}
        assert not names & {"sqrt", "cumsum", "evaluate_rms", "mean", "median", "diff", "allclose", "sum", "abs", "square"}

    def test_it_holds_no_frequency_literal(self):
        literals = [n.value for n in ast.walk(self._tree()) if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)) and not isinstance(n.value, bool)]
        assert not [v for v in literals if v in (50, 60, 50.0, 60.0, 0.02)]
