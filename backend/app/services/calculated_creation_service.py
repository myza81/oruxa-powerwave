"""Create and Save Calculated Channels from the redesigned editor (Slice 2F).

There is no second creation path here. A reviewed configuration is created by the very function every Create already uses,
`create_calculated_channel` (and `create_line_to_line_voltage_channels` for Line-to-Line), so values, timing, unit, engineering type,
waveform form, missing/invalid-value handling, naming, registration and per-unit seeding are the same code the legacy builder and the
Slice 2E Preview run. This module is only the GATE in front of them:

1. the configuration is re-validated NOW by the preflight at the samples depth, with the client's evidence-bound `{id, digest}`
   acknowledgements (never client-supplied booleans);
2. the digests the engineer reviewed must still be the current ones (`creation_configuration_changed`, 409), so a changed recording,
   calibration, frequency, input or parameter can never be created from a stale review;
3. the same readiness gate Preview uses (`require_ready`) refuses anything blocked, unacknowledged or incomplete;
4. the acknowledgement flags passed to Create come ONLY from findings whose acknowledgement state is `acknowledged`, mapped through
   each `ValidationCheck.acknowledgement` tuple (`acknowledged_flags`).

The name is deliberately NOT part of the review digests and NOT checked by the preflight here: `create_calculated_channel` owns every
naming rule (empty, length, duplicate) exactly as before, so a name can never be accepted by one path and refused by the other.

A per-workspace lock covers the duplicate-name check and the registry write (Create's name check and `calc_registry.add` are not
atomic, and sync routes run on a thread pool), so two overlapping requests for the same name can never both succeed. The registry
itself now registers a channel (or an all-or-nothing batch) atomically and name-unique, so the lock here is a second layer and the legacy
API routes are covered too. A client that cannot observe a request's outcome identifies its own result by the `creation_attempt_id` it
sent (stored on the channel), never by a name that another request could also have created; the route replays the stored result when the
same attempt is sent again.
"""

from __future__ import annotations

import dataclasses
import threading

from app.domain.calculated_channel import CalculatedChannel, ChannelRef
from app.domain.line_to_line_voltage import OP_LINE_TO_LINE_VOLTAGE, PAIR_OPERANDS, ROLE_KEY_BY_PHASE, pairs_for_output
from app.services.calculated_channel_preflight import DEPTH_SAMPLES, PreflightInput, run_preflight
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import create_calculated_channel
from app.services.calculated_preview_service import acknowledged_flags, require_ready
from app.services.engineering_context_registry import EngineeringContextRegistry
from app.services.errors import (
    CreationConfigurationChangedError,
    CreationNotReadyError,
    DedicatedReadinessRequiredError,
)
from app.services.line_to_line_voltage_service import check_line_to_line_readiness, create_line_to_line_voltage_channels
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.per_unit_registry import PerUnitRegistry
from app.services.workspace_registry import WorkspaceRegistry

_LOCKS_GUARD = threading.Lock()
_LOCKS: dict[str, threading.RLock] = {}


def _workspace_lock(workspace_id: str) -> threading.RLock:
    """Per-workspace RLock. Reentrant (H1): the API-level identity check (`replay_or_create_reviewed*`) and the inner Create both run
    under this lock, so a stored attempt is seen by every subsequent request before it decides to create."""
    with _LOCKS_GUARD:
        return _LOCKS.setdefault(workspace_id, threading.RLock())


def replay_or_create_reviewed(
    *, request: PreflightInput, name: str, workspace_id: str, source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry, per_unit_registry: PerUnitRegistry | None,
    frequency_access: NominalFrequencyAccess | None, expected_configuration_digest: str, expected_evidence_digest: str,
    creation_attempt_id: str | None, creation_request_identity: str | None,
) -> tuple[list[CalculatedChannel], bool]:
    """H1: the API-facing authority for reviewed Create. Replay-or-conflict happens UNDER the workspace lock (reentrant with the inner
    Create) and BEFORE any validation, so a legitimate retry always replays regardless of any evidence that has since changed, and a
    materially different request under the same attempt id is refused with `creation_attempt_conflict` before anything is created.

    Returns `(channels, replayed)`. The identity comparison uses the stored `creation_request_identity`; a historical pre-H1 channel
    (no stored identity) replays only when the operation and name still match — the exact DEC-190 legacy-compat behaviour."""
    from app.services.errors import CreationAttemptConflictError

    with _workspace_lock(workspace_id):
        if creation_attempt_id:
            existing = calc_registry.find_by_attempt(workspace_id, creation_attempt_id)
            if existing:
                stored = existing[0].creation_request_identity
                if stored is None:
                    # Pre-H1 historical channel: fall back to the previous operation+name check (never occurs for channels created by this
                    # version; kept so a mixed in-memory registry can replay one safely).
                    if existing[0].operation != request.operation or sorted(c.name for c in existing) != [name.strip()]:
                        raise CreationAttemptConflictError("This creation attempt was already used for a different request.")
                elif stored != creation_request_identity:
                    raise CreationAttemptConflictError("This creation attempt was already used for a different request.")
                return list(existing), True
        try:
            channel = create_reviewed_calculated_channel(
                request, name=name, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry,
                per_unit_registry=per_unit_registry, frequency_access=frequency_access,
                expected_configuration_digest=expected_configuration_digest, expected_evidence_digest=expected_evidence_digest,
                creation_attempt_id=creation_attempt_id, creation_request_identity=creation_request_identity)
        except Exception:
            # Any failure before name-uniqueness commit raises unchanged. A duplicate-name failure here (different attempt, same name) also
            # raises unchanged: the caller sees 400 duplicate_calculated_channel_name as the public contract says.
            raise
        return [channel], False


def replay_or_create_reviewed_line_to_line(
    *, workspace_id: str, engineering_context_id: str, output: str, names: dict[str, str] | None, applied_inputs: dict[str, ChannelRef],
    context_registry: EngineeringContextRegistry, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
    per_unit_registry: PerUnitRegistry | None, frequency_access: NominalFrequencyAccess, creation_attempt_id: str | None,
    creation_request_identity: str | None,
) -> tuple[list[CalculatedChannel], bool]:
    """H1 counterpart for the Line-to-Line reviewed-create route (atomic replay/conflict/create)."""
    from app.services.errors import CreationAttemptConflictError

    with _workspace_lock(workspace_id):
        if creation_attempt_id:
            existing = calc_registry.find_by_attempt(workspace_id, creation_attempt_id)
            if existing:
                stored = existing[0].creation_request_identity
                if stored is None:
                    if existing[0].operation != OP_LINE_TO_LINE_VOLTAGE or len(existing) != len(pairs_for_output(output)):
                        raise CreationAttemptConflictError("This creation attempt was already used for a different request.")
                elif stored != creation_request_identity:
                    raise CreationAttemptConflictError("This creation attempt was already used for a different request.")
                return list(existing), True
        channels = create_reviewed_line_to_line_voltage(
            workspace_id=workspace_id, engineering_context_id=engineering_context_id, output=output, names=names,
            applied_inputs=applied_inputs, context_registry=context_registry, source_registry=source_registry,
            calc_registry=calc_registry, per_unit_registry=per_unit_registry, frequency_access=frequency_access,
            creation_attempt_id=creation_attempt_id, creation_request_identity=creation_request_identity)
        return channels, False


def create_reviewed_calculated_channel(
    request: PreflightInput, *, name: str, workspace_id: str, source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry, per_unit_registry: PerUnitRegistry | None, frequency_access: NominalFrequencyAccess | None,
    expected_configuration_digest: str, expected_evidence_digest: str, creation_attempt_id: str | None = None,
    creation_request_identity: str | None = None,
) -> CalculatedChannel:
    if request.operation == OP_LINE_TO_LINE_VOLTAGE:
        raise DedicatedReadinessRequiredError("Line-to-Line Voltage is created with its own context request.")
    with _workspace_lock(workspace_id):
        validated = run_preflight(
            dataclasses.replace(request, depth=DEPTH_SAMPLES, name=None), workspace_id=workspace_id, source_registry=source_registry,
            calc_registry=calc_registry, frequency_access=frequency_access)
        if expected_configuration_digest != validated.configuration_digest or expected_evidence_digest != validated.evidence_digest:
            raise CreationConfigurationChangedError(
                "The configuration or its evidence changed since it was reviewed. Review it, preview it again, then create.")
        require_ready(validated, CreationNotReadyError, "creating")
        flags = acknowledged_flags(validated)
        assigned = [ref for ref in request.inputs if ref is not None]
        # Create's own function: its validation re-runs every check (with only the acknowledged flags set), then it evaluates,
        # registers and seeds the per-unit assignment. Its refusals (including the name rules) propagate unchanged.
        return create_calculated_channel(
            workspace_id=workspace_id, name=name, operation=request.operation, inputs=assigned, parameters=dict(request.parameters or {}),
            source_registry=source_registry, calc_registry=calc_registry, per_unit_registry=per_unit_registry,
            null_policy=request.null_policy, estimation_method=request.estimation_method, max_gap_value=request.max_gap_value,
            max_gap_unit=request.max_gap_unit, local_mean_radius=request.local_mean_radius, frequency_access=frequency_access,
            override=flags.get("override", False), voltage_reference_confirmed=flags.get("voltage_reference_confirmed", False),
            phase_pairing_confirmed=flags.get("phase_pairing_confirmed", False), creation_attempt_id=creation_attempt_id,
            creation_request_identity=creation_request_identity, record_acknowledgements=True)


def _ref_key(ref: ChannelRef) -> tuple:
    return ref.kind, ref.source_id, ref.channel_name, ref.calculated_channel_id


def create_reviewed_line_to_line_voltage(
    *, workspace_id: str, engineering_context_id: str, output: str, names: dict[str, str] | None, applied_inputs: dict[str, ChannelRef],
    context_registry: EngineeringContextRegistry, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
    per_unit_registry: PerUnitRegistry | None, frequency_access: NominalFrequencyAccess, creation_attempt_id: str | None = None,
    creation_request_identity: str | None = None,
) -> list[CalculatedChannel]:
    """The references the engineer reviewed must be the ones current readiness resolves (checked before anything is built); then the
    dedicated Create runs unchanged, so its atomic All Three commit, rollback, naming rules and per-unit seeding stay its own."""
    with _workspace_lock(workspace_id):
        readiness = check_line_to_line_readiness(
            workspace_id=workspace_id, engineering_context_id=engineering_context_id, context_registry=context_registry,
            source_registry=source_registry, calc_registry=calc_registry, frequency_access=frequency_access)
        for pair in pairs_for_output(output) if output in ("AB", "BC", "CA", "all_three") else []:
            for phase in PAIR_OPERANDS[pair]:
                role = ROLE_KEY_BY_PHASE[phase]
                current, reviewed = readiness.roles[role].channel_ref, applied_inputs.get(role)
                # A role current readiness cannot resolve at all is refused by Create itself (line_to_line_inputs_unavailable).
                if reviewed is None or (current is not None and _ref_key(current) != _ref_key(reviewed)):
                    raise CreationConfigurationChangedError(
                        "The Engineering Context now resolves different inputs than the ones reviewed. Use the updated inputs, "
                        "preview again, then create.")
        return create_line_to_line_voltage_channels(
            workspace_id=workspace_id, engineering_context_id=engineering_context_id, output=output, names=names,
            context_registry=context_registry, source_registry=source_registry, calc_registry=calc_registry,
            frequency_access=frequency_access, per_unit_registry=per_unit_registry, creation_attempt_id=creation_attempt_id,
            creation_request_identity=creation_request_identity)
