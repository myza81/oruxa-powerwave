"""RMS Waveform Toggle R1 -- the batch display-eligibility endpoint.

`POST /api/v1/workspaces/{workspace_id}/rms-display/eligibility` says, per Voltage or Current channel, whether the Waveform page may
show it as a one-cycle RMS. Stateless and read-only: it decides, it does not compute or return any RMS value, and it creates, changes
and stores nothing. Oversized (more than 64) and duplicate batches are rejected by request validation (HTTP 422) before any detector
runs. The frequency is always the recording's effective nominal frequency; there is no request field for one.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.schemas.rms_display import (
    RmsDisplayEligibilityRequest,
    RmsDisplayEligibilityResponse,
    RmsDisplayEligibilityResultOut,
)
from app.schemas.source import ErrorOut
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.rms_display_service import evaluate_rms_display_eligibility
from app.services.workspace_registry import WorkspaceRegistry

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/rms-display", tags=["rms-display"])


def get_workspace_registry(request: Request) -> WorkspaceRegistry:
    return request.app.state.workspace_registry


def get_calculated_channel_registry(request: Request) -> CalculatedChannelRegistry:
    return request.app.state.calculated_channel_registry


def get_nominal_frequency_access(request: Request) -> NominalFrequencyAccess:
    return request.app.state.nominal_frequency_access


def _validate_workspace_id(workspace_id: str) -> str:
    if not workspace_id or not workspace_id.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=ErrorOut(code="invalid_workspace", message="workspace_id must not be blank.").model_dump(),
        )
    return workspace_id


@router.post("/eligibility", response_model=RmsDisplayEligibilityResponse)
def get_rms_display_eligibility(
    workspace_id: str,
    body: RmsDisplayEligibilityRequest,
    source_registry: WorkspaceRegistry = Depends(get_workspace_registry),
    calc_registry: CalculatedChannelRegistry = Depends(get_calculated_channel_registry),
    frequency_access: NominalFrequencyAccess = Depends(get_nominal_frequency_access),
) -> RmsDisplayEligibilityResponse:
    workspace_id = _validate_workspace_id(workspace_id)
    results = evaluate_rms_display_eligibility(
        workspace_id, [c.to_domain() for c in body.channels], source_registry=source_registry, calc_registry=calc_registry,
        frequency_access=frequency_access,
    )
    return RmsDisplayEligibilityResponse(results=[
        RmsDisplayEligibilityResultOut.from_decision(
            requested, r.decision,
            hz=None if r.frequency is None else r.frequency.hz,
            origin=None if r.frequency is None else r.frequency.origin,
            revision=None if r.frequency is None else r.frequency.revision,
        )
        for requested, r in zip(body.channels, results, strict=True)
    ])
