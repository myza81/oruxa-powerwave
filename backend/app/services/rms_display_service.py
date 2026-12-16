"""RMS Waveform Toggle R1 -- display eligibility of a batch of channels (read-only).

Gathers the facts `app.domain.rms_display_eligibility` decides on, from the authorities that already own them, and returns one decision
per requested channel. Nothing is written: no sample, metadata, registry entry, calibration record or detector verdict is changed, no
channel is created and nothing is cached (R1 introduces no cache, no concurrency and no optimisation).

Authorities reused, not re-implemented:
    * nominal frequency   `NominalFrequencyAccess` (NF-001 / DEC-217). The effective recording frequency, its origin (declared,
                          assumed default, Manual, unusable) and its revision are reported exactly as the accessor gives them. There
                          is no frequency of its own here and no local 50 Hz: an unusable frequency is a typed not-eligible result.
    * window / form       `app.domain.rms_prerequisites` (R0) over the unchanged `rms_detector`.
    * calibration         the Calculated Channels gate (`_collect_leaf_authorities`, `evaluate_calibration_eligibility` with the
                          exploratory-analysis purpose that RMS creation uses), read the same way the phasor family reads it.
    * staleness           `calculated_channel_staleness.first_stale_input` (NF-3E).
    * sample access       the authoritative full-resolution arrays, exactly as `_resolve_input` reads them; never a reduced one.

A batch never fails as a whole: a channel that cannot be resolved is reported as `channel_not_found` / `channel_unavailable` and the
rest are still decided.

Resource protection (R3, optional `runtime`): the request holds one of the few in-flight eligibility slots (one more is refused at once,
`rms_busy`); the pure sample-dependent steps (capacity, window prerequisites, form classification) are served from the eligibility-step
cache when the same samples were already examined at the same frequency, and otherwise run under a reservation of the shared transient
budget (`eligibility_bytes_per_sample x samples`), so eligibility work can neither exceed nor bypass the budget the RMS computation
uses. The metadata steps (calibration, frequency, staleness, time-base validity) are never cached. Without a runtime the behaviour is
exactly R1's.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

import numpy as np

from app.domain.calculated_channel import ChannelRef
from app.domain.channel_classification import ENGINEERING_QUANTITY_CURRENT_ANGLE, ENGINEERING_QUANTITY_VOLTAGE_ANGLE
from app.domain.metadata import FORMAT_VARIANT_BEN5K_LEGACY
from app.domain.physical_calibration import PURPOSE_EXPLORATORY_ANALYSIS, evaluate_calibration_eligibility
from app.domain.rms_display_eligibility import (
    CalibrationOutcome,
    FrequencyFacts,
    RmsDisplayDecision,
    RmsDisplayFacts,
    RmsDisplayReason,
    StepOutcome,
    decide_rms_display_eligibility,
    evaluate_steps,
    unresolved,
)
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import _collect_leaf_authorities
from app.services.calculated_channel_staleness import first_stale_input
from app.services.calculated_timing_service import get_calculated_result
from app.services.errors import CalculatedChannelNotFoundError, ImportServiceError, SourceNotFoundError
from app.services.nominal_frequency_access import NominalFrequencyAccess, SourceFrequency
from app.services.rms_governor import within_capacity
from app.services.rms_series_cache import fingerprint_of
from app.services.rms_series_service import KIND_CALCULATED, KIND_SOURCE, RmsDisplayRuntime
from app.domain import timing_capability as tcap
from app.domain.timing_capability import TimingFacts, evaluate_operation
from app.services.workspace_registry import WorkspaceRegistry

_ANGLE_QUANTITIES = frozenset({ENGINEERING_QUANTITY_VOLTAGE_ANGLE, ENGINEERING_QUANTITY_CURRENT_ANGLE})


@dataclass(frozen=True, slots=True)
class RmsDisplayChannelResult:
    ref: ChannelRef
    decision: RmsDisplayDecision
    #: The effective frequency of the channel's recording as the accessor reported it; None when the channel could not be resolved.
    frequency: SourceFrequency | None


def _frequency_facts(frequency: SourceFrequency) -> FrequencyFacts:
    return FrequencyFacts(hz=frequency.hz, origin=frequency.origin, revision=frequency.revision)


def _outcome_from_authorities(authorities) -> CalibrationOutcome:
    """`evaluate_calibration_eligibility` over the contributing leaves (None = not assessed is dropped, as the phasor family does)."""
    eligibility = evaluate_calibration_eligibility([a for a in authorities if a is not None], PURPOSE_EXPLORATORY_ANALYSIS)
    if not eligibility.eligible:
        return CalibrationOutcome.INVALID
    return CalibrationOutcome.UNVERIFIED if eligibility.has_unverified_leaves else CalibrationOutcome.OK


def _source_calibration(active, channel_name: str) -> CalibrationOutcome:
    """The authority lives on the record's own channel, not on the summary. A BEN5K channel whose authority cannot be determined is
    blocked; any other format without an authority is simply not assessed (existing compatibility behaviour)."""
    is_ben5k = active.record.metadata.format_variant == FORMAT_VARIANT_BEN5K_LEGACY
    full = next((ch for ch in active.record.analog_channels if ch.name == channel_name), None)
    if full is None or full.calibration_authority is None:
        return CalibrationOutcome.AUTHORITY_MISSING if is_ben5k else CalibrationOutcome.OK
    return _outcome_from_authorities([full.calibration_authority])


def _governed_steps(runtime: RmsDisplayRuntime | None, workspace_id: str, kind: str, owner_id: str, channel: str, samples_owner):
    """`None` (the bare R1 steps) without a runtime; otherwise the cached, governed version of the pure sample-dependent steps."""
    if runtime is None:
        return None

    def steps(declared: str, time: np.ndarray, values: np.ndarray, hz: float) -> StepOutcome:
        key = (workspace_id, kind, owner_id, channel, float(hz), declared)
        fingerprint = fingerprint_of(time)
        found = runtime.step_cache.lookup(key, samples_owner, fingerprint)
        if found is not None:
            return found
        epoch = runtime.epochs.current(workspace_id)
        if not within_capacity(time, runtime.limits):                     # reads the time axis in blocks, allocates nothing sizeable
            outcome = StepOutcome(too_large=True)
        else:
            with runtime.governor.reserve(runtime.limits.eligibility_bytes_per_sample * int(time.shape[0])):
                outcome = evaluate_steps(declared, time, values, hz)
        runtime.step_cache.store(key, samples_owner, fingerprint, outcome, epoch)
        return outcome

    return steps


def _evaluate_source(
    workspace_id: str, ref: ChannelRef, *, source_registry: WorkspaceRegistry, frequency_access: NominalFrequencyAccess,
    runtime: RmsDisplayRuntime | None = None,
) -> RmsDisplayChannelResult:
    active = source_registry.get(workspace_id, ref.source_id)
    summary = None if active is None else next((ch for ch in active.metadata.analog_channels if ch.name == ref.channel_name), None)
    if active is None or summary is None:
        return RmsDisplayChannelResult(ref, unresolved(RmsDisplayReason.CHANNEL_NOT_FOUND), None)
    if not evaluate_operation(TimingFacts(active.metadata.coordinate_basis), tcap.OP_RMS).allowed:
        return RmsDisplayChannelResult(ref, unresolved(RmsDisplayReason.NO_PHYSICAL_TIME_SCALE), None)  # D3-S1
    frequency = frequency_access.for_source(workspace_id, ref.source_id)
    facts = RmsDisplayFacts(
        engineering_type=summary.engineering_type, engineering_quantity_is_angle=summary.engineering_quantity in _ANGLE_QUANTITIES,
        declared_waveform_form=summary.waveform_form, calibration=_source_calibration(active, ref.channel_name),
        frequency=_frequency_facts(frequency),
    )

    def load_samples():
        data = active.record.waveform_data
        return data["time"].to_numpy(), data[ref.channel_name].to_numpy()

    steps = _governed_steps(runtime, workspace_id, KIND_SOURCE, ref.source_id, ref.channel_name, active.record.waveform_data)
    return RmsDisplayChannelResult(ref, decide_rms_display_eligibility(facts, load_samples, steps=steps), frequency)


def _evaluate_calculated(
    workspace_id: str, ref: ChannelRef, *, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess, runtime: RmsDisplayRuntime | None = None,
) -> RmsDisplayChannelResult:
    channel = calc_registry.get(workspace_id, ref.calculated_channel_id)
    if channel is None:
        return RmsDisplayChannelResult(ref, unresolved(RmsDisplayReason.CHANNEL_NOT_FOUND), None)
    grounding = source_registry.get(workspace_id, channel.reference_source_id)
    if grounding is not None and not evaluate_operation(TimingFacts(grounding.metadata.coordinate_basis), tcap.OP_RMS).allowed:
        return RmsDisplayChannelResult(ref, unresolved(RmsDisplayReason.NO_PHYSICAL_TIME_SCALE), None)  # D3-S1
    frequency = frequency_access.for_source(workspace_id, channel.reference_source_id)
    try:
        get_calculated_result(workspace_id, ref.calculated_channel_id, source_registry=source_registry, calc_registry=calc_registry)
    except ImportServiceError:
        return RmsDisplayChannelResult(ref, unresolved(RmsDisplayReason.CHANNEL_UNAVAILABLE), frequency)

    leaves = _collect_leaf_authorities(channel, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry)
    calibration = CalibrationOutcome.AUTHORITY_MISSING if leaves.blocked_reason is not None else _outcome_from_authorities(leaves.authorities)
    stale = first_stale_input([ref], workspace_id=workspace_id, calc_registry=calc_registry, frequency_access=frequency_access) is not None
    facts = RmsDisplayFacts(
        engineering_type=channel.engineering_type, engineering_quantity_is_angle=False, declared_waveform_form=channel.waveform_form,
        calibration=calibration, frequency=_frequency_facts(frequency), stale=stale,
    )
    steps = _governed_steps(runtime, workspace_id, KIND_CALCULATED, ref.calculated_channel_id, "", channel.values)
    return RmsDisplayChannelResult(ref, decide_rms_display_eligibility(facts, lambda: (channel.time, channel.values), steps=steps), frequency)


def evaluate_rms_display_eligibility(
    workspace_id: str, refs: Sequence[ChannelRef], *, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess, runtime: RmsDisplayRuntime | None = None,
) -> list[RmsDisplayChannelResult]:
    """One result per reference, in the order given. The caller bounds the batch and rejects duplicates before calling. With a `runtime`
    the whole batch holds one in-flight eligibility slot (`RmsBusyError` when none is free) and its sample work is cached and governed."""
    if runtime is None:
        return _evaluate_all(workspace_id, refs, source_registry, calc_registry, frequency_access, None)
    with runtime.governor.eligibility_request():
        return _evaluate_all(workspace_id, refs, source_registry, calc_registry, frequency_access, runtime)


def _evaluate_all(workspace_id, refs, source_registry, calc_registry, frequency_access, runtime) -> list[RmsDisplayChannelResult]:
    results: list[RmsDisplayChannelResult] = []
    for ref in refs:
        try:
            if ref.kind == "source":
                result = _evaluate_source(
                    workspace_id, ref, source_registry=source_registry, frequency_access=frequency_access, runtime=runtime)
            else:
                result = _evaluate_calculated(
                    workspace_id, ref, source_registry=source_registry, calc_registry=calc_registry, frequency_access=frequency_access,
                    runtime=runtime)
        except (SourceNotFoundError, CalculatedChannelNotFoundError):
            result = RmsDisplayChannelResult(ref, unresolved(RmsDisplayReason.CHANNEL_NOT_FOUND), None)
        results.append(result)
    return results
