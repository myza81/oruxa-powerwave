"""Calculated Channels orchestration (Phase 5A, DEC-047).

Resolves `ChannelRef`s against the live source (`WorkspaceRegistry`) and
calculated-channel (`CalculatedChannelRegistry`) registries, runs the
arity/name/unit/timebase compatibility checks
(app.domain.calculated_channel), evaluates the requested operation ONCE
(eager evaluation, section 46), and stores the result. Also serves
calculated channels through the SAME display/cursor/peak/annotation-
anchor engineering pipelines the source-channel endpoints already use
(app.services.waveform_service's own `_clip_and_reduce`/`_peak_in_range`/
`_nearest_sample_index` -- reused directly, never reimplemented, section
48/49 of the task).

Frontend never computes engineering results (section 16): it builds a
definition, this module validates and evaluates it.
"""

from __future__ import annotations
from app.services.calculated_current_per_unit import resolve_calculated_current_per_unit
from app.services.per_unit_side_authority import apply_calculated_source_reference
from app.services.recorded_side_authority import RecordedAuthority

from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import uuid4

from collections.abc import Callable, Mapping

import numpy as np

from app.domain.calculated_channel import (
    ALL_NULL_POLICIES,
    ALL_OPERATIONS,
    DEFAULT_NULL_POLICY,
    ESTIMATION_METHOD_LOCAL_MEAN,
    MAX_NAME_LENGTH,
    MULTI_OPERATIONS,
    NULL_POLICY_ESTIMATE,
    NULL_POLICY_REQUIRE_MANUAL,
    NULL_POLICY_ZERO,
    OP_ABSOLUTE_VALUE,
    OP_ACTIVE_POWER,
    OP_ADDITION,
    OP_APPARENT_POWER,
    OP_MULTIPLY_CONSTANT,
    OP_REACTIVE_POWER,
    OP_REVERSE_POLARITY,
    OP_RMS,
    OP_ROCOF,
    OP_SUBTRACTION,
    OP_THREE_PHASE_ACTIVE_POWER,
    OP_THREE_PHASE_APPARENT_POWER,
    OP_THREE_PHASE_REACTIVE_POWER,
    POWER_OPERATIONS,
    POWER_OUTPUT_UNITS,
    THREE_PHASE_POWER_OPERATIONS,
    UNARY_OPERATIONS,
    UNIMPLEMENTED_ESTIMATION_METHODS,
    UNIMPLEMENTED_NULL_POLICIES,
    CalculatedChannel,
    ChannelRef,
    apply_null_policy_to_values,
    derive_engineering_type,
    estimation_method_valid,
    evaluate_absolute_value,
    evaluate_addition,
    evaluate_multiply_constant,
    evaluate_power_channel,
    evaluate_reverse_polarity,
    evaluate_rms,
    evaluate_rocof,
    evaluate_subtraction,
    evaluate_three_phase_power_channel,
    local_mean_radius_valid,
    max_gap_unit_valid,
    max_gap_value_valid,
    nominal_frequency_valid,
    rms_recording_long_enough,
    rms_sampling_dense_enough,
    rocof_median_interval,
    rocof_method_valid,
    rocof_window_ms_valid,
    ROCOF_ALIGNMENT_CENTERED,
    ROCOF_DEFAULT_METHOD,
    ROCOF_DEFAULT_WINDOW_MS,
    ROCOF_EDGE_POLICY,
    ROCOF_MIN_SAMPLES,
    ROCOF_MIN_WINDOW_INTERVALS,
    ROCOF_WINDOWS_MS,
    ROCOF_UNIT,
    ALIGNMENT_NEEDS_SAMPLES,
    ALIGNMENT_REFUTED,
    timebase_alignment_screen,
    timebases_aligned,
    units_compatible,
    values_all_finite,
    would_create_cycle,
)
from app.domain.missing_data_estimation import apply_estimation
from app.services.calculated_channel_staleness import BASIS_EXPLICIT, BASIS_RECORDING, KNOWN_BASES, assert_inputs_not_stale
from app.services.nominal_frequency_access import AGREEMENT_MIXED, AGREEMENT_UNAVAILABLE, NominalFrequencyAccess
from app.domain.channel_classification import (
    CURRENT,
    FREQUENCY,
    POWER,
    ROCOF as ROCOF_ENGINEERING_TYPE,
    UNDEFINED,
    VOLTAGE,
    WAVEFORM_FORM_UNKNOWN,
    derive_waveform_form,
)
from app.domain.channel_engineering_identity import (
    ChannelEngineeringIdentityInput,
    resolve_channel_engineering_identity,
)
from app.domain.engineering_units import (
    ENGINEERING_QUANTITY_CURRENT as EQ_CURRENT,
    ENGINEERING_QUANTITY_VOLTAGE as EQ_VOLTAGE,
    NORMALIZATION_UNSUPPORTED,
    NORMALIZATION_AMBIGUOUS,
    parse_engineering_unit,
)
from app.domain.voltage_reference import (
    LINE_TO_GROUND as VREF_LINE_TO_GROUND,
    LINE_TO_LINE as VREF_LINE_TO_LINE,
    VoltageReferenceDetection,
    detect_voltage_reference,
)
from app.domain.per_unit import (
    PerUnitBaseProfile,
    PerUnitResolution,
    STATUS_CALIBRATION_UNAVAILABLE,
    apply_per_unit_to_array,
    apply_per_unit_to_value,
    derive_per_unit_profile_id,
    resolve_per_unit,
    resolve_conversion_eligibility,
)
from app.domain.metadata import DEFAULT_NOMINAL_FREQUENCY_HZ, FORMAT_VARIANT_BEN5K_LEGACY
from app.domain.physical_calibration import (
    CALIBRATION_INVALID,
    evaluate_calibration_eligibility,
    PURPOSE_ENGINEERING_CALCULATION,
    PURPOSE_EXPLORATORY_ANALYSIS,
)
from app.domain.rms_prerequisites import (
    FormBasis,
    InputForm,
    RmsPrerequisiteFailure,
    check_rms_window_prerequisites,
    classify_input_form,
    form_requires_detector,
)
from app.domain.source import ActiveSource
from app.domain.time_reference import source_start_epoch
from app.services.calculated_timing_service import get_calculated_result
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_group_aware_per_unit import (
    resolve_calculated_group_aware_per_unit,
    undetermined_representation_resolution,
    voltage_representation_undetermined,
)
from app.services.current_group_config_registry import CurrentGroupConfigRegistry
from app.services.errors import (
    CalculatedChannelHasDependentsError,
    CalculatedChannelNotFoundError,
    CyclicDependencyError,
    DuplicateCalculatedChannelNameError,
    DuplicatePhaseAssignmentError,
    EstimationFieldsNotApplicableError,
    EstimationMethodNotImplementedError,
    ImportServiceError,
    IncompatibleTimeBaseError,
    IncompatibleUnitError,
    InvalidCalibrationAuthorityError,
    InvalidCalculatedChannelNameError,
    InvalidCalculatedOperationError,
    InvalidConstantError,
    InvalidEstimationMethodError,
    InvalidLocalMeanRadiusError,
    InvalidMaxGapUnitError,
    InvalidMaxGapValueError,
    InvalidNominalFrequencyError,
    MixedNominalFrequencyError,
    InvalidNullPolicyError,
    InvalidOperationArityError,
    InvalidPowerInputTypeError,
    InvalidPowerInputUnitError,
    InvalidPowerInputWaveformFormError,
    InvalidRocofParametersError,
    InvalidThreePhasePhaseMismatchError,
    LineToLineVoltageRejectedError,
    NullPolicyNotImplementedError,
    RequireManualValueNullError,
    RmsOverrideRequiredError,
    RocofInsufficientDataError,
    RocofOverrideRequiredError,
    RmsRecordingTooShortError,
    RmsSamplingTooSparseError,
    SourceNotFoundError,
    UnconfirmedPhasePairingError,
    UnconfirmedVoltageReferenceError,
)
from app.services.measurement_group_registry import MeasurementGroupRegistry
from app.services.per_unit_registry import PerUnitRegistry
from app.services.voltage_group_config_registry import VoltageGroupConfigRegistry
from app.services.waveform_service import (
    DEFAULT_POINT_BUDGET,
    PEAK_MODE_MAX,
    PEAK_MODE_MIN,
    UNIT_MODE_ENGINEERING,
    UNIT_MODE_PER_UNIT,
    _clip_and_reduce,
    _nearest_sample_index,
    _peak_in_range,
    _resolve_analog_channel,
)
from app.domain import timing_capability as tcap
from app.domain.timing_capability import COORDINATE_BASIS_SECONDS
from app.services.timing_access import require_operation
from app.services.workspace_registry import WorkspaceRegistry


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _describe_calculated_channel_input(ref: ChannelRef) -> str:
    """Human-readable label for one calculated-channel input, for
    engineering-facing error messages only (never used as a lookup key --
    matches the same inline pattern the `require_manual_value_null` error
    below already uses for `bad_input`)."""
    return ref.channel_name if ref.kind == "source" else f"calculated channel '{ref.calculated_channel_id}'"


def _unique_ordered(items: list[str]) -> list[str]:
    """First-occurrence-order de-duplication, for a compact error message
    listing engineering types (`['Voltage', 'Voltage', 'Current']` ->
    `['Voltage', 'Current']`)."""
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


# DEC-208 (Phase E): phase-matching helpers for three-phase power validation.
_PHASE_CONVENTION_SETS: tuple[frozenset[str], ...] = (
    frozenset({"R", "Y", "B"}),
    frozenset({"A", "B", "C"}),
    frozenset({"L1", "L2", "L3"}),
)


def _raw_channel_name_for_phase(
    ref: ChannelRef,
    calc_registry: "CalculatedChannelRegistry",
    workspace_id: str,
) -> str:
    """Bare channel name for phase-token extraction (not for error messages)."""
    if ref.kind == "source":
        return ref.channel_name or ""
    ch = calc_registry.get(workspace_id, ref.calculated_channel_id or "")
    return ch.name if ch else ""


def _extract_phase_info(
    name: str, engineering_type: str | None
) -> tuple[str | None, str | None]:
    """Return (phase_raw_token, context_hint) from a channel name."""
    if not name:
        return None, None
    identity = resolve_channel_engineering_identity(
        ChannelEngineeringIdentityInput(name=name, engineering_type=engineering_type)
    )
    return identity.phase_raw_token, identity.context_hint


def _detect_convention(
    tokens: tuple[str | None, str | None, str | None],
) -> frozenset[str] | None:
    """Return the unique convention set all non-None tokens belong to.

    Returns None when:
    - no tokens are present,
    - tokens span more than one convention (including the shared 'B' token
      that exists in both RYB and ABC), or
    - tokens span no recognised convention.

    A unique match means the three tokens unambiguously identify one set.
    """
    present = {t for t in tokens if t is not None}
    if not present:
        return None
    matched = [s for s in _PHASE_CONVENTION_SETS if present <= s]
    return matched[0] if len(matched) == 1 else None


def _join_and(items: list[str]) -> str:
    """Natural-language join for an engineering-facing error message
    (`['A']` -> `'A'`, `['A', 'B']` -> `'A and B'`,
    `['A', 'B', 'C']` -> `'A, B, and C'`)."""
    if not items:
        return ""
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return f"{items[0]} and {items[1]}"
    return ", ".join(items[:-1]) + f", and {items[-1]}"


def _finite_or_none(value: float) -> float | None:
    """Phase 5B (DEC-048): sanitize a single sample value for a JSON
    response. RMS's leading warm-up region is ROUTINE, guaranteed NaN --
    the first calculated-channel operation to make this a normal case
    rather than an unreachable edge case. FastAPI's default JSONResponse
    calls `json.dumps(..., allow_nan=False)`, so a raw NaN reaching a
    response body would 500 the request; `None` is valid JSON `null` and
    is exactly what every existing schema field here already types this
    as (`float | None`) for the "cursor outside the recording" case, so
    this reuses that same representation rather than inventing a second
    one. Sanitizing HERE (this calculated-channel-only boundary), not
    inside `waveform_service.py`'s shared `_nearest_sample_index`/
    `_peak_in_range`/`_clip_and_reduce` primitives, keeps every
    source-channel code path -- which reuses those same primitives and
    has never produced NaN -- completely unaffected."""
    return float(value) if np.isfinite(value) else None


@dataclass(slots=True)
class _LeafAuthorityResult:
    """Result of leaf calibration authority collection for a calculated channel.

    Stage 3B-2B-1 (DEC-213). Returned by _collect_leaf_authorities().

    When ``blocked_reason`` is non-None, the traversal encountered a
    structural condition that prevents authority resolution (OD-3: missing
    source, missing BEN5K channel, absent BEN5K authority, circular dependency,
    or unreachable calc chain). No fabricated authority objects are used in
    these cases — the reason string itself is the machine-readable signal.

    When ``blocked_reason`` is None, ``authorities`` holds the full list of
    PhysicalCalibrationAuthority objects (or None for not-assessed leaves)
    from every deduplicated source-channel leaf in the dependency tree.
    """

    authorities: list  # list[PhysicalCalibrationAuthority | None]
    blocked_reason: str | None  # "source_registry_unavailable" | "source_unavailable" |
    # "channel_not_found_ben5k" | "ben5k_authority_absent" |
    # "circular_dependency" | "calculated_channel_not_found" | None


def _collect_leaf_authorities(
    channel: CalculatedChannel,
    *,
    workspace_id: str | None,
    source_registry: WorkspaceRegistry | None,
    calc_registry: CalculatedChannelRegistry | None,
    _path_visited: frozenset | None = None,
    _seen_leaves: set | None = None,
) -> _LeafAuthorityResult:
    """Stage 3B-2B-1 (DEC-213): traverse the full dependency tree and collect
    the original physical-leaf calibration authorities.

    Design decisions
    ----------------
    OD-1 (fail-closed): if any source-kind ref exists in the tree and
    ``source_registry`` or ``workspace_id`` is None, returns a
    ``blocked_reason`` rather than silently skipping the gate.

    OD-3 (machine-readable reasons): missing source, missing BEN5K channel,
    absent BEN5K authority — each returns a specific ``blocked_reason`` string.
    No synthetic PhysicalCalibrationAuthority objects are fabricated.

    BEN5K identity: ``active.record.metadata.format_variant ==
    FORMAT_VARIANT_BEN5K_LEGACY`` — same check as Stage 3B-2A, never derived
    from channel names, timestamps or nominal values.

    Deduplication: each ``(source_id, channel_name)`` leaf is collected once,
    even when the same source channel appears in multiple branches of the tree.

    Cycle detection: uses ``_path_visited`` (the set of calc-channel IDs on the
    current DFS path). Real cycles are prevented at creation time by
    ``would_create_cycle()``, but this provides a defensive safeguard.
    """
    if _path_visited is None:
        _path_visited = frozenset()
    if _seen_leaves is None:
        _seen_leaves = set()

    # Add the current channel to the DFS path.
    current_path = _path_visited | frozenset({channel.id})

    authorities: list = []

    for ref in channel.inputs:
        if ref.kind == "source":
            # OD-1: fail closed if the registry or workspace_id is unavailable.
            if source_registry is None or workspace_id is None:
                return _LeafAuthorityResult(
                    authorities=[],
                    blocked_reason="source_registry_unavailable",
                )
            # Deduplication by stable (source_id, channel_name) identity.
            leaf_key: tuple = (ref.source_id, ref.channel_name)
            if leaf_key in _seen_leaves:
                continue
            _seen_leaves.add(leaf_key)

            active = source_registry.get(workspace_id, ref.source_id)
            if active is None:
                # OD-3: source not found — fail closed.
                return _LeafAuthorityResult(
                    authorities=[],
                    blocked_reason="source_unavailable",
                )

            is_ben5k = active.record.metadata.format_variant == FORMAT_VARIANT_BEN5K_LEGACY
            full_ch = next(
                (ch for ch in active.record.analog_channels
                 if ch.name == ref.channel_name),
                None,
            )
            if full_ch is None:
                if is_ben5k:
                    # OD-3: BEN5K channel missing from analog_channels — fail closed.
                    return _LeafAuthorityResult(
                        authorities=[],
                        blocked_reason="channel_not_found_ben5k",
                    )
                # Non-BEN5K: treat missing channel as not-assessed (backward compat).
                authorities.append(None)
                continue

            authority = full_ch.calibration_authority
            if authority is None:
                if is_ben5k:
                    # OD-3: BEN5K channel with absent authority — fail closed;
                    # no fabricated PhysicalCalibrationAuthority object (OD-3).
                    return _LeafAuthorityResult(
                        authorities=[],
                        blocked_reason="ben5k_authority_absent",
                    )
                # Non-BEN5K: None authority = not-assessed; existing compat behaviour.
                authorities.append(None)
            else:
                authorities.append(authority)

        elif ref.kind == "calculated":
            calc_id = ref.calculated_channel_id
            # Defensive cycle detection (real cycles prevented at creation time).
            if calc_id in current_path:
                return _LeafAuthorityResult(
                    authorities=[],
                    blocked_reason="circular_dependency",
                )
            if calc_registry is None or workspace_id is None:
                # Can't traverse the calc chain without its registry.
                return _LeafAuthorityResult(
                    authorities=[],
                    blocked_reason="source_registry_unavailable",
                )
            inner = calc_registry.get(workspace_id, calc_id)
            if inner is None:
                return _LeafAuthorityResult(
                    authorities=[],
                    blocked_reason="calculated_channel_not_found",
                )
            inner_result = _collect_leaf_authorities(
                inner,
                workspace_id=workspace_id,
                source_registry=source_registry,
                calc_registry=calc_registry,
                _path_visited=current_path,
                _seen_leaves=_seen_leaves,
            )
            if inner_result.blocked_reason is not None:
                return inner_result
            authorities.extend(inner_result.authorities)

        else:
            # Unknown ChannelRef kind — fail closed (defensive).
            return _LeafAuthorityResult(
                authorities=[],
                blocked_reason=f"unknown_ref_kind:{ref.kind}",
            )

    return _LeafAuthorityResult(authorities=authorities, blocked_reason=None)


def _check_creation_authority(
    inputs: list[ChannelRef],
    *,
    workspace_id: str,
    source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry,
) -> None:
    """Stage 3B-2B-2 (DEC-213): pre-flight Invalid-calibration authority gate
    for calculated-channel creation.

    OD-5 (strict): fires for ALL engineering types — no VOLTAGE/CURRENT
    restriction.  Raises ``InvalidCalibrationAuthorityError`` when any
    source-kind ref carries an explicitly Invalid authority, or when any
    calc-kind ref's dependency tree resolves to Invalid leaf authorities.

    Unverified and Not Assessed sources pass this gate unchanged (backward
    compat, OD-5 carve-out: Unverified exploratory is allowed).

    Called BEFORE ``_resolve_input()`` in ``create_calculated_channel()``
    so that Invalid authority is rejected before any sample arrays are read.
    """
    for ref in inputs:
        if ref.kind == "source":
            active = source_registry.get(workspace_id, ref.source_id)
            if active is None:
                # Source not found — let _resolve_input() raise SourceNotFoundError.
                continue
            is_ben5k = active.record.metadata.format_variant == FORMAT_VARIANT_BEN5K_LEGACY
            full_ch = next(
                (ch for ch in active.record.analog_channels if ch.name == ref.channel_name),
                None,
            )
            if full_ch is None:
                if is_ben5k:
                    raise InvalidCalibrationAuthorityError(
                        f"BEN5K channel '{ref.channel_name}' was not found in the source's analog "
                        "channels; physical calibration authority cannot be determined.",
                        reason="channel_not_found_ben5k",
                        input_ref=ref.channel_name,
                    )
                # Non-BEN5K: treat as not-assessed (backward compat).
                continue
            authority = full_ch.calibration_authority
            if authority is None:
                if is_ben5k:
                    raise InvalidCalibrationAuthorityError(
                        f"BEN5K channel '{ref.channel_name}' has no calibration authority record; "
                        "it cannot be used as a calculated-channel input.",
                        reason="ben5k_authority_absent",
                        input_ref=ref.channel_name,
                    )
                # Non-BEN5K: None authority = not-assessed (backward compat).
                continue
            if authority.status == CALIBRATION_INVALID:
                raise InvalidCalibrationAuthorityError(
                    f"Channel '{ref.channel_name}' has an explicitly Invalid physical calibration "
                    "authority and cannot be used as a calculated-channel input.",
                    reason=authority.reason,
                    input_ref=ref.channel_name,
                )
        elif ref.kind == "calculated":
            inner = calc_registry.get(workspace_id, ref.calculated_channel_id)
            if inner is None:
                # Calc channel not found — let _resolve_input() raise CalculatedChannelNotFoundError.
                continue
            leaf_result = _collect_leaf_authorities(
                inner,
                workspace_id=workspace_id,
                source_registry=source_registry,
                calc_registry=calc_registry,
            )
            if leaf_result.blocked_reason is not None:
                raise InvalidCalibrationAuthorityError(
                    f"Calculated channel '{ref.calculated_channel_id}' dependency traversal is "
                    f"blocked: {leaf_result.blocked_reason}.",
                    reason=leaf_result.blocked_reason,
                    input_ref=ref.calculated_channel_id,
                )
            eligibility = evaluate_calibration_eligibility(
                [a for a in leaf_result.authorities if a is not None],
                PURPOSE_EXPLORATORY_ANALYSIS,
            )
            if not eligibility.eligible:
                raise InvalidCalibrationAuthorityError(
                    f"Calculated channel '{ref.calculated_channel_id}' cannot be used as input: "
                    "physical calibration is invalid.",
                    reason=eligibility.reason,
                    input_ref=ref.calculated_channel_id,
                )


@dataclass(slots=True)
class _ResolvedInput:
    time: np.ndarray
    values: np.ndarray
    unit: str
    reference_source_id: str
    start_epoch: float | None
    # Phase 5A-UAT4: the input's own already-known engineering
    # classification -- a real source channel's `AnalogChannelSummary.
    # engineering_type` (computed once at import time by
    # classify_analog_channel), or another calculated channel's own
    # already-derived `engineering_type`. Feeds derive_engineering_type()
    # in create_calculated_channel() below.
    engineering_type: str
    # Phase 5B (DEC-048): the input's own TRUSTED waveform-form metadata --
    # a real source channel's `AnalogChannelSummary.waveform_form`
    # (currently always WAVEFORM_FORM_UNKNOWN for every provider, since
    # none sets it yet -- see app.domain.channel_classification's own
    # docstring), or another calculated channel's own already-derived
    # `waveform_form`. Feeds check_rms_eligibility()/derive_waveform_form()
    # below -- this is the metadata-first tier of the owner's eligibility
    # hierarchy, checked BEFORE the algorithmic detector ever runs.
    waveform_form: str
    # DEC-115: a calculated input's own DECLARED representation/pair
    # (Line-to-Line Voltage outputs and their unary descendants); always
    # `None` for a real source channel.
    voltage_representation: str | None = None
    phase_member: str | None = None
    # D3-S1 (ER-D3 / D3-OD2): the input's coordinate basis -- a source channel's own, or (for a calculated input) its reference source's.
    # RMS and ROCOF read `time` as seconds, so they require a physical time scale (app.domain.timing_capability).
    coordinate_basis: str = COORDINATE_BASIS_SECONDS


def _source_start_epoch(active: ActiveSource) -> float | None:
    """The shared recording-level effective UTC epoch, or None for unknown time."""
    return source_start_epoch(active.metadata)


def _resolve_input(
    ref: ChannelRef,
    *,
    workspace_id: str,
    source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry,
) -> _ResolvedInput:
    """Resolve one `ChannelRef` to its full-resolution (time, values, unit,
    timebase-identity) tuple -- reads `active.record.waveform_data`
    directly for a source channel (the SAME authoritative record every
    other analog endpoint reads), or a calculated channel's own already-
    evaluated, retained arrays. Never touches a reduced/display
    representation.
    """
    if ref.kind == "source":
        active = source_registry.get(workspace_id, ref.source_id)
        if active is None:
            raise SourceNotFoundError(f"No source '{ref.source_id}' in workspace '{workspace_id}'.")
        unit = _resolve_analog_channel(active, ref.channel_name)  # raises ChannelNotFoundError/ChannelNotAnalogError
        # Phase 5A-UAT4: the channel was just confirmed to exist by
        # _resolve_analog_channel() above, so this always finds a match --
        # reuses that same AnalogChannelSummary the Channel Browser API
        # already serves, never a second classification pass.
        matching_channel = next(
            (ch for ch in active.metadata.analog_channels if ch.name == ref.channel_name), None
        )
        engineering_type = matching_channel.engineering_type if matching_channel else UNDEFINED
        waveform_form = matching_channel.waveform_form if matching_channel else WAVEFORM_FORM_UNKNOWN
        waveform_data = active.record.waveform_data
        time = waveform_data["time"].to_numpy()
        values = waveform_data[ref.channel_name].to_numpy()
        return _ResolvedInput(
            time=time, values=values, unit=unit,
            reference_source_id=ref.source_id, start_epoch=_source_start_epoch(active),
            engineering_type=engineering_type, waveform_form=waveform_form,
            coordinate_basis=active.metadata.coordinate_basis,
        )

    calc = get_calculated_result(workspace_id, ref.calculated_channel_id, source_registry=source_registry, calc_registry=calc_registry)
    if calc is None:
        raise CalculatedChannelNotFoundError(f"No calculated channel '{ref.calculated_channel_id}' in this workspace.")
    # A calculated channel's own start_epoch is derived from whichever
    # real source ultimately grounds it -- resolved here (not cached on
    # the channel itself) so a since-removed source cleanly yields `None`
    # rather than a stale value; in practice this path is unreachable
    # for a channel whose reference source was removed, since source
    # removal cascades to delete every calculated channel grounded on it
    # (see remove_calculated_channels_for_source below).
    reference_source = source_registry.get(workspace_id, calc.reference_source_id)
    start_epoch = _source_start_epoch(reference_source) if reference_source is not None else None
    return _ResolvedInput(
        time=calc.time, values=calc.values, unit=calc.unit,
        reference_source_id=calc.reference_source_id, start_epoch=start_epoch,
        # Phase 5A-UAT4: a calculated-from-calculated input passes its own
        # already-derived engineering_type back through
        # derive_engineering_type() -- this is the entire transitive-
        # propagation mechanism, no separate graph walk needed.
        engineering_type=calc.engineering_type,
        # Phase 5B: same transitive-propagation mechanism for waveform_form
        # -- an RMS-of-RMS input arrives here already carrying
        # WAVEFORM_FORM_RMS, so check_rms_eligibility() blocks it from
        # trusted metadata alone, with no detector re-run needed.
        waveform_form=calc.waveform_form,
        voltage_representation=calc.voltage_representation,
        phase_member=calc.phase_member,
        coordinate_basis=reference_source.metadata.coordinate_basis if reference_source is not None else COORDINATE_BASIS_SECONDS,
    )


def _parse_rocof_parameters(parameters: dict | None) -> tuple[str, int]:
    """Validate the ROCOF `method` / `window_ms` / `alignment` parameters
    (DEC-190). Missing values take the approved defaults (rolling
    frequency difference, 500 ms, centered) and are stored back explicitly
    on the channel. Anything present but unsupported is REJECTED, never
    silently replaced: the window is part of the estimate, so a quietly
    substituted window would change the answer."""
    params = parameters or {}
    method = params.get("method", ROCOF_DEFAULT_METHOD)
    window_ms = params.get("window_ms", ROCOF_DEFAULT_WINDOW_MS)
    alignment = params.get("alignment", ROCOF_ALIGNMENT_CENTERED)
    if not rocof_method_valid(method):
        raise InvalidRocofParametersError(f"Unsupported ROCOF calculation method: {method!r}.")
    if not rocof_window_ms_valid(window_ms):
        allowed = ", ".join(str(w) for w in ROCOF_WINDOWS_MS)
        raise InvalidRocofParametersError(f"ROCOF measurement window must be one of {allowed} ms.")
    if alignment != ROCOF_ALIGNMENT_CENTERED:
        raise InvalidRocofParametersError("Only a centered ROCOF measurement window is supported.")
    return method, int(window_ms)


ROCOF_STATUS_SUITABLE = "suitable"
ROCOF_STATUS_UNCERTAIN = "uncertain"
ROCOF_STATUS_NOT_FREQUENCY = "not_frequency"


@dataclass(slots=True)
class RocofEligibility:
    status: str
    reason: str

    @property
    def override_required(self) -> bool:
        return self.status != ROCOF_STATUS_SUITABLE


def check_rocof_eligibility(engineering_type: str) -> RocofEligibility:
    """ROCOF input eligibility (DEC-190), metadata-first and never guessed
    from a channel name or its sample values. `engineering_type` is the
    input's already-classified type (explicit parameter type, else a
    reliable Hz unit -- see app.domain.channel_classification; a
    calculated channel passes its own inherited type):

    - `Frequency` -> suitable.
    - `Undefined` -> uncertain: the metadata does not identify the
      channel, so a genuine frequency channel with missing/odd metadata
      is still usable, but only through the explicit override.
    - any other known type (Voltage, Current, Power, ROCOF) -> not
      frequency: also override-only, with a stronger message.
    """
    if engineering_type == FREQUENCY:
        return RocofEligibility(ROCOF_STATUS_SUITABLE, "Input is identified as a frequency channel (Hz).")
    if engineering_type == UNDEFINED:
        return RocofEligibility(
            ROCOF_STATUS_UNCERTAIN,
            "This channel is not identified as a frequency measurement. Confirm that it is frequency in Hz "
            "before calculating ROCOF.",
        )
    return RocofEligibility(
        ROCOF_STATUS_NOT_FREQUENCY,
        f"This channel is classified as {engineering_type}, not Frequency. ROCOF is only meaningful for a "
        "frequency measurement in Hz.",
    )


RMS_STATUS_SUITABLE = "suitable"
RMS_STATUS_LIKELY_ALREADY_RMS_OR_MAGNITUDE = "likely_already_rms_or_magnitude"
RMS_STATUS_UNCERTAIN = "uncertain"


@dataclass(slots=True)
class RmsEligibility:
    status: str
    reason: str
    override_required: bool


def check_rms_eligibility(
    *,
    workspace_id: str,
    input_ref: ChannelRef,
    nominal_frequency_hz: float,
    source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry,
) -> RmsEligibility:
    """The owner's metadata-first RMS-eligibility hierarchy (sections
    11-24): (1) trustworthy `waveform_form` metadata, when available --
    explicit `instantaneous` allows directly, no detector run; explicit
    `rms`/`magnitude` blocks by default, also no detector run (section 14:
    "Because this metadata is explicit/trusted, no algorithmic detector is
    needed"); (2) otherwise, the lightweight algorithmic detector
    (app.domain.rms_detector.classify_waveform_form) on the input's own
    authoritative full-resolution data.

    This is the SOLE eligibility authority -- called identically by the
    dedicated `POST .../rms-eligibility` endpoint and internally by
    `create_calculated_channel()`'s own RMS branch below, so the backend
    never trusts a client-supplied eligibility result (section 43: "the
    frontend should not be able to bypass hard/trusted-metadata guardrails
    by crafting a local result"). `override_required` reflects POLICY
    (section 23/24: block-by-default, override allowed), never whether an
    override was actually supplied -- that check happens in the caller.
    """
    if not nominal_frequency_valid(nominal_frequency_hz):
        # NF-3E / O-10: an invalid user-supplied frequency is a client error, as it is at creation (it used to divide by zero: HTTP 500).
        raise InvalidNominalFrequencyError(
            "Nominal frequency must be a finite number in a sensible range (e.g. 50 or 60)."
        )
    resolved = _resolve_input(
        input_ref, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry
    )
    require_operation(resolved.coordinate_basis, tcap.OP_RMS)

    # The classification itself (declared form first, detector second) is shared with every RMS consumer
    # (app.domain.rms_prerequisites). The policy below -- statuses, wording, `override_required` -- is this
    # service's own and is deliberately NOT shared.
    classification = classify_input_form(resolved.waveform_form, resolved.time, resolved.values, nominal_frequency_hz)
    declared = classification.basis is FormBasis.DECLARED_WAVEFORM_FORM

    if classification.outcome is InputForm.RMS_OR_MAGNITUDE and declared:
        return RmsEligibility(
            status=RMS_STATUS_LIKELY_ALREADY_RMS_OR_MAGNITUDE,
            reason="This channel is already identified as RMS or magnitude data. Applying RMS again is not recommended.",
            override_required=True,
        )
    if classification.outcome is InputForm.INSTANTANEOUS and declared:
        return RmsEligibility(
            status=RMS_STATUS_SUITABLE,
            reason="Input is explicitly marked instantaneous. Input appears suitable for RMS.",
            override_required=False,
        )

    if classification.outcome is InputForm.INSTANTANEOUS:
        return RmsEligibility(
            status=RMS_STATUS_SUITABLE,
            reason="Input appears suitable for RMS.",
            override_required=False,
        )
    if classification.outcome is InputForm.RMS_OR_MAGNITUDE:
        return RmsEligibility(
            status=RMS_STATUS_LIKELY_ALREADY_RMS_OR_MAGNITUDE,
            reason=(
                "This channel appears to already be an RMS or magnitude signal. "
                "Applying RMS again may not be meaningful."
            ),
            override_required=True,
        )
    return RmsEligibility(
        status=RMS_STATUS_UNCERTAIN,
        reason="Signal form could not be confirmed. Verify that this is an instantaneous waveform before applying RMS.",
        override_required=True,
    )


def _validate_null_policy_configuration(
    *,
    null_policy: str,
    estimation_method: str | None,
    max_gap_value: int | None,
    max_gap_unit: str | None,
    local_mean_radius: int | None,
) -> tuple[str | None, int | None, str | None, int | None]:
    """DEC-084 null-policy/estimation configuration validation, factored
    out of create_calculated_channel() unchanged (DEC-115) so every
    calculated-channel creation path -- including Line-to-Line Voltage --
    applies the one identical rule. Pure config shape, no registry access.
    Returns the CLEAN stored `(estimation_method, max_gap_value,
    max_gap_unit, local_mean_radius)` -- all `None` unless
    `null_policy == NULL_POLICY_ESTIMATE`."""
    if null_policy not in ALL_NULL_POLICIES:
        raise InvalidNullPolicyError(f"Unsupported null-handling policy: {null_policy!r}.")
    if null_policy in UNIMPLEMENTED_NULL_POLICIES:
        raise NullPolicyNotImplementedError(
            "Estimate Missing Data is not implemented yet. Choose Propagate Null, "
            "Treat Null as Zero, or Require Manual Value."
        )

    # DEC-084 Calc Slice 2 (this task's section 2/20): estimation
    # configuration is validated here -- pure config shape, no registry
    # access needed yet, so this fails fast exactly like the null_policy
    # checks just above. `local_mean_radius_out` stays `None` for every
    # OTHER estimation method even when a value was supplied (section 18:
    # "clean representation... preferably null/None for irrelevant
    # estimation fields").
    estimation_method_out: str | None = None
    max_gap_value_out: int | None = None
    max_gap_unit_out: str | None = None
    local_mean_radius_out: int | None = None
    if null_policy == NULL_POLICY_ESTIMATE:
        if not estimation_method_valid(estimation_method):
            raise InvalidEstimationMethodError(
                f"estimation_method must be one of the recognized estimation methods, got {estimation_method!r}."
            )
        if estimation_method in UNIMPLEMENTED_ESTIMATION_METHODS:
            raise EstimationMethodNotImplementedError(
                f"Estimation method {estimation_method!r} is not implemented yet. Choose hold_last, "
                "nearest, linear, or local_mean."
            )
        if not max_gap_value_valid(max_gap_value):
            raise InvalidMaxGapValueError("max_gap_value must be a positive whole number of samples.")
        if not max_gap_unit_valid(max_gap_unit):
            raise InvalidMaxGapUnitError('max_gap_unit must be "samples" (the only unit supported in this slice).')
        if estimation_method == ESTIMATION_METHOD_LOCAL_MEAN and not local_mean_radius_valid(local_mean_radius):
            raise InvalidLocalMeanRadiusError(
                "local_mean_radius must be a positive whole number of samples when estimation_method is local_mean."
            )
        estimation_method_out = estimation_method
        max_gap_value_out = max_gap_value
        max_gap_unit_out = max_gap_unit
        local_mean_radius_out = local_mean_radius if estimation_method == ESTIMATION_METHOD_LOCAL_MEAN else None
    elif (
        estimation_method is not None
        or max_gap_value is not None
        or max_gap_unit is not None
        or local_mean_radius is not None
    ):
        raise EstimationFieldsNotApplicableError(
            "estimation_method/max_gap_value/max_gap_unit/local_mean_radius only apply when "
            "null_policy is estimate_missing_data."
        )
    return estimation_method_out, max_gap_value_out, max_gap_unit_out, local_mean_radius_out


def _effective_input_values(
    resolved: list[_ResolvedInput],
    *,
    null_policy: str,
    estimation_method: str | None,
    max_gap_value: int | None,
    local_mean_radius: int | None,
) -> list[np.ndarray]:
    """DEC-084 point 12, factored out of create_calculated_channel()
    unchanged (DEC-115): the CALCULATION-LOCAL effective array per
    already-aligned input -- never mutates `resolved[*].values`. See the
    call site's own comment for the full rationale."""
    if null_policy == NULL_POLICY_ESTIMATE:
        return [
            apply_estimation(
                time=r.time, values=r.values, estimation_method=estimation_method,
                max_gap_value=max_gap_value, local_mean_radius=local_mean_radius,
            )
            for r in resolved
        ]
    return [apply_null_policy_to_values(r.values, null_policy) for r in resolved]


@dataclass(frozen=True, slots=True)
class _PowerFrequency:
    """The one nominal frequency a power calculation uses, and where it came from (NF-3F, O-2)."""

    hz: float
    origin: str | None
    revision: int | None
    #: True when the frequency came from the recording authority (so the channel is assessed for staleness); False only for a caller
    #: that supplied no authority (no production caller does; the call-path guard pins that), which keeps the sanctioned default.
    recording_following: bool


def _power_input_label(ref: ChannelRef, *, workspace_id: str, calc_registry: CalculatedChannelRegistry) -> str:
    if ref.kind == "source":
        return ref.channel_name or ref.source_id
    channel = calc_registry.get(workspace_id, ref.calculated_channel_id)
    return channel.name if channel is not None else str(ref.calculated_channel_id)


def _resolve_power_frequency(
    *, workspace_id: str, inputs: list[ChannelRef], resolved: list[_ResolvedInput], calc_registry: CalculatedChannelRegistry,
    frequency_access: NominalFrequencyAccess | None,
) -> _PowerFrequency:
    """NF-3F (O-2): the effective nominal frequency of the recording(s) a power calculation reads, through the shared authority.

    The voltage and current inputs (all six for three-phase) must agree under the accessor's multi-recording contract (never a frequency
    chosen from members): an unusable recording is refused with the existing `invalid_nominal_frequency`, disagreeing recordings with
    `nominal_frequency_mixed`. Both are 400s raised before anything is evaluated or written."""
    if frequency_access is None:
        return _PowerFrequency(DEFAULT_NOMINAL_FREQUENCY_HZ, None, None, False)
    outcome = frequency_access.for_sources(workspace_id, [r.reference_source_id for r in resolved])
    if outcome.status == AGREEMENT_UNAVAILABLE:
        raise InvalidNominalFrequencyError(
            "A power channel needs a usable nominal frequency, but the recording's is missing or outside a sensible range. "
            "Set the nominal frequency in Recording Details and calculate again."
        )
    if outcome.status == AGREEMENT_MIXED:
        by_source = {m.source_id: m.hz for m in outcome.members}
        listing = ", ".join(
            f"{_power_input_label(ref, workspace_id=workspace_id, calc_registry=calc_registry)}: {by_source[res.reference_source_id]:g} Hz"
            for ref, res in zip(inputs, resolved))
        raise MixedNominalFrequencyError(
            f"The inputs come from recordings with different nominal frequencies ({listing}). A power channel uses one frequency for "
            "voltage and current: set the recordings to the same nominal frequency in Recording Details, or choose inputs from "
            "recordings that already share one."
        )
    first = outcome.members[0]
    return _PowerFrequency(float(outcome.common_hz), first.origin, first.revision, True)


def _power_frequency_provenance(power_frequency: _PowerFrequency) -> dict:
    """NF-3E provenance for a NEW power channel: recording-following, with the recording's origin and revision at creation
    (informational; staleness is derived). A no-authority caller records nothing, exactly as before."""
    if not power_frequency.recording_following:
        return {}
    return {
        "nominal_frequency_basis": BASIS_RECORDING,
        "nominal_frequency_origin": power_frequency.origin,
        "nominal_frequency_revision": power_frequency.revision,
    }


def calibration_provenance(channel, workspace_id, source_registry, calc_registry):
    """Stage 3B-2C-3 (DEC-213, OD-12): the calibration provenance of one calculated channel -> (status, reason).

    The one rule, shared by the calculated-channel API and the Table (S8): it lives here so no consumer re-derives it. Returns (None, None) when the
    registries are unavailable (backward compatibility). An empty leaf set is blocked_structural (never all_verified, owner Refinement 1).
    """
    if source_registry is None or workspace_id is None or calc_registry is None:
        return None, None
    leaf = _collect_leaf_authorities(channel, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry)
    if leaf.blocked_reason is not None:
        return "blocked_structural", leaf.blocked_reason
    if not leaf.authorities:
        return "blocked_structural", "no_leaf_authorities_found"
    elig = evaluate_calibration_eligibility(leaf.authorities, PURPOSE_ENGINEERING_CALCULATION)
    if elig.has_invalid_leaves:
        return "blocked_invalid", "physical_calibration_invalid"
    if elig.has_unverified_leaves:
        return "exploratory_unverified", "physical_calibration_unverified"
    if elig.all_verified:
        return "all_verified", None
    if elig.has_not_assessed_leaves and not elig.has_unverified_leaves:
        has_verified = any(a is not None for a in leaf.authorities)
        if has_verified:
            return "not_fully_verified", "mixed_verified_not_assessed"
    return "not_assessed", None


def _lineage_source_ids(ref: ChannelRef, calc_registry: CalculatedChannelRegistry, workspace_id: str) -> set[str]:
    """Every recording a reference ultimately reads (the reference itself for a source channel; the dependency tree for a calculated
    one). Metadata only. Used to say whether resolving a calculated input can compare sample coordinates (see c_resolve)."""
    seen: set[str] = set()
    sources: set[str] = set()
    stack = [ref]
    while stack:
        current = stack.pop()
        if current.kind == "source":
            sources.add(current.source_id)
            continue
        if current.calculated_channel_id in seen:
            continue
        seen.add(current.calculated_channel_id)
        channel = calc_registry.get(workspace_id, current.calculated_channel_id)
        if channel is not None:
            stack.extend(channel.inputs)
    return sources


class CalculationValidation:
    """The validation half of `create_calculated_channel`, extracted unchanged (code moved verbatim, same order, same exceptions)
    so Create and the read-only preflight (`calculated_channel_preflight`) run the SAME authoritative checks (C3, D-2).

    One instance = one proposed configuration. `run_validation_checks` is Create's path (raises the first failure);
    the preflight drives the same `VALIDATION_CHECKS` one at a time and turns each exception into a typed finding.
    Nothing here writes a registry, evaluates an operation or copies a sample array: a check either reads metadata, or
    (flagged `reads_samples` in `VALIDATION_CHECKS`) scans an input's time or value array in place.
    """

    def __init__(
        self, *, workspace_id: str, name: str | None, check_name: bool, operation: str, inputs: list[ChannelRef],
        parameters: dict | None, source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry,
        override: bool = False, null_policy: str = DEFAULT_NULL_POLICY, estimation_method: str | None = None,
        max_gap_value: int | None = None, max_gap_unit: str | None = None, local_mean_radius: int | None = None,
        voltage_reference_confirmed: bool = False, phase_pairing_confirmed: bool = False,
        frequency_access: NominalFrequencyAccess | None = None,
    ) -> None:
        self.workspace_id = workspace_id
        self.name = name
        self.check_name = check_name
        self.operation = operation
        self.inputs = inputs
        self.parameters = parameters if parameters is not None else {}
        self.source_registry = source_registry
        self.calc_registry = calc_registry
        self.override = override
        self.null_policy = null_policy
        self.estimation_method = estimation_method
        self.max_gap_value = max_gap_value
        self.max_gap_unit = max_gap_unit
        self.local_mean_radius = local_mean_radius
        self.voltage_reference_confirmed = voltage_reference_confirmed
        self.phase_pairing_confirmed = phase_pairing_confirmed
        self.frequency_access = frequency_access
        # Results the evaluation half of Create (and the preflight's facts) read.
        self.resolved: list[_ResolvedInput] = []
        self.first: _ResolvedInput | None = None
        self.clean_name = ""
        self.estimation_out: tuple = (None, None, None, None)
        self.power_v_scale = 1.0
        self.power_i_scale = 1.0
        self.power_frequency: _PowerFrequency | None = None
        self.power_3ph_scales: list[float] = []
        self.voltage_reference: VoltageReferenceDetection | None = None
        self.output_unit = ""
        self.constant: float | None = None
        self.nominal_frequency_hz: float | None = None
        self.rms_basis = self.rms_origin = self.rms_revision = None
        self.rms_eligibility: RmsEligibility | None = None
        self.rocof_eligibility: RocofEligibility | None = None
        self.rocof_method = ROCOF_DEFAULT_METHOD
        self.rocof_window_ms = ROCOF_DEFAULT_WINDOW_MS
        self.dependency_ids: list[str] = []
        self.candidate_id = "calc-" + uuid4().hex
        #: ROCOF only: the calculation-local effective input arrays, computed once by c_rocof_data and reused by Create.
        self.effective_values: list[np.ndarray] | None = None

    # -- shared helpers for the three-phase checks (the original inline lines, moved) -----------------------------------
    def _p3_voltage_names(self) -> list[str]:
        inputs, calc_registry, workspace_id = self.inputs, self.calc_registry, self.workspace_id

        voltage_names = [
            _raw_channel_name_for_phase(inputs[0], calc_registry, workspace_id),
            _raw_channel_name_for_phase(inputs[2], calc_registry, workspace_id),
            _raw_channel_name_for_phase(inputs[4], calc_registry, workspace_id),
        ]
        return voltage_names

    def _p3_token_data(self):
        inputs, calc_registry, workspace_id, resolved = self.inputs, self.calc_registry, self.workspace_id, self.resolved

        input_names = [_raw_channel_name_for_phase(ref, calc_registry, workspace_id) for ref in inputs]
        _v_infos = [_extract_phase_info(input_names[s], resolved[s].engineering_type) for s in (0, 2, 4)]
        _i_infos = [_extract_phase_info(input_names[s], resolved[s].engineering_type) for s in (1, 3, 5)]
        _v_tokens_raw = tuple(info[0] for info in _v_infos)
        _i_tokens_raw = tuple(info[0] for info in _i_infos)
        return input_names, _v_infos, _i_infos, _v_tokens_raw, _i_tokens_raw

    def c_operation_arity(self) -> None:
        """Known operation and its input count (DEC-202-B, DEC-208)."""
        operation = self.operation; inputs = self.inputs
        if operation not in ALL_OPERATIONS:
            raise InvalidCalculatedOperationError(f"Unsupported operation: {operation!r}.")

        if operation in UNARY_OPERATIONS:
            if len(inputs) != 1:
                raise InvalidOperationArityError(f"{operation} requires exactly 1 input channel.")
        elif operation in POWER_OPERATIONS:
            if len(inputs) != 2:
                raise InvalidOperationArityError(f"{operation} requires exactly 2 input channels: [voltage, current].")
        elif operation in THREE_PHASE_POWER_OPERATIONS:
            if len(inputs) != 6:
                raise InvalidOperationArityError(
                    f"{operation} requires exactly 6 input channels: [V1, I1, V2, I2, V3, I3] in phase order."
                )
        else:
            if len(inputs) < 2:
                raise InvalidOperationArityError(f"{operation} requires at least 2 input channels.")

    def c_null_policy(self) -> None:
        """DEC-084 null-policy / estimation configuration."""
        null_policy = self.null_policy; estimation_method = self.estimation_method; max_gap_value = self.max_gap_value
        max_gap_unit = self.max_gap_unit; local_mean_radius = self.local_mean_radius
        estimation_method_out, max_gap_value_out, max_gap_unit_out, local_mean_radius_out = (
            _validate_null_policy_configuration(
                null_policy=null_policy, estimation_method=estimation_method, max_gap_value=max_gap_value,
                max_gap_unit=max_gap_unit, local_mean_radius=local_mean_radius,
            )
        )
        self.estimation_out = (estimation_method_out, max_gap_value_out, max_gap_unit_out, local_mean_radius_out)

    def c_name(self) -> None:
        """Name rules (Create always; the preflight only when a name was supplied)."""
        name = self.name; workspace_id = self.workspace_id; calc_registry = self.calc_registry
        clean_name = (name or "").strip()
        if not clean_name:
            raise InvalidCalculatedChannelNameError("Name must not be empty.")
        if len(clean_name) > MAX_NAME_LENGTH:
            raise InvalidCalculatedChannelNameError(f"Name must be {MAX_NAME_LENGTH} characters or fewer.")
        existing_names = {c.name for c in calc_registry.list_for_workspace(workspace_id)}
        if clean_name in existing_names:
            raise DuplicateCalculatedChannelNameError(f"A calculated channel named '{clean_name}' already exists.")
        self.clean_name = clean_name

    def c_staleness(self) -> None:
        """NF-3E (Option B): refuse a stale calculated input."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        assert_inputs_not_stale(inputs, workspace_id=workspace_id, calc_registry=calc_registry, frequency_access=frequency_access)

    def c_calibration(self) -> None:
        """DEC-213 (OD-5) Invalid-calibration authority gate; reads no samples."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        _check_creation_authority(
            inputs,
            workspace_id=workspace_id,
            source_registry=source_registry,
            calc_registry=calc_registry,
        )

    def c_resolve(self) -> None:
        """Resolve every reference to its authoritative arrays (handles only: no sample scan, no copy). Exception: a calculated input
        whose dependency tree spans more than one recording passes the existing array-access gate (`get_calculated_result`), which
        compares those recordings' time arrays; the check table marks resolve as sample-reading for exactly that case."""
        workspace_id = self.workspace_id; source_registry = self.source_registry; calc_registry = self.calc_registry
        resolved: list[_ResolvedInput] = []
        for index, ref in enumerate(self.inputs):
            try:
                resolved.append(_resolve_input(ref, workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry))
            except ImportServiceError as exc:
                exc.input_index = index
                raise
        self.resolved = resolved
        self.first = resolved[0]

    def c_timing_capability(self) -> None:
        """D3-S1 (ER-D3 / D3-OD2): a rate or a window in seconds is mathematically undefined on a sample-index coordinate, so RMS and ROCOF
        require a physical time scale of every input. Metadata only (the input's coordinate basis). Sample-wise arithmetic and power are not gated.
        The refusal is the shared timing-capability resolver's own typed error: it has no override."""
        for item in self.resolved:
            require_operation(item.coordinate_basis, tcap.OP_RMS if self.operation == OP_RMS else tcap.OP_FREQUENCY_ROCOF)

    def c_alignment_screen(self) -> None:
        """Timebase alignment, part 1: the proof that needs no sample comparison (same recording, unknown clock, shape)."""
        first = self.first
        for index, other in enumerate(self.resolved[1:], start=1):
            screen = timebase_alignment_screen(
                first.reference_source_id, first.time, first.start_epoch,
                other.reference_source_id, other.time, other.start_epoch,
            )
            if screen is ALIGNMENT_REFUTED:
                error = IncompatibleTimeBaseError(
                    "These channels cannot be combined because their sample times are not aligned."
                )
                error.input_index = index
                raise error

    def c_alignment_samples(self) -> None:
        """Timebase alignment, part 2: the sample-coordinate comparison, for inputs of different recordings (DEC-202 Am. 1)."""
        first = self.first
        for index, other in enumerate(self.resolved[1:], start=1):
            if timebase_alignment_screen(
                first.reference_source_id, first.time, first.start_epoch,
                other.reference_source_id, other.time, other.start_epoch,
            ) is not ALIGNMENT_NEEDS_SAMPLES:
                continue  # decided without comparing samples (same recording, or already refuted by the screen)
            if not timebases_aligned(
                first.reference_source_id, first.time, first.start_epoch,
                other.reference_source_id, other.time, other.start_epoch,
            ):
                error = IncompatibleTimeBaseError(
                    "These channels cannot be combined because their sample times are not aligned."
                )
                error.input_index = index
                raise error


    def c_power_types(self) -> None:
        """DEC-202-E: slot 0 Voltage, slot 1 Current (Undefined allowed)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        v_res = resolved[0]
        i_res = resolved[1]
        # Engineering-type guard: slot 0 must be Voltage, slot 1 must be
        # Current.  UNDEFINED is allowed (blanket coverage from a file
        # that carries no engineering metadata), but a KNOWN wrong type is
        # rejected outright -- the engineer can rename and retry.
        if v_res.engineering_type not in (VOLTAGE, UNDEFINED):
            raise InvalidPowerInputTypeError(
                f"The voltage input must be a Voltage channel, but '{inputs[0].channel_name or inputs[0].calculated_channel_id}' "
                f"is classified as {v_res.engineering_type}."
            )
        if i_res.engineering_type not in (CURRENT, UNDEFINED):
            raise InvalidPowerInputTypeError(
                f"The current input must be a Current channel, but '{inputs[1].channel_name or inputs[1].calculated_channel_id}' "
                f"is classified as {i_res.engineering_type}."
            )

    def c_power_units(self) -> None:
        """DEC-202-D: both units must resolve to SI scale factors."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        v_res = resolved[0]
        i_res = resolved[1]
        # Unit guard: both inputs must carry a recognised unit so the
        # evaluator can normalise to SI (V, A).  Blank units are rejected --
        # the product V×I has no defined magnitude without confirmed units.
        parsed_v = parse_engineering_unit(EQ_VOLTAGE, v_res.unit)
        if parsed_v.normalization_status in (NORMALIZATION_UNSUPPORTED, NORMALIZATION_AMBIGUOUS):
            raise InvalidPowerInputUnitError(
                f"Voltage input unit {v_res.unit!r} is not recognised (expected V, kV, or MV). "
                "Set the channel unit before creating a power channel."
            )
        parsed_i = parse_engineering_unit(EQ_CURRENT, i_res.unit)
        if parsed_i.normalization_status in (NORMALIZATION_UNSUPPORTED, NORMALIZATION_AMBIGUOUS):
            raise InvalidPowerInputUnitError(
                f"Current input unit {i_res.unit!r} is not recognised (expected A or kA). "
                "Set the channel unit before creating a power channel."
            )
        power_v_scale = parsed_v.scale_to_canonical  # volts per declared unit
        power_i_scale = parsed_i.scale_to_canonical  # amperes per declared unit
        self.power_v_scale = power_v_scale
        self.power_i_scale = power_i_scale

    def c_power_frequency(self) -> None:
        """NF-3F: one effective nominal frequency for the power calculation."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        power_frequency = _resolve_power_frequency(
            workspace_id=workspace_id, inputs=inputs, resolved=resolved, calc_registry=calc_registry, frequency_access=frequency_access)
        self.power_frequency = power_frequency

    def c_power_density(self) -> None:
        """DEC-201: at least one phasor window, dense enough (reads the time axis)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        v_res = resolved[0]
        power_frequency = self.power_frequency
        if not rms_recording_long_enough(v_res.time, power_frequency.hz):
            raise RmsRecordingTooShortError(
                "Recording is shorter than one complete phasor window (1 cycle at nominal frequency)."
            )
        if not rms_sampling_dense_enough(v_res.time, power_frequency.hz):
            raise RmsSamplingTooSparseError(
                "Sample rate is too low relative to the phasor window to produce a meaningful power estimate."
            )

    def c_p3_types(self) -> None:
        """DEC-208 step 1: slots 0/2/4 Voltage, 1/3/5 Current (Undefined allowed)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        _3PH_SLOT_INFO = [
            (VOLTAGE, "voltage"),
            (CURRENT, "current"),
            (VOLTAGE, "voltage"),
            (CURRENT, "current"),
            (VOLTAGE, "voltage"),
            (CURRENT, "current"),
        ]
        # 1. Engineering-type guard: slots 0/2/4 = Voltage, 1/3/5 = Current.
        for idx, (r, (expected_et, slot_label)) in enumerate(zip(resolved, _3PH_SLOT_INFO)):
            if r.engineering_type not in (expected_et, UNDEFINED):
                raise InvalidPowerInputTypeError(
                    f"Input {idx + 1} ({slot_label} slot) must be a {expected_et} channel, "
                    f"but '{_describe_calculated_channel_input(inputs[idx])}' "
                    f"is classified as {r.engineering_type}."
                )

    def c_p3_units(self) -> None:
        """DEC-208 step 2: every unit resolves to an SI scale factor."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        power_3ph_scales: list[float] = []
        # 2. Unit guard: every input must carry a recognised unit.
        _3PH_UNIT_EQ = [EQ_VOLTAGE, EQ_CURRENT, EQ_VOLTAGE, EQ_CURRENT, EQ_VOLTAGE, EQ_CURRENT]
        _3PH_UNIT_LABEL = ["Voltage", "Current", "Voltage", "Current", "Voltage", "Current"]
        for idx, (r, eq, label) in enumerate(zip(resolved, _3PH_UNIT_EQ, _3PH_UNIT_LABEL)):
            parsed = parse_engineering_unit(eq, r.unit)
            if parsed.normalization_status in (NORMALIZATION_UNSUPPORTED, NORMALIZATION_AMBIGUOUS):
                raise InvalidPowerInputUnitError(
                    f"Input {idx + 1} ({label}) unit {r.unit!r} is not recognised. "
                    "Set the channel unit before creating a three-phase power channel."
                )
            power_3ph_scales.append(parsed.scale_to_canonical)
        self.power_3ph_scales = power_3ph_scales

    def c_p3_line_to_line(self) -> None:
        """DEC-208-D step 3: per-channel line-to-line naming evidence is refused."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        # 3. Per-channel L-L guard (DEC-208-D) — runs BEFORE phase matching so
        # a deterministic L-L evidence finding produces LineToLineVoltageRejectedError
        # without requiring phase_pairing_confirmed first (Finding 4).
        voltage_names = self._p3_voltage_names()
        for v_name_single in voltage_names:
            single_vref = detect_voltage_reference([v_name_single])
            if single_vref.reference == VREF_LINE_TO_LINE:
                raise LineToLineVoltageRejectedError(
                    f"Voltage channel '{v_name_single}' carries line-to-line naming "
                    "evidence (DEC-208-D). Line-to-line voltage inputs are not "
                    "supported for three-phase power calculations."
                )

    def c_p3_duplicate_refs(self) -> None:
        """DEC-208 step 4: six distinct channel references."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        # 4. Duplicate reference guard: each slot must reference a distinct channel.
        # Checked unconditionally — phase_pairing_confirmed cannot override.
        _ref_keys: list[tuple] = []
        for ref in inputs:
            if ref.kind == "source":
                _ref_keys.append(("source", ref.source_id, ref.channel_name))
            else:
                _ref_keys.append(("calculated", ref.calculated_channel_id))
        _seen_refs: set[tuple] = set()
        for _rk in _ref_keys:
            if _rk in _seen_refs:
                raise DuplicatePhaseAssignmentError(
                    "The same channel reference appears in more than one phase slot. "
                    "Each of the six slots [V1, I1, V2, I2, V3, I3] must reference a "
                    "distinct channel (DEC-208)."
                )
            _seen_refs.add(_rk)

    def c_p3_duplicate_tokens(self) -> None:
        """DEC-208 step 5: no repeated phase token among voltages or among currents."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        # 5. Duplicate phase-token guard: same deterministic phase token must not
        # appear in multiple voltage slots or multiple current slots.
        # Checked unconditionally — phase_pairing_confirmed cannot override.
        input_names, _v_infos, _i_infos, _v_tokens_raw, _i_tokens_raw = self._p3_token_data()
        _present_v = [t for t in _v_tokens_raw if t is not None]
        if len(_present_v) != len(set(_present_v)):
            raise DuplicatePhaseAssignmentError(
                f"Duplicate phase token in voltage inputs {_present_v}. "
                "Each voltage slot must represent a distinct phase (DEC-208)."
            )
        _present_i = [t for t in _i_tokens_raw if t is not None]
        if len(_present_i) != len(set(_present_i)):
            raise DuplicatePhaseAssignmentError(
                f"Duplicate phase token in current inputs {_present_i}. "
                "Each current slot must represent a distinct phase (DEC-208)."
            )

    def c_p3_pairing(self) -> None:
        """DEC-208 step 6: convention-aware phase matching (phase_pairing_confirmed acknowledges uncertainty)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        phase_pairing_confirmed = self.phase_pairing_confirmed
        input_names, _v_infos, _i_infos, _v_tokens_raw, _i_tokens_raw = self._p3_token_data()
        # 6. Convention-aware phase matching.
        # The voltage and current sets are assessed at the complete-set level first:
        # - If both sets resolve to the same named convention (RYB, ABC, L1/L2/L3),
        #   per-pair token mismatch detection applies (confirmed wrong-phase pairs
        #   are always rejected) and context-hint mismatches require confirmation.
        # - If the sets resolve to different conventions, or either set is ambiguous,
        #   the pairing is uncertain and requires phase_pairing_confirmed=True.
        # This avoids the false-mismatch trap where 'B' (shared by RYB and ABC) would
        # cause VY+IB (RYB voltages, ABC currents) to be rejected as a confirmed
        # mismatch rather than classified as an uncertain cross-convention pairing.
        _v_ctxs = tuple(info[1] for info in _v_infos)
        _i_ctxs = tuple(info[1] for info in _i_infos)

        # 6a. Multi-source guard: channels from more than one recording source
        # carry unresolved electrical-identity uncertainty. Matching phase tokens
        # and aligned timebases are not proof of common electrical circuit origin.
        # Single-source sets (all six channels from the same recording) are exempt.
        _distinct_source_ids = {r.reference_source_id for r in resolved}
        if len(_distinct_source_ids) > 1 and not phase_pairing_confirmed:
            raise UnconfirmedPhasePairingError(
                f"The six input channels originate from "
                f"{len(_distinct_source_ids)} distinct recording sources. Matching "
                "phase tokens and aligned timebases are not proof of common electrical "
                "circuit origin. Pass phase_pairing_confirmed=True to confirm the "
                "multi-source three-phase assignment."
            )

        v_convention = _detect_convention(_v_tokens_raw)
        i_convention = _detect_convention(_i_tokens_raw)

        if v_convention is None or i_convention is None or v_convention != i_convention:
            # Cross-convention or unrecognised convention: uncertain.
            if not phase_pairing_confirmed:
                raise UnconfirmedPhasePairingError(
                    f"The voltage and current channels do not share a recognisable "
                    f"phase naming convention (voltage tokens: {_v_tokens_raw}, "
                    f"current tokens: {_i_tokens_raw}). Pass "
                    "phase_pairing_confirmed=True to confirm cross-convention or "
                    "unknown phase assignments."
                )
        else:
            # Same convention: per-pair mismatch and context-hint checks.
            _v_names_3 = [input_names[s] for s in (0, 2, 4)]
            _i_names_3 = [input_names[s] for s in (1, 3, 5)]
            for pair_idx, (vt, it, vc, ic, vn, in_n) in enumerate(
                zip(_v_tokens_raw, _i_tokens_raw, _v_ctxs, _i_ctxs, _v_names_3, _i_names_3)
            ):
                if vt is None or it is None:
                    if not phase_pairing_confirmed:
                        raise UnconfirmedPhasePairingError(
                            f"Phase pair {pair_idx + 1}: voltage '{vn}' "
                            f"(phase token: {vt!r}) and current '{in_n}' "
                            f"(phase token: {it!r}) — token absent, pairing uncertain. "
                            "Pass phase_pairing_confirmed=True to proceed."
                        )
                elif vt != it:
                    raise InvalidThreePhasePhaseMismatchError(
                        f"Phase pair {pair_idx + 1}: voltage '{vn}' (phase {vt!r}) "
                        f"and current '{in_n}' (phase {it!r}) are from the same "
                        "convention but different phases — confirmed mismatch."
                    )
                elif vc and ic and vc != ic:
                    # Same phase token, different equipment contexts within a pair.
                    if not phase_pairing_confirmed:
                        raise UnconfirmedPhasePairingError(
                            f"Phase pair {pair_idx + 1}: voltage '{vn}' "
                            f"(context: {vc!r}) and current '{in_n}' "
                            f"(context: {ic!r}) share phase token {vt!r} but come "
                            "from different equipment contexts (DEC-208). Pass "
                            "phase_pairing_confirmed=True to confirm this "
                            "cross-context pairing."
                        )

            # 6b. Cross-pair context consistency: the three phase pairs must share
            # one established equipment context (or carry no context hints at all).
            # Inconsistent contexts across pairs indicate channels from different
            # equipment that would form an incoherent three-phase measurement.
            _all_ctxs = {ctx for ctx in _v_ctxs + _i_ctxs if ctx}
            if len(_all_ctxs) > 1 and not phase_pairing_confirmed:
                raise UnconfirmedPhasePairingError(
                    f"The three phase pairs carry inconsistent equipment-context hints "
                    f"({sorted(_all_ctxs)!r}). A coherent three-phase measurement "
                    "expects channels from one equipment context. Pass "
                    "phase_pairing_confirmed=True to confirm this multi-context "
                    "three-phase assignment."
                )

    def c_p3_voltage_reference(self) -> None:
        """DEC-208-D step 7: group-level voltage reference (voltage_reference_confirmed acknowledges)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        voltage_reference_confirmed = self.voltage_reference_confirmed
        voltage_names = self._p3_voltage_names()
        # 7. Voltage reference gate (DEC-208-D).
        # Per-channel guard already ran above (step 3). Group-level check here.
        ref3 = detect_voltage_reference(voltage_names)
        if ref3.reference == VREF_LINE_TO_LINE:
            raise LineToLineVoltageRejectedError(
                "Line-to-line voltage inputs are not supported for three-phase power "
                f"calculations (DEC-208-D). Detection evidence: {ref3.evidence_names}."
            )
        if ref3.reference != VREF_LINE_TO_GROUND and not voltage_reference_confirmed:
            raise UnconfirmedVoltageReferenceError(
                f"Voltage reference could not be determined from channel names "
                f"(reason: {ref3.reason}). Pass voltage_reference_confirmed=True "
                "to proceed when the reference is known but not named in the channels."
            )
        self.voltage_reference = ref3

    def c_p3_frequency(self) -> None:
        """NF-3F: one effective nominal frequency for the three-phase calculation."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        # 8. Sampling density: same guard as single-phase power.
        power_frequency = _resolve_power_frequency(
            workspace_id=workspace_id, inputs=inputs, resolved=resolved, calc_registry=calc_registry, frequency_access=frequency_access)
        self.power_frequency = power_frequency

    def c_p3_density(self) -> None:
        """DEC-208 step 8: at least one phasor window, dense enough (reads the time axis)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        power_frequency = self.power_frequency
        if not rms_recording_long_enough(resolved[0].time, power_frequency.hz):
            raise RmsRecordingTooShortError(
                "Recording is shorter than one complete phasor window (1 cycle at nominal frequency)."
            )
        if not rms_sampling_dense_enough(resolved[0].time, power_frequency.hz):
            raise RmsSamplingTooSparseError(
                "Sample rate is too low relative to the phasor window to produce a "
                "meaningful three-phase power estimate."
            )

    def _power_form_refusal(self, index: int, label: str, prefix: str) -> None:
        """DEC-227 (D-3): refuse a DECLARED RMS/magnitude input. Metadata only: `classify_input_form` is called solely when the
        declared form decides it (`form_requires_detector` is False), so the detector never runs here and no sample is read.
        An undeclared (`unknown`) form keeps its existing eligibility."""
        declared = self.resolved[index].waveform_form
        if form_requires_detector(declared):
            return
        classification = classify_input_form(declared, self.resolved[index].time, self.resolved[index].values, 0.0)
        if classification.outcome is InputForm.INSTANTANEOUS:
            return
        ref = self.inputs[index]
        # The engineer knows a calculated channel by its name, not its identifier.
        saved = self.calc_registry.get(self.workspace_id, ref.calculated_channel_id) if ref.kind == "calculated" else None
        channel = saved.name if saved is not None else _describe_calculated_channel_input(ref)
        error = InvalidPowerInputWaveformFormError(
            f"{prefix}'{channel}' holds RMS or magnitude values, not an "
            f"instantaneous waveform. Power is calculated from instantaneous {label} samples; choose the instantaneous {label} channel."
        )
        error.input_index = index
        raise error

    def c_power_form(self) -> None:
        """DEC-227 (D-3a): single-phase power inputs must not be declared RMS/magnitude."""
        self._power_form_refusal(0, "voltage", "The voltage input ")
        self._power_form_refusal(1, "current", "The current input ")

    def c_p3_form(self) -> None:
        """DEC-227 (D-3a): three-phase power inputs must not be declared RMS/magnitude."""
        for idx, label in enumerate(("voltage", "current", "voltage", "current", "voltage", "current")):
            self._power_form_refusal(idx, label, f"Input {idx + 1} ({label} slot) ")

    def c_units(self) -> None:
        """DEC-052 unit compatibility for multi-input operations, and the output unit."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        if operation in MULTI_OPERATIONS:
            input_units = [r.unit for r in resolved]
            input_engineering_types = [r.engineering_type for r in resolved]
            if not units_compatible(input_units, input_engineering_types):
                if any(input_units):
                    raise IncompatibleUnitError("All input channels must use the same unit to be combined.")
                # Pre-advanced-features Slice F1: every unit is blank, so this
                # rejection is a fallback engineering_type mismatch, not a raw
                # unit mismatch -- an engineering-facing message names the
                # actual conflicting inputs/types rather than the generic
                # unit-mismatch wording above (never raw internal exception
                # text).
                input_names = [_describe_calculated_channel_input(ref) for ref in inputs]
                conflicting_types = _unique_ordered(input_engineering_types)
                raise IncompatibleUnitError(
                    f"Cannot combine {_join_and(input_names)}: their units are unspecified and their "
                    f"engineering types differ ({' vs '.join(conflicting_types)})."
                )
            output_unit = next((r.unit for r in resolved if r.unit), "") or ""
        elif operation in POWER_OPERATIONS:
            # Fixed output unit regardless of input scaling (DEC-202).
            output_unit = POWER_OUTPUT_UNITS[operation]
        elif operation in THREE_PHASE_POWER_OPERATIONS:
            # Fixed output unit regardless of input scaling (DEC-208).
            output_unit = POWER_OUTPUT_UNITS[operation]
        elif operation == OP_ROCOF:
            output_unit = ROCOF_UNIT
        else:
            output_unit = resolved[0].unit
        self.output_unit = output_unit

    def c_constant(self) -> None:
        """Multiply by Constant: a finite number."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        raw_constant = parameters.get("constant") if parameters else None
        if isinstance(raw_constant, bool) or not isinstance(raw_constant, (int, float)) or not np.isfinite(raw_constant):
            raise InvalidConstantError("Constant must be a finite number.")
        constant = float(raw_constant)
        self.constant = constant

    def c_rms_frequency(self) -> None:
        """RMS: nominal frequency valid, basis declared, recording-following frequency verified (NF-3E)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        first = self.first
        rms_origin = rms_revision = None
        raw_frequency = parameters.get("nominal_frequency_hz") if parameters else None
        if not nominal_frequency_valid(raw_frequency):
            raise InvalidNominalFrequencyError(
                "Nominal frequency must be a finite number in a sensible range (e.g. 50 or 60)."
            )
        nominal_frequency_hz = float(raw_frequency)

        # NF-3E: the caller DECLARES whether this frequency follows the recording or was chosen explicitly. It is never inferred from the
        # number being equal to the recording's. An omitted basis is explicit (the caller supplied the number).
        raw_basis = parameters.get("nominal_frequency_basis") if parameters else None
        rms_basis = BASIS_EXPLICIT if raw_basis is None else raw_basis
        if isinstance(rms_basis, bool) or rms_basis not in KNOWN_BASES:
            raise InvalidNominalFrequencyError(
                f"nominal_frequency_basis must be one of {', '.join(KNOWN_BASES)} (got {raw_basis!r})."
            )
        if rms_basis == BASIS_RECORDING and frequency_access is None:
            raise InvalidNominalFrequencyError("A recording-following frequency cannot be verified without the recording's authority.")
        if frequency_access is not None:
            grounding = frequency_access.for_source(workspace_id, first.reference_source_id)
            rms_origin, rms_revision = grounding.origin, grounding.revision
            if rms_basis == BASIS_RECORDING and not (grounding.usable and abs(grounding.hz - nominal_frequency_hz) <= 1e-9):
                now = "not usable" if not grounding.usable else f"{grounding.hz:g} Hz"
                raise InvalidNominalFrequencyError(
                    f"The recording's nominal frequency is now {now}, not {nominal_frequency_hz:g} Hz. Reload the recording's frequency "
                    "(or choose a frequency explicitly) and calculate again."
                )
        self.nominal_frequency_hz = nominal_frequency_hz
        self.rms_basis = rms_basis
        self.rms_origin = rms_origin
        self.rms_revision = rms_revision

    def c_rms_eligibility(self) -> None:
        """DEC-048: the input is not already RMS/magnitude unless the override acknowledges it."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        nominal_frequency_hz = self.nominal_frequency_hz
        override = self.override
        eligibility = check_rms_eligibility(
            workspace_id=workspace_id,
            input_ref=inputs[0],
            nominal_frequency_hz=nominal_frequency_hz,
            source_registry=source_registry,
            calc_registry=calc_registry,
        )
        if eligibility.override_required and not override:
            raise RmsOverrideRequiredError(eligibility.reason)
        self.rms_eligibility = eligibility

    def c_rms_window(self) -> None:
        """RMS hard data-quality prerequisites (never overridable; read the time axis)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        first = self.first
        nominal_frequency_hz = self.nominal_frequency_hz
        prerequisite_failure = check_rms_window_prerequisites(first.time, nominal_frequency_hz)
        if prerequisite_failure is RmsPrerequisiteFailure.RECORDING_TOO_SHORT:
            raise RmsRecordingTooShortError(
                "Recording is shorter than one complete RMS window."
            )
        if prerequisite_failure is RmsPrerequisiteFailure.SAMPLING_TOO_SPARSE:
            raise RmsSamplingTooSparseError(
                "Sample rate is too low relative to the RMS window to produce a meaningful result."
            )

    def c_rocof_parameters(self) -> None:
        """DEC-190: ROCOF method/window/alignment."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        rocof_method, rocof_window_ms = _parse_rocof_parameters(parameters)
        self.rocof_method = rocof_method
        self.rocof_window_ms = rocof_window_ms

    def c_rocof_eligibility(self) -> None:
        """DEC-190: the input is metadata-proven frequency unless the override acknowledges it."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        first = self.first
        override = self.override
        rocof_eligibility = check_rocof_eligibility(first.engineering_type)
        if rocof_eligibility.override_required and not override:
            raise RocofOverrideRequiredError(rocof_eligibility.reason)
        self.rocof_eligibility = rocof_eligibility

    def c_rocof_null_policy(self) -> None:
        """DEC-190: Treat Null as Zero is not valid for ROCOF."""
        null_policy = self.null_policy
        if null_policy == NULL_POLICY_ZERO:
            # Substituting 0 Hz for a missing frequency sample would
            # manufacture enormous false ROCOF spikes (~f/dt Hz/s).
            raise InvalidNullPolicyError(
                "Treat Null as Zero cannot be used for ROCOF: a missing frequency sample is not 0 Hz. "
                "Use Propagate Null, Estimate Missing Data or Require Manual Value."
            )

    def c_require_manual(self) -> None:
        """DEC-084 points 9/10: Require Manual Value refuses any non-finite input sample (reads values)."""
        workspace_id = self.workspace_id; inputs = self.inputs; operation = self.operation; parameters = self.parameters
        source_registry = self.source_registry; calc_registry = self.calc_registry; frequency_access = self.frequency_access
        resolved = self.resolved
        null_policy = self.null_policy
        if null_policy == NULL_POLICY_REQUIRE_MANUAL:
            # DEC-084 point 9/10: any null/NaN ANYWHERE in any required
            # input's own resolved array -- source or calculated, applied
            # identically -- blocks creation outright, never an unresolved/
            # half-created channel. Checked against the RAW resolved values
            # (never a zero-substituted or otherwise transformed array).
            for ref, r in zip(inputs, resolved):
                if not values_all_finite(r.values):
                    bad_input = (
                        f"source '{ref.source_id}' channel '{ref.channel_name}'" if ref.kind == "source"
                        else f"calculated channel '{ref.calculated_channel_id}'"
                    )
                    raise RequireManualValueNullError(
                        f"Cannot create this calculated channel with Require Manual Value: {bad_input} "
                        "contains missing/invalid (null) values that must be resolved first."
                    )

    def c_dependencies(self) -> None:
        """Defensive cycle guard (a fresh candidate id cannot form one today)."""
        inputs = self.inputs; workspace_id = self.workspace_id; calc_registry = self.calc_registry; calc_id = self.candidate_id
        dependency_ids = [ref.calculated_channel_id for ref in inputs if ref.kind == "calculated"]
        dependency_map = {c.id: c.dependency_ids for c in calc_registry.list_for_workspace(workspace_id)}
        if would_create_cycle(dependency_map, calc_id, dependency_ids):
            raise CyclicDependencyError("This calculation would create a circular dependency.")
        self.dependency_ids = dependency_ids

    def c_rocof_data(self) -> None:
        """DEC-190: enough valid frequency samples, and a window that spans at least two sample intervals. Moved unchanged from the
        evaluation branch of Create (these refusals depend on the data after the null policy, not on the calculation itself); the
        calculation-local arrays are computed once here and reused by Create."""
        first = self.first
        rocof_window_ms = self.rocof_window_ms
        estimation_method_out, max_gap_value_out, _max_gap_unit_out, local_mean_radius_out = self.estimation_out
        effective_values = _effective_input_values(
            self.resolved, null_policy=self.null_policy, estimation_method=estimation_method_out,
            max_gap_value=max_gap_value_out, local_mean_radius=local_mean_radius_out,
        )
        self.effective_values = effective_values
        rocof_input = effective_values[0]
        if int(np.isfinite(rocof_input).sum()) < ROCOF_MIN_SAMPLES:
            raise RocofInsufficientDataError(
                f"ROCOF needs at least {ROCOF_MIN_SAMPLES} valid frequency samples."
            )
        window_s = rocof_window_ms / 1000.0
        median_dt = rocof_median_interval(first.time, rocof_input)
        if median_dt is None:
            raise RocofInsufficientDataError("ROCOF needs at least one pair of consecutive valid samples.")
        if window_s < ROCOF_MIN_WINDOW_INTERVALS * median_dt:
            raise InvalidRocofParametersError(
                f"A {rocof_window_ms} ms window is too short for this recording's sampling interval: it must "
                f"span at least {ROCOF_MIN_WINDOW_INTERVALS} sample intervals "
                f"({ROCOF_MIN_WINDOW_INTERVALS * median_dt * 1000.0:.4g} ms). Choose a longer window."
            )


def _no_calculation(validation: "CalculationValidation") -> None:
    """Placeholder `run` for a condition only the calculation can decide (Create's own evaluation decides it)."""


@dataclass(frozen=True, slots=True)
class ValidationCheck:
    """One ordered authoritative check. `stage`: "A" structural (no registry), "B" metadata/authority (registries, no sample scan),
    "C" reads input samples, "D" decided only by the calculation. `reads_samples` says whether THIS configuration makes the check scan arrays (a check can be stage C
    only for some inputs, e.g. the RMS form detector runs only for an undeclared form). `awaiting` names a required parameter
    that is simply not supplied yet (the preflight reports it as pending; Create still refuses it exactly as before)."""

    id: str
    stage: str
    run: Callable[[CalculationValidation], None]
    applies: Callable[[CalculationValidation], bool]
    needs: tuple[str, ...] = ()
    reads_samples: Callable[[CalculationValidation], bool] = lambda v: False
    awaiting: Callable[[CalculationValidation], bool] = lambda v: False
    #: (acknowledgement id, the flag attribute it sets, the exception classes that mean "acknowledgement required")
    acknowledgement: tuple[str, str, tuple[type[Exception], ...]] | None = None
    #: Stage D: decided only by running the calculation (the result must be evaluated). Create's evaluation decides it; the preflight
    #: reports it pending ("calculation_required") and never labels such a configuration valid.
    calculation_only: bool = False


def _op(*sets):
    return lambda v: any(v.operation in s for s in sets)


def _always(v):
    return True


def _is(operation):
    return lambda v: v.operation == operation


_RMS_FORM_DETECTOR = lambda v: bool(v.resolved) and form_requires_detector(v.resolved[0].waveform_form)  # noqa: E731

VALIDATION_CHECKS: tuple[ValidationCheck, ...] = (
    ValidationCheck("operation_arity", "A", CalculationValidation.c_operation_arity, _always),
    ValidationCheck("null_policy", "A", CalculationValidation.c_null_policy, _always),
    ValidationCheck("name", "B", CalculationValidation.c_name, lambda v: v.check_name),
    ValidationCheck("stale_inputs", "B", CalculationValidation.c_staleness, lambda v: v.frequency_access is not None),
    ValidationCheck("calibration_authority", "B", CalculationValidation.c_calibration, _always),
    ValidationCheck("resolve_inputs", "B", CalculationValidation.c_resolve, _always, needs=("operation_arity",),
                    reads_samples=lambda v: any(
                        ref.kind == "calculated" and len(_lineage_source_ids(ref, v.calc_registry, v.workspace_id)) > 1 for ref in v.inputs)),
    ValidationCheck("timing_capability", "B", CalculationValidation.c_timing_capability, _op({OP_RMS, OP_ROCOF}), needs=("resolve_inputs",)),
    ValidationCheck("alignment_screen", "B", CalculationValidation.c_alignment_screen, _always, needs=("resolve_inputs",)),
    ValidationCheck("alignment_samples", "C", CalculationValidation.c_alignment_samples, _always,
                    needs=("resolve_inputs", "alignment_screen"), reads_samples=lambda v: any(
                        timebase_alignment_screen(v.first.reference_source_id, v.first.time, v.first.start_epoch,
                                                  o.reference_source_id, o.time, o.start_epoch) == ALIGNMENT_NEEDS_SAMPLES
                        for o in v.resolved[1:])),
    ValidationCheck("power_input_types", "B", CalculationValidation.c_power_types, _op(POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("power_input_units", "B", CalculationValidation.c_power_units, _op(POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("power_nominal_frequency", "B", CalculationValidation.c_power_frequency, _op(POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("power_sampling", "C", CalculationValidation.c_power_density, _op(POWER_OPERATIONS),
                    needs=("resolve_inputs", "power_nominal_frequency"), reads_samples=lambda v: True),
    ValidationCheck("p3_input_types", "B", CalculationValidation.c_p3_types, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("p3_input_units", "B", CalculationValidation.c_p3_units, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("p3_line_to_line", "B", CalculationValidation.c_p3_line_to_line, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("p3_distinct_channels", "B", CalculationValidation.c_p3_duplicate_refs, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("p3_distinct_phases", "B", CalculationValidation.c_p3_duplicate_tokens, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("p3_phase_pairing", "B", CalculationValidation.c_p3_pairing, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",),
                    acknowledgement=("phase_pairing", "phase_pairing_confirmed", (UnconfirmedPhasePairingError,))),
    ValidationCheck("p3_voltage_reference", "B", CalculationValidation.c_p3_voltage_reference, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",),
                    acknowledgement=("voltage_reference", "voltage_reference_confirmed", (UnconfirmedVoltageReferenceError,))),
    ValidationCheck("p3_nominal_frequency", "B", CalculationValidation.c_p3_frequency, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("p3_sampling", "C", CalculationValidation.c_p3_density, _op(THREE_PHASE_POWER_OPERATIONS),
                    needs=("resolve_inputs", "p3_nominal_frequency"), reads_samples=lambda v: True),
    ValidationCheck("units", "B", CalculationValidation.c_units, _always, needs=("resolve_inputs",)),
    ValidationCheck("constant", "A", CalculationValidation.c_constant, _is(OP_MULTIPLY_CONSTANT),
                    awaiting=lambda v: v.parameters.get("constant") is None),
    ValidationCheck("rms_nominal_frequency", "B", CalculationValidation.c_rms_frequency, _is(OP_RMS), needs=("resolve_inputs",),
                    awaiting=lambda v: v.parameters.get("nominal_frequency_hz") is None),
    ValidationCheck("rms_input_form", "B", CalculationValidation.c_rms_eligibility, _is(OP_RMS),
                    needs=("resolve_inputs", "rms_nominal_frequency"), reads_samples=_RMS_FORM_DETECTOR,
                    acknowledgement=("rms_override", "override", (RmsOverrideRequiredError,))),
    ValidationCheck("rms_window", "C", CalculationValidation.c_rms_window, _is(OP_RMS),
                    needs=("resolve_inputs", "rms_nominal_frequency"), reads_samples=lambda v: True),
    ValidationCheck("rocof_parameters", "A", CalculationValidation.c_rocof_parameters, _is(OP_ROCOF)),
    ValidationCheck("rocof_input_type", "B", CalculationValidation.c_rocof_eligibility, _is(OP_ROCOF), needs=("resolve_inputs",),
                    acknowledgement=("rocof_override", "override", (RocofOverrideRequiredError,))),
    ValidationCheck("rocof_null_policy", "A", CalculationValidation.c_rocof_null_policy, _is(OP_ROCOF)),
    ValidationCheck("require_manual_value", "C", CalculationValidation.c_require_manual,
                    lambda v: v.null_policy == NULL_POLICY_REQUIRE_MANUAL, needs=("resolve_inputs",), reads_samples=lambda v: True),
    ValidationCheck("dependency_cycle", "B", CalculationValidation.c_dependencies, _always),
    # DEC-227 (D-3): deliberately after every existing check that applies to the power operations, so only a configuration that was
    # previously ACCEPTED (a declared RMS/magnitude input) changes outcome; everything Create already refused keeps its first code.
    ValidationCheck("power_input_form", "B", CalculationValidation.c_power_form, _op(POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("p3_input_form", "B", CalculationValidation.c_p3_form, _op(THREE_PHASE_POWER_OPERATIONS), needs=("resolve_inputs",)),
    ValidationCheck("rocof_data", "C", CalculationValidation.c_rocof_data, _is(OP_ROCOF),
                    needs=("resolve_inputs", "rocof_parameters", "null_policy"), reads_samples=lambda v: True),
    ValidationCheck("rocof_window_fit", "D", _no_calculation, _is(OP_ROCOF),
                    needs=("resolve_inputs", "rocof_parameters", "rocof_data"), calculation_only=True),
)


def run_validation_checks(validation: CalculationValidation) -> None:
    """Create's path: every applicable check in order; the first failure propagates exactly as it always did."""
    for check in VALIDATION_CHECKS:
        if check.applies(validation) and not check.calculation_only:
            check.run(validation)


def operation_arity(operation: str) -> tuple[int, int | None]:
    """(minimum, maximum or None) input count for `operation`, mirroring `c_operation_arity` (a test pins the agreement).
    Lets the preflight tell a draft that is still being assembled (too few inputs) from one that is wrong (too many)."""
    if operation in UNARY_OPERATIONS:
        return 1, 1
    if operation in POWER_OPERATIONS:
        return 2, 2
    if operation in THREE_PHASE_POWER_OPERATIONS:
        return 6, 6
    return 2, None


def build_calculated_channel(validation: CalculationValidation, *, preview_name: str | None = None) -> CalculatedChannel:
    """The evaluation half of Create: from a validation whose every check has passed, evaluate the operation and return the
    resulting `CalculatedChannel` WITHOUT registering it, seeding a per-unit assignment or touching any other state.

    Create (`create_calculated_channel`) is exactly `run_validation_checks` + this + `calc_registry.add` + per-unit seeding, so the
    values, timing, unit, engineering type, waveform form and refusals are the same code for Create and for the Slice 2E Preview
    (`calculated_preview_service`); there is no second evaluator. `preview_name` names a result whose validation did not check a
    name (Preview only); Create always validates a name, so `preview_name` is never consulted for it."""
    workspace_id, operation, inputs = validation.workspace_id, validation.operation, validation.inputs
    null_policy, frequency_access = validation.null_policy, validation.frequency_access
    voltage_reference_confirmed, phase_pairing_confirmed = validation.voltage_reference_confirmed, validation.phase_pairing_confirmed
    clean_name = validation.clean_name
    estimation_method_out, max_gap_value_out, max_gap_unit_out, local_mean_radius_out = validation.estimation_out
    resolved = validation.resolved
    first = validation.first
    power_v_scale, power_i_scale = validation.power_v_scale, validation.power_i_scale
    power_frequency = validation.power_frequency
    power_3ph_scales = validation.power_3ph_scales
    _3ph_vref = validation.voltage_reference
    output_unit = validation.output_unit
    constant = validation.constant
    nominal_frequency_hz = validation.nominal_frequency_hz
    rms_basis, rms_origin, rms_revision = validation.rms_basis, validation.rms_origin, validation.rms_revision
    rocof_method, rocof_window_ms = validation.rocof_method, validation.rocof_window_ms
    dependency_ids = validation.dependency_ids
    calc_id = validation.candidate_id

    # Phase 5A-UAT4: classification/grouping only -- never a second
    # eligibility gate. derive_engineering_type() already conservatively
    # falls back to UNDEFINED for a mixed/unknown set; this never blocks
    # or alters the unit/timebase checks above, which remain the sole
    # calculation-eligibility authority.
    output_engineering_type = derive_engineering_type([r.engineering_type for r in resolved])
    if operation == OP_ROCOF:
        # The output is a rate of change of frequency, never a Frequency
        # (nor the input's type, even when an override accepted one).
        output_engineering_type = ROCOF_ENGINEERING_TYPE
    elif operation in POWER_OPERATIONS:
        # Power operations always produce a Power output regardless of
        # whether V/I inputs were identified (UNDEFINED inputs are still
        # valid for power -- the unit check above already proved them safe).
        output_engineering_type = POWER
    elif operation in THREE_PHASE_POWER_OPERATIONS:
        output_engineering_type = POWER
    # Phase 5B (DEC-048): same "classification/grouping only" status as
    # engineering_type above -- derive_waveform_form() never blocks or
    # alters a calculation itself; the RMS-specific eligibility/override
    # enforcement below is a SEPARATE, deliberate gate, not this one.
    output_waveform_form = derive_waveform_form(operation, [r.waveform_form for r in resolved])
    # DEC-115: a unary operation cannot change which electrical reference
    # its input represents (DEC-052's own unary/multi-input distinction),
    # so a DECLARED representation carries through -- RMS(VAB) stays
    # line-to-line for Per-Unit. The pair identity additionally carries
    # through the polarity-insensitive RMS/Absolute Value only (-VAB is
    # VBA). Multi-input operations never propagate (DEC-052 unchanged).
    # Always `None` for inputs without a declaration -- unchanged behaviour.
    output_voltage_representation: str | None = None
    output_phase_member: str | None = None
    if operation in UNARY_OPERATIONS and operation != OP_ROCOF:
        output_voltage_representation = resolved[0].voltage_representation
        if operation in (OP_RMS, OP_ABSOLUTE_VALUE):
            output_phase_member = resolved[0].phase_member


    # DEC-084 point 12: null policy/estimation is applied to
    # CALCULATION-LOCAL effective arrays only, after alignment is proven,
    # right before evaluation -- never to `resolved[*].values` themselves
    # (those stay the untouched source/parent arrays for every other
    # purpose, e.g. a different calculated channel reading the same input
    # under a different policy, DEC-084 point 7/9). DEC-084 Calc Slice 2
    # section 10: for `NULL_POLICY_ESTIMATE`, each input is estimated
    # INDEPENDENTLY, using that SAME input's own `r.time` (never `first.
    # time`) -- self-consistent even when two aligned inputs' own elapsed
    # arrays share no common origin (DEC-047's absolute-instant proof for
    # a different `reference_source_id`, see timebases_aligned()'s own
    # docstring). RMS reads `effective_values[0]` too (below), so an
    # estimated sample can make a downstream RMS window finite for free --
    # no RMS-specific estimation code exists anywhere (section 15).
    effective_values = validation.effective_values if validation.effective_values is not None else _effective_input_values(
        resolved, null_policy=null_policy, estimation_method=estimation_method_out,
        max_gap_value=max_gap_value_out, local_mean_radius=local_mean_radius_out,
    )

    if operation == OP_REVERSE_POLARITY:
        values = evaluate_reverse_polarity(effective_values[0])
    elif operation == OP_ABSOLUTE_VALUE:
        values = evaluate_absolute_value(effective_values[0])
    elif operation == OP_MULTIPLY_CONSTANT:
        values = evaluate_multiply_constant(effective_values[0], constant)
    elif operation == OP_RMS:
        values = evaluate_rms(resolved[0].time, effective_values[0], nominal_frequency_hz)
    elif operation == OP_ROCOF:
        # The three data-dependent refusals that used to precede this call now live in CalculationValidation.c_rocof_data (the same code,
        # run before this point); only the refusal that needs the evaluated result remains here.
        rocof_input = effective_values[0]
        window_s = rocof_window_ms / 1000.0
        values = evaluate_rocof(first.time, rocof_input, window_s, rocof_method)
        if not np.isfinite(values).any():
            raise RocofInsufficientDataError(
                f"No ROCOF could be calculated: no complete centered {rocof_window_ms} ms window fits inside a "
                "continuous run of valid samples. Use a shorter window, or check the input for gaps."
            )
    elif operation in POWER_OPERATIONS:
        values = evaluate_power_channel(
            operation,
            v_time=first.time,
            v_values=effective_values[0],
            v_scale_to_si=power_v_scale,
            i_values=effective_values[1],
            i_scale_to_si=power_i_scale,
            nominal_frequency_hz=power_frequency.hz,
        )
    elif operation in THREE_PHASE_POWER_OPERATIONS:
        values = evaluate_three_phase_power_channel(
            operation,
            time=first.time,
            v1_values=effective_values[0],
            v1_scale_to_si=power_3ph_scales[0],
            i1_values=effective_values[1],
            i1_scale_to_si=power_3ph_scales[1],
            v2_values=effective_values[2],
            v2_scale_to_si=power_3ph_scales[2],
            i2_values=effective_values[3],
            i2_scale_to_si=power_3ph_scales[3],
            v3_values=effective_values[4],
            v3_scale_to_si=power_3ph_scales[4],
            i3_values=effective_values[5],
            i3_scale_to_si=power_3ph_scales[5],
            nominal_frequency_hz=power_frequency.hz,
        )
    elif operation == OP_ADDITION:
        values = evaluate_addition(effective_values)
    else:
        values = evaluate_subtraction(effective_values)

    if operation == OP_MULTIPLY_CONSTANT:
        output_parameters = {"constant": constant}
    elif operation == OP_RMS:
        # Section 3: retained explicitly, never an invisibly hard-coded
        # semantic -- window_mode/rms_kind record THIS phase's fixed
        # trailing/true-RMS choice so a future differently-shaped RMS
        # variant cannot be confused with this one just by operation name.
        output_parameters = {
            "nominal_frequency_hz": nominal_frequency_hz,
            "window_mode": "trailing",
            "rms_kind": "true_rms",
        }
        _rms = validation.rms_eligibility
        if getattr(validation, "record_acknowledgements", False) and _rms is not None and _rms.override_required and validation.override:
            # 2G provenance: the engineer confirmed an input the eligibility check could not prove to be an instantaneous waveform.
            output_parameters["acknowledgements"] = [{
                "id": "rms_override", "kind": "input_waveform_form", "status": _rms.status, "reason": _rms.reason,
                "input_waveform_form": resolved[0].waveform_form, "confirmed": True,
            }]
        if frequency_access is not None:
            # NF-3E / O-6: the declared intent and the recording's origin and revision at creation (informational; staleness is derived).
            output_parameters |= {
                "nominal_frequency_basis": rms_basis,
                "nominal_frequency_origin": rms_origin,
                "nominal_frequency_revision": rms_revision,
            }
    elif operation == OP_ROCOF:
        # Retained explicitly (like RMS's window_mode/rms_kind): a stored
        # channel always states how it was differentiated and whether it
        # is raw or smoothed.
        output_parameters = {
            "method": rocof_method,
            "window_ms": rocof_window_ms,
            "alignment": ROCOF_ALIGNMENT_CENTERED,
            "edge_policy": ROCOF_EDGE_POLICY,
        }
        _rocof = validation.rocof_eligibility
        if getattr(validation, "record_acknowledgements", False) and _rocof is not None and _rocof.override_required and validation.override:
            # 2G provenance: the engineer confirmed an input whose quantity the metadata does not prove to be frequency. Only a
            # confirmation that was required AND supplied is recorded; a historical channel carries none.
            output_parameters["acknowledgements"] = [{
                "id": "rocof_override", "kind": "input_quantity", "status": _rocof.status, "reason": _rocof.reason,
                "input_engineering_type": first.engineering_type, "confirmed": True,
            }]
    elif operation in POWER_OPERATIONS:
        output_parameters = {
            "nominal_frequency_hz": power_frequency.hz,
            "window_mode": "trailing",
            "sign_convention": "passive",
        }
        output_parameters |= _power_frequency_provenance(power_frequency)
    elif operation in THREE_PHASE_POWER_OPERATIONS:
        assert _3ph_vref is not None  # always set when THREE_PHASE_POWER_OPERATIONS reaches here
        output_parameters = {
            "nominal_frequency_hz": power_frequency.hz,
            "window_mode": "trailing",
            "sign_convention": "passive",
            "voltage_reference": _3ph_vref.reference,
            "voltage_reference_reason": _3ph_vref.reason,
            "voltage_reference_confirmed": voltage_reference_confirmed,
            "voltage_reference_evidence_names": list(_3ph_vref.evidence_names),
            "phase_pairing_confirmed": phase_pairing_confirmed,
        }
        output_parameters |= _power_frequency_provenance(power_frequency)
    else:
        output_parameters = {}

    channel = CalculatedChannel(
        id=calc_id,
        workspace_id=workspace_id,
        name=clean_name or preview_name or "",
        unit=output_unit,
        operation=operation,
        inputs=list(inputs),
        parameters=output_parameters,
        dependency_ids=dependency_ids,
        reference_source_id=first.reference_source_id,
        time=first.time,
        values=values,
        created_at=_utc_now(),
        engineering_type=output_engineering_type,
        waveform_form=output_waveform_form,
        null_policy=null_policy,
        estimation_method=estimation_method_out,
        max_gap_value=max_gap_value_out,
        max_gap_unit=max_gap_unit_out,
        local_mean_radius=local_mean_radius_out,
        voltage_representation=output_voltage_representation,
        phase_member=output_phase_member,
    )
    return channel


def create_calculated_channel(
    *,
    workspace_id: str,
    name: str,
    operation: str,
    inputs: list[ChannelRef],
    parameters: dict,
    source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry,
    override: bool = False,
    per_unit_registry: PerUnitRegistry | None = None,
    null_policy: str = DEFAULT_NULL_POLICY,
    estimation_method: str | None = None,
    max_gap_value: int | None = None,
    max_gap_unit: str | None = None,
    local_mean_radius: int | None = None,
    voltage_reference_confirmed: bool = False,
    phase_pairing_confirmed: bool = False,
    frequency_access: NominalFrequencyAccess | None = None,
    creation_attempt_id: str | None = None,
    creation_request_identity: str | None = None,
    record_acknowledgements: bool = False,
) -> CalculatedChannel:
    """Validate, evaluate, and store one new calculated channel.

    `record_acknowledgements` (2G) is True only for the reviewed (redesigned-editor) Create, whose acknowledgements are evidence-bound
    findings the engineer actually confirmed; it stores the applicable RMS / ROCOF confirmation as provenance in `parameters`. The legacy
    API path (a bare `override` flag, DEC-190) leaves every stored result exactly as before.

    `frequency_access` (NF-3E) is the central nominal-frequency authority. With it, a NEW calculation on a STALE calculated input (direct
    or transitive) is refused (`stale_calculated_input`, Option B), a recording-following RMS channel's frequency is verified against its
    recording, and the recording's origin and revision are stamped into the channel's parameters (O-6). Every production caller passes it
    (a static guard pins that); without it none of those checks can run.

    Order of validation (each an independent, clearly-attributable
    rejection reason -- section 44): operation known -> arity -> name ->
    null policy known/implemented -> estimation configuration valid (DEC-084
    Calc Slice 2, only when `null_policy == NULL_POLICY_ESTIMATE`; every
    other policy instead requires estimation fields to be ABSENT) -> input
    resolution (existence) -> timebase alignment -> unit compatibility ->
    constant validity (Multiply only) / nominal-frequency validity + RMS
    eligibility + recording-duration/sampling-density (RMS only, Phase 5B)
    -> Require Manual Value null check (DEC-084 point 9/10, if selected)
    -> cycle guard (defensive, see would_create_cycle's own docstring) ->
    apply null policy/estimation to calculation-local input arrays ->
    evaluate -> store (DEC-084 point 12/DEC-047: resolve inputs -> validate
    alignment -> apply null policy/estimation -> evaluate). Atomic (section
    107): nothing is written to `calc_registry` until every check has
    passed and the array has been computed -- a failed validation never
    partially registers a channel, and never touches any other
    source/calculated-channel state.

    `override` (Phase 5B, DEC-048) only ever matters for RMS: it is the
    engineer's explicit "Calculate anyway" acknowledgement, checked here
    against eligibility RE-DERIVED by this same function (never a
    client-supplied eligibility result) -- see check_rms_eligibility()'s
    own docstring for the anti-bypass rationale.

    `null_policy` (DEC-084 Calc Slice 1) is this channel's own declared
    missing-data policy -- defaults to `NULL_POLICY_PROPAGATE`
    (`DEFAULT_NULL_POLICY`) purely for BACKWARD COMPATIBILITY with a
    pre-DEC-084 caller that omits it (this task's section 4): that default
    matches current NumPy NaN-propagation behavior exactly, so no
    existing API/frontend caller's output changes. It never mutates any
    source or parent calculated-channel array -- see
    `apply_null_policy_to_values()`'s own docstring.

    `estimation_method`/`max_gap_value`/`max_gap_unit`/`local_mean_radius`
    (DEC-084 Calc Slice 2) are only meaningful, and only required, when
    `null_policy == NULL_POLICY_ESTIMATE` -- see `apply_estimation()`'s
    own docstring (app.domain.missing_data_estimation) for the estimation
    engine itself.
    """
    validation = CalculationValidation(
        workspace_id=workspace_id, name=name, check_name=True, operation=operation, inputs=inputs, parameters=parameters,
        source_registry=source_registry, calc_registry=calc_registry, override=override, null_policy=null_policy,
        estimation_method=estimation_method, max_gap_value=max_gap_value, max_gap_unit=max_gap_unit,
        local_mean_radius=local_mean_radius, voltage_reference_confirmed=voltage_reference_confirmed,
        phase_pairing_confirmed=phase_pairing_confirmed, frequency_access=frequency_access,
    )
    # D-2: the validation is the shared CalculationValidation (also run by the read-only preflight); this raises the first failure.
    run_validation_checks(validation)
    validation.record_acknowledgements = record_acknowledgements
    channel = build_calculated_channel(validation)
    channel.creation_attempt_id = creation_attempt_id
    channel.creation_request_identity = creation_request_identity
    # The earlier name check (c_name) fails fast; this atomic add is the authority, so a concurrent request cannot slip a duplicate in.
    calc_registry.add_unique(channel)
    resolved, calc_id = validation.resolved, channel.id

    if per_unit_registry is not None:
        # Decision 6/7 (DEC-049): seed this channel's per-unit assignment
        # record in mode="auto" at the SAME moment it is created --
        # never absent afterward for the rest of its life. Each input's
        # own already-resolved profile (itself possibly `None`, possibly
        # the product of this same inheritance one level up) composes
        # transitively through derive_per_unit_profile_id() with no
        # separate recursive logic needed.
        input_profile_ids = [
            per_unit_registry.profile_for_channel(workspace_id, ref, r.engineering_type)
            for ref, r in zip(inputs, resolved)
        ]
        inherited_profile_id = derive_per_unit_profile_id(operation, input_profile_ids)
        per_unit_registry.set_auto_assignment_for_calculated_channel(workspace_id, calc_id, inherited_profile_id)

    return channel


def delete_calculated_channel(
    *,
    workspace_id: str,
    calculated_channel_id: str,
    calc_registry: CalculatedChannelRegistry,
    per_unit_registry: PerUnitRegistry | None = None,
) -> None:
    """Delete one calculated channel -- BLOCKED (never a silent cascade,
    section 25/63) if another calculated channel still depends on it.

    Phase 5C (DEC-049): also releases this channel's own per-unit
    assignment record (`per_unit_registry`, optional so existing direct
    callers/tests that don't care about per-unit are unaffected)."""
    channel = calc_registry.get(workspace_id, calculated_channel_id)
    if channel is None:
        raise CalculatedChannelNotFoundError(f"No calculated channel '{calculated_channel_id}' in this workspace.")
    dependents = [
        c for c in calc_registry.list_for_workspace(workspace_id)
        if calculated_channel_id in c.dependency_ids
    ]
    if dependents:
        names = ", ".join(f"'{d.name}'" for d in dependents)
        raise CalculatedChannelHasDependentsError(
            f"Cannot delete '{channel.name}' because the following calculated channels depend on it: {names}."
        )
    calc_registry.remove(workspace_id, calculated_channel_id)
    if per_unit_registry is not None:
        per_unit_registry.remove_calculated_channel(workspace_id, calculated_channel_id)


def remove_calculated_channels_for_source(
    *,
    workspace_id: str,
    source_id: str,
    calc_registry: CalculatedChannelRegistry,
    per_unit_registry: PerUnitRegistry | None = None,
) -> list[str]:
    """Section 64: when a source is removed, every calculated channel
    grounded on it -- directly or transitively -- must go too, never left
    "pretending to be valid." A flat filter on `reference_source_id`
    (inherited transitively through every calculated-from-calculated
    chain -- see `CalculatedChannel`'s own docstring) removes the WHOLE
    affected subtree in one pass, with no separate graph walk needed and
    no dependency-ordering concern (the entire subtree is removed
    together, so no removed channel can ever still have a live dependent
    afterward). Returns the removed ids, for logging/testing.

    Phase 5C (DEC-049): also releases each removed channel's own
    per-unit assignment record (optional param, same reason as
    `delete_calculated_channel` above).
    """
    affected = [c.id for c in calc_registry.list_for_workspace(workspace_id) if c.reference_source_id == source_id]
    for calculated_channel_id in affected:
        calc_registry.remove(workspace_id, calculated_channel_id)
        if per_unit_registry is not None:
            per_unit_registry.remove_calculated_channel(workspace_id, calculated_channel_id)
    return affected


# ------------------------------------------------------------------
# Display / measurement pipelines -- reuse the SAME engineering
# primitives waveform_service.py already established for source
# channels (section 48/49/54/55/56 of the Phase 5A task).
# ------------------------------------------------------------------


def _resolve_effective_per_unit_for_calculated_channel(
    channel: CalculatedChannel,
    per_unit_profile: PerUnitBaseProfile | None,
    voltage_channel_names: list[str] | None,
    *,
    workspace_id: str | None = None,
    calc_registry: CalculatedChannelRegistry | None = None,
    group_registry: MeasurementGroupRegistry | None = None,
    voltage_config_registry: VoltageGroupConfigRegistry | None = None,
    current_config_registry: CurrentGroupConfigRegistry | None = None,
    source_registry: WorkspaceRegistry | None = None,
    per_unit_registry: PerUnitRegistry | None = None,
    side_authority: RecordedAuthority | None = None,
):
    """DEC-050 Slice 7: the ONE dispatch point every per-unit-aware
    calculated-channel function below calls, instead of
    `resolve_per_unit()` directly -- mirrors
    `waveform_service._resolve_effective_per_unit()`'s own exact
    precedence for source channels (DEC-051). Attempts group-aware
    inheritance first (only when the caller supplied all four new
    registry-scoped params -- every existing caller/test that omits
    them gets the exact previous behaviour, unchanged); if no
    unambiguous, compatible inherited `MeasurementGroup` exists,
    `resolve_calculated_group_aware_per_unit()` returns `None` and this
    falls through to the existing DEC-049 calculated-channel-profile
    resolution exactly as before. See
    `app.services.calculated_group_aware_per_unit`'s own module
    docstring for the full rule."""
    # Stage 3B-2B-1 calibration authority gate (DEC-213).
    # OD-4: Only VOLTAGE and CURRENT types can produce authoritative PU output.
    # POWER, ROCOF, FREQUENCY and UNDEFINED reach STATUS_NOT_APPLICABLE via
    # the existing resolve_per_unit() path below — that path is preserved
    # unchanged and must not be overridden by this gate.
    if channel.engineering_type in (VOLTAGE, CURRENT):
        leaf_result = _collect_leaf_authorities(
            channel,
            workspace_id=workspace_id,
            source_registry=source_registry,
            calc_registry=calc_registry,
        )
        if leaf_result.blocked_reason is not None:
            return PerUnitResolution(
                status=STATUS_CALIBRATION_UNAVAILABLE,
                profile_id=None,
                base_amount=None,
                base_unit=None,
                reason=leaf_result.blocked_reason,
            )
        eligibility = evaluate_calibration_eligibility(
            [a for a in leaf_result.authorities if a is not None],
            PURPOSE_ENGINEERING_CALCULATION,
        )
        if not eligibility.eligible:
            return PerUnitResolution(
                status=STATUS_CALIBRATION_UNAVAILABLE,
                profile_id=None,
                base_amount=None,
                base_unit=None,
                reason=eligibility.reason,
            )
    if (channel.engineering_type == CURRENT and all(reg is not None for reg in (
        workspace_id, source_registry, per_unit_registry, calc_registry, group_registry,
        voltage_config_registry, current_config_registry,
    ))):
        inherited = resolve_calculated_current_per_unit(
            workspace_id=workspace_id, channel=channel, source_registry=source_registry,
            per_unit_registry=per_unit_registry, calc_registry=calc_registry, group_registry=group_registry,
            voltage_config_registry=voltage_config_registry, current_config_registry=current_config_registry,
            side_authority=side_authority,
        )
        if inherited is not None:
            return inherited.resolution
    # DEC-116: checked BEFORE either resolver, so the Measurement Group
    # and Source Default paths apply the identical rule -- a generic
    # multi-input Voltage result (or a unary descendant of one) has no
    # authoritative L-G/L-L representation, so no base is ever selected
    # automatically. Engineering-unit values are untouched.
    if voltage_representation_undetermined(workspace_id or "", channel, calc_registry=calc_registry):
        return undetermined_representation_resolution()
    resolution = None
    if (
        workspace_id is not None
        and calc_registry is not None
        and group_registry is not None
        and voltage_config_registry is not None
        and current_config_registry is not None
    ):
        resolution = resolve_calculated_group_aware_per_unit(
            workspace_id=workspace_id,
            channel=channel,
            calc_registry=calc_registry,
            group_registry=group_registry,
            voltage_config_registry=voltage_config_registry,
            current_config_registry=current_config_registry,
        )
    if resolution is None:
        # DEC-115: a declared representation (Line-to-Line Voltage
        # outputs) overrides the inherited source's own name-based
        # detection; `None` for every generic operation (unchanged).
        resolution = resolve_per_unit(
            channel.engineering_type, per_unit_profile, voltage_channel_names,
            explicit_voltage_reference=channel.voltage_representation,
        )
    # Context-free historical service callers cannot certify recorded sides.
    # Mirrors waveform_service._resolve_effective_per_unit(): for the group-aware
    # Voltage path, use the Voltage group config's base_reference_side (not the
    # Source Default profile's), identified by profile_id != per_unit_profile.source_id.
    _voltage_group_config = None
    if (
        channel.engineering_type == VOLTAGE
        and voltage_config_registry is not None
        and workspace_id is not None
        and resolution.profile_id is not None
        and not (per_unit_profile is not None and resolution.profile_id == per_unit_profile.source_id)
    ):
        _voltage_group_config = voltage_config_registry.get(workspace_id, resolution.profile_id)
    # PU-MIG S3: a calculated Voltage result takes the side of its leaves from Recording Details (and the VT of the group whose base it
    # inherited) when the caller has the authority; otherwise, and for every other quantity, this is exactly the historical gate.
    resolution = apply_calculated_source_reference(
        resolution, channel, workspace_id=workspace_id, calc_registry=calc_registry,
        group_config=current_config_registry.get(workspace_id, resolution.profile_id) if current_config_registry and resolution.profile_id else None,
        profile=per_unit_profile, voltage_group_config=_voltage_group_config, side_authority=side_authority)
    return resolve_conversion_eligibility(resolution, channel.unit, channel.engineering_type, channel.values)


@dataclass(slots=True)
class CalculatedWaveformRangeResult:
    calculated_channel_id: str
    name: str
    unit: str
    start_time: float
    end_time: float
    original_sample_count: int
    representation: str
    time: np.ndarray
    values: np.ndarray
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None


def extract_calculated_waveform_range(
    channel: CalculatedChannel,
    *,
    start_time: float | None,
    end_time: float | None,
    point_budget: int = DEFAULT_POINT_BUDGET,
    unit_mode: str = UNIT_MODE_ENGINEERING,
    per_unit_profile: PerUnitBaseProfile | None = None,
    voltage_channel_names: list[str] | None = None,
    workspace_id: str | None = None,
    calc_registry: CalculatedChannelRegistry | None = None,
    group_registry: MeasurementGroupRegistry | None = None,
    voltage_config_registry: VoltageGroupConfigRegistry | None = None,
    current_config_registry: CurrentGroupConfigRegistry | None = None,
    source_registry: WorkspaceRegistry | None = None,
    per_unit_registry: PerUnitRegistry | None = None,
    side_authority: RecordedAuthority | None = None,
    rms_series: np.ndarray | None = None,
) -> CalculatedWaveformRangeResult:
    """Display-range extraction for one calculated channel -- calls the
    SAME `_clip_and_reduce()` core the source-channel waveform endpoint
    uses (full-resolution-threshold + peak-preserving min/max envelope,
    never a second reduction algorithm, section 48/49)."""
    # Stage 3B-2B-2 Invalid calibration guard (OD-6): block entirely for
    # Invalid authority leaves, unconditional on unit_mode.
    if source_registry is not None and workspace_id is not None and calc_registry is not None:
        _leaf = _collect_leaf_authorities(
            channel,
            workspace_id=workspace_id,
            source_registry=source_registry,
            calc_registry=calc_registry,
        )
        if _leaf.blocked_reason is not None:
            raise InvalidCalibrationAuthorityError(
                f"Calculated channel '{channel.name}' cannot be evaluated: {_leaf.blocked_reason}.",
                reason=_leaf.blocked_reason,
            )
        _elig = evaluate_calibration_eligibility(
            [a for a in _leaf.authorities if a is not None],
            PURPOSE_EXPLORATORY_ANALYSIS,
        )
        if not _elig.eligible:
            raise InvalidCalibrationAuthorityError(
                f"Calculated channel '{channel.name}' cannot be evaluated: physical calibration is invalid.",
                reason=_elig.reason,
            )
    effective_start, effective_end, original_sample_count, representation, out_time, out_values = _clip_and_reduce(
        channel.time, channel.values if rms_series is None else rms_series,       # RMS Waveform Toggle R2
        start_time=start_time, end_time=end_time, point_budget=point_budget,
    )
    unit = channel.unit
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None
    if unit_mode == UNIT_MODE_PER_UNIT:
        resolution = _resolve_effective_per_unit_for_calculated_channel(
            channel, per_unit_profile, voltage_channel_names,
            workspace_id=workspace_id, calc_registry=calc_registry, group_registry=group_registry,
            voltage_config_registry=voltage_config_registry, current_config_registry=current_config_registry,
            source_registry=source_registry, per_unit_registry=per_unit_registry, side_authority=side_authority,
        )
        per_unit_reference_compatibility = resolution.reference_compatibility
        per_unit_verification_state = resolution.verification_state
        out_values, unit, per_unit_status = apply_per_unit_to_array(
            out_values, channel.unit, channel.engineering_type, resolution
        )
    return CalculatedWaveformRangeResult(
        calculated_channel_id=channel.id,
        name=channel.name,
        unit=unit,
        start_time=effective_start,
        end_time=effective_end,
        original_sample_count=original_sample_count,
        representation=representation,
        time=out_time,
        values=out_values,
        per_unit_status=per_unit_status,
        per_unit_reference_compatibility=per_unit_reference_compatibility,
        per_unit_verification_state=per_unit_verification_state,
    )


@dataclass(slots=True)
class CalculatedCursorValues:
    calculated_channel_id: str
    name: str
    unit: str
    a_value: float | None
    b_value: float | None
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None


def extract_calculated_cursor_values(
    channels: list[CalculatedChannel],
    *,
    cursor_a_time: float | None,
    cursor_b_time: float | None,
    unit_mode: str = UNIT_MODE_ENGINEERING,
    per_unit_profiles: dict[str, PerUnitBaseProfile | None] | None = None,
    voltage_channel_names_by_id: dict[str, list[str]] | None = None,
    workspace_id: str | None = None,
    calc_registry: CalculatedChannelRegistry | None = None,
    group_registry: MeasurementGroupRegistry | None = None,
    voltage_config_registry: VoltageGroupConfigRegistry | None = None,
    current_config_registry: CurrentGroupConfigRegistry | None = None,
    source_registry: WorkspaceRegistry | None = None,
    per_unit_registry: PerUnitRegistry | None = None,
    side_authority: RecordedAuthority | None = None,
    rms_series_by_id: Mapping[str, np.ndarray] | None = None,
) -> list[CalculatedCursorValues]:
    """A/B cursor values for a batch of calculated channels (section 54) --
    each channel's own full-resolution `time` array is searched
    independently (a calculated channel's `time` array is not necessarily
    identical in length/spacing to some OTHER calculated channel's, even
    though within one multi-input calculation every input shared one
    timebase) via the SAME `_nearest_sample_index()` A/B cursors already
    use for source channels -- never display points, never a second
    nearest-sample definition.
    """
    results: list[CalculatedCursorValues] = []
    for channel in channels:
        # Stage 3B-2B-2 Invalid calibration guard (OD-6): block entirely,
        # unconditional on unit_mode, per channel in the batch.
        if source_registry is not None and workspace_id is not None and calc_registry is not None:
            _leaf = _collect_leaf_authorities(
                channel,
                workspace_id=workspace_id,
                source_registry=source_registry,
                calc_registry=calc_registry,
            )
            if _leaf.blocked_reason is not None:
                raise InvalidCalibrationAuthorityError(
                    f"Calculated channel '{channel.name}' cannot be evaluated: {_leaf.blocked_reason}.",
                    reason=_leaf.blocked_reason,
                )
            _elig = evaluate_calibration_eligibility(
                [a for a in _leaf.authorities if a is not None],
                PURPOSE_EXPLORATORY_ANALYSIS,
            )
            if not _elig.eligible:
                raise InvalidCalibrationAuthorityError(
                    f"Calculated channel '{channel.name}' cannot be evaluated: physical calibration is invalid.",
                    reason=_elig.reason,
                )
        a_index = _nearest_sample_index(channel.time, cursor_a_time)
        b_index = _nearest_sample_index(channel.time, cursor_b_time)
        # RMS Waveform Toggle R2: a channel in the mapping is read from its RMS series instead of its stored samples.
        values = rms_series_by_id[channel.id] if rms_series_by_id and channel.id in rms_series_by_id else channel.values
        a_value = _finite_or_none(values[a_index]) if a_index is not None else None
        b_value = _finite_or_none(values[b_index]) if b_index is not None else None

        unit = channel.unit
        per_unit_status: str | None = None
        per_unit_reference_compatibility: str | None = None
        per_unit_verification_state: str | None = None
        if unit_mode == UNIT_MODE_PER_UNIT:
            profile = (per_unit_profiles or {}).get(channel.id)
            names = (voltage_channel_names_by_id or {}).get(channel.id)
            resolution = _resolve_effective_per_unit_for_calculated_channel(
                channel, profile, names,
                workspace_id=workspace_id, calc_registry=calc_registry, group_registry=group_registry,
                voltage_config_registry=voltage_config_registry, current_config_registry=current_config_registry,
            source_registry=source_registry, per_unit_registry=per_unit_registry, side_authority=side_authority,
            )
            per_unit_reference_compatibility = resolution.reference_compatibility
            per_unit_verification_state = resolution.verification_state
            a_value, unit, per_unit_status = apply_per_unit_to_value(a_value, channel.unit, channel.engineering_type, resolution)
            b_value, unit, per_unit_status = apply_per_unit_to_value(b_value, channel.unit, channel.engineering_type, resolution)

        results.append(
            CalculatedCursorValues(
                calculated_channel_id=channel.id,
                name=channel.name,
                unit=unit,
                a_value=a_value,
                b_value=b_value,
                per_unit_status=per_unit_status,
                per_unit_reference_compatibility=per_unit_reference_compatibility,
                per_unit_verification_state=per_unit_verification_state,
            )
        )
    return results


@dataclass(slots=True)
class CalculatedPeakResult:
    calculated_channel_id: str
    mode: str
    available: bool
    sample_index: int | None
    elapsed_seconds: float | None
    value: float | None
    unit: str | None
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None


def resolve_calculated_peak_value(
    channel: CalculatedChannel,
    *,
    mode: str,
    start_time: float,
    end_time: float,
    unit_mode: str = UNIT_MODE_ENGINEERING,
    per_unit_profile: PerUnitBaseProfile | None = None,
    voltage_channel_names: list[str] | None = None,
    workspace_id: str | None = None,
    calc_registry: CalculatedChannelRegistry | None = None,
    group_registry: MeasurementGroupRegistry | None = None,
    voltage_config_registry: VoltageGroupConfigRegistry | None = None,
    current_config_registry: CurrentGroupConfigRegistry | None = None,
    source_registry: WorkspaceRegistry | None = None,
    per_unit_registry: PerUnitRegistry | None = None,
    side_authority: RecordedAuthority | None = None,
    rms_series: np.ndarray | None = None,
) -> CalculatedPeakResult:
    """+Peak/-Peak for one calculated channel (section 55) -- calls the
    SAME `_peak_in_range()` core (earliest-tie argmax/argmin, non-finite
    masking) `resolve_peak_value` uses for source channels."""
    # Stage 3B-2B-2 Invalid calibration guard (OD-6): block entirely,
    # unconditional on unit_mode.
    if source_registry is not None and workspace_id is not None and calc_registry is not None:
        _leaf = _collect_leaf_authorities(
            channel,
            workspace_id=workspace_id,
            source_registry=source_registry,
            calc_registry=calc_registry,
        )
        if _leaf.blocked_reason is not None:
            raise InvalidCalibrationAuthorityError(
                f"Calculated channel '{channel.name}' cannot be evaluated: {_leaf.blocked_reason}.",
                reason=_leaf.blocked_reason,
            )
        _elig = evaluate_calibration_eligibility(
            [a for a in _leaf.authorities if a is not None],
            PURPOSE_EXPLORATORY_ANALYSIS,
        )
        if not _elig.eligible:
            raise InvalidCalibrationAuthorityError(
                f"Calculated channel '{channel.name}' cannot be evaluated: physical calibration is invalid.",
                reason=_elig.reason,
            )
    available, sample_index, elapsed_seconds, value = _peak_in_range(
        channel.time, channel.values if rms_series is None else rms_series,       # RMS Waveform Toggle R2
        mode=mode, start_time=start_time, end_time=end_time,
    )
    unit = channel.unit if available else None
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None
    if available and unit_mode == UNIT_MODE_PER_UNIT:
        resolution = _resolve_effective_per_unit_for_calculated_channel(
            channel, per_unit_profile, voltage_channel_names,
            workspace_id=workspace_id, calc_registry=calc_registry, group_registry=group_registry,
            voltage_config_registry=voltage_config_registry, current_config_registry=current_config_registry,
            source_registry=source_registry, per_unit_registry=per_unit_registry, side_authority=side_authority,
        )
        per_unit_reference_compatibility = resolution.reference_compatibility
        per_unit_verification_state = resolution.verification_state
        value, unit, per_unit_status = apply_per_unit_to_value(value, channel.unit, channel.engineering_type, resolution)
    return CalculatedPeakResult(
        calculated_channel_id=channel.id,
        mode=mode,
        available=available,
        sample_index=sample_index,
        elapsed_seconds=elapsed_seconds,
        value=value,
        unit=unit,
        per_unit_status=per_unit_status,
        per_unit_reference_compatibility=per_unit_reference_compatibility,
        per_unit_verification_state=per_unit_verification_state,
    )


@dataclass(slots=True)
class CalculatedAnnotationAnchorResult:
    calculated_channel_id: str
    unit: str
    sample_index: int
    elapsed_seconds: float
    # Phase 5B: None when the resolved sample falls in an RMS channel's
    # own warm-up region (or any other future non-finite result) -- see
    # _finite_or_none()'s own docstring. The anchor itself (sample_index/
    # elapsed_seconds) is always valid; only the displayed engineering
    # VALUE can be unavailable.
    value: float | None
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None


def resolve_calculated_annotation_anchor(
    channel: CalculatedChannel,
    *,
    approximate_elapsed_seconds: float,
    unit_mode: str = UNIT_MODE_ENGINEERING,
    per_unit_profile: PerUnitBaseProfile | None = None,
    voltage_channel_names: list[str] | None = None,
    workspace_id: str | None = None,
    calc_registry: CalculatedChannelRegistry | None = None,
    group_registry: MeasurementGroupRegistry | None = None,
    voltage_config_registry: VoltageGroupConfigRegistry | None = None,
    current_config_registry: CurrentGroupConfigRegistry | None = None,
    source_registry: WorkspaceRegistry | None = None,
    per_unit_registry: PerUnitRegistry | None = None,
    side_authority: RecordedAuthority | None = None,
    rms_series: np.ndarray | None = None,
) -> CalculatedAnnotationAnchorResult | None:
    """Callout anchor resolution for one calculated channel (section 56) --
    reuses `_nearest_sample_index()` directly, the exact same nearest-
    sample/earlier-sample-on-tie rule Callout already uses for source
    channels. Returns `None` (never clamped) when
    `approximate_elapsed_seconds` falls outside this channel's own
    recorded bounds, matching `resolve_annotation_anchor`'s own contract.
    """
    # Stage 3B-2B-2 Invalid calibration guard (OD-6): block entirely,
    # unconditional on unit_mode.
    if source_registry is not None and workspace_id is not None and calc_registry is not None:
        _leaf = _collect_leaf_authorities(
            channel,
            workspace_id=workspace_id,
            source_registry=source_registry,
            calc_registry=calc_registry,
        )
        if _leaf.blocked_reason is not None:
            raise InvalidCalibrationAuthorityError(
                f"Calculated channel '{channel.name}' cannot be evaluated: {_leaf.blocked_reason}.",
                reason=_leaf.blocked_reason,
            )
        _elig = evaluate_calibration_eligibility(
            [a for a in _leaf.authorities if a is not None],
            PURPOSE_EXPLORATORY_ANALYSIS,
        )
        if not _elig.eligible:
            raise InvalidCalibrationAuthorityError(
                f"Calculated channel '{channel.name}' cannot be evaluated: physical calibration is invalid.",
                reason=_elig.reason,
            )
    index = _nearest_sample_index(channel.time, approximate_elapsed_seconds)
    if index is None:
        return None
    value = _finite_or_none((channel.values if rms_series is None else rms_series)[index])       # RMS Waveform Toggle R2
    unit = channel.unit
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None
    if unit_mode == UNIT_MODE_PER_UNIT:
        resolution = _resolve_effective_per_unit_for_calculated_channel(
            channel, per_unit_profile, voltage_channel_names,
            workspace_id=workspace_id, calc_registry=calc_registry, group_registry=group_registry,
            voltage_config_registry=voltage_config_registry, current_config_registry=current_config_registry,
            source_registry=source_registry, per_unit_registry=per_unit_registry, side_authority=side_authority,
        )
        per_unit_reference_compatibility = resolution.reference_compatibility
        per_unit_verification_state = resolution.verification_state
        value, unit, per_unit_status = apply_per_unit_to_value(value, channel.unit, channel.engineering_type, resolution)
    return CalculatedAnnotationAnchorResult(
        calculated_channel_id=channel.id,
        unit=unit,
        sample_index=index,
        elapsed_seconds=float(channel.time[index]),
        value=value,
        per_unit_status=per_unit_status,
        per_unit_reference_compatibility=per_unit_reference_compatibility,
        per_unit_verification_state=per_unit_verification_state,
    )
