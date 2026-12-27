"""Wire shapes for the Phase 5A Calculated Channels API (DEC-047).

JSON-first, same convention as app.schemas.waveform -- no binary format.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

import numpy as np
from pydantic import BaseModel, computed_field, model_serializer, model_validator

from app.services.calculated_channel_service import (
    CalculatedAnnotationAnchorResult,
    CalculatedCursorValues,
    CalculatedPeakResult,
    CalculatedWaveformRangeResult,
    RmsEligibility,
)
from app.domain.calculated_channel import CalculatedChannel, ChannelRef
from app.domain.channel_classification import UNDEFINED
from app.domain.engineering_units import DisplayAxis, resolve_display_axis, resolve_per_unit_display_axis
from app.schemas.phase_display import PhaseDisplayOut


def _sanitize_float_list(values) -> list[float | None]:
    """Phase 5B: NaN -> `null`, everything else unchanged. See
    app.services.calculated_channel_service._finite_or_none's own
    docstring for why this sanitization exists and why it is applied at
    this calculated-channel-only serialization boundary."""
    return [float(v) if np.isfinite(v) else None for v in values]


class ChannelRefIn(BaseModel):
    """Wire shape of app.domain.calculated_channel.ChannelRef -- section 57's
    one structured reference, never a parsed string prefix."""

    kind: Literal["source", "calculated"]
    source_id: str | None = None
    channel_name: str | None = None
    calculated_channel_id: str | None = None

    @model_validator(mode="after")
    def _check_shape(self) -> "ChannelRefIn":
        if self.kind == "source" and (not self.source_id or not self.channel_name):
            raise ValueError("A 'source' input requires both source_id and channel_name.")
        if self.kind == "calculated" and not self.calculated_channel_id:
            raise ValueError("A 'calculated' input requires calculated_channel_id.")
        return self

    def to_domain(self) -> ChannelRef:
        return ChannelRef(
            kind=self.kind,
            source_id=self.source_id,
            channel_name=self.channel_name,
            calculated_channel_id=self.calculated_channel_id,
        )


class ChannelRefOut(BaseModel):
    kind: str
    source_id: str | None = None
    channel_name: str | None = None
    calculated_channel_id: str | None = None

    @classmethod
    def from_domain(cls, ref: ChannelRef) -> "ChannelRefOut":
        return cls(
            kind=ref.kind, source_id=ref.source_id,
            channel_name=ref.channel_name, calculated_channel_id=ref.calculated_channel_id,
        )


class FrequencyStalenessCauseOut(BaseModel):
    """NF-3E: one stale root cause. `own` is True when it is the channel itself, False when the channel inherits it."""

    channel_id: str
    channel_name: str
    own: bool
    reason: str
    stored_hz: float
    effective_hz: float | None = None
    stored_origin: str | None = None
    stored_revision: int | None = None
    effective_origin: str | None = None
    effective_revision: int | None = None


class FrequencyStalenessOut(BaseModel):
    """NF-3E: whether the stored values still reflect the recording's nominal frequency. Derived on every request; values are never
    recomputed. `assessment` is `frequency_aware` when the channel's own frequency is compared with its recording's, else `inherited_only`."""

    state: str
    assessment: str
    causes: list[FrequencyStalenessCauseOut] = []


class CalculatedChannelCreateRequest(BaseModel):
    """Request body for POST .../calculated-channels.

    `parameters` is operation-specific -- `multiply_constant` reads
    `{"constant": <finite number>}`; `rms` (Phase 5B) reads
    `{"nominal_frequency_hz": <finite number>}`; `rocof` (DEC-190) reads
    the optional `{"method": "rolling_frequency_difference" |
    "rolling_linear_regression", "window_ms": 100 | 200 | 500 | 1000 |
    2000, "alignment": "centered"}` (default: rolling frequency
    difference, 500 ms, centered); every other operation ignores it. Section 74: no free-form formula text anywhere in this
    shape.

    `override` (Phase 5B, DEC-048) only matters for `rms` and `rocof`
    (DEC-190): the engineer's explicit "Calculate anyway" acknowledgement
    when RMS eligibility / ROCOF frequency-input eligibility is not
    `suitable`. A strongly-typed top-level field, deliberately not
    buried inside the loosely-typed `parameters` dict -- it is a
    cross-cutting safety flag the backend must independently validate,
    never a math parameter. Ignored (never trusted as an eligibility
    result itself) for every other operation.

    `null_policy` (DEC-084 Calc Slice 1) is this channel's own declared
    missing-data policy -- a strongly-typed top-level field (like
    `override` above), never buried inside `parameters`. Omitted by a
    pre-DEC-084 caller, it defaults to `"propagate_null"` (matches
    current NumPy NaN-propagation behavior exactly, so no existing
    API/frontend caller's output changes).

    `estimation_method`/`max_gap_value`/`max_gap_unit`/`local_mean_radius`
    (DEC-084 Calc Slice 2) only apply when `null_policy ==
    "estimate_missing_data"` -- a request that sets `null_policy` to
    anything else but supplies any of these four fields is rejected
    outright (`estimation_fields_not_applicable`, never silently
    ignored). `"pchip"` is accepted here as a recognized `estimation_
    method` wire value for forward compatibility only -- the backend
    rejects it outright at creation time (no SciPy dependency exists in
    this codebase), never silently downgrading to `"linear"`.
    `max_gap_unit` supports only `"samples"` in this slice.
    """

    name: str
    operation: Literal[
        "reverse_polarity", "absolute_value", "multiply_constant", "addition", "subtraction", "rms", "rocof",
        "active_power", "reactive_power", "apparent_power",
        "three_phase_active_power", "three_phase_reactive_power", "three_phase_apparent_power",
    ]
    inputs: list[ChannelRefIn]
    parameters: dict = {}
    override: bool = False
    null_policy: Literal[
        "propagate_null", "treat_null_as_zero", "estimate_missing_data", "require_manual_value"
    ] = "propagate_null"
    estimation_method: Literal["hold_last", "nearest", "linear", "local_mean", "pchip"] | None = None
    max_gap_value: int | None = None
    max_gap_unit: Literal["samples"] | None = None
    local_mean_radius: int | None = None
    # Phase E-2C (DEC-208): three-phase power confirmation flags.  Both
    # default False.  Passed unchanged to create_calculated_channel(); the
    # service independently re-validates them -- these are engineering
    # confirmations, never a bypass of service-layer checks.
    voltage_reference_confirmed: bool = False
    phase_pairing_confirmed: bool = False


class RmsEligibilityRequest(BaseModel):
    """Request body for POST .../calculated-channels/rms-eligibility --
    a stateless, side-effect-free pre-check the Signal Builder calls on
    every input/nominal-frequency change, independent of Create (section
    44)."""

    input: ChannelRefIn
    nominal_frequency_hz: float


class RmsEligibilityResponse(BaseModel):
    status: Literal["suitable", "likely_already_rms_or_magnitude", "uncertain"]
    reason: str
    override_required: bool

    @classmethod
    def from_result(cls, result: RmsEligibility) -> "RmsEligibilityResponse":
        return cls(status=result.status, reason=result.reason, override_required=result.override_required)


class CalculatedChannelOut(BaseModel):
    """One calculated channel's definition + metadata -- never its full
    sample arrays (mirrors SourceSummaryOut's own "metadata only" shape;
    waveform data is served separately, on demand, exactly like a real
    source channel)."""

    id: str
    workspace_id: str
    name: str
    unit: str
    operation: str
    inputs: list[ChannelRefOut]
    parameters: dict
    dependency_ids: list[str]
    reference_source_id: str
    sample_count: int
    created_at: datetime
    # Phase 5A-UAT4 (DEC-047 clarification): additive field -- the
    # inherited engineering classification (app.domain.
    # channel_classification.KNOWN_CATEGORIES), used by the Waveform
    # sidebar to subgroup Calculated Channels the same way Analog
    # Channels are subgrouped. Every pre-existing field/consumer is
    # unchanged.
    engineering_type: str
    # Phase 5B (DEC-048): additive field -- this channel's own
    # waveform-form classification (app.domain.channel_classification.
    # KNOWN_WAVEFORM_FORMS), computed once at creation by
    # derive_waveform_form(). An RMS channel is always "rms" here (owner
    # section 10: "the waveform form should be identifiable as RMS").
    # Every pre-existing field/consumer is unchanged.
    waveform_form: str
    # DEC-084 Calc Slice 1: additive field -- this channel's own declared
    # null-handling policy (app.domain.calculated_channel.
    # ALL_NULL_POLICIES). Round-trips through create/list so a caller can
    # always see which policy a channel was created with (DEC-084 point
    # 10 traceability). Every pre-existing field/consumer is unchanged.
    null_policy: str
    # DEC-084 Calc Slice 2: additive fields -- only meaningful (non-null)
    # when null_policy == "estimate_missing_data"; local_mean_radius is
    # additionally null whenever estimation_method != "local_mean" (see
    # CalculatedChannel's own docstring). Every pre-existing field/consumer
    # is unchanged.
    estimation_method: str | None = None
    max_gap_value: int | None = None
    max_gap_unit: str | None = None
    local_mean_radius: int | None = None
    # DEC-115: additive fields -- explicit engineering semantics declared
    # by the operation itself (null for every generic operation). See
    # CalculatedChannel's own docstring.
    voltage_representation: str | None = None
    phase_member: str | None = None
    creation_batch_id: str | None = None
    # 2G: present only for a channel created with a creation attempt identity. Omitted (not null) otherwise, so every historical response
    # and every frozen API baseline stays exactly as it was.
    creation_attempt_id: str | None = None
    timing_status: str = "valid"
    timing_error: str | None = None
    timing_source_ids: list[str] = []
    timing_fingerprint: str = ""
    # Stage 3B-2C-3 (DEC-213, OD-12): calibration provenance of leaf source
    # inputs, computed at API boundary from current source-registry state.
    # None when source_registry is unavailable (backward compat for tests).
    # Empty leaf set → blocked_structural (not all_verified per owner Refinement 1).
    calibration_provenance_status: str | None = None
    calibration_provenance_reason: str | None = None
    frequency_staleness: FrequencyStalenessOut | None = None

    def _display_axis(self) -> DisplayAxis:
        # A calculated channel carries a broad engineering_type and a
        # unit; it has no richer engineering_quantity of its own.
        return resolve_display_axis(self.engineering_type, UNDEFINED, self.unit)

    def _per_unit_display_axis(self) -> DisplayAxis:
        return resolve_per_unit_display_axis(self.engineering_type, UNDEFINED)

    # Event Reconstruction Grouped Measurement View (DEC-131): additive,
    # computed by app.domain.engineering_units.resolve_display_axis() from
    # this channel's own engineering_type/engineering_quantity/unit.
    # Channels with the same non-null `display_axis_key` may share one Y
    # axis; quantity/unit are the axis title parts. Every pre-existing
    # field is unchanged.
    @computed_field
    @property
    def display_axis_key(self) -> str | None:
        return self._display_axis().key

    @computed_field
    @property
    def display_axis_quantity(self) -> str:
        return self._display_axis().quantity

    @computed_field
    @property
    def display_axis_unit(self) -> str:
        return self._display_axis().unit

    # Event Reconstruction Per-Unit Display (DEC-138): additive -- the
    # display axis this channel's values take once converted to per unit
    # (app.domain.engineering_units.resolve_per_unit_display_axis()).
    # Meaningful only when the channel's per-unit resolution is
    # "configured"; whether it is converted is never decided here.
    @computed_field
    @property
    def per_unit_display_axis_key(self) -> str | None:
        return self._per_unit_display_axis().key

    @computed_field
    @property
    def per_unit_display_axis_quantity(self) -> str:
        return self._per_unit_display_axis().quantity

    @computed_field
    @property
    def per_unit_display_axis_unit(self) -> str:
        return self._per_unit_display_axis().unit

    @model_serializer(mode="wrap")
    def _omit_absent_creation_attempt(self, handler):
        data = handler(self)
        if isinstance(data, dict) and data.get("creation_attempt_id") is None:
            data.pop("creation_attempt_id", None)
        return data

    @classmethod
    def from_domain(
        cls,
        channel: CalculatedChannel,
        timing: dict | None = None,
        calibration_provenance_status: str | None = None,
        calibration_provenance_reason: str | None = None,
        frequency_staleness=None,
    ) -> "CalculatedChannelOut":
        return cls(
            **(timing or {}),
            id=channel.id,
            workspace_id=channel.workspace_id,
            name=channel.name,
            unit=channel.unit,
            operation=channel.operation,
            inputs=[ChannelRefOut.from_domain(ref) for ref in channel.inputs],
            parameters=channel.parameters,
            dependency_ids=channel.dependency_ids,
            reference_source_id=channel.reference_source_id,
            sample_count=int(channel.time.shape[0]),
            created_at=channel.created_at,
            engineering_type=channel.engineering_type,
            waveform_form=channel.waveform_form,
            null_policy=channel.null_policy,
            estimation_method=channel.estimation_method,
            max_gap_value=channel.max_gap_value,
            max_gap_unit=channel.max_gap_unit,
            local_mean_radius=channel.local_mean_radius,
            voltage_representation=channel.voltage_representation,
            phase_member=channel.phase_member,
            creation_batch_id=channel.creation_batch_id,
            creation_attempt_id=channel.creation_attempt_id,
            calibration_provenance_status=calibration_provenance_status,
            calibration_provenance_reason=calibration_provenance_reason,
            frequency_staleness=(
                None if frequency_staleness is None else FrequencyStalenessOut(
                    state=frequency_staleness.state, assessment=frequency_staleness.assessment,
                    causes=[FrequencyStalenessCauseOut(own=c.channel_id == channel.id, **{k: getattr(c, k) for k in c.__slots__})
                            for c in frequency_staleness.causes])),
        )


class CalculatedWaveformRangeOut(BaseModel):
    calculated_channel_id: str
    name: str
    unit: str
    start_time: float
    end_time: float
    original_sample_count: int
    returned_point_count: int
    representation: str
    # Phase 5B: `float | None` (was `list[float]`) -- an RMS channel's
    # leading warm-up region is routine, guaranteed NaN in the underlying
    # numpy array; `null` is what reaches JSON instead (see
    # _sanitize_float_list's own docstring). Widening only -- every
    # pre-existing operation never produces NaN, so this is a no-op for
    # them.
    time: list[float | None]
    values: list[float | None]
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None

    @classmethod
    def from_result(cls, result: CalculatedWaveformRangeResult) -> "CalculatedWaveformRangeOut":
        return cls(
            calculated_channel_id=result.calculated_channel_id,
            name=result.name,
            unit=result.unit,
            start_time=result.start_time,
            end_time=result.end_time,
            original_sample_count=result.original_sample_count,
            returned_point_count=len(result.time),
            representation=result.representation,
            time=_sanitize_float_list(result.time),
            values=_sanitize_float_list(result.values),
            per_unit_status=result.per_unit_status,
            per_unit_reference_compatibility=result.per_unit_reference_compatibility,
            per_unit_verification_state=result.per_unit_verification_state,
        )


class CalculatedCursorValuesRequest(BaseModel):
    calculated_channel_ids: list[str]
    cursor_a_time: float | None = None
    cursor_b_time: float | None = None
    # Phase 5C (DEC-049): "engineering" (default) or "per_unit".
    unit_mode: str = "engineering"
    # RMS Waveform Toggle R2 (D5): "native" (default; unchanged behaviour) or "rms". Additive: an existing client is unaffected.
    value_representation: Literal["native", "rms"] = "native"


class CalculatedCursorValuesItemOut(BaseModel):
    calculated_channel_id: str
    name: str
    unit: str
    a_value: float | None
    b_value: float | None
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None

    @classmethod
    def from_result(cls, result: CalculatedCursorValues) -> "CalculatedCursorValuesItemOut":
        return cls(
            calculated_channel_id=result.calculated_channel_id, name=result.name,
            unit=result.unit, a_value=result.a_value, b_value=result.b_value,
            per_unit_status=result.per_unit_status,
            per_unit_reference_compatibility=result.per_unit_reference_compatibility,
            per_unit_verification_state=result.per_unit_verification_state,
        )


class CalculatedCursorValuesOut(BaseModel):
    channels: list[CalculatedCursorValuesItemOut]


class CalculatedPeakRequestItem(BaseModel):
    calculated_channel_id: str
    mode: Literal["max", "min"]


class CalculatedPeakBatchRequest(BaseModel):
    requests: list[CalculatedPeakRequestItem]
    start_time: float
    end_time: float
    # Phase 5C (DEC-049): "engineering" (default) or "per_unit".
    unit_mode: str = "engineering"
    # RMS Waveform Toggle R2 (D5): "native" (default; unchanged behaviour) or "rms". Additive: an existing client is unaffected.
    value_representation: Literal["native", "rms"] = "native"


class CalculatedPeakResultOut(BaseModel):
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

    @classmethod
    def from_result(cls, result: CalculatedPeakResult) -> "CalculatedPeakResultOut":
        return cls(
            calculated_channel_id=result.calculated_channel_id, mode=result.mode,
            available=result.available, sample_index=result.sample_index,
            elapsed_seconds=result.elapsed_seconds, value=result.value, unit=result.unit,
            per_unit_status=result.per_unit_status,
            per_unit_reference_compatibility=result.per_unit_reference_compatibility,
            per_unit_verification_state=result.per_unit_verification_state,
        )


class CalculatedPeakBatchOut(BaseModel):
    start_time: float
    end_time: float
    results: list[CalculatedPeakResultOut]


class CalculatedAnnotationAnchorRequest(BaseModel):
    approximate_elapsed_seconds: float
    # Phase 5C (DEC-049): "engineering" (default) or "per_unit".
    unit_mode: str = "engineering"
    # RMS Waveform Toggle R2 (D5): "native" (default; unchanged behaviour) or "rms". Additive: an existing client is unaffected.
    value_representation: Literal["native", "rms"] = "native"


class CalculatedAnnotationAnchorOut(BaseModel):
    calculated_channel_id: str
    unit: str
    sample_index: int
    elapsed_seconds: float
    # Phase 5B: `float | None` (was `float`) -- see
    # CalculatedAnnotationAnchorResult's own docstring; the anchor itself
    # is always valid, only the displayed value can be unavailable
    # (an RMS channel's warm-up region).
    value: float | None
    per_unit_status: str | None = None
    per_unit_reference_compatibility: str | None = None
    per_unit_verification_state: str | None = None

    @classmethod
    def from_result(cls, result: CalculatedAnnotationAnchorResult) -> "CalculatedAnnotationAnchorOut":
        return cls(
            calculated_channel_id=result.calculated_channel_id, unit=result.unit,
            sample_index=result.sample_index, elapsed_seconds=result.elapsed_seconds, value=result.value,
            per_unit_status=result.per_unit_status,
            per_unit_reference_compatibility=result.per_unit_reference_compatibility,
            per_unit_verification_state=result.per_unit_verification_state,
        )


# ---- DEC-115: Line-to-Line Voltage ----


class LineToLineCreateRequest(BaseModel):
    """`POST .../calculated-channels/line-to-line-voltage`. Input is ONE
    Engineering Context -- never individual phase channels. `names` is
    optional per pair (`{"AB": "..."}`); omitted pairs get the bay-aware
    default in the bay's phase display convention (e.g. "MCRS VAB", or
    "KPDN1 VRY" for an R/Y/B bay -- DEC-118). Null-handling fields mean exactly what they
    mean on the generic create request."""

    engineering_context_id: str
    output: Literal["AB", "BC", "CA", "all_three"]
    names: dict[str, str] | None = None
    null_policy: Literal[
        "propagate_null", "treat_null_as_zero", "estimate_missing_data", "require_manual_value"
    ] = "propagate_null"
    estimation_method: Literal["hold_last", "nearest", "linear", "local_mean", "pchip"] | None = None
    max_gap_value: int | None = None
    max_gap_unit: Literal["samples"] | None = None
    local_mean_radius: int | None = None


class LineToLineCreateResponse(BaseModel):
    creation_batch_id: str | None
    channels: list[CalculatedChannelOut]


class LineToLineRoleReadinessOut(BaseModel):
    role_key: str
    status: str
    message: str | None
    channel_label: str | None
    unit: str | None
    channel_ref: ChannelRefOut | None = None


class LineToLineOutputReadinessOut(BaseModel):
    output: str
    available: bool
    reason: str | None


class LineToLineContextReadinessOut(BaseModel):
    engineering_context_id: str
    display_name: str
    status: Literal["ready", "incomplete", "unsupported_representation", "ambiguous"]
    summary: str
    source_path: str | None
    roles: dict[str, LineToLineRoleReadinessOut]
    outputs: dict[str, LineToLineOutputReadinessOut]
    phase_display: PhaseDisplayOut

    @classmethod
    def from_domain(cls, readiness) -> "LineToLineContextReadinessOut":
        return cls(
            engineering_context_id=readiness.engineering_context_id,
            display_name=readiness.display_name,
            status=readiness.status,
            summary=readiness.summary,
            source_path=readiness.source_path,
            roles={
                key: LineToLineRoleReadinessOut(
                    role_key=role.role_key, status=role.status, message=role.message,
                    channel_label=role.channel_label, unit=role.unit,
                    channel_ref=ChannelRefOut.from_domain(role.channel_ref) if role.channel_ref is not None else None,
                )
                for key, role in readiness.roles.items()
            },
            outputs={
                key: LineToLineOutputReadinessOut(output=o.output, available=o.available, reason=o.reason)
                for key, o in readiness.outputs.items()
            },
            phase_display=PhaseDisplayOut.from_domain(readiness.phase_display),
        )
