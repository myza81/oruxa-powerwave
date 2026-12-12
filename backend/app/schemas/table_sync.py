"""Wire shapes for the synchronised-table endpoints (Table Page Redesign S5a-1): `POST /api/v1/workspaces/{workspace_id}/table-groups/{group_id}/...`.

Additive: the independent Table endpoints (`table-window`, `table-range`, `table-nearest`, `GET .../table`) are unchanged. The shapes reuse the S3 / S4
ones wherever the meaning is the same, so the existing frontend timestamp formatter reads a synchronised response without change:

* `time` is the S3 `TableTimeOut`, with the GROUP's origin (`origin_epoch_s` + `origin_frac_ns`, or `origin_time_of_day_ns`) and the union extent
  (`elapsed_ns_min` / `elapsed_ns_max`); every `elapsed_ns` value is a signed integer number of nanoseconds RELATIVE to that origin. An absolute
  epoch nanosecond key is never sent as one number (it is about 1.7e18; a JavaScript number holds integers exactly only to 2**53 - 1).
* a time the caller sends is the S4 `TableTimeIn` (absolute instant, time-of-day nanoseconds), in the group's own basis.
* a column's `values` / `exceptions` are the S3 ones plus `missing` (no native sample of that recording at that timestamp -- never a zero).

The participant set is declared explicitly (`participants` / `participant_ids`): a participant is an authoritative member of the group with at least
one active, supported channel. `expected_group_revision` (the `tokens.revision` the caller last read) guards every operation against a group that
changed meanwhile.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.table_data import TABLE_WINDOW_DEFAULT_LIMIT, TABLE_WINDOW_MAX_CHANNELS, TABLE_WINDOW_MAX_LIMIT, TableSignalRef, TableTimeOut
from app.schemas.table_time import TableTimeIn, _exact
from app.services.table_sync_eligibility import Evaluation, Refusal
from app.services.table_sync_service import (
    Assessment,
    SyncNearestResult,
    SyncRangeResult,
    SyncTimeline,
    SyncWindowResult,
)

MAX_PARTICIPANTS_IN_REQUEST = 64


class ParticipantIn(BaseModel):
    source_id: str = Field(min_length=1, max_length=512)
    channels: list[TableSignalRef] = Field(
        min_length=1, max_length=TABLE_WINDOW_MAX_CHANNELS, description="The recording's active Table channels (at least one: that is what makes it a participant).")


class GroupRequestBase(BaseModel):
    expected_group_revision: str | None = Field(
        None, description="`tokens.revision` as last read. A different current revision is refused (409 `table_group_revision_changed`).")


class SyncEligibilityRequest(GroupRequestBase):
    participants: list[ParticipantIn] = Field(min_length=1, max_length=MAX_PARTICIPANTS_IN_REQUEST)
    build_index: bool = Field(
        True, description="true (default; today's behaviour): FULL PREPARATION -- assess and build or reuse the union index. false: ASSESSMENT ONLY -- assess "
        "eligibility without building, admitting, evicting or reserving any union index; the response carries a preparation estimate.")


class SyncColumnRef(BaseModel):
    """One requested column of a declared participant. A `calculated` column (S8) belongs to its REFERENCE recording (`source_id`) and is identified by the
    calculated channel's id; the name is informational. Never a calculated column of one recording requested under another."""

    source_id: str = Field(min_length=1, max_length=512)
    kind: Literal["analog", "digital", "calculated"]
    name: str = Field(min_length=1, max_length=512)
    calculated_channel_id: str | None = Field(None, min_length=1, max_length=128)
    expected_result_revision: str | None = Field(None, max_length=512)

    @model_validator(mode="after")
    def _calculated_identity(self) -> "SyncColumnRef":
        if self.kind == "calculated" and not self.calculated_channel_id:
            raise ValueError("A calculated column needs its calculated_channel_id.")
        if self.kind != "calculated" and (self.calculated_channel_id is not None or self.expected_result_revision is not None):
            raise ValueError("calculated_channel_id and expected_result_revision belong to a calculated column only.")
        return self


class SyncWindowRequest(GroupRequestBase):
    participant_ids: list[str] = Field(min_length=1, max_length=MAX_PARTICIPANTS_IN_REQUEST,
                                       description="The declared participants, in column-group order. The union depends on this set only.")
    columns: list[SyncColumnRef] = Field(default_factory=list, max_length=TABLE_WINDOW_MAX_CHANNELS,
                                         description="The columns to return (each of a declared participant); an empty list returns the timestamps only.")
    offset: int = Field(0, ge=0, description="0-based union-row index of the first returned row.")
    limit: int = Field(TABLE_WINDOW_DEFAULT_LIMIT, ge=1, le=TABLE_WINDOW_MAX_LIMIT)
    include_timestamps: bool = True
    include_native_indices: bool = Field(True, description="Per participant, the native row at each returned union row (null where it has no sample).")
    include_row_ids: bool = Field(False, description="A deterministic identity per row that survives a change of group origin.")


class SyncRangeRequest(GroupRequestBase):
    participant_ids: list[str] = Field(min_length=1, max_length=MAX_PARTICIPANTS_IN_REQUEST)
    start: TableTimeIn | None = Field(None, description="From (inclusive); both bounds are required.")
    end: TableTimeIn | None = Field(None, description="To (inclusive).")


class SyncNearestRequest(GroupRequestBase):
    participant_ids: list[str] = Field(min_length=1, max_length=MAX_PARTICIPANTS_IN_REQUEST)
    target: TableTimeIn | None = None
    row_start: int = Field(0, ge=0, description="First union row of the table's current rows (inclusive).")
    row_end: int | None = Field(None, ge=0, description="One past the last union row of the table's current rows; None = the union's end.")


# ---- responses -----------------------------------------------------------------------------------------------------------------------------


class RefusalOut(BaseModel):
    code: str
    gate: Literal[1, 2]
    source_id: str | None = None
    message: str
    reason: str | None = None

    @classmethod
    def from_domain(cls, refusal: Refusal) -> "RefusalOut":
        return cls(code=refusal.code, gate=refusal.gate, source_id=refusal.source_id, message=refusal.message, reason=refusal.reason)


class TokensOut(BaseModel):
    membership: str
    participants: str
    timing: str
    revision: str


class GroupOut(BaseModel):
    group_id: str
    sync_table_id: str
    time_reference_type: str
    kind: Literal["absolute", "time_of_day", "elapsed"]
    origin_source_id: str
    member_ids: list[str]
    participant_ids: list[str]
    calendar_dates_verified: bool = Field(description="False for a Time-of-Day group: clock times only, no calendar date exists.")


class ParticipantOut(BaseModel):
    source_id: str
    native_row_count: int
    fraction_digits_exact: int = Field(description="The recording's OWN timestamp resolution (fractional-second digits, 0..9); never finer than recorded.")
    origin_offset_ns: int | None = Field(None, description="Its origin relative to the group origin, in nanoseconds (null when not exactly transportable).")
    time_basis: str | None = None
    interpreted_by_user: bool = False


class TimelineOut(BaseModel):
    row_count: int
    key_min_ns: int
    key_max_ns: int
    coincident_key_count: int


class DiagnosticsOut(BaseModel):
    index_cache: Literal["hit", "built"]
    build_ms: float
    index_bytes: int


class EstimateOut(BaseModel):
    """What preparing the union index would ask of the configured limits (row-count arithmetic; static; says nothing about momentary availability)."""

    participating_native_rows: int
    estimated_retained_bytes: int
    estimated_working_bytes: int
    max_entry_bytes: int
    working_memory_bytes: int
    within_configured_limits: bool
    limit_reason: str | None = None


class PreparationOut(BaseModel):
    """PREPARATION state, separate from the engineering `status` and from operational errors.

    mode  `full` (build_index true or omitted) or `assessment_only` (build_index false).
    state `prepared_new` an index was built by this request · `prepared_existing` a valid index was already cached (reused, or reported without being touched in
          assessment-only mode) · `not_prepared` the group is engineering-eligible but no index exists and none was requested · `not_applicable` the group is not
          engineering-eligible (refused / single participant / elapsed-only), so there is nothing to prepare.
    `exact_union_available` is true only when `timeline` is present: an assessment never fabricates a union row count.
    An engineering-eligible result does NOT guarantee that a later preparation succeeds: resource limits and momentary busyness are operational errors
    (`422 table_sync_resource_limit`, `503 table_sync_busy`) raised by the operation that prepares, never by an assessment.
    """

    mode: Literal["full", "assessment_only"]
    state: Literal["prepared_new", "prepared_existing", "not_prepared", "not_applicable"]
    exact_union_available: bool
    estimate: EstimateOut | None = None


class EligibilityOut(BaseModel):
    status: Literal["eligible", "refused", "single_participant", "not_applicable"]
    group: GroupOut
    tokens: TokensOut
    refusals: list[RefusalOut]
    preparation: PreparationOut
    participants: list[ParticipantOut] = Field(default_factory=list)
    time: TableTimeOut | None = None
    timeline: TimelineOut | None = None
    diagnostics: DiagnosticsOut | None = None


def _group_out(evaluation: Evaluation) -> GroupOut:
    group = evaluation.group
    return GroupOut(
        group_id=group.group_id, sync_table_id=evaluation.sync_table_id, time_reference_type=group.time_reference_type, kind=evaluation.kind,
        origin_source_id=group.origin_source_id, member_ids=list(group.source_ids), participant_ids=list(evaluation.participant_ids),
        calendar_dates_verified=evaluation.kind != "time_of_day",
    )


def _tokens_out(evaluation: Evaluation) -> TokensOut:
    return TokensOut(**evaluation.tokens.as_dict())


def _time_out(timeline: SyncTimeline) -> TableTimeOut:
    info = timeline.time
    profile = info.profile
    return TableTimeOut(
        kind=info.kind, time_basis=info.time_basis, time_reference_revision=info.time_reference_revision, elapsed_reason=None,
        origin_epoch_s=info.origin_epoch_s, origin_frac_ns=info.origin_frac_ns, origin_time_of_day_ns=info.origin_time_of_day_ns,
        total_row_count=profile.row_count, elapsed_ns_min=profile.elapsed_ns_min, elapsed_ns_max=profile.elapsed_ns_max, monotonic=True,
        has_duplicate_timestamps=False, min_step_ns=None, fraction_digits_exact=profile.fraction_digits_exact,
    )


def _participants_out(timeline: SyncTimeline) -> list[ParticipantOut]:
    return [ParticipantOut(source_id=p.source_id, native_row_count=p.native_row_count, fraction_digits_exact=p.fraction_digits_exact,
                           origin_offset_ns=_exact(p.origin_offset_ns), time_basis=p.time_basis, interpreted_by_user=p.interpreted_by_user)
            for p in timeline.participants]


def _estimate_out(estimate) -> EstimateOut | None:
    if estimate is None:
        return None
    return EstimateOut(participating_native_rows=estimate.participating_native_rows, estimated_retained_bytes=estimate.retained_bytes,
                       estimated_working_bytes=estimate.working_bytes, max_entry_bytes=estimate.max_entry_bytes, working_memory_bytes=estimate.working_memory_bytes,
                       within_configured_limits=estimate.within_limits, limit_reason=estimate.limit_reason)


def eligibility_out(evaluation: Evaluation, timeline: SyncTimeline | None, *, assessment: Assessment | None = None) -> EligibilityOut:
    """Full preparation: `timeline` is the (new or reused) index's. Assessment-only: `assessment` (and `timeline` only for an ALREADY cached index)."""
    mode = "assessment_only" if assessment is not None else "full"
    if not evaluation.eligible:
        state = "not_applicable"
    elif timeline is None:
        state = "not_prepared"
    else:
        state = "prepared_new" if (mode == "full" and timeline.cache_state == "built") else "prepared_existing"
    out = EligibilityOut(status=evaluation.status, group=_group_out(evaluation), tokens=_tokens_out(evaluation),
                         refusals=[RefusalOut.from_domain(r) for r in evaluation.refusals],
                         preparation=PreparationOut(mode=mode, state=state, exact_union_available=timeline is not None,
                                                    estimate=_estimate_out(assessment.estimate) if assessment is not None else None))
    if assessment is not None and assessment.participants:
        out.participants = [ParticipantOut(source_id=p.source_id, native_row_count=p.native_row_count, fraction_digits_exact=p.fraction_digits_exact,
                                           origin_offset_ns=_exact(p.origin_offset_ns), time_basis=p.time_basis, interpreted_by_user=p.interpreted_by_user)
                            for p in assessment.participants]
    if timeline is not None:
        out.participants = _participants_out(timeline)
        out.time = _time_out(timeline)
        out.timeline = TimelineOut(row_count=timeline.rows, key_min_ns=timeline.key_min, key_max_ns=timeline.key_max,
                                   coincident_key_count=timeline.coincident_keys)
        if assessment is None:
            out.diagnostics = DiagnosticsOut(index_cache=timeline.cache_state, build_ms=round(timeline.build_ms, 3), index_bytes=timeline.index_bytes)
    return out


class SyncColumnOut(BaseModel):
    source_id: str
    kind: Literal["analog", "digital", "calculated"]
    name: str
    unit: str | None = None
    values: list[float | int | None]
    exceptions: list[tuple[int, Literal["nan", "pos_inf", "neg_inf", "invalid", "missing"]]]
    # S8 (calculated columns). A raw column is always `available`; a `stale` or `unavailable` calculated result carries no values (`values == []`).
    availability: Literal["available", "stale", "unavailable"] = "available"
    reason: str | None = None
    message: str | None = None
    calculated_channel_id: str | None = None
    result_revision: str | None = None
    qualifier: Literal["exploratory"] | None = None


class SyncWindowOut(BaseModel):
    group: GroupOut
    tokens: TokensOut
    offset: int
    limit: int
    returned_row_count: int
    total_row_count: int
    time: TableTimeOut
    elapsed_ns: list[int] | None = None
    row_ids: list[str] | None = None
    native_indices: dict[str, list[int | None]] | None = None
    columns: list[SyncColumnOut]
    diagnostics: DiagnosticsOut

    @classmethod
    def from_result(cls, result: SyncWindowResult) -> "SyncWindowOut":
        timeline = result.timeline
        return cls(
            group=_group_out(timeline.evaluation), tokens=_tokens_out(timeline.evaluation), offset=result.offset, limit=result.limit,
            returned_row_count=result.returned_row_count, total_row_count=timeline.rows, time=_time_out(timeline), elapsed_ns=result.elapsed_ns,
            row_ids=result.row_ids, native_indices=result.native_indices,
            columns=[SyncColumnOut(source_id=c.source_id, kind=c.kind, name=c.name, unit=c.unit, values=c.values, exceptions=c.exceptions,
                                   availability=c.availability, reason=c.reason, message=c.message, calculated_channel_id=c.calculated_channel_id,
                                   result_revision=c.result_revision, qualifier=c.qualifier)
                     for c in result.columns],
            diagnostics=DiagnosticsOut(index_cache=timeline.cache_state, build_ms=round(timeline.build_ms, 3), index_bytes=timeline.index_bytes),
        )


class SyncRangeOut(BaseModel):
    group: GroupOut
    tokens: TokensOut
    total_row_count: int
    row_start: int
    row_end: int
    row_count: int
    from_elapsed_ns: int | None = None
    to_elapsed_ns: int | None = None
    first_elapsed_ns: int | None = None
    last_elapsed_ns: int | None = None
    first_row_id: str | None = None
    last_row_id: str | None = None

    @classmethod
    def from_result(cls, result: SyncRangeResult) -> "SyncRangeOut":
        timeline = result.timeline
        return cls(
            group=_group_out(timeline.evaluation), tokens=_tokens_out(timeline.evaluation), total_row_count=timeline.rows,
            row_start=result.row_start, row_end=result.row_end, row_count=result.row_end - result.row_start,
            from_elapsed_ns=_exact(result.from_key_ns), to_elapsed_ns=_exact(result.to_key_ns), first_elapsed_ns=result.first_key_ns,
            last_elapsed_ns=result.last_key_ns, first_row_id=result.first_row_id, last_row_id=result.last_row_id,
        )


class SyncNearestOut(BaseModel):
    group: GroupOut
    tokens: TokensOut
    total_row_count: int
    status: Literal["found", "outside_range", "no_rows"]
    row: int | None = None
    elapsed_ns: int | None = None
    row_id: str | None = None
    requested_elapsed_ns: int | None = None
    coverage_first_elapsed_ns: int | None = None
    coverage_last_elapsed_ns: int | None = None

    @classmethod
    def from_result(cls, result: SyncNearestResult) -> "SyncNearestOut":
        timeline = result.timeline
        return cls(
            group=_group_out(timeline.evaluation), tokens=_tokens_out(timeline.evaluation), total_row_count=timeline.rows, status=result.status,
            row=result.row, elapsed_ns=result.key_ns, row_id=result.row_id, requested_elapsed_ns=_exact(result.requested_key_ns),
            coverage_first_elapsed_ns=result.coverage_first_key_ns, coverage_last_elapsed_ns=result.coverage_last_key_ns,
        )
