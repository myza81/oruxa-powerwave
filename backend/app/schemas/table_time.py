"""Wire shapes for the Table time-resolution endpoints (Table Page Redesign, Slice S4): `POST .../sources/{source_id}/table-range` and
`POST .../sources/{source_id}/table-nearest`. Additive; `table-window` (S3) and `GET .../table` are unchanged.

A time is sent in the table's OWN basis, as exact integers (never a floating-point epoch): an absolute instant (whole epoch seconds + a
0..999,999,999 ns remainder), a Time-of-Day value (nanoseconds after midnight) or elapsed nanoseconds since the recording's origin. See
`app.services.table_time_service` for how each is resolved and why a basis different from the table's is refused.
"""

from __future__ import annotations

from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field

from app.services.table_data_service import MAX_EXACT_NS
from app.services.table_time_service import NS_PER_DAY, TableNearestResult, TableRangeResult, TableTimeSpec

# calendar years 1..9999: wide enough for any recording instant, narrow enough that an entry is never an arbitrary huge integer
EPOCH_S_MIN = -62_135_596_800
EPOCH_S_MAX = 253_402_300_799
ELAPSED_NS_BOUND = 2**62


class AbsoluteTimeIn(BaseModel):
    kind: Literal["absolute"]
    epoch_s: int = Field(ge=EPOCH_S_MIN, le=EPOCH_S_MAX, description="Whole seconds since the Unix epoch (UTC) of the instant.")
    frac_ns: int = Field(0, ge=0, le=999_999_999, description="Nanoseconds after that whole second.")


class TimeOfDayIn(BaseModel):
    kind: Literal["time_of_day"]
    time_of_day_ns: int = Field(ge=0, lt=NS_PER_DAY, description="Nanoseconds after midnight; no calendar date.")


class ElapsedIn(BaseModel):
    kind: Literal["elapsed"]
    elapsed_ns: int = Field(ge=-ELAPSED_NS_BOUND, le=ELAPSED_NS_BOUND, description="Nanoseconds since the recording's own origin.")


TableTimeIn = Annotated[Union[AbsoluteTimeIn, TimeOfDayIn, ElapsedIn], Field(discriminator="kind")]


def _exact(value: int | None) -> int | None:
    """An elapsed-nanosecond value a JavaScript client holds exactly (|v| <= 2**53 - 1, about 104 days), else None. A bound typed far outside the
    recording (a different year) resolves correctly on the server in Python integers, but is not echoed as a number a browser would round."""
    return value if value is not None and abs(value) <= MAX_EXACT_NS else None


def to_spec(value: AbsoluteTimeIn | TimeOfDayIn | ElapsedIn | None) -> TableTimeSpec | None:
    if value is None:
        return None
    if isinstance(value, AbsoluteTimeIn):
        return TableTimeSpec(kind="absolute", epoch_s=value.epoch_s, frac_ns=value.frac_ns)
    if isinstance(value, TimeOfDayIn):
        return TableTimeSpec(kind="time_of_day", time_of_day_ns=value.time_of_day_ns)
    return TableTimeSpec(kind="elapsed", elapsed_ns=value.elapsed_ns)


class TableRangeRequest(BaseModel):
    start: TableTimeIn | None = Field(None, description="From (inclusive). Both From and To are required; None is refused with a clear error.")
    end: TableTimeIn | None = Field(None, description="To (inclusive).")
    expected_time_reference_revision: int | None = Field(
        None, description="The `time_reference_revision` the caller formatted its time from; a different current revision is refused (409)."
    )


class TableNearestRequest(BaseModel):
    target: TableTimeIn | None = Field(None, description="The time to navigate to.")
    row_start: int = Field(0, ge=0, description="First native row of the table's current rows (inclusive).")
    row_end: int | None = Field(None, ge=0, description="One past the last native row of the table's current rows; None = the recording's end.")
    expected_time_reference_revision: int | None = None


class _TableTimeBasisOut(BaseModel):
    source_id: str
    time_reference_revision: int
    kind: Literal["absolute", "time_of_day", "elapsed"]
    total_row_count: int


class TableRangeOut(_TableTimeBasisOut):
    row_start: int
    row_end: int
    row_count: int
    from_elapsed_ns: int | None = None      # the resolved bounds; None when beyond what a JavaScript number holds exactly (see _exact)
    to_elapsed_ns: int | None = None
    first_elapsed_ns: int | None = None
    last_elapsed_ns: int | None = None

    @classmethod
    def from_result(cls, result: TableRangeResult) -> "TableRangeOut":
        return cls(
            source_id=result.source_id, time_reference_revision=result.time.time_reference_revision, kind=result.time.kind,
            total_row_count=result.total_row_count, row_start=result.row_start, row_end=result.row_end,
            row_count=result.row_end - result.row_start, from_elapsed_ns=_exact(result.from_elapsed_ns), to_elapsed_ns=_exact(result.to_elapsed_ns),
            first_elapsed_ns=result.first_elapsed_ns, last_elapsed_ns=result.last_elapsed_ns,
        )


class TableNearestOut(_TableTimeBasisOut):
    status: Literal["found", "outside_range", "no_rows"]
    row: int | None = None
    elapsed_ns: int | None = None
    requested_elapsed_ns: int | None = None
    coverage_first_elapsed_ns: int | None = None
    coverage_last_elapsed_ns: int | None = None

    @classmethod
    def from_result(cls, result: TableNearestResult) -> "TableNearestOut":
        return cls(
            source_id=result.source_id, time_reference_revision=result.time.time_reference_revision, kind=result.time.kind,
            total_row_count=result.total_row_count, status=result.status, row=result.row, elapsed_ns=result.elapsed_ns,
            requested_elapsed_ns=_exact(result.requested_elapsed_ns), coverage_first_elapsed_ns=result.coverage_first_elapsed_ns,
            coverage_last_elapsed_ns=result.coverage_last_elapsed_ns,
        )
