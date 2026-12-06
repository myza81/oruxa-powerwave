"""Table time resolution (Table Page Redesign, Slice S4): turn a time a user typed -- in the table's OWN authoritative time basis -- into native
row bounds or a nearest native row, by binary search on the recording's native time axis.

This is an ADDITIVE service over the S3 authority (`app.services.table_data_service`): the same `build_time_info()` decides the table's time
basis, origin, revision and axis profile, and the same `round(elapsed_s x 1e9)` integer-nanosecond key is the timestamp every shown row carries.
So a row that is displayed with a given timestamp is exactly the row this service finds for that timestamp -- there is no second, different rule.
The frontend never has to retrieve the timestamp array to filter or navigate.

What it does NOT do, by owner decision (DEC-221 Amendment 5): no interpolation, no synthetic row, no boundary substitution, no downsampling, no
resampling, no change to a recorded value or timestamp, no Waveform offset / t0 / cursor, and no cross-recording alignment. Nearest-sample
resolution is a NAVIGATION aid only; it never populates, substitutes or aligns data.

Time bases (the table's own, O-7 revised):
  absolute     the caller sends an instant (whole epoch seconds + 0..999,999,999 ns); the elapsed time is `instant - origin`, computed in Python
               integers (exact, no floating-point epoch). The browser turns the wall-clock text the user typed into that instant in the shared
               display timezone (DEC-122); the timezone is never handled here.
  elapsed      the caller sends integer nanoseconds since the recording's own origin.
  time_of_day  the caller sends nanoseconds after midnight. A clock time repeats every 24 h, so the native occurrence is the one inside the
               recording's own elapsed extent: exactly one -> used (a recording that crosses midnight keeps its native chronology); none -> the
               time does not occur in this recording; more than one -> genuinely ambiguous, reported, never chosen arbitrarily. No calendar date
               is ever manufactured.
A specification of another kind than the table's basis is refused (`table_time_basis_mismatch`): an absolute time is never reinterpreted as
elapsed time or the reverse.

Safe handling of an unusable axis: the lookup is a binary search, which is only valid on a non-decreasing axis. The recording-wide profile
(computed once per recording and revision, shared with the S3 window service) says whether the integer-nanosecond axis is non-decreasing; if it
is not, the operation is refused with `table_time_axis_not_ordered` rather than answered from an unsorted array. Equal consecutive timestamps
(duplicates) are allowed: the inclusive range keeps every duplicate row, and a nearest lookup returns the FIRST row of the chosen timestamp. An
axis that cannot be carried exactly (non-finite, or beyond ~104 days) is refused by the shared profile with `unsupported_time_axis`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import numpy as np

from app.domain.source import ActiveSource
from app.services.errors import (
    InvalidTableTimeRangeError,
    InvalidTableWindowError,
    TableTimeAmbiguousError,
    TableTimeAxisNotOrderedError,
    TableTimeBasisMismatchError,
    TableTimeOutsideCoverageError,
    TableTimeReferenceChangedError,
)
from app.services.table_data_service import (
    TIME_KIND_ABSOLUTE,
    TIME_KIND_ELAPSED,
    TableTimeInfo,
    build_time_info,
)

NS_PER_SECOND = 1_000_000_000
NS_PER_DAY = 86_400 * NS_PER_SECOND


@dataclass(frozen=True, slots=True)
class TableTimeSpec:
    """A time the user chose, in ONE of the table's possible bases. Only the fields of `kind` are used."""

    kind: str
    epoch_s: int | None = None
    frac_ns: int | None = None
    time_of_day_ns: int | None = None
    elapsed_ns: int | None = None


@dataclass(slots=True)
class TableRangeResult:
    source_id: str
    time: TableTimeInfo
    total_row_count: int
    row_start: int            # first native row in the interval (inclusive)
    row_end: int              # one past the last native row in the interval (exclusive); row_end == row_start when no sample lies inside
    from_elapsed_ns: int
    to_elapsed_ns: int
    first_elapsed_ns: int | None   # the native timestamps of the first and last row INSIDE the interval (None when it holds no sample)
    last_elapsed_ns: int | None


@dataclass(slots=True)
class TableNearestResult:
    source_id: str
    time: TableTimeInfo
    total_row_count: int
    status: Literal["found", "outside_range", "no_rows"]
    row: int | None
    elapsed_ns: int | None
    requested_elapsed_ns: int | None
    coverage_first_elapsed_ns: int | None   # the native timestamps of the first and last row of the CURRENT (filtered) row bounds
    coverage_last_elapsed_ns: int | None


# ---- Binary search on the native integer-nanosecond axis --------------------------------------------------------------------------------


def _ns_at(time_seconds: np.ndarray, index: int) -> int:
    """The integer-nanosecond key of native row `index` -- the same `rint(t x 1e9)` `_elapsed_ns_array` applies to a whole array."""
    return int(np.rint(np.float64(time_seconds[index]) * 1e9))


def _lower_bound(time_seconds: np.ndarray, lo: int, hi: int, value: int) -> int:
    """The first row in [lo, hi) whose timestamp is >= value (hi when there is none). Valid because the axis was verified non-decreasing."""
    while lo < hi:
        mid = (lo + hi) // 2
        if _ns_at(time_seconds, mid) < value:
            lo = mid + 1
        else:
            hi = mid
    return lo


def _upper_bound(time_seconds: np.ndarray, lo: int, hi: int, value: int) -> int:
    """The first row in [lo, hi) whose timestamp is > value (hi when there is none)."""
    while lo < hi:
        mid = (lo + hi) // 2
        if _ns_at(time_seconds, mid) <= value:
            lo = mid + 1
        else:
            hi = mid
    return lo


# ---- The table's time basis and a user-chosen time ---------------------------------------------------------------------------------------


def _prepare(active: ActiveSource, expected_revision: int | None) -> tuple[TableTimeInfo, np.ndarray, int]:
    info = build_time_info(active)            # raises UnsupportedTimeAxisError for an axis that cannot be carried exactly
    if expected_revision is not None and expected_revision != info.time_reference_revision:
        raise TableTimeReferenceChangedError(
            "This recording's time reference changed after the time was entered; enter the time again."
        )
    if not info.profile.monotonic:
        raise TableTimeAxisNotOrderedError(
            "This recording's native timestamps are not in increasing order, so a time range or Go to Time cannot be resolved reliably."
        )
    frame = active.record.waveform_data
    return info, frame["time"].to_numpy(), int(frame.shape[0])


def _require_basis(info: TableTimeInfo, spec: TableTimeSpec, label: str) -> None:
    if spec.kind != info.kind:
        raise TableTimeBasisMismatchError(
            f"{label} was given as {spec.kind.replace('_', ' ')} time, but this table's time basis is {info.kind.replace('_', ' ')}."
        )


def _clock_occurrences(origin_ns: int, lowest: int, highest: int, clock_ns: int) -> list[int]:
    """The native elapsed times in [lowest, highest] at which a Time-of-Day clock value occurs (at most two are returned: the caller only needs
    to know none / one / several). The recording's clock at elapsed time `e` is `(origin_ns + e) mod 24 h`, so the occurrences are 24 h apart."""
    first = lowest + ((clock_ns - origin_ns - lowest) % NS_PER_DAY)
    found: list[int] = []
    candidate = first
    while candidate <= highest and len(found) < 2:
        found.append(candidate)
        candidate += NS_PER_DAY
    return found


def _resolve_elapsed(info: TableTimeInfo, spec: TableTimeSpec, label: str, *, within: tuple[int, int] | None, strict_clock: bool) -> int | None:
    """-> the elapsed nanoseconds of a user-chosen time in the table's own basis.

    Absolute and elapsed times always resolve (they may lie outside the recording, which the caller reports). A Time-of-Day value resolves
    only to its single native occurrence inside `within` (the recording's extent, or the currently displayed coverage): no occurrence ->
    `None` when `strict_clock` is False (a Go to Time outside the coverage), otherwise a `table_time_outside_coverage` error; several occurrences
    -> `table_time_ambiguous`.
    """
    _require_basis(info, spec, label)
    if info.kind == TIME_KIND_ABSOLUTE:
        return (int(spec.epoch_s) - int(info.origin_epoch_s)) * NS_PER_SECOND + int(spec.frac_ns or 0) - int(info.origin_frac_ns or 0)
    if info.kind == TIME_KIND_ELAPSED:
        return int(spec.elapsed_ns)
    lowest, highest = within if within is not None else (info.profile.elapsed_ns_min, info.profile.elapsed_ns_max)
    found = [] if lowest is None or highest is None else _clock_occurrences(info.origin_time_of_day_ns or 0, lowest, highest, int(spec.time_of_day_ns))
    if len(found) > 1:
        raise TableTimeAmbiguousError(
            f"{label}: this clock time occurs more than once in the recording, so the intended occurrence cannot be determined."
        )
    if not found:
        if strict_clock:
            raise TableTimeOutsideCoverageError(f"{label}: this clock time does not occur within the recording's time of day coverage.")
        return None
    return found[0]


# ---- Operations ------------------------------------------------------------------------------------------------------------------------


def resolve_table_range(
    active: ActiveSource, *, start: TableTimeSpec | None, end: TableTimeSpec | None, expected_time_reference_revision: int | None = None
) -> TableRangeResult:
    """The native rows with `start <= timestamp <= end` (inclusive), as the half-open row interval [row_start, row_end).

    Both bounds are required in S4. A bound may lie outside the recording (the interval then simply overlaps it partly, or not at all). From
    greater than To is an error and is never swapped; From equal to To selects the native samples at exactly that instant (none when no
    sample lies there). Nothing is interpolated or added: an interval between two samples holds none.
    """
    if start is None or end is None:
        raise InvalidTableTimeRangeError("Both a From and a To time are required.")
    info, time_seconds, total = _prepare(active, expected_time_reference_revision)
    from_ns = _resolve_elapsed(info, start, "From", within=None, strict_clock=True)
    to_ns = _resolve_elapsed(info, end, "To", within=None, strict_clock=True)
    assert from_ns is not None and to_ns is not None
    if from_ns > to_ns:
        raise InvalidTableTimeRangeError("From is later than To. Enter the earlier time in From and the later time in To.")
    row_start = _lower_bound(time_seconds, 0, total, from_ns)
    row_end = max(row_start, _upper_bound(time_seconds, row_start, total, to_ns))
    return TableRangeResult(
        source_id=active.metadata.source_id,
        time=info,
        total_row_count=total,
        row_start=row_start,
        row_end=row_end,
        from_elapsed_ns=from_ns,
        to_elapsed_ns=to_ns,
        first_elapsed_ns=_ns_at(time_seconds, row_start) if row_end > row_start else None,
        last_elapsed_ns=_ns_at(time_seconds, row_end - 1) if row_end > row_start else None,
    )


def resolve_table_nearest(
    active: ActiveSource,
    *,
    target: TableTimeSpec | None,
    row_start: int = 0,
    row_end: int | None = None,
    expected_time_reference_revision: int | None = None,
) -> TableNearestResult:
    """The native row nearest `target` among rows [row_start, row_end) -- the table's current (possibly filtered) rows.

    A target outside the rows' own time coverage (before the first or after the last row's timestamp) is NOT answered with the nearest edge:
    the status is `outside_range` and no row is chosen, so the caller leaves the table where it is and says so. Inside the coverage the
    nearest native timestamp wins; an equally near pair resolves to the EARLIER sample, and a timestamp shared by several rows resolves to
    the first of them. The result is a position only: it changes no filter, no value and no other table.
    """
    if target is None:
        raise InvalidTableTimeRangeError("A time is required.")
    info, time_seconds, total = _prepare(active, expected_time_reference_revision)
    end = total if row_end is None else row_end
    if row_start < 0 or end > total or row_start > end:
        raise InvalidTableWindowError(f"The row bounds [{row_start}, {end}) do not lie within the recording's {total} rows.")
    if end == row_start:
        return TableNearestResult(active.metadata.source_id, info, total, "no_rows", None, None, None, None, None)

    first_ns = _ns_at(time_seconds, row_start)
    last_ns = _ns_at(time_seconds, end - 1)
    wanted = _resolve_elapsed(info, target, "The time", within=(first_ns, last_ns), strict_clock=False)
    if wanted is None or wanted < first_ns or wanted > last_ns:
        return TableNearestResult(active.metadata.source_id, info, total, "outside_range", None, None, wanted, first_ns, last_ns)

    after = _lower_bound(time_seconds, row_start, end, wanted)          # first row at or after the target; exists because wanted <= last_ns
    chosen_ns = _ns_at(time_seconds, after)
    if chosen_ns != wanted and after > row_start:
        before_ns = _ns_at(time_seconds, after - 1)
        if wanted - before_ns <= chosen_ns - wanted:                       # a tie goes to the earlier native sample
            chosen_ns = before_ns
    row = _lower_bound(time_seconds, row_start, end, chosen_ns)         # the first of any rows sharing that timestamp
    return TableNearestResult(active.metadata.source_id, info, total, "found", row, chosen_ns, wanted, first_ns, last_ns)
