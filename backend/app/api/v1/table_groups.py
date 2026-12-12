"""Synchronised tables (Table Page Redesign S5a-1): `POST /api/v1/workspaces/{workspace_id}/table-groups/{group_id}/{eligibility,window,range,nearest}`.

Additive and read-only: the independent Table endpoints (`.../sources/{id}/table-window`, `table-range`, `table-nearest`, `GET .../table`) are
unchanged, no Waveform endpoint is touched, and nothing here creates, changes or stores user data (the only state is the discardable in-memory
union-index cache). `{group_id}` is the AUTHORITATIVE Time Group id (the one Waveform uses); the synchronised presentation namespace `sync:<group_id>`
is reported, never accepted: a client never supplies a group relationship, only the participants it declares, and each must be a member of the
group the server derives for this workspace. A request can reach only recordings of the workspace in its own path.

Statuses: an engineering refusal is a normal `200` answer of `eligibility` (status `refused`, with its stable refusal codes); operating on a
refused / single-participant / elapsed-only group, or on a group that changed since the caller read it, is `409` (the response carries the
CURRENT tokens and refusals); a request that is malformed or names an unknown group, recording or channel is `4xx`; a group that cannot be
indexed within the configured resource limits is `422 table_sync_resource_limit`, or `503 table_sync_busy` (with Retry-After) when the limits are
only momentarily in use; anything unexpected is `500 internal_error` and releases everything it held.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.api.v1.sources import _STATUS_BY_ERROR_CODE
from app.schemas.source import ErrorOut
from app.schemas.table_sync import (
    EligibilityOut,
    SyncEligibilityRequest,
    SyncNearestOut,
    SyncNearestRequest,
    SyncRangeOut,
    SyncRangeRequest,
    SyncWindowOut,
    SyncWindowRequest,
    eligibility_out,
)
from app.schemas.table_time import to_spec
from app.services.errors import (
    ImportServiceError,
    TableGroupNotSynchronisableError,
    TableGroupParticipantInvalidError,
    TableGroupRevisionChangedError,
    TableSyncBusyError,
)
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.table_calculated import CalculatedReadContext
from app.services.table_data_service import TableSignalRequest, _resolve_signal
from app.services.table_sync_cache import TableSyncRuntime
from app.services.table_sync_eligibility import Evaluation
from app.services.table_sync_service import (
    SyncColumnRequest,
    assess,
    check_revision,
    evaluate,
    fetch_window,
    read_timeline,
    resolve_nearest,
    resolve_range,
)
from app.services.workspace_registry import WorkspaceRegistry

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/table-groups/{group_id}", tags=["table-groups"])

_STATUS_BY_CODE: dict[str, int] = {
    **_STATUS_BY_ERROR_CODE,
    "table_group_not_found": status.HTTP_404_NOT_FOUND,
    "table_group_participant_invalid": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_group_not_synchronisable": status.HTTP_409_CONFLICT,
    "table_group_revision_changed": status.HTTP_409_CONFLICT,
    "table_sync_resource_limit": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_sync_busy": status.HTTP_503_SERVICE_UNAVAILABLE,
}


def get_workspace_registry(request: Request) -> WorkspaceRegistry:
    return request.app.state.workspace_registry


def get_calculated_channel_registry(request: Request) -> CalculatedChannelRegistry:
    return request.app.state.calculated_channel_registry


def get_nominal_frequency_access(request: Request) -> NominalFrequencyAccess:
    return request.app.state.nominal_frequency_access


def get_table_sync_runtime(request: Request) -> TableSyncRuntime:
    return request.app.state.table_sync


def _validate_workspace_id(workspace_id: str) -> str:
    if not workspace_id or not workspace_id.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=ErrorOut(code="invalid_workspace", message="workspace_id must not be blank.").model_dump(),
        )
    return workspace_id


def _http_error(exc: ImportServiceError) -> HTTPException:
    detail: dict = {"code": exc.code, "message": exc.message}
    headers = None
    if isinstance(exc, TableGroupNotSynchronisableError):
        detail["status"] = exc.status
        detail["refusals"] = [
            {"code": r.code, "gate": r.gate, "source_id": r.source_id, "message": r.message, "reason": r.reason} for r in exc.refusals]
        detail["tokens"] = exc.tokens
    elif isinstance(exc, TableGroupRevisionChangedError):
        detail["tokens"] = exc.tokens
    elif isinstance(exc, TableSyncBusyError):
        headers = {"Retry-After": str(exc.retry_after_s)}
    return HTTPException(status_code=_STATUS_BY_CODE.get(exc.code, status.HTTP_400_BAD_REQUEST), detail=detail, headers=headers)


def _evaluation(workspace_id: str, group_id: str, participant_ids: list[str], registry: WorkspaceRegistry, runtime: TableSyncRuntime) -> Evaluation:
    epoch = runtime.cache.epoch(workspace_id)                      # read BEFORE the workspace is: a later removal / reset makes this request stale, never an index of removed data
    return evaluate(workspace_id, group_id, participant_ids, registry, runtime.limits, epoch=epoch)


@router.post("/eligibility", response_model=EligibilityOut)
def get_group_eligibility(
    workspace_id: str, group_id: str, body: SyncEligibilityRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry), runtime: TableSyncRuntime = Depends(get_table_sync_runtime),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
) -> EligibilityOut:
    """Group eligibility, in two modes (DEC-221 Amendment 11, C-8).

    Declares the participants with their active channels (a raw analog or digital channel of its recording, or -- S8 -- a calculated channel grounded on it). A refusal
    is a `200` answer carrying its stable codes.

    * FULL PREPARATION (`build_index` omitted or true; today's behaviour): an eligible group builds (or reuses) the cached union index and the
      response carries the exact union timeline -- this is also the call that makes the first window cheap.
    * ASSESSMENT ONLY (`build_index` false): the same engineering evaluation, but NOTHING is built, admitted, evicted or reserved and the cache's
      LRU order, leases and hit / miss counters are untouched. The response carries a `preparation` block (state `not_prepared`, or
      `prepared_existing` with the exact timeline if a valid index is already cached) and a static resource estimate; it never fabricates a union row count.

    Engineering status (`status`), preparation (`preparation`) and operational errors (`422 table_sync_resource_limit`, `503 table_sync_busy`,
    `409 table_group_revision_changed`) are separate: an eligible assessment does not guarantee that a later preparation succeeds."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        evaluation = _evaluation(workspace_id, group_id, [p.source_id for p in body.participants], registry, runtime)
        for participant in body.participants:
            active = evaluation.members[participant.source_id].active
            seen: set[tuple[str, str]] = set()
            for ref in participant.channels:
                identity = (ref.kind, ref.calculated_channel_id or "") if ref.kind == "calculated" else (ref.kind, ref.name)
                if identity in seen:
                    raise TableGroupParticipantInvalidError("A channel was declared more than once for one participant.")
                seen.add(identity)
                if ref.kind == "calculated":
                    # A participant may be declared by a calculated channel alone, but only by one grounded on THAT recording (S8-O4). An unusable result
                    # (timing, calibration, stale) is still a declaration -- the column then answers per column; a channel that does not exist, or that
                    # belongs to another recording, is not.
                    channel = calc_registry.get(workspace_id, ref.calculated_channel_id)
                    if channel is None or channel.reference_source_id != participant.source_id:
                        raise TableGroupParticipantInvalidError("A calculated channel was declared for a recording that does not own it.")
                    continue
                _resolve_signal(active, TableSignalRequest(kind=ref.kind, name=ref.name))
        check_revision(evaluation, body.expected_group_revision)
        if not body.build_index:                       # ASSESSMENT ONLY: nothing is built, admitted, evicted or reserved
            assessment = assess(evaluation, runtime)
            return eligibility_out(evaluation, assessment.prepared, assessment=assessment)
        timeline = read_timeline(evaluation, runtime) if evaluation.eligible else None
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return eligibility_out(evaluation, timeline)


@router.post("/window", response_model=SyncWindowOut)
def get_group_window(
    workspace_id: str, group_id: str, body: SyncWindowRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry), runtime: TableSyncRuntime = Depends(get_table_sync_runtime),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> SyncWindowOut:
    """A bounded window of union rows: each row's key (signed nanoseconds relative to the group origin), the requested columns of the declared
    participants (a blank cell is `missing`: that recording has no native sample at that timestamp) and, per participant, the native row index."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        evaluation = _evaluation(workspace_id, group_id, body.participant_ids, registry, runtime)
        result = fetch_window(
            evaluation, runtime,
            columns=[SyncColumnRequest(c.source_id, c.kind, c.name, c.calculated_channel_id, c.expected_result_revision) for c in body.columns],
            offset=body.offset, limit=body.limit, include_timestamps=body.include_timestamps, include_native_indices=body.include_native_indices,
            include_row_ids=body.include_row_ids, expected_revision=body.expected_group_revision,
            calculated=CalculatedReadContext(workspace_id, registry, calc_registry, frequency_access),
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return SyncWindowOut.from_result(result)


@router.post("/range", response_model=SyncRangeOut)
def get_group_range(
    workspace_id: str, group_id: str, body: SyncRangeRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry), runtime: TableSyncRuntime = Depends(get_table_sync_runtime),
) -> SyncRangeOut:
    """The union rows with `From <= timestamp <= To` (inclusive, exact) as `[row_start, row_end)`, in the group's own time basis. Never swaps or
    widens a bound; independent of any individual table's own filter."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        evaluation = _evaluation(workspace_id, group_id, body.participant_ids, registry, runtime)
        result = resolve_range(evaluation, runtime, start=to_spec(body.start), end=to_spec(body.end), expected_revision=body.expected_group_revision)
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return SyncRangeOut.from_result(result)


@router.post("/nearest", response_model=SyncNearestOut)
def get_group_nearest(
    workspace_id: str, group_id: str, body: SyncNearestRequest,
    registry: WorkspaceRegistry = Depends(get_workspace_registry), runtime: TableSyncRuntime = Depends(get_table_sync_runtime),
) -> SyncNearestOut:
    """Go to Time on the union: the union row nearest a time among the table's current rows (earlier row on a tie; `outside_range` and no row when
    the time lies outside them). A navigation position only: it changes no value, filter or alignment."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        evaluation = _evaluation(workspace_id, group_id, body.participant_ids, registry, runtime)
        result = resolve_nearest(
            evaluation, runtime, target=to_spec(body.target), row_start=body.row_start, row_end=body.row_end,
            expected_revision=body.expected_group_revision,
        )
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return SyncNearestOut.from_result(result)
