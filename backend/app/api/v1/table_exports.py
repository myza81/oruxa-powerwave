"""Per-table export (Table Page Redesign S6): `/api/v1/workspaces/{workspace_id}/table-exports/...`.

Additive and read-only with respect to engineering data: nothing here changes a recording, a group, a selection or any Table state. The only state is the
process-local export registry (`app.services.table_export_service.TableExportRuntime`): at most one file being generated, a bounded set of completed files, and
their tickets. See that module for the architecture; summarised here:

  POST   .../table-exports/validate          what an export of this table would contain, checked against the limits; nothing is generated
  POST   .../table-exports                   admit the export and start generating its file in the background (202 with the job; 503 `table_export_busy` with
                                             `Retry-After` when one is already being generated)
  GET    .../table-exports/{job_id}          the job's status; once `ready`, the relative path of the download
  DELETE .../table-exports/{job_id}          cancel a generating export (or abandon a completed one); its file is removed
  GET    .../table-exports/downloads/{ticket}  the native browser download of a completed file

The status and cancel calls carry the page-session header like every other Table call, and answer only for the page session that started the export. The
download is a plain browser navigation that cannot carry a custom header, so its credential is the ticket: 256 random bits, valid for the workspace in its path
only, expiring and usable a bounded number of times (an interrupted transfer may be retried, and the Download button works again); the file stays until the ticket
expires or the export is dismissed -- the server cannot tell a saved download from one that stopped after the last byte was written. The workspace id is
itself the only credential the platform has today (there is no user authentication yet); the ticket gives no wider access than the file it names.
"""

from __future__ import annotations

import logging
from typing import AsyncIterator

import anyio
from anyio import to_thread
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse

from app.api.v1.table_groups import _STATUS_BY_CODE as _GROUP_STATUS, _http_error as _group_http_error
from app.schemas.source import ErrorOut
from app.schemas.table_export import TableExportJobOut, TableExportPlanOut, TableExportRequest
from app.services.errors import (
    ImportServiceError,
    TableExportBusyError,
    TableExportError,
    TableExportGoneError,
    TableExportInvalidatedError,
)
from app.services.table_export_service import (
    TABLE_INDEPENDENT,
    ExportJob,
    TableExportRuntime,
    plan_independent,
    plan_synchronised,
)
from app.services.table_calculated import CalculatedReadContext
from app.services.table_sync_cache import TableSyncRuntime
from app.services.workspace_registry import WorkspaceRegistry
from app.services.workspace_session import page_session_id

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/table-exports", tags=["table-exports"])

_STATUS_BY_CODE: dict[str, int] = {
    **_GROUP_STATUS,
    "invalid_table_export": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_export_empty": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_export_unsupported_column": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_export_calculated_unavailable": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_export_format_limit": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_export_resource_limit": status.HTTP_422_UNPROCESSABLE_CONTENT,
    "table_export_busy": status.HTTP_503_SERVICE_UNAVAILABLE,
    "table_export_not_found": status.HTTP_404_NOT_FOUND,
    "table_export_gone": status.HTTP_410_GONE,
    "table_export_invalidated": status.HTTP_409_CONFLICT,
    "table_export_storage_unavailable": status.HTTP_503_SERVICE_UNAVAILABLE,
}

_CHUNK_BYTES = 1024 * 1024


def get_workspace_registry(request: Request) -> WorkspaceRegistry:
    return request.app.state.workspace_registry


def get_table_sync_runtime(request: Request) -> TableSyncRuntime:
    return request.app.state.table_sync


def get_table_export_runtime(request: Request) -> TableExportRuntime:
    return request.app.state.table_export


def _validate_workspace_id(workspace_id: str) -> str:
    if not workspace_id or not workspace_id.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=ErrorOut(code="invalid_workspace", message="workspace_id must not be blank.").model_dump())
    return workspace_id


def _http_error(exc: ImportServiceError) -> HTTPException:
    if isinstance(exc, TableExportError):
        detail: dict = {"code": exc.code, "message": str(exc), "details": exc.details}
        headers = {"Retry-After": str(exc.retry_after_s)} if isinstance(exc, TableExportBusyError) else None
        return HTTPException(status_code=_STATUS_BY_CODE.get(exc.code, status.HTTP_400_BAD_REQUEST), detail=detail, headers=headers)
    return _group_http_error(exc)


def get_calculated_context(request: Request, workspace_id: str) -> CalculatedReadContext:
    state = request.app.state
    return CalculatedReadContext(workspace_id, state.workspace_registry, state.calculated_channel_registry, state.nominal_frequency_access)


def _plan(body: TableExportRequest, workspace_id: str, registry: WorkspaceRegistry, sync: TableSyncRuntime, runtime: TableExportRuntime,
          calculated: CalculatedReadContext | None = None):
    spec = body.to_spec(workspace_id, page_session_id.get())
    if spec.table == TABLE_INDEPENDENT:
        return plan_independent(spec, registry, runtime.limits, calculated)
    return plan_synchronised(spec, registry, sync, runtime.limits, calculated)


@router.post("/validate", response_model=TableExportPlanOut)
def validate_table_export(
    workspace_id: str, body: TableExportRequest, request: Request,
    registry: WorkspaceRegistry = Depends(get_workspace_registry), sync: TableSyncRuntime = Depends(get_table_sync_runtime),
    runtime: TableExportRuntime = Depends(get_table_export_runtime),
) -> TableExportPlanOut:
    """What this export would contain (rows, columns, cells, file name), checked against the format and resource limits. Generates nothing, holds nothing."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        plan = _plan(body, workspace_id, registry, sync, runtime, get_calculated_context(request, workspace_id))
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return TableExportPlanOut.from_plan(plan, busy=runtime.is_busy())


@router.post("", response_model=TableExportJobOut, status_code=status.HTTP_202_ACCEPTED)
def start_table_export(
    workspace_id: str, body: TableExportRequest, request: Request,
    registry: WorkspaceRegistry = Depends(get_workspace_registry), sync: TableSyncRuntime = Depends(get_table_sync_runtime),
    runtime: TableExportRuntime = Depends(get_table_export_runtime),
) -> TableExportJobOut:
    """Admit the export and start generating its file. The snapshot (columns, order, range, revision, timezone, format) is fixed here; later changes of the
    Table do not change this file."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        if runtime.is_busy():
            raise TableExportBusyError("Another export is being generated. Try again when it has finished.", retry_after_s=10)
        plan = _plan(body, workspace_id, registry, sync, runtime, get_calculated_context(request, workspace_id))
        job = runtime.start(plan, registry, sync)
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return TableExportJobOut.from_snapshot(runtime.snapshot(job), workspace_id)


@router.get("/downloads/{ticket}")
async def download_table_export(
    workspace_id: str, ticket: str, request: Request,
    registry: WorkspaceRegistry = Depends(get_workspace_registry), runtime: TableExportRuntime = Depends(get_table_export_runtime),
) -> StreamingResponse:
    """The native browser download of a completed export. No custom header can accompany a navigation, so the ticket is the credential (see the module docstring)."""
    workspace_id = _validate_workspace_id(workspace_id)

    def still_valid(job: ExportJob) -> None:
        for source_id in job.plan.participating:
            if registry.get(workspace_id, source_id) is None:
                raise TableExportInvalidatedError("A recording of this export was removed.")

    try:
        handle = await to_thread.run_sync(runtime.open_download, ticket, workspace_id, still_valid)
    except ImportServiceError as exc:
        raise _http_error(exc) from exc

    async def body() -> AsyncIterator[bytes]:
        completed = False
        try:
            with open(handle.path, "rb") as stream:
                while True:
                    chunk = await to_thread.run_sync(stream.read, _CHUNK_BYTES)
                    if not chunk:
                        completed = True
                        break
                    handle.touch()
                    yield chunk
        finally:
            # Best effort. A client that disconnects cancels the task that consumes this generator, but the middleware stack leaves the generator itself suspended
            # until it is closed or garbage collected (observed over a real socket: the close can come seconds later, or not promptly at all). An await inside a
            # cancelled scope raises again at once, so the release is shielded. A hold that is never released is dropped by the runtime once nothing has been sent
            # for TRANSFER_STALL_S, so a dead connection can never keep a file for ever.
            with anyio.CancelScope(shield=True):
                await to_thread.run_sync(handle.release, completed)

    disposition = f'attachment; filename="{handle.filename}"'
    return StreamingResponse(body(), media_type=handle.content_type, headers={
        "Content-Disposition": disposition, "Content-Length": str(handle.size), "Cache-Control": "no-store, private",
        "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff"})


@router.get("/{job_id}", response_model=TableExportJobOut)
def get_table_export(
    workspace_id: str, job_id: str, runtime: TableExportRuntime = Depends(get_table_export_runtime),
) -> TableExportJobOut:
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        job = runtime.get(job_id, workspace_id, page_session_id.get())
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return TableExportJobOut.from_snapshot(runtime.snapshot(job), workspace_id)


@router.delete("/{job_id}", response_model=TableExportJobOut)
def cancel_table_export(
    workspace_id: str, job_id: str, runtime: TableExportRuntime = Depends(get_table_export_runtime),
) -> TableExportJobOut:
    """Cancel a generating export (it stops at the next chunk and no file is published) or abandon a completed one (its file is removed)."""
    workspace_id = _validate_workspace_id(workspace_id)
    try:
        job = runtime.cancel(job_id, workspace_id, page_session_id.get())
    except ImportServiceError as exc:
        raise _http_error(exc) from exc
    return TableExportJobOut.from_snapshot(runtime.snapshot(job), workspace_id)
