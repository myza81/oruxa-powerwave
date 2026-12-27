"""Calculated Waveform Preview (Slice 2E): evaluate a proposed calculated channel WITHOUT creating it.

There is no second calculation engine here. A preview is Create with its last two steps removed:

    Create  = validate  -> evaluate (`build_calculated_channel`) -> register -> seed per-unit
    Preview = validate  -> evaluate (`build_calculated_channel`) -> display-range extraction

`build_calculated_channel` and `build_line_to_line_voltage_channels` are the very functions Create calls, so values, timing, unit,
engineering type, waveform form, missing/invalid-value handling and every refusal are the same code. The one deliberate difference is
that the name is not checked (a preview is never named, saved or found by name).

Nothing is stored: the evaluated arrays live only for the duration of the request. No registry (`CalculatedChannelRegistry`,
per-unit, measurement-group, Engineering Context) is written, no id exists for the result, and a source array is never modified.
Because the evaluation runs over the full native extent and the requested range is clipped and reduced afterwards (exactly like a
saved channel's waveform), windowed operations (RMS, ROCOF, power) are never evaluated on a sub-range and so never differ at the edges
of a zoom. A zoom therefore re-requests the preview; whether that is fast enough is measured, and a server-side result cache is
deliberately NOT added (it would be a new architectural dependency, reported to the owner).

Acknowledgements are evidence-bound exactly as in the preflight: the preview re-runs the preflight at the samples depth with the
client's `{id, digest}` pairs, takes a flag (`override`, `voltage_reference_confirmed`, `phase_pairing_confirmed`) ONLY from a finding
whose acknowledgement state is `acknowledged`, and evaluates with a FRESH validation carrying exactly those flags (the preflight's own
validation object sets every flag to keep scanning, so it is never reused for evaluation).
"""

from __future__ import annotations

import dataclasses
import threading
import time
from dataclasses import dataclass, field

from app.domain.calculated_channel import CalculatedChannel, ChannelRef
from app.domain.line_to_line_voltage import OP_LINE_TO_LINE_VOLTAGE, PAIR_OPERANDS, ROLE_KEY_BY_PHASE, pairs_for_output
from app.services.calculated_channel_preflight import (
    DEPTH_SAMPLES,
    SEVERITY_ACKNOWLEDGEMENT_REQUIRED,
    SEVERITY_BLOCKER,
    SEVERITY_PENDING,
    PreflightInput,
    PreflightResult,
    run_preflight,
)
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import (
    VALIDATION_CHECKS,
    CalculatedWaveformRangeResult,
    CalculationValidation,
    build_calculated_channel,
    extract_calculated_waveform_range,
    run_validation_checks,
)
from app.services.calculated_timing_service import calculated_timing_metadata
from app.services.engineering_context_registry import EngineeringContextRegistry
from app.services.errors import (
    DedicatedReadinessRequiredError,
    ImportServiceError,
    PreviewConfigurationChangedError,
    PreviewNotReadyError,
)
from app.services.line_to_line_voltage_service import build_line_to_line_voltage_channels
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.waveform_service import DEFAULT_POINT_BUDGET
from app.services.workspace_registry import WorkspaceRegistry

PREVIEW_NAME = "Preview"
RESULT_KEY = "result"
#: Bounded concurrency: a preview holds the evaluated arrays only while it runs, so at most this many are in memory at once. A sync
#: evaluation cannot be interrupted once it has started (the client aborts its request and discards the reply).
MAX_CONCURRENT_PREVIEWS = 2
_GATE = threading.BoundedSemaphore(MAX_CONCURRENT_PREVIEWS)


@dataclass(frozen=True, slots=True)
class PreviewWindow:
    start_time: float | None = None
    end_time: float | None = None
    point_budget: int = DEFAULT_POINT_BUDGET


@dataclass(slots=True)
class PreviewOutput:
    key: str
    channel: CalculatedChannel
    waveform: CalculatedWaveformRangeResult
    timing_source_ids: list[str] = field(default_factory=list)


@dataclass(slots=True)
class PreviewResult:
    operation: str
    outputs: list[PreviewOutput]
    configuration_digest: str | None
    evidence_digest: str | None
    evaluation_ms: float
    draft: dict | None = None


def acknowledged_flags(result: PreflightResult) -> dict[str, bool]:
    """The `CalculationValidation` flag each ACKNOWLEDGED finding sets, read from the check table (never a hand-kept map)."""
    flag_by_check = {check.id: check.acknowledgement[1] for check in VALIDATION_CHECKS if check.acknowledgement is not None}
    return {
        flag_by_check[f.check_id]: True
        for f in result.findings
        if f.acknowledgement is not None and f.acknowledgement.state == "acknowledged" and f.check_id in flag_by_check
    }


def require_ready(result: PreflightResult, refuse: type[ImportServiceError] = PreviewNotReadyError, verb: str = "previewing") -> None:
    """A preview needs what Create needs: nothing blocked, every required acknowledgement given for the CURRENT evidence, and nothing
    pending except the conditions only the calculation can decide (those are decided by the evaluation below, so a configuration that
    awaits only its own calculation can be previewed: no circular dependency). Slice 2F: Create runs this same gate (the creation
    service passes its own refusal class and verb), so Preview and Create can never disagree about what is ready."""
    blockers = [f for f in result.findings if f.severity == SEVERITY_BLOCKER]
    if blockers:
        raise refuse(blockers[0].message)
    if any(f.severity == SEVERITY_ACKNOWLEDGEMENT_REQUIRED for f in result.findings):
        raise refuse(f"Confirm the required items before {verb}.")
    pending = [f for f in result.findings if f.severity == SEVERITY_PENDING and f.code != "calculation_required"]
    if pending:
        raise refuse(f"Complete the configuration before {verb}.")


def _extract(channel: CalculatedChannel, window: PreviewWindow, *, workspace_id, source_registry, calc_registry) -> PreviewOutput:
    waveform = extract_calculated_waveform_range(
        channel, start_time=window.start_time, end_time=window.end_time, point_budget=window.point_budget,
        workspace_id=workspace_id, calc_registry=calc_registry, source_registry=source_registry)
    timing = calculated_timing_metadata(channel, source_registry=source_registry, calc_registry=calc_registry)
    return PreviewOutput(RESULT_KEY, channel, waveform, list(timing["timing_source_ids"]))


def preview_calculated_channel(
    request: PreflightInput, *, workspace_id: str, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess | None, window: PreviewWindow,
    expected_configuration_digest: str | None = None, expected_evidence_digest: str | None = None,
) -> PreviewResult:
    if request.operation == OP_LINE_TO_LINE_VOLTAGE:
        raise DedicatedReadinessRequiredError("Line-to-Line Voltage is previewed with its own context request.")
    with _GATE:
        started = time.perf_counter()
        validated = run_preflight(
            dataclasses.replace(request, depth=DEPTH_SAMPLES, name=None), workspace_id=workspace_id, source_registry=source_registry,
            calc_registry=calc_registry, frequency_access=frequency_access)
        if (expected_configuration_digest is not None and expected_configuration_digest != validated.configuration_digest) or (
                expected_evidence_digest is not None and expected_evidence_digest != validated.evidence_digest):
            raise PreviewConfigurationChangedError(
                "The configuration or its evidence changed since it was validated. Review it, then preview again.")
        require_ready(validated)
        assigned = [ref for ref in request.inputs if ref is not None]
        validation = CalculationValidation(
            workspace_id=workspace_id, name=None, check_name=False, operation=request.operation, inputs=assigned,
            parameters=request.parameters, source_registry=source_registry, calc_registry=calc_registry,
            null_policy=request.null_policy, estimation_method=request.estimation_method, max_gap_value=request.max_gap_value,
            max_gap_unit=request.max_gap_unit, local_mean_radius=request.local_mean_radius, frequency_access=frequency_access,
            **acknowledged_flags(validated))
        run_validation_checks(validation)           # Create's own validation, with only the acknowledged flags set
        channel = build_calculated_channel(validation, preview_name=PREVIEW_NAME)
        output = _extract(channel, window, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry)
        return PreviewResult(
            operation=request.operation, outputs=[output], configuration_digest=validated.configuration_digest,
            evidence_digest=validated.evidence_digest, evaluation_ms=(time.perf_counter() - started) * 1000.0, draft=request.draft)


def _ref_key(ref: ChannelRef) -> tuple:
    return ref.kind, ref.source_id, ref.channel_name, ref.calculated_channel_id


def preview_line_to_line_voltage(
    *, workspace_id: str, engineering_context_id: str, output: str, applied_inputs: dict[str, ChannelRef],
    context_registry: EngineeringContextRegistry, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess, window: PreviewWindow, draft: dict | None = None,
) -> PreviewResult:
    """Every requested output is built by the dedicated Create builder (atomic: an unavailable pair refuses the whole request, so All
    Three is never silently a subset). The references the engineer is looking at must be the ones current readiness resolves."""
    with _GATE:
        started = time.perf_counter()
        channels = build_line_to_line_voltage_channels(
            workspace_id=workspace_id, engineering_context_id=engineering_context_id, output=output, names=None,
            context_registry=context_registry, source_registry=source_registry, calc_registry=calc_registry,
            frequency_access=frequency_access, check_names=False)
        outputs: list[PreviewOutput] = []
        for pair, channel in zip(pairs_for_output(output), channels):
            expected = [applied_inputs.get(ROLE_KEY_BY_PHASE[phase]) for phase in PAIR_OPERANDS[pair]]
            if any(ref is None for ref in expected) or [_ref_key(r) for r in channel.inputs] != [_ref_key(r) for r in expected]:
                raise PreviewConfigurationChangedError(
                    "The Engineering Context now resolves different inputs than the ones applied. Use the updated inputs, then preview again.")
            extracted = _extract(channel, window, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry)
            extracted.key = pair
            outputs.append(extracted)
        return PreviewResult(
            operation=OP_LINE_TO_LINE_VOLTAGE, outputs=outputs, configuration_digest=None, evidence_digest=None,
            evaluation_ms=(time.perf_counter() - started) * 1000.0, draft=draft)
