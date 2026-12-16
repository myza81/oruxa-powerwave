"""The service-layer access point to the shared timing-capability resolver (ER-D3 / D3-OD2, D3-S1).

A consumer that treats a recording's native coordinate as SECONDS (a rate, a window in seconds, a duration, an offset) must obtain the axis
through `seconds_axis()` or check `require_operation()` first. For every recording that exists today (basis `seconds`) both are a single
string comparison and `seconds_axis()` returns exactly the array the direct read returned, so results are bit-identical. For a sample-index
recording they raise the typed `TimingCapabilityRefusedError` -- an index coordinate can never silently enter a physical-time calculation.

Unit-agnostic primitives (range retrieval, nearest-sample lookup, peak values, downsampling, rendering) do NOT use this module: they read the
coordinate array directly and carry no per-interaction capability cost.
"""

from __future__ import annotations

import numpy as np

from app.domain.source import ActiveSource
from app.domain.timing_capability import TimingFacts, evaluate_operation
from app.services.errors import TimingCapabilityRefusedError


def require_operation(coordinate_basis: str, operation: str) -> None:
    """Raises `TimingCapabilityRefusedError` unless the shared resolver allows `operation` for a recording on `coordinate_basis`."""
    verdict = evaluate_operation(TimingFacts(coordinate_basis), operation)
    if not verdict.allowed:
        raise TimingCapabilityRefusedError(verdict)


def require_operation_for(active: ActiveSource, operation: str) -> None:
    require_operation(active.metadata.coordinate_basis, operation)


def seconds_axis(active: ActiveSource, operation: str) -> np.ndarray:
    """The recording's native time array, as SECONDS, for `operation` -- or a typed refusal when the coordinates are not seconds."""
    require_operation(active.metadata.coordinate_basis, operation)
    return active.record.waveform_data["time"].to_numpy()
