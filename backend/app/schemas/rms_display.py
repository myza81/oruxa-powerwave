"""RMS Waveform Toggle R1 -- wire shapes of the batch display-eligibility endpoint.

Read-only. The request names channels with the one structured reference every calculated-channel endpoint already uses
(`ChannelRefIn`). Oversized and duplicate batches fail model validation, so FastAPI answers with its standard HTTP 422 before the
service, and therefore any detector, runs. The limit bounds one request only; it says nothing about how many channels a workspace or
a recording may hold.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.domain.rms_display_eligibility import RmsDisplayDecision
from app.schemas.calculated_channel import ChannelRefIn

#: The largest number of channels one eligibility request may name (owner decision, R1 authorisation clause 3).
MAX_CHANNELS_PER_REQUEST = 64


def _ref_key(ref: ChannelRefIn) -> tuple:
    return ref.kind, ref.source_id, ref.channel_name, ref.calculated_channel_id


class RmsDisplayEligibilityRequest(BaseModel):
    channels: list[ChannelRefIn] = Field(min_length=1, max_length=MAX_CHANNELS_PER_REQUEST)

    @model_validator(mode="after")
    def _no_duplicates(self) -> "RmsDisplayEligibilityRequest":
        keys = [_ref_key(c) for c in self.channels]
        if len(set(keys)) != len(keys):
            raise ValueError("A channel may be named only once per eligibility request.")
        return self


class RmsDisplayEligibilityResultOut(BaseModel):
    channel: ChannelRefIn
    eligible: bool
    #: None exactly when eligible; otherwise one of `RmsDisplayReason` (the channel is then shown as recorded).
    reason_code: str | None
    message: str | None
    #: What the classification step concluded (`instantaneous`, `rms_or_magnitude`, `uncertain`), when that step was reached.
    native_form: str | None
    #: What decided it: `declared_waveform_form` or `detector`. A detector verdict is never written back to the channel.
    native_form_basis: Literal["declared_waveform_form", "detector"] | None
    detector_result: str | None
    #: Non-blocking caveats: `calibration_unverified`, `nominal_frequency_assumed`, `form_inferred`.
    qualifiers: list[str]
    #: The effective frequency of the channel's recording (declared, assumed or Manual) and where it came from; None only when the channel could not be resolved.
    nominal_frequency_hz: float | None
    nominal_frequency_origin: str | None
    nominal_frequency_revision: int | None

    @classmethod
    def from_decision(
        cls, ref: ChannelRefIn, decision: RmsDisplayDecision, *, hz: float | None, origin: str | None, revision: int | None,
    ) -> "RmsDisplayEligibilityResultOut":
        return cls(
            channel=ref, eligible=decision.eligible, reason_code=None if decision.reason is None else decision.reason.value,
            message=decision.message, native_form=decision.form_outcome, native_form_basis=decision.form_basis,
            detector_result=decision.detector_result, qualifiers=list(decision.qualifiers),
            nominal_frequency_hz=hz, nominal_frequency_origin=origin, nominal_frequency_revision=revision,
        )


class RmsDisplayEligibilityResponse(BaseModel):
    #: One result per requested channel, in request order.
    results: list[RmsDisplayEligibilityResultOut]
