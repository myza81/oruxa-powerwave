"""Wire shapes for the non-persistent Calculated Waveform Preview (Slice 2E).

A preview request is the preflight request (the same configuration fields and evidence-bound acknowledgements) plus the display range
the client wants back. The response carries the evaluated waveform for that range only: the evaluation always runs over the full native
extent and is clipped and reduced afterwards, by the same display reduction every other waveform endpoint uses. Nothing is created,
stored or registered; no calculated-channel id exists for a preview.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.calculated_channel import ChannelRefIn, _sanitize_float_list
from app.schemas.calculated_channel_preflight import CalculatedChannelPreflightRequest, PreflightDraftIdentity
from app.services.calculated_preview_service import PreviewOutput, PreviewResult
from app.services.waveform_service import DEFAULT_POINT_BUDGET

MAX_PREVIEW_POINT_BUDGET = 20000


class CalculatedChannelPreviewRequest(CalculatedChannelPreflightRequest):
    """POST .../calculated-channels/preview. `depth` is ignored (a preview always validates at the samples depth). The expected digests,
    when present, are the configuration and evidence digests of the validation the client is showing; a mismatch refuses the preview."""

    start_time: float | None = None
    end_time: float | None = None
    point_budget: int = Field(default=DEFAULT_POINT_BUDGET, ge=2, le=MAX_PREVIEW_POINT_BUDGET)
    expected_configuration_digest: str | None = None
    expected_evidence_digest: str | None = None


class LineToLinePreviewRequest(BaseModel):
    """POST .../calculated-channels/line-to-line-voltage/preview. Input is ONE Engineering Context and an output; `applied_inputs` are the
    phase-voltage references the engineer is looking at (role -> reference). The preview refuses when current readiness no longer resolves
    the same references, so it can never plot inputs the editor is not showing."""

    engineering_context_id: str
    output: Literal["AB", "BC", "CA", "all_three"]
    applied_inputs: dict[Literal["Va", "Vb", "Vc"], ChannelRefIn]
    start_time: float | None = None
    end_time: float | None = None
    point_budget: int = Field(default=DEFAULT_POINT_BUDGET, ge=2, le=MAX_PREVIEW_POINT_BUDGET)
    draft: PreflightDraftIdentity | None = None


class PreviewWaveformOut(BaseModel):
    start_time: float
    end_time: float
    original_sample_count: int
    returned_point_count: int
    representation: str
    time: list[float | None]
    values: list[float | None]


class PreviewOutputOut(BaseModel):
    #: "result" for a single-output operation; the pair ("AB", "BC", "CA") for Line-to-Line Voltage.
    key: str
    unit: str
    engineering_type: str
    waveform_form: str
    reference_source_id: str
    timing_source_ids: list[str]
    phase_display: dict[str, Any] | None = None
    waveform: PreviewWaveformOut

    @classmethod
    def from_output(cls, output: PreviewOutput) -> "PreviewOutputOut":
        wf = output.waveform
        display = output.channel.parameters.get("phase_display") if output.key != "result" else None
        return cls(
            key=output.key, unit=wf.unit, engineering_type=output.channel.engineering_type,
            waveform_form=output.channel.waveform_form, reference_source_id=output.channel.reference_source_id,
            timing_source_ids=list(output.timing_source_ids), phase_display=display,
            waveform=PreviewWaveformOut(
                start_time=wf.start_time, end_time=wf.end_time, original_sample_count=wf.original_sample_count,
                returned_point_count=len(wf.time), representation=wf.representation,
                time=_sanitize_float_list(wf.time), values=_sanitize_float_list(wf.values)),
        )


class CalculatedPreviewOut(BaseModel):
    operation: str
    outputs: list[PreviewOutputOut]
    configuration_digest: str | None = None
    evidence_digest: str | None = None
    evaluation_ms: float
    draft: PreflightDraftIdentity | None = None

    @classmethod
    def from_result(cls, result: PreviewResult) -> "CalculatedPreviewOut":
        return cls(
            operation=result.operation, outputs=[PreviewOutputOut.from_output(o) for o in result.outputs],
            configuration_digest=result.configuration_digest, evidence_digest=result.evidence_digest,
            evaluation_ms=result.evaluation_ms,
            draft=PreflightDraftIdentity(**result.draft) if result.draft is not None else None)
