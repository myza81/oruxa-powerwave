"""RMS Waveform Toggle R1 -- the display-eligibility decision (pure).

Decides whether a Voltage or Current channel MAY be shown as a one-cycle trailing RMS on the Waveform page. It decides nothing else:
it produces no values, reads no registry, changes no metadata and has no override (owner decision Q1: the display toggle offers none,
unlike Calculated Channels).

The decision is a fixed sequence; the FIRST failing step decides the reason (stage-2 design 7.1, R1 authorisation clause 4):

    1. quantity     only `Voltage` and `Current` are in scope; Power, Frequency, ROCOF and every other quantity are
                    `quantity_not_supported`. (A calculated Power channel is a Power quantity, so it stops here, never at the form step.)
    2. angle        a source channel whose Engineering Quantity is an Angle is `angle_quantity`.
    3. calibration  Invalid physical calibration -> `calibration_invalid`; a BEN5K channel whose authority cannot be determined ->
                    `calibration_authority_missing`; Unverified is eligible and carried as the `calibration_unverified` qualifier.
    4. frequency    the effective recording frequency (NF accessor) must be usable, else `nominal_frequency_unusable`. A calculated
                    channel that is stale because its recording's frequency has since changed is `calculated_channel_stale`
                    (the same refusal Option B applies to a new calculation on it). Never a local 50 Hz.
    4b. capacity    (R3) a record the RMS display's resource limits could never admit is `rms_too_large`: the same answer the series service
                    gives (owner decision D4: refuse, never chunk), asked before any expensive sample work. Only when a capacity test is
                    supplied; the bare decision has none.
    5. window       `rms_prerequisites.check_rms_window_prerequisites`: `recording_too_short`, then `sampling_too_sparse`.
    6. form         `rms_prerequisites.classify_input_form`: a DECLARED rms/magnitude form -> `already_rms` / `already_magnitude`
                    (so a Calculated RMS channel is never converted again: no RMS-of-RMS); a DETECTOR verdict of rms/magnitude ->
                    `detector_magnitude_or_rms`; an inconclusive detector -> `detector_uncertain`.

Steps 1-4 are cheap metadata checks. The samples are requested (through `load_samples`) only when the capacity or window step is reached,
and the detector runs only at step 6 and only when no form is declared. Everything from 4b to 6 is a pure function of the samples, the
declared form and the frequency, packaged as `evaluate_steps` so a caller may cache exactly that part (R3) and nothing that depends on
live metadata.

Known limitations of the detector, kept as documented current behaviour (thresholds untouched; not desired behaviour):
    * it reads at most the first second of a record (`MAX_SLICE_SECONDS`), so a channel that is idle noise for that long is
      `detector_uncertain` although a later fault is plainly AC;
    * an inrush-like, mostly unipolar, decaying current is `detector_uncertain`;
    * a record whose true frequency differs from the nominal frequency in use (a 60 Hz record at 50 Hz) is `detector_uncertain`;
    * a record shorter than the detector's minimum number of cycles is `detector_uncertain` (it also fails step 5).
    All four are false rejections: the channel is left as recorded, with an explainable reason. No false eligibility was found for DC,
    RMS, magnitude or frequency signals.

Known DC cannot be recognised as such: no DC metadata exists. A DC channel is left unchanged only because the detector does not vote it
instantaneous, and no reason here may claim "DC detected".

No mathematics lives here. The window predicates, the detector and the RMS engine stay where they are.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Callable

import numpy as np

from app.domain.channel_classification import (
    CURRENT,
    VOLTAGE,
    WAVEFORM_FORM_MAGNITUDE,
    WAVEFORM_FORM_RMS,
)
from app.domain.nominal_frequency import ORIGIN_ASSUMED_DEFAULT
from app.domain.rms_prerequisites import (
    FormBasis,
    InputForm,
    RmsPrerequisiteFailure,
    check_rms_window_prerequisites,
    classify_input_form,
)


class RmsDisplayReason(StrEnum):
    """Why a channel is left as recorded. Machine-readable; the wording is `REASON_MESSAGES`."""

    CHANNEL_NOT_FOUND = "channel_not_found"
    CHANNEL_UNAVAILABLE = "channel_unavailable"
    RMS_TOO_LARGE = "rms_too_large"
    QUANTITY_NOT_SUPPORTED = "quantity_not_supported"
    ANGLE_QUANTITY = "angle_quantity"
    CALIBRATION_INVALID = "calibration_invalid"
    CALIBRATION_AUTHORITY_MISSING = "calibration_authority_missing"
    NOMINAL_FREQUENCY_UNUSABLE = "nominal_frequency_unusable"
    CALCULATED_CHANNEL_STALE = "calculated_channel_stale"
    RECORDING_TOO_SHORT = "recording_too_short"
    SAMPLING_TOO_SPARSE = "sampling_too_sparse"
    NO_PHYSICAL_TIME_SCALE = "no_physical_time_scale"
    ALREADY_RMS = "already_rms"
    ALREADY_MAGNITUDE = "already_magnitude"
    DETECTOR_MAGNITUDE_OR_RMS = "detector_magnitude_or_rms"
    DETECTOR_UNCERTAIN = "detector_uncertain"


#: One concise sentence per reason (the detector reasons name the Calculated Channels route without offering an override here).
REASON_MESSAGES: dict[RmsDisplayReason, str] = {
    RmsDisplayReason.CHANNEL_NOT_FOUND: "This is not an analog channel of the workspace.",
    RmsDisplayReason.CHANNEL_UNAVAILABLE: "The channel's samples are not available (for example its time bases are no longer compatible).",
    RmsDisplayReason.RMS_TOO_LARGE: "This record is too large for the RMS display's resource limits; the recorded waveform is shown.",
    RmsDisplayReason.QUANTITY_NOT_SUPPORTED: "RMS display applies to Voltage and Current channels only.",
    RmsDisplayReason.ANGLE_QUANTITY: "An angle channel has no RMS value.",
    RmsDisplayReason.CALIBRATION_INVALID: "The channel's physical calibration is invalid, so its values are not converted.",
    RmsDisplayReason.CALIBRATION_AUTHORITY_MISSING: "The channel's physical calibration authority cannot be determined, so its values are not converted.",
    RmsDisplayReason.NOMINAL_FREQUENCY_UNUSABLE: "The recording has no usable nominal frequency; set it in Recording Details.",
    RmsDisplayReason.CALCULATED_CHANNEL_STALE: "This calculated channel was calculated at a nominal frequency its recording no longer has.",
    RmsDisplayReason.RECORDING_TOO_SHORT: "The recording is shorter than one nominal-frequency cycle.",
    RmsDisplayReason.NO_PHYSICAL_TIME_SCALE: "The recording has no physical time scale (its samples are positioned by sample index), so no RMS can be computed.",
    RmsDisplayReason.SAMPLING_TOO_SPARSE: "The sampling rate is too low for a one-cycle RMS at the recording's nominal frequency.",
    RmsDisplayReason.ALREADY_RMS: "The channel is already an RMS value.",
    RmsDisplayReason.ALREADY_MAGNITUDE: "The channel is already a magnitude value.",
    RmsDisplayReason.DETECTOR_MAGNITUDE_OR_RMS: "The channel appears to be an RMS or magnitude signal already.",
    RmsDisplayReason.DETECTOR_UNCERTAIN: (
        "The signal form could not be confirmed as an instantaneous waveform. "
        "A calculated RMS channel accepts an explicit confirmation."
    ),
}

QUALIFIER_CALIBRATION_UNVERIFIED = "calibration_unverified"
QUALIFIER_NOMINAL_FREQUENCY_ASSUMED = "nominal_frequency_assumed"
QUALIFIER_FORM_INFERRED = "form_inferred"


class CalibrationOutcome(StrEnum):
    """What the shared physical-calibration authorities say about the channel (computed by the service, decided here)."""

    OK = "ok"                              # Verified, or not assessed (existing compatibility behaviour)
    UNVERIFIED = "unverified"              # eligible, with a qualifier
    INVALID = "invalid"
    AUTHORITY_MISSING = "authority_missing"


@dataclass(frozen=True, slots=True)
class FrequencyFacts:
    """The effective recording frequency as the NF accessor reports it. `hz` is None exactly when it is not usable."""

    hz: float | None
    origin: str
    revision: int

    @property
    def usable(self) -> bool:
        return self.hz is not None


@dataclass(frozen=True, slots=True)
class RmsDisplayFacts:
    """Everything steps 1-4 need, gathered without reading a sample."""

    engineering_type: str
    #: True for a source channel whose Engineering Quantity is Voltage Angle or Current Angle; always False for a calculated channel.
    engineering_quantity_is_angle: bool
    declared_waveform_form: str
    calibration: CalibrationOutcome
    frequency: FrequencyFacts
    #: A calculated channel stale against its recording's frequency; always False for a source channel.
    stale: bool = False
    #: D3-S1/S2: False when the recording's coordinates have no physical time scale (a sample-index recording). A new RMS cannot be computed
    #: then; a channel DECLARED to be RMS or magnitude keeps its own reason, which needs no time scale.
    physical_time_scale: bool = True


@dataclass(frozen=True, slots=True)
class RmsDisplayDecision:
    eligible: bool
    #: None exactly when `eligible`.
    reason: RmsDisplayReason | None
    #: The classification outcome and what decided it; None when the decision stopped before the form step.
    form_outcome: str | None = None
    form_basis: str | None = None
    detector_result: str | None = None
    qualifiers: tuple[str, ...] = ()

    @property
    def message(self) -> str | None:
        return None if self.reason is None else REASON_MESSAGES[self.reason]


@dataclass(frozen=True, slots=True)
class StepOutcome:
    """The pure part of the decision (capacity, window prerequisites, form classification): a function of the samples, the declared form
    and the frequency alone, so it may be cached. At most one of the three outcomes is set."""

    too_large: bool = False
    prerequisite_failure: RmsPrerequisiteFailure | None = None
    classification: InputFormClassification | None = None


def evaluate_steps(
    declared_waveform_form: str, time: np.ndarray, values: np.ndarray, nominal_frequency_hz: float,
    within_capacity: Callable[[np.ndarray], bool] | None = None,
) -> StepOutcome:
    """Capacity (when a test is supplied), then the window prerequisites, then the form classification: first failure decides."""
    if within_capacity is not None and not within_capacity(time):
        return StepOutcome(too_large=True)
    failure = check_rms_window_prerequisites(time, nominal_frequency_hz)
    if failure is not None:
        return StepOutcome(prerequisite_failure=failure)
    return StepOutcome(classification=classify_input_form(declared_waveform_form, time, values, nominal_frequency_hz))


StepsFunction = Callable[[str, np.ndarray, np.ndarray, float], StepOutcome]


def unresolved(reason: RmsDisplayReason) -> RmsDisplayDecision:
    """A channel that could not even be resolved (steps before 1): not eligible, nothing else known."""
    return RmsDisplayDecision(eligible=False, reason=reason)


def decide_rms_display_eligibility(
    facts: RmsDisplayFacts, load_samples: Callable[[], tuple[np.ndarray, np.ndarray]], *, steps: StepsFunction | None = None,
) -> RmsDisplayDecision:
    """The first failing step decides. `load_samples()` returns `(time, values)` and is called once, only when the first sample-dependent
    step is reached. `steps` replaces `evaluate_steps` (R3: a cached, resource-governed version with a capacity test)."""
    qualifiers: list[str] = []

    def stop(reason: RmsDisplayReason, **form) -> RmsDisplayDecision:
        return RmsDisplayDecision(eligible=False, reason=reason, qualifiers=tuple(qualifiers), **form)

    if facts.engineering_type not in (VOLTAGE, CURRENT):
        return stop(RmsDisplayReason.QUANTITY_NOT_SUPPORTED)
    if facts.engineering_quantity_is_angle:
        return stop(RmsDisplayReason.ANGLE_QUANTITY)

    if facts.calibration is CalibrationOutcome.INVALID:
        return stop(RmsDisplayReason.CALIBRATION_INVALID)
    if facts.calibration is CalibrationOutcome.AUTHORITY_MISSING:
        return stop(RmsDisplayReason.CALIBRATION_AUTHORITY_MISSING)
    if facts.calibration is CalibrationOutcome.UNVERIFIED:
        qualifiers.append(QUALIFIER_CALIBRATION_UNVERIFIED)

    if not facts.frequency.usable:
        return stop(RmsDisplayReason.NOMINAL_FREQUENCY_UNUSABLE)
    if facts.frequency.origin == ORIGIN_ASSUMED_DEFAULT:
        qualifiers.append(QUALIFIER_NOMINAL_FREQUENCY_ASSUMED)
    if facts.stale:
        return stop(RmsDisplayReason.CALCULATED_CHANNEL_STALE)

    if not facts.physical_time_scale:
        if facts.declared_waveform_form == WAVEFORM_FORM_MAGNITUDE:
            return stop(RmsDisplayReason.ALREADY_MAGNITUDE)
        if facts.declared_waveform_form == WAVEFORM_FORM_RMS:
            return stop(RmsDisplayReason.ALREADY_RMS)
        return stop(RmsDisplayReason.NO_PHYSICAL_TIME_SCALE)

    time, values = load_samples()
    outcome = (steps or evaluate_steps)(facts.declared_waveform_form, time, values, facts.frequency.hz)
    if outcome.too_large:
        return stop(RmsDisplayReason.RMS_TOO_LARGE)
    if outcome.prerequisite_failure is RmsPrerequisiteFailure.RECORDING_TOO_SHORT:
        return stop(RmsDisplayReason.RECORDING_TOO_SHORT)
    if outcome.prerequisite_failure is RmsPrerequisiteFailure.SAMPLING_TOO_SPARSE:
        return stop(RmsDisplayReason.SAMPLING_TOO_SPARSE)

    classification = outcome.classification
    form = {
        "form_outcome": classification.outcome.value, "form_basis": classification.basis.value,
        "detector_result": classification.detector_result,
    }
    if classification.basis is FormBasis.DETECTOR:
        qualifiers.append(QUALIFIER_FORM_INFERRED)
    if classification.outcome is InputForm.INSTANTANEOUS:
        return RmsDisplayDecision(eligible=True, reason=None, qualifiers=tuple(qualifiers), **form)
    if classification.outcome is InputForm.RMS_OR_MAGNITUDE:
        if classification.basis is FormBasis.DECLARED_WAVEFORM_FORM:
            reason = (
                RmsDisplayReason.ALREADY_MAGNITUDE
                if classification.declared_waveform_form == WAVEFORM_FORM_MAGNITUDE
                else RmsDisplayReason.ALREADY_RMS
            )
        else:
            reason = RmsDisplayReason.DETECTOR_MAGNITUDE_OR_RMS
        return stop(reason, **form)
    return stop(RmsDisplayReason.DETECTOR_UNCERTAIN, **form)
