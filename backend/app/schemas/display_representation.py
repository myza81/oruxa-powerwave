"""RMS Waveform Toggle R2 -- the wire shape of `display_representation`.

Present ONLY on a response to a request that asked for `value_representation=rms`; a native request (the default) gets exactly the response
it always had, byte for byte, because the field is not part of any existing response model: it is added to the serialised body of an RMS
response only (see `app.api.v1.rms_display_scope`). The existing response field `representation` (`full_resolution` / `min_max_envelope`,
how the samples were reduced for display) is a different thing and is never reused.

`applied` says what the VALUES in the response are. A channel the RMS display may not convert (not eligible: already RMS, calibration
invalid, unusable frequency, ...) is answered with its recorded values and `applied: "native"` plus the reason, so a native trace is never
presented as RMS. A channel whose RMS is too large for the resource limits, and every busy or failing request, is a typed error instead.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class RmsWindowOut(BaseModel):
    kind: Literal["trailing_one_cycle_true_rms"] = "trailing_one_cycle_true_rms"
    #: One cycle of the effective nominal frequency, in seconds.
    seconds: float


class DisplayRepresentationOut(BaseModel):
    requested: Literal["rms"] = "rms"
    applied: Literal["rms", "native"]
    #: Why the channel was left as recorded (an eligibility reason code); None when `applied == "rms"`.
    reason_code: str | None = None
    message: str | None = None
    native_form: str | None = None
    native_form_basis: str | None = None
    detector_result: str | None = None
    qualifiers: list[str] = []
    #: The effective recording nominal frequency the RMS window used (declared, assumed or Manual) and where it came from.
    nominal_frequency_hz: float | None = None
    nominal_frequency_origin: str | None = None
    nominal_frequency_revision: int | None = None
    window: RmsWindowOut | None = None
    #: The time of the first sample with a complete window; before it the RMS is null (never zero). None when applied is native.
    first_valid_time: float | None = None
    #: Present on a measurement whose value is null because the window was not complete (`rms_window_incomplete`), never otherwise.
    unavailable_reason: str | None = None
    a_unavailable_reason: str | None = None
    b_unavailable_reason: str | None = None
