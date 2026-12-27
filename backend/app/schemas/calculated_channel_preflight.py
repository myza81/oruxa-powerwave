"""Wire shapes for the read-only calculated-channel preflight (C3 Stage 1).

The request mirrors the Create request's configuration fields (so one draft can be sent to either), without the Create-only
acknowledgement flags: acknowledgements travel as `{id, digest}` pairs bound to the evidence they address. Section 74 of the
Calculated Channels contract still applies: no free-form formula text anywhere in these shapes.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.domain.calculated_channel import DEFAULT_NULL_POLICY
from app.schemas.calculated_channel import ChannelRefIn
from app.services.calculated_channel_preflight import (
    DEPTH_METADATA,
    PreflightAcknowledgement,
    PreflightInput,
    PreflightResult,
)

Verdict = Literal["valid", "blocked", "acknowledgement_required", "additional_validation_required"]
Severity = Literal["blocker", "acknowledgement_required", "advisory", "pending"]
CheckStatus = Literal["passed", "failed", "pending", "skipped", "acknowledgement_required", "acknowledged"]


class PreflightDraftIdentity(BaseModel):
    """The client's draft identity, echoed unchanged so a late reply can be recognised and discarded. The server stores nothing."""

    session_id: str | None = None
    workspace_epoch: int | str | None = None
    edit_version: int | None = None
    request_generation: int | None = None


class PreflightAcknowledgementIn(BaseModel):
    id: str
    digest: str


class CalculatedChannelPreflightRequest(BaseModel):
    """Request body for POST .../calculated-channels/preflight.

    `inputs` keeps slot order; `null` marks a slot that is not assigned yet. `depth` "metadata" (default) runs the structural and
    metadata/authority checks and reports every check that would read samples as pending; "samples" also runs those, scanning
    the input arrays in place (never copying or modifying them). Nothing is created, stored or registered either way.
    """

    operation: str
    inputs: list[ChannelRefIn | None] = Field(default_factory=list, max_length=256)
    parameters: dict[str, Any] | None = None
    name: str | None = None
    null_policy: str = DEFAULT_NULL_POLICY
    estimation_method: str | None = None
    max_gap_value: int | None = None
    max_gap_unit: str | None = None
    local_mean_radius: int | None = None
    acknowledgements: list[PreflightAcknowledgementIn] = Field(default_factory=list, max_length=16)
    depth: Literal["metadata", "samples"] = DEPTH_METADATA
    draft: PreflightDraftIdentity | None = None

    def to_domain(self) -> PreflightInput:
        return PreflightInput(
            operation=self.operation,
            inputs=tuple(None if ref is None else ref.to_domain() for ref in self.inputs),
            parameters=self.parameters, name=self.name, null_policy=self.null_policy,
            estimation_method=self.estimation_method, max_gap_value=self.max_gap_value,
            max_gap_unit=self.max_gap_unit, local_mean_radius=self.local_mean_radius,
            acknowledgements=tuple(PreflightAcknowledgement(a.id, a.digest) for a in self.acknowledgements),
            depth=self.depth, draft=self.draft.model_dump() if self.draft is not None else None,
        )


class PreflightAcknowledgementOut(BaseModel):
    id: str
    digest: str
    state: Literal["required", "acknowledged", "stale"]


class PreflightFindingOut(BaseModel):
    check_id: str
    code: str
    severity: Severity
    message: str
    input_index: int | None = None
    acknowledgement: PreflightAcknowledgementOut | None = None
    detail: dict[str, Any] = Field(default_factory=dict)


class PreflightCheckOut(BaseModel):
    id: str
    stage: Literal["A", "B", "C", "D"]
    status: CheckStatus
    reads_samples: bool
    reason: str | None = None


class CalculatedChannelPreflightResponse(BaseModel):
    verdict: Verdict
    depth: Literal["metadata", "samples"]
    configuration_digest: str
    evidence_digest: str
    checks: list[PreflightCheckOut]
    findings: list[PreflightFindingOut]
    facts: dict[str, Any]
    samples_scanned: list[str]
    deferred_checks: list[str]
    calculation_time_conditions: list[str]
    draft: PreflightDraftIdentity | None = None

    @classmethod
    def from_result(cls, result: PreflightResult) -> "CalculatedChannelPreflightResponse":
        return cls(
            verdict=result.verdict, depth=result.depth, configuration_digest=result.configuration_digest,
            evidence_digest=result.evidence_digest,
            checks=[PreflightCheckOut(id=c.id, stage=c.stage, status=c.status, reads_samples=c.reads_samples, reason=c.reason)
                    for c in result.checks],
            findings=[
                PreflightFindingOut(
                    check_id=f.check_id, code=f.code, severity=f.severity, message=f.message, input_index=f.input_index,
                    acknowledgement=None if f.acknowledgement is None else PreflightAcknowledgementOut(
                        id=f.acknowledgement.id, digest=f.acknowledgement.digest, state=f.acknowledgement.state),
                    detail=f.detail)
                for f in result.findings],
            facts=result.facts, samples_scanned=list(result.samples_scanned), deferred_checks=list(result.deferred_checks),
            calculation_time_conditions=list(result.calculation_time_conditions),
            draft=PreflightDraftIdentity(**result.draft) if result.draft is not None else None,
        )
