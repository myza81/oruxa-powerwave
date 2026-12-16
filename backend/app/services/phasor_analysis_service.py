"""Phasor Analysis orchestration layer -- selected-time only (Phasor
Analysis Slice 1; see docs/project-memory/PHASOR_ANALYSIS.md).

Sits above `app.domain.phasor`'s pure estimator exactly the way
`analysis_input_resolution_service.py` sits above its own pure domain
resolver: this is the only place that touches
`EngineeringContextRegistry`/`WorkspaceRegistry`/
`CalculatedChannelRegistry`, and the only place that decides anything
requiring live workspace state -- role resolution (delegated, never
reimplemented), reference-frequency selection/agreement,
waveform-form eligibility, and the shared absolute-time coordinate
every resolved role's own samples are projected onto before the pure
estimator ever sees them.

**Call order, and why**: `resolve_analysis_inputs()` (Slice 2, entirely
unchanged) runs FIRST. If it does not reach `resolved`, this module
never touches a single sample array -- the resolver's own status/
reason/message/missing-or-ambiguous-role detail is returned verbatim
(owner instruction: "do NOT search channels by name, remap phases, or
borrow channels from another context" -- there is nothing left for this
module to decide when the resolver itself could not). Only once every
required role maps to exactly one channel does this module fetch that
channel's own full sample arrays, engineering metadata, and grounding
source's `nominal_frequency`/`start_time`.

**The shared, source-independent time coordinate** (owner's own
"Critical angle convention" requirement -- absolute phasor angle must
be referenced to a common coordinate, never reset per sliding window):
every resolved role's own sample times are converted to TRUE ABSOLUTE
time (`source_start_epoch + elapsed_seconds`, the exact same quantity
`timebases_aligned()` itself already proves equal across sources when
needed), then all shifted by one shared, per-request constant --
`reference_epoch`, the smallest `start_epoch` among every resolved
role's own grounding source -- purely to keep floating-point precision
high (a raw Unix epoch value, `~1.7e9` seconds, is far too large for
`cos(2*pi*50*epoch)` to retain useful angular precision in a 64-bit
float; subtracting one shared reference restores that precision without
changing which physical instant `angle=0` represents). `reference_epoch`
is a property of the RESOLVED SOURCES for this request, never of
`analysis_time` itself, so it is identical across repeated calls with
an advancing `analysis_time` against the same context/requirement --
this is exactly what keeps a steady sinusoid's own reported angle
numerically stable as `analysis_time` advances (see
`backend/tests/test_phasor_domain.py::TestMovingAnalysisTimeStability`).

**`analysis_time` semantics**: elapsed seconds since the START of
whichever resolved role's source grounds the FIRST required role (the
"anchor" -- `AnalysisInputResolution.required_roles[0]`, e.g. `Va` for
every currently-defined three-phase requirement). For the overwhelming
common single-source case this is simply "elapsed seconds since this
recording's own start," identical in spirit to the existing
`cursor-values` endpoint's own per-source elapsed-time convention. For
a genuinely multi-source context, every OTHER role's own equivalent
elapsed time is derived via absolute-epoch arithmetic before slicing
its window -- never by assuming the same scalar applies unchanged
across sources with different start times.
"""

from __future__ import annotations

from app.domain.time_reference import source_start_epoch

import math

from app.domain.analysis_input_resolution import (
    STATUS_AMBIGUOUS,
    STATUS_NEEDS_CONFIGURATION,
    STATUS_NOT_APPLICABLE,
    STATUS_RESOLVED,
)
from app.domain.analysis_requirements import (
    PHASOR_CURRENT_PHASE_A,
    PHASOR_CURRENT_PHASE_B,
    PHASOR_CURRENT_PHASE_C,
    PHASOR_VOLTAGE_PHASE_A,
    PHASOR_VOLTAGE_PHASE_B,
    PHASOR_VOLTAGE_PHASE_C,
)
from app.domain.calculated_channel import ChannelRef, nominal_frequency_valid, timebases_aligned
from app.domain.channel_classification import (
    WAVEFORM_FORM_INSTANTANEOUS,
    WAVEFORM_FORM_MAGNITUDE,
    WAVEFORM_FORM_RMS,
)
from app.domain.engineering_units import ENGINEERING_QUANTITY_CURRENT, ENGINEERING_QUANTITY_VOLTAGE
from app.domain.phasor import (
    PHASOR_DIAGRAM_CURRENT_REFERENCE_ROLE,
    PHASOR_DIAGRAM_ROLE_ORDER,
    PHASOR_DIAGRAM_VOLTAGE_REFERENCE_ROLE,
    PHASOR_STATUS_COMPUTED,
    PHASOR_MIN_SAMPLES_PER_CYCLE,
    REASON_INSUFFICIENT_SAMPLING_DENSITY,
    REASON_INVALID_REFERENCE_FREQUENCY,
    REASON_REFERENCE_FREQUENCY_CONFLICT,
    REASON_WAVEFORM_FORM_NOT_ELIGIBLE,
    ROLE_STATUS_AMBIGUOUS,
    ROLE_STATUS_AVAILABLE,
    ROLE_STATUS_CALIBRATION_UNAVAILABLE,
    ROLE_STATUS_MISSING,
    ROLE_STATUS_NEEDS_CONFIGURATION,
    ROLE_STATUS_NOT_ELIGIBLE,
    ManualPhasorDiagramResult,
    ManualPhasorRoleInput,
    PhasorAnalysisResult,
    PhasorDiagramResult,
    PhasorDiagramRoleResult,
    PhasorEstimate,
    PhasorRoleResult,
    estimate_phasor,
    evaluate_manual_phasor_role,
    relative_angle_deg,
)
from app.domain.rms_detector import LIKELY_INSTANTANEOUS, LIKELY_MAGNITUDE_OR_RMS, classify_waveform_form
from app.domain.metadata import FORMAT_VARIANT_BEN5K_LEGACY
from app.domain.physical_calibration import (
    PURPOSE_ENGINEERING_CALCULATION,
    evaluate_calibration_eligibility,
)
from app.services.analysis_input_resolution_service import resolve_analysis_inputs
from app.services.analysis_reference_frequency import (
    FORM_ELIGIBLE, FORM_NOT_ELIGIBLE, SAMPLING_UNSUPPORTED, decide_reference_frequency, sampling_reason_message, sampling_supports,
)
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import _collect_leaf_authorities
from app.services.calculated_channel_staleness import (
    REASON_STALE_CALCULATED_INPUT, StaleInputBlocked, stale_input_block,
)
from app.services.calculated_timing_service import get_calculated_result
from app.services.engineering_context_registry import EngineeringContextRegistry
from app.services.nominal_frequency_access import NominalFrequencyAccess, SourceFrequency
from app.domain import timing_capability as tcap
from app.services.timing_access import seconds_axis
from app.services.workspace_registry import WorkspaceRegistry


def _source_start_epoch(active) -> float | None:
    """The shared recording-level effective UTC epoch, or None for unknown time."""
    return source_start_epoch(active.metadata)


from dataclasses import dataclass as _dataclass

@_dataclass(frozen=True, slots=True)
class _CalibrationBlockedResult:
    """Stage 3B-2C-1 (DEC-213): sentinel returned by _fetch_role_candidate()
    when a role is blocked by physical calibration authority — distinct from
    None (channel vanished / not configured) so callers can set
    ROLE_STATUS_CALIBRATION_UNAVAILABLE instead of ROLE_STATUS_NEEDS_CONFIGURATION."""
    reason: str  # machine-readable: calibration_unverified, calibration_invalid,
                 # channel_not_found_ben5k, ben5k_authority_absent, or a DFS blocked_reason


class _RoleCandidate:
    __slots__ = (
        "role_key", "channel_ref", "time", "values", "unit", "waveform_form", "start_epoch", "frequency",
        "reference_source_id",
    )

    def __init__(self, *, role_key, channel_ref, time, values, unit, waveform_form, start_epoch, frequency: SourceFrequency, reference_source_id):
        self.role_key = role_key
        self.channel_ref = channel_ref
        self.time = time
        self.values = values
        self.unit = unit
        self.waveform_form = waveform_form
        self.start_epoch = start_epoch
        #: NF-3D: the central authority's outcome for the recording that grounds this channel (never the imported value read directly).
        self.frequency = frequency
        #: The grounding real source id `timebases_aligned()` itself
        #: needs for its own same-source short-circuit (never the
        #: display/channel_ref id -- for a calculated channel this is its
        #: own `reference_source_id`, never the calculated channel's own
        #: id). Only used by `compute_phasor_diagram()`'s own cross-role
        #: timebase check below -- `compute_phasor_analysis()` (the
        #: original single-requirement endpoint) never needed this
        #: itself, since a multi-role requirement's own timebase proof
        #: already happened inside `resolve_analysis_inputs()`.
        self.reference_source_id = reference_source_id


def _fetch_role_candidate(
    role_key: str, channel_ref: ChannelRef, *, workspace_id: str,
    source_registry: WorkspaceRegistry, calculated_channel_registry: CalculatedChannelRegistry, frequency_access: NominalFrequencyAccess,
) -> "_RoleCandidate | _CalibrationBlockedResult | StaleInputBlocked | None":
    """Fetches ONE resolved role's own full-resolution sample arrays and
    engineering metadata. Mirrors `calculated_channel_service._resolve_
    input()`'s own source/calculated-channel branching exactly (a
    locally-owned copy, not an import of that module's own private
    helper -- same established convention as elsewhere in this slice).
    Returns `None` only if the channel has vanished since the resolver
    itself just confirmed it exists (an unreachable race in practice,
    handled defensively rather than assumed impossible)."""
    if channel_ref.kind == "source":
        active = source_registry.get(workspace_id, channel_ref.source_id)
        if active is None:
            return None
        matching = next((ch for ch in active.metadata.analog_channels if ch.name == channel_ref.channel_name), None)
        if matching is None:
            return None
        # Stage 3B-2C-1 calibration gate (DEC-213, OD-8/OD-9).
        # Reads full AnalogChannel from DisturbanceRecord (calibration_authority lives
        # on record, not on SourceMetadata's AnalogChannelSummary).
        _full_ch = next(
            (ch for ch in active.record.analog_channels if ch.name == channel_ref.channel_name),
            None,
        )
        _is_ben5k = active.record.metadata.format_variant == FORMAT_VARIANT_BEN5K_LEGACY
        if _full_ch is None:
            if _is_ben5k:
                return _CalibrationBlockedResult(reason="channel_not_found_ben5k")
        else:
            if _full_ch.calibration_authority is None:
                if _is_ben5k:
                    return _CalibrationBlockedResult(reason="ben5k_authority_absent")
            else:
                _elig = evaluate_calibration_eligibility(
                    [_full_ch.calibration_authority], PURPOSE_ENGINEERING_CALCULATION
                )
                if not _elig.eligible:
                    return _CalibrationBlockedResult(reason=_elig.reason or "calibration_unavailable")
        # Non-BEN5K not-assessed (None authority, non-BEN5K format): pass through (backward compat)
        waveform_data = active.record.waveform_data
        return _RoleCandidate(
            role_key=role_key, channel_ref=channel_ref,
            time=seconds_axis(active, tcap.OP_PHASOR), values=waveform_data[channel_ref.channel_name].to_numpy(),
            unit=matching.unit, waveform_form=matching.waveform_form,
            start_epoch=_source_start_epoch(active), frequency=frequency_access.for_source(workspace_id, channel_ref.source_id),
            reference_source_id=channel_ref.source_id,
        )
    # NF-3E: a stale calculated channel is not a valid input for a new engineering calculation (shared staleness authority).
    stale = stale_input_block(channel_ref, workspace_id=workspace_id, calc_registry=calculated_channel_registry, frequency_access=frequency_access)
    if stale is not None:
        return stale
    calculated = get_calculated_result(workspace_id, channel_ref.calculated_channel_id, source_registry=source_registry, calc_registry=calculated_channel_registry)
    if calculated is None:
        return None
    # Stage 3B-2C-1 calibration gate for calculated-channel role refs (DEC-213, OD-8/OD-9).
    _calc_ch = calculated_channel_registry.get(workspace_id, channel_ref.calculated_channel_id)
    if _calc_ch is not None:
        _leaf = _collect_leaf_authorities(
            _calc_ch,
            workspace_id=workspace_id,
            source_registry=source_registry,
            calc_registry=calculated_channel_registry,
        )
        if _leaf.blocked_reason is not None:
            return _CalibrationBlockedResult(reason=_leaf.blocked_reason)
        _elig2 = evaluate_calibration_eligibility(
            [a for a in _leaf.authorities if a is not None],
            PURPOSE_ENGINEERING_CALCULATION,
        )
        if not _elig2.eligible:
            return _CalibrationBlockedResult(reason=_elig2.reason or "calibration_unavailable")
    reference_source = source_registry.get(workspace_id, calculated.reference_source_id)
    if reference_source is None:
        return None
    return _RoleCandidate(
        role_key=role_key, channel_ref=channel_ref,
        time=calculated.time, values=calculated.values,
        unit=calculated.unit, waveform_form=calculated.waveform_form,
        start_epoch=_source_start_epoch(reference_source), frequency=frequency_access.for_source(workspace_id, calculated.reference_source_id),
        reference_source_id=calculated.reference_source_id,
    )


def _waveform_form_eligible(candidate: _RoleCandidate, reference_frequency_hz: float) -> str:
    """Trusted-metadata-first, algorithmic-fallback-second -- mirrors
    `calculated_channel_service.check_rms_eligibility()`'s own structure
    applied to a stricter Phasor policy: explicit `instantaneous` always
    passes; explicit `rms`/`magnitude` always fails, with NO override
    (unlike RMS creation, there is no legitimate reason to phasor-
    estimate a signal already proven non-oscillatory). For `unknown`
    metadata (the common case -- no current provider sets this field
    away from `unknown` for either raw or calculated channels), falls
    back to the same algorithmic detector RMS eligibility already uses
    (`app.domain.rms_detector.classify_waveform_form`, run once against
    the candidate's own FULL sample arrays, exactly like `check_rms_
    eligibility()` does -- never restricted to one phasor window, since
    waveform form is a property of the channel, not of one instant).

    **Deliberately stricter than RMS's own precedent for the
    `UNCERTAIN` detector outcome**: `check_rms_eligibility()` treats
    `UNCERTAIN` the same as `LIKELY_MAGNITUDE_OR_RMS` -- both block
    creation pending an explicit engineer override
    (`override_required=True`). Phasor Slice 1 has no override
    mechanism at all (no legitimate reason exists to force through an
    unconfirmed signal for a phasor estimate the way an engineer might
    knowingly want RMS-of-RMS for smoothing), so `UNCERTAIN` is
    REJECTED here too, consistently with what the real RMS precedent
    already does when no override is supplied -- not treated as
    "allow with a warning," which would not actually match the
    project's own established precedent despite superficially matching
    the audit's own earlier, since-reconsidered suggestion.
    """
    if candidate.waveform_form == WAVEFORM_FORM_INSTANTANEOUS:
        return FORM_ELIGIBLE
    if candidate.waveform_form in (WAVEFORM_FORM_RMS, WAVEFORM_FORM_MAGNITUDE):
        return FORM_NOT_ELIGIBLE
    # NF-3D (Phase C): the detector classifies by looking at cycles. If the sampling cannot hold the estimator's own minimum samples per cycle at
    # this (valid) frequency, it can only answer "uncertain", which used to be reported as a form problem. Say what is true instead.
    if not sampling_supports(candidate.time, reference_frequency_hz, PHASOR_MIN_SAMPLES_PER_CYCLE):
        return SAMPLING_UNSUPPORTED
    detector_result = classify_waveform_form(candidate.time, candidate.values, reference_frequency_hz)
    if detector_result == LIKELY_INSTANTANEOUS:
        return FORM_ELIGIBLE
    return FORM_NOT_ELIGIBLE  # LIKELY_MAGNITUDE_OR_RMS, or UNCERTAIN -- rejected, see docstring above.


def _short_circuit(status: str, *, analysis_kind: str, mode: str, engineering_context_id: str, analysis_time: float,
                    reason_code: str | None, message: str, role_reasons: dict[str, str] | None = None) -> PhasorAnalysisResult:
    return PhasorAnalysisResult(
        status=status, analysis_kind=analysis_kind, mode=mode, engineering_context_id=engineering_context_id,
        analysis_time=analysis_time, reason_code=reason_code, message=message, role_reasons=role_reasons or {},
    )


def compute_phasor_analysis(
    *,
    workspace_id: str,
    engineering_context_id: str,
    analysis_kind: str,
    mode: str,
    analysis_time: float,
    reference_frequency_hz_override: float | None,
    context_registry: EngineeringContextRegistry,
    source_registry: WorkspaceRegistry,
    calculated_channel_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess,
) -> PhasorAnalysisResult:
    """The one service-layer entry point. Selected-time only -- computes
    a phasor at exactly one `analysis_time`, never a time series, never
    persisted. Raises `EngineeringContextNotFoundError`/
    `UnknownAnalysisRequirementError` exactly like `resolve_analysis_
    inputs()` itself does (propagated unchanged -- see that function's
    own docstring); every OTHER failure mode is returned as a
    `PhasorAnalysisResult` with an explicit `status`/`reason_code`,
    never an exception.
    """
    resolution = resolve_analysis_inputs(
        workspace_id=workspace_id, engineering_context_id=engineering_context_id,
        analysis_kind=analysis_kind, mode=mode,
        context_registry=context_registry, source_registry=source_registry,
        calculated_channel_registry=calculated_channel_registry,
    )
    if resolution.status != STATUS_RESOLVED:
        # Verbatim pass-through -- STATUS_NEEDS_CONFIGURATION/STATUS_AMBIGUOUS/
        # STATUS_NOT_APPLICABLE all reuse the resolver's own vocabulary
        # unchanged (owner instruction: return the resolver's own
        # actionable status/reason, never re-word it).
        assert resolution.status in (STATUS_NEEDS_CONFIGURATION, STATUS_AMBIGUOUS, STATUS_NOT_APPLICABLE)
        role_reasons = dict(resolution.missing_role_reasons)
        for role_key in resolution.ambiguous_roles:
            role_reasons.setdefault(role_key, "ambiguous_candidates")
        return _short_circuit(
            resolution.status, analysis_kind=analysis_kind, mode=mode, engineering_context_id=engineering_context_id,
            analysis_time=analysis_time, reason_code=resolution.reason_code, message=resolution.message,
            role_reasons=role_reasons,
        )

    candidates: dict[str, _RoleCandidate] = {}
    for role_key, ref in resolution.resolved_roles.items():
        candidate = _fetch_role_candidate(
            role_key, ref, workspace_id=workspace_id, source_registry=source_registry,
            calculated_channel_registry=calculated_channel_registry, frequency_access=frequency_access,
        )
        if isinstance(candidate, _CalibrationBlockedResult):
            return _short_circuit(
                STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
                engineering_context_id=engineering_context_id, analysis_time=analysis_time,
                reason_code="calibration_unavailable",
                message=f"Role '{role_key}' is blocked by physical calibration authority ({candidate.reason}).",
                role_reasons={role_key: "calibration_unavailable"},
            )
        if isinstance(candidate, StaleInputBlocked):
            return _short_circuit(
                STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
                engineering_context_id=engineering_context_id, analysis_time=analysis_time,
                reason_code=REASON_STALE_CALCULATED_INPUT, message=candidate.message,
                role_reasons={role_key: REASON_STALE_CALCULATED_INPUT},
            )
        if candidate is None:
            return _short_circuit(
                STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
                engineering_context_id=engineering_context_id, analysis_time=analysis_time,
                reason_code="channel_unavailable", message=f"Resolved channel for role '{role_key}' could not be read.",
                role_reasons={role_key: "channel_unavailable"},
            )
        candidates[role_key] = candidate

    # ---- Reference frequency: explicit override, else unanimous agreement ----
    decision = decide_reference_frequency(
        override=reference_frequency_hz_override, frequencies=[c.frequency for c in candidates.values()],
        conflict_message=(
            "Resolved roles come from sources declaring different nominal frequencies; supply an explicit "
            "reference_frequency_hz to proceed."
        ),
    )
    if not decision.usable:
        return _short_circuit(
            STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
            engineering_context_id=engineering_context_id, analysis_time=analysis_time,
            reason_code=decision.reason_code, message=decision.message,
        )
    reference_frequency_hz = decision.hz

    # ---- Waveform-form eligibility, per role ----
    role_reasons: dict[str, str] = {}
    for role_key, candidate in candidates.items():
        verdict = _waveform_form_eligible(candidate, reference_frequency_hz)
        if verdict == SAMPLING_UNSUPPORTED:
            role_reasons[role_key] = REASON_INSUFFICIENT_SAMPLING_DENSITY
        elif verdict != FORM_ELIGIBLE:
            role_reasons[role_key] = REASON_WAVEFORM_FORM_NOT_ELIGIBLE
    if role_reasons:
        distinct = set(role_reasons.values())
        if distinct == {REASON_INSUFFICIENT_SAMPLING_DENSITY}:
            return _short_circuit(
                STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
                engineering_context_id=engineering_context_id, analysis_time=analysis_time,
                reason_code=REASON_INSUFFICIENT_SAMPLING_DENSITY,
                message=sampling_reason_message(reference_frequency_hz, PHASOR_MIN_SAMPLES_PER_CYCLE),
                role_reasons=role_reasons,
            )
        return _short_circuit(
            STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
            engineering_context_id=engineering_context_id, analysis_time=analysis_time,
            reason_code=REASON_WAVEFORM_FORM_NOT_ELIGIBLE if len(distinct) == 1 else "multiple_issues",
            message="One or more resolved roles are not eligible sinusoidal waveform inputs for phasor estimation.",
            role_reasons=role_reasons,
        )

    # ---- Shared, source-independent absolute-time coordinate ----
    start_epochs = [c.start_epoch for c in candidates.values()]
    if any(epoch is None for epoch in start_epochs):
        return _short_circuit(
            STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
            engineering_context_id=engineering_context_id, analysis_time=analysis_time,
            reason_code="absolute_time_unavailable",
            message="One or more resolved sources have no known absolute start time.",
        )
    reference_epoch = min(start_epochs)

    anchor_role_key = resolution.required_roles[0]
    anchor_candidate = candidates[anchor_role_key]
    analysis_time_shared = (anchor_candidate.start_epoch - reference_epoch) + analysis_time

    window_seconds = 1.0 / reference_frequency_hz
    estimates: dict[str, PhasorEstimate] = {}
    for role_key, candidate in candidates.items():
        t_shared = (candidate.start_epoch - reference_epoch) + candidate.time
        estimates[role_key] = estimate_phasor(t_shared, candidate.values, analysis_time_shared, reference_frequency_hz)

    unavailable_reasons = {role_key: est.reason_code for role_key, est in estimates.items() if not est.available}
    if unavailable_reasons:
        distinct = set(unavailable_reasons.values())
        reason_code = next(iter(distinct)) if len(distinct) == 1 else "multiple_issues"
        return _short_circuit(
            STATUS_NEEDS_CONFIGURATION, analysis_kind=analysis_kind, mode=mode,
            engineering_context_id=engineering_context_id, analysis_time=analysis_time,
            reason_code=reason_code,
            message="One or more required roles could not be estimated at the requested analysis_time.",
            role_reasons=unavailable_reasons,
        )

    reference_angle = estimates[anchor_role_key].angle_deg
    is_multi_role = len(resolution.required_roles) > 1
    roles_out: dict[str, PhasorRoleResult] = {}
    for role_key, candidate in candidates.items():
        est = estimates[role_key]
        roles_out[role_key] = PhasorRoleResult(
            channel_ref=candidate.channel_ref, magnitude_rms=est.magnitude_rms, unit=candidate.unit,
            angle_deg_absolute=est.angle_deg,
            angle_deg_relative=relative_angle_deg(est.angle_deg, reference_angle) if is_multi_role else None,
        )

    return PhasorAnalysisResult(
        status=PHASOR_STATUS_COMPUTED, analysis_kind=analysis_kind, mode=mode,
        engineering_context_id=engineering_context_id, analysis_time=analysis_time,
        reference_frequency_hz=reference_frequency_hz, window_seconds=window_seconds,
        roles=roles_out, message="All required roles resolved and estimated.", frequency_provenance=decision.provenance,
    )


# ---------------------------------------------------------------------------
# Phasor Diagram aggregation -- bay-centric UAT redesign.
# ---------------------------------------------------------------------------

#: One single-phase requirement per supported role, in the fixed
#: `PHASOR_DIAGRAM_ROLE_ORDER` -- reused UNCHANGED from Slice 2's own
#: `analysis_requirements.py`; this module never defines its own role-
#: matching rules, it only calls `resolve_analysis_inputs()` once per
#: requirement below, exactly the way any other caller would.
_DIAGRAM_REQUIREMENTS_BY_ROLE = {
    "Va": PHASOR_VOLTAGE_PHASE_A, "Vb": PHASOR_VOLTAGE_PHASE_B, "Vc": PHASOR_VOLTAGE_PHASE_C,
    "Ia": PHASOR_CURRENT_PHASE_A, "Ib": PHASOR_CURRENT_PHASE_B, "Ic": PHASOR_CURRENT_PHASE_C,
}

#: reason_code used for every role still only IDENTITY-known (a
#: `_RoleCandidate` exists) at the moment a whole-result BLOCKING
#: condition is detected -- see `_blocked_diagram_result()`'s own
#: docstring for why these roles get `needs_configuration` rather than
#: being left without any status at all.
_REASON_CHANNEL_UNAVAILABLE = "channel_unavailable"


def _diagram_role_status_for_resolution(role_key: str, resolution) -> tuple[str, str | None]:
    """Maps ONE single-role `AnalysisInputResolution` (never `resolved`
    here -- the caller only reaches this branch when it wasn't) to this
    module's own 5-value role-status vocabulary. A single-role
    requirement can only ever produce `ambiguous` or `needs_configuration`
    (`role_missing`/`phase_identity_missing`) from the resolver itself --
    `timebase_incompatible`/`reference_frequency_conflict`/
    `not_applicable` are not reachable for a ONE-role requirement (see
    `resolve_requirement()`'s own docstring: those need >= 2 roles or a
    Phasor-specific check this function's own caller performs
    separately), so this function's own mapping is deliberately narrow,
    not a generic status translator."""
    if resolution.status == STATUS_AMBIGUOUS:
        return ROLE_STATUS_AMBIGUOUS, "ambiguous_candidates"
    reason = resolution.missing_role_reasons.get(role_key)
    if reason == "phase_identity_missing":
        return ROLE_STATUS_NEEDS_CONFIGURATION, reason
    return ROLE_STATUS_MISSING, reason or "role_missing"


class PreparedPhasorDiagram:
    """DEC-114: the `analysis_time`-INDEPENDENT portion of
    `compute_phasor_diagram()`'s own work -- role resolution, candidate
    fetch, reference-frequency agreement, waveform-form eligibility,
    the shared absolute-time coordinate, and the cross-role timebase
    check -- captured ONCE via `prepare_phasor_diagram()` and reused for
    every `analysis_time` a caller subsequently needs
    (`evaluate_prepared_phasor_diagram()`). Exists because Impedance
    Locus's and Distance Protection's own locus endpoints each called
    `compute_phasor_diagram()` (and therefore this entire "phase 1")
    independently for every one of up to `MAX_LOCUS_POINTS` sample
    times -- see docs/project-memory/DECISIONS.md DEC-114.

    `outcome` is one of:
    - `"no_candidates"` -- no role's identity resolved at all.
    - `"blocked"` -- a whole-result blocking condition (`block_reason_code`/
      `block_message` populated): invalid override, reference-frequency
      conflict, no known absolute start time, or timebase incompatibility.
    - `"no_eligible"` -- every identity-resolved role failed waveform-form
      eligibility.
    - `"ready"` -- `eligible_candidates`/`eligible_t_shared`/
      `reference_frequency_hz`/`window_seconds`/`anchor_offset` are
      populated and `evaluate_prepared_phasor_diagram()` can estimate.

    `eligible_t_shared` precomputes each eligible candidate's own
    `(start_epoch - reference_epoch) + candidate.time` array ONCE (this
    does not depend on `analysis_time` either) -- avoiding a repeated
    full-length array addition per role per evaluated time on top of the
    avoided re-resolution/re-fetch/re-classification."""

    __slots__ = (
        "engineering_context_id", "outcome",
        "role_statuses", "role_reason_codes", "candidates",
        "reference_frequency_hz", "window_seconds", "frequency_provenance",
        "eligible_candidates", "eligible_t_shared",
        "anchor_role_key", "anchor_offset",
        "block_reason_code", "block_message",
    )

    def __init__(
        self, *, engineering_context_id: str, outcome: str,
        role_statuses: dict[str, str], role_reason_codes: dict[str, str | None], candidates: dict[str, _RoleCandidate],
        reference_frequency_hz: float | None = None, window_seconds: float | None = None,
        eligible_candidates: dict[str, _RoleCandidate] | None = None, eligible_t_shared: dict[str, object] | None = None,
        anchor_role_key: str | None = None, anchor_offset: float | None = None,
        block_reason_code: str | None = None, block_message: str | None = None, frequency_provenance=None,
    ):
        self.engineering_context_id = engineering_context_id
        self.outcome = outcome
        self.role_statuses = role_statuses
        self.role_reason_codes = role_reason_codes
        self.candidates = candidates
        self.reference_frequency_hz = reference_frequency_hz
        self.window_seconds = window_seconds
        self.frequency_provenance = frequency_provenance
        self.eligible_candidates = eligible_candidates or {}
        self.eligible_t_shared = eligible_t_shared or {}
        self.anchor_role_key = anchor_role_key
        self.anchor_offset = anchor_offset
        self.block_reason_code = block_reason_code
        self.block_message = block_message


def prepare_phasor_diagram(
    *,
    workspace_id: str,
    engineering_context_id: str,
    reference_frequency_hz_override: float | None,
    context_registry: EngineeringContextRegistry,
    source_registry: WorkspaceRegistry,
    calculated_channel_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess,
) -> PreparedPhasorDiagram:
    """DEC-114: role resolution -> candidate fetch -> reference-frequency
    agreement -> waveform-form eligibility -> shared absolute-time
    coordinate -> cross-role timebase check, EXACTLY matching
    `compute_phasor_diagram()`'s own first phase (formerly duplicated in
    spirit by `check_phasor_diagram_readiness()`, per that function's own
    "Keep both functions' own first phase in sync" docstring warning) --
    captured once into a `PreparedPhasorDiagram` a caller can evaluate at
    many `analysis_time` values via `evaluate_prepared_phasor_diagram()`
    without repeating any of this. `compute_phasor_diagram()` itself is
    just `evaluate_prepared_phasor_diagram(prepare_phasor_diagram(...),
    analysis_time)` -- see that function for the single-call case.

    Raises `EngineeringContextNotFoundError` exactly like
    `resolve_analysis_inputs()` itself does (propagated unchanged)."""
    role_statuses: dict[str, str] = {}
    role_reason_codes: dict[str, str | None] = {}
    candidates: dict[str, _RoleCandidate] = {}

    for role_key in PHASOR_DIAGRAM_ROLE_ORDER:
        requirement = _DIAGRAM_REQUIREMENTS_BY_ROLE[role_key]
        resolution = resolve_analysis_inputs(
            workspace_id=workspace_id, engineering_context_id=engineering_context_id,
            analysis_kind=requirement.analysis_kind, mode=requirement.mode,
            context_registry=context_registry, source_registry=source_registry,
            calculated_channel_registry=calculated_channel_registry,
        )
        if resolution.status != STATUS_RESOLVED:
            status, reason_code = _diagram_role_status_for_resolution(role_key, resolution)
            role_statuses[role_key] = status
            role_reason_codes[role_key] = reason_code
            continue

        ref = resolution.resolved_roles[role_key]
        candidate = _fetch_role_candidate(
            role_key, ref, workspace_id=workspace_id, source_registry=source_registry,
            calculated_channel_registry=calculated_channel_registry, frequency_access=frequency_access,
        )
        if isinstance(candidate, _CalibrationBlockedResult):
            role_statuses[role_key] = ROLE_STATUS_CALIBRATION_UNAVAILABLE
            role_reason_codes[role_key] = candidate.reason
            continue
        if isinstance(candidate, StaleInputBlocked):
            role_statuses[role_key] = ROLE_STATUS_NEEDS_CONFIGURATION
            role_reason_codes[role_key] = REASON_STALE_CALCULATED_INPUT
            continue
        if candidate is None:
            role_statuses[role_key] = ROLE_STATUS_NEEDS_CONFIGURATION
            role_reason_codes[role_key] = _REASON_CHANNEL_UNAVAILABLE
            continue
        candidates[role_key] = candidate

    if not candidates:
        return PreparedPhasorDiagram(
            engineering_context_id=engineering_context_id, outcome="no_candidates",
            role_statuses=role_statuses, role_reason_codes=role_reason_codes, candidates=candidates,
        )

    # ---- Reference frequency: explicit override, else unanimous agreement ----
    # Computed across every IDENTITY-resolved candidate (not just the
    # eventually-eligible ones) -- identical ordering/policy to
    # `compute_phasor_analysis()`'s own single-requirement version, see
    # that function's own comment for why (waveform-form eligibility
    # itself needs a reference frequency as an input, so it cannot be
    # computed only from the post-eligibility subset).
    decision = decide_reference_frequency(
        override=reference_frequency_hz_override, frequencies=[c.frequency for c in candidates.values()],
        conflict_message=(
            "Resolved roles come from sources declaring different nominal frequencies; supply an explicit "
            "reference_frequency_hz to compute a combined diagram."
        ),
    )
    if not decision.usable:
        return PreparedPhasorDiagram(
            engineering_context_id=engineering_context_id, outcome="blocked",
            role_statuses=role_statuses, role_reason_codes=role_reason_codes, candidates=candidates,
            block_reason_code=decision.reason_code, block_message=decision.message,
        )
    reference_frequency_hz = decision.hz
    provenance = decision.provenance

    # ---- Waveform-form eligibility, per role -- never blocks others ----
    # The single most expensive step for a role with `unknown` metadata
    # (`classify_waveform_form()`'s multi-window detector) -- this is now
    # evaluated exactly once per role for the whole prepared diagram,
    # never once per role per `analysis_time`.
    eligible_candidates: dict[str, _RoleCandidate] = {}
    for role_key, candidate in candidates.items():
        verdict = _waveform_form_eligible(candidate, reference_frequency_hz)
        if verdict == FORM_ELIGIBLE:
            eligible_candidates[role_key] = candidate
        else:
            role_statuses[role_key] = ROLE_STATUS_NOT_ELIGIBLE
            role_reason_codes[role_key] = (
                REASON_INSUFFICIENT_SAMPLING_DENSITY if verdict == SAMPLING_UNSUPPORTED else REASON_WAVEFORM_FORM_NOT_ELIGIBLE)

    if not eligible_candidates:
        return PreparedPhasorDiagram(
            engineering_context_id=engineering_context_id, outcome="no_eligible",
            role_statuses=role_statuses, role_reason_codes=role_reason_codes, candidates=candidates,
            reference_frequency_hz=reference_frequency_hz, frequency_provenance=provenance,
        )

    # ---- Shared, source-independent absolute-time coordinate ----
    start_epochs = [c.start_epoch for c in eligible_candidates.values()]
    if any(epoch is None for epoch in start_epochs):
        return PreparedPhasorDiagram(
            engineering_context_id=engineering_context_id, outcome="blocked",
            role_statuses=role_statuses, role_reason_codes=role_reason_codes, candidates=candidates,
            reference_frequency_hz=reference_frequency_hz, frequency_provenance=provenance,
            block_reason_code="absolute_time_unavailable",
            block_message="One or more resolved sources have no known absolute start time.",
        )
    reference_epoch = min(start_epochs)

    # ---- Cross-role timebase compatibility (this module's own check --
    # six INDEPENDENT single-role resolutions never trigger the
    # resolver's own internal check, unlike a real multi-role
    # requirement) ----
    eligible_items = list(eligible_candidates.items())
    if len(eligible_items) > 1:
        first_key, first_candidate = eligible_items[0]
        for role_key, candidate in eligible_items[1:]:
            if not timebases_aligned(
                first_candidate.reference_source_id, first_candidate.time, first_candidate.start_epoch,
                candidate.reference_source_id, candidate.time, candidate.start_epoch,
            ):
                return PreparedPhasorDiagram(
                    engineering_context_id=engineering_context_id, outcome="blocked",
                    role_statuses=role_statuses, role_reason_codes=role_reason_codes, candidates=candidates,
                    reference_frequency_hz=reference_frequency_hz, frequency_provenance=provenance,
                    block_reason_code="timebase_incompatible",
                    block_message="Resolved roles are not proven to share a common sample time; a combined diagram is unavailable.",
                )

    anchor_role_key = next(role_key for role_key in PHASOR_DIAGRAM_ROLE_ORDER if role_key in eligible_candidates)
    anchor_candidate = eligible_candidates[anchor_role_key]
    anchor_offset = anchor_candidate.start_epoch - reference_epoch

    window_seconds = 1.0 / reference_frequency_hz
    eligible_t_shared = {
        role_key: (candidate.start_epoch - reference_epoch) + candidate.time
        for role_key, candidate in eligible_candidates.items()
    }

    return PreparedPhasorDiagram(
        engineering_context_id=engineering_context_id, outcome="ready",
        role_statuses=role_statuses, role_reason_codes=role_reason_codes, candidates=candidates,
        reference_frequency_hz=reference_frequency_hz, window_seconds=window_seconds, frequency_provenance=provenance,
        eligible_candidates=eligible_candidates, eligible_t_shared=eligible_t_shared,
        anchor_role_key=anchor_role_key, anchor_offset=anchor_offset,
    )


def evaluate_prepared_phasor_diagram(prepared: PreparedPhasorDiagram, analysis_time: float) -> PhasorDiagramResult:
    """DEC-114: the `analysis_time`-DEPENDENT remainder of
    `compute_phasor_diagram()`'s own work, evaluated against an
    ALREADY-PREPARED `PreparedPhasorDiagram` (see
    `prepare_phasor_diagram()`) -- never re-resolves roles, never
    re-fetches candidates, never re-checks reference frequency or
    waveform-form eligibility. A `"no_candidates"`/`"blocked"`/
    `"no_eligible"` prepared diagram reproduces the exact same static
    result for every `analysis_time` (these outcomes do not depend on
    `analysis_time` at all -- only the `analysis_time` field on the
    returned result itself changes); a `"ready"` prepared diagram runs
    only the per-role `estimate_phasor()` call and the resulting
    angle/status assembly, exactly as `compute_phasor_diagram()`'s own
    tail already did."""
    if prepared.outcome == "no_candidates":
        return PhasorDiagramResult(
            status=PHASOR_STATUS_COMPUTED, engineering_context_id=prepared.engineering_context_id, analysis_time=analysis_time,
            roles=_assemble_identity_only_roles(prepared.role_statuses, prepared.role_reason_codes, prepared.candidates),
            message="No supported Phasor roles are currently resolvable for this Engineering Context.",
        )
    if prepared.outcome == "blocked":
        return _blocked_diagram_result(
            engineering_context_id=prepared.engineering_context_id, analysis_time=analysis_time,
            reason_code=prepared.block_reason_code, message=prepared.block_message,
            role_statuses=prepared.role_statuses, role_reason_codes=prepared.role_reason_codes, candidates=prepared.candidates,
        )
    if prepared.outcome == "no_eligible":
        return PhasorDiagramResult(
            status=PHASOR_STATUS_COMPUTED, engineering_context_id=prepared.engineering_context_id, analysis_time=analysis_time,
            reference_frequency_hz=prepared.reference_frequency_hz, frequency_provenance=prepared.frequency_provenance,
            roles=_assemble_identity_only_roles(prepared.role_statuses, prepared.role_reason_codes, prepared.candidates),
            message="No eligible Phasor roles could be estimated for this Engineering Context.",
        )

    # "ready" -- role_statuses/role_reason_codes are copied so a per-time
    # estimation failure (e.g. insufficient_window_history near the start
    # of a recording) never leaks into a DIFFERENT analysis_time's own
    # evaluation against the same prepared diagram.
    role_statuses = dict(prepared.role_statuses)
    role_reason_codes = dict(prepared.role_reason_codes)

    analysis_time_shared = prepared.anchor_offset + analysis_time
    estimates: dict[str, PhasorEstimate] = {
        role_key: estimate_phasor(t_shared, prepared.eligible_candidates[role_key].values, analysis_time_shared, prepared.reference_frequency_hz)
        for role_key, t_shared in prepared.eligible_t_shared.items()
    }

    for role_key, est in estimates.items():
        if not est.available:
            role_statuses[role_key] = ROLE_STATUS_NEEDS_CONFIGURATION
            role_reason_codes[role_key] = est.reason_code

    # ---- Per-family relative-angle reference (secondary/table info only) ----
    voltage_reference_angle = (
        estimates[PHASOR_DIAGRAM_VOLTAGE_REFERENCE_ROLE].angle_deg
        if PHASOR_DIAGRAM_VOLTAGE_REFERENCE_ROLE in estimates and estimates[PHASOR_DIAGRAM_VOLTAGE_REFERENCE_ROLE].available
        else None
    )
    current_reference_angle = (
        estimates[PHASOR_DIAGRAM_CURRENT_REFERENCE_ROLE].angle_deg
        if PHASOR_DIAGRAM_CURRENT_REFERENCE_ROLE in estimates and estimates[PHASOR_DIAGRAM_CURRENT_REFERENCE_ROLE].available
        else None
    )

    roles_out: dict[str, PhasorDiagramRoleResult] = {}
    for role_key in PHASOR_DIAGRAM_ROLE_ORDER:
        if role_key in estimates and estimates[role_key].available:
            est = estimates[role_key]
            candidate = prepared.eligible_candidates[role_key]
            family_reference_angle = voltage_reference_angle if role_key.startswith("V") else current_reference_angle
            roles_out[role_key] = PhasorDiagramRoleResult(
                status=ROLE_STATUS_AVAILABLE, channel_ref=candidate.channel_ref,
                magnitude_rms=est.magnitude_rms, unit=candidate.unit, angle_deg_absolute=est.angle_deg,
                angle_deg_relative=(
                    relative_angle_deg(est.angle_deg, family_reference_angle) if family_reference_angle is not None else None
                ),
            )
        else:
            roles_out[role_key] = PhasorDiagramRoleResult(
                status=role_statuses.get(role_key, ROLE_STATUS_MISSING),
                channel_ref=prepared.candidates[role_key].channel_ref if role_key in prepared.candidates else None,
                reason_code=role_reason_codes.get(role_key),
            )

    return PhasorDiagramResult(
        status=PHASOR_STATUS_COMPUTED, engineering_context_id=prepared.engineering_context_id, analysis_time=analysis_time,
        reference_frequency_hz=prepared.reference_frequency_hz, window_seconds=prepared.window_seconds,
        roles=roles_out, message="Available Phasor roles resolved and estimated.", frequency_provenance=prepared.frequency_provenance,
    )


def evaluate_prepared_phasor_diagram_many(prepared: PreparedPhasorDiagram, analysis_times) -> list[PhasorDiagramResult]:
    """Convenience wrapper -- `evaluate_prepared_phasor_diagram()` once
    per `analysis_time` in `analysis_times`, in order. A thin loop, not a
    vectorized batch estimator (see `prepare_phasor_diagram()`'s own
    module-level guidance: a fully vectorized DFT was never required --
    only avoiding the repeated STATIC preparation was)."""
    return [evaluate_prepared_phasor_diagram(prepared, t) for t in analysis_times]


def compute_phasor_diagram(
    *,
    workspace_id: str,
    engineering_context_id: str,
    analysis_time: float,
    reference_frequency_hz_override: float | None,
    context_registry: EngineeringContextRegistry,
    source_registry: WorkspaceRegistry,
    calculated_channel_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess,
) -> PhasorDiagramResult:
    """The bay-centric aggregation entry point -- resolves and estimates
    ALL SIX supported roles (`PHASOR_DIAGRAM_ROLE_ORDER`) for one
    Engineering Context independently, at one selected `analysis_time`.
    Never an all-or-nothing three-phase assumption: a context with only
    `Va`+`Ia` returns exactly those two as `available` and the other
    four as `missing`, never a whole-result failure.

    **Per-role vs. whole-result status** (owner's own explicit
    separation): a role being `missing`/`ambiguous`/`not_eligible` NEVER
    blocks any OTHER role's own computation -- each of the six single-
    phase requirements is resolved via `resolve_analysis_inputs()`
    (Slice 2, entirely unchanged) INDEPENDENTLY, so one role's own
    identity failure has zero effect on the others. Only a condition
    that would make the COMBINED diagram itself misleading blocks
    EVERY role's own numeric result at once, reported as the whole-
    result `status=needs_configuration`:

    - an invalid explicit `reference_frequency_hz` override;
    - resolved candidates' own sources declaring CONFLICTING nominal
      frequencies with no override supplied (identical policy to
      `compute_phasor_analysis()`'s own single-requirement version);
    - a resolved candidate with no known absolute source start time;
    - a genuine TIMEBASE incompatibility among the roles that would
      otherwise be drawn together (`timebases_aligned()`, reused
      unchanged -- this module's own addition, since six INDEPENDENT
      single-role resolutions never trigger the resolver's own internal
      three-phase timebase check the way `PHASOR_VOLTAGE_THREE_PHASE`
      does).

    When blocked, every role whose channel IDENTITY was already known
    (would otherwise have been estimated) is reported as
    `needs_configuration` with the SAME blocking reason -- never left
    without a status, never given a fabricated numeric result.

    **Angle convention for the shared diagram**: `angle_deg_absolute` is
    the ONLY angle this function's own geometry-relevant output ever
    treats as authoritative (owner's own explicit "must not destroy the
    true V-I angular relationship" requirement) -- `angle_deg_relative`
    is computed per family (`Va` for Voltage, `Ia` for Current) purely as
    secondary table information, `None` whenever that family's own
    reference role is not itself `available`.

    **`analysis_time` semantics**: identical in kind to
    `compute_phasor_analysis()`'s own convention -- elapsed seconds since
    the start of whichever role is the "anchor." Here the anchor is
    whichever role is FIRST in `PHASOR_DIAGRAM_ROLE_ORDER`
    (`Va`/`Vb`/`Vc`/`Ia`/`Ib`/`Ic`) among the roles that end up eligible
    for estimation -- for the common full-bay case this is `Va`, exactly
    matching the original single-requirement endpoint's own anchor for
    `PHASOR_VOLTAGE_THREE_PHASE`.

    Raises `EngineeringContextNotFoundError` exactly like
    `resolve_analysis_inputs()` itself does (propagated unchanged); every
    OTHER failure mode is returned as a `PhasorDiagramResult`, never an
    exception. Never persisted -- always derived fresh.

    DEC-114: internally just `prepare_phasor_diagram()` followed by one
    `evaluate_prepared_phasor_diagram()` call -- a caller needing MANY
    `analysis_time`s against the same Engineering Context/reference-
    frequency-override (e.g. Impedance Locus's or Distance Protection's
    own locus endpoints) should call `prepare_phasor_diagram()` once and
    `evaluate_prepared_phasor_diagram()` per time instead of calling this
    function repeatedly, which would re-run the entire static
    preparation phase every time exactly as it always has.
    """
    prepared = prepare_phasor_diagram(
        workspace_id=workspace_id, engineering_context_id=engineering_context_id,
        reference_frequency_hz_override=reference_frequency_hz_override,
        context_registry=context_registry, source_registry=source_registry,
        calculated_channel_registry=calculated_channel_registry, frequency_access=frequency_access,
    )
    return evaluate_prepared_phasor_diagram(prepared, analysis_time)


class RoleReadiness:
    """One role's own Level 1 (identity, `status` reuses the EXACT
    `app.domain.analysis_input_resolution` vocabulary --
    `resolved`/`needs_configuration`/`ambiguous`/`not_applicable` -- so a
    caller can distinguish e.g. a genuinely ambiguous role from an
    ineligible-waveform-form one, never collapsing both into one opaque
    boolean) + Level 2 (waveform-form eligibility, folded into
    `needs_configuration` with `reason_code=REASON_WAVEFORM_FORM_NOT_ELIGIBLE`
    -- the SAME convention `check_overcurrent_readiness()` already
    established) preflight outcome. `eligible` (`status == STATUS_RESOLVED`)
    is NEVER a claim that a phasor estimate will succeed at any
    PARTICULAR `analysis_time` (Level 3 -- a momentarily-quiet window, an
    as-yet-unelapsed first cycle, etc. are genuine runtime conditions
    this deliberately never checks) -- only that nothing about the
    resolved channel's own identity or representation permanently
    disqualifies it. Deliberately distinct from `PhasorDiagramRoleResult`'s
    own `ROLE_STATUS_AVAILABLE`, which IS a claim a value was actually
    estimated."""

    __slots__ = ("status", "reason_code", "message")

    def __init__(self, *, status: str, reason_code: str | None, message: str | None):
        self.status = status
        self.reason_code = reason_code
        self.message = message

    @property
    def eligible(self) -> bool:
        return self.status == STATUS_RESOLVED


class PhasorDiagramReadiness:
    """DEC-107: per-role Level 1+2 preflight for all six
    `PHASOR_DIAGRAM_ROLE_ORDER` roles of one Engineering Context --
    consumed both directly (a future Phasor-readiness caller) and by
    Impedance/Distance Protection's own readiness checks below, which
    each only inspect the specific `Vx`/`Ix` pair their own selected
    phase/loop needs. See `RoleReadiness`'s own docstring for exactly
    what `eligible=True` does and does not mean."""

    __slots__ = ("role_readiness", "candidates")

    def __init__(self, *, role_readiness: dict[str, RoleReadiness], candidates: dict | None = None):
        self.role_readiness = role_readiness
        #: DEC-115: the already-fetched `_RoleCandidate` per identity-
        #: resolved role (channel ref, full-resolution arrays, unit,
        #: timebase identity) -- exposed so a consumer needing those same
        #: facts (Line-to-Line Voltage's own unit/timebase guardrails)
        #: never re-resolves or re-fetches them.
        self.candidates = candidates or {}


def check_phasor_diagram_readiness(
    *,
    workspace_id: str,
    engineering_context_id: str,
    reference_frequency_hz_override: float | None,
    context_registry: EngineeringContextRegistry,
    source_registry: WorkspaceRegistry,
    calculated_channel_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess,
    role_keys: tuple[str, ...] = PHASOR_DIAGRAM_ROLE_ORDER,
) -> PhasorDiagramReadiness:
    """Mirrors `compute_phasor_diagram()`'s own FIRST phase (role
    resolution -> candidate fetch -> reference-frequency agreement ->
    waveform-form eligibility, lines before that function's own
    `analysis_time`-dependent anchor/timebase/estimation stage) EXACTLY
    -- reuses the same private helpers (`_DIAGRAM_REQUIREMENTS_BY_ROLE`/
    `_fetch_role_candidate()`/`_waveform_form_eligible()`) rather than
    re-deriving any of that logic. Deliberately has no `analysis_time`
    parameter -- never performs the time-windowed phasor estimate
    itself. Keep both functions' own first phase in sync if either
    changes.

    `role_keys` (DEC-115, default = all six, i.e. unchanged for every
    existing caller) restricts the check to a subset -- Line-to-Line
    Voltage checks only Va/Vb/Vc, so a Current channel from a different
    source can never contribute a reference-frequency conflict to a
    voltage-only operation."""
    role_readiness: dict[str, RoleReadiness] = {}
    candidates: dict[str, _RoleCandidate] = {}

    for role_key in role_keys:
        requirement = _DIAGRAM_REQUIREMENTS_BY_ROLE[role_key]
        resolution = resolve_analysis_inputs(
            workspace_id=workspace_id, engineering_context_id=engineering_context_id,
            analysis_kind=requirement.analysis_kind, mode=requirement.mode,
            context_registry=context_registry, source_registry=source_registry,
            calculated_channel_registry=calculated_channel_registry,
        )
        if resolution.status != STATUS_RESOLVED:
            role_readiness[role_key] = RoleReadiness(
                status=resolution.status, reason_code=resolution.reason_code, message=resolution.message,
            )
            continue

        ref = resolution.resolved_roles[role_key]
        candidate = _fetch_role_candidate(
            role_key, ref, workspace_id=workspace_id, source_registry=source_registry,
            calculated_channel_registry=calculated_channel_registry, frequency_access=frequency_access,
        )
        if isinstance(candidate, _CalibrationBlockedResult):
            role_readiness[role_key] = RoleReadiness(
                status=STATUS_NEEDS_CONFIGURATION, reason_code="calibration_unavailable",
                message=f"Role {role_key!r} is blocked by physical calibration authority ({candidate.reason}).",
            )
            continue
        if isinstance(candidate, StaleInputBlocked):
            role_readiness[role_key] = RoleReadiness(
                status=STATUS_NEEDS_CONFIGURATION, reason_code=REASON_STALE_CALCULATED_INPUT, message=candidate.message,
            )
            continue
        if candidate is None:
            role_readiness[role_key] = RoleReadiness(
                status=STATUS_NEEDS_CONFIGURATION, reason_code=_REASON_CHANNEL_UNAVAILABLE,
                message=f"Resolved channel for role {role_key!r} could not be read.",
            )
            continue
        candidates[role_key] = candidate

    if not candidates:
        return PhasorDiagramReadiness(role_readiness=role_readiness, candidates=candidates)

    # ---- Reference frequency: identical policy to compute_phasor_
    # diagram()'s own -- a conflict/invalid-override blocks every
    # IDENTITY-resolved role with the SAME reason, never partially. ----
    decision = decide_reference_frequency(
        override=reference_frequency_hz_override, frequencies=[c.frequency for c in candidates.values()],
        conflict_message=(
            "Resolved roles come from sources declaring different nominal frequencies; supply an "
            "explicit reference_frequency_hz to check readiness against a specific frequency."
        ),
    )
    if not decision.usable:
        for role_key in candidates:
            role_readiness[role_key] = RoleReadiness(
                status=STATUS_NEEDS_CONFIGURATION, reason_code=decision.reason_code, message=decision.message,
            )
        return PhasorDiagramReadiness(role_readiness=role_readiness, candidates=candidates)
    reference_frequency_hz = decision.hz

    # ---- Waveform-form eligibility, per role -- never blocks others ----
    for role_key, candidate in candidates.items():
        verdict = _waveform_form_eligible(candidate, reference_frequency_hz)
        if verdict == FORM_ELIGIBLE:
            role_readiness[role_key] = RoleReadiness(status=STATUS_RESOLVED, reason_code=None, message=None)
        elif verdict == SAMPLING_UNSUPPORTED:
            role_readiness[role_key] = RoleReadiness(
                status=STATUS_NEEDS_CONFIGURATION, reason_code=REASON_INSUFFICIENT_SAMPLING_DENSITY,
                message=sampling_reason_message(reference_frequency_hz, PHASOR_MIN_SAMPLES_PER_CYCLE),
            )
        else:
            role_readiness[role_key] = RoleReadiness(
                status=STATUS_NEEDS_CONFIGURATION, reason_code=REASON_WAVEFORM_FORM_NOT_ELIGIBLE,
                message="Waveform representation is not eligible for phasor estimation.",
            )

    return PhasorDiagramReadiness(role_readiness=role_readiness, candidates=candidates)


def _assemble_identity_only_roles(
    role_statuses: dict[str, str], role_reason_codes: dict[str, str | None], candidates: dict[str, _RoleCandidate],
) -> dict[str, PhasorDiagramRoleResult]:
    """Builds the per-role result dict for a request that never reached
    the estimation stage at all (no candidate was identity-resolved, or
    none turned out waveform-form eligible) -- every role gets whatever
    status/reason it already earned during resolution/eligibility, never
    a numeric result."""
    return {
        role_key: PhasorDiagramRoleResult(
            status=role_statuses.get(role_key, ROLE_STATUS_MISSING),
            channel_ref=candidates[role_key].channel_ref if role_key in candidates else None,
            reason_code=role_reason_codes.get(role_key),
        )
        for role_key in PHASOR_DIAGRAM_ROLE_ORDER
    }


def _blocked_diagram_result(
    *, engineering_context_id: str, analysis_time: float, reason_code: str, message: str,
    role_statuses: dict[str, str], role_reason_codes: dict[str, str | None], candidates: dict[str, _RoleCandidate],
) -> PhasorDiagramResult:
    """Assembles the WHOLE-RESULT-blocked response: every role whose
    channel identity was already known (a `_RoleCandidate` exists) is
    reported as `needs_configuration` with the SAME blocking reason
    (never left without a status, never given a fabricated numeric
    result); roles that were already `missing`/`ambiguous`/`not_eligible`
    before the block was detected keep their own, more specific status."""
    roles_out: dict[str, PhasorDiagramRoleResult] = {}
    for role_key in PHASOR_DIAGRAM_ROLE_ORDER:
        if role_key in candidates and role_key not in role_statuses:
            roles_out[role_key] = PhasorDiagramRoleResult(
                status=ROLE_STATUS_NEEDS_CONFIGURATION, channel_ref=candidates[role_key].channel_ref, reason_code=reason_code,
            )
        else:
            roles_out[role_key] = PhasorDiagramRoleResult(
                status=role_statuses.get(role_key, ROLE_STATUS_MISSING),
                channel_ref=candidates[role_key].channel_ref if role_key in candidates else None,
                reason_code=role_reason_codes.get(role_key),
            )
    return PhasorDiagramResult(
        status=STATUS_NEEDS_CONFIGURATION, engineering_context_id=engineering_context_id, analysis_time=analysis_time,
        roles=roles_out, reason_code=reason_code, message=message,
    )


# ---------------------------------------------------------------------------
# Manual Input / Calculator mode -- Analysis Input Source = 'manual' (see
# docs/project-memory/ANALYSIS_INPUT_SOURCE.md). No registry/resolver/
# workspace access at all -- a standalone engineering-calculator path.
# Mirrors `overcurrent_analysis_service.compute_overcurrent_manual_analysis()`'s
# own placement (a thin orchestration wrapper over pure domain
# evaluation), extended to six independent roles across two independent
# bases instead of Overcurrent's one value/one basis.
# ---------------------------------------------------------------------------

def compute_phasor_manual_diagram(
    *,
    voltage_basis: str,
    vt_primary: float | None,
    vt_secondary: float | None,
    current_basis: str,
    ct_primary: float | None,
    ct_secondary: float | None,
    role_inputs: dict[str, ManualPhasorRoleInput],
) -> ManualPhasorDiagramResult:
    """Evaluates all six roles independently via
    `evaluate_manual_phasor_role()` -- see that function's own docstring
    for the per-role/per-family failure isolation this relies on. The
    Voltage and Current bases are genuinely independent (task's own hard
    requirement): an invalid Voltage basis/VT ratio never affects
    Current roles, and vice versa for CT. Top-level `status` is always
    `PHASOR_STATUS_COMPUTED` -- even a result with every role `missing`
    is still something meaningful to render (an empty diagram, exactly
    like a partial/empty Recording-mode bay is still `computed`). Manual
    mode has no cross-role BLOCKING concept analogous to Recording's
    reference-frequency-conflict/timebase-incompatibility -- there is no
    timebase or shared reference frequency for independently-entered,
    static phasors to agree on."""
    roles: dict[str, PhasorDiagramRoleResult] = {}
    for role_key in PHASOR_DIAGRAM_ROLE_ORDER:
        is_voltage = role_key.startswith("V")
        roles[role_key] = evaluate_manual_phasor_role(
            role_inputs[role_key],
            engineering_quantity=ENGINEERING_QUANTITY_VOLTAGE if is_voltage else ENGINEERING_QUANTITY_CURRENT,
            basis=voltage_basis if is_voltage else current_basis,
            ratio_primary=vt_primary if is_voltage else ct_primary,
            ratio_secondary=vt_secondary if is_voltage else ct_secondary,
        )
    return ManualPhasorDiagramResult(
        status=PHASOR_STATUS_COMPUTED, roles=roles, message="Manual phasors evaluated.",
    )
