"""Phase 1/2A COMTRADE source/channel/waveform API (BEN upload: DEC-120).

Domain-oriented, versioned, and deliberately small -- see
docs/project-memory/MIGRATION_PLAN.md Sec 7 (API contract) and Sec 8
(response-size discipline). The source/channel endpoints (upload, list,
get, delete, channels) never return waveform arrays, exactly as Phase 1
established. The Phase 2A addition, GET .../waveform, is the one
deliberate exception -- and even there, the response is always bounded
(full-resolution only when the requested range's raw sample count is
already <= the full-resolution display threshold; a peak-preserving
display representation otherwise) -- see app.services.waveform_service.

Upload interaction note (docs/project-memory/MIGRATION_PLAN.md Sec 16,
this phase's UAT candidate list): this endpoint takes two explicit named
parts (cfg_file, dat_file) -- Option B from that discussion, the simplest
bounded UI to prove the upload path. Whether the frontend instead
auto-pairs a single multi-file selection by filename stem (Option A)
remains open for hands-on UAT and does not require an API change either
way; both are one multipart POST to this same endpoint.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from app.domain.time_reference import TimeReferenceInterpretation

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.exceptions import RequestValidationError

from app.config import Settings
from app.domain.channel_classification import VOLTAGE
from app.domain.source import ActiveSource
from app.schemas.annotation_anchor import AnnotationAnchorOut, AnnotationAnchorRequest
from app.schemas.cursor_values import CursorValuesOut, CursorValuesRequest
from app.schemas.digital_waveform import DigitalWaveformBatchOut, DigitalWaveformOut
from app.schemas.peak_value import PeakValueBatchOut, PeakValueBatchRequest, PeakValueResultOut
from app.schemas.per_unit import PerUnitResolutionOut
from app.schemas.source import ErrorOut, SourceChannelsOut, SourceSummaryOut, TimeReferenceUpdateRequest
from app.schemas.table import SourceTableOut
from app.schemas.table_data import TableWindowOut, TableWindowRequest
from app.schemas.table_time import TableNearestOut, TableNearestRequest, TableRangeOut, TableRangeRequest, to_spec
from app.schemas.waveform import WaveformRangeOut
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.calculated_channel_service import remove_calculated_channels_for_source
from app.services.current_group_config_registry import CurrentGroupConfigRegistry
from app.services.engineering_context_registry import EngineeringContextRegistry
from app.services.engineering_context_service import prune_engineering_contexts_for_source
from app.services.measurement_side_registry import MeasurementSideRegistry
from app.services.nominal_frequency_registry import NominalFrequencyRegistry
from app.services.rms_series_service import KIND_CALCULATED, KIND_SOURCE, RmsDisplayRuntime
from app.services.table_sync_cache import TableSyncRuntime
from app.services.table_export_service import TableExportRuntime
from app.api.v1.rms_display_scope import ValueRepresentation, rms_scope, source_ref
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.measurement_side_service import prune_orphan_group_overrides
from app.services.errors import (
    AmbiguousSourceUploadError,
    ChannelNotAnalogError,
    ChannelNotFoundError,
    ImportServiceError,
    InvalidNominalFrequencyError,
    InvalidTimeRangeError,
)
from app.services.import_service import import_ben_source, import_comtrade_source
from app.services.measurement_group_registry import MeasurementGroupRegistry
from app.services.measurement_group_service import remove_measurement_groups_for_source
from app.services.per_unit_provenance_service import build_source_channel_provenance
from app.services.per_unit_registry import PerUnitRegistry
from app.services.recorded_side_authority import RecordedAuthority
from app.services.per_unit_service import delete_source_per_unit_config
from app.services.synchronization_registry import SynchronizationRegistry
from app.services.synchronization_service import remove_source_alignment, rebase_time_reference_state
from app.services.table_calculated import CalculatedReadContext
from app.services.table_data_service import TableSignalRequest, fetch_table_window
from app.services.table_time_service import resolve_table_nearest, resolve_table_range
from app.services.table_service import TABLE_DEFAULT_LIMIT, TABLE_MAX_LIMIT, fetch_table_rows
from app.services.voltage_group_config_registry import VoltageGroupConfigRegistry
from app.services.waveform_service import (
    DEFAULT_POINT_BUDGET,
    FULL_RESOLUTION_DISPLAY_THRESHOLD,
    extract_cursor_values,
    extract_digital_waveform,
    extract_waveform_range,
    resolve_annotation_anchor,
    resolve_peak_value,
)
from app.services.workspace_preparation_service import prepare_workspace_source
from app.services.workspace_registry import WorkspaceRegistry
from app.services.workspace_session import page_session_id

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/sources", tags=["sources"])

_STATUS_BY_ERROR_CODE: dict[str, int] = {
    "unsupported_file_type": status.HTTP_400_BAD_REQUEST,
    "invalid_file": status.HTTP_400_BAD_REQUEST,
    "parse_error": status.HTTP_400_BAD_REQUEST,
    "missing_companion_file": status.HTTP_400_BAD_REQUEST,
    "unsupported_comtrade_variant": status.HTTP_400_BAD_REQUEST,
    "unsupported_ben_variant": status.HTTP_400_BAD_REQUEST,
    "ambiguous_source_upload": status.HTTP_400_BAD_REQUEST,
    "invalid_nominal_frequency": status.HTTP_400_BAD_REQUEST,
    "upload_too_large": status.HTTP_413_CONTENT_TOO_LARGE,
    "invalid_workspace": status.HTTP_400_BAD_REQUEST,
    "source_not_found": status.HTTP_404_NOT_FOUND,
    "channel_not_found": status.HTTP_404_NOT_FOUND,
    "channel_not_analog": status.HTTP_400_BAD_REQUEST,
    "channel_not_digital": status.HTTP_400_BAD_REQUEST,
    "invalid_time_range": status.HTTP_400_BAD_REQUEST,
    # Table Page Redesign S3 (additive codes; no existing code's status changed).
    "invalid_table_window": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "duplicate_table_channel": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "unsupported_table_signal": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "unsupported_time_axis": status.HTTP_422_UNPROCESSABLE_CONTENT,
    # Table Page Redesign S4 (additive codes; no existing code's status changed).
    "invalid_table_time_range": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_time_basis_mismatch": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_time_reference_changed": status.HTTP_409_CONFLICT,
    "table_time_axis_not_ordered": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_time_ambiguous": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_time_outside_coverage": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "internal_error": status.HTTP_500_INTERNAL_SERVER_ERROR,
}


def get_settings_dep(request: Request) -> Settings:
    return request.app.state.settings


def get_calculated_channel_registry(request: Request) -> CalculatedChannelRegistry:
    return request.app.state.calculated_channel_registry


def get_workspace_registry(request: Request) -> WorkspaceRegistry:
    return request.app.state.workspace_registry


def get_per_unit_registry(request: Request) -> PerUnitRegistry:
    return request.app.state.per_unit_registry


def get_measurement_group_registry(request: Request) -> MeasurementGroupRegistry:
    return request.app.state.measurement_group_registry


def get_measurement_side_registry(request: Request) -> MeasurementSideRegistry:
    return request.app.state.measurement_side_registry


def get_nominal_frequency_registry(request: Request) -> NominalFrequencyRegistry:
    return request.app.state.nominal_frequency_registry


def get_rms_display_runtime(request: Request) -> RmsDisplayRuntime:
    return request.app.state.rms_display


def get_nominal_frequency_access(request: Request) -> NominalFrequencyAccess:
    return request.app.state.nominal_frequency_access


def get_table_sync_runtime(request: Request) -> TableSyncRuntime:
    return request.app.state.table_sync


def get_table_export_runtime(request: Request) -> TableExportRuntime:
    return request.app.state.table_export


#: The three dependencies the RMS Waveform Toggle R2 scope needs (D5: `value_representation=native|rms`, default native).
_RMS_PARAM_DESCRIPTION = (
    "RMS Waveform Toggle (D5): \"native\" (default; the response is exactly what it always was) or \"rms\" (the channel's one-cycle trailing "
    "true RMS, computed on the full-resolution record before display reduction and before any per-unit conversion; a channel the RMS display "
    "may not convert is returned as recorded with `display_representation.applied = native` and the reason)."
)


def get_engineering_context_registry(request: Request) -> EngineeringContextRegistry:
    return request.app.state.engineering_context_registry


def get_voltage_group_config_registry(request: Request) -> VoltageGroupConfigRegistry:
    return request.app.state.voltage_group_config_registry


def get_current_group_config_registry(request: Request) -> CurrentGroupConfigRegistry:
    return request.app.state.current_group_config_registry


def get_recorded_authority(request: Request) -> RecordedAuthority:
    """PU-MIG S2: Recording Details' side authority (the registries the shared side/ratio resolvers read)."""
    return RecordedAuthority.from_app_state(request.app.state)


def get_synchronization_registry(request: Request) -> SynchronizationRegistry:
    return request.app.state.synchronization_registry


def _voltage_channel_names_for_active(active: ActiveSource) -> list[str]:
    """This source's own full list of Voltage-classified channel names --
    the input to automatic Voltage Reference detection (only consulted
    for a CURRENT channel under `current_base_mode == "derived"`, see
    app.domain.per_unit.resolve_per_unit's own docstring)."""
    return [ch.name for ch in active.metadata.analog_channels if ch.engineering_type == VOLTAGE]


def _validate_workspace_id(workspace_id: str) -> str:
    # Never used as a filesystem path (Phase 1 never persists anything to
    # disk keyed by workspace_id -- see app.services.import_service), so
    # this is a shape check, not a path-traversal guard.
    if not workspace_id or not workspace_id.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=ErrorOut(code="invalid_workspace", message="workspace_id must not be blank.").model_dump(),
        )
    return workspace_id


def _http_error(exc: ImportServiceError) -> HTTPException:
    status_code = _STATUS_BY_ERROR_CODE.get(exc.code, status.HTTP_400_BAD_REQUEST)
    return HTTPException(status_code=status_code, detail=ErrorOut(code=exc.code, message=exc.message).model_dump())


def _missing_upload_parts(cfg_file: UploadFile | None, dat_file: UploadFile | None) -> RequestValidationError:
    """The same 422 FastAPI raised when cfg_file/dat_file were required
    parts -- a COMTRADE request missing one keeps its existing contract."""
    missing = [name for name, part in (("cfg_file", cfg_file), ("dat_file", dat_file)) if part is None]
    return RequestValidationError(
        [{"type": "missing", "loc": ("body", name), "msg": "Field required", "input": None} for name in missing]
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=SourceSummaryOut)
async def upload_comtrade_source(
    workspace_id: str,
    cfg_file: UploadFile | None = File(None, description="COMTRADE .cfg configuration file (with dat_file)"),
    dat_file: UploadFile | None = File(None, description="COMTRADE .dat data file (with cfg_file)"),
    ben_file: UploadFile | None = File(None, description="BEN record (.ben), instead of cfg_file/dat_file"),
    nominal_frequency_hz: float | None = Form(
        None,
        description="BEN only: system nominal frequency (Hz). BEN does not declare it; "
        "omitted means Powerwave's default (50 Hz), recorded as assumed.",
    ),
    settings: Settings = Depends(get_settings_dep),
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    engineering_context_registry: EngineeringContextRegistry = Depends(get_engineering_context_registry),
    calculated_channel_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
) -> SourceSummaryOut:
    """Import one recording: a COMTRADE ``cfg_file`` + ``dat_file`` pair,
    or a single ``ben_file`` (DEC-120) -- never both. Both formats share
    the import lifecycle, provider registry and post-upload preparation."""
    workspace_id = _validate_workspace_id(workspace_id)

    if ben_file is not None and (cfg_file is not None or dat_file is not None):
        raise _http_error(
            AmbiguousSourceUploadError("Upload either a COMTRADE .cfg/.dat pair or one BEN file, not both.")
        )
    if ben_file is None and (cfg_file is None or dat_file is None):
        raise _missing_upload_parts(cfg_file, dat_file)
    if ben_file is None and nominal_frequency_hz is not None:
        raise _http_error(
            InvalidNominalFrequencyError(
                "nominal_frequency_hz applies to BEN uploads only; COMTRADE declares its own."
            )
        )
    source_format = "BEN" if ben_file is not None else "COMTRADE"

    try:
        if ben_file is not None:
            source = await import_ben_source(
                workspace_id=workspace_id,
                ben_upload=ben_file,
                max_total_bytes=settings.max_event_upload_size_bytes,
                registry=registry,
                nominal_frequency_hz=nominal_frequency_hz,
                ben5k_experimental_enabled=settings.ben5k_experimental_enabled,
            )
        else:
            source = await import_comtrade_source(
                workspace_id=workspace_id,
                cfg_upload=cfg_file,
                dat_upload=dat_file,
                max_total_bytes=settings.max_event_upload_size_bytes,
                registry=registry,
            )
    except ImportServiceError as exc:
        # exc.message is user-safe by construction (app.services.errors);
        # the original exception, with full detail, is logged here for
        # engineering/debugging -- never returned to the client. See
        # docs/project-memory/MIGRATION_PLAN.md Sec 9 and Sec 31.
        logger.info("%s import rejected (%s): %s", source_format, exc.code, exc.message)
        raise _http_error(exc) from exc
    except Exception:
        logger.exception("Unexpected error importing %s source for workspace %s", source_format, workspace_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=ErrorOut(code="internal_error", message="Import failed unexpectedly.").model_dump(),
        )

    # Shared post-upload preparation (DEC-104): Measurement Group and
    # Engineering Context discovery for this source, run the moment it
    # exists -- never gated behind a visit to Manage Measurement Groups
    # or Analysis. Upload has ALREADY succeeded above; a discovery
    # failure/uncertainty here is never allowed to turn into an upload
    # failure (see app.services.workspace_preparation_service's own
    # docstring).
    prepare_workspace_source(
        workspace_id=workspace_id, source_id=source.source_id,
        source_registry=registry, group_registry=measurement_group_registry,
        context_registry=engineering_context_registry, calculated_channel_registry=calculated_channel_registry,
        voltage_config_registry=voltage_group_config_registry,
    )

    return SourceSummaryOut.from_domain(source)


@router.get("", response_model=list[SourceSummaryOut])
def list_sources(
    workspace_id: str,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> list[SourceSummaryOut]:
    workspace_id = _validate_workspace_id(workspace_id)
    sources = registry.list_for_workspace(workspace_id)
    return [SourceSummaryOut.from_domain(s.metadata) for s in sources]


def _get_or_404(registry: WorkspaceRegistry, workspace_id: str, source_id: str) -> ActiveSource:
    active = registry.get(workspace_id, source_id)
    if active is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=ErrorOut(
                code="source_not_found",
                message=f"No source '{source_id}' in workspace '{workspace_id}'.",
            ).model_dump(),
        )
    return active


@router.get("/{source_id}", response_model=SourceSummaryOut)
def get_source(
    workspace_id: str,
    source_id: str,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> SourceSummaryOut:
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    return SourceSummaryOut.from_domain(active.metadata)


@router.get("/{source_id}/channels", response_model=SourceChannelsOut)
def get_source_channels(
    workspace_id: str,
    source_id: str,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> SourceChannelsOut:
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    return SourceChannelsOut.from_domain(active.metadata)


@router.get("/{source_id}/per-unit-resolution", response_model=PerUnitResolutionOut)
def get_source_channel_per_unit_resolution(
    workspace_id: str,
    source_id: str,
    channel_name: str = Query(..., description="Analog channel name, as returned by GET .../channels."),
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
) -> PerUnitResolutionOut:
    """Per-Unit Settings hierarchy, Slice 3: this channel's own Per-Unit
    provenance -- which configuration (Measurement Group or Source
    Default) is authoritative for it, and the actual effective base
    used, built from the exact same resolution
    GET .../waveform?unit_mode=per_unit already uses (see
    app.services.per_unit_provenance_service's own "one source of
    truth" guarantee). Read-only metadata and numerical bounds -- fetched
    lazily on explicit engineer request only, never
    attached to any waveform/cursor/peak response."""
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    channel = next((ch for ch in active.metadata.analog_channels if ch.name == channel_name), None)
    if channel is None:
        if any(ch.name == channel_name for ch in active.metadata.digital_channels):
            raise _http_error(
                ChannelNotAnalogError(
                    f"Channel '{channel_name}' is a digital channel; Per-Unit provenance is only "
                    "meaningful for analog channels."
                )
            )
        raise _http_error(ChannelNotFoundError(f"No channel named '{channel_name}' on this source."))

    per_unit_profile = per_unit_registry.get(workspace_id, source_id)
    provenance = build_source_channel_provenance(
        workspace_id=workspace_id,
        source_id=source_id,
        channel_name=channel_name,
        engineering_type=channel.engineering_type,
        engineering_quantity=channel.engineering_quantity,
        measured_unit=channel.unit,
        measurement_side=channel.measurement_side,
        values=active.record.waveform_data[channel_name].to_numpy(),
        per_unit_profile=per_unit_profile,
        voltage_channel_names=_voltage_channel_names_for_active(active),
        group_registry=measurement_group_registry,
        voltage_config_registry=voltage_group_config_registry,
        current_config_registry=current_group_config_registry,
        side_authority=recorded_authority,
    )
    return PerUnitResolutionOut.from_provenance(provenance)


@router.get("/{source_id}/table", response_model=SourceTableOut)
def get_source_table(
    workspace_id: str,
    source_id: str,
    offset: int = Query(0, ge=0, description="0-based row offset -- the first returned row is this source's own row `offset` (or, when start_time/end_time are given, the time-window's own row `offset`)."),
    limit: int = Query(
        TABLE_DEFAULT_LIMIT, gt=0, le=TABLE_MAX_LIMIT,
        description=f"Maximum rows to return, bounded server-side at {TABLE_MAX_LIMIT} regardless of what is requested.",
    ),
    start_time: float | None = Query(
        None, description="Split View enhancement: elapsed seconds on the source's OWN native time axis (same convention as GET .../waveform), inclusive lower bound. Omit for the record start.",
    ),
    end_time: float | None = Query(
        None, description="Split View enhancement: elapsed seconds on the source's OWN native time axis (same convention as GET .../waveform), inclusive upper bound. Omit for the record end.",
    ),
    center_time: float | None = Query(
        None,
        description=(
            "Split View cursor-correctness enhancement: elapsed seconds on the source's OWN native "
            "time axis. When given, REPLACES `offset` with whatever offset positions the row nearest "
            "this time closest to the middle of the returned page (clamped to the start_time/end_time "
            "window's own edges) -- lets a bounded page always contain a specific sample (typically the "
            "waveform cursor's own resolved position) without fetching/rendering the entire window."
        ),
    ),
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> SourceTableOut:
    """Canonical Table View (DEC-079): one bounded page of this source's
    OWN exact canonical rows -- never the `/waveform` endpoint's own
    point-budget/min-max-envelope reduction (that exists purely for
    chart display performance, see `extract_waveform_range`'s own
    docstring; this endpoint always returns exact, unreduced samples).
    Format-independent -- reads only `ActiveSource.metadata`/`.record`,
    identical for COMTRADE and converted CSV/Excel sources; there is no
    branch on `provider_type` anywhere in this endpoint or
    `app.services.table_service`. Shows this source's own canonical
    source time (elapsed seconds, or absolute wall-clock when
    `timing_reference == "absolute"`) -- never a workspace
    synchronization/alignment-adjusted time. One recording at a time by
    design: this endpoint never merges rows from more than one source;
    a multi-recording Table View is a frontend-only source SELECTOR
    that calls this endpoint again for a different `source_id`, never a
    combined backend query.

    Split View enhancement (owner-approved): `start_time`/`end_time` are
    an OPTIONAL additive time-window filter (see
    `app.services.table_service.fetch_table_rows`'s own docstring) --
    the frontend's Split View table pane uses this to show only the
    rows within the currently visible waveform time range, converted to
    this source's own native time first (the SAME
    `wwWorkspaceTimeToSourceTime()` conversion the existing cursor-
    values fetch already applies); the standalone Canonical Table View
    never passes these two parameters, so its own existing behavior is
    completely unaffected.

    Split View cursor-correctness enhancement (owner-approved):
    `center_time` solves a real gap the initial Split View implementation
    had -- when a visible time window contains more samples than the
    frontend's own bounded row cap, the FIRST page of that window does
    not necessarily contain whichever sample the waveform cursor points
    to, so naively "highlighting the nearest row among whatever is
    currently rendered" could highlight an unrelated boundary row
    instead of the true nearest sample. Passing the cursor's own
    resolved native time as `center_time` repositions the SAME bounded
    page around it instead -- see `fetch_table_rows`'s own docstring for
    the exact offset math. The standalone Canonical Table View never
    passes this parameter either, so it is equally unaffected.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    try:
        result = fetch_table_rows(
            active, offset=offset, limit=limit, start_time=start_time, end_time=end_time, center_time=center_time,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return SourceTableOut.from_result(result)


@router.post("/{source_id}/table-window", response_model=TableWindowOut)
def get_source_table_window(
    workspace_id: str,
    source_id: str,
    body: TableWindowRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> TableWindowOut:
    """Table page data (Table Page Redesign S3): a bounded window of this recording's native rows for the SELECTED channels only, at full
    resolution -- never the `/waveform` point-budget reduction, never every channel, never the whole record. Column-oriented, with each
    row's native timestamp as an exact integer nanosecond offset from the recording's own origin and the origin as separate integers (see
    `app.services.table_data_service`). POST (not GET) because the selected-channel list is a body, the same read-only shape as
    `cursor-values` and `peak-values`; nothing is created, stored or changed.

    Additive: `GET .../table` (the Canonical Table View and Split View) is unchanged and unused by this endpoint. Raw analog and digital
    channels are keyed by name; a `calculated` column (S8) by the calculated channel's id and must be grounded on THIS recording: its retained result is
    read (never recalculated) and a result that is not usable answers per column (`availability`, `reason`, no values) so native columns keep loading.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    try:
        result = fetch_table_window(
            active,
            channels=[
                TableSignalRequest(kind=ref.kind, name=ref.name, calculated_channel_id=ref.calculated_channel_id,
                                   expected_result_revision=ref.expected_result_revision)
                for ref in body.channels
            ],
            offset=body.offset,
            limit=body.limit,
            include_timestamps=body.include_timestamps,
            calculated=CalculatedReadContext(workspace_id, registry, calc_registry, frequency_access),
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return TableWindowOut.from_result(result)


@router.post("/{source_id}/table-range", response_model=TableRangeOut)
def get_source_table_range(
    workspace_id: str,
    source_id: str,
    body: TableRangeRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> TableRangeOut:
    """Table time range (Table Page Redesign S4): the native rows of THIS recording with `From <= timestamp <= To`, as the row interval
    `[row_start, row_end)`, resolved by binary search on the native time axis in the table's own time basis (absolute, Time-of-Day or elapsed).
    Inclusive; no interpolation, synthetic row or boundary substitution; both bounds required; From later than To is refused, never swapped.
    POST only because the bounds are a body; nothing is created, stored or changed. Additive: `table-window` and `GET .../table` are unchanged.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    try:
        result = resolve_table_range(
            active, start=to_spec(body.start), end=to_spec(body.end), expected_time_reference_revision=body.expected_time_reference_revision,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return TableRangeOut.from_result(result)


@router.post("/{source_id}/table-nearest", response_model=TableNearestOut)
def get_source_table_nearest(
    workspace_id: str,
    source_id: str,
    body: TableNearestRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> TableNearestOut:
    """Table Go to Time (Table Page Redesign S4): the native row of THIS recording nearest a time, within the table's current rows
    `[row_start, row_end)`. A time outside those rows' coverage returns `outside_range` and no row. An equally near pair resolves to the earlier
    sample. A navigation position only -- it never changes a value, a filter or another table. Additive and read-only.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    try:
        result = resolve_table_nearest(
            active, target=to_spec(body.target), row_start=body.row_start, row_end=body.row_end,
            expected_time_reference_revision=body.expected_time_reference_revision,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return TableNearestOut.from_result(result)


@router.get("/{source_id}/waveform", response_model=WaveformRangeOut)
def get_source_waveform(
    workspace_id: str,
    source_id: str,
    channel_name: str = Query(..., description="Analog channel name, as returned by GET .../channels."),
    start_time: float | None = Query(
        None, description="Elapsed seconds on the source's native time axis. Omit for the record start."
    ),
    end_time: float | None = Query(
        None, description="Elapsed seconds on the source's native time axis. Omit for the record end."
    ),
    point_budget: int = Query(
        DEFAULT_POINT_BUDGET,
        gt=0,
        description=(
            "Display-response budget, not an engineering-resolution setting. "
            f"If the requested range has <= {FULL_RESOLUTION_DISPLAY_THRESHOLD} raw samples, "
            "the full-resolution range is returned unchanged; otherwise a peak-preserving "
            "min/max envelope is returned using the requested budget -- see "
            "app.domain.waveform_reduction."
        ),
    ),
    unit_mode: str = Query(
        "engineering",
        description="Phase 5C (DEC-049): \"engineering\" (default) or \"per_unit\".",
    ),
    value_representation: ValueRepresentation = Query("native", description=_RMS_PARAM_DESCRIPTION),
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> WaveformRangeOut:
    """Phase 2A waveform range endpoint -- see docs/project-memory/MIGRATION_PLAN.md's
    Phase 2A implementation record for the full API contract and its rationale.

    Analog channels only in Phase 2A (digital waveform delivery is
    deliberately deferred -- see app.services.errors.ChannelNotAnalogError).

    Slice 5 (DEC-050): when `unit_mode="per_unit"`, a channel that
    belongs to a `MeasurementGroup` is converted using that group's own
    Voltage/Current base configuration instead of this source's DEC-049
    profile -- see app.services.group_aware_per_unit's own module
    docstring for the exact precedence rule (DEC-051). An ungrouped
    channel's behaviour is completely unchanged.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    per_unit_profile = per_unit_registry.get(workspace_id, source_id) if unit_mode == "per_unit" else None
    ref = source_ref(source_id, channel_name)
    with rms_scope(value_representation, workspace_id=workspace_id, refs=lambda: [ref], runtime=rms_display, source_registry=registry,
                   calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        try:
            result = extract_waveform_range(
                active,
                channel_name=channel_name,
                start_time=start_time,
                end_time=end_time,
                point_budget=point_budget,
                unit_mode=unit_mode,
                per_unit_profile=per_unit_profile,
                voltage_channel_names=_voltage_channel_names_for_active(active),
                workspace_id=workspace_id,
                group_registry=measurement_group_registry,
                voltage_config_registry=voltage_group_config_registry,
                current_config_registry=current_group_config_registry,
                side_authority=recorded_authority,
                rms_series=rms.series_for(ref),
            )
        except ImportServiceError as exc:
            logger.info(
                "Waveform range request rejected (%s) for workspace %s source %s: %s",
                exc.code,
                workspace_id,
                source_id,
                exc.message,
            )
            raise _http_error(exc) from exc
        return rms.respond_single(WaveformRangeOut.from_result(result), ref)


@router.get("/{source_id}/digital-waveform", response_model=DigitalWaveformBatchOut)
def get_source_digital_waveform(
    workspace_id: str,
    source_id: str,
    channel_names: list[str] = Query(
        ...,
        description=(
            "One or more digital channel names, as returned by GET .../channels "
            "(repeat the query parameter for a batch: "
            "?channel_names=A&channel_names=B). Batched deliberately -- a "
            "source may carry hundreds of digital channels, and N separate "
            "requests for N channels would be wasteful (see "
            "docs/project-memory/MIGRATION_PLAN.md's Phase 4A record)."
        ),
    ),
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
) -> DigitalWaveformBatchOut:
    """Phase 4A batched digital-waveform endpoint.

    Digital channels only (mirrors GET .../waveform's analog-only
    contract, symmetrically) -- see
    app.services.errors.ChannelNotDigitalError. Always returns the full
    record's transition list per channel; no start_time/end_time/
    point_budget parameters -- see extract_digital_waveform's own
    docstring for why.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    results: list[DigitalWaveformOut] = []
    for channel_name in channel_names:
        try:
            result = extract_digital_waveform(active, channel_name=channel_name)
        except ImportServiceError as exc:
            logger.info(
                "Digital waveform request rejected (%s) for workspace %s source %s "
                "channel %s: %s",
                exc.code,
                workspace_id,
                source_id,
                channel_name,
                exc.message,
            )
            raise _http_error(exc) from exc
        results.append(DigitalWaveformOut.from_result(result))
    return DigitalWaveformBatchOut(channels=results)


@router.post("/{source_id}/cursor-values", response_model=CursorValuesOut)
def get_source_cursor_values(
    workspace_id: str,
    source_id: str,
    body: CursorValuesRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> CursorValuesOut:
    """Batched A/B cursor-measurement endpoint (Phase 4C1 analog, Phase
    4C2 digital).

    One request per source (never per channel -- section 8/9; Phase 4C2
    section 16/17): every channel in `body.analog_channel_names` and
    `body.digital_channel_names` is resolved against the SAME two
    already-computed nearest-sample indices (see
    app.services.waveform_service.extract_cursor_values's own docstring)
    -- a source with both analog and digital channels displayed still
    costs exactly one request, one pair of index lookups, covering both
    kinds together. POST (not GET) because the request body naturally
    carries channel lists alongside two independent optional cursor
    times -- the same shape choice this project already made for
    multipart uploads, just JSON here since there is no file involved.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    per_unit_profile = per_unit_registry.get(workspace_id, source_id) if body.unit_mode == "per_unit" else None
    refs_by_name = {name: source_ref(source_id, name) for name in dict.fromkeys(body.analog_channel_names)}
    with rms_scope(body.value_representation, workspace_id=workspace_id, refs=lambda: list(refs_by_name.values()), runtime=rms_display,
                   source_registry=registry, calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        result = extract_cursor_values(
            active,
            analog_channel_names=body.analog_channel_names,
            digital_channel_names=body.digital_channel_names,
            cursor_a_time=body.cursor_a_time,
            cursor_b_time=body.cursor_b_time,
            unit_mode=body.unit_mode,
            per_unit_profile=per_unit_profile,
            voltage_channel_names=_voltage_channel_names_for_active(active),
            workspace_id=workspace_id,
            group_registry=measurement_group_registry,
            voltage_config_registry=voltage_group_config_registry,
            current_config_registry=current_group_config_registry,
            side_authority=recorded_authority,
            rms_series_by_name=rms.series_map(lambda r: r.channel_name),
        )
        return rms.respond_cursor_values(
            CursorValuesOut.from_result(result), key_field="channel_name", ref_by_key=refs_by_name,
            a_time=body.cursor_a_time, b_time=body.cursor_b_time)


@router.post("/{source_id}/annotation-anchor", response_model=AnnotationAnchorOut)
def resolve_source_annotation_anchor(
    workspace_id: str,
    source_id: str,
    body: AnnotationAnchorRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> AnnotationAnchorOut:
    """Phase 4F Callout annotation anchor resolution (DEC-045).

    Resolves ONE authoritative full-resolution sample anchor for one
    analog channel -- called exactly ONCE, at Callout creation time; the
    frontend never calls this again for the same Callout (no re-
    resolution on drag/zoom/pan/box-move, see
    app.services.waveform_service.resolve_annotation_anchor's own
    docstring). Reuses the exact same analog-channel validation and
    nearest-sample/tie-break logic `.../cursor-values` already uses --
    deliberately not a second nearest-sample implementation. Analog
    channels only this phase (`channel_not_analog` for a digital name,
    matching GET .../waveform's own existing analog-only contract).
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    per_unit_profile = per_unit_registry.get(workspace_id, source_id) if body.unit_mode == "per_unit" else None
    ref = source_ref(source_id, body.channel_name)
    with rms_scope(body.value_representation, workspace_id=workspace_id, refs=lambda: [ref], runtime=rms_display, source_registry=registry,
                   calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        try:
            result = resolve_annotation_anchor(
                active,
                channel_name=body.channel_name,
                approximate_elapsed_seconds=body.approximate_elapsed_seconds,
                unit_mode=body.unit_mode,
                per_unit_profile=per_unit_profile,
                voltage_channel_names=_voltage_channel_names_for_active(active),
                workspace_id=workspace_id,
                group_registry=measurement_group_registry,
                voltage_config_registry=voltage_group_config_registry,
                current_config_registry=current_group_config_registry,
                side_authority=recorded_authority,
                rms_series=rms.series_for(ref),
            )
        except ImportServiceError as exc:
            logger.info(
                "Annotation anchor request rejected (%s) for workspace %s source %s: %s",
                exc.code,
                workspace_id,
                source_id,
                exc.message,
            )
            raise _http_error(exc) from exc
        return rms.respond_single(AnnotationAnchorOut.from_result(result), ref, unavailable=lambda b: b["value"] is None)


@router.post("/{source_id}/peak-values", response_model=PeakValueBatchOut)
def resolve_source_peak_values(
    workspace_id: str,
    source_id: str,
    body: PeakValueBatchRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    recorded_authority: RecordedAuthority = Depends(get_recorded_authority),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
) -> PeakValueBatchOut:
    """Phase 4G Maximum/Minimum Peak annotation resolution (DEC-046).

    Batched per source (one request, every requested channel/mode pair for
    ONE shared time interval -- section 33/34): called once at each +Peak/
    -Peak's creation (a single-item batch), and again, for every active
    dynamic peak annotation anchored to this source together, whenever the
    engineer's X viewport genuinely changes (zoom/pan/step-zoom/Reset Time
    View -- never on Y-range, Absolute/Elapsed, or box-drag, section 6/39/
    40/55, enforced entirely on the frontend side that calls this).

    `start_time`/`end_time` are the current visible X viewport -- never the
    whole recording (section 4/75).

    Deliberately one item at a time internally (never a second batch-level
    nearest-extremum algorithm): each requested channel/mode pair is
    resolved via `resolve_peak_value`, reusing the SAME analog-channel
    validation `resolve_annotation_anchor`/`extract_waveform_range` already
    use. An unknown/digital channel name in ONE item degrades that ONE
    result to `available=False` rather than failing the whole batch
    (section 12/67 -- one stale/renamed channel must never blank out every
    other channel's otherwise-valid peak) -- the SAME resilience philosophy
    `extract_cursor_values` already documents for its own per-channel
    lookups, just surfaced as an explicit `available` flag here rather than
    silent omission, since each item's position in the response list must
    stay aligned with the request for the frontend to update the right
    annotation.

    `start_time > end_time` for the whole batch's shared interval IS a
    genuine client error (`invalid_time_range`, 400) -- this is the one
    thing that fails the whole request, since every item in the batch
    shares the identical interval.
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    if body.start_time > body.end_time:
        raise _http_error(
            InvalidTimeRangeError(f"start_time ({body.start_time}) must not be greater than end_time ({body.end_time}).")
        )

    per_unit_profile = per_unit_registry.get(workspace_id, source_id) if body.unit_mode == "per_unit" else None
    voltage_channel_names = _voltage_channel_names_for_active(active)
    item_refs = [source_ref(source_id, item.channel_name) for item in body.requests]
    with rms_scope(body.value_representation, workspace_id=workspace_id, refs=lambda: item_refs, runtime=rms_display, source_registry=registry,
                   calc_registry=calc_registry, frequency_access=frequency_access) as rms:
        results: list[PeakValueResultOut] = []
        for item, item_ref in zip(body.requests, item_refs, strict=True):
            try:
                result = resolve_peak_value(
                    active,
                    channel_name=item.channel_name,
                    mode=item.mode,
                    start_time=body.start_time,
                    end_time=body.end_time,
                    unit_mode=body.unit_mode,
                    per_unit_profile=per_unit_profile,
                    voltage_channel_names=voltage_channel_names,
                    workspace_id=workspace_id,
                    group_registry=measurement_group_registry,
                    voltage_config_registry=voltage_group_config_registry,
                    current_config_registry=current_group_config_registry,
                    side_authority=recorded_authority,
                    rms_series=rms.series_for(item_ref),
                )
            except ImportServiceError as exc:
                logger.info(
                    "Peak value request item rejected (%s) for workspace %s source %s channel %s: %s",
                    exc.code,
                    workspace_id,
                    source_id,
                    item.channel_name,
                    exc.message,
                )
                results.append(
                    PeakValueResultOut(
                        channel_name=item.channel_name,
                        mode=item.mode,
                        available=False,
                        sample_index=None,
                        elapsed_seconds=None,
                        value=None,
                        unit=None,
                    )
                )
                continue
            results.append(PeakValueResultOut.from_result(result))

        return rms.respond_peaks(
            PeakValueBatchOut(source_id=source_id, start_time=body.start_time, end_time=body.end_time, results=results), item_refs)


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_source(
    workspace_id: str,
    source_id: str,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    per_unit_registry: PerUnitRegistry = Depends(get_per_unit_registry),
    measurement_group_registry: MeasurementGroupRegistry = Depends(get_measurement_group_registry),
    voltage_group_config_registry: VoltageGroupConfigRegistry = Depends(get_voltage_group_config_registry),
    current_group_config_registry: CurrentGroupConfigRegistry = Depends(get_current_group_config_registry),
    synchronization_registry: SynchronizationRegistry = Depends(get_synchronization_registry),
    engineering_context_registry: EngineeringContextRegistry = Depends(get_engineering_context_registry),
    measurement_side_registry: MeasurementSideRegistry = Depends(get_measurement_side_registry),
    nominal_frequency_registry: NominalFrequencyRegistry = Depends(get_nominal_frequency_registry),
    rms_display: RmsDisplayRuntime = Depends(get_rms_display_runtime),
    table_sync: TableSyncRuntime = Depends(get_table_sync_runtime),
    table_export: TableExportRuntime = Depends(get_table_export_runtime),
) -> None:
    """Phase 5A (DEC-047, section 64): removing a source also removes
    every calculated channel grounded on it, directly or transitively --
    see remove_calculated_channels_for_source's own docstring for why a
    flat filter on `reference_source_id` is sufficient (no separate graph
    walk needed).

    Phase 5C (DEC-049; source-bound redesign): also releases this
    source's own Per-Unit configuration, if any -- since every eligible
    channel of this source used it automatically (no per-channel
    assignment record to separately clean up any more). If a calculated
    channel was auto-inheriting from it, the recompute cascade reacts
    here too (on top of the one `remove_calculated_channels_for_source`
    below drives for any calculated channel this removal itself
    deletes).

    Slice 1 (DEC-050): also releases every measurement group owned by
    this source -- internal scaffolding, not yet visible through any API
    response, but a group must never survive as orphaned state once its
    owning source is gone.

    Slice 3 (DEC-050): also releases each removed group's own Voltage
    base configuration, the same way.

    Slice 4 (DEC-050): also releases each removed group's own Current
    base configuration, the same way.

    Slice 1 of waveform time synchronization: also releases this
    source's own manual alignment offset, if any (task section 10:
    "removing a source removes its synchronization state").

    Analysis Guardrail Slice 1: also prunes this source's own membership
    out of every Engineering Context that referenced it. Unlike a
    Measurement Group (source-scoped 1:1, always fully removed), an
    Engineering Context may span multiple sources, so only the affected
    members are dropped -- a context left with zero remaining members is
    removed entirely, otherwise it survives with reduced membership. Run
    AFTER the calculated-channel removal cascade above, so a
    calculated-kind member's own existence check reflects the
    post-cascade truth (see `prune_engineering_contexts_for_source()`'s
    own docstring).
    """
    workspace_id = _validate_workspace_id(workspace_id)
    active = _get_or_404(registry, workspace_id, source_id)
    registry.remove(workspace_id, source_id)
    removed_calculated_ids = remove_calculated_channels_for_source(
        workspace_id=workspace_id, source_id=source_id, calc_registry=calc_registry,
        per_unit_registry=per_unit_registry,
    )
    # RMS Waveform Toggle R3: everything derived from the recording, and from each calculated channel that went with it, is forgotten
    # (and a computation still running for them can no longer be cached).
    rms_display.evict_owner(workspace_id, KIND_SOURCE, source_id)
    table_sync.evict_source(workspace_id, source_id)       # Table Page Redesign S5a-1: every synchronised-table index it took part in
    table_export.invalidate_source(workspace_id, source_id)    # Table Page Redesign S6: an export reading it is aborted, a completed one removed
    for calculated_id in removed_calculated_ids:
        rms_display.evict_owner(workspace_id, KIND_CALCULATED, calculated_id)
    delete_source_per_unit_config(
        workspace_id=workspace_id, source_id=source_id,
        registry=per_unit_registry, source_registry=registry, calc_registry=calc_registry,
    )
    remove_measurement_groups_for_source(
        workspace_id=workspace_id, source_id=source_id, registry=measurement_group_registry,
        voltage_config_registry=voltage_group_config_registry,
        current_config_registry=current_group_config_registry,
    )
    remove_source_alignment(workspace_id=workspace_id, source_id=source_id, registry=synchronization_registry)
    prune_engineering_contexts_for_source(
        workspace_id=workspace_id, source_id=source_id, registry=engineering_context_registry,
        calculated_channel_registry=calc_registry,
    )
    # D5A-2B2A: the recording's own correction and every group override scoped to it go with it.
    measurement_side_registry.remove_source(workspace_id, source_id)
    prune_orphan_group_overrides(workspace_id, side_registry=measurement_side_registry,
                                 group_registry=measurement_group_registry)
    # NF-1: the engineer's nominal-frequency value for this recording goes with it.
    nominal_frequency_registry.remove_source(workspace_id, source_id)


@router.put("/{source_id}/time-reference", response_model=SourceSummaryOut)
def update_time_reference(
    workspace_id: str, source_id: str, body: TimeReferenceUpdateRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    synchronization_registry: SynchronizationRegistry = Depends(get_synchronization_registry),
    table_sync: TableSyncRuntime = Depends(get_table_sync_runtime),
    table_export: TableExportRuntime = Depends(get_table_export_runtime),
) -> SourceSummaryOut:
    workspace_id = _validate_workspace_id(workspace_id)
    interpretation = None if body.offset_minutes is None else TimeReferenceInterpretation(
        offset_minutes=body.offset_minutes, assigned_at=datetime.now(timezone.utc),
    )
    try:
        active = registry.set_time_reference_interpretation(
            workspace_id, source_id, interpretation,
            transition=lambda before, after: rebase_time_reference_state(
                workspace_id=workspace_id, before=before, after=after, registry=synchronization_registry,
            ),
        )
    except (ValueError, OverflowError) as exc:
        raise HTTPException(status_code=409, detail=ErrorOut(code="invalid_time_reference", message=str(exc)).model_dump()) from exc
    if active is None:
        raise HTTPException(status_code=404, detail=ErrorOut(code="source_not_found", message="Recording not found in this workspace.").model_dump())
    table_sync.evict_source(workspace_id, source_id)       # Table Page Redesign S5a-1: a new timing interpretation changes every key it produced
    table_export.invalidate_source(workspace_id, source_id, page_session_id.get())     # Table Page Redesign S6: an export of this page that read it
    return SourceSummaryOut.from_domain(active.metadata)


@router.delete("/time-reference/session", status_code=204)
def clear_time_reference_session(
    workspace_id: str,
    registry: WorkspaceRegistry = Depends(get_workspace_registry),
    synchronization_registry: SynchronizationRegistry = Depends(get_synchronization_registry),
    table_sync: TableSyncRuntime = Depends(get_table_sync_runtime),
    table_export: TableExportRuntime = Depends(get_table_export_runtime),
) -> None:
    workspace_id = _validate_workspace_id(workspace_id)
    registry.clear_time_reference_session(workspace_id)
    synchronization_registry.clear_time_reference_session(workspace_id)
    table_sync.evict_session(workspace_id, page_session_id.get())     # Table Page Redesign S5a-1: this page's synchronised-table indexes
    table_export.invalidate_session(workspace_id, page_session_id.get())     # Table Page Redesign S6: this page's exports were made under those interpretations
