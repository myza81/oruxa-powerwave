"""Read-only contextual preflight for the generic calculated-channel operations (C3 Stage 1, D-1 / D-2 / D-4 / D-5).

The preflight answers "what would Create say about this configuration, right now?" without creating anything. It does not
re-implement any engineering rule: it drives `VALIDATION_CHECKS` (the very checks `create_calculated_channel` runs, in the same
order, extracted unchanged into `CalculationValidation`) one check at a time and turns each exception into a typed finding.

Stages (D-5): A structural, B metadata and authority (registries, no sample scan; resolving a calculated input whose dependency
tree spans several recordings is the one stage-B step that compares time arrays, and is flagged as such), C reads input samples.
At depth "metadata" every check that would scan a sample array is reported `pending` ("samples_deferred") instead of being skipped
silently, and the verdict can then never be `valid`. Stage D (the authoritative revalidation at Preview or Create) is Create itself,
which always re-runs every check and the calculation. A condition that only the calculation can decide (ROCOF: whether a complete
window of valid samples exists) is a stage-D check reported `pending` ("calculation_required"), so such a configuration is never
labelled valid; its refusal codes are in `CALCULATION_TIME_CONDITIONS`.

Read-only by construction: the registries are only read (`get`/`list`), no sample array is copied or written, no draft or
acknowledgement is stored. Acknowledgements are bound to the evidence they address (digest below) and verified against the
current evidence on every call; Create keeps its own flags and re-derives everything.

Line-to-Line Voltage keeps its dedicated context/readiness authority and is not a preflight operation.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from typing import Any

from app.domain.calculated_channel import (
    DEFAULT_NULL_POLICY,
    OP_RMS,
    OP_ROCOF,
    POWER_OPERATIONS,
    THREE_PHASE_POWER_OPERATIONS,
    ChannelRef,
)
from app.domain.channel_classification import UNDEFINED
from app.domain.rms_prerequisites import InputForm, classify_input_form, form_requires_detector
from app.domain.voltage_reference import detect_voltage_reference
from app.domain.physical_calibration import CALIBRATION_UNVERIFIED
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import (
    VALIDATION_CHECKS,
    CalculationValidation,
    ValidationCheck,
    _collect_leaf_authorities,
    check_rocof_eligibility,
    operation_arity,
)
from app.services.errors import ImportServiceError, InvalidOperationArityError
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.workspace_registry import WorkspaceRegistry

DEPTH_METADATA = "metadata"
DEPTH_SAMPLES = "samples"
DEPTHS = (DEPTH_METADATA, DEPTH_SAMPLES)

VERDICT_VALID = "valid"
VERDICT_BLOCKED = "blocked"
VERDICT_ACKNOWLEDGEMENT_REQUIRED = "acknowledgement_required"
VERDICT_ADDITIONAL_VALIDATION_REQUIRED = "additional_validation_required"

SEVERITY_BLOCKER = "blocker"
SEVERITY_ACKNOWLEDGEMENT_REQUIRED = "acknowledgement_required"
SEVERITY_ADVISORY = "advisory"
SEVERITY_PENDING = "pending"

CHECK_PASSED = "passed"
CHECK_FAILED = "failed"
CHECK_PENDING = "pending"
CHECK_SKIPPED = "skipped"
CHECK_ACKNOWLEDGEMENT_REQUIRED = "acknowledgement_required"
CHECK_ACKNOWLEDGED = "acknowledged"
#: A prerequisite check is satisfied for its dependants when it passed or only awaits an acknowledgement.
_SATISFIED = {CHECK_PASSED, CHECK_ACKNOWLEDGEMENT_REQUIRED, CHECK_ACKNOWLEDGED}

ACK_REQUIRED = "required"
ACK_ACKNOWLEDGED = "acknowledged"
ACK_STALE = "stale"

REASON_SAMPLES_DEFERRED = "samples_deferred"
REASON_AWAITING_PARAMETER = "awaiting_parameter"
REASON_AWAITING_INPUTS = "awaiting_inputs"
REASON_BLOCKED_PREREQUISITE = "blocked_prerequisite"
REASON_CALCULATION_REQUIRED = "calculation_required"

#: The refusal codes only the calculation itself can produce for an operation (each has a stage-D check that is always pending).
CALCULATION_TIME_CONDITIONS: dict[str, tuple[str, ...]] = {
    OP_ROCOF: ("rocof_insufficient_data",),
}

_CALCULATION_MESSAGES = {
    "rocof_window_fit": "Whether a complete window of valid samples fits is decided when the preview is calculated.",
}

#: Parameters each acknowledgement is bound to, in addition to the ordered inputs and the evidence (D-4).
_ACK_PARAMETERS: dict[str, tuple[str, ...]] = {
    "rms_override": ("nominal_frequency_hz", "nominal_frequency_basis"),
    "rocof_override": (),
    "phase_pairing": (),
    "voltage_reference": (),
}

_AWAITING_MESSAGES = {
    "constant": "Enter the constant.",
    "rms_nominal_frequency": "Choose the nominal frequency.",
}

_UNDEFINED_ADVISORY_CHECKS = {"power_input_types", "p3_input_types"}
_FREQUENCY_ADVISORY_CHECKS = {"power_nominal_frequency", "p3_nominal_frequency", "rms_nominal_frequency"}


@dataclass(frozen=True, slots=True)
class PreflightAcknowledgement:
    id: str
    digest: str


@dataclass(frozen=True, slots=True)
class PreflightInput:
    """One proposed configuration. `inputs` keeps slot order; a `None` entry is a slot that is not assigned yet."""

    operation: str
    inputs: tuple[ChannelRef | None, ...]
    parameters: dict | None = None
    name: str | None = None
    null_policy: str = DEFAULT_NULL_POLICY
    estimation_method: str | None = None
    max_gap_value: int | None = None
    max_gap_unit: str | None = None
    local_mean_radius: int | None = None
    acknowledgements: tuple[PreflightAcknowledgement, ...] = ()
    depth: str = DEPTH_METADATA
    draft: dict | None = None


@dataclass(frozen=True, slots=True)
class AcknowledgementInfo:
    id: str
    digest: str
    state: str  # ACK_REQUIRED | ACK_ACKNOWLEDGED | ACK_STALE


@dataclass(frozen=True, slots=True)
class PreflightFinding:
    check_id: str
    code: str
    severity: str
    message: str
    input_index: int | None = None
    acknowledgement: AcknowledgementInfo | None = None
    detail: dict = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class CheckOutcome:
    id: str
    stage: str
    status: str
    reads_samples: bool = False
    reason: str | None = None


@dataclass(frozen=True, slots=True)
class PreflightResult:
    verdict: str
    depth: str
    configuration_digest: str
    evidence_digest: str
    checks: tuple[CheckOutcome, ...]
    findings: tuple[PreflightFinding, ...]
    facts: dict
    #: Checks that scanned a sample array while producing this result (the actual processing cost).
    samples_scanned: tuple[str, ...]
    #: Check ids that were not performed and are still required before the configuration can be called calculation-ready.
    deferred_checks: tuple[str, ...]
    calculation_time_conditions: tuple[str, ...]
    draft: dict | None = None


# ----------------------------------------------------------------------------------------------------------------------
# Identity and evidence
# ----------------------------------------------------------------------------------------------------------------------
def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)


def _digest(value: Any) -> str:
    return hashlib.sha256(_canonical(value).encode("utf-8")).hexdigest()


def _ref_key(ref: ChannelRef | None) -> list | None:
    if ref is None:
        return None
    return [ref.kind, ref.source_id, ref.channel_name, ref.calculated_channel_id]


def configuration_digest(request: PreflightInput) -> str:
    """Identity of the proposed configuration: operation, ordered inputs and every parameter. Not the name, the depth, the
    acknowledgements or any presentation state, so search, filters, resizing, themes, focus and display aliases cannot change it."""
    return _digest({
        "operation": request.operation,
        "inputs": [_ref_key(r) for r in request.inputs],
        "parameters": request.parameters or {},
        "null_policy": request.null_policy,
        "estimation": [request.estimation_method, request.max_gap_value, request.max_gap_unit, request.local_mean_radius],
    })


def _timing_identity(resolved) -> dict:
    n = int(resolved.time.shape[0])
    return {
        "reference_source_id": resolved.reference_source_id, "start_epoch": resolved.start_epoch, "count": n,
        "first": float(resolved.time[0]) if n else None, "last": float(resolved.time[-1]) if n else None,
    }


def _calibration_evidence(ref: ChannelRef, v: CalculationValidation) -> dict:
    """The calibration authority state of one input, read from the same records `_check_creation_authority` reads."""
    if ref.kind == "source":
        active = v.source_registry.get(v.workspace_id, ref.source_id)
        if active is None:
            return {"source": "missing"}
        channel = next((c for c in active.record.analog_channels if c.name == ref.channel_name), None)
        authority = getattr(channel, "calibration_authority", None) if channel is not None else None
        return {"status": getattr(authority, "status", None), "reason": getattr(authority, "reason", None)}
    calc = v.calc_registry.get(v.workspace_id, ref.calculated_channel_id)
    if calc is None:
        return {"calculated": "missing"}
    leaf = _collect_leaf_authorities(calc, workspace_id=v.workspace_id, source_registry=v.source_registry, calc_registry=v.calc_registry)
    return {"blocked": leaf.blocked_reason,
            "statuses": sorted({str(getattr(a, "status", None)) for a in leaf.authorities if a is not None})}


def _nominal_frequency_evidence(v: CalculationValidation) -> dict | None:
    """The effective nominal-frequency authority of the recordings read, for the operations that depend on it."""
    if v.frequency_access is None or not v.resolved:
        return None
    if v.operation not in POWER_OPERATIONS and v.operation not in THREE_PHASE_POWER_OPERATIONS and v.operation != OP_RMS:
        return None
    ids = [v.first.reference_source_id] if v.operation == OP_RMS else [r.reference_source_id for r in v.resolved]
    outcome = v.frequency_access.for_sources(v.workspace_id, ids)
    return {
        "status": outcome.status, "common_hz": outcome.common_hz,
        "members": [[m.source_id, m.hz, m.origin, m.revision] for m in outcome.members],
    }


def _frequency_is_assumed(v: CalculationValidation) -> bool:
    """True when any recording read by this calculation has the assumed default as its effective nominal frequency."""
    if v.frequency_access is None or not v.resolved:
        return False
    ids = [v.first.reference_source_id] if v.operation == OP_RMS else [r.reference_source_id for r in v.resolved]
    return any(member.assumed for member in v.frequency_access.for_sources(v.workspace_id, ids).members)


def _evidence_context(v: CalculationValidation, refs: tuple[ChannelRef | None, ...]) -> dict:
    inputs = []
    for index, ref in enumerate(refs):
        entry: dict = {"ref": _ref_key(ref)}
        if ref is not None:
            entry["calibration"] = _calibration_evidence(ref, v)
        inputs.append(entry)
    assigned = [i for i, r in enumerate(refs) if r is not None]
    for slot, resolved in zip(assigned, v.resolved):
        inputs[slot].update({
            "timing": _timing_identity(resolved), "engineering_type": resolved.engineering_type, "unit": resolved.unit,
            "waveform_form": resolved.waveform_form,
        })
    return {"inputs": inputs, "frequency_authority": _nominal_frequency_evidence(v)}


def _ack_evidence(ack_id: str, v: CalculationValidation, exc: ImportServiceError) -> dict:
    """The facts a given acknowledgement addresses. Every fact is read from the validation's own results."""
    evidence: dict = {"reason": exc.message}
    if ack_id == "phase_pairing":
        input_names, v_infos, i_infos, v_tokens, i_tokens = v._p3_token_data()
        evidence.update({
            "input_names": input_names, "voltage_tokens": list(v_tokens), "current_tokens": list(i_tokens),
            "voltage_contexts": [info[1] for info in v_infos], "current_contexts": [info[1] for info in i_infos],
            "distinct_sources": sorted({r.reference_source_id for r in v.resolved}),
        })
    elif ack_id == "voltage_reference":
        names = v._p3_voltage_names()
        detection = detect_voltage_reference(names)
        evidence.update({"voltage_names": names, "detected_reference": detection.reference, "detection_reason": detection.reason})
    elif ack_id == "rocof_override":
        evidence["engineering_type"] = v.first.engineering_type
        # The backend's own classification, so a client never re-derives the Undefined versus known-other distinction:
        # "uncertain" (not identified as frequency) or "not_frequency" (a known other quantity).
        evidence["status"] = check_rocof_eligibility(v.first.engineering_type).status
    elif ack_id == "rms_override":
        evidence["waveform_form"] = v.first.waveform_form
    return evidence


def _ack_digest(ack_id: str, v: CalculationValidation, request: PreflightInput, context: dict, evidence: dict) -> str:
    keys = _ACK_PARAMETERS.get(ack_id, ())
    parameters = {k: (request.parameters or {}).get(k) for k in keys}
    return _digest({"ack": ack_id, "operation": request.operation, "inputs": [_ref_key(r) for r in request.inputs],
                    "parameters": parameters, "context": context, "evidence": evidence})


_DETECTOR_ADVISORIES = {
    InputForm.RMS_OR_MAGNITUDE: (
        "input_form_looks_rms",
        "The samples of this channel look like an RMS or magnitude series, not an instantaneous waveform. Power calculated from them can be wrong."),
    InputForm.UNCERTAIN: (
        "input_form_unconfirmed", "The software could not confirm that this channel holds instantaneous waveform samples."),
}


def _detector_advisories(v: CalculationValidation, status: dict[str, str], slot, findings: list[PreflightFinding]) -> bool:
    """D-3c: ADVISORY ONLY. For the power operations, an input whose waveform form is undeclared (`unknown`) is classified by the
    one shared detector; a likely RMS/magnitude or unconfirmed result is reported as an advisory and never blocks or needs an
    acknowledgement. Samples depth only, only once every blocking check has passed, never in Create. Cost is bounded by the
    detector's own one-second slice (`rms_detector.MAX_SLICE_SECONDS`). Returns True when the detector actually read samples."""
    family = "power_input_form" if v.operation in POWER_OPERATIONS else "p3_input_form" if v.operation in THREE_PHASE_POWER_OPERATIONS else None
    if family is None or status.get(family) != CHECK_PASSED or v.power_frequency is None:
        return False
    ran = False
    for index, resolved in enumerate(v.resolved):
        if not form_requires_detector(resolved.waveform_form):
            continue
        ran = True
        outcome = classify_input_form(resolved.waveform_form, resolved.time, resolved.values, v.power_frequency.hz).outcome
        if outcome in _DETECTOR_ADVISORIES:
            code, message = _DETECTOR_ADVISORIES[outcome]
            findings.append(PreflightFinding(family, code, SEVERITY_ADVISORY, message, slot(index)))
    return ran


# ----------------------------------------------------------------------------------------------------------------------
# Orchestration
# ----------------------------------------------------------------------------------------------------------------------
def run_preflight(
    request: PreflightInput, *, workspace_id: str, source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry, frequency_access: NominalFrequencyAccess | None,
) -> PreflightResult:
    assigned = [r for r in request.inputs if r is not None]
    unassigned = [i for i, r in enumerate(request.inputs) if r is None]
    v = CalculationValidation(
        workspace_id=workspace_id, name=request.name, check_name=request.name is not None, operation=request.operation,
        inputs=assigned, parameters=request.parameters, source_registry=source_registry, calc_registry=calc_registry,
        null_policy=request.null_policy, estimation_method=request.estimation_method, max_gap_value=request.max_gap_value,
        max_gap_unit=request.max_gap_unit, local_mean_radius=request.local_mean_radius, frequency_access=frequency_access,
    )
    supplied_acks = {a.id: a.digest for a in request.acknowledgements}
    slots = [i for i, r in enumerate(request.inputs) if r is not None]

    def slot(index: int | None) -> int | None:
        """The validation sees only the assigned inputs in order; findings and `facts` speak in slot indexes (a draft may have a gap)."""
        return slots[index] if index is not None and 0 <= index < len(slots) else index

    status: dict[str, str] = {}
    outcomes: list[CheckOutcome] = []
    findings: list[PreflightFinding] = []
    scanned: list[str] = []
    deferred: list[str] = []

    def context() -> dict:
        # Computed lazily and once per acknowledgement decision (the evidence at that moment).
        return _evidence_context(v, request.inputs)

    def record(check: ValidationCheck, state: str, *, reads: bool = False, reason: str | None = None) -> None:
        status[check.id] = state
        outcomes.append(CheckOutcome(check.id, check.stage, state, reads, reason))

    def blocker(check: ValidationCheck, exc: ImportServiceError) -> PreflightFinding:
        return PreflightFinding(check.id, exc.code, SEVERITY_BLOCKER, exc.message, slot(getattr(exc, "input_index", None)))

    for check in VALIDATION_CHECKS:
        if not check.applies(v):
            continue
        if any(status.get(n) not in _SATISFIED for n in check.needs):
            record(check, CHECK_SKIPPED, reason=REASON_BLOCKED_PREREQUISITE)
            continue
        if check.calculation_only:
            record(check, CHECK_PENDING, reason=REASON_CALCULATION_REQUIRED)
            findings.append(PreflightFinding(
                check.id, "calculation_required", SEVERITY_PENDING, _CALCULATION_MESSAGES.get(check.id, "Decided when the preview is calculated.")))
            continue
        if check.id == "operation_arity" and unassigned:
            record(check, CHECK_PENDING, reason=REASON_AWAITING_INPUTS)
            findings.append(PreflightFinding(
                check.id, "inputs_incomplete", SEVERITY_PENDING,
                "Assign every input before this can be validated.", None, None, {"unassigned_slots": unassigned}))
            continue
        if check.awaiting(v):
            record(check, CHECK_PENDING, reason=REASON_AWAITING_PARAMETER)
            findings.append(PreflightFinding(
                check.id, "parameter_required", SEVERITY_PENDING, _AWAITING_MESSAGES.get(check.id, "A required setting is missing.")))
            continue
        reads = bool(check.reads_samples(v))
        if reads and request.depth != DEPTH_SAMPLES:
            record(check, CHECK_PENDING, reads=True, reason=REASON_SAMPLES_DEFERRED)
            deferred.append(check.id)
            findings.append(PreflightFinding(
                check.id, "samples_check_deferred", SEVERITY_PENDING,
                "This check reads the recorded samples and has not been run yet."))
            continue
        if reads:
            scanned.append(check.id)

        try:
            check.run(v)
        except ImportServiceError as exc:
            if check.acknowledgement is not None and isinstance(exc, check.acknowledgement[2]):
                ack_id, flag, _ = check.acknowledgement
                ctx = context()
                evidence = _ack_evidence(ack_id, v, exc)
                digest = _ack_digest(ack_id, v, request, ctx, evidence)
                supplied = supplied_acks.get(ack_id)
                state = ACK_ACKNOWLEDGED if supplied == digest else (ACK_STALE if supplied is not None else ACK_REQUIRED)
                setattr(v, flag, True)  # continue as if acknowledged, so later independent problems are still reported
                try:
                    check.run(v)
                except ImportServiceError as later:
                    findings.append(blocker(check, later))
                    record(check, CHECK_FAILED, reads=reads)
                    continue
                severity = SEVERITY_ADVISORY if state == ACK_ACKNOWLEDGED else SEVERITY_ACKNOWLEDGEMENT_REQUIRED
                findings.append(PreflightFinding(
                    check.id, exc.code, severity, exc.message, slot(getattr(exc, "input_index", None)),
                    AcknowledgementInfo(ack_id, digest, state), evidence))
                record(check, CHECK_ACKNOWLEDGED if state == ACK_ACKNOWLEDGED else CHECK_ACKNOWLEDGEMENT_REQUIRED, reads=reads)
                continue
            if isinstance(exc, InvalidOperationArityError) and len(assigned) < operation_arity(request.operation)[0]:
                record(check, CHECK_PENDING, reason=REASON_AWAITING_INPUTS)
                findings.append(PreflightFinding(
                    check.id, "inputs_incomplete", SEVERITY_PENDING, "Assign every input before this can be validated."))
                continue
            findings.append(blocker(check, exc))
            record(check, CHECK_FAILED, reads=reads)
            continue
        record(check, CHECK_PASSED, reads=reads)
        if check.id in _UNDEFINED_ADVISORY_CHECKS:
            for index, resolved in enumerate(v.resolved):
                if resolved.engineering_type == UNDEFINED:
                    findings.append(PreflightFinding(
                        check.id, "input_type_undefined", SEVERITY_ADVISORY,
                        "This channel's quantity is not identified; it is accepted for this slot.", slot(index)))
        if check.id == "calibration_authority":
            # DEC-213: an explicitly Unverified input is admitted for exploratory use only (the limitation is inherited by results).
            for index, ref in enumerate(assigned):
                evidence = _calibration_evidence(ref, v)
                if evidence.get("status") == CALIBRATION_UNVERIFIED or CALIBRATION_UNVERIFIED in evidence.get("statuses", ()):
                    findings.append(PreflightFinding(
                        check.id, "calibration_unverified", SEVERITY_ADVISORY,
                        "This channel's physical calibration is unverified; results are for exploratory use.", slot(index)))
        if check.id in _FREQUENCY_ADVISORY_CHECKS and _frequency_is_assumed(v):
            # DEC-217 / NF-3F: the assumed-frequency provenance is preserved, never presented as a declared value.
            findings.append(PreflightFinding(
                check.id, "frequency_assumed_default", SEVERITY_ADVISORY,
                "The recording does not declare a nominal frequency; the default is assumed."))

    if request.depth == DEPTH_SAMPLES and not any(f.severity == SEVERITY_BLOCKER for f in findings):
        scanned_form = _detector_advisories(v, status, slot, findings)
        if scanned_form:
            scanned.append("power_input_form_detector")
            outcomes.append(CheckOutcome("power_input_form_detector", "C", CHECK_PASSED, True))

    findings_t = tuple(findings)
    open_acks = any(f.severity == SEVERITY_ACKNOWLEDGEMENT_REQUIRED for f in findings_t)
    if any(f.severity == SEVERITY_BLOCKER for f in findings_t):
        verdict = VERDICT_BLOCKED
    elif open_acks:
        verdict = VERDICT_ACKNOWLEDGEMENT_REQUIRED
    elif any(f.severity == SEVERITY_PENDING for f in findings_t):
        verdict = VERDICT_ADDITIONAL_VALIDATION_REQUIRED
    else:
        verdict = VERDICT_VALID

    final_context = context()
    facts: dict = {
        "inputs": [
            {"index": i, "assigned": r is not None, **({k: val for k, val in final_context["inputs"][i].items() if k != "ref"})}
            for i, r in enumerate(request.inputs)
        ],
        "frequency_authority": final_context["frequency_authority"],
        "output_unit": v.output_unit if status.get("units") in _SATISFIED else None,
    }
    if v.voltage_reference is not None:
        # PU model section 7: detection is evidence ("Auto"), the engineer's confirmation is authority; both are reported, never merged.
        facts["voltage_reference"] = {
            "reference": v.voltage_reference.reference, "reason": v.voltage_reference.reason,
            "evidence_names": list(v.voltage_reference.evidence_names), "confirmed": bool(v.voltage_reference_confirmed),
        }
    return PreflightResult(
        verdict=verdict, depth=request.depth, configuration_digest=configuration_digest(request),
        evidence_digest=_digest(final_context), checks=tuple(outcomes), findings=findings_t, facts=facts,
        samples_scanned=tuple(scanned), deferred_checks=tuple(deferred),
        calculation_time_conditions=CALCULATION_TIME_CONDITIONS.get(request.operation, ()),
        draft=request.draft,
    )
