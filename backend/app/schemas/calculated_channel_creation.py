"""Wire shapes for creating a reviewed calculated channel from the redesigned editor (Slice 2F).

A creation request is the preflight request (the same configuration fields and evidence-bound `{id, digest}` acknowledgements) plus the
name and the digests of the validation the engineer reviewed. It deliberately carries NO acknowledgement booleans (`override`,
`voltage_reference_confirmed`, `phase_pairing_confirmed`): the service takes those only from acknowledged findings it re-derives, and
`extra="forbid"` refuses a body that tries to send them. The response is the saved channel metadata, exactly as every other Create returns.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.calculated_channel import CalculatedChannelOut, ChannelRefIn
from app.schemas.calculated_channel_preflight import CalculatedChannelPreflightRequest


class CalculatedChannelCreateReviewedRequest(CalculatedChannelPreflightRequest):
    """POST .../calculated-channels/create-reviewed. `depth` is ignored (creation always validates at the samples depth). Both digests
    are required: they are the configuration and evidence digests of the validation the client reviewed, and a mismatch refuses the
    creation (nothing is created)."""

    model_config = ConfigDict(extra="forbid")

    name: str
    expected_configuration_digest: str
    expected_evidence_digest: str
    creation_attempt_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


class LineToLineCreateReviewedRequest(BaseModel):
    """POST .../calculated-channels/line-to-line-voltage/create-reviewed. One Engineering Context and an output; `applied_inputs` are
    the phase-voltage references the engineer reviewed (role -> reference); creation is refused when current readiness no longer resolves
    them. `names` maps each requested pair to its name (omitted pairs take the established default names)."""

    model_config = ConfigDict(extra="forbid")

    engineering_context_id: str
    output: Literal["AB", "BC", "CA", "all_three"]
    applied_inputs: dict[Literal["Va", "Vb", "Vc"], ChannelRefIn]
    names: dict[Literal["AB", "BC", "CA"], str] | None = None
    creation_attempt_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


class CalculatedChannelsCreatedOut(BaseModel):
    """The saved channel(s): one for a generic operation; one or three for Line-to-Line Voltage (a shared `creation_batch_id` for All Three)."""

    operation: str
    creation_batch_id: str | None = None
    channels: list[CalculatedChannelOut]
    replayed: bool = False   # True when this response is the stored result of an earlier request with the same creation_attempt_id
