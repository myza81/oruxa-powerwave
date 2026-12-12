"""Synchronised tables (Table Page Redesign S5a-1): the backend service of ONE synchronised table -- the union timeline of an authoritative Time
Group's participating recordings, windows of it, inclusive time ranges on it and nearest-row navigation on it.

The S3 / S4 services answer these questions for ONE recording; this one answers them for a group, REUSING (never re-deriving) the same
authorities: the canonical key is the S3 key (`round(elapsed_s x 1e9)` plus the recording's origin from `table_data_service._time_origin`),
transported exactly as S3 / S4 do -- the group's origin in the split integer form and every key as a SIGNED integer number of nanoseconds
relative to it (`elapsed_ns`), so the existing frontend formatter works unchanged; a time the user chose is resolved by the S4
`_resolve_elapsed` in the table's own basis; a column's values and non-finite states are the S3 ones, plus `missing`.

What it does NOT do (owner decisions, DEC-221 Amendments 8-9): no interpolation, resampling, nearest-sample substitution, averaging or
timestamp shifting; no tolerance (two rows share a union row exactly when their canonical keys are equal integers); no dense value matrix;
no Waveform manual alignment, event t0, cursor or viewport; no calculated channels (S8); no change to any stored value or to any independent
table. An axis that cannot be carried exactly is REFUSED, never truncated.

Layers: `table_sync_eligibility` (the two gates and the tokens) -> `table_sync_cache` (the bounded cache) -> `table_sync_union` (the O3 index).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from app.config import TableSyncLimits
from app.services.errors import (
    InvalidTableTimeRangeError,
    InvalidTableWindowError,
    TableGroupNotSynchronisableError,
    TableGroupParticipantInvalidError,
    TableGroupRevisionChangedError,
    DuplicateTableChannelError,
    UnsupportedTableSignalError,
)
from app.services.table_calculated import AVAILABLE, CalculatedReadContext, resolve_calculated_column
from app.services.table_data_service import (
    STATE_MISSING,
    STATE_NAN,
    STATE_NEG_INF,
    STATE_POS_INF,
    TABLE_WINDOW_MAX_CELLS,
    TABLE_WINDOW_MAX_CHANNELS,
    TABLE_WINDOW_MAX_LIMIT,
    TIME_KIND_ABSOLUTE,
    TableSignalRequest,
    TableTimeInfo,
    TableTimeProfile,
    _elapsed_ns_array,
    _resolve_signal,
)
from app.services.table_sync_cache import Lease, PreparedInfo, TableSyncRuntime
from app.services.table_sync_eligibility import (
    NS_PER_SECOND,
    Evaluation,
    evaluate_group,
    resolve_group,
    validate_participants,
)
from app.services.table_sync_union import UnionIndex
from app.services.table_time_service import TableTimeSpec, _resolve_elapsed
from app.services.workspace_registry import WorkspaceRegistry

#: Bytes of a retained key (int64) and of a coincidence entry (int64 key + int32 multiplicity + int64 running surplus): the admission estimates.
_KEY_BYTES = 8
_COINCIDENCE_BYTES = 8 + 4 + 8
#: The running-surplus array has one more element than there are shared keys, and every array has a header: a fixed allowance keeps the estimate an upper bound.
_FIXED_OVERHEAD_BYTES = 4096


@dataclass(frozen=True, slots=True)
class SyncColumnRequest:
    source_id: str
    kind: str
    name: str
    #: S8: a `calculated` column belongs to its reference recording (`source_id`) and is identified by the calculated channel's id.
    calculated_channel_id: str | None = None
    expected_result_revision: str | None = None


@dataclass(slots=True)
class SyncColumnData:
    source_id: str
    kind: str
    name: str
    unit: str | None
    values: list
    exceptions: list[tuple[int, str]] = field(default_factory=list)
    #: S8, calculated columns only (a raw column is always `available`). A `stale` or `unavailable` result carries NO values.
    availability: str = "available"
    reason: str | None = None
    message: str | None = None
    calculated_channel_id: str | None = None
    result_revision: str | None = None
    qualifier: str | None = None


@dataclass(slots=True)
class SyncParticipantInfo:
    source_id: str
    native_row_count: int
    fraction_digits_exact: int               # the recording's OWN resolution (never finer than what it recorded)
    origin_offset_ns: int | None             # its origin relative to the group origin (exact)
    time_basis: str | None
    interpreted_by_user: bool


@dataclass(slots=True)
class SyncTimeline:
    """The union timeline of an eligible group. `time` is the S3-shaped time information (group origin + extent); keys are relative to it."""

    evaluation: Evaluation
    time: TableTimeInfo
    rows: int
    key_min: int
    key_max: int
    coincident_keys: int
    participants: list[SyncParticipantInfo]
    cache_state: str                         # "hit" | "built"
    build_ms: float
    index_bytes: int


@dataclass(slots=True)
class PreparationEstimate:
    """What preparing the union index of an eligible group WOULD ask of the configured limits -- arithmetic on row counts only (no array is read or allocated). It
    is a static check against the configured limits; it says nothing about whether the resources are free at this moment (that is `table_sync_busy`)."""

    participating_native_rows: int
    retained_bytes: int
    working_bytes: int
    max_entry_bytes: int
    working_memory_bytes: int
    within_limits: bool
    limit_reason: str | None


@dataclass(slots=True)
class Assessment:
    """The result of an ASSESSMENT-ONLY eligibility request: the engineering evaluation, per-participant facts that need no union, the preparation estimate, and --
    only when a valid index is ALREADY cached -- its exact timeline (reported without touching the cache)."""

    evaluation: Evaluation
    participants: list[SyncParticipantInfo]
    estimate: PreparationEstimate | None
    prepared: SyncTimeline | None


@dataclass(slots=True)
class SyncWindowResult:
    timeline: SyncTimeline
    offset: int
    limit: int
    returned_row_count: int
    elapsed_ns: list[int] | None
    row_ids: list[str] | None
    native_indices: dict[str, list[int | None]] | None
    columns: list[SyncColumnData]


@dataclass(slots=True)
class SyncRangeResult:
    timeline: SyncTimeline
    row_start: int
    row_end: int
    from_key_ns: int
    to_key_ns: int
    first_key_ns: int | None
    last_key_ns: int | None
    first_row_id: str | None
    last_row_id: str | None


@dataclass(slots=True)
class SyncNearestResult:
    timeline: SyncTimeline
    status: str
    row: int | None
    key_ns: int | None
    row_id: str | None
    requested_key_ns: int | None
    coverage_first_key_ns: int | None
    coverage_last_key_ns: int | None


# ---- identity of a union row -----------------------------------------------------------------------------------------------------------------


def row_id_for(kind: str, origin_ns: int, key_ns: int) -> str:
    """A deterministic identity of a union row that does not depend on the group origin (so it survives a group-origin change): the canonical
    absolute key split into whole epoch seconds and a nanosecond remainder (`a:<epoch_s>:<ns 9 digits>`), or the unwrapped time-of-day key
    (`t:<ns>`). No calendar date is ever implied for a time-of-day row."""
    absolute = origin_ns + key_ns
    if kind == TIME_KIND_ABSOLUTE:
        epoch_s, ns = divmod(absolute, NS_PER_SECOND)
        return f"a:{epoch_s}:{ns:09d}"
    return f"t:{absolute}"


# ---- evaluation entry points -----------------------------------------------------------------------------------------------------------------


def evaluate(
    workspace_id: str, group_id: str, participant_ids: list[str], registry: WorkspaceRegistry, limits: TableSyncLimits, *, epoch: int | None = None,
) -> Evaluation:
    """`epoch` is the cache epoch read BEFORE this call (`TableSyncCache.epoch`): the evaluation carries it so that an index is never built from a workspace
    state older than a removal / reset / re-interpretation that happened in between."""
    group, actives = resolve_group(workspace_id, group_id, registry)
    declared = validate_participants(group, participant_ids, limits)
    evaluation = evaluate_group(workspace_id, group, actives, declared)
    evaluation.epoch = epoch
    return evaluation


def check_revision(evaluation: Evaluation, expected_revision: str | None) -> None:
    if expected_revision is not None and expected_revision != evaluation.tokens.revision:
        raise TableGroupRevisionChangedError(
            "The group's recordings, participants or timing changed after they were read; read the group again.",
            tokens=evaluation.tokens.as_dict())


def require_eligible(evaluation: Evaluation) -> None:
    if not evaluation.eligible:
        if evaluation.status == "refused":
            message = "This group cannot be shown as one synchronised table: " + "; ".join(sorted({r.code for r in evaluation.refusals})) + "."
        elif evaluation.status == "single_participant":
            message = "A synchronised table needs at least two participating recordings."
        else:
            message = "This recording has no time relationship to any other recording, so there is nothing to synchronise."
        raise TableGroupNotSynchronisableError(message, status=evaluation.status, refusals=evaluation.refusals, tokens=evaluation.tokens.as_dict())


# ---- the union index -------------------------------------------------------------------------------------------------------------------------


def _relative_keys(evaluation: Evaluation, source_id: str) -> np.ndarray:
    """The recording's canonical keys relative to the group origin: the S3 integer-nanosecond elapsed key plus its exact origin offset (an
    int64 whose magnitude Gate 2 proved is at most 2**53 - 1, so no addition can overflow)."""
    facts = evaluation.members[source_id]
    elapsed = _elapsed_ns_array(facts.active.record.waveform_data["time"].to_numpy())
    return elapsed + np.int64(facts.offset_ns)


def _estimates(evaluation: Evaluation, limits: TableSyncLimits) -> tuple[int, int]:
    """-> (retained, peak) admission estimates in bytes, never an underestimate. Retained: the key arrays plus the coincidence index, whose
    size is bounded by the number of rows that are not in the largest recording (a key shared by k >= 2 recordings uses k - 1 of them)."""
    rows = [int(evaluation.members[sid].active.record.waveform_data.shape[0]) for sid in evaluation.participant_ids]
    total = sum(rows)
    retained = _KEY_BYTES * total + _COINCIDENCE_BYTES * (total - max(rows)) + _FIXED_OVERHEAD_BYTES
    return retained, limits.build_bytes_per_row * total


def _index_key(evaluation: Evaluation) -> tuple:
    return (evaluation.workspace_id, evaluation.page_session, evaluation.group.group_id, evaluation.tokens.participants)


def _index_frames(evaluation: Evaluation) -> tuple:
    return tuple(evaluation.members[sid].active.record.waveform_data for sid in evaluation.participant_ids)


def acquire_index(evaluation: Evaluation, runtime: TableSyncRuntime) -> Lease:
    """A lease on the union index of an ELIGIBLE evaluation: cached by (workspace, page session, group, participant token), built once."""
    participants = evaluation.participant_ids
    frames = _index_frames(evaluation)
    retained, peak = _estimates(evaluation, runtime.limits)
    key = _index_key(evaluation)

    def build() -> tuple[UnionIndex, int]:
        index = UnionIndex([_relative_keys(evaluation, sid) for sid in participants])
        return index, index.nbytes

    return runtime.cache.acquire(key, frames=frames, source_ids=frozenset(participants), retained_estimate=retained, peak_estimate=peak, build=build,
                                 epoch=evaluation.epoch)


def _group_time_info(evaluation: Evaluation, rows: int, key_min: int, key_max: int, digits: int) -> TableTimeInfo:
    origin = evaluation.members[evaluation.group.origin_source_id].active.metadata
    basis = origin.time_basis
    profile = TableTimeProfile(row_count=rows, elapsed_ns_min=key_min, elapsed_ns_max=key_max, monotonic=True, has_duplicate_timestamps=False,
                               min_step_ns=None, fraction_digits_exact=digits)
    return TableTimeInfo(
        kind=evaluation.kind, time_basis=basis.value if basis is not None else None, time_reference_revision=origin.time_reference_revision,
        elapsed_reason=None, origin_epoch_s=evaluation.origin_epoch_s, origin_frac_ns=evaluation.origin_frac_ns,
        origin_time_of_day_ns=evaluation.origin_time_of_day_ns, profile=profile,
    )


def _participant_infos(evaluation: Evaluation) -> list[SyncParticipantInfo]:
    """Per-participant facts that need no union (from the S3 profiles Gate 2 already used)."""
    infos = []
    for sid in evaluation.participant_ids:
        facts = evaluation.members[sid]
        metadata = facts.active.metadata
        basis = metadata.time_basis
        infos.append(SyncParticipantInfo(
            source_id=sid, native_row_count=int(facts.info.profile.row_count), fraction_digits_exact=int(facts.info.profile.fraction_digits_exact),
            origin_offset_ns=facts.offset_ns, time_basis=basis.value if basis is not None else None,
            interpreted_by_user=metadata.time_reference_interpretation is not None,
        ))
    return infos


def _timeline_from(evaluation: Evaluation, *, rows: int, key_min: int, key_max: int, coincident_keys: int, cache_state: str, build_ms: float, index_bytes: int) -> SyncTimeline:
    participants = _participant_infos(evaluation)
    digits = max(p.fraction_digits_exact for p in participants)
    return SyncTimeline(
        evaluation=evaluation, time=_group_time_info(evaluation, rows, key_min, key_max, digits), rows=rows, key_min=key_min, key_max=key_max,
        coincident_keys=coincident_keys, participants=participants, cache_state=cache_state, build_ms=build_ms, index_bytes=index_bytes,
    )


def _timeline(evaluation: Evaluation, lease: Lease) -> SyncTimeline:
    index: UnionIndex = lease.index
    return _timeline_from(evaluation, rows=index.rows, key_min=index.key_min, key_max=index.key_max, coincident_keys=index.coincident_keys,
                          cache_state=lease.state, build_ms=lease.entry.build_ms if lease.state == "built" else 0.0, index_bytes=lease.entry.nbytes)


def estimate_preparation(evaluation: Evaluation, limits: TableSyncLimits) -> PreparationEstimate:
    retained, working = _estimates(evaluation, limits)
    reason = None
    if retained > limits.max_entry_bytes:
        reason = f"the index would retain about {retained // (1024 * 1024)} MiB; the largest that can be kept is {limits.max_entry_mb} MiB"
    elif working > limits.transient_budget_bytes:
        reason = f"preparing it needs about {working // (1024 * 1024)} MiB of working memory; the limit is {limits.transient_budget_mb} MiB"
    rows = sum(int(evaluation.members[sid].active.record.waveform_data.shape[0]) for sid in evaluation.participant_ids)
    return PreparationEstimate(participating_native_rows=rows, retained_bytes=retained, working_bytes=working, max_entry_bytes=limits.max_entry_bytes,
                               working_memory_bytes=limits.transient_budget_bytes, within_limits=reason is None, limit_reason=reason)


def assess(evaluation: Evaluation, runtime: TableSyncRuntime, expected_revision: str | None = None) -> Assessment:
    """ASSESSMENT-ONLY eligibility (DEC-221 Amendment 11, C-8): the engineering evaluation (already done: both gates), the per-participant facts, the preparation
    estimate and -- if a valid index is already cached -- its exact timeline. It never builds, admits, evicts or reserves anything and never touches the LRU order,
    a lease or the hit / miss counters of the union cache (`TableSyncCache.peek`). An ineligible group simply has no estimate and nothing prepared."""
    check_revision(evaluation, expected_revision)
    if not evaluation.eligible:
        return Assessment(evaluation, [], None, None)
    info: PreparedInfo | None = runtime.cache.peek(_index_key(evaluation), frames=_index_frames(evaluation))
    prepared = None if info is None else _timeline_from(
        evaluation, rows=info.rows, key_min=info.key_min, key_max=info.key_max, coincident_keys=info.coincident_keys, cache_state="hit", build_ms=0.0, index_bytes=info.nbytes)
    return Assessment(evaluation, _participant_infos(evaluation), estimate_preparation(evaluation, runtime.limits), prepared)


def read_timeline(evaluation: Evaluation, runtime: TableSyncRuntime, expected_revision: str | None = None) -> SyncTimeline:
    """The union timeline of an eligible group (builds or reuses the cached index). Refuses a stale revision and an ineligible group."""
    check_revision(evaluation, expected_revision)
    require_eligible(evaluation)
    with acquire_index(evaluation, runtime) as lease:
        return _timeline(evaluation, lease)


# ---- window ----------------------------------------------------------------------------------------------------------------------------------


def _sync_column(column: SyncColumnRequest, kind: str, unit: str | None, samples: np.ndarray, native: np.ndarray) -> SyncColumnData:
    """One column of a window: the recording's own sample at each union row where it has one, `missing` where it has none. A present value keeps
    the S3 states (a finite number, or NaN / +Inf / -Inf as `null` plus an exception); a missing cell is `null` plus `missing` and is never
    a zero -- the gather reads index 0 for a missing slot only so that the array operation is total; the result is masked straight away."""
    present = native >= 0
    gathered = samples[np.where(present, native, 0)]
    as_float = gathered.astype(np.float64, copy=False)
    finite = np.isfinite(as_float)
    valid = present & finite
    exceptions: list[tuple[int, str]] = []
    for index in np.flatnonzero(present & ~finite).tolist():
        value = as_float[index]
        exceptions.append((index, STATE_NAN if math.isnan(value) else STATE_POS_INF if value > 0 else STATE_NEG_INF))
    for index in np.flatnonzero(~present).tolist():
        exceptions.append((index, STATE_MISSING))
    exceptions.sort()
    if kind == "digital":
        values = np.where(valid, as_float, 0.0).astype(np.int64).tolist()
    else:
        values = as_float.tolist()
    for index, _state in exceptions:
        values[index] = None
    return SyncColumnData(column.source_id, kind, column.name, unit, values, exceptions)


def fetch_window(
    evaluation: Evaluation, runtime: TableSyncRuntime, *, columns: list[SyncColumnRequest], offset: int, limit: int,
    include_timestamps: bool = True, include_native_indices: bool = True, include_row_ids: bool = False, expected_revision: str | None = None,
    calculated: CalculatedReadContext | None = None,
) -> SyncWindowResult:
    """Union rows [offset, offset + limit) of the requested columns. An offset at or beyond the last row is an empty window, as in S3."""
    if offset < 0:
        raise InvalidTableWindowError("offset must not be negative.")
    if limit < 1 or limit > TABLE_WINDOW_MAX_LIMIT:
        raise InvalidTableWindowError(f"limit must be between 1 and {TABLE_WINDOW_MAX_LIMIT}.")
    if len(columns) > TABLE_WINDOW_MAX_CHANNELS:
        raise InvalidTableWindowError(f"At most {TABLE_WINDOW_MAX_CHANNELS} channels can be requested at once.")
    if limit * len(columns) > TABLE_WINDOW_MAX_CELLS:
        raise InvalidTableWindowError(f"The request covers more than {TABLE_WINDOW_MAX_CELLS} cells; request fewer rows or channels.")
    seen: set[tuple[str, str, str]] = set()
    for column in columns:
        identity = (column.source_id, column.kind, (column.calculated_channel_id or "") if column.kind == "calculated" else column.name)
        if identity in seen:
            raise DuplicateTableChannelError(f"Channel '{column.name}' ({column.kind}) of one recording was requested more than once.")
        seen.add(identity)
        if column.source_id not in evaluation.participant_ids:
            raise TableGroupParticipantInvalidError("A requested column belongs to a recording that is not a declared participant.")
    check_revision(evaluation, expected_revision)
    require_eligible(evaluation)
    resolved = []
    unusable: dict[int, SyncColumnData] = {}
    participants = frozenset(evaluation.participant_ids)
    memo: dict = {}
    for position_in_request, column in enumerate(columns):
        active = evaluation.members[column.source_id].active
        frame = active.record.waveform_data
        if column.kind == "calculated":
            if calculated is None:
                raise UnsupportedTableSignalError(f"Calculated channel '{column.name}' cannot be shown in this table: no calculated-channel context is available.")
            resolution = resolve_calculated_column(
                calculated, calculated_channel_id=column.calculated_channel_id or "", reference_source_id=column.source_id,
                native_time=frame["time"].to_numpy(), participants=participants, expected_revision=column.expected_result_revision, memo=memo,
            )
            if resolution.state != AVAILABLE:
                unusable[position_in_request] = SyncColumnData(
                    column.source_id, "calculated", column.name, None, [], [], resolution.state, resolution.reason, resolution.message,
                    resolution.channel_id, resolution.revision, None)
                continue
            resolved.append((column, "calculated", resolution.channel.unit, np.asarray(resolution.channel.values), resolution))
            continue
        kind, unit = _resolve_signal(active, TableSignalRequest(kind=column.kind, name=column.name))
        if column.name not in frame.columns:
            raise InvalidTableWindowError(f"The recording holds no sample column for channel '{column.name}'.")
        resolved.append((column, kind, unit, frame[column.name].to_numpy(), None))

    with acquire_index(evaluation, runtime) as lease:
        timeline = _timeline(evaluation, lease)
        rows = lease.index.window(min(offset, lease.index.rows), limit)
        position = {sid: i for i, sid in enumerate(evaluation.participant_ids)}
        data = []
        gathered = iter(resolved)
        for position_in_request in range(len(columns)):
            if position_in_request in unusable:
                data.append(unusable[position_in_request])
                continue
            column, kind, unit, samples, resolution = next(gathered)
            one = _sync_column(column, kind, unit, samples, rows.native[position[column.source_id]])
            if resolution is not None:
                one.calculated_channel_id, one.result_revision, one.qualifier = resolution.channel_id, resolution.revision, resolution.qualifier
            data.append(one)
        keys = rows.keys.tolist()
        origin_ns = evaluation.origin_ns
        return SyncWindowResult(
            timeline=timeline, offset=offset, limit=limit, returned_row_count=len(keys),
            elapsed_ns=keys if include_timestamps else None,
            row_ids=[row_id_for(evaluation.kind, origin_ns, k) for k in keys] if include_row_ids else None,
            native_indices=(
                {sid: [None if i < 0 else i for i in rows.native[position[sid]].tolist()] for sid in evaluation.participant_ids}
                if include_native_indices else None),
            columns=data,
        )


# ---- time range and nearest ------------------------------------------------------------------------------------------------------------------


def resolve_range(
    evaluation: Evaluation, runtime: TableSyncRuntime, *, start: TableTimeSpec | None, end: TableTimeSpec | None, expected_revision: str | None = None,
) -> SyncRangeResult:
    """Union rows with `From <= key <= To` (inclusive, exact integer comparison) as the half-open interval [row_start, row_end), in the group's
    own time basis. Both bounds are required; From later than To is refused, never swapped; a bound outside the union simply overlaps it
    partly or not at all. Independent of every individual table's own filter: the union is built from the participants' complete native axes."""
    if start is None or end is None:
        raise InvalidTableTimeRangeError("Both a From and a To time are required.")
    check_revision(evaluation, expected_revision)
    require_eligible(evaluation)
    with acquire_index(evaluation, runtime) as lease:
        timeline = _timeline(evaluation, lease)
        from_ns = _resolve_elapsed(timeline.time, start, "From", within=None, strict_clock=True)
        to_ns = _resolve_elapsed(timeline.time, end, "To", within=None, strict_clock=True)
        assert from_ns is not None and to_ns is not None
        if from_ns > to_ns:
            raise InvalidTableTimeRangeError("From is later than To. Enter the earlier time in From and the later time in To.")
        row_start, row_end = lease.index.range_rows(from_ns, to_ns)
        first = lease.index.key_at(row_start) if row_end > row_start else None
        last = lease.index.key_at(row_end - 1) if row_end > row_start else None
        origin_ns = evaluation.origin_ns
        return SyncRangeResult(
            timeline=timeline, row_start=row_start, row_end=row_end, from_key_ns=from_ns, to_key_ns=to_ns, first_key_ns=first, last_key_ns=last,
            first_row_id=None if first is None else row_id_for(evaluation.kind, origin_ns, first),
            last_row_id=None if last is None else row_id_for(evaluation.kind, origin_ns, last),
        )


def resolve_nearest(
    evaluation: Evaluation, runtime: TableSyncRuntime, *, target: TableTimeSpec | None, row_start: int = 0, row_end: int | None = None,
    expected_revision: str | None = None,
) -> SyncNearestResult:
    """The union row nearest `target` among rows [row_start, row_end) -- the table's current (possibly filtered) rows. A target outside those
    rows' own coverage is `outside_range` and no row is chosen; an equally near pair resolves to the EARLIER row. A navigation position only."""
    if target is None:
        raise InvalidTableTimeRangeError("A time is required.")
    check_revision(evaluation, expected_revision)
    require_eligible(evaluation)
    with acquire_index(evaluation, runtime) as lease:
        timeline = _timeline(evaluation, lease)
        end = timeline.rows if row_end is None else row_end
        if row_start < 0 or end > timeline.rows or row_start > end:
            raise InvalidTableWindowError(f"The row bounds [{row_start}, {end}) do not lie within the synchronised table's {timeline.rows} rows.")
        if end == row_start:
            return SyncNearestResult(timeline, "no_rows", None, None, None, None, None, None)
        index: UnionIndex = lease.index
        first_key, last_key = index.key_at(row_start), index.key_at(end - 1)
        wanted = _resolve_elapsed(timeline.time, target, "The time", within=(first_key, last_key), strict_clock=False)
        if wanted is None or wanted < first_key or wanted > last_key:
            return SyncNearestResult(timeline, "outside_range", None, None, None, wanted, first_key, last_key)
        status, row, key = index.nearest_row(wanted, row_start, end)
        return SyncNearestResult(
            timeline, status, row, key, None if key is None else row_id_for(evaluation.kind, evaluation.origin_ns, key), wanted, first_key, last_key)
