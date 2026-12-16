"""Synchronised tables (Table Page Redesign S5a-1): the two-gate eligibility service and the group revision tokens.

The group itself is NEVER derived here: it is the authoritative Time Group (`app.services.synchronization_service.list_time_groups`, which
Waveform uses too) -- inclusive interval overlap, transitive connected components, absolute and Time-of-Day buckets kept apart, elapsed-only
recordings alone. This module only decides whether that group can be shown as ONE table, in two separate gates (DEC-221 Amendment 9, U-1):

  Gate 1 -- authoritative group TIMING, every member, active or not. An inactive recording may establish (and bridge) a group, so its timing
            anchor must be authoritative and its timing coverage establishable; it contributes no rows. Checks: the member's effective time
            basis is the group's, its anchor is authoritative (`table_sync_provenance`), its origin exists, and (for a member that is NOT
            participating) its native time axis can be carried at all. Duplicate or unordered sample keys of an inactive member are NOT a Gate 1
            matter: such a member stays a valid member of the group.
  Gate 2 -- native sample INTEGRITY, participants only (an authoritative member with at least one active, supported channel). Checks: the axis
            is finite and carried exactly (the S3 profile), its keys are representable relative to the group origin (U-6), it is non-decreasing
            and it holds no duplicate canonical key (Policy C: the whole group is refused, every native sample stays in the independent tables).

Nothing is removed and recomputed: one failure refuses the group. Elapsed-only groups are never synchronisable (P-5); fewer than two
participants is an ordinary single table, not a refusal. The absence of coincident timestamps is not a reason to refuse.

Tokens (the backend contract the S5b frontend uses to decide what a change means, DEC-221 Amendment 9):

  membership   which recordings the authoritative group has (and its id and origin recording);
  participants which recordings participate, each with its native-axis identity, its origin relative to the group origin and its timing revision --
               exactly what the union index depends on, and therefore the cache key; independent of the order of the columns;
  timing       every member's effective timing (basis, origin, interpretation, revision) -- so a change to an inactive bridge's timing is visible;
  revision     the three together: the single value a caller echoes as `expected_group_revision`.

Every token includes the page-session identity, because a time interpretation is page-scoped: two pages never share a token. A display
timezone is not in any token (it changes no key).
"""

from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass, field

import numpy as np

from app.config import TableSyncLimits
from app.domain.source import ActiveSource
from app.domain.time_grouping import (
    TIME_REFERENCE_ELAPSED_ONLY,
    TIME_REFERENCE_INDEX_ONLY,
    TIME_REFERENCE_RECORDED_ABSOLUTE,
    TIME_REFERENCE_TIME_OF_DAY,
    TimeGroup,
)
from app.services.errors import TableGroupNotFoundError, TableGroupParticipantInvalidError, UnsupportedTimeAxisError
from app.services.synchronization_service import list_time_groups
from app.services.table_data_service import (
    MAX_EXACT_NS,
    TIME_KIND_ABSOLUTE,
    TIME_KIND_TIME_OF_DAY,
    TableTimeInfo,
    _elapsed_ns_array,
    _time_origin,
    build_time_info,
)
from app.services.table_sync_provenance import ANCHOR_NOT_AUTHORITATIVE, AnchorAssessment, assess_anchor
from app.services.workspace_registry import WorkspaceRegistry
from app.services.workspace_session import page_session_id

NS_PER_SECOND = 1_000_000_000

# status
STATUS_ELIGIBLE = "eligible"
STATUS_REFUSED = "refused"
STATUS_SINGLE_PARTICIPANT = "single_participant"      # fewer than two participants: an ordinary table, nothing to merge
STATUS_NOT_APPLICABLE = "not_applicable"              # an elapsed-only recording: independent by decision P-5

# stable refusal vocabulary
REFUSAL_ANCHOR = ANCHOR_NOT_AUTHORITATIVE
REFUSAL_TIMING_COVERAGE = "timing_coverage_not_established"
REFUSAL_MIXED_BASES = "mixed_time_bases"
REFUSAL_UNSUPPORTED_AXIS = "unsupported_time_axis"
REFUSAL_SPAN = "group_span_exceeds_transport"
REFUSAL_DUPLICATE_KEYS = "duplicate_timestamp_keys"
REFUSAL_NON_MONOTONIC = "non_monotonic_timestamp_axis"
REFUSAL_CODES = (
    REFUSAL_ANCHOR, REFUSAL_TIMING_COVERAGE, REFUSAL_MIXED_BASES, REFUSAL_UNSUPPORTED_AXIS, REFUSAL_SPAN, REFUSAL_DUPLICATE_KEYS,
    REFUSAL_NON_MONOTONIC,
)

GATE_TIMING = 1
GATE_INTEGRITY = 2

#: The frontend formatter computes `origin + key` in one JavaScript number (S3 / S4 formatter, unchanged): the origin's sub-second part (absolute) or its
#: clock part (time of day) is added to the transported key. A key within the safe-integer bound is therefore exact only if the bound leaves room for
#: that addend, so the transport limit is the safe-integer bound minus the largest addend of the basis.
TRANSPORT_MARGIN_NS = {TIME_KIND_ABSOLUTE: NS_PER_SECOND - 1, TIME_KIND_TIME_OF_DAY: 86_400 * NS_PER_SECOND - 1}

_KIND_OF_GROUP = {
    TIME_REFERENCE_RECORDED_ABSOLUTE: TIME_KIND_ABSOLUTE,
    TIME_REFERENCE_TIME_OF_DAY: TIME_KIND_TIME_OF_DAY,
    TIME_REFERENCE_ELAPSED_ONLY: "elapsed",
    TIME_REFERENCE_INDEX_ONLY: "elapsed",  # D3-S1: an independent singleton, never synchronisable (equal indices are not the same instant)
}


@dataclass(frozen=True, slots=True)
class Refusal:
    """One engineering reason a group cannot be synchronised. `code` is stable; `reason` (Gate 1 anchors) is the finer provenance code;
    `source_id` names the recording (None for a group-level reason)."""

    code: str
    gate: int
    source_id: str | None
    message: str
    reason: str | None = None


@dataclass(frozen=True, slots=True)
class Tokens:
    membership: str
    participants: str
    timing: str
    revision: str

    def as_dict(self) -> dict:
        return {"membership": self.membership, "participants": self.participants, "timing": self.timing, "revision": self.revision}


@dataclass(slots=True)
class MemberFacts:
    """What the evaluation found out about one authoritative member."""

    source_id: str
    active: ActiveSource
    participating: bool
    kind: str                                  # the member's own effective time basis ("absolute" | "time_of_day" | "elapsed")
    origin_ns: int | None                      # absolute: epoch ns of its origin; time-of-day: ns after midnight; None when it has none
    anchor: AnchorAssessment
    offset_ns: int | None = None               # origin relative to the group origin (exact Python integer)
    info: TableTimeInfo | None = None          # the S3 time information (participants and, for coverage, non-participants)
    axis_error: str | None = None


@dataclass(slots=True)
class Evaluation:
    workspace_id: str
    page_session: str
    group: TimeGroup
    kind: str                                  # "absolute" | "time_of_day" | "elapsed"
    members: dict[str, MemberFacts]
    participant_ids: tuple[str, ...]
    status: str
    refusals: tuple[Refusal, ...]
    tokens: Tokens
    origin_ns: int | None                      # the group origin's own origin (the transport origin), as one exact integer
    origin_epoch_s: int | None
    origin_frac_ns: int | None
    origin_time_of_day_ns: int | None
    notes: list[str] = field(default_factory=list)
    epoch: int | None = None                   # the cache epoch the caller read BEFORE reading the workspace (None: read when the index is acquired)

    @property
    def eligible(self) -> bool:
        return self.status == STATUS_ELIGIBLE

    @property
    def sync_table_id(self) -> str:
        return "sync:" + self.group.group_id


# ---- group resolution and participant validation ------------------------------------------------------------------------------------------


def resolve_group(workspace_id: str, group_id: str, registry: WorkspaceRegistry) -> tuple[TimeGroup, dict[str, ActiveSource]]:
    """The authoritative Time Group `group_id` of this workspace and its members' sources. Never derives a group of its own."""
    groups = list_time_groups(workspace_id=workspace_id, source_registry=registry)
    group = next((g for g in groups if g.group_id == group_id), None)
    if group is None:
        raise TableGroupNotFoundError("This time group no longer exists in the workspace; read the groups again.")
    actives = {a.metadata.source_id: a for a in registry.list_for_workspace(workspace_id)}
    missing = [sid for sid in group.source_ids if sid not in actives]
    if missing:
        raise TableGroupNotFoundError("A recording of this time group was removed; read the groups again.")
    return group, actives


def validate_participants(group: TimeGroup, participant_ids: list[str], limits: TableSyncLimits) -> tuple[str, ...]:
    """The declared participants, in order: at least one, no duplicates, no more than the configured maximum, all authoritative members."""
    if not participant_ids:
        raise TableGroupParticipantInvalidError("At least one participating recording is required.")
    if len(participant_ids) > limits.max_participants:
        raise TableGroupParticipantInvalidError(f"At most {limits.max_participants} recordings can participate in one synchronised table.")
    if len(set(participant_ids)) != len(participant_ids):
        raise TableGroupParticipantInvalidError("A recording was declared as a participant more than once.")
    members = set(group.source_ids)
    outsiders = [sid for sid in participant_ids if sid not in members]
    if outsiders:
        raise TableGroupParticipantInvalidError("A declared participant is not a member of this time group.")
    return tuple(participant_ids)


# ---- tokens --------------------------------------------------------------------------------------------------------------------------------


def _digest(*parts: object) -> str:
    return hashlib.sha256("\x1f".join(repr(p) for p in parts).encode("utf-8")).hexdigest()[:20]


def _timing_signature(facts: MemberFacts) -> tuple:
    metadata = facts.active.metadata
    interpretation = metadata.time_reference_interpretation
    basis = metadata.time_basis
    return (
        facts.source_id, facts.kind, facts.origin_ns, metadata.time_reference_revision,
        basis.value if basis is not None else None, None if interpretation is None else interpretation.offset_minutes,
    )


def _make_tokens(session: str, group: TimeGroup, kind: str, members: dict[str, MemberFacts], participant_ids: tuple[str, ...]) -> Tokens:
    membership = _digest("membership", session, group.group_id, group.origin_source_id, kind, tuple(sorted(group.source_ids)))
    participants = _digest("participants", session, group.group_id, kind, tuple(sorted(
        (sid, members[sid].active.metadata.created_at.isoformat(), int(members[sid].active.metadata.sample_count), members[sid].offset_ns,
         members[sid].active.metadata.time_reference_revision) for sid in participant_ids)))
    timing = _digest("timing", session, group.group_id, kind, tuple(sorted(_timing_signature(m) for m in members.values())))
    return Tokens(membership, participants, timing, _digest("revision", membership, participants, timing))


# ---- the evaluation ------------------------------------------------------------------------------------------------------------------------



def _origin_pair(active: ActiveSource) -> tuple[str, int | None, int | None, int | None, int | None]:
    """(kind, origin_ns, epoch_s, frac_ns, time_of_day_ns), decided by the S3 rule `table_data_service._time_origin` -- never a second rule."""
    kind, _reason, epoch_s, frac_ns, tod_ns = _time_origin(active)
    if kind == TIME_KIND_ABSOLUTE:
        return kind, epoch_s * NS_PER_SECOND + frac_ns, epoch_s, frac_ns, None
    if kind == TIME_KIND_TIME_OF_DAY:
        return kind, tod_ns, None, None, tod_ns
    return kind, None, None, None, None


def evaluate_group(
    workspace_id: str, group: TimeGroup, actives: dict[str, ActiveSource], participant_ids: tuple[str, ...],
) -> Evaluation:
    """Apply both gates. Pure and cheap: metadata, the cached S3 axis profiles and (only for an unordered participant) one uniqueness pass."""
    session = page_session_id.get()
    kind = _KIND_OF_GROUP[group.time_reference_type]
    participating = set(participant_ids)
    members: dict[str, MemberFacts] = {}
    for sid in group.source_ids:
        active = actives[sid]
        member_kind, origin_ns, _epoch, _frac, _tod = _origin_pair(active)
        members[sid] = MemberFacts(sid, active, sid in participating, member_kind, origin_ns, assess_anchor(active))

    origin_facts = members[group.origin_source_id]
    group_origin_ns = origin_facts.origin_ns if origin_facts.kind == kind else None
    for facts in members.values():
        if group_origin_ns is not None and facts.origin_ns is not None and facts.kind == kind:
            facts.offset_ns = facts.origin_ns - group_origin_ns

    origin_kind, origin_ns, epoch_s, frac_ns, tod_ns = _origin_pair(origin_facts.active)
    same_basis = origin_kind == kind
    common = dict(workspace_id=workspace_id, page_session=session, group=group, kind=kind, members=members, participant_ids=participant_ids,
                  origin_ns=origin_ns if same_basis else None, origin_epoch_s=epoch_s if same_basis else None,
                  origin_frac_ns=frac_ns if same_basis else None, origin_time_of_day_ns=tod_ns if same_basis else None)

    if kind == "elapsed":
        return Evaluation(**common, status=STATUS_NOT_APPLICABLE, refusals=(),
                          tokens=_make_tokens(session, group, kind, members, participant_ids))
    if len(participant_ids) < 2:
        return Evaluation(**common, status=STATUS_SINGLE_PARTICIPANT, refusals=(),
                          tokens=_make_tokens(session, group, kind, members, participant_ids))

    refusals: list[Refusal] = []
    refusals.extend(_gate_timing(group, kind, members))
    refusals.extend(_gate_integrity(participant_ids, members))
    status = STATUS_REFUSED if refusals else STATUS_ELIGIBLE
    return Evaluation(**common, status=status, refusals=tuple(refusals), tokens=_make_tokens(session, group, kind, members, participant_ids))


def _coverage_established(facts: MemberFacts) -> bool:
    """The member's coverage, as the authoritative Time Group derivation itself uses it: finite coverage endpoints that do not run backwards, together with a usable
    origin (checked by the caller). This reads METADATA only -- it never scans the native sample axis."""
    metadata = facts.active.metadata
    start, end = metadata.elapsed_start_seconds, metadata.elapsed_end_seconds
    return math.isfinite(start) and math.isfinite(end) and end >= start


def _gate_timing(group: TimeGroup, kind: str, members: dict[str, MemberFacts]) -> list[Refusal]:
    """Gate 1: the authoritative TIMING of every member, participating or not (DEC-221 Amendment 11, C-1): the member's time basis, its anchor and provenance, its
    origin and its coverage endpoints. An inactive member contributes no samples, so its native sample axis is NOT read here: duplicate keys, an unordered axis, a
    non-finite interior timestamp or an axis too long to transport do not prevent it from establishing (or bridging) a timing relationship. Those are Gate 2 matters,
    applied to a member only when it participates."""
    refusals: list[Refusal] = []
    for sid in group.source_ids:
        facts = members[sid]
        where = "a participating" if facts.participating else "an inactive"
        if facts.kind != kind:
            refusals.append(Refusal(REFUSAL_MIXED_BASES, GATE_TIMING, sid,
                                    f"{where.capitalize()} recording's time basis ({facts.kind.replace('_', ' ')}) is not the group's ({kind.replace('_', ' ')})."))
            continue
        if not facts.anchor.ok:
            relation = "" if facts.participating else " It is inactive, but it still establishes this group's timing relationships."
            refusals.append(Refusal(REFUSAL_ANCHOR, GATE_TIMING, sid, f"The timestamp anchor is not authoritative: {facts.anchor.detail}.{relation}",
                                    reason=facts.anchor.reason))
        if facts.origin_ns is None:
            refusals.append(Refusal(REFUSAL_TIMING_COVERAGE, GATE_TIMING, sid, "The recording has no usable time origin."))
        elif not _coverage_established(facts):
            refusals.append(Refusal(REFUSAL_TIMING_COVERAGE, GATE_TIMING, sid,
                                    f"{where.capitalize()} recording's timing coverage cannot be established: its coverage endpoints are not finite or run backwards."))
    return refusals


def _gate_integrity(participant_ids: tuple[str, ...], members: dict[str, MemberFacts]) -> list[Refusal]:
    """Gate 2: the participants' native sample axes."""
    refusals: list[Refusal] = []
    for sid in participant_ids:
        facts = members[sid]
        if facts.kind == "elapsed" or facts.origin_ns is None:
            continue                                                        # already refused by Gate 1 (no usable origin / mixed basis)
        try:
            info = build_time_info(facts.active)
        except UnsupportedTimeAxisError as exc:
            facts.axis_error = exc.message
            refusals.append(Refusal(REFUSAL_UNSUPPORTED_AXIS, GATE_INTEGRITY, sid, exc.message))
            continue
        facts.info = info
        profile = info.profile
        if facts.offset_ns is not None and profile.row_count:
            low = facts.offset_ns + int(profile.elapsed_ns_min)
            high = facts.offset_ns + int(profile.elapsed_ns_max)
            limit = MAX_EXACT_NS - TRANSPORT_MARGIN_NS[facts.kind]
            if abs(facts.offset_ns) > limit or abs(low) > limit or abs(high) > limit:
                refusals.append(Refusal(REFUSAL_SPAN, GATE_INTEGRITY, sid,
                                        "This recording's timestamps lie too far from the group's origin to be carried exactly "
                                        "(more than about 104 days); the group cannot be synchronised."))
        duplicates = profile.has_duplicate_timestamps
        if not profile.monotonic:
            refusals.append(Refusal(REFUSAL_NON_MONOTONIC, GATE_INTEGRITY, sid, "The recording's native timestamps are not in increasing order."))
            if not duplicates:                                              # the adjacent-step profile misses repeats that are not adjacent
                elapsed = _elapsed_ns_array(facts.active.record.waveform_data["time"].to_numpy())
                duplicates = bool(np.unique(elapsed).shape[0] != elapsed.shape[0])
        if duplicates:
            refusals.append(Refusal(REFUSAL_DUPLICATE_KEYS, GATE_INTEGRITY, sid,
                                    "Distinct native samples of this recording have the same timestamp key; synchronising would have to "
                                    "merge or discard samples, so the group is not synchronised. Every native sample stays in the independent table."))
    return refusals
