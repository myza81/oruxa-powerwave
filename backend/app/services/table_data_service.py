"""Table data service (Table Page Redesign, Slice S3): full-resolution, selected-column, windowed access to one recording's own native
samples, for the standalone Table page.

This service is the authoritative retrieval behind the Table page and Split View. It replaced the legacy Canonical Table View endpoint
(`GET .../sources/{id}/table`, retired by LTR-3). It reads the one authority -- `ActiveSource.record.waveform_data`, one shared `time`
column plus one column per channel -- and copies nothing of it.

What the backend owns here (and the frontend must never re-derive):
  * the native sample values, exactly as stored (no decimation, no interpolation, no averaging, no forward fill, no Per-Unit or CT/VT
    presentation, no Waveform alignment offset or t0);
  * the native row order and the total native row count;
  * each row's native timestamp, as an EXACT integer number of nanoseconds since the recording's own origin (`elapsed_ns`), plus the
    origin itself as separate integers (`origin_epoch_s`, `origin_frac_ns`) -- never one float epoch, so no precision is lost on the way
    to the browser (a JavaScript double holds integers exactly only up to 2**53, and an absolute epoch in nanoseconds is ~1.7e18);
  * the time basis, from the one shared timestamp authority (`app.domain.time_reference.source_timestamp_utc` /
    `effective_timing_reference`), and the `time_reference_revision` that changes whenever a user assigns or clears a clock
    interpretation.

Value states (owner decision O-3, 2026-12-05). JSON cannot carry NaN or Infinity, and the service must not invent a classification the
engine does not preserve, so a column carries `values` (a finite number, or `null` where the cell is not a finite number) and a sparse
`exceptions` list of `[row_in_window, state]` pairs saying why a cell is `null`:

    nan       the stored value is Not a Number              -> "NaN"
    pos_inf   the stored value is positive infinity         -> "Inf"
    neg_inf   the stored value is negative infinity         -> "-Inf"
    invalid   not finite, classification unknown            -> "N/A"       (reserved: calculated channels, S8)
    missing   no native sample exists at this row           -> empty cell  (reserved: synchronised tables, S5)

A valid zero is simply the number 0 in `values`. For one independent recording every row has a native sample for every channel, so an
independent recording table only ever produces `nan`, `pos_inf` and `neg_inf`; `invalid` and `missing` belong to the contract so later
slices (calculated channels, synchronised tables) need no redesign.
"""

from __future__ import annotations

import calendar
import math
import threading
import weakref
from dataclasses import dataclass, field
from typing import Literal

import numpy as np

from app.domain.source import ActiveSource
from app.domain.timestamp_ownership import anchor
from app.domain.time_reference import effective_timing_reference, source_timestamp_utc
from app.services.table_calculated import AVAILABLE, CalculatedReadContext, resolve_calculated_column
from app.domain import timing_capability as tcap
from app.services.timing_access import require_operation_for
from app.services.errors import (
    ChannelNotAnalogError,
    ChannelNotDigitalError,
    ChannelNotFoundError,
    DuplicateTableChannelError,
    InvalidTableWindowError,
    UnsupportedTableSignalError,
    UnsupportedTimeAxisError,
)

#: Bounded request size. The rows-per-window and channels-per-request limits keep one response small; the cell budget (rows x channels)
#: bounds the work and the payload of one request whatever the combination. Larger selections are fetched as several requests.
TABLE_WINDOW_DEFAULT_LIMIT = 500
TABLE_WINDOW_MAX_LIMIT = 2000
TABLE_WINDOW_MAX_CHANNELS = 256
TABLE_WINDOW_MAX_CELLS = 250_000

#: A JavaScript number holds every integer up to 2**53 - 1 exactly. Native timestamps are carried as integer nanoseconds, so a time axis whose
#: extent exceeds this (about 104 days at 1 ns resolution) is refused explicitly instead of being sent with silent rounding.
MAX_EXACT_NS = 2**53 - 1

TIME_KIND_ABSOLUTE = "absolute"
TIME_KIND_TIME_OF_DAY = "time_of_day"
TIME_KIND_ELAPSED = "elapsed"

ELAPSED_CLOCK_UNVERIFIED = "clock_unverified"
ELAPSED_NO_CLOCK = "no_clock_reference"

STATE_NAN = "nan"
STATE_POS_INF = "pos_inf"
STATE_NEG_INF = "neg_inf"
STATE_INVALID = "invalid"
STATE_MISSING = "missing"

SignalKind = Literal["analog", "digital", "calculated"]


@dataclass(frozen=True, slots=True)
class TableSignalRequest:
    kind: str
    name: str
    #: A `calculated` column is identified by the calculated channel's id (names are not unique keys and never identify a result); `name` is informational.
    calculated_channel_id: str | None = None
    #: The result revision the caller expects (optional): a different current revision answers the column as unavailable, never with other values.
    expected_result_revision: str | None = None


@dataclass(slots=True)
class TableColumnData:
    kind: str
    name: str
    unit: str | None
    values: list
    exceptions: list[tuple[int, str]] = field(default_factory=list)
    #: S8, calculated columns only. `availability` is `available` for every raw column; a `stale` or `unavailable` result carries NO values.
    availability: str = "available"
    reason: str | None = None
    message: str | None = None
    calculated_channel_id: str | None = None
    result_revision: str | None = None
    qualifier: str | None = None


@dataclass(frozen=True, slots=True)
class TableTimeProfile:
    """What the whole native time axis of one recording looks like. Computed once per (recording, time-reference revision) and cached."""

    row_count: int
    elapsed_ns_min: int | None
    elapsed_ns_max: int | None
    monotonic: bool
    has_duplicate_timestamps: bool
    min_step_ns: int | None
    fraction_digits_exact: int


@dataclass(slots=True)
class TableTimeInfo:
    kind: str
    time_basis: str | None
    time_reference_revision: int
    elapsed_reason: str | None
    origin_epoch_s: int | None
    origin_frac_ns: int | None
    origin_time_of_day_ns: int | None
    profile: TableTimeProfile


@dataclass(slots=True)
class TableWindowResult:
    source_id: str
    offset: int
    limit: int
    returned_row_count: int
    total_row_count: int
    time: TableTimeInfo
    elapsed_ns: list[int] | None
    columns: list[TableColumnData]


# ---- The native time axis ---------------------------------------------------------------------------------------------------------


def _elapsed_ns_array(time_seconds: np.ndarray) -> np.ndarray:
    """Native elapsed seconds -> integer nanoseconds, the same `round(elapsed_s * 1e9)` the approved coincidence key (D4 / O-1) uses. The
    caller has already checked that every value is finite and inside the exactly representable range."""
    return np.rint(np.asarray(time_seconds, dtype=np.float64) * 1e9).astype(np.int64)


def _time_origin(active: ActiveSource) -> tuple[str, str | None, int | None, int | None, int | None]:
    """(kind, elapsed_reason, origin_epoch_s, origin_frac_ns, origin_time_of_day_ns), decided by the one rule the Table's time column label has
    always followed (formerly `table_service._time_column_label`, retired by LTR-3) -- never a second, different rule.

    absolute      a canonical UTC start instant exists (verified basis, source-timezone policy, or a user-assigned interpretation): the
                  origin is that instant, as whole epoch seconds plus a 0..999,999,999 ns remainder (the stored start has microsecond
                  resolution). The frontend converts it to the display timezone (DEC-122 / DEC-220 Amendment 1).
    time_of_day   a date-neutral clock reference only; never combined with a calendar date.
    elapsed       neither: seconds since the recording's own native origin. A recorder clock whose time basis is unverified is NOT
                  shown as an absolute time (no date or timezone is manufactured); `elapsed_reason` says which case it is.
    """
    metadata = active.metadata
    if effective_timing_reference(metadata) == "absolute":
        instant = source_timestamp_utc(metadata, "start_time")
        if instant is not None:
            return TIME_KIND_ABSOLUTE, None, calendar.timegm(instant.utctimetuple()), instant.microsecond * 1000, None
    if metadata.timing_reference == "time_of_day" and metadata.time_of_day_reference_seconds is not None:
        return TIME_KIND_TIME_OF_DAY, None, None, None, int(round(metadata.time_of_day_reference_seconds * 1e9))
    reason = ELAPSED_CLOCK_UNVERIFIED if metadata.start_time is not None else ELAPSED_NO_CLOCK
    return TIME_KIND_ELAPSED, reason, None, None, None


def _fraction_digits_exact(elapsed_ns: np.ndarray, base_ns: int) -> int:
    """The fewest fractional-second digits (0..9) at which EVERY native timestamp (origin + elapsed) is written exactly. A common decimal
    factor of all the nanosecond values is a common factor of their gcd, so one gcd pass decides it."""
    if elapsed_ns.size == 0:
        return 0
    shifted = np.abs(elapsed_ns + np.int64(base_ns % 1_000_000_000))
    divisor = math.gcd(int(np.gcd.reduce(shifted)), 1_000_000_000)
    for digits in range(0, 10):
        if divisor % (10 ** (9 - digits)) == 0:
            return digits
    return 9


def _compute_profile(time_seconds: np.ndarray, base_ns: int) -> TableTimeProfile:
    row_count = int(time_seconds.shape[0])
    if row_count == 0:
        return TableTimeProfile(0, None, None, True, False, None, 0)
    if not bool(np.isfinite(time_seconds).all()):
        raise UnsupportedTimeAxisError("The recording's native time axis contains non-finite values; its timestamps cannot be shown exactly.")
    largest = float(np.max(np.abs(time_seconds))) * 1e9
    if largest > MAX_EXACT_NS:
        raise UnsupportedTimeAxisError(
            "The recording's native time axis spans more than the exactly representable integer-nanosecond range (about 104 days); "
            "its timestamps cannot be shown exactly."
        )
    elapsed = _elapsed_ns_array(time_seconds)
    steps = np.diff(elapsed)
    positive = steps[steps > 0]
    return TableTimeProfile(
        row_count=row_count,
        elapsed_ns_min=int(elapsed.min()),
        elapsed_ns_max=int(elapsed.max()),
        monotonic=bool((steps >= 0).all()),
        has_duplicate_timestamps=bool((steps == 0).any()),
        min_step_ns=int(positive.min()) if positive.size else None,
        fraction_digits_exact=_fraction_digits_exact(elapsed, base_ns),
    )


# One entry per live recording, keyed by the identity of its DataFrame; a weak reference proves the entry still belongs to that very frame
# (an id can be reused after a garbage collection), and a removed recording's entry is dropped on the next insertion. Since S9-1 an entry also records the
# read-only array that owns the frame's `time` column (token and weak reference): it is served only while that very array is still the frame's, and still
# read-only (DEC-015; app.domain.timestamp_ownership).
_PROFILE_CACHE: dict[int, tuple[weakref.ref, tuple, TableTimeProfile, tuple, weakref.ref]] = {}   # frame ref, key, profile, owner token, owner ref
_PROFILE_CACHE_MAX = 64
# Request threads (the independent Table services, the Table time services and the synchronised-table service) all read, insert into and PRUNE the dict above,
# and the pruning iterates it: without a lock another thread's insertion makes that iteration fail ("dictionary changed size during iteration"). One plain
# lock guards every access to the dict. It is a LEAF lock -- nothing else is acquired while it is held, so no lock ordering exists to get wrong -- and it is
# never held across the profile computation (one pass over a time axis), so a cold profile of one recording does not delay a lookup of another. Two threads that
# miss on the same recording may both compute its profile; the computation is pure and the results are equal, and the later insertion simply replaces the earlier.
_PROFILE_LOCK = threading.Lock()


def _profile_for(active: ActiveSource, base_ns: int, revision_key: tuple) -> TableTimeProfile:
    """The axis profile of `active`'s recording: from the cache iff the entry belongs to this very frame AND to the very array that owns its `time` column,
    that array is still READ-ONLY (it was frozen at registration, DEC-015 / S9-1) and the view is unchanged; otherwise computed afresh from the live array.
    A frame whose `time` owner was replaced (`df["time"] = ...`, an in-place sort or replace, a block consolidation) or is writable can change under an
    unchanged frame identity, so it is neither served from nor admitted to the cache -- the profile is still computed and returned, exactly as without a cache."""
    frame = active.record.waveform_data
    key = (revision_key, base_ns, int(frame.shape[0]))
    time_view = frame["time"].to_numpy()
    anchored = anchor(time_view)                              # None: no ndarray owner, or a writable owner -> not cacheable
    if anchored is not None:
        with _PROFILE_LOCK:
            entry = _PROFILE_CACHE.get(id(frame))
            if entry is not None and entry[0]() is frame and entry[1] == key and entry[3] == anchored[1] and entry[4]() is anchored[0]:
                return entry[2]
    profile = _compute_profile(time_view, base_ns)
    if anchored is None:
        return profile
    # Admit only a profile of a state that did not move while it was computed: the live owner is read again and must be the same, still read-only, object.
    again = anchor(frame["time"].to_numpy())
    if again is None or again[0] is not anchored[0] or again[1] != anchored[1]:
        return profile
    with _PROFILE_LOCK:
        for stale in [k for k, (ref, _, _, _, owner_ref) in _PROFILE_CACHE.items() if ref() is None or owner_ref() is None]:
            _PROFILE_CACHE.pop(stale, None)
        if len(_PROFILE_CACHE) >= _PROFILE_CACHE_MAX:
            _PROFILE_CACHE.pop(next(iter(_PROFILE_CACHE)), None)
        _PROFILE_CACHE[id(frame)] = (weakref.ref(frame), key, profile, anchored[1], weakref.ref(anchored[0]))
    return profile


def build_time_info(active: ActiveSource) -> TableTimeInfo:
    require_operation_for(active, tcap.OP_TABLE_TIME_AXIS)  # D3-S1: fail closed; an index display arrives with D3-S3
    kind, reason, epoch_s, frac_ns, tod_ns = _time_origin(active)
    base_ns = frac_ns if kind == TIME_KIND_ABSOLUTE else (tod_ns or 0) if kind == TIME_KIND_TIME_OF_DAY else 0
    metadata = active.metadata
    revision_key = (metadata.time_reference_revision, kind, epoch_s, frac_ns, tod_ns)
    profile = _profile_for(active, base_ns or 0, revision_key)
    basis = metadata.time_basis
    return TableTimeInfo(
        kind=kind,
        time_basis=basis.value if basis is not None else None,
        time_reference_revision=metadata.time_reference_revision,
        elapsed_reason=reason,
        origin_epoch_s=epoch_s,
        origin_frac_ns=frac_ns,
        origin_time_of_day_ns=tod_ns,
        profile=profile,
    )


# ---- Column values ----------------------------------------------------------------------------------------------------------------


def _resolve_signal(active: ActiveSource, request: TableSignalRequest) -> tuple[str, str | None]:
    """-> (kind, unit). A raw analog or digital channel of THIS recording is keyed by the channel's own name inside this recording (the recording is
    identified by the URL), never a displayed or renamed name. A calculated column is resolved separately, by its id (`_calculated_column`)."""
    if request.kind == "calculated":
        raise UnsupportedTableSignalError(
            f"Calculated channel '{request.name}' cannot be shown in this table: no calculated-channel context is available."
        )
    analog = {ch.name: ch for ch in active.metadata.analog_channels}
    digital = {ch.name: ch for ch in active.metadata.digital_channels}
    if request.kind == "analog":
        if request.name in analog:
            return "analog", analog[request.name].unit
        if request.name in digital:
            raise ChannelNotAnalogError(f"Channel '{request.name}' is a digital channel, not an analog one.")
    else:
        if request.name in digital:
            return "digital", None
        if request.name in analog:
            raise ChannelNotDigitalError(f"Channel '{request.name}' is an analog channel, not a digital one.")
    raise ChannelNotFoundError(f"No {request.kind} channel named '{request.name}' on this source.")


def _column_data(kind: str, name: str, unit: str | None, window: np.ndarray) -> TableColumnData:
    as_float = window.astype(np.float64, copy=False)
    finite = np.isfinite(as_float)
    exceptions: list[tuple[int, str]] = []
    if finite.all():
        values = window.astype(np.int64).tolist() if kind == "digital" else as_float.tolist()
        return TableColumnData(kind, name, unit, values, exceptions)
    bad = np.flatnonzero(~finite)
    for index in bad.tolist():
        value = as_float[index]
        exceptions.append((index, STATE_NAN if math.isnan(value) else STATE_POS_INF if value > 0 else STATE_NEG_INF))
    if kind == "digital":
        values = np.where(finite, as_float, 0.0).astype(np.int64).tolist()
    else:
        values = as_float.tolist()
    for index in bad.tolist():
        values[index] = None
    return TableColumnData(kind, name, unit, values, exceptions)


def _calculated_column(
    ctx: CalculatedReadContext, active: ActiveSource, request: TableSignalRequest, native_time: np.ndarray, start: int, stop: int, memo: dict,
) -> TableColumnData:
    """One calculated column of this recording's table: the retained result's own slice (no recalculation), or an explicit state without values."""
    if not request.calculated_channel_id:
        raise InvalidTableWindowError(f"Calculated column '{request.name}' needs its calculated_channel_id.")
    resolution = resolve_calculated_column(
        ctx, calculated_channel_id=request.calculated_channel_id, reference_source_id=active.metadata.source_id, native_time=native_time,
        expected_revision=request.expected_result_revision, memo=memo,
    )
    if resolution.state != AVAILABLE:
        return TableColumnData(
            "calculated", request.name, None, [], [], resolution.state, resolution.reason, resolution.message, resolution.channel_id,
            resolution.revision, None,
        )
    channel = resolution.channel
    data = _column_data("calculated", request.name, channel.unit, np.asarray(channel.values)[start:stop])
    data.calculated_channel_id = resolution.channel_id
    data.result_revision = resolution.revision
    data.qualifier = resolution.qualifier
    return data


def fetch_table_window(
    active: ActiveSource,
    *,
    channels: list[TableSignalRequest],
    offset: int,
    limit: int,
    include_timestamps: bool = True,
    calculated: CalculatedReadContext | None = None,
) -> TableWindowResult:
    """`waveform_data.iloc[offset:offset+limit]` of the requested channels only, plus (optionally) the native timestamps of those rows.

    An offset at or beyond the last row is not an error: it returns an empty window (the convention the existing Table endpoint already
    established). Nothing here mutates the recording; the slices are read-only views converted to Python values for the window only.
    """
    if offset < 0:
        raise InvalidTableWindowError("offset must not be negative.")
    if limit < 1 or limit > TABLE_WINDOW_MAX_LIMIT:
        raise InvalidTableWindowError(f"limit must be between 1 and {TABLE_WINDOW_MAX_LIMIT}.")
    if len(channels) > TABLE_WINDOW_MAX_CHANNELS:
        raise InvalidTableWindowError(f"At most {TABLE_WINDOW_MAX_CHANNELS} channels can be requested at once.")
    if limit * len(channels) > TABLE_WINDOW_MAX_CELLS:
        raise InvalidTableWindowError(
            f"The request covers more than {TABLE_WINDOW_MAX_CELLS} cells ({limit} rows x {len(channels)} channels); request fewer rows or channels."
        )
    seen: set[tuple[str, str]] = set()
    for request in channels:
        identity = (request.kind, request.calculated_channel_id or "") if request.kind == "calculated" else (request.kind, request.name)
        if identity in seen:
            raise DuplicateTableChannelError(f"Channel '{request.name}' ({request.kind}) was requested more than once.")
        seen.add(identity)
    resolved = [
        (request, "calculated", None) if request.kind == "calculated" and calculated is not None else (request, *_resolve_signal(active, request))
        for request in channels
    ]

    frame = active.record.waveform_data
    time_info = build_time_info(active)
    total = int(frame.shape[0])
    start = min(offset, total)
    stop = min(start + limit, total)

    elapsed_ns: list[int] | None = None
    if include_timestamps:
        elapsed_ns = _elapsed_ns_array(frame["time"].to_numpy()[start:stop]).tolist()

    columns: list[TableColumnData] = []
    memo: dict = {}
    native_time = frame["time"].to_numpy() if calculated is not None and any(r.kind == "calculated" for r in channels) else None
    for request, kind, unit in resolved:
        if kind == "calculated":
            columns.append(_calculated_column(calculated, active, request, native_time, start, stop, memo))
            continue
        if request.name not in frame.columns:
            raise ChannelNotFoundError(f"The recording holds no sample column for channel '{request.name}'.")
        columns.append(_column_data(kind, request.name, unit, frame[request.name].to_numpy()[start:stop]))

    return TableWindowResult(
        source_id=active.metadata.source_id,
        offset=offset,
        limit=limit,
        returned_row_count=stop - start,
        total_row_count=total,
        time=time_info,
        elapsed_ns=elapsed_ns,
        columns=columns,
    )
