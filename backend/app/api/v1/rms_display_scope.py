"""RMS Waveform Toggle R2 -- the request scope of the RMS display on the eight waveform, cursor, peak and annotation endpoints.

Every one of those endpoints takes `value_representation=native|rms` (default `native`). In `native` mode this module does nothing: the scope
is inert, no argument changes and the response is the model the endpoint always returned (byte for byte).

In `rms` mode, before the endpoint's own unchanged service call, the scope:

 1. refuses at once in an environment where the RMS display is not released (production until its sizing is approved);
 2. asks the R1 eligibility service about every channel the request names (governed, with the cached pure steps) -- the SAME decision the
    eligibility endpoint gives, with the recording's EFFECTIVE nominal frequency from the central accessor;
 3. for a channel that is eligible, takes a LEASE on the authoritative full-resolution RMS series (R3: bit-for-bit the unchanged kernel,
    cached, single-flight, governed) and hands the service the series to read instead of the recorded samples. The lease is held by the
    scope for the whole call, so the array cannot be freed under the service, and is released on every path;
 4. leaves a channel that is not eligible on its recorded values and says so (`applied: "native"` plus the reason), never silently;
 5. refuses the whole request with a typed error when a channel's RMS is too large (422 `rms_too_large`, owner decision D4), when the limits
    are exhausted (503 `rms_busy` with Retry-After) or when the computation fails (500 `rms_computation_failed`).

The service functions then clip, reduce and apply PU exactly as for native samples: the engineering-domain RMS is computed on the whole record
first, display reduction and per-unit normalisation come after, and there is no second RMS implementation anywhere in the display path.
The response of an RMS request carries `display_representation` (see `app.schemas.display_representation`) per channel.
"""

from __future__ import annotations

import logging
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from typing import Callable, Iterator, Literal, Sequence

import numpy as np
from fastapi import HTTPException, status
from fastapi.responses import JSONResponse

from app.domain.calculated_channel import ChannelRef
from app.domain.rms_display_eligibility import RmsDisplayReason
from app.schemas.display_representation import DisplayRepresentationOut, RmsWindowOut
from app.schemas.source import ErrorOut
from app.services.calculated_channel_registry import CalculatedChannelRegistry
from app.services.errors import (
    ImportServiceError,
    RmsBusyError,
    RmsComputationError,
    RmsNotReleasedError,
    RmsTooLargeError,
)
from app.services.nominal_frequency_access import NominalFrequencyAccess
from app.services.rms_display_service import RmsDisplayChannelResult, evaluate_rms_display_eligibility
from app.services.rms_series_service import RmsDisplayRuntime
from app.services.workspace_registry import WorkspaceRegistry

logger = logging.getLogger(__name__)

ValueRepresentation = Literal["native", "rms"]
REPRESENTATION_NATIVE = "native"
REPRESENTATION_RMS = "rms"
UNAVAILABLE_WINDOW_INCOMPLETE = "rms_window_incomplete"

_STATUS_BY_CODE = {
    RmsTooLargeError.code: status.HTTP_422_UNPROCESSABLE_ENTITY,
    RmsBusyError.code: status.HTTP_503_SERVICE_UNAVAILABLE,
    RmsComputationError.code: status.HTTP_500_INTERNAL_SERVER_ERROR,
    RmsNotReleasedError.code: status.HTTP_403_FORBIDDEN,
}
_BLOCK = 1 << 16


def _http_error(exc: ImportServiceError) -> HTTPException:
    headers = {"Retry-After": str(exc.retry_after_s)} if isinstance(exc, RmsBusyError) else None
    return HTTPException(
        status_code=_STATUS_BY_CODE.get(exc.code, status.HTTP_400_BAD_REQUEST),
        detail=ErrorOut(code=exc.code, message=exc.message).model_dump(), headers=headers,
    )


def source_ref(source_id: str, channel_name: str) -> ChannelRef | None:
    """The reference of a recorded channel; None for a blank name (the existing endpoint then answers exactly as it always did)."""
    return ChannelRef(kind="source", source_id=source_id, channel_name=channel_name) if source_id and channel_name else None


def calculated_ref(calculated_channel_id: str) -> ChannelRef | None:
    return ChannelRef(kind="calculated", calculated_channel_id=calculated_channel_id) if calculated_channel_id else None


def _first_valid_time(series: np.ndarray, time: np.ndarray) -> float | None:
    """The time of the first finite RMS sample, searched in blocks (the leading window is short, so the first block normally decides)."""
    for start in range(0, series.shape[0], _BLOCK):
        finite = np.isfinite(series[start:start + _BLOCK])
        if finite.any():
            return float(time[start + int(np.argmax(finite))])
    return None


@dataclass(frozen=True, slots=True)
class _Binding:
    """What one requested channel is shown as. `series` is None exactly when the channel stays on its recorded values."""

    series: np.ndarray | None
    info: DisplayRepresentationOut
    time_start: float | None = None
    time_end: float | None = None

    @property
    def rms(self) -> bool:
        return self.series is not None


def _info_for(result: RmsDisplayChannelResult, *, applied: str, first_valid_time: float | None = None) -> DisplayRepresentationOut:
    decision, frequency = result.decision, result.frequency
    hz = None if frequency is None else frequency.hz
    return DisplayRepresentationOut(
        applied=applied, reason_code=None if decision.reason is None else decision.reason.value, message=decision.message,
        native_form=decision.form_outcome, native_form_basis=decision.form_basis, detector_result=decision.detector_result,
        qualifiers=list(decision.qualifiers), nominal_frequency_hz=hz,
        nominal_frequency_origin=None if frequency is None else frequency.origin,
        nominal_frequency_revision=None if frequency is None else frequency.revision,
        window=RmsWindowOut(seconds=1.0 / hz) if applied == REPRESENTATION_RMS and hz else None, first_valid_time=first_valid_time,
    )


class RmsScope:
    """The inert scope (native mode) and the active one (rms mode) share this interface; the inert one changes nothing."""

    def __init__(self, bindings: dict[ChannelRef, _Binding] | None = None) -> None:
        self._bindings = bindings

    @property
    def active(self) -> bool:
        return self._bindings is not None

    # ---- what the endpoint hands to the (unchanged) service call ----
    def series_for(self, ref: ChannelRef) -> np.ndarray | None:
        binding = None if self._bindings is None else self._bindings.get(ref)
        return None if binding is None else binding.series

    def series_map(self, key: Callable[[ChannelRef], str]) -> dict[str, np.ndarray] | None:
        """`{key(ref): series}` for the channels converted to RMS; None when nothing is (the service then reads every channel as recorded)."""
        if self._bindings is None:
            return None
        found = {key(ref): b.series for ref, b in self._bindings.items() if b.series is not None}
        return found or None

    # ---- what the endpoint returns ----
    def _annotated(self, body: dict, ref: ChannelRef | None, **extra) -> dict:
        binding = None if self._bindings is None or ref is None else self._bindings.get(ref)
        if binding is None:
            return body
        info = binding.info.model_copy(update={k: v for k, v in extra.items() if v is not None})
        return {**body, "display_representation": info.model_dump(mode="json")}

    def respond_single(self, model, ref: ChannelRef, *, unavailable: Callable[[dict], bool] | None = None):
        """A waveform range or an annotation anchor. `unavailable(body)` says the measured value is null for lack of a complete window."""
        if self._bindings is None:
            return model
        body = model.model_dump(mode="json")
        binding = self._bindings.get(ref)
        reason = UNAVAILABLE_WINDOW_INCOMPLETE if binding is not None and binding.rms and unavailable is not None and unavailable(body) else None
        return JSONResponse(self._annotated(body, ref, unavailable_reason=reason))

    def respond_cursor_values(self, model, *, key_field: str, ref_by_key: dict[str, ChannelRef], a_time: float | None, b_time: float | None):
        if self._bindings is None:
            return model
        body = model.model_dump(mode="json")
        channels = []
        for item in body["channels"]:
            ref = ref_by_key.get(item[key_field])
            binding = self._bindings.get(ref) if ref is not None else None
            extra = {}
            if binding is not None and binding.rms:
                inside = lambda t: t is not None and binding.time_start <= t <= binding.time_end        # noqa: E731
                if item["a_value"] is None and inside(a_time):
                    extra["a_unavailable_reason"] = UNAVAILABLE_WINDOW_INCOMPLETE
                if item["b_value"] is None and inside(b_time):
                    extra["b_unavailable_reason"] = UNAVAILABLE_WINDOW_INCOMPLETE
            channels.append(self._annotated(item, ref, **extra))
        return JSONResponse({**body, "channels": channels})

    def respond_peaks(self, model, refs_in_request_order: Sequence[ChannelRef | None]):
        """`model.results` are aligned one-to-one with the request's items."""
        if self._bindings is None:
            return model
        body = model.model_dump(mode="json")
        results = []
        for item, ref in zip(body["results"], refs_in_request_order, strict=True):
            binding = self._bindings.get(ref) if ref is not None else None
            reason = UNAVAILABLE_WINDOW_INCOMPLETE if binding is not None and binding.rms and not item["available"] else None
            results.append(self._annotated(item, ref, unavailable_reason=reason))
        return JSONResponse({**body, "results": results})


INERT_SCOPE = RmsScope(None)


def _bind(
    stack: ExitStack, workspace_id: str, refs: Sequence[ChannelRef], runtime: RmsDisplayRuntime, source_registry: WorkspaceRegistry,
    calc_registry: CalculatedChannelRegistry, frequency_access: NominalFrequencyAccess,
) -> dict[ChannelRef, _Binding]:
    unique = list(dict.fromkeys(refs))
    results = evaluate_rms_display_eligibility(
        workspace_id, unique, source_registry=source_registry, calc_registry=calc_registry, frequency_access=frequency_access, runtime=runtime)
    for result in results:                                   # a series too large to ever be admitted refuses the request before any lease
        if result.decision.reason is RmsDisplayReason.RMS_TOO_LARGE:
            runtime.governor.note_too_large()
            raise RmsTooLargeError(result.decision.message or "This record is too large for the RMS display.")
    bindings: dict[ChannelRef, _Binding] = {}
    for result in results:
        if not result.decision.eligible:
            bindings[result.ref] = _Binding(None, _info_for(result, applied=REPRESENTATION_NATIVE))
            continue
        held = stack.enter_context(runtime.series_service.lease_series(
            workspace_id, result.ref, result.frequency.hz, source_registry=source_registry, calc_registry=calc_registry))
        first_valid = _first_valid_time(held.series, held.time)
        bindings[result.ref] = _Binding(
            held.series, _info_for(result, applied=REPRESENTATION_RMS, first_valid_time=first_valid),
            time_start=float(held.time[0]) if held.time.shape[0] else None, time_end=float(held.time[-1]) if held.time.shape[0] else None)
    return bindings


@contextmanager
def rms_scope(
    value_representation: str, *, workspace_id: str, refs: Callable[[], Sequence[ChannelRef]], runtime: RmsDisplayRuntime,
    source_registry: WorkspaceRegistry, calc_registry: CalculatedChannelRegistry, frequency_access: NominalFrequencyAccess,
) -> Iterator[RmsScope]:
    """The scope of one request. `refs` is called only in rms mode. Leases are released when the block exits, whatever happens inside it."""
    if value_representation != REPRESENTATION_RMS:
        yield INERT_SCOPE
        return
    with ExitStack() as stack:
        try:
            if not runtime.released:
                raise RmsNotReleasedError("The RMS display is not released in this environment.")
            bindings = _bind(stack, workspace_id, [r for r in refs() if r is not None], runtime, source_registry, calc_registry, frequency_access)
        except ImportServiceError as exc:
            if not isinstance(exc, (RmsTooLargeError, RmsBusyError, RmsComputationError, RmsNotReleasedError)):
                logger.info("RMS display request rejected (%s) in workspace %s: %s", exc.code, workspace_id, exc.message)
            raise _http_error(exc) from exc
        yield RmsScope(bindings)
