"""Phase 5A Calculated Channels API (DEC-047).

Workspace-scoped, mirroring app.api.v1.sources's own conventions
(`_validate_workspace_id`/`_http_error`/`_STATUS_BY_ERROR_CODE`,
duplicated per-module rather than shared, matching that module's own
documented reason: avoiding a circular import between routers -- see
app.main's own trailing note). A calculated channel is not owned by any
one source, so its own display/measurement endpoints live under
`/calculated-channels`, workspace-scoped, rather than nested under
`/sources/{source_id}` -- see app.domain.calculated_channel's own module
docstring for why (a calculated channel may combine multiple sources'
worth of proven-aligned inputs, or have none directly, several layers
into a calculated-from-calculated chain).
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.schemas.calculated_channel import (
    CalculatedAnnotationAnchorOut,
    CalculatedAnnotationAnchorRequest,
    CalculatedChannelCreateRequest,
    CalculatedChannelOut,
    CalculatedCursorValuesOut,
    CalculatedCursorValuesRequest,
    CalculatedCursorValuesItemOut,
    CalculatedPeakBatchOut,
    CalculatedPeakBatchRequest,
    CalculatedPeakResultOut,
    CalculatedWaveformRangeOut,
    LineToLineContextReadinessOut,
    LineToLineCreateRequest,
    LineToLineCreateResponse,
    RmsEligibilityRequest,
    RmsEligibilityResponse,
)
from app.schemas.per_unit import PerUnitResolutionOut, CalculatedCurrentConfigUpdateRequest, CalculatedCurrentConfigOut
from app.domain.calculated_current_config import CalculatedCurrentConfiguration
from app.services.calculated_current_config_service import require_current_result, update_current_configuration
from dataclasses import asdict
from app.schemas.source import ErrorOut
from app.schemas.calculated_channel_preflight import CalculatedChannelPreflightRequest, CalculatedChannelPreflightResponse
from app.services.calculated_channel_preflight import run_preflight
from app.schemas.calculated_channel_preview import (
    CalculatedChannelPreviewRequest,
    CalculatedPreviewOut,
    LineToLinePreviewRequest,
)
from app.services.calculated_preview_service import PreviewWindow, preview_calculated_channel, preview_line_to_line_voltage
from app.schemas.calculated_channel_creation import (
    CalculatedChannelCreateReviewedRequest,
    CalculatedChannelsCreatedOut,
    LineToLineCreateReviewedRequest,
)
from app.services.calculated_creation_service import (
    create_reviewed_calculated_channel, create_reviewed_line_to_line_voltage,
    replay_or_create_reviewed, replay_or_create_reviewed_line_to_line,
)
from app.domain.line_to_line_voltage import OP_LINE_TO_LINE_VOLTAGE, pairs_for_output
from app.services.calculated_timing_service import get_calculated_result, calculated_timing_metadata
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import (
    _collect_leaf_authorities,
    calibration_provenance,
    check_rms_eligibility,
    create_calculated_channel,
    delete_calculated_channel,
    extract_calculated_cursor_values,
    extract_calculated_waveform_range,
    resolve_calculated_annotation_anchor,
    resolve_calculated_peak_value,
)
from app.domain.physical_calibration import (
    evaluate_calibration_eligibility,
    PURPOSE_ENGINEERING_CALCULATION,
)
from app.services.current_group_config_registry import CurrentGroupConfigRegistry
from app.services.engineering_context_registry import EngineeringContextRegistry
from app.services.errors import (
    CreationAttemptConflictError, DedicatedReadinessRequiredError, DuplicateCalculatedChannelNameError, ImportServiceError,
    InvalidCalibrationAuthorityError,
)
from app.services.calculated_channel_staleness import frequency_staleness
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.rms_series_service import KIND_CALCULATED, RmsDisplayRuntime
from app.api.v1.rms_display_scope import ValueRepresentation, calculated_ref, rms_scope
from app.services.line_to_line_voltage_service import (
    create_line_to_line_voltage_channels,
    list_line_to_line_readiness,
)
from app.services.measurement_group_registry import MeasurementGroupRegistry
from app.services.per_unit_provenance_service import build_calculated_channel_provenance
from app.services.recorded_side_authority import RecordedAuthority
from app.services.per_unit_registry import PerUnitRegistry
from app.services.per_unit_service import voltage_channel_names_for_source
from app.services.voltage_group_config_registry import VoltageGroupConfigRegistry
from app.services.waveform_service import DEFAULT_POINT_BUDGET
from app.services.workspace_registry import WorkspaceRegistry

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/calculated-channels", tags=["calculated-channels"])

_STATUS_BY_ERROR_CODE: dict[str, int] = {
    "invalid_workspace": status.HTTP_400_BAD_REQUEST,
    "source_not_found": status.HTTP_404_NOT_FOUND,
    "channel_not_found": status.HTTP_404_NOT_FOUND,
    "channel_not_analog": status.HTTP_400_BAD_REQUEST,
    "calculated_channel_not_found": status.HTTP_404_NOT_FOUND,
    "invalid_operation_arity": status.HTTP_400_BAD_REQUEST,
    "invalid_constant": status.HTTP_400_BAD_REQUEST,
    "incompatible_unit": status.HTTP_400_BAD_REQUEST,
    "incompatible_time_base": status.HTTP_400_BAD_REQUEST,
    "duplicate_calculated_channel_name": status.HTTP_400_BAD_REQUEST,
    "invalid_calculated_channel_name": status.HTTP_400_BAD_REQUEST,
    "calculated_channel_has_dependents": status.HTTP_400_BAD_REQUEST,
    "cyclic_dependency": status.HTTP_400_BAD_REQUEST,
    "invalid_calculated_operation": status.HTTP_400_BAD_REQUEST,
    "invalid_time_range": status.HTTP_400_BAD_REQUEST,
    "invalid_nominal_frequency": status.HTTP_400_BAD_REQUEST,
    # NF-3F (O-2): power inputs from recordings whose nominal frequencies disagree
    "nominal_frequency_mixed": status.HTTP_400_BAD_REQUEST,
    # NF-3E (Option B): a new calculation on a stale input conflicts with the current state of the recording's frequency.
    "stale_calculated_input": status.HTTP_409_CONFLICT,
    "rms_recording_too_short": status.HTTP_400_BAD_REQUEST,
    "rms_sampling_too_sparse": status.HTTP_400_BAD_REQUEST,
    "rms_override_required": status.HTTP_400_BAD_REQUEST,
    "rocof_override_required": status.HTTP_400_BAD_REQUEST,
    "rocof_insufficient_data": status.HTTP_400_BAD_REQUEST,
    "invalid_rocof_parameters": status.HTTP_400_BAD_REQUEST,
    "invalid_null_policy": status.HTTP_400_BAD_REQUEST,
    "null_policy_not_implemented": status.HTTP_400_BAD_REQUEST,
    "require_manual_value_null": status.HTTP_400_BAD_REQUEST,
    "invalid_estimation_method": status.HTTP_400_BAD_REQUEST,
    "estimation_method_not_implemented": status.HTTP_400_BAD_REQUEST,
    "invalid_max_gap_value": status.HTTP_400_BAD_REQUEST,
    "invalid_max_gap_unit": status.HTTP_400_BAD_REQUEST,
    "invalid_local_mean_radius": status.HTTP_400_BAD_REQUEST,
    "estimation_fields_not_applicable": status.HTTP_400_BAD_REQUEST,
    "engineering_context_not_found": status.HTTP_404_NOT_FOUND,
    "invalid_line_to_line_output": status.HTTP_400_BAD_REQUEST,
    "line_to_line_inputs_unavailable": status.HTTP_400_BAD_REQUEST,
    "invalid_power_input_type": status.HTTP_400_BAD_REQUEST,
    "invalid_power_input_unit": status.HTTP_400_BAD_REQUEST,
    "invalid_power_input_waveform_form": status.HTTP_400_BAD_REQUEST,
    # Phase E-2B/2C (DEC-208): three-phase power validation errors.
    "invalid_three_phase_phase_mismatch": status.HTTP_400_BAD_REQUEST,
    "line_to_line_voltage_rejected": status.HTTP_400_BAD_REQUEST,
    "unconfirmed_voltage_reference": status.HTTP_400_BAD_REQUEST,
    "unconfirmed_phase_pairing": status.HTTP_400_BAD_REQUEST,
    "duplicate_phase_assignment": status.HTTP_400_BAD_REQUEST,
    # Stage 3B-2B-2 (DEC-213): Invalid calibration authority — HTTP 422 for
    # both creation-time and evaluation-time (OD-7, approved). No existing
    # 409 usage in this codebase; 422 is consistent with the creation approval.
    "invalid_calibration_authority": status.HTTP_422_UNPROCESSABLE_ENTITY,
    # C3 preflight: Line-to-Line Voltage keeps its dedicated readiness contract.
    "dedicated_readiness_required": status.HTTP_400_BAD_REQUEST,
    # Slice 2E: Calculated Waveform Preview.
    "preview_not_ready": status.HTTP_400_BAD_REQUEST,
    "preview_configuration_changed": status.HTTP_409_CONFLICT,
    # Slice 2F: Create and Save from the redesigned editor.
    "creation_not_ready": status.HTTP_400_BAD_REQUEST,
    "creation_configuration_changed": status.HTTP_409_CONFLICT,
    "creation_attempt_conflict": status.HTTP_409_CONFLICT,
    "internal_error": status.HTTP_500_INTERNAL_SERVER_ERROR,
}


def get_workspace_registry(request: Request) -> WorkspaceRegistry:
    return request.app.state.workspace_registry


def get_calculated_channel_registry(request: Request) -> CalculatedChannelRegistry:
    return request.app.state.calculated_channel_registry


def get_per_unit_registry(request: Request) -> PerUnitRegistry:
    return request.app.state.per_unit_registry


def get_measurement_group_registry(request: Request) -> MeasurementGroupRegistry:
    return request.app.state.measurement_group_registry


def get_voltage_group_config_registry(request: Request) -> VoltageGroupConfigRegistry:
    return request.app.state.voltage_group_config_registry


def get_recorded_authority(request: Request) -> RecordedAuthority:
    """PU-MIG S3: Recording Details' side authority (the registries the shared side/ratio resolvers read)."""
    return RecordedAuthority.from_app_state(request.app.state)


def get_current_group_config_registry(request: Request) -> CurrentGroupConfigRegistry:
    return request.app.state.current_group_config_registry


def get_nominal_frequency_access(request: Request) -> NominalFrequencyAccess:
    return request.app.state.nominal_frequency_access


def get_rms_display_runtime(request: Request) -> RmsDisplayRuntime:
    return request.app.state.rms_display


def get_engineering_context_registry(request: Request) -> EngineeringContextRegistry:
    return request.app.state.engineering_context_registry


def _resolve_profile_for_calculated_channel(
    per_unit_registry: PerUnitRegistry, workspace_id: str, calculated_channel_id: str
):
    """Phase 5C (DEC-049; source-bound redesign): resolves one calculated
    channel's own currently inherited configuration (or `None`) -- the
    SOURCE whose configuration it inherited from (decision 6/7,
    unchanged), via the calc-only assignment record."""
    source_id = per_unit_registry.profile_for_calculated_channel(workspace_id, calculated_channel_id)
    return per_unit_registry.get(workspace_id, source_id) if source_id else None


def _voltage_channel_names_for_profile(source_registry: WorkspaceRegistry, workspace_id: str, profile) -> list[str]:
    """The Voltage-channel-naming evidence for whichever SOURCE a
    calculated channel's own inherited configuration actually belongs
    to -- only consulted for a CURRENT calculated channel under
    `current_base_mode == "derived"`. Note this is the CONFIGURATION's
    own `source_id`, not necessarily the calculated channel's own
    `reference_source_id` (they usually coincide, but decision 6's
    inheritance composes through calculated-from-calculated chains)."""
    if profile is None:
        return []
    return voltage_channel_names_for_source(source_registry, workspace_id, profile.source_id)


def _validate_workspace_id(workspace_id: str) -> str:
    if not workspace_id or not workspace_id.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=ErrorOut(code="invalid_workspace", message="workspace_id must not be blank.").model_dump(),
        )
    return workspace_id


def _http_error(exc: ImportServiceError) -> HTTPException:
    status_code = _STATUS_BY_ERROR_CODE.get(exc.code, status.HTTP_400_BAD_REQUEST)
    return HTTPException(status_code=status_code, detail=ErrorOut(code=exc.code, message=exc.message).model_dump())


def _validated_result(registry, sources, workspace_id, cid):
    try:
        return get_calculated_result(workspace_id, cid, source_registry=sources, calc_registry=registry)
    except ImportServiceError as exc:
        raise _http_error(exc) from exc


def _compute_provenance(channel, workspace_id, source_registry, calc_registry):
    """Stage 3B-2C-3 (DEC-213, OD-12): calibration_provenance_status/reason. The rule lives in the service layer (`calibration_provenance`), shared with the Table."""
    return calibration_provenance(channel, workspace_id, source_registry, calc_registry)


def _channel_out(channel, sources, registry, workspace_id=None, frequency_access=None):
    prov_status, prov_reason = _compute_provenance(channel, workspace_id, sources, registry)
    # NF-3E: derived on every request from the central authority; nothing is stored, so it cannot go out of date.
    staleness = (
        frequency_staleness(channel, workspace_id=workspace_id, calc_registry=registry, frequency_access=frequency_access)
        if frequency_access is not None and workspace_id is not None else None
    )
    return CalculatedChannelOut.from_domain(
        channel,
        calculated_timing_metadata(channel, source_registry=sources, calc_registry=registry),
        calibration_provenance_status=prov_status,
        calibration_provenance_reason=prov_reason,
        frequency_staleness=staleness,
    )


def _get_channel_or_404(
    registry: CalculatedChannelRegistry, workspace_id: str, calculated_channel_id: str, source_registry: WorkspaceRegistry
):
    channel = _validated_result(registry, source_registry, workspace_id, calculated_channel_id)
    if channel is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=ErrorOut(
                code="calculated_channel_not_found",
                message=f"No calculated channel '{calculated_channel_id}' in workspace '{workspace_id}'.",
            ).model_dump(),
        )
    return channel


@router.post("", status_code=status.HTTP_201_CREATED, response_model=CalculatedChannelOut)
def create_channel(
    workspace_id: str,
    body: CalculatedChannelCreateRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> CalculatedChannelOut:
    """Create + eagerly evaluate one calculated channel (section 46: eager
    evaluation at creation, never re-evaluated on later requests -- see
    app.domain.calculated_channel.CalculatedChannel's own docstring)."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        channel = create_calculated_channel(
            workspace_id=workspace_id,
            name=body.name,
            operation=body.operation,
            inputs=[ref.to_domain() for ref in body.inputs],
            parameters=body.parameters,
            source_registry=source_registry,
            calc_registry=calc_registry,
            override=body.override,
            per_unit_registry=per_unit_registry,
            null_policy=body.null_policy,
            estimation_method=body.estimation_method,
            max_gap_value=body.max_gap_value,
            max_gap_unit=body.max_gap_unit,
            local_mean_radius=body.local_mean_radius,
            voltage_reference_confirmed=body.voltage_reference_confirmed,
            phase_pairing_confirmed=body.phase_pairing_confirmed,
            frequency_access=frequency_access,
        )
    except ImportServiceError as exc:
        logger.info("Calculated channel creation rejected (%s) for workspace %s: %s", exc.code, workspace_id, exc.message)
        raise _http_error(exc) from exc
    return _channel_out(channel, source_registry, calc_registry, workspace_id=workspace_id, frequency_access=frequency_access)


@router.get("/line-to-line-voltage/readiness", response_model=list[LineToLineContextReadinessOut])
def get_line_to_line_readiness(
    workspace_id: str,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    context_registry: EngineeringContextRegistry = Depends(get_engineering_context_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> list[LineToLineContextReadinessOut]:
    """DEC-115: Line-to-Line Voltage readiness for EVERY Engineering
    Context in the workspace (incomplete/unsupported bays included, never
    hidden), per role and per output (AB/BC/CA/all_three). Read-only."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        results = list_line_to_line_readiness(
            workspace_id=workspace_id, context_registry=context_registry,
            source_registry=source_registry, calc_registry=calc_registry, frequency_access=frequency_access,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return [LineToLineContextReadinessOut.from_domain(r) for r in results]


@router.post("/line-to-line-voltage", status_code=status.HTTP_201_CREATED, response_model=LineToLineCreateResponse)
def create_line_to_line_channels(
    workspace_id: str,
    body: LineToLineCreateRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    context_registry: EngineeringContextRegistry = Depends(get_engineering_context_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> LineToLineCreateResponse:
    """DEC-115: create VAB/VBC/VCA (one) or all three from one Engineering
    Context -- atomic: an unavailable pair creates nothing."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        channels = create_line_to_line_voltage_channels(
            workspace_id=workspace_id,
            engineering_context_id=body.engineering_context_id,
            output=body.output,
            names=body.names,
            context_registry=context_registry,
            source_registry=source_registry,
            calc_registry=calc_registry,
            frequency_access=frequency_access,
            per_unit_registry=per_unit_registry,
            null_policy=body.null_policy,
            estimation_method=body.estimation_method,
            max_gap_value=body.max_gap_value,
            max_gap_unit=body.max_gap_unit,
            local_mean_radius=body.local_mean_radius,
        )
    except ImportServiceError as exc:
        logger.info("Line-to-line creation rejected (%s) for workspace %s: %s", exc.code, workspace_id, exc.message)
        raise _http_error(exc) from exc
    return LineToLineCreateResponse(
        creation_batch_id=channels[0].creation_batch_id if channels else None,
        channels=[_channel_out(c, source_registry, calc_registry, workspace_id=workspace_id, frequency_access=frequency_access)
                  for c in channels],
    )


@router.get("", response_model=list[CalculatedChannelOut])
def list_channels(
    workspace_id: str,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> list[CalculatedChannelOut]:
    workspace_id = _validate_workspace_id(workspace_id)
    channels = calc_registry.list_for_workspace(workspace_id)
    return [_channel_out(c, source_registry, calc_registry, workspace_id=workspace_id, frequency_access=frequency_access)
            for c in channels]


@router.delete("/{calculated_channel_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_channel(
    workspace_id: str,
    calculated_channel_id: str,
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> None:
    """Section 25/63: BLOCKED (never a silent cascade) if another
    calculated channel still depends on this one."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        delete_calculated_channel(
            workspace_id=workspace_id, calculated_channel_id=calculated_channel_id, calc_registry=calc_registry,
            per_unit_registry=per_unit_registry,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    rms_display.evict_owner(workspace_id, KIND_CALCULATED, calculated_channel_id)       # RMS Waveform Toggle R3


@router.get("/{calculated_channel_id}/waveform", response_model=CalculatedWaveformRangeOut)
def get_channel_waveform(
    workspace_id: str,
    calculated_channel_id: str,
    start_time: float | None = None,
    end_time: float | None = None,
    point_budget: int = DEFAULT_POINT_BUDGET,
    unit_mode: str = "engineering",
    value_representation: ValueRepresentation = "native",
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> CalculatedWaveformRangeOut:
    """Section 48/49: reuses the exact same full-resolution-threshold +
    peak-preserving-reduction pipeline GET .../sources/{id}/waveform
    already uses -- never a separate frontend waveform delivery
    mechanism. DEC-050 Slice 7: also attempts group-aware inheritance
    (see extract_calculated_waveform_range's own new params) before
    falling back to the DEC-049 profile resolved below."""
    workspace_id = _validate_workspace_id(workspace_id)
    channel = _get_channel_or_404(calc_registry, workspace_id, calculated_channel_id, source_registry)
    per_unit_profile = (
        _resolve_profile_for_calculated_channel(per_unit_registry, workspace_id, calculated_channel_id)
        if unit_mode == "per_unit"
        else None
    )
    ref = calculated_ref(calculated_channel_id)
    with rms_scope(value_representation, workspace_id=workspace_id, refs=lambda: [ref], runtime=rms_display, source_registry=source_registry,
                   calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        try:
            result = extract_calculated_waveform_range(
                channel, start_time=start_time, end_time=end_time, point_budget=point_budget,
                unit_mode=unit_mode, per_unit_profile=per_unit_profile,
                voltage_channel_names=_voltage_channel_names_for_profile(source_registry, workspace_id, per_unit_profile),
                workspace_id=workspace_id, calc_registry=calc_registry, group_registry=measurement_group_registry,
                voltage_config_registry=voltage_group_config_registry, current_config_registry=current_group_config_registry, side_authority=recorded_authority,
                source_registry=source_registry, per_unit_registry=per_unit_registry, rms_series=rms.series_for(ref),
            )
        except ImportServiceError as exc:
            raise _http_error(exc) from exc
        return rms.respond_single(CalculatedWaveformRangeOut.from_result(result), ref)


@router.get("/{calculated_channel_id}/per-unit-resolution", response_model=PerUnitResolutionOut)
def get_channel_per_unit_resolution(
    workspace_id: str,
    calculated_channel_id: str,
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
) -> PerUnitResolutionOut:
    """Per-Unit Settings hierarchy, Slice 3: this calculated channel's
    own Per-Unit provenance, built from the exact same resolution
    GET .../waveform?unit_mode=per_unit already uses -- including
    DEC-052's own Voltage multi-input restriction, via
    `resolve_calculated_group_aware_per_unit()` (never re-implemented
    here). Read-only channel metadata, fetched lazily on explicit
    engineer request only."""
    workspace_id = _validate_workspace_id(workspace_id)
    channel = _get_channel_or_404(calc_registry, workspace_id, calculated_channel_id, source_registry)
    per_unit_profile = _resolve_profile_for_calculated_channel(per_unit_registry, workspace_id, calculated_channel_id)
    provenance = build_calculated_channel_provenance(
        workspace_id=workspace_id,
        channel=channel,
        per_unit_profile=per_unit_profile,
        voltage_channel_names=_voltage_channel_names_for_profile(source_registry, workspace_id, per_unit_profile),
        calc_registry=calc_registry,
        group_registry=measurement_group_registry,
        voltage_config_registry=voltage_group_config_registry,
        current_config_registry=current_group_config_registry, side_authority=recorded_authority,
        source_registry=source_registry, per_unit_registry=per_unit_registry,
    )
    return PerUnitResolutionOut.from_provenance(provenance)


@router.get("/{calculated_channel_id}/per-unit-config", response_model=CalculatedCurrentConfigOut)
def get_current_result_config(
    workspace_id: str, calculated_channel_id: str,
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> CalculatedCurrentConfigOut:
    channel = _get_channel_or_404(calc_registry, _validate_workspace_id(workspace_id), calculated_channel_id, source_registry)
    try:
        require_current_result(channel)
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    config = per_unit_registry.current_configuration_for_calculated_channel(workspace_id, channel.id) or CalculatedCurrentConfiguration()
    return CalculatedCurrentConfigOut(calculated_channel_id=channel.id, **asdict(config))


@router.put("/{calculated_channel_id}/per-unit-config", response_model=CalculatedCurrentConfigOut)
def put_current_result_config(
    workspace_id: str, calculated_channel_id: str, body: CalculatedCurrentConfigUpdateRequest,
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
) -> CalculatedCurrentConfigOut:
    workspace_id = _validate_workspace_id(workspace_id)
    channel = _get_channel_or_404(calc_registry, workspace_id, calculated_channel_id, source_registry)
    try:
        config = update_current_configuration(
            workspace_id=workspace_id, channel=channel, **body.model_dump(),
            per_unit_registry=per_unit_registry, source_registry=source_registry, calc_registry=calc_registry,
            group_registry=measurement_group_registry, voltage_config_registry=voltage_group_config_registry,
            current_config_registry=current_group_config_registry, side_authority=recorded_authority)
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return CalculatedCurrentConfigOut(calculated_channel_id=channel.id, **asdict(config))


@router.post("/preflight", response_model=CalculatedChannelPreflightResponse)
def preflight_calculated_channel(
    workspace_id: str,
    body: CalculatedChannelPreflightRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> CalculatedChannelPreflightResponse:
    """C3 (D-1): the read-only contextual preflight for the generic calculated-channel operations.

    POST only because the configuration is the body. It never registers a channel, persists a draft, changes a registry or a
    source sample, or runs the calculation: it drives the SAME ordered checks `create_calculated_channel` runs
    (`CalculationValidation`) and reports typed findings. A `valid` verdict means valid under the checks listed as completed;
    `depth="samples"` additionally runs the checks that read the recorded samples. Create re-validates everything regardless.
    Line-to-Line Voltage keeps its own readiness endpoint and is refused here."""
    workspace_id = _validate_workspace_id(workspace_id)
    if body.operation == OP_LINE_TO_LINE_VOLTAGE:
        raise _http_error(DedicatedReadinessRequiredError(
            "Line-to-Line Voltage is checked with its own readiness (GET .../line-to-line-voltage/readiness)."))
    try:
        result = run_preflight(
            body.to_domain(), workspace_id=workspace_id, source_registry=source_registry,
            calc_registry=calc_registry, frequency_access=frequency_access,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return CalculatedChannelPreflightResponse.from_result(result)


@router.post("/preview", response_model=CalculatedPreviewOut)
def preview_channel(
    workspace_id: str,
    body: CalculatedChannelPreviewRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> CalculatedPreviewOut:
    """Slice 2E: evaluate one proposed calculation and return its waveform for the requested range, WITHOUT creating anything.

    It validates with the same authoritative checks Create runs and evaluates with the same function Create calls
    (`build_calculated_channel`); nothing is registered, named, seeded or stored, and no id exists for the result. The evaluation
    always covers the full native extent; the range is clipped and reduced afterwards. Line-to-Line Voltage has its own endpoint."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        result = preview_calculated_channel(
            body.to_domain(), workspace_id=workspace_id, source_registry=source_registry, calc_registry=calc_registry,
            frequency_access=frequency_access,
            window=PreviewWindow(body.start_time, body.end_time, body.point_budget),
            expected_configuration_digest=body.expected_configuration_digest, expected_evidence_digest=body.expected_evidence_digest)
    except ImportServiceError as exc:
        logger.info("Calculated preview refused (%s) for workspace %s: %s", exc.code, workspace_id, exc.message)
        raise _http_error(exc) from exc
    return CalculatedPreviewOut.from_result(result)


@router.post("/line-to-line-voltage/preview", response_model=CalculatedPreviewOut)
def preview_line_to_line_channels(
    workspace_id: str,
    body: LineToLinePreviewRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    context_registry: EngineeringContextRegistry = Depends(get_engineering_context_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> CalculatedPreviewOut:
    """Slice 2E: preview VAB/VBC/VCA (one) or all three from one Engineering Context, through the dedicated Create builder. Atomic: an
    unavailable pair refuses the whole request (All Three is never a subset). Nothing is registered."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        result = preview_line_to_line_voltage(
            workspace_id=workspace_id, engineering_context_id=body.engineering_context_id, output=body.output,
            applied_inputs={role: ref.to_domain() for role, ref in body.applied_inputs.items()},
            context_registry=context_registry, source_registry=source_registry, calc_registry=calc_registry,
            frequency_access=frequency_access, window=PreviewWindow(body.start_time, body.end_time, body.point_budget),
            draft=body.draft.model_dump() if body.draft is not None else None)
    except ImportServiceError as exc:
        logger.info("Line-to-line preview refused (%s) for workspace %s: %s", exc.code, workspace_id, exc.message)
        raise _http_error(exc) from exc
    return CalculatedPreviewOut.from_result(result)


def _generic_request_identity(body: CalculatedChannelCreateReviewedRequest) -> str:
    """H1: canonical identity of a reviewed generic Create request.

    Binds every material request attribute so a materially different request under the same `creation_attempt_id` is refused BEFORE
    replay; an identical retry — including its ordered inputs, every parameter, the null-policy / estimation configuration, every
    `{id, digest}` acknowledgement and the two reviewed digests — yields the same identity and replays.

    Canonicalisation rules (inherited from `configuration_digest`):
      * `operation` and the FULL ordered list of inputs. Input slot order is material for every operation, including commutative ones
        (`addition`, `subtraction`), so a reorder is a different request.
      * `parameters` as supplied; a `None` and a `{}` hash the same, but a key present with its default and a key omitted hash
        differently; a JSON number `2` and `2.0` hash differently.
      * The stripped name.
      * `expected_configuration_digest` and `expected_evidence_digest` taken verbatim as opaque strings.
      * `acknowledgements` as a sorted, deduplicated set of (id, digest) pairs; order of supply is immaterial.
    Exclusions: `draft` (identity echo), `depth` (always `samples` at creation): a retry may carry a later `request_generation` without
    becoming a conflict.
    """
    from app.services.calculated_channel_preflight import configuration_digest, _digest   # local imports keep the API module lean
    cfg = configuration_digest(body.to_domain())
    acks = sorted({(a.id, a.digest) for a in body.acknowledgements})
    return _digest({
        "kind": "reviewed_generic",
        "name": body.name.strip(),
        "configuration": cfg,
        "expected_configuration_digest": body.expected_configuration_digest,
        "expected_evidence_digest": body.expected_evidence_digest,
        "acknowledgements": [list(a) for a in acks],
    })


def _line_to_line_request_identity(body: LineToLineCreateReviewedRequest) -> str:
    """H1: canonical identity of a reviewed Line-to-Line Voltage Create request. Default names are NEVER resolved into the identity
    (DEC-118: a default name depends on the Context's phase convention, mutable state): only the names the client supplied for the
    requested pairs are bound. A `names=None` and a `names={}` hash the same."""
    from app.services.calculated_channel_preflight import _digest, _ref_key
    supplied = {k: v for k, v in sorted((body.names or {}).items()) if k in (body.output,) or body.output == "all_three"}
    inputs = {role: _ref_key(ref.to_domain()) for role, ref in sorted(body.applied_inputs.items())}
    return _digest({
        "kind": "reviewed_line_to_line",
        "operation": OP_LINE_TO_LINE_VOLTAGE,
        "engineering_context_id": body.engineering_context_id,
        "output": body.output,
        "applied_inputs": inputs,
        "names": supplied,
    })


@router.post("/create-reviewed", status_code=status.HTTP_201_CREATED, response_model=CalculatedChannelsCreatedOut)
def create_reviewed_channel(
    workspace_id: str,
    body: CalculatedChannelCreateReviewedRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> CalculatedChannelsCreatedOut:
    """Slice 2F: create the configuration the engineer reviewed. The same authoritative Create runs (`create_calculated_channel`), behind
    a gate that re-validates the configuration now, requires the reviewed digests to still be current and takes the acknowledgement flags
    only from acknowledged findings. Nothing is created on any refusal. Line-to-Line Voltage has its own endpoint."""
    workspace_id = _validate_workspace_id(workspace_id)
    attempt = body.creation_attempt_id
    identity = _generic_request_identity(body) if attempt else None
    try:
        channels, replayed = replay_or_create_reviewed(
            request=body.to_domain(), name=body.name, workspace_id=workspace_id, source_registry=source_registry,
            calc_registry=calc_registry, per_unit_registry=per_unit_registry, frequency_access=frequency_access,
            expected_configuration_digest=body.expected_configuration_digest, expected_evidence_digest=body.expected_evidence_digest,
            creation_attempt_id=attempt, creation_request_identity=identity)
    except ImportServiceError as exc:
        logger.info("Reviewed calculated channel creation refused (%s) for workspace %s: %s", exc.code, workspace_id, exc.message)
        raise _http_error(exc) from exc
    return CalculatedChannelsCreatedOut(
        operation=channels[0].operation, creation_batch_id=None, replayed=replayed,
        channels=[_channel_out(c, source_registry, calc_registry, workspace_id=workspace_id, frequency_access=frequency_access) for c in channels])


@router.post("/line-to-line-voltage/create-reviewed", status_code=status.HTTP_201_CREATED, response_model=CalculatedChannelsCreatedOut)
def create_reviewed_line_to_line_channels(
    workspace_id: str,
    body: LineToLineCreateReviewedRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    context_registry: EngineeringContextRegistry = Depends(get_engineering_context_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> CalculatedChannelsCreatedOut:
    """Slice 2F: create VAB/VBC/VCA (one) or all three for the references the engineer reviewed, through the dedicated Create (atomic:
    an unavailable pair creates nothing, so All Three is never a subset). Refused when current readiness resolves different inputs."""
    workspace_id = _validate_workspace_id(workspace_id)
    attempt = body.creation_attempt_id
    identity = _line_to_line_request_identity(body) if attempt else None
    try:
        channels, replayed = replay_or_create_reviewed_line_to_line(
            workspace_id=workspace_id, engineering_context_id=body.engineering_context_id, output=body.output, names=body.names,
            applied_inputs={role: ref.to_domain() for role, ref in body.applied_inputs.items()}, context_registry=context_registry,
            source_registry=source_registry, calc_registry=calc_registry, per_unit_registry=per_unit_registry,
            frequency_access=frequency_access, creation_attempt_id=attempt, creation_request_identity=identity)
    except ImportServiceError as exc:
        logger.info("Reviewed line-to-line creation refused (%s) for workspace %s: %s", exc.code, workspace_id, exc.message)
        raise _http_error(exc) from exc
    return CalculatedChannelsCreatedOut(
        operation=OP_LINE_TO_LINE_VOLTAGE, creation_batch_id=channels[0].creation_batch_id if channels else None, replayed=replayed,
        channels=[_channel_out(c, source_registry, calc_registry, workspace_id=workspace_id, frequency_access=frequency_access) for c in channels])


@router.post("/rms-eligibility", response_model=RmsEligibilityResponse)
def get_rms_eligibility(
    workspace_id: str,
    body: RmsEligibilityRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
) -> RmsEligibilityResponse:
    """A dedicated, stateless, side-effect-free pre-check (Phase 5B,
    DEC-048) -- the Signal Builder calls this on every input/nominal-
    frequency change, independent of Create's own error/success state
    (section 44/62). Mirrors the existing `/cursor-values`/`/peak-values`
    literal-segment-POST shape rather than a create-dry-run flag, so it
    never touches `create_calculated_channel()`'s own atomic all-checks-
    then-write guarantee.

    This is the SAME `check_rms_eligibility()` function
    `create_calculated_channel()` calls internally at actual creation time
    -- the backend never trusts a client-supplied eligibility result
    (section 43), it always re-derives one itself.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        eligibility = check_rms_eligibility(
            workspace_id=workspace_id,
            input_ref=body.input.to_domain(),
            nominal_frequency_hz=body.nominal_frequency_hz,
            source_registry=source_registry,
            calc_registry=calc_registry,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return RmsEligibilityResponse.from_result(eligibility)


@router.post("/cursor-values", response_model=CalculatedCursorValuesOut)
def get_cursor_values(
    workspace_id: str,
    body: CalculatedCursorValuesRequest,
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> CalculatedCursorValuesOut:
    """Section 54: A/B cursor values for a batch of calculated channels --
    unknown ids are silently skipped (mirrors extract_cursor_values's own
    established resilience philosophy for source channels: one stale id
    must never blank out the rest of the batch)."""
    workspace_id = _validate_workspace_id(workspace_id)
    channels = [
        c for c in (_validated_result(calc_registry, source_registry, workspace_id, cid) for cid in body.calculated_channel_ids) if c is not None
    ]
    per_unit_profiles = None
    voltage_channel_names_by_id = None
    if body.unit_mode == "per_unit":
        per_unit_profiles = {
            c.id: _resolve_profile_for_calculated_channel(per_unit_registry, workspace_id, c.id) for c in channels
        }
        voltage_channel_names_by_id = {
            c.id: _voltage_channel_names_for_profile(source_registry, workspace_id, per_unit_profiles[c.id])
            for c in channels
        }
    refs_by_id = {c.id: calculated_ref(c.id) for c in channels}
    with rms_scope(body.value_representation, workspace_id=workspace_id, refs=lambda: list(refs_by_id.values()), runtime=rms_display,
                   source_registry=source_registry, calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        try:
            results = extract_calculated_cursor_values(
                channels, cursor_a_time=body.cursor_a_time, cursor_b_time=body.cursor_b_time,
                unit_mode=body.unit_mode, per_unit_profiles=per_unit_profiles,
                voltage_channel_names_by_id=voltage_channel_names_by_id,
                workspace_id=workspace_id, calc_registry=calc_registry, group_registry=measurement_group_registry,
                voltage_config_registry=voltage_group_config_registry, current_config_registry=current_group_config_registry, side_authority=recorded_authority,
                source_registry=source_registry, per_unit_registry=per_unit_registry,
                rms_series_by_id=rms.series_map(lambda r: r.calculated_channel_id),
            )
        except ImportServiceError as exc:
            raise _http_error(exc) from exc
        return rms.respond_cursor_values(
            CalculatedCursorValuesOut(channels=[CalculatedCursorValuesItemOut.from_result(r) for r in results]),
            key_field="calculated_channel_id", ref_by_key=refs_by_id, a_time=body.cursor_a_time, b_time=body.cursor_b_time)


@router.post("/peak-values", response_model=CalculatedPeakBatchOut)
def get_peak_values(
    workspace_id: str,
    body: CalculatedPeakBatchRequest,
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> CalculatedPeakBatchOut:
    """Section 55: +Peak/-Peak for a batch of calculated channels, mirroring
    the source-channel .../peak-values batch contract (DEC-046) --
    an unknown id degrades that ONE item to `available=False` rather than
    failing the whole batch, same per-item resilience as the source path."""
    workspace_id = _validate_workspace_id(workspace_id)
    if body.start_time > body.end_time:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=ErrorOut(
                code="invalid_time_range",
                message=f"start_time ({body.start_time}) must not be greater than end_time ({body.end_time}).",
            ).model_dump(),
        )
    item_refs = [calculated_ref(item.calculated_channel_id) for item in body.requests]
    with rms_scope(body.value_representation, workspace_id=workspace_id, refs=lambda: item_refs, runtime=rms_display,
                   source_registry=source_registry, calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        results: list[CalculatedPeakResultOut] = []
        for item, item_ref in zip(body.requests, item_refs, strict=True):
            channel = _validated_result(calc_registry, source_registry, workspace_id, item.calculated_channel_id)
            if channel is None:
                results.append(
                    CalculatedPeakResultOut(
                        calculated_channel_id=item.calculated_channel_id, mode=item.mode, available=False,
                        sample_index=None, elapsed_seconds=None, value=None, unit=None,
                    )
                )
                continue
            per_unit_profile = (
                _resolve_profile_for_calculated_channel(per_unit_registry, workspace_id, item.calculated_channel_id)
                if body.unit_mode == "per_unit"
                else None
            )
            try:
                result = resolve_calculated_peak_value(
                    channel, mode=item.mode, start_time=body.start_time, end_time=body.end_time,
                    unit_mode=body.unit_mode, per_unit_profile=per_unit_profile,
                    voltage_channel_names=_voltage_channel_names_for_profile(source_registry, workspace_id, per_unit_profile),
                    workspace_id=workspace_id, calc_registry=calc_registry, group_registry=measurement_group_registry,
                    voltage_config_registry=voltage_group_config_registry, current_config_registry=current_group_config_registry, side_authority=recorded_authority,
                    source_registry=source_registry, per_unit_registry=per_unit_registry, rms_series=rms.series_for(item_ref),
                )
            except ImportServiceError as exc:
                raise _http_error(exc) from exc
            results.append(CalculatedPeakResultOut.from_result(result))
        return rms.respond_peaks(CalculatedPeakBatchOut(start_time=body.start_time, end_time=body.end_time, results=results), item_refs)


@router.post("/{calculated_channel_id}/annotation-anchor", response_model=CalculatedAnnotationAnchorOut)
def resolve_annotation_anchor(
    workspace_id: str,
    calculated_channel_id: str,
    body: CalculatedAnnotationAnchorRequest,
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> CalculatedAnnotationAnchorOut:
    """Section 56: Callout anchor resolution for a calculated channel --
    reuses the exact same nearest-sample rule
    POST .../sources/{id}/annotation-anchor already uses for source
    channels (DEC-045), just resolved against a calculated channel's own
    retained full-resolution arrays instead of an ActiveSource."""
    workspace_id = _validate_workspace_id(workspace_id)
    channel = _get_channel_or_404(calc_registry, workspace_id, calculated_channel_id, source_registry)
    per_unit_profile = (
        _resolve_profile_for_calculated_channel(per_unit_registry, workspace_id, calculated_channel_id)
        if body.unit_mode == "per_unit"
        else None
    )
    ref = calculated_ref(calculated_channel_id)
    with rms_scope(body.value_representation, workspace_id=workspace_id, refs=lambda: [ref], runtime=rms_display, source_registry=source_registry,
                   calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        try:
            result = resolve_calculated_annotation_anchor(
                channel, approximate_elapsed_seconds=body.approximate_elapsed_seconds,
                unit_mode=body.unit_mode, per_unit_profile=per_unit_profile,
                voltage_channel_names=_voltage_channel_names_for_profile(source_registry, workspace_id, per_unit_profile),
                workspace_id=workspace_id, calc_registry=calc_registry, group_registry=measurement_group_registry,
                voltage_config_registry=voltage_group_config_registry, current_config_registry=current_group_config_registry, side_authority=recorded_authority,
                source_registry=source_registry, per_unit_registry=per_unit_registry, rms_series=rms.series_for(ref),
            )
        except ImportServiceError as exc:
            raise _http_error(exc) from exc
        if result is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=ErrorOut(
                    code="invalid_time_range",
                    message=(
                        f"approximate_elapsed_seconds ({body.approximate_elapsed_seconds}) is outside "
                        "this calculated channel's own recorded time bounds."
                    ),
                ).model_dump(),
            )
        return rms.respond_single(CalculatedAnnotationAnchorOut.from_result(result), ref, unavailable=lambda b: b["value"] is None)
